import { demonstracao } from './modo.js';

const NOME = demonstracao ? 'margem-demonstracao' : 'margem';
const DEPOSITOS = ['geral', 'artigos', 'documentos'];
let aberto;

function abrir() {
  return aberto ||= new Promise((resolve, reject) => {
    const pedido = indexedDB.open(NOME, 1);
    pedido.onupgradeneeded = () => { for (const nome of DEPOSITOS) pedido.result.createObjectStore(nome); };
    pedido.onsuccess = () => {
      pedido.result.onversionchange = () => { pedido.result.close(); aberto = null; };
      resolve(pedido.result);
    };
    pedido.onerror = () => { aberto = null; reject(new Error('Este navegador não permitiu guardar dados. Saia da navegação privada e tente novamente.')); };
  });
}

async function transacao(deposito, modo, operacao) {
  const banco = await abrir();
  return new Promise((resolve, reject) => {
    const t = banco.transaction(deposito, modo);
    let resultado;
    t.oncomplete = () => resolve(resultado);
    t.onerror = t.onabort = () => reject(t.error?.name === 'QuotaExceededError'
      ? new Error('Não há espaço livre neste aparelho para guardar a leitura.')
      : t.error || new Error('Não foi possível guardar os dados neste aparelho.'));
    operacao(t.objectStore(deposito), valor => { resultado = valor; }, t);
  });
}

export const ler = (deposito, chave) => transacao(deposito, 'readonly', (d, fim) => { const p = d.get(chave); p.onsuccess = () => fim(p.result); });
export const gravar = (deposito, chave, valor) => transacao(deposito, 'readwrite', d => { d.put(valor, chave); });
export const chaves = deposito => transacao(deposito, 'readonly', (d, fim) => { const p = d.getAllKeys(); p.onsuccess = () => fim(p.result); });

export const alterar = (deposito, chave, transformar) => transacao(deposito, 'readwrite', (d, fim, t) => {
  const p = d.get(chave);
  p.onsuccess = () => {
    try {
      const novo = transformar(p.result);
      if (novo === undefined) d.delete(chave); else d.put(novo, chave);
      fim(novo);
    } catch (erro) { t.abort(); throw erro; }
  };
});

export async function apagarTudo() {
  for (const nome of DEPOSITOS) await transacao(nome, 'readwrite', d => { d.clear(); });
}
