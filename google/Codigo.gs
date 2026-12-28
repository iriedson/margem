/**
 * Margem — versão pessoal online.
 *
 * O front-end público (GitHub Pages) não contém nenhum artigo. Este script lê a
 * pasta privada do Drive e guarda referências, filtros, progresso e anotações em
 * uma planilha.
 *
 * Duas implantações usam este mesmo código:
 *   1. ENTRADA — acesso "Somente eu". O Google exige a conta do dono e a página
 *      mostra um código de uso único.
 *   2. DADOS — acesso "Qualquer pessoa". Só responde a doPost, e toda ação
 *      exige uma sessão criada com um código da ENTRADA.
 */

/** Endereço do site no GitHub Pages, com a barra no final. */
const SITE = 'https://SEU-USUARIO.github.io/margem/';

const PASTA_PRINCIPAL = 'Margem';
const PASTA_ARTIGOS = 'artigos';
const PASTA_APOIO = 'apoio';
const NOME_PLANILHA = 'Margem — dados';
const DIAS_DE_SESSAO = 60;
const MAXIMO_DE_SESSOES = 10;
const SEGUNDOS_DO_CODIGO = 300;
const HORAS_DO_CATALOGO = 6;
const MAXIMO_DOCUMENTO = 500000;
const MAXIMO_LOTE_DE_IMAGENS = 6 * 1024 * 1024;
const MAXIMO_ENVIO = 20 * 1024 * 1024;
const MAXIMO_LEITURA_PDF = 45 * 1024 * 1024;
const PARTE_DO_PDF = 4 * 1024 * 1024;
/** Muda quando o catálogo passa a guardar algo novo, para que as pastas sejam lidas de novo. */
const FORMATO_DO_CATALOGO = '3';
const TAMANHO_DA_CELULA = 45000;
const MAXIMO_DE_APOIO = 100;
/** Texto em outro idioma, ao lado de traducao.html: texto-en.html, texto-es.html… */
const TEXTO_POR_IDIOMA = /^texto-([a-z]{2,3})\.html?$/i;
const TIPOS = {
  pdf: 'application/pdf', html: 'text/html', htm: 'text/html', txt: 'text/plain', md: 'text/plain', csv: 'text/csv', xml: 'text/xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp',
};

const ABAS = {
  catalogo: 'Catálogo', leituras: 'Leituras', anotacoes: 'Anotações',
  grupos: 'Grupos', preferencias: 'Preferências', referencias: 'Referências', filtros: 'Rótulos',
  conexoes: 'Conexões', mapas: 'Mapas', tipos: 'Tipos de conexão',
};
const DOCUMENTOS = { 'fichamento': 'reading', 'conteudo-llm': 'payload' };
const ARQUIVOS = {
  translation: 'traducao.html', original: 'original.pdf',
  reading: 'fichamento.html', payload: 'conteudo-llm.xml',
};
/** Só um começo: a pessoa pode renomear, completar ou excluir tudo pelo site. */
const ROTULOS_DE_EXEMPLO = [
  { name: 'Prioridade', options: ['Ler primeiro', 'Importante', 'Quando der'] },
  { name: 'Tipo de fonte', options: ['Artigo', 'Livro', 'Relatório', 'Legislação'] },
];
const ESTADO_PADRAO = {
  favorite: false, groups: [], status: 'unread', progress: 0, scroll: 0,
  position: null, lastReadAt: null,
};
const PREFERENCIAS = {
  theme: v => v === 'light' || v === 'dark',
  fontSize: v => numero(v, 14, 30),
  fontFamily: v => v === 'serif' || v === 'sans',
  lineHeight: v => numero(v, 1.3, 2.4),
  focusMode: v => typeof v === 'boolean',
  showPageMarkers: v => typeof v === 'boolean',
  glossaryMode: v => v === 'tooltip' || v === 'inline',
  profileName: v => texto(v, 80),
  profileColor: v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v),
};
const CAMPOS = {
  favorite: v => typeof v === 'boolean',
  groups: v => Array.isArray(v) && v.length <= 200 && v.every(id => typeof id === 'string' && id.length <= 80),
  status: v => ['unread', 'reading', 'done'].indexOf(v) >= 0,
  progress: v => numero(v, 0, 1),
  scroll: v => numero(v, 0, 1),
  position: v => v === null || numero(v, 0, 1000000),
  pdfPage: v => v === null || (Number.isInteger(v) && numero(v, 1, 100000)),
  lastReadAt: v => v === null || (texto(v, 40) && !isNaN(Date.parse(v))),
};

const PONTA = v => v && identificador(v.id) && (v.file === null || identificador(v.file));
const proprio_ = (objeto, nome) => Object.prototype.hasOwnProperty.call(objeto, nome) ? objeto[nome] : null;
const NOME_DE_TIPO = v => typeof v === 'string' && /^[a-z0-9]{0,20}$/.test(v);
const LUGAR = v => (v.x === undefined && v.y === undefined) || (numero(v.x, -1e6, 1e6) && numero(v.y, -1e6, 1e6));
/** Peças de um mapa: n: ideia, r: leitura ou material de apoio, e: ligação. */
const BLOCO = /^(n:[a-z0-9]{1,16}|r:[a-f0-9]{16}(\/[a-f0-9]{16})?)$/;
/**
 * O que a pessoa cria sobre as leituras, também sem internet. Cada campo vale
 * pelo mais recente, então dois aparelhos podem mexer no mesmo mapa. A peça
 * retirada de um mapa fica com o valor null.
 */
const CRIACOES = {
  links: {
    aba: 'conexoes', maximo: 5,
    campo: (nome, v) => proprio_({
      ends: () => Boolean(v && PONTA(v.from) && PONTA(v.to)), kind: () => NOME_DE_TIPO(v),
      note: () => texto(v, 20000), createdAt: () => texto(v, 40), deleted: () => typeof v === 'boolean',
    }, nome),
    resumo: v => v.note || '',
  },
  kinds: {
    // Os excluídos também vão para o site: sem isso, os tipos de exemplo voltariam.
    aba: 'tipos', maximo: 6, excluidos: true,
    campo: (nome, v) => proprio_({
      name: () => texto(v, 60), color: () => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v), line: () => ['solid', 'dashed', 'dotted'].indexOf(v) >= 0,
      arrow: () => typeof v === 'boolean', order: () => numero(v, -1e15, 1e15), deleted: () => typeof v === 'boolean',
    }, nome),
    resumo: v => v.name || '',
  },
  maps: {
    aba: 'mapas', maximo: 3000,
    campo: (nome, v) => {
      if (/^e:[a-z0-9]{1,16}$/.test(nome)) return () => v === null || (BLOCO.test(v.from) && BLOCO.test(v.to) && NOME_DE_TIPO(v.kind) && texto(v.note, 20000));
      if (BLOCO.test(nome)) return () => v === null || (typeof v === 'object' && LUGAR(v) && (nome.charAt(0) === 'r' || (texto(v.text, 5000) && texto(v.note, 20000) && (v.color === '' || /^#[0-9a-fA-F]{6}$/.test(v.color)))));
      return proprio_({
        title: () => texto(v, 200), createdAt: () => texto(v, 40), deleted: () => typeof v === 'boolean',
        scope: () => v === null || Boolean((v.type === 'group' || v.type === 'reading') && texto(v.id, 80)),
      }, nome);
    },
    resumo: v => v.title || '',
  },
};

/** Erro com um código que o site sabe interpretar. */
class Falha extends Error {
  constructor(codigo, mensagem, extra) {
    super(mensagem);
    this.codigo = codigo;
    this.extra = extra || {};
  }
}

function numero(v, min, max) { return typeof v === 'number' && isFinite(v) && v >= min && v <= max; }
function texto(v, max) { return typeof v === 'string' && v.length <= max; }
function idioma(v) { return typeof v === 'string' && /^[a-z]{2,3}$/.test(v); }
function identificador(v) { return typeof v === 'string' && /^[a-f0-9]{16}$/.test(v); }

/* ------------------------------------------------------------------ *
 * Funções para executar no editor do Apps Script
 * ------------------------------------------------------------------ */

/** Execute uma vez. Cria a pasta e a planilha; pode ser repetida sem perder dados. */
function configurar() {
  const propriedades = PropertiesService.getScriptProperties();
  let pasta = abrirPasta_(propriedades.getProperty('PASTA'));
  if (!pasta) {
    pasta = DriveApp.createFolder(PASTA_PRINCIPAL);
    propriedades.setProperty('PASTA', pasta.getId());
  }
  let artigos = abrirPasta_(propriedades.getProperty('ARTIGOS'));
  if (!artigos) {
    artigos = pasta.createFolder(PASTA_ARTIGOS);
    propriedades.setProperty('ARTIGOS', artigos.getId());
  }
  if (!propriedades.getProperty('PLANILHA')) {
    const planilha = SpreadsheetApp.create(NOME_PLANILHA);
    propriedades.setProperty('PLANILHA', planilha.getId());
    DriveApp.getFileById(planilha.getId()).moveTo(pasta);
    const exemplos = {};
    ROTULOS_DE_EXEMPLO.forEach((f, i) => {
      const id = novoId_();
      exemplos['f:' + id] = { ...filtro_({ name: f.name, options: f.options.map(name => ({ name })) }), id, order: Date.now() + i };
    });
    gravarAcervo_({}, exemplos);
  }
  Object.keys(ABAS).forEach(nome => aba_(nome));
  console.log('Pronto. Coloque as pastas das leituras em: ' + artigos.getUrl());
}

/**
 * Traz grupos, progresso e anotações da versão do Mac. Antes, envie o arquivo
 * biblioteca/dados/estado.json para a pasta "Margem" no Drive. Dados mais
 * recentes que já estejam na planilha são mantidos.
 */
function importarEstado() {
  const pasta = DriveApp.getFolderById(propriedade_('PASTA'));
  const arquivo = arquivoMaisNovo_(pasta, 'estado.json');
  if (!arquivo) throw new Error('Envie o arquivo estado.json para a pasta "' + PASTA_PRINCIPAL + '" no Drive.');
  const estado = JSON.parse(arquivo.getBlob().getDataAsString('UTF-8'));
  comTrava_(() => {
    const grupos = lerAba_('grupos');
    const novos = {};
    (estado.groups || []).forEach((grupo, ordem) => {
      if (!grupos['g:' + grupo.id]) novos['g:' + grupo.id] = { id: grupo.id, name: grupo.name, color: grupo.color, order: ordem };
    });
    gravarAba_('grupos', novos, v => v.name);
    const mudancas = Object.keys(estado.articles || {}).filter(identificador).map(id => {
      const origem = estado.articles[id];
      const quando = Date.parse(origem.lastReadAt) || 1;
      const campos = {};
      Object.keys(CAMPOS).forEach(nome => { if (nome in origem) campos[nome] = { value: origem[nome], at: quando }; });
      return {
        id, fields: campos,
        notes: origem.notes ? { value: origem.notes, at: quando, base: '' } : undefined,
        annotations: { upsert: origem.annotations || [], remove: [] },
      };
    });
    const preferencias = {};
    Object.keys(estado.settings || {}).forEach(nome => { preferencias[nome] = { value: estado.settings[nome], at: 1 }; });
    aplicarMudancas_(mudancas, preferencias);
  });
  console.log('Estado importado: ' + Object.keys(estado.articles || {}).length + ' leitura(s).');
}

/** Se perder um aparelho, execute para desconectar todos. */
function revogarSessoes() {
  const propriedades = PropertiesService.getScriptProperties();
  Object.keys(propriedades.getProperties()).filter(chave => chave.indexOf('sessao:') === 0)
    .forEach(chave => propriedades.deleteProperty(chave));
  console.log('Todos os aparelhos foram desconectados.');
}

/* ------------------------------------------------------------------ *
 * Entrada e sessão
 * ------------------------------------------------------------------ */

/** Página da implantação ENTRADA. */
function doGet() {
  const visitante = Session.getActiveUser().getEmail();
  const dono = Session.getEffectiveUser().getEmail();
  // Na implantação DADOS, ou para qualquer outra conta, o e-mail vem vazio ou diferente.
  if (!visitante || !dono || visitante.toLowerCase() !== dono.toLowerCase()) {
    return pagina_('<h1>Acesso restrito</h1><p>Esta biblioteca é pessoal. Entre com a conta Google da pessoa dona da biblioteca.</p>');
  }
  const codigo = novoCodigo_();
  CacheService.getScriptCache().put('codigo:' + resumo_(codigo), '1', SEGUNDOS_DO_CODIGO);
  return pagina_(
    '<h1>Entrar na Margem</h1><p>Você está usando <strong>' + escapar_(visitante) + '</strong>.</p>' +
    '<p><a class="botao" target="_top" href="' + escapar_(SITE + '#entrar=' + codigo) + '">Abrir minha biblioteca</a></p>' +
    '<p class="menor">Instalou a Margem na tela inicial ou quer entrar em outro navegador? Digite este código lá:</p>' +
    '<p class="codigo">' + codigo.slice(0, 5) + '-' + codigo.slice(5) + '</p>' +
    '<p class="menor">O código vale por 5 minutos e só pode ser usado uma vez.</p>');
}

function pagina_(corpo) {
  return HtmlService.createHtmlOutput(
    '<!doctype html><html lang="pt-BR"><head><style>' +
    'body{font:17px/1.6 Georgia,serif;color:#24332b;background:#f4f5f0;margin:0;padding:12vh 24px;text-align:center}' +
    'h1{font-weight:500}.botao{display:inline-block;background:#2e624b;color:#fff;padding:13px 24px;border-radius:7px;text-decoration:none}' +
    '.menor{font-size:14px;color:#5d6a62;max-width:420px;margin:22px auto 0}.codigo{font:600 27px/1.4 monospace;letter-spacing:.08em}' +
    '</style></head><body>' + corpo + '</body></html>')
    .setTitle('Margem').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Todas as chamadas do site chegam aqui. */
function doPost(evento) {
  try {
    let pedido;
    try { pedido = JSON.parse(evento.postData.contents); } catch (_) { throw new Falha('pedido', 'Pedido inválido.'); }
    if (!pedido || typeof pedido !== 'object') throw new Falha('pedido', 'Pedido inválido.');
    if (pedido.action === 'login') return resposta_({ ok: true, data: criarSessao_(pedido) });
    // Nenhuma outra ação roda antes desta conferência.
    const chave = conferirSessao_(pedido.session);
    if (pedido.action === 'logout') {
      PropertiesService.getScriptProperties().deleteProperty(chave);
      return resposta_({ ok: true, data: {} });
    }
    if (!Object.prototype.hasOwnProperty.call(ACOES, pedido.action)) throw new Falha('pedido', 'Ação desconhecida.');
    return resposta_({ ok: true, data: ACOES[pedido.action](pedido) });
  } catch (erro) {
    if (erro instanceof Falha) return resposta_({ ok: false, code: erro.codigo, error: erro.message, ...erro.extra });
    console.error(erro && erro.stack || erro);
    return resposta_({ ok: false, code: 'interno', error: 'O Google não concluiu a operação. Tente novamente.' });
  }
}

function resposta_(dados) {
  return ContentService.createTextOutput(JSON.stringify(dados)).setMimeType(ContentService.MimeType.JSON);
}

function criarSessao_(pedido) {
  const codigo = String(pedido.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (codigo.length !== 10) throw new Falha('codigo', 'O código tem 10 letras e números.');
  return comTrava_(() => {
    const cache = CacheService.getScriptCache();
    const chaveDoCodigo = 'codigo:' + resumo_(codigo);
    if (!cache.get(chaveDoCodigo)) throw new Falha('codigo', 'Este código expirou ou já foi usado. Peça outro em “Entrar com o Google”.');
    cache.remove(chaveDoCodigo);
    const propriedades = PropertiesService.getScriptProperties();
    const agora = Date.now();
    const sessoes = Object.entries(propriedades.getProperties())
      .filter(([chave]) => chave.indexOf('sessao:') === 0)
      .map(([chave, valor]) => ({ chave, expira: Number(valor) || 0 }))
      .sort((a, b) => b.expira - a.expira);
    sessoes.filter((sessao, i) => sessao.expira <= agora || i >= MAXIMO_DE_SESSOES - 1)
      .forEach(sessao => propriedades.deleteProperty(sessao.chave));
    const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    const expira = agora + DIAS_DE_SESSAO * 86400000;
    // Só o resumo do token é guardado: ler as propriedades não permite entrar.
    propriedades.setProperty('sessao:' + resumo_(token), String(expira));
    return { session: token, expiresAt: expira };
  });
}

function conferirSessao_(token) {
  if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) {
    const chave = 'sessao:' + resumo_(token);
    if (Number(PropertiesService.getScriptProperties().getProperty(chave)) > Date.now()) return chave;
  }
  throw new Falha('sessao', 'Entre novamente para acessar sua biblioteca.');
}

function novoCodigo_() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return bytes_(Utilities.getUuid() + Utilities.getUuid()).slice(0, 10).map(b => letras[b % 32]).join('');
}

/* ------------------------------------------------------------------ *
 * Ações disponíveis para uma sessão válida
 * ------------------------------------------------------------------ */

const ACOES = {
  /** Lista de leituras e todo o estado. force: procura arquivos novos no Drive. */
  library(pedido) {
    const { entradas, avisos } = catalogo_(pedido.force === true);
    // A lista de referências só segue quando mudou desde a última que o aparelho recebeu.
    const version = versaoDoAcervo_();
    // Um aparelho com a versão anterior do site só conhece leituras que têm o texto.
    const visiveis = pedido.client >= 2 ? entradas : entradas.filter(e => e.files.translation);
    return {
      articles: visiveis.map(publicar_), owner: Session.getEffectiveUser().getEmail(), state: estado_(), warnings: avisos,
      version, lists: pedido.known === version ? null : acervo_(),
    };
  },

  /** Recebe o que foi lido e anotado no aparelho. */
  sync(pedido) {
    const mudancas = Array.isArray(pedido.changes) ? pedido.changes : [];
    if (mudancas.length > 500) throw new Falha('pedido', 'Muitas alterações em um só envio.');
    comTrava_(() => { aplicarMudancas_(mudancas, pedido.settings || {}); aplicarCriacoes_(pedido.items || {}); });
    return { state: estado_() };
  },

  /** Texto do artigo e seus documentos. Com language, só o texto naquele idioma. */
  article(pedido) {
    const entrada = entrada_(pedido.id);
    if (pedido.language !== undefined) {
      const versao = (entrada.texts || []).find(t => t.language === pedido.language);
      if (!versao) throw new Falha('ausente', 'Esta leitura não tem mais o texto neste idioma. Toque em “Sincronizar”.');
      const outro = DriveApp.getFileById(versao.id);
      return { html: ler_(outro), modified: outro.getLastUpdated().getTime(), glossary: [], documents: {} };
    }
    if (!entrada.files.translation) throw new Falha('ausente', 'Esta leitura ainda não tem o texto em HTML.');
    const pasta = DriveApp.getFolderById(entrada.folderId);
    const glossario = entrada.manifest.isTranslation === false ? null : arquivoMaisNovo_(pasta, 'glossario-legado.json');
    let pares = [];
    try { if (glossario) pares = JSON.parse(ler_(glossario)); } catch (_) { /* Um glossário inválido não impede a leitura. */ }
    const arquivo = DriveApp.getFileById(entrada.files.translation.id);
    return {
      html: ler_(arquivo), modified: arquivo.getLastUpdated().getTime(), glossary: pares,
      documents: { 'fichamento': documento_(entrada, 'fichamento'), 'conteudo-llm': documento_(entrada, 'conteudo-llm') },
    };
  },

  /** Imagens citadas pelo artigo. O site repete o pedido para as que faltarem. */
  assets(pedido) {
    const entrada = entrada_(pedido.id);
    const caminhos = Array.isArray(pedido.paths) ? pedido.paths.slice(0, 300) : [];
    const arquivos = [];
    let total = 0;
    for (const caminho of caminhos) {
      const arquivo = recurso_(entrada, caminho);
      if (!arquivo) { arquivos.push({ path: caminho, missing: true }); continue; }
      const tamanho = arquivo.getSize();
      if (arquivos.length && total + tamanho > MAXIMO_LOTE_DE_IMAGENS) break;
      total += tamanho;
      const imagem = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(caminho);
      const conteudo = imagem ? arquivo.getBlob() : null;
      arquivos.push({
        path: caminho, url: arquivo.getUrl(),
        type: conteudo ? conteudo.getContentType() : null,
        data: conteudo ? Utilities.base64Encode(conteudo.getBytes()) : null,
      });
    }
    return { files: arquivos };
  },

  /** Uma parte do PDF. O site pede as seguintes até chegar ao tamanho total. */
  pdf(pedido) {
    const entrada = entrada_(pedido.id);
    if (!entrada.files.original) throw new Falha('ausente', 'Esta leitura ainda não tem PDF.');
    return parteDoArquivo_(entrada.files.original.id, pedido.start);
  },

  /** Uma parte de um material de apoio, do mesmo jeito que o PDF. */
  supportFile(pedido) { return parteDoArquivo_(extra_(entrada_(pedido.id), pedido.file, ['support']).id, pedido.start); },

  /** Leva para a lixeira do Drive um texto em outro idioma ou um material de apoio. O texto principal e o PDF só são trocados. */
  removeFile(pedido) {
    return comTrava_(() => {
      const entrada = entrada_(pedido.id);
      DriveApp.getFileById(extra_(entrada, pedido.file, ['texts', 'support']).id).setTrashed(true);
      return publicar_(relerPasta_(entrada.id));
    });
  },

  /** Diz em que idioma está o texto principal. */
  setLanguage(pedido) {
    if (!idioma(pedido.language)) throw new Falha('pedido', 'Idioma inválido.');
    return comTrava_(() => {
      const entrada = entrada_(pedido.id);
      if ((entrada.texts || []).some(t => t.language === pedido.language)) throw new Falha('pedido', 'Esta leitura já tem outro texto neste idioma.');
      gravarIdioma_(entrada, pedido.language);
      return publicar_(relerPasta_(entrada.id));
    });
  },

  /** Cria no Drive a pasta de uma ficha que ainda não tem arquivos. */
  createFolder(pedido) { return comTrava_(() => { const entrada = garantirPasta_(pedido.id); return { id: entrada.id, folderUrl: publicar_(entrada).folderUrl }; }); },

  /**
   * Guarda um arquivo na pasta da leitura, criando a pasta se for preciso. O
   * arquivo que já existia com o mesmo papel vai para a lixeira do Drive. Um texto
   * em idioma diferente do principal fica ao lado dele, em vez de trocá-lo.
   */
  uploadFile(pedido) {
    const papel = String(pedido.role), imagem = papel === 'image', apoio = papel === 'support', lingua = papel === 'translation' ? pedido.language : undefined;
    if (!imagem && !apoio && !Object.prototype.hasOwnProperty.call(ARQUIVOS, papel)) throw new Falha('pedido', 'Este tipo de arquivo não é aceito.');
    if (!texto(pedido.data, Math.ceil(MAXIMO_ENVIO / 3) * 4 + 4) || !pedido.data) throw new Falha('grande', 'O arquivo está vazio ou passa de 20 MB. Coloque-o direto na pasta do Drive.');
    if (lingua !== undefined && !idioma(lingua)) throw new Falha('pedido', 'Idioma inválido.');
    if (apoio && (!texto(pedido.path, 200) || !pedido.path.trim() || /^\.|[\\\/\x00-\x1f]/.test(pedido.path))) throw new Falha('pedido', 'O nome deste arquivo não é aceito. Mude o nome e envie de novo.');
    let bytes;
    try { bytes = Utilities.base64Decode(pedido.data); } catch (_) { throw new Falha('pedido', 'O arquivo chegou incompleto. Envie de novo.'); }
    if (bytes.length !== pedido.size) throw new Falha('pedido', 'O arquivo chegou incompleto. Envie de novo.');
    if (papel === 'original' && String.fromCharCode(...bytes.slice(0, 1024).map(b => (b + 256) % 256)).indexOf('%PDF-') < 0) throw new Falha('pedido', 'Este arquivo não é um PDF válido.');
    const partes = imagem ? String(pedido.path || '').split('/').filter(p => p !== '.' && p !== '') : [];
    if (imagem && (!partes.length || partes.length > 5 || !texto(pedido.path, 300) || partes.some(p => p === '..' || /[\\\x00-\x1f]/.test(p)) || !/\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(pedido.path))) throw new Falha('pedido', 'Esta imagem não é aceita.');
    const entrada = comTrava_(() => garantirPasta_(pedido.id));
    let pasta = DriveApp.getFolderById(entrada.folderId);
    partes.slice(0, -1).forEach(parte => {
      const existentes = pasta.getFoldersByName(parte);
      pasta = existentes.hasNext() ? existentes.next() : pasta.createFolder(parte);
    });
    if (apoio) {
      pasta = pastaDeApoio_(pasta) || pasta.createFolder(PASTA_APOIO);
      if ((entrada.support || []).length >= MAXIMO_DE_APOIO && !(entrada.support || []).some(a => a.name === pedido.path)) throw new Falha('pedido', 'Cada leitura aceita até ' + MAXIMO_DE_APOIO + ' materiais de apoio.');
    }
    const ladoALado = lingua && entrada.files.translation && lingua !== idiomaPrincipal_(entrada);
    const antigo = !imagem && !apoio && entrada.files[papel] ? DriveApp.getFileById(entrada.files[papel].id) : null;
    const nome = imagem ? partes[partes.length - 1] : apoio ? pedido.path : ladoALado ? 'texto-' + lingua + '.html' : antigo && papel === 'original' ? antigo.getName() : nomeDoArquivo_(entrada, papel);
    const tipo = imagem || apoio ? TIPOS[nome.split('.').pop().toLowerCase()] || 'application/octet-stream' : { original: 'application/pdf', payload: 'text/xml' }[papel] || 'text/html';
    const anteriores = [], lista = pasta.getFilesByName(nome);
    while (lista.hasNext()) anteriores.push(lista.next());
    pasta.createFile(Utilities.newBlob(bytes, tipo, nome));
    // Só depois de o novo estar guardado.
    anteriores.forEach(arquivo => arquivo.setTrashed(true));
    return comTrava_(() => {
      if (lingua && !ladoALado && lingua !== idiomaPrincipal_(entrada)) gravarIdioma_(entrada, lingua);
      return publicar_(relerPasta_(entrada.id));
    });
  },

  /** Título, autores e tamanho calculados pelo site a partir do HTML. */
  metadata(pedido) {
    const m = pedido.metadata || {};
    if (!texto(m.title, 1000) || !texto(m.subtitle, 2000) || !texto(m.authors, 5000) || !texto(m.excerpt, 400) || !numero(m.wordCount, 0, 1e8)) {
      throw new Falha('pedido', 'Dados do artigo inválidos.');
    }
    return comTrava_(() => {
      const entrada = entrada_(pedido.id);
      entrada.metadata = { title: m.title, subtitle: m.subtitle, authors: m.authors, excerpt: m.excerpt, wordCount: m.wordCount, modified: Number(pedido.modified) || 0 };
      gravarAba_('catalogo', { ['c:' + entrada.id]: entrada }, tituloDoCatalogo_);
      ligarTextos_([entrada]);
      return publicar_(entrada);
    });
  },

  document(pedido) { return documento_(entrada_(pedido.id), pedido.kind); },

  /**
   * Grava fichamento ou conteúdo para LLM. Se o arquivo mudou desde a versão
   * que o aparelho conhecia, devolve conflito; com copyOnConflict, guarda a
   * edição feita sem internet em um arquivo ao lado, sem sobrescrever nada.
   */
  saveDocument(pedido) {
    if (!texto(pedido.text, MAXIMO_DOCUMENTO + 20000) || !texto(pedido.version, 64)) throw new Falha('pedido', 'Documento inválido ou grande demais.');
    return comTrava_(() => {
      const entrada = entrada_(pedido.id);
      const atual = documento_(entrada, pedido.kind);
      if (atual.text === pedido.text) return atual;
      const pasta = DriveApp.getFolderById(entrada.folderId);
      const nome = nomeDoArquivo_(entrada, DOCUMENTOS[pedido.kind]);
      const tipo = pedido.kind === 'fichamento' ? 'text/html' : 'text/xml';
      if (atual.version !== pedido.version) {
        if (pedido.copyOnConflict !== true) throw new Falha('conflito', 'O documento foi alterado em outro lugar. Recarregue a versão salva antes de substituir.', { document: atual });
        const copia = nome.replace(/(\.[^.]+)$/, ' (cópia de ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH-mm-ss') + ')$1');
        pasta.createFile(copia, pedido.text, tipo);
        return { ...atual, copy: copia };
      }
      const arquivo = arquivoMaisNovo_(pasta, nome);
      if (arquivo) arquivo.setContent(pedido.text);
      else {
        pasta.createFile(nome, pedido.text, tipo);
        relerPasta_(entrada.id);
      }
      return documento_(entrada, pedido.kind);
    });
  },

  createGroup(pedido) {
    const dados = grupo_(pedido.group);
    return comTrava_(() => {
      const id = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
      const grupo = { ...dados, id, color: dados.color || '#6D7C62', order: Date.now() };
      gravarAba_('grupos', { ['g:' + id]: grupo }, v => v.name);
      return { group: publicarGrupo_(grupo), state: estado_() };
    });
  },

  updateGroup(pedido) {
    const dados = grupo_(pedido.group);
    return comTrava_(() => {
      const chave = 'g:' + pedido.id;
      const atual = lerAba_('grupos')[chave];
      if (!atual || atual.deleted) throw new Falha('ausente', 'Grupo não encontrado.');
      gravarAba_('grupos', { [chave]: { ...atual, ...dados } }, v => v.name);
      return { state: estado_() };
    });
  },

  deleteGroup(pedido) {
    return comTrava_(() => {
      const chave = 'g:' + pedido.id;
      const atual = lerAba_('grupos')[chave];
      if (!atual || atual.deleted) throw new Falha('ausente', 'Grupo não encontrado.');
      gravarAba_('grupos', { [chave]: { ...atual, deleted: true } }, v => v.name + ' (excluído)');
      return { state: estado_() };
    });
  },

  /** Cria uma ficha ou altera a existente. articleId liga a ficha a um texto da pasta. */
  saveReference(pedido) {
    const dados = referencia_(pedido.reference);
    return comTrava_(() => {
      const referencias = lerAba_('referencias');
      const id = pedido.id === undefined ? novoId_() : pedido.id;
      const atual = referencias['r:' + id];
      if (pedido.id !== undefined && (!atual || atual.deleted)) throw new Falha('ausente', 'Esta ficha não existe mais.');
      if (atual && pedido.updatedAt !== atual.updatedAt) throw new Falha('conflito', 'Esta ficha mudou em outro aparelho. Feche e abra de novo para ver a versão atual.');
      const antes = atual ? atual.articleId || null : null;
      // A pasta criada pelo site nasce com o identificador da ficha e continua dela.
      const depois = antes && antes === id ? antes : dados.articleId || null;
      if (depois && depois !== antes) {
        entrada_(depois);
        if (Object.values(referencias).some(r => !r.deleted && r.id !== id && r.articleId === depois)) throw new Falha('pedido', 'Este texto já está ligado a outra ficha.');
      }
      const agora = new Date().toISOString();
      const nova = { ...dados, code: pedido.reference.code === undefined && atual ? atual.code : dados.code, id, articleId: depois, addedAt: atual ? atual.addedAt : agora, updatedAt: agora, unlinked: atual ? atual.unlinked || [] : [] };
      if (antes !== depois) {
        if (antes) { nova.unlinked = [...nova.unlinked, antes].slice(-20); copiarLugar_(antes, id); }
        if (depois) moverLeituras_([[id, depois]]);
      }
      return { reference: nova, ...gravarAcervo_({ ['r:' + id]: nova }, {}), state: estado_() };
    });
  },

  /** Exclui a ficha. Com files: true, a pasta também vai para a lixeira do Drive; sem isso, ela continua na lista. */
  deleteReference(pedido) {
    return comTrava_(() => {
      const chave = 'r:' + pedido.id, atual = lerAba_('referencias')[chave];
      if (!atual || atual.deleted) throw new Falha('ausente', 'Esta ficha não existe mais.');
      const entrada = atual.articleId ? lerAba_('catalogo')['c:' + atual.articleId] : null;
      if (entrada && entrada.present && (pedido.files === true || !(entrada.files.translation || entrada.files.original))) {
        const pasta = abrirPasta_(entrada.folderId);
        if (pasta) pasta.setTrashed(true);
        gravarAba_('catalogo', { ['c:' + entrada.id]: { ...entrada, present: false } }, tituloDoCatalogo_);
      }
      return { removed: atual.id, ...gravarAcervo_({ [chave]: { ...atual, articleId: null, deleted: true } }, {}), state: estado_() };
    });
  },

  saveFilter(pedido) {
    const dados = filtro_(pedido.filter);
    return comTrava_(() => {
      const id = pedido.id === undefined ? novoId_() : pedido.id;
      const atual = lerAba_('filtros')['f:' + id];
      if (pedido.id !== undefined && (!atual || atual.deleted)) throw new Falha('ausente', 'Este grupo de rótulos não existe mais.');
      const novo = { ...dados, id, order: atual ? atual.order : Date.now() };
      return { filter: novo, ...gravarAcervo_({}, { ['f:' + id]: novo }) };
    });
  },

  deleteFilter(pedido) {
    return comTrava_(() => {
      const chave = 'f:' + pedido.id, atual = lerAba_('filtros')[chave];
      if (!atual || atual.deleted) throw new Falha('ausente', 'Este grupo de rótulos não existe mais.');
      return { removedFilter: atual.id, ...gravarAcervo_({}, { [chave]: { ...atual, deleted: true } }) };
    });
  },

  /**
   * Recebe uma lista pronta de referências, filtros e grupos. Pode ser repetida:
   * o que já existe na planilha, mesmo editado ou excluído, não é alterado.
   */
  importList(pedido) {
    const lista = pedido.list || {};
    if (lista.format !== 'margem-lista' || lista.version !== 1) throw new Falha('pedido', 'Este arquivo não é uma lista da Margem.');
    const conjunto = (valor, maximo) => {
      if (!Array.isArray(valor) || valor.length > maximo || !valor.every(item => item && identificador(item.id))) throw new Falha('pedido', 'A lista está incompleta ou é grande demais.');
      if (new Set(valor.map(item => item.id)).size !== valor.length) throw new Falha('pedido', 'A lista tem identificadores repetidos.');
      return valor;
    };
    const filtros = conjunto(lista.filters || [], 50).map(f => ({ ...filtro_(f), id: f.id }));
    const grupos = conjunto(lista.groups || [], 500).map(g => ({ ...grupo_(g), id: g.id }));
    const referencias = conjunto(lista.references || [], 3000).map(r => ({
      dados: { ...referencia_(r), id: r.id }, groups: CAMPOS.groups(r.groups || []) ? r.groups || [] : [],
    }));
    return comTrava_(() => {
      const existentes = lerAba_('referencias'), filtrosAtuais = lerAba_('filtros'), gruposAtuais = lerAba_('grupos');
      const catalogo = lerAba_('catalogo'), leituras = lerAba_('leituras');
      const agora = new Date().toISOString(), inicio = Date.now();
      const novosFiltros = {}, novosGrupos = {}, novas = {}, novasLeituras = {};
      filtros.forEach((f, i) => { if (!filtrosAtuais['f:' + f.id]) novosFiltros['f:' + f.id] = { ...f, order: inicio + i }; });
      grupos.forEach((g, i) => { if (!gruposAtuais['g:' + g.id]) novosGrupos['g:' + g.id] = { ...g, color: g.color || '#6D7C62', order: inicio + i }; });
      const ocupados = {};
      Object.values(existentes).forEach(r => { if (!r.deleted && r.articleId) ocupados[r.articleId] = true; });
      referencias.forEach(({ dados, groups }) => {
        if (existentes['r:' + dados.id]) return;
        const texto = dados.articleId && catalogo['c:' + dados.articleId] && !ocupados[dados.articleId] ? dados.articleId : null;
        if (texto) ocupados[texto] = true;
        novas['r:' + dados.id] = { ...dados, articleId: texto, addedAt: agora, updatedAt: agora, unlinked: [] };
        if (!groups.length) return;
        const chave = 'a:' + (texto || dados.id), leitura = leituras[chave] || { fields: {}, notes: null };
        const atuais = leitura.fields.groups ? leitura.fields.groups.value : [];
        novasLeituras[chave] = { ...leitura, fields: { ...leitura.fields, groups: { value: [...new Set([...atuais, ...groups])], at: texto ? inicio : 1 } } };
      });
      // As fichas ficam por último: se algo falhar antes, repetir a importação completa o que faltou.
      gravarAba_('grupos', novosGrupos, v => v.name);
      gravarAba_('leituras', novasLeituras, (v, chave) => { const r = novas['r:' + chave.slice(2)]; return r ? r.title : chave.slice(2); });
      gravarAcervo_(novas, novosFiltros);
      ligarTextos_(Object.values(catalogo).filter(e => e.present));
      return { references: Object.keys(novas).length, filters: Object.keys(novosFiltros).length, groups: Object.keys(novosGrupos).length, repeated: referencias.length - Object.keys(novas).length };
    });
  },
};

function grupo_(dados) {
  const nome = dados && typeof dados.name === 'string' ? dados.name.trim() : '';
  if (!nome || nome.length > 80) throw new Falha('pedido', 'O nome do grupo deve ter entre 1 e 80 caracteres.');
  if (dados.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(dados.color)) throw new Falha('pedido', 'A cor deve usar o formato #RRGGBB.');
  const grupo = { name: nome };
  if (dados.color !== undefined) grupo.color = dados.color;
  // Um roteiro é um grupo com pergunta, objetivo ou ordem de leitura.
  ['question', 'goal'].forEach(campo => {
    if (dados[campo] === undefined) return;
    if (!texto(dados[campo], 1000)) throw new Falha('pedido', 'A pergunta e o objetivo devem ter até 1.000 caracteres.');
    grupo[campo] = dados[campo].trim();
  });
  if (dados.ordered !== undefined) grupo.ordered = dados.ordered === true;
  if (dados.sequence !== undefined) {
    if (!Array.isArray(dados.sequence) || dados.sequence.length > 3000 || !dados.sequence.every(identificador)) throw new Falha('pedido', 'Ordem de leitura inválida.');
    grupo.sequence = dados.sequence;
  }
  return grupo;
}

function publicarGrupo_(g) {
  return { id: g.id, name: g.name, color: g.color, question: g.question || '', goal: g.goal || '', ordered: g.ordered === true, sequence: g.sequence || [] };
}

/* ------------------------------------------------------------------ *
 * Referências e filtros próprios
 * ------------------------------------------------------------------ */

function novoId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }

/** Dados de uma ficha. "code" só vem de listas importadas: ajuda a busca e a ligação com a pasta. */
function referencia_(r) {
  const limites = { title: 1000, code: 40, authors: 5000, source: 2000, url: 2000, doi: 300, note: 40000 };
  const nova = {};
  Object.keys(limites).forEach(campo => {
    const valor = r && r[campo] !== undefined ? r[campo] : '';
    if (!texto(valor, limites[campo])) throw new Falha('pedido', 'Um dos campos da ficha é inválido ou longo demais.');
    nova[campo] = valor.trim();
  });
  if (!nova.title) throw new Falha('pedido', 'A ficha precisa de um título.');
  if (nova.url && !/^https?:\/\/\S+$/i.test(nova.url)) throw new Falha('pedido', 'O link deve começar com http:// ou https://.');
  nova.doi = nova.doi.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '');
  const tags = r.tags || {};
  if (typeof tags !== 'object' || Array.isArray(tags) || !Object.keys(tags).every(id => identificador(id) && Array.isArray(tags[id]) && tags[id].length <= 200 && tags[id].every(identificador))) {
    throw new Falha('pedido', 'Os rótulos da ficha são inválidos.');
  }
  nova.tags = {};
  Object.keys(tags).forEach(id => { if (tags[id].length) nova.tags[id] = tags[id]; });
  if (r.articleId) {
    if (!identificador(r.articleId)) throw new Falha('pedido', 'Texto inválido.');
    nova.articleId = r.articleId;
  }
  return nova;
}

function filtro_(f) {
  const nome = f && texto(f.name, 80) ? f.name.trim() : '';
  if (!nome) throw new Falha('pedido', 'O título deve ter entre 1 e 80 caracteres.');
  if (!Array.isArray(f.options) || f.options.length > 200) throw new Falha('pedido', 'Cada título aceita até 200 rótulos.');
  const options = f.options.map(opcao => {
    const rotulo = opcao && texto(opcao.name, 120) ? opcao.name.trim() : '';
    if (!rotulo || (opcao.id !== undefined && !identificador(opcao.id))) throw new Falha('pedido', 'Cada rótulo precisa de um nome com até 120 caracteres.');
    return { id: opcao.id || novoId_(), name: rotulo };
  });
  if (new Set(options.map(o => o.id)).size !== options.length) throw new Falha('pedido', 'Há rótulos repetidos.');
  return { name: nome, options };
}

function versaoDoAcervo_() { return Number(PropertiesService.getScriptProperties().getProperty('ACERVO')) || 0; }

function acervo_() {
  return {
    references: Object.values(lerAba_('referencias')).filter(r => !r.deleted),
    filters: Object.values(lerAba_('filtros')).filter(f => !f.deleted).sort((a, b) => a.order - b.order),
  };
}

/** Grava fichas e filtros e muda a versão que os aparelhos conhecem. */
function gravarAcervo_(referencias, filtros) {
  const previous = versaoDoAcervo_();
  gravarAba_('referencias', referencias, r => (r.code ? r.code + ' · ' : '') + r.title + (r.deleted ? ' (excluída)' : ''));
  gravarAba_('filtros', filtros, f => f.name + (f.deleted ? ' (excluído)' : ''));
  PropertiesService.getScriptProperties().setProperty('ACERVO', String(previous + 1));
  return { previous, version: previous + 1 };
}

function simples_(valor) {
  return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Liga textos novos da pasta às fichas que já existem: pelo código no começo do
 * nome da pasta (como "R60 relatório"), por "reference" ou "doi" em article.json
 * ou pelo mesmo título, no texto ou no nome da pasta. Na dúvida, não liga; a pessoa pode ligar pela ficha.
 */
function ligarTextos_(entradas) {
  const fichas = Object.values(lerAba_('referencias')).filter(r => !r.deleted);
  const usados = fichas.map(r => r.articleId);
  const mudancas = {}, pares = [];
  entradas.filter(e => usados.indexOf(e.id) < 0).forEach(entrada => {
    const livres = fichas.filter(r => !r.articleId && (r.unlinked || []).indexOf(entrada.id) < 0);
    const pasta = simples_(entrada.folder), m = entrada.manifest;
    const titulos = [m.title, m.originalTitle, entrada.metadata && entrada.metadata.title, entrada.folder].map(simples_).filter(t => t.length > 11);
    const regras = [
      r => r.id === entrada.id,
      r => /\d/.test(r.code) && (simples_(m.reference) === simples_(r.code) || (pasta + ' ').indexOf(simples_(r.code) + ' ') === 0),
      r => r.doi && simples_(m.doi) === simples_(r.doi),
      r => titulos.indexOf(simples_(r.title)) >= 0,
    ];
    for (const regra of regras) {
      const achadas = livres.filter(regra);
      if (achadas.length > 1) return;
      if (!achadas.length) continue;
      const ficha = achadas[0];
      ficha.articleId = entrada.id;
      ficha.updatedAt = new Date().toISOString();
      mudancas['r:' + ficha.id] = ficha;
      pares.push([ficha.id, entrada.id]);
      return;
    }
  });
  if (!pares.length) return;
  moverLeituras_(pares);
  gravarAcervo_(mudancas, {});
}

/** O que foi marcado só na ficha passa para o texto; em cada campo vale o mais recente. */
function moverLeituras_(pares) {
  const leituras = lerAba_('leituras'), mudancas = {};
  pares.forEach(([de, para]) => {
    const origem = leituras['a:' + de];
    if (!origem) return;
    const destino = leituras['a:' + para] || { fields: {}, notes: null };
    const campos = { ...destino.fields };
    Object.keys(origem.fields).forEach(nome => { if (!campos[nome] || campos[nome].at < origem.fields[nome].at) campos[nome] = origem.fields[nome]; });
    const grupos = [destino, origem].map(l => l.fields.groups ? l.fields.groups.value : []);
    if (grupos[0].length || grupos[1].length) campos.groups = { value: [...new Set([...grupos[0], ...grupos[1]])], at: Date.now() };
    let notas = destino.notes || origem.notes;
    if (destino.notes && origem.notes && origem.notes.value.trim() && destino.notes.value.indexOf(origem.notes.value) < 0) {
      notas = { value: (destino.notes.value.trim() ? destino.notes.value + '\n\n' : '') + origem.notes.value, at: Date.now() };
    }
    mudancas['a:' + para] = leituras['a:' + para] = { fields: campos, notes: notas };
    mudancas['a:' + de] = leituras['a:' + de] = { fields: {}, notes: null };
  });
  gravarAba_('leituras', mudancas, (v, chave) => chave.slice(2));
}

/** Ao desligar um texto, a ficha mantém grupos, situação e favorito. */
function copiarLugar_(de, para) {
  const origem = lerAba_('leituras')['a:' + de];
  if (!origem) return;
  const campos = {};
  ['groups', 'status', 'favorite'].forEach(nome => { if (origem.fields[nome]) campos[nome] = { value: origem.fields[nome].value, at: Date.now() }; });
  gravarAba_('leituras', { ['a:' + para]: { fields: campos, notes: null } }, (v, chave) => chave.slice(2));
}

/* ------------------------------------------------------------------ *
 * Artigos no Drive
 * ------------------------------------------------------------------ */

function catalogo_(forcar) {
  const propriedades = PropertiesService.getScriptProperties();
  const guardado = lerAba_('catalogo');
  const idade = Date.now() - (Number(propriedades.getProperty('CATALOGO_EM')) || 0);
  if (!forcar && propriedades.getProperty('FORMATO') === FORMATO_DO_CATALOGO && idade < HORAS_DO_CATALOGO * 3600000 && !pastasMudaram_(propriedades)) {
    return { entradas: Object.values(guardado).filter(e => e.present), avisos: JSON.parse(propriedades.getProperty('AVISOS') || '[]') };
  }
  return comTrava_(() => {
    const anteriores = lerAba_('catalogo');
    const porPasta = {};
    Object.values(anteriores).forEach(entrada => { porPasta[entrada.folderId] = entrada; });
    const entradas = {}, avisos = [], vistas = [], comFicha = textosComFicha_();
    const pastas = pastasDeArtigos_(), apoios = pastasDeApoio_();
    while (pastas.hasNext()) {
      const pasta = pastas.next();
      vistas.push(pasta.getId());
      try {
        const entrada = lerPasta_(pasta, porPasta[pasta.getId()], comFicha, apoios[pasta.getId()]);
        if (entradas['c:' + entrada.id]) throw new Falha('artigo', 'identificador repetido em outra pasta.');
        entradas['c:' + entrada.id] = entrada;
      } catch (erro) {
        avisos.push('Não foi possível carregar “' + pasta.getName() + '”: ' + (erro instanceof Falha ? erro.message : 'confira os arquivos da pasta.'));
      }
    }
    const mudancas = {};
    Object.keys(entradas).forEach(chave => { if (JSON.stringify(entradas[chave]) !== JSON.stringify(anteriores[chave])) mudancas[chave] = entradas[chave]; });
    Object.keys(anteriores).forEach(chave => { if (!entradas[chave] && anteriores[chave].present) mudancas[chave] = { ...anteriores[chave], present: false }; });
    gravarAba_('catalogo', mudancas, tituloDoCatalogo_);
    ligarTextos_(Object.values(entradas));
    propriedades.setProperty('PASTAS', resumoDasPastas_(vistas));
    propriedades.setProperty('FORMATO', FORMATO_DO_CATALOGO);
    propriedades.setProperty('CATALOGO_EM', String(Date.now()));
    propriedades.setProperty('AVISOS', JSON.stringify(avisos.slice(0, 20)));
    return { entradas: Object.values(entradas), avisos };
  });
}

function resumoDasPastas_(ids) { return resumo_(ids.slice().sort().join()); }

/** Conferência rápida, sem abrir as pastas, para notar uma leitura nova ou retirada. */
function pastasMudaram_(propriedades) {
  const ids = [], pastas = pastasDeArtigos_();
  while (pastas.hasNext()) ids.push(pastas.next().getId());
  return propriedades.getProperty('PASTAS') !== resumoDasPastas_(ids);
}

function pastasDeArtigos_() { return DriveApp.getFolderById(propriedade_('ARTIGOS')).searchFolders('trashed = false'); }

function textosComFicha_() {
  const ids = {};
  Object.values(lerAba_('referencias')).forEach(r => { if (!r.deleted && r.articleId) ids[r.articleId] = true; });
  return ids;
}

/** Pasta da leitura. Para uma ficha sem arquivos, cria a pasta e liga as duas. */
function garantirPasta_(id) {
  if (!identificador(id)) throw new Falha('pedido', 'Leitura inválida.');
  const existente = lerAba_('catalogo')['c:' + id];
  if (existente && existente.present && abrirPasta_(existente.folderId)) return existente;
  const ficha = Object.values(lerAba_('referencias')).find(r => !r.deleted && (r.id === id || r.articleId === id));
  if (!ficha) throw new Falha('ausente', 'Esta leitura não existe mais. Toque em “Sincronizar”.');
  if (ficha.articleId && ficha.articleId !== id) return garantirPasta_(ficha.articleId);
  const nome = ficha.title.replace(/[\\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).trim() || 'Leitura';
  const pasta = DriveApp.getFolderById(propriedade_('ARTIGOS')).createFolder(nome);
  // O identificador fica na pasta: ela pode ser renomeada sem perder a ficha.
  pasta.createFile('article.json', JSON.stringify({ id, title: ficha.title }, null, 2), 'application/json');
  if (ficha.articleId !== id) gravarAcervo_({ ['r:' + ficha.id]: { ...ficha, articleId: id, updatedAt: new Date().toISOString() } }, {});
  const entrada = lerPasta_(pasta, null, { [id]: true });
  gravarAba_('catalogo', { ['c:' + id]: entrada }, tituloDoCatalogo_);
  return entrada;
}

/** Atualiza o catálogo depois de uma mudança feita pelo próprio site. */
function relerPasta_(id) {
  const atual = entrada_(id);
  const pasta = DriveApp.getFolderById(atual.folderId);
  const nova = lerPasta_(pasta, atual, { [id]: true }, pastaDeApoio_(pasta));
  gravarAba_('catalogo', { ['c:' + id]: nova }, tituloDoCatalogo_);
  return nova;
}

/** As pastas "apoio" de todas as leituras, em uma só consulta ao Drive: { idDaLeitura: pasta }. */
function pastasDeApoio_() {
  const achadas = {}, lista = DriveApp.getFoldersByName(PASTA_APOIO);
  while (lista.hasNext()) {
    const pasta = lista.next();
    if (pasta.isTrashed()) continue;
    const donas = pasta.getParents();
    if (donas.hasNext()) achadas[donas.next().getId()] = pasta;
  }
  return achadas;
}
function pastaDeApoio_(pasta) {
  const lista = pasta.getFoldersByName(PASTA_APOIO);
  while (lista.hasNext()) { const achada = lista.next(); if (!achada.isTrashed()) return achada; }
  return null;
}

function lerApoio_(pasta) {
  const porNome = {};
  const lista = pasta ? pasta.searchFiles('trashed = false') : { hasNext: () => false };
  while (lista.hasNext()) {
    const arquivo = lista.next(), nome = arquivo.getName(), quando = arquivo.getLastUpdated().getTime();
    if (nome.charAt(0) === '.' || (porNome[nome] && porNome[nome].modified >= quando)) continue;
    porNome[nome] = { id: arquivo.getId(), name: nome, modified: quando, url: arquivo.getUrl(), size: arquivo.getSize() };
  }
  return Object.values(porNome).sort((a, b) => a.name < b.name ? -1 : 1).slice(0, MAXIMO_DE_APOIO);
}

function lerPasta_(pasta, anterior, comFicha, apoio) {
  const arquivos = {};
  const lista = pasta.searchFiles('trashed = false');
  while (lista.hasNext()) {
    const arquivo = lista.next();
    const nome = arquivo.getName(), quando = arquivo.getLastUpdated().getTime();
    // O Drive aceita dois arquivos com o mesmo nome; vale o mais recente.
    if (!arquivos[nome] || arquivos[nome].modified < quando) arquivos[nome] = { id: arquivo.getId(), modified: quando, url: arquivo.getUrl(), arquivo };
  }
  let manifesto = {}, versao = 0;
  if (arquivos['article.json']) {
    versao = arquivos['article.json'].modified;
    if (anterior && anterior.manifestVersion === versao) manifesto = anterior.manifest;
    else {
      try { manifesto = JSON.parse(ler_(arquivos['article.json'].arquivo)); } catch (_) { throw new Falha('artigo', 'article.json inválido.'); }
    }
  }
  if (!manifesto || typeof manifesto !== 'object' || Array.isArray(manifesto)) throw new Falha('artigo', 'article.json inválido.');
  const id = manifesto.id || hex_(bytes_('artigos/' + pasta.getName())).slice(0, 16);
  if (!identificador(id)) throw new Falha('artigo', 'identificador inválido em article.json.');
  const entrada = {
    id, present: true, folder: pasta.getName(), folderId: pasta.getId(), manifest: manifesto, manifestVersion: versao, files: {},
    addedAt: pasta.getDateCreated().getTime(), metadata: anterior && anterior.id === id ? anterior.metadata || null : null,
  };
  entrada.texts = Object.keys(arquivos).filter(nome => TEXTO_POR_IDIOMA.test(nome))
    .map(nome => ({ language: nome.match(TEXTO_POR_IDIOMA)[1].toLowerCase(), id: arquivos[nome].id, modified: arquivos[nome].modified, url: arquivos[nome].url }))
    .filter((t, i, todos) => t.language !== idiomaPrincipal_(entrada) && todos.findIndex(o => o.language === t.language) === i);
  entrada.support = lerApoio_(apoio);
  const pdfs = Object.keys(arquivos).filter(nome => /\.pdf$/i.test(nome));
  Object.keys(ARQUIVOS).forEach(tipo => {
    let nome = nomeDoArquivo_(entrada, tipo);
    // Um único PDF na pasta vale como o original, qualquer que seja o nome.
    if (tipo === 'original' && !arquivos[nome] && pdfs.length === 1) nome = pdfs[0];
    if (arquivos[nome]) entrada.files[tipo] = { id: arquivos[nome].id, modified: arquivos[nome].modified, url: arquivos[nome].url, size: arquivos[nome].arquivo.getSize() };
  });
  if (!entrada.files.translation && !entrada.files.original && !(comFicha && comFicha[id])) {
    throw new Falha('artigo', 'a pasta precisa de um PDF ou do texto em ' + nomeDoArquivo_(entrada, 'translation') + '.');
  }
  return entrada;
}

function nomeDoArquivo_(entrada, tipo) {
  const nome = entrada.manifest[tipo] || ARQUIVOS[tipo];
  if (typeof nome !== 'string' || /[\/\\]/.test(nome)) throw new Falha('artigo', 'nome de arquivo inválido em article.json.');
  return nome;
}

/** Sem indicação em article.json, o texto principal está em português. */
function idiomaPrincipal_(entrada) { return idioma(entrada.manifest.language) ? entrada.manifest.language : 'pt'; }

/** Guarda o idioma em article.json, mantendo o resto do arquivo e o identificador da leitura. */
function gravarIdioma_(entrada, lingua) {
  const pasta = DriveApp.getFolderById(entrada.folderId), arquivo = arquivoMaisNovo_(pasta, 'article.json');
  const conteudo = JSON.stringify({ ...entrada.manifest, id: entrada.id, language: lingua }, null, 2);
  if (arquivo) arquivo.setContent(conteudo); else pasta.createFile('article.json', conteudo, 'application/json');
}

/** Um arquivo a mais da leitura. Só vale o que está no catálogo dela. */
function extra_(entrada, id, listas) {
  for (const lista of listas) { const achado = (entrada[lista] || []).find(a => a.id === id); if (achado) return achado; }
  throw new Falha('ausente', 'Este arquivo não está mais na leitura. Toque em “Sincronizar”.');
}

function parteDoArquivo_(id, comeco) {
  const inicio = comeco === undefined ? 0 : comeco;
  if (!Number.isInteger(inicio) || inicio < 0) throw new Falha('pedido', 'Pedido inválido.');
  const arquivo = DriveApp.getFileById(id), tamanho = arquivo.getSize();
  if (tamanho > MAXIMO_LEITURA_PDF) throw new Falha('grande', 'Este arquivo é grande demais para abrir aqui. Abra-o pelo Google Drive.');
  const parte = arquivo.getBlob().getBytes().slice(inicio, inicio + PARTE_DO_PDF);
  return { data: Utilities.base64Encode(parte), next: inicio + parte.length, size: tamanho, modified: arquivo.getLastUpdated().getTime() };
}

/** Marcações e página de cada arquivo a mais ficam sob um identificador próprio, que não muda quando o arquivo é trocado. */
function lugar_(entrada, nome) { return resumo_(entrada.id + '/' + nome).slice(0, 16); }

/** O que o site recebe sobre cada leitura. */
function publicar_(entrada) {
  const traducao = entrada.files.translation, pdf = entrada.files.original;
  const atual = !traducao || (entrada.metadata && entrada.metadata.modified === traducao.modified);
  return {
    id: entrada.id, folder: entrada.folder, folderUrl: 'https://drive.google.com/drive/folders/' + entrada.folderId,
    hasText: Boolean(traducao), pdf: pdf ? { modified: pdf.modified, size: pdf.size || 0, url: pdf.url } : null,
    // Um arquivo vazio, como o conteudo-llm.xml de uma pasta nova, ainda não conta como escrito.
    documents: { 'fichamento': Boolean(entrada.files.reading && entrada.files.reading.size), 'conteudo-llm': Boolean(entrada.files.payload && entrada.files.payload.size) },
    modified: traducao ? traducao.modified : entrada.addedAt, addedAt: new Date(entrada.addedAt).toISOString(),
    manifestTitle: typeof entrada.manifest.title === 'string' ? entrada.manifest.title : null,
    isTranslation: entrada.manifest.isTranslation !== false, language: idiomaPrincipal_(entrada),
    texts: traducao ? (entrada.texts || []).map(t => ({ language: t.language, file: t.id, modified: t.modified, state: lugar_(entrada, 'texto-' + t.language) })) : [],
    support: (entrada.support || []).map(a => ({ file: a.id, name: a.name, size: a.size, modified: a.modified, url: a.url, state: lugar_(entrada, PASTA_APOIO + '/' + a.name) })),
    fileUrl: traducao ? traducao.url : null, originalUrl: pdf ? pdf.url : null,
    metadata: traducao && entrada.metadata || null, needsMetadata: !atual,
  };
}

function tituloDoCatalogo_(entrada) { return (entrada.metadata && entrada.metadata.title) || entrada.manifest.title || entrada.folder; }

function entrada_(id) {
  const entrada = identificador(id) ? lerAba_('catalogo')['c:' + id] : null;
  if (!entrada || !entrada.present) throw new Falha('ausente', 'Artigo não encontrado. Toque em “Sincronizar”.');
  return entrada;
}

function documento_(entrada, tipo) {
  if (!Object.prototype.hasOwnProperty.call(DOCUMENTOS, tipo)) throw new Falha('ausente', 'Documento não encontrado.');
  const arquivo = arquivoMaisNovo_(DriveApp.getFolderById(entrada.folderId), nomeDoArquivo_(entrada, DOCUMENTOS[tipo]));
  const conteudo = arquivo ? ler_(arquivo) : '';
  return { text: conteudo, version: hex_(bytes_(conteudo)), updatedAt: arquivo ? arquivo.getLastUpdated().toISOString() : null };
}

/** Procura um recurso apenas dentro da pasta do próprio artigo. */
function recurso_(entrada, caminho) {
  if (!texto(caminho, 500) || !caminho || caminho.charAt(0) === '/' || caminho.indexOf('\\') >= 0) return null;
  const partes = caminho.split('/').filter(parte => parte !== '.' && parte !== '');
  if (!partes.length || partes.indexOf('..') >= 0) return null;
  let pasta = DriveApp.getFolderById(entrada.folderId);
  for (const parte of partes.slice(0, -1)) {
    const proximas = pasta.getFoldersByName(parte);
    if (!proximas.hasNext()) return null;
    pasta = proximas.next();
  }
  return arquivoMaisNovo_(pasta, partes[partes.length - 1]);
}

function arquivoMaisNovo_(pasta, nome) {
  const lista = pasta.getFilesByName(nome);
  let escolhido = null;
  while (lista.hasNext()) {
    const arquivo = lista.next();
    if (!arquivo.isTrashed() && (!escolhido || arquivo.getLastUpdated() > escolhido.getLastUpdated())) escolhido = arquivo;
  }
  return escolhido;
}

function ler_(arquivo) {
  if (String(arquivo.getMimeType()).indexOf('application/vnd.google-apps') === 0) {
    throw new Falha('artigo', arquivo.getName() + ' foi convertido para o formato do Google. Desative a conversão de envios no Drive e envie o arquivo de novo.');
  }
  return arquivo.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '');
}

function abrirPasta_(id) {
  if (!id) return null;
  try {
    const pasta = DriveApp.getFolderById(id);
    return pasta.isTrashed() ? null : pasta;
  } catch (_) { return null; }
}

/* ------------------------------------------------------------------ *
 * Progresso, anotações e preferências
 * ------------------------------------------------------------------ */

/** Estado completo no formato usado pela biblioteca do Mac. */
function estado_() {
  const grupos = Object.values(lerAba_('grupos')).filter(g => !g.deleted).sort((a, b) => a.order - b.order)
    .map(publicarGrupo_);
  const existentes = grupos.map(g => g.id);
  const artigos = {};
  const artigo = id => artigos[id] || (artigos[id] = { ...ESTADO_PADRAO, notes: '', annotations: [] });
  const leituras = lerAba_('leituras');
  Object.keys(leituras).forEach(chave => {
    const destino = artigo(chave.slice(2)), origem = leituras[chave];
    Object.keys(origem.fields).forEach(nome => { destino[nome] = origem.fields[nome].value; });
    destino.groups = destino.groups.filter(id => existentes.indexOf(id) >= 0);
    destino.notes = origem.notes ? origem.notes.value : '';
  });
  Object.values(lerAba_('anotacoes')).forEach(item => { if (item.annotation) artigo(item.article).annotations.push(item.annotation); });
  Object.values(artigos).forEach(a => a.annotations.sort((x, y) => x.start - y.start || Date.parse(x.createdAt) - Date.parse(y.createdAt)));
  const preferencias = {};
  const guardadas = lerAba_('preferencias');
  Object.keys(guardadas).forEach(chave => { preferencias[chave.slice(2)] = guardadas[chave].value; });
  return { groups: grupos, articles: artigos, settings: preferencias, links: criacoes_('links'), maps: criacoes_('maps'), kinds: criacoes_('kinds') };
}

function valores_(item) { return Object.keys(item.fields).reduce((v, nome) => { if (item.fields[nome].value !== null) v[nome] = item.fields[nome].value; return v; }, { id: item.id }); }
function criacoes_(tipo) { return Object.values(lerAba_(CRIACOES[tipo].aba)).map(valores_).filter(item => CRIACOES[tipo].excluidos || !item.deleted); }

/** Junta conexões e mapas, campo a campo. */
function aplicarCriacoes_(recebidas) {
  const futuro = Date.now() + 300000;
  Object.keys(CRIACOES).forEach(tipo => {
    const lista = recebidas[tipo];
    if (lista === undefined) return;
    if (!Array.isArray(lista) || lista.length > 500) throw new Falha('pedido', 'Muitas alterações em um só envio.');
    if (!lista.length) return;
    const { aba, campo, maximo, resumo } = CRIACOES[tipo], guardados = lerAba_(aba), novos = {};
    lista.forEach(item => {
      if (!item || !identificador(item.id) || !item.fields || typeof item.fields !== 'object') throw new Falha('pedido', 'Conexão ou mapa inválido.');
      const chave = 'i:' + item.id, atual = novos[chave] || guardados[chave] || { id: item.id, fields: {} };
      Object.keys(item.fields).forEach(nome => {
        const novo = item.fields[nome], conferir = novo && campo(nome, novo.value);
        if (!conferir || !conferir() || !numero(novo.at, 0, 1e14)) throw new Falha('pedido', 'Valor inválido para ' + nome + '.');
        const at = Math.min(novo.at, futuro);
        if (!atual.fields[nome] || atual.fields[nome].at <= at) atual.fields[nome] = { value: novo.value, at };
      });
      if (Object.keys(atual.fields).filter(nome => atual.fields[nome].value !== null).length > maximo) throw new Falha('pedido', 'Este mapa ficou grande demais.');
      novos[chave] = atual;
    });
    gravarAba_(aba, novos, v => (v.fields.deleted && v.fields.deleted.value ? '(excluído) ' : '') + resumo(valores_(v)));
  });
}

/**
 * Junta alterações de aparelhos diferentes. Em cada campo vale o valor mais
 * recente; anotações são unidas uma a uma; notas gerais editadas em dois
 * aparelhos são mantidas juntas em vez de uma apagar a outra.
 */
function aplicarMudancas_(mudancas, preferencias) {
  const leituras = lerAba_('leituras'), anotacoes = lerAba_('anotacoes'), guardadas = lerAba_('preferencias');
  const novasLeituras = {}, novasAnotacoes = {}, novasPreferencias = {};
  const futuro = Date.now() + 300000; // Um relógio adiantado não pode vencer para sempre.
  const catalogo = mudancas.length ? lerAba_('catalogo') : {};
  // Um aparelho sem internet pode enviar pela ficha o que já passou para o texto ligado a ela.
  const fichas = mudancas.some(m => m && !catalogo['c:' + m.id]) ? lerAba_('referencias') : {};
  const quando = valor => { if (!numero(valor, 0, 1e14)) throw new Falha('pedido', 'Data inválida.'); return Math.min(valor, futuro); };
  mudancas.forEach(recebida => {
    if (!recebida || !identificador(recebida.id)) throw new Falha('pedido', 'Artigo inválido.');
    const ficha = fichas['r:' + recebida.id];
    const mudanca = ficha && ficha.articleId ? { ...recebida, id: ficha.articleId } : recebida;
    const chave = 'a:' + mudanca.id;
    const leitura = leituras[chave] || { fields: {}, notes: null };
    let alterou = false;
    Object.keys(mudanca.fields || {}).forEach(nome => {
      const novo = mudanca.fields[nome];
      if (!Object.prototype.hasOwnProperty.call(CAMPOS, nome) || !novo || !CAMPOS[nome](novo.value)) throw new Falha('pedido', 'Valor inválido para ' + nome + '.');
      const at = quando(novo.at);
      if (!leitura.fields[nome] || leitura.fields[nome].at <= at) { leitura.fields[nome] = { value: novo.value, at }; alterou = true; }
    });
    if (mudanca.notes) {
      const novo = mudanca.notes;
      if (!texto(novo.value, 200000) || !texto(novo.base, 200000)) throw new Falha('pedido', 'As anotações devem conter até 200.000 caracteres.');
      const atual = leitura.notes ? leitura.notes.value : '';
      let valor = novo.value;
      if (atual !== novo.base && atual !== novo.value && atual.trim() && novo.value.indexOf(atual) < 0) {
        valor = novo.value.trim() && atual.indexOf(novo.value) < 0 ? atual + '\n\n— Escrito em outro aparelho —\n' + novo.value : atual;
      }
      leitura.notes = { value: valor, at: quando(novo.at) };
      alterou = true;
    }
    if (alterou) { leituras[chave] = leitura; novasLeituras[chave] = leitura; }
    const lista = mudanca.annotations || {};
    (lista.upsert || []).forEach(a => {
      conferirAnotacao_(a);
      const id = 'n:' + mudanca.id + ':' + a.id, atual = anotacoes[id], at = quando(Date.parse(a.updatedAt));
      if (!atual || atual.at <= at) novasAnotacoes[id] = anotacoes[id] = { article: mudanca.id, annotation: a, at };
    });
    (lista.remove || []).forEach(item => {
      if (!item || !texto(item.id, 80)) throw new Falha('pedido', 'Anotação inválida.');
      const id = 'n:' + mudanca.id + ':' + item.id, atual = anotacoes[id], at = quando(item.at);
      if (!atual || atual.at <= at) novasAnotacoes[id] = anotacoes[id] = { article: mudanca.id, annotation: null, at };
    });
  });
  Object.keys(preferencias).forEach(nome => {
    const novo = preferencias[nome];
    if (!Object.prototype.hasOwnProperty.call(PREFERENCIAS, nome) || !novo || !PREFERENCIAS[nome](novo.value)) throw new Falha('pedido', 'Preferência inválida.');
    const chave = 'p:' + nome, at = quando(novo.at);
    if (!guardadas[chave] || guardadas[chave].at <= at) novasPreferencias[chave] = { value: novo.value, at };
  });
  gravarAba_('leituras', novasLeituras, (v, chave) => {
    const entrada = catalogo['c:' + chave.slice(2)];
    const progresso = v.fields.progress ? Math.round(v.fields.progress.value * 100) : 0;
    const ficha = fichas['r:' + chave.slice(2)];
    return (entrada ? tituloDoCatalogo_(entrada) : ficha ? ficha.title : chave.slice(2)) + ' — ' + progresso + '%';
  });
  gravarAba_('anotacoes', novasAnotacoes, v => v.annotation ? (v.annotation.note || v.annotation.quote) : '(excluída)');
  gravarAba_('preferencias', novasPreferencias, v => String(v.value));
}

function conferirAnotacao_(a) {
  const valida = a && typeof a === 'object' && /^[a-zA-Z0-9_-]{1,80}$/.test(a.id) && texto(a.quote, 20000) && a.quote &&
    texto(a.prefix, 200) && texto(a.suffix, 200) && texto(a.note, 20000) &&
    Number.isInteger(a.start) && Number.isInteger(a.end) && a.start >= 0 && a.start < a.end && a.end <= 20000000 &&
    texto(a.createdAt, 40) && texto(a.updatedAt, 40) && !isNaN(Date.parse(a.createdAt)) && !isNaN(Date.parse(a.updatedAt));
  if (!valida) throw new Falha('pedido', 'Destaque inválido ou incompleto.');
}

/* ------------------------------------------------------------------ *
 * Planilha: uma linha por registro
 *   A chave | B resumo para leitura humana | C data | D… JSON em pedaços
 * Cada pedaço começa com "|", para a planilha nunca interpretar o conteúdo como
 * fórmula, número ou data, e respeita o limite de 50 mil caracteres por célula.
 * ------------------------------------------------------------------ */

function aba_(nome) {
  const planilha = SpreadsheetApp.openById(propriedade_('PLANILHA'));
  let folha = planilha.getSheetByName(ABAS[nome]);
  if (!folha) {
    folha = planilha.insertSheet(ABAS[nome]);
    folha.getRange(1, 1, 1, 4).setValues([['chave', 'resumo', 'atualizado em', 'dados (não edite)']]);
    folha.setFrozenRows(1);
  }
  return folha;
}

function linhas_(folha) { return folha.getLastRow() > 1 ? folha.getRange(2, 1, folha.getLastRow() - 1, folha.getLastColumn()).getValues() : []; }

function lerAba_(nome) {
  const registros = {};
  linhas_(aba_(nome)).forEach(linha => {
    if (!linha[0]) return;
    const json = linha.slice(3).map(parte => String(parte)).filter(parte => parte.charAt(0) === '|').map(parte => parte.slice(1)).join('');
    try { registros[linha[0]] = JSON.parse(json); } catch (_) { console.error('Linha danificada em ' + ABAS[nome] + ': ' + linha[0]); }
  });
  return registros;
}

function gravarAba_(nome, registros, resumo) {
  const chaves = Object.keys(registros);
  if (!chaves.length) return;
  const folha = aba_(nome);
  const posicoes = {};
  linhas_(folha).forEach((linha, i) => { posicoes[linha[0]] = i + 2; });
  let proxima = folha.getLastRow() + 1;
  const linhas = chaves.map(chave => {
    const json = JSON.stringify(registros[chave]);
    const partes = [];
    for (let i = 0; i < json.length; i += TAMANHO_DA_CELULA) partes.push('|' + json.slice(i, i + TAMANHO_DA_CELULA));
    return { destino: posicoes[chave] || proxima++, valores: [chave, '› ' + String(resumo(registros[chave], chave)).slice(0, 300), new Date(), ...partes] };
  }).sort((a, b) => a.destino - b.destino);
  const colunas = Math.max(folha.getLastColumn(), ...linhas.map(l => l.valores.length));
  if (folha.getMaxColumns() < colunas) folha.insertColumnsAfter(folha.getMaxColumns(), colunas - folha.getMaxColumns());
  const ultima = linhas[linhas.length - 1].destino;
  if (folha.getMaxRows() < ultima) folha.insertRowsAfter(folha.getMaxRows(), ultima - folha.getMaxRows());
  // Linhas vizinhas são gravadas juntas: uma lista grande leva segundos, não minutos.
  for (let i = 0; i < linhas.length;) {
    let fim = i + 1;
    while (fim < linhas.length && linhas[fim].destino === linhas[fim - 1].destino + 1) fim++;
    const bloco = linhas.slice(i, fim).map(l => l.valores.concat(Array(colunas - l.valores.length).fill('')));
    folha.getRange(linhas[i].destino, 1, bloco.length, colunas).setValues(bloco);
    i = fim;
  }
  // A próxima leitura, nesta ou em outra execução, precisa ver o que foi gravado.
  SpreadsheetApp.flush();
}

/* ------------------------------------------------------------------ *
 * Utilidades
 * ------------------------------------------------------------------ */

let travado = false;
function comTrava_(operacao) {
  if (travado) return operacao();
  const trava = LockService.getScriptLock();
  try { trava.waitLock(20000); } catch (_) { throw new Falha('ocupado', 'Sua biblioteca está ocupada com outro aparelho. Tente novamente.'); }
  travado = true;
  try { return operacao(); } finally { travado = false; trava.releaseLock(); }
}

function propriedade_(nome) {
  const valor = PropertiesService.getScriptProperties().getProperty(nome);
  if (!valor) throw new Falha('configuracao', 'Execute a função “configurar” no editor do Apps Script.');
  return valor;
}

function bytes_(valor) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, valor, Utilities.Charset.UTF_8).map(b => (b + 256) % 256);
}
function hex_(bytes) { return bytes.map(b => ('0' + b.toString(16)).slice(-2)).join(''); }
function resumo_(valor) { return hex_(bytes_(valor)); }
function escapar_(valor) {
  return String(valor).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function usarMinhaPasta() {
  const pastas = DriveApp.getFoldersByName(PASTA_PRINCIPAL);
  while (pastas.hasNext()) {
    const pasta = pastas.next();
    const filhas = pasta.getFoldersByName(PASTA_ARTIGOS);
    if (pasta.isTrashed() || !filhas.hasNext()) continue;
    const artigos = filhas.next();
    if (!artigos.getFolders().hasNext()) continue;
    const props = PropertiesService.getScriptProperties();
    props.setProperty('PASTA', pasta.getId());
    props.setProperty('ARTIGOS', artigos.getId());
    const planilhas = pasta.getFilesByName(NOME_PLANILHA);
    if (planilhas.hasNext()) props.setProperty('PLANILHA', planilhas.next().getId());
    configurar();
    Object.keys(ABAS).forEach(nome => {
      const folha = aba_(nome);
      if (folha.getLastRow() > 0) return;
      folha.getRange(1, 1, 1, 4).setValues([['chave', 'resumo', 'atualizado em', 'dados (não edite)']]);
      folha.setFrozenRows(1);
    });
    console.log('Tudo certo: usando a pasta que você criou.');
    return;
  }
  throw new Error('Não achei a pasta Margem com as leituras dentro de artigos.');
}
