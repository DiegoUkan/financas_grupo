# Colocar no ar

Siga na ordem. Nada aqui foi executado no seu servidor: só o que está marcado como conferido foi testado.

## 1. Seu usuário (5 minutos)

1. No painel do Appwrite, projeto Finanças_2026, abra **Auth** e crie seu usuário com e-mail e senha.
2. Conferi que o servidor já aceita o endereço `localhost`, usado pelo teste no PC e pelo app do Android. Não precisa cadastrar.
3. Na pasta do projeto, rode `npm run dev` e abra http://localhost:5173. Entre e crie o espaço Família.
4. Em **Auth > Settings** (ou Security), desligue o cadastro aberto. Contas novas passam a nascer só por convite.

## 2. Assistente de IA e convites

Os dois dependem de uma função no servidor. Sem ela, o resto do app funciona normalmente.

1. No `.env` do Appwrite, acrescente `node-22` em `_APP_FUNCTIONS_RUNTIMES`. Conferi: hoje o servidor só oferece o Node 16, que é antigo demais.
2. Na pasta do Appwrite: `docker compose up -d`.
3. Na chave de API do projeto, marque também os escopos `functions.read` e `functions.write`.
4. Aqui no projeto: `npm run funcao` mostra o que será feito; `npm run funcao:publicar` faz.
5. No app, em **Ajustes > Assistente de IA**, informe endereço e chave, busque os modelos e escolha um.

Para usar uma IA instalada na sua rede (Ollama, por exemplo), crie na função a variável `IA_REDE_LOCAL` com o valor `sim`.
A resposta da IA precisa chegar em até 27 segundos. Modelos lentos podem passar disso.

### Claude Code, Codex e outras IAs (MCP)

Em **Ajustes > Usar com outras IAs**, crie um token e escolha o que ele pode fazer. O app mostra o texto pronto para colar no Claude Code, no Codex ou em outro programa.
O endereço é `https://financas.diegoukan.com/mcp`. Precisa do contêiner `financas-mcp`, que já vem em `servidor/compose.yml`, e da função publicada.
O token aparece uma vez só, vale para um espaço e pode ser cancelado a qualquer momento.

## 3. Cópia de segurança (antes do primeiro dado real)

Copie `servidor/copia-diaria.sh` para o servidor e rode uma vez:

    chmod +x copia-diaria.sh
    ./copia-diaria.sh /pasta/do/appwrite /pasta/das/copias

Se terminar com "ok", agende para todo dia às 3h com `crontab -e` (a linha pronta está no começo do arquivo).
Guarde as cópias em **outro disco** ou outro computador. O arquivo `.env` vai junto porque ele tem a chave que abre os dados cifrados.

## 4. Publicar o site

1. No CasaOS, abra **App Store > Instalação personalizada > Importar**.
2. Cole o conteúdo de `servidor/compose.yml` e instale.
3. O site responde na porta 8095. O login só funciona pelo endereço com HTTPS do passo 4.
4. Na Cloudflare, aponte `financas.diegoukan.com` para essa porta, do mesmo jeito que o Appwrite. Ligue "Sempre usar HTTPS".
5. No Appwrite, cadastre `financas.diegoukan.com` como plataforma Web.
6. No `.env.local` daqui, preencha `VITE_ENDERECO_DO_APP` com o endereço do site.

No celular, abra o site e escolha "Adicionar à tela inicial". Para atualizar: envie o código ao GitHub, espere a imagem ficar pronta e atualize o app no CasaOS.

## 5. App do Android, com leitura dos avisos do banco

O APK está pronto em `apk/Financas.apk`. Ele já aponta para o seu Appwrite, então precisa do seu usuário (passo 1) para entrar.

1. Mande o arquivo para o celular e abra. O Android vai pedir para permitir a instalação de fora da loja.
2. Entre na conta e abra **Avisos do banco**.
3. Toque em **Permitir no Android**, ligue a permissão e volte ao app.
4. Toque em **Escolher apps** e marque os dos seus bancos.

Se o Android não deixar ligar a permissão, a própria tela explica: dados do app, três pontos, "Permitir configurações restritas".
Alguns celulares (Xiaomi, Samsung, Motorola) encerram apps para poupar bateria. Se os avisos pararem de chegar, tire o Finanças da economia de bateria.

### Gerar uma versão nova

`npm run apk` monta tudo e troca o `apk/Financas.apk`. Instale por cima do anterior, sem desinstalar.
As ferramentas (Java 21, Android SDK e o celular virtual de teste) ficam em `E:\Programas\Android`. Apagar essa pasta remove todas.

### Assinatura

Hoje o APK é assinado com a chave de teste deste PC, que fica em `.android\debug.keystore`, dentro da sua pasta de usuário. Serve para uso da família.
Guarde uma cópia dela: sem a mesma chave, o Android não aceita atualizar, e seria preciso desinstalar e instalar de novo. Seus dados não se perdem, pois ficam no servidor.

Para usar uma chave só sua, crie com o comando abaixo (ele pergunta a senha) e preencha `android/assinatura.properties` com `arquivo=financas.jks`, `nome=financas` e `senha=`:

    E:\Programas\Android\jdk\jdk-21.0.13.1+2\bin\keytool -genkeypair -v -keystore android\financas.jks -alias financas -keyalg RSA -keysize 3072 -validity 10000

## Conferir depois de instalado

- Crie uma conta "Só eu", entre com a sua esposa e veja que ela **não** aparece para ela.
- Lance algo sem internet, feche o app, ligue a internet e abra: o lançamento deve ser enviado.
- Compare com o banco o que foi lido de alguns avisos reais.
