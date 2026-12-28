import { facetsOf, hasFiles, inOrder, isRoute, marksOf, valuesOf } from './catalog.js';
import { languageName } from './catalog-files.js';

const STATUS = { unread: 'A ler', reading: 'Em leitura', done: 'Concluída' };
const MODES = 'margem-ultimo-modo';
const safeURL = value => /^https?:\/\//i.test(value || '') ? value : null;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function createCatalogHome(app) {
  const { esc, icon, title } = app;
  const members = group => inOrder(group, app.library().articles.filter(item => app.state(item.id).groups.includes(group.id)));
  const dot = group => `<span class="group-dot" style="--group-color:${app.color(group.color)}"></span>`;

  let modes = {};
  try { modes = JSON.parse(localStorage.getItem(MODES)) || {}; } catch {}
  function remember(id, mode) {
    if (modes[id] === mode) return;
    modes[id] = mode;
    try { localStorage.setItem(MODES, JSON.stringify(modes)); } catch {}
  }
  const languageOf = item => item.texts?.some(text => text.language === modes[`${item.id}:idioma`]) ? modes[`${item.id}:idioma`] : item.language;
  const textHash = (item, language = languageOf(item)) => `#article/${item.id}${language && language !== item.language ? `/${language}` : ''}`;
  const languages = item => item.texts?.length ? [item.language, ...item.texts.map(text => text.language)].map(code => ({ code, name: languageName(code), href: textHash(item, code) })) : [];
  function modeOf(item) {
    if (item.hasText !== false && !(item.pdf && modes[item.id] === 'pdf')) return 'text';
    return item.pdf ? 'pdf' : 'record';
  }
  function actionOf(item) {
    const { status } = app.state(item.id), mode = modeOf(item);
    if (mode === 'record') return 'Abrir ficha';
    if (status === 'reading') return 'Continuar leitura';
    return status === 'done' ? 'Reler' : mode === 'pdf' ? 'Ler o PDF' : 'Ler o texto';
  }

  const navGroup = group => {
    const active = app.group()?.id === group.id, all = members(group), done = all.filter(item => app.state(item.id).status === 'done').length;
    return `<button class="nav-button ${active ? 'active' : ''}" data-group-filter="${esc(group.id)}" ${active ? 'aria-current="page"' : ''}>${dot(group)}<span class="nav-name">${esc(group.name)}</span><span class="nav-count" ${isRoute(group) ? `title="${done} de ${all.length} concluídas"` : ''}>${isRoute(group) ? `${done}/${all.length}` : all.length}</span></button>`;
  };
  const nav = route => app.groups().filter(group => isRoute(group) === route).map(navGroup).join('')
    || `<p class="groups-hint">${route ? 'Leituras em sequência, com começo e fim.' : 'Coleções por tema, projeto ou interesse.'}</p>`;

  const labels = item => {
    const own = facetsOf(app.library().filters || []).find(facet => facet.own);
    return own ? own.options.filter(option => valuesOf(item, app.state(item.id), own.key).includes(option.id)).map(option => `<span class="label-chip">${esc(option.name)}</span>`).join('') : '';
  };
  const kind = item => hasFiles(item) ? [item.hasText !== false && (item.texts?.length ? `Texto em ${item.texts.length + 1} idiomas` : 'Texto'), item.pdf && 'PDF'].filter(Boolean).join(' e ') : 'Só a ficha';
  const byline = item => [item.authors, item.reference?.source].map(text => String(text || '').replace(/[∗*]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ');
  const star = (item, state) => `<button class="icon-button favorite-button ${state.favorite ? 'is-favorite' : ''}" data-favorite="${esc(item.id)}" title="${state.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}" aria-label="${state.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}" aria-pressed="${!!state.favorite}">${icon('star')}</button>`;
  const more = item => `<button class="icon-button card-more" data-menu="${esc(item.id)}" title="Mais opções" aria-label="Mais opções de ${esc(title(item))}" aria-haspopup="menu">${icon('more')}</button>`;
  function facts(item, state) {
    const progress = Math.round((state.progress || 0) * 100), notes = marksOf(state).length;
    return [
      `<span class="status-badge ${state.status}">${state.status === 'reading' && progress ? `${progress}% lido` : STATUS[state.status]}</span>`,
      state.pdfPage > 1 && modeOf(item) === 'pdf' && `<span>página ${state.pdfPage}</span>`,
      item.hasText !== false && state.status === 'unread' && `<span>${esc(app.minutes(item.readingMinutes))}</span>`,
      notes > 0 && `<span>${plural(notes, 'trecho marcado', 'trechos marcados')}</span>`,
      item.documents?.fichamento && '<span>com fichamento</span>',
      item.support?.length > 0 && '<span>com material de apoio</span>',
      app.offline?.status(item.id) === 'pronto' && `<span class="offline-pronto" title="Dá para ler sem internet">${icon('check')}neste aparelho</span>`,
      app.offline?.status(item.id) === 'parcial' && '<span title="Abra o menu da leitura para baixar o que falta">parte neste aparelho</span>',
    ].filter(Boolean).join('');
  }
  const progressBar = value => `<div class="progress-track"><div class="progress-fill" style="--progress:${Math.round(value * 100)}%"></div></div>`;

  function card(item) {
    const state = app.state(item.id), groups = app.groups().filter(group => state.groups.includes(group.id)), files = hasFiles(item);
    const excerpt = item.reference?.note || item.subtitle || item.excerpt || '';
    return `<article class="article-card reading-card ${files ? '' : 'record-card'}" data-article-id="${esc(item.id)}" data-card="${esc(item.id)}">
      <div class="card-top"><span class="article-type">${icon(files ? 'file' : 'link')}${kind(item)}</span><span class="card-tools">${star(item, state)}${more(item)}</span></div>
      <button class="card-title" data-open="${esc(item.id)}">${esc(title(item))}</button>
      ${byline(item) ? `<p class="card-authors">${esc(byline(item))}</p>` : ''}
      ${excerpt ? `<p class="card-excerpt">${esc(excerpt)}</p>` : ''}
      <div class="card-tags">${labels(item)}${groups.map(group => `<button class="group-chip" data-group-filter="${esc(group.id)}" title="Abrir ${isRoute(group) ? 'o roteiro' : 'o grupo'}">${dot(group)}<span>${esc(group.name)}</span></button>`).join('')}<button class="group-chip is-add" data-organize="${esc(item.id)}" title="Adicionar a um grupo ou roteiro" aria-label="Adicionar a um grupo ou roteiro">${icon('plus')}${groups.length ? '' : '<span>Grupo ou roteiro</span>'}</button></div>
      <div class="card-foot">${state.status === 'reading' ? progressBar(state.progress || 0) : ''}<div class="card-meta">${facts(item, state)}</div><span class="card-go" aria-hidden="true">${actionOf(item)}${icon('arrow')}</span></div>
    </article>`;
  }

  function resume() {
    const [item] = app.library().articles.filter(a => hasFiles(a) && app.state(a.id).status === 'reading')
      .sort((a, b) => (Date.parse(app.state(b.id).lastReadAt) || 0) - (Date.parse(app.state(a.id).lastReadAt) || 0));
    if (!item) return '';
    const state = app.state(item.id);
    return `<div class="resume" data-card="${esc(item.id)}"><div class="resume-text"><span class="resume-label">Continuar de onde parou</span><button class="card-title" data-open="${esc(item.id)}">${esc(title(item))}</button><div class="card-meta">${facts(item, state)}</div></div><span class="primary-button" aria-hidden="true">Continuar${icon('arrow')}</span>${progressBar(state.progress || 0)}</div>`;
  }

  const headingActions = (group, labels) => labels
    ? `<button type="button" class="primary-button new-reading" data-new-label>${icon('plus')}Novo rótulo</button>`
    : group
    ? `<button type="button" class="secondary-button" data-edit-group="${esc(group.id)}">${icon('edit')}${isRoute(group) ? 'Editar roteiro' : 'Editar grupo'}</button><button type="button" class="primary-button new-reading" data-add-readings="${esc(group.id)}">${icon('plus')}Adicionar leituras</button>`
    : `<button type="button" class="primary-button new-reading" data-new-reading>${icon('plus')}Nova leitura</button>`;

  const groupTools = (group, maps) => `${maps === null ? '' : `<button type="button" class="text-button" data-group-maps="${esc(group.id)}">${icon('map')}${maps ? plural(maps, 'mapa', 'mapas') : 'Criar mapa'}</button>`}<button type="button" class="text-button" data-export-group="${esc(group.id)}">${icon('transfer')}Exportar em planilha</button>`;

  function routeSummary(group) {
    const all = members(group), done = all.filter(item => app.state(item.id).status === 'done').length, next = all.find(item => app.state(item.id).status !== 'done');
    if (!all.length && !group.question && !group.goal) return '';
    return `<div class="route-summary">${group.question ? `<p class="route-question">${esc(group.question)}</p>` : ''}${group.goal ? `<p class="route-goal"><strong>Ao terminar:</strong> ${esc(group.goal)}</p>` : ''}
      ${all.length ? `<div class="route-progress">${progressBar(done / all.length)}<span>${done} de ${plural(all.length, 'concluída', 'concluídas')}</span></div>` : ''}
      ${next ? `<button class="primary-button" data-open="${esc(next.id)}">${done || app.state(next.id).status === 'reading' ? 'Continuar o roteiro' : 'Começar o roteiro'}${icon('arrow')}</button>` : ''}</div>`;
  }

  function routeList(group) {
    const all = members(group), next = all.find(item => app.state(item.id).status !== 'done');
    return `<p class="route-help">Arraste pela alça ou use as setas para mudar a ordem. Para ir direto a um lugar, toque no número.</p>
      <ol class="route-list">${all.map((item, i) => {
    const state = app.state(item.id);
    return `<li class="route-item ${state.status === 'done' ? 'is-done' : ''} ${item === next ? 'is-next' : ''}" data-article-id="${esc(item.id)}" data-card="${esc(item.id)}">
        <button type="button" class="route-handle" data-handle tabindex="-1" aria-hidden="true" title="Arrastar">${icon('grip')}</button>
        <button type="button" class="route-number" data-position="${i + 1}" title="Mudar a posição" aria-label="Posição ${i + 1}. Mudar">${i + 1}</button>
        <div class="route-main">${item === next ? '<span class="route-next">Próxima leitura</span>' : ''}<button class="card-title" data-open="${esc(item.id)}">${esc(title(item))}</button>${byline(item) ? `<p class="card-authors">${esc(byline(item))}</p>` : ''}<div class="card-meta"><span>${kind(item)}</span>${facts(item, state)}</div></div>
        <div class="route-tools"><button type="button" class="icon-button" data-move="-1" aria-label="Subir ${esc(title(item))}" title="Subir" ${i ? '' : 'disabled'}>${icon('up')}</button><button type="button" class="icon-button" data-move="1" aria-label="Descer ${esc(title(item))}" title="Descer" ${i < all.length - 1 ? '' : 'disabled'}>${icon('down')}</button>${more(item)}</div>
      </li>`;
  }).join('')}</ol>`;
  }

  function moveTo(id, position) {
    const group = app.group(), ids = members(group).map(item => item.id), from = ids.indexOf(id), to = Math.max(0, Math.min(ids.length - 1, position));
    if (from < 0 || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    app.setOrder(group.id, ids);
  }

  function bindRoute(container) {
    const rowOf = node => node.closest('.route-item');
    const places = () => [...container.querySelectorAll('.route-item')];
    container.addEventListener('click', event => {
      const move = event.target.closest('[data-move]'), number = event.target.closest('[data-position]');
      if (move) {
        const id = rowOf(move).dataset.articleId, step = Number(move.dataset.move);
        moveTo(id, places().indexOf(rowOf(move)) + step);
        const row = places().find(item => item.dataset.articleId === id);
        (row.querySelector(`[data-move="${step}"]:not(:disabled)`) || row.querySelector('[data-move]:not(:disabled)')).focus();
        row.scrollIntoView({ block: 'nearest' });
      }
      if (number) {
        const id = rowOf(number).dataset.articleId, input = document.createElement('input');
        Object.assign(input, { type: 'text', inputMode: 'numeric', className: 'route-number', value: number.dataset.position, ariaLabel: 'Nova posição' });
        number.replaceWith(input);
        input.focus();
        input.select();
        let closed = false;
        const finish = keep => {
          if (closed) return;
          closed = true;
          const wanted = parseInt(input.value, 10);
          input.replaceWith(number);
          if (keep && wanted) moveTo(id, wanted - 1);
        };
        input.addEventListener('keydown', key => { if (key.key === 'Enter') finish(true); if (key.key === 'Escape') { key.stopPropagation(); finish(false); } });
        input.addEventListener('blur', () => finish(true));
      }
    });
    container.addEventListener('pointerdown', event => {
      const handle = event.target.closest('[data-handle]');
      if (!handle || event.button) return;
      event.preventDefault();
      const row = rowOf(handle);
      let y = event.clientY, frame = 0;
      handle.setPointerCapture(event.pointerId);
      row.classList.add('is-dragging');
      const middle = item => { const box = item.getBoundingClientRect(); return box.top + box.height / 2; };
      const place = () => {
        while (row.previousElementSibling && y < middle(row.previousElementSibling)) row.after(row.previousElementSibling);
        while (row.nextElementSibling && y > middle(row.nextElementSibling)) row.before(row.nextElementSibling);
      };
      const scroll = () => {
        const speed = y < 110 ? y - 110 : y > innerHeight - 110 ? y - innerHeight + 110 : 0;
        if (speed) { scrollBy(0, speed / 6); place(); }
        frame = requestAnimationFrame(scroll);
      };
      const move = next => { y = next.clientY; place(); };
      const end = finished => {
        cancelAnimationFrame(frame);
        for (const [name, listener] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) handle.removeEventListener(name, listener);
        row.classList.remove('is-dragging');
        app.setOrder(app.group().id, finished.type === 'pointerup' ? places().map(item => item.dataset.articleId) : members(app.group()).map(item => item.id));
      };
      for (const [name, listener] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) handle.addEventListener(name, listener);
      frame = requestAnimationFrame(scroll);
    });
  }

  function labelsPage() {
    const { filters = [], articles } = app.library();
    const intro = '<p class="route-help">Cada rótulo tem as opções que você quiser. O rótulo <strong>Tema</strong>, por exemplo, pode ter as opções <strong>Avaliação</strong> e <strong>Currículo</strong>. Você marca as opções na ficha de cada leitura e usa para filtrar. Toque em uma opção para ver as leituras.</p>';
    if (!filters.length) return `${intro}<div class="empty-state"><div class="empty-icon">${icon('tag')}</div><h2>Você ainda não tem rótulos</h2><p>Crie os seus ou comece com exemplos, que podem ser mudados ou excluídos depois.</p><div class="empty-actions"><button type="button" class="secondary-button" data-label-examples>Começar com exemplos</button><button type="button" class="primary-button" data-new-label>${icon('plus')}Novo rótulo</button></div></div>`;
    return `${intro}<div class="label-list">${filters.map(filter => `<section class="label-card"><header><h2>${esc(filter.name)}</h2><button type="button" class="secondary-button" data-edit-label="${esc(filter.id)}">${icon('edit')}Editar</button></header><div class="filter-options">${filter.options.map(option => {
      const count = articles.filter(item => item.reference?.tags[filter.id]?.includes(option.id)).length;
      return `<button type="button" class="label-option" data-show-label="${esc(filter.id)}" data-option="${esc(option.id)}" title="Ver as leituras com esta opção">${esc(option.name)} <small>${count}</small></button>`;
    }).join('')}</div></section>`).join('')}</div>`;
  }

  let menu = null;
  function closeMenu(refocus = false) {
    if (!menu) return;
    const { element, button } = menu;
    menu = null;
    element.remove();
    button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus();
  }
  const option = (action, glyph, label) => `<button type="button" role="menuitem" data-action="${action}">${icon(glyph)}${label}</button>`;
  function openMenu(button, run) {
    const item = app.library().articles.find(a => a.id === button.dataset.menu), group = app.group(), copy = app.offline?.status(item.id), source = safeURL(item.reference?.url);
    const parts = [
      [item.hasText !== false && option('text', 'book', 'Ler o texto'), item.pdf && option('pdf', 'file', 'Ler o PDF'), option('fichamento', 'edit', 'Fichamento'), option('conteudo-llm', 'list', 'Texto para IA'), item.support?.length > 0 && option('support', 'clip', 'Material de apoio')],
      [option('record', 'info', 'Ficha e arquivos'), option('groups', 'folder', 'Grupos e roteiros'), app.linked() && option('connect', 'graph', 'Conectar a outra leitura'), group && option('leave', 'close', isRoute(group) ? 'Retirar deste roteiro' : 'Retirar deste grupo')],
      [copy && !['pronto', 'baixando'].includes(copy) && option('offline', 'download', { desatualizado: 'Atualizar a cópia offline', parcial: 'Baixar o que falta' }[copy] || 'Baixar para ler sem internet'), source && `<a role="menuitem" href="${esc(source)}" target="_blank" rel="noopener noreferrer">${icon('external')}Abrir a fonte</a>`],
    ].map(part => part.filter(Boolean).join('')).filter(Boolean);
    popup(button, `Opções de ${title(item)}`, parts.join('<hr>'), action => run(action, item.id));
  }
  function popup(button, label, html, choose) {
    const again = menu?.button === button;
    closeMenu();
    if (again) return;
    const element = document.createElement('div');
    element.className = 'card-menu';
    element.setAttribute('role', 'menu');
    element.setAttribute('aria-label', label);
    element.innerHTML = html;
    document.body.append(element);
    const from = button.getBoundingClientRect(), size = element.getBoundingClientRect();
    element.style.left = `${Math.max(10, Math.min(innerWidth - size.width - 10, from.right - size.width))}px`;
    element.style.top = `${from.bottom + size.height + 10 < innerHeight ? from.bottom + 5 : Math.max(10, from.top - size.height - 5)}px`;
    button.setAttribute('aria-expanded', 'true');
    menu = { element, button, top: scrollY };
    const options = [...element.querySelectorAll('[role=menuitem]')];
    options[0].focus({ preventScroll: true });
    element.addEventListener('click', event => {
      const chosen = event.target.closest('[role=menuitem]');
      if (!chosen) return;
      closeMenu();
      if (chosen.dataset.action) choose(chosen.dataset.action);
    });
    element.addEventListener('keydown', event => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) { event.preventDefault(); options[(options.indexOf(document.activeElement) + step + options.length) % options.length].focus(); }
      if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
    });
  }
  document.addEventListener('pointerdown', event => { if (menu && !menu.element.contains(event.target) && !menu.button.contains(event.target)) closeMenu(); });
  window.addEventListener('scroll', () => { if (menu && Math.abs(scrollY - menu.top) > 40) closeMenu(); }, { passive: true });
  window.addEventListener('resize', () => closeMenu());

  function readingBar(item, current) {
    const tabs = [item.hasText !== false && ['text', textHash(item), 'Texto'], item.pdf && ['pdf', `#pdf/${item.id}`, 'PDF'], ['fichamento', `#document/${item.id}/fichamento`, 'Fichamento'], ['conteudo-llm', `#document/${item.id}/conteudo-llm`, 'Para IA'], item.support?.length > 0 && ['support', `#support/${item.id}`, 'Apoio']].filter(Boolean);
    return `<button type="button" class="reading-back" data-leave-reading>${icon('back')}<span>Biblioteca</span></button><strong class="reading-title" title="${esc(title(item))}">${esc(title(item))}</strong>
      <nav class="reading-tabs" style="--tabs:${tabs.length}" aria-label="Partes desta leitura">${tabs.map(([key, href, label]) => `<a href="${href}" data-part ${key === current ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
      <button type="button" class="reading-record" data-open-record="${esc(item.id)}">${icon('info')}<span>Ficha</span></button>`;
  }

  function empty({ query, group, filter, filtered }) {
    const box = (glyph, heading, message, action) => `<div class="empty-state"><div class="empty-icon">${icon(glyph)}</div><h2>${heading}</h2><p>${message}</p>${action}</div>`;
    const all = '<button class="secondary-button" data-show-all>Ver todas as leituras</button>';
    if (filtered) return box('filter', 'Nenhuma leitura com esses filtros', 'Retire um deles para ver mais resultados.', '<button class="secondary-button" data-clear-filters>Limpar filtros</button>');
    if (query) return box('search', 'Nenhuma leitura encontrada', 'Tente outro título, autor, rótulo ou palavra das suas notas.', '<button class="secondary-button" data-clear>Limpar busca</button>');
    if (group) return box(isRoute(group) ? 'route' : 'folder', isRoute(group) ? 'Este roteiro ainda está vazio' : 'Este grupo ainda está vazio', isRoute(group) ? 'Escolha as leituras. Depois, arraste para definir a ordem.' : 'Escolha as leituras que fazem parte dele.', `<button class="primary-button" data-add-readings="${esc(group.id)}">${icon('plus')}Adicionar leituras</button>`);
    if (filter === 'all') return box('book', 'Comece pela primeira leitura', 'Só o título já basta. Se tiver o PDF ou o texto em HTML, envie junto para ler aqui.', '<button class="primary-button" data-new-reading>Nova leitura</button>');
    const [glyph, heading, message] = {
      reading: ['clock', 'Nada em leitura agora', 'Quando você abre um texto ou PDF, ele aparece aqui.'],
      favorite: ['star', 'Nenhuma favorita ainda', 'Toque na estrela de uma leitura para encontrá-la aqui.'],
      done: ['check', 'Nenhuma leitura concluída ainda', 'Ao terminar, marque como concluída no fim do texto ou na ficha.'],
      annotated: ['edit', 'Nenhuma anotação ainda', 'Marque trechos e escreva notas enquanto lê. As leituras anotadas aparecem aqui.'],
      ungrouped: ['folder', 'Todas as leituras têm um grupo', 'Não há nada solto na biblioteca.'],
    }[filter];
    return box(glyph, heading, message, all);
  }

  return { nav, card, labelsPage, resume, headingActions, groupTools, routeSummary, routeList, bindRoute, moveTo, members, openMenu, readingBar, remember, modeOf, languageOf, textHash, languages, empty };
}
