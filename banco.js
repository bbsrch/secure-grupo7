const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

function criarBanco() {
    const arquivo = process.env.SQLITE_PATH || path.join(__dirname, 'secure.sqlite');
    const db = new DatabaseSync(arquivo);
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='quizzes'").get()) {
        db.exec(fs.readFileSync(path.join(__dirname, 'banco_sqlite.sql'), 'utf8'));
    }
    // Partidas em andamento são mantidas na memória do servidor original;
    // após reiniciar, encerra sessões interrompidas e preserva as respostas.
    db.exec("UPDATE sessoes_quiz SET status='encerrada' WHERE status='em_andamento'; UPDATE participantes_sessoes SET pronto=0 WHERE sessao_id IN (SELECT id FROM sessoes_quiz WHERE status='aguardando');");
    // Serializa as consultas e reserva acesso exclusivo durante transações.
    let fila = Promise.resolve();
    async function reservar() {
        const anterior = fila;
        let liberar;
        fila = new Promise(resolve => { liberar = resolve; });
        await anterior;
        return liberar;
    }
    function executar(sql, params = []) {
        params = params.map(v => typeof v === "boolean" ? Number(v) : v);
        const stmt = db.prepare(sql);
        if (/^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql)) return [stmt.all(...params)];
        const result = stmt.run(...params);
        return [{ insertId: Number(result.lastInsertRowid), affectedRows: Number(result.changes) }];
    }
    async function consulta(sql, params = []) {
        const liberar = await reservar();
        try { return executar(sql, params); } finally { liberar(); }
    }
    return {
        execute: consulta, query: consulta,
        async getConnection() {
            const liberar = await reservar();
            let emTransacao = false, liberado = false;
            return {
                async beginTransaction() { db.exec('BEGIN IMMEDIATE'); emTransacao = true; },
                async execute(sql, params) { return executar(sql, params); },
                async commit() { db.exec('COMMIT'); emTransacao = false; },
                async rollback() { if (emTransacao) { db.exec('ROLLBACK'); emTransacao = false; } },
                release() { if (!liberado) { try { if (emTransacao) db.exec('ROLLBACK'); } finally { liberado = true; liberar(); } } }
            };
        }
    };
}
module.exports = { criarBanco };
