// Teste automatizado de ponta a ponta das APIs e dos eventos Socket.IO.
// Use um banco descartável e um servidor de teste (veja LEIA-ME.txt).
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const io = require('../node_modules/socket.io/client-dist/socket.io.js');
const url = process.env.TEST_URL || 'http://127.0.0.1:43219';
const db = new DatabaseSync(process.env.SQLITE_PATH, {readOnly:true});
const req = async (path, body) => {
  const r = await fetch(url+path, body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.ok(r.ok, `${path}: ${r.status}`); return r.json();
};
const sockets=[];
const emit = (s,event,data) => new Promise((resolve,reject)=>s.timeout(3000).emit(event,data,(e,r)=>e?reject(e):r.sucesso?resolve(r):reject(Error(JSON.stringify(r)))));
const once = (s,event) => new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('timeout '+event)),20000);s.once(event,r=>{clearTimeout(t);resolve(r)})});
(async()=>{
  assert.equal((await req('/api/status')).tecnologia,'SQLite');
  assert.equal((await req('/api/quizzes')).length,6);
  for(let id=1;id<=6;id++) assert.equal((await req(`/api/quizzes/${id}/perguntas`)).total_perguntas,5);
  assert.equal((await fetch(url+'/')).status,200); assert.equal((await fetch(url+'/quiz')).status,200);
  const players=await Promise.all(['Jogador Teste A','Jogador Teste B'].map(nome=>req('/participantes',{nome})));
  const sessions=await Promise.all(players.map(p=>req('/api/quizzes/1/entrar',{participante_id:p.id,token:p.token}))); const sid=sessions[0].sessao_id; assert.equal(sid,sessions[1].sessao_id);
  for(const p of players){const s=io(url,{transports:['websocket'],reconnection:false});sockets.push(s);await once(s,'connect');await emit(s,'quiz:entrar',{sessao_id:sid,participante_id:p.id,token:p.token});}
  let answered=0, pending=[];
  const final=once(sockets[0],'quiz:finalizado');
  sockets[0].on('quiz:pergunta',q=>{
    const correct=db.prepare('SELECT id FROM alternativas WHERE pergunta_id=? AND correta=1').get(q.id).id;
    assert.ok(q.alternativas.every(a=>!('correta' in a)));
    pending.push(emit(sockets[0],'quiz:responder',{pergunta_id:q.id,alternativa_id:correct}));
    if(q.numero!==5) pending.push(emit(sockets[1],'quiz:responder',{pergunta_id:q.id,alternativa_id:q.alternativas.find(a=>a.id!==correct).id}));
    answered++;
  });
  await Promise.all(sockets.map(s=>emit(s,'quiz:pronto',{pronto:true})));
  const result=await final;await Promise.all(pending);assert.equal(answered,5);
  assert.equal(result.ranking.length,2);assert.equal(result.ranking[0].acertos,5);assert.equal(result.ranking[1].acertos,0);
  const responses=db.prepare('SELECT rs.* FROM respostas_sessoes rs JOIN participantes_sessoes ps ON ps.id=rs.participante_sessao_id WHERE ps.sessao_id=?').all(sid);
  assert.equal(responses.length,10);assert.equal(responses.filter(r=>r.alternativa_id===null).length,1);
  assert.equal(db.prepare('SELECT status FROM sessoes_quiz WHERE id=?').get(sid).status,'encerrada');assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  console.log(JSON.stringify({status:'PASSOU',sessao:sid,perguntas:answered,respostas_gravadas:responses.length,ausencias:1,ranking:result.ranking},null,2));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{sockets.forEach(s=>s.close());db.close()});
