export const ESTADO_PADRAO = { favorite: false, groups: [], status: 'unread', progress: 0, scroll: 0, position: null, notes: '', annotations: [], lastReadAt: null, pdfPage: null };
export const vazio = () => ({ articles: {}, settings: {}, links: {}, maps: {}, kinds: {} });
const CRIACOES = ['links', 'maps', 'kinds'];

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PROXIMOS = { progress: .002, scroll: .002, position: .05 };
const mesmoValor = (nome, a, b) => igual(a, b) || (nome in PROXIMOS && typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= PROXIMOS[nome]);

export function estadoDoArtigo(base, pendente) {
  const estado = { ...ESTADO_PADRAO, ...base };
  if (!pendente) return estado;
  for (const [nome, campo] of Object.entries(pendente.fields)) estado[nome] = campo.value;
  if (pendente.notes) estado.notes = pendente.notes.value;
  const { upsert, remove } = pendente.annotations;
  estado.annotations = estado.annotations.filter(a => !(a.id in upsert) && !(a.id in remove)).concat(Object.values(upsert))
    .sort((a, b) => a.start - b.start);
  return estado;
}

export function registrar(base, pendente, patch, agora = Date.now()) {
  const atual = estadoDoArtigo(base, pendente);
  const novo = structuredClone(pendente || { fields: {}, notes: null, annotations: { upsert: {}, remove: {} } });
  const mudou = Object.keys(patch).filter(nome => nome !== 'annotations' && !mesmoValor(nome, patch[nome], atual[nome]));
  for (const nome of mudou) {
    if (nome === 'notes') novo.notes = { value: patch.notes, at: agora, base: pendente?.notes ? pendente.notes.base : base?.notes || '' };
    else novo.fields[nome] = { value: patch[nome], at: agora };
  }
  if (patch.annotations) {
    const antes = new Map(atual.annotations.map(a => [a.id, a]));
    for (const anotacao of patch.annotations) {
      if (!igual(antes.get(anotacao.id), anotacao)) { novo.annotations.upsert[anotacao.id] = anotacao; delete novo.annotations.remove[anotacao.id]; }
      antes.delete(anotacao.id);
    }
    for (const id of antes.keys()) { delete novo.annotations.upsert[id]; novo.annotations.remove[id] = agora; }
  }
  return novo;
}

export function verCriacoes(base = [], pendentes = {}, excluidos = false) {
  const itens = new Map(base.map(item => [item.id, { ...item }]));
  for (const [id, { fields }] of Object.entries(pendentes)) {
    const item = itens.get(id) || { id };
    for (const [nome, { value }] of Object.entries(fields)) if (value === null) delete item[nome]; else item[nome] = value;
    itens.set(id, item);
  }
  return [...itens.values()].filter(item => excluidos || !item.deleted);
}

export function registrarCriacao(base = [], pendentes = {}, id, patch, agora = Date.now()) {
  const atual = verCriacoes(base, pendentes, true).find(item => item.id === id) || {};
  const mudou = Object.entries(patch).filter(([nome, valor]) => !igual(valor, atual[nome] ?? null));
  if (!mudou.length) return pendentes;
  return { ...pendentes, [id]: { fields: { ...pendentes[id]?.fields, ...Object.fromEntries(mudou.map(([nome, value]) => [nome, { value, at: agora }])) } } };
}

export const estaVazio = p => !p || (!Object.keys(p.fields).length && !p.notes && !Object.keys(p.annotations.upsert).length && !Object.keys(p.annotations.remove).length);

export function contar(pendente) {
  return Object.values(pendente.articles).filter(p => !estaVazio(p)).length + (Object.keys(pendente.settings).length ? 1 : 0) + CRIACOES.reduce((n, tipo) => n + Object.keys(pendente[tipo] || {}).length, 0);
}

export function pacote(pendente) {
  const items = Object.fromEntries(CRIACOES.map(tipo => [tipo, Object.entries(pendente[tipo] || {}).map(([id, { fields }]) => ({ id, fields }))]).filter(([, lista]) => lista.length));
  return {
    ...(Object.keys(items).length ? { items } : {}),
    changes: Object.entries(pendente.articles).filter(([, p]) => !estaVazio(p)).map(([id, p]) => ({
      id, fields: p.fields, ...(p.notes ? { notes: p.notes } : {}),
      annotations: { upsert: Object.values(p.annotations.upsert), remove: Object.entries(p.annotations.remove).map(([nota, at]) => ({ id: nota, at })) },
    })),
    settings: pendente.settings,
  };
}

export function confirmar(pendente, enviado) {
  const resto = structuredClone(pendente);
  for (const [id, antes] of Object.entries(enviado.articles)) {
    const agora = resto.articles[id];
    if (!agora) continue;
    for (const nome of Object.keys(antes.fields)) if (igual(agora.fields[nome], antes.fields[nome])) delete agora.fields[nome];
    if (antes.notes && agora.notes) {
      if (igual(agora.notes, antes.notes)) agora.notes = null;
      else agora.notes.base = antes.notes.value;
    }
    for (const nota of Object.keys(antes.annotations.upsert)) if (igual(agora.annotations.upsert[nota], antes.annotations.upsert[nota])) delete agora.annotations.upsert[nota];
    for (const nota of Object.keys(antes.annotations.remove)) if (agora.annotations.remove[nota] === antes.annotations.remove[nota]) delete agora.annotations.remove[nota];
    if (estaVazio(agora)) delete resto.articles[id];
  }
  for (const nome of Object.keys(enviado.settings)) if (igual(resto.settings[nome], enviado.settings[nome])) delete resto.settings[nome];
  for (const tipo of CRIACOES) for (const [id, antes] of Object.entries(enviado[tipo] || {})) {
    const agora = resto[tipo]?.[id];
    if (!agora) continue;
    for (const nome of Object.keys(antes.fields)) if (igual(agora.fields[nome], antes.fields[nome])) delete agora.fields[nome];
    if (!Object.keys(agora.fields).length) delete resto[tipo][id];
  }
  return resto;
}
