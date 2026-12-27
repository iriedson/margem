import { CONFIG } from './config.js';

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
  situacao.title = 'Sincronizar agora';
  $('refresh').before(situacao);

  const baixarTudo = botao('Baixar tudo para ler offline', 'text-button online-action', async () => {
    baixarTudo.disabled = true;
    const texto = baixarTudo.textContent;
    try {
      const total = await acoes.offline.downloadAll((atual, quantos) => { baixarTudo.textContent = `Baixando ${atual} de ${quantos}…`; });
      aviso(total ? 'Todas as leituras estão neste aparelho.' : 'Suas leituras já estavam neste aparelho.');
    } catch (erro) { aviso(erro.message); } finally { baixarTudo.disabled = false; baixarTudo.textContent = texto; acoes.avisar(); }
  });
  const sair = botao('Sair deste aparelho', 'text-button online-action', async () => {
    if (!sair.dataset.confirmar) { sair.dataset.confirmar = '1'; sair.textContent = 'Apagar as cópias daqui e sair?'; setTimeout(() => { delete sair.dataset.confirmar; sair.textContent = 'Sair deste aparelho'; }, 5000); return; }
    sair.disabled = true;
    try { await acoes.sair(); } catch (erro) { sair.disabled = false; aviso(`Ainda há alterações por enviar. ${erro.message}`); }
  });
  const rodape = document.querySelector('.sidebar-bottom');
  rodape.append(baixarTudo, sair);
  elementos = { situacao };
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
  situacao.title = erro && !semRede ? erro.message : 'Sincronizar agora';
}

export function pedirEntrada(entrar, { erro = null, fechavel = false } = {}) {
  return new Promise(resolve => {
    const tela = criar('dialog', 'online-login');
    tela.setAttribute('aria-labelledby', 'online-login-title');
    const titulo = criar('h1', '', 'Margem');
    titulo.id = 'online-login-title';
    tela.append(criar('p', 'eyebrow', 'BIBLIOTECA PESSOAL'), titulo);
    if (!entrar) {
      tela.append(criar('p', '', 'Este site ainda não foi configurado.'));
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
      tela.append(criar('p', '', 'Só a conta dona da biblioteca consegue entrar.'), google, formulario, mensagem);
      if (fechavel) tela.append(botao('Agora não', 'text-button', () => { tela.close(); tela.remove(); }));
    }
    tela.addEventListener('cancel', evento => { evento.preventDefault(); if (fechavel) tela.remove(); });
    document.body.append(tela);
    tela.showModal();
  });
}
