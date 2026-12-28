import { ler, gravar, alterar, chaves, apagarTudo } from './banco.js';
import { chamar, entrar, sessao, esquecerSessao, configurado, FalhaOnline } from './gas.js';
import { prepararArtigo, corpoDoFichamento, paginaDoFichamento } from './artigo.js';
import { vazio, verCriacoes, registrarCriacao, estadoDoArtigo, registrar, contar, pacote, confirmar } from './pendencias.js';
import { demonstracao } from './modo.js';
import { opensHere } from './catalog-files.js';
import { montarInterface, pedirEntrada, mostrarSituacao } from './interface.js';

export const capabilities = { model: false, localSpeech: false, catalog: false, links: false, profile: true, demo: demonstracao, refreshLabel: 'Sincronizar' };

const PREFERENCIAS = { theme: 'light', fontSize: 19, fontFamily: 'serif', lineHeight: 1.8, focusMode: false, showPageMarkers: false, glossaryMode: 'tooltip', profileName: '', profileColor: '#2e624b' };
const VALIDADE_DO_CATALOGO = 60000;
const ESPERA_DO_PROGRESSO = 20000;
const ESPERA_DAS_NOTAS = 2500;
const MAXIMO_ENVIO = 20 * 1024 * 1024;
const MAXIMO_PDF = 45 * 1024 * 1024;

const json = (dados, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });
const avisar = () => window.dispatchEvent(new Event('margem:dados'));
async function resumo(valor) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor)));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

let ultimaBusca = 0;
let ultimoErro = null;

const biblioteca = async () => await ler('geral', 'biblioteca') || null;
const pendencias = async () => await ler('geral', 'pendente') || vazio();

async function buscarBiblioteca(forcar) {
  const recebida = await chamar('library', { client: 2, force: forcar, known: (await biblioteca())?.version });
  await alterar('geral', 'biblioteca', atual => ({
    articles: recebida.articles, state: recebida.state, warnings: recebida.warnings || [],
    owner: recebida.owner, version: recebida.version, lists: recebida.lists || atual?.lists,
  }));
  ultimaBusca = Date.now();
  ultimoErro = null;
  for (const artigo of recebida.articles.filter(a => a.needsMetadata)) {
    try { await baixar(artigo); } catch (erro) { if (['rede', 'sessao'].includes(erro.codigo)) break; }
  }
}

function paraInterface(artigo) {
  const dados = artigo.metadata || { title: '', subtitle: '', authors: '', excerpt: '', wordCount: 0 };
  return {
    id: artigo.id, filename: 'traducao.html', path: `${artigo.folder}/traducao.html`, folder: `artigos/${artigo.folder}`,
    title: artigo.manifestTitle || dados.title || artigo.folder, subtitle: dados.subtitle, authors: dados.authors, excerpt: dados.excerpt,
    wordCount: dados.wordCount, readingMinutes: Math.max(1, Math.ceil(dados.wordCount / 220)),
    isTranslation: artigo.isTranslation, addedAt: artigo.addedAt, modifiedAt: new Date(artigo.modified).toISOString(),
    originalUrl: artigo.originalUrl, fileUrl: artigo.fileUrl, contentUrl: `/api/articles/${artigo.id}/content`, summaryUrl: null,
    hasText: artigo.hasText !== false, pdf: artigo.pdf || null, folderUrl: artigo.folderUrl || null, documents: artigo.documents || {}, reference: null,
    language: artigo.language || 'pt', texts: artigo.texts || [], support: artigo.support || [],
  };
}

const fichaParaInterface = ficha => ({
  id: ficha.articleId || ficha.id, filename: '', subtitle: '', excerpt: '', wordCount: 0, readingMinutes: 0,
  modifiedAt: ficha.updatedAt, originalUrl: null, fileUrl: null, summaryUrl: null, hasText: false, pdf: null, folderUrl: null, documents: {}, language: 'pt', texts: [], support: [],
});

function juntarItens({ articles, lists }) {
  const itens = articles.map(paraInterface);
  const porId = new Map(itens.map(item => [item.id, item]));
  for (const ficha of lists?.references || []) {
    let item = porId.get(ficha.articleId || ficha.id);
    if (!item) itens.push(item = fichaParaInterface(ficha));
    Object.assign(item, { reference: ficha, title: ficha.title, authors: ficha.authors || item.authors, addedAt: ficha.addedAt, excerpt: item.excerpt || ficha.note.slice(0, 300) });
  }
  return itens;
}

const DO_ARQUIVO = ['annotations', 'scroll', 'position', 'pdfPage'];
function lugarDe(itens, id) {
  for (const item of itens) {
    if (item.id === id) return { leitura: item, extra: null };
    if ([...item.texts, ...item.support].some(arquivo => arquivo.state === id)) return { leitura: item, extra: id };
  }
  return null;
}
function estadoVisto(guardada, pendente, { leitura, extra }) {
  const ver = id => estadoDoArtigo(guardada.state.articles[id], pendente.articles[id]);
  const geral = ver(leitura.id);
  if (extra) { const proprio = ver(extra); return { ...geral, ...Object.fromEntries(DO_ARQUIVO.map(nome => [nome, proprio[nome]])) }; }
  const outras = leitura.texts.flatMap(texto => ver(texto.state).annotations);
  return outras.length ? { ...geral, otherAnnotations: outras } : geral;
}

async function montar() {
  const guardada = await biblioteca();
  if (!guardada) throw new FalhaOnline('sessao', 'Entre para carregar sua biblioteca.');
  const pendente = await pendencias();
  const articles = juntarItens(guardada);
  const estados = {};
  for (const leitura of articles) {
    estados[leitura.id] = estadoVisto(guardada, pendente, { leitura, extra: null });
    for (const { state } of [...leitura.texts, ...leitura.support]) estados[state] = estadoVisto(guardada, pendente, { leitura, extra: state });
  }
  const settings = { ...PREFERENCIAS, ...guardada.state.settings };
  for (const [nome, campo] of Object.entries(pendente.settings)) settings[nome] = campo.value;
  capabilities.catalog = Boolean(guardada.lists);
  capabilities.links = capabilities.catalog && Boolean(guardada.state.kinds);
  return { links: verCriacoes(guardada.state.links, pendente.links), maps: verCriacoes(guardada.state.maps, pendente.maps), kinds: verCriacoes(guardada.state.kinds, pendente.kinds, true), articles, profile: { email: guardada.owner || '' }, filters: guardada.lists?.filters || [], state: { groups: guardada.state.groups, articles: estados, settings }, warnings: guardada.warnings };
}

async function listar(forcar) {
  if (sessao() && (forcar || Date.now() - ultimaBusca > VALIDADE_DO_CATALOGO)) {
    await sincronizar({ silencioso: true });
    try { await buscarBiblioteca(forcar); } catch (erro) {
      ultimoErro = erro;
      if (!await biblioteca()) throw erro;
    }
  }
  const montada = await montar();
  await atualizarCopias((await biblioteca()).articles);
  atualizarSituacao();
  return montada;
}

async function salvarEstado(id, patch) {
  const guardada = await biblioteca();
  const lugar = guardada && lugarDe(juntarItens(guardada), id);
  if (!lugar) return json({ error: 'Artigo não encontrado.' }, 404);
  const partes = new Map();
  for (const [nome, valor] of Object.entries(patch)) {
    const dono = lugar.extra && DO_ARQUIVO.includes(nome) ? lugar.extra : lugar.leitura.id;
    partes.set(dono, { ...partes.get(dono), [nome]: valor });
  }
  const pendente = await alterar('geral', 'pendente', (atual = vazio()) => {
    const articles = { ...atual.articles };
    for (const [dono, parte] of partes) articles[dono] = registrar(guardada.state.articles[dono], articles[dono], parte);
    return { ...atual, articles };
  });
  const urgente = Object.keys(patch).some(nome => !['scroll', 'progress', 'position', 'lastReadAt'].includes(nome));
  agendar(urgente ? ESPERA_DAS_NOTAS : ESPERA_DO_PROGRESSO);
  return json({ state: estadoVisto(guardada, pendente, lugar) });
}

async function salvarCriacao(tipo, id, patch) {
  const { state } = await biblioteca();
  const pendente = await alterar('geral', 'pendente', (atual = vazio()) => ({ ...atual, [tipo]: registrarCriacao(state[tipo], atual[tipo], id, patch) }));
  agendar(ESPERA_DAS_NOTAS);
  return json({ items: verCriacoes(state[tipo], pendente[tipo], tipo === 'kinds') });
}

async function salvarPreferencias(patch) {
  const at = Date.now();
  const pendente = await alterar('geral', 'pendente', (atual = vazio()) => ({
    ...atual, settings: { ...atual.settings, ...Object.fromEntries(Object.entries(patch).map(([nome, value]) => [nome, { value, at }])) },
  }));
  agendar(ESPERA_DO_PROGRESSO);
  const guardada = await biblioteca();
  const settings = { ...PREFERENCIAS, ...guardada?.state.settings };
  for (const [nome, campo] of Object.entries(pendente.settings)) settings[nome] = campo.value;
  return json({ settings });
}

async function alterarGrupo(action, id, group) {
  const resposta = await chamar(action, { id, group });
  await alterar('geral', 'biblioteca', atual => ({ ...atual, state: resposta.state }));
  return json({ ...(resposta.group ? { group: resposta.group } : {}), state: (await montar()).state });
}

async function alterarAcervo(action, dados) {
  const resposta = await chamar(action, dados);
  await alterar('geral', 'biblioteca', atual => {
    const semItem = (lista, id) => lista.filter(item => item.id !== id);
    const trocar = (lista, item) => lista.some(x => x.id === item.id) ? lista.map(x => x.id === item.id ? item : x) : [...lista, item];
    let { references, filters } = atual.lists;
    if (resposta.reference) references = trocar(references, resposta.reference);
    if (resposta.removed) references = semItem(references, resposta.removed);
    if (resposta.filter) filters = trocar(filters, resposta.filter);
    if (resposta.removedFilter) filters = semItem(filters, resposta.removedFilter);
    const version = atual.version === resposta.previous ? resposta.version : null;
    return { ...atual, state: resposta.state || atual.state, version, lists: { references, filters } };
  });
  return json({ library: await montar(), id: (resposta.reference || resposta.filter)?.id });
}

async function excluirFicha(id, { files = false } = {}) {
  await alterarAcervo('deleteReference', { id, files });
  await buscarBiblioteca(false);
  return json({ library: await montar() });
}

async function importarLista(list) {
  const added = await chamar('importList', { list });
  await buscarBiblioteca(false);
  return json({ added, library: await montar() });
}

let temporizador = null, prazo = Infinity, emCurso = null;

function agendar(espera) {
  atualizarSituacao();
  const quando = Date.now() + espera;
  if (quando >= prazo) return;
  clearTimeout(temporizador);
  prazo = quando;
  temporizador = setTimeout(() => sincronizar({ silencioso: true }), espera);
}

const comExclusividade = operacao => navigator.locks ? navigator.locks.request('margem-sincronizar', operacao) : operacao();

export function sincronizar({ silencioso = false, saindo = false } = {}) {
  clearTimeout(temporizador);
  prazo = Infinity;
  return emCurso ||= comExclusividade(async () => {
    try {
      const enviado = await pendencias();
      if (contar(enviado)) {
        if (!sessao()) throw new FalhaOnline('sessao', 'Entre novamente para sincronizar.');
        atualizarSituacao(true);
        const resposta = await chamar('sync', pacote(enviado), { keepalive: saindo });
        await alterar('geral', 'biblioteca', atual => atual && { ...atual, state: resposta.state });
        await alterar('geral', 'pendente', (atual = vazio()) => confirmar(atual, enviado));
      }
      await enviarDocumentos();
      ultimoErro = null;
      return true;
    } catch (erro) {
      ultimoErro = erro;
      if (erro.codigo !== 'sessao') setTimeout(() => agendar(0), 60000);
      if (!silencioso) throw erro;
      return false;
    }
  }).finally(() => { emCurso = null; atualizarSituacao(); });
}

async function atualizarSituacao(enviando = false) {
  const documentos = await Promise.all((await chaves('documentos')).map(chave => ler('documentos', chave)));
  const quantidade = contar(await pendencias()) + documentos.filter(d => d?.pendente).length;
  mostrarSituacao({ enviando, quantidade, erro: ultimoErro, conectado: Boolean(sessao()) });
}

const copias = new Map();
const baixando = new Set();
let conhecidos = new Map();
const chaveDe = (id, parte) => parte === 'texto' ? id : `${id}:${parte}`;

async function atualizarCopias(artigos) {
  conhecidos = new Map(artigos.map(artigo => [artigo.id, artigo]));
  for (const artigo of artigos) {
    const conhecidas = copias.get(artigo.id) || {};
    for (const [parte] of partesDe(artigo)) if (!(parte in conhecidas)) conhecidas[parte] = (await ler('artigos', chaveDe(artigo.id, parte)))?.modified;
    copias.set(artigo.id, conhecidas);
  }
}
const anotarCopia = (id, parte, modified) => copias.set(id, { ...copias.get(id), [parte]: modified });
async function umaVez(chave, operacao) {
  if (baixando.has(chave)) throw new Error('Este arquivo já está sendo baixado.');
  baixando.add(chave);
  try { return await operacao(); } finally { baixando.delete(chave); }
}

async function buscarImagens(id, caminhos) {
  const encontrados = new Map();
  let faltam = caminhos;
  while (faltam.length) {
    const { files } = await chamar('assets', { id, paths: faltam });
    if (!files.length) break;
    for (const arquivo of files) if (!arquivo.missing) encontrados.set(arquivo.path, { url: arquivo.url, dataURL: arquivo.data ? `data:${arquivo.type};base64,${arquivo.data}` : null });
    faltam = faltam.slice(files.length);
  }
  return encontrados;
}

const baixar = artigo => umaVez(artigo.id, async () => {
  const { id } = artigo;
  const recebido = await chamar('article', { id });
  const pronto = await prepararArtigo(recebido.html, artigo, recebido.glossary, caminhos => buscarImagens(id, caminhos));
  await gravar('artigos', id, { modified: recebido.modified, content: pronto.content, missing: pronto.missing });
  anotarCopia(id, 'texto', recebido.modified);
  for (const [kind, documento] of Object.entries(recebido.documents)) {
    await alterar('documentos', `${id}:${kind}`, atual => atual?.pendente ? atual : { ...documento, base: documento.version });
  }
  if (artigo.needsMetadata) {
    const publicado = await chamar('metadata', { id, modified: recebido.modified, metadata: pronto.metadata });
    await alterar('geral', 'biblioteca', atual => ({ ...atual, articles: atual.articles.map(a => a.id === id ? publicado : a) }));
  }
  return pronto;
});

const baixarVersao = (artigo, { language }) => umaVez(chaveDe(artigo.id, `texto:${language}`), async () => {
  const { id } = artigo, parte = `texto:${language}`;
  const recebido = await chamar('article', { id, language });
  const pronto = await prepararArtigo(recebido.html, { ...artigo, isTranslation: false }, [], caminhos => buscarImagens(id, caminhos));
  await gravar('artigos', chaveDe(id, parte), { modified: recebido.modified, content: pronto.content, missing: pronto.missing });
  anotarCopia(id, parte, recebido.modified);
  return pronto;
});

async function abrirArtigo(id, language) {
  const artigo = (await biblioteca())?.articles.find(a => a.id === id);
  const versao = language ? artigo?.texts?.find(t => t.language === language) : artigo;
  if (!versao) return json({ error: language ? 'Esta leitura não tem mais o texto neste idioma.' : 'Artigo não encontrado.' }, 404);
  const guardado = await ler('artigos', chaveDe(id, language ? `texto:${language}` : 'texto'));
  if (guardado?.modified === versao.modified) return json(guardado.content);
  try { return json((await (language ? baixarVersao(artigo, versao) : baixar(artigo))).content); } catch (erro) {
    if (guardado) return json(guardado.content);
    throw erro.codigo === 'rede' ? new Error('Este texto ainda não foi baixado neste aparelho. Conecte-se à internet para abri-lo.') : erro;
  }
}

function partesDe(artigo) {
  return [
    ...(artigo.hasText !== false ? [['texto', artigo.modified, () => baixar(artigo)]] : []),
    ...(artigo.texts || []).map(t => [`texto:${t.language}`, t.modified, () => baixarVersao(artigo, t)]),
    ...(artigo.pdf && artigo.pdf.size <= MAXIMO_PDF ? [['pdf', artigo.pdf.modified, () => baixarPdf(artigo)]] : []),
    ...(artigo.support || []).filter(a => opensHere(a.name) && a.size <= MAXIMO_PDF).map(a => [`apoio:${a.file}`, a.modified, () => baixarApoio(artigo, a)]),
  ];
}

export const offline = {
  status(id) {
    const artigo = conhecidos.get(id), copia = copias.get(id) || {};
    if (!artigo) return null;
    if ([...baixando].some(chave => chave === id || chave.startsWith(`${id}:`))) return 'baixando';
    const partes = partesDe(artigo);
    if (!partes.length) return null;
    if (partes.every(([nome, data]) => copia[nome] === data)) return 'pronto';
    if (partes.every(([nome]) => !copia[nome])) return 'ausente';
    return partes.some(([nome, data]) => copia[nome] && copia[nome] !== data) ? 'desatualizado' : 'parcial';
  },
  async download(id) {
    if (this.status(id) === 'pronto') return 'Esta leitura já está guardada neste aparelho.';
    const artigo = (await biblioteca()).articles.find(a => a.id === id), copia = copias.get(id) || {};
    const missing = [];
    for (const [nome, data, baixarParte] of partesDe(artigo)) if (copia[nome] !== data) missing.push(...(await baixarParte()).missing || []);
    navigator.storage?.persist?.().catch(() => {});
    return missing.length ? `Leitura baixada, mas ${missing.length === 1 ? 'uma imagem não foi encontrada' : `${missing.length} imagens não foram encontradas`} na pasta do Drive.` : 'Pronto para ler sem internet.';
  },
  async downloadAll(progresso) {
    const artigos = (await biblioteca()).articles.filter(a => !['pronto', null].includes(this.status(a.id)));
    for (const [i, artigo] of artigos.entries()) { progresso(i + 1, artigos.length); await this.download(artigo.id); }
    return artigos.length;
  },
};

const deBase64 = texto => Uint8Array.from(atob(texto), letra => letra.charCodeAt(0));
const paraBase64 = arquivo => new Promise((resolve, reject) => {
  const leitor = new FileReader();
  leitor.onload = () => resolve(leitor.result.slice(leitor.result.indexOf(',') + 1));
  leitor.onerror = () => reject(new Error(`Não foi possível ler “${arquivo.name}” neste aparelho.`));
  leitor.readAsDataURL(arquivo);
});

const baixarArquivo = (id, parte, acao, dados, progresso = () => {}) => umaVez(chaveDe(id, parte), async () => {
  let conteudo = null, inicio = 0, modified = null;
  do {
    const recebida = await chamar(acao, { id, ...dados, start: inicio }, { limite: 180000 });
    if (modified !== null && modified !== recebida.modified) throw new Error('O arquivo mudou durante o download. Tente de novo.');
    modified = recebida.modified;
    conteudo ||= new Uint8Array(recebida.size);
    conteudo.set(deBase64(recebida.data), inicio);
    if (recebida.next <= inicio && conteudo.length) throw new Error('O arquivo chegou incompleto. Tente de novo.');
    inicio = recebida.next;
    progresso(conteudo.length ? inicio / conteudo.length : 1);
  } while (inicio < conteudo.length);
  try { await gravar('artigos', chaveDe(id, parte), { modified, data: conteudo.buffer }); anotarCopia(id, parte, modified); } catch {}
  return conteudo.buffer;
});
const baixarPdf = (artigo, progresso) => baixarArquivo(artigo.id, 'pdf', 'pdf', {}, progresso);
const baixarApoio = (artigo, { file }, progresso) => baixarArquivo(artigo.id, `apoio:${file}`, 'supportFile', { file }, progresso);

async function abrirArquivo(id, parte, { modified, size }, baixarAgora) {
  const guardado = await ler('artigos', chaveDe(id, parte));
  if (guardado?.modified === modified) return guardado.data;
  if (size > MAXIMO_PDF) throw new Error('Este arquivo é grande demais para abrir aqui. Abra-o pelo Google Drive.');
  try { return await baixarAgora(); } catch (erro) {
    if (guardado) return guardado.data;
    throw erro.codigo === 'rede' ? new Error('Este arquivo ainda não foi baixado neste aparelho. Conecte-se à internet para abri-lo.') : erro;
  }
}

export const files = {
  maxSize: MAXIMO_ENVIO,

  async pdf(id, progresso) {
    const artigo = (await biblioteca()).articles.find(a => a.id === id);
    if (!artigo?.pdf) throw new Error('Esta leitura ainda não tem PDF.');
    return abrirArquivo(id, 'pdf', artigo.pdf, () => baixarPdf(artigo, progresso));
  },

  async support(id, file, progresso) {
    const artigo = (await biblioteca()).articles.find(a => a.id === id), item = artigo?.support?.find(a => a.file === file);
    if (!item) throw new Error('Este material não está mais na leitura.');
    return abrirArquivo(id, `apoio:${file}`, item, () => baixarApoio(artigo, item, progresso));
  },

  async remove(id, file) {
    await chamar('removeFile', { id, file });
    await buscarBiblioteca(false);
    return montar();
  },

  async setLanguage(id, language) {
    await chamar('setLanguage', { id, language });
    await buscarBiblioteca(false);
    return montar();
  },

  async send(id, lista, progresso = () => {}) {
    for (const { file } of lista) if (file.size > MAXIMO_ENVIO) throw new Error(`“${file.name}” passa de 20 MB, o limite para enviar por aqui.`);
    try {
      for (const [i, { role, path, language, file }] of lista.entries()) {
        progresso(i + 1, lista.length);
        const artigo = await chamar('uploadFile', { id, role, path, language, size: file.size, data: await paraBase64(file) }, { limite: 330000 });
        if (role === 'original' && artigo.pdf) {
          try { await gravar('artigos', chaveDe(id, 'pdf'), { modified: artigo.pdf.modified, data: await file.arrayBuffer() }); anotarCopia(id, 'pdf', artigo.pdf.modified); } catch {}
        }
        if (role === 'reading' || role === 'payload') await alterar('documentos', `${id}:${role === 'reading' ? 'fichamento' : 'conteudo-llm'}`, atual => atual?.pendente ? atual : undefined);
      }
    } finally {
      await buscarBiblioteca(false).catch(() => {});
    }
    return montar();
  },

  async createFolder(id) {
    await chamar('createFolder', { id });
    await buscarBiblioteca(false);
    return montar();
  },

  async reader(opcoes) { return new (await import('./leitor-pdf.js')).LeitorDePdf(opcoes); },
};

const paraEditor = (kind, d) => ({ [kind === 'fichamento' ? 'html' : 'text']: kind === 'fichamento' ? corpoDoFichamento(d.text) : d.text, version: d.version, updatedAt: d.updatedAt, ...(kind === 'fichamento' ? {} : { format: 'xml' }) });

async function abrirDocumento(id, kind) {
  const chave = `${id}:${kind}`;
  if ((await ler('documentos', chave))?.pendente) await sincronizar({ silencioso: true });
  try {
    if (!(await biblioteca()).articles.some(a => a.id === id)) { await chamar('createFolder', { id }); await buscarBiblioteca(false); }
    const recebido = await chamar('document', { id, kind });
    const guardado = await alterar('documentos', chave, atual => atual?.pendente ? atual : { ...recebido, base: recebido.version });
    return json(paraEditor(kind, guardado));
  } catch (erro) {
    const guardado = await ler('documentos', chave);
    if (guardado && ['rede', 'sessao'].includes(erro.codigo)) return json(paraEditor(kind, guardado));
    throw erro.codigo === 'rede' ? new Error('Este documento ainda não foi baixado neste aparelho. Conecte-se à internet para abri-lo.') : erro;
  }
}

async function salvarDocumento(id, kind, dados) {
  const chave = `${id}:${kind}`;
  const atual = await ler('documentos', chave);
  if (!atual || dados.version !== atual.version) return json({ error: 'O documento foi alterado em outra janela. Recarregue a versão salva antes de substituir.', document: atual && paraEditor(kind, atual) }, 409);
  const artigo = (await biblioteca()).articles.find(a => a.id === id);
  const text = kind === 'fichamento' ? paginaDoFichamento(dados.html, `Fichamento — ${artigo.manifestTitle || artigo.folder}`) : dados.text;
  const local = { text, version: await resumo(text), updatedAt: new Date().toISOString(), base: atual.base, pendente: true };
  await gravar('documentos', chave, local);
  if (!atual.pendente) {
    try {
      const salvo = await chamar('saveDocument', { id, kind, text, version: atual.base });
      const novo = { ...salvo, base: salvo.version };
      await alterar('documentos', chave, agora => agora?.version === local.version ? novo : { ...agora, base: salvo.version });
      await alterar('geral', 'biblioteca', b => ({ ...b, articles: b.articles.map(a => a.id === id ? { ...a, documents: { ...a.documents, [kind]: Boolean(text) } } : a) }));
      atualizarSituacao();
      return json(paraEditor(kind, novo));
    } catch (erro) {
      if (erro.codigo === 'conflito') {
        const remoto = { ...erro.dados.document, base: erro.dados.document.version };
        await gravar('documentos', chave, remoto);
        return json({ error: erro.message, document: paraEditor(kind, remoto) }, 409);
      }
      if (!['rede', 'sessao', 'ocupado', 'interno'].includes(erro.codigo)) { await gravar('documentos', chave, atual); throw erro; }
      ultimoErro = erro;
    }
  }
  agendar(ESPERA_DO_PROGRESSO);
  return json(paraEditor(kind, local));
}

async function enviarDocumentos() {
  for (const chave of await chaves('documentos')) {
    const local = await ler('documentos', chave);
    if (!local?.pendente) continue;
    const [id, kind] = chave.split(':');
    const salvo = await chamar('saveDocument', { id, kind, text: local.text, version: local.base, copyOnConflict: true });
    await alterar('documentos', chave, agora => agora.version === local.version ? { ...salvo, base: salvo.version } : { ...agora, base: salvo.version });
    if (salvo.copy) mostrarSituacao({ aviso: `O documento também mudou em outro aparelho. Sua edição foi guardada no Drive como “${salvo.copy}”.` });
  }
}

async function atender(url, { method = 'GET', body } = {}) {
  const { pathname, searchParams } = new URL(url, 'https://margem.local');
  const dados = body ? JSON.parse(body) : undefined;
  let m;
  if (pathname === '/api/library') return json(await listar(searchParams.has('atualizar')));
  if (pathname === '/api/settings' && method === 'PATCH') return salvarPreferencias(dados);
  if (pathname === '/api/groups' && method === 'POST') return alterarGrupo('createGroup', null, dados);
  if ((m = pathname.match(/^\/api\/groups\/([\w-]+)$/))) return method === 'DELETE' ? alterarGrupo('deleteGroup', m[1]) : alterarGrupo('updateGroup', m[1], dados);
  if ((m = pathname.match(/^\/api\/(links|maps|kinds)\/([a-f0-9]{16})$/)) && method === 'POST') return salvarCriacao(m[1], m[2], dados);
  if (pathname === '/api/import' && method === 'POST') return importarLista(dados);
  if ((m = pathname.match(/^\/api\/references(?:\/([a-f0-9]{16}))?$/))) return method === 'DELETE' ? excluirFicha(m[1], dados) : alterarAcervo('saveReference', { id: m[1], ...dados });
  if ((m = pathname.match(/^\/api\/filters(?:\/([a-f0-9]{16}))?$/))) return method === 'DELETE' ? alterarAcervo('deleteFilter', { id: m[1] }) : alterarAcervo('saveFilter', { id: m[1], filter: dados });
  if ((m = pathname.match(/^\/api\/articles\/([a-f0-9]{16})\/content$/))) return abrirArtigo(m[1], searchParams.get('language'));
  if ((m = pathname.match(/^\/api\/articles\/([a-f0-9]{16})\/state$/)) && method === 'POST') return salvarEstado(m[1], dados);
  if ((m = pathname.match(/^\/api\/articles\/([a-f0-9]{16})\/documents\/(fichamento|conteudo-llm)$/))) return method === 'PUT' ? salvarDocumento(m[1], m[2], dados) : abrirDocumento(m[1], m[2]);
  return json({ error: 'Este recurso não está disponível.' }, 404);
}

export async function apiFetch(url, options) {
  try { return await atender(url, options); } catch (erro) {
    return json({ error: erro.message || 'Não foi possível concluir a operação.' }, erro.codigo === 'rede' ? 503 : 500);
  }
}

async function sair() {
  if (demonstracao) return location.replace(location.pathname);
  if (contar(await pendencias()) || (await Promise.all((await chaves('documentos')).map(c => ler('documentos', c)))).some(d => d?.pendente)) await sincronizar();
  await chamar('logout').catch(() => {});
  esquecerSessao();
  await apagarTudo();
  location.replace(location.pathname);
}

export async function start() {
  montarInterface({ sincronizar: async () => { await sincronizar(); await buscarBiblioteca(true); avisar(); }, sair, offline, entrarDeNovo: () => pedirEntrada(entrar, { fechavel: true }).then(async () => { await sincronizar({ silencioso: true }); avisar(); }), avisar });
  if ('serviceWorker' in navigator) {
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => mostrarSituacao({ aviso: 'A Margem foi atualizada. Feche e abra de novo para usar a versão nova.' }));
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  if (demonstracao) { await apagarTudo(); atualizarSituacao(); return; }
  if (!configurado()) return pedirEntrada(null);

  const codigo = location.hash.match(/^#entrar=([A-Z0-9]{10})$/i)?.[1];
  if (codigo) history.replaceState(null, '', location.pathname);
  let erroDeEntrada = null;
  if (codigo) { try { await entrar(codigo); } catch (erro) { erroDeEntrada = erro.message; } }
  if (!sessao() && (erroDeEntrada || !await biblioteca())) await pedirEntrada(entrar, { erro: erroDeEntrada });

  window.addEventListener('online', () => agendar(0));
  document.addEventListener('visibilitychange', () => { if (document.hidden) setTimeout(() => sincronizar({ silencioso: true, saindo: true }), 50); });
  atualizarSituacao();
}
