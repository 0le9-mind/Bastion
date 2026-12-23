/* Ядро гри: фіксований крок 60 Гц, поле 208x208, рельєф — сітка 52x52 (клітинка 4px) */
const Game = (() => {
  const N = 52, FIELD = 208, OX = 8, OY = 8, STEP = 1000/60;
  const DIR = [[0,-1],[1,0],[0,1],[-1,0]];
  const KIND = { '.':0, B:1, S:2, W:3, F:4, I:5 };
  const ENEMY = [ // швидкість, куля, hp, очки, колір
    { sp:.5, bs:2, hp:1, pts:100, col:'#b8b8c8' }, { sp:1.05, bs:2.5, hp:1, pts:200, col:'#e86ca0' },
    { sp:.45, bs:2, hp:4, pts:400, col:'#40b060' }, { sp:.65, bs:4, hp:1, pts:300, col:'#c07838' } ];
  const ARMOR = ['#b8b8c8','#e0c040','#70d0a0','#40b060'];
  const SKINS = [ { name:'Бурштин', col:'#f0b830', need:0 }, { name:'Лазур', col:'#40c8f0', need:15 },
    { name:'Рубін', col:'#f05050', need:45 }, { name:'Аметист', col:'#b070f0', need:100 }, { name:'Перлина', col:'#f8f8f8', need:250 } ];
  const BONUS = ['star','bomb','spade','clock','helmet','life'];

  let ctx, cv, layer, lctx, grid = new Uint8Array(N*N), S = null, raf = 0, last = 0, acc = 0;
  let paused = false, onEnd = () => {}, remote = null, netTick = null, dirty = true, gridVer = 0;
  const inputs = [ { dir:-1, fire:false }, { dir:-1, fire:false } ];
  let events = [], skin = 0;

  const emit = n => { Sfx.play(n); events.push(n); };
  const touched = () => { dirty = true; gridVer++; };
  const setCell = (x,y,v) => { if (x>=0&&y>=0&&x<N&&y<N) grid[y*N+x] = v; };
  const fill = (tx,ty,v) => { for (let y=0;y<4;y++) for (let x=0;x<4;x++) setCell(tx*4+x, ty*4+y, v); };
  const fort = v => { for (const [x,y] of [[5,12],[5,11],[6,11],[7,11],[7,12]]) fill(x,y,0);
    for (let y=44;y<52;y++) for (let x=20;x<32;x++) if (!(x>=24&&x<28&&y>=48)) setCell(x,y,v); touched(); };

  function load(map) {
    grid.fill(0);
    map.forEach((row,y) => [...row].forEach((c,x) => fill(x,y,KIND[c]||0)));
    fort(1);
  }
  function makePlayer(i, keep) {
    const [tx,ty] = Levels.PLAYERS[i];
    return { x:tx*16, y:ty*16, dir:0, p:i, lives:keep?keep.lives:3, rank:keep?keep.rank:0, shield:180, cool:0, slide:0, dead:0, stun:0, moving:false };
  }
  function start(opt) {
    const two = !!opt.two;
    load(opt.map || Levels.get(opt.level));
    S = { level:opt.level, custom:!!opt.map, two, queue:Levels.enemies(opt.level), foes:[], bullets:[], booms:[], bonus:null,
      spawnT:30, spawnI:0, freeze:0, spade:0, baseAlive:true, over:0, win:0, done:false, t:0, spawned:0,
      score:opt.carry ? opt.carry.score : 0, kills:[[0,0,0,0],[0,0,0,0]], players:[] };
    for (let i = 0; i < (two?2:1); i++) S.players.push(makePlayer(i, opt.carry && opt.carry.players[i]));
    inputs.forEach(i => { i.dir = -1; i.fire = false; });
    remote = null; run();
  }

  /* --- зіткнення --- */
  function solidAt(x,y) { if (x<0||y<0||x>=N||y>=N) return true; const c = grid[y*N+x]; return c===1||c===2||c===3; }
  const hit = (a,b,s=16) => a.x < b.x+s && a.x+s > b.x && a.y < b.y+s && a.y+s > b.y;
  const tanks = () => S.players.filter(p => !p.dead && p.lives >= 0).concat(S.foes.filter(f => !f.appear));
  function blocked(t, x, y) {
    if (x<0||y<0||x>FIELD-16||y>FIELD-16) return true;
    for (let cy = Math.floor(y/4); cy <= Math.floor((y+15.9)/4); cy++)
      for (let cx = Math.floor(x/4); cx <= Math.floor((x+15.9)/4); cx++) if (solidAt(cx,cy)) return true;
    const me = {x,y};
    if (hit(me, {x:96,y:192})) return true;
    return tanks().some(o => o !== t && hit(me,o) && !hit(t,o)); // танки, що вже перетнулись, можуть роз'їхатись
  }
  function turn(t, d) {
    if (d === t.dir) return;
    if ((d&1) !== (t.dir&1)) { // вирівнювання по 8px, щоб вписуватись у проходи
      const ax = d&1 ? 'y' : 'x', v = Math.round(t[ax]/8)*8, x = ax==='x'?v:t.x, y = ax==='y'?v:t.y;
      if (!blocked(t,x,y)) { t.x = x; t.y = y; }
    }
    t.dir = d;
  }
  function move(t, sp) {
    const [dx,dy] = DIR[t.dir], x = t.x+dx*sp, y = t.y+dy*sp;
    if (blocked(t,x,y)) return false; t.x = x; t.y = y; return true;
  }
  const onIce = t => grid[Math.floor((t.y+8)/4)*N + Math.floor((t.x+8)/4)] === 5;

  /* --- стрільба --- */
  function fire(t, owner, speed, power, max) {
    if (S.bullets.filter(b => b.src === t).length >= max) return false;
    const [dx,dy] = DIR[t.dir];
    S.bullets.push({ x:t.x+8+dx*6, y:t.y+8+dy*6, dir:t.dir, sp:speed, owner, power, src:t });
    return true;
  }
  const boom = (x,y,big) => S.booms.push({ x, y, t:0, big });
  function hitTerrain(b) {
    const [dx,dy] = DIR[b.dir];
    const cx = Math.floor((b.x+dx*2)/4), cy = Math.floor((b.y+dy*2)/4);
    const mid = Math.round((dx ? b.y : b.x)/4);
    let found = false;
    for (let k = -2; k < 2; k++) { const x = dx ? cx : mid+k, y = dx ? mid+k : cy;
      if (x>=0&&y>=0&&x<N&&y<N && (grid[y*N+x]===1||grid[y*N+x]===2)) found = true; }
    if (!found) return false;
    let broke = false;
    for (let depth = 0; depth < (b.power?2:1); depth++) for (let k = -2; k < 2; k++) {
      const x = dx ? cx+dx*depth : mid+k, y = dx ? mid+k : cy+dy*depth;
      if (x<0||y<0||x>=N||y>=N) continue;
      const c = grid[y*N+x];
      if (c===1 || (c===2 && b.power)) { grid[y*N+x] = 0; broke = true; }
    }
    if (broke) touched();
    if (b.owner >= 0) emit(broke ? 'brick' : 'ricochet');
    return true;
  }
  function killFoe(f, by) {
    S.foes.splice(S.foes.indexOf(f), 1); boom(f.x+8,f.y+8,true); emit('boom');
    if (by >= 0) { S.kills[by][f.type]++; S.score += ENEMY[f.type].pts; }
  }
  function hurtPlayer(p) {
    if (p.shield > 0) return;
    boom(p.x+8,p.y+8,true); emit('boom'); p.lives--; p.rank = 0; p.dead = 90;
  }
  function loseBase() { S.baseAlive = false; boom(104,200,true); emit('base'); }

  function dropBonus() {
    const r = () => 16 + Math.floor(Math.random()*11)*16;
    S.bonus = { x:r(), y:r(), type:BONUS[Math.floor(Math.random()*BONUS.length)], t:900 };
    emit('appear');
  }
  function take(p, type) {
    emit('bonus'); S.score += 500;
    if (type==='star') p.rank = Math.min(3, p.rank+1);
    if (type==='life') p.lives++;
    if (type==='helmet') p.shield = 600;
    if (type==='clock') S.freeze = 600;
    if (type==='spade') { S.spade = 1200; fort(2); }
    if (type==='bomb') S.foes.filter(f => !f.appear).forEach(f => killFoe(f, p.p));
  }

  /* --- крок симуляції --- */
  function update() {
    S.t++;
    S.booms = S.booms.filter(e => ++e.t < (e.big?24:10));
    if (S.done) return;
    if (S.over) { if (--S.over === 0) finish(false); return; }
    // поява ворогів
    const maxOn = S.two ? 6 : 4;
    if (S.queue.length && S.foes.length < maxOn && --S.spawnT <= 0) {
      const [tx,ty] = Levels.SPAWNS[S.spawnI++ % 3], pos = {x:tx*16,y:ty*16};
      if (!tanks().some(o => hit(pos,o))) {
        const type = S.queue.shift(); S.spawned++;
        S.foes.push({ ...pos, type, dir:2, hp:ENEMY[type].hp, appear:60, think:0, cool:40, flash:[4,11,18].includes(S.spawned) });
      }
      S.spawnT = Math.max(60, 180 - S.level);
    }
    if (S.freeze) S.freeze--;
    if (S.spade && --S.spade === 0) fort(1);
    let engine = 1;
    for (const p of S.players) {
      if (p.lives < 0) continue;
      if (p.dead) { if (--p.dead === 0 && p.lives >= 0) Object.assign(p, makePlayer(p.p, p)); continue; }
      const inp = inputs[p.p];
      if (p.shield) p.shield--; if (p.cool) p.cool--;
      if (p.stun) { p.stun--; } else {
        p.moving = inp.dir >= 0;
        if (p.moving) { turn(p, inp.dir); move(p, .75); if (onIce(p)) p.slide = 24; engine = 2; }
        else if (p.slide > 0 && onIce(p)) { p.slide--; move(p, .75); }
      }
      if (inp.fire && !p.cool && fire(p, p.p, p.rank?4:2, p.rank>=3, p.rank>=2?2:1)) { p.cool = p.rank>=2?10:18; emit('shot'); }
      if (S.bonus && hit(p, S.bonus)) { const t = S.bonus.type; S.bonus = null; take(p, t); }
    }
    Sfx.engine(engine);
    // ШІ: випадкові повороти з тяжінням до штабу
    for (const f of S.foes) {
      if (f.appear) { f.appear--; continue; }
      if (S.freeze) continue;
      const E = ENEMY[f.type];
      const free = move(f, E.sp);
      if (--f.think <= 0 || (!free && Math.random() < .12)) {
        const v = Math.random();
        let d = v < .3 ? (f.y < 176 ? 2 : (f.x < 96 ? 1 : 3)) : v < .45 ? (f.x < 96 ? 1 : 3) : Math.floor(Math.random()*4);
        turn(f, d); f.think = 30 + Math.random()*90;
      }
      if (f.cool) f.cool--; else if (Math.random() < .035) { if (fire(f, -1, E.bs, false, 1)) f.cool = 30; }
    }
    // кулі — двома підкроками, щоб швидкі не пролітали крізь перешкоди
    for (let s = 0; s < 2; s++) for (const b of [...S.bullets]) {
      if (b.gone) continue;
      b.x += DIR[b.dir][0]*b.sp/2; b.y += DIR[b.dir][1]*b.sp/2;
      const gone = () => { b.gone = true; boom(b.x,b.y,false); };
      if (b.x<0||b.y<0||b.x>FIELD||b.y>FIELD) { gone(); if (b.owner>=0) emit('ricochet'); continue; }
      if (hitTerrain(b)) { gone(); continue; }
      if (S.baseAlive && b.x>96&&b.x<112&&b.y>192) { gone(); loseBase(); continue; }
      const o = S.bullets.find(o => o!==b && !o.gone && (o.owner<0)!==(b.owner<0) && Math.abs(o.x-b.x)<5 && Math.abs(o.y-b.y)<5);
      if (o) { o.gone = b.gone = true; continue; }
      const inside = t => b.x>t.x && b.x<t.x+16 && b.y>t.y && b.y<t.y+16;
      if (b.owner >= 0) {
        const f = S.foes.find(f => !f.appear && inside(f));
        if (f) { gone(); if (f.flash) { f.flash = false; dropBonus(); }
          if (--f.hp <= 0) killFoe(f, b.owner); else emit('ricochet'); continue; }
        const mate = S.players.find(p => p.p!==b.owner && !p.dead && p.lives>=0 && inside(p));
        if (mate) { gone(); if (!mate.shield) mate.stun = 90; }
      } else {
        const p = S.players.find(p => !p.dead && p.lives>=0 && inside(p));
        if (p) { gone(); hurtPlayer(p); }
      }
    }
    S.bullets = S.bullets.filter(b => !b.gone);
    if (S.bonus && --S.bonus.t <= 0) S.bonus = null;
    if (!S.baseAlive || S.players.every(p => p.lives < 0)) { S.over = 120; Sfx.engine(0); }
    else if (!S.queue.length && !S.foes.length) { if (++S.win > 180) finish(true); }
  }
  function finish(won) {
    if (S.done) return; S.done = true; Sfx.engine(0); emit(won?'win':'over');
    onEnd(result(won));
  }
  const result = won => ({ won, level:S.level, custom:S.custom, two:S.two, score:S.score, kills:S.kills,
    stars: !won ? 0 : S.players[0].lives >= 3 ? 3 : S.players[0].lives >= 1 ? 2 : 1,
    players: S.players.map(p => ({ lives:Math.max(0,p.lives), rank:p.lives<0?0:p.rank })) });

  /* --- малювання (власні спрайти) --- */
  const R = (c,x,y,w,h,col) => { c.fillStyle = col; c.fillRect(x,y,w,h); };
  function paintGrid() {
    lctx.clearRect(0,0,FIELD,FIELD);
    for (let y=0;y<N;y++) for (let x=0;x<N;x++) {
      const v = grid[y*N+x], px = x*4, py = y*4;
      if (v===1) { R(lctx,px,py,4,4,'#a84820'); R(lctx,px,py+3,4,1,'#501808'); R(lctx,px+(y&1?1:3),py,1,3,'#e08850'); }
      if (v===2) { R(lctx,px,py,4,4,'#9098a0'); R(lctx,px,py,3,1,'#e8f0f8'); R(lctx,px+3,py+1,1,3,'#505860'); }
      if (v===5) { R(lctx,px,py,4,4,'#a8d8e8'); if ((x+y)%3===0) R(lctx,px+1,py+1,2,1,'#fff'); }
    }
    dirty = false;
  }
  function drawCells(c, v, fn) { for (let i=0;i<N*N;i++) if (grid[i]===v) fn(c, (i%N)*4, Math.floor(i/N)*4); }
  function drawTank(x, y, dir, col, frame, heavy) {
    ctx.save(); ctx.translate(Math.round(x)+8, Math.round(y)+8); ctx.rotate(dir*Math.PI/2);
    for (const sx of [-7,4]) { R(ctx,sx,-6,3,13,'#404048'); for (let i=0;i<6;i++) R(ctx,sx,-6+((i*2+frame)%12),3,1,'#a0a0a8'); }
    ctx.fillStyle = col; ctx.beginPath(); // шестикутний корпус
    ctx.moveTo(-3,-6); ctx.lineTo(3,-6); ctx.lineTo(5,-1); ctx.lineTo(4,6); ctx.lineTo(-4,6); ctx.lineTo(-5,-1); ctx.fill();
    R(ctx,-2,-1,4,5,'#0005'); R(ctx,-1,-8,2,8,col); R(ctx,-1,0,2,2,'#fff');
    if (heavy) { R(ctx,-5,4,10,2,'#0008'); R(ctx,-2,-8,4,2,col); }
    ctx.restore();
  }
  function drawIcon(type, x, y) {
    ctx.fillStyle = '#50e8d8'; ctx.beginPath(); ctx.arc(x+8,y+8,8,0,7); ctx.fill(); R(ctx,x+3,y+3,10,10,'#14203c');
    ctx.fillStyle = '#ffe060'; ctx.font = '11px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText({star:'↑',bomb:'ϟ',spade:'▣',clock:'❄',helmet:'◎',life:'+'}[type], x+8, y+9);
  }
  function render() {
    if (!S) return;
    R(ctx,0,0,cv.width,cv.height,'#14203c'); R(ctx,OX-2,OY-2,FIELD+4,FIELD+4,'#2a9d94'); R(ctx,OX,OY,FIELD,FIELD,'#000');
    ctx.save(); ctx.translate(OX,OY);
    if (dirty) paintGrid();
    drawCells(ctx,3,(c,x,y) => { R(c,x,y,4,4,'#2038c0'); if (((x+y)/4 + (S.t>>5))%4===0) R(c,x,y+1,3,1,'#80a8ff'); });
    ctx.drawImage(layer,0,0);
    // штаб: кристал
    ctx.fillStyle = S.baseAlive ? '#50e8d8' : '#555'; ctx.beginPath();
    if (S.baseAlive) { ctx.moveTo(104,193); ctx.lineTo(111,200); ctx.lineTo(104,207); ctx.lineTo(97,200); }
    else { ctx.moveTo(97,207); ctx.lineTo(101,200); ctx.lineTo(104,205); ctx.lineTo(108,201); ctx.lineTo(111,207); }
    ctx.fill();
    for (const p of S.players) if (!p.dead && p.lives>=0 && !(p.stun && S.t&8)) {
      drawTank(p.x,p.y,p.dir, SKINS[p.p===0?skin:(skin===1?0:1)].col, p.moving?S.t>>2:0, p.rank>=3);
      for (let i=0;i<p.rank;i++) R(ctx,p.x+1+i*3,p.y+15,2,1,'#fff');
      if (p.shield && S.t&4) { ctx.strokeStyle = '#fff'; ctx.strokeRect(p.x-.5,p.y-.5,17,17); }
    }
    for (const f of S.foes) {
      if (f.appear) { const r = 2 + (f.appear>>2)%6; R(ctx,f.x+8-r,f.y+7,r*2,2,'#fff'); R(ctx,f.x+7,f.y+8-r,2,r*2,'#fff'); continue; }
      let col = f.type===2 ? ARMOR[f.hp-1] : ENEMY[f.type].col;
      if (f.flash && S.t&8) col = '#ff3030';
      drawTank(f.x,f.y,f.dir,col, S.freeze?0:S.t>>2, f.type===2);
    }
    for (const b of S.bullets) R(ctx,Math.round(b.x)-2,Math.round(b.y)-2,4,4, b.power?'#ffe060':'#fff');
    drawCells(ctx,4,(c,x,y) => { R(c,x,y,3,3,'#207028'); R(c,x+2,y+2,2,2,'#58b838'); });
    if (S.bonus && S.t&16) drawIcon(S.bonus.type, S.bonus.x, S.bonus.y);
    for (const e of S.booms) { const r = e.big ? 3+e.t/2 : 2+e.t/3;
      ctx.fillStyle = e.t&4 ? '#ffd040' : '#ff6020'; for (let a=0;a<8;a++) R(ctx,e.x+Math.cos(a*.785)*r-2,e.y+Math.sin(a*.785)*r-2,4,4,ctx.fillStyle); }
    if (S.over) { ctx.fillStyle = '#f04030'; ctx.font = '12px "Press Start 2P", monospace'; ctx.textAlign='center'; ctx.fillText('КІНЕЦЬ ГРИ',104,104); }
    ctx.restore(); hud();
  }
  function hud() {
    const x = 226; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '8px "Press Start 2P", monospace';
    const text = (t,y,c) => { ctx.fillStyle = c; ctx.fillText(t,x,y); };
    text('СЕКТОР',12,'#50e8d8'); text(String(S.level),24,'#fff');
    text('ВОРОГИ',48,'#50e8d8'); text(String(S.queue.length + S.foes.length),60,'#fff');
    R(ctx,x,72,60,4,'#05080f'); R(ctx,x,72,(S.queue.length + S.foes.length)*3,4,'#e07038');
    S.players.forEach((p,i) => { text((i+1)+'P',100+i*30,'#f0b830'); text('♥'+Math.max(0,p.lives),112+i*30,'#fff'); });
    text('ОЧКИ',184,'#50e8d8'); text(String(S.score),196,'#fff');
  }

  /* --- цикл --- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    acc += Math.min(100, now - last); last = now;
    while (acc >= STEP) {
      acc -= STEP;
      if (remote) { if (S) { S.t++; S.booms = S.booms.filter(e => ++e.t < (e.big?24:10)); } }
      else if (!paused) update();
      if (netTick && !paused) netTick();
    }
    render();
  }
  function run() { cancelAnimationFrame(raf); paused = false; acc = 0; last = performance.now(); dirty = true; raf = requestAnimationFrame(frame); }
  function stop() { cancelAnimationFrame(raf); Sfx.engine(0); netTick = null; S = null; }

  /* --- мережа: хост віддає знімки, гість лише малює --- */
  function snapshot() {
    if (!S) return null;
    const o = { ...S, queue:S.queue.length, bullets:S.bullets.map(({src,...b}) => b), ev:events, gv:gridVer };
    events = []; return JSON.stringify(o);
  }
  function applySnapshot(json) {
    const o = JSON.parse(json); o.queue = Array(o.queue).fill(0);
    const first = !S; S = o; o.ev.forEach(n => Sfx.play(n));
    remote = true; if (first) run();
    if (o.done) onEnd(result(o.players.some(p=>p.lives>=0) && o.baseAlive));
  }
  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    layer = document.createElement('canvas'); layer.width = layer.height = FIELD; lctx = layer.getContext('2d');
  }
  return { init, start, stop, inputs, SKINS, snapshot, applySnapshot,
    gridString: () => grid.join(''), setGrid: s => { grid.set([...s].map(Number)); dirty = true; },
    get gridVer() { return gridVer; }, get state() { return S; },
    set onEnd(f) { onEnd = f; }, set netTick(f) { netTick = f; }, set skin(v) { skin = v; },
    set paused(v) { paused = v; if (v) Sfx.engine(0); }, get paused() { return paused; },
    joinRemote() { stop(); remote = true; },
    _update: update };
})();
