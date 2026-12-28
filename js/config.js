/**
 * Endereços das duas implantações do Apps Script. Não são segredos: sem o login
 * na conta dona da biblioteca, nenhum dos dois entrega dados.
 */
export const CONFIG = {
  // Endereço deste site, com a barra no final. Em qualquer outro endereço (uma cópia
  // do projeto, por exemplo) o login fica desligado até este arquivo ser preenchido.
  site: 'https://iriedson.github.io/margem/',
  // Onde está o projeto, para quem quiser montar a própria biblioteca.
  projeto: 'https://github.com/iriedson/margem',
  // Implantação ENTRADA, com acesso "Somente eu".
  entrada: 'https://script.google.com/macros/s/AKfycbwHu6YPb_Ng791n4fpcNBf5itnzjfJm-PA_DhTCU08UWSOK6kRQwkQQvbttGIZgooy4/exec',
  // Implantação DADOS, com acesso "Qualquer pessoa".
  dados: 'https://script.google.com/macros/s/AKfycby7_3VOmVLzxIBl4SfuY0QLtgO1SeFi2DTO7azUmHE97MqxE6dhJCZ_6kWEnoBn_xh8/exec',
};
