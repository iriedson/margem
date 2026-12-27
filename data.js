import { ler, gravar, alterar, chaves, apagarTudo } from './banco.js';
import { chamar, entrar, sessao, esquecerSessao, configurado, FalhaOnline } from './gas.js';
import { prepararArtigo, corpoDoFichamento, paginaDoFichamento } from './artigo.js';
import { vazio, estadoDoArtigo, registrar, contar, pacote, confirmar } from './pendencias.js';
import { montarInterface, pedirEntrada, mostrarSituacao } from './interface.js';

export const capabilities = { model: false, localSpeech: false };

const PREFERENCIAS = { theme: 'light', fontSize: 19, fontFamily: 'serif', lineHeight: 1.8, focusMode: false, showPageMarkers: false, glossaryMode: 'tooltip' };
const VALIDADE_DO_CATALOGO = 60000;
const ESPERA_DO_PROGRESSO = 20000;
const ESPERA_DAS_NOTAS = 2500;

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
  const recebida = await chamar('library', { force: forcar });
  await gravar('geral', 'biblioteca', { articles: recebida.articles, state: recebida.state, warnings: recebida.warnings || [] });
  ultimaBusca = Date.now();
  ultimoErro = null;
  for (const artigo of recebida.articles.filter(a => a.needsMetadata)) {
    try { await baixar(artigo); } catch (erro) { if (['rede', 'sessao'].includes(erro.codigo)) break; }
  }
}

function paraInterface(artigo) {
  const dados = artigo.metadata || { title: artigo.manifestTitle || artigo.folder, subtitle: '', authors: '', excerpt: '', wordCount: 0 };
  return {
    id: artigo.id, filename: 'traducao.html', path: `${artigo.folder}/traducao.html`, folder: `artigos/${artigo.folder}`,
    title: artigo.manifestTitle || dados.title, subtitle: dados.subtitle, authors: dados.authors, excerpt: dados.excerpt,
    wordCount: dados.wordCount, readingMinutes: Math.max(1, Math.ceil(dados.wordCount / 220)),
    isTranslation: artigo.isTranslation, addedAt: artigo.addedAt, modifiedAt: new Date(artigo.modified).toISOString(),
    originalUrl: artigo.originalUrl, fileUrl: artigo.fileUrl, contentUrl: `/api/articles/${artigo.id}/content`, summaryUrl: null,
  };
}

async function listar(forcar) {
  if (sessao() && (forcar || Date.now() - ultimaBusca > VALIDADE_DO_CATALOGO)) {
    await sincronizar({ silencioso: true });
    try { await buscarBiblioteca(forcar); } catch (erro) {
      ultimoErro = erro;
      if (!await biblioteca()) throw erro;
    }
  }
  const guardada = await biblioteca();
  if (!guardada) throw new FalhaOnline('sessao', 'Entre para carregar sua biblioteca.');
  const pendente = await pendencias();
  const articles = guardada.articles.map(paraInterface);
  const estados = {};
  for (const { id } of articles) estados[id] = estadoDoArtigo(guardada.state.articles[id], pendente.articles[id]);
  const settings = { ...PREFERENCIAS, ...guardada.state.settings };
  for (const [nome, campo] of Object.entries(pendente.settings)) settings[nome] = campo.value;
  await atualizarCopias(guardada.articles);
  atualizarSituacao();
  return { articles, state: { groups: guardada.state.groups, articles: estados, settings }, warnings: guardada.warnings };
}

async function salvarEstado(id, patch) {
  const guardada = await biblioteca();
  if (!guardada?.articles.some(a => a.id === id)) return json({ error: 'Artigo não encontrado.' }, 404);
  const base = guardada.state.articles[id];
  const pendente = await alterar('geral', 'pendente', (atual = vazio()) => ({ ...atual, articles: { ...atual.articles, [id]: registrar(base, atual.articles[id], patch) } }));
  const urgente = Object.keys(patch).some(nome => !['scroll', 'progress', 'position', 'lastReadAt'].includes(nome));
  agendar(urgente ? ESPERA_DAS_NOTAS : ESPERA_DO_PROGRESSO);
  return json({ state: estadoDoArtigo(base, pendente.articles[id]) });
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
  const guardada = await alterar('geral', 'biblioteca', atual => ({ ...atual, state: resposta.state }));
  const pendente = await pendencias();
  const articles = {};
  for (const artigo of guardada.articles) articles[artigo.id] = estadoDoArtigo(resposta.state.articles[artigo.id], pendente.articles[artigo.id]);
  return json({ ...(resposta.group ? { group: resposta.group } : {}), state: { ...resposta.state, settings: { ...PREFERENCIAS, ...resposta.state.settings }, articles } });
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

async function atualizarCopias(artigos) {
  for (const { id, modified } of artigos) {
    if (copias.has(id) && copias.get(id).lido) { copias.get(id).atual = copias.get(id).modified === modified; continue; }
    const guardado = await ler('artigos', id);
    copias.set(id, { lido: true, existe: Boolean(guardado), modified: guardado?.modified, atual: guardado?.modified === modified });
  }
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

async function baixar(artigo) {
  const { id } = artigo;
  if (baixando.has(id)) throw new Error('Esta leitura já está sendo baixada.');
  baixando.add(id);
  try {
    const recebido = await chamar('article', { id });
    const pronto = await prepararArtigo(recebido.html, artigo, recebido.glossary, caminhos => buscarImagens(id, caminhos));
    await gravar('artigos', id, { modified: recebido.modified, content: pronto.content, missing: pronto.missing });
    copias.set(id, { lido: true, existe: true, modified: recebido.modified, atual: true });
    for (const [kind, documento] of Object.entries(recebido.documents)) {
      await alterar('documentos', `${id}:${kind}`, atual => atual?.pendente ? atual : { ...documento, base: documento.version });
    }
    if (artigo.needsMetadata) {
      const publicado = await chamar('metadata', { id, modified: recebido.modified, metadata: pronto.metadata });
      await alterar('geral', 'biblioteca', atual => ({ ...atual, articles: atual.articles.map(a => a.id === id ? publicado : a) }));
    }
    return pronto;
  } finally { baixando.delete(id); }
}

async function abrirArtigo(id) {
  const artigo = (await biblioteca())?.articles.find(a => a.id === id);
  if (!artigo) return json({ error: 'Artigo não encontrado.' }, 404);
  const guardado = await ler('artigos', id);
  if (guardado?.modified === artigo.modified) return json(guardado.content);
  try { return json((await baixar(artigo)).content); } catch (erro) {
    if (guardado) return json(guardado.content);
    throw erro.codigo === 'rede' ? new Error('Esta leitura ainda não foi baixada neste aparelho. Conecte-se à internet para abri-la.') : erro;
  }
}

export const offline = {
  status(id) {
    if (baixando.has(id)) return 'baixando';
    const copia = copias.get(id);
    return !copia?.existe ? 'ausente' : copia.atual ? 'pronto' : 'desatualizado';
  },
  async download(id) {
    if (this.status(id) === 'pronto') return 'Esta leitura já está guardada neste aparelho.';
    const artigo = (await biblioteca()).articles.find(a => a.id === id);
    const { missing } = await baixar(artigo);
    navigator.storage?.persist?.().catch(() => {});
    return missing.length ? `Leitura baixada, mas ${missing.length === 1 ? 'uma imagem não foi encontrada' : `${missing.length} imagens não foram encontradas`} na pasta do Drive.` : 'Pronto para ler sem internet.';
  },
  async downloadAll(progresso) {
    const artigos = (await biblioteca()).articles.filter(a => this.status(a.id) !== 'pronto');
    for (const [i, artigo] of artigos.entries()) { progresso(i + 1, artigos.length); await this.download(artigo.id); }
    return artigos.length;
  },
};

const paraEditor = (kind, d) => ({ [kind === 'fichamento' ? 'html' : 'text']: kind === 'fichamento' ? corpoDoFichamento(d.text) : d.text, version: d.version, updatedAt: d.updatedAt, ...(kind === 'fichamento' ? {} : { format: 'xml' }) });

async function abrirDocumento(id, kind) {
  const chave = `${id}:${kind}`;
  if ((await ler('documentos', chave))?.pendente) await sincronizar({ silencioso: true });
  try {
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
  if ((m = pathname.match(/^\/api\/articles\/([a-f0-9]{16})\/content$/))) return abrirArtigo(m[1]);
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
  if (contar(await pendencias()) || (await Promise.all((await chaves('documentos')).map(c => ler('documentos', c)))).some(d => d?.pendente)) await sincronizar();
  await chamar('logout').catch(() => {});
  esquecerSessao();
  await apagarTudo();
  location.replace(location.pathname);
}

export async function start() {
  montarInterface({ sincronizar: async () => { await sincronizar(); await buscarBiblioteca(false); avisar(); }, sair, offline, entrarDeNovo: () => pedirEntrada(entrar, { fechavel: true }).then(async () => { await sincronizar({ silencioso: true }); avisar(); }), avisar });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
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
