import { matchesQuery, normalize } from './catalog.js';
import { KIND_COLORS, LINES, PLAIN, keyOf, kindFor, linksOf, newId, resolve, resolved } from './links.js';

export function createLinksView(app, { dialog, heading, onSubmit, onConfirm }) {
  const { esc, icon } = app;
  const all = () => resolved(app.links(), app.library().articles);
  const nameOf = end => end.file ? end.file.name : app.title(end.item);
  const count = n => `${n} ${n === 1 ? 'conexão' : 'conexões'}`;
  const lineOf = kind => ({ name: `has-kind line-${LINES.some(([line]) => line === kind.line) ? kind.line : 'solid'}`, color: /^#[0-9a-f]{6}$/i.test(kind.color) ? kind.color : PLAIN.color });
  const toned = (kind, more = '') => { const { name, color } = lineOf(kind); return `class="${more}${name}" style="--kind:${color}"`; };
  const sample = (kind, back = false) => `<svg ${toned(kind, 'link-sample ')} viewBox="0 0 34 10" aria-hidden="true"><g${back ? ' transform="rotate(180 17 5)"' : ''}><path d="M2 5h${kind.arrow ? 23 : 30}"/>${kind.arrow ? '<path class="arrow" d="M33 5 24 .8v8.400Z"/>' : ''}</g></svg>`;

  function endField(container, { label, value = null, onlyReadings = false, onChange }) {
    const { articles } = app.library();
    let searching = !value;
    const options = articles.flatMap(item => [{ id: item.id, file: null, name: app.title(item), detail: item.authors || '', text: normalize(`${app.title(item)} ${item.authors || ''} ${item.reference?.code || ''}`) },
      ...(onlyReadings ? [] : item.support || []).map(file => ({ id: item.id, file: file.state, name: file.name, detail: `Apoio de: ${app.title(item)}`, text: normalize(`${file.name} ${app.title(item)}`) }))])
      .sort((a, b) => Boolean(a.file) - Boolean(b.file) || a.name.localeCompare(b.name, 'pt-BR'));
    const show = focus => {
      const end = value && resolve(value, articles);
      if (end && !searching) {
        container.innerHTML = `<span class="field-label">${label}</span><div class="end-chosen"><span class="file-icon">${icon(end.file ? 'clip' : 'file')}</span><span class="file-text"><strong>${esc(nameOf(end))}</strong>${end.file ? `<small>Apoio de: ${esc(app.title(end.item))}</small>` : end.item.authors ? `<small>${esc(end.item.authors)}</small>` : ''}</span><button type="button" class="text-button" data-change>Trocar</button></div>`;
        return;
      }
      container.innerHTML = `<label class="field-label">${label}<span class="search-field">${icon('search')}<input type="search" data-ignore placeholder="${onlyReadings ? 'Buscar leitura' : 'Buscar leitura ou material de apoio'}" autocomplete="off"></span></label><div class="picker-list end-list"></div>`;
      const input = container.querySelector('input'), list = container.querySelector('.end-list');
      const fill = () => {
        const query = normalize(input.value.trim()), found = options.filter(option => !query || matchesQuery(option.text, query));
        list.innerHTML = found.slice(0, 60).map(option => `<button type="button" class="picker-row" data-id="${esc(option.id)}" data-file="${esc(option.file || '')}">${icon(option.file ? 'clip' : 'file')}<span><strong>${esc(option.name)}</strong><small>${esc(option.detail)}</small></span></button>`).join('')
          + (found.length > 60 ? `<p class="record-empty">Mais ${found.length - 60}. Escreva parte do título para encontrar.</p>` : '') || '<p class="record-empty">Nenhuma leitura cadastrada com essas palavras.</p>';
      };
      input.addEventListener('input', fill);
      input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); list.querySelector('.picker-row')?.click(); } });
      fill();
      if (focus) input.focus();
    };
    container.addEventListener('click', event => {
      const row = event.target.closest('.picker-row');
      if (event.target.closest('[data-change]')) { searching = true; show(true); }
      if (row) { value = { id: row.dataset.id, file: row.dataset.file || null }; searching = false; show(); onChange?.(value); container.querySelector('[data-change]')?.focus(); }
    });
    show(false);
    return { get: () => value, set(next) { value = next; searching = !value; show(); }, focus: () => container.querySelector('input,button')?.focus() };
  }

  const kindChips = (current, name = 'kind') => `<div class="filter-options kind-chips" role="radiogroup" aria-label="Tipo de conexão">${[...app.kinds(), { ...PLAIN, name: 'Sem tipo' }].map(kind => `<label class="filter-option link-option"><input type="radio" name="${name}" value="${esc(kind.id)}" ${kindFor(current, app.kinds()).id === kind.id ? 'checked' : ''}><span>${sample(kind)}${esc(kind.name)}</span></label>`).join('')}<button type="button" class="label-add" data-new-kind>${icon('plus')}novo tipo</button></div>`;

  function editKind(kind = null, done = () => {}) {
    const kinds = app.kinds(), start = kind || { name: '', color: KIND_COLORS.find(color => !kinds.some(other => other.color === color)) || KIND_COLORS[kinds.length % KIND_COLORS.length], line: 'solid', arrow: true };
    let color = start.color;
    const colors = KIND_COLORS.includes(color) ? KIND_COLORS : [color, ...KIND_COLORS];
    const element = dialog('', kind ? 'Editar tipo de conexão' : 'Novo tipo de conexão', `<form>${heading('Mapas', kind ? 'Editar tipo de conexão' : 'Novo tipo de conexão')}
      <label class="field-label" for="kind-label">Nome</label><input type="text" id="kind-label" name="name" required maxlength="60" autocomplete="off" placeholder="Por exemplo: é um caso de" value="${esc(start.name)}">
      <span class="field-label">Cor</span><div class="color-choices" role="group" aria-label="Cor">${colors.map((value, i) => `<button class="color-choice" style="--choice:${value}" type="button" data-kind-color="${value}" aria-label="Cor ${i + 1}"></button>`).join('')}</div>
      <span class="field-label" id="kind-line">Linha</span><div class="filter-options" role="radiogroup" aria-labelledby="kind-line">${LINES.map(([line, name]) => `<label class="filter-option link-option"><input type="radio" name="line" value="${line}" ${line === start.line ? 'checked' : ''}><span>${sample({ ...PLAIN, line })}${name}</span></label>`).join('')}</div>
      <label class="route-ordered"><input type="checkbox" name="arrow" ${start.arrow ? 'checked' : ''}><span>Com seta<small>Para quando o sentido importa, como em “apoia”.</small></span></label>
      <div class="kind-preview" aria-hidden="true"></div>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">${kind ? '<button type="button" class="danger-text" data-delete>Excluir tipo</button>' : ''}<button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">${kind ? 'Salvar' : 'Criar tipo'}</button></div>
      ${kind ? '<p class="help-note">Se você excluir o tipo, as conexões que usam ele continuam, só ficam sem tipo.</p>' : ''}</form>`);
    const form = element.querySelector('form'), read = () => ({ name: form.elements.name.value.trim(), color, line: form.elements.line.value, arrow: form.elements.arrow.checked });
    const show = () => {
      const now = read();
      for (const button of element.querySelectorAll('[data-kind-color]')) { button.classList.toggle('selected', button.dataset.kindColor === color); button.setAttribute('aria-pressed', String(button.dataset.kindColor === color)); }
      element.querySelector('.kind-preview').innerHTML = `<span>${icon('file')}</span><span ${toned(now)}><svg viewBox="0 0 150 14" preserveAspectRatio="none"><path d="M3 7h${now.arrow ? 134 : 144}"/>${now.arrow ? '<path class="arrow" d="M148 7l-12-5v10Z"/>' : ''}</svg><b>${esc(now.name || 'nome')}</b></span><span>${icon('file')}</span>`;
    };
    element.addEventListener('input', show);
    element.addEventListener('click', event => { const button = event.target.closest('[data-kind-color]'); if (button) { color = button.dataset.kindColor; show(); } });
    show();
    element.guard.extra = () => color !== start.color;
    form.elements.name.focus();
    onSubmit(element, async () => {
      const next = read(), id = kind?.id || newId();
      if (!next.name) throw new Error('Dê um nome ao tipo de conexão.');
      if (kinds.some(other => other.id !== id && normalize(other.name) === normalize(next.name))) throw new Error('Já existe um tipo com este nome.');
      await app.saveKind(id, { ...next, order: kind?.order || Date.now() });
      element.close();
      done(id);
    });
    const remove = element.querySelector('[data-delete]');
    if (remove) onConfirm(remove, element, async () => { await app.saveKind(kind.id, { deleted: true }); element.close(); app.toast('Tipo excluído. As conexões continuam.'); done(null); });
  }

  function manageKinds() {
    const element = dialog('', 'Tipos de conexão', `${heading('Mapas', 'Tipos de conexão')}
      <p class="record-empty">Cada tipo tem um nome e um desenho de linha. Estes são seus: mude, exclua ou crie outros.</p>
      <div class="filter-manager">${app.kinds().map(kind => `<button type="button" class="secondary-button" data-edit-kind="${esc(kind.id)}"><span>${sample(kind)}${esc(kind.name)}</span>${icon('edit')}</button>`).join('')}</div>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>Fechar</button><button class="primary-button" type="button" data-kind-new>${icon('plus')}Novo tipo</button></div>`);
    element.addEventListener('click', event => {
      const edit = event.target.closest('[data-edit-kind]');
      if (!edit && !event.target.closest('[data-kind-new]')) return;
      element.close();
      editKind(edit && app.kinds().find(kind => kind.id === edit.dataset.editKind), manageKinds);
    });
  }

  function editLink({ link = null, from = null, done = () => {} } = {}) {
    let kind = kindFor(link?.kind, app.kinds()).id;
    const element = dialog('record-dialog', link ? 'Editar conexão' : 'Nova conexão', `<form>${heading('Conexão', link ? 'Editar conexão' : 'Conectar leituras')}
      <div data-from></div>
      <div class="field-label">Tipo de conexão</div><div data-kinds>${kindChips(kind)}</div>
      <div data-to></div><button type="button" class="text-button link-swap" data-swap>${icon('swap')}Inverter o sentido</button>
      <label class="field-label" for="link-note">Observação <small>opcional</small></label><textarea id="link-note" name="note" rows="3" maxlength="20000" placeholder="Em que ponto elas se encontram?">${esc(link?.note || '')}</textarea>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">${link ? '<button type="button" class="danger-text" data-delete>Excluir conexão</button>' : ''}<button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">${link ? 'Salvar' : 'Conectar'}</button></div></form>`);
    const plain = end => end && { id: end.item.id, file: end.file?.state || null };
    const start = [plain(link?.from) || from, plain(link?.to) || null], swap = element.querySelector('[data-swap]');
    const show = () => { swap.hidden = !kindFor(kind, app.kinds()).arrow || !ends[0].get() || !ends[1].get(); };
    const ends = [['from', 'Esta leitura'], ['to', 'Com']].map(([name, label], i) => endField(element.querySelector(`[data-${name}]`), { label, value: start[i], onChange: () => show() }));
    element.addEventListener('change', event => { if (event.target.name === 'kind') { kind = event.target.value; show(); } });
    element.addEventListener('click', event => { if (event.target.closest('[data-new-kind]')) editKind(null, id => { kind = id; element.querySelector('[data-kinds]').innerHTML = kindChips(kind); show(); }); });
    swap.addEventListener('click', () => { const [a, b] = ends.map(end => end.get()); ends[0].set(b); ends[1].set(a); });
    show();
    element.guard.extra = () => ends.some((end, i) => JSON.stringify(end.get()) !== JSON.stringify(start[i]));
    if (!link) ends[start[0] ? 1 : 0].focus();
    onSubmit(element, async form => {
      const [a, b] = ends.map(end => end.get());
      if (!a || !b) throw new Error('Escolha as duas leituras que você quer conectar.');
      if (keyOf(a) === keyOf(b)) throw new Error('Escolha duas leituras ou materiais diferentes.');
      const twin = all().find(other => other.id !== link?.id && kindFor(other.kind, app.kinds()).id === kind && [other.from.key, other.to.key].sort().join() === [keyOf(a), keyOf(b)].sort().join());
      if (twin) throw new Error('Já existe uma conexão deste tipo entre as duas. Abra a que existe para completar a observação.');
      const id = link?.id || newId();
      await app.saveLink(id, { ends: { from: a, to: b }, kind, note: form.elements.note.value.trim(), ...(link ? {} : { createdAt: new Date().toISOString() }) });
      element.close();
      app.toast(link ? 'Conexão atualizada.' : 'Conexão criada.');
      done(id);
    });
    const remove = element.querySelector('[data-delete]');
    if (remove) onConfirm(remove, element, async () => { await app.saveLink(link.id, { deleted: true }); element.close(); app.toast('Conexão excluída.'); done(null); });
  }

  function row({ id, kind: kindId, note }, other, { incoming, here, own = '' }) {
    const kind = kindFor(kindId, app.kinds()), name = `<strong>${esc(other)}</strong>`, lower = kind.name && kind.name[0].toLowerCase() + kind.name.slice(1);
    const text = !kind.id ? `<em>Tem ligação com</em> ${name}` : kind.arrow && incoming ? `${name} <em>${esc(lower)}</em> ${here}` : `<em>${esc(kind.name)}</em> ${name}`;
    return `<li><button type="button" class="link-row" data-link="${esc(id)}">${sample(kind, incoming)}<span class="file-text"><span>${own ? `<small>${esc(own)}</small>` : ''}${text}</span>${note ? `<small>${esc(note)}</small>` : ''}</span>${icon('next')}</button></li>`;
  }

  function bindRecord(container, id, again) {
    const links = linksOf(all(), id);
    container.innerHTML = `${links.length ? `<ul class="link-list">${links.map(link => {
      const incoming = link.to.item.id === id && link.from.item.id !== id, own = incoming ? link.to : link.from;
      return row(link, nameOf(incoming ? link.from : link.to), { incoming, here: own.file ? 'este material' : 'esta leitura', own: own.file ? own.file.name : '' });
    }).join('')}</ul>` : ''}<button type="button" class="text-button" data-connect>${icon('plus')}Conectar a outra leitura</button>`;
    container.addEventListener('click', event => {
      const chosen = event.target.closest('[data-link]');
      if (chosen) editLink({ link: links.find(link => link.id === chosen.dataset.link), done: again });
      if (event.target.closest('[data-connect]')) editLink({ from: { id, file: null }, done: again });
    });
  }

  return { all, count, connect: id => editLink({ from: { id, file: null } }), create: done => editLink({ done }), bindRecord, endField, nameOf, row, sample, lineOf, toned, kindChips, editKind, manageKinds };
}
