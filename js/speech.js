import { buildTextIndex, resolveAnchor } from './anchors.js';

const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,dt,dd,caption,figcaption,td,th,blockquote';
const OMITTED = 'pre,script,style,template,svg,math,canvas,iframe,[hidden],[aria-hidden="true"],[data-speech-ignore]';
const HIGHLIGHT_NAME = 'margem-speech';
const FALLBACK_CLASS = 'speech-current-block';
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

function rangeForOffsets(index, start, end) {
  const first = index.nodes.find(entry => entry.start <= start && entry.end > start);
  const last = index.nodes.find(entry => entry.start < end && entry.end >= end);
  if (!first || !last) return null;
  const range = index.root.ownerDocument.createRange();
  range.setStart(first.node, start - first.start);
  range.setEnd(last.node, end - last.start);
  return range;
}

function speechBlock(element, root) {
  return element?.closest(BLOCKS) || element?.closest('div,section,article') || root;
}

function normalizedGroup(entries, lineBreaks) {
  const characters = [];
  const starts = [];
  const ends = [];
  for (const entry of entries) {
    if (characters.length && lineBreaks.has(entry.start) && characters[characters.length - 1] !== ' ') {
      characters.push(' ');
      starts.push(entry.start);
      ends.push(entry.start);
    }
    for (let offset = 0; offset < entry.node.data.length; offset++) {
      const character = entry.node.data[offset];
      if (/\s/u.test(character)) {
        if (!characters.length) continue;
        if (characters[characters.length - 1] === ' ') {
          ends[ends.length - 1] = entry.start + offset + 1;
          continue;
        }
        characters.push(' ');
      } else characters.push(character);
      starts.push(entry.start + offset);
      ends.push(entry.start + offset + 1);
    }
  }
  if (characters[characters.length - 1] === ' ') {
    characters.pop(); starts.pop(); ends.pop();
  }
  return { text: characters.join(''), starts, ends };
}

function sentenceEnds(text, locale) {
  let boundaries;
  try {
    if (globalThis.Intl?.Segmenter) {
      boundaries = [...new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text)]
        .map(part => part.index + part.segment.length);
    }
  } catch {}
  boundaries ||= [...text.matchAll(/[.!?…]+(?:["'”’»)\]]+)?(?:\s+|$)/gu)]
    .map(match => match.index + match[0].length);
  return boundaries.filter(end => end === text.length || !/(?:^|\s)(?:sra?|srta|dr[ao]?|prof[ao]?|figs?|tabs?|eqs?|págs?|pp?|vol|n|núm|arts?|caps?|secs?|refs?|aprox|vs|et al)\.$/iu.test(text.slice(0, end).trimEnd()));
}

function passageEnd(text, position, maximum, boundaries) {
  const limit = Math.min(position + maximum, text.length);
  if (limit === text.length) return limit;
  let end = 0;
  for (const boundary of boundaries) {
    if (boundary > limit) break;
    if (boundary > position) end = boundary;
  }
  if (end) return end;
  const minimum = position + maximum * 0.35;
  const portion = text.slice(position, limit + 1);
  for (const match of portion.matchAll(/[,;:](?:["'”’»)\]]+)?(?=\s)|\s[—–](?=\s)/gu)) {
    const boundary = position + match.index + match[0].length;
    if (boundary >= minimum && boundary <= limit) end = boundary;
  }
  if (end) return end;
  const space = text.lastIndexOf(' ', limit);
  end = space > position + maximum * 0.3 ? space : limit;
  if (/[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
  return end;
}

export function createSpeechSegments(articleNode, options = {}) {
  if (!articleNode?.ownerDocument) return [];
  const index = options.index || buildTextIndex(articleNode);
  const maximum = clamp(Number(options.maxLength) || 480, 80, 500);
  const locale = options.locale || articleNode.lang || 'pt-BR';
  const view = articleNode.ownerDocument.defaultView;
  const visibility = new Map();
  const lineBreaks = new Set(Array.from(articleNode.querySelectorAll('br'))
    .map(node => index.pointOffset(node, 0)));
  const groups = [];
  let group = null;
  const visible = element => {
    if (!element) return false;
    if (visibility.has(element)) return visibility.get(element);
    const omitted = element.closest(OMITTED);
    let shown = !(omitted && (omitted === articleNode || articleNode.contains(omitted)));
    if (shown && view?.getComputedStyle) {
      for (let parent = element; parent && parent !== articleNode.parentElement; parent = parent.parentElement) {
        const style = view.getComputedStyle(parent);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
          shown = false;
          break;
        }
      }
    }
    visibility.set(element, shown);
    return shown;
  };
  for (const entry of index.nodes) {
    const parent = entry.node.parentElement;
    if (!visible(parent)) { group = null; continue; }
    const block = speechBlock(parent, articleNode);
    if (!entry.node.data.trim() && !group) continue;
    if (!group || group.node !== block) {
      group = { node: block, entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }
  const result = [];
  for (const item of groups) {
    const normalized = normalizedGroup(item.entries, lineBreaks);
    const { text, starts, ends } = normalized;
    if (!text) continue;
    const boundaries = sentenceEnds(text, locale);
    let position = 0;
    while (position < text.length) {
      while (position < text.length && /\s/u.test(text[position])) position++;
      if (position >= text.length) break;
      const end = passageEnd(text, position, maximum, boundaries);
      let contentEnd = end;
      while (contentEnd > position && /\s/u.test(text[contentEnd - 1])) contentEnd--;
      if (contentEnd <= position) { position = Math.max(position + 1, end); continue; }
      const start = starts[position];
      const finish = ends[contentEnd - 1];
      const range = rangeForOffsets(index, start, finish);
      if (range) result.push({
        index: result.length,
        text: text.slice(position, contentEnd),
        start,
        end: finish,
        range,
        node: item.node,
        anchor: {
          start, end: finish, quote: index.text.slice(start, finish),
          prefix: index.text.slice(Math.max(0, start - 80), start),
          suffix: index.text.slice(finish, finish + 80),
        },
      });
      position = end;
    }
  }
  return result;
}

export class SpeechReader {
  constructor({ root, scrollContainer, onChange = () => {}, onSegment = () => {}, speechSynthesis, Utterance } = {}) {
    this.root = root;
    this.scrollContainer = scrollContainer;
    this.onChange = onChange;
    this.onSegment = onSegment;
    this.view = root?.ownerDocument?.defaultView || globalThis;
    this.synthesis = speechSynthesis === undefined ? this.view.speechSynthesis : speechSynthesis;
    this.Utterance = Utterance === undefined ? this.view.SpeechSynthesisUtterance : Utterance;
    this.supported = !!(root && this.synthesis?.speak && this.synthesis?.cancel && this.Utterance);
    this.status = 'idle';
    this.index = 0;
    this.rate = 1;
    this.voiceURI = '';
    this.follow = false;
    this.error = null;
    this.voices = [];
    this.rawVoices = [];
    this.segments = [];
    this.generation = 0;
    this.offset = 0;
    this.utterance = null;
    this.preparing = false;
    this.destroyed = false;
    this.fallbackNode = null;
    this.fallbackHadClass = false;
    this._voicesChanged = () => this.refreshVoices();
    if (this.supported) this.synthesis.addEventListener?.('voiceschanged', this._voicesChanged);
    this._rebuild();
    this.refreshVoices();
  }

  getState() {
    return {
      supported: this.supported,
      status: this.status,
      index: this.index,
      total: this.segments.length,
      rate: this.rate,
      voiceURI: this.voiceURI,
      follow: this.follow,
      voices: this.voices.map(voice => ({ ...voice })),
      error: this.error,
      preparing: this.preparing,
    };
  }

  _emit() {
    if (!this.destroyed) this.onChange(this.getState());
    return this.getState();
  }

  _rebuild() {
    this.textIndex = this.root ? buildTextIndex(this.root) : null;
    this.segments = this.root ? createSpeechSegments(this.root, { index: this.textIndex }) : [];
    this.index = clamp(this.index, 0, Math.max(0, this.segments.length - 1));
  }

  refresh() {
    if (this.destroyed) return this.getState();
    const anchor = this.segments[this.index]?.anchor;
    const playing = this.status === 'playing';
    if (playing) this._cancel();
    this._clearHighlight();
    this._rebuild();
    if (anchor && this.textIndex) {
      const resolved = resolveAnchor(this.textIndex, anchor);
      const start = resolved ? this.textIndex.pointOffset(resolved.startContainer, resolved.startOffset) : anchor.start;
      const match = this.segments.findIndex(segment => segment.end > start);
      if (match !== -1) this.index = match;
    }
    if (!this.segments.length && this.status !== 'idle') this.status = 'idle';
    if (playing && this.segments.length) this._speak();
    else if (this.status === 'paused') this._highlight();
    return this._emit();
  }

  refreshVoices() {
    if (this.destroyed) return [];
    try { this.rawVoices = this.supported ? Array.from(this.synthesis.getVoices?.() || []) : []; }
    catch { this.rawVoices = []; }
    this.voices = this.rawVoices.map(({ voiceURI, name, lang, localService, default: isDefault }) => ({
      voiceURI, name, lang, localService: !!localService, default: !!isDefault,
    }));
    if (!this.voiceURI) {
      const [language, region = language === 'pt' ? 'br' : ''] = this.root.lang ? this.root.lang.toLowerCase().split(/[-_]/) : ['pt'];
      const same = voice => voice.lang.toLowerCase().split(/[-_]/)[0] === language;
      const exact = voice => same(voice) && Boolean(region) && voice.lang.toLowerCase().split(/[-_]/)[1] === region;
      const preferred = this.rawVoices.find(voice => exact(voice) && voice.localService) || this.rawVoices.find(exact)
        || this.rawVoices.find(voice => same(voice) && voice.localService) || this.rawVoices.find(same);
      if (preferred) this.voiceURI = preferred.voiceURI;
    }
    this._emit();
    return this.voices;
  }

  _cancel() {
    this.generation++;
    this.preparing = false;
    const utterance = this.utterance;
    this.utterance = null;
    if (utterance) {
      utterance.onstart = null; utterance.onend = null;
      utterance.onerror = null; utterance.onboundary = null;
      try { this.synthesis.cancel(); } catch {}
    }
  }

  _selectionIndex() {
    const selection = this.root.ownerDocument.getSelection?.();
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const offset = this.textIndex.pointOffset(range.startContainer, range.startOffset);
    if (offset === null) return null;
    const match = this.segments.findIndex(segment => segment.end > offset);
    return match === -1 ? null : match;
  }

  _visibleIndex() {
    const viewport = this.scrollContainer?.getBoundingClientRect?.() || { top: 0, bottom: this.view.innerHeight || 800 };
    const middle = viewport.top + Math.min(90, (viewport.bottom - viewport.top) * 0.2);
    let first = null;
    for (const segment of this.segments) {
      const rect = segment.range.getBoundingClientRect?.();
      if (!rect || (!rect.width && !rect.height)) continue;
      if (rect.bottom >= middle && rect.top < viewport.bottom) return segment.index;
      if (first === null && rect.bottom >= viewport.top) first = segment.index;
    }
    return first;
  }

  play({ fromSelection = true, fromVisible = true } = {}) {
    if (this.destroyed) return this.getState();
    if (!this.supported) {
      this.error = 'Este navegador não oferece leitura em voz alta.';
      this.status = 'error';
      return this._emit();
    }
    if (!this.segments.length) {
      this.error = 'Não há texto disponível para leitura em voz alta.';
      this.status = 'error';
      return this._emit();
    }
    if (this.status === 'playing') return this.getState();
    if (this.status === 'paused') return this.resume();
    const selectionIndex = fromSelection ? this._selectionIndex() : null;
    const visibleIndex = selectionIndex === null && fromVisible ? this._visibleIndex() : null;
    if (selectionIndex !== null) this.index = selectionIndex;
    else if (visibleIndex !== null) this.index = visibleIndex;
    else if (this.status === 'ended') this.index = 0;
    this.offset = 0;
    this.error = null;
    this.status = 'playing';
    this._speak();
    return this._emit();
  }

  _speak() {
    if (this.destroyed || this.status !== 'playing') return;
    const segment = this.segments[this.index];
    if (!segment) return;
    this._cancel();
    const token = this.generation;
    const initialOffset = clamp(this.offset, 0, Math.max(0, segment.text.length - 1));
    const utterance = new this.Utterance(segment.text.slice(initialOffset));
    utterance.lang = this.root.lang || 'pt-BR';
    utterance.rate = this.rate;
    const voice = this.rawVoices.find(candidate => candidate.voiceURI === this.voiceURI);
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang || this.root.lang || 'pt-BR'; }
    this.utterance = utterance;
    this.preparing = !!this.synthesis.preparesAudio;
    const current = () => !this.destroyed && token === this.generation && this.utterance === utterance;
    utterance.onstart = () => {
      if (!current() || this.status !== 'playing') return;
      this.preparing = false;
      this._emit();
      if (!current() || this.status !== 'playing') return;
      const next = this.segments[this.index + 1];
      if (!next || typeof this.synthesis.prefetch !== 'function') return;
      const future = new this.Utterance(next.text);
      future.rate = this.rate;
      future.lang = utterance.lang;
      if (voice) future.voice = voice;
      try { Promise.resolve(this.synthesis.prefetch(future)).catch(() => {}); }
      catch {}
    };
    utterance.onboundary = event => {
      if (!current() || this.status !== 'playing' || !Number.isFinite(event.charIndex)) return;
      this.offset = clamp(initialOffset + event.charIndex, initialOffset, segment.text.length - 1);
    };
    utterance.onend = () => {
      if (!current() || this.status !== 'playing') return;
      this.utterance = null;
      this.preparing = false;
      this.offset = 0;
      if (this.index + 1 >= this.segments.length) {
        this.status = 'ended';
        this._clearHighlight();
        this._emit();
        return;
      }
      this.index++;
      this._speak();
      this._emit();
    };
    utterance.onerror = event => {
      if (!current()) return;
      this.utterance = null;
      this.preparing = false;
      this.generation++;
      const messages = {
        'not-allowed': 'O navegador bloqueou o áudio. Clique em Reproduzir para tentar novamente.',
        'audio-busy': 'O áudio está sendo usado por outro aplicativo. Tente novamente.',
        'audio-hardware': 'Não foi possível acessar a saída de áudio.',
        'language-unavailable': 'Não há uma voz disponível para este idioma. Escolha outra voz.',
        'voice-unavailable': 'Esta voz não está disponível agora. Escolha outra voz.',
        network: 'Esta voz precisa de conexão e não respondeu. Tente uma voz local.',
        'synthesis-unavailable': 'O serviço de voz deste navegador não está disponível.',
        'synthesis-failed': 'O navegador não conseguiu ler este trecho. Tente novamente ou escolha outra voz.',
        'text-too-long': 'O serviço de voz recusou este trecho. Avance para continuar.',
      };
      const localMessage = event.error === 'audio-failed' && typeof event.message === 'string'
        ? event.message.replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, 500) : '';
      this.error = localMessage || messages[event.error] || 'A leitura em voz alta foi interrompida. Tente novamente.';
      this.status = 'error';
      this._clearHighlight();
      this._emit();
    };
    this._highlight();
    this.onSegment(segment, this.getState());
    try {
      this.synthesis.resume?.();
      this.synthesis.speak(utterance);
    } catch {
      if (!current()) return;
      this.utterance = null;
      this.preparing = false;
      this.status = 'error';
      this.error = 'Não foi possível iniciar a voz. Tente novamente ou escolha outra voz.';
      this._clearHighlight();
    }
  }

  pause({ releaseAudio = false } = {}) {
    if (this.destroyed || (this.status !== 'playing' && this.status !== 'paused')) return this.getState();
    if (this.status === 'paused' && !releaseAudio) return this.getState();
    this.status = 'paused';
    this.preparing = false;
    if (releaseAudio) {
      this._cancel();
      return this._emit();
    }
    if (this.synthesis.supportsReliablePause && this.utterance) {
      try {
        this.synthesis.pause();
        return this._emit();
      } catch {}
    }
    this._cancel();
    return this._emit();
  }

  resume() {
    if (this.destroyed || !this.supported) return this.getState();
    if (this.status !== 'paused') return this.play({ fromSelection: false, fromVisible: false });
    this.status = 'playing';
    this.error = null;
    this.preparing = !!(this.synthesis.preparesAudio && this.synthesis.pending);
    if (this.synthesis.supportsReliablePause && this.utterance) {
      try {
        this.synthesis.resume();
        if (this.follow) this._follow();
        return this._emit();
      } catch {}
    }
    this._speak();
    return this._emit();
  }

  stop() {
    if (this.destroyed) return this.getState();
    this._cancel();
    this.offset = 0;
    this.status = 'idle';
    this.error = null;
    this._clearHighlight();
    return this._emit();
  }

  seek(index) {
    if (this.destroyed || !this.segments.length || !Number.isFinite(Number(index))) return this.getState();
    const playing = this.status === 'playing';
    this._cancel();
    this.index = clamp(Math.floor(Number(index)), 0, this.segments.length - 1);
    this.offset = 0;
    this.error = null;
    if (this.status === 'ended' || this.status === 'error') this.status = 'paused';
    if (playing) this._speak();
    else if (this.status === 'paused') this._highlight();
    else this._clearHighlight();
    return this._emit();
  }

  next() { return this.seek(this.index + 1); }
  previous() { return this.seek(this.index - 1); }

  setRate(value) {
    const number = Number(value);
    if (this.destroyed || !Number.isFinite(number)) return this.getState();
    const rate = Math.round(clamp(number, 0.5, 2) * 100) / 100;
    if (rate === this.rate) return this.getState();
    this.rate = rate;
    if (this.status === 'playing') this._speak();
    else if (this.status === 'paused' && this.synthesis?.supportsReliablePause) this._cancel();
    return this._emit();
  }

  setVoice(uri) {
    if (this.destroyed) return this.getState();
    const voiceURI = typeof uri === 'string' ? uri : '';
    if (voiceURI === this.voiceURI) return this.getState();
    this.voiceURI = voiceURI;
    if (this.status === 'playing') this._speak();
    else if (this.status === 'paused' && this.synthesis?.supportsReliablePause) this._cancel();
    return this._emit();
  }

  setFollow(value) {
    if (this.destroyed) return this.getState();
    this.follow = !!value;
    if (this.follow && this.status === 'playing') this._follow();
    return this._emit();
  }

  _highlight() {
    this._clearHighlight();
    const segment = this.segments[this.index];
    if (!segment || !this.root.contains(segment.range.startContainer)) return;
    try {
      if (this.view.CSS?.highlights && this.view.Highlight) {
        this.view.CSS.highlights.set(HIGHLIGHT_NAME, new this.view.Highlight(segment.range));
      } else if (segment.node?.classList) {
        this.fallbackHadClass = segment.node.hasAttribute('class');
        segment.node.classList.add(FALLBACK_CLASS);
        this.fallbackNode = segment.node;
      }
    } catch {}
    if (this.follow && this.status === 'playing') this._follow();
  }

  _clearHighlight() {
    this.view.CSS?.highlights?.delete(HIGHLIGHT_NAME);
    this.fallbackNode?.classList.remove(FALLBACK_CLASS);
    if (this.fallbackNode && !this.fallbackHadClass && !this.fallbackNode.getAttribute('class')) {
      this.fallbackNode.removeAttribute('class');
    }
    this.fallbackNode = null;
  }

  _follow() {
    if (!this.follow || this.status !== 'playing') return;
    const segment = this.segments[this.index];
    if (!segment) return;
    const rect = segment.range.getBoundingClientRect?.();
    if (!rect || (!rect.width && !rect.height)) return;
    const container = this.scrollContainer;
    const viewport = container?.getBoundingClientRect?.() || { top: 0, bottom: this.view.innerHeight || 800 };
    const height = viewport.bottom - viewport.top;
    if (rect.top >= viewport.top + 40 && rect.bottom <= viewport.bottom - 56) return;
    const top = rect.top - viewport.top - height * 0.3;
    const behavior = this.view.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    (container || this.view).scrollBy?.({ top, behavior });
  }

  destroy() {
    if (this.destroyed) return;
    this._cancel();
    this._clearHighlight();
    this.synthesis?.removeEventListener?.('voiceschanged', this._voicesChanged);
    this.status = 'idle';
    this.destroyed = true;
    this.segments = [];
    this.onChange = () => {};
    this.onSegment = () => {};
  }
}
