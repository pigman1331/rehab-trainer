// 資料存取：本機 localStorage 為主，登入 Firebase 後自動雙向同步到 Firestore。
import { FIREBASE_CONFIG, FIREBASE_SDK_VERSION as V } from './config.js';

const KEY = 'rehab-app.v1';
const DEFAULT_SETTINGS = {
  showFigure: true, voice: true, beat: true, record: false,
  rate: 1.0, volume: 0.8, prepSec: 5, overrides: {}, excluded: {},
};

let data = load();
const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY)) || {};
    return { sessions: d.sessions || [], settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) }, settingsUpdated: d.settingsUpdated || 0 };
  } catch { return { sessions: [], settings: { ...DEFAULT_SETTINGS }, settingsUpdated: 0 }; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(data)); emit(); }

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function getSettings() { return data.settings; }
export function setSettings(patch) {
  data.settings = { ...data.settings, ...patch };
  data.settingsUpdated = Date.now();
  save();
  cloud.saveSettings();
}

export function getSessions() {
  return data.sessions.filter(s => !s.deleted).sort((a, b) => b.date.localeCompare(a.date));
}
export function getSession(id) { return data.sessions.find(s => s.id === id); }
export function addSession(s) {
  const rec = { id: uid(), date: new Date().toISOString(), updated: Date.now(), ...s };
  data.sessions.push(rec); save(); cloud.saveSession(rec);
  return rec;
}
export function updateSession(id, patch) {
  const s = getSession(id); if (!s) return;
  Object.assign(s, patch, { updated: Date.now() }); save(); cloud.saveSession(s);
}
export function deleteSession(id) { updateSession(id, { deleted: true }); }

export function exportJSON() { return JSON.stringify(data, null, 2); }
export function importJSON(text) {
  const d = JSON.parse(text);
  if (!Array.isArray(d.sessions)) throw new Error('格式不正確');
  mergeSessions(d.sessions);
  if (d.settings) data.settings = { ...data.settings, ...d.settings };
  save();
  getSessions().forEach(s => cloud.saveSession(s));
}
function mergeSessions(list) {
  const map = new Map(data.sessions.map(s => [s.id, s]));
  const changedLocal = [];
  for (const s of list) {
    const cur = map.get(s.id);
    if (!cur || (s.updated || 0) > (cur.updated || 0)) map.set(s.id, s);
  }
  data.sessions = [...map.values()];
  return changedLocal;
}

// 打卡相關計算
export const dayKey = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export function checkedDays() {
  const set = new Map();
  for (const s of getSessions()) { const k = dayKey(s.date); set.set(k, (set.get(k) || 0) + 1); }
  return set;
}
export function streak() {
  const days = checkedDays(); let n = 0; const d = new Date();
  if (!days.has(dayKey(d.toISOString()))) d.setDate(d.getDate() - 1); // 今天還沒打卡不中斷
  while (days.has(dayKey(d.toISOString()))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ---------- Firebase 雲端 ----------
export const cloud = {
  enabled: !!FIREBASE_CONFIG, ready: false, user: null, error: null, syncing: false,
  fb: null,
  async init() {
    if (!this.enabled) return;
    try {
      const base = `https://www.gstatic.com/firebasejs/${V}`;
      const [app, auth, fs] = await Promise.all([
        import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`),
      ]);
      const a = app.initializeApp(FIREBASE_CONFIG);
      this.fb = { auth, fs, authI: auth.getAuth(a), db: fs.getFirestore(a) };
      this.ready = true;
      auth.onAuthStateChanged(this.fb.authI, async user => {
        this.user = user; emit();
        if (user) await this.syncAll();
      });
      try { await auth.getRedirectResult(this.fb.authI); } catch (e) { console.warn(e); }
    } catch (e) { this.error = e.message; console.error(e); emit(); }
  },
  async signIn() {
    const { auth, authI } = this.fb;
    const p = new auth.GoogleAuthProvider();
    try { await auth.signInWithPopup(authI, p); }
    catch (e) {
      if (/popup/i.test(e.code || '')) await auth.signInWithRedirect(authI, p);
      else throw e;
    }
  },
  async signOut() { await this.fb.auth.signOut(this.fb.authI); },
  col() { const { fs, db } = this.fb; return fs.collection(db, 'users', this.user.uid, 'sessions'); },
  async syncAll() {
    if (!this.user) return;
    this.syncing = true; emit();
    try {
      const { fs, db } = this.fb;
      const snap = await fs.getDocs(this.col());
      const remote = snap.docs.map(d => d.data());
      const remoteMap = new Map(remote.map(r => [r.id, r]));
      mergeSessions(remote);
      // 上傳本機較新或雲端沒有的
      for (const s of data.sessions) {
        const r = remoteMap.get(s.id);
        if (!r || (s.updated || 0) > (r.updated || 0)) await fs.setDoc(fs.doc(this.col(), s.id), clean(s));
      }
      const userDoc = fs.doc(db, 'users', this.user.uid);
      const u = await fs.getDoc(userDoc);
      const rs = u.exists() ? u.data() : null;
      if (rs && (rs.settingsUpdated || 0) > (data.settingsUpdated || 0)) {
        data.settings = { ...DEFAULT_SETTINGS, ...rs.settings }; data.settingsUpdated = rs.settingsUpdated;
      } else await this.saveSettings();
      localStorage.setItem(KEY, JSON.stringify(data));
      this.lastSync = Date.now();
      window.dispatchEvent(new Event('rehab-synced'));
    } catch (e) { this.error = e.message; console.error(e); }
    this.syncing = false; emit();
  },
  async saveSession(s) {
    if (!this.user) return;
    try { const { fs } = this.fb; await fs.setDoc(fs.doc(this.col(), s.id), clean(s)); }
    catch (e) { console.error(e); this.error = e.message; emit(); }
  },
  async saveSettings() {
    if (!this.user) return;
    try {
      const { fs, db } = this.fb;
      await fs.setDoc(fs.doc(db, 'users', this.user.uid), { settings: data.settings, settingsUpdated: data.settingsUpdated || Date.now() }, { merge: true });
    } catch (e) { console.error(e); }
  },
};
const clean = o => JSON.parse(JSON.stringify(o));
