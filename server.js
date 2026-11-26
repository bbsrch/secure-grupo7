
require("dotenv").config();

const express = require("express");
const { criarBanco } = require("./banco.js");
const http = require("http");
const path = require("path");
const crypto = require("node:crypto");
const chaveDemonstracao = crypto.randomBytes(32);
const tokenDe = id => crypto.createHmac("sha256", chaveDemonstracao).update(String(id)).digest("hex");
function tokenValido(id, token) { return typeof token === "string" && /^[a-f0-9]{64}$/.test(token) && crypto.timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(tokenDe(id), "hex")); }
const { Server } = require("socket.io");

// ==========================================
// SECURE - CONFIGURAÇÕES
// ==========================================

const app = express();
const servidor = http.createServer(app);
const io = new Server(servidor);

const PORT = process.env.PORT || 3000;
const LIMITE_JOGADORES = 10;
const MINIMO_PARA_INICIAR = 2;
const TEMPO_ESPERA_MS = Number(process.env.TEMPO_ESPERA_MS) || 3 * 60 * 1000;
const TEMPO_PERGUNTA_MS = Number(process.env.TEMPO_PERGUNTA_MS) || 30 * 1000;
const INTERVALO_PERGUNTAS_MS = Number(process.env.INTERVALO_PERGUNTAS_MS) || 3000;

app.disable("x-powered-by");
app.use(express.json({limit:"8kb"}));
app.use((req,res,next) => { res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "no-referrer"); next(); });
// Limite global simples contra cadastro automatizado em demonstrações públicas.
let cadastros = 0, janelaCadastro = Date.now();
app.use("/participantes", (req,res,next) => {
    if (Date.now()-janelaCadastro > 60000) { cadastros=0; janelaCadastro=Date.now(); }
    if (req.method === "POST" && ++cadastros > 60) return res.status(429).json({erro:"Muitas tentativas; aguarde um minuto."});
    next();
});

// Portal como entrada; quiz original em /quiz.
app.use("/portal", express.static(path.join(__dirname, "public", "portal")));
app.use("/quiz", express.static(path.join(__dirname, "public", "quiz")));
app.get("/quiz", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "quiz", "index.html"));
});
app.get(["/", "/portal"], (req,res) => res.sendFile(path.join(__dirname,"public","portal","index.html")));

// ==========================================
// SQLITE
// ==========================================

const banco = criarBanco();

// ==========================================
// ESTADO MULTIPLAYER
// ==========================================

const sessoesOnline = new Map();
const cronometros = new Map();
const partidas = new Map();
const bloqueios = new Map();

const idValido = valor =>
    Number.isSafeInteger(valor) && valor > 0;

const salaSocket = id => `quiz:${id}`;

async function comBloqueio(chave, tarefa) {
    const anterior =
        bloqueios.get(chave) || Promise.resolve();

    let liberar;

    const atual = new Promise(resolve => {
        liberar = resolve;
    });

    bloqueios.set(chave, atual);

    await anterior;

    try {
        return await tarefa();
    } finally {
        liberar();

        if (bloqueios.get(chave) === atual) {
            bloqueios.delete(chave);
        }
    }
}

function jogadoresDaSessao(sessaoId) {
    return sessoesOnline.get(Number(sessaoId));
}

function totalOnline(sessaoId) {
    return jogadoresDaSessao(sessaoId)?.size || 0;
}

function estadoDaSessao(sessaoId) {
    const jogadores = jogadoresDaSessao(sessaoId);

    const lista = jogadores
        ? [...jogadores.entries()].map(([id, jogador]) => ({
            id,
            nome: jogador.nome,
            pronto: jogador.pronto
        }))
        : [];

    const prontos = lista.filter(
        jogador => jogador.pronto
    ).length;

    const contagem = cronometros.get(sessaoId);

    return {
        sessao_id: sessaoId,
        online: lista.length,
        capacidade: LIMITE_JOGADORES,
        prontos,

        todos_prontos:
            lista.length >= MINIMO_PARA_INICIAR &&
            prontos === lista.length,

        jogadores: lista,

        contagem_ativa: Boolean(contagem),

        inicio_previsto_em:
            contagem?.terminaEm ?? null,

        restante_ms: contagem
            ? Math.max(
                0,
                contagem.terminaEm - Date.now()
            )
            : null,

        tempo_espera_ms: TEMPO_ESPERA_MS
    };
}

function publicarEstado(sessaoId) {
    io.to(salaSocket(sessaoId)).emit(
        "quiz:estado",
        estadoDaSessao(sessaoId)
    );

    io.emit("quizzes:atualizar");
}

// ==========================================
// BUSCAR PERGUNTAS DO SQLITE
// ==========================================

async function buscarPerguntas(quizId) {
    const [linhas] = await banco.execute(`
        SELECT
            p.id AS pergunta_id,
            p.enunciado,
            a.id AS alternativa_id,
            a.texto,
            a.correta
        FROM quizzes q
        JOIN perguntas p
            ON p.tema_id = q.tema_id
        JOIN alternativas a
            ON a.pergunta_id = p.id
        WHERE q.id = ?
          AND q.ativo = TRUE
        ORDER BY p.id, a.id
    `, [quizId]);

    const mapa = new Map();

    for (const linha of linhas) {
        if (!mapa.has(linha.pergunta_id)) {
            mapa.set(linha.pergunta_id, {
                id: linha.pergunta_id,
                enunciado: linha.enunciado,
                alternativas: [],
                corretas: 0
            });
        }

        const pergunta = mapa.get(linha.pergunta_id);

        pergunta.alternativas.push({
            id: linha.alternativa_id,
            texto: linha.texto
        });

        if (Number(linha.correta) === 1) {
            pergunta.corretas++;
        }
    }

    return [...mapa.values()]
        .filter(pergunta =>
            pergunta.alternativas.length === 4 &&
            pergunta.corretas === 1
        )
        .map(({ corretas, ...pergunta }) => pergunta);
}

// Não envia o gabarito ao navegador.
function perguntaPublica(
    pergunta,
    indice,
    total,
    terminaEm
) {
    return {
        id: pergunta.id,
        numero: indice + 1,
        total,
        enunciado: pergunta.enunciado,

        alternativas: pergunta.alternativas.map(
            (alternativa, i) => ({
                id: alternativa.id,
                letra: "ABCD"[i],
                texto: alternativa.texto
            })
        ),

        duracao_ms: TEMPO_PERGUNTA_MS,
        termina_em: terminaEm
    };
}

// ==========================================
// CRONÔMETRO DE 3 MINUTOS
// ==========================================

function cancelarContagem(sessaoId) {
    const contagem = cronometros.get(sessaoId);

    if (!contagem) {
        return;
    }

    clearTimeout(contagem.timer);
    cronometros.delete(sessaoId);

    console.log(
        `Contagem cancelada: sessão ${sessaoId}`
    );
}

// Chamada dentro do bloqueio da sessão.
async function verificarInicio(sessaoId) {
    const estado = estadoDaSessao(sessaoId);

    if (!estado.todos_prontos) {
        cancelarContagem(sessaoId);
        publicarEstado(sessaoId);
        return;
    }

    if (cronometros.has(sessaoId)) {
        publicarEstado(sessaoId);
        return;
    }

    const [sessoes] = await banco.execute(`
        SELECT quiz_id, status
        FROM sessoes_quiz
        WHERE id = ?
    `, [sessaoId]);

    if (
        !sessoes.length ||
        sessoes[0].status !== "aguardando"
    ) {
        return;
    }

    const perguntas = await buscarPerguntas(
        sessoes[0].quiz_id
    );

    if (perguntas.length === 0) {
        publicarEstado(sessaoId);

        io.to(salaSocket(sessaoId)).emit(
            "quiz:aviso",
            {
                mensagem:
                    "Este quiz ainda não possui perguntas completas."
            }
        );

        return;
    }

    const contagem = {
        terminaEm: Date.now() + TEMPO_ESPERA_MS,
        timer: null
    };

    cronometros.set(sessaoId, contagem);
    publicarEstado(sessaoId);

    console.log(
        `Contagem iniciada: sessão ${sessaoId} - ${TEMPO_ESPERA_MS / 1000}s`
    );

    contagem.timer = setTimeout(async () => {
        try {
            await comBloqueio(
                `sessao:${sessaoId}`,
                async () => {
                    if (
                        cronometros.get(sessaoId) !==
                        contagem
                    ) {
                        return;
                    }

                    if (
                        !estadoDaSessao(sessaoId)
                            .todos_prontos
                    ) {
                        cancelarContagem(sessaoId);
                        publicarEstado(sessaoId);
                        return;
                    }

                    const [alteracao] =
                        await banco.execute(`
                            UPDATE sessoes_quiz
                            SET
                                status = 'em_andamento',
                                iniciada_em = CURRENT_TIMESTAMP
                            WHERE id = ?
                              AND status = 'aguardando'
                        `, [sessaoId]);

                    cancelarContagem(sessaoId);

                    if (alteracao.affectedRows !== 1) {
                        return;
                    }

                    const participantes = [
                        ...(
                            jogadoresDaSessao(sessaoId)
                                ?.keys() || []
                        )
                    ];

                    partidas.set(sessaoId, {
                        quizId: sessoes[0].quiz_id,
                        perguntas,
                        participantes:
                            new Set(participantes),
                        indice: -1,
                        comecouEm: null,
                        terminaEm: null,
                        respondidos: new Set(),
                        timer: null
                    });

                    io.to(salaSocket(sessaoId)).emit(
                        "quiz:iniciado",
                        {
                            sessao_id: sessaoId,
                            mensagem:
                                "A contagem terminou! A partida começou."
                        }
                    );

                    await iniciarProximaPergunta(
                        sessaoId
                    );

                    io.emit("quizzes:atualizar");
                }
            );
        } catch (erro) {
            console.error(
                "Erro ao iniciar partida:",
                erro
            );
        }
    }, TEMPO_ESPERA_MS);
}

// ==========================================
// CONTROLE DE PERGUNTAS
// ==========================================

// Chamada dentro do bloqueio da sessão.
async function iniciarProximaPergunta(sessaoId) {
    const partida = partidas.get(sessaoId);

    if (!partida) {
        return;
    }

    partida.indice++;
    partida.respondidos = new Set();

    if (
        partida.indice >= partida.perguntas.length
    ) {
        await encerrarPartida(sessaoId);
        return;
    }

    const pergunta =
        partida.perguntas[partida.indice];

    partida.comecouEm = Date.now();

    partida.terminaEm =
        partida.comecouEm + TEMPO_PERGUNTA_MS;

    io.to(salaSocket(sessaoId)).emit(
        "quiz:pergunta",
        {
            sessao_id: sessaoId,

            ...perguntaPublica(
                pergunta,
                partida.indice,
                partida.perguntas.length,
                partida.terminaEm
            )
        }
    );

    console.log(
        `Sessão ${sessaoId}: pergunta ${partida.indice + 1}`
    );

    partida.timer = setTimeout(async () => {
        try {
            await comBloqueio(
                `sessao:${sessaoId}`,
                async () => {
                    if (
                        partidas.get(sessaoId) !==
                        partida
                    ) {
                        return;
                    }

                    await registrarAusencias(
                        sessaoId,
                        partida,
                        pergunta.id
                    );

                    io.to(
                        salaSocket(sessaoId)
                    ).emit(
                        "quiz:pergunta_encerrada",
                        {
                            sessao_id: sessaoId,
                            pergunta_id: pergunta.id
                        }
                    );

                    partida.timer = setTimeout(
                        () => {
                            comBloqueio(
                                `sessao:${sessaoId}`,
                                () =>
                                    iniciarProximaPergunta(
                                        sessaoId
                                    )
                            ).catch(console.error);
                        },
                        INTERVALO_PERGUNTAS_MS
                    );
                }
            );
        } catch (erro) {
            console.error(
                "Erro ao encerrar pergunta:",
                erro
            );
        }
    }, TEMPO_PERGUNTA_MS);
}

// ==========================================
// RESPOSTAS NÃO ENVIADAS
// ==========================================

async function registrarAusencias(
    sessaoId,
    partida,
    perguntaId
) {
    const conexao = await banco.getConnection();

    try {
        await conexao.beginTransaction();

        for (
            const participanteId
            of partida.participantes
        ) {
            const [registros] =
                await conexao.execute(`
                    SELECT id
                    FROM participantes_sessoes
                    WHERE sessao_id = ?
                      AND participante_id = ?
                `, [sessaoId, participanteId]);

            if (!registros.length) {
                continue;
            }

            const registroId = registros[0].id;

            const [gravacao] =
                await conexao.execute(`
                    INSERT OR IGNORE INTO respostas_sessoes
                    (
                        participante_sessao_id,
                        pergunta_id,
                        alternativa_id,
                        tempo_resposta_ms,
                        pontos
                    )
                    VALUES (?, ?, NULL, ?, 0)
                `, [
                    registroId,
                    perguntaId,
                    TEMPO_PERGUNTA_MS
                ]);

            if (gravacao.affectedRows === 1) {
                await conexao.execute(`
                    INSERT INTO resultados_sessoes
                    (
                        participante_sessao_id,
                        total_pontos,
                        total_acertos,
                        tempo_total_ms
                    )
                    VALUES (?, 0, 0, ?)

                    ON CONFLICT(participante_sessao_id) DO UPDATE SET
                                    data_atualizacao = CURRENT_TIMESTAMP,
                        tempo_total_ms =
                            tempo_total_ms +
                            excluded.tempo_total_ms
                `, [
                    registroId,
                    TEMPO_PERGUNTA_MS
                ]);
            }
        }

        await conexao.commit();

    } catch (erro) {
        await conexao.rollback();
        throw erro;

    } finally {
        conexao.release();
    }
}

// ==========================================
// RANKING
// ==========================================

async function rankingDaSessao(sessaoId) {
    const [linhas] = await banco.execute(`
        SELECT
            ps.participante_id AS id,
            p.nome,

            COALESCE(
                r.total_pontos, 0
            ) AS pontos,

            COALESCE(
                r.total_acertos, 0
            ) AS acertos,

            COALESCE(
                r.tempo_total_ms, 0
            ) AS tempo_total_ms

        FROM participantes_sessoes ps

        JOIN participantes p
            ON p.id = ps.participante_id

        LEFT JOIN resultados_sessoes r
            ON r.participante_sessao_id = ps.id

        WHERE ps.sessao_id = ?

        ORDER BY
            pontos DESC,
            acertos DESC,
            tempo_total_ms ASC,
            ps.entrou_em ASC,
            ps.id ASC
    `, [sessaoId]);

    const participantes =
        partidas.get(sessaoId)?.participantes;

    return linhas
        .filter(jogador =>
            participantes?.has(jogador.id)
        )
        .map((jogador, indice) => ({
            posicao: indice + 1,
            ...jogador
        }));
}

async function encerrarPartida(sessaoId) {
    const [resultado] = await banco.execute(`
        UPDATE sessoes_quiz
        SET status = 'encerrada'
        WHERE id = ?
          AND status = 'em_andamento'
    `, [sessaoId]);

    if (resultado.affectedRows !== 1) {
        return;
    }

    const ranking = await rankingDaSessao(
        sessaoId
    );

    io.to(salaSocket(sessaoId)).emit(
        "quiz:finalizado",
        {
            sessao_id: sessaoId,
            ranking
        }
    );

    const partida = partidas.get(sessaoId);

    if (partida?.timer) {
        clearTimeout(partida.timer);
    }

    partidas.delete(sessaoId);

    io.emit("quizzes:atualizar");

    console.log(
        `Partida concluída: sessão ${sessaoId}`
    );
}

// ==========================================
// REMOVER JOGADOR
// ==========================================

async function removerJogador(socket) {
    const sessaoId = socket.data.sessaoId;
    const participanteId =
        socket.data.participanteId;

    if (!sessaoId || !participanteId) {
        return;
    }

    socket.data.sessaoId = null;
    socket.data.participanteId = null;

    await comBloqueio(
        `sessao:${sessaoId}`,
        async () => {
            const jogadores =
                jogadoresDaSessao(sessaoId);

            const jogador =
                jogadores?.get(participanteId);

            let saiu = false;

            if (jogador) {
                jogador.conexoes.delete(socket.id);

                if (jogador.conexoes.size === 0) {
                    jogadores.delete(participanteId);
                    saiu = true;

                    await banco.execute(`
                        UPDATE participantes_sessoes
                        SET pronto = FALSE
                        WHERE sessao_id = ?
                          AND participante_id = ?
                    `, [
                        sessaoId,
                        participanteId
                    ]);
                }

                if (jogadores.size === 0) {
                    sessoesOnline.delete(sessaoId);
                }
            }

            socket.leave(salaSocket(sessaoId));

            if (
                saiu &&
                !partidas.has(sessaoId)
            ) {
                cancelarContagem(sessaoId);

                await verificarInicio(sessaoId);

            } else {
                publicarEstado(sessaoId);
            }
        }
    );
}

// ==========================================
// SOCKET.IO
// ==========================================

io.on("connection", socket => {
    console.log(
        "Socket conectado:",
        socket.id
    );

    // --------------------------------------
    // ENTRAR EM UMA SESSÃO
    // --------------------------------------

    socket.on(
        "quiz:entrar",
        async (dados, confirmar) => {
            const responder =
                typeof confirmar === "function"
                    ? confirmar
                    : () => {};

            const sessaoId =
                Number(dados?.sessao_id);

            const participanteId =
                Number(dados?.participante_id);

            if (
                !idValido(sessaoId) ||
                !idValido(participanteId) || !tokenValido(participanteId, dados?.token)
            ) {
                return responder({
                    sucesso: false,
                    erro:
                        "Sessão ou participante inválido."
                });
            }

            try {
                if (
                    socket.data.sessaoId === sessaoId &&
                    socket.data.participanteId ===
                        participanteId
                ) {
                    return responder({
                        sucesso: true,
                        estado:
                            estadoDaSessao(sessaoId)
                    });
                }

                if (socket.data.sessaoId) {
                    await removerJogador(socket);
                }

                const resposta = await comBloqueio(
                    `sessao:${sessaoId}`,
                    async () => {
                        const [registros] =
                            await banco.execute(`
                                SELECT
                                    p.nome,
                                    s.status
                                FROM participantes_sessoes ps

                                JOIN participantes p
                                    ON p.id = ps.participante_id

                                JOIN sessoes_quiz s
                                    ON s.id = ps.sessao_id

                                WHERE ps.sessao_id = ?
                                  AND ps.participante_id = ?
                            `, [
                                sessaoId,
                                participanteId
                            ]);

                        if (!registros.length) {
                            return {
                                sucesso: false,
                                erro:
                                    "Participante não registrado."
                            };
                        }

                        if (
                            registros[0].status !==
                            "aguardando"
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "A partida já começou."
                            };
                        }

                        if (
                            !sessoesOnline.has(sessaoId)
                        ) {
                            sessoesOnline.set(
                                sessaoId,
                                new Map()
                            );
                        }

                        const jogadores =
                            sessoesOnline.get(sessaoId);

                        const jaOnline =
                            jogadores.has(participanteId);

                        if (
                            !jaOnline &&
                            jogadores.size >=
                                LIMITE_JOGADORES
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "Quiz cheio: máximo de 10 jogadores."
                            };
                        }

                        if (!jaOnline) {
                            jogadores.set(
                                participanteId,
                                {
                                    nome:
                                        registros[0].nome,
                                    pronto: false,
                                    conexoes:
                                        new Set()
                                }
                            );

                            await banco.execute(`
                                UPDATE participantes_sessoes
                                SET pronto = FALSE
                                WHERE sessao_id = ?
                                  AND participante_id = ?
                            `, [
                                sessaoId,
                                participanteId
                            ]);

                            cancelarContagem(sessaoId);
                        }

                        jogadores
                            .get(participanteId)
                            .conexoes.add(socket.id);

                        socket.data.sessaoId =
                            sessaoId;

                        socket.data.participanteId =
                            participanteId;

                        socket.join(
                            salaSocket(sessaoId)
                        );

                        publicarEstado(sessaoId);

                        return {
                            sucesso: true,
                            estado:
                                estadoDaSessao(sessaoId)
                        };
                    }
                );

                responder(resposta);

            } catch (erro) {
                console.error(
                    "Erro ao entrar:",
                    erro
                );

                responder({
                    sucesso: false,
                    erro:
                        "Erro ao entrar na sessão."
                });
            }
        }
    );

    // --------------------------------------
    // CONFIRMAR PRONTIDÃO
    // --------------------------------------

    socket.on(
        "quiz:pronto",
        async (dados, confirmar) => {
            const responder =
                typeof confirmar === "function"
                    ? confirmar
                    : () => {};

            const sessaoId =
                socket.data.sessaoId;

            const participanteId =
                socket.data.participanteId;

            if (
                !sessaoId ||
                !participanteId ||
                typeof dados?.pronto !== "boolean"
            ) {
                return responder({
                    sucesso: false,
                    erro: "Prontidão inválida."
                });
            }

            try {
                const resposta = await comBloqueio(
                    `sessao:${sessaoId}`,
                    async () => {
                        const jogador =
                            jogadoresDaSessao(
                                sessaoId
                            )?.get(participanteId);

                        if (
                            !jogador?.conexoes.has(
                                socket.id
                            )
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "Jogador desconectado."
                            };
                        }

                        const [sessoes] =
                            await banco.execute(
                                `SELECT status
                                 FROM sessoes_quiz
                                 WHERE id = ?`,
                                [sessaoId]
                            );

                        if (
                            sessoes[0]?.status !==
                            "aguardando"
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "Partida já iniciada."
                            };
                        }

                        await banco.execute(`
                            UPDATE participantes_sessoes
                            SET pronto = ?
                            WHERE sessao_id = ?
                              AND participante_id = ?
                        `, [
                            dados.pronto,
                            sessaoId,
                            participanteId
                        ]);

                        jogador.pronto = dados.pronto;

                        if (!dados.pronto) {
                            cancelarContagem(sessaoId);
                        }

                        await verificarInicio(sessaoId);

                        return {
                            sucesso: true,
                            pronto: jogador.pronto,

                            contagem_ativa:
                                cronometros.has(sessaoId)
                        };
                    }
                );

                responder(resposta);

            } catch (erro) {
                console.error(
                    "Erro na prontidão:",
                    erro
                );

                responder({
                    sucesso: false,
                    erro:
                        "Erro ao confirmar prontidão."
                });
            }
        }
    );

    // --------------------------------------
    // RECEBER RESPOSTA
    // --------------------------------------

    socket.on(
        "quiz:responder",
        async (dados, confirmar) => {
            const responder =
                typeof confirmar === "function"
                    ? confirmar
                    : () => {};

            const sessaoId =
                socket.data.sessaoId;

            const participanteId =
                socket.data.participanteId;

            const perguntaId =
                Number(dados?.pergunta_id);

            const alternativaId =
                Number(dados?.alternativa_id);

            if (
                !sessaoId ||
                !participanteId ||
                !idValido(perguntaId) ||
                !idValido(alternativaId)
            ) {
                return responder({
                    sucesso: false,
                    erro: "Resposta inválida."
                });
            }

            try {
                const resposta = await comBloqueio(
                    `sessao:${sessaoId}`,
                    async () => {
                        const partida =
                            partidas.get(sessaoId);

                        if (
                            !partida ||
                            !partida.participantes.has(
                                participanteId
                            )
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "Você não participa desta partida."
                            };
                        }

                        const agora = Date.now();

                        const pergunta =
                            partida.perguntas[
                                partida.indice
                            ];

                        if (
                            !pergunta ||
                            pergunta.id !== perguntaId ||
                            agora >= partida.terminaEm
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "Pergunta encerrada ou fora de ordem."
                            };
                        }

                        if (
                            partida.respondidos.has(
                                participanteId
                            )
                        ) {
                            return {
                                sucesso: false,
                                erro:
                                    "Você já respondeu a esta pergunta."
                            };
                        }

                        const alternativaExiste =
                            pergunta.alternativas.some(
                                alternativa =>
                                    alternativa.id ===
                                    alternativaId
                            );

                        if (!alternativaExiste) {
                            return {
                                sucesso: false,
                                erro:
                                    "Alternativa não pertence à pergunta."
                            };
                        }

                        // O cliente não envia tempo
                        // nem pontuação.
                        const tempoMs = Math.max(
                            0,
                            agora - partida.comecouEm
                        );

                        const [gabarito] =
                            await banco.execute(`
                                SELECT correta
                                FROM alternativas
                                WHERE id = ?
                                  AND pergunta_id = ?
                            `, [
                                alternativaId,
                                perguntaId
                            ]);

                        if (!gabarito.length) {
                            return {
                                sucesso: false,
                                erro:
                                    "Alternativa inválida."
                            };
                        }

                        const acertou =
                            Number(
                                gabarito[0].correta
                            ) === 1;

                        const bonus = acertou
                            ? Math.max(
                                0,
                                Math.min(
                                    50,
                                    Math.floor(
                                        50 *
                                        (
                                            TEMPO_PERGUNTA_MS -
                                            tempoMs
                                        ) /
                                        TEMPO_PERGUNTA_MS
                                    )
                                )
                            )
                            : 0;

                        const pontos = acertou
                            ? 100 + bonus
                            : 0;

                        const conexao =
                            await banco.getConnection();

                        try {
                            await conexao.beginTransaction();

                            const [registros] =
                                await conexao.execute(`
                                    SELECT id
                                    FROM participantes_sessoes
                                    WHERE sessao_id = ?
                                      AND participante_id = ?
                                    
                                `, [
                                    sessaoId,
                                    participanteId
                                ]);

                            if (!registros.length) {
                                await conexao.rollback();

                                return {
                                    sucesso: false,
                                    erro:
                                        "Inscrição não encontrada."
                                };
                            }

                            const registroId =
                                registros[0].id;

                            const [gravacao] =
                                await conexao.execute(`
                                    INSERT OR IGNORE INTO
                                        respostas_sessoes
                                    (
                                        participante_sessao_id,
                                        pergunta_id,
                                        alternativa_id,
                                        tempo_resposta_ms,
                                        pontos
                                    )
                                    VALUES (?, ?, ?, ?, ?)
                                `, [
                                    registroId,
                                    perguntaId,
                                    alternativaId,
                                    tempoMs,
                                    pontos
                                ]);

                            if (
                                gravacao.affectedRows !== 1
                            ) {
                                await conexao.rollback();

                                return {
                                    sucesso: false,
                                    erro:
                                        "Resposta já registrada."
                                };
                            }

                            await conexao.execute(`
                                INSERT INTO resultados_sessoes
                                (
                                    participante_sessao_id,
                                    total_pontos,
                                    total_acertos,
                                    tempo_total_ms
                                )
                                VALUES (?, ?, ?, ?)

                                ON CONFLICT(participante_sessao_id) DO UPDATE SET
                                    data_atualizacao = CURRENT_TIMESTAMP,

                                    total_pontos =
                                        total_pontos +
                                        excluded.total_pontos,

                                    total_acertos =
                                        total_acertos +
                                        excluded.total_acertos,

                                    tempo_total_ms =
                                        tempo_total_ms +
                                        excluded.tempo_total_ms
                            `, [
                                registroId,
                                pontos,
                                acertou ? 1 : 0,
                                tempoMs
                            ]);

                            await conexao.commit();

                            partida.respondidos.add(
                                participanteId
                            );

                            // Não revelar o acerto
                            // antes da pergunta encerrar.
                            return {
                                sucesso: true,
                                registrado: true
                            };

                        } catch (erro) {
                            await conexao.rollback();
                            throw erro;

                        } finally {
                            conexao.release();
                        }
                    }
                );

                responder(resposta);

            } catch (erro) {
                console.error(
                    "Erro ao registrar resposta:",
                    erro
                );

                responder({
                    sucesso: false,
                    erro:
                        "Falha ao registrar a resposta."
                });
            }
        }
    );

    socket.on("quiz:sair", () => {
        removerJogador(socket).catch(console.error);
    });

    socket.on("disconnect", () => {
        removerJogador(socket).catch(console.error);
    });
});

// ==========================================
// API - STATUS
// ==========================================

app.get("/api/status", async (req, res) => {
    try {
        await banco.query("SELECT 1");

        res.json({
            servidor: "online",
            banco: "conectado",
            tecnologia: "SQLite",
            multiplayer: "disponivel",
            limite_por_sessao: LIMITE_JOGADORES,
            minimo_para_iniciar: MINIMO_PARA_INICIAR,
            tempo_espera_segundos:
                TEMPO_ESPERA_MS / 1000,
            tempo_por_pergunta_segundos:
                TEMPO_PERGUNTA_MS / 1000
        });

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            erro:
                "Falha na conexão com o SQLite."
        });
    }
});

// ==========================================
// API - CADASTRAR PARTICIPANTE
// ==========================================

app.post("/participantes", async (req, res) => {
    const nome = req.body?.nome;

    if (
        typeof nome !== "string" ||
        nome.trim().length < 2 ||
        nome.trim().length > 40
    ) {
        return res.status(400).json({
            erro:
                "Digite um nome de 2 a 40 caracteres."
        });
    }

    try {
        const nomeLimpo = nome.trim();

        const [resultado] = await banco.execute(
            "INSERT INTO participantes (nome) VALUES (?)",
            [nomeLimpo]
        );

        res.status(201).json({
            id: resultado.insertId,
            nome: nomeLimpo,
            token: tokenDe(resultado.insertId)
        });

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            erro:
                "Erro ao cadastrar participante."
        });
    }
});

// ==========================================
// API - LISTAR QUIZZES
// ==========================================

app.get("/api/quizzes", async (req, res) => {
    try {
        const [quizzes] = await banco.query(`
            SELECT
                id,
                titulo,
                descricao,
                tema_id
            FROM quizzes
            WHERE ativo = TRUE
            ORDER BY id
        `);

        res.json(quizzes);

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            erro: "Erro ao consultar quizzes."
        });
    }
});

// ==========================================
// API - ENTRAR EM UM QUIZ
// ==========================================

app.post(
    "/api/quizzes/:id/entrar",
    async (req, res) => {
        const quizId = Number(req.params.id);

        const participanteId =
            Number(req.body?.participante_id);

        if (
            !idValido(quizId) ||
            !idValido(participanteId) || !tokenValido(participanteId, req.body?.token)
        ) {
            return res.status(400).json({
                erro:
                    "Quiz ou participante inválido."
            });
        }

        try {
            const resultado = await comBloqueio(
                `entrada-quiz:${quizId}`,
                async () => {
                    const [quizzes] =
                        await banco.execute(
                            `SELECT id, titulo
                             FROM quizzes
                             WHERE id = ?
                               AND ativo = TRUE`,
                            [quizId]
                        );

                    if (!quizzes.length) {
                        return {
                            status: 404,
                            dados: {
                                erro:
                                    "Quiz não encontrado."
                            }
                        };
                    }

                    const [participantes] =
                        await banco.execute(
                            `SELECT id
                             FROM participantes
                             WHERE id = ?`,
                            [participanteId]
                        );

                    if (!participantes.length) {
                        return {
                            status: 404,
                            dados: {
                                erro:
                                    "Participante não encontrado."
                            }
                        };
                    }

                    const [sessoes] =
                        await banco.execute(`
                            SELECT id
                            FROM sessoes_quiz
                            WHERE quiz_id = ?
                              AND status = 'aguardando'
                            ORDER BY id DESC
                        `, [quizId]);

                    let sessaoId = sessoes.find(
                        sessao =>
                            totalOnline(sessao.id) <
                            LIMITE_JOGADORES
                    )?.id;

                    if (!sessaoId) {
                        const [nova] =
                            await banco.execute(`
                                INSERT INTO sessoes_quiz
                                (
                                    quiz_id,
                                    status,
                                    capacidade
                                )
                                VALUES (
                                    ?,
                                    'aguardando',
                                    ?
                                )
                            `, [
                                quizId,
                                LIMITE_JOGADORES
                            ]);

                        sessaoId = nova.insertId;
                    }

                    await banco.execute(`
                        INSERT OR IGNORE INTO
                            participantes_sessoes
                        (
                            sessao_id,
                            participante_id,
                            pronto
                        )
                        VALUES (?, ?, FALSE)
                    `, [
                        sessaoId,
                        participanteId
                    ]);

                    return {
                        status: 200,
                        dados: {
                            mensagem:
                                "Sessão encontrada!",
                            quiz: quizzes[0],
                            sessao_id: sessaoId,
                            participante_id:
                                participanteId,
                            capacidade:
                                LIMITE_JOGADORES
                        }
                    };
                }
            );

            res.status(resultado.status).json(
                resultado.dados
            );

        } catch (erro) {
            console.error(erro);

            res.status(500).json({
                erro:
                    "Erro ao entrar no quiz."
            });
        }
    }
);

// ==========================================
// API - CONSULTAR SESSÃO
// ==========================================

app.get("/api/sessoes/:id", async (req, res) => {
    const sessaoId = Number(req.params.id);

    if (!idValido(sessaoId)) {
        return res.status(400).json({
            erro: "Sessão inválida."
        });
    }

    try {
        const [sessoes] = await banco.execute(`
            SELECT
                s.id,
                s.quiz_id,
                q.titulo AS quiz,
                s.status,
                s.capacidade,
                s.criada_em,
                s.iniciada_em

            FROM sessoes_quiz s

            JOIN quizzes q
                ON q.id = s.quiz_id

            WHERE s.id = ?
        `, [sessaoId]);

        if (!sessoes.length) {
            return res.status(404).json({
                erro: "Sessão não encontrada."
            });
        }

        res.json({
            ...sessoes[0],
            ...estadoDaSessao(sessaoId)
        });

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            erro:
                "Erro ao consultar sessão."
        });
    }
});

// ==========================================
// API DE PERGUNTAS - SOMENTE DESENVOLVIMENTO
// ==========================================

// Esta rota permite testar as perguntas,
// mas não deve ficar pública na versão final.

if (process.env.NODE_ENV !== "production") {
    app.get(
        "/api/quizzes/:id/perguntas",
        async (req, res) => {
            const quizId = Number(req.params.id);

            if (!idValido(quizId)) {
                return res.status(400).json({
                    erro: "Quiz inválido."
                });
            }

            try {
                const [quizzes] =
                    await banco.execute(`
                        SELECT id, titulo
                        FROM quizzes
                        WHERE id = ?
                          AND ativo = TRUE
                    `, [quizId]);

                if (!quizzes.length) {
                    return res.status(404).json({
                        erro: "Quiz não encontrado."
                    });
                }

                const perguntas =
                    await buscarPerguntas(quizId);

                res.json({
                    quiz: quizzes[0],
                    total_perguntas:
                        perguntas.length,

                    perguntas: perguntas.map(
                        (pergunta, indice) =>
                            perguntaPublica(
                                pergunta,
                                indice,
                                perguntas.length,
                                null
                            )
                    )
                });

            } catch (erro) {
                console.error(erro);

                res.status(500).json({
                    erro:
                        "Erro ao buscar perguntas."
                });
            }
        }
    );
}

// ==========================================
// INICIAR SERVIDOR
// ==========================================

servidor.listen(PORT, process.env.HOST || "127.0.0.1", () => {
    console.log(
        `SECURE funcionando em http://localhost:${PORT}`
    );

    console.log(
        `Portal de Segurança Digital: http://localhost:${PORT}/portal`
    );

    console.log(
        `Quiz SECURE: http://localhost:${PORT}/quiz`
    );

    console.log(
        "Socket.IO pronto para conexões."
    );

    console.log(
        "Limite: 10 jogadores. Mínimo: 2."
    );

    console.log(
        `Contagem inicial: ${TEMPO_ESPERA_MS / 1000} segundos.`
    );

    console.log(
        `Tempo por pergunta: ${TEMPO_PERGUNTA_MS / 1000} segundos.`
    );

    console.log(
        "Pontuação e ranking conectados ao SQLite."
    );
});
