import { ARTIGOS, FICHAS, ROTULOS, GRUPOS, ESTADO, CONEXOES, MAPAS } from './demonstracao-dados.js';

const agora = () => new Date().toISOString();
const novoId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
const falha = (codigo, mensagem) => Object.assign(new Error(mensagem), { codigo, dados: {} });
const semDados = () => ({ favorite: false, groups: [], status: 'unread', progress: 0, scroll: 0, position: null, lastReadAt: null, pdfPage: null, notes: '', annotations: [] });

const artigos = new Map(ARTIGOS.map(a => [a.id, { modified: 1, documents: {}, ...a }]));
const estado = structuredClone(ESTADO), criacoes = structuredClone({ links: CONEXOES, maps: MAPAS, kinds: [] });
let fichas = structuredClone(FICHAS), rotulos = structuredClone(ROTULOS), grupos = structuredClone(GRUPOS);
let version = 1, relogio = 1;

const publicar = a => ({
  id: a.id, folder: a.title, folderUrl: null, hasText: Boolean(a.html), pdf: a.pdf ? { modified: a.modified, size: atob(a.pdf).length, url: null } : null,
  documents: Object.fromEntries(['fichamento', 'conteudo-llm'].map(tipo => [tipo, Boolean(a.documents[tipo])])),
  modified: a.modified, addedAt: a.addedAt || agora(), manifestTitle: a.title, isTranslation: false, fileUrl: null, originalUrl: null,
  language: a.language || 'pt', texts: a.html ? (a.texts || []).map(({ html, ...resto }) => ({ modified: 1, ...resto })) : [],
  support: (a.support || []).map(({ data, ...resto }) => ({ modified: 1, url: null, size: atob(data).length, ...resto })),
  metadata: a.metadata || null, needsMetadata: Boolean(a.html) && a.metadata?.modified !== a.modified,
});
const achar = id => artigos.get(id) || (() => { throw falha('ausente', 'Leitura não encontrada.'); })();
const mudou = () => { const previous = version++; return { previous, version }; };
const situacao = () => structuredClone({ groups: grupos, articles: estado.articles, settings: estado.settings, ...criacoes });
const documento = (a, tipo) => ({ text: a.documents[tipo] || '', version: `${tipo}-${a.id}-${a.versoes?.[tipo] || 0}`, updatedAt: a.documents[tipo] ? agora() : null });

function garantir(id) {
  const ficha = fichas.find(f => (f.articleId || f.id) === id);
  if (!artigos.has(id)) {
    if (!ficha) throw falha('ausente', 'Leitura não encontrada.');
    ficha.articleId = id;
    artigos.set(id, { id, title: ficha.title, modified: ++relogio, documents: {} });
    mudou();
  }
  return artigos.get(id);
}

const ACOES = {
  library: ({ known }) => ({ articles: [...artigos.values()].map(publicar), owner: 'visitante@exemplo.org', state: situacao(), warnings: [], version, lists: known === version ? null : { references: fichas, filters: rotulos } }),
  sync({ changes, settings, items = {} }) {
    for (const [tipo, lista] of Object.entries(items)) for (const { id, fields } of lista) {
      const item = criacoes[tipo].find(outro => outro.id === id) || criacoes[tipo][criacoes[tipo].push({ id }) - 1];
      for (const [nome, { value }] of Object.entries(fields)) if (value === null) delete item[nome]; else item[nome] = value;
      if (item.deleted && tipo !== 'kinds') criacoes[tipo] = criacoes[tipo].filter(outro => outro !== item);
    }
    for (const { id, fields = {}, notes, annotations } of changes) {
      const alvo = estado.articles[id] ||= semDados();
      for (const [nome, { value }] of Object.entries(fields)) alvo[nome] = value;
      if (notes) alvo.notes = notes.value;
      const { upsert = [], remove = [] } = annotations || {};
      alvo.annotations = alvo.annotations.filter(a => ![...upsert, ...remove].some(b => b.id === a.id)).concat(upsert);
    }
    for (const [nome, { value }] of Object.entries(settings)) estado.settings[nome] = value;
    return { state: situacao() };
  },
  article({ id, language }) {
    const a = achar(id), outro = language && a.texts.find(t => t.language === language);
    if (outro) return { html: outro.html, modified: outro.modified || 1, glossary: [], documents: {} };
    return { html: a.html, modified: a.modified, glossary: [], documents: { 'fichamento': documento(a, 'fichamento'), 'conteudo-llm': documento(a, 'conteudo-llm') } };
  },
  assets: ({ id, paths }) => ({ files: paths.map(path => achar(id).images?.[path] ? { path, url: null, ...achar(id).images[path] } : { path, missing: true }) }),
  metadata({ id, modified, metadata }) { const a = achar(id); a.metadata = { ...metadata, modified }; return publicar(a); },
  pdf({ id }) { const a = achar(id), size = atob(a.pdf).length; return { data: a.pdf, next: size, size, modified: a.modified }; },
  supportFile({ id, file }) { const { data, modified = 1 } = achar(id).support.find(a => a.file === file), size = atob(data).length; return { data, next: size, size, modified }; },
  removeFile({ id, file }) { const a = achar(id); for (const lista of ['texts', 'support']) a[lista] = (a[lista] || []).filter(x => x.file !== file); return publicar(a); },
  setLanguage({ id, language }) { const a = achar(id); a.language = language; return publicar(a); },
  createFolder: ({ id }) => ({ id: garantir(id).id, folderUrl: null }),
  uploadFile({ id, role, path, language, data }) {
    const a = garantir(id);
    const texto = () => new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
    const trocar = (lista, igual, novo) => { a[lista] = [...(a[lista] || []).filter(x => !igual(x)), { state: (a[lista] || []).find(igual)?.state || novoId(), ...novo, file: novoId(), modified: ++relogio }]; };
    if (role === 'original') a.pdf = data;
    else if (role === 'translation' && a.html && language && language !== (a.language || 'pt')) trocar('texts', t => t.language === language, { language, html: texto() });
    else if (role === 'support') trocar('support', x => x.name === path, { name: path, data });
    else if (role === 'translation') { a.html = texto(); if (language) a.language = language; }
    else if (role === 'image') (a.images ||= {})[path] = { data, type: `image/${path.split('.').pop().toLowerCase().replace('jpg', 'jpeg').replace('svg', 'svg+xml')}` };
    else { const tipo = role === 'reading' ? 'fichamento' : 'conteudo-llm'; a.documents[tipo] = texto(); (a.versoes ||= {})[tipo] = ++relogio; }
    if (role !== 'support') a.modified = ++relogio;
    return publicar(a);
  },
  document: ({ id, kind }) => documento(achar(id), kind),
  saveDocument({ id, kind, text }) { const a = achar(id); a.documents[kind] = text; (a.versoes ||= {})[kind] = ++relogio; return documento(a, kind); },
  createGroup({ group }) { const novo = { question: '', goal: '', ordered: false, sequence: [], ...group, id: novoId() }; grupos.push(novo); return { group: novo, state: situacao() }; },
  updateGroup({ id, group }) { grupos = grupos.map(g => g.id === id ? { ...g, ...group } : g); return { state: situacao() }; },
  deleteGroup({ id }) {
    grupos = grupos.filter(g => g.id !== id);
    for (const s of Object.values(estado.articles)) s.groups = s.groups.filter(g => g !== id);
    return { state: situacao() };
  },
  saveReference({ id, reference }) {
    const antes = fichas.find(f => f.id === id);
    const nova = { authors: '', source: '', url: '', doi: '', note: '', tags: {}, ...antes, ...reference, id: id || novoId(), addedAt: antes?.addedAt || agora(), updatedAt: agora() };
    fichas = antes ? fichas.map(f => f.id === id ? nova : f) : [...fichas, nova];
    return { reference: nova, ...mudou(), state: situacao() };
  },
  deleteReference({ id, files }) {
    const ficha = fichas.find(f => f.id === id), a = artigos.get(ficha.articleId);
    fichas = fichas.filter(f => f.id !== id);
    if (a && (files || !(a.html || a.pdf))) artigos.delete(a.id);
    return { removed: id, ...mudou(), state: situacao() };
  },
  saveFilter({ id, filter }) {
    const novo = { id: id || novoId(), name: filter.name.trim(), options: filter.options.map(o => ({ id: o.id || novoId(), name: o.name })) };
    rotulos = id ? rotulos.map(f => f.id === id ? novo : f) : [...rotulos, novo];
    return { filter: novo, ...mudou() };
  },
  deleteFilter({ id }) { rotulos = rotulos.filter(f => f.id !== id); return { removedFilter: id, ...mudou() }; },
  importList({ list }) {
    const novos = (lista, atuais) => (lista || []).filter(item => !atuais.some(a => a.id === item.id));
    const novas = novos(list.references, fichas), filtros = novos(list.filters, rotulos), colecoes = novos(list.groups, grupos);
    rotulos.push(...filtros);
    grupos.push(...colecoes.map(g => ({ question: '', goal: '', ordered: false, sequence: [], ...g })));
    for (const { groups = [], ...ficha } of novas) {
      fichas.push({ authors: '', source: '', url: '', doi: '', note: '', code: '', tags: {}, ...ficha, articleId: null, addedAt: agora(), updatedAt: agora() });
      if (groups.length) estado.articles[ficha.id] = { ...semDados(), groups };
    }
    mudou();
    return { references: novas.length, filters: filtros.length, groups: colecoes.length, repeated: (list.references || []).length - novas.length };
  },
};

export async function responder(acao, dados) {
  await new Promise(pronto => setTimeout(pronto, 80));
  if (!Object.hasOwn(ACOES, acao)) return {};
  return structuredClone(ACOES[acao](structuredClone(dados)));
}
