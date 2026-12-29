import http from 'http';
import fs from 'fs';
import { WebSocketServer } from 'ws';

const MAX = 15, HIDE = 30, SEEK = 90, BREAK = 30, TAG = 0.35;
const SPAWN = [0,0,0], HIDERS = [100,0,0], JAIL = [0,0,-100], START = [76,0,-24];

const server = http.createServer((q, r) => {
  r.writeHead(200, {'Content-Type':'text/html'});
  fs.createReadStream('index.html').pipe(r);
});
const lobbies = [];
let nextId = 1;
const send = (p, m) => p.ws.readyState === 1 && p.ws.send(JSON.stringify(m));
const move = (p, to) => send(p, {type:'tp', to});

new WebSocketServer({ server }).on('connection', ws => {
  let L = lobbies.find(l => l.players.size < MAX);
  if (!L) lobbies.push(L = {players:new Map(), phase:'waiting', t:0, monster:0, mode:'Hide and Seek'});
  const me = {id:nextId++, ws, role:'lobby', pose:null, name:'PLAYER', color:0};
  L.players.set(me.id, me);
  send(me, {type:'hello', id:me.id});
  ws.on('message', d => {
    try { const m = JSON.parse(d);
      if (typeof m.code === 'string') { if (Date.now() - (me.tried || 0) > 2000) { me.tried = Date.now(); if (process.env.MOD_CODE && m.code === process.env.MOD_CODE.toUpperCase()) send(me, {type:'mod'}); } return; }
      if (m.setMode && (L.phase === 'waiting' || L.phase === 'break')) L.mode = ['Hide and Seek','Infection','Darkness'].includes(m.setMode) ? m.setMode : L.mode;
      if (m.sig) { const p = L.players.get(m.sig.to); if (p) send(p, {type:'sig', from:me.id, data:m.sig.data}); }
      if (Array.isArray(m.pose) && m.pose.length === 9) me.pose = m.pose; me.name = String(m.name).replace(/[^A-Z0-9]/g,'').slice(0,10); me.color = (m.color|0) % 6; me.hat = m.hat|0; me.ready = !!m.ready; me.yaw = +m.yaw || 0; me.voice = !!m.voice; me.cane = m.cane|0; me.pal = m.pal|0; me.lit = !!m.lit; me.hq = Array.isArray(m.hq) ? m.hq.slice(0,8).map(Number) : null; me.curl = Array.isArray(m.curl) ? m.curl.slice(0,6).map(Number) : []; } catch {}
  });
  ws.on('close', () => {
    L.players.delete(me.id);
    if (!L.players.size) lobbies.splice(lobbies.indexOf(L), 1);
  });
});

function startRound(L) {
  const all = [...L.players.values()];
  const m = all[Math.floor(Math.random() * all.length)];
  L.monster = m.id; L.phase = 'hiding'; L.t = HIDE;
  for (const p of all) {
    p.role = p === m ? 'monster' : 'hider';
    move(p, p === m ? JAIL : HIDERS);
  }
}
function endRound(L) {
  L.result = [...L.players.values()].some(p => p.role === 'hider') ? 'Hiders win' : 'Monster wins';
  L.phase = 'break'; L.t = BREAK;
  for (const p of L.players.values()) { p.role = 'lobby'; move(p, SPAWN); }
}
const near = (m, h) => [[0,.25],[3,.065],[6,.065]].some(([i,a]) => [[0,0,.25],[0,.5,.16],[3,0,.065],[6,0,.065]].some(([j,d,b]) =>
  Math.hypot(m.pose[i]-h.pose[j], m.pose[i+1]-h.pose[j+1]+d*0.6, m.pose[i+2]-h.pose[j+2]) < (a+b)*0.6));

setInterval(() => {
  for (const L of lobbies) {
    const all = [...L.players.values()];
    const monster = L.players.get(L.monster);
    const hiders = all.filter(p => p.role === 'hider');
    L.t -= 0.05;
    if (L.phase === 'waiting' && all.length > 1 && all.every(p => p.ready)) startRound(L);
    else if (L.phase === 'break' && L.t <= 0) L.phase = 'waiting';
    else if (L.phase === 'hiding' || L.phase === 'seeking') {
      if (!monster || !hiders.length) endRound(L);
      else if (L.phase === 'hiding' && L.t <= 0) { L.phase = 'seeking'; L.t = SEEK; move(monster, START); }
      else if (L.phase === 'seeking') {
        for (const h of hiders)
          if (h.pose && all.some(k => k.role === 'monster' && k.pose && near(k, h))) {
            if (L.mode === 'Infection') h.role = 'monster';
            else { h.role = 'caught'; send(h, {type:'caught'}); setTimeout(() => move(h, SPAWN), 2000); }
          }
        if (L.t <= 0) endRound(L);
      }
    }
    const state = {type:'state', phase:L.phase, result:L.result, mode:L.mode, t:Math.max(0, Math.ceil(L.t)),
      players: all.map(p => ({id:p.id, role:p.role, pose:p.pose, name:p.name, color:p.color, hat:p.hat, ready:p.ready, yaw:p.yaw, curl:p.curl, voice:p.voice, cane:p.cane, pal:p.pal, lit:p.lit, hq:p.hq}))};
    all.forEach(p => send(p, state));
  }
}, 50);

server.listen(process.env.PORT || 3000, () => console.log('Game running'));
