<div align="center">
  <h1>Aurora</h1>
  <p>Planeje a semana num quadro e o dia hora a hora. Roda no seu Windows, sem conta e sem nuvem.</p>
  <p>
    <a href="https://github.com/alef-nunesmonteiro/aurora/releases/latest">Baixar</a>
    ·
    <a href="#instalar-pelo-código">Instalar pelo código</a>
    ·
    <a href="#assistente-opcional">Assistente</a>
    ·
    <a href="#mcp-claude-mexendo-no-seu-quadro">MCP</a>
  </p>
  <a href="./LICENSE"><img alt="Licença AGPL-3.0" src="https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-purple"></a>
  <img alt="Windows" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4">
  <img alt="Node 24" src="https://img.shields.io/badge/Node-24-339933">
</div>

---

O Aurora organiza a semana num quadro (Entrada, um dia por coluna, Aguardando, Backlog,
Feito) e o dia numa agenda por hora. Tudo fica no seu computador: o banco de dados é
local e não precisa de conta em nenhum serviço.

> **Estado atual:** versão de uso pessoal, em desenvolvimento. Funciona no Windows.
> Mac e Linux não foram testados.

## O que ele faz

**Semana**

- Uma coluna para cada dia (`Seg 07/12`, `Ter 08/12`…), além de Entrada, Aguardando,
  Backlog e Feito.
- Cada card tem status: Pendente, Fazendo ou Feito. Card com horário aparece como Agendado.
- No domingo às 20h a semana vira sozinha. O que sobrou fica esperando sua decisão.
  Nenhum card muda de dia sozinho.
- Card que ficou parado mais de 14 dias vai para o topo do Backlog.
- Relatório da semana: o que foi entregue, o que atrasou e por quê.

**Dia**

- **Planejar o dia:** ao abrir o app, você decide o que ficou de ontem, escolhe o que entra
  hoje e encaixa tudo nos horários livres.
- **Hoje:** mostra o card de agora e os próximos dois. O que passou do horário pede uma
  decisão: entreguei, mais tarde, outro dia, Backlog ou largar (desistir do card).
- **Planejador:** a semana por hora. Arraste um card para marcar horário, puxe a borda do card
  para mudar a duração.
- **Encerrar o dia:** depois do último card agendado do dia, você marca o que entregou e decide o que
  fazer com o que ficou pendente.
- **Sequência:** conta quantos dias seguidos você encerrou.
- **Modo Hardcore (opcional):** se o dia atrasar, o app trava até você entregar um card.
  No domingo, mostra o que atrasou a semana e o que mudar.

**Rotina e lembretes**

- Rotinas fixas por período do dia (manhã, tarde, noite) com 12 semanas de histórico.
- Avisos do Windows sobre o dia, com botões para responder direto do aviso.

**App de desktop**

- Janela própria, sem barra do navegador, com ícone na bandeja.
- Janela flutuante com o dia, que fica por cima dos outros programas.
- Atalho global `Ctrl` + `Alt` + `K` para abrir.

**Herdado do Kan**

- Quadros, listas, etiquetas, checklists, comentários e histórico de cada card.
- Importação de quadros do Trello.
- Espaços de trabalho com membros e permissões.

## Baixar e instalar

Precisa de Windows 10 ou 11 (64 bits). Não precisa instalar mais nada.

1. Abra a [última versão](https://github.com/alef-nunesmonteiro/aurora/releases/latest).
2. Baixe o `Aurora-Setup-x.y.z.exe` (uns 170 MB).
3. Abra o arquivo. O Windows pode mostrar "O Windows protegeu o computador", porque o
   exe não tem assinatura digital paga. Clique em **Mais informações → Executar assim
   mesmo**.
4. A instalação é sozinha, sem perguntas: em alguns segundos o Aurora abre.
5. Clique em **Criar conta**, preencha nome, e-mail e senha, e depois dê um nome ao seu
   espaço de trabalho. O e-mail serve só para entrar; nada é enviado para ele.

O que acontece no seu computador:

- O app fica em `%LOCALAPPDATA%\Programs\Aurora`, com atalho no menu Iniciar e na área de
  trabalho. Não precisa ser administrador.
- Seus dados ficam em `%APPDATA%\Aurora` (banco em `pgdata`, registros em `logs`). Nada
  vai para a internet.
- Na primeira vez ele demora uns 15 segundos para abrir, porque cria o banco. Depois
  abre em 1 ou 2 segundos.
- Fechar a janela deixa o Aurora na bandeja, perto do relógio. Para sair de vez, clique
  com o botão direito no ícone da bandeja.
- Ele usa as portas `3000` e `4000` do computador, só para ele mesmo. Se outro programa
  estiver usando essas portas, o Aurora não abre.
- Para desinstalar: **Configurações → Aplicativos → Aurora → Desinstalar**. Seus dados
  em `%APPDATA%\Aurora` continuam lá; apague a pasta se quiser começar do zero.
- Versão nova: baixe o exe da nova versão e instale por cima. Seus dados continuam.

Para importar do Trello, clique em **Trazer do Trello**: uma janela do Trello abre dentro
do app, você autoriza a leitura e escolhe os quadros. O assistente local só funciona com
o Ollama instalado (veja [Assistente](#assistente-opcional)).

## Instalar pelo código

### O que instalar antes

| Programa                                | Versão                 | Para quê                     | Como instalar                                                        |
| --------------------------------------- | ---------------------- | ---------------------------- | -------------------------------------------------------------------- |
| [Git](https://git-scm.com/download/win) | qualquer recente       | baixar o código              | `winget install Git.Git`                                             |
| [Node.js](https://nodejs.org)           | **24** (veja `.nvmrc`) | rodar a API e o site         | `winget install CoreyButler.NVMforWindows` e depois `nvm install 24` |
| [pnpm](https://pnpm.io)                 | **9.14.2**             | instalar as dependências     | `npm install -g pnpm@9.14.2`                                         |
| [Ollama](https://ollama.com)            | opcional               | assistente rodando no seu PC | `winget install Ollama.Ollama`                                       |

> A API **não funciona no Node 22** (dá erro de `ZodResponse requires @nestjs/swagger`).
> Use o Node 24.

### Passo a passo

```powershell
git clone https://github.com/alef-nunesmonteiro/aurora.git
cd aurora
pnpm install
Copy-Item .env.example .env
```

Abra o `.env` e preencha pelo menos estas três linhas:

```ini
NEXT_PUBLIC_BASE_URL=http://localhost:3000
BETTER_AUTH_SECRET=uma-frase-aleatoria-com-32-caracteres-ou-mais
PGLITE_DATA_DIR=C:\aurora-data\pgdata
```

- `BETTER_AUTH_SECRET` protege o login. Gere um texto aleatório, por exemplo com
  `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")` no PowerShell.
- `PGLITE_DATA_DIR` é a pasta onde ficam seus dados. Use um caminho completo, sem atalho
  nem link simbólico. Sem `POSTGRES_URL` o app usa esse banco embutido.

Depois suba o app:

```powershell
.\tooling\windows\start-kan.ps1
```

Ele compila e sobe a API em `http://localhost:4000` e o site em `http://localhost:3000`.
A primeira vez demora alguns minutos; depois abre rápido. Os logs ficam em
`%LOCALAPPDATA%\kan\logs`.

Abra `http://localhost:3000`, crie sua conta e pronto.

### Abrir sozinho quando o Windows liga

```powershell
.\tooling\windows\install-kan-startup.ps1
```

Cria uma tarefa agendada que sobe o app no login. Para remover:
`.\tooling\windows\install-kan-startup.ps1 -Uninstall`. Para parar o app:
`.\tooling\windows\stop-kan.ps1`.

### App de desktop a partir do código

```powershell
.\tooling\windows\install-aurora-desktop.ps1
```

Compila a janela de desktop e põe o atalho **Aurora** no menu Iniciar. Rode de novo
depois de atualizar o código.

## Assistente (opcional)

O Aurora tem um painel de chat que lê e move seus cards. Ele funciona de dois jeitos,
e você pode usar os dois:

**Local, com Ollama (grátis, sem internet)**

```powershell
ollama pull qwen3:4b
```

Com o Ollama aberto, o painel já responde. Para usar outro modelo, mude
`ASSISTANT_MODEL` no `.env`.

**Com Claude (respostas melhores; precisa de internet e créditos)**

- Clique em **Entrar com Claude** no painel. O navegador abre, você autoriza e pronto.
  Precisa de créditos no [Console da Anthropic](https://console.anthropic.com).
- Ou coloque uma chave em `ANTHROPIC_API_KEY` no `.env`.

Sem internet, ele volta para o modelo local sozinho. `ASSISTANT_PROVIDER=ollama` deixa
sempre no local.

Sem Ollama e sem Claude, o resto do app funciona normal; só o painel avisa que o modelo
está desligado.

## MCP: Claude mexendo no seu quadro

O Aurora tem um servidor MCP embutido. Com ele, o Claude (Code, Desktop ou Cowork) cria,
move, agenda e conclui cards, planeja e encerra o dia.

1. No Aurora, vá em **Configurações → API** e gere uma chave.
2. Adicione no seu cliente MCP:

```json
{
  "mcpServers": {
    "aurora": {
      "type": "http",
      "url": "http://localhost:3000/api/v1/mcp",
      "headers": { "Authorization": "Bearer SUA_CHAVE" }
    }
  }
}
```

No Claude Code, dá para fazer pelo terminal:

```powershell
claude mcp add --transport http aurora http://localhost:3000/api/v1/mcp --header "Authorization: Bearer SUA_CHAVE"
```

Nunca commite a chave nem cole ela em lugar público.

## Problemas comuns

| O que aparece                          | O que fazer                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| Porta 3000 ou 4000 ocupada             | Outro programa está usando. Feche ou rode `.\tooling\windows\stop-kan.ps1`.        |
| `ZodResponse requires @nestjs/swagger` | Você está no Node 22. Troque para o 24: `nvm use 24`.                              |
| `Invalid origin` no login              | Falta o `.env` ou o `NEXT_PUBLIC_BASE_URL` não bate com o endereço que você abriu. |
| Banco não abre                         | `PGLITE_DATA_DIR` precisa de caminho completo, sem atalho ou link simbólico.       |
| Tela preta no desktop                  | O site ainda está compilando. Espere ou veja os logs em `%LOCALAPPDATA%\kan\logs`. |

## Para quem mexe no código

```powershell
pnpm dev          # tudo em modo de desenvolvimento
pnpm lint         # padrão de código
pnpm typecheck    # tipos
pnpm test         # testes
pnpm db:migrate   # aplica as migrations no banco
```

Para gerar o instalador (`Aurora-Setup-x.y.z.exe` em `%LOCALAPPDATA%\aurora-build\release`):

```powershell
.\tooling\windows\build-installer.ps1
```

A versão vem de `apps/desktop/package.json`. O exe é gerado fora de Documentos porque o
Acesso Controlado a Pastas do Windows bloqueia o instalador recém-criado de gravar lá.

- Monorepo com [Turborepo](https://turbo.build): `apps/web` (Next.js), `apps/api`
  (NestJS), `apps/desktop` (Electron) e pacotes em `packages/`.
- Banco com [Drizzle ORM](https://orm.drizzle.team) sobre PGLite (Postgres embutido) ou
  Postgres.
- Commits no padrão [Conventional Commits](https://www.conventionalcommits.org):
  `feat:`, `fix:`, `chore:`, `docs:`.
- Toda função nova precisa de uma tool no MCP (`apps/api/src/modules/mcp/tools/`).
- Os padrões completos estão no [AGENTS.md](./AGENTS.md).

## Versões

Cada versão tem uma tag `vX.Y.Z` e uma página em
[Releases](https://github.com/alef-nunesmonteiro/aurora/releases) com o que mudou e o
instalador.

## Contribuições

Este é um projeto pessoal. O código é aberto para você ler, baixar e usar, mas não
estou aceitando pull requests. Achou um problema? Abra uma issue.

## Créditos e licença

O Aurora é um fork do [Kan](https://github.com/kanbn/kan), quadro de tarefas de código
aberto feito pela equipe do Kan e colaboradores. Muito do que tem aqui veio de lá.

Como o Kan, o Aurora é distribuído sob a licença
[GNU AGPL-3.0](./LICENSE). Na prática: você pode usar, estudar e modificar, mas se
distribuir uma versão modificada (ou oferecer ela pela internet), precisa liberar o
código-fonte sob a mesma licença.
