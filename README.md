# Margem

**Sua biblioteca de leituras e anotações.**

Um lugar pessoal para guardar, ler e anotar o que você estuda. Funciona no navegador do computador e do celular, inclusive sem internet, e os seus arquivos ficam no seu próprio Google Drive.

**[Ver a demonstração](https://iriedson.github.io/margem/?demonstracao)**, com leituras de exemplo e sem precisar de conta.

![Tela inicial da Margem, com leituras de exemplo](imagens/demonstracao.png)

## O que ela faz

- Cadastra cada leitura com título, autoria, publicação, link, DOI e observação.
- Guarda o PDF e o texto em HTML. O PDF abre no próprio site, na página em que você parou.
- Permite marcar trechos do texto em HTML, escrever notas e fazer o fichamento.
- Aceita o mesmo texto em mais de um idioma, com marcações próprias em cada um e troca de idioma no mesmo ponto da leitura.
- Guarda material de apoio, como slides e anexos. PDF, imagem, página HTML e texto simples abrem no site; os outros formatos abrem no Google Drive.
- Alterna entre texto, PDF, fichamento e texto para IA por abas.
- Reúne leituras em grupos, que são coleções sem ordem, e em roteiros, com uma sequência que você muda arrastando.
- Tem mapas em que você junta leituras, materiais e ideias, liga uns aos outros e arrasta cada um para onde fizer sentido, ou vários juntos com **Selecionar**. As linhas acompanham.
- Deixa você criar os tipos de conexão, com nome, cor, tipo de linha e seta. Apoia, Contradiz e Complementa vêm como exemplo. A conexão entre duas leituras aparece na ficha de cada uma.
- Filtra a lista com rótulos criados por você.
- Exporta as fichas em uma planilha, de toda a biblioteca ou de um grupo ou roteiro. A mesma planilha serve de modelo para importar.
- Baixa as leituras para usar sem internet e sincroniza as notas quando a conexão volta.

## Como funciona

| Parte | Onde fica | Quem vê |
| --- | --- | --- |
| Interface (este repositório) | GitHub Pages | Qualquer pessoa, mas sem nenhum dado seu |
| PDFs e textos | Seu Google Drive, na pasta `Margem` | Só você |
| Fichas, notas e progresso | Uma planilha sua, criada automaticamente | Só você |
| Ponte entre o site e o Google | Um Google Apps Script na sua conta | Só responde a quem entrou com a sua conta |

Cada cópia da Margem atende **uma pessoa**. Quem quiser usar monta a própria, seguindo o passo a passo abaixo. É gratuito e leva perto de meia hora.

## Monte a sua

Você precisa de uma conta no GitHub e de uma conta Google.

### 1. Copie o projeto

1. No alto desta página, clique em **Fork** e depois em **Create fork**.
2. Na sua cópia, abra **Settings > Pages**. Em **Branch**, escolha `main` e `/ (root)` e clique em **Save**.
3. Espere cerca de um minuto. O endereço do seu site será `https://SEU-USUARIO.github.io/margem/`. Por enquanto, ele abre só a demonstração.

### 2. Crie o Apps Script

1. Abra [script.google.com](https://script.google.com) com a conta que será dona da biblioteca e clique em **Novo projeto**. Dê a ele o nome `Margem`.
2. Apague o que estiver em `Código.gs` e cole todo o conteúdo de [`google/Codigo.gs`](google/Codigo.gs).
3. No começo do código, troque o endereço em `SITE` pelo do seu site, **com a barra no final**.
4. Clique na engrenagem, **Configurações do projeto**, e marque **Mostrar o arquivo de manifesto "appsscript.json" no editor**.
5. Volte ao editor, abra `appsscript.json` e troque o conteúdo pelo de [`google/appsscript.json`](google/appsscript.json). Salve os dois arquivos.
6. No alto do editor, escolha a função **configurar** e clique em **Executar**.

O Google vai pedir autorização e avisar que o app não foi verificado. Isso acontece porque ele foi criado por você e é só seu: clique em **Avançado** e continue. A permissão cobre o Drive inteiro, porque o Google não oferece uma restrita a uma pasta; o código usa apenas a pasta `Margem`, que acabou de ser criada.

### 3. Crie as duas implantações

Clique em **Implantar > Nova implantação**, escolha o tipo **App da Web** e crie uma. Depois repita para criar a outra. Nas duas, use **Executar como: Eu**.

| Descrição | Quem pode acessar | Para que serve |
| --- | --- | --- |
| `ENTRADA` | **Somente eu** | O Google confere se é você e mostra um código de uso único |
| `DADOS` | **Qualquer pessoa** | Conversa com o site e recusa tudo o que não vier de um aparelho em que você entrou |

Não troque os acessos entre elas. Copie o **URL do app da Web** de cada uma. Os dois terminam em `/exec`.

### 4. Ligue o site ao seu Google

1. No GitHub, abra o arquivo [`js/config.js`](js/config.js) da **sua cópia** e clique no lápis para editar.
2. Preencha os quatro endereços: `site` (o do seu site), `projeto` (o da sua cópia no GitHub), `entrada` e `dados`.
3. Clique em **Commit changes** e espere cerca de um minuto.

Esses endereços não são segredos. Sem o login na sua conta, eles não entregam nada.

### 5. Entre

Abra o seu site e clique em **Entrar com o Google**. Depois, use **Nova leitura** para cadastrar a primeira e enviar o PDF.

No iPhone ou iPad, use **Compartilhar > Adicionar à Tela de Início** antes de baixar leituras. O Safari pode apagar os dados de um site que fica dias sem uso, e o app instalado guarda as próprias cópias.

## Transforme um PDF em texto para o leitor

O arquivo [`PROMPT-HTML.md`](PROMPT-HTML.md) traz um prompt pronto para usar com o modelo de linguagem que você preferir. Ele converte ou traduz um PDF para o HTML que a Margem espera, e também serve para criar a mesma leitura em outro idioma.

## Traga ou compartilhe uma lista

No menu, abra **Importar e exportar**. A parte **Exportar** gera um arquivo do Excel com as fichas, os rótulos, os grupos e os roteiros. A parte **Importar** aceita esse mesmo arquivo, oferece um modelo para preencher e mostra o que vai entrar antes de gravar. A coluna Observação só é exportada se você marcar essa opção.

## Bom saber

- **Tamanho dos arquivos:** o envio pelo site aceita até 20 MB por arquivo. Para um PDF maior, abra a leitura, crie a pasta no Drive e coloque o arquivo nela. PDFs com mais de 45 MB abrem pelo Drive.
- **Direto pelo Drive:** também dá para criar uma pasta em `Margem / artigos` com um PDF ou um arquivo `traducao.html` e tocar em **Sincronizar**. Se o nome da pasta for igual ao título de uma ficha, as duas são ligadas.
- **Perdeu um aparelho?** No Apps Script, execute a função **revogarSessoes**. Ela desconecta todos, mas não apaga o que já foi baixado neles.
- **Mudou o `Codigo.gs`?** Em **Implantar > Gerenciar implantações**, edite as duas e escolha **Nova versão**. Os endereços continuam os mesmos.
- **Mudou outro arquivo do site?** Troque também o texto de `VERSAO` em `sw.js`, para que os aparelhos percebam a versão nova.
- **Não coloque no repositório** seus PDFs, textos, notas ou listas de referências. Ele é público.

## Organização

| Pasta | Conteúdo |
| --- | --- |
| `js/`, `css/`, `icones/` | Interface, sem etapa de compilação |
| `js/pdfjs/` | Leitor de PDF da Mozilla |
| `google/` | Código para colar no Google Apps Script |

`js/data.js` é a única parte que conversa com o Google. Para usar outro servidor, basta escrever outra versão dele que atenda os mesmos caminhos.

## Licença

[MIT](LICENSE). Você pode usar, modificar e distribuir, mantendo o crédito. O [PDF.js](https://mozilla.github.io/pdf.js/) é da Mozilla e segue a licença Apache 2.0, incluída em `js/pdfjs/`, junto com as licenças das fontes e dos decodificadores que ele usa. Os textos da demonstração são fictícios e foram escritos para este projeto.
