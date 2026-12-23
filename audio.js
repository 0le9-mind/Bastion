/* Звуки синтезуються Web Audio API, без файлів */
const Sfx = (() => {
  let ctx, master, hum, humGain, muted = localStorage.getItem('b500_mute') === '1';
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : .5; master.connect(ctx.destination);
    hum = ctx.createOscillator(); humGain = ctx.createGain(); hum.type = 'triangle';
    hum.frequency.value = 55; humGain.gain.value = 0; hum.connect(humGain).connect(master); hum.start();
  }
  function tone(f1, f2, dur, type = 'square', vol = .2, at = 0) {
    if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur);
  }
  function noise(dur, vol, cut) {
    if (!ctx) return; const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random()*2-1) * (1 - i/n);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = b; f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = vol; s.connect(f).connect(g).connect(master); s.start();
  }
  const seq = (notes, step, type) => notes.forEach((f,i) => tone(f, f, step*1.3, type, .16, i*step));
  const bank = {
    shot: () => tone(700, 160, .09), ricochet: () => tone(1800, 900, .06, 'triangle', .2),
    brick: () => noise(.08, .35, 1800), boom: () => noise(.3, .7, 900),
    base: () => { noise(.9, 1, 600); tone(220, 30, .9, 'sawtooth', .3); },
    bonus: () => seq([660,880,1320], .06), appear: () => seq([440,554], .08, 'triangle'),
    win: () => seq([523,659,784,1047,784,1047], .11), over: () => seq([392,330,262,196,131], .18, 'sawtooth'),
  };
  return {
    init, play: n => { if (!muted && bank[n]) bank[n](); },
    engine(state) { // 0 тиша, 1 холостий, 2 рух
      if (!ctx) return; humGain.gain.setTargetAtTime([0,.05,.11][state], ctx.currentTime, .03);
      hum.frequency.setTargetAtTime(state === 2 ? 88 : 52, ctx.currentTime, .03);
    },
    get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem('b500_mute', muted ? '1' : '0'); if (master) master.gain.value = muted ? 0 : .5; return muted; },
  };
})();
