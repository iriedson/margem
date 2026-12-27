import { apiFetch } from './data.js';

const LABELS = { fichamento: 'Fichamento', resumo: 'Resumo anterior' };
const ALLOWED = new Set(['P','DIV','BR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','S','BLOCKQUOTE','UL','OL','LI','PRE','CODE','A','TABLE','CAPTION','THEAD','TBODY','TFOOT','TR','TH','TD','HR','SPAN']);
const DISCARD = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','LINK','META','BASE','TEMPLATE','NOSCRIPT','INPUT','TEXTAREA','BUTTON','SELECT','VIDEO','AUDIO','CANVAS']);
const ICONS = {
  back: '<path d="m14 7-5 5 5 5M9 12h11"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  undo: '<path d="M3 10h11a6 6 0 0 1 0 12M3 10l6-6M3 10l6 6"/>',
  redo: '<path d="M21 10H10a6 6 0 0 0 0 12M21 10l-6-6M21 10l-6 6"/>',
  link: '<path d="m10 13 4-4M8 16l-2 2a4.2 4.2 0 0 1-6-6l4-4a4.2 4.2 0 0 1 6 0M12 6l2-2a4.2 4.2 0 0 1 6 6l-4 4a4.2 4.2 0 0 1-6 0" transform="translate(2 0)"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h.01M3 12h.01M3 18h.01"/>',
  ordered: '<path d="M10 6h11M10 12h11M10 18h11M3 4h1v5M3 9h3M3 13a1.5 1.5 0 1 1 2 2l-2 3h3"/>',
  quote: '<path d="M10 7H4v6h6V7Zm10 0h-6v6h6V7ZM4 13c0 3 1 4 4 4m6-4c0 3 1 4 4 4"/>',
  clear: '<path d="M4 5h14M11 5l-4 14M15 14l6 6m0-6-6 6"/>',
};

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}

function icon(name) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'})) element.setAttribute(key, value);
  element.innerHTML = ICONS[name] || '';
  return element;
}

function button(label, action, iconName, className = '') {
  const element = node('button', `doc-button ${className}`.trim());
  element.type = 'button';
  element.setAttribute('aria-label', label);
  element.title = label;
  if (iconName) element.append(icon(iconName));
  if (!className.includes('doc-tool')) element.append(node('span', '', label));
  element.addEventListener('click', action);
  return element;
}

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));

function safeHref(value) {
  const href = String(value || '').trim();
  if (!href || /[\u0000-\u001f\u007f]/.test(href)) return null;
  if (href.startsWith('#')) return href;
  try {
    const url = new URL(href);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function sanitizeHTML(html) {
  const source = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const output = document.createElement('div');
  const copy = (input, parent) => {
    if (input.nodeType === Node.TEXT_NODE) { parent.append(document.createTextNode(input.data)); return; }
    if (input.nodeType !== Node.ELEMENT_NODE || DISCARD.has(input.tagName)) return;
    let target = parent;
    if (ALLOWED.has(input.tagName)) {
      let tag = input.tagName.toLowerCase();
      if (tag === 'b') tag = 'strong';
      if (tag === 'i') tag = 'em';
      const href = tag === 'a' ? safeHref(input.getAttribute('href')) : null;
      if (tag !== 'a' || href) {
        target = document.createElement(tag);
        if (href) {
          target.setAttribute('href', href);
          if (!href.startsWith('#')) { target.target = '_blank'; target.rel = 'noopener noreferrer'; }
        }
        if (input.hasAttribute('title')) target.title = input.getAttribute('title');
        for (const attribute of ['colspan','rowspan','start']) {
          const value = input.getAttribute(attribute);
          if (value && /^\d{1,4}$/.test(value)) target.setAttribute(attribute, value);
        }
        parent.append(target);
      }
    }
    if (input.tagName === 'SPAN') {
      const styles = input.style;
      const marks = [];
      if (styles.fontWeight === 'bold' || Number(styles.fontWeight) >= 600) marks.push('strong');
      if (styles.fontStyle === 'italic') marks.push('em');
      if (/\bunderline\b/.test(styles.textDecoration || styles.textDecorationLine)) marks.push('u');
      for (const mark of marks) { const wrapper = document.createElement(mark); target.append(wrapper); target = wrapper; }
    }
    for (const child of input.childNodes) copy(child, target);
  };
  for (const child of source.body.childNodes) copy(child, output);
  if (!output.textContent.replace(/[\s\u200b]/g, '') && !output.querySelector('table,hr')) return '';
  return output.innerHTML;
}

async function request(url, options = {}) {
  const response = await apiFetch(url, {...options, headers:{'Content-Type':'application/json',...options.headers}});
  let data;
  try { data = await response.json(); } catch { throw new Error('O arquivo não respondeu como esperado. Tente novamente.'); }
  if (!response.ok) {
    const error = new Error(data.error || 'Não foi possível salvar este documento.');
    error.status = response.status;
    throw error;
  }
  if (typeof data.html !== 'string' || typeof data.version !== 'string') throw new Error('A resposta do arquivo está incompleta. Tente novamente.');
  return data;
}

function selectionOffsets(editor) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return null;
  const range = selection.getRangeAt(0);
  const prefix = document.createRange();
  prefix.selectNodeContents(editor);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  return {start, end:start + range.toString().length};
}

function restoreOffsets(editor, offsets) {
  if (!offsets) return;
  const range = document.createRange();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const points = {};
  let count = 0;
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    for (const key of ['start','end']) if (!points[key] && offsets[key] <= count + text.length) points[key] = {node:text, offset:Math.max(0,offsets[key] - count)};
    count += text.length;
  }
  if (!points.start || !points.end) return;
  range.setStart(points.start.node, points.start.offset);
  range.setEnd(points.end.node, points.end.offset);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

export class DocumentEditor {
  constructor({container, onClose = () => {}, onChange = () => {}}) {
    this.container = container;
    this.onClose = onClose;
    this.onChange = onChange;
    this.session = null;
    this.sequence = 0;
  }

  async open(article, kind = 'fichamento') {
    if (!LABELS[kind]) throw new Error('Tipo de documento desconhecido.');
    if (this.session && await this.close() === false) return false;
    const session = {
      article, kind, endpoint:`/api/articles/${encodeURIComponent(article.id)}/documents/${kind}`,
      owner:`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      prefix:`margem-document-draft:${encodeURIComponent(article.id)}:${kind}:`,
      sequence:++this.sequence, version:null, savedHTML:'', dirty:false, revision:0,
      saving:null, timer:null, ready:false, conflict:false, error:null, cleanups:[],
      recovery:null, draftKey:null, recoveredKey:null, downloadedRevision:-1, selection:null,
    };
    this.session = session;
    this._build(session);
    this._bind(session);
    await this._load(session);
    return session.ready;
  }

  _listen(session, target, name, callback, options) {
    target.addEventListener(name, callback, options);
    session.cleanups.push(() => target.removeEventListener(name, callback, options));
  }

  _build(session) {
    const shell = node('div', 'doc-shell');
    session.shell = shell;
    const header = node('header', 'doc-header');
    const left = node('div', 'doc-header-left');
    session.back = button('Voltar', () => this._leave(session), 'back', 'doc-back');
    const heading = node('div', 'doc-heading');
    const articleTitle = session.article.title || session.article.filename || 'Artigo';
    heading.append(node('p', 'doc-kind', LABELS[session.kind]), node('h1', 'doc-article-title', articleTitle));
    left.append(session.back, heading);
    const actions = node('div', 'doc-header-actions');
    session.status = node('span', 'doc-save-status', 'Abrindo arquivo…');
    session.status.setAttribute('role', 'status');
    session.download = button('Baixar HTML', () => this._download(session), 'download', 'doc-secondary');
    session.save = button('Salvar', () => this._save(session), 'save', 'doc-primary');
    actions.append(session.status, session.download, session.save);
    header.append(left, actions);

    session.toolbar = node('div', 'doc-toolbar');
    session.toolbar.setAttribute('role', 'toolbar');
    session.toolbar.setAttribute('aria-label', 'Formatação do documento');
    session.tools = [];
    const addTool = (label, command, iconName, text, value = null) => {
      const tool = button(label, () => this._command(session, command, value), iconName, 'doc-tool');
      if (text) tool.append(node('span', `doc-tool-${command}`, text));
      tool.dataset.command = command;
      tool.setAttribute('aria-pressed', 'false');
      this._listen(session, tool, 'pointerdown', event => event.preventDefault());
      session.tools.push(tool);
      session.toolbar.append(tool);
      return tool;
    };
    addTool('Desfazer', 'undo', 'undo');
    addTool('Refazer', 'redo', 'redo');
    session.toolbar.append(node('span', 'doc-tool-divider'));
    session.blockSelect = node('select', 'doc-block-select');
    session.blockSelect.setAttribute('aria-label', 'Estilo do parágrafo');
    for (const [value, label] of [['p','Texto normal'],['h1','Título 1'],['h2','Título 2'],['h3','Título 3']]) {
      const option = node('option', '', label); option.value = value; session.blockSelect.append(option);
    }
    this._listen(session, session.blockSelect, 'change', () => this._command(session, 'formatBlock', session.blockSelect.value));
    session.toolbar.append(session.blockSelect, node('span', 'doc-tool-divider'));
    addTool('Negrito', 'bold', null, 'B');
    addTool('Itálico', 'italic', null, 'I');
    addTool('Sublinhado', 'underline', null, 'U');
    session.toolbar.append(node('span', 'doc-tool-divider'));
    addTool('Lista com marcadores', 'insertUnorderedList', 'list');
    addTool('Lista numerada', 'insertOrderedList', 'ordered');
    addTool('Citação em bloco', 'formatBlock', 'quote', null, 'blockquote');
    session.linkButton = button('Inserir ou editar link', () => this._showLink(session), 'link', 'doc-tool');
    this._listen(session, session.linkButton, 'pointerdown', event => event.preventDefault());
    session.tools.push(session.linkButton);
    session.toolbar.append(session.linkButton);
    addTool('Remover formatação do trecho', 'removeFormat', 'clear');
    session.toolbar.append(node('span', 'doc-toolbar-hint', 'Ctrl / ⌘ S para salvar'));

    session.notice = node('div', 'doc-notice');
    session.notice.hidden = true;
    session.notice.setAttribute('role', 'status');
    session.linkForm = this._buildLinkForm(session);
    const workspace = node('div', 'doc-workspace');
    session.scroll = node('div', 'doc-scroll');
    session.scroll.setAttribute('aria-label', 'Página do documento');
    const paper = node('div', 'doc-paper');
    session.editor = node('div', 'doc-editor');
    session.editor.contentEditable = 'false';
    session.editor.setAttribute('role', 'textbox');
    session.editor.setAttribute('aria-multiline', 'true');
    session.editor.setAttribute('aria-label', `Texto do ${LABELS[session.kind].toLocaleLowerCase('pt-BR')}`);
    session.editor.setAttribute('data-placeholder', `Comece seu ${session.kind}…`);
    session.editor.setAttribute('data-empty', 'true');
    session.editor.spellcheck = true;
    session.editor.lang = 'pt-BR';
    paper.append(session.editor);
    session.scroll.append(paper);
    const sidebar = node('aside', 'doc-sidebar');
    sidebar.setAttribute('aria-label', 'Informações do documento');
    sidebar.append(node('p', 'doc-sidebar-label', 'SEU TEXTO'));
    session.words = node('p', 'doc-word-count', '0');
    session.wordLabel = node('p', 'doc-stat-caption', 'palavras');
    session.readingTime = node('p', 'doc-reading-time', 'Ainda em branco');
    sidebar.append(session.words, session.wordLabel, session.readingTime);
    const details = node('div', 'doc-file-details');
    details.append(node('p', 'doc-sidebar-label', 'ARQUIVO LOCAL'), node('p', 'doc-filename', `${session.kind}.html`));
    session.updated = node('p', 'doc-updated', 'Seu texto é salvo automaticamente.');
    details.append(session.updated);
    session.backup = button('Rascunho guardado', () => this._showBackup(session), null, 'doc-backup-button');
    session.backup.hidden = true;
    details.append(session.backup);
    sidebar.append(details, node('p', 'doc-sidebar-hint', 'Use títulos e listas para organizar suas ideias. Você pode baixar o HTML e continuar a escrever depois.'));
    workspace.append(session.scroll, sidebar);
    shell.append(header, session.toolbar, session.linkForm, session.notice, workspace);
    this.container.replaceChildren(shell);
    this._syncTools(session);
  }

  _buildLinkForm(session) {
    const form = node('form', 'doc-link-form');
    form.hidden = true;
    const label = node('label', '', 'Endereço do link');
    session.linkInput = node('input');
    session.linkInput.type = 'text';
    session.linkInput.inputMode = 'url';
    session.linkInput.placeholder = 'https://…';
    session.linkInput.setAttribute('aria-label', 'Endereço do link');
    label.append(session.linkInput);
    const insert = node('button', 'doc-button doc-primary', 'Inserir link');
    insert.type = 'submit';
    session.linkError = node('span', 'doc-link-error');
    session.linkError.setAttribute('role', 'alert');
    form.append(label, insert, button('Remover link', () => {
      form.hidden = true; this._command(session, 'unlink');
    }), button('Fechar', () => { form.hidden = true; this._restoreSelection(session); }), session.linkError);
    this._listen(session, form, 'submit', event => {
      event.preventDefault();
      const href = safeHref(session.linkInput.value);
      if (!href) { session.linkError.textContent = 'Use um endereço http://, https:// ou uma âncora #.'; session.linkInput.focus(); return; }
      form.hidden = true;
      this._restoreSelection(session);
      const selection = window.getSelection();
      if (selection?.isCollapsed) document.execCommand('insertHTML', false, `<a href="${escapeHTML(href)}">${escapeHTML(href)}</a>`);
      else document.execCommand('createLink', false, href);
      this._changed(session);
    });
    this._listen(session, form, 'keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); form.hidden = true; this._restoreSelection(session); }
    });
    return form;
  }

  async _load(session) {
    session.ready = false;
    this._syncTools(session);
    session.controller?.abort();
    session.controller = new AbortController();
    try {
      const data = await request(session.endpoint, {signal:session.controller.signal});
      if (this.session !== session) return;
      session.editor.innerHTML = sanitizeHTML(data.html);
      session.savedHTML = this._html(session);
      session.version = data.version;
      session.updatedAt = data.updatedAt;
      session.dirty = false;
      session.conflict = false;
      session.error = null;
      session.ready = true;
      session.notice.hidden = true;
      this._updateCounts(session);
      const drafts = this._drafts(session);
      const candidate = drafts.find(draft => !draft.archived && sanitizeHTML(draft.html) !== session.savedHTML);
      if (candidate) this._offerRecovery(session, candidate);
      this._refreshBackup(session);
      this._syncTools(session);
      session.back.focus({preventScroll:true});
    } catch (error) {
      if (this.session !== session || error.name === 'AbortError') return;
      session.error = error.message;
      this._notice(session, 'Não foi possível abrir este arquivo', error.message, [button('Tentar novamente', () => this._load(session), null, 'doc-secondary')]);
      this._syncTools(session);
    }
  }

  _bind(session) {
    this._listen(session, session.editor, 'input', () => this._changed(session));
    this._listen(session, session.editor, 'compositionstart', () => { session.composing = true; });
    this._listen(session, session.editor, 'compositionend', () => { session.composing = false; this._changed(session); });
    this._listen(session, document, 'selectionchange', () => {
      const selection = window.getSelection();
      if (!selection?.rangeCount || !session.editor.contains(selection.anchorNode) || !session.editor.contains(selection.focusNode)) return;
      session.selection = selection.getRangeAt(0).cloneRange();
      this._syncFormatting(session);
    });
    this._listen(session, session.editor, 'paste', event => {
      event.preventDefault();
      const clipboard = event.clipboardData;
      const html = clipboard?.getData('text/html');
      const text = clipboard?.getData('text/plain') || '';
      document.execCommand('insertHTML', false, html ? sanitizeHTML(html) : escapeHTML(text).replace(/\r\n?|\n/g, '<br>'));
      this._changed(session);
    });
    this._listen(session, session.editor, 'dragover', event => event.preventDefault());
    this._listen(session, session.editor, 'drop', event => {
      event.preventDefault();
      const html = event.dataTransfer?.getData('text/html');
      const text = event.dataTransfer?.getData('text/plain');
      if (!html && !text) return;
      const caret = document.caretRangeFromPoint?.(event.clientX, event.clientY);
      if (caret && session.editor.contains(caret.startContainer)) { const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(caret); }
      document.execCommand('insertHTML', false, html ? sanitizeHTML(html) : escapeHTML(text).replace(/\r\n?|\n/g, '<br>'));
      this._changed(session);
    });
    this._listen(session, document, 'keydown', event => {
      if (this.session !== session || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      this._save(session);
    });
    this._listen(session, window, 'beforeunload', event => {
      if (!session.dirty) return;
      this._storeDraft(session);
      event.preventDefault();
      event.returnValue = '';
    });
    this._listen(session, window, 'pagehide', () => { if (session.dirty) this._storeDraft(session); });
    this._listen(session, document, 'visibilitychange', () => {
      if (document.hidden && session.dirty) { this._storeDraft(session); this._save(session); }
    });
  }

  _html(session) { return sanitizeHTML(session.editor.innerHTML); }

  _changed(session) {
    if (this.session !== session || !session.ready || session.recovery) return;
    session.revision += 1;
    session.dirty = this._html(session) !== session.savedHTML;
    this._updateCounts(session);
    if (session.dirty) this._storeDraft(session);
    else this._removeOwnedDrafts(session);
    clearTimeout(session.timer);
    if (session.dirty && !session.conflict && !session.composing) session.timer = setTimeout(() => this._save(session), 1000);
    this._syncTools(session);
  }

  _updateCounts(session) {
    const text = session.editor.innerText || session.editor.textContent || '';
    const count = (text.trim().match(/\S+/gu) || []).length;
    session.words.textContent = count.toLocaleString('pt-BR');
    session.wordLabel.textContent = count === 1 ? 'palavra' : 'palavras';
    session.readingTime.textContent = count ? `${Math.max(1,Math.ceil(count / 200))} min para reler` : 'Ainda em branco';
    session.editor.dataset.empty = !text.replace(/[\s\u200b]/g, '') && !session.editor.querySelector('table,hr') ? 'true' : 'false';
  }

  _syncTools(session) {
    const editable = session.ready && !session.recovery;
    session.editor.contentEditable = String(editable);
    session.editor.setAttribute('aria-busy', String(!session.ready));
    for (const tool of session.tools) tool.disabled = !editable;
    session.blockSelect.disabled = !editable;
    session.save.disabled = !session.ready || Boolean(session.recovery || session.conflict || session.saving);
    session.download.disabled = !session.ready;
    session.status.classList.toggle('doc-status-error', Boolean(session.error || session.conflict));
    session.status.textContent = !session.ready ? (session.error ? 'Arquivo indisponível' : 'Abrindo arquivo…')
      : session.recovery ? 'Rascunho disponível'
      : session.conflict ? 'Conflito entre versões'
      : session.saving ? 'Salvando…'
      : session.error ? 'Alterações não salvas'
      : session.dirty ? 'Alterações por salvar' : 'Salvo';
    if (session.updatedAt) {
      const date = new Date(session.updatedAt);
      session.updated.textContent = Number.isNaN(date.getTime()) ? 'Salvo no arquivo.' : `Salvo em ${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.`;
    } else session.updated.textContent = 'Seu texto é salvo automaticamente.';
  }

  _syncFormatting(session) {
    for (const tool of session.tools) {
      const command = tool.dataset.command;
      if (!['bold','italic','underline','insertUnorderedList','insertOrderedList'].includes(command)) continue;
      try { tool.setAttribute('aria-pressed', String(document.queryCommandState(command))); } catch {}
    }
    const selection = window.getSelection();
    let current = selection?.anchorNode;
    if (current?.nodeType === Node.TEXT_NODE) current = current.parentElement;
    const heading = current?.closest?.('h1,h2,h3');
    session.blockSelect.value = heading && session.editor.contains(heading) ? heading.tagName.toLowerCase() : 'p';
  }

  _restoreSelection(session) {
    session.editor.focus({preventScroll:true});
    const selection = window.getSelection();
    if (session.selection && session.editor.contains(session.selection.startContainer) && session.editor.contains(session.selection.endContainer)) {
      selection.removeAllRanges(); selection.addRange(session.selection);
    } else if (!session.editor.contains(selection.anchorNode)) {
      const range = document.createRange(); range.selectNodeContents(session.editor); range.collapse(false);
      selection.removeAllRanges(); selection.addRange(range);
    }
  }

  _command(session, command, value = null) {
    if (!session.ready || session.recovery) return;
    this._restoreSelection(session);
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand(command, false, value);
    this._changed(session);
    this._syncFormatting(session);
  }

  _showLink(session) {
    if (!session.ready || session.recovery) return;
    this._restoreSelection(session);
    const range = window.getSelection()?.getRangeAt(0);
    if (range) session.selection = range.cloneRange();
    const element = range?.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : range?.startContainer;
    session.linkInput.value = element?.closest?.('a')?.getAttribute('href') || '';
    session.linkError.textContent = '';
    session.linkForm.hidden = false;
    session.linkInput.focus();
  }

  async _save(session) {
    clearTimeout(session.timer);
    if (this.session !== session || !session.ready || session.recovery || session.conflict) return false;
    if (session.saving) {
      const success = await session.saving;
      return success && session.dirty ? this._save(session) : success;
    }
    if (!session.dirty) { session.error = null; this._syncTools(session); return true; }
    const html = this._html(session);
    const version = session.version;
    const revision = session.revision;
    this._storeDraft(session);
    const operation = (async () => {
      try {
        const data = await request(session.endpoint, {method:'PUT',body:JSON.stringify({html,version})});
        if (this.session !== session) return false;
        const savedHTML = sanitizeHTML(data.html);
        if (session.revision === revision && savedHTML !== html) {
          const selection = selectionOffsets(session.editor);
          session.editor.innerHTML = savedHTML;
          restoreOffsets(session.editor, selection);
        }
        session.savedHTML = savedHTML;
        session.version = data.version;
        session.updatedAt = data.updatedAt;
        session.error = null;
        session.dirty = this._html(session) !== savedHTML;
        if (session.dirty) this._storeDraft(session);
        else {
          this._removeOwnedDrafts(session);
          if (session.recoveredKey) { try { localStorage.removeItem(session.recoveredKey); } catch {} session.recoveredKey = null; }
        }
        session.notice.hidden = true;
        this._refreshBackup(session);
        try { this.onChange(session.article, session.kind, data); } catch {}
        return true;
      } catch (error) {
        if (this.session !== session) return false;
        session.error = error.message;
        session.conflict = error.status === 409;
        const backedUp = this._storeDraft(session);
        const actions = session.conflict
          ? [button('Baixar minha versão', () => this._download(session), 'download', 'doc-secondary'), button('Recarregar arquivo', () => this._reload(session), null, 'doc-secondary')]
          : [button('Tentar salvar novamente', () => this._save(session), null, 'doc-secondary'), button('Baixar minha versão', () => this._download(session), 'download')];
        this._notice(session, session.conflict ? 'O arquivo mudou em outro lugar' : 'Seu texto ainda não foi salvo',
          `${session.conflict ? 'Sua edição continua aqui. Baixe sua versão ou recarregue o arquivo para ver a versão atual.' : error.message} ${backedUp ? 'Um rascunho desta edição está guardado neste navegador.' : 'Baixe sua versão para guardar uma cópia.'}`, actions);
        return false;
      }
    })();
    session.saving = operation;
    this._syncTools(session);
    const success = await operation;
    if (session.saving === operation) session.saving = null;
    this._syncTools(session);
    if (success && session.dirty) return this._save(session);
    return success;
  }

  _notice(session, title, message, actions = []) {
    const content = node('div', 'doc-notice-content');
    content.append(node('strong', '', title), node('p', '', message));
    const controls = node('div', 'doc-notice-actions');
    controls.append(...actions);
    session.notice.replaceChildren(content, controls);
    session.notice.hidden = false;
  }

  _drafts(session) {
    const drafts = [];
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key?.startsWith(session.prefix)) continue;
        try {
          const draft = JSON.parse(localStorage.getItem(key));
          if (typeof draft.html === 'string' && typeof draft.version === 'string') drafts.push({...draft,key});
        } catch {}
      }
    } catch { return []; }
    return drafts.sort((left,right) => (Date.parse(right.updatedAt) || 0) - (Date.parse(left.updatedAt) || 0));
  }

  _storeDraft(session, {archive = false} = {}) {
    if (!session.version) return false;
    const key = `${session.prefix}${session.version}:${session.owner}${archive ? `:backup:${Date.now()}` : ''}`;
    const draft = {html:this._html(session), version:session.version, updatedAt:new Date().toISOString(), archived:archive, owner:session.owner};
    try {
      localStorage.setItem(key, JSON.stringify(draft));
      if (session.draftKey && session.draftKey !== key) localStorage.removeItem(session.draftKey);
      session.draftKey = archive ? null : key;
      if (archive) {
        const older = this._drafts(session).filter(item => item.archived).slice(5);
        for (const item of older) localStorage.removeItem(item.key);
      }
      return true;
    } catch { return false; }
  }

  _removeOwnedDrafts(session) {
    try {
      for (const draft of this._drafts(session)) if (!draft.archived && draft.owner === session.owner) localStorage.removeItem(draft.key);
      session.draftKey = null;
    } catch {}
  }

  _refreshBackup(session) {
    session.backup.hidden = !this._drafts(session).some(draft => draft.archived);
  }

  _offerRecovery(session, draft) {
    session.recovery = draft;
    this._notice(session, 'Há um rascunho para recuperar', draft.version === session.version
      ? 'Uma edição anterior ficou guardada neste navegador. Recupere seu texto ou continue com o arquivo salvo.'
      : 'Este rascunho foi criado antes de o arquivo mudar. Você pode baixá-lo ou abri-lo para consultar sua edição.', [
      button('Recuperar rascunho', () => {
        session.recovery = null;
        session.recoveredKey = draft.key;
        session.editor.innerHTML = sanitizeHTML(draft.html);
        if (draft.version !== session.version) {
          session.version = draft.version;
          session.conflict = true;
          session.error = 'O arquivo mudou desde este rascunho.';
          this._notice(session, 'Rascunho recuperado para consulta', 'Sua edição está no editor. Baixe uma cópia para guardá-la ou recarregue o arquivo atual.', [button('Baixar minha versão', () => this._download(session), 'download', 'doc-secondary'), button('Recarregar arquivo', () => this._reload(session), null, 'doc-secondary')]);
        } else session.notice.hidden = true;
        this._changed(session);
        this._syncTools(session);
        session.editor.focus();
      }, null, 'doc-secondary'),
      button('Baixar rascunho', () => this._download(session, draft.html, '-rascunho'), 'download'),
      button('Continuar com arquivo', () => {
        try {
          localStorage.setItem(draft.key, JSON.stringify({...draft, archived:true}));
        } catch {}
        session.recovery = null;
        session.notice.hidden = true;
        this._refreshBackup(session);
        this._syncTools(session);
        session.editor.focus();
      }),
    ]);
    this._syncTools(session);
  }

  async _showBackup(session) {
    if (session.recovery) return;
    if (session.dirty && await this._save(session) === false) return;
    const draft = this._drafts(session).find(item => item.archived);
    if (draft) this._offerRecovery(session, draft);
  }

  async _reload(session) {
    if (session.saving) await session.saving;
    clearTimeout(session.timer);
    const preserved = !session.dirty || this._storeDraft(session, {archive:true}) || session.downloadedRevision === session.revision;
    if (!preserved) {
      this._notice(session, 'Guarde sua edição antes de recarregar', 'O navegador não conseguiu guardar o rascunho. Baixe sua versão e, depois, recarregue o arquivo.', [button('Baixar minha versão', () => this._download(session), 'download', 'doc-secondary'), button('Recarregar arquivo', () => this._reload(session), null, 'doc-secondary')]);
      return;
    }
    if (session.recoveredKey) {
      try {
        const original = JSON.parse(localStorage.getItem(session.recoveredKey));
        if (original) localStorage.setItem(session.recoveredKey, JSON.stringify({...original, archived:true}));
      } catch {}
    }
    session.recovery = null;
    session.recoveredKey = null;
    await this._load(session);
  }

  _download(session, html = null, suffix = '') {
    const content = sanitizeHTML(html == null ? session.editor.innerHTML : html);
    const title = `${LABELS[session.kind]} — ${session.article.title || session.article.filename || 'Artigo'}`;
    const standalone = `<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHTML(title)}</title><style>body{margin:0;background:#f4f5f0;color:#24332b;font:18px/1.8 Georgia,serif}article{max-width:790px;margin:36px auto;padding:48px 56px;background:#fffefa;overflow-wrap:break-word}h1,h2,h3{line-height:1.35}a{color:#2e624b}blockquote{border-left:3px solid #d2ddcf;margin:1.5em 0;padding-left:24px}table{border-collapse:collapse;width:100%;font-size:.9em}td,th{padding:9px;border:1px solid #d2ddcf}pre{overflow:auto;white-space:pre-wrap}code{font-size:.82em}@media(max-width:650px){article{margin:0;padding:30px 23px}}@media print{body,article{background:white}article{margin:0;padding:0;max-width:none}}</style></head><body><article data-document="${session.kind}">${content}</article></body></html>`;
    const url = URL.createObjectURL(new Blob([standalone], {type:'text/html;charset=utf-8'}));
    const link = node('a');
    link.href = url;
    link.download = `${session.kind}${suffix}.html`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    if (html == null) session.downloadedRevision = session.revision;
  }

  async _leave(session) {
    if (session.leaving) return;
    session.leaving = true;
    if (await this.close()) this.onClose();
    else session.leaving = false;
  }

  async close() {
    const session = this.session;
    if (!session) return true;
    clearTimeout(session.timer);
    if (session.conflict) return false;
    if (session.dirty && await this._save(session) === false) return false;
    if (session.saving && await session.saving === false) return false;
    session.controller?.abort();
    for (const cleanup of session.cleanups) cleanup();
    this.session = null;
    this.container.replaceChildren();
    return true;
  }
}
