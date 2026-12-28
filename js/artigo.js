const BLOQUEADOS = new Set(['script', 'iframe', 'object', 'embed', 'base', 'link', 'meta', 'form', 'input', 'button', 'select', 'textarea', 'noscript', 'set', 'animate', 'animatemotion', 'animatetransform']);
const ATRIBUTOS_BLOQUEADOS = new Set(['srcdoc', 'srcset', 'autofocus', 'formaction', 'contenteditable', 'nonce']);
const ENDERECOS = new Set(['href', 'src', 'xlink:href', 'poster']);
const IMAGEM_EMBUTIDA = /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml);/i;

const espacos = valor => valor.replace(/\s+/g, ' ').trim();

function textoDe(no, omitir = new Set()) {
  if (!no) return '';
  if (no.nodeType === Node.TEXT_NODE) return no.data;
  if (no.nodeType !== Node.ELEMENT_NODE || omitir.has(no.localName.toLowerCase())) return '';
  return [...no.childNodes].filter(filho => filho.nodeType === Node.TEXT_NODE || filho.nodeType === Node.ELEMENT_NODE)
    .map(filho => textoDe(filho, omitir)).join(' ');
}
const limpo = (no, omitir) => espacos(textoDe(no, omitir));

async function resumoCurto(valor) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor)));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 10);
}

function caminhoLocal(valor) {
  if (!valor || /^[a-z][a-z0-9+.-]*:/i.test(valor.trim()) || /^[\/\\#]/.test(valor.trim())) return null;
  let caminho = valor.trim().split(/[?#]/)[0];
  try { caminho = decodeURIComponent(caminho); } catch { return null; }
  if (!caminho || caminho.includes('\\') || caminho.includes('\0') || caminho.split('/').includes('..')) return null;
  return caminho.replace(/^(\.\/)+/, '');
}

export async function prepararArtigo(fonte, artigo, glossario, buscarArquivos) {
  const documento = new DOMParser().parseFromString(fonte, 'text/html');
  const conteudo = documento.querySelector('article') || documento.querySelector('main') || documento.body;

  const dados = extrairDados(documento, conteudo, artigo);
  for (const no of [...conteudo.querySelectorAll('*')]) if (BLOQUEADOS.has(no.localName.toLowerCase())) no.remove();
  for (const estilo of [...conteudo.querySelectorAll('style')]) {
    if (/@import|expression\s*\(|javascript\s*:|url\s*\(\s*['"]?(?:https?:|\/\/)/i.test(estilo.textContent)) estilo.remove();
  }

  const ids = new Set([...conteudo.querySelectorAll('[id]')].map(no => no.id));
  const headings = [];
  for (const titulo of conteudo.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    if (!titulo.id) {
      const base = `secao-${await resumoCurto(limpo(titulo))}`;
      let id = base;
      for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
      ids.add(id);
      titulo.id = id;
    }
    headings.push({ id: titulo.id, text: limpo(titulo), level: Number(titulo.localName[1]) });
  }

  const referencias = [];
  for (const no of conteudo.querySelectorAll('*')) {
    for (const atributo of [...no.attributes]) {
      const nome = atributo.name.toLowerCase(), valor = atributo.value;
      if (nome.startsWith('on') || ATRIBUTOS_BLOQUEADOS.has(nome)) { no.removeAttribute(atributo.name); continue; }
      if (nome === 'style' && /expression\s*\(|javascript\s*:|@import|url\s*\(\s*['"]?(?:https?:|\/\/)/i.test(valor)) { no.removeAttribute(atributo.name); continue; }
      if (!ENDERECOS.has(nome) || valor.startsWith('#')) continue;
      const compacto = valor.replace(/[\x00-\x20\x7f]+/g, '');
      if (nome === 'href' && /^(https?:|mailto:|tel:)/i.test(compacto)) continue;
      if (IMAGEM_EMBUTIDA.test(compacto) && nome !== 'href') continue;
      const caminho = caminhoLocal(valor);
      no.removeAttribute(atributo.name);
      if (caminho) referencias.push({ no, nome: atributo.name, caminho });
    }
  }
  const pdf = artigo.originalUrl;
  const arquivos = await buscarArquivos([...new Set(referencias.map(r => r.caminho).filter(c => !(pdf && c === 'original.pdf')))]);
  const ausentes = [];
  for (const { no, nome, caminho } of referencias) {
    if (pdf && caminho === 'original.pdf') { if (nome === 'href') no.setAttribute(nome, pdf); continue; }
    const arquivo = arquivos.get(caminho);
    const destino = arquivo && (nome === 'href' ? arquivo.url : arquivo.dataURL);
    if (destino) no.setAttribute(nome, destino); else ausentes.push(caminho);
  }
  for (const link of conteudo.querySelectorAll('a[href]')) {
    if (/^https?:/i.test(link.getAttribute('href'))) { link.rel = 'noopener noreferrer'; link.target = '_blank'; }
  }
  return {
    metadata: dados, missing: [...new Set(ausentes)],
    content: { html: conteudo.innerHTML, headings, title: dados.title, legacyGlossary: artigo.isTranslation ? conferirGlossario(glossario) : [] },
  };
}

function extrairDados(documento, conteudo, artigo) {
  const omitir = new Set([...BLOQUEADOS, 'style']);
  const title = artigo.manifestTitle || limpo(documento.querySelector('title')) || limpo(conteudo.querySelector('h1')) || artigo.folder;
  let authors = limpo(conteudo.querySelector('.authors'), new Set(['sup'])).replace(/\s+([,;:.])/g, '$1');
  if (!authors) authors = documento.querySelector('meta[name="author" i],meta[name="citation_author" i]')?.content || '';
  const ignorar = ['subtitle', 'authors', 'affiliations', 'date', 'footnote', 'page-label'];
  const paragrafos = [...conteudo.querySelectorAll('p')].filter(p => !ignorar.some(classe => p.classList.contains(classe)));
  const resumo = paragrafos.find(p => limpo(p).length >= 100) || paragrafos[0];
  let excerpt = resumo ? limpo(resumo) : limpo(conteudo, omitir);
  if (excerpt.length > 300) excerpt = excerpt.slice(0, 297).replace(/ [^ ]*$/, '') + '…';
  const palavras = limpo(conteudo, omitir).match(/[\p{L}\p{N}_]+(?:[-’'][\p{L}\p{N}_]+)*/gu);
  return { title: title.slice(0, 1000), subtitle: limpo(conteudo.querySelector('.subtitle')).slice(0, 2000), authors: authors.slice(0, 5000), excerpt, wordCount: palavras?.length || 0 };
}

function conferirGlossario(pares) {
  const valido = valor => typeof valor === 'string' && valor.trim() && valor.length <= 260;
  return Array.isArray(pares) && pares.length <= 300 ? pares.filter(par => Array.isArray(par) && par.length === 2 && valido(par[0]) &&
    Array.isArray(par[1]) && par[1].length > 0 && par[1].length <= 12 && par[1].every(valido)) : [];
}

export function corpoDoFichamento(fonte) {
  if (!fonte) return '';
  const documento = new DOMParser().parseFromString(fonte, 'text/html');
  return (documento.querySelector('article[data-document]') || documento.body).innerHTML;
}

export function paginaDoFichamento(conteudo, titulo) {
  const seguro = titulo.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }[c]));
  return '<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<title>${seguro}</title><style>` +
    'body{max-width:850px;margin:3rem auto;padding:0 1.5rem;font:19px/1.7 Georgia,serif;color:#202521}' +
    'article{min-height:60vh;outline:none}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:.5rem}' +
    'pre{white-space:pre-wrap}a{color:#32694c}' +
    `</style></head><body><article data-document contenteditable="true" spellcheck="true">${conteudo}</article></body></html>\n`;
}
