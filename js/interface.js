import { CONFIG } from './config.js';
import { demonstracao } from './modo.js';

const $ = id => document.getElementById(id);
function criar(tag, classe, texto) {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  if (texto != null) no.textContent = texto;
  return no;
}
function botao(texto, classe, acao) {
  const no = criar('button', classe, texto);
  no.type = 'button';
  no.addEventListener('click', acao);
  return no;
}

let elementos = null, avisoAte = 0;

export function montarInterface(acoes) {
  const situacao = botao('', 'secondary-button online-sync', async () => {
    if (situacao.dataset.estado === 'entrar') return acoes.entrarDeNovo();
    situacao.disabled = true;
    try { await acoes.sincronizar(); aviso('Tudo sincronizado.'); } catch (erro) { aviso(erro.message); } finally { situacao.disabled = false; }
  });
  situacao.title = 'Enviar o que mudou aqui e procurar leituras novas';
  $('refresh').before(situacao);
  $('refresh').hidden = true;

  const baixarTudo = botao('Baixar tudo para ler offline', 'secondary-button online-action', async () => {
    baixarTudo.disabled = true;
    const texto = baixarTudo.textContent;
    try {
      const total = await acoes.offline.downloadAll((atual, quantos) => { baixarTudo.textContent = `Baixando ${atual} de ${quantos}…`; });
      aviso(total ? 'Todas as leituras estão neste aparelho.' : 'Suas leituras já estavam neste aparelho.');
    } catch (erro) { aviso(erro.message); } finally { baixarTudo.disabled = false; baixarTudo.textContent = texto; acoes.avisar(); }
  });
  const sair = botao(demonstracao ? 'Sair da demonstração' : 'Sair deste aparelho', 'secondary-button online-action', async () => {
    if (demonstracao) return acoes.sair();
    if (!sair.dataset.confirmar) { sair.dataset.confirmar = '1'; sair.textContent = 'Apagar as cópias daqui e sair?'; setTimeout(() => { delete sair.dataset.confirmar; sair.textContent = 'Sair deste aparelho'; }, 5000); return; }
    sair.disabled = true;
    try { await acoes.sair(); } catch (erro) { sair.disabled = false; aviso(`Ainda há alterações por enviar. ${erro.message}`); }
  });
  $('profile-actions').append(...(demonstracao ? [sair] : [baixarTudo, sair]));
  if (demonstracao) avisarDemonstracao();
  elementos = { situacao };
}

function avisarDemonstracao() {
  const faixa = criar('div', 'demo-faixa');
  const projeto = criar('a', '', 'Quero montar a minha');
  Object.assign(projeto, { href: CONFIG.projeto, target: '_blank', rel: 'noopener noreferrer' });
  const entrar = criar('a', '', 'Entrar');
  entrar.href = location.pathname;
  const recado = criar('span', '', 'Demonstração');
  recado.append(criar('span', 'demo-detalhe', ' com exemplos fictícios. Pode mexer'), ': nada é salvo.');
  faixa.append(recado, projeto, entrar);
  document.body.append(faixa);
  document.body.classList.add('is-demo');
}

function aviso(texto) {
  avisoAte = Date.now() + 5000;
  $('toast').textContent = texto;
  $('toast').hidden = false;
  setTimeout(() => { if (Date.now() >= avisoAte) $('toast').hidden = true; }, 5050);
}

export function mostrarSituacao({ enviando = false, quantidade = 0, erro = null, conectado = true, aviso: texto = null }) {
  if (texto) return aviso(texto);
  if (!elementos) return;
  const { situacao } = elementos;
  const semRede = navigator.onLine === false || erro?.codigo === 'rede';
  const [estado, rotulo] = !conectado ? ['entrar', 'Entrar para sincronizar']
    : enviando ? ['enviando', 'Sincronizando…']
    : quantidade && semRede ? ['espera', 'Sem internet · salvo aqui']
    : erro && !semRede ? ['erro', 'Sincronizar novamente']
    : quantidade ? ['espera', 'Sincronizar']
    : semRede ? ['espera', 'Sem internet'] : ['pronto', 'Sincronizado'];
  situacao.dataset.estado = estado;
  situacao.textContent = rotulo;
  situacao.title = erro && !semRede ? erro.message : 'Enviar o que mudou aqui e procurar leituras novas';
}

export function pedirEntrada(entrar, { erro = null, fechavel = false } = {}) {
  return new Promise(resolve => {
    const tela = criar('dialog', 'online-login');
    tela.setAttribute('aria-labelledby', 'online-login-title');
    const titulo = criar('h1', '', 'Margem');
    titulo.id = 'online-login-title';
    const cartoes = criar('div', 'online-cartoes');
    tela.append(titulo, criar('p', 'online-lema', 'Sua biblioteca de leituras e anotações.'), cartoes);

    const acesso = criar('section');
    acesso.append(criar('h2', '', 'Entrar'));
    if (!entrar) {
      const guia = criar('a', '', 'Veja o passo a passo no GitHub');
      Object.assign(guia, { href: CONFIG.projeto, target: '_blank', rel: 'noopener noreferrer' });
      acesso.append(criar('p', '', 'Esta cópia da Margem ainda não foi ligada a uma conta Google.'), guia);
    } else {
      const google = criar('a', 'primary-button', 'Entrar com o Google');
      google.href = CONFIG.entrada;
      const formulario = criar('form', 'online-code');
      const rotulo = criar('label', '', 'Ou digite o código mostrado pelo Google');
      const campo = criar('input');
      Object.assign(campo, { name: 'codigo', autocomplete: 'one-time-code', placeholder: 'ABCDE-12345', maxLength: 14, required: true, spellcheck: false });
      campo.setAttribute('autocapitalize', 'characters');
      rotulo.append(campo);
      const enviar = criar('button', 'secondary-button', 'Entrar');
      const mensagem = criar('p', 'form-error', erro || '');
      mensagem.setAttribute('role', 'alert');
      mensagem.hidden = !erro;
      formulario.append(rotulo, enviar);
      formulario.addEventListener('submit', async evento => {
        evento.preventDefault();
        enviar.disabled = true;
        mensagem.hidden = true;
        try { await entrar(campo.value); tela.close(); tela.remove(); resolve(); } catch (falha) {
          mensagem.textContent = falha.message;
          mensagem.hidden = false;
          enviar.disabled = false;
          campo.focus();
        }
      });
      acesso.append(criar('p', '', 'Esta é uma biblioteca pessoal. Só a conta dona consegue entrar.'), google, formulario, mensagem);
    }
    cartoes.append(acesso);
    if (fechavel) acesso.append(botao('Agora não', 'text-button', () => { tela.close(); tela.remove(); }));
    else {
      const demo = criar('section');
      const abrir = criar('a', entrar ? 'secondary-button' : 'primary-button', 'Ver demonstração');
      abrir.href = '?demonstracao';
      demo.append(criar('h2', '', 'Conhecer'), criar('p', '', 'Veja como a Margem funciona, com leituras de exemplo. Não precisa de conta, e nada do que você mudar fica salvo.'), abrir);
      cartoes.append(demo);
    }
    tela.addEventListener('cancel', evento => { evento.preventDefault(); if (fechavel) tela.remove(); });
    document.body.append(tela);
    tela.showModal();
  });
}
