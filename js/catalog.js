export const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

const PRONTOS = [
  { key: 'status', name: 'Situação', options: [{ id: 'unread', name: 'A ler' }, { id: 'reading', name: 'Em leitura' }, { id: 'done', name: 'Concluída' }] },
  { key: 'files', name: 'Arquivos', options: [{ id: 'text', name: 'Com texto' }, { id: 'pdf', name: 'Com PDF' }, { id: 'support', name: 'Com material de apoio' }, { id: 'none', name: 'Só a ficha' }] },
  { key: 'marks', name: 'Minhas marcações', options: [{ id: 'favorite', name: 'Favoritas' }, { id: 'notes', name: 'Com notas' }] },
];

export const marksOf = state => [...state.annotations, ...(state.otherAnnotations || [])];

export const hasFiles = item => item.hasText !== false || Boolean(item.pdf);

export const facetsOf = filters => [...PRONTOS, ...filters.map(filter => ({ key: filter.id, name: filter.name, options: filter.options, own: true }))];

export function valuesOf(item, state, key) {
  if (key === 'status') return [state.status];
  if (key === 'files') return [...(item.hasText !== false ? ['text'] : []), ...(item.pdf ? ['pdf'] : []), ...(item.support?.length ? ['support'] : []), ...(hasFiles(item) ? [] : ['none'])];
  if (key === 'marks') return [...(state.favorite ? ['favorite'] : []), ...(state.notes.trim() || marksOf(state).length ? ['notes'] : [])];
  return item.reference?.tags[key] || [];
}

export const matches = (item, state, selection, except = null) => Object.entries(selection)
  .every(([key, chosen]) => key === except || !chosen.length || valuesOf(item, state, key).some(value => chosen.includes(value)));

export function countOptions(items, stateOf, selection, facet) {
  const counts = Object.fromEntries(facet.options.map(option => [option.id, 0]));
  for (const item of items) {
    const state = stateOf(item.id);
    if (!matches(item, state, selection, facet.key)) continue;
    for (const value of valuesOf(item, state, facet.key)) if (value in counts) counts[value] += 1;
  }
  return counts;
}

export function cleanSelection(selection, facets) {
  const clean = {};
  for (const { key, options } of facets) {
    const chosen = (selection[key] || []).filter(id => options.some(option => option.id === id));
    if (chosen.length) clean[key] = chosen;
  }
  return clean;
}

export function searchText(item, state, groups, filters = []) {
  const r = item.reference;
  return normalize([
    item.title, item.authors, item.subtitle, item.excerpt, item.filename, state.notes,
    ...marksOf(state).flatMap(note => [note.quote, note.note]),
    ...state.groups.map(id => groups.find(group => group.id === id)?.name),
    ...(r ? [r.code, r.title, r.authors, r.source, r.doi, r.note,
      ...filters.flatMap(filter => filter.options.filter(option => r.tags[filter.id]?.includes(option.id)).map(option => option.name))] : []),
  ].filter(Boolean).join(' '));
}

export const matchesQuery = (text, query) => normalize(query).split(/\s+/).every(word => text.includes(word));

export function positionIn(group, item) {
  const sequence = group?.sequence || [];
  const found = sequence.findIndex(id => id === item.id || id === item.reference?.id);
  return found < 0 ? Infinity : found;
}

export function inOrder(group, items) {
  return items.map((item, index) => ({ item, index, position: positionIn(group, item) }))
    .sort((a, b) => a.position === b.position ? a.index - b.index : a.position - b.position).map(({ item }) => item);
}

export function suggestedOrder(items, stateOf, filters) {
  const [first] = filters;
  const rank = item => {
    const state = stateOf(item.id);
    const situation = { reading: 0, unread: 1, done: 2 }[state.status] ?? 1;
    const chosen = first ? first.options.findIndex(option => valuesOf(item, state, first.id).includes(option.id)) : -1;
    return [situation, hasFiles(item) ? 0 : 1, chosen < 0 ? 999 : chosen];
  };
  return items.map((item, index) => ({ item, key: [...rank(item), index] }))
    .sort((a, b) => { const i = a.key.findIndex((value, n) => value !== b.key[n]); return i < 0 ? 0 : a.key[i] - b.key[i]; }).map(({ item }) => item);
}

export const isRoute = group => Boolean(group?.ordered);

export function statusPatch(status) {
  if (status === 'done') return { status, progress: 1 };
  if (status === 'unread') return { status, progress: 0, scroll: 0, position: null, lastReadAt: null };
  return { status };
}
