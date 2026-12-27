class SemVozPropria extends EventTarget {
  available = false;
  error = 'Este navegador não oferece leitura em voz alta.';
  speaking = false;
  pending = false;
  paused = false;
  getVoices() { return []; }
  async refreshVoices() { return []; }
  speak() {}
  cancel() {}
  pause() {}
  resume() {}
}

export function createLocalSpeech() {
  return {
    speechSynthesis: new SemVozPropria(),
    Utterance: class { constructor(text = '') { this.text = text; } },
    destroy() {},
  };
}
