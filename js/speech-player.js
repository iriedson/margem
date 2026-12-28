import { SpeechReader } from './speech.js';
import { createLocalSpeech } from './speech-audio.js';
import { capabilities } from './data.js';

const PREFERENCES_KEY = 'margem-speech-preferences-v1';
const RATES = [0.75, 0.9, 1, 1.25, 1.5, 1.75, 2];
const SAMPLE_TEXT = 'Esta é uma amostra de leitura em português. Observe as pausas e a entonação: a arquitetura de um agente organiza ferramentas, contexto e resultados.';
const ICONS = {
  play: '<path d="m8 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  previous: '<path d="M6 5v14m12-14L8 12l10 7V5Z"/>',
  next: '<path d="M18 5v14M6 5l10 7-10 7V5Z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  headphones: '<path d="M4 14v-3a8 8 0 0 1 16 0v3M4 12H3v7h4v-7H4Zm16 0h1v7h-4v-7h3Z"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  location: '<path d="M12 3v3m0 12v3M3 12h3m12 0h3"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function loadPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}');
    return {
      rate: RATES.includes(value.rate) ? value.rate : 1,
      voiceURI: typeof value.voiceURI === 'string' ? value.voiceURI : '',
      source: ['local', 'browser'].includes(value.source) ? value.source : '',
      voiceURIs: value.voiceURIs && typeof value.voiceURIs === 'object' ? {
        local: typeof value.voiceURIs.local === 'string' ? value.voiceURIs.local : '',
        browser: typeof value.voiceURIs.browser === 'string' ? value.voiceURIs.browser : '',
      } : { local: '', browser: '' },
      follow: value.follow !== false,
    };
  } catch {
    return { rate: 1, voiceURI: '', source: '', voiceURIs: { local: '', browser: '' }, follow: true };
  }
}

function languageName(lang) {
  try {
    return new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(lang);
  } catch {
    return lang || 'idioma não informado';
  }
}

export class SpeechPlayer {
  constructor({ container, root, scrollContainer }) {
    this.container = container;
    this.root = root;
    this.scrollContainer = scrollContainer;
    this.isOpen = false;
    this._destroyed = false;
    this._listeners = [];
    this._preferences = loadPreferences();
    this._appliedVoice = false;
    this._waitingForVoices = true;
    this._manualPosition = false;
    this._voiceSignature = '';
    this._sample = null;
    this._sampleGeneration = 0;
    this._sampleMessage = '';
    this._sampleError = false;
    this._playbackUsed = false;
    this._refreshingVoices = false;
    this._state = { supported: false, status: 'idle', index: 0, total: 0, voices: [] };
    this._nativeAvailable = !!(globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance);
    this._localSpeech = createLocalSpeech();
    this._source = capabilities.localSpeech && this._preferences.source || 'browser';
    if (this._preferences.voiceURI && !this._preferences.voiceURIs.local && !this._preferences.voiceURIs.browser) {
      const previousSource = /^(kokoro|macos):/.test(this._preferences.voiceURI) ? 'local' : 'browser';
      this._preferences.voiceURIs[previousSource === 'local' && this._preferences.voiceURI.startsWith('macos:') ? 'browser' : previousSource] = this._preferences.voiceURI;
    }
    this._renderShell();
    this._listen(this._localSpeech.speechSynthesis, 'voiceschanged', () => this._catalogChanged());
    this._listen(window, 'pagehide', () => this._stopSample());
    this._createEngine();
    this._localSpeech.speechSynthesis.getVoices();
    this._catalogChanged();
    this._waitForVoices();
  }

  _usingLocalAudio() {
    return this._source === 'local' || !this._nativeAvailable;
  }

  _catalogVoices() {
    return Array.from(this._localSpeech.speechSynthesis.getVoices() || []);
  }

  _catalogChanged() {
    if (this._destroyed) return;
    const hasNeural = this._catalogVoices().some(voice => voice.voiceURI.startsWith('kokoro:'));
    if (hasNeural && !this._preferences.source && !this._playbackUsed && this._source !== 'local') {
      this._switchSource('local', false);
      return;
    }
    this._renderState();
  }

  _language() { return (this.root.lang || 'pt').toLowerCase().split(/[-_]/)[0]; }

  _createEngine(index = 0) {
    this.engine = null;
    this._appliedVoice = false;
    this._voiceSignature = '';
    const localSynthesis = this._localSpeech.speechSynthesis;
    const localSource = this._source === 'local';
    const sourceVoices = () => Array.from(localSynthesis.getVoices() || []).filter(voice => voice.voiceURI.startsWith('kokoro:') === localSource);
    const chooseDefault = utterance => {
      if (!utterance.voice) {
        const voices = sourceVoices();
        const voice = voices.find(item => /^pt[-_]BR$/i.test(item.lang)) || voices.find(item => /^pt/i.test(item.lang)) || voices[0];
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        }
      }
      return utterance;
    };
    const filteredSynthesis = new Proxy(localSynthesis, {
      get(target, key) {
        if (key === 'getVoices') return sourceVoices;
        if ((key === 'speak' || key === 'prefetch') && typeof target[key] === 'function') return utterance => target[key](chooseDefault(utterance));
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    this.engine = new SpeechReader({
      root: this.root,
      scrollContainer: this.scrollContainer,
      ...(this._usingLocalAudio() ? { speechSynthesis: filteredSynthesis, Utterance: this._localSpeech.Utterance } : {}),
      onChange: state => this._receiveState(state),
    });
    this.engine.setRate(this._preferences.rate);
    this.engine.setFollow(this._preferences.follow);
    if (index > 0) this.engine.seek(index);
    this._receiveState(this.engine.getState());
  }

  _switchSource(source, persist = true) {
    if (this._destroyed || !['local', 'browser'].includes(source)) return;
    this._stopSample(false);
    const index = this._state.index;
    this.engine?.destroy();
    this._source = source;
    this._manualPosition = index > 0;
    if (persist) {
      this._preferences.source = source;
      this._savePreferences();
    }
    this._createEngine(index);
  }

  _listen(node, event, handler) {
    node.addEventListener(event, handler);
    this._listeners.push(() => node.removeEventListener(event, handler));
  }

  _renderShell() {
    this.container.classList.add('speech-host');
    this.container.hidden = true;
    this.container.innerHTML = `
      <section class="speech-player" aria-label="Leitura em voz alta">
        <div class="speech-main">
          <div class="speech-heading">
            <span class="speech-heading-icon">${icon('headphones')}</span>
            <div><h2>Leitura em voz alta</h2><p class="speech-status" role="status" aria-live="polite"></p></div>
          </div>
          <div class="speech-transport" role="group" aria-label="Controles de reprodução">
            <button type="button" class="speech-button speech-icon-button" data-speech="previous" aria-label="Trecho anterior" title="Trecho anterior">${icon('previous')}</button>
            <button type="button" class="speech-button speech-play" data-speech="play">${icon('play')}<span>Reproduzir</span></button>
            <button type="button" class="speech-button speech-icon-button" data-speech="next" aria-label="Próximo trecho" title="Próximo trecho">${icon('next')}</button>
            <button type="button" class="speech-button speech-icon-button" data-speech="stop" aria-label="Parar leitura" title="Parar leitura">${icon('stop')}</button>
          </div>
          <button type="button" class="speech-button speech-close speech-icon-button" data-speech="close" aria-label="Fechar player e pausar leitura" title="Fechar player e pausar leitura">${icon('close')}</button>
        </div>
        <div class="speech-position-row">
          <progress class="speech-progress" max="1" value="0" aria-label="Progresso da leitura em voz alta"></progress>
          <span class="speech-position"></span>
        </div>
        <details class="speech-settings">
          <summary>Voz e opções ${icon('chevron')}</summary>
          <div class="speech-options">
            <label class="speech-field speech-source-field"><span>Origem da voz</span><select class="speech-source" aria-label="Origem da voz"><option value="local">Neural local</option><option value="browser">Navegador / sistema</option></select></label>
            <label class="speech-field speech-voice-field"><span>Voz</span><select class="speech-voice" aria-label="Voz da leitura"></select></label>
            <label class="speech-field speech-rate-field"><span>Velocidade</span><select class="speech-rate" aria-label="Velocidade da leitura">${RATES.map(rate => `<option value="${rate}">${String(rate).replace('.', ',')}×</option>`).join('')}</select></label>
            <label class="speech-follow"><input type="checkbox" class="speech-follow-input"><span>Acompanhar o trecho na tela</span></label>
            <button type="button" class="speech-button speech-start-here" data-speech="here" title="Começar pelo trecho selecionado ou pelo que está visível">${icon('location')}<span>Ler daqui</span></button>
          </div>
          <div class="speech-comparison"><button type="button" class="speech-button speech-sample" data-speech="sample">${icon('play')}<span>Ouvir amostra</span></button><span>Compare a voz e a velocidade sem avançar no artigo.</span></div>
          <div class="speech-voice-notice"><span class="speech-voice-info"></span><button type="button" class="speech-refresh" data-speech="refresh">Atualizar vozes</button></div>
          <p class="speech-help">As vozes dependem do navegador e do sistema. Algumas podem usar serviços do navegador. “Ler daqui” começa no trecho selecionado ou visível.</p>
          <a class="speech-voice-guide" href="https://support.apple.com/pt-br/guide/mac-help/mchlp2290/mac" target="_blank" rel="noopener noreferrer">Como experimentar e adicionar vozes no Mac ${icon('chevron')}</a>
        </details>
      </section>`;
    const find = selector => this.container.querySelector(selector);
    this.ui = {
      play: find('[data-speech="play"]'),
      previous: find('[data-speech="previous"]'),
      next: find('[data-speech="next"]'),
      stop: find('[data-speech="stop"]'),
      here: find('[data-speech="here"]'),
      refresh: find('[data-speech="refresh"]'),
      sample: find('[data-speech="sample"]'),
      status: find('.speech-status'),
      position: find('.speech-position'),
      progress: find('.speech-progress'),
      voice: find('.speech-voice'),
      source: find('.speech-source'),
      rate: find('.speech-rate'),
      follow: find('.speech-follow-input'),
      voiceInfo: find('.speech-voice-info'),
      settings: find('.speech-settings'),
      help: find('.speech-help'),
      guide: find('.speech-voice-guide'),
    };
    this.ui.settings.open = window.innerWidth > 640;
    this._listen(this.ui.play, 'click', () => {
      this._playbackUsed = true;
      this._stopSample();
      if (this._state.status === 'playing') this.engine.pause();
      else if (this._state.status === 'paused') this.engine.resume();
      else if (this._state.status === 'ended') {
        this.engine.seek(0);
        this.engine.play({ fromSelection: false, fromVisible: false });
      } else this.engine.play({ fromSelection: !this._manualPosition, fromVisible: !this._manualPosition });
    });
    this._listen(this.ui.previous, 'click', () => { this._stopSample(); this._manualPosition = true; this.engine.previous(); });
    this._listen(this.ui.next, 'click', () => { this._stopSample(); this._manualPosition = true; this.engine.next(); });
    this._listen(this.ui.stop, 'click', () => { this._stopSample(); this._manualPosition = false; this.engine.stop(); });
    this._listen(this.ui.here, 'click', () => this.playSelection());
    this._listen(this.ui.sample, 'click', () => this._toggleSample());
    this._listen(this.ui.source, 'change', () => this._switchSource(this.ui.source.value));
    this._listen(find('[data-speech="close"]'), 'click', () => this.toggle(false));
    this._listen(this.ui.refresh, 'click', async () => {
      this._stopSample();
      this._refreshingVoices = true;
      this._waitingForVoices = true;
      this._waitForVoices();
      this._renderState();
      try {
        await this._localSpeech.speechSynthesis.refreshVoices();
      } catch {}
      if (this._destroyed) return;
      this._refreshingVoices = false;
      this.engine.refreshVoices();
    });
    this._listen(this.ui.rate, 'change', () => {
      this._stopSample(false);
      this._preferences.rate = Number(this.ui.rate.value);
      this._savePreferences();
      this.engine.setRate(this._preferences.rate);
    });
    this._listen(this.ui.voice, 'change', () => {
      this._stopSample(false);
      this._appliedVoice = true;
      if (this._language() === 'pt') {
        this._preferences.voiceURI = this.ui.voice.value;
        this._preferences.voiceURIs[this._source] = this.ui.voice.value;
        this._savePreferences();
      }
      this.engine.setVoice(this.ui.voice.value);
    });
    this._listen(this.ui.follow, 'change', () => {
      this._preferences.follow = this.ui.follow.checked;
      this._savePreferences();
      this.engine.setFollow(this._preferences.follow);
    });
  }

  _savePreferences() {
    try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(this._preferences)); } catch {}
  }

  _stopSample(render = true) {
    this._sampleGeneration++;
    const sample = this._sample;
    this._sample = null;
    this._sampleMessage = '';
    this._sampleError = false;
    if (sample) {
      sample.utterance.onstart = null;
      sample.utterance.onend = null;
      sample.utterance.onerror = null;
      try { sample.synthesis.cancel(); } catch {}
    }
    if (render && !this._destroyed) this._renderState();
  }

  _toggleSample() {
    if (this._destroyed || this.ui.sample.disabled) return;
    if (this._sample) {
      this._stopSample();
      return;
    }
    this._stopSample(false);
    this._playbackUsed = true;
    this.engine.pause({ releaseAudio: true });
    const synthesis = this.engine.synthesis;
    const utterance = new this.engine.Utterance(SAMPLE_TEXT);
    const voice = this.engine.rawVoices.find(item => item.voiceURI === this._state.voiceURI);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'pt-BR';
    utterance.rate = this._state.rate || this._preferences.rate;
    utterance.pitch = 1;
    const generation = ++this._sampleGeneration;
    this._sample = { synthesis, utterance };
    this._sampleMessage = 'Preparando a amostra da voz…';
    const current = () => !this._destroyed && generation === this._sampleGeneration && this._sample?.utterance === utterance;
    utterance.onstart = () => {
      if (!current()) return;
      this._sampleMessage = 'Ouvindo a amostra. A leitura do artigo está pausada.';
      this._renderState();
    };
    utterance.onend = () => {
      if (!current()) return;
      this._sample = null;
      this._sampleMessage = 'Amostra concluída. Reproduza para continuar o artigo.';
      this._renderState();
    };
    utterance.onerror = event => {
      if (!current()) return;
      this._sample = null;
      this._sampleError = true;
      this._sampleMessage = event?.message || 'Não foi possível ouvir a amostra. Escolha outra voz ou tente novamente.';
      this._renderState();
    };
    this._renderState();
    try {
      synthesis.resume?.();
      synthesis.speak(utterance);
    } catch {
      if (!current()) return;
      this._stopSample(false);
      this._sampleError = true;
      this._sampleMessage = 'Não foi possível iniciar a amostra. Escolha outra voz ou tente novamente.';
      this._renderState();
    }
  }

  _waitForVoices() {
    clearTimeout(this._voiceTimer);
    this._voiceTimer = setTimeout(() => {
      if (this._destroyed) return;
      this._waitingForVoices = false;
      this._renderState();
    }, 2500);
  }

  _receiveState(state) {
    if (this._destroyed) return;
    if (this._sample && state.status !== 'paused') this._stopSample(false);
    this._state = { ...state, voices: state.voices || [] };
    if (this.engine && !this._appliedVoice && this._state.voices.length) {
      const preferredURI = this._language() === 'pt' ? this._preferences.voiceURIs[this._source] : '';
      const preferred = this._state.voices.find(voice => voice.voiceURI === preferredURI);
      this._appliedVoice = !preferredURI || !!preferred;
      if (preferred && preferred.voiceURI !== this._state.voiceURI) {
        this.engine.setVoice(preferred.voiceURI);
        return;
      }
    }
    this._renderState();
  }

  _renderState() {
    const state = this._state;
    const voices = state.voices;
    const unsupported = !state.supported;
    const noText = !state.total;
    const playing = state.status === 'playing';
    const paused = state.status === 'paused';
    const usingLocal = this._usingLocalAudio();
    const localUnavailable = usingLocal && !voices.length;
    const catalogueReady = this._localSpeech.speechSynthesis.available !== null;
    const localFailed = localUnavailable && catalogueReady;
    let status = playing ? state.preparing ? 'Preparando o áudio local…' : 'Lendo o trecho destacado' : paused ? 'Leitura pausada' : state.status === 'ended' ? 'Leitura concluída' : 'Comece pelo trecho selecionado ou visível';
    if (state.status === 'idle' && this._manualPosition) status = 'Trecho escolhido. Reproduza para começar.';
    if (unsupported) status = 'Leitura em voz alta indisponível neste navegador.';
    else if (noText) status = 'Nenhum texto disponível para leitura.';
    else if (localUnavailable) status = localFailed
      ? this._localSpeech.speechSynthesis.error || (this._source === 'local' ? 'Nenhuma voz neural local disponível. Escolha Navegador / sistema ou atualize as vozes.' : 'Nenhuma voz do Mac disponível. Atualize as vozes para tentar novamente.')
      : this._source === 'local' ? 'Carregando as vozes neurais locais…' : 'Carregando as vozes do Mac…';
    else if (state.status === 'error') status = state.error || 'Não foi possível iniciar a voz. Escolha outra e tente novamente.';
    if (this._sampleMessage) status = this._sampleMessage;
    this.ui.status.textContent = status;
    this.ui.status.setAttribute('aria-busy', String(!!state.preparing || (!!this._sample && this._sampleMessage.startsWith('Preparando'))));
    this.ui.status.classList.toggle('speech-error', !unsupported && (state.status === 'error' || localFailed || this._sampleError));
    const playLabel = playing ? 'Pausar' : paused ? 'Retomar' : state.status === 'ended' ? 'Ouvir novamente' : state.status === 'error' ? 'Tentar novamente' : 'Reproduzir';
    this.ui.play.innerHTML = `${icon(playing ? 'pause' : 'play')}<span>${playLabel}</span>`;
    this.ui.play.setAttribute('aria-label', `${playLabel} leitura em voz alta`);
    this.ui.play.disabled = unsupported || noText || localUnavailable;
    this.ui.previous.disabled = unsupported || noText || state.index <= 0;
    this.ui.next.disabled = unsupported || noText || state.index >= state.total - 1;
    this.ui.stop.disabled = unsupported || (!this._sample && (noText || (!playing && !paused && state.status !== 'error')));
    this.ui.here.disabled = unsupported || noText || localUnavailable;
    this.ui.rate.disabled = unsupported;
    this.ui.follow.disabled = unsupported;
    this.ui.refresh.disabled = this._refreshingVoices;
    this.ui.refresh.textContent = this._refreshingVoices ? 'Atualizando vozes…' : 'Atualizar vozes';
    this.ui.sample.disabled = unsupported || localUnavailable;
    this.ui.sample.innerHTML = `${icon(this._sample ? 'stop' : 'play')}<span>${this._sample ? 'Parar amostra' : 'Ouvir amostra'}</span>`;
    this.ui.sample.setAttribute('aria-pressed', String(!!this._sample));
    this.ui.source.value = this._source;
    const hasNeural = this._catalogVoices().some(voice => voice.voiceURI.startsWith('kokoro:'));
    this.ui.source.options[0].disabled = !hasNeural && this._source !== 'local';
    this.ui.source.options[1].textContent = this._nativeAvailable ? 'Navegador / sistema' : 'Vozes do Mac';
    this.ui.rate.value = String(state.rate || this._preferences.rate);
    this.ui.follow.checked = !!state.follow;
    const completed = state.status === 'ended';
    const position = noText ? 0 : Math.min(state.total, Math.max(1, state.index + 1));
    this.ui.position.textContent = noText ? '' : `Trecho ${position} de ${state.total}`;
    this.ui.progress.max = state.total || 1;
    this.ui.progress.value = completed ? state.total : (playing || paused ? position : Math.max(0, state.index));
    this.ui.progress.setAttribute('aria-valuetext', noText ? 'Sem texto' : `${this.ui.position.textContent}${completed ? ', leitura concluída' : ''}`);
    const signature = voices.map(voice => `${voice.voiceURI}|${voice.name}|${voice.lang}|${voice.localService}`).join('\n');
    if (this._voiceSignature !== signature || !this.ui.voice.options.length) {
      this._voiceSignature = signature;
      this.ui.voice.replaceChildren();
      const systemOption = document.createElement('option');
      systemOption.value = '';
      systemOption.textContent = this._source === 'local' ? 'Voz neural padrão (português)' : usingLocal ? 'Voz padrão do Mac (português)' : `Voz do sistema (${languageName(this._language()).toLowerCase()})`;
      this.ui.voice.append(systemOption);
      const sorted = voices.slice().sort((a, b) => {
        const language = this._language();
        const score = voice => language === 'pt' && /^pt[-_]BR$/i.test(voice.lang) ? 0 : voice.lang.toLowerCase().split(/[-_]/)[0] === language ? 1 : 2;
        return score(a) - score(b) || a.name.localeCompare(b.name, 'pt-BR');
      });
      for (const voice of sorted) {
        const option = document.createElement('option');
        option.value = voice.voiceURI;
        option.textContent = `${voice.name} — ${languageName(voice.lang)}${voice.localService ? ' · local' : ''}`;
        this.ui.voice.append(option);
      }
    }
    this.ui.voice.value = voices.some(voice => voice.voiceURI === state.voiceURI) ? state.voiceURI : '';
    this.ui.voice.disabled = unsupported || !voices.length;
    this.ui.refresh.hidden = false;
    const selected = voices.find(voice => voice.voiceURI === state.voiceURI);
    this.ui.voiceInfo.textContent = unsupported ? '' : this._source === 'local'
      ? voices.length ? 'Voz neural gerada no próprio Mac.' : localFailed ? 'A voz neural local não foi disponibilizada.' : 'Aguarde o carregamento das vozes.'
      : usingLocal
      ? voices.length ? 'Voz do Mac.' : localFailed ? 'Você pode tentar carregar as vozes novamente.' : 'Aguarde o carregamento das vozes.'
      : !voices.length
      ? this._waitingForVoices ? 'As vozes estão sendo carregadas. Você pode tentar a voz do sistema.' : 'A lista de vozes não foi disponibilizada. O navegador tentará usar a voz do sistema.'
      : selected?.localService ? 'Voz local do dispositivo.' : selected ? 'Voz oferecida pelo navegador.' : `O navegador escolherá uma voz em ${languageName(this._language()).toLowerCase()}.`;
    this.ui.help.textContent = this._source === 'local'
      ? 'Áudio gerado localmente, sem enviar o texto a um serviço nem usar créditos. “Ler daqui” começa no trecho selecionado ou visível.'
      : usingLocal ? 'Síntese no Mac. O texto não passa pelo modelo configurado. “Ler daqui” começa no trecho selecionado ou visível.'
      : 'As vozes dependem do navegador e do sistema. Algumas podem usar serviços do navegador. “Ler daqui” começa no trecho selecionado ou visível.';
    this.ui.guide.hidden = this._source === 'local';
  }

  toggle(force) {
    if (this._destroyed) return false;
    this.isOpen = typeof force === 'boolean' ? force : !this.isOpen;
    this.container.hidden = !this.isOpen;
    if (!this.isOpen) {
      this._stopSample();
      if (this._state.status === 'playing') this.engine.pause();
    }
    this.container.dispatchEvent(new CustomEvent('speech-player-toggle', { bubbles: true, detail: { open: this.isOpen } }));
    return this.isOpen;
  }

  playSelection() {
    if (this._destroyed || !this._state.supported || !this._state.total || (this._usingLocalAudio() && !this._state.voices.length)) return;
    this._stopSample();
    this._playbackUsed = true;
    this.toggle(true);
    this._manualPosition = false;
    this.engine.stop();
    this.engine.play({ fromSelection: true, fromVisible: true });
  }

  refresh() {
    if (!this._destroyed) return this.engine.refresh();
  }

  destroy() {
    if (this._destroyed) return;
    this._stopSample(false);
    this._destroyed = true;
    clearTimeout(this._voiceTimer);
    this._listeners.forEach(remove => remove());
    this.engine?.destroy();
    this._localSpeech?.destroy();
    this.container.replaceChildren();
    this.container.classList.remove('speech-host');
    this.container.hidden = true;
    this.isOpen = false;
  }
}
