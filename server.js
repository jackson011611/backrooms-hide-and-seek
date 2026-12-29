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
  if (!L) lobbies.push(L = {players:new Map(), phase:'waiting', t:0, monster:0});
  const me = {id:nextId++, ws, role:'lobby', pose:null, name:'PLAYER', color:0};
  L.players.set(me.id, me);
  send(me, {type:'hello', id:me.id});
  ws.on('message', d => {
    try { const m = JSON.parse(d); if (Array.isArray(m.pose) && m.pose.length === 9) me.pose = m.pose; me.name = String(m.name).replace(/[^A-Z0-9]/g,'').slice(0,10); me.color = (m.color|0) % 6; } catch {}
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
const near = (m, h) => [0,3,6].some(i =>
  [0,0.4].some(d => Math.hypot(m.pose[i]-h.pose[0], m.pose[i+1]-h.pose[1]+d, m.pose[i+2]-h.pose[2]) < TAG));

setInterval(() => {
  for (const L of lobbies) {
    const all = [...L.players.values()];
    const monster = L.players.get(L.monster);
    const hiders = all.filter(p => p.role === 'hider');
    L.t -= 0.05;
    if (L.phase === 'waiting' && all.length > 1) startRound(L);
    else if (L.phase === 'break' && L.t <= 0) L.phase = 'waiting';
    else if (L.phase === 'hiding' || L.phase === 'seeking') {
      if (!monster || !hiders.length) endRound(L);
      else if (L.phase === 'hiding' && L.t <= 0) { L.phase = 'seeking'; L.t = SEEK; move(monster, START); }
      else if (L.phase === 'seeking') {
        for (const h of hiders)
          if (monster.pose && h.pose && near(monster, h)) { h.role = 'lobby'; move(h, SPAWN); }
        if (L.t <= 0) endRound(L);
      }
    }
    const state = {type:'state', phase:L.phase, result:L.result, t:Math.max(0, Math.ceil(L.t)),
      players: all.map(p => ({id:p.id, role:p.role, pose:p.pose, name:p.name, color:p.color}))};
    all.forEach(p => send(p, state));
  }
}, 50);

server.listen(process.env.PORT || 3000, () => console.log('Game running'));
