/* Firebase (анонімний вхід + Realtime Database). localStorage — основне сховище, хмара — синхронізація. */
// значення беруться з config.js у корені
const CONFIG = { apiKey: SETTINGS.firebaseKey.trim(), databaseURL: SETTINGS.firebaseUrl.trim() };
const BOT_APP_URL = SETTINGS.botLink.trim().replace(/\/$/, '');

const Cloud = (() => {
  const KEY = 'b500_save';
  const fresh = () => ({ level:1, best:0, stars:{}, skin:0, scanlines:false, dirty:false });
  let data = fresh(), db = null, uid = null, ready = Promise.resolve(false);
  try { data = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };
  const tgUser = () => window.Telegram?.WebApp?.initDataUnsafe?.user;
  const name = () => String(tgUser()?.first_name || 'Гравець').slice(0, 24);
  const starsTotal = () => Object.values(data.stars).reduce((a,b) => a+b, 0);

  function merge(r) {
    if (!r) return;
    data.level = Math.max(data.level, r.level || 1); data.best = Math.max(data.best, r.best || 0);
    for (const [k,v] of Object.entries(r.stars || {})) data.stars[k] = Math.max(data.stars[k] || 0, v);
  }
  function init() {
    if (!CONFIG.apiKey || !CONFIG.databaseURL || !window.firebase) return ready;
    ready = (async () => {
      try {
        if (!firebase.apps.length) firebase.initializeApp(CONFIG);
        uid = (await firebase.auth().signInAnonymously()).user.uid; db = firebase.database();
        const snap = await db.ref('users/'+uid).get();
        const v = snap.val(); if (v) merge(JSON.parse(v.save));
        persist(); flush(); return true;
      } catch (e) { console.warn('Firebase:', e.message); return false; }
    })();
    return ready;
  }
  async function flush() {
    if (!db || !data.dirty || !navigator.onLine) return;
    try {
      data.dirty = false;
      await db.ref('users/'+uid).set({ save: JSON.stringify({ level:data.level, best:data.best, stars:data.stars }) });
      if (data.best > 0) await db.ref('leaderboard/'+uid).set({ name:name(), score:data.best, level:data.level });
    } catch (e) { data.dirty = true; console.warn('sync:', e.message); }
    persist();
  }
  window.addEventListener('online', () => { if (!db) init(); else flush(); });
  return {
    init, data, starsTotal, persist,
    save() { data.dirty = true; persist(); flush(); },
    async top() {
      if (!(await ready)) return null;
      const s = await db.ref('leaderboard').orderByChild('score').limitToLast(20).get(), a = [];
      s.forEach(c => { a.push({ ...c.val(), me:c.key === uid }); });
      return a.reverse();
    },
    get db() { return db; }, get uid() { return uid; }, get ready() { return ready; },
  };
})();
