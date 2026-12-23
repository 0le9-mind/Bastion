/* 35 авторських карт + детермінований генератор 36–500.
   Символи: . пусто, B цегла, S сталь, W вода, F кущі, I лід. Тайл = 16px, поле 13x13. */
(function (root) {
  // Кожна карта: 11 рядків (ряди 1–11), 7 лівих колонок; права половина — дзеркало.
  const HAND = [
 "......./BBB..../..B..F./..B.FFF/.....F./SS...../...BB../..BB.../.BB..BB/.....B./..B....",
 "...B.../..BBB../.BB.BB./BB...BB/....S../WW...../....S../BB...BB/.BB.BB./..B..../.......",
 "......./FFFF.../F..F.B./F.SF.B./F..F.BB/FFFF.../.....WW/.BBBB../....B../.S..B../.......",
 "......./BBBBB../......./..BBBBB/......./SSS..../......./..BBBSS/......./BBBB.../.......",
 "......./IIII.../IBBI..S/IBBI.../IIII.FF/.....FF/..IIII./..IBBI./..IIII./S....../.......",
 "....W../.BB.W../.BB..../....BBB/WWW..../......S/...WWW./BB...../BB..BB./....BB./.......",
 "......./S.B.B.B/......./.B.B.B./......./B.S.S.B/......./.B.B.B./......./B.B.B../.......",
 "......./....BBB/...BF../..BF.../.BF..SS/BF...../.BF..../..BF..W/...BF.W/....B../.......",
  ];
  function rnd(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const mirror = h => h + h.slice(0, 6).split('').reverse().join('');
  const blank = () => Array.from({ length: 13 }, () => Array(13).fill('.'));
  const SPAWNS = [[0,0],[6,0],[12,0]], PLAYERS = [[4,12],[8,12]], BASE = [6,12];

  function finalize(g) {
    for (const [x,y] of SPAWNS) g[y][x] = '.';
    for (const [x,y] of PLAYERS) { g[y][x] = '.'; g[y-1][x] = '.'; }
    for (const [x,y] of [[5,12],[5,11],[6,11],[7,11],[7,12]]) g[y][x] = '.'; // кільце штабу малює гра
    g[BASE[1]][BASE[0]] = '.';
    // прохідність: від кожного спавну ворога має існувати шлях (цегла руйнується)
    for (const [sx,sy] of SPAWNS) {
      if (reach(g, sx, sy)) continue;
      let x = sx, y = sy;
      while (y < 10) { y++; if ('SW'.includes(g[y][x])) g[y][x] = 'B'; }
      while (x !== 6) { x += x < 6 ? 1 : -1; if ('SW'.includes(g[y][x])) g[y][x] = 'B'; }
      if ('SW'.includes(g[11][6])) g[11][6] = 'B';
    }
    return g.map(r => r.join(''));
  }
  function reach(g, sx, sy) {
    const seen = new Set([sy*13+sx]), q = [[sx,sy]];
    while (q.length) {
      const [x,y] = q.pop();
      if (x === 6 && y === 11) return true;
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const a = x+dx, b = y+dy;
        if (a<0||b<0||a>12||b>12||seen.has(b*13+a)||'SW'.includes(g[b][a])) continue;
        seen.add(b*13+a); q.push([a,b]);
      }
    }
    return false;
  }
  function generate(n) {
    const r = rnd(n * 2654435761), g = blank(), hard = Math.min(1, n / 500);
    const pick = () => { const v = r();
      const st = .07 + .12*hard, wa = st + .10, bu = wa + .13, ic = bu + .08;
      return v < st ? 'S' : v < wa ? 'W' : v < bu ? 'F' : v < ic ? 'I' : 'B'; };
    const shapes = 16 + Math.floor(r()*8);
    for (let i = 0; i < shapes; i++) {
      const t = pick(), x = Math.floor(r()*7), y = 1 + Math.floor(r()*10), vert = r() < .5;
      const len = 1 + Math.floor(r() * (t === 'B' ? 4 : 3));
      for (let k = 0; k < len; k++) {
        const a = vert ? x : x+k, b = vert ? y+k : y;
        if (a < 7 && b < 12) { g[b][a] = t; g[b][12-a] = t; }
      }
    }
    return finalize(g);
  }
  function hand(n) {
    const g = blank(), count = HAND.length;
    if (n <= count) HAND[n-1].split('/').forEach((row,i) => {
      g[i+1] = mirror(row.padEnd(7,'.').slice(0,7)).split(''); });
    return finalize(g);
  }
  /* 9–35: авторські композиції з мотивів (лінії, блоки) — кожна задана вручну */
  const MOTIF = [ // [тип, x, y, ширина, висота] у лівій половині
   "B1122 B4142 S0601 B1822 B4842","W0551 B1232 B1832 S3411","F1355 B0261 B0961 S5512",
   "I0279 B2323 B2723 S6511","S2211 S4411 S2611 S4811 B1191 B0551","B1119 B3319 W5512 F0521",
   "W2213 W2713 B4221 B4821 S6412","F0231 F0831 B3171 S5311 S5711","B0271 B1471 B0671 B1871 S3411",
   "I1151 B2222 W4513 S0711","S1513 S5311 B1213 B1913 F4522","W0331 W4431 B1532 B2132 S6711",
   "B2129 S0511 S4511 F5112","F0177 B2224 B5612 S6311","I0171 I0971 B1324 B4324 S3612",
   "W1141 W1841 B2423 S5411 F0432","B1116 B3516 B5116 S0811 S6411","S0231 S4231 B1451 B1751 W6512",
   "F2292 B1113 B4713 S3511","B0311 B1411 B2511 B3611 B4711 S5311 W0811","W5151 B1223 B1723 S0611 S3611",
   "I2288 S2311 S4711 B1116","B1151 B1351 B1751 B1951 S0511 S6511","F0522 F3252 F3752 B1122 S5512",
   "S0431 B4421 W0631 B1122 B1822 F6412","B2115 B4615 W0512 S3311 S3811","S1111 S3311 S5511 B0751 B2921 W6213",
  ];
  function motif(n) {
    const g = blank();
    for (const m of MOTIF[n-9].split(' ')) {
      const t = m[0], [x,y,w,h] = m.slice(1).split('').map(Number);
      for (let b = y; b < Math.min(12, y+h); b++) for (let a = x; a < Math.min(7, x+w); a++) { g[b][a] = t; g[b][12-a] = t; }
    }
    return finalize(g);
  }
  const Levels = { count: 500, SPAWNS, PLAYERS, BASE, rnd, reach,
    get(n) { n = Math.max(1, Math.min(500, n|0)); return n <= 8 ? hand(n) : n <= 35 ? motif(n) : generate(n); },
    enemies(n) { // 20 ворогів; частка складних росте з рівнем
      const r = rnd(n * 7919), k = Math.min(1, (n-1)/120), out = [];
      for (let i = 0; i < 20; i++) { const v = r();
        out.push(v < .12+.2*k ? 2 : v < .25+.4*k ? 3 : v < .45+.45*k ? 1 : 0); }
      return out;
    } };
  root.Levels = Levels;
  if (typeof module !== 'undefined') module.exports = Levels;
})(typeof window !== 'undefined' ? window : globalThis);
