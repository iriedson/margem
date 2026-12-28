import { CONFIG } from './config.js';
import { demonstracao } from './modo.js';

const CHAVE = 'margem-sessao';

export class FalhaOnline extends Error {
  constructor(codigo, mensagem, dados = {}) { super(mensagem); this.codigo = codigo; this.dados = dados; }
}

export const configurado = () => demonstracao || (location.origin + location.pathname).replace(/index\.html$/, '') === CONFIG.site && [CONFIG.entrada, CONFIG.dados].every(url => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url));

export function sessao() {
  if (demonstracao) return 'demonstracao';
  try {
    const valor = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    return valor && valor.expiresAt > Date.now() ? valor.session : null;
  } catch { return null; }
}
export const esquecerSessao = () => localStorage.removeItem(CHAVE);

export async function chamar(action, dados = {}, { keepalive = false, limite: espera = 90000 } = {}) {
  if (demonstracao) return (await import('./demonstracao.js')).responder(action, dados);
  const session = sessao();
  if (action !== 'login' && !session) throw new FalhaOnline('sessao', 'Entre novamente para acessar sua biblioteca.');
  const body = JSON.stringify({ ...dados, action, session });
  const controle = new AbortController();
  const limite = setTimeout(() => controle.abort(), espera);
  let resposta;
  try {
    const http = await fetch(CONFIG.dados, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, cache: 'no-store', credentials: 'omit',
      referrerPolicy: 'no-referrer', signal: controle.signal, keepalive: keepalive && new TextEncoder().encode(body).byteLength < 60000,
    });
    resposta = await http.json();
  } catch {
    throw new FalhaOnline('rede', navigator.onLine === false ? 'Você está sem internet.' : 'Não foi possível falar com o Google agora.');
  } finally { clearTimeout(limite); }
  if (resposta?.ok === true) return resposta.data;
  if (resposta?.code === 'sessao' && sessao() === session) esquecerSessao();
  throw new FalhaOnline(resposta?.code || 'interno', resposta?.error || 'O Google respondeu de um jeito inesperado.', resposta || {});
}

export async function entrar(code) {
  const nova = await chamar('login', { code });
  localStorage.setItem(CHAVE, JSON.stringify(nova));
}
