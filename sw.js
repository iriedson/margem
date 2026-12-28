const VERSAO = 'margem-59e3f163e75e';
const ARQUIVOS = ["./", "./css/app.css", "./css/catalog.css", "./css/documents.css", "./css/glossary.css", "./css/leitor-pdf.css", "./css/online.css", "./css/payload.css", "./css/reader.css", "./css/speech-player.css", "./icones/favicon.svg", "./icones/icone-180.png", "./icones/icone-192.png", "./icones/icone-512.png", "./index.html", "./js/anchors.js", "./js/app.js", "./js/artigo.js", "./js/banco.js", "./js/catalog-files.js", "./js/catalog-home.js", "./js/catalog-panels.js", "./js/catalog-sheet.js", "./js/catalog-support.js", "./js/catalog.js", "./js/config.js", "./js/data.js", "./js/demonstracao-dados.js", "./js/demonstracao.js", "./js/dialogs.js", "./js/documents.js", "./js/gas.js", "./js/glossary.js", "./js/interface.js", "./js/leitor-pdf.js", "./js/links-view.js", "./js/links.js", "./js/maps-view.js", "./js/maps.js", "./js/model-panel.js", "./js/modo.js", "./js/motion.js", "./js/payload.js", "./js/pdfjs/fontes/FoxitDingbats.pfb", "./js/pdfjs/fontes/FoxitFixed.pfb", "./js/pdfjs/fontes/FoxitFixedBold.pfb", "./js/pdfjs/fontes/FoxitFixedBoldItalic.pfb", "./js/pdfjs/fontes/FoxitFixedItalic.pfb", "./js/pdfjs/fontes/FoxitSerif.pfb", "./js/pdfjs/fontes/FoxitSerifBold.pfb", "./js/pdfjs/fontes/FoxitSerifBoldItalic.pfb", "./js/pdfjs/fontes/FoxitSerifItalic.pfb", "./js/pdfjs/fontes/FoxitSymbol.pfb", "./js/pdfjs/fontes/LiberationSans-Bold.ttf", "./js/pdfjs/fontes/LiberationSans-BoldItalic.ttf", "./js/pdfjs/fontes/LiberationSans-Italic.ttf", "./js/pdfjs/fontes/LiberationSans-Regular.ttf", "./js/pdfjs/pdf.js", "./js/pdfjs/pdf.worker.js", "./js/pdfjs/wasm/jbig2.wasm", "./js/pdfjs/wasm/openjpeg.wasm", "./js/pdfjs/wasm/qcms_bg.wasm", "./js/pendencias.js", "./js/reader.js", "./js/speech-audio.js", "./js/speech-player.js", "./js/speech.js", "./js/stage.js", "./js/xlsx.js", "./manifest.webmanifest"];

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
  if (new URL(request.url).pathname.endsWith('/js/config.js')) {
    evento.respondWith(fetch(request, { cache: 'no-cache' }).then(async resposta => {
      if (!resposta.ok) throw new Error();
      await (await caches.open(VERSAO)).put('./js/config.js', resposta.clone());
      return resposta;
    }).catch(async () => (await caches.open(VERSAO)).match('./js/config.js')));
    return;
  }
  const alvo = request.mode === 'navigate' ? './index.html' : request;
  evento.respondWith(caches.open(VERSAO).then(async cache => await cache.match(alvo, { ignoreSearch: true }) || fetch(request)));
});
