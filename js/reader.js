import { prepareGlossary } from './glossary.js';
import { buildTextIndex, anchorFromRange, rangesForAnnotations, revealRange } from './anchors.js';
import { PassageAssistant } from './model-panel.js';
import { SpeechPlayer } from './speech-player.js';
import { apiFetch, capabilities } from './data.js';

const ICONS = {
  back: '<path d="m14 7-5 5 5 5"/><path d="M9 12h11"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  moon: '<path d="M21 13.1A9 9 0 0 1 10.9 3 9 9 0 1 0 21 13.1Z"/>',
  focus: '<path d="M8 3H4v4m12-4h4v4M4 17v4h4m12-4v4h-4M8 9h8m-8 4h8m-8 4h5"/>',
  contents: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  note: '<path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9"/><path d="m19 2 3 3-10 10-4 1 1-4Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  link: '<path d="M15 3h6v6m-9 3 9-9M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  gloss: '<path d="M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-3H4V4Zm16 0h-4a3 3 0 0 0-3 3m0 14a4 4 0 0 1 4-3h3V4Z"/>',
  highlight: '<path d="m15 3 6 6-9 9-6-6 9-9ZM6 12l-3 7 7-3M3 21h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  headphones: '<path d="M4 14v-3a8 8 0 0 1 16 0v3M4 12H3v7h4v-7H4Zm16 0h1v7h-4v-7h3Z"/>',
};

function icon(name) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('fill', 'none');
  node.setAttribute('stroke', 'currentColor');
  node.setAttribute('stroke-width', '1.65');
  node.setAttribute('stroke-linecap', 'round');
  node.setAttribute('stroke-linejoin', 'round');
  node.innerHTML = ICONS[name] || '';
  return node;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label, iconName, action, className = '') {
  const node = element('button', `reader-button ${className}`.trim());
  node.type = 'button';
  node.title = label;
  node.setAttribute('aria-label', label);
  if (iconName) node.append(icon(iconName));
  if (label && !className.includes('reader-icon-button')) node.append(element('span', '', label));
  node.addEventListener('click', action);
  return node;
}

const clamp = (number, min = 0, max = 1) => Math.min(max, Math.max(min, Number(number) || 0));
const searchText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

async function request(url, method, data, keepalive = false) {
  const body = data === undefined ? undefined : JSON.stringify(data);
  const response = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: keepalive && (!body || new TextEncoder().encode(body).byteLength < 60000),
  });
  if (!response.ok) {
    let message;
    try { message = (await response.json()).error; } catch {}
    throw new Error(message || 'Não foi possível salvar agora.');
  }
  return response.json();
}

export class ArticleReader {
  constructor({ container, onClose = () => {}, onStateChange = () => {}, onSettingsChange = () => {}, onDocument = () => {} }) {
    this.container = container;
    this.onClose = onClose;
    this.onStateChange = onStateChange;
    this.onSettingsChange = onSettingsChange;
    this.onDocument = onDocument;
    this.assistant = new PassageAssistant({ onSaveAnnotation: async (article, anchor, note) => {
      const session = this.session;
      if (!session || session.article.id !== article.id) throw new Error('Abra o artigo para guardar esta consulta.');
      const now = new Date().toISOString();
      this._saveAnnotation(session, { ...anchor, id: this._annotationId(), note, createdAt: now, updatedAt: now });
      if (!await this._flush(session)) throw new Error('A anotação continua no leitor. Tente salvar novamente.');
    } });
    this.session = null;
    this.settings = {};
    this.settingsQueue = Promise.resolve();
    this.openSequence = 0;
  }

  async open(article, articleState = {}, settings = {}) {
    const sequence = ++this.openSequence;
    if (await this.close(false) === false) return;
    if (sequence !== this.openSequence) return;
    this.settings = {
      fontSize: 19, fontFamily: 'serif', theme: 'light', focusMode: false, showPageMarkers: false, glossaryMode: 'tooltip',
      ...settings,
    };
    this.settings.fontSize = clamp(this.settings.fontSize, 15, 27);
    const session = {
      article, state: { status: 'unread', progress: 0, scroll: 0, position: null, notes: '', annotations: [], ...articleState },
      pending: {}, flushing: null, timer: null, cleanups: [], ready: false,
    };
    this._restoreDraft(session);
    this.session = session;
    this.container.replaceChildren();
    const shell = element('div', 'reader-shell');
    session.shell = shell;
    this.container.append(shell);
    this._buildChrome(session);
    this._applySettings(session);
    const loading = element('div', 'reader-loading');
    loading.append(element('span', 'reader-loading-mark', 'L'), element('p', '', 'Preparando sua leitura…'));
    session.scroll.append(loading);
    try {
      const response = await apiFetch(article.contentUrl);
      if (!response.ok) throw new Error('Não foi possível abrir este artigo.');
      const content = await response.json();
      if (this.session !== session || sequence !== this.openSequence) return;
      session.content = content;
      session.articleNode = element('article', 'reader-article');
      session.articleNode.lang = article.language && article.language !== 'pt' ? article.language : 'pt-BR';
      session.articleNode.innerHTML = content.html;
      session.articleNode.setAttribute('aria-label', content.title || article.title);
      session.glossary = prepareGlossary(session.articleNode, {
        mode: this.settings.glossaryMode,
        portal: session.shell,
        legacyGlossary: content.legacyGlossary,
      });
      session.glossaryButton.hidden = session.glossary.entries.length === 0;
      session.cleanups.push(() => session.glossary.destroy());
      for (const table of session.articleNode.querySelectorAll('table')) {
        if (!table.parentElement.classList.contains('table-wrap')) {
          const wrapper = element('div', 'table-wrap');
          table.before(wrapper);
          wrapper.append(table);
        }
      }
      for (const wrapper of session.articleNode.querySelectorAll('.table-wrap')) {
        wrapper.tabIndex = 0;
        wrapper.setAttribute('role', 'region');
        wrapper.setAttribute('aria-label', 'Tabela; role horizontalmente para ver todas as colunas');
      }
      session.scroll.replaceChildren(session.articleNode);
      session.scroll.append(this._buildEnd(session));
      this._buildAnnotations(session);
      this._paintAnnotations(session);
      this._renderAnnotations(session);
      session.speechPlayer = new SpeechPlayer({container:session.speechHost,root:session.articleNode,scrollContainer:session.scroll});
      session.listenButton.disabled = false;
      session.cleanups.push(() => session.speechPlayer.destroy());
      this._buildOutline(session, content.headings || []);
      this._bindReading(session);
      await this._imagesReady(session);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (this.session !== session) return;
      this._restorePosition(session);
      session.ready = true;
      this._updateProgress(session, false);
      this._queueState(session, {
        lastReadAt: new Date().toISOString(),
        ...(session.state.status === 'unread' ? { status: 'reading' } : {}),
      });
      if (session.recoveredDraft) {
        session.noteStatus.textContent = 'Recuperamos anotações que ainda não tinham sido salvas.';
        this._flush(session);
      }
      session.backButton.focus({ preventScroll: true });
    } catch (error) {
      if (this.session !== session) return;
      const failure = element('div', 'reader-loading reader-load-error');
      failure.append(element('h2', '', 'Este artigo não abriu'), element('p', '', error.message));
      failure.append(button('Tentar novamente', null, () => this.open(article, session.state, this.settings)));
      session.scroll.replaceChildren(failure);
    }
  }

  _buildChrome(session) {
    const topbar = element('header', 'reader-topbar');
    const topLeft = element('div', 'reader-topbar-left');
    session.backButton = button('Biblioteca', 'back', () => this._leave(), 'reader-back');
    const divider = element('span', 'reader-topbar-divider');
    const title = element('div', 'reader-topbar-title', session.article.title);
    title.title = session.article.title;
    topLeft.append(session.backButton, divider, title);
    const controls = element('div', 'reader-controls');
    session.favorite = button('Favoritar artigo', 'star', () => {
      this._queueState(session, { favorite: !session.state.favorite });
      this._updateFavorite(session);
    }, 'reader-icon-button reader-favorite');
    this._updateFavorite(session);
    const sizeControls = element('div', 'reader-size-controls');
    sizeControls.setAttribute('role', 'group');
    sizeControls.setAttribute('aria-label', 'Tamanho do texto');
    const smaller = button('Diminuir tamanho do texto', null, () => this._changeSettings({ fontSize: clamp(this.settings.fontSize - 1, 15, 27) }), 'reader-icon-button reader-text-button');
    smaller.textContent = 'A−';
    const larger = button('Aumentar tamanho do texto', null, () => this._changeSettings({ fontSize: clamp(this.settings.fontSize + 1, 15, 27) }), 'reader-icon-button reader-text-button');
    larger.textContent = 'A+';
    sizeControls.append(smaller, larger);
    session.fontButton = button('Alternar fonte do texto', null, () => this._changeSettings({ fontFamily: this.settings.fontFamily === 'serif' ? 'sans' : 'serif' }), 'reader-icon-button reader-font-button');
    session.fontButton.textContent = 'Aa';
    session.themeButton = button('Alternar tema', 'moon', () => this._changeSettings({ theme: this.settings.theme === 'dark' ? 'light' : 'dark' }), 'reader-icon-button');
    session.focusButton = button('Modo foco', 'focus', () => this._changeSettings({ focusMode: !this.settings.focusMode }), 'reader-icon-button');
    session.glossaryButton = button('Mostrar traduções no texto', 'gloss', () => this._changeSettings({
      glossaryMode: this.settings.glossaryMode === 'inline' ? 'tooltip' : 'inline',
    }), 'reader-icon-button reader-glossary-toggle');
    session.glossaryButton.hidden = true;
    session.notesButton = button('Notas', 'note', () => this._toggleNotes(session));
    session.notesButton.setAttribute('aria-expanded', 'false');
    const readingDocument = button('Fichamento', 'note', () => this.onDocument(session.article, 'fichamento'), 'reader-document-button');
    const payloadDocument = button('Para LLM', 'gloss', () => this.onDocument(session.article, 'conteudo-llm'), 'reader-document-button');
    payloadDocument.title = 'Ler e editar o conteúdo para LLM';
    payloadDocument.setAttribute('aria-label', 'Conteúdo para LLM');
    session.listenButton = button('Ouvir', 'headphones', () => session.speechPlayer?.toggle(), 'reader-document-button reader-listen-button');
    session.listenButton.disabled = true;
    session.listenButton.setAttribute('aria-expanded','false');
    session.listenButton.setAttribute('aria-controls','reader-speech-player');
    if (session.article.languages?.length > 1) {
      const languages = element('nav', 'reader-languages');
      languages.setAttribute('aria-label', 'Idioma do texto');
      for (const { code, name, href } of session.article.languages) {
        const link = element('a', '', name);
        link.href = href;
        link.dataset.language = code;
        if (code === session.article.language) link.setAttribute('aria-current', 'true');
        languages.append(link);
      }
      topbar.append(languages);
    }
    controls.append(session.favorite, sizeControls, session.fontButton, session.themeButton, session.focusButton, session.glossaryButton, readingDocument, payloadDocument, session.listenButton, session.notesButton);
    topbar.append(topLeft, controls);
    const progressTrack = element('div', 'reader-progress-track');
    session.progressBar = element('div', 'reader-progress-fill');
    progressTrack.append(session.progressBar);
    const workspace = element('div', 'reader-workspace');
    session.workspace = workspace;
    session.outline = element('aside', 'reader-outline');
    session.outline.id = 'reader-outline';
    const outlineHeader = element('div', 'reader-outline-header');
    outlineHeader.append(element('p', 'reader-eyebrow', 'NESTE TEXTO'));
    outlineHeader.append(button('Fechar sumário', 'close', () => this._toggleOutline(session, false), 'reader-icon-button reader-mobile-only'));
    session.outline.append(outlineHeader);
    session.outlineNav = element('nav', 'reader-outline-nav');
    session.outlineNav.setAttribute('aria-label', 'Sumário do artigo');
    session.outline.append(session.outlineNav);
    const outlineFooter = element('div', 'reader-outline-footer');
    const sourceURL = session.article.originalUrl || session.article.pdfUrl;
    if (sourceURL) {
      const link = element('a', 'reader-source-link', 'Original em PDF');
      link.href = sourceURL;
      if (!sourceURL.startsWith('#')) link.target = '_blank';
      link.rel = 'noopener';
      link.prepend(icon('link'));
      outlineFooter.append(link);
    }
    outlineFooter.append(element('p', 'reader-source-caption', 'Sua posição é salva automaticamente.'));
    session.outline.append(outlineFooter);
    session.scroll = element('div', 'reader-scroll');
    session.scroll.id = 'reader-scroll';
    session.scroll.tabIndex = 0;
    session.scroll.setAttribute('role', 'region');
    session.scroll.setAttribute('aria-label', 'Conteúdo do artigo');
    session.notesPanel = element('aside', 'reader-notes');
    session.notesPanel.hidden = true;
    session.notesPanel.setAttribute('aria-label', 'Anotações do artigo');
    const notesHeader = element('div', 'reader-notes-header');
    notesHeader.append(element('h2', '', 'Suas anotações'), button('Fechar notas', 'close', () => this._toggleNotes(session, false), 'reader-icon-button'));
    const noteHint = element('p', 'reader-notes-hint', 'Selecione uma passagem para destacar ou acrescentar uma nota.');
    const tabs = element('div', 'reader-note-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Tipo de anotação');
    session.quotesTab = button('Trechos', null, () => this._setNotesTab(session, 'quotes'));
    session.generalTab = button('Notas gerais', null, () => this._setNotesTab(session, 'general'));
    for (const tab of [session.quotesTab, session.generalTab]) tab.setAttribute('role', 'tab');
    session.quotesTab.setAttribute('aria-controls', 'reader-quote-panel');
    session.generalTab.setAttribute('aria-controls', 'reader-general-panel');
    tabs.append(session.quotesTab, session.generalTab);
    session.quotePanel = element('div', 'reader-quote-panel');
    session.quotePanel.id = 'reader-quote-panel';
    session.quotePanel.setAttribute('role', 'tabpanel');
    session.generalPanel = element('div', 'reader-general-panel');
    session.generalPanel.id = 'reader-general-panel';
    session.generalPanel.setAttribute('role', 'tabpanel');
    session.generalPanel.hidden = true;
    session.noteInput = element('textarea', 'reader-note-input');
    session.noteInput.placeholder = 'O que você quer guardar desta leitura?';
    session.noteInput.setAttribute('aria-label', 'Notas do artigo');
    session.noteInput.value = session.state.notes || '';
    session.noteInput.addEventListener('input', () => this._queueState(session, { notes: session.noteInput.value }));
    session.noteStatus = element('p', 'reader-note-status', 'As notas são salvas automaticamente.');
    session.generalPanel.append(session.noteInput, session.noteStatus);
    session.notesPanel.append(notesHeader, noteHint, tabs, session.quotePanel, session.generalPanel);
    session.notesTab = 'quotes';
    session.scrim = button('Fechar painel', null, () => {
      this._toggleOutline(session, false);
      this._toggleNotes(session, false);
    }, 'reader-scrim');
    session.scrim.hidden = true;
    workspace.append(session.outline, session.scroll, session.notesPanel, session.scrim);
    const footer = element('footer', 'reader-footer');
    const footerLeft = element('div', 'reader-footer-left');
    session.outlineToggle = button('Sumário', 'contents', () => this._toggleOutline(session), 'reader-outline-toggle');
    session.outlineToggle.setAttribute('aria-controls', 'reader-outline');
    session.outlineToggle.setAttribute('aria-expanded', 'false');
    session.progressLabel = element('span', 'reader-progress-label', '0% lido');
    footerLeft.append(session.outlineToggle, session.progressLabel);
    session.saveStatus = element('span', 'reader-save-status');
    session.saveStatus.setAttribute('role', 'status');
    session.retrySave = button('Tentar salvar novamente', null, () => this._flush(session), 'reader-retry-save');
    session.retrySave.hidden = true;
    session.doneButton = button('Marcar como lido', 'check', () => this._markDone(session), 'reader-done');
    footer.append(footerLeft, session.saveStatus, session.retrySave, session.doneButton);
    session.speechHost = element('div','reader-speech-host');
    session.speechHost.id = 'reader-speech-player';
    session.speechHost.hidden = true;
    session.speechHost.addEventListener('speech-player-toggle', event => {
      session.listenButton.setAttribute('aria-expanded', String(event.detail.open));
      if (!event.detail.open && session.speechHost.contains(document.activeElement)) {
        session.listenButton.focus({ preventScroll: true });
      }
    });
    session.shell.append(topbar, progressTrack, session.speechHost, workspace, footer);
    this._updateDone(session);
  }

  _buildOutline(session, headings) {
    const idIndex = new Map(Array.from(session.articleNode.querySelectorAll('[id]'), node => [node.id, node]));
    const valid = headings.filter(heading => heading.id && idIndex.has(heading.id));
    session.headingEntries = [];
    const list = element('ol', 'reader-outline-list');
    for (const heading of valid) {
      if (Number(heading.level) === 1) continue;
      const item = element('li', `reader-outline-item reader-outline-level-${Math.min(4, Number(heading.level) || 2)}`);
      const link = element('a', '', buildTextIndex(idIndex.get(heading.id)).text.trim() || heading.text);
      link.href = `#${encodeURIComponent(heading.id)}`;
      const target = idIndex.get(heading.id);
      link.addEventListener('click', event => {
        event.preventDefault();
        target.scrollIntoView({ behavior: this._scrollBehavior(), block: 'start' });
        this._toggleOutline(session, false);
      });
      item.append(link);
      list.append(item);
      session.headingEntries.push({ node: target, link });
    }
    if (!session.headingEntries.length) list.append(element('li', 'reader-outline-empty', 'Este artigo não possui seções identificadas.'));
    session.outlineNav.replaceChildren(list);
    session.idIndex = idIndex;
  }

  _buildEnd(session) {
    const end = element('div', 'reader-end');
    const mark = element('div', 'reader-end-mark');
    mark.append(icon('check'));
    end.append(mark, element('p', 'reader-eyebrow', 'FIM DO ARTIGO'), element('h2', '', 'Uma leitura a mais. Novas ideias pela frente.'));
    end.append(button('Concluir leitura', 'check', () => this._markDone(session), 'reader-end-button'));
    return end;
  }

  _buildAnnotations(session) {
    const search = element('div', 'reader-annotation-search');
    search.append(icon('search'));
    session.noteSearch = element('input');
    session.noteSearch.type = 'search';
    session.noteSearch.placeholder = 'Buscar nos trechos e notas';
    session.noteSearch.setAttribute('aria-label', 'Buscar nas anotações');
    session.noteSearch.addEventListener('input', () => this._renderAnnotations(session));
    search.append(session.noteSearch);
    session.annotationList = element('div', 'reader-annotation-list');
    session.annotationList.setAttribute('aria-live', 'polite');
    session.editor = element('form', 'reader-annotation-editor');
    session.editor.hidden = true;
    session.editorQuote = element('blockquote', 'reader-editor-quote');
    const label = element('label', 'reader-annotation-label', 'Sua nota sobre o trecho');
    label.htmlFor = 'reader-quote-note';
    session.editorInput = element('textarea', 'reader-quote-input');
    session.editorInput.id = 'reader-quote-note';
    session.editorInput.placeholder = 'Uma dúvida, uma conexão, algo para lembrar…';
    session.editorInput.maxLength = 20000;
    session.editorInput.rows = 5;
    const actions = element('div', 'reader-editor-actions');
    const cancel = button('Cancelar', null, () => this._cancelAnnotationEditor(session));
    session.editorSave = button('Salvar nota', 'note', () => {});
    session.editorSave.type = 'submit';
    session.editorSave.classList.add('reader-primary-action');
    session.editorFeedback = element('p', 'reader-editor-feedback');
    session.editorFeedback.setAttribute('role', 'status');
    session.editor.addEventListener('submit', async event => {
      event.preventDefault();
      if (!session.editingAnchor) return;
      const time = new Date().toISOString();
      const editorVersion = session.editorVersion;
      const existing = session.state.annotations.find(note => note.id === session.editingId);
      const annotation = {
        ...session.editingAnchor,
        id: existing?.id || this._annotationId(),
        note: session.editorInput.value.trim(),
        createdAt: existing?.createdAt || time,
        updatedAt: time,
      };
      session.editorSave.disabled = true;
      session.editorInput.disabled = true;
      session.editorFeedback.textContent = 'Salvando…';
      this._saveAnnotation(session, annotation);
      const saved = await this._flush(session);
      if (this.session !== session || editorVersion !== session.editorVersion) return;
      session.editorSave.disabled = false;
      session.editorInput.disabled = false;
      if (saved) {
        this._cancelAnnotationEditor(session);
        this._renderAnnotations(session);
      } else {
        session.editingId = annotation.id;
        session.editorFeedback.textContent = 'A nota continua aqui. Tente salvar novamente.';
      }
    });
    actions.append(cancel, session.editorSave);
    session.editor.append(element('p', 'reader-eyebrow', 'TRECHO SELECIONADO'), session.editorQuote, label,
      session.editorInput, actions, session.editorFeedback);
    session.undoNotice = element('div', 'reader-annotation-undo');
    session.undoNotice.hidden = true;
    session.undoNotice.setAttribute('role', 'status');
    session.quotePanel.append(search, session.editor, session.undoNotice, session.annotationList);
    this._setNotesTab(session, 'quotes');

    session.selectionBar = element('div', 'reader-selection-bar');
    session.selectionBar.dataset.readerIgnore = '';
    session.selectionBar.hidden = true;
    session.selectionBar.setAttribute('role', 'toolbar');
    session.selectionBar.setAttribute('aria-label', 'Ações para o trecho selecionado');
    const annotate = button('Anotar trecho', 'note', () => {
      if (!session.selectedAnchor) return;
      const anchor = session.selectedAnchor;
      this._clearSelection(session);
      this._editAnnotation(session, null, anchor);
    });
    const highlight = button('Destacar', 'highlight', async () => {
      if (!session.selectedAnchor) return;
      const now = new Date().toISOString();
      const annotation = { ...session.selectedAnchor, id: this._annotationId(), note: '', createdAt: now, updatedAt: now };
      this._clearSelection(session);
      this._saveAnnotation(session, annotation);
      await this._flush(session);
    });
    const ask = button('Perguntar', 'gloss', () => {
      if (!session.selectedAnchor) return;
      const anchor = { ...session.selectedAnchor };
      this._clearSelection(session);
      this.assistant.open(session.article, anchor);
    });
    const listen = button('Ouvir trecho','headphones',() => {
      session.speechPlayer?.toggle(true);
      session.speechPlayer?.playSelection();
      if (session.speechPlayer?.engine.getState().status === 'playing') this._clearSelection(session);
      else session.selectionBar.hidden = true;
    });
    session.selectionBar.addEventListener('pointerdown', event => event.preventDefault());
    ask.hidden = !capabilities.model;
    session.selectionBar.append(annotate, highlight, ask, listen);
    session.shell.append(session.selectionBar);
    let selectionTimer;
    const checkSelection = () => {
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(() => {
        if (this.session !== session || !session.ready) return;
        const selection = document.getSelection();
        const range = selection?.rangeCount === 1 && !selection.isCollapsed ? selection.getRangeAt(0) : null;
        const anchor = range && anchorFromRange(session.textIndex, range);
        if (!anchor) { session.selectionBar.hidden = true; session.selectedAnchor = null; return; }
        session.selectedAnchor = anchor;
        const rect = range.getBoundingClientRect();
        const viewport = session.scroll.getBoundingClientRect();
        if (!rect.width || rect.bottom < viewport.top || rect.top > viewport.bottom) {
          session.selectionBar.hidden = true;
          return;
        }
        session.selectionBar.hidden = false;
        const box = session.selectionBar.getBoundingClientRect();
        session.selectionBar.style.left = `${Math.max(8, Math.min(innerWidth - box.width - 8, rect.left + rect.width / 2 - box.width / 2))}px`;
        session.selectionBar.style.top = `${Math.max(viewport.top + 5, rect.top - box.height - 9)}px`;
      }, 90);
    };
    document.addEventListener('selectionchange', checkSelection);
    const onSelectionKey = event => {
      if (event.key === 'Escape' && !session.selectionBar.hidden) {
        event.preventDefault();
        this._clearSelection(session);
      }
    };
    document.addEventListener('keydown', onSelectionKey, true);
    const hideSelection = () => { session.selectionBar.hidden = true; };
    session.scroll.addEventListener('scroll', hideSelection, { passive: true });
    const onHighlightClick = event => {
      if (event.target.closest('a,button,[data-reader-ignore]') || !document.getSelection()?.isCollapsed) return;
      const point = document.caretPositionFromPoint?.(event.clientX, event.clientY);
      const caret = !point && document.caretRangeFromPoint?.(event.clientX, event.clientY);
      const node = point?.offsetNode || caret?.startContainer;
      const offset = point?.offset ?? caret?.startOffset;
      if (!node || !session.articleNode.contains(node)) return;
      const position = session.textIndex.pointOffset(node, offset);
      const found = session.state.annotations.find(note => {
        const range = session.annotationRanges.get(note.id);
        const anchor = range && anchorFromRange(session.textIndex, range);
        return anchor && position >= anchor.start && position < anchor.end;
      });
      if (found) {
        this._toggleNotes(session, true);
        this._setNotesTab(session, 'quotes');
        session.activeAnnotation = found.id;
        session.noteSearch.value = '';
        this._renderAnnotations(session);
        this._paintAnnotations(session);
        session.annotationList.querySelector(`[data-note-id="${found.id}"]`)?.scrollIntoView({ block: 'nearest' });
      }
    };
    session.articleNode.addEventListener('click', onHighlightClick);
    session.cleanups.push(() => {
      clearTimeout(selectionTimer);
      document.removeEventListener('selectionchange', checkSelection);
      document.removeEventListener('keydown', onSelectionKey, true);
      session.scroll.removeEventListener('scroll', hideSelection);
      session.articleNode.removeEventListener('click', onHighlightClick);
      window.CSS?.highlights?.delete('margem-notes');
      window.CSS?.highlights?.delete('margem-active-note');
    });
  }

  _annotationId() {
    return window.crypto?.randomUUID?.() || `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  _clearSelection(session) {
    session.selectionBar.hidden = true;
    session.selectedAnchor = null;
    document.getSelection()?.removeAllRanges();
  }

  _setNotesTab(session, tab) {
    session.notesTab = tab;
    session.quotePanel.hidden = tab !== 'quotes';
    session.generalPanel.hidden = tab !== 'general';
    session.quotesTab.setAttribute('aria-selected', String(tab === 'quotes'));
    session.generalTab.setAttribute('aria-selected', String(tab === 'general'));
    session.quotesTab.tabIndex = tab === 'quotes' ? 0 : -1;
    session.generalTab.tabIndex = tab === 'general' ? 0 : -1;
    session.quotesTab.onkeydown = event => {
      if (event.key === 'ArrowRight') { event.preventDefault(); this._setNotesTab(session, 'general'); session.generalTab.focus(); }
    };
    session.generalTab.onkeydown = event => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); this._setNotesTab(session, 'quotes'); session.quotesTab.focus(); }
    };
  }

  _editAnnotation(session, id, anchor = null) {
    if (session.editingAnchor && (id === null || session.editingId !== id)) this._captureEditorDraft(session);
    const existing = session.state.annotations.find(note => note.id === id);
    if (!existing && !anchor) return;
    session.editorVersion = (session.editorVersion || 0) + 1;
    session.editorSave.disabled = false;
    session.editorInput.disabled = false;
    session.editingId = id;
    session.editingAnchor = existing ? {
      quote: existing.quote, prefix: existing.prefix, suffix: existing.suffix, start: existing.start, end: existing.end,
    } : anchor;
    session.editorQuote.textContent = session.editingAnchor.quote;
    session.editorInput.value = existing?.note || '';
    session.editorFeedback.textContent = '';
    session.editor.hidden = false;
    session.activeAnnotation = id;
    this._toggleNotes(session, true);
    this._setNotesTab(session, 'quotes');
    session.editorInput.focus({ preventScroll: true });
    session.editor.scrollIntoView({ block: 'nearest' });
  }

  _cancelAnnotationEditor(session) {
    session.editorVersion = (session.editorVersion || 0) + 1;
    session.editor.hidden = true;
    session.editingId = null;
    session.editingAnchor = null;
    session.editorFeedback.textContent = '';
  }

  _saveAnnotation(session, annotation) {
    const notes = [...session.state.annotations];
    const position = notes.findIndex(note => note.id === annotation.id);
    if (position === -1) notes.push(annotation); else notes[position] = annotation;
    this._queueState(session, { annotations: notes });
    session.activeAnnotation = annotation.id;
    this._paintAnnotations(session);
    this._renderAnnotations(session);
  }

  _deleteAnnotation(session, annotation) {
    this._queueState(session, { annotations: session.state.annotations.filter(note => note.id !== annotation.id) });
    if (session.editingId === annotation.id) this._cancelAnnotationEditor(session);
    session.undoNotice.replaceChildren(element('span', '', 'Anotação excluída.'));
    session.undoNotice.append(button('Desfazer', null, () => {
      if (!session.state.annotations.some(note => note.id === annotation.id)) this._saveAnnotation(session, annotation);
      session.undoNotice.hidden = true;
      this._flush(session);
    }));
    session.undoNotice.hidden = false;
    this._paintAnnotations(session);
    this._renderAnnotations(session);
    this._flush(session);
  }

  _renderAnnotations(session) {
    const notes = session.state.annotations || [];
    session.notesButton.querySelector('span').textContent = notes.length ? `Notas · ${notes.length}` : 'Notas';
    session.quotesTab.querySelector('span').textContent = `Trechos (${notes.length})`;
    const query = searchText(session.noteSearch.value);
    const visible = notes.filter(note => !query || searchText(`${note.quote} ${note.note}`).includes(query))
      .sort((a, b) => a.start - b.start || a.createdAt.localeCompare(b.createdAt));
    session.annotationList.replaceChildren();
    if (!visible.length) {
      const empty = element('div', 'reader-annotation-empty');
      empty.append(icon('highlight'), element('p', '', query ? 'Nenhuma anotação encontrada.' : 'Os trechos que você guardar aparecerão aqui.'),
        element('span', '', query ? 'Busque uma palavra do trecho ou da sua nota.' : 'Selecione um trecho no artigo e escolha “Anotar trecho” ou “Destacar”.'));
      session.annotationList.append(empty);
    }
    for (const note of visible) {
      const card = element('article', 'reader-annotation-card');
      card.dataset.noteId = note.id;
      card.classList.toggle('reader-annotation-active', note.id === session.activeAnnotation);
      const quote = element('blockquote', 'reader-annotation-quote', note.quote);
      const text = note.note ? element('p', 'reader-annotation-text', note.note) : element('p', 'reader-annotation-highlight-only', 'Destaque sem comentário');
      const date = element('time', 'reader-annotation-date', new Date(note.updatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }));
      date.dateTime = note.updatedAt;
      const actions = element('div', 'reader-annotation-actions');
      const go = button('Ir ao trecho', null, () => this._goToAnnotation(session, note));
      if (!session.annotationRanges.has(note.id)) {
        go.disabled = true;
        card.append(element('p', 'reader-anchor-missing', 'Trecho não localizado nesta versão. A citação e a nota estão preservadas.'));
      }
      actions.append(go, button('Editar', null, () => this._editAnnotation(session, note.id)),
        button('Excluir', null, () => this._deleteAnnotation(session, note)));
      card.append(quote, text, date, actions);
      session.annotationList.append(card);
    }
  }

  _goToAnnotation(session, note) {
    const range = session.annotationRanges.get(note.id);
    if (!range) return;
    revealRange(range);
    session.activeAnnotation = note.id;
    this._paintAnnotations(session);
    this._renderAnnotations(session);
    if (innerWidth <= 900) this._toggleNotes(session, false);
    requestAnimationFrame(() => {
      const target = session.annotationRanges.get(note.id);
      const rect = target?.getClientRects()[0];
      if (!rect) return;
      const viewport = session.scroll.getBoundingClientRect();
      session.scroll.scrollTo({ top: session.scroll.scrollTop + rect.top - viewport.top - Math.max(50, session.scroll.clientHeight * .28), behavior: this._scrollBehavior() });
    });
  }

  _paintAnnotations(session) {
    for (const mark of session.articleNode.querySelectorAll('mark[data-reader-annotation]')) mark.replaceWith(...mark.childNodes);
    session.textIndex = buildTextIndex(session.articleNode);
    session.annotationRanges = rangesForAnnotations(session.textIndex, session.state.annotations || []);
    if (window.CSS?.highlights && window.Highlight) {
      CSS.highlights.set('margem-notes', new Highlight(...session.annotationRanges.values()));
      const active = session.annotationRanges.get(session.activeAnnotation);
      CSS.highlights.set('margem-active-note', new Highlight(...(active ? [active] : [])));
      return;
    }
    const anchors = [...session.annotationRanges].map(([id, range]) => ({ id, ...anchorFromRange(session.textIndex, range) }));
    for (const entry of session.textIndex.nodes) {
      const intersections = anchors.filter(anchor => anchor.start < entry.end && anchor.end > entry.start);
      if (!intersections.length) continue;
      const points = [...new Set([0, entry.node.length, ...intersections.flatMap(anchor => [
        Math.max(0, anchor.start - entry.start), Math.min(entry.node.length, anchor.end - entry.start),
      ])])].sort((a, b) => a - b);
      const fragment = document.createDocumentFragment();
      for (let i = 1; i < points.length; i++) {
        const start = points[i - 1], end = points[i];
        const selected = intersections.filter(anchor => anchor.start < entry.start + end && anchor.end > entry.start + start);
        const text = entry.node.data.slice(start, end);
        if (!selected.length) fragment.append(document.createTextNode(text));
        else {
          const mark = element('mark', 'reader-note-mark', text);
          mark.dataset.readerAnnotation = selected.map(anchor => anchor.id).join(' ');
          mark.classList.toggle('reader-note-mark-active', selected.some(anchor => anchor.id === session.activeAnnotation));
          fragment.append(mark);
        }
      }
      entry.node.replaceWith(fragment);
    }
    session.textIndex = buildTextIndex(session.articleNode);
    session.annotationRanges = rangesForAnnotations(session.textIndex, session.state.annotations || []);
    session.speechPlayer?.refresh();
  }

  _bindReading(session) {
    let frame = null;
    const onScroll = () => {
      if (!session.ready || frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        this._updateProgress(session, true);
      });
    };
    session.scroll.addEventListener('scroll', onScroll, { passive: true });
    session.cleanups.push(() => {
      session.scroll.removeEventListener('scroll', onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    });
    const onAnchor = event => {
      const link = event.target.closest('a[href]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (href?.startsWith('#')) {
        let id;
        try { id = decodeURIComponent(href.slice(1)); } catch { id = href.slice(1); }
        const target = session.idIndex.get(id);
        if (target) {
          event.preventDefault();
          target.scrollIntoView({ behavior: this._scrollBehavior(), block: 'start' });
          if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
          target.focus({ preventScroll: true });
        }
      } else if (href && /^(https?:)?\/\//i.test(href)) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
    };
    session.articleNode.addEventListener('click', onAnchor);
    session.cleanups.push(() => session.articleNode.removeEventListener('click', onAnchor));
    const onKey = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      if (session.shell.classList.contains('reader-notes-open')) { this._toggleNotes(session, false); return; }
      if (session.shell.classList.contains('reader-outline-open')) { this._toggleOutline(session, false); return; }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      this._leave();
    };
    document.addEventListener('keydown', onKey);
    session.cleanups.push(() => document.removeEventListener('keydown', onKey));
    const onVisibility = () => {
      if (document.hidden) { this._captureEditorDraft(session); this._flush(session, true); }
    };
    document.addEventListener('visibilitychange', onVisibility);
    session.cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
    const onPageHide = () => { session.speechPlayer?.engine.stop(); this._captureEditorDraft(session); this._flush(session, true); };
    window.addEventListener('pagehide', onPageHide);
    session.cleanups.push(() => window.removeEventListener('pagehide', onPageHide));
    const resize = new ResizeObserver(() => { if (session.ready) this._updateProgress(session, false); });
    resize.observe(session.scroll);
    session.cleanups.push(() => resize.disconnect());
  }

  _scrollBehavior() { return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }

  async _imagesReady(session) {
    const all = [...session.articleNode.querySelectorAll('img')];
    for (const image of all) image.loading = 'eager';
    const images = all.filter(image => !image.complete);
    if (!images.length) return;
    await Promise.race([
      Promise.all(images.map(image => image.decode().catch(() => {}))),
      new Promise(resolve => setTimeout(resolve, 2000)),
    ]);
  }

  _positionBlocks(session) {
    return session.positionBlocks ||= [...session.articleNode.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,pre,tr,figcaption')];
  }

  _readPosition(session) {
    const blocks = this._positionBlocks(session);
    if (!blocks.length || session.scroll.scrollTop <= 0) return null;
    const top = session.scroll.getBoundingClientRect().top;
    const visible = blocks.map((block, index) => index).filter(index => blocks[index].getClientRects().length);
    if (!visible.length) return null;
    let low = 0, high = visible.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (blocks[visible[middle]].getBoundingClientRect().top <= top + 1) low = middle;
      else high = middle - 1;
    }
    const box = blocks[visible[low]].getBoundingClientRect();
    return visible[low] + Math.min(.999, clamp((top - box.top) / (box.height || 1)));
  }

  place() {
    const session = this.session;
    if (!session?.ready) return null;
    const max = session.scroll.scrollHeight - session.scroll.clientHeight;
    return { position: this._readPosition(session), scroll: max > 0 ? clamp(session.scroll.scrollTop / max) : 0, blocks: this._positionBlocks(session).length };
  }

  _restorePosition(session) {
    const { place } = session.article;
    if (place) Object.assign(session.state, { scroll: place.scroll, position: place.blocks === this._positionBlocks(session).length ? place.position : null });
    const max = Math.max(0, session.scroll.scrollHeight - session.scroll.clientHeight);
    session.scroll.scrollTop = clamp(session.state.scroll) * max;
    const position = session.state.position;
    if (typeof position !== 'number') return;
    const block = this._positionBlocks(session)[Math.floor(position)];
    if (!block) return;
    const box = block.getBoundingClientRect();
    session.scroll.scrollTop += box.top + (position % 1) * box.height - session.scroll.getBoundingClientRect().top;
  }

  _updateProgress(session, save) {
    if (this.session !== session) return;
    const max = Math.max(0, session.scroll.scrollHeight - session.scroll.clientHeight);
    const ratio = max > 0 ? clamp(session.scroll.scrollTop / max) : 0;
    const progress = Math.max(clamp(session.state.progress), ratio);
    session.progressBar.style.width = `${ratio * 100}%`;
    session.progressLabel.textContent = `${Math.round(progress * 100)}% lido`;
    let active = null;
    const top = session.scroll.getBoundingClientRect().top + 65;
    for (const entry of session.headingEntries || []) {
      if (entry.node.getBoundingClientRect().top <= top) active = entry;
      else break;
    }
    active ||= session.headingEntries?.[0];
    if (session.activeHeading !== active) {
      session.activeHeading?.link.removeAttribute('aria-current');
      active?.link.setAttribute('aria-current', 'location');
      session.activeHeading = active;
    }
    if (save && session.ready) this._queueState(session, { scroll: ratio, position: this._readPosition(session), progress, lastReadAt: new Date().toISOString() });
  }

  _queueState(session, patch) {
    Object.assign(session.state, patch);
    Object.assign(session.pending, patch);
    this._storeDraft(session);
    this.onStateChange(session.article.id, { ...session.state });
    clearTimeout(session.timer);
    session.timer = setTimeout(() => this._flush(session), 650);
    if ('notes' in patch || 'annotations' in patch) session.noteStatus.textContent = 'Salvando anotações…';
    session.saveStatus.textContent = '';
  }

  async _flush(session, keepalive = false) {
    if (!session) return true;
    clearTimeout(session.timer);
    session.timer = null;
    if (session.flushing) return session.flushing;
    const save = async () => {
      while (Object.keys(session.pending).length) {
        const patch = { ...session.pending };
        session.savingPatch = patch;
        session.pending = {};
        try {
          const result = await request(`/api/articles/${encodeURIComponent(session.article.id)}/state`, 'POST', patch, keepalive);
          session.state = { ...result.state, ...session.state };
          session.savingPatch = null;
          this._storeDraft(session);
          this.onStateChange(session.article.id, { ...session.state });
          if (this.session === session) {
            session.saveStatus.textContent = 'Salvo';
            session.saveStatus.classList.remove('reader-save-error');
            session.retrySave.hidden = true;
            if (!('notes' in session.pending)) session.noteStatus.textContent = 'Notas salvas.';
          }
        } catch (error) {
          session.pending = { ...patch, ...session.pending };
          session.savingPatch = null;
          this._storeDraft(session);
          if (this.session === session) {
            session.saveStatus.textContent = 'Não foi possível salvar.';
            session.saveStatus.classList.add('reader-save-error');
            session.retrySave.hidden = false;
            session.noteStatus.textContent = 'Não foi possível salvar. Suas notas continuam aqui.';
          }
          break;
        }
      }
      return Object.keys(session.pending).length === 0;
    };
    session.flushing = save();
    try { return await session.flushing; } finally { session.flushing = null; }
  }

  _storeDraft(session) {
    const humanChanges = {};
    const outstanding = { ...session.savingPatch, ...session.pending };
    for (const key of ['notes', 'annotations']) {
      if (key in outstanding) humanChanges[key] = outstanding[key];
    }
    try {
      const key = `margem-draft:${session.article.id}`;
      if (Object.keys(humanChanges).length) localStorage.setItem(key, JSON.stringify(humanChanges));
      else localStorage.removeItem(key);
    } catch {}
  }

  _restoreDraft(session) {
    try {
      const draft = JSON.parse(localStorage.getItem(`margem-draft:${session.article.id}`) || 'null');
      if (!draft || typeof draft !== 'object') return;
      if (typeof draft.notes === 'string') session.pending.notes = draft.notes;
      if (Array.isArray(draft.annotations)) session.pending.annotations = draft.annotations;
      Object.assign(session.state, session.pending);
      session.recoveredDraft = Object.keys(session.pending).length > 0;
    } catch {}
  }

  _captureEditorDraft(session) {
    if (!session.editingAnchor || session.editor.hidden) return;
    const existing = session.state.annotations.find(note => note.id === session.editingId);
    const note = session.editorInput.value.trim();
    if ((!existing && !note) || (existing && existing.note === note)) return;
    const time = new Date().toISOString();
    const annotation = {
      ...session.editingAnchor, id: existing?.id || this._annotationId(), note,
      createdAt: existing?.createdAt || time, updatedAt: time,
    };
    session.editingId = annotation.id;
    this._saveAnnotation(session, annotation);
  }

  _updateFavorite(session) {
    const selected = !!session.state.favorite;
    session.favorite.setAttribute('aria-pressed', String(selected));
    session.favorite.setAttribute('aria-label', selected ? 'Remover dos favoritos' : 'Favoritar artigo');
    session.favorite.title = selected ? 'Remover dos favoritos' : 'Favoritar artigo';
  }

  _updateDone(session) {
    const done = session.state.status === 'done';
    session.doneButton.classList.toggle('reader-is-done', done);
    session.doneButton.querySelector('span').textContent = done ? 'Leitura concluída' : 'Marcar como lido';
    session.doneButton.setAttribute('aria-label', done ? 'Leitura concluída' : 'Marcar como lido');
    session.doneButton.setAttribute('aria-pressed', String(done));
  }

  _markDone(session) {
    this._queueState(session, { status: 'done', progress: 1, lastReadAt: new Date().toISOString() });
    this._updateDone(session);
    this._updateProgress(session, false);
    this._flush(session);
  }

  _toggleOutline(session, open = !session.shell.classList.contains('reader-outline-open')) {
    session.shell.classList.toggle('reader-outline-open', open);
    if (open) this._toggleNotes(session, false);
    session.outlineToggle.setAttribute('aria-expanded', String(open));
    this._updateScrim(session);
  }

  _toggleNotes(session, open = session.notesPanel.hidden) {
    session.notesPanel.hidden = !open;
    session.shell.classList.toggle('reader-notes-open', open);
    session.notesButton.setAttribute('aria-pressed', String(open));
    session.notesButton.setAttribute('aria-expanded', String(open));
    if (open) {
      this._toggleOutline(session, false);
      const focus = session.notesTab === 'general' ? session.noteInput :
        session.editor && !session.editor.hidden ? session.editorInput : session.noteSearch;
      (focus || session.quotesTab).focus({ preventScroll: true });
    }
    this._updateScrim(session);
  }

  _updateScrim(session) {
    session.scrim.hidden = !session.shell.classList.contains('reader-outline-open') && !session.shell.classList.contains('reader-notes-open');
  }

  _applySettings(session) {
    session.shell.style.setProperty('--reader-size', `${this.settings.fontSize}px`);
    session.shell.dataset.font = this.settings.fontFamily === 'sans' ? 'sans' : 'serif';
    session.shell.classList.toggle('reader-focus', !!this.settings.focusMode);
    session.shell.classList.toggle('reader-show-pages', !!this.settings.showPageMarkers);
    session.focusButton.setAttribute('aria-pressed', String(!!this.settings.focusMode));
    const inline = this.settings.glossaryMode === 'inline';
    session.glossaryButton.setAttribute('aria-pressed', String(inline));
    session.glossaryButton.setAttribute('aria-label', inline ? 'Mostrar traduções por indicação' : 'Mostrar traduções no texto');
    session.glossaryButton.title = inline ? 'Traduções no texto; alternar para indicações' : 'Traduções por indicação; mostrar no texto';
    session.glossary?.setMode(inline ? 'inline' : 'tooltip');
    if (session.lastSpeechGlossaryMode !== this.settings.glossaryMode) {
      session.lastSpeechGlossaryMode = this.settings.glossaryMode;
      session.speechPlayer?.refresh();
    }
    session.fontButton.setAttribute('aria-label', `Fonte ${this.settings.fontFamily === 'sans' ? 'sem serifa' : 'com serifa'}; alternar fonte`);
    session.themeButton.replaceChildren(icon(this.settings.theme === 'dark' ? 'sun' : 'moon'));
    session.themeButton.setAttribute('aria-label', this.settings.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro');
    document.body.dataset.theme = this.settings.theme === 'dark' ? 'dark' : 'light';
  }

  _changeSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    if (this.session) this._applySettings(this.session);
    this.onSettingsChange({ ...this.settings });
    const save = async () => {
      try {
        await request('/api/settings', 'PATCH', patch);
      } catch {
        if (this.session) {
          this.session.saveStatus.textContent = 'Não foi possível salvar a preferência.';
          this.session.saveStatus.classList.add('reader-save-error');
        }
      }
    };
    this.settingsQueue = this.settingsQueue.then(save, save);
  }

  async _leave() {
    if (await this.close() !== false) this.onClose();
  }

  async close(invalidate = true) {
    if (invalidate) this.openSequence++;
    const session = this.session;
    if (!session) return true;
    this.assistant.close();
    session.speechPlayer?.engine.stop();
    this._captureEditorDraft(session);
    if (session.ready) this._updateProgress(session, true);
    if (await this._flush(session) === false) {
      this._toggleNotes(session, true);
      session.noteStatus.textContent = 'Ainda há anotações sem salvar. Tente novamente antes de sair.';
      return false;
    }
    session.ready = false;
    for (const cleanup of session.cleanups) cleanup();
    this.session = null;
    session.shell.remove();
    return true;
  }
}
