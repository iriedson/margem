import { apiFetch } from './data.js';

function element(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text != null) result.textContent = text;
  return result;
}

function control(label, action, className = '') {
  const result = element('button', `payload-button ${className}`.trim(), label);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

async function request(url, options = {}) {
  const response = await apiFetch(url, {...options, headers:{'Content-Type':'application/json', ...options.headers}});
  let data;
  try { data = await response.json(); }
  catch { throw new Error('O arquivo não respondeu como esperado. Tente novamente.'); }
  if (!response.ok) {
    const error = new Error(data.error || 'Não foi possível salvar este arquivo.');
    error.status = response.status;
    throw error;
  }
  if (typeof data.text !== 'string' || typeof data.version !== 'string') throw new Error('A resposta do arquivo está incompleta.');
  return data;
}

function structureHint(text) {
  if (!text.trim()) return {state:'empty', text:'Arquivo em branco. Cole ou escreva o conteúdo quando estiver pronto.'};
  const opening = text.match(/<compressed_payload\b([^>]*)>/);
  if (!opening) return {state:'hint', text:'A estrutura sugerida começa com <compressed_payload id="chave-bibtex">. Você pode salvar o rascunho como está.'};
  const closing = text.lastIndexOf('</compressed_payload>');
  if (closing < opening.index + opening[0].length) return {state:'hint', text:'Falta o fechamento </compressed_payload>. Isso não impede salvar o rascunho.'};
  if (!/\bid\s*=\s*(["'])[^"']+\1/.test(opening[1])) return {state:'hint', text:'Confira o atributo id de <compressed_payload>: ele deve identificar a referência BibTeX.'};
  return {state:'ready', text:'Marcador compressed_payload e identificador encontrados. Esta conferência não verifica fidelidade, fatos ou validade completa do XML.'};
}

export class PayloadEditor {
  constructor({container, onClose = () => {}}) {
    this.container = container;
    this.onClose = onClose;
    this.session = null;
  }

  async open(article) {
    if (this.session && await this.close() === false) return false;
    const session = {
      article, endpoint:`/api/articles/${encodeURIComponent(article.id)}/documents/conteudo-llm`,
      owner:`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      prefix:`margem-payload-draft:${encodeURIComponent(article.id)}:`,
      text:'', savedText:'', version:null, ready:false, dirty:false, conflict:false,
      error:null, saving:null, timer:null, revision:0, downloadedRevision:-1,
      mode:'read', cleanups:[], recovery:null, recoveredKey:null, draftKey:null,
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
    const shell = element('div', 'payload-shell');
    const header = element('header', 'payload-header');
    const heading = element('div', 'payload-heading');
    session.back = control('Voltar', () => this._leave(session), 'payload-back');
    session.back.setAttribute('aria-label', 'Voltar');
    const titles = element('div');
    titles.append(element('p', 'payload-kind', 'Conteúdo para LLM'), element('h1', 'payload-title', session.article.title || session.article.filename || 'Artigo'));
    heading.append(session.back, titles);
    const actions = element('div', 'payload-actions');
    session.status = element('span', 'payload-save-status', 'Abrindo arquivo…');
    session.status.setAttribute('role', 'status');
    session.import = control('Importar XML', () => session.fileInput.click());
    session.fileInput = element('input', 'payload-file-input');
    session.fileInput.type = 'file';
    session.fileInput.accept = '.xml,.md,.txt,application/xml,text/xml,text/markdown,text/plain';
    session.fileInput.hidden = true;
    session.fileInput.setAttribute('aria-label', 'Arquivo XML, Markdown ou texto para importar');
    this._listen(session, session.fileInput, 'change', () => this._import(session));
    session.copy = control('Copiar conteúdo', () => this._copy(session));
    session.download = control('Baixar XML', () => this._download(session));
    session.save = control('Salvar', () => this._save(session), 'payload-primary');
    actions.append(session.status, session.import, session.fileInput, session.copy, session.download, session.save);
    header.append(heading, actions);

    const toolbar = element('div', 'payload-toolbar');
    const modes = element('div', 'payload-modes');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Modo do conteúdo para LLM');
    session.readMode = control('Ler', () => this._mode(session, 'read'));
    session.editMode = control('Editar', () => this._mode(session, 'edit'));
    modes.append(session.readMode, session.editMode);
    toolbar.append(modes, element('p', 'payload-format', 'Markdown dentro de tags XML · fonte preservada como texto'));
    session.notice = element('div', 'payload-notice');
    session.notice.hidden = true;
    session.notice.setAttribute('role', 'status');

    const workspace = element('div', 'payload-workspace');
    const main = element('main', 'payload-main');
    session.editor = element('textarea', 'payload-source');
    session.editor.setAttribute('aria-label', 'Fonte do conteúdo para LLM');
    session.editor.setAttribute('aria-describedby', 'payload-explanation');
    session.editor.placeholder = 'Cole ou escreva aqui o documento Markdown com tags XML. O arquivo permanecerá vazio até você inserir conteúdo.';
    session.editor.spellcheck = false;
    session.editor.autocapitalize = 'off';
    session.editor.wrap = 'soft';
    session.preview = element('pre', 'payload-preview');
    session.preview.tabIndex = 0;
    session.preview.setAttribute('aria-label', 'Leitura do conteúdo para LLM');
    session.empty = element('div', 'payload-empty');
    session.empty.append(element('h2', '', 'Este arquivo ainda está em branco'), element('p', '', 'Use Editar para colar ou escrever a versão do artigo preparada para leitura por modelos de linguagem.'), control('Editar conteúdo', () => this._mode(session, 'edit'), 'payload-primary'));
    main.append(session.editor, session.preview, session.empty);
    const sidebar = element('aside', 'payload-sidebar');
    const explanation = element('p', 'payload-explanation', 'Este é um conteúdo denso e fiel ao artigo, preparado para outro modelo ler. O editor não gera nem comprime o artigo automaticamente.');
    explanation.id = 'payload-explanation';
    sidebar.append(element('p', 'payload-sidebar-label', 'DOCUMENTO PARA MODELOS'), explanation);
    session.stats = element('p', 'payload-stats', '0 caracteres');
    session.updated = element('p', 'payload-updated', 'Salvamento automático após a edição.');
    sidebar.append(element('p', 'payload-filename', 'conteudo-llm.xml'), session.stats, session.updated);
    session.validation = element('p', 'payload-structure');
    session.validation.setAttribute('role', 'status');
    sidebar.append(session.validation, element('p', 'payload-safety-note', 'Tags e código aparecem como texto. A leitura não executa conteúdo e não resolve entidades ou recursos externos.'));
    session.backup = control('Consultar rascunho guardado', () => this._showBackup(session));
    session.backup.hidden = true;
    sidebar.append(session.backup, element('p', 'payload-shortcut', 'Ctrl / ⌘ S para salvar'));
    workspace.append(main, sidebar);
    shell.append(header, toolbar, session.notice, workspace);
    this.container.replaceChildren(shell);
    this._sync(session);
  }

  _bind(session) {
    this._listen(session, session.editor, 'input', () => {
      if (!session.ready || session.recovery) return;
      session.text = session.editor.value;
      this._changed(session);
    });
    this._listen(session, session.editor, 'compositionstart', () => { session.composing = true; });
    this._listen(session, session.editor, 'compositionend', () => {
      session.composing = false;
      session.text = session.editor.value;
      this._changed(session);
    });
    this._listen(session, document, 'keydown', event => {
      if (this.session !== session || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      this._save(session);
    });
    this._listen(session, window, 'beforeunload', event => {
      if (!session.dirty) return;
      this._storeDraft(session);
      event.preventDefault();
      event.returnValue = '';
    });
    this._listen(session, window, 'pagehide', () => this._backgroundSave(session));
    this._listen(session, document, 'visibilitychange', () => {
      if (document.hidden) this._backgroundSave(session);
    });
  }

  async _load(session) {
    session.ready = false;
    session.controller?.abort();
    session.controller = new AbortController();
    this._sync(session);
    try {
      const data = await request(session.endpoint, {signal:session.controller.signal});
      if (this.session !== session) return;
      session.text = data.text;
      session.savedText = data.text;
      session.editor.value = data.text;
      session.version = data.version;
      session.updatedAt = data.updatedAt;
      session.dirty = false;
      session.conflict = false;
      session.error = null;
      session.ready = true;
      session.notice.hidden = true;
      session.mode = data.text ? 'read' : 'edit';
      const candidate = this._drafts(session).find(draft => !draft.archived && draft.text !== data.text);
      if (candidate) this._offerRecovery(session, candidate);
      this._refreshBackup(session);
      this._sync(session);
      session.back.focus({preventScroll:true});
    } catch (error) {
      if (this.session !== session || error.name === 'AbortError') return;
      session.error = error.message;
      this._notice(session, 'Não foi possível abrir este arquivo', error.message, [control('Tentar novamente', () => this._load(session))]);
      this._sync(session);
    }
  }

  _mode(session, mode) {
    session.mode = mode;
    this._sync(session);
    if (mode === 'edit') session.editor.focus({preventScroll:true});
    else session.preview.focus({preventScroll:true});
  }

  _changed(session) {
    if (this.session !== session || !session.ready || session.recovery) return;
    session.revision += 1;
    session.dirty = session.text !== session.savedText;
    clearTimeout(session.timer);
    if (session.dirty) {
      this._storeDraft(session);
      if (!session.conflict && !session.composing) session.timer = setTimeout(() => this._save(session), 1000);
    } else this._removeOwnedDrafts(session);
    this._sync(session);
  }

  _sync(session) {
    const usable = session.ready && !session.recovery;
    session.editor.disabled = !usable;
    session.editor.setAttribute('aria-busy', String(!session.ready));
    session.readMode.disabled = !session.ready;
    session.editMode.disabled = !usable;
    session.readMode.setAttribute('aria-pressed', String(session.mode === 'read'));
    session.editMode.setAttribute('aria-pressed', String(session.mode === 'edit'));
    session.editor.hidden = session.mode !== 'edit';
    session.preview.hidden = session.mode !== 'read' || !session.text;
    session.empty.hidden = !session.ready || session.mode !== 'read' || Boolean(session.text);
    session.preview.textContent = session.text;
    session.save.disabled = !usable || Boolean(session.conflict || session.saving);
    session.import.disabled = !usable || Boolean(session.conflict || session.saving || session.importing);
    session.copy.disabled = !session.ready;
    session.download.disabled = !session.ready;
    session.status.classList.toggle('payload-status-error', Boolean(session.error || session.conflict));
    session.status.textContent = !session.ready ? (session.error ? 'Arquivo indisponível' : 'Abrindo arquivo…')
      : session.recovery ? 'Rascunho disponível' : session.conflict ? 'Conflito entre versões'
      : session.saving ? 'Salvando…' : session.error ? 'Alterações não salvas'
      : session.dirty ? 'Alterações por salvar' : 'Salvo';
    const characters = [...session.text].length;
    const bytes = new TextEncoder().encode(session.text).byteLength;
    session.stats.textContent = `${characters.toLocaleString('pt-BR')} caracteres · ${bytes.toLocaleString('pt-BR')} bytes`;
    const hint = structureHint(session.text);
    session.validation.textContent = hint.text;
    session.validation.dataset.state = hint.state;
    const date = new Date(session.updatedAt || '');
    session.updated.textContent = Number.isNaN(date.getTime()) ? 'Salvamento automático após a edição.' : `Salvo em ${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.`;
  }

  async _save(session, {background = false} = {}) {
    clearTimeout(session.timer);
    if (this.session !== session || !session.ready || session.recovery || session.conflict) return false;
    if (session.saving) {
      if (background) return false;
      const success = await session.saving;
      return success && session.dirty ? this._save(session) : success;
    }
    if (!session.dirty) { session.error = null; this._sync(session); return true; }
    const text = session.text;
    const version = session.version;
    const revision = session.revision;
    const body = JSON.stringify({text,version});
    if (background && new TextEncoder().encode(body).byteLength >= 60000) return false;
    this._storeDraft(session);
    const operation = (async () => {
      try {
        const data = await request(session.endpoint, {method:'PUT', body, ...(background ? {keepalive:true} : {})});
        if (this.session !== session) return false;
        if (data.text !== text) throw new Error('A biblioteca devolveu um texto diferente. Sua edição foi preservada; recarregue para conferir o arquivo.');
        session.savedText = text;
        session.version = data.version;
        session.updatedAt = data.updatedAt;
        session.error = null;
        session.dirty = session.text !== text;
        if (session.dirty) this._storeDraft(session);
        else {
          this._removeOwnedDrafts(session);
          if (session.recoveredKey) {
            try { localStorage.removeItem(session.recoveredKey); } catch {}
            session.recoveredKey = null;
          }
        }
        session.notice.hidden = true;
        this._refreshBackup(session);
        return true;
      } catch (error) {
        if (this.session !== session) return false;
        session.error = error.message;
        session.conflict = error.status === 409;
        const backedUp = this._storeDraft(session);
        this._notice(session, session.conflict ? 'O arquivo mudou em outro lugar' : 'Seu conteúdo ainda não foi salvo',
          `${session.conflict ? 'Sua edição continua aqui. Baixe sua versão ou recarregue o arquivo atual para resolver o conflito.' : error.message} ${backedUp ? 'Um rascunho está guardado neste navegador.' : 'Baixe uma cópia para preservar sua edição.'}`,
          session.conflict
            ? [control('Baixar minha versão', () => this._download(session)), control('Recarregar arquivo', () => this._reload(session))]
            : [control('Tentar salvar novamente', () => this._save(session)), control('Baixar minha versão', () => this._download(session))]);
        return false;
      }
    })();
    session.saving = operation;
    this._sync(session);
    const success = await operation;
    if (session.saving === operation) session.saving = null;
    this._sync(session);
    if (success && session.dirty && !background) return this._save(session);
    return success;
  }

  _backgroundSave(session) {
    if (this.session !== session || !session.dirty) return;
    this._storeDraft(session);
    this._save(session, {background:true});
  }

  _notice(session, title, message, actions = []) {
    const content = element('div', 'payload-notice-content');
    content.append(element('strong', '', title), element('p', '', message));
    const controls = element('div', 'payload-notice-actions');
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
          if (typeof draft.text === 'string' && typeof draft.version === 'string') drafts.push({...draft,key});
        } catch {}
      }
    } catch { return []; }
    return drafts.sort((a,b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  }

  _storeDraft(session, {archive = false} = {}) {
    if (!session.version) return false;
    const key = `${session.prefix}${session.version}:${session.owner}${archive ? `:backup:${Date.now()}` : ''}`;
    try {
      localStorage.setItem(key, JSON.stringify({text:session.text, version:session.version, updatedAt:new Date().toISOString(), archived:archive, owner:session.owner}));
      if (session.draftKey && session.draftKey !== key) localStorage.removeItem(session.draftKey);
      session.draftKey = archive ? null : key;
      if (archive) for (const draft of this._drafts(session).filter(item => item.archived && item.owner === session.owner).slice(5)) localStorage.removeItem(draft.key);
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
      ? 'Uma edição anterior ficou guardada neste navegador. Recupere o conteúdo ou continue com o arquivo salvo.'
      : 'O arquivo mudou depois deste rascunho. Você pode consultar ou baixar sua edição sem sobrescrever a versão atual.', [
      control('Recuperar rascunho', () => {
        session.recovery = null;
        session.recoveredKey = draft.key;
        session.text = draft.text;
        session.editor.value = draft.text;
        session.mode = 'edit';
        if (draft.version !== session.version) {
          session.version = draft.version;
          session.conflict = true;
          session.error = 'O arquivo mudou desde este rascunho.';
          this._notice(session, 'Rascunho recuperado para consulta', 'Baixe sua edição ou recarregue o arquivo atual para resolver as versões.', [control('Baixar minha versão', () => this._download(session)), control('Recarregar arquivo', () => this._reload(session))]);
        } else session.notice.hidden = true;
        this._changed(session);
        session.editor.focus();
      }, 'payload-primary'),
      control('Baixar rascunho', () => this._download(session, draft.text, '-rascunho')),
      control('Continuar com arquivo', () => {
        try { localStorage.setItem(draft.key, JSON.stringify({...draft,archived:true})); } catch {}
        session.recovery = null;
        session.notice.hidden = true;
        this._refreshBackup(session);
        this._sync(session);
      }),
    ]);
  }

  async _showBackup(session) {
    if (session.recovery) return;
    if (session.dirty && await this._save(session) === false) return;
    const draft = this._drafts(session).find(item => item.archived);
    if (draft) { this._offerRecovery(session, draft); this._sync(session); }
  }

  async _reload(session) {
    if (session.saving) await session.saving;
    clearTimeout(session.timer);
    if (session.dirty && !this._storeDraft(session, {archive:true}) && session.downloadedRevision !== session.revision) {
      this._notice(session, 'Guarde sua edição antes de recarregar', 'O navegador não conseguiu guardar o rascunho. Baixe sua versão antes de recarregar.', [control('Baixar minha versão', () => this._download(session)), control('Recarregar arquivo', () => this._reload(session))]);
      return;
    }
    if (session.recoveredKey) {
      try {
        const draft = JSON.parse(localStorage.getItem(session.recoveredKey));
        if (draft) localStorage.setItem(session.recoveredKey, JSON.stringify({...draft,archived:true}));
      } catch {}
    }
    session.recovery = null;
    session.recoveredKey = null;
    await this._load(session);
  }

  _download(session, text = null, suffix = '') {
    const content = text == null ? session.text : text;
    const url = URL.createObjectURL(new Blob([content], {type:'application/xml;charset=utf-8'}));
    const link = element('a');
    link.href = url;
    link.download = `conteudo-llm${suffix}.xml`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    if (text == null) session.downloadedRevision = session.revision;
  }

  async _import(session) {
    const file = session.fileInput.files?.[0];
    session.fileInput.value = '';
    if (!file || this.session !== session || !session.ready || session.recovery || session.conflict || session.importing) return;
    session.importing = true;
    this._sync(session);
    try {
      if (file.size > 2000003) throw new Error('O arquivo ultrapassa o limite de 500 mil caracteres.');
      let text;
      try { text = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(await file.arrayBuffer()); }
      catch { throw new Error('O arquivo não está em UTF-8 válido. Salve-o como UTF-8 e tente novamente.'); }
      if ([...text].length > 500000) throw new Error('O arquivo ultrapassa o limite de 500 mil caracteres.');
      if (this.session !== session) return;
      if (session.saving) await session.saving;
      if (this.session !== session) return;
      if (session.conflict) {
        this._notice(session, 'Resolva as versões antes de importar', 'Sua edição continua aqui. Baixe uma cópia ou recarregue o arquivo atual antes de importar outro conteúdo.', [control('Baixar minha versão', () => this._download(session)), control('Recarregar arquivo', () => this._reload(session))]);
        return;
      }
      if (session.dirty && !this._storeDraft(session, {archive:true}) && session.downloadedRevision !== session.revision) {
        this._notice(session, 'Guarde sua edição antes de importar', 'O navegador não conseguiu guardar sua edição atual. Baixe sua versão e depois selecione o arquivo para importar novamente.', [control('Baixar minha versão', () => this._download(session))]);
        return;
      }
      if (session.recoveredKey) {
        try {
          const draft = JSON.parse(localStorage.getItem(session.recoveredKey));
          if (draft) localStorage.setItem(session.recoveredKey, JSON.stringify({...draft,archived:true}));
        } catch {}
        session.recoveredKey = null;
      }
      session.text = text;
      session.editor.value = text;
      session.mode = 'edit';
      session.error = null;
      this._changed(session);
      this._refreshBackup(session);
      this._notice(session, 'Arquivo importado', `${file.name} foi lido como texto UTF-8. O conteúdo será salvo apenas nesta biblioteca; tags e código não são executados.`);
      session.editor.focus({preventScroll:true});
    } catch (error) {
      if (this.session === session) this._notice(session, 'Não foi possível importar o arquivo', error.message);
    } finally {
      session.importing = false;
      if (this.session === session) this._sync(session);
    }
  }

  async _copy(session) {
    try {
      await navigator.clipboard.writeText(session.text);
      session.copy.textContent = 'Copiado';
      clearTimeout(session.copyTimer);
      session.copyTimer = setTimeout(() => { if (this.session === session) session.copy.textContent = 'Copiar conteúdo'; }, 2000);
    } catch {
      this._mode(session, 'edit');
      session.editor.select();
      this._notice(session, 'Copie o texto selecionado', 'O navegador não permitiu a cópia automática. Use Ctrl / ⌘ C ou baixe o XML.');
    }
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
    clearTimeout(session.copyTimer);
    for (const cleanup of session.cleanups) cleanup();
    this.session = null;
    this.container.replaceChildren();
    return true;
  }
}
