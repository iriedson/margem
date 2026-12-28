import { facetsOf, hasFiles, isRoute, matchesQuery, normalize, searchText, statusPatch } from './catalog.js';
import { LANGUAGES, classify, kindName, languageName, megas, toSend, useName, usesOf } from './catalog-files.js';
import { planImport, sheetsOf, template } from './catalog-sheet.js';
import { guardDialog } from './dialogs.js';
import { readCSV, readWorkbook, writeWorkbook } from './xlsx.js';

const STATUS = [['unread', 'A ler'], ['reading', 'Em leitura'], ['done', 'Concluída']];
const EXEMPLOS = [['Prioridade', ['Ler primeiro', 'Importante', 'Quando der']], ['Tipo de fonte', ['Artigo', 'Livro', 'Relatório', 'Legislação']]];
const safeURL = value => /^https?:\/\//i.test(value || '') ? value : null;

export function createCatalogPanels(app) {
  const { api, esc, icon } = app;
  const send = (path, method, body) => api(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });

  function dialog(className, label, html) {
    const element = document.createElement('dialog');
    element.className = `app-dialog ${className}`;
    element.setAttribute('aria-label', label);
    element.innerHTML = html;
    document.body.append(element);
    element.addEventListener('close', () => element.remove());
    element.guard = guardDialog(element);
    element.addEventListener('click', event => { const close = event.target.closest('[data-close]'); if (close) { if (close.classList.contains('icon-button')) element.guard.tryClose(); else element.close(); } });
    element.showModal();
    return element;
  }
  const heading = (eyebrow, title) => `<div class="dialog-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2></div><button class="icon-button" type="button" data-close aria-label="Fechar">${icon('close')}</button></div>`;

  function onSubmit(element, action) {
    const form = element.querySelector('form'), error = form.querySelector(':scope > .form-error');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const buttons = [...element.querySelectorAll('button')];
      error.hidden = true;
      buttons.forEach(button => { button.disabled = true; });
      element.guard.busy = true;
      try { await action(form); } catch (failure) { error.textContent = failure.message; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); } finally { element.guard.busy = false; buttons.forEach(button => { button.disabled = false; }); }
    });
  }
  function onConfirm(button, element, action) {
    button.addEventListener('click', async () => {
      if (!button.dataset.confirm) { button.dataset.confirm = '1'; button.textContent = 'Toque de novo para excluir'; return; }
      const error = element.querySelector('.form-error');
      button.disabled = true;
      try { await action(); } catch (failure) { error.textContent = failure.message; error.hidden = false; button.disabled = false; }
    });
  }

  function ask(button, fields, save) {
    const box = document.createElement('div');
    box.className = 'label-form';
    box.innerHTML = `${fields.map(([label, placeholder]) => `<input type="text" maxlength="300" aria-label="${esc(label)}" placeholder="${esc(placeholder)}">`).join('')}<button type="button" class="secondary-button">Adicionar</button>`;
    button.replaceWith(box);
    const inputs = [...box.querySelectorAll('input')];
    inputs[0].focus();
    const submit = () => {
      const blank = inputs.find(input => !input.value.trim());
      if (blank) blank.focus(); else save(...inputs.map(input => input.value.trim()));
    };
    box.querySelector('button').addEventListener('click', submit);
    box.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); submit(); } });
  }

  const language = code => languageName(code).toLowerCase();
  const options = (list, current) => list.map(([value, name]) => `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(name)}</option>`).join('');

  function chosenFiles(list, item = null, onChange = () => {}) {
    let chosen = [];
    const replaced = ({ use, language: code }) => {
      if (!item) return '';
      if (use === 'original' && item.pdf) return 'Substitui o PDF atual, que vai para a lixeira do Drive.';
      if (use === 'reading' && item.documents?.fichamento || use === 'payload' && item.documents?.['conteudo-llm']) return 'Substitui o que já está escrito, que vai para a lixeira do Drive.';
      const current = use === 'text' && item.hasText && (code === item.language ? { state: item.id } : item.texts.find(text => text.language === code));
      if (!current) return '';
      const marks = app.state(current.state).annotations.length;
      return `Substitui o texto em ${language(code)}, que vai para a lixeira do Drive.${marks ? ` Você marcou ${marks === 1 ? '1 trecho' : `${marks} trechos`} nele. Se o novo for muito diferente, as marcações podem perder o lugar.` : ''}`;
    };
    const show = () => {
      list.innerHTML = chosen.map((entry, i) => {
        const uses = usesOf(entry.file.name), warning = replaced(entry);
        return `<li class="file-row is-chosen"><span class="file-icon">${icon('file')}</span><div><strong>${esc(entry.file.name)}</strong><small>${megas(entry.file.size)}${uses.length > 1 ? '' : ` · ${useName(uses[0])}`}</small>
          ${uses.length > 1 ? `<div class="file-use"><select data-use="${i}" aria-label="Uso de ${esc(entry.file.name)}">${options(uses.map(use => [use, useName(use)]), entry.use)}</select>${entry.use === 'text' ? `<select data-language="${i}" aria-label="Idioma de ${esc(entry.file.name)}">${options(LANGUAGES, entry.language)}</select>` : ''}</div>` : ''}
          ${warning ? `<small class="file-warning">${esc(warning)}</small>` : ''}</div><button type="button" class="icon-button" data-drop="${i}" aria-label="Retirar ${esc(entry.file.name)}">${icon('close')}</button></li>`;
      }).join('');
      onChange(chosen);
    };
    list.addEventListener('change', event => {
      const { use, language: which } = event.target.dataset;
      if (use !== undefined) chosen[use].use = event.target.value;
      if (which !== undefined) chosen[which].language = event.target.value;
      show();
      list.querySelector(use !== undefined ? `[data-use="${use}"]` : `[data-language="${which}"]`)?.focus();
    });
    list.addEventListener('click', event => { const button = event.target.closest('[data-drop]'); if (button) { chosen.splice(Number(button.dataset.drop), 1); show(); } });
    return {
      async add(files) { chosen = await classify(chosen, files, app.files.maxSize); show(); return chosen; },
      value: () => toSend(chosen),
      get length() { return chosen.length; },
    };
  }

  async function sendFiles(item, files, done) {
    const element = dialog('record-dialog', 'Enviar arquivos', `<form>${heading('Enviar', item.hasText ? 'Confira o idioma' : 'Confira o arquivo')}
      <p class="organize-article-title">${esc(app.title(item))}</p><ul class="file-list" data-chosen></ul>
      ${item.hasText ? `<div class="current-language"><label for="current-language">O texto que já está aqui é em</label><select id="current-language">${options(LANGUAGES.some(([code]) => code === item.language) ? LANGUAGES : [[item.language, languageName(item.language)], ...LANGUAGES], item.language)}</select></div>` : ''}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">Enviar</button></div></form>`);
    const submit = element.querySelector('[type=submit]'), current = element.querySelector('#current-language'), target = { ...item };
    const list = chosenFiles(element.querySelector('[data-chosen]'), target, chosen => { submit.disabled = !chosen.length; });
    current?.addEventListener('change', () => { target.language = current.value; list.add([]); });
    try { await list.add(files); } catch (failure) { element.close(); throw failure; }
    element.guard.extra = () => list.length > 0;
    onSubmit(element, async () => {
      const ready = list.value();
      try {
        if (current && current.value !== item.language) app.update(await app.files.setLanguage(item.id, current.value));
        app.update(await app.files.send(item.id, ready, (n, total) => { submit.textContent = total > 1 ? `Enviando ${n} de ${total}…` : 'Enviando…'; }));
      } finally { submit.textContent = 'Enviar'; }
      element.close();
      app.toast(ready.length === 1 ? 'Arquivo guardado.' : 'Arquivos guardados.');
      done();
    });
  }

  const addSupport = (id, { start = () => {}, progress = () => {}, done = () => {}, fail = failure => app.toast(failure.message) } = {}) => pickFiles('', async files => {
    start();
    try {
      const chosen = (await classify([], files, app.files.maxSize)).map(entry => ({ ...entry, use: 'support' }));
      app.update(await app.files.send(id, toSend(chosen), (n, total) => progress(total > 1 ? `Enviando ${n} de ${total}…` : 'Enviando…')));
      app.toast(chosen.length === 1 ? 'Material de apoio guardado.' : 'Materiais de apoio guardados.');
      done();
    } catch (failure) { fail(failure); }
  });

  const ACEITOS_NO_TEXTO = '.html,.htm,.png,.jpg,.jpeg,.gif,.webp,.avif,.svg,.bmp';

  function pickFiles(accept, onPick) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = accept !== '.pdf';
    input.addEventListener('change', () => { if (input.files.length) onPick(input.files); });
    input.click();
  }

  function openRecord(id) {
    const item = app.library().articles.find(article => article.id === id);
    if (!item) return;
    const state = app.state(id), r = item.reference, docs = item.documents || {};
    const own = r ? facetsOf(app.library().filters).filter(facet => facet.own && r.tags[facet.key]?.length) : [];
    const source = r && safeURL(r.url), folder = safeURL(item.folderUrl), progress = Math.round((state.progress || 0) * 100);
    const ready = (key, glyph, name, detail, swap) => `<li class="file-row"><button type="button" class="file-open" data-act="${key}"><span class="file-icon">${icon(glyph)}</span><span class="file-text"><strong>${name}</strong><small>${detail}</small></span>${icon('next')}</button>${swap ? `<button type="button" class="text-button" data-act="${swap}">Trocar</button>` : ''}</li>`;
    const missing = (key, glyph, name, detail, label) => `<li class="file-row is-missing"><span class="file-icon">${icon(glyph)}</span><span class="file-text"><strong>${name}</strong><small>${detail}</small></span><button type="button" class="secondary-button" data-act="${key}">${label}</button></li>`;
    const extra = (file, glyph, name, detail, data) => `<li class="file-row"><button type="button" class="file-open" ${data}><span class="file-icon">${icon(glyph)}</span><span class="file-text"><strong>${name}</strong><small>${detail}</small></span>${icon('next')}</button><button type="button" class="text-button" data-remove="${esc(file)}">Excluir</button></li>`;
    const many = item.texts?.length > 0, marksIn = place => { const n = app.state(place).annotations.length; return n ? `${n === 1 ? '1 trecho marcado' : `${n} trechos marcados`}` : 'Com marcações próprias'; };
    const element = dialog('record-dialog', 'Ficha da leitura', `
      ${heading('Ficha', app.title(item))}
      <p class="record-source">${[r?.authors || item.authors, r?.source].filter(Boolean).map(esc).join('<br>')}</p>
      ${source || r?.doi ? `<div class="record-links">
        ${source ? `<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Abrir a fonte${icon('external')}</a>` : ''}
        ${r?.doi ? `<a href="https://doi.org/${esc(encodeURI(r.doi))}" target="_blank" rel="noopener noreferrer">DOI${icon('external')}</a>` : ''}
      </div>` : ''}
      <div class="status-choice" role="group" aria-label="Situação">${STATUS.map(([value, name]) => `<button type="button" data-status="${value}" aria-pressed="${state.status === value}">${name}</button>`).join('')}</div>
      <ul class="file-list">
        ${item.hasText ? `${ready('read', 'book', many ? `Texto em ${language(item.language)}` : 'Texto', `${many ? 'Texto principal' : 'Para marcar trechos, anotar e ouvir'}${progress ? ` · ${progress}% lido` : ''}`, 'send-html')}${item.texts.map(text => extra(text.file, 'book', `Texto em ${language(text.language)}`, marksIn(text.state), `data-text="${esc(text.language)}"`)).join('')}
        <li class="file-more"><button type="button" class="text-button" data-act="send-html">${icon('plus')}Texto em outro idioma</button></li>` : ''}
        ${item.pdf ? ready('pdf', 'file', 'PDF', `${item.pdf.size ? megas(item.pdf.size) : 'Original'}${state.pdfPage > 1 ? ` · parou na página ${state.pdfPage}` : ''}`, 'send-pdf') : ''}
        ${docs.fichamento ? ready('fichamento', 'edit', 'Fichamento', 'Suas ideias sobre a leitura') : ''}
        ${docs['conteudo-llm'] ? ready('conteudo-llm', 'list', 'Texto para IA', 'Versão organizada para usar com uma IA') : ''}
        ${item.pdf ? '' : missing('send-pdf', 'file', 'PDF', 'Para ler aqui o documento original', 'Enviar')}
        ${item.hasText ? '' : missing('send-html', 'book', 'Texto em HTML', 'Permite marcar trechos, mudar a letra e ouvir', 'Enviar')}
        ${docs.fichamento ? '' : missing('fichamento', 'edit', 'Fichamento', 'Suas ideias sobre a leitura', 'Escrever')}
        ${item.support?.length ? '' : missing('support', 'clip', 'Material de apoio', 'Slides, anexos, tabelas ou outro arquivo para consultar', 'Adicionar')}
        ${docs['conteudo-llm'] ? '' : missing('conteudo-llm', 'list', 'Texto para IA', 'Versão organizada para usar com uma IA', 'Escrever')}
      </ul>
      ${item.support?.length ? `<h3 class="record-heading">Material de apoio</h3><ul class="file-list">${item.support.map(file => extra(file.file, 'clip', esc(file.name), `${kindName(file.name)} · ${megas(file.size)}`, `data-support="${esc(file.file)}"`)).join('')}
        <li class="file-more"><button type="button" class="text-button" data-act="support">${icon('plus')}Adicionar material</button></li></ul>` : ''}
      <p class="form-error" role="alert" hidden></p>
      ${folder || !app.demo ? `<p class="record-folder">${folder ? `<a href="${esc(folder)}" target="_blank" rel="noopener noreferrer">Abrir a pasta no Google Drive</a>` : 'A pasta no Google Drive é criada com o primeiro arquivo. <button type="button" class="text-button" data-act="folder">Criar agora</button>'}</p>` : ''}
      ${panels.links && app.library().links ? '<h3 class="record-heading">Conexões</h3><div data-links></div><h3 class="record-heading">Mapas</h3><div data-maps></div>' : ''}
      <h3 class="record-heading">Grupos e roteiros</h3><div data-groups></div>
      ${own.length ? `<h3 class="record-heading">Rótulos</h3>${own.map(facet => `<div class="record-tags"><span>${esc(facet.name)}</span>${facet.options.filter(option => r.tags[facet.key].includes(option.id)).map(option => `<span class="label-chip">${esc(option.name)}</span>`).join('')}</div>`).join('')}` : ''}
      ${r?.note ? `<h3 class="record-heading">Observação</h3><p class="record-note">${esc(r.note)}</p>` : ''}
      ${!state.notes.trim() ? '' : `<h3 class="record-heading">Minhas notas</h3><p class="record-note">${esc(state.notes)}</p>`}
      <div class="dialog-actions">${r ? '<button type="button" class="danger-text" data-delete>Excluir leitura</button>' : ''}<button class="secondary-button" type="button" data-edit>${icon('edit')}Editar ficha</button></div>`);
    const linked = element.querySelector('[data-links]');
    if (linked) panels.links.bindRecord(linked, id, () => { element.close(); openRecord(id); });
    groupPicker(element.querySelector('[data-groups]'), state.groups, groups => app.save(id, { groups }));
    const error = element.querySelector(':scope > .form-error');
    const leaveTo = next => () => { element.close(); next(); };

    async function working(button, label, action) {
      const buttons = [...element.querySelectorAll('button')], text = button.textContent;
      error.hidden = true;
      element.guard.busy = true;
      buttons.forEach(other => { other.disabled = true; });
      if (button.dataset.act !== 'folder') button.classList.add('is-working');
      button.textContent = label;
      try { app.update(await action(message => { button.textContent = message; })); element.close(); openRecord(id); return true; } catch (failure) {
        element.guard.busy = false;
        error.textContent = failure.message;
        error.hidden = false;
        button.textContent = text;
        buttons.forEach(other => { other.disabled = false; });
        error.scrollIntoView({ block: 'nearest' });
        return false;
      }
    }
    const show = failure => { error.textContent = failure.message; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); };
    const again = () => { element.close(); openRecord(id); app.reopen(id); };
    if (linked) panels.maps.bindRecord(element.querySelector('[data-maps]'), id, next => leaveTo(next)());
    const actions = {
      'pdf': leaveTo(() => app.openPdf(id)), 'read': leaveTo(() => app.openText(id, item.language)),
      'fichamento': leaveTo(() => app.openDocument(id, 'fichamento')), 'conteudo-llm': leaveTo(() => app.openDocument(id, 'conteudo-llm')),
      'send-pdf': button => pickFiles('.pdf', async files => {
        if (await working(button, 'Enviando…', async () => app.files.send(id, toSend((await classify([], files, app.files.maxSize)).slice(0, 1))))) { app.toast('Arquivo guardado.'); app.reopen(id); }
      }),
      'send-html': () => pickFiles(ACEITOS_NO_TEXTO, files => sendFiles(item, files, again).catch(show)),
      'support': button => addSupport(id, {
        start: () => { element.guard.busy = true; button.disabled = true; button.textContent = 'Enviando…'; }, progress: message => { button.textContent = message; },
        done: again, fail: failure => { element.guard.busy = false; button.disabled = false; button.textContent = 'Adicionar'; show(failure); },
      }),
      'folder': button => working(button, 'Criando…', () => app.files.createFolder(id)),
    };
    element.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button?.dataset.act) actions[button.dataset.act](button);
      if (button?.dataset.text) leaveTo(() => app.openText(id, button.dataset.text))();
      if (button?.dataset.support) leaveTo(() => app.openSupport(id, button.dataset.support))();
      if (button?.dataset.remove) {
        if (!button.dataset.confirm) {
          const text = item.texts.find(other => other.file === button.dataset.remove), marks = text && app.state(text.state).annotations.length;
          button.dataset.confirm = '1';
          button.textContent = 'Toque de novo para excluir';
          if (marks) show(new Error(`Você marcou ${marks === 1 ? '1 trecho' : `${marks} trechos`} neste texto. As marcações voltam se você enviar um texto neste idioma de novo.`));
          return;
        }
        working(button, 'Excluindo…', () => app.files.remove(id, button.dataset.remove)).then(done => { if (done) { app.toast('O arquivo foi para a lixeira do Drive.'); app.reopen(id); } });
      }
    });
    element.querySelector('.status-choice').addEventListener('click', async event => {
      const button = event.target.closest('[data-status]');
      if (!button) return;
      try {
        await app.save(id, statusPatch(button.dataset.status));
        for (const other of element.querySelectorAll('[data-status]')) other.setAttribute('aria-pressed', String(other === button));
      } catch (failure) { error.textContent = failure.message; error.hidden = false; }
    });
    element.querySelector('[data-edit]').addEventListener('click', leaveTo(() => editRecord(item)));
    element.querySelector('[data-delete]')?.addEventListener('click', () => confirmDelete(item, () => element.close()));
  }

  const freeColor = () => app.colors.find(value => !app.groups().some(group => group.color === value)) || app.colors[app.groups().length % app.colors.length];

  function groupPicker(container, selected, save) {
    let chosen = [...selected];
    const chip = group => `<label class="filter-option"><input type="checkbox" value="${esc(group.id)}" ${chosen.includes(group.id) ? 'checked' : ''}><span><i class="group-dot" style="--group-color:${app.color(group.color)}"></i>${esc(group.name)}</span></label>`;
    const render = () => {
      container.innerHTML = `${[[false, 'Grupos', 'grupo'], [true, 'Roteiros', 'roteiro']].map(([route, name, one]) => `<div class="group-picker"><span class="field-label">${name}</span><div class="filter-options">${app.groups().filter(group => isRoute(group) === route).map(chip).join('')}<button type="button" class="label-add" data-new="${route ? 1 : ''}">${icon('plus')}novo ${one}</button></div></div>`).join('')}<p class="form-error" role="alert" hidden></p>`;
    };
    const attempt = async action => {
      try { await action(); } catch (failure) { render(); const error = container.querySelector('.form-error'); error.textContent = failure.message; error.hidden = false; }
    };
    container.addEventListener('change', event => {
      if (!event.target.matches('input[type=checkbox]')) return;
      const { value, checked } = event.target, before = chosen;
      chosen = checked ? [...chosen, value] : chosen.filter(id => id !== value);
      attempt(async () => { try { await save(chosen); } catch (failure) { chosen = before; throw failure; } });
    });
    container.addEventListener('click', event => {
      const button = event.target.closest('[data-new]');
      if (button) {
        const ordered = Boolean(button.dataset.new), name = ordered ? 'Nome do roteiro' : 'Nome do grupo';
        ask(button, [[name, name]], text => attempt(async () => {
          const { group, state } = await send('/api/groups', 'POST', { name: text.slice(0, 60), color: freeColor(), ordered });
          app.setState(state);
          await save(chosen = [...chosen, group.id]);
          render();
        }));
      }
    });
    render();
    return () => chosen;
  }

  function chooseGroups(id) {
    const item = app.library().articles.find(article => article.id === id);
    const element = dialog('', 'Grupos e roteiros', `${heading('Organizar', 'Grupos e roteiros')}
      <p class="organize-article-title">${esc(app.title(item))}</p><div data-groups></div>
      <p class="help-note">Em um roteiro, a leitura entra no fim da sequência. Abra o roteiro para mudar a ordem.</p>
      <div class="dialog-actions"><button class="primary-button" type="button" data-close>Pronto</button></div>`);
    groupPicker(element.querySelector('[data-groups]'), app.state(id).groups, groups => app.save(id, { groups }));
  }

  function editGroup(group = null, route = false) {
    const ordered = group ? isRoute(group) : route;
    let color = group?.color || freeColor();
    const kinds = [['', 'folder', 'Grupo', 'Uma coleção, sem ordem'], ['1', 'route', 'Roteiro', 'Leituras em sequência']];
    const element = dialog('', group ? 'Editar' : ordered ? 'Novo roteiro' : 'Novo grupo', `<form>${heading('Organizar', group ? 'Editar' : ordered ? 'Novo roteiro' : 'Novo grupo')}
      <div class="kind-choice" role="radiogroup" aria-label="Tipo">${kinds.map(([value, glyph, name, detail]) => `<label><input type="radio" name="ordered" value="${value}" ${Boolean(value) === ordered ? 'checked' : ''}><span>${icon(glyph)}<strong>${name}</strong><small>${detail}</small></span></label>`).join('')}</div>
      <label class="field-label" for="kind-name">Nome</label><input type="text" id="kind-name" name="name" required maxlength="60" autocomplete="off" value="${esc(group?.name || '')}">
      <span class="field-label">Cor</span><div class="color-choices" role="group" aria-label="Cor">${app.colors.map((value, i) => `<button class="color-choice" style="--choice:${value}" type="button" data-kind-color="${value}" aria-label="${['Verde', 'Âmbar', 'Violeta', 'Azul', 'Rosa', 'Oliva'][i]}"></button>`).join('')}</div>
      <div data-route><label class="field-label" for="kind-question">Pergunta que estas leituras ajudam a responder <small>opcional</small></label><textarea id="kind-question" name="question" rows="2" maxlength="1000">${esc(group?.question || '')}</textarea>
      <label class="field-label" for="kind-goal">O que você quer ter ao terminar <small>opcional</small></label><textarea id="kind-goal" name="goal" rows="2" maxlength="1000">${esc(group?.goal || '')}</textarea></div>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">${group ? '<button type="button" class="danger-text" data-delete>Excluir</button>' : ''}<button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">${group ? 'Salvar' : 'Criar'}</button></div></form>`);
    const form = element.querySelector('form'), isOrdered = () => form.elements.ordered.value === '1';
    const show = () => {
      element.querySelector('[data-route]').hidden = !isOrdered();
      if (!group) element.querySelector('h2').textContent = isOrdered() ? 'Novo roteiro' : 'Novo grupo';
      for (const button of element.querySelectorAll('[data-kind-color]')) { button.classList.toggle('selected', button.dataset.kindColor === color); button.setAttribute('aria-pressed', String(button.dataset.kindColor === color)); }
    };
    element.addEventListener('change', show);
    element.addEventListener('click', event => { const button = event.target.closest('[data-kind-color]'); if (button) { color = button.dataset.kindColor; show(); } });
    show();
    const startColor = color;
    element.guard.extra = () => color !== startColor;
    form.elements.name.focus();
    onSubmit(element, async () => {
      const { name, question, goal } = form.elements;
      const result = await send(group ? `/api/groups/${group.id}` : '/api/groups', group ? 'PATCH' : 'POST', { name: name.value.trim(), color, question: question.value, goal: goal.value, ordered: isOrdered() });
      app.setState(result.state);
      element.close();
      if (group) app.toast('Alterações salvas.'); else app.selectGroup(result.group.id);
    });
    const remove = element.querySelector('[data-delete]');
    if (remove) onConfirm(remove, element, async () => { app.setState((await send(`/api/groups/${group.id}`, 'DELETE')).state); element.close(); app.selectGroup(null); app.toast('Excluído. As leituras continuam na biblioteca.'); });
  }

  function addReadings(group) {
    const { articles, filters } = app.library(), inside = article => app.state(article.id).groups.includes(group.id);
    const options = articles.filter(article => !inside(article)).sort((a, b) => app.title(a).localeCompare(app.title(b), 'pt-BR'));
    const texts = new Map(options.map(article => [article.id, searchText(article, app.state(article.id), app.groups(), filters)]));
    const chosen = new Set(), where = isRoute(group) ? 'roteiro' : 'grupo';
    const element = dialog('record-dialog picker-dialog', 'Adicionar leituras', `<form>${heading(isRoute(group) ? 'Roteiro' : 'Grupo', `Adicionar a “${group.name}”`)}
      ${options.length ? `<label class="search-field">${icon('search')}<input type="search" placeholder="Buscar entre as leituras cadastradas" aria-label="Buscar entre as leituras cadastradas"></label>
      <div class="picker-list"></div>` : `<p class="record-empty">${articles.length ? `Todas as leituras da biblioteca já estão neste ${where}.` : 'A biblioteca ainda está vazia.'} Para cadastrar uma nova, volte ao início e use Nova leitura.</p>`}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>${options.length ? 'Cancelar' : 'Fechar'}</button>${options.length ? '<button class="primary-button" type="submit" disabled></button>' : ''}</div></form>`);
    if (!options.length) return;
    const list = element.querySelector('.picker-list'), search = element.querySelector('[type=search]'), submit = element.querySelector('[type=submit]');
    const count = () => { submit.textContent = chosen.size ? `Adicionar ${chosen.size === 1 ? '1 leitura' : `${chosen.size} leituras`}` : 'Adicionar'; submit.disabled = !chosen.size; };
    const show = () => {
      const query = normalize(search.value.trim()), found = options.filter(article => !query || matchesQuery(texts.get(article.id), query));
      list.innerHTML = found.map(article => `<label class="picker-row"><input type="checkbox" value="${esc(article.id)}" ${chosen.has(article.id) ? 'checked' : ''}><span><strong>${esc(app.title(article))}</strong><small>${esc([article.authors, hasFiles(article) ? '' : 'só a ficha'].filter(Boolean).join(' · '))}</small></span></label>`).join('') || '<p class="record-empty">Nenhuma leitura cadastrada com essas palavras.</p>';
    };
    search.addEventListener('input', show);
    search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    list.addEventListener('change', event => { chosen[event.target.checked ? 'add' : 'delete'](event.target.value); count(); });
    show();
    count();
    element.guard.extra = () => chosen.size > 0;
    search.focus();
    onSubmit(element, async () => {
      const added = chosen.size;
      for (const id of chosen) { await app.save(id, { groups: [...app.state(id).groups, group.id] }); chosen.delete(id); }
      element.close();
      app.toast(`${added === 1 ? '1 leitura adicionada' : `${added} leituras adicionadas`} ao ${where}.`);
    });
  }

  function labelPicker(container, tags) {
    const chosen = new Set(Object.values(tags).flat());
    const names = text => [...new Set(text.split(/[,;\n]/).map(name => name.trim()).filter(Boolean))].map(name => ({ name }));
    const render = () => {
      const { filters } = app.library();
      container.innerHTML = `${filters.map(filter => `<fieldset class="record-filter" data-filter="${esc(filter.id)}"><legend class="field-label">${esc(filter.name)}</legend><div class="filter-options">${filter.options.map(option => `<label class="filter-option"><input type="checkbox" value="${esc(option.id)}" ${chosen.has(option.id) ? 'checked' : ''}><span>${esc(option.name)}</span></label>`).join('')}<button type="button" class="label-add" data-add-label="${esc(filter.id)}">${icon('plus')}opção</button></div></fieldset>`).join('')}
        ${filters.length ? '' : '<p class="record-empty">Rótulos ajudam a filtrar a lista depois. Você cria os que quiser, como Tema ou Prioridade, com as opções de cada um. Nenhum é obrigatório.</p>'}
        <div class="label-actions"><button type="button" class="text-button" data-new-title>${icon('plus')}Novo rótulo</button>${filters.length ? '<button type="button" class="text-button" data-manage>Editar ou remover</button>' : '<button type="button" class="text-button" data-examples>Começar com exemplos</button>'}</div>
        <p class="form-error" role="alert" hidden></p>`;
    };
    async function run(action) {
      const buttons = [...container.querySelectorAll('button')], error = container.querySelector('.form-error');
      buttons.forEach(button => { button.disabled = true; });
      try { await action(); render(); } catch (failure) { error.textContent = failure.message; error.hidden = false; buttons.forEach(button => { button.disabled = false; }); }
    }
    const store = async (filter, body) => { const result = await send(filter ? `/api/filters/${filter.id}` : '/api/filters', filter ? 'PATCH' : 'POST', body); app.update(result.library); return result.library.filters.find(f => f.id === result.id); };
    container.addEventListener('change', event => { if (event.target.matches('input[type=checkbox]')) chosen[event.target.checked ? 'add' : 'delete'](event.target.value); });
    container.addEventListener('click', event => {
      const add = event.target.closest('[data-add-label]'), title = event.target.closest('[data-new-title]');
      if (add) {
        const filter = app.library().filters.find(f => f.id === add.dataset.addLabel);
        ask(add, [['Nova opção', 'Nova opção']], text => run(async () => {
          const fresh = names(text).filter(({ name }) => !filter.options.some(option => option.name.toLowerCase() === name.toLowerCase()));
          if (!fresh.length) throw new Error('Esta opção já existe.');
          const updated = await store(filter, { name: filter.name, options: [...filter.options, ...fresh] });
          for (const option of updated.options) if (!filter.options.some(old => old.id === option.id)) chosen.add(option.id);
        }));
      }
      if (title) ask(title, [['Rótulo', 'Rótulo, por exemplo: Tema'], ['Opções separadas por vírgula', 'Opções, separadas por vírgula']], (name, text) => run(() => store(null, { name, options: names(text) })));
      if (event.target.closest('[data-examples]')) run(addExamples);
      if (event.target.closest('[data-manage]')) manageFilters(render);
    });
    render();
    return () => {
      const result = {}, { filters } = app.library();
      for (const [id, options] of Object.entries(tags)) if (!filters.some(filter => filter.id === id)) result[id] = options;
      for (const filter of filters) { const ids = filter.options.filter(option => chosen.has(option.id)).map(option => option.id); if (ids.length) result[filter.id] = ids; }
      return result;
    };
  }

  function editRecord(item = null) {
    const r = item?.reference, creating = !item;
    const value = (field, fallback = '') => esc(r ? r[field] : fallback);
    const loose = r && !item.folderUrl ? app.library().articles.filter(article => hasFiles(article) && !article.reference) : [];
    const element = dialog('record-dialog', creating ? 'Nova leitura' : 'Editar ficha', `<form>
      ${heading(creating ? 'Biblioteca' : 'Ficha', creating ? 'Nova leitura' : 'Editar ficha')}
      <label class="field-label" for="record-title">Título</label><textarea id="record-title" name="title" rows="2" required maxlength="1000">${value('title', item ? app.title(item) : '')}</textarea>
      <label class="field-label" for="record-authors">Autoria</label><input type="text" id="record-authors" name="authors" maxlength="5000" value="${value('authors', item?.authors || '')}">
      <label class="field-label" for="record-source-field">Onde foi publicado</label><input type="text" id="record-source-field" name="source" maxlength="2000" value="${value('source')}">
      <div class="record-pair"><div><label class="field-label" for="record-url">Link da fonte</label><input type="url" id="record-url" name="url" maxlength="2000" placeholder="https://…" value="${value('url')}"></div>
      <div><label class="field-label" for="record-doi">DOI</label><input type="text" id="record-doi" name="doi" maxlength="300" value="${value('doi')}"></div></div>
      <label class="field-label" for="record-note">Observação</label><textarea id="record-note" name="note" rows="3" maxlength="40000">${value('note')}</textarea>
      ${creating ? `<h3 class="record-heading">Arquivos <small>opcionais</small></h3>
      <button type="button" class="file-drop" data-pick>${icon('upload')}<span><strong>Escolher ou arrastar arquivos</strong><small>PDF, texto em HTML, em um ou mais idiomas, e material de apoio. Até 20 MB cada. A pasta é criada sozinha no seu Google Drive.</small></span></button>
      <ul class="file-list" data-chosen></ul>
` : ''}
      ${creating ? `<h3 class="record-heading">Grupos e roteiros <small>opcionais</small></h3><div data-groups></div>` : ''}
      <h3 class="record-heading">Rótulos <small>opcionais</small></h3><div data-labels></div>
      ${loose.length ? `<label class="field-label" for="record-text">Já tem uma pasta no Drive para esta ficha?</label><select id="record-text"><option value="">Não</option>${loose.map(article => `<option value="${esc(article.id)}">${esc(app.title(article))}</option>`).join('')}</select>` : ''}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">${creating ? 'Salvar leitura' : 'Salvar ficha'}</button></div></form>`);
    const readLabels = labelPicker(element.querySelector('[data-labels]'), r?.tags || {});
    const error = element.querySelector('form > .form-error'), title = element.querySelector('#record-title');
    let chosen = null, createdId = null, readGroups = () => [];

    if (creating) {
      readGroups = groupPicker(element.querySelector('[data-groups]'), [], () => {});
      const list = element.querySelector('[data-chosen]'), drop = element.querySelector('[data-pick]');
      chosen = chosenFiles(list);
      element.guard.extra = () => chosen.length > 0;
      const add = async files => {
        error.hidden = true;
        let entries;
        try { entries = await chosen.add(files); } catch (failure) { error.textContent = failure.message; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); return; }
        const main = entries.find(({ use }) => use === 'original' || use === 'text');
        if (!title.value.trim() && main && !/^(original|traducao)\./i.test(main.file.name)) title.value = main.file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      };
      drop.addEventListener('click', () => pickFiles('', add));
      element.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('is-over'); });
      element.addEventListener('dragleave', event => { if (!element.contains(event.relatedTarget)) drop.classList.remove('is-over'); });
      element.addEventListener('drop', event => { event.preventDefault(); drop.classList.remove('is-over'); if (event.dataTransfer.files.length) add(event.dataTransfer.files); });
    }

    onSubmit(element, async form => {
      const ready = chosen?.length ? chosen.value() : [];
      const submit = form.querySelector('[type=submit]'), data = Object.fromEntries(['title', 'authors', 'source', 'url', 'doi', 'note'].map(name => [name, form.elements[name].value]));
      if (!createdId) {
        const articleId = r?.articleId || (r ? element.querySelector('#record-text')?.value : item?.id) || undefined;
        const result = await send(r ? `/api/references/${r.id}` : '/api/references', r ? 'PUT' : 'POST', { reference: { ...data, tags: readLabels(), articleId }, updatedAt: r?.updatedAt });
        app.update(result.library);
        createdId = result.library.articles.find(article => article.reference?.id === result.id).id;
        if (readGroups().length) await app.save(createdId, { groups: readGroups() });
      }
      if (ready.length) {
        const label = submit.textContent;
        try { app.update(await app.files.send(createdId, ready, (n, total) => { submit.textContent = total > 1 ? `Enviando ${n} de ${total}…` : 'Enviando o arquivo…'; })); } catch (failure) {
          submit.textContent = label;
          element.close();
          openRecord(createdId);
          app.toast(`A ficha foi salva, mas o envio falhou. ${failure.message}`);
          return;
        }
      }
      element.close();
      app.toast(creating ? 'Leitura salva.' : 'Ficha salva.');
      openRecord(createdId);
    });
  }

  function confirmDelete(item, done) {
    const files = hasFiles(item);
    const element = dialog('', 'Excluir leitura', `<form>${heading('Excluir', 'Excluir esta leitura?')}
      <p class="organize-article-title">${esc(app.title(item))}</p>
      ${files ? '<label class="route-ordered"><input type="checkbox" name="files" checked> Enviar também a pasta e os arquivos para a lixeira do Google Drive</label><p class="help-note">O Drive guarda a lixeira por 30 dias. Se você desmarcar, só a ficha é excluída e os arquivos continuam na biblioteca.</p>' : '<p class="record-empty">A ficha sai da sua lista.</p>'}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">Excluir</button></div></form>`);
    onSubmit(element, async form => {
      await app.leave(item.id);
      app.update((await send(`/api/references/${item.reference.id}`, 'DELETE', { files: files && form.elements.files.checked })).library);
      element.close();
      done();
      app.toast('Leitura excluída.');
    });
  }

  function manageFilters(onDone = () => {}) {
    const { filters } = app.library();
    const element = dialog('', 'Rótulos', `${heading('Organizar', 'Rótulos')}
      <p class="record-empty">Escolha um rótulo para mudar o nome ou as opções dele.</p>
      <div class="filter-manager">${filters.map(filter => `<button type="button" class="secondary-button" data-filter-edit="${esc(filter.id)}"><span>${esc(filter.name)}</span><small>${filter.options.length} ${filter.options.length === 1 ? 'opção' : 'opções'}</small></button>`).join('')}</div>
      <div class="dialog-actions"><button class="primary-button" type="button" data-filter-new>${icon('plus')}Novo rótulo</button></div>`);
    element.addEventListener('click', event => {
      const edit = event.target.closest('[data-filter-edit]');
      if (!edit && !event.target.closest('[data-filter-new]')) return;
      element.close();
      editFilter(edit ? filters.find(filter => filter.id === edit.dataset.filterEdit) : null, onDone);
    });
  }

  function editFilter(filter, onDone = () => {}) {
    const optionRow = option => `<div class="filter-row" data-option-id="${esc(option.id || '')}"><input type="text" maxlength="120" aria-label="Opção" value="${esc(option.name)}"><button type="button" class="icon-button" data-up aria-label="Mover para cima">${icon('up')}</button><button type="button" class="icon-button" data-remove aria-label="Retirar opção">${icon('close')}</button></div>`;
    const element = dialog('', filter ? 'Editar rótulo' : 'Novo rótulo', `<form>${heading('Rótulos', filter ? 'Editar rótulo' : 'Novo rótulo')}
      <label class="field-label" for="filter-name">Nome do rótulo</label><input type="text" id="filter-name" required maxlength="80" placeholder="Ex.: Tema" value="${esc(filter?.name || '')}">
      <div class="field-label">Opções</div><div data-options>${(filter ? filter.options : [{ name: '' }, { name: '' }]).map(optionRow).join('')}</div>
      <button type="button" class="text-button" data-add>${icon('plus')}Acrescentar opção</button>
      <p class="help-note">Mudar o nome de uma opção mantém as leituras marcadas com ela. Retirar uma opção não exclui nenhuma leitura.</p>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions">${filter ? '<button type="button" class="danger-text" data-delete>Excluir rótulo</button>' : ''}<button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">Salvar</button></div></form>`);
    const rows = element.querySelector('[data-options]');
    const add = () => { rows.insertAdjacentHTML('beforeend', optionRow({ name: '' })); rows.lastElementChild.querySelector('input').focus(); };
    element.addEventListener('click', event => {
      const row = event.target.closest('.filter-row');
      if (event.target.closest('[data-remove]')) row.remove();
      if (event.target.closest('[data-up]')) row.previousElementSibling?.before(row);
      if (event.target.closest('[data-add]')) add();
    });
    rows.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('input')) { event.preventDefault(); add(); } });
    onSubmit(element, async () => {
      const options = [...rows.children].map(row => ({ ...(row.dataset.optionId ? { id: row.dataset.optionId } : {}), name: row.querySelector('input').value.trim() })).filter(option => option.name);
      if (!options.length) throw new Error('Escreva pelo menos uma opção.');
      const result = await send(filter ? `/api/filters/${filter.id}` : '/api/filters', filter ? 'PATCH' : 'POST', { name: element.querySelector('#filter-name').value, options });
      app.update(result.library);
      element.close();
      onDone();
      app.toast('Rótulo salvo.');
    });
    const remove = element.querySelector('[data-delete]');
    if (remove) onConfirm(remove, element, async () => { app.update((await send(`/api/filters/${filter.id}`, 'DELETE')).library); element.close(); onDone(); app.toast('Rótulo excluído. As leituras continuam na lista.'); });
  }

  async function addExamples() {
    for (const [name, options] of EXEMPLOS) app.update((await send('/api/filters', 'POST', { name, options: options.map(option => ({ name: option })) })).library);
  }

  const context = () => ({ ...app.library(), groups: app.groups(), stateOf: app.state, titleOf: app.title, colors: app.colors });
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function download(name, sheets) {
    const address = URL.createObjectURL(new Blob([writeWorkbook(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    Object.assign(document.createElement('a'), { href: address, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(address), 60000);
  }

  let transferFor = '';
  const openTransfer = group => { transferFor = group?.id || ''; };

  function transferPage(root) {
    const list = route => app.groups().filter(other => isRoute(other) === route).map(other => [other.id, other.name]);
    const sign = JSON.stringify([transferFor, list(false), list(true)]);
    if (root.dataset.shown === sign) return showExport(root);
    root.dataset.shown = sign;
    const optgroup = (label, items) => items.length ? `<optgroup label="${label}">${options(items, transferFor)}</optgroup>` : '';
    const choice = (name, title, detail, checked) => `<label class="route-ordered"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${title}<small>${detail}</small></span></label>`;
    root.innerHTML = `<div class="transfer">
      <section class="transfer-card"><header>${icon('download')}<div><h2>Exportar</h2><p>Baixe uma planilha para guardar, compartilhar ou editar.</p></div></header>
        <label class="field-label" for="export-what">O que exportar</label><select id="export-what"><option value="">Toda a biblioteca</option>${optgroup('Grupos', list(false))}${optgroup('Roteiros', list(true))}</select>
        <span class="field-label">O que vai junto com os dados da ficha</span>
        ${choice('labels', 'Rótulos', 'Uma coluna para cada rótulo.', true)}${choice('groups', 'Grupos e roteiros', 'Com a ordem das leituras em cada roteiro.', true)}${choice('notes', 'Observação', 'Deixe desmarcado se for compartilhar: ela pode ter anotações pessoais.', false)}
        <p class="record-empty" data-summary></p>
        <button class="primary-button" type="button" data-export>${icon('download')}Baixar planilha</button></section>
      <section class="transfer-card"><header>${icon('upload')}<div><h2>Importar</h2><p>Traga muitas leituras de uma vez, com rótulos, grupos e roteiros.</p></div></header>
        <button type="button" class="file-drop" data-pick>${icon('upload')}<span><strong>Escolher ou arrastar a planilha</strong><small>Excel (.xlsx) ou CSV. No Google Planilhas, use Arquivo, Fazer download, Microsoft Excel.</small></span></button>
        <p class="form-error" role="alert" hidden></p>
        <p class="record-empty">Você confere tudo antes de gravar. O que já existe na biblioteca não é alterado.</p>
        <h3>Vai começar do zero?</h3><p class="record-empty">O modelo já vem com as colunas certas e um exemplo.</p>
        <button class="secondary-button" type="button" data-template>${icon('download')}Baixar modelo</button></section></div>`;
    const card = root.querySelector('[data-pick]').closest('section'), error = card.querySelector('.form-error'), drop = card.querySelector('[data-pick]');
    const read = async ([file]) => {
      error.hidden = true;
      try { await readList(file); } catch (failure) { error.textContent = failure instanceof SyntaxError ? 'Este arquivo não é uma lista da Margem.' : failure.message; error.hidden = false; }
    };
    drop.addEventListener('click', () => pickFiles('.xlsx,.csv,.json', read));
    card.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('is-over'); });
    card.addEventListener('dragleave', event => { if (!card.contains(event.relatedTarget)) drop.classList.remove('is-over'); });
    card.addEventListener('drop', event => { event.preventDefault(); drop.classList.remove('is-over'); if (event.dataTransfer.files.length) read(event.dataTransfer.files); });
    card.querySelector('[data-template]').addEventListener('click', () => download('margem-modelo.xlsx', template()));
    root.querySelector('#export-what').addEventListener('change', () => showExport(root));
    root.querySelector('[data-export]').addEventListener('click', () => {
      const target = exported(root), name = normalize(target?.name || 'biblioteca').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'leituras', on = field => root.querySelector(`[name=${field}]`).checked;
      download(`margem-${name}.xlsx`, sheetsOf(context(), { group: target, labels: on('labels'), groupings: on('groups'), notes: on('notes') }));
      app.toast('Planilha pronta.');
    });
    showExport(root);
  }
  const exported = root => app.groups().find(other => other.id === root.querySelector('#export-what').value) || null;
  function showExport(root) {
    const target = exported(root), total = app.library().articles.filter(item => !target || app.state(item.id).groups.includes(target.id)).length;
    root.querySelector('[data-summary]').textContent = `${count(total, 'leitura', 'leituras')}. O arquivo abre no Excel e no Google Planilhas. PDFs, textos, notas de leitura, conexões e mapas não vão junto.`;
    root.querySelector('[data-export]').disabled = !total;
  }

  async function readList(file) {
    if (file.size > 15e6) throw new Error('Esta planilha é grande demais. O limite é 15 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.json$/i.test(file.name)) { const list = JSON.parse(new TextDecoder().decode(bytes)); if (list?.format !== 'margem-lista') throw new Error('Este arquivo não é uma lista da Margem.'); confirmList(list); return; }
    if (/\.(xls|ods|numbers)$/i.test(file.name)) throw new Error('Este formato não é aceito. Salve a planilha como Excel (.xlsx) ou CSV e tente de novo.');
    let sheets;
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) { try { sheets = await readWorkbook(bytes); } catch { throw new Error('Não foi possível ler esta planilha. Abra o arquivo, salve de novo como Excel (.xlsx) e tente outra vez.'); } } else {
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
      sheets = [{ name: file.name, rows: readCSV(text) }];
    }
    confirmPlan(planImport(sheets, context()));
  }

  function confirmPlan({ list, additions, options: added, sequences, warnings, summary }) {
    const names = groups => groups.map(group => `“${group.name}”`).join(', '), fresh = list.groups, joined = app.groups().filter(group => sequences.has(group.id) || [...additions.values(), ...list.references.map(reference => reference.groups)].some(ids => ids.includes(group.id)));
    const labels = [...list.filters.map(filter => `“${filter.name}”`), ...[...added].map(([id, extra]) => `${count(extra.length, 'opção', 'opções')} em “${app.library().filters.find(filter => filter.id === id).name}”`)];
    const nothing = !list.references.length && !additions.size;
    const element = dialog('record-dialog', 'Conferir planilha', `<form>${heading('Importar planilha', nothing ? 'Nada novo nesta planilha' : 'Confira antes de importar')}
      <dl class="import-summary">
        <div><dt>${summary.fresh}</dt><dd>${summary.fresh === 1 ? 'leitura nova' : 'leituras novas'}${summary.notes ? `, ${summary.notes} com observação` : ''}</dd></div>
        ${summary.known ? `<div><dt>${summary.known}</dt><dd>${summary.known === 1 ? 'já existe e continua como está' : 'já existem e continuam como estão'}${additions.size ? `; ${additions.size} ${additions.size === 1 ? 'entra' : 'entram'} em um grupo ou roteiro da planilha` : ''}</dd></div>` : ''}</dl>
      ${fresh.length ? `<p class="record-note">Será criado: ${esc(names(fresh))}.</p>` : ''}${joined.length ? `<p class="record-note">Recebe leituras no fim: ${esc(names(joined))}.</p>` : ''}${labels.length ? `<p class="record-note">Rótulos novos: ${esc(labels.join(', '))}.</p>` : ''}
      ${warnings.length ? `<details class="import-warnings"><summary>${count(warnings.length, 'aviso', 'avisos')}</summary><ul>${warnings.slice(0, 100).map(text => `<li>${esc(text)}</li>`).join('')}</ul></details>` : ''}
      ${list.references.length ? `<div class="picker-list import-list">${list.references.map(item => `<div class="picker-row"><span><strong>${esc(item.title)}</strong><small>${esc([item.authors, item.source].filter(Boolean).join(' · '))}</small></span></div>`).join('')}</div>` : ''}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>${nothing ? 'Fechar' : 'Cancelar'}</button>${nothing ? '' : '<button class="primary-button" type="submit">Importar</button>'}</div></form>`);
    onSubmit(element, async () => {
      const submit = element.querySelector('[type=submit]');
      submit.textContent = 'Importando… pode levar um minuto';
      try {
        for (const [id, extra] of added) { const filter = app.library().filters.find(other => other.id === id); app.update((await send(`/api/filters/${id}`, 'PATCH', { name: filter.name, options: [...filter.options, ...extra.filter(option => !filter.options.some(old => old.id === option.id))] })).library); }
        if (list.references.length || list.groups.length) app.update((await send('/api/import', 'POST', list)).library);
        for (const [id, groups] of additions) await app.save(id, { groups: [...new Set([...app.state(id).groups, ...groups])] });
        for (const [id, sequence] of sequences) app.setState((await send(`/api/groups/${id}`, 'PATCH', { name: app.groups().find(group => group.id === id).name, sequence })).state);
        element.close();
        app.toast(summary.fresh ? `${count(summary.fresh, 'leitura importada', 'leituras importadas')}.` : 'Grupos e roteiros atualizados.');
        app.selectGroup(fresh.length === 1 && !joined.length ? fresh[0].id : null);
      } finally { submit.textContent = 'Importar'; }
    });
  }

  function confirmList(list) {
    const element = dialog('', 'Importar lista', `<form>${heading('Lista de referências', 'Importar esta lista?')}
      <p class="record-empty">Ela tem ${list.references?.length || 0} referências, ${list.filters?.length || 0} rótulos e ${list.groups?.length || 0} roteiros ou grupos. O que já existe na sua biblioteca não será alterado.</p>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-close>Cancelar</button><button class="primary-button" type="submit">Importar</button></div></form>`);
    onSubmit(element, async () => {
      const submit = element.querySelector('[type=submit]');
      submit.textContent = 'Importando… pode levar um minuto';
      try {
        const { added, library } = await send('/api/import', 'POST', list);
        app.update(library);
        element.close();
        app.selectGroup(null);
        app.toast(added.references ? `${added.references} referências importadas.` : 'Todas as referências desta lista já estavam aqui.');
      } finally { submit.textContent = 'Importar'; }
    });
  }

  const panels = { openRecord, editRecord, chooseGroups, editGroup, addReadings, editFilter, addExamples, openTransfer, transferPage, addSupport, links: null, maps: null, ui: { dialog, heading, onSubmit, onConfirm } };
  return panels;
}
