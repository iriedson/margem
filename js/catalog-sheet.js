import { inOrder, isRoute, normalize } from './catalog.js';

const FIELDS = [['title', 'Título', 46], ['authors', 'Autoria', 32], ['source', 'Onde foi publicado', 32], ['url', 'Link', 30], ['doi', 'DOI', 24]];
const NOTE = ['note', 'Observação', 50];
const LIMITS = { title: 1000, authors: 5000, source: 2000, url: 2000, doi: 300, note: 40000 };
const LABEL = 'Rótulo: ', ROUTE = 'Roteiro: ', GROUPS = 'Grupos';
const EXAMPLE = 'Exemplo: apague esta linha';
const GUIDE = [
  ['Como preencher'], [''],
  ['Use a aba Leituras, com uma leitura por linha. Só o título é obrigatório.'],
  ['Rótulo: crie uma coluna para cada rótulo, como “Rótulo: Tema”. Na célula, escreva as opções separadas por ponto e vírgula, como “Leitura; Escrita”.'],
  ['Grupos: escreva os nomes separados por ponto e vírgula.'],
  ['Roteiro: crie uma coluna para cada roteiro, como “Roteiro: Ler melhor”. Na célula, escreva a posição da leitura: 1, 2, 3…'],
  ['A aba Roteiros é opcional. Ela guarda a pergunta e o objetivo de cada roteiro.'],
  ['Para importar, abra a Margem e escolha Importar e exportar no menu. Antes de gravar, a Margem mostra o que vai entrar. O que já existe na biblioteca não é alterado.'],
];

const join = names => names.map(name => /[;"]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name).join('; ');
export function splitNames(text) {
  return [...String(text).matchAll(/\s*(?:"((?:[^"]|"")*)"|([^;\n]*))\s*(?:[;\n]|$)/g)].map(([, quoted, name]) => (quoted === undefined ? name : quoted.replace(/""/g, '"')).trim()).filter(Boolean);
}

export function sheetsOf({ articles, filters, groups, stateOf, titleOf }, { group = null, labels = true, groupings = true, notes = false } = {}) {
  const inside = item => stateOf(item.id).groups, shown = !groupings ? [] : group ? [group] : groups;
  const items = group ? inOrder(group, articles.filter(item => inside(item).includes(group.id))) : articles;
  const routes = shown.filter(isRoute), collections = shown.filter(other => !isRoute(other)), fields = notes ? [...FIELDS, NOTE] : FIELDS;
  const position = new Map(routes.map(route => [route.id, new Map(inOrder(route, articles.filter(item => inside(item).includes(route.id))).map((item, i) => [item.id, i + 1]))]));
  const used = !labels ? [] : filters.filter(filter => items.some(item => item.reference?.tags[filter.id]?.length));
  const header = [...fields.map(([, name]) => name), ...used.map(filter => LABEL + filter.name), ...(collections.length ? [GROUPS] : []), ...routes.map(route => ROUTE + route.name)];
  const rows = items.map(item => [
    ...fields.map(([field]) => field === 'title' ? titleOf(item) : item.reference?.[field] || (field === 'authors' && item.authors) || ''),
    ...used.map(filter => join(filter.options.filter(option => item.reference?.tags[filter.id]?.includes(option.id)).map(option => option.name))),
    ...(collections.length ? [join(collections.filter(other => inside(item).includes(other.id)).map(other => other.name))] : []),
    ...routes.map(route => String(position.get(route.id).get(item.id) || '')),
  ]);
  return workbook(header, rows, routes.map(route => [route.name, route.question || '', route.goal || '']), fields);
}
export const template = () => workbook(
  [...FIELDS, NOTE].map(([, name]) => name).concat(`${LABEL}Tema`, GROUPS, `${ROUTE}Meu roteiro`),
  [[EXAMPLE, 'Nome Sobrenome', 'Revista, 2026', 'https://exemplo.org/artigo', '', 'Por que guardar esta leitura', 'Leitura; Escrita', 'Meu grupo', '1']],
  [['Meu roteiro', 'O que estas leituras ajudam a responder?', 'O que você quer ter ao terminar']], [...FIELDS, NOTE]);

const workbook = (header, rows, routes, fields) => [
  { name: 'Leituras', header: true, rows: [header, ...rows], widths: header.map((_, i) => fields[i]?.[2] || 22) },
  ...(routes.length ? [{ name: 'Roteiros', header: true, rows: [['Nome', 'Pergunta', 'Ao terminar'], ...routes], widths: [30, 60, 60] }] : []),
  { name: 'Como preencher', rows: GUIDE, widths: [110] },
];

const SYNONYMS = { title: ['titulo', 'title', 'nome'], authors: ['autoria', 'autor', 'autores', 'autor es', 'authors', 'author'], source: ['onde foi publicado', 'publicacao', 'publicado em', 'fonte', 'revista', 'source'], url: ['link', 'link da fonte', 'url'], doi: ['doi'], note: ['observacao', 'observacoes', 'nota', 'notas', 'note'] };
const key = text => normalize(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const doiOf = text => String(text || '').trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '');
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const byName = (list, name) => list.find(item => key(item.name) === key(name) || item.name.trim() === name.trim());

function finder(list) {
  const dois = new Map(), titles = new Map();
  const add = (title, doi, value) => {
    if (doi && !dois.has(doi.toLowerCase())) dois.set(doi.toLowerCase(), value);
    if (!titles.has(key(title))) titles.set(key(title), { doi: doi.toLowerCase(), value });
  };
  for (const [title, doi, value] of list) add(title, doi, value);
  return { add, find(title, doi) {
    if (doi && dois.has(doi.toLowerCase())) return dois.get(doi.toLowerCase());
    const same = key(title) && titles.get(key(title));
    return same && (!doi || !same.doi || same.doi === doi.toLowerCase()) ? same.value : null;
  } };
}

export function planImport(sheets, { articles, filters, groups, stateOf, titleOf, colors }) {
  const sheet = sheets.find(other => key(other.name) === 'leituras') || sheets.find(other => other.rows.some(row => row.some(cell => SYNONYMS.title.includes(key(cell)))));
  const top = sheet ? sheet.rows.findIndex(row => row.some(cell => SYNONYMS.title.includes(key(cell)))) : -1;
  if (top < 0) throw new Error('Não encontrei a coluna “Título” nesta planilha. Baixe o modelo para ver o formato.');
  const header = sheet.rows[top].map(cell => String(cell).trim()), warnings = [], at = {};
  for (const [field, names] of Object.entries(SYNONYMS)) at[field] = header.findIndex(cell => names.includes(key(cell)));
  const named = prefix => header.map((cell, index) => ({ index, name: key(cell).startsWith(key(prefix)) && cell.includes(':') ? cell.slice(cell.indexOf(':') + 1).trim() : '' })).filter(({ name }) => name);
  const labelColumns = named('rotulo'), routeColumns = named('roteiro'), groupColumn = header.findIndex(cell => ['grupos', 'grupo'].includes(key(cell)));

  const newFilters = [], newGroups = [], options = new Map(), members = new Map(), additions = new Map(), references = [];
  const extra = (sheets.find(other => key(other.name) === 'roteiros')?.rows || []).slice(1);
  function optionOf(name, option) {
    let filter = byName(filters, name) || byName(newFilters, name);
    if (!filter) newFilters.push(filter = { id: newId(), name: name.slice(0, 80), options: [] });
    const known = byName(filter.options, option) || byName(options.get(filter.id) || [], option);
    if (known) return [filter.id, known.id];
    const fresh = { id: newId(), name: option.slice(0, 120) };
    if (newFilters.includes(filter)) filter.options.push(fresh); else options.set(filter.id, [...(options.get(filter.id) || []), fresh]);
    return [filter.id, fresh.id];
  }
  function groupOf(name, ordered) {
    const same = group => isRoute(group) === ordered;
    let group = byName(groups.filter(same), name) || byName(newGroups.filter(same), name);
    if (!group) {
      const [, question = '', goal = ''] = (ordered && extra.find(row => key(row[0]) === key(name))) || [];
      newGroups.push(group = { id: newId(), name: name.slice(0, 80), color: colors[(groups.length + newGroups.length) % colors.length], ordered, question: question.slice(0, 1000), goal: goal.slice(0, 1000), sequence: [] });
    }
    return group;
  }

  const existing = finder(articles.map(item => [titleOf(item), doiOf(item.reference?.doi), item])), incoming = finder([]);
  let repeated = 0;
  const known = new Set();
  sheet.rows.slice(top + 1).forEach((row, i) => {
    const line = top + i + 2, cell = index => String(row[index] ?? '').trim(), data = Object.fromEntries(Object.keys(SYNONYMS).map(field => [field, at[field] < 0 ? '' : cell(at[field])]));
    if (!row.some(value => String(value ?? '').trim()) || data.title === EXAMPLE) return;
    if (!data.title) { warnings.push(`Linha ${line}: está sem título e fica de fora.`); return; }
    const long = Object.keys(LIMITS).find(field => data[field].length > LIMITS[field]);
    if (long) { warnings.push(`Linha ${line}: o texto de “${[...FIELDS, NOTE].find(([field]) => field === long)[1]}” é longo demais, e a leitura fica de fora.`); return; }
    data.doi = doiOf(data.doi);
    if (data.url && !/^https?:\/\/\S+$/i.test(data.url)) {
      if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(data.url)) data.url = `https://${data.url}`;
      else { warnings.push(`Linha ${line}: o link não é válido e fica em branco.`); data.url = ''; }
    }
    const placed = [];
    if (groupColumn >= 0) for (const name of splitNames(cell(groupColumn))) placed.push([groupOf(name, false), Infinity]);
    for (const { index, name } of routeColumns) { const text = cell(index); if (text) placed.push([groupOf(name, true), parseFloat(text.replace(',', '.')) || Infinity]); }
    let item = existing.find(data.title, data.doi), id = item?.id;
    if (item) known.add(id);
    else if ((id = incoming.find(data.title, data.doi))) { repeated += 1; warnings.push(`Linha ${line}: repete uma leitura desta mesma planilha.`); } else {
      const tags = {};
      for (const { index, name } of labelColumns) for (const option of splitNames(cell(index))) { const [filter, chosen] = optionOf(name, option); tags[filter] = [...new Set([...(tags[filter] || []), chosen])]; }
      id = newId();
      references.push({ id, ...data, code: '', tags, groups: [] });
      incoming.add(data.title, data.doi, id);
    }
    for (const [group, order] of placed) {
      if (!members.has(group.id)) members.set(group.id, new Map());
      if (!members.get(group.id).has(id)) members.get(group.id).set(id, order);
      const reference = references.find(other => other.id === id);
      if (reference) reference.groups = [...new Set([...reference.groups, group.id])];
      else if (!stateOf(id).groups.includes(group.id)) additions.set(id, [...new Set([...(additions.get(id) || []), group.id])]);
    }
  });

  const sequences = new Map(), arrival = group => [...(members.get(group.id) || new Map())].sort((a, b) => a[1] === b[1] ? 0 : a[1] - b[1]).map(([id]) => id);
  for (const group of newGroups) group.sequence = isRoute(group) ? arrival(group) : [];
  for (const group of groups.filter(isRoute)) {
    const current = inOrder(group, articles.filter(item => stateOf(item.id).groups.includes(group.id))).map(item => item.id), fresh = arrival(group).filter(id => !current.includes(id));
    if (fresh.length) sequences.set(group.id, [...current, ...fresh]);
  }
  if (references.length > 3000) throw new Error('A planilha tem mais de 3.000 leituras novas. Divida em partes menores.');
  return {
    list: { format: 'margem-lista', version: 1, filters: newFilters.filter(filter => filter.options.length), groups: newGroups, references },
    additions, options, sequences, warnings,
    summary: { fresh: references.length, known: known.size, repeated, notes: references.filter(reference => reference.note).length },
  };
}
