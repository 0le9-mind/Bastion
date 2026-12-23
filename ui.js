/* Меню, керування, статистика, редактор, кооп */
(() => {
  const $ = s => document.querySelector(s), tg = window.Telegram?.WebApp, D = Cloud.data;
  const screen = $('#screen'), gameBox = $('#game');
  let carry = null, mode = { two:false }, net = null, page = 0, filter = 'all';

  if (tg) { tg.ready(); tg.expand(); tg.disableVerticalSwipes?.(); tg.setHeaderColor?.('#000000'); }
  document.addEventListener('touchmove', e => { if (!e.target.closest('#screen')) e.preventDefault(); }, { passive:false });
  ['gesturestart','dblclick','contextmenu'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
  document.addEventListener('pointerdown', () => Sfx.init());
  Game.init($('#cv'));

  function show(html, actions = {}) {
    gameBox.hidden = true; screen.hidden = false; screen.innerHTML = html; screen.scrollTop = 0;
    screen.querySelectorAll('[data-a]').forEach(el => el.onclick = () => actions[el.dataset.a](el));
  }
  const btn = (a, t, extra='') => `<button data-a="${a}" ${extra}>${t}</button>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  function menu() {
    leave(); Game.stop(); carry = null; mode = { two:false }; document.body.classList.remove('duo');
    show(`<h1>БАСТІОН<br><em>500</em></h1><p>★ ${Cloud.starsTotal()} · рекорд ${D.best}</p>
      ${btn('go','▶ РІВЕНЬ '+D.level)}${btn('lv','ВИБІР РІВНЯ')}${btn('duo','2 ГРАВЦІ (ОДИН ЕКРАН)')}${btn('inv','ЗАПРОСИТИ ДРУГА')}
      ${btn('ed','РЕДАКТОР')}${btn('top','ЛІДЕРИ')}${btn('set','НАЛАШТУВАННЯ')}`,
      { go:() => play(D.level), lv:() => { page = Math.floor((D.level-1)/50); levels(); },
        duo:() => { mode = { two:true }; play(D.level); }, inv:host, ed:editor, top:leaders, set:settings });
  }
  function levels() {
    let list = Array.from({length:500}, (_,i) => i+1);
    if (filter === 'done') list = list.filter(n => D.stars[n]);
    if (filter === 'new') list = list.filter(n => !D.stars[n]);
    const pages = Math.max(1, Math.ceil(list.length/50)); page = Math.min(Math.max(page,0), pages-1);
    show(`<h2>РІВНІ</h2><input id="q" type="number" min="1" max="500" placeholder="№ 1–500">${btn('find','ГРАТИ №')}
      <div class="row">${[['all','УСІ'],['done','ПРОЙДЕНІ'],['new','НОВІ']].map(([k,t]) => btn('f',t,`data-k="${k}" class="${filter===k?'on':''}"`)).join('')}</div>
      <div class="grid">${list.slice(page*50,page*50+50).map(n => btn('lv',`${n}<small>${'★'.repeat(D.stars[n]||0)}</small>`,`data-n="${n}"`)).join('')}</div>
      <div class="row">${btn('prev','◀')}<span>${page+1}/${pages}</span>${btn('next','▶')}</div>${btn('back','НАЗАД')}`,
      { find:() => { const n = +$('#q').value; if (n>=1 && n<=500) play(Math.floor(n)); },
        f:el => { filter = el.dataset.k; page = 0; levels(); }, lv:el => play(+el.dataset.n),
        prev:() => { page--; levels(); }, next:() => { page++; levels(); }, back:menu });
  }
  async function leaders() {
    show(`<h2>ТОП-20</h2><p>Завантаження…</p>${btn('back','НАЗАД')}`, { back:menu });
    let rows = null; try { rows = await Cloud.top(); } catch (e) {}
    show(`<h2>ТОП-20</h2>${rows ? `<ol>${rows.map(r => `<li class="${r.me?'me':''}">${esc(r.name)} — ${+r.score} (р.${+r.level})</li>`).join('')}</ol>`
      : `<p>Немає зв'язку з хмарою. Ваш рекорд: ${D.best}</p>`}${btn('back','НАЗАД')}`, { back:menu });
  }
  function settings() {
    const stars = Cloud.starsTotal();
    show(`<h2>НАЛАШТУВАННЯ</h2>${btn('snd','ЗВУК: '+(Sfx.muted?'ВИМК':'УВІМК'))}${btn('scan','СКАНЛАЙНИ: '+(D.scanlines?'УВІМК':'ВИМК'))}
      <p>Скіни (маєте ★ ${stars})</p>${Game.SKINS.map((s,i) => btn('skin', `<b style="color:${s.col}">■</b> ${s.name}${stars<s.need?' 🔒★'+s.need:''}`,
      `data-i="${i}" class="${D.skin===i?'on':''}" ${stars<s.need?'disabled':''}`)).join('')}${btn('back','НАЗАД')}`,
      { snd:() => { Sfx.toggle(); icons(); settings(); },
        scan:() => { D.scanlines = !D.scanlines; Cloud.persist(); apply(); settings(); },
        skin:el => { D.skin = +el.dataset.i; Cloud.persist(); apply(); settings(); }, back:menu });
  }
  const apply = () => { document.body.classList.toggle('scan', D.scanlines); Game.skin = D.skin; };
  const icons = () => { $('#mute').textContent = Sfx.muted ? '🔇' : '🔊'; };

  function play(level, map) {
    Sfx.init(); screen.hidden = true; gameBox.hidden = false;
    document.body.classList.toggle('duo', mode.two && !net);
    Game.start({ level, map, two:mode.two, carry });
  }

  Game.onEnd = r => {
    const me = net?.role === 'guest' ? 1 : 0;
    if (!r.custom && me === 0) {
      D.best = Math.max(D.best, r.score);
      if (r.won) { D.stars[r.level] = Math.max(D.stars[r.level]||0, r.stars); D.level = Math.max(D.level, Math.min(500, r.level+1)); }
      Cloud.save();
    }
    setTimeout(() => stats(r), 900);
  };
  function stats(r) {
    if (!Game.state) return;
    const names = ['Звичайний','Швидкий','Броньований','Гарматний'], pts = [100,200,400,300];
    const rows = names.map((n,t) => `<tr><td>${n}</td>${(r.two?[0,1]:[0]).map(p => `<td>${r.kills[p][t]}×${pts[t]}</td>`).join('')}</tr>`).join('');
    const guest = net?.role === 'guest';
    show(`<h2>${r.won ? (r.level===500?'ПЕРЕМОГА!':'РІВЕНЬ '+r.level+' ПРОЙДЕНО') : 'КІНЕЦЬ ГРИ'}</h2>
      ${r.won?`<p class="stars">${'★'.repeat(r.stars)}</p>`:''}<table>${rows}</table><p>ОЧКИ: ${r.score}</p>
      ${guest ? '<p>Чекаємо на хоста…</p>' : btn('next', r.won && r.level<500 && !r.custom ? 'ДАЛІ ▶' : 'ЩЕ РАЗ')}${btn('menu','МЕНЮ')}`,
      { next:() => { carry = r.won && !r.custom ? { score:r.score, players:r.players.map(p => ({ lives:Math.max(1,p.lives), rank:p.rank })) } : null;
          if (r.custom) play(1, custom); else play(r.won && r.level<500 ? r.level+1 : r.level); }, menu });
  }

  /* --- редактор --- */
  const TYPES = ['.','B','S','W','F','I'], COL = { '.':'#000', B:'#a84820', S:'#9098a0', W:'#2038c0', F:'#207028', I:'#a8d8e8' };
  let custom = null, brush = 'B';
  function editor() {
    try { custom = custom || JSON.parse(localStorage.getItem('b500_map')); } catch (e) {}
    custom = custom || Array(13).fill('.'.repeat(13));
    show(`<h2>РЕДАКТОР</h2><div class="row">${TYPES.map(t => btn('br','',`data-t="${t}" style="background:${COL[t]}" class="sw ${brush===t?'on':''}"`)).join('')}</div>
      <div class="ed">${custom.join('').split('').map((c,i) => `<i data-a="c" data-i="${i}" style="background:${COL[c]}"></i>`).join('')}</div>
      ${btn('play','▶ ГРАТИ')}${btn('clr','ОЧИСТИТИ')}${btn('back','НАЗАД')}`,
      { br:el => { brush = el.dataset.t; editor(); },
        c:el => { const i = +el.dataset.i, y = Math.floor(i/13), x = i%13; const row = [...custom[y]]; row[x] = brush; custom[y] = row.join('');
          el.style.background = COL[brush]; localStorage.setItem('b500_map', JSON.stringify(custom)); },
        clr:() => { custom = Array(13).fill('.'.repeat(13)); editor(); },
        play:() => { const g = custom.map(r => [...r]); for (const [x,y] of [...Levels.SPAWNS, ...Levels.PLAYERS]) g[y][x] = '.';
          for (const [x,y] of [[5,11],[6,11],[7,11],[5,12],[6,12],[7,12]]) g[y][x] = '.'; custom = g.map(r => r.join('')); carry = null; play(1, custom); },
        back:menu });
  }

  /* --- кооп онлайн --- */
  function leave() {
    if (!net) return;
    net.refs.forEach(r => r.off()); clearInterval(net.timer);
    if (net.role === 'host') net.room.remove().catch(()=>{}); net = null; Game.netTick = null;
  }
  async function host() {
    show(`<h2>КООП</h2><p>Підключення…</p>${btn('back','НАЗАД')}`, { back:menu });
    if (!(await Cloud.init()) && !(await Cloud.ready)) return show(`<p>Для гри онлайн налаштуйте Firebase і перевірте мережу.</p>${btn('back','НАЗАД')}`, { back:menu });
    const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b%31]).join('');
    const room = Cloud.db.ref('rooms/'+code);
    await room.child('host').set(Cloud.uid); room.onDisconnect().remove();
    const guestRef = room.child('guest');
    net = { role:'host', room, refs:[guestRef] };
    const link = BOT_APP_URL ? `${BOT_APP_URL}?startapp=${code}` : `${location.origin}${location.pathname}?room=${code}`;
    show(`<h2>КООП</h2><p>Код: <b>${code}</b></p>${btn('share','НАДІСЛАТИ ДРУГУ')}<p>Чекаємо…</p>${btn('back','НАЗАД')}`, { back:menu,
      share:() => { const u = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Захистімо бастіон разом!')}`;
        tg?.openTelegramLink ? tg.openTelegramLink(u) : navigator.clipboard?.writeText(link); } });
    guestRef.on('value', s => {
      if (!s.val() || net.started) return; net.started = true; mode = { two:true }; carry = null;
      const inRef = room.child('in'); net.refs.push(inRef);
      inRef.on('value', v => { if (v.val()) Object.assign(Game.inputs[1], v.val()); });
      play(D.level);
      let n = 0, gv = -1;
      Game.netTick = () => {
        if (++n % 5) return; // 12 знімків/с
        if (gv !== Game.gridVer) { gv = Game.gridVer; room.child('t').set(Game.gridString()); }
        const s = Game.snapshot(); if (s) room.child('s').set(s);
      };
    });
  }
  async function join(code) {
    show(`<h2>КООП</h2><p>Приєднання…</p>${btn('back','НАЗАД')}`, { back:menu });
    try {
      if (!(await Cloud.ready)) throw 0;
      const room = Cloud.db.ref('rooms/'+code);
      await room.child('guest').set(Cloud.uid);
      const s = room.child('s'), t = room.child('t'), h = room.child('host');
      net = { role:'guest', room, refs:[s,t,h] };
      Game.joinRemote(); let ended = false;
      t.on('value', v => { if (v.val()) Game.setGrid(v.val()); });
      s.on('value', v => {
        if (!v.val()) return; const o = JSON.parse(v.val());
        if (o.done && ended) return;
        if (!o.done) { ended = false; screen.hidden = true; gameBox.hidden = false; } else ended = true;
        Game.applySnapshot(v.val());
      });
      h.on('value', v => { if (!v.val()) menu(); });
      let prev = '';
      net.timer = setInterval(() => { const j = JSON.stringify(Game.inputs[0]); if (j !== prev) { prev = j; room.child('in').set(JSON.parse(j)); } }, 50);
    } catch (e) { show(`<p>Кімната недоступна або зайнята.</p>${btn('back','МЕНЮ')}`, { back:menu }); }
  }

  /* --- керування --- */
  const KEYS = [ { KeyW:0, KeyD:1, KeyS:2, KeyA:3 }, { ArrowUp:0, ArrowRight:1, ArrowDown:2, ArrowLeft:3 } ];
  const held = [[],[]];
  const local2 = () => mode.two && !net;
  function press(p, d, on) {
    held[p] = held[p].filter(x => x !== d); if (on) held[p].push(d);
    Game.inputs[p].dir = held[p].length ? held[p][held[p].length-1] : -1;
  }
  function key(e, on) {
    if (e.target.tagName === 'INPUT') return;
    let used = false;
    KEYS.forEach((m,i) => { if (e.code in m) { press(local2()?i:0, m[e.code], on); used = true; } });
    if (e.code === 'Space') { Game.inputs[0].fire = on; used = true; }
    if (e.code === 'Enter') { Game.inputs[local2()?1:0].fire = on; used = true; }
    if (on && (e.code === 'KeyP' || e.code === 'Escape') && !gameBox.hidden) pause();
    if (used && !gameBox.hidden) e.preventDefault();
  }
  addEventListener('keydown', e => key(e,true)); addEventListener('keyup', e => key(e,false));
  document.querySelectorAll('.pad').forEach(pad => {
    const p = +pad.dataset.p, dp = pad.querySelector('.dpad'), f = pad.querySelector('.fire');
    let cur = -1, id = null;
    const set = d => { if (d === cur) return; if (cur >= 0) press(p,cur,false); cur = d; if (d >= 0) press(p,d,true); dp.dataset.d = d; };
    const aim = e => { const r = dp.getBoundingClientRect(), x = e.clientX - r.left - r.width/2, y = e.clientY - r.top - r.height/2;
      if (Math.hypot(x,y) < 10) return; set(Math.abs(x) > Math.abs(y) ? (x>0?1:3) : (y>0?2:0)); };
    dp.addEventListener('pointerdown', e => { id = e.pointerId; dp.setPointerCapture(id); aim(e); });
    dp.addEventListener('pointermove', e => { if (e.pointerId === id) aim(e); });
    for (const n of ['pointerup','pointercancel']) dp.addEventListener(n, () => { id = null; set(-1); });
    f.addEventListener('pointerdown', e => { f.setPointerCapture(e.pointerId); Game.inputs[p].fire = true; });
    for (const n of ['pointerup','pointercancel']) f.addEventListener(n, () => Game.inputs[p].fire = false);
  });
  function reset() { held[0] = []; held[1] = []; Game.inputs.forEach(i => { i.dir = -1; i.fire = false; }); }
  function pause() {
    if (net) return; Game.paused = !Game.paused; reset();
    $('#pause').textContent = Game.paused ? '▶' : '⏸';
  }
  $('#pause').onclick = pause; $('#quit').onclick = menu;
  $('#mute').onclick = () => { Sfx.toggle(); icons(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { reset(); if (!net && !gameBox.hidden && !Game.paused) pause(); Sfx.engine(0); } });

  apply(); icons();
  const code = tg?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get('room');
  Cloud.init(); menu();
  if (code && /^[a-z0-9]{8}$/.test(code)) join(code);
})();
