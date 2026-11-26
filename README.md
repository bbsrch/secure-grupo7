# SECURE — Grupo 7

Projeto Integrador de Ciência da Computação (UNINOVE, 2026.2). Portal educativo de segurança digital com verificador de links, simulado individual e uma arena de quiz multiplayer com ranking, usando SQLite.

**Demonstração online:** https://secure-grupo7.onrender.com/ (hospedagem gratuita: o primeiro acesso após um período parado pode levar cerca de um minuto, e partidas e ranking são apagados quando o serviço reinicia).

## O que o projeto tem

- **Portal** (`/`): verificador de links e mensagens suspeitas, simulado individual, teste de senhas e 2FA, orientações sobre golpes, phishing, LGPD e canais de denúncia, e controles de acessibilidade (tamanho da fonte, alto contraste, tema claro/escuro).
- **Arena multiplayer** (`/quiz`): de 2 a 10 jogadores por sala, 5 perguntas por partida, pontuação por acerto e por rapidez, e ranking final.
- **Manual** (`/portal/manual.html`): roteiro de uso do projeto.
- **API de status** (`/api/status`): confirma servidor e banco ativos.

## Tecnologias

Node.js, Express, Socket.IO, SQLite (módulo `node:sqlite`, já incluído no Node), HTML, CSS e JavaScript.

## Requisitos

Node.js **22.13 ou superior**: https://nodejs.org/

## Como executar

### Windows

1. Baixe ou clone o repositório e extraia a pasta.
2. Clique duas vezes em `ABRIR SECURE.bat`. Ele instala as dependências na primeira vez (precisa de internet), inicia o servidor e abre o portal no navegador.
3. Mantenha a janela do servidor aberta. Para encerrar, feche-a.

O `.bat` usa espera de 10 segundos na sala da arena, para facilitar demonstrações.

### Linux, macOS ou terminal

```bash
npm ci
npm start
```

Acesse `http://127.0.0.1:3000/`. Para a espera curta de demonstração:

```bash
TEMPO_ESPERA_MS=10000 npm start
```

Não abra o `index.html` direto no navegador: as páginas dependem do servidor.

## Como testar o multiplayer

1. Abra `http://127.0.0.1:3000/quiz` em duas janelas ou abas.
2. Entre com dois apelidos fictícios (por exemplo, Teste A e Teste B) e escolha o mesmo quiz nas duas.
3. Marque os dois jogadores como prontos e aguarde a contagem.
4. Responda as 5 perguntas nas duas janelas e confira o ranking final.

Cada acerto vale 100 pontos, mais um bônus de até 50 pontos conforme a rapidez da resposta.

## Variáveis de ambiente

Todas são opcionais. Veja `.env.example`.

| Variável | Padrão | Função |
|---|---|---|
| `PORT` | `3000` | Porta do servidor |
| `HOST` | `127.0.0.1` | Endereço de escuta (`0.0.0.0` em hospedagem) |
| `NODE_ENV` | — | Com `production`, a rota de perguntas de desenvolvimento fica desativada |
| `TEMPO_ESPERA_MS` | `180000` | Espera da sala antes da partida |
| `TEMPO_PERGUNTA_MS` | `30000` | Tempo de cada pergunta |
| `INTERVALO_PERGUNTAS_MS` | `3000` | Intervalo entre perguntas |
| `SQLITE_PATH` | `secure.sqlite` na raiz | Caminho do arquivo do banco |

## Banco de dados

O arquivo `secure.sqlite` é criado automaticamente na primeira execução a partir de `banco_sqlite.sql` (13 tabelas, 6 quizzes, 30 perguntas e 120 alternativas). Ele não é versionado (veja `.gitignore`).

## Teste automatizado

`testes/multiplayer.js` simula dois jogadores por Socket.IO e confere perguntas, respostas gravadas, ranking e integridade do banco. Use um banco descartável.

Terminal 1:

```bash
SQLITE_PATH=/tmp/secure-teste.sqlite PORT=43219 TEMPO_ESPERA_MS=100 TEMPO_PERGUNTA_MS=250 INTERVALO_PERGUNTAS_MS=100 node server.js
```

Terminal 2:

```bash
SQLITE_PATH=/tmp/secure-teste.sqlite node testes/multiplayer.js
```

O teste exige o servidor fora do modo `production`.

## Estrutura

```
public/portal/   portal, simulado individual e manual
public/quiz/     arena multiplayer
server.js        Express, Socket.IO, regras de partida e pontuação
banco.js         conexão com o SQLite
banco_sqlite.sql esquema e dados iniciais
testes/          teste automatizado do multiplayer
render.yaml      configuração de deploy no Render
ABRIR SECURE.bat iniciador para Windows
```

## Limites e privacidade

Projeto acadêmico de demonstração. Use apenas apelidos e senhas fictícios.

- O verificador de links é heurístico: não consulta reputação externa, não acessa os links e não garante segurança.
- A arena envia apelidos, respostas e resultados ao servidor.
- Há tokens temporários para impedir o uso de IDs de outros jogadores e um limite global de cadastros por minuto.
- Não houve auditoria completa de segurança. Não use para armazenar dados pessoais ou sensíveis nem como serviço de produção.