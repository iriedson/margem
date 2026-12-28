const EXAMPLES = [
  { id: '00000000000000a1', name: 'Apoia', color: '#2f855a', line: 'solid', arrow: true, order: 1 },
  { id: '00000000000000a2', name: 'Contradiz', color: '#b8472f', line: 'dashed', arrow: false, order: 2 },
  { id: '00000000000000a3', name: 'Complementa', color: '#3f6fb0', line: 'solid', arrow: false, order: 3 },
];
const FORMER = { supports: '00000000000000a1', contradicts: '00000000000000a2', complements: '00000000000000a3' };
export const KIND_COLORS = ['#2f855a', '#b8472f', '#3f6fb0', '#b07b43', '#6f6a9c', '#a8457a', '#2b8a93', '#6b756f'];
export const LINES = [['solid', 'Contínua'], ['dashed', 'Tracejada'], ['dotted', 'Pontilhada']];
export const PLAIN = { id: '', name: '', color: '#6b756f', line: 'solid', arrow: false };

export function kindsOf(stored = []) {
  const kinds = new Map(EXAMPLES.map(kind => [kind.id, kind]));
  for (const kind of stored) kinds.set(kind.id, { ...kinds.get(kind.id), ...kind });
  return [...kinds.values()].filter(kind => !kind.deleted && kind.name).sort((a, b) => (a.order || 0) - (b.order || 0));
}
export const kindFor = (id, kinds) => kinds.find(kind => kind.id === (FORMER[id] || id)) || PLAIN;

export const keyOf = end => end.file ? `${end.id}/${end.file}` : end.id;
export const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(byte => byte.toString(16).padStart(2, '0')).join('');

export function resolve(end, articles) {
  const item = end?.id && (articles.find(a => a.id === end.id) || articles.find(a => a.reference?.id === end.id));
  if (!item) return null;
  const file = end.file && item.support?.find(support => support.state === end.file) || null;
  return { key: keyOf({ id: item.id, file: file?.state }), item, file };
}

export const resolved = (links, articles) => links.flatMap(link => {
  const from = resolve(link.ends?.from, articles), to = resolve(link.ends?.to, articles);
  return from && to && from.key !== to.key ? [{ ...link, from, to }] : [];
});

export const linksOf = (links, id) => links.filter(link => link.from.item.id === id || link.to.item.id === id);
