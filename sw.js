const VERSAO = 'margem-caba1c16b1f0';
const ARQUIVOS = ["./", "./anchors.js", "./app.css", "./app.js", "./artigo.js", "./banco.js", "./config.js", "./data.js", "./documents.css", "./documents.js", "./favicon.svg", "./gas.js", "./glossary.css", "./glossary.js", "./icone-180.png", "./icone-192.png", "./icone-512.png", "./index.html", "./interface.js", "./manifest.webmanifest", "./model-panel.js", "./online.css", "./payload.css", "./payload.js", "./pendencias.js", "./reader.css", "./reader.js", "./speech-audio.js", "./speech-player.css", "./speech-player.js", "./speech.js"];

self.addEventListener('install', evento => {
  evento.waitUntil(caches.open(VERSAO)
    .then(cache => cache.addAll(ARQUIVOS.map(url => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', evento => {
  evento.waitUntil(caches.keys()
    .then(nomes => Promise.all(nomes.filter(nome => nome.startsWith('margem-') && nome !== VERSAO).map(nome => caches.delete(nome))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', evento => {
  const { request } = evento;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const alvo = request.mode === 'navigate' ? './index.html' : request;
  evento.respondWith(caches.open(VERSAO).then(async cache => await cache.match(alvo, { ignoreSearch: true }) || fetch(request)));
});
