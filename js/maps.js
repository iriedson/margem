import { keyOf, linksOf, newId, resolve } from './links.js';

export const ALL = '0000000000000000';
export const pieceId = () => newId().slice(0, 10);
const pieces = (map, prefix) => Object.entries(map).filter(([name]) => name.startsWith(prefix));

export function graphOf(map, links, articles) {
  const blocks = new Map(), alias = new Map(), all = map.id === ALL;
  for (const [key, idea] of pieces(map, 'n:')) { blocks.set(key, { key, names: [key], idea, x: idea.x, y: idea.y }); alias.set(key, key); }
  const put = end => { const key = `r:${end.key}`; if (!blocks.has(key)) blocks.set(key, { key, names: [], end }); return blocks.get(key); };
  if (all) for (const link of links) { put(link.from); put(link.to); }
  for (const [name, place] of pieces(map, 'r:')) {
    const [id, file = null] = name.slice(2).split('/'), end = resolve({ id, file }, articles);
    if (!end || all && !blocks.has(`r:${end.key}`)) continue;
    const block = put(end);
    block.names.push(name); block.x ??= place.x; block.y ??= place.y;
    alias.set(name, block.key);
  }
  const edges = links.filter(link => blocks.has(`r:${link.from.key}`) && blocks.has(`r:${link.to.key}`))
    .map(link => ({ id: link.id, from: `r:${link.from.key}`, to: `r:${link.to.key}`, kind: link.kind, note: link.note || '', link }));
  for (const [name, edge] of pieces(map, 'e:')) {
    const from = alias.get(edge.from) || edge.from, to = alias.get(edge.to) || edge.to;
    if (from !== to && blocks.has(from) && blocks.has(to)) edges.push({ id: name, from, to, kind: edge.kind, note: edge.note, link: null });
  }
  return { blocks, edges };
}

export const placed = (blocks, places) => Object.fromEntries(blocks.filter(({ key }) => places.has(key)).map(({ key, names, idea }) => {
  const { x, y } = places.get(key);
  return [names[0] || key, { ...idea, x: Math.round(x), y: Math.round(y) }];
}));

export const removal = (map, key, names = [key]) => Object.fromEntries([...names.map(name => [name, null]), ...pieces(map, 'e:').filter(([, edge]) => names.includes(edge.from) || names.includes(edge.to)).map(([name]) => [name, null])]);

const hits = (a, b, gap) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;
export function freeSpot(near, size, taken, away = null) {
  const start = away && (away.x !== near.x || away.y !== near.y) ? Math.atan2(near.y - away.y, near.x - away.x) : 0;
  for (let ring = 0; ring < 14; ring++) for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const angle = start + turn * Math.PI / 4;
    const box = { ...size, x: near.x + Math.cos(angle) * ((near.w + size.w) / 2 + 90 + ring * 70), y: near.y + Math.sin(angle) * ((near.h + size.h) / 2 + 58 + ring * 60) };
    if (!taken.some(other => hits(box, other, 14))) return { x: Math.round(box.x), y: Math.round(box.y) };
  }
  return { x: near.x + 40, y: near.y + 40 };
}

export function arrange({ blocks, edges }, places, sizes, options) {
  const keys = [...blocks.keys()], result = new Map(keys.filter(key => places.has(key)).map(key => [key, places.get(key)]));
  if (!result.size) {
    const boxes = [...keys.map(key => sizes.get(key)), ...edges.map(edge => options?.texts?.get(edge.id) || { w: 14, h: 14 })];
    const ends = edges.map((edge, i) => [keys.length + i, keys.indexOf(edge.from), keys.indexOf(edge.to)]);
    const points = layout(boxes, ends.flatMap(([text, a, b]) => [[a, text], [text, b]]), { ...options, middles: ends });
    return new Map(keys.map((key, i) => [key, { x: Math.round(points[i].x), y: Math.round(points[i].y) }]));
  }
  const box = key => ({ ...result.get(key), ...sizes.get(key) }), waiting = keys.filter(key => !result.has(key));
  while (waiting.length) {
    const linked = key => edges.filter(edge => edge.from === key || edge.to === key).map(edge => edge.from === key ? edge.to : edge.from).find(other => result.has(other));
    const i = Math.max(0, waiting.findIndex(linked)), [key] = waiting.splice(i, 1), taken = [...result.keys()].map(box);
    const right = taken.reduce((a, b) => b.x + b.w / 2 > a.x + a.w / 2 ? b : a), near = linked(key) ? box(linked(key)) : right;
    result.set(key, freeSpot(near, sizes.get(key), taken));
  }
  return result;
}

export function layout(boxes, edges, { stretch = 1.4, gap = 20, middles = [] } = {}) {
  const n = boxes.length, k = 62;
  const points = boxes.map((_, i) => { const r = 30 * Math.sqrt(i + .5), a = i * 2.39996; return { x: r * Math.cos(a), y: r * Math.sin(a) }; });
  const rounds = n > 250 ? 90 : 320;
  for (let round = 0; round < rounds; round++) {
    const heat = 60 * (1 - round / rounds) + 1, force = points.map(point => ({ x: -point.x * .9, y: -point.y * .9 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = points[i].x - points[j].x || .1, dy = points[i].y - points[j].y || .1, d2 = Math.max(dx * dx + dy * dy, 1), push = k * k * 1.7 / d2;
      force[i].x += dx * push; force[i].y += dy * push; force[j].x -= dx * push; force[j].y -= dy * push;
    }
    for (const [i, j] of edges) {
      const dx = points[i].x - points[j].x, dy = points[i].y - points[j].y, pull = Math.hypot(dx, dy) / k * 2.4;
      force[i].x -= dx * pull; force[i].y -= dy * pull; force[j].x += dx * pull; force[j].y += dy * pull;
    }
    points.forEach((point, i) => { const size = Math.hypot(force[i].x, force[i].y) || 1, step = Math.min(size, heat) / size; point.x += force[i].x * step; point.y += force[i].y * step; });
  }
  for (const point of points) { point.x *= stretch; point.y /= Math.sqrt(stretch); }
  const texts = new Set(middles.map(([k]) => k));
  const center = () => { for (const [k, i, j] of middles) { points[k].x = (points[i].x + points[j].x) / 2; points[k].y = (points[i].y + points[j].y) / 2; } };
  const cover = (i, j, room) => {
    const dx = points[j].x - points[i].x, dy = points[j].y - points[i].y, ox = (boxes[i].w + boxes[j].w) / 2 + room - Math.abs(dx), oy = (boxes[i].h + boxes[j].h) / 2 + room - Math.abs(dy);
    return ox <= .5 || oy <= .5 ? null : ox < oy ? { x: (dx < 0 ? -1 : 1) * ox, y: 0 } : { x: 0, y: (dy < 0 ? -1 : 1) * oy };
  };
  const spread = (withTexts, limit = Infinity) => {
    let moved = false;
    if (withTexts) center();
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const text = texts.has(j), push = (!text || withTexts && !texts.has(i)) && cover(i, j, text ? 8 : gap);
      if (!push) continue;
      moved = true;
      const x = Math.max(-limit, Math.min(limit, push.x / 2)), y = Math.max(-limit, Math.min(limit, push.y / 2));
      points[i].x -= x; points[i].y -= y; points[j].x += x; points[j].y += y;
    }
    return moved;
  };
  if (texts.size) for (let round = 0; round < (n > 250 ? 25 : 80) && spread(true, 6); round++);
  for (let round = 0; round < 400 && spread(false); round++);
  if (texts.size) {
    const covered = () => { center(); let total = 0; for (const [k] of middles) for (let i = 0; i < n; i++) if (i < k && cover(i, k, texts.has(i) ? 0 : 4)) total++; return total; };
    const start = points.map(({ x, y }) => ({ x, y })), place = scale => points.forEach((point, i) => { point.x = start[i].x * scale; point.y = start[i].y * scale; });
    let best = [1, Infinity];
    for (const scale of [1, 1.12, 1.25, 1.4, 1.55, 1.7]) { place(scale); const total = covered(); if (total < best[1]) best = [scale, total]; if (!total) break; }
    place(best[0]);
    center();
  }
  return points;
}

export function startWith(items, { around = null, links = [] } = {}) {
  const result = {}, put = end => { const name = `r:${keyOf(end)}`; result[name] = {}; return name; };
  for (const item of items) put({ id: item.id });
  if (around) {
    const center = put({ id: around.id });
    for (const link of linksOf(links, around.id)) for (const end of [link.from, link.to]) put({ id: end.item.id, file: end.file?.state });
    for (const file of around.support || []) result[`e:${pieceId()}`] = { from: center, to: put({ id: around.id, file: file.state }), kind: '', note: '' };
  }
  return result;
}
