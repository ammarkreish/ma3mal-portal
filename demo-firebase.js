// نسخة تجريبية من مكتبة Firebase بتشتغل جوّا المتصفح بس (بدون سيرفر).
// بتستعمل نفس الدوال اللي بيستعملها البورتال، والبيانات بتنحفظ بـ localStorage.
// كل تبويب إله تسجيل دخول لحاله (sessionStorage)، والبيانات مشتركة بين التبويبات.
// ملاحظة: قواعد الحماية (firestore.rules) ما بتنطبق هون، بتنطبق على Firebase الحقيقي بس.
const DBK = "ma3mal_demo_db", AUK = "ma3mal_demo_auth", SEK = "ma3mal_demo_session";
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
let DB = load(DBK, {});
const save = () => { localStorage.setItem(DBK, JSON.stringify(DB)); };
const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
const listeners = new Set();
let pending = false;
function notify() { if (pending) return; pending = true; queueMicrotask(() => { pending = false; listeners.forEach(l => l.fire()) }) }
addEventListener("storage", e => { if (e.key === DBK) { DB = load(DBK, {}); notify() } });
const err = (code, msg) => Object.assign(new Error(msg || code), { code });

/* ===== app ===== */
export function initializeApp(cfg, name = "[DEFAULT]") { return { name, cfg } }
export async function deleteApp() { }

/* ===== auth ===== */
const auths = {};
export function getAuth(app) {
  if (!auths[app.name]) {
    const main = app.name === "[DEFAULT]";
    const a = { app, main, cbs: new Set(), currentUser: null };
    if (main) { const s = sessionStorage.getItem(SEK); if (s) a.currentUser = JSON.parse(s) }
    auths[app.name] = a;
  }
  return auths[app.name];
}
function setUser(a, u) {
  a.currentUser = u;
  if (a.main) u ? sessionStorage.setItem(SEK, JSON.stringify(u)) : sessionStorage.removeItem(SEK);
  a.cbs.forEach(cb => setTimeout(() => cb(u), 0));
}
export function onAuthStateChanged(a, cb) { a.cbs.add(cb); setTimeout(() => cb(a.currentUser), 0); return () => a.cbs.delete(cb) }
export async function signInWithEmailAndPassword(a, email, pw) {
  const U = load(AUK, {}), r = U[email];
  if (!r || r.pw !== pw) throw err("auth/invalid-credential", "اليوزر نيم أو كلمة السر غلط");
  setUser(a, { uid: r.uid, email });
  return { user: a.currentUser };
}
export async function createUserWithEmailAndPassword(a, email, pw) {
  const U = load(AUK, {});
  if (U[email]) throw err("auth/email-already-in-use");
  if (!pw || pw.length < 6) throw err("auth/weak-password");
  const uid = "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  U[email] = { uid, pw }; localStorage.setItem(AUK, JSON.stringify(U));
  setUser(a, { uid, email });
  return { user: a.currentUser };
}
export async function signOut(a) { setUser(a, null) }
export const EmailAuthProvider = { credential: (email, pw) => ({ email, pw }) };
export async function reauthenticateWithCredential(u, c) { const r = load(AUK, {})[c.email]; if (!r || r.pw !== c.pw) throw err("auth/wrong-password") }
export async function updatePassword(u, pw) { if (!pw || pw.length < 6) throw err("auth/weak-password"); const U = load(AUK, {}); U[u.email].pw = pw; localStorage.setItem(AUK, JSON.stringify(U)) }
export function connectAuthEmulator() { }
export async function setPersistence() { }
export const inMemoryPersistence = {}, browserLocalPersistence = {};

/* ===== firestore ===== */
export function initializeFirestore() { return { demo: true } }
export const persistentLocalCache = () => ({}), persistentMultipleTabManager = () => ({});
export function connectFirestoreEmulator() { }
const join = parts => parts.flat().join("/");
function refFor(path) {
  const p = path.split("/");
  const mk = (segs) => segs.length ? { id: segs[segs.length - 1], path: segs.join("/"), parent: segs.length > 1 ? mk(segs.slice(0, -1)) : null } : null;
  return { type: "doc", path, id: p[p.length - 1], parent: mk(p.slice(0, -1)) };
}
export function doc(base, ...parts) { const pre = base.path ? [base.path] : []; return refFor(join([...pre, ...parts])) }
export function collection(base, ...parts) { const pre = base.path ? [base.path] : []; return { type: "col", path: join([...pre, ...parts]) } }
export function collectionGroup(fs, id) { return { type: "group", id } }
export const where = (f, op, v) => ({ k: "where", f, op, v }), orderBy = (f, d = "asc") => ({ k: "order", f, d }), limit = n => ({ k: "limit", n });
export function query(base, ...cs) { return { type: "query", base, cs } }
const get = (o, f) => f.split(".").reduce((x, k) => x?.[k], o);
function snapDoc(path) { const d = DB[path]; return { id: path.split("/").pop(), ref: refFor(path), exists: () => d !== undefined, data: () => clone(d) } }
function runQuery(q) {
  const base = q.type === "query" ? q.base : q, cs = q.type === "query" ? q.cs : [];
  let paths = Object.keys(DB).filter(p => {
    const s = p.split("/");
    if (base.type === "group") return s.length >= 2 && s[s.length - 2] === base.id;
    return p.startsWith(base.path + "/") && s.length === base.path.split("/").length + 1;
  });
  for (const c of cs.filter(c => c.k === "where")) paths = paths.filter(p => {
    const v = get(DB[p], c.f);
    return c.op === "==" ? v === c.v : c.op === "in" ? c.v.includes(v) : c.op === "!=" ? v !== c.v : c.op === ">" ? v > c.v : c.op === "<" ? v < c.v : c.op === ">=" ? v >= c.v : v <= c.v;
  });
  const o = cs.find(c => c.k === "order");
  if (o) paths.sort((a, b) => { const x = get(DB[a], o.f) ?? 0, y = get(DB[b], o.f) ?? 0; return (x > y ? 1 : x < y ? -1 : 0) * (o.d === "desc" ? -1 : 1) });
  const l = cs.find(c => c.k === "limit"); if (l) paths = paths.slice(0, l.n);
  const docs = paths.map(snapDoc);
  return { docs, size: docs.length, empty: !docs.length };
}
export async function getDoc(r) { return snapDoc(r.path) }
export async function getDocs(q) { return runQuery(q) }
function applyUpdate(path, data) {
  if (DB[path] === undefined) throw err("not-found", "الملف مش موجود");
  const d = clone(DB[path]);
  for (const [k, v] of Object.entries(data)) {
    const ks = k.split("."); let o = d;
    for (const x of ks.slice(0, -1)) { if (typeof o[x] !== "object" || o[x] === null) o[x] = {}; o = o[x] }
    o[ks[ks.length - 1]] = clone(v);
  }
  DB[path] = d;
}
export async function setDoc(r, data) { DB[r.path] = clone(data); save(); notify() }
export async function updateDoc(r, data) { applyUpdate(r.path, data); save(); notify() }
export async function deleteDoc(r) { delete DB[r.path]; save(); notify() }
export async function addDoc(c, data) { const r = doc(c, "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); await setDoc(r, data); return r }
export function writeBatch() {
  const ops = [];
  const b = {
    set(r, d) { ops.push(() => { DB[r.path] = clone(d) }); return b },
    update(r, d) { ops.push(() => applyUpdate(r.path, d)); return b },
    delete(r) { ops.push(() => { delete DB[r.path] }); return b },
    async commit() { const backup = JSON.stringify(DB); try { ops.forEach(f => f()) } catch (e) { DB = JSON.parse(backup); throw e } save(); notify() }
  };
  return b;
}
export function onSnapshot(r, next, error) {
  let last = null;
  const l = {
    fire() {
      try {
        const s = r.type === "doc" ? snapDoc(r.path) : runQuery(r);
        const key = JSON.stringify(r.type === "doc" ? DB[r.path] ?? null : s.docs.map(d => [d.id, DB[d.ref.path]]));
        if (key === last) return; last = key; next(s);
      } catch (e) { error?.(e) }
    }
  };
  listeners.add(l); setTimeout(() => l.fire(), 0);
  return () => listeners.delete(l);
}
export const serverTimestamp = () => Date.now(), arrayUnion = (...a) => a, arrayRemove = () => [], deleteField = () => undefined;

/* ===== شريط وضع التجربة ===== */
addEventListener("DOMContentLoaded", () => {
  const b = document.createElement("div");
  b.style.cssText = "background:#f0a020;color:#000;font:600 12px/1.3 'IBM Plex Sans Arabic',sans-serif;padding:4px 12px;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap";
  b.innerHTML = `🧪 وضع تجربة: البيانات على هالمتصفح بس <button type="button" style="border:0;background:#000;color:#fff;border-radius:999px;padding:4px 8px;font:inherit;cursor:pointer">مسح وبداية جديدة</button> <button type="button" aria-label="إخفاء" style="border:0;background:none;font:inherit;cursor:pointer">✕</button>`;
  const [reset, hide] = b.querySelectorAll("button");
  reset.onclick = () => { if (reset.dataset.sure) { localStorage.removeItem(DBK); localStorage.removeItem(AUK); sessionStorage.removeItem(SEK); location.reload() } else { reset.dataset.sure = 1; reset.textContent = "متأكد؟ اضغط كمان مرة" } };
  hide.onclick = () => b.remove();
  document.body.prepend(b);
});
