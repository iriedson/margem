const PIXELS_POR_PAGINA = 12e6; // Acima disso o Safari do iPhone deixa a página em branco.
const ZOOM = [.5, .67, .8, 1, 1.25, 1.5, 2, 2.5, 3, 4];
const TRACOS = {
  minus: '<path d="M5 12h14"/>', plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  note: '<path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5Z"/>',
};
let biblioteca;

async function carregarBiblioteca() {
  const pdfjs = await (biblioteca ||= import('./pdfjs/pdf.js'));
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.js', import.meta.url).href;
  return pdfjs;
}

function criar(tag, classe, texto) {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  if (texto != null) no.textContent = texto;
  return no;
}
function botao(rotulo, traco, acao, { visivel = false } = {}) {
  const no = criar('button', visivel ? 'secondary-button' : 'icon-button');
  no.type = 'button';
  no.innerHTML = traco ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRACOS[traco]}</svg>` : '';
  if (visivel) no.append(criar('span', '', rotulo)); else { no.setAttribute('aria-label', rotulo); no.title = rotulo; }
  no.addEventListener('click', acao);
  return no;
}

export class LeitorDePdf {
  constructor({ container, save, load }) { Object.assign(this, { container, save, load, sessao: null }); }

  async open(item, state) {
    await this.close();
    const s = this.sessao = { item, state: { ...state }, paginas: [], zoom: 1, atual: 1, patch: {}, temporizador: null, gravando: Promise.resolve(true) };
    this.#montar(s);
    try {
      const dados = await this.load(item.id, parte => { if (s === this.sessao) s.aviso.textContent = `Baixando o PDF… ${Math.round(parte * 100)}%`; });
      const pdfjs = await carregarBiblioteca();
      if (s !== this.sessao) return;
      const base = new URL('./pdfjs/', import.meta.url).href;
      s.tarefa = pdfjs.getDocument({ data: new Uint8Array(dados.slice(0)), wasmUrl: base + 'wasm/', standardFontDataUrl: base + 'fontes/', enableXfa: false });
      s.tarefa.onPassword = responder => this.#pedirSenha(s, responder);
      s.pdf = await s.tarefa.promise;
      if (s !== this.sessao) return;
      s.pdfjs = pdfjs;
      const primeira = await s.pdf.getPage(1);
      s.medida = primeira.getViewport({ scale: 1 });
      this.#criarPaginas(s);
      this.irPara(Math.min(s.pdf.numPages, s.state.pdfPage || 1));
      s.pronto = true;
      this.#anotarPagina(s, true);
    } catch (erro) {
      if (s !== this.sessao) return;
      s.aviso.hidden = false;
      s.aviso.textContent = erro.name === 'InvalidPDFException' ? 'Este arquivo não é um PDF válido ou está incompleto.' : erro.message;
      if (item.pdf?.url) { const link = criar('a', '', 'Abrir no Google Drive'); Object.assign(link, { href: item.pdf.url, target: '_blank', rel: 'noopener noreferrer' }); s.aviso.append(criar('br'), link); }
    }
  }

  #montar(s) {
    const topo = criar('header', 'pdf-topo');
    s.campo = criar('input');
    Object.assign(s.campo, { type: 'text', inputMode: 'numeric', value: '1', ariaLabel: 'Página' });
    s.campo.addEventListener('focus', () => s.campo.select());
    s.campo.addEventListener('change', () => { const n = parseInt(s.campo.value, 10); if (n && s.pdf) this.irPara(Math.max(1, Math.min(s.pdf.numPages, n))); else s.campo.value = s.atual; });
    s.total = criar('span', '', '/ …');
    const paginas = criar('label', 'pdf-paginas');
    paginas.append(s.campo, s.total);
    const zoom = criar('div', 'pdf-zoom');
    s.escala = criar('span', '', '100%');
    zoom.append(botao('Diminuir', 'minus', () => this.#mudarZoom(s, -1)), s.escala, botao('Aumentar', 'plus', () => this.#mudarZoom(s, 1)));
    s.botaoNotas = botao('Notas', 'note', () => this.#mostrarNotas(s, s.notas.hidden), { visivel: true });
    s.botaoNotas.setAttribute('aria-expanded', 'false');
    const acoes = criar('div', 'pdf-acoes');
    acoes.append(paginas, zoom, s.botaoNotas);
    topo.append(acoes);
    s.rolagem = criar('div', 'pdf-rolagem');
    s.rolagem.tabIndex = 0;
    s.rolagem.setAttribute('role', 'region');
    s.rolagem.setAttribute('aria-label', 'Páginas do PDF');
    s.aviso = criar('p', 'pdf-aviso', 'Abrindo o PDF…');
    s.aviso.setAttribute('role', 'status');
    s.folhas = criar('div', 'pdf-folhas');
    s.rolagem.append(s.aviso, s.folhas);
    s.notas = criar('aside', 'pdf-notas');
    s.notas.hidden = true;
    const cabeca = criar('div', 'pdf-notas-topo');
    cabeca.append(criar('h2', '', 'Minhas notas'), botao('Fechar notas', 'close', () => this.#mostrarNotas(s, false)));
    s.texto = criar('textarea');
    Object.assign(s.texto, { value: s.state.notes, maxLength: 200000, placeholder: 'Ideias, páginas para citar, dúvidas…', ariaLabel: 'Minhas notas' });
    s.texto.addEventListener('input', () => this.#guardar(s, { notes: s.texto.value }, 700));
    const pagina = botao('Citar a página atual', null, () => { s.texto.value += `${s.texto.value && !s.texto.value.endsWith('\n') ? '\n' : ''}p. ${s.atual}: `; this.#guardar(s, { notes: s.texto.value }, 700); s.texto.focus(); }, { visivel: true });
    s.salvo = criar('small', '', '');
    s.salvo.setAttribute('role', 'status');
    s.notas.append(cabeca, s.texto, pagina, s.salvo);
    const corpo = criar('div', 'pdf-corpo');
    corpo.append(s.rolagem, s.notas);
    const casca = criar('div', 'pdf-casca');
    casca.append(topo, corpo);
    this.container.replaceChildren(casca);
    s.rolagem.addEventListener('scroll', () => { cancelAnimationFrame(s.quadro); s.quadro = requestAnimationFrame(() => this.#anotarPagina(s)); }, { passive: true });
    s.observadorDeTamanho = new ResizeObserver(() => { clearTimeout(s.ajuste); s.ajuste = setTimeout(() => { if (s.pronto && Math.abs(s.rolagem.clientWidth - s.largura) > 2) this.#redimensionar(s); }, 150); });
    s.observadorDeTamanho.observe(s.rolagem);
    s.rolagem.focus({ preventScroll: true });
  }

  #criarPaginas(s) {
    s.aviso.hidden = true;
    s.total.textContent = `/ ${s.pdf.numPages}`;
    s.observador = new IntersectionObserver(entradas => { for (const e of entradas) { const p = s.paginas[e.target.dataset.n - 1]; p.perto = e.isIntersecting; if (p.perto) this.#desenhar(s, p); else this.#limpar(p); } }, { root: s.rolagem, rootMargin: '900px 0px' });
    s.largura = s.rolagem.clientWidth;
    for (let n = 1; n <= s.pdf.numPages; n++) {
      const no = criar('div', 'pdf-pagina');
      no.dataset.n = n;
      const p = { n, no, medida: s.medida };
      s.paginas.push(p);
      this.#medir(s, p);
      s.folhas.append(no);
    }
    if (s.state.status !== 'done') {
      const fim = botao('Marcar como concluída', null, async () => { if (await this.#guardar(s, { status: 'done', progress: 1 }, 0)) fim.replaceWith(criar('p', '', 'Leitura concluída.')); }, { visivel: true });
      fim.classList.add('pdf-fim');
      s.folhas.append(fim);
    }
    for (const p of s.paginas) s.observador.observe(p.no);
  }

  #escalaDe(s, p) { return Math.min(s.largura - (s.largura < 600 ? 12 : 48), 920) / p.medida.width * s.zoom; }
  #medir(s, p) {
    const escala = this.#escalaDe(s, p);
    p.no.style.width = `${Math.floor(p.medida.width * escala)}px`;
    p.no.style.height = `${Math.floor(p.medida.height * escala)}px`;
    p.no.style.setProperty('--total-scale-factor', escala);
  }
  #limpar(p) { p.tarefa?.cancel(); p.camada?.cancel(); p.tarefa = p.camada = null; p.vez = (p.vez || 0) + 1; for (const tela of p.no.querySelectorAll('canvas')) tela.width = tela.height = 0; p.no.replaceChildren(); }

  async #desenhar(s, p) {
    this.#limpar(p);
    const vez = p.vez;
    try {
      const pagina = await s.pdf.getPage(p.n);
      if (vez !== p.vez || s !== this.sessao) return;
      const medida = pagina.getViewport({ scale: 1 });
      if (Math.abs(medida.width - p.medida.width) > .5 || Math.abs(medida.height - p.medida.height) > .5) { p.medida = medida; this.#medir(s, p); }
      const viewport = pagina.getViewport({ scale: this.#escalaDe(s, p) });
      const nitidez = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(PIXELS_POR_PAGINA / (viewport.width * viewport.height)));
      const tela = criar('canvas');
      tela.width = Math.floor(viewport.width * nitidez);
      tela.height = Math.floor(viewport.height * nitidez);
      p.no.append(tela);
      p.tarefa = pagina.render({ canvas: tela, viewport, transform: nitidez === 1 ? null : [nitidez, 0, 0, nitidez, 0, 0] });
      await p.tarefa.promise;
      if (vez !== p.vez) return;
      const texto = criar('div', 'textLayer');
      p.no.append(texto);
      p.camada = new s.pdfjs.TextLayer({ textContentSource: pagina.streamTextContent(), container: texto, viewport });
      await p.camada.render();
    } catch (erro) {
      if (vez !== p.vez || ['RenderingCancelledException', 'AbortException'].includes(erro.name)) return;
      p.no.replaceChildren(criar('p', 'pdf-aviso', `Não foi possível mostrar a página ${p.n}.`));
    }
  }

  irPara(n) {
    const s = this.sessao, p = s.paginas[n - 1];
    if (p) s.rolagem.scrollTop = p.no.offsetTop - 12;
    s.campo.value = n;
  }

  #anotarPagina(s, abertura = false) {
    if (!s.pronto || s !== this.sessao) return;
    const meio = s.rolagem.scrollTop + s.rolagem.clientHeight * .4;
    let atual = s.paginas.length;
    while (atual > 1 && s.paginas[atual - 1].no.offsetTop > meio) atual--;
    if (atual === s.atual && !abertura) return;
    s.atual = atual;
    if (document.activeElement !== s.campo) s.campo.value = atual;
    const patch = { pdfPage: atual, lastReadAt: new Date().toISOString() };
    if (s.state.status === 'unread') patch.status = 'reading';
    if (s.item.hasText === false && s.state.status !== 'done') patch.progress = Math.max(s.state.progress || 0, (atual - 1) / s.paginas.length);
    this.#guardar(s, patch, 1200);
  }

  #guardar(s, patch, espera) {
    Object.assign(s.patch, patch);
    Object.assign(s.state, patch);
    clearTimeout(s.temporizador);
    if (espera) { s.temporizador = setTimeout(() => this.#enviar(s), espera); return null; }
    return this.#enviar(s);
  }
  #enviar(s) {
    clearTimeout(s.temporizador);
    s.gravando = s.gravando.then(async () => {
      const patch = s.patch;
      if (!Object.keys(patch).length) return true;
      s.patch = {};
      try { await this.save(s.item.id, patch); if ('notes' in patch) s.salvo.textContent = 'Notas salvas.'; return true; } catch (erro) {
        s.patch = { ...patch, ...s.patch };
        s.salvo.textContent = erro.message;
        return false;
      }
    });
    return s.gravando;
  }

  #mudarZoom(s, passo) {
    if (!s.pronto) return;
    const i = ZOOM.reduce((melhor, z, j) => Math.abs(z - s.zoom) < Math.abs(ZOOM[melhor] - s.zoom) ? j : melhor, 0);
    s.zoom = ZOOM[Math.max(0, Math.min(ZOOM.length - 1, i + passo))];
    s.escala.textContent = `${Math.round(s.zoom * 100)}%`;
    this.#redimensionar(s);
  }
  #redimensionar(s) {
    const p = s.paginas[s.atual - 1], fracao = (s.rolagem.scrollTop - p.no.offsetTop) / p.no.offsetHeight;
    s.largura = s.rolagem.clientWidth;
    for (const outra of s.paginas) this.#medir(s, outra);
    s.rolagem.scrollTop = p.no.offsetTop + fracao * p.no.offsetHeight;
    s.rolagem.scrollLeft = Math.max(0, (s.rolagem.scrollWidth - s.rolagem.clientWidth) / 2);
    for (const outra of s.paginas) if (outra.perto) this.#desenhar(s, outra);
  }

  #mostrarNotas(s, abrir) {
    s.notas.hidden = !abrir;
    s.botaoNotas.setAttribute('aria-expanded', String(abrir));
    if (abrir) s.texto.focus(); else this.#enviar(s);
  }

  #pedirSenha(s, responder) {
    s.aviso.textContent = 'Este PDF tem senha.';
    const formulario = criar('form', 'pdf-senha'), campo = criar('input'), enviar = criar('button', 'primary-button', 'Abrir');
    Object.assign(campo, { type: 'password', autocomplete: 'off', ariaLabel: 'Senha do PDF', required: true });
    formulario.append(campo, enviar);
    formulario.addEventListener('submit', evento => { evento.preventDefault(); s.aviso.textContent = 'Abrindo o PDF…'; responder(campo.value); });
    s.aviso.append(formulario);
    campo.focus();
  }

  async close() {
    const s = this.sessao;
    if (!s) return true;
    if (!await this.#enviar(s)) return false;
    this.sessao = null;
    s.observador?.disconnect();
    s.observadorDeTamanho.disconnect();
    for (const p of s.paginas) this.#limpar(p);
    s.tarefa?.destroy();
    this.container.replaceChildren();
    return true;
  }
}
