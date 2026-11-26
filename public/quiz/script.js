
"use strict";

// ==========================================
// SECURE - FRONTEND MULTIPLAYER
// ==========================================

// TELAS
const cartaoEntrada = document.getElementById("cartaoEntrada");
const cartaoQuizzes = document.getElementById("cartaoQuizzes");
const cartaoEspera = document.getElementById("cartaoEspera");
const cartaoPartida = document.getElementById("cartaoPartida");

// IDENTIFICAÇÃO
const formulario = document.getElementById("formEntrada");
const campoNome = document.getElementById("nome");
const mensagemErro = document.getElementById("mensagemErro");
const botaoEntrar = document.getElementById("botaoEntrar");
const nomeJogador = document.getElementById("nomeJogador");

// LISTA DE QUIZZES
const listaQuizzes = document.getElementById("listaQuizzes");
const erroQuizzes = document.getElementById("erroQuizzes");
const atualizarQuizzes = document.getElementById("atualizarQuizzes");
const voltarIdentificacao = document.getElementById("voltarIdentificacao");

// SALA DE ESPERA
const tituloQuizAtual = document.getElementById("tituloQuizAtual");
const quantidadeOnline = document.getElementById("quantidadeOnline");
const quantidadeProntos = document.getElementById("quantidadeProntos");
const listaParticipantes = document.getElementById("listaParticipantes");
const mensagemEspera = document.getElementById("mensagemEspera");
const botaoPronto = document.getElementById("botaoPronto");
const botaoSairQuiz = document.getElementById("botaoSairQuiz");

// CRONÔMETRO
const areaCronometro = document.getElementById("areaCronometro");
const tempoRestante = document.getElementById("tempoRestante");
const textoCronometro = document.getElementById("textoCronometro");

// PARTIDA
const tituloQuizPartida = document.getElementById("tituloQuizPartida");
const mensagemPartida = document.getElementById("mensagemPartida");

// CONFIGURAÇÕES
const LIMITE_JOGADORES = 10;

// SOCKET.IO
const socket = io();

// ESTADO
let participanteAtual = null;
let quizAtual = null;
let sessaoAtual = null;

let estouPronto = false;
let partidaIniciada = false;
let entrando = false;
let conectando = false;
let alterandoProntidao = false;

let versaoSessao = 0;

// CRONÔMETRO LOCAL
// O servidor decide quando a partida começa.
// Este intervalo apenas desenha o tempo na tela.
let intervaloCronometro = null;
let fimContagemLocal = null;

// ==========================================
// CONTROLE DE TELAS
// ==========================================

function mostrarTela(tela) {
    [
        cartaoEntrada,
        cartaoQuizzes,
        cartaoEspera,
        cartaoPartida,
        document.getElementById("cartaoRanking")
    ].forEach(elemento => {
        elemento.classList.add("escondido");
    });

    tela.classList.remove("escondido");
}

// ==========================================
// REQUISIÇÕES HTTP
// ==========================================

async function requisicao(url, opcoes = {}) {
    const resposta = await fetch(url, opcoes);

    let dados;

    try {
        dados = await resposta.json();
    } catch {
        throw new Error(
            "O servidor retornou uma resposta inválida."
        );
    }

    if (!resposta.ok) {
        throw new Error(
            dados.erro || "Erro de comunicação."
        );
    }

    return dados;
}

// ==========================================
// EVENTOS SOCKET.IO COM CONFIRMAÇÃO
// ==========================================

function enviarEvento(evento, dados) {
    return new Promise((resolve, reject) => {
        if (!socket.connected) {
            reject(new Error(
                "Sem conexão com o servidor."
            ));
            return;
        }

        socket.timeout(8000).emit(
            evento,
            dados,
            (erro, resposta) => {
                if (erro) {
                    reject(new Error(
                        "O servidor não respondeu."
                    ));
                    return;
                }

                if (!resposta?.sucesso) {
                    reject(new Error(
                        resposta?.erro ||
                        "Não foi possível concluir a ação."
                    ));
                    return;
                }

                resolve(resposta);
            }
        );
    });
}

function aguardarConexao() {
    if (socket.connected) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
        const limite = setTimeout(() => {
            socket.off("connect", conectado);
            reject(new Error(
                "Não foi possível conectar ao servidor."
            ));
        }, 8000);

        function conectado() {
            clearTimeout(limite);
            resolve();
        }

        socket.once("connect", conectado);
        socket.connect();
    });
}

// ==========================================
// CRONÔMETRO DE 3 MINUTOS
// ==========================================

function formatarTempo(milissegundos) {
    const segundos = Math.ceil(
        Math.max(0, milissegundos) / 1000
    );

    const minutos = Math.floor(segundos / 60);
    const resto = segundos % 60;

    return (
        String(minutos).padStart(2, "0") +
        ":" +
        String(resto).padStart(2, "0")
    );
}

function desenharCronometro() {
    if (fimContagemLocal === null) {
        return;
    }

    // performance.now() não depende de ajustes
    // manuais no relógio do computador.
    const restante = Math.max(
        0,
        fimContagemLocal - performance.now()
    );

    tempoRestante.textContent =
        formatarTempo(restante);

    if (restante === 0) {
        textoCronometro.textContent =
            "Aguardando confirmação de início do servidor...";

        // Nunca iniciamos a partida apenas
        // porque o relógio visual chegou a zero.
    }
}

function pararCronometro() {
    if (intervaloCronometro !== null) {
        clearInterval(intervaloCronometro);
        intervaloCronometro = null;
    }

    fimContagemLocal = null;

    areaCronometro.classList.add("escondido");
    tempoRestante.textContent = "03:00";
}

function sincronizarCronometro(estado) {
    if (
        !estado.contagem_ativa ||
        estado.restante_ms === null ||
        estado.restante_ms === undefined
    ) {
        pararCronometro();
        return;
    }

    const restante = Number(estado.restante_ms);

    if (!Number.isFinite(restante)) {
        pararCronometro();
        return;
    }

    // O tempo restante vem do servidor.
    // O navegador apenas faz a exibição.
    fimContagemLocal =
        performance.now() + Math.max(0, restante);

    areaCronometro.classList.remove("escondido");

    textoCronometro.textContent =
        "Todos prontos! Aguardando início automático.";

    desenharCronometro();

    if (intervaloCronometro === null) {
        intervaloCronometro = setInterval(
            desenharCronometro,
            250
        );
    }
}

// ==========================================
// 1. IDENTIFICAÇÃO
// ==========================================

formulario.addEventListener("submit", async evento => {
    evento.preventDefault();

    const nome = campoNome.value.trim();

    if (nome.length < 2 || nome.length > 40) {
        mensagemErro.textContent =
            "Digite um nome entre 2 e 40 caracteres.";
        campoNome.focus();
        return;
    }

    mensagemErro.textContent = "";
    botaoEntrar.disabled = true;

    try {
        const resposta = await requisicao(
            "/participantes",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ nome })
            }
        );

        participanteAtual = {
            id: Number(resposta.id),
            nome: resposta.nome, token: resposta.token
        };

        nomeJogador.textContent = resposta.nome;

        mostrarTela(cartaoQuizzes);
        await carregarQuizzes();

    } catch (erro) {
        mensagemErro.textContent = erro.message;

    } finally {
        botaoEntrar.disabled = false;
    }
});

// ==========================================
// 2. LISTAR OS QUIZZES DO SQLITE
// ==========================================

async function carregarQuizzes() {
    atualizarQuizzes.disabled = true;
    erroQuizzes.textContent = "";

    try {
        const quizzes = await requisicao("/api/quizzes");

        if (cartaoQuizzes.classList.contains("escondido")) {
            return;
        }

        listaQuizzes.replaceChildren();

        if (quizzes.length === 0) {
            const aviso = document.createElement("p");
            aviso.className = "descricao";
            aviso.textContent =
                "Nenhum quiz disponível.";

            listaQuizzes.appendChild(aviso);
            return;
        }

        quizzes.forEach(quiz => {
            const card = document.createElement("div");
            card.className = "item-sala";

            const info = document.createElement("div");
            info.className = "info-sala";

            const titulo = document.createElement("h3");
            titulo.textContent = quiz.titulo;

            const descricao = document.createElement("p");
            descricao.className = "status-sala";
            descricao.textContent = "Quiz disponível";

            info.appendChild(titulo);
            info.appendChild(descricao);

            const botao = document.createElement("button");
            botao.type = "button";
            botao.className = "botao-sala";
            botao.textContent = "Jogar →";

            botao.addEventListener("click", () => {
                entrarNoQuiz(quiz, botao);
            });

            card.appendChild(info);
            card.appendChild(botao);

            listaQuizzes.appendChild(card);
        });

    } catch (erro) {
        erroQuizzes.textContent = erro.message;

    } finally {
        atualizarQuizzes.disabled = false;
    }
}

atualizarQuizzes.addEventListener(
    "click",
    carregarQuizzes
);

// ==========================================
// 3. ENTRAR EM UM QUIZ
// ==========================================

async function entrarNoQuiz(quiz, botao) {
    if (entrando || !participanteAtual) {
        return;
    }

    entrando = true;

    botao.disabled = true;
    botao.textContent = "Entrando...";
    erroQuizzes.textContent = "";

    try {
        const resposta = await requisicao(
            `/api/quizzes/${quiz.id}/entrar`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    participante_id: participanteAtual.id, token: participanteAtual.token
                })
            }
        );

        quizAtual = {
            id: Number(quiz.id),
            titulo: quiz.titulo
        };

        sessaoAtual = {
            id: Number(resposta.sessao_id)
        };

        versaoSessao++;
        partidaIniciada = false;
        estouPronto = false;

        tituloQuizAtual.textContent = quiz.titulo;
        quantidadeOnline.textContent = "0 de 10";
        quantidadeProntos.textContent = "0 de 0";

        listaParticipantes.replaceChildren();

        botaoPronto.disabled = true;
        botaoPronto.textContent = "Estou pronto ✓";

        pararCronometro();

        mensagemEspera.textContent =
            "Conectando à sessão multiplayer...";

        mostrarTela(cartaoEspera);
        await conectarNaSessao();

    } catch (erro) {
        if (sessaoAtual) {
            mensagemEspera.textContent = erro.message;
        } else {
            erroQuizzes.textContent = erro.message;
            botao.disabled = false;
            botao.textContent = "Jogar →";
        }

    } finally {
        entrando = false;
    }
}

// ==========================================
// 4. CONECTAR AO SOCKET.IO
// ==========================================

async function conectarNaSessao() {
    if (
        !sessaoAtual ||
        !participanteAtual ||
        partidaIniciada ||
        conectando
    ) {
        return;
    }

    conectando = true;

    const sessaoId = sessaoAtual.id;
    const participanteId = participanteAtual.id;
    const versao = versaoSessao;

    try {
        await aguardarConexao();

        if (
            versao !== versaoSessao ||
            sessaoAtual?.id !== sessaoId
        ) {
            return;
        }

        const resposta = await enviarEvento(
            "quiz:entrar",
            {
                sessao_id: sessaoId,
                participante_id: participanteId, token: participanteAtual.token
            }
        );

        if (
            versao !== versaoSessao ||
            sessaoAtual?.id !== sessaoId
        ) {
            return;
        }

        atualizarEstado(resposta.estado);

    } catch (erro) {
        if (
            versao === versaoSessao &&
            sessaoAtual?.id === sessaoId
        ) {
            mensagemEspera.textContent = erro.message;
            botaoPronto.disabled = true;
        }

    } finally {
        conectando = false;
    }
}

// ==========================================
// 5. ATUALIZAR JOGADORES E PRONTIDÃO
// ==========================================

function atualizarEstado(estado) {
    if (
        !sessaoAtual ||
        Number(estado.sessao_id) !== sessaoAtual.id ||
        partidaIniciada
    ) {
        return;
    }

    const jogadores = Array.isArray(estado.jogadores)
        ? estado.jogadores
        : [];

    const online = Number(estado.online) || 0;
    const prontos = Number(estado.prontos) || 0;

    quantidadeOnline.textContent =
        `${online} de ${LIMITE_JOGADORES}`;

    quantidadeProntos.textContent =
        `${prontos} de ${online}`;

    listaParticipantes.replaceChildren();

    jogadores.forEach(jogador => {
        const card = document.createElement("div");
        card.className = "item-sala";

        const info = document.createElement("div");
        info.className = "info-sala";

        const nome = document.createElement("h3");

        const souEu =
            Number(jogador.id) === participanteAtual?.id;

        nome.textContent = souEu
            ? `${jogador.nome} (você)`
            : jogador.nome;

        const status = document.createElement("p");
        status.className = "status-sala";
        status.textContent = jogador.pronto
            ? "✓ Pronto"
            : "Aguardando confirmação";

        info.appendChild(nome);
        info.appendChild(status);

        card.appendChild(info);
        listaParticipantes.appendChild(card);
    });

    const meuRegistro = jogadores.find(
        jogador =>
            Number(jogador.id) === participanteAtual?.id
    );

    estouPronto = Boolean(meuRegistro?.pronto);

    botaoPronto.textContent = estouPronto
        ? "Cancelar prontidão"
        : "Estou pronto ✓";

    if (!alterandoProntidao) {
        botaoPronto.disabled =
            !socket.connected || !meuRegistro;
    }

    // Sincroniza o cronômetro com o servidor.
    sincronizarCronometro(estado);

    if (estado.contagem_ativa) {
        mensagemEspera.textContent =
            "Todos estão prontos! Aguarde a contagem regressiva.";

    } else if (online < 2) {
        mensagemEspera.textContent =
            "Aguardando pelo menos 2 jogadores.";

    } else {
        mensagemEspera.textContent =
            `${prontos} de ${online} jogadores prontos.`;
    }
}

// ==========================================
// 6. BOTÃO ESTOU PRONTO
// ==========================================

botaoPronto.addEventListener("click", async () => {
    if (
        !sessaoAtual ||
        !participanteAtual ||
        partidaIniciada ||
        alterandoProntidao
    ) {
        return;
    }

    alterandoProntidao = true;
    botaoPronto.disabled = true;

    try {
        const resposta = await enviarEvento(
            "quiz:pronto",
            {
                pronto: !estouPronto
            }
        );

        estouPronto = resposta.pronto;

        botaoPronto.textContent = estouPronto
            ? "Cancelar prontidão"
            : "Estou pronto ✓";

    } catch (erro) {
        mensagemEspera.textContent = erro.message;

    } finally {
        alterandoProntidao = false;

        if (
            !partidaIniciada &&
            socket.connected &&
            sessaoAtual
        ) {
            botaoPronto.disabled = false;
        }
    }
});

// ==========================================
// 7. EVENTOS EM TEMPO REAL
// ==========================================

socket.on("quiz:estado", estado => {
    atualizarEstado(estado);
});

socket.on("quiz:iniciado", dados => {
    if (
        !sessaoAtual ||
        Number(dados.sessao_id) !== sessaoAtual.id
    ) {
        return;
    }

    partidaIniciada = true;

    pararCronometro();
    botaoPronto.disabled = true;

    tituloQuizPartida.textContent =
        quizAtual?.titulo || "Quiz SECURE";

    mensagemPartida.textContent =
        dados.mensagem ||
        "A partida começou!";

    mostrarTela(cartaoPartida);
});

// Reconexão com o servidor
socket.on("connect", () => {
    console.log("Socket conectado:", socket.id);

    if (sessaoAtual && !partidaIniciada) {
        conectarNaSessao();
    }
});

socket.on("disconnect", () => {
    console.log("Conexão interrompida.");

    pararCronometro();

    if (sessaoAtual && !partidaIniciada) {
        botaoPronto.disabled = true;

        mensagemEspera.textContent =
            "Conexão perdida. Tentando reconectar...";
    }
});

// ==========================================
// 8. SAIR DO QUIZ
// ==========================================

botaoSairQuiz.addEventListener("click", async () => {
    if (!sessaoAtual || partidaIniciada) {
        return;
    }

    versaoSessao++;

    botaoSairQuiz.disabled = true;
    botaoPronto.disabled = true;

    pararCronometro();

    if (socket.connected) {
        socket.emit("quiz:sair");
    }

    sessaoAtual = null;
    quizAtual = null;
    estouPronto = false;

    mostrarTela(cartaoQuizzes);

    await carregarQuizzes();

    botaoSairQuiz.disabled = false;
});

// ==========================================
// 9. VOLTAR PARA IDENTIFICAÇÃO
// ==========================================

voltarIdentificacao.addEventListener("click", () => {
    versaoSessao++;

    pararCronometro();

    participanteAtual = null;
    sessaoAtual = null;
    quizAtual = null;

    campoNome.value = "";
    mensagemErro.textContent = "";
    erroQuizzes.textContent = "";

    mostrarTela(cartaoEntrada);
    campoNome.focus();
});

// ==========================================
// INICIALIZAÇÃO
// ==========================================

pararCronometro();
mostrarTela(cartaoEntrada);

console.log("SECURE Multiplayer atualizado.");

// Perguntas, respostas e ranking: eventos reais do servidor.
const porId = id => document.getElementById(id);
let timerPergunta = null;
let perguntaEmTela = null;
function pararTimerPergunta() { clearInterval(timerPergunta); timerPergunta = null; }
function bloquearAlternativas() { porId("alternativasPergunta").querySelectorAll("button").forEach(b => b.disabled = true); }
function mesmaSessao(dados) { return sessaoAtual && Number(dados.sessao_id) === sessaoAtual.id; }
socket.on("quiz:pergunta", dados => {
    if (!mesmaSessao(dados)) return;
    partidaIniciada = true;
    pararCronometro(); pararTimerPergunta();
    perguntaEmTela = dados.id;
    tituloQuizPartida.textContent = quizAtual?.titulo || "Quiz SECURE";
    porId("progressoPergunta").textContent = `PERGUNTA ${dados.numero} DE ${dados.total}`;
    porId("enunciadoPergunta").textContent = dados.enunciado;
    mensagemPartida.textContent = "Escolha uma alternativa.";
    const area = porId("alternativasPergunta"); area.replaceChildren();
    for (const alternativa of dados.alternativas) {
        const botao = document.createElement("button"); botao.type = "button";
        botao.textContent = `${alternativa.letra}. ${alternativa.texto}`;
        botao.addEventListener("click", async () => {
            bloquearAlternativas(); botao.classList.add("escolhida");
            mensagemPartida.textContent = "Registrando resposta...";
            try {
                await enviarEvento("quiz:responder", {pergunta_id:dados.id, alternativa_id:alternativa.id});
                if (perguntaEmTela === dados.id) mensagemPartida.textContent = "Resposta registrada! Aguarde a próxima pergunta.";
            } catch (erro) {
                if (perguntaEmTela === dados.id) mensagemPartida.textContent = erro.message;
            }
        }); area.appendChild(botao);
    }
    const fim = performance.now() + Math.max(0, dados.termina_em - Date.now());
    const atualizar = () => {
        const restante = Math.max(0, fim - performance.now());
        porId("relogioPergunta").textContent = `${Math.ceil(restante/1000)}s`;
        porId("barraPergunta").value = 100 * Math.min(1, restante/dados.duracao_ms);
        if (!restante) { bloquearAlternativas(); pararTimerPergunta(); }
    };
    mostrarTela(cartaoPartida); timerPergunta = setInterval(atualizar,100); atualizar();
});
socket.on("quiz:pergunta_encerrada", dados => {
    if (!mesmaSessao(dados) || perguntaEmTela !== dados.pergunta_id) return;
    pararTimerPergunta(); bloquearAlternativas(); perguntaEmTela = null;
    porId("relogioPergunta").textContent = "0s"; porId("barraPergunta").value = 0;
    mensagemPartida.textContent = "Tempo encerrado. Preparando próxima etapa...";
});
socket.on("quiz:finalizado", dados => {
    if (!mesmaSessao(dados)) return;
    pararTimerPergunta(); perguntaEmTela = null;
    const ranking = dados.ranking || [];
    const meu = ranking.find(p => Number(p.id) === participanteAtual?.id);
    porId("resumoRanking").textContent = meu ? `${meu.nome}, você terminou em ${meu.posicao}º lugar com ${meu.pontos} pontos e ${meu.acertos} acerto(s)!` : "Partida encerrada!";
    const podio = porId("podioRanking"); podio.replaceChildren();
    for (const p of ranking.slice(0,3)) {
        const item = document.createElement("div"); item.className = `podio-item lugar-${p.posicao}`;
        const medalha = document.createElement("span"); medalha.textContent = ["🥇","🥈","🥉"][p.posicao-1];
        const nome = document.createElement("strong"); nome.textContent = p.nome;
        const pts = document.createElement("small"); pts.textContent = `${p.pontos} pts`;
        item.append(medalha,nome,pts); podio.appendChild(item);
    }
    const lista = porId("listaRanking"); lista.replaceChildren();
    for (const p of ranking) {
        const item = document.createElement("li");
        const nome = document.createElement("strong"); nome.textContent = `${p.posicao}º · ${p.nome}${Number(p.id) === participanteAtual?.id ? " (você)" : ""}`;
        const detalhe = document.createElement("span"); detalhe.textContent = `${p.pontos} pts · ${p.acertos} acerto(s) · ${(p.tempo_total_ms/1000).toFixed(1)}s`;
        item.append(nome,detalhe); lista.appendChild(item);
    }
    mostrarTela(porId("cartaoRanking"));
});
porId("jogarNovamente").addEventListener("click", async () => {
    await new Promise(resolve => socket.timeout(2000).emit("quiz:sair", {}, () => resolve()));
    versaoSessao++; sessaoAtual = null; quizAtual = null; estouPronto = false; partidaIniciada = false;
    mostrarTela(cartaoQuizzes); await carregarQuizzes();
});
socket.on("quiz:aviso", dados => { if (!partidaIniciada) mensagemEspera.textContent = dados.mensagem || "Aviso da sala."; });
socket.on("disconnect", () => { if (partidaIniciada && perguntaEmTela !== null) { bloquearAlternativas(); mensagemPartida.textContent = "Conexão perdida. Não foi possível continuar esta partida."; } });
