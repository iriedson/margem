import { isRoute } from './catalog.js';
import { PLAIN, kindFor, newId, resolve } from './links.js';
import { ALL, arrange, freeSpot, graphOf, pieceId, placed, removal, startWith } from './maps.js';
import { createMotion } from './motion.js';
import { createStage } from './stage.js';

const TYPING = 350;
const MANY = 45;
const MODE = 'margem-mapas-modo';

export function createMapsView(app, { dialog, heading, onSubmit, onConfirm }, view) {
  const { esc, icon } = app, { nameOf, endField, sample, lineOf, toned } = view;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const articles = () => app.library().articles, links = () => view.all();
  const maps = () => app.maps().filter(map => map.id !== ALL);
  const find = id => id === ALL ? { ...app.maps().find(map => map.id === ALL), id: ALL, title: 'Todas as conexões' } : app.maps().find(map => map.id === id);
  const drawing = map => graphOf(map, links(), articles());
  const titleOf = block => block.idea ? block.idea.text || 'Nova ideia' : nameOf(block.end);
  function subject(map) {
    if (map.scope?.type === 'group') { const group = app.groups().find(other => other.id === map.scope.id); return group && { group, name: group.name, kind: isRoute(group) ? 'Roteiro' : 'Grupo' }; }
    const end = map.scope?.type === 'reading' && resolve({ id: map.scope.id }, articles());
    return end ? { item: end.item, name: app.title(end.item), kind: 'Leitura' } : null;
  }
  const forGroup = group => maps().filter(map => subject(map)?.group?.id === group.id);
  const forItem = id => maps().filter(map => subject(map)?.item?.id === id || Object.keys(map).some(name => name.startsWith('r:') && resolve({ id: name.slice(2, 18) }, articles())?.item.id === id));

  function editMap({ map = null, scope = map?.scope || null } = {}) {
    let type = scope?.type || '', reading = scope?.type === 'reading' ? { id: scope.id, file: null } : null;
    const groups = route => app.groups().filter(group => isRoute(group) === route).map(group => `<option value="${esc(group.id)}" ${group.id === scope?.id ? 'selected' : ''}>${esc(group.name)}</option>`).join('');
    const element = dialog('record-dialog', map ? 'Editar mapa' : 'Novo mapa', `<form>${heading('Mapas', map ? 'Editar mapa' : 'Novo mapa')}
      <label class="field-label" for="map-title">Nome do mapa <small data-optional>opcional</small></label><input type="text" id="map-title" name="title" maxlength="200" autocomplete="off" value="${esc(map?.title || '')}">
      <div class="field-label" id="map-about">Sobre o que é</div><div class="filter-options" role="radiogroup" aria-labelledby="map-about">${[['', 'Tema livre'], ['group', 'Um grupo ou roteiro'], ['reading', 'Uma leitura']].map(([value, name]) => `<label class="filter-option"><input type="radio" name="type" value="${value}" ${value === type ? 'checked' : ''}><span>${name}</span></label>`).join('')}</div>
      <div data-reading></div>
      <div data-group>${app.groups().length ? `<label class="field-label" for="map-group">Grupo ou roteiro</label><select id="map-group">${groups(false) ? `<optgroup label="Grupos">${groups(false)}</optgroup>` : ''}${groups(true) ? `<optgroup label="Roteiros">${groups(true)}</optgroup>` : ''}</select>` : '<p class="record-empty">Você ainda não tem grupos nem roteiros.</p>'}</div>
      ${map ? '' : '<label class="route-ordered" data-start><input type="checkbox" name="start" checked><span><span data-start-name></span><small data-start-detail></small></span></label>'}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">${map ? '<button type="button" class="danger-text" data-delete>Excluir mapa</button>' : ''}<button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">${map ? 'Salvar' : 'Criar mapa'}</button></div></form>`);
    const form = element.querySelector('form'), field = element.querySelector('[data-reading]'), first = reading;
    const picker = endField(field, { label: 'Leitura', value: reading, onlyReadings: true, onChange: value => { reading = value; } });
    const show = () => {
      field.hidden = type !== 'reading';
      element.querySelector('[data-group]').hidden = type !== 'group';
      element.querySelector('[data-optional]').hidden = !type;
      const start = element.querySelector('[data-start]');
      if (!start) return;
      start.hidden = !type;
      start.querySelector('[data-start-name]').textContent = type === 'group' ? 'Começar com as leituras dele' : 'Começar com o que já está ligado a ela';
      start.querySelector('[data-start-detail]').textContent = type === 'group' ? 'As conexões que já existem entre elas aparecem junto.' : 'Entram as leituras conectadas e os materiais de apoio.';
    };
    element.addEventListener('change', event => { if (event.target.name === 'type') { type = event.target.value; show(); if (type === 'reading' && !reading) picker.focus(); } });
    element.guard.extra = () => JSON.stringify(reading) !== JSON.stringify(first);
    show();
    if (!type) form.elements.title.focus();
    onSubmit(element, async () => {
      const group = type === 'group' && app.groups().find(other => other.id === element.querySelector('select')?.value), item = type === 'reading' && reading && resolve(reading, articles())?.item;
      if (type === 'reading' && !item) throw new Error('Escolha a leitura.');
      if (type === 'group' && !group) throw new Error('Escolha o grupo ou roteiro.');
      const title = form.elements.title.value.trim() || (group ? group.name : item ? app.title(item).slice(0, 200) : '');
      if (!title) throw new Error('Dê um nome ao mapa.');
      const next = group ? { type: 'group', id: group.id } : item ? { type: 'reading', id: item.id } : null;
      if (map) { await app.saveMap(map.id, { title, scope: next }); element.close(); app.toast('Mapa atualizado.'); return; }
      const start = form.elements.start.checked, id = newId();
      const pieces = item ? startWith([item], start ? { around: item, links: links() } : {}) : startWith(group && start ? articles().filter(other => app.state(other.id).groups.includes(group.id)) : []);
      await app.saveMap(id, { title, scope: next, createdAt: new Date().toISOString(), ...pieces });
      element.close();
      app.openMap(id);
    });
    const remove = element.querySelector('[data-delete]');
    if (remove) onConfirm(remove, element, async () => { await app.saveMap(map.id, { deleted: true }); element.close(); app.openMap(null); app.toast('Mapa excluído. As leituras e as conexões entre elas continuam.'); });
  }

  function pick(use) {
    const element = dialog('record-dialog', 'Trazer uma leitura', `${heading('Mapa', 'Trazer uma leitura')}<div data-end></div>`);
    endField(element.querySelector('[data-end]'), { label: 'Leitura ou material de apoio', onChange: value => { element.close(); use(value); } }).focus();
  }

  let about = null, current = null;
  const map = () => current && find(current) || null;
  const openList = group => { about = group?.id || null; };
  function open(id) {
    flush();
    motion?.stop();
    if (id && about && subject(find(id) || {})?.group?.id !== about) about = null;
    current = id; stage = null; motion = null; selected = null; mode = null; picked = new Set(); history = []; hidden = new Set(); graph = null;
  }

  function headingOf() {
    const now = map(), group = app.groups().find(other => other.id === about);
    if (now) return { title: now.title, description: '', eyebrow: 'Mapa', actions: `<button type="button" class="secondary-button map-back" data-maps-list aria-label="Todos os mapas" title="Todos os mapas">${icon('back')}</button><div class="segmented" role="group" aria-label="Forma de ver"><button type="button" data-map-mode="mapa" aria-pressed="${!asList}">Mapa</button><button type="button" data-map-mode="lista" aria-pressed="${asList}">Lista</button></div><button type="button" class="secondary-button" data-map-undo aria-label="Desfazer" ${history.length ? '' : 'disabled'}>${icon('undo')}<span>Desfazer</span></button><button type="button" class="secondary-button" data-map-arrange aria-label="Organizar" title="Reorganiza os blocos sozinho">${icon('graph')}<span>Organizar</span></button>${now.id === ALL ? '' : `<button type="button" class="secondary-button map-edit" data-map-edit title="Nome, assunto e exclusão" aria-label="Editar nome e assunto do mapa">${icon('edit')}</button>`}` };
    return { title: 'Mapas', description: group ? `Mapas de “${group.name}”.` : 'Ligue leituras e ideias entre si, do seu jeito.', eyebrow: '', actions: `<button type="button" class="primary-button new-reading" data-new-map>${icon('plus')}Novo mapa</button>` };
  }

  const minis = new Map();
  function mini(one) {
    const found = drawing(one), blocks = [...found.blocks.values()], sign = JSON.stringify([blocks.map(({ key, x, y, idea }) => [key, x, y, idea?.color]), found.edges.map(({ from, to, kind }) => [from, to, kind]), app.kinds()]);
    if (minis.get(one.id)?.sign === sign) return minis.get(one.id).html;
    const size = { w: 150, h: 54 }, sizes = new Map(blocks.map(({ key }) => [key, size]));
    const places = arrange(found, new Map(blocks.filter(({ x }) => x !== undefined).map(({ key, x, y }) => [key, { x, y }])), sizes), spots = [...places.values()];
    const left = Math.min(0, ...spots.map(({ x }) => x)) - 95, top = Math.min(0, ...spots.map(({ y }) => y)) - 50, width = Math.max(300, ...spots.map(({ x }) => x + 95 - left)), height = Math.max(160, ...spots.map(({ y }) => y + 50 - top));
    const html = `<svg class="map-mini" viewBox="${left} ${top} ${width} ${height}" aria-hidden="true">${found.edges.map(edge => { const a = places.get(edge.from), b = places.get(edge.to), kind = kindFor(edge.kind, app.kinds()); return `<path ${toned(kind)} d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`; }).join('')}${blocks.map(({ key, idea }) => { const { x, y } = places.get(key); return `<rect class="${idea ? 'is-idea' : ''}" ${idea?.color ? `style="--tone:${app.color(idea.color)}"` : ''} x="${x - 75}" y="${y - 27}" width="150" height="54" rx="${idea ? 27 : 12}"/>`; }).join('')}</svg>`;
    minis.set(one.id, { sign, html });
    return html;
  }
  const details = one => {
    const { blocks, edges } = drawing(one), ideas = [...blocks.values()].filter(block => block.idea).length, readings = blocks.size - ideas;
    return [ideas && plural(ideas, 'ideia', 'ideias'), readings && plural(readings, 'leitura', 'leituras'), edges.length && view.count(edges.length)].filter(Boolean).join(' · ') || 'Ainda vazio';
  };
  const newest = list => [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  function card(one) {
    const of = one.id !== ALL && subject(one);
    return `<button type="button" class="map-card" data-map="${esc(one.id)}">${mini(one)}<span class="map-card-text"><strong>${esc(one.title)}</strong><small>${of ? `${of.kind}${of.name === one.title ? '' : `: ${esc(of.name)}`} · ` : ''}${details(one)}</small></span></button>`;
  }
  function listPage(root) {
    const group = app.groups().find(other => other.id === about), list = newest(group ? forGroup(group) : maps()), linked = !group && links().length;
    const html = `<div class="map-cards">${list.map(card).join('')}${linked ? card(find(ALL)) : ''}</div>${list.length ? '' : `<div class="empty-state"><div class="empty-icon">${icon('map')}</div><h2>${group ? 'Nenhum mapa por aqui ainda' : 'Seu primeiro mapa'}</h2><p>Traga leituras, escreva ideias e ligue o que se apoia, se contradiz ou tem a ver. Você cria os tipos de ligação que quiser e arrasta tudo para onde fizer sentido.</p><button type="button" class="primary-button" data-new-map>${icon('plus')}Novo mapa</button></div>`}${group ? '<button type="button" class="text-button map-all" data-maps-list>Ver todos os mapas</button>' : ''}`;
    if (root.dataset.shown !== html) { root.dataset.shown = html; root.innerHTML = html; }
  }

  function bindRecord(container, id, leaveTo) {
    container.innerHTML = `${forItem(id).length ? `<ul class="link-list">${newest(forItem(id)).map(one => `<li><button type="button" class="link-row" data-map="${esc(one.id)}"><span class="file-icon">${icon('map')}</span><span class="file-text"><strong>${esc(one.title)}</strong><small>${details(one)}</small></span>${icon('next')}</button></li>`).join('')}</ul>` : ''}<button type="button" class="text-button" data-add>${icon('plus')}Novo mapa desta leitura</button>`;
    container.addEventListener('click', event => {
      const chosen = event.target.closest('[data-map]');
      if (chosen) leaveTo(() => app.openMap(chosen.dataset.map));
      if (event.target.closest('[data-add]')) leaveTo(() => editMap({ scope: { type: 'reading', id } }));
    });
  }

  let stage = null, motion = null, graph = null, selected = null, mode = null, history = [], hidden = new Set(), typing = null, panelFor = null, unseen = false;
  let bodies = new Map(), tags = new Map(), origin = new Map(), asList = false, grown = false, picked = new Set();
  try { asList = localStorage.getItem(MODE) === 'lista'; } catch {}

  function commit(steps, { merge = false } = {}) {
    const back = steps.map(([type, id, patch, before]) => {
      const now = (type === 'links' ? app.links() : app.maps()).find(item => item.id === id) || {};
      return [type, id, before || (patch.deleted ? { ...Object.fromEntries(Object.entries(now).filter(([name]) => name !== 'id')), deleted: false } : null) || Object.fromEntries(Object.keys(patch).map(name => [name, now[name] ?? (name === 'deleted' ? false : null)]))];
    });
    const sign = merge && JSON.stringify(steps.map(([type, id, patch]) => [type, id, Object.keys(patch)]));
    if (!sign || history.at(-1)?.sign !== sign) history = [...history, { back, sign, selected }].slice(-60);
    for (const [type, id, patch] of steps) if (Object.keys(patch).length) save(type, id, patch);
  }
  const save = (type, id, patch) => (type === 'links' ? app.saveLink : app.saveMap)(id, patch).catch(error => app.toast(error.message));
  function flush() {
    if (!typing) return;
    clearTimeout(typing.timer);
    const { save: write } = typing;
    typing = null;
    write();
  }
  function undo() {
    flush();
    const last = history.pop();
    if (!last) return;
    for (const [type, id, before] of [...last.back].reverse()) save(type, id, before);
    select(last.selected);
  }
  function places(changed = []) {
    if (!bodies.size || asList) return [{}, {}];
    const list = [...graph.blocks.values()].filter(block => bodies.has(block.key) && (block.x === undefined || changed.includes(block.key)));
    return [placed(list, bodies), placed(list, new Map(list.map(({ key }) => [key, origin.get(key) || bodies.get(key)])))];
  }

  const linkable = key => { const { end } = graph.blocks.get(key); return end && { id: end.item.id, file: end.file?.state || null }; };
  function tie(from, to) {
    const a = linkable(from), b = linkable(to);
    if (a && b) { const id = newId(); return [id, ['links', id, { ends: { from: a, to: b }, kind: '', note: '', createdAt: new Date().toISOString() }, { deleted: true }]]; }
    const id = `e:${pieceId()}`;
    return [id, ['maps', current, { [id]: { from, to, kind: '', note: '' } }]];
  }
  function spotFor(from) {
    if (!stage || asList) return {};
    const size = { w: 170, h: 50 }, taken = [...bodies.values()], near = from && bodies.get(from);
    if (!near) { const { x, y } = stage.middle(); return taken.some(box => Math.abs(box.x - x) < (box.w + size.w) / 2 && Math.abs(box.y - y) < (box.h + size.h) / 2) ? freeSpot({ x, y, w: 0, h: 0 }, size, taken) : { x: Math.round(x), y: Math.round(y) }; }
    const around = graph.edges.filter(edge => edge.from === from || edge.to === from).map(edge => bodies.get(edge.from === from ? edge.to : edge.from)).filter(Boolean);
    const away = around.length ? { x: around.reduce((sum, box) => sum + box.x, 0) / around.length, y: around.reduce((sum, box) => sum + box.y, 0) / around.length } : null;
    return freeSpot(near, size, taken, away);
  }
  function addIdea(from = null) {
    flush();
    const key = `n:${pieceId()}`, [now, before] = places();
    const patch = { ...now, [key]: { text: '', note: '', color: '', ...spotFor(from) } }, past = { ...before, [key]: null };
    if (from) { const edge = `e:${pieceId()}`; patch[edge] = { from, to: key, kind: '', note: '' }; past[edge] = null; }
    commit([['maps', current, patch, past]]);
    select({ node: key }, { write: true });
  }
  function addReading(from = null) {
    pick(value => {
      flush();
      const end = resolve(value, articles()), key = `r:${end.key}`, steps = [], known = graph.blocks.has(key), [now, before] = places();
      if (known && !from) { app.toast('Esta leitura já está no mapa.'); select({ node: key }); return; }
      if (from === key) return;
      if (!known && current !== ALL) steps.push(['maps', current, { ...now, [key]: spotFor(from) }, { ...before, [key]: null }]);
      if (from && !graph.edges.some(edge => [edge.from, edge.to].includes(from) && [edge.from, edge.to].includes(key))) {
        graph.blocks.set(key, graph.blocks.get(key) || { key, names: [], end });
        steps.push(tie(from, key)[1]);
      }
      if (steps.length) commit(steps);
      select({ node: key });
    });
  }
  function choose(key) {
    if (mode.pick) { if (!picked.delete(key)) picked.add(key); draw(); return; }
    if (!mode.from) { mode = { from: key }; draw(); return; }
    const { from } = mode;
    if (from === key) return;
    mode = null;
    const twin = graph.edges.find(edge => [edge.from, edge.to].includes(from) && [edge.from, edge.to].includes(key) && !edge.kind && !edge.note);
    if (twin) { select({ edge: twin.id }); return; }
    const [id, step] = tie(from, key);
    hidden.delete('');
    commit([step]);
    select({ edge: id });
  }
  function removeBlock(key) {
    const block = graph.blocks.get(key);
    if (current === ALL) { app.toast('Aqui aparecem as leituras que têm conexão. Para tirar uma, exclua as conexões dela.'); return; }
    flush();
    const wanted = graph.edges.some(edge => edge.link && [edge.from, edge.to].includes(key));
    commit([['maps', current, removal(find(current), key, [key, ...block.names])]]);
    select(null);
    app.toast(block.idea ? 'Ideia retirada. Use Desfazer para voltar.' : `Retirada do mapa. A leitura${wanted ? ' e as conexões dela continuam' : ' continua'} na biblioteca.`);
  }
  const edgeOf = id => graph?.edges.find(edge => edge.id === id);
  function change(edge, patch, options) {
    if (edge.link) commit([['links', edge.id, patch]], options);
    else commit([['maps', current, { [edge.id]: { ...find(current)[edge.id], ...patch } }]], options);
  }
  function removeEdge(id) {
    flush();
    const edge = edgeOf(id);
    commit([edge.link ? ['links', id, { deleted: true }] : ['maps', current, { [id]: null }]]);
    select(null);
    app.toast(edge.link ? 'Conexão excluída da biblioteca. Use Desfazer para voltar.' : 'Ligação excluída. Use Desfazer para voltar.');
  }
  function tidy() {
    flush();
    if (!graph?.blocks.size) return;
    if (asList) setMode(false);
    motion.stop();
    const before = new Map([...bodies].map(([key, { x, y }]) => [key, { x, y }])), next = arrange(graph, new Map(), bodies, { texts: tags, stretch: stage.root.clientWidth > 760 ? 1.5 : .8 }), list = [...graph.blocks.values()];
    commit([['maps', current, placed(list, next), placed(list, before)]]);
    const spots = [...bodies].map(([key, box]) => ({ ...box, ...next.get(key) }));
    stage.setBounds(edges(spots));
    stage.fit(true);
  }

  const edges = boxes => ({ left: Math.min(...boxes.map(b => b.x - b.w / 2)), top: Math.min(...boxes.map(b => b.y - b.h / 2)), right: Math.max(...boxes.map(b => b.x + b.w / 2)), bottom: Math.max(...boxes.map(b => b.y + b.h / 2)) });
  function border(box, to) {
    const dx = to.x - box.x, dy = to.y - box.y, t = Math.min((box.w / 2 + 4) / Math.abs(dx || .01), (box.h / 2 + 4) / Math.abs(dy || .01), 1);
    return { x: box.x + dx * t, y: box.y + dy * t };
  }
  function paint() {
    for (const { el, x, y, w, h } of bodies.values()) el.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px)`;
    for (const { el, line, tip, a, b, x, y, w, h } of tags.values()) {
      el.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px)`;
      const start = border(a, { x: 2 * x - (a.x + b.x) / 2, y: 2 * y - (a.y + b.y) / 2 }), end = border(b, { x: 2 * x - (a.x + b.x) / 2, y: 2 * y - (a.y + b.y) / 2 });
      const cx = 2 * x - (start.x + end.x) / 2, cy = 2 * y - (start.y + end.y) / 2;
      const long = Math.hypot(end.x - cx, end.y - cy) || 1, ux = (end.x - cx) / long, uy = (end.y - cy) / long, cut = tip.isConnected ? 9 : 0;
      line.setAttribute('d', `M${start.x.toFixed(1)} ${start.y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${(end.x - ux * cut).toFixed(1)} ${(end.y - uy * cut).toFixed(1)}`);
      if (cut) tip.setAttribute('d', `M${end.x.toFixed(1)} ${end.y.toFixed(1)}l${(-ux * 13 - uy * 5.5).toFixed(1)} ${(-uy * 13 + ux * 5.5).toFixed(1)} ${(uy * 11).toFixed(1)} ${(-ux * 11).toFixed(1)}Z`);
    }
    if (bodies.size) stage.setBounds(edges([...bodies.values(), ...tags.values()]));
  }
  const shape = name => document.createElementNS('http://www.w3.org/2000/svg', name);
  function write(el, className, html, kind = null) {
    const line = kind && lineOf(kind), name = line ? `${className} ${line.name}` : className, fresh = el.classList.contains('is-new') ? ' is-new' : '';
    if (el.className !== name + fresh) el.className = name + fresh;
    if (line) el.style.setProperty('--kind', line.color);
    if (el.shown === html) return false;
    el.shown = html;
    el.innerHTML = html;
    return true;
  }

  function drawStage(root) {
    if (!stage || !root.contains(stage.root)) {
      root.innerHTML = '<div class="link-graph map-graph" tabindex="-1"></div>';
      bodies = new Map(); tags = new Map();
      stage = createStage(root.firstElementChild, { icon, label: 'Mapa. Arraste os blocos, ou use as setas para andar entre eles e Shift com as setas para mover.', readable: .74, grab: target => {
        const body = (!mode || mode.pick) && bodies.get(target.closest('[data-block]')?.dataset.block);
        return body && { start: () => { flush(); origin = new Map([...bodies].map(([key, { x, y }]) => [key, { x, y }])); motion.grab(body, picked.has(body.key) ? [...picked].map(key => bodies.get(key)) : [body]); return body; }, move: motion.drag, end: motion.drop };
      } });
      motion = createMotion({ paint, settled: keys => { flush(); const [now, before] = places(keys); origin = new Map(); commit([['maps', current, now, before]]); } });
      stage.root.addEventListener('keydown', keyboard);
      stage.root.addEventListener('dblclick', event => { const key = event.target.closest('[data-block]')?.dataset.block; if (key && !mode && graph.blocks.get(key)?.end) openEnd(key); });
      unseen = true;
    }
    if (!stage.root.clientWidth) return;
    const kinds = app.kinds(), shown = graph.edges.filter(edge => !hidden.has(kindFor(edge.kind, kinds).id)), few = shown.length <= MANY;
    const typed = selected?.node && !bodies.get(selected.node)?.fresh && bodies.get(selected.node), stale = [], group = current !== ALL && subject(map())?.group, wide = stage.root.clientWidth > 760, first = !bodies.size;
    for (const [key, { el }] of bodies) if (!graph.blocks.has(key)) { el.remove(); bodies.delete(key); }
    const near = current === ALL && selected && new Set(shown.filter(edge => selected.edge ? edge.id === selected.edge : [edge.from, edge.to].includes(selected.node)).flatMap(edge => [edge.id, edge.from, edge.to]));
    for (const [key, block] of graph.blocks) {
      let body = bodies.get(key);
      if (!body) { body = { key, el: document.createElement('button'), fresh: true }; body.el.type = 'button'; body.el.dataset.block = key; stage.nodes.append(body.el); bodies.set(key, body); }
      const { idea, end } = block, blank = idea && !idea.text;
      const look = `map-node ${idea ? 'is-idea' : end.file ? 'is-file' : ''} ${idea?.color ? 'has-tone' : ''} ${blank ? 'is-blank' : ''} ${picked.has(key) || !mode && selected?.node === key || mode?.from === key ? 'is-selected' : ''} ${near && !near.has(key) ? 'is-dim' : ''} ${group && end && !app.state(end.item.id).groups.includes(group.id) ? 'is-outside' : ''}`.replace(/ +/g, ' ').trim();
      if (idea?.color) body.el.style.setProperty('--tone', app.color(idea.color));
      if (write(body.el, look, `${idea ? '' : icon(end.file ? 'clip' : 'file')}<span><span class="map-text">${esc(titleOf(block))}</span>${idea?.note ? `<small>${esc(idea.note)}</small>` : ''}</span>`)) stale.push(body);
    }
    const ids = new Set(shown.map(edge => edge.id));
    for (const [id, tag] of tags) if (!ids.has(id)) { tag.el.remove(); tag.group.remove(); tags.delete(id); }
    for (const edge of shown) {
      let tag = tags.get(edge.id);
      if (!tag) {
        tag = { id: edge.id, el: document.createElement('button'), group: shape('g'), line: shape('path'), tip: shape('path'), vx: 0, vy: 0, fresh: true };
        tag.el.type = 'button'; tag.el.dataset.edge = edge.id; tag.tip.setAttribute('class', 'arrow');
        tag.group.append(tag.line);
        stage.lines.append(tag.group); stage.nodes.append(tag.el); tags.set(edge.id, tag);
      }
      const kind = kindFor(edge.kind, kinds), text = few && (kind.id || edge.note), dim = near && !near.has(edge.id) ? ' is-dim' : '';
      if (write(tag.el, `graph-edge${text ? '' : ' is-dot'}${selected?.edge === edge.id ? ' is-selected' : ''}${dim}`, text ? `${kind.id ? `<strong>${esc(kind.name)}</strong>` : ''}${edge.note ? `<span>${esc(edge.note)}</span>` : ''}` : '', kind)) stale.push(tag);
      tag.el.setAttribute('aria-label', `${titleOf(graph.blocks.get(edge.from))}, ${kind.name || 'tem ligação com'}, ${titleOf(graph.blocks.get(edge.to))}. ${edge.note}`);
      const line = lineOf(kind);
      tag.group.setAttribute('class', line.name + dim); tag.group.style.setProperty('--kind', line.color);
      if (kind.arrow) tag.group.append(tag.tip); else tag.tip.remove();
      tag.a = bodies.get(edge.from); tag.b = bodies.get(edge.to);
    }
    for (const body of stale) { body.w = body.el.offsetWidth; body.h = body.el.offsetHeight; }
    grown = Boolean(typed) && stale.includes(typed);
    const known = new Map([...graph.blocks].flatMap(([key, { x, y }]) => { const body = bodies.get(key); return body.fresh ? x === undefined ? [] : [[key, { x, y }]] : [[key, body.goal || { x: body.x, y: body.y }]]; }));
    const spots = arrange(graph, known, bodies, { texts: tags, stretch: wide ? 1.5 : .8 });
    for (const [key, body] of bodies) {
      const { x, y } = graph.blocks.get(key);
      if (body.fresh) { Object.assign(body, spots.get(key), { fresh: false }); if (!first) body.el.classList.add('is-new'); }
      else if (x !== undefined && !motion.busy && Math.hypot(x - body.x, y - body.y) > 1) body.goal = { x, y };
    }
    let i = 0;
    for (const tag of tags.values()) { i++; if (tag.fresh) Object.assign(tag, { x: (tag.a.x + tag.b.x) / 2 + (i % 3 - 1) * 2, y: (tag.a.y + tag.b.y) / 2 + (i % 5 - 2) * 2, fresh: false }); }
    motion.set([...bodies.values()], [...tags.values()]);
    if (first || unseen) motion.relax(240); else motion.wake();
    if (unseen && bodies.size) {
      const degree = key => graph.edges.filter(edge => edge.from === key || edge.to === key).length, hub = [...bodies.keys()].reduce((best, key) => degree(key) > degree(best) ? key : best);
      stage.fit(false, bodies.get(hub));
    }
    unseen = false;
  }

  function drawList(root) {
    const kinds = app.kinds(), blocks = [...graph.blocks.values()].sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'pt-BR'));
    const html = `<ul class="map-list">${blocks.map(block => {
      const near = graph.edges.filter(edge => [edge.from, edge.to].includes(block.key) && !hidden.has(kindFor(edge.kind, kinds).id));
      return `<li><button type="button" class="link-row ${selected?.node === block.key ? 'is-selected' : ''}" data-block="${esc(block.key)}"><span class="file-icon">${icon(block.idea ? 'idea' : block.end.file ? 'clip' : 'file')}</span><span class="file-text"><strong>${esc(titleOf(block))}</strong>${block.idea?.note ? `<small>${esc(block.idea.note)}</small>` : ''}</span></button>${near.length ? rows(near, block) : ''}</li>`;
    }).join('')}</ul>`;
    if (root.dataset.list === html) return;
    const focused = document.activeElement?.closest('.map-list') && { ...document.activeElement.dataset };
    root.innerHTML = root.dataset.list = html;
    if (focused?.block) root.querySelector(`[data-block="${CSS.escape(focused.block)}"]`)?.focus({ preventScroll: true });
  }
  const rows = (near, block) => `<ul class="link-list">${near.map(edge => { const incoming = edge.to === block.key; return view.row(edge, titleOf(graph.blocks.get(incoming ? edge.from : edge.to)), { incoming, here: block.idea ? 'esta ideia' : block.end.file ? 'este material' : 'esta leitura' }); }).join('')}</ul>`;

  function toolbar(root, legend) {
    const kinds = app.kinds(), used = [...kinds, { ...PLAIN, name: 'Sem tipo' }].map(kind => [kind, graph.edges.filter(edge => kindFor(edge.kind, kinds).id === kind.id).length]).filter(([, n]) => n);
    const html = `${current === ALL ? `<button type="button" class="primary-button" data-tool="link">${icon('plus')}Nova conexão</button>` : `<button type="button" class="primary-button" data-tool="idea">${icon('plus')}Ideia</button><button type="button" class="secondary-button" data-tool="reading">${icon('plus')}Leitura</button><button type="button" class="secondary-button" data-tool="tie" ${graph.blocks.size > 1 ? '' : 'disabled'}>${icon('link')}Conectar</button>`}${asList ? '' : `<button type="button" class="secondary-button" data-tool="pick" aria-pressed="${Boolean(mode?.pick)}" title="Escolher vários blocos para mover juntos" ${graph.blocks.size > 1 ? '' : 'disabled'}>${icon('select')}Selecionar</button>`}`;
    const kindsHtml = `      ${used.map(([kind, n]) => `<button type="button" data-kind="${esc(kind.id)}" aria-pressed="${!hidden.has(kind.id)}" title="Mostrar ou esconder">${sample(kind)}${esc(kind.name)} <small>${n}</small></button>`).join('')}<button type="button" class="legend-edit" data-tool="kinds">${icon('edit')}Tipos de conexão</button>`;
    for (const [element, next] of [[root, html], [legend, kindsHtml]]) {
      if (element.dataset.shown === next) continue;
      const { tool, kind } = element.contains(document.activeElement) ? document.activeElement.dataset : {}, left = element.scrollLeft;
      element.innerHTML = element.dataset.shown = next;
      element.scrollLeft = left;
      element.querySelector(tool ? `[data-tool="${tool}"]` : kind !== undefined ? `[data-kind="${kind}"]` : '[data-none]')?.focus();
    }
  }

  function setMode(list) {
    asList = list;
    try { localStorage.setItem(MODE, list ? 'lista' : 'mapa'); } catch {}
    motion?.stop();
    stage = null; motion = null; bodies = new Map(); tags = new Map(); mode = null;
    draw();
  }

  function draw() {
    const root = page.root;
    if (!root || !map()) return;
    if (!root.querySelector('.map-body')) {
      root.dataset.shown = 'mapa';
      root.innerHTML = '<div class="map-adds"></div><div class="link-legend" role="group" aria-label="Tipos de conexão"></div><div class="link-body map-body"><div class="map-content"></div><div class="map-empty" hidden></div><div class="map-mode" role="status" hidden></div><aside class="link-detail map-panel" aria-label="Detalhes" hidden></aside></div>';
      panelFor = null; stage = null; bodies = new Map(); tags = new Map();
    }
    graph = drawing(map());
    if (selected && !(selected.node ? graph.blocks.has(selected.node) : edgeOf(selected.edge))) selected = null;
    if (mode?.from && !graph.blocks.has(mode.from)) mode = null;
    if (!mode?.pick) picked.clear();
    for (const key of picked) if (!graph.blocks.has(key)) picked.delete(key);
    const [bar, legend, body] = root.children, [content, empty] = body.children;
    toolbar(bar, legend);
    body.classList.toggle('is-list', asList);
    if (asList) drawList(content); else { delete content.dataset.list; drawStage(content); }
    empty.hidden = graph.blocks.size > 0;
    if (!empty.hidden) empty.innerHTML = current === ALL ? '<strong>Nenhuma conexão ainda</strong><p>Conecte duas leituras e elas aparecem aqui.</p>' : '<strong>Comece por uma ideia ou por uma leitura</strong><p>Depois ligue uma à outra e arraste para onde quiser.</p>';
    panel(body);
    const aside = body.querySelector('.map-panel');
    if (grown && !aside.hidden) reveal(bodies.get(selected.node), aside);
  }

  function panel(root) {
    const aside = root.querySelector('.map-panel'), banner = root.querySelector('.map-mode'), undoing = document.querySelector('[data-map-undo]');
    if (undoing) undoing.disabled = !history.length;
    banner.hidden = !mode;
    const advice = mode?.pick ? picked.size > 1 ? `${picked.size} blocos escolhidos. Arraste um deles para mover todos.` : 'Toque nos blocos que você quer mover juntos.' : mode?.from ? 'Agora toque no outro bloco.' : 'Toque no primeiro bloco.';
    banner.innerHTML = mode ? `<span>${advice}</span><button type="button" class="text-button" data-cancel-mode>${mode.pick ? 'Concluir' : 'Cancelar'}</button>` : '';
    root.classList.toggle('is-choosing', Boolean(mode) && !mode.pick);
    aside.hidden = !selected || Boolean(mode);
    if (aside.hidden) { panelFor = null; return; }
    const block = selected.node && graph.blocks.get(selected.node), edge = selected.edge && edgeOf(selected.edge), near = block ? graph.edges.filter(other => [other.from, other.to].includes(block.key)) : [];
    const sign = JSON.stringify([current, selected, app.kinds(), block && [block.idea?.color, block.end && titleOf(block), near.map(({ id, kind, note, from, to }) => [id, kind, note, titleOf(graph.blocks.get(from)), titleOf(graph.blocks.get(to))].map((value, i) => i > 2 && block.idea && [from, to][i - 3] === block.key ? '' : value))], edge && [edge.kind, edge.from, edge.to]]);
    if (sign === panelFor) {
      for (const input of aside.querySelectorAll('textarea')) if (input !== document.activeElement && !typing) input.value = (block?.idea || edge)[input.name];
      return;
    }
    const top = panelFor && JSON.parse(panelFor)[1]?.node === selected.node ? aside.scrollTop : 0;
    panelFor = sign;
    const close = `<button type="button" class="icon-button" data-unselect aria-label="Fechar">${icon('close')}</button>`, act = (action, glyph, text, look = 'secondary') => `<button type="button" class="${look}-button" data-act="${action}">${icon(glyph)}${text}</button>`;
    if (edge) {
      const end = key => { const other = graph.blocks.get(key); return `<button type="button" class="link-end" data-block="${esc(key)}">${icon(other.idea ? 'idea' : other.end.file ? 'clip' : 'file')}<span>${esc(titleOf(other))}</span></button>`; }, kind = kindFor(edge.kind, app.kinds());
      aside.innerHTML = `<header><h2>Conexão</h2>${close}</header>${end(edge.from)}<p class="link-word">${sample(kind)}${kind.arrow ? '<button type="button" class="text-button" data-act="swap">Inverter o sentido</button>' : ''}</p>${end(edge.to)}
        <div class="field-label">Tipo</div>${view.kindChips(edge.kind, 'edge-kind')}
        <label class="field-label" for="map-note">Observação</label><textarea id="map-note" name="note" rows="2" maxlength="20000" placeholder="Por que elas se ligam?">${esc(edge.note)}</textarea>
        ${edge.link ? '<p class="help-note">Esta conexão é das duas leituras: aparece na ficha delas e em todos os mapas em que estão juntas.</p>' : ''}
        <button type="button" class="danger-text" data-act="remove-edge">Excluir conexão</button>`;
    } else {
      const { idea, end } = block, connect = `<div class="link-actions">${act('tie', 'link', 'Conectar')}${current === ALL ? '' : act('idea', 'plus', 'Ideia')}${act('reading', 'plus', 'Leitura')}</div>`;
      aside.innerHTML = `${idea ? `<header><h2>Ideia</h2>${close}</header><textarea name="text" rows="1" maxlength="5000" aria-label="Texto da ideia" placeholder="Escreva a ideia">${esc(idea.text)}</textarea>${connect}
        <label class="field-label" for="map-note">Nota</label><textarea id="map-note" name="note" rows="1" maxlength="20000" placeholder="Opcional">${esc(idea.note)}</textarea>
        <div class="map-colors" role="group" aria-label="Cor da ideia">${['', ...app.colors].map((color, i) => `<button type="button" class="color-choice ${color === idea.color ? 'selected' : ''} ${color ? '' : 'is-none'}" ${color ? `style="--choice:${color}"` : ''} data-color-idea="${color}" aria-pressed="${color === idea.color}" aria-label="${['Sem cor', 'Verde', 'Âmbar', 'Violeta', 'Azul', 'Rosa', 'Oliva'][i]}"></button>`).join('')}</div>`
        : `<header><h2>${esc(titleOf(block))}</h2>${close}</header><p class="record-source">${esc(end.file ? `Apoio de: ${app.title(end.item)}` : end.item.authors || '')}</p><div class="link-actions panel-open">${act('open', 'book', 'Abrir', 'primary')}${act('record', 'info', 'Ficha')}</div>${connect}`}
        ${near.length ? `<h3>${view.count(near.length)}</h3>${rows(near, block)}` : ''}
        ${current === ALL ? '' : `<button type="button" class="danger-text" data-act="remove">${idea ? 'Excluir ideia' : 'Retirar do mapa'}</button>`}`;
    }
    aside.scrollTop = top;
  }

  const reveal = (box, aside) => stage.reveal({ ...box, ...box.goal }, stage.root.clientWidth < 700 ? { bottom: aside.offsetHeight } : { left: aside.offsetWidth + 14 });

  function select(next, { write: writing = false } = {}) {
    if (next?.node !== selected?.node || next?.edge !== selected?.edge) flush();
    selected = next;
    draw();
    const root = page.root, aside = root?.querySelector('.map-panel');
    if (!selected || !aside) return;
    const box = selected.node ? bodies.get(selected.node) : tags.get(selected.edge);
    if (stage && box && !aside.hidden) { reveal(box, aside); aside.scrollIntoView({ block: 'nearest' }); }
    if (writing) aside.querySelector('textarea')?.focus({ preventScroll: true });
    else if (stage && box && !aside.contains(document.activeElement) && !document.querySelector('dialog[open]')) box.el.focus({ preventScroll: true });
  }
  function openEnd(key) {
    const { end } = graph.blocks.get(key);
    flush();
    if (end.file) app.openSupport(end.item.id, end.file.file, current); else app.openReading(end.item.id, current);
  }

  const acts = {
    tie: () => { flush(); mode = { from: selected.node }; draw(); }, idea: () => addIdea(selected.node), reading: () => addReading(selected.node),
    open: () => openEnd(selected.node), record: () => { flush(); app.openRecord(graph.blocks.get(selected.node).end.item.id); },
    remove: () => removeBlock(selected.node), 'remove-edge': () => removeEdge(selected.edge),
    swap: () => { flush(); const edge = edgeOf(selected.edge); if (edge.link) { const { from, to } = edge.link.ends; change(edge, { ends: { from: to, to: from } }); } else change(edge, { from: edge.to, to: edge.from }); },
  };
  const tools = {
    idea: () => addIdea(), reading: () => addReading(), kinds: () => view.manageKinds(),
    tie: () => { flush(); selected = null; mode = { from: null }; draw(); }, pick: () => { flush(); selected = null; mode = mode?.pick ? null : { pick: true }; draw(); }, link: () => view.create(id => select({ edge: id })),
  };

  function keyboard(event) {
    const { block: key, edge } = event.target.dataset || {};
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); return; }
    if (event.key === 'Escape') { if (mode) { mode = null; draw(); } else if (selected) select(null); event.stopPropagation(); return; }
    if (mode && !mode.pick || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!mode && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); if (key) removeBlock(key); else if (edge) removeEdge(edge); return; }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step || !key) return;
    event.preventDefault();
    const [dx, dy] = step, from = bodies.get(key);
    if (event.shiftKey) {
      const group = picked.has(key) ? [...picked] : [key];
      origin = new Map(group.map(one => { const { x, y } = bodies.get(one); return [one, { x, y }]; }));
      for (const one of group) { bodies.get(one).x += dx * 24; bodies.get(one).y += dy * 24; }
      const [now, before] = places(group);
      origin = new Map();
      commit([['maps', current, now, before]], { merge: true });
      stage.reveal(from);
      return;
    }
    const [next] = [...bodies.values()].filter(other => other !== from).map(to => { const along = (to.x - from.x) * dx + (to.y - from.y) * dy, off = Math.abs((to.x - from.x) * dy) + Math.abs((to.y - from.y) * dx); return { to, along, cost: along + off * 2 }; }).filter(({ along }) => along > 8).sort((a, b) => a.cost - b.cost);
    if (next) { next.to.el.focus({ preventScroll: true }); if (mode) stage.reveal(next.to); else select({ node: next.to.key }); }
  }

  function onInput(event) {
    const input = event.target;
    if (!input.matches('.map-panel textarea') || !selected) return;
    const { node, edge } = selected, { name } = input;
    clearTimeout(typing?.timer);
    const write_ = () => {
      const value = input.value.trim(), now = map();
      if (node) { if (now?.[node]) commit([['maps', current, { [node]: { ...now[node], [name]: value } }]], { merge: true }); } else if (edgeOf(edge)) change(edgeOf(edge), { [name]: value }, { merge: true });
    };
    typing = { save: write_, timer: setTimeout(flush, TYPING) };
  }

  function onClick(event) {
    const button = event.target.closest('button'), data = button?.dataset || {};
    if (!button) { if (event.target.closest('.map-graph') && (mode || selected)) { if (!mode?.pick) mode = null; select(null); } return; }
    if (data.block && event.shiftKey && stage && !mode) { flush(); mode = { pick: true }; if (selected?.node) picked.add(selected.node); selected = null; choose(data.block); }
    else if (data.block) { if (mode) choose(data.block); else select({ node: data.block }); }
    else if (data.edge || data.link) { if (!mode) select({ edge: data.edge || data.link }); }
    else if (data.act) acts[data.act]();
    else if (data.tool) tools[data.tool]();
    else if (data.kind !== undefined) { if (!hidden.delete(data.kind)) hidden.add(data.kind); draw(); }
    else if (data.colorIdea !== undefined) { flush(); commit([['maps', current, { [selected.node]: { ...map()[selected.node], color: data.colorIdea } }]]); }
    else if (data.map) app.openMap(data.map);
    else if (button.hasAttribute('data-new-kind')) { const id = selected.edge; flush(); view.editKind(null, kind => { const edge = edgeOf(id); if (edge && kind) change(edge, { kind }); }); }
    else if (button.hasAttribute('data-unselect')) select(null);
    else if (button.hasAttribute('data-cancel-mode')) { mode = null; draw(); }
  }

  function page(root) {
    page.root = root;
    if (!root.dataset.ready) {
      root.dataset.ready = '1';
      root.addEventListener('click', onClick);
      root.addEventListener('input', onInput);
      root.addEventListener('change', event => { if (event.target.name === 'edge-kind' && selected?.edge) { flush(); hidden.delete(event.target.value); change(edgeOf(selected.edge), { kind: event.target.value }); page.root.querySelector('[name=edge-kind]:checked')?.focus({ preventScroll: true }); } });
      root.addEventListener('focusout', event => { if (event.target.matches('.map-panel textarea')) flush(); });
      root.addEventListener('keydown', event => {
        if (event.key === 'Escape' && asList && selected) { event.stopPropagation(); select(null); return; }
        if (!event.target.matches('.map-panel textarea')) return;
        if (event.key === 'Enter' && event.target.name === 'text' && !event.shiftKey && matchMedia('(pointer:fine)').matches || event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); flush(); const body = bodies.get(selected.node); if (body) body.el.focus({ preventScroll: true }); else select(null); }
      });
    }
    if (map()) draw(); else { stage = null; motion = null; listPage(root); }
  }

  return { page, open, openList, current: map, exists: id => Boolean(find(id)), count: () => maps().length, headingOf, undo, tidy, flush, view: list => { if (list !== asList) { flush(); setMode(list); } }, editMap, create: () => editMap(about ? { scope: { type: 'group', id: about } } : {}), forGroup, bindRecord };
}
