// تطبيق تنظيم العمل بالمعمل
// كل البيانات على Firebase (Auth + Firestore). ما في أي اتصال بـ Claude.
import { firebaseConfig, APP_NAME, USER_DOMAIN } from "./firebase-config.js";
import * as L from "./lib.js";
const {
  initializeApp, deleteApp,
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged,
  updatePassword, EmailAuthProvider, reauthenticateWithCredential, connectAuthEmulator,
  inMemoryPersistence,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, collectionGroup, getDoc, getDocs, getDocsFromServer, getDocFromServer, setDoc, updateDoc, onSnapshot, query, where, orderBy, limit
} = L;

// رقم النسخة: لازم يكون نفسه هون وبأول index.html وبأول app.css، حتى ما تشتغل ملفات من نسختين مع بعض
const VER = "13";
// ونسخة مكتبة Firebase اللي بدها ياها (أول سطر بـ lib.js)
const LIB = "2";

/* ================= إعداد ================= */
const $ = i => document.getElementById(i);
// الأيقونات: رسمات خفيفة موجودة بأول الصفحة. I = بتبدّل الإيموجي المعروف بأول النص بأيقونتنا (لنصوص التطبيق بس، مش لكتابة الناس)
const ic = n => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const ICM = { "🏭": "factory", "🗓": "cal", "📅": "cal", "💬": "chat", "📌": "task", "🛒": "cart", "👥": "people", "⚙️": "gear", "⚖️": "scale", "☀️": "sun", "🌙": "moon", "📣": "mega", "🎤": "mic", "⬇️": "sheet", "📊": "sheet", "📜": "hist", "👤": "user" };
const I = t => { const k = Object.keys(ICM).find(k => t.startsWith(k)); return k ? ic(ICM[k]) + t.slice(k.length) : t };
// أيقونة القسم من نوعه أو من اسمه، والباقي #
const chIc = k => { const n = chName(k); return k === "machines" || /ماكن|ماكين|مكن|صيان/.test(n) ? ic("machine") : k === buyDept() || /مشتري/.test(n) ? ic("cart") : /إنتاج|انتاج|خلط/.test(n) ? ic("scale") : /موارد|موظف|عمال/.test(n) ? ic("people") : /إدار|ادار|مالي/.test(n) ? ic("gear") : /^عام/.test(n) || k === "general" ? ic("mega") : `<i class="hs">#</i>` };
// صورة مع كلمتين للشاشات الفاضية
const art = (n, h, t = "") => `<div class="empty art"><div class="pic a${n}" aria-hidden="true"></div><b>${h}</b>${t ? `<span>${t}</span>` : ""}</div>`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") };
const clone = o => JSON.parse(JSON.stringify(o));

// رقم قصير لهالجهاز، بينكتب بالسجل حتى نعرف العملية من أي جهاز إجت
const DV = ls.get("dv", "") || (v => (ls.set("dv", v), v))(Array.from(crypto.getRandomValues(new Uint8Array(4)), b => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join(""));

// الخطوط والنماذج: بدون كود جوّا الصفحة نفسها، حتى نقدر نمنع أي كود غريب (CSP)
document.querySelectorAll("form[data-ns]").forEach(f => f.addEventListener("submit", e => e.preventDefault()));

const notConfigured = firebaseConfig.apiKey.startsWith("PASTE");
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const useEmu = isLocal && (notConfigured || new URLSearchParams(location.search).has("emu"));
const cfgFb = useEmu ? { apiKey: "demo-key", authDomain: "demo-ma3mal.firebaseapp.com", projectId: "demo-ma3mal", appId: "demo" } : firebaseConfig;

$("appname").textContent = APP_NAME;
document.title = "تنظيم العمل · " + APP_NAME;

if (notConfigured && !useEmu) {
  gate("box", `<h2>التطبيق لسا مش مربوط بـ Firebase</h2><p>افتح ملف <b>firebase-config.js</b> وحط إعدادات مشروع Firebase تبعك. الخطوات كاملة بملف README.md.</p>`);
  throw new Error("firebase-config.js not filled");
}

const app = initializeApp(cfgFb);
// initializeAuth بدل getAuth: getAuth بتحمّل على الموبايل نافذة "الدخول بجوجل" عند كل فتح، ونحنا ما منستعملها
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
// إذا هالجهاز فاتح التطبيق من قبل، ما منستنى السيرفر حتى نعرض اللي محفوظ عليه. الصلاحيات بتنفحص من السيرفر مع كل قراءة وكل كتابة بكل الأحوال
const netFetch = window.fetch;
if (ls.get("boot", null)) window.fetch = (u, o) => /identitytoolkit|securetoken/.test(u?.url || u) ? Promise.reject(new TypeError("later")) : netFetch(u, o);
// تسجيل خروج ما كمّل مسح الجهاز (كان في تاب تاني فاتح): منكمّله قبل ما نفتح أي بيانات
if (ls.get("wipe", 0)) await wipeDisk();
let fs;
try { fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }) }
catch { fs = initializeFirestore(app, {}) }
if (useEmu) { connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(fs, "127.0.0.1", 8080) }
// النسخة المحفوظة بتفتح فوراً، والخدمة بتخبرنا إذا نزلت نسخة أحدث من وراها
let askVer = false;
if ("serviceWorker" in navigator) {
  if (!isLocal) navigator.serviceWorker.register("sw.js").catch(() => { });
  navigator.serviceWorker.addEventListener("message", e => {
    const t = e.data?.t; if (t === "new") $("upd").hidden = false;
    if (askVer) { askVer = false; $("vert").textContent = { new: "✓ نزلت نسخة جديدة. اكبس الشريط فوق حتى تفتحها.", mix: "الملفات الجديدة لسا مش كاملة. إذا إنت اللي رفعتها، تأكد إنك رفعت كل ملفات التحديث.", net: "ما قدرت أوصل للسيرفر. جرّب بعد شوي." }[t] || "✓ عندك آخر نسخة." }
  });
}
$("upd").onclick = () => location.reload();
let verAt = Date.now();
const askSw = () => { verAt = Date.now(); navigator.serviceWorker?.controller?.postMessage("check") };
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - verAt > 18e5) askSw() });

const DEF = {
  channels: [
    { id: "general", name: "عام", vis: 1 },
    { id: "machines", name: "الماكنات", vis: 1, words: ["عطل مفتوح", "قيد الإصلاح", "تم الإصلاح"] },
    { id: "production", name: "الإنتاج والخلطات", vis: 1 },
    { id: "admin", name: "الإدارة والمالية", vis: 2 },
    { id: "purchasing", app: "buy", name: "المشتريات", vis: 1, words: ["مطلوب", "قيد الشراء", "تم الشراء"] },
    { id: "hr", name: "الموارد البشرية", vis: 2 }
  ], doneRule: "all"
};
// كل كم بتتكرر المهمة: d = أيام، m = أشهر
const REP = { d1: "كل يوم", d7: "كل أسبوع", d14: "كل أسبوعين", m1: "كل شهر", m3: "كل 3 أشهر", m6: "كل 6 أشهر", m12: "كل سنة" };
const ST = [["todo", "مطلوب"], ["doing", "قيد العمل"], ["done", "منجزة"]];
const PR = { 1: "عادية", 2: "مهمة", 3: "عاجلة" };
const RX = ["👍", "✅", "👀", "❤️", "😂", "🙏"];
const RL = { 1: "عامل", 2: "مشرف", 3: "مدير" }, VS = { 1: "الكل", 2: "المشرفين والمدراء", 3: "المدراء بس" };
const W0 = ["مطلوب", "قيد العمل", "منجزة"], SI = { todo: 0, doing: 1, done: 2 };

/* ================= الحالة ================= */
// كل معمل إله بياناته المنفصلة تحت factories/{FID}
let FID = "", facs = [], owner = false;
const dc = (c, ...p) => doc(fs, "factories", FID, c, ...p);
const col = c => collection(fs, "factories", FID, c);
let me = null;          // عضوية الشخص بالمعمل الحالي: {uid,name,role,username,active,perms}
let cfg = clone(DEF), CH = [], CL = [], users = {};  // CH = كل اللي بيشوفه الشخص، CL = المحادثات بس
let msgsBy = {}, tasksBy = {}, msgs = [], tasks = [];
let ch = "", openT = null, seen = {}, actx = null, firstLoad = {};
let draft = null, dirty = false, confirmLeave = false;
let unsubs = [], chanSubs = {}, settingUp = false, chLimit = {};
// توفير القراءات: القسم المفتوح بيحمّل آخر 40 رسالة، وباقي الأقسام آخر 20 بس. الأقدم بينطلب بزر.
const PAGE = 40, PAGE_BG = 20, DONE_PAGE = 20;
const fileCache = {};
let doneLim = {}, openReady = {}, extra = {}, extraSubs = {}, thrMsgs = [], thrSub = null, backTo = "", editId = "", revTask = null, logOn = false, started = false, cfgReady = false;

const words = d => { const w = cfg.channels.find(x => x.id === d)?.words; return Array.isArray(w) && w.length === 3 && w.every(x => x && x.trim()) ? w : W0 };
const fl = d => { const w = words(d); return { todo: "📌 " + w[0], doing: "⏳ " + w[1], done: "✅ " + w[2], go: "⏳ بلّشت", fin: "✅ " + w[2] } };
const lvl = () => me?.role || 0;
// صلاحيات كل شخص (بيعدّلها المدير من شاشة الإدارة)
// صلاحيات الموارد البشرية: كل وحدة لحالها، وما بتنعطى تلقائي لحدا غير المدير
const HRP = [["att", "🗓 الحضور"], ["hr", "👥 الموارد البشرية"], ["gate", "🚪 شاشة باب الدوام بس (لجهاز، مش لشخص)"]];
// صلاحيات الشخص تلات مجموعات: أي أقسام بيشوف، أي محادثات بيشوف، شو بيقدر يعمل. "@buy" مش صلاحية: هي اسمه بقائمة قسم المشتريات
const SECS = [["@buy", "🛒 المشتريات"], ["att", "🗓 الحضور"], ["prod", "⚖️ الإنتاج"], ["hr", "👥 الموارد البشرية"]];
const CANS = [["task", "📌 ينشئ مهام"], ["done", "✅ يعلّم تم"], ["del", "🗑 يحذف مهام"], ["files", "📎 يبعت صور وصوت"], ["pin", "📍 يثبّت رسائل"], ["buy", "💰 مسؤول المشتريات: بيوصله كل طلب، وبيشوف الأسعار"]];
const PERMS = [...SECS.slice(1), ...CANS, HRP[2]];
const DEFP = (role, k) => role >= 3 || k === "task" || k === "files" || (role >= 2 && !["buy", "prod", "att", "hr", "gate"].includes(k));
// ورقة الإنتاج: إذا المدير ما حددها، بتكون مع المشرف اللي بيسجّل الحضور
const permOf = (u, k) => u.role >= 3 ? true : typeof u.perms?.[k] === "boolean" ? u.perms[k] : k === "prod" ? permOf(u, "att") && !permOf(u, "hr") : DEFP(u.role, k);
const perm = k => me ? permOf(me, k) : false;
const canDone = () => perm("done");
const chName = k => cfg.channels.find(c => c.id === k)?.name || "محادثة محذوفة";
// القسم شي والمحادثة شي. قسم المشتريات إله سطر بنفس القائمة (config.channels)، لأنه القواعد بتفحص من هناك مين بيشوف الطلبات، بس ما بيطلع مع المحادثات
const isSec = c => c.app === "buy" || (c.id === buyDept() && (c.id === "purchasing" || /مشتري/.test(c.name || "")));
const secOf = id => cfg.channels.some(c => c.id === id && isSec(c));
const seeDept = d => CH.some(c => c[0] === d);
// مين بيشوف القسم: المدير بيشوف كل شي. غير هيك يا الكل، يا الأشخاص المختارين بالاسم
const canSeeCh = c => lvl() >= 3 || ((c.vis || 1) <= lvl() && (!Array.isArray(c.members) || c.members.includes(me.uid)));
// محادثة انحذفت: قائمتها بتصير فاضية، حتى ما يقدر يقرا رسايلها القديمة غير المدير
const aclMap = chs => { const a = {}; [...Object.keys(cfg.acl || {}), ...cfg.channels.map(c => c.id)].forEach(id => { if (!chs.some(c => c.id === id)) a[id] = [] }); chs.forEach(c => { if (Array.isArray(c.members)) a[c.id] = c.members }); return a };
// حساب شاشة الباب جهاز مش شخص، فما بيطلع بقوائم الأشخاص
const activeUsers = () => Object.values(users).filter(u => u.active && !(u.role < 3 && u.perms?.gate === true)).sort((a, b) => a.name.localeCompare(b.name, "ar"));
const nameOf = id => users[id]?.name || "";
// هل هالشخص بيشوف هالقسم؟ (حتى ما نعطي مهمة لحدا ما بيقدر يشوفها)
const userSees = (u, d) => { const c = cfg.channels.find(x => x.id === d); return u.role >= 3 || (!!c && (c.vis || 1) <= u.role && (!Array.isArray(c.members) || c.members.includes(u.id))) };
const label = m => m.text || (m.vs ? "🎤 رسالة صوتية" : "📷 صورة");
// نقاش المهمة: إذا طلعت من رسالة فالردود على الرسالة، وإلا الردود على المهمة نفسها (t_ + رقمها)
const keyOf = t => t.msg || "t_" + t.id;
const taskOf = k => { const f = k.startsWith("t_") ? t => t.id === k.slice(2) : t => t.msg === k; return tasks.find(f) };
const canEdit = t => (t.status === "todo" || t.status === "doing") && (t.byUid === me.uid || lvl() >= 2);
// عنوان الدخول الداخلي: على نطاق المشروع نفسه (firebaseapp.com)، لأنه ملك Google وما حدا بيقدر يسجّله باسمه.
// الحسابات اللي انعملت قبل النسخة 11 كانت على USER_DOMAIN، فمنجرّبه بعده
const DOM = cfgFb.authDomain?.endsWith(".firebaseapp.com") ? cfgFb.authDomain : USER_DOMAIN;
const toEmail = (u, d = DOM) => u.trim().toLowerCase() + "@" + d;
const badPw = e => /invalid|wrong|not-found|credential/.test(e?.code || "");
async function signIn(u, p) {
  try { return await signInWithEmailAndPassword(auth, toEmail(u), p) } catch (e) { if (DOM === USER_DOMAIN || !badPw(e)) throw e }
  const c = await signInWithEmailAndPassword(auth, toEmail(u, USER_DOMAIN), p);
  // حساب قديم: منقله على العنوان الجديد إذا إعدادات Firebase بتسمح. إذا لأ، بيضل شغّال متل ما هو
  await L.updateEmail?.(c.user, toEmail(u)).catch(() => { }); return c;
}
const PWMIN = r => r >= 3 ? 10 : 8;
const validUser = u => /^[a-z0-9._-]{3,30}$/.test(u);

function status(t, link) {
  $("mode").innerHTML = esc(t) + (link && /^https:\/\//.test(link) ? ` <a href="${esc(link)}" target="_blank" rel="noopener">افتح الرابط</a>` : "");
}
function fail(what, e) {
  console.error(what, e);
  const m = String(e?.message || e), link = m.match(/https:\/\/console\.firebase\.google\.com\S+/)?.[0];
  const known = /permission|PERMISSION/.test(m) ? "ما عندك صلاحية لهالعملية" : /index/.test(m) ? "قاعدة البيانات بدها فهرس (index). المدير يفتح الرابط ويضغط Create" : /network|offline|unavailable/i.test(m) ? "ما في اتصال بالإنترنت، رح تنبعت لما يرجع" : m;
  status(what + ": " + known, link);
}
function gate(which, html) {
  $("gate").classList.add("on");
  ["loginf", "setupf", "gmsg"].forEach(i => $(i).hidden = true);
  if (which === "box") { $("gmsg").hidden = false; $("gmsg").innerHTML = html }
  else $(which).hidden = false;
}

/* ================= الدخول ================= */
// الحساب ومعامله. إذا الجواب إجا من الجهاز لأنه ما في نت، ما منعتبر الحساب محذوف
async function loadAcc(id) {
  const off = () => { throw new Error("offline") }, s = await getDoc(doc(fs, "users", id));
  if (!s.exists()) { if (s.metadata.fromCache) off(); return { err: "حسابك مش موجود بالتطبيق. احكي مع المدير." } }
  // المعامل اللي الشخص عضو فيها
  const ms = await getDocs(query(collectionGroup(fs, "members"), where("uid", "==", id)));
  const mine = ms.docs.map(d => ({ fid: d.ref.parent.parent.id, ...d.data() })).filter(m => m.active);
  if (!mine.length) { if (ms.metadata.fromCache) off(); return { err: "حسابك موقوف أو مش مضاف لأي معمل. احكي مع المدير." } }
  const l = await Promise.all(mine.map(async m => ({ id: m.fid, name: (await getDoc(doc(fs, "factories", m.fid))).data()?.name || "معمل" })));
  return { owner: s.data().owner === true, mine, facs: l.sort((a, b) => a.name.localeCompare(b.name, "ar")), cached: ms.metadata.fromCache };
}
let memb = [];
const saveBoot = () => { if (me) ls.set("boot", { u: me.uid, owner, facs, mine: memb }) };
function enter(id, a) {
  owner = a.owner; facs = a.facs; memb = a.mine;
  const want = ls.get("fac_" + id, "");
  FID = facs.some(f => f.id === want) ? want : facs[0].id;
  me = { uid: id, ...memb.find(x => x.fid === FID) };
  drawFacs(); saveBoot(); opResume();
  seen = ls.get("seen_" + FID + "_" + id, {});
  ch = ls.get("ch_" + FID + "_" + id, "general");
  $("gate").classList.remove("on");
  $("me").textContent = me.name; drLoad("txt"); drLoad("ntxt");
  // منطلب من المتصفح ما يمسح اللي محفوظ لما تمتلي ذاكرة التلفون
  if (!ls.get("keep", 0)) { ls.set("keep", 1); navigator.storage?.persist?.().catch(() => { }) }
  start();
}
onAuthStateChanged(auth, async u => {
  window.fetch = netFetch;
  if (settingUp) return;
  stopAll();
  if (!u) { const was = me; me = null; ls.set("boot", null); if (leaving) return wipe(); if (was) return location.reload(); await showLogin(); return }
  // حدا تاني فات على نفس الجهاز بدون ما اللي قبله يسجّل خروج: منمسح اللي كان محفوظ
  if (ls.get("last", u.uid) !== u.uid) { ls.set("last", u.uid); ls.set("wipe", 1); return location.reload() } ls.set("last", u.uid);
  // فتح سريع: من آخر مرة انفتح فيها على هالجهاز، والتأكيد من السيرفر بيجي من وراه
  const b = ls.get("boot", null), fast = b?.u === u.uid && b.facs?.length > 0 && b.facs.every(f => b.mine?.some(m => m.fid === f.id && m.active));
  if (fast) enter(u.uid, b); else status("جاري التحميل…");
  try {
    const a = await loadAcc(u.uid); if (auth.currentUser?.uid !== u.uid) return;
    if (a.err) { ls.set("why", a.err); leaving = true; await signOut(auth); return }
    if (!fast) return enter(u.uid, a);
    if (a.cached) return;
    owner = a.owner; facs = a.facs; memb = a.mine; saveBoot();
    if (!facs.some(f => f.id === FID)) return location.reload();
    drawFacs();
  } catch (e) { if (!fast) { await showLogin(); fail("ما قدرت أحمّل حسابك", e) } }
});

// مسح كل بيانات المعمل عن الجهاز: قاعدة البيانات المحفوظة، والصور، والإعدادات. بيضل بس حجم الكتابة ورقم الجهاز
var leaving = false;
async function wipeDisk() {
  try { await caches.delete("ma3mal-img") } catch { }
  try { Object.keys(localStorage).filter(k => !/^(fz|thm|dv|why|wipe|tour_.*)$/.test(k)).forEach(k => localStorage.removeItem(k)) } catch { }
  let ok = true;
  try {
    const l = indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [`firestore/[DEFAULT]/${cfgFb.projectId}/main`];
    await Promise.all(l.filter(n => n?.startsWith("firestore/")).map(n => new Promise(r => { const q = indexedDB.deleteDatabase(n), t = setTimeout(() => { ok = false; r() }, 4000); q.onsuccess = q.onerror = () => { clearTimeout(t); r() } })));
  } catch { }
  if (ok) ls.set("wipe", 0);
}
async function wipe() {
  ls.set("wipe", 1); gate("box", "<p>⏳ عم نمسح بيانات المعمل عن هالجهاز…</p>");
  try { await Promise.race([L.terminate?.(fs), new Promise(r => setTimeout(r, 3000))]) } catch { }
  await wipeDisk(); location.reload();
}

async function showLogin() {
  let setup = true;
  try { setup = (await getDoc(doc(fs, "meta", "setup"))).exists() } catch { }
  gate(setup ? "loginf" : "setupf"); $("lerr").textContent = ls.get("why", "") || ""; ls.set("why", "");
  status("");
}

$("loginf").onsubmit = async e => {
  e.preventDefault(); lastTap = 0; $("lerr").textContent = "";
  const u = $("lu").value.trim().toLowerCase();
  if (!validUser(u)) { $("lerr").textContent = "اليوزر نيم لازم يكون بالإنجليزي (أحرف وأرقام)."; return }
  try { await signIn(u, $("lp").value); $("lp").value = "" }
  catch (er) { $("lerr").textContent = /invalid|wrong|not-found|credential/.test(er.code || "") ? "اليوزر نيم أو كلمة السر غلط." : /too-many/.test(er.code || "") ? "محاولات كتير، استنى شوي وجرّب." : "ما قدرت أدخل: " + (er.message || er) }
};

$("setupf").onsubmit = async e => {
  e.preventDefault(); $("serr").textContent = "";
  const name = $("sn").value.trim(), u = $("su").value.trim().toLowerCase(), p = $("sp").value;
  if (!validUser(u)) { $("serr").textContent = "اليوزر نيم: 3 أحرف عالأقل، بالإنجليزي، أحرف وأرقام و . _ - بس."; return }
  if (p.length < PWMIN(3)) { $("serr").textContent = `كلمة السر ${PWMIN(3)} أحرف عالأقل، لأن هاد حساب المدير.`; return }
  if (p !== $("sp2").value) { $("serr").textContent = "كلمتين السر مش متطابقين."; return }
  settingUp = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, toEmail(u), p);
    const b = writeBatch(fs), f = "f" + uid();
    b.set(doc(fs, "users", cred.user.uid), { name, username: u, owner: true, createdAt: Date.now() }); b.set(doc(fs, "logins", u), { uid: cred.user.uid });
    newFactoryOps(b, f, APP_NAME, { uid: cred.user.uid, name, username: u });
    b.set(doc(fs, "meta", "setup"), { at: Date.now(), by: cred.user.uid });
    await b.commit();
    location.reload();
  } catch (er) { settingUp = false; $("serr").textContent = /email-already/.test(er.code || "") ? "اليوزر نيم مستخدم." : "ما زبط الإعداد: " + (er.message || er) }
};

/* ================= تنظيف اللي بيجي من قاعدة البيانات ================= */
// كل رسالة ومهمة بتمر من هون قبل ما تنعرض: إذا في حقل نوعه غلط ما بتوقف الصفحة، وما بيدخل منه كود
const mapOf = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const fix = (o, str, n) => { str.forEach(k => { if (k in o && typeof o[k] !== "string") o[k] = typeof o[k] === "number" ? String(o[k]) : "" }); n.forEach(k => { if (k in o && !Number.isFinite(o[k])) o[k] = 0 }); return o };
const cM = (id, d, pend = false) => { const m = fix({ ...d, id, pend }, ["ch", "uid", "who", "text", "parent", "ttl", "fileId", "deletedBy"], ["at", "vs", "deletedAt"]), r = mapOf(m.react); m.react = Object.fromEntries(RX.filter(e => Array.isArray(r[e])).map(e => [e, r[e].filter(u => typeof u === "string")])); return m };
const cT = (id, d) => {
  const t = fix({ ...d, id }, ["title", "dept", "status", "who", "whoUid", "due", "showAt", "rep", "by", "byUid", "msg", "startBy", "doneBy", "reviewBy", "editBy", "deletedBy", "unit", "cat", "forD", "why", "note", "fileId", "sup", "eta", "end", "kind"], ["at", "startAt", "doneAt", "reviewAt", "editAt", "deletedAt", "buyAt", "qty", "vs", "rd", "rn"]);
  t.prio = [1, 2, 3].includes(t.prio) ? t.prio : 1; if (t.unit) t.unit = t.unit.replace(/[<>&"'`]/g, "").slice(0, 20);
  if ("rc" in t) t.rc = Object.fromEntries(Object.entries(mapOf(t.rc)).map(([k, r]) => [k, fix({ ...mapOf(r) }, ["by", "uid", "sup", "who", "n", "f", "x", "why"], ["q", "at", "xAt", "vs"])])); return t;
};

/* ================= الاشتراكات ================= */
let logs = [];
function stopAll() {
  logs = []; ops = []; drawSync.b = 0; unsubs.forEach(f => f()); unsubs = [];
  Object.values(chanSubs).forEach(o => Object.values(o).forEach(f => f())); chanSubs = {};
  Object.values(extraSubs).forEach(f => f()); extraSubs = {}; extra = {}; thrSub?.(); thrSub = null; thrMsgs = [];
  msgsBy = {}; tasksBy = {}; msgs = []; tasks = []; users = {}; openReady = {}; firstLoad = {}; chLimit = {}; doneLim = {}; logOn = false; started = false; hrOff(); gateStop(); Object.keys(fileCache).forEach(k => { if (/^(sd|inv|note)_/.test(k)) delete fileCache[k] }); cfgReady = false; cfg = clone(DEF); CH = []; CL = []; secCh = false;
}
// عدّاد القراءات للاختبار بس
const count = s => { if (useEmu && !s.metadata.fromCache) window.__reads = (window.__reads || 0) + (s.docChanges ? s.docChanges().length : 1) };

function start() {
  status("");
  unsubs.push(onSnapshot(dc("members", me.uid), s => {
    if (!s.exists() && s.metadata.fromCache) return;
    if (!s.exists() || !s.data().active) { ls.set("why", "حسابك موقوف أو انحذف. احكي مع المدير."); leaving = true; signOut(auth); return }
    const d = s.data();
    me = { uid: me.uid, ...d }; $("me").textContent = me.name;
    memb = memb.map(m => m.fid === FID ? { fid: FID, ...d } : m); saveBoot();
    applyCfg(); // الدور أو الصلاحيات ممكن يكونوا تغيروا
  }, () => signOut(auth)));
  unsubs.push(onSnapshot(dc("config", "main"), s => {
    if (s.exists()) { const d = s.data(); if (Array.isArray(d.channels) && d.channels.length) cfg = { channels: d.channels, doneRule: d.doneRule || "all", hr: d.hr, buy: d.buy, prod: d.prod, acl: d.acl } }
    cfgReady = true; applyCfg();
  }, e => fail("خطأ بتحميل الإعدادات", e)));
  unsubs.push(onSnapshot(col("members"), s => {
    count(s); users = {}; s.docs.forEach(d => users[d.id] = { id: d.id, ...d.data() });
    drawTasks(); drawMsgs(); drawHr(); drawAdmin(); if (!started) onReady();
  }, e => fail("خطأ بتحميل الأشخاص", e)));
}
// السجل بينحمّل بس لما المدير يفتح شاشة الإدارة
function subLog() {
  if (logOn || lvl() < 3) return; logOn = true;
  let old = [], asked = false; const f = FID;
  // مرتّب على وقت السيرفر. سطور النسخ القديمة ما إلها وقت سيرفر، فمنجيبها مرة إذا في مكان
  unsubs.push(onSnapshot(query(col("log"), orderBy("st", "desc"), limit(200)), s => {
    count(s); const l = s.docs.map(d => ({ id: d.id, ...d.data() })); logs = [...l, ...old]; drawLog();
    if (l.length < 200 && !asked) { asked = true; getDocs(query(col("log"), orderBy("at", "desc"), limit(100))).then(q => { count(q); if (f !== FID || !me) return; old = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.st); logs = [...l, ...old]; drawLog() }).catch(() => { }) }
  }, e => fail("خطأ بتحميل السجل", e)));
}

// اشتراك لكل محادثة وقسم بيشوفهم الشخص: رسائله ومهامه المفتوحة. المنجزة بتنحمّل لما ينفتح القسم أو لوحة المهام
function syncChannelSubs() {
  const want = new Set(CH.map(c => c[0]));
  for (const k of Object.keys(chanSubs)) if (!want.has(k)) { Object.values(chanSubs[k]).forEach(f => f()); delete chanSubs[k]; delete msgsBy[k]; delete tasksBy[k]; delete openReady[k] }
  for (const k of want) if (!chanSubs[k]) { chanSubs[k] = {}; tasksBy[k] = { open: [], done: [] }; subMsgs(k); subOpen(k) }
  if (ch) subDone(ch);
  if ($("tasks").classList.contains("on") || $("today").classList.contains("on")) subAllDone(); if ($("buy").classList.contains("on")) subDone(buyDept());
  rebuild(); rebuildTasks();
}
function subMsgs(k) {
  chLimit[k] = chLimit[k] || (k === ch ? PAGE : PAGE_BG);
  chanSubs[k].m?.();
  chanSubs[k].m = onSnapshot(query(col("messages"), where("ch", "==", k), orderBy("at", "desc"), limit(chLimit[k])), { includeMetadataChanges: true }, s => {
    count(s);
    const before = new Set((msgsBy[k] || []).map(m => m.id));
    msgsBy[k] = s.docs.map(d => cM(d.id, d.data(), d.metadata.hasPendingWrites));
    const fresh = firstLoad[k] ? msgsBy[k].filter(m => !before.has(m.id) && m.uid !== me.uid && !m.deleted) : [];
    firstLoad[k] = true;
    rebuild();
    if (fresh.length) notify(fresh);
  }, e => fail("خطأ بتحميل رسائل " + chName(k), e));
}
function subOpen(k) {
  chanSubs[k].o = onSnapshot(query(col("tasks"), where("dept", "==", k), where("status", "in", ["todo", "doing"])), s => {
    count(s); tasksBy[k].open = s.docs.map(d => cT(d.id, d.data())); openReady[k] = true; rebuildTasks(); onReady();
  }, e => fail("خطأ بتحميل مهام " + chName(k), e));
}
function subDone(k) {
  if (!chanSubs[k] || chanSubs[k].d) return;
  chanSubs[k].d = onSnapshot(query(col("tasks"), where("dept", "==", k), where("status", "==", "done"), orderBy("doneAt", "desc"), limit(doneLim[k] || DONE_PAGE)), s => {
    count(s); tasksBy[k].done = s.docs.map(d => cT(d.id, d.data())); rebuildTasks();
  }, e => fail("خطأ بتحميل المهام المنجزة " + chName(k), e));
}
function moreDone(k) { doneLim[k] = (doneLim[k] || DONE_PAGE) + 40; chanSubs[k]?.d?.(); if (chanSubs[k]) delete chanSubs[k].d; subDone(k) }
const subAllDone = () => CH.forEach(c => subDone(c[0]));
// رسالة قديمة مش محمّلة (مثلاً وصلها رد جديد): منجيبها لحالها
function need(id) {
  if (!id || id.startsWith("t_") || extraSubs[id] || Object.keys(extraSubs).length > 40 || msgs.some(m => m.id === id)) return;
  extraSubs[id] = onSnapshot(dc("messages", id), s => { count(s); if (s.exists()) { extra[id] = cM(id, s.data()); rebuild() } }, () => { });
}
function rebuild() {
  const all = new Map();
  for (const m of [...Object.values(extra), ...thrMsgs, ...Object.values(msgsBy).flat()]) if (seeDept(m.ch)) all.set(m.id, m);
  msgs = [...all.values()];
  drawMsgs(); if ($("search").classList.contains("on")) drawSearch();
  msgs.filter(m => m.ch === ch && m.parent && !m.deleted).forEach(m => need(m.parent));
}
function rebuildTasks() { tasks = Object.values(tasksBy).flatMap(x => [...x.open, ...x.done.filter(d => !x.open.some(o => o.id === d.id))]); drawTasks(); drawMsgs(); drawHr(); if ($("search").classList.contains("on")) drawSearch() }
// أول ما توصل مهام كل الأقسام: منفحص شو الجديد عليي
function onReady() {
  if (!CH.length || !users[me.uid] || !CH.every(c => openReady[c[0]])) return;
  if (!started) {
    started = true;
    // العامل بيفتح لوحة المهام على مهامه إذا عنده مهام
    if (lvl() === 1 && myOpen().length) { $("fwho").value = "me"; drawTasks() }
    if (!tourPop()) dayPop();
  }
  checkMine();
}
const openMe = t => t.whoUid === me.uid && (t.status === "todo" || t.status === "doing") && !isLater(t);
const myOpen = () => tasks.filter(t => openMe(t) && !isBuy(t));
// تنبيه لما تنعطى مهمة: منتذكر على الجهاز المهام اللي انحكى عنها
function checkMine() {
  const key = "asg_" + FID + "_" + me.uid, old = ls.get(key, null), known = new Set(old || []);
  // طلب شراء بدون مسؤول بيوصل لكل واحد معه صلاحية المشتريات
  const hear = t => openMe(t) || (isBuy(t) && t.status === "todo" && !t.whoUid && amBuyer());
  tasks.forEach(t => { if (known.has(t.id) && t.whoUid !== me.uid && !(isBuy(t) && !t.whoUid)) known.delete(t.id) });
  const fresh = tasks.filter(t => hear(t) && !known.has(t.id));
  fresh.forEach(t => known.add(t.id));
  ls.set(key, [...known].slice(-300));
  const tell = old ? fresh.filter(t => (t.editUid || t.byUid) !== me.uid) : [];
  if (!tell.length) return;
  beep();
  const one = tell.length === 1 ? tell[0] : null, sh = tell.every(isBuy);
  const title = sh ? one ? `🛒 طلب شراء ${one.prio >= 3 ? "عاجل" : "جديد"} من ${one.by || ""}` : `🛒 عندك ${tell.length} طلبات شراء جديدة` : one ? `📌 مهمة جديدة إلك من ${one.editBy || one.by || ""}` : `📌 عندك ${tell.length} مهام جديدة`, body = one ? one.title + (sh && one.qty ? `، ${num(one.qty)}${unit(one)}` : "") + (one.due ? " · ⏰ " + one.due : "") : tell.map(t => t.title).join("، ");
  toast(title, body, () => sh ? one ? goBuy(one) : show("buy") : one ? openTask(one) : showMine()); sysNote(title, body, "task");
}
/* ---------- أول مرة على هالجهاز، وحجم الكتابة ---------- */
const SIZES = [[1, "عادي"], [1.15, "كبير"], [1.3, "أكبر"]];
const sizeHtml = () => `<div class="szb" role="group" aria-label="حجم الكتابة">${SIZES.map(([z, l]) => `<button type="button" data-z="${z}" aria-pressed="${ls.get("fz", 1) === z}" style="font-size:${Math.round(15 * z)}px">${l}</button>`).join("")}</div>`;
const THM = [["", "متل التلفون"], ["light", "فاتح"], ["dark", "غامق"]];
const setThm = v => { ls.set("thm", v); v ? document.documentElement.dataset.theme = v : delete document.documentElement.dataset.theme };
const drawSize = () => { $("szp").innerHTML = sizeHtml(); $("thp").innerHTML = THM.map(([k, l]) => `<button type="button" data-thm="${k}" aria-pressed="${ls.get("thm", "") === k}">${l}</button>`).join(""); if ($("tourd").classList.contains("on")) drawTour() };
document.addEventListener("click", e => { const t = e.target.closest("[data-thm]"); if (t) { setThm(t.dataset.thm); return drawSize() } const b = e.target.closest(".szb [data-z]"); if (!b) return; ls.set("fz", +b.dataset.z); document.documentElement.style.setProperty("--z", b.dataset.z); drawSize() });
let inst = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); inst = e; if ($("tourd").classList.contains("on")) drawTour() });
addEventListener("appinstalled", () => { inst = null; if ($("tourd").classList.contains("on")) drawTour() });
function drawTour() {
  const ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), phone = ios || /Android/.test(ua), home = matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
  const N = "Notification" in window ? Notification.permission : "", step = (n, t, h, ok) => `<div class="tst${ok ? " ok" : ""}"><i>${ok ? "✓" : n}</i><div><b>${t}</b>${h}</div></div>`;
  $("tourh").textContent = `👋 أهلاً ${me.name}`;
  $("tourb").innerHTML = step(1, "حط التطبيق على شاشة تلفونك", home ? `<p>تمام، صار عندك متل أي تطبيق.</p>` : inst ? `<button type="button" class="btn" data-t="inst">📲 ضيف التطبيق</button>` : ios ? `<p>افتحه من متصفح Safari، اكبس زر المشاركة (مربع فيه سهم لفوق)، وبعدين "إضافة إلى الشاشة الرئيسية". بعدها افتحه من الأيقونة، وإذا طلب منك ادخل اسمك وكلمة السر مرة تانية.</p>` : phone ? `<p>من النقط التلاتة ⋮ فوق، اختار "إضافة إلى الشاشة الرئيسية" أو "تثبيت التطبيق".</p>` : `<p>إنت هلأ على كمبيوتر. افتح نفس الرابط من تلفونك وضيفه على شاشته.</p>`, home) +
    step(2, "اسمح بالتنبيهات", N === "granted" ? `<p>مسموحة. بيوصلك تنبيه طول ما التطبيق مفتوح، حتى لو عم تستعمل شي تاني.</p>` : N === "denied" ? `<p>التنبيهات مسكّرة لهالتطبيق. فيك تفتحها من إعدادات المتصفح.</p>` : N ? `<button type="button" class="btn" data-t="notif">🔔 اسمح بالتنبيهات</button>` : `<p>بتطلعلك بعد ما تضيف التطبيق على الشاشة وتفتحه من الأيقونة.</p>`, N === "granted") +
    step(3, "هون شغلك", `<ul>${isSup() ? `<li><b>${ic("cal")} الحضور:</b> اكبس "الكل حاضر"، وبعدين غيّر بس اللي ما إجا.</li>` : ""}${canProd() && lvl() < 3 ? `<li><b>${ic("scale")} الإنتاج:</b> ${prodCfg().g.length ? "آخر كل وردية، اكتب شو طلع من كل ماكينة وكم هدر. واللي ما اشتغلوا بتعلّمهم متوقفين بكبسة وحدة." : "كل يوم اكتب كم كيلو طلع من كل خط، وكم هدر، وكم وقف وليش."}</li>` : ""}${lvl() >= 3 ? `<li><b>${ic("factory")} اليوم:</b> كل شي مهم بالمعمل بشاشة وحدة.</li>` : ""}${CL.length ? `<li><b>المهام:</b> اكبس "← قيد العمل" لما تبلّش، و${canDone() ? `"← منجزة"` : `"✋ خلصت"`} لما تخلص.</li><li><b>المحادثات:</b> اكتب، أو ابعت صورة 📎 أو صوت 🎤.</li>` : ""}${seeDept(buyDept()) ? `<li><b>${ic("cart")} المشتريات:</b> اطلب اللي ناقص، وشوف كم وصل منه وكم باقي.</li>` : ""}</ul>`) +
    step(4, "حجم الكتابة", sizeHtml() + `<p>فيك تغيّره بأي وقت من اسمك فوق.</p>`);
}
const tourKey = () => "tour_" + me.uid;
function tourOpen() { drawTour(); $("tourd").classList.add("on"); $("tourd").querySelector("form").scrollTop = 0 }
function tourPop() {
  if (!me || isGate() || ls.get(tourKey(), 0)) return false;
  if (!document.hidden && !document.querySelector(".dlg.on") && !document.activeElement?.value) tourOpen();
  return true;
}
$("tourx").onclick = () => { ls.set(tourKey(), 1); $("tourd").classList.remove("on"); lastTap = 0; if (started) setTimeout(dayPop, 400) };
$("tourb").onclick = async e => {
  const t = e.target.closest("[data-t]")?.dataset.t; if (!t) return;
  try { if (t === "inst" && inst) { const p = inst; inst = null; await p.prompt() } if (t === "notif") await Notification.requestPermission() } catch { }
  drawTour();
};
function showMine() { show("tasks"); $("fwho").value = "me"; drawTasks() }
// "اليوم عندك": مرة وحدة باليوم، وبس إذا في شي مستعجل
// النافذة ما بتطلع تحت إصبع حدا عم يشتغل. إذا بلّش كبس قبل ما تجهز، بتطلع لما يرجع يفتح التطبيق
let lastTap = 0; document.addEventListener("pointerdown", () => lastTap = Date.now(), { capture: true, passive: true });
function dayPop() {
  const key = "day_" + FID + "_" + me.uid, td = today();
  if (ls.get(key, "") === td || document.hidden || document.querySelector(".dlg.on") || document.activeElement?.value || !hrPeek()) return;
  if (Date.now() - lastTap < 4000) return;
  const mine = myOpen(), late = mine.filter(t => t.due && t.due < td), now = mine.filter(t => t.due === td || (t.showAt === td && !(t.due && t.due < td)));
  const rev = canDone() ? tasks.filter(t => t.status === "doing" && t.reviewAt) : [];
  // تذكير المشتريات: كل يوم مرة، لحد ما يكتمل الطلب
  const W = amBuyer() ? bWatch() : [], bl = W.filter(bLate), bp = W.filter(t => !bLate(t) && t.eta !== td), bt = amBuyer() ? buys().filter(t => t.status !== "done" && t.eta === td) : [], bn = W.length + bt.length;
  // ملفات الموظفين: وثيقة قربت تخلص، غياب وصل الحد، عهدة ما رجعت
  const T = hrTell(), hb = (h, k) => { const l = T.l.filter(x => x.sec === k); return l.length ? `<h4>${h} (${l.length})</h4>` + l.slice(0, 5).map(x => flRow(x.id, k, esc(x.t), esc(x.sub))).join("") + (l.length > 5 ? `<p class="okl">وكمان ${l.length - 5}</p>` : "") : "" };
  if (!late.length && !now.length && !rev.length && !bn && !T.l.length) return;
  ls.set(key, td); if (T.now) ls.set("hrt_" + FID + "_" + me.uid, T.now);
  const li = (h, l, f) => l.length ? `<h4>${I(h)} (${l.length})</h4>` + l.slice(0, 6).map(t => `<button type="button" class="res" data-open="${esc(t.id)}"><b>${esc(t.title)}</b><small>${f ? [bLate(t), f(t), t.sup].filter(Boolean).map(esc).join(" · ") : esc(chName(t.dept)) + (t.due ? " · ⏰ " + esc(t.due) : "")}</small></button>`).join("") : "";
  $("daylist").innerHTML = hb("⚠️ غياب غير مبرر", "w") + hb("📄 وثائق الموظفين", "d") + hb("🧰 العهدة", "g") + li("⏰ متأخرة", late) + li("🗓 موعدها اليوم", now) + li("✋ بانتظار تأكيدك", rev) + li("🛒 مشتريات متأخرة", bl, prog) + li("🚚 مشتريات متوقعة اليوم", bt, prog) + li("📦 مشتريات ناقصة، باقي منها", bp, prog);
  $("dmine").dataset.v = late.length || now.length ? "" : bn ? "buy" : rev.length ? "" : "hr"; $("dmine").textContent = { buy: "شوف المشتريات", hr: "شوف الموظفين" }[$("dmine").dataset.v] || "شوف مهامي";
  $("ddlg").classList.add("on");
}

/* ================= السجل والمعامل ================= */
// كل عملية مهمة بتنكتب بالسجل باسم صاحبها، بنفس دفعة الحفظ
// at = ساعة الجهاز، st = ساعة السيرفر لما وصلت، dv = رقم الجهاز. بترجّع رقم السطر (lg): العمليات الحساسة ما بينقبل حفظها بدونه
const cutS = (s, n) => String(s ?? "").slice(0, n);
function logOp(b, act, extra = {}) {
  const { id = uid(), ...x } = extra; for (const k of ["title", "to", "why"]) if (k in x) x[k] = cutS(x[k], k === "title" ? 300 : 600);
  b.set(dc("log", id), { at: Date.now(), st: serverTimestamp(), uid: me.uid, who: me.name, act, dv: DV, ...x }); return id;
}
function newFactoryOps(b, f, fname, who) {
  b.set(doc(fs, "factories", f), { name: fname, at: Date.now(), by: who.uid });
  b.set(doc(fs, "factories", f, "members", who.uid), { uid: who.uid, name: who.name, username: who.username, role: 3, perms: {}, active: true, createdAt: Date.now() });
  b.set(doc(fs, "factories", f, "config", "main"), { ...clone(DEF), vis: visMap(DEF.channels), acl: {} });
}
function drawFacs() {
  $("fac").hidden = !(facs.length > 1 || owner);
  $("fac").innerHTML = facs.map(f => `<option value="${esc(f.id)}">🏭 ${esc(f.name)}</option>`).join("") + (owner ? `<option value="__new">+ معمل جديد…</option>` : "");
  $("fac").value = FID;
  $("appname").textContent = facs.find(f => f.id === FID)?.name || APP_NAME;
}
$("fac").onchange = async () => {
  const v = $("fac").value;
  if (v === "__new") { $("fac").value = FID; $("fdlg").classList.add("on"); $("fname").focus(); return }
  ls.set("fac_" + me.uid, v); location.reload();
};
$("fcancel").onclick = () => $("fdlg").classList.remove("on");
$("fform").onsubmit = async e => {
  e.preventDefault(); const n = $("fname").value.trim(); if (!n) return;
  const f = "f" + uid(), b = writeBatch(fs);
  newFactoryOps(b, f, n, { uid: me.uid, name: me.name, username: me.username });
  try { await b.commit(); ls.set("fac_" + me.uid, f); ls.set("boot", null); location.reload() } catch (er) { $("ferr").textContent = "ما انعمل: " + (er.message || er) }
};
const ACT = { att: "🗓 سجّل حضور", shift_move: "🔄 نقل بين الورديات", chan_cfg: "💬 عدّل المحادثات", member_name: "✏️ غيّر اسم شخص", status: "غيّر حالة", done: "✅ علّم تم", reopen: "↩️ رجّع مهمة", del_task: "🗑 حذف مهمة", restore: "♻️ استرجع مهمة", del_msg: "🗑 حذف رسالة", new_task: "📌 مهمة جديدة", edit_task: "✏️ عدّل مهمة", review: "✋ بلّغ إنه خلّص", unreview: "↩️ قال لسا ما خلصت", mach: "🏭 غيّر حالة ماكينة", shift: "🔄 سلّم وردية", shift_edit: "✏️ عدّل تسليم وردية", shift_recv: "✋ استلم وردية", staff_add: "👥 ضاف موظف", staff_edit: "👥 عدّل موظف", staff_del: "👥 حذف موظف", leave_new: "🌴 طلب إجازة", leave_ok: "🌴 وافق على إجازة", leave_no: "🌴 رفض إجازة", leave_x: "🌴 ألغى إجازة", staff_time: "🕗 عدّل وقت دوام", staff_doc: "📄 وثيقة موظف", staff_item: "🧰 عهدة موظف", staff_warn: "✍️ إنذار موظف", prod_edit: "⚖️ عدّل ورقة إنتاج", prod_cfg: "⚙️ عدّل إعدادات الإنتاج", att_edit: "🗓 عدّل حضور يوم مضى", hr_cfg: "⚙️ عدّل إعدادات الموارد البشرية", buy_new: "🛒 طلب شراء", buy_st: "🛒 المورد والموعد", buy_in: "📦 سجّل استلام", buy_out: "↩️ سجّل مرتجع", buy_rx: "🗑 شطب استلام", buy_price: "💰 كتب سعر", buy_done: "✅ سكّر طلب شراء", buy_x: "✖️ ألغى طلب شراء", buy_cfg: "⚙️ عدّل إعدادات المشتريات", member_add: "👤 ضاف شخص", member_edit: "⚙️ عدّل صلاحيات", member_off: "⏸ وقّف/فعّل شخص", member_del: "🗑 شال شخص" };
// الوقت اللي منعرضه هو وقت السيرفر. إذا بعيد عن ساعة الجهاز: يا كان بدون نت، يا ساعته غلط، فمنعرض الاتنين
const lt = l => l.st?.toMillis?.() || +l.at || 0, late = l => l.st?.toMillis && Math.abs(l.st.toMillis() - (+l.at || 0)) > 6e5;
function drawLog() {
  if (!me || lvl() < 3) return;
  const f = $("lfilter").value;
  const list = logs.filter(l => f ? false : l.act !== "att").concat(!f ? [] : logs.filter(l => l.act === f || (f === "del" && /^del_/.test(l.act)) || (f === "hr" && /^(staff|leave|hr|att|shift)_/.test(l.act)) || (f === "att" && /^(att|att_edit|shift_move)$/.test(l.act)) || (f === "member_edit" && /^(member|chan)_/.test(l.act)) || (f === "buy" && /^buy_/.test(l.act)) || (f === "prod" && /^prod_/.test(l.act))));
  $("alog").innerHTML = list.length ? list.slice(0, 100).map(l => `<div class="lrow"><b>${esc(l.who)}</b> ${ACT[l.act] ? I(ACT[l.act]) : esc(l.act)}${l.title ? `: <span class="lt">${esc(String(l.title).slice(0, 120))}</span>` : ""}${l.to ? ` ← ${esc(l.to)}` : ""}${l.ch ? ` <small># ${esc(chName(l.ch))}</small>` : ""} ${l.why ? ` <span class="lt">(السبب: ${esc(l.why)})</span>` : ""} <small>${fmt(lt(l))}${late(l) ? ` · <span class="bad">ساعة الجهاز وقتها: ${fmt(l.at)}</span>` : ""}${typeof l.dv === "string" ? ` · 📱 ${esc(l.dv)}` : ""}</small>${l.act === "del_task" && l.task ? ` <button class="small" data-restore="${esc(l.task)}" data-prev="${esc(l.prev || "todo")}">♻️ استرجاع</button>` : ""}</div>`).join("") : `<div class="lrow">ما في عمليات لسا.</div>`;
}
$("lfilter").onchange = drawLog;
$("alog").onclick = async e => {
  const b = e.target.closest("[data-restore]"); if (!b) return;
  try { const t = await getDoc(dc("tasks", b.dataset.restore)); const w = writeBatch(fs); w.update(dc("tasks", b.dataset.restore), { status: b.dataset.prev, deletedBy: "", deletedUid: "", deletedAt: 0, lg: b.dataset.lg = uid() }); logOp(w, "restore", { id: b.dataset.lg, title: t.data()?.title || "", ch: t.data()?.dept || "", task: b.dataset.restore }); await w.commit(); b.remove() }
  catch (er) { fail("ما انسترجعت", er) }
};

/* ================= حفظ العمليات ================= */
// كل عملية حفظ بتضل مكتوبة على الجهاز لحد ما يرد السيرفر: w = بالانتظار، b = رفضها. هيك ما بيضيع شي بالسكت، حتى لو تسكّر التطبيق
const DEL = L.deleteField(), STS = L.serverTimestamp(), deleteField = () => DEL, serverTimestamp = () => STS;
let ops = [], okAt = 0, attOk = 0; const opMem = {};
const opK = id => `op_${FID}_${me?.uid}_${id}`;
const opEnc = W => JSON.stringify(W.filter(x => !/\/files\/|\/sdocs\//.test(x[1])), function (k, v) { const o = this[k]; return o === DEL ? { "~": "d" } : o === STS ? { "~": "t" } : typeof v === "string" && v.length > 30000 ? undefined : v });
const opDec = s => JSON.parse(s, (k, v) => v && v["~"] === "d" ? DEL : v && v["~"] === "t" ? STS : v);
// كل الكتابة بتمر من هون. o.quiet = شي صغير (تفاعل) ما بيستاهل يطلع بالقائمة
function writeBatch() {
  const b = L.writeBatch(fs), W = [], o = {
    set(r, d, x) { x ? b.set(r, d, x) : b.set(r, d); W.push(["s", r.path, d, x?.merge ? 1 : 0]); return o },
    update(r, d) { b.update(r, d); W.push(["u", r.path, d]); return o },
    delete(r) { b.delete(r); W.push(["d", r.path]); return o },
    commit() { const p = b.commit(); return o.quiet || !me ? p : opTrack(W, p) }
  }; return o;
}
function opName(W) {
  const l = W.find(x => /\/log\//.test(x[1]))?.[2]; if (l) return `${ACT[l.act] || l.act}${l.title ? ": " + l.title : ""}${l.to ? " ← " + l.to : ""}`;
  const m = W.find(x => /\/messages\//.test(x[1]))?.[2]; if (m) return "💬 رسالة: " + label(m); if (W.some(x => /\/attend\//.test(x[1]))) return "🗓 الحضور";
  return W.some(x => /\/prod\//.test(x[1])) ? "⚖️ ورقة الإنتاج" : "تعديل";
}
function opTrack(W, p, op0) {
  // p = المستند اللي منسأل عنه السيرفر إذا انسكّر التطبيق قبل الجواب: سطر السجل، وإلا الرسالة نفسها
  const op = op0 || { id: uid(), t: cutS(opName(W), 300), p: (W.find(x => /\/log\//.test(x[1])) || W.find(x => /\/messages\//.test(x[1]) && x[0] === "s") || W.find(x => x[0] === "s" && !x[3] && !/\/files\//.test(x[1])))?.[1] || "", a: W.some(x => /\/attend\/\d/.test(x[1])) ? 1 : 0, big: W.some(x => /\/files\/|\/sdocs\//.test(x[1]) || String(x[2]?.data || "").length > 30000) ? 1 : 0, w: opEnc(W) };
  op.s = "w"; op.at = Date.now(); delete op.e; opMem[op.id] = W; if (!ops.includes(op)) ops.push(op); const k = opK(op.id); ls.set(k, op); setTimeout(() => { drawSync(); if (op.a) attLine() }, 1300);
  p.then(() => opOk(op, k), e => opBad(op, k, e)); return p;
}
function opOk(op, k = opK(op.id)) { try { localStorage.removeItem(k) } catch { } delete opMem[op.id]; ops = ops.filter(o => o !== op); okAt = Date.now(); if (op.a) attOk = Date.now(); drawSync(); setTimeout(drawSync, 2100); if (op.a) attLine() }
function opBad(op, k, e) { op.s = "b"; op.e = /permission/i.test(e?.code || "") ? "السيرفر رفضها. يا ما عندك صلاحية، يا حدا غيّر نفس الشي قبلك." : e?.code === "lost" ? "ما وصلت للسيرفر." : "ما زبطت: " + cutS(e?.message || e, 150); ls.set(k, op); drawSync(); if (me && op.a) drawAtt() }
// عند الفتح: عمليات من مرة ماضية ما عرفنا جوابها. Firebase بيبعتها لحاله أول ما يجي النت، وبعدها منسأل السيرفر عن كل وحدة
async function opResume() {
  const f = FID, u = me.uid, pre = opK(""); ops = [];
  try { ops = Object.keys(localStorage).filter(k => k.startsWith(pre)).map(k => ls.get(k, null)).filter(Boolean).sort((a, b) => a.at - b.at) } catch { }
  const same = () => me?.uid === u && FID === f, W = ops.filter(o => o.s === "w"); drawSync(); if (!W.length || !L.waitForPendingWrites) return;
  try { await L.waitForPendingWrites(fs) } catch { return } if (!same()) return;
  for (const op of W) {
    const k = opK(op.id); if (!op.p) { opOk(op, k); continue }
    try { const s = await getDocFromServer(doc(fs, op.p)); if (!same()) return; s.exists() ? opOk(op, k) : opBad(op, k, { code: "lost" }) }
    catch (e) { if (!same()) return; if (/permission/i.test(e.code || "")) opBad(op, k, { code: "lost" }) }
  }
}
function opRetry(op) {
  const W = opMem[op.id] || opDec(op.w), b = L.writeBatch(fs), at = p => doc(fs, p);
  W.forEach(([k, p, d, m]) => k === "s" ? m ? b.set(at(p), d, { merge: true }) : b.set(at(p), d) : k === "u" ? b.update(at(p), d) : b.delete(at(p)));
  opTrack(W, b.commit(), op).catch(() => { }); drawSync();
}
const opBig = op => op.big && !opMem[op.id];
function drawSync() {
  const el = $("sync"), w = ops.filter(o => o.s === "w" && Date.now() - o.at > 1200), b = ops.filter(o => o.s === "b"), ok = !w.length && !b.length && Date.now() - okAt < 2000;
  el.hidden = !me || (!w.length && !b.length && !ok); el.className = b.length ? "bad" : w.length ? "wait" : "ok";
  el.textContent = b.length ? `✕ ${b.length}` : w.length ? `⏳ ${w.length}` : "✓"; el.setAttribute("aria-label", b.length ? `${b.length} عمليات ما انحفظت` : w.length ? `${w.length} عمليات بانتظار النت` : "انحفظ");
  if (b.length > (drawSync.b || 0)) toast("🔴 في شي ما انحفظ", b[b.length - 1].t, syncOpen); drawSync.b = b.length;
  if ($("sdlg").classList.contains("on")) syncList();
}
function syncList() {
  const w = ops.filter(o => o.s === "w"), b = ops.filter(o => o.s === "b");
  $("slist").innerHTML = (b.length ? `<h4 class="bad">🔴 ما انحفظت (${b.length})</h4>` + b.map(o => `<div class="opr"><b>${esc(o.t)}</b><small>${fmt(o.at)} · ${esc(o.e || "")}${opBig(o) ? " فيها صورة أو صوت، فلازم تعملها من جديد." : ""}</small><div class="acts">${opBig(o) ? "" : `<button type="button" class="go" data-re="${esc(o.id)}">🔄 جرّب مرة تانية</button>`}<button type="button" data-rm="${esc(o.id)}">🗑 شيلها</button></div></div>`).join("") : "") +
    (w.length ? `<h4>⏳ محفوظة عالجهاز، وبتوصل لحالها لما يرجع النت (${w.length})</h4>` + w.map(o => `<div class="opr"><b>${esc(o.t)}</b><small>${fmt(o.at)}</small></div>`).join("") : "") || `<p class="okl">✓ كل شي محفوظ على السيرفر.</p>`;
}
const syncOpen = () => { syncList(); $("sdlg").classList.add("on") };
$("sync").onclick = syncOpen; $("sclose").onclick = () => $("sdlg").classList.remove("on");
$("slist").onclick = e => {
  const b = e.target.closest("button"), op = b && ops.find(o => o.id === (b.dataset.re || b.dataset.rm)); if (!op) return; if (b.dataset.re) return opRetry(op);
  if (!twoTap(b, "متأكد؟ بتروح نهائياً")) return; try { localStorage.removeItem(opK(op.id)) } catch { } ops = ops.filter(o => o !== op); drawSync(); syncList();
};

/* ================= التنبيهات ================= */
function beep() { try { if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.15, actx.currentTime); g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + .3); o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + .3) } catch { } }
addEventListener("pointerdown", () => { if (!actx) try { actx = new AudioContext() } catch { } }, { once: true });
function sysNote(title, body, tag) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification(title, { body, icon: "icons/icon-192.png", tag }) : new Notification(title, { body })).catch(() => { });
}
// رد بيخصني: على رسالتي، أو على مهمة أنا طالبها أو ماسكها، أو فيه اسمي
function concerns(m) {
  if (!m.parent || m.uid === me.uid) return false;
  if ((m.text || "").includes("@" + me.name)) return true;
  const p = msgs.find(x => x.id === m.parent), t = taskOf(m.parent);
  return p?.uid === me.uid || (!!t && [t.byUid, t.whoUid, t.startUid].includes(me.uid));
}
function notify(list) {
  beep();
  const m = list.find(x => (x.text || "").includes("@" + me.name)) || list.find(concerns) || list[0];
  const mention = (m.text || "").includes("@" + me.name), title = (mention ? "📣 " : m.parent ? "↩️ " : "") + m.who + " · " + chName(m.ch), body = label(m);
  sysNote(title, body, m.ch);
  const looking = $("chats").classList.contains("on") && m.ch === ch && !document.hidden;
  if ((mention || concerns(m)) && !looking) toast(title, body, () => m.parent ? openKey(m.parent, m.ch) : goMsg(m.id));
}
// شريط صغير فوق بيختفي لحاله، وإذا انضغط بيفتح الشي
function toast(title, body, go) {
  const el = document.createElement("button"); el.type = "button"; el.className = "toast";
  el.innerHTML = `<b>${esc(title)}</b>${body ? `<span>${esc(String(body).slice(0, 120))}</span>` : ""}`;
  el.innerHTML += `<i aria-label="إغلاق">✕</i>`;
  el.onclick = e => { el.remove(); if (e.target.tagName !== "I") go?.() };
  $("toasts").append(el); while ($("toasts").children.length > 3) $("toasts").firstChild.remove();
  setTimeout(() => el.remove(), 9000);
}
// حالة النت: اللي بينكتب بدون نت بينحفظ على الجهاز وبينبعت لحاله
const net = () => { $("off").hidden = navigator.onLine };
addEventListener("online", net); addEventListener("offline", net); net();
document.addEventListener("visibilitychange", () => { if (!document.hidden && me) { markSeen(); drawCh(); if (started && !tourPop()) dayPop() } });

/* ================= الإعدادات والمحادثات ================= */
function visMap(chs) { const v = {}; chs.forEach(c => v[c.id] = c.vis || 1); return v }
function applyCfg() {
  if (me) { $("taskbtn").hidden = !perm("task"); $("addt").hidden = !perm("task") || cfgReady && !isGate() && !cfg.channels.some(c => canSeeCh(c) && !secOf(c.id)); ["clip", "mic", "tclip", "tmic"].forEach(i => $(i).hidden = !perm("files")) }
  if (!me || !cfgReady) return;
  if (isGate()) { CH = []; syncChannelSubs(); return gateStart() } gateStop();
  CH = cfg.channels.filter(canSeeCh).map(c => [c.id, c.name]); CL = CH.filter(c => !secOf(c[0]));
  // القسم ما بينفتح متل المحادثة، إلا ليعرض ردود طلب أو رسايله القديمة
  if (!CH.some(c => c[0] === ch) || (secOf(ch) && !openT && !secCh)) { ch = homeCh(); secCh = false; closeThread() }
  const fv = $("fdept").value;
  $("fdept").innerHTML = `<option value="">كل المحادثات</option>` + CL.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("fdept").value = CL.some(c => c[0] === fv) ? fv : "";
  if (!$("tdlg").classList.contains("on")) $("tdept").innerHTML = CL.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("admtab").hidden = lvl() < 3;
  if (lvl() >= 3) drawLog();
  if (lvl() < 3 && $("admin").classList.contains("on")) show("chats");
  drawAdmin();
  syncChannelSubs(); hrStart();
}

/* ================= الرسائل ================= */
function mentions(text) { return activeUsers().filter(u => text.includes("@" + u.name)) }
function rich(text) {
  let h = esc(text);
  activeUsers().map(u => u.name).sort((a, b) => b.length - a.length).forEach(p => { const e = "@" + esc(p); h = h.split(e).join(`<span class="at">${e}</span>`) });
  return h;
}
function fmt(t) { if (!t) return ""; const d = new Date(t); return d.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit" }) + (d.toDateString() === new Date().toDateString() ? "" : " · " + d.toLocaleDateString("ar", { day: "numeric", month: "short" })) }
const mmss = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
function fileHtml(m) {
  if (!m.fileId) return "";
  if (m.vs) { const on = play.id === m.fileId; return `<button type="button" class="voice ${on ? "on" : ""}" data-a="play" data-f="${esc(m.fileId)}" aria-label="${on ? "إيقاف" : "تشغيل"} الرسالة الصوتية">${on ? (play.wait ? "⏳" : "⏸") : "▶️"} <span class="wv"></span> ${mmss(m.vs)}</button>` }
  const src = fileCache[m.fileId];
  if (src === undefined) loadFile(m.fileId);
  return src ? `<a href="#" data-a="img" data-f="${esc(m.fileId)}"><img src="${esc(src)}" alt="صورة" loading="lazy"></a>` : `<img class="loading" alt="جاري تحميل الصورة">`;
}
const OKF = d => typeof d === "string" && /^data:(image|audio)\//.test(d);
// الصورة بتنحفظ على الجهاز بعد أول تحميل، فما بتنسحب من السيرفر مرة تانية
const IMGS = "ma3mal-img", imgUrl = id => "./img/" + FID + "/" + id;
async function loadFile(id) {
  fileCache[id] = null;
  try {
    // صور وثائق الموظفين ما بتنحفظ مع باقي الصور عالجهاز
    const sd = id.startsWith("sd_"), c = sd ? null : await window.caches?.open(IMGS).catch(() => null), hit = await c?.match(imgUrl(id));
    let d = hit ? await hit.text() : "";
    if (!d) { const s = await getDoc(dc(id.startsWith("note_") ? "attend" : id.startsWith("inv_") ? "buyp" : sd ? "sdocs" : "files", id)); count(s); d = s.data()?.data; if (OKF(d)) c?.put(imgUrl(id), new Response(d)).catch(() => { }) }
    fileCache[id] = OKF(d) ? d : ""; drawMsgs(); drawBuy(); if (id.startsWith("note_")) drawHr();
  } catch { fileCache[id] = "" }
}
// تشغيل الصوت: مشغّل واحد لكل الصفحة، حتى ما يوقف لما ينعاد رسم الرسايل
const player = new Audio(), play = { id: "", wait: false };
function blobUrl(d) { const [h, b] = d.split(","), s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return URL.createObjectURL(new Blob([u], { type: h.match(/^data:(audio\/[^;,]+)/)?.[1] || "audio/mp4" })) }
function playStop() { player.pause(); if (player.src.startsWith("blob:")) URL.revokeObjectURL(player.src); const n = play.id.startsWith("note_"); play.id = ""; play.wait = false; drawMsgs(); n ? drawHr() : drawBuy() }
player.onended = () => { if (!play.wait) playStop() };  // الملف الفاضي اللي بيفتح المشغّل كمان بيخلص، فمنتجاهله
async function playVoice(id) {
  if (play.id === id) return playStop();
  if (play.id) playStop();
  play.id = id;
  if (!fileCache[id]) {
    // الآيفون بيسمح بالصوت بس مع اللمسة نفسها، فمنفتح المشغّل قبل ما يوصل الملف
    play.wait = true; player.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="; player.play().catch(() => { }); drawMsgs(); drawHr();
    await loadFile(id);
    if (play.id !== id) return;
    if (!fileCache[id]) { delete fileCache[id]; playStop(); return toast("ما قدرت أحمّل الصوت", "تأكد من النت وجرّب مرة تانية") }
  }
  play.wait = false; player.src = blobUrl(fileCache[id]);
  try { await player.play() } catch (e) { if (e.name !== "AbortError") { playStop(); e.name === "NotSupportedError" ? toast("هالجهاز ما بيقدر يشغّل هالتسجيل", "حدّث نظام الجهاز وجرّب مرة تانية") : toast("ما اشتغل الصوت", "اضغط عليه مرة تانية") } return }
  drawMsgs(); drawHr();
}
function badge(m) {
  const t = tasks.find(x => x.msg === m.id), q = m.ch !== buyDept() && seeDept(buyDept()) ? tasks.find(x => x.id === "q" + m.id) : null;
  // رسالة بأي محادثة، فيها شي بدو شراء: بتصير طلب بقسم المشتريات، وحالته بتطلع تحتها
  if (q) return `<span class="badge b-${bst(q)}">${BST[bst(q)]}</span><button data-a="buy" data-id="${esc(q.id)}">${ic("cart")} ${prog(q)}</button>`;
  if (!t) return perm("task") ? `${m.ch !== buyDept() && seeDept(buyDept()) && likeBuy(m.text) ? `<button data-a="mkb">${I("🛒 لطلب شراء")}</button>` : ""}<button data-a="mk">${I(m.ch === buyDept() ? "🛒 حوّلها لطلب شراء" : "📌 حوّلها لمهمة")}</button>` : "";
  if (isBuy(t)) return `<span class="badge b-${bst(t)}">${BST[bst(t)]}</span><button data-a="buy" data-id="${esc(t.id)}">${ic("cart")} ${prog(t)}</button>`;
  const B = fl(t.dept); let nx = t.status === "todo" ? "doing" : t.status === "doing" ? "done" : ""; if (nx === "done" && !canDone()) nx = "";
  const rv = t.status === "doing" && t.reviewAt;
  if (rv) return `<span class="badge rev">✋ بانتظار التأكيد · ${esc(t.reviewBy)}</span>${nx ? `<button class="mb" data-a="st" data-id="${esc(t.id)}" data-s="done">${B.fin}</button>` : ""}`;
  if (t.status === "doing" && !nx) return `<span class="badge doing">${B.doing}${t.startBy ? " · " + esc(t.startBy) : ""}</span><button class="mb" data-a="rev" data-id="${esc(t.id)}">✋ خلصت، تأكدوا</button>`;
  return `<span class="badge ${t.status}">${B[t.status]}${t.status === "doing" && t.startBy ? " · " + esc(t.startBy) : t.who && t.status !== "done" ? " · " + esc(t.who) : ""}${t.status === "done" && t.doneBy ? " · " + esc(t.doneBy) : ""}</span>${nx ? `<button class="mb" data-a="st" data-id="${esc(t.id)}" data-s="${nx}">${nx === "done" ? B.fin : B.go}</button>` : ""}`;
}
function msgHtml(m, inThread) {
  if (m.deleted) return `<div class="m del" data-id="${esc(m.id)}"><span class="w">${esc(m.who)}</span><span class="t">${fmt(m.at)}</span><p>🗑 انحذفت هالرسالة · حذفها ${esc(m.deletedBy || "")} ${fmt(m.deletedAt)}</p></div>`;
  const rs = inThread ? [] : msgs.filter(x => x.parent === m.id).sort((a, b) => (a.at || 0) - (b.at || 0)), reps = rs.length;
  // الردود بتطلع تحت الرسالة مباشرة (آخر 5، والباقي بزر)
  const repsHtml = reps ? `<div class="reps">${reps > 5 ? `<button class="more" data-a="th">عرض كل الردود (${reps})</button>` : ""}${rs.slice(-5).map(r => msgHtml(r, true)).join("")}</div>` : "";
  const rx = m.react || {}, mine = m.uid === me.uid;
  const men = (m.text || "").includes("@" + me.name) && !mine;
  const canDel = mine || lvl() >= 3;
  return `<div class="m ${mine ? "mine" : ""} ${men ? "men" : ""}" data-id="${esc(m.id)}"><span class="w">${esc(m.who)}</span><span class="t">${fmt(m.at)}</span>${m.pend ? '<span class="t pend">🕓 عم تنبعت…</span>' : ""}${m.pinned ? '<span class="pin">📍</span>' : ""}
 ${m.text ? `<p>${rich(m.text)}</p>` : ""}${fileHtml(m)}
 <div class="acts2">${RX.filter(e => rx[e]?.length).map(e => `<button class="rx ${rx[e].includes(me.uid) ? "me" : ""}" data-a="rx" data-e="${e}" title="${esc(rx[e].map(nameOf).join("، "))}">${e} ${rx[e].length}</button>`).join("")}
 <button data-a="pick" aria-label="تفاعل">😊+</button>
 ${inThread ? "" : `<button data-a="th">↩️ رد</button>${perm("pin") ? `<button data-a="pin">${m.pinned ? "📍 فك التثبيت" : "📍 تثبيت"}</button>` : ""}${badge(m)}`}
 ${canDel ? `<button data-a="del" aria-label="حذف">🗑</button>` : ""}</div>${repsHtml}</div>`;
}
function unread(k) { return msgs.filter(m => m.ch === k && !m.deleted && (!m.parent || concerns(m)) && m.uid !== me.uid && (m.at || 0) > (seen[k] || 0)).length }
function markSeen() { if (!me || document.hidden || !$("chats").classList.contains("on") || !ch) return; seen[ch] = Date.now(); ls.set("seen_" + FID + "_" + me.uid, seen) }
function drawCh() {
  if (!me) return;
  let tot = 0;
  $("chlist").innerHTML = CL.map(([k, v]) => { const n = k === ch && $("chats").classList.contains("on") ? 0 : unread(k); tot += n; return `<button data-c="${esc(k)}" aria-current="${k === ch}" class="${n ? "unread" : ""}"><span>${chIc(k)} ${esc(v)}</span>${n ? `<span class="dot">${n}</span>` : ""}</button>` }).join("");
  $("chname").innerHTML = ch ? chIc(ch) + " " + esc(chName(ch)) : "ما في محادثات";
  $("unr").innerHTML = tot ? `<span class="dot">${tot}</span>` : "";
  const solo = !!openT && !!secOf(ch) && !secCh; $("chats").classList.toggle("solo", solo); $("chats").classList.toggle("nochat", !CL.length && !secOf(ch)); buyDot();
  if ($("chats").classList.contains("on")) [["chats", !solo], ["buy", solo]].forEach(([v, x]) => document.querySelector(`nav.tabs [data-v=${v}]`).setAttribute("aria-selected", x));
  document.title = (tot ? `(${tot}) ` : "") + "تنظيم العمل · " + APP_NAME;
  const mo = myOpen().length, rv = canDone() ? tasks.filter(t => t.status === "doing" && t.reviewAt && !isBuy(t)).length : 0;
  $("mine").innerHTML = (mo ? `<span class="dot">${mo}</span>` : "") + (rv ? `<span class="dot rev">✋${rv}</span>` : "");
  const w = words(ch);
  $("taskbtn").innerHTML = I(ch && ch === buyDept() ? "🛒 طلب" : "📌 مهمة");
  $("txt").placeholder = ch === buyDept() ? "مثلاً: 4 بسطونات" : w !== W0 ? `اكتب رسالة، أو ${w[0]}…` : "اكتب رسالة…";
}
function drawPins() {
  const p = msgs.filter(m => m.ch === ch && m.pinned && !m.deleted).sort((a, b) => b.at - a.at);
  $("pinbtn").textContent = "📍 المثبّتة" + (p.length ? ` (${p.length})` : "");
  $("pins").innerHTML = p.length ? p.map(m => `<div data-go="${esc(m.id)}"><b>${esc(m.who)}:</b> ${esc(label(m).slice(0, 140))}</div>`).join("") : `<div>ما في رسائل مثبّتة بهالمحادثة. اضغط "📍 تثبيت" تحت أي رسالة مهمة (تعليمات، أرقام موردين…).</div>`;
}
function drawMsgs() {
  if (!me) return;
  drawCh(); drawPins();
  const box = $("msgs"), near = box.scrollHeight - box.scrollTop - box.clientHeight < 150;
  // نقاش مهمة انعملت من اللوحة بيطلع بالمحادثة كبطاقة صغيرة، عند آخر رد
  const tk = {}; msgs.forEach(m => { if (m.ch === ch && m.parent?.startsWith("t_") && !m.deleted) { const x = tk[m.parent] = tk[m.parent] || { key: m.parent, at: 0, ttl: "" }; if (m.at > x.at) x.at = m.at; x.ttl = m.ttl || x.ttl } });
  const list = [...msgs.filter(m => m.ch === ch && !m.parent), ...Object.values(tk)].sort((a, b) => (a.at || 0) - (b.at || 0));
  const more = (msgsBy[ch]?.length || 0) >= (chLimit[ch] || PAGE_BG) ? `<button class="small" id="older" type="button" style="align-self:center">⬆ تحميل رسائل أقدم</button>` : "";
  box.innerHTML = cfgReady && !CL.length && !secOf(ch) ? art(2, "ما إلك محادثات لسا", lvl() > 2 ? `زيد محادثة من الإدارة، تحت "المحادثات".` : "المدير بيفتحلك المحادثات من عند اسمك بالإدارة.") : list.length ? more + list.map(m => m.key ? tkHtml(m) : msgHtml(m)).join("") : firstLoad[ch] ? art(2, "ما في رسائل بهالمحادثة لسا", "اكتب أول رسالة، أو ابعت صورة أو صوت.") : `<div class="empty">جاري التحميل…</div>`;
  if (near || drawMsgs.last !== ch) { box.scrollTop = box.scrollHeight; drawMsgs.last = ch }
  markSeen(); drawThread();
}
function tkHtml(x) {
  const t = taskOf(x.key), rs = msgs.filter(m => m.parent === x.key).sort((a, b) => (a.at || 0) - (b.at || 0));
  return `<div class="m tk" data-id="${esc(x.key)}"><span class="w">${I(t && isBuy(t) ? "🛒 طلب شراء" : "📌 مهمة")}</span><p>${rich(t?.title || x.ttl || "مهمة")}</p><div class="acts2"><button data-a="th">↩️ رد</button>${t && isBuy(t) ? `<span class="badge b-${bst(t)}">${BST[bst(t)]}</span><button data-a="buy" data-id="${esc(t.id)}">${ic("cart")} ${prog(t)}</button>` : t ? `<span class="badge ${t.status === "doing" && t.reviewAt ? "rev" : t.status}">${t.status === "doing" && t.reviewAt ? "✋ بانتظار التأكيد" : fl(t.dept)[t.status]}</span>` : ""}</div><div class="reps">${rs.length > 5 ? `<button class="more" data-a="th">عرض كل الردود (${rs.length})</button>` : ""}${rs.slice(-5).map(r => msgHtml(r, true)).join("")}</div></div>`;
}
function drawThread() {
  if (!openT) return;
  const p = openT.startsWith("t_") ? null : msgs.find(m => m.id === openT), t = taskOf(openT), r = msgs.filter(m => m.parent === openT).sort((a, b) => a.at - b.at);
  $("tparent").innerHTML = t ? cardHtml(t, true) + (p ? fileHtml(p) : "") : p ? `<b>${esc(p.who)}:</b> ${p.text ? rich(p.text) : ""}${fileHtml(p)}` : `<b>${esc(r.find(m => m.ttl)?.ttl || "جاري التحميل…")}</b>`;
  $("thead").innerHTML = I(t ? isBuy(t) ? "🛒 الطلب والردود" : "📌 المهمة والردود" : "الردود");
  const box = $("tmsgs"), near = box.scrollHeight - box.scrollTop - box.clientHeight < 150;
  box.innerHTML = r.length ? r.map(m => msgHtml(m, true)).join("") : `<div class="empty">ما في ردود لسا.${t ? " اكتب سؤال أو ابعت صورة عن هالمهمة." : ""}</div>`;
  if (near || drawThread.last !== openT) { box.scrollTop = box.scrollHeight; drawThread.last = openT }
}
function closeThread() {
  openT = null; drawThread.last = null; $("thread").classList.remove("on"); clearFile("t"); thrSub?.(); thrSub = null; thrMsgs = [];
  if (backTo) { const v = backTo; backTo = ""; show(v) }
}
function openThread(id) {
  if (openT !== id) {
    thrSub?.(); thrMsgs = []; clearFile("t"); $("ttxt").value = ""; openT = id;
    // كل ردود هالنقاش، حتى القديمة
    thrSub = onSnapshot(query(col("messages"), where("ch", "==", ch), where("parent", "==", id), limit(200)), { includeMetadataChanges: true }, s => { count(s); thrMsgs = s.docs.map(d => cM(d.id, d.data(), d.metadata.hasPendingWrites)); rebuild() }, e => fail("خطأ بتحميل الردود", e));
  }
  need(id); $("thread").classList.add("on"); drLoad("ttxt"); drawCh(); drawThread(); if (matchMedia("(min-width:801px)").matches) $("ttxt").focus();
}
// فتح نقاش من أي شاشة، والرجعة لنفس الشاشة لما ينسكّر
function openKey(key, dept) {
  const from = document.querySelector(".view.on")?.id;
  if (openT) { backTo = ""; closeThread() }
  goCh(dept); show("chats"); backTo = from && from !== "chats" ? from : "";
  openThread(key);
}
const openTask = t => openKey(keyOf(t), t.dept);
// secCh = فاتح رسايل القسم القديمة عن قصد (زر بتاب المشتريات). homeCh = آخر محادثة كان فاتحها
var secCh = false;
const homeCh = () => { const v = ls.get("ch_" + FID + "_" + me.uid, ""); return CL.some(c => c[0] === v) ? v : CL[0]?.[0] || "" };
function goCh(id, s = false) { ch = id; secCh = s; if (!secOf(id)) ls.set("ch_" + FID + "_" + me.uid, id); subDone(id) }

/* ================= المهام ================= */
function cardHtml(t, inThread) {
  if (isBuy(t)) return buyCard(t, inThread);
  const s = t.status, td = today(), later = isLater(t), rv = s === "doing" && t.reviewAt;
  // المهمة بتمشي لقدام بس: مطلوب ← قيد العمل ← منجزة. المنجزة مقفولة
  const moves = later ? [] : s === "todo" ? [ST[1]] : s === "doing" && canDone() ? [ST[2]] : [];
  const canDel = s === "done" ? owner : perm("del") || (!t.msg && t.byUid === me.uid);
  const n = inThread ? 0 : msgs.filter(m => m.parent === keyOf(t) && !m.deleted).length, id = esc(t.id);
  return `<div class="card p${+t.prio || 1} ${rv ? "rv" : ""}"><b>${rich(t.title)}</b><div class="meta">${later ? `<span>${ic("cal")} بتظهر ${esc(t.showAt)}</span>` : ""}<span>${esc(chName(t.dept))}</span>${REP[t.rep] ? `<span>🔁 ${REP[t.rep]}</span>` : ""}${t.who ? `<span>${ic("user")} ${esc(t.who)}</span>` : s !== "done" ? `<span>${ic("user")} بدون مسؤول</span>` : ""}<span>${PR[t.prio] || ""}</span>${t.due ? `<span class="${t.due < td && s !== "done" ? "late" : ""}">⏰ ${esc(t.due)}</span>` : ""}</div>
 <div class="meta">${t.by ? `<span>✍️ ${esc(t.by)}</span>` : ""}${t.startBy && s !== "todo" ? `<span>⏳ بلّش ${esc(t.startBy)} ${fmt(t.startAt)}</span>` : ""}${rv ? `<span class="rvt">✋ ${esc(t.reviewBy)} قال خلصت ${fmt(t.reviewAt)}، بانتظار التأكيد</span>` : ""}${t.doneBy && s === "done" ? `<span>✅ أنهاها ${esc(t.doneBy)} ${fmt(t.doneAt)}</span>` : ""}${t.editBy ? `<span>✏️ عدّلها ${esc(t.editBy)} ${fmt(t.editAt)}</span>` : ""}</div>
 <div class="acts">${moves.map(x => `<button class="go" data-id="${id}" data-s="${x[0]}">← ${esc(t.msg ? words(t.dept)[SI[x[0]]] : x[1])}</button>`).join("")}${s === "doing" && !canDone() && !rv ? `<button class="go" data-id="${id}" data-rev="1">✋ خلصت، تأكدوا</button>` : ""}${rv && canDone() ? `<button data-id="${id}" data-rev="0">↩️ لسا ما خلصت</button>` : ""}${inThread ? "" : `<button data-id="${id}" data-th="1">${ic("chat")} ${n ? "الردود (" + n + ")" : "رد"}</button>`}${canEdit(t) ? `<button data-id="${id}" data-edit="1">✏️ تعديل</button>` : ""}${canDel && !inThread ? `<button data-id="${id}" data-del="1">حذف</button>` : ""}${s === "done" ? `<span class="lock">🔒 مقفولة</span>` : ""}</div></div>`;
}
function drawTasks() {
  if (!me) return;
  const fd = $("fdept").value, us = activeUsers();
  let fw = $("fwho").value;
  $("fwho").innerHTML = `<option value="">كل المهام</option><option value="me">مهامي أنا</option><option value="none">بدون مسؤول</option><option value="rev">✋ بانتظار التأكيد</option>` + us.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("");
  if (![...$("fwho").options].some(o => o.value === fw)) fw = "";
  $("fwho").value = fw;
  const inDept = tasks.filter(t => seeDept(t.dept) && !isBuy(t) && (!fd || t.dept === fd)), openNow = inDept.filter(t => t.status !== "done" && !isLater(t));
  const pick = (t, w) => !w || (w === "me" ? t.whoUid === me.uid : w === "none" ? !t.whoUid : w === "rev" ? t.status === "doing" && !!t.reviewAt : t.whoUid === w);
  const nb = !fd || fd === buyDept() ? buys().filter(t => t.status !== "done").length : 0; $("tobuy").hidden = !nb; $("tobuy").innerHTML = `${ic("cart")} طلبات الشراء المفتوحة (${nb}) بتاب المشتريات ←`;
  $("tchips").innerHTML = [["me", "مهامي"], ["none", "بدون مسؤول"], ["rev", "✋ للتأكيد"], ["", "الكل"]].map(([w, l]) => { const n = openNow.filter(t => pick(t, w)).length; return `<button type="button" data-w="${w}" aria-pressed="${fw === w}">${l}${n ? ` <i>${n}</i>` : ""}</button>` }).join("");
  const all = inDept.filter(t => pick(t, fw));
  // المهام المجدولة بتضل مخفية لحد تاريخها، وبعدين بتطلع لحالها بـ "مطلوب"
  const sched = all.filter(t => isLater(t)).sort((a, b) => a.showAt.localeCompare(b.showAt));
  const list = all.filter(t => !isLater(t));
  $("sched").hidden = !sched.length;
  $("schedn").textContent = sched.length;
  $("schedl").innerHTML = sched.map(t => cardHtml(t)).join("");
  // ما في ولا مهمة مفتوحة: صورة وكلمتين بدل الأعمدة الفاضية، والمنجز بيضل تحتها
  const noOpen = !list.some(t => t.status !== "done") && fw !== "rev";
  $("cols").innerHTML = (noOpen ? art(3, fw === "me" ? "ما في مهام إلك هلأ" : "ما في مهام مفتوحة", fw === "me" ? "أول ما حدا يكلّفك بشي بيطلع هون." : !CL.length ? "المهام تابعة للمحادثات، وما إلك محادثات لسا." : perm("task") ? `اكبس "+ مهمة جديدة" حتى تضيف وحدة.` : "") : "") + ST.filter(x => !noOpen || x[0] === "done").filter(x => fw !== "rev" || x[0] === "doing").map(([s, l]) => {
    const c = list.filter(t => t.status === s).sort((a, b) => s === "done" ? (b.doneAt || 0) - (a.doneAt || 0) : !!b.reviewAt - !!a.reviewAt || b.prio - a.prio || (a.due || "9").localeCompare(b.due || "9")).slice(0, s === "done" ? 50 : 500);
    return `<div class="col ${s}"><h3>${l}<span>${c.length}</span></h3>${c.map(t => cardHtml(t)).join("") || `<div class="empty">لا شيء</div>`}</div>`
  }).join("");
  drawCh();
}
// المسؤول: بس الناس اللي بيشوفوا هالمحادثة
function fillWho(dept, cur) {
  $("twho").innerHTML = `<option value="">بدون</option>` + activeUsers().filter(u => userSees(u, dept) || u.id === cur).map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("");
  $("twho").value = cur || ""; if ($("twho").selectedIndex < 0) $("twho").value = "";
}
const isLater = t => t.status === "todo" && !!t.showAt && t.showAt > today();
function req(m) {
  const w = mentions(m.text || "")[0];
  if (m.ch === buyDept()) { const o = officers(), k = w || (o.length === 1 ? o[0] : null), p = buyParse(label(m)); return { kind: "buy", msg: m.id, ...p, cat: "", forD: ls.get(forKey(), ""), why: "", note: "", ...(m.fileId ? { fileId: m.fileId, vs: m.vs || 0 } : {}), dept: m.ch, prio: 1, who: k?.name || "", whoUid: k?.id || "", due: "", status: "todo", by: m.who, byUid: me.uid, at: Date.now() } }
  return { kind: "req", msg: m.id, title: label(m), dept: m.ch, prio: m.ch === "machines" ? 3 : 2, who: w?.name || "", whoUid: w?.id || "", due: "", status: "todo", by: m.who, byUid: me.uid, at: Date.now() };
}
async function setStatus(id, s) {
  const t = tasks.find(x => x.id === id) || {}, p = { status: s };
  if (s === "done") { p.doneBy = me.name; p.doneUid = me.uid; p.doneAt = Date.now() } else { p.doneBy = ""; p.doneUid = ""; p.doneAt = 0 }
  if (s === "doing") { p.startBy = me.name; p.startUid = me.uid; p.startAt = Date.now() }
  const b = writeBatch(fs); b.update(dc("tasks", id), p);
  // المتكررة: لما تخلص، بتنعمل الجاية لحالها بتاريخها وبتضل مخفية لحد يومها
  let nx = "";
  if (s === "done" && REP[t.rep]) {
    const base = t.showAt || t.due || iso(new Date(t.at)), rid = t.rid || t.id, rn = (t.rn || 1) + 1; nx = nextDay(base, t.rep, t.rd);
    const n = { title: t.title, dept: t.dept, prio: t.prio || 1, who: t.who || "", whoUid: t.whoUid || "", due: t.due ? addDays(t.due, dayDiff(base, nx)) : "", showAt: nx, status: "todo", by: t.by, byUid: t.byUid, at: Date.now(), rep: t.rep, rd: t.rd || +base.slice(8), rid, rn, from: id };
    b.set(dc("tasks", rid + "-r" + rn), n);
  }
  logOp(b, s === "done" ? "done" : "status", { title: t.title || "", ch: t.dept || "", task: id, to: (nx ? "🔁 الجاية " + nx + " · " : "") + (t.msg ? words(t.dept)[SI[s]] : ST.find(x => x[0] === s)[1]) });
  await b.commit();
}
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const dOf = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12) };
const addDays = (s, n) => { const d = dOf(s); d.setDate(d.getDate() + n); return iso(d) };
const dayDiff = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
// أول موعد جاي بعد اليوم. بالأشهر منحافظ على نفس يوم الشهر (31 بتصير 28 بشباط وبترجع 31)
function nextDay(base, rep, rd) {
  const n = +rep.slice(1), td = today(); let r = base;
  if (rep[0] === "d") { const k = Math.max(1, Math.floor(dayDiff(base, td) / n) + 1); return addDays(base, k * n) }
  const b = dOf(base), day = rd || b.getDate();
  for (let k = 1; r <= td || k === 1; k++) { const y = b.getFullYear(), m = b.getMonth() + k * n, last = new Date(y, m + 1, 0).getDate(); r = iso(new Date(y, m, Math.min(day, last), 12)) }
  return r;
}
async function delTask(id) {
  const t = tasks.find(x => x.id === id) || {}, why = await askTxt("🗑 ليش عم تحذفها؟", t.title || "", { l: ["انعملت بالغلط", "مكررة", "ما عاد في لزوم"], ok: "احذف" }); if (why === null) return;
  const b = writeBatch(fs), lg = uid();
  b.update(dc("tasks", id), { lg, status: "deleted", prev: t.status || "todo", deletedBy: me.name, deletedUid: me.uid, deletedAt: Date.now() });
  logOp(b, "del_task", { id: lg, why, title: t.title || "", ch: t.dept || "", task: id, prev: t.status || "todo" });
  await b.commit();
}
async function addTask(id, t, b0) {
  const b = b0 || writeBatch(fs); b.set(dc("tasks", id), t);
  logOp(b, "new_task", { title: t.title, ch: t.dept, task: id, ...(t.showAt ? { to: "🗓 " + t.showAt } : {}) });
  if (!b0) await b.commit();
}

/* ================= الموارد البشرية ================= */
// staff/{id}: الاسم والوظيفة. staffp/{id}: المعلومات الخاصة (موبايل، عقد، ملاحظة)
// attend/{يوم}: دوام اليوم كله بمستند واحد، فالشهر كله 31 قراءة بالكتير:
//   m = الحالة، n = سبب الغياب المبرر، nt = ملاحظات المشرف، t = الوقت {i دخول، o خروج، a بداية دوامه، z نهايته، b استراحة}
// punch: تسجيل العامل من تلفونه. pins: الرقم السري لشاشة الباب. gate/now: الرقم المتغيّر على شاشة الباب
// leaves: الإجازات. ما في أي شي مالي هون: لا رواتب ولا سلف ولا خصومات
const MON = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const WD = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const ATT = { p: ["✅", "حاضر"], l: ["⏰", "متأخر"], a: ["❌", "غايب"], v: ["🌴", "إجازة"] };
// الغياب: a = لسا ما تحدد، u = غير مبرر، e = مبرر (وسببه بـ n). التلاتة غياب
const ABS = { u: "غير مبرر", e: "مبرر" }, isAbs = k => k === "a" || k in ABS, WHY = ["مرض", "ظرف عائلي", "استأذن قبل", "مواصلات", "سبب تاني"];
const attNm = q => !q ? "بدون تسجيل" : isAbs(q) ? "غايب" + (ABS[q] ? " " + ABS[q] : "") : ATT[q]?.[1] || "";
const LV = { y: "سنوية", s: "مرضية", e: "طارئة", o: "غيرها" }, LVS = { new: "⏳ بانتظار الموافقة", ok: "✅ موافق عليها", no: "❌ مرفوضة", x: "ملغية" };
const SHD = [{ id: "s1", name: "الوردية الأولى", from: "08:00", to: "16:00" }, { id: "s2", name: "الوردية التانية", from: "16:00", to: "00:00" }];
let hrSeg = "", hrDay = "", attView = "day", tmId = "", pcErr = "", hrLeft = false, stId = "", mySt = null, mineAsked = false, lvPick = "";
let staff = [], priv = {}, att = {}, lvNew = [], lvYear = [], lvMine = [], pins = {}, myP = [];
const hrSubs = {}, hrOk = {};
const hrCan = k => perm(k);
const hrCfg = () => { const h = cfg.hr || {}; return { off: Array.isArray(h.off) ? h.off : [5], l1: h.l1 ?? 14, l2: h.l2 ?? 21, l3: h.l3 ?? 30, sh: h.sh?.length ? h.sh : SHD, gr: h.gr ?? 10, hol: h.hol || [], ph: h.ph !== false, da: h.da ?? 30, dt: h.dt?.length ? h.dt : DTY, gt: h.gt?.length ? h.gt : GTY, a1: h.a1 ?? 10, a2: h.a2 ?? 5, a3: h.a3 ?? 20, a4: h.a4 ?? 10 } };
function hrOff() { Object.keys(hrSubs).forEach(k => { hrSubs[k].off(); delete hrSubs[k]; delete hrOk[k] }); staff = []; priv = {}; att = {}; lvNew = []; lvYear = []; lvMine = []; pins = {}; myP = []; mySt = null; mineAsked = false; hrSeg = hrDay = ""; attView = "day"; hrLeft = false; supBack = null; pWhy = null; supGrp = null; noteFor = ""; tatt = {}; todMore.clear(); prices = {}; bf = ""; bAll = false; bOpen.clear(); bLog.clear(); absC = null; absTry = hrPk = 0; stV = "names"; fSid = ""; pday = {}; pmon = {}; pDay = todV = attV = ""; pView = "day"; pmS = { g: "", v: "", d: "", f: "*", t: 0 }; pmE = null; ["fldlg", "kdlg", "prdlg", "pmdlg"].forEach(i => $(i).classList.remove("on")) }
// شاشة الباب اختيارية: طالما ما في حساب إلها، ما منعرض أي شي بيخصها
const gateOn = () => Object.values(users).some(u => u.active && u.role < 3 && u.perms?.gate === true);
// اشتراك واحد لكل نوع. إذا تغيّر المفتاح (شهر أو سنة) منبدّله
function hrSub(k, key, q, set) {
  if (hrSubs[k]?.key === key) return; hrSubs[k]?.off(); hrOk[k] = false; set([], []);
  hrSubs[k] = { key, off: onSnapshot(q, s => { count(s); const first = !hrOk[k]; hrOk[k] = true; set(s.docs.map(d => ({ id: d.id, ...d.data() })), first ? [] : s.docChanges()); drawHr() }, e => { if (hrSubs[k]?.key === key) hrSubs[k].err = true; if (!/permission/i.test(e.code || "")) fail("خطأ بتحميل الموارد البشرية", e); drawHr() }) };
}
const sortSt = l => l.sort((a, b) => (a.grp || "").localeCompare(b.grp || "", "ar") || a.name.localeCompare(b.name, "ar"));
const working = day => sortSt(staff.filter(x => (!x.start || x.start <= day) && (x.on !== false || (x.left && x.left > day))));
const stName = id => staff.find(x => x.id === id)?.name || "";
const digits = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const tel = s => digits(s).replace(/[^+0-9]/g, "");
const isHol = day => hrCfg().hol.some(h => h.slice(0, 10) === day), isOff = day => hrCfg().off.includes(dOf(day).getDay()) || isHol(day);
const hm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") };
const dur = ms => { const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} س${m % 60 ? ` ${m % 60} د` : ""}` : `${m} د` };
/* ---------- الورديات ---------- */
// staff.sh = وردية الموظف هلأ. attend/{يوم}.s = ورديته بهداك اليوم: بتنكتب مع كل تسجيل، فالنقل من وردية لوردية ما بيغيّر نسب الأيام الماضية
// attend/{يوم}.r = مين سجّل شو لكل موظف {موظف: {مين: الحالة}}: إذا جهازين سجّلوا شي مختلف بدون ما يشوفوا بعض، بيبين الاتنين
const shs = () => hrCfg().sh, shGet = id => shs().find(s => s.id === id), shName = id => shGet(id)?.name || "بدون وردية";
const dayDoc = day => att[day] || tatt[day], shOf = (x, day) => { const v = dayDoc(day)?.s?.[x.id] || x.sh; return shGet(v) ? v : "" };
// الورديات بتشتغل أول ما ينحط أول موظف بوردية
const shUse = () => shs().length > 1 && staff.some(x => x.on !== false && shGet(x.sh)), shMix = (l, day) => shUse() && new Set(l.map(x => shOf(x, day)).filter(Boolean)).size > 1;
const mins = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m }, nowM = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() };
// وردية بلّشت مبارح ولسا ما خلصت (متل 20:00 لـ 08:00): تسجيلها على يوم مبارح
const shNight = id => { const s = shGet(id); return !!s && mins(s.to) < mins(s.from) && nowM() < mins(s.to) };
// الوردية اللي ماشية هلأ (أو بتبلّش خلال ساعة)
const shNow = () => { const n = nowM(), l = shs(), inn = s => { const a = mins(s.from), z = mins(s.to), k = z > a ? z : z + 1440; return (n >= a && n < k) || n + 1440 < k }, soon = l.find(s => (mins(s.from) - n + 1440) % 1440 <= 60); return (soon || l.find(inn) || l[0]).id };
const shBegun = (x, day) => { const s = shGet(shOf(x, day)); return !s || day < today() || Date.now() >= shSpan(s, day)[0] };
// اختيار المشرف بيضل لحد ما تبلّش الوردية الجاي، وبعدها بيفتح لحاله عليها. "*" = الكل، "-" = بدون وردية
// بيفتح على الوردية الماشية. إذا ما فيها حدا، أو أغلب الموظفين لسا بدون وردية، بيفتح على الكل
const shDef = () => { const l = working(today()), n = shNow(); return l.some(x => shOf(x, today()) === n) && l.filter(x => shOf(x, today())).length * 2 >= l.length ? n : "*" };
const shKey = w => `attsh_${w}_${FID}_${me.uid}`, shPick = w => { const o = ls.get(shKey(w), null); return o && o.d === today() && o.n === shNow() && (o.v === "*" || o.v === "-" || shGet(o.v)) ? o.v : w === "hr" ? "*" : shDef() }, shSet = (w, v) => ls.set(shKey(w), { d: today(), n: shNow(), v });
const inSh = (x, day, v) => v === "*" || shOf(x, day) === (v === "-" ? "" : v);
// شمس لوردية النهار وقمر لوردية الليل، حسب وقت البداية
const shIc = k => { const s = shGet(k); if (!s) return ""; const h = mins(s.from); return ic(h >= 300 && h < 960 ? "sun" : "moon") + " " };
function shPills(l, day, v) {
  const n = k => l.filter(x => inSh(x, day, k)).length, P = [...shs().map(s => [s.id, s.name, n(s.id)]), ...(n("-") ? [["-", "بدون وردية", n("-")]] : []), ["*", "الكل", l.length]];
  return `<div class="gch shp" role="group" aria-label="الوردية">${P.map(([k, t, c]) => `<button type="button" data-shv="${esc(k)}" aria-pressed="${v === k}">${shIc(k)}${esc(t)} <small>${c}</small></button>`).join("")}</div>`;
}
const shBtn = (x, day) => shUse() ? `<button type="button" class="ntb" data-mv="${esc(x.id)}" aria-label="نقل ${esc(x.name)} لوردية تانية">🔄 ${esc(shName(shOf(x, day)))}</button>` : "";
// اللي لسا ما إلهم وردية: بينحطوا كلهم مرة وحدة، وبعدها بينقل الاستثناءات
const shNone = (l, day) => { const u = l.filter(x => !shOf(x, day)); return shs().length < 2 || !u.length ? "" : `<div class="shn"><p>${shUse() ? `${u.length === 1 ? "موظف واحد" : nPpl(u.length)} بدون وردية. حطهم بـ:` : "عندكم ورديتين؟ حط الموظفين الظاهرين هون بورديتهم، وبعدين انقل الباقي واحد واحد:"}</p><div class="qb">${shs().map(s => `<button type="button" class="ghost" data-mvall="${esc(s.id)}">${esc(s.name)}</button>`).join("")}</div></div>` };
const nPpl = n => n === 1 ? "موظف واحد" : n === 2 ? "موظفين" : n <= 10 ? n + " موظفين" : n + " موظف";
// نقل دائم: بيتغيّر ملفه من هلأ. نقل ليوم: بس بهاليوم، وبكرا بيرجع لورديته
function shMove(l, sh, day, keep) {
  const from = [...new Set(l.map(x => shName(shOf(x, day))))].join(" و"); for (let i = 0; i < l.length; i += 100) {
    const p = l.slice(i, i + 100), w = writeBatch(fs), D = dayDoc(day), lg = logOp(w, "shift_move", { title: p.map(x => x.name).join("، "), to: `${from} صار ${shName(sh)}، ${keep ? "من هلأ ورايح" : "يوم " + day + " بس"}` });
    if (keep) p.forEach(x => w.update(dc("staff", x.id), { sh, shBy: me.name, shAt: Date.now(), lg }));
    // اللي نقله الدائم وهو مسجّل اليوم: يوم التسجيل كمان بيمشي على الوردية الجديدة
    const s = Object.fromEntries((keep ? p.filter(x => D?.s?.[x.id]) : p).map(x => [x.id, sh])); if (Object.keys(s).length) w.set(dc("attend", day), { day, mo: day.slice(0, 7), s, by: me.name, uid: me.uid, at: Date.now() }, { merge: true });
    w.commit().catch(e => fail("ما انحفظ النقل", e));
  }
  toast(`🔄 ${l.length === 1 ? l[0].name : nPpl(l.length)}: ${shName(sh)}`, keep ? "من هلأ ورايح" : "بهاليوم بس، وبعدها بيرجع لورديته");
}
function shDlg(x, day) {
  const cur = shOf(x, day), o = shs().filter(s => s.id !== cur), dl = day === today() ? "اليوم بس" : `يوم ${+day.slice(8)}/${+day.slice(5, 7)} بس`; $("mvh").textContent = "🔄 " + x.name; $("mvt").textContent = `هلأ: ${shName(cur)}`;
  $("mvl").innerHTML = o.map(s => `<b>${esc(s.name)} <small><bdi>${esc(s.from)}</bdi> لـ <bdi>${esc(s.to)}</bdi></small></b><div class="qb"><button type="button" class="ghost" data-s="${esc(s.id)}" data-k="0">${dl}</button><button type="button" class="btn" data-s="${esc(s.id)}" data-k="1">من هلأ ورايح</button></div>`).join("");
  $("mvl").onclick = e => { const b = e.target.closest("[data-s]"); if (!b) return; $("mvdlg").classList.remove("on"); shMove([x], b.dataset.s, day, b.dataset.k === "1") }; $("mvdlg").classList.add("on");
}
$("mvno").onclick = () => $("mvdlg").classList.remove("on");
// كبسات الورديات، نفسها بتاب المشرف وبالموارد
function shTap(d, day, w, l, draw) {
  if ("shv" in d) { shSet(w, d.shv); /* اليوم اللي اختاره بيضل، إلا وردية ليل شغّالة من مبارح */ if (shNight(d.shv)) supBack = null; draw(); return true }
  if (d.mv) { const x = staff.find(s => s.id === d.mv); if (x) shDlg(x, day); return true }
  if (d.mvall) { shMove(l.filter(x => !shOf(x, day)), d.mvall, day, true); shSet(w, d.mvall); draw(); return true } return false;
}
/* ---------- حساب الوقت ---------- */
const shSpan = (s, day) => { const p = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m }, d = dOf(day), at = (n, t) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 0, t).getTime(); return [at(0, p(s.from)), at(p(s.to) <= p(s.from) ? 1 : 0, p(s.to))] };
// دوام الموظف الأقرب لوقت الدخول. إذا دوامه متغيّر منختار أقرب بداية من كل الأوقات، فتبديل الورديات ما بدو إعداد
function shiftFor(x, now, c = hrCfg()) {
  const own = c.sh.filter(s => s.id === x.sh), l = own.length ? own : c.sh, base = iso(new Date(now));
  return [-1, 0, 1].flatMap(n => l.map(s => shSpan(s, addDays(base, n)))).sort((p, q) => Math.abs(now - p[0]) - Math.abs(now - q[0]))[0];
}
// شو بيصير لما الموظف يسجّل هلأ؟ دخول، خروج، أو رجعة من استراحة. الدوام الليلي بينحسب على يوم بدايته
function punchPlan(x, now, docs, c = hrCfg()) {
  const op = Object.values(docs).map(d => [d.day, d.t?.[x.id]]).filter(([, t]) => t?.i && !t.o && now >= t.i && now - t.i < 648e5).sort((a, b) => b[1].i - a[1].i)[0];
  if (op) return now - op[1].i < 12e4 ? { res: "dup", t: op[1].i } : { res: "out", day: op[0], f: { t: { o: now } }, t: now, work: now - op[1].i - (op[1].b || 0), early: Math.max(0, op[1].z - now) };
  const [a, z] = shiftFor(x, now, c), day = iso(new Date(a)), ex = docs[day]?.t?.[x.id];
  if (ex?.o) return Math.abs(now - ex.o) < 12e4 ? { res: "dup", t: ex.o } : now < ex.o ? { res: "bad", t: now } : { res: "back", day, f: { t: { o: deleteField(), b: (ex.b || 0) + now - ex.o } }, t: now };
  const late = Math.max(0, now - a); return { res: "in", day, f: { t: { i: now, a, z }, m: late > c.gr * 6e4 ? "l" : "p" }, t: now, late: late > c.gr * 6e4 ? late : 0 };
}
const lateOf = (t, g) => t?.i && t.a && t.i - t.a > g * 6e4 ? t.i - t.a : 0, earlyOf = (t, g) => t?.o && t.z && t.z - t.o > g * 6e4 ? t.z - t.o : 0;
const workOf = t => t?.i && t.o ? Math.max(0, t.o - t.i - (t.b || 0)) : 0;

const byGrp = (l, f) => { let g = null; return l.map(x => { const k = x.grp || "", h = k !== g && (g !== null || k) ? `<h3 class="ph">${esc(k || "بدون قسم")}</h3>` : ""; g = k; return h + f(x) }).join("") };
// أيام الإجازة بين تاريخين بدون العطلة الأسبوعية
function lvDays(a, b) { const l = []; for (let d = a, i = 0; d <= b && i < 400; d = addDays(d, 1), i++) if (!isOff(d)) l.push(d); return l }
// حق الموظف بالسنة: الرقم المكتوب بملفه، وإلا حسب سنين الخدمة من الإعدادات. أقل من سنة بالنسبة
function lvDue(x) {
  if (x.leave !== "" && x.leave != null) return +x.leave; const c = hrCfg(); if (!x.start) return c.l1;
  const a = dOf(x.start), b = dOf(today()), m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  return m < 12 ? Math.floor(c.l1 * Math.max(0, m) / 12) : m < 60 ? c.l1 : m < 120 ? c.l2 : c.l3;
}
const lvUsed = (l, sid) => l.filter(v => v.sid === sid && v.status === "ok" && v.type === "y" && v.yr === today().slice(0, 4)).reduce((s, v) => s + v.days, 0);
// بيشتغل مع كل دخول: الموارد بتشوف الطلبات الجديدة، والعامل بيشوف طلباته
function hrStart() {
  if (!me || !cfgReady || isGate()) return;
  if (hrCan("hr")) hrSub("new", FID, query(col("leaves"), where("status", "==", "new")), (l, ch) => { lvNew = l; ch.filter(c => c.type === "added" && c.doc.data().byUid !== me.uid).forEach(c => toast("🌴 طلب إجازة", c.doc.data().name + "، " + c.doc.data().days + " يوم", () => { hrSeg = "leave"; show("hr") })) });
  else if (hrSubs.new) { hrSubs.new.off(); delete hrSubs.new; lvNew = [] }
  if (!mineAsked) { mineAsked = true; const f = FID; getDocs(query(col("staff"), where("uid", "==", me.uid), limit(1))).then(s => { count(s); if (f !== FID || !me) return; const d = s.docs[0]; mySt = d && d.data().on !== false ? { id: d.id, ...d.data() } : null; if (mySt) subMine(); drawHr() }).catch(() => { mineAsked = false }) }
  drawHr();
}
function subMine() {
  hrSub("mine", FID, query(col("leaves"), where("uid", "==", me.uid)), (l, ch) => { lvMine = l; ch.forEach(c => { const v = c.doc.data(); if (c.type === "modified" && (v.status === "ok" || v.status === "no") && v.decUid !== me.uid) toast("🌴 إجازتك " + LVS[v.status], v.from + (v.decNote ? " · " + v.decNote : ""), () => { hrSeg = "my"; show("hr") }) }) });
}
const hrSegs = () => [hrCan("hr") && ["main", "📊 الرئيسية"], hrCan("hr") && ["att", "🗓 الدوام"], hrCan("hr") && ["staff", "👥 الموظفين"], hrCan("hr") && ["leave", "🌴 الإجازات"], mySt && ["my", gateOn() ? "🙋 دوامي" : "🌴 إجازاتي"]].filter(Boolean);
let hrForce = false;
// شخص ما إله ولا محادثة: التطبيق بيفتح على أول قسم إله، مرة وحدة بكل دخول
let landed = "";
function land() {
  if (!cfgReady || CL.length || openT || lvl() > 2 || landed === FID + me.uid || !$("chats").classList.contains("on")) return;
  const b = navTabs().find(x => !/^(chats|tasks|search)$/.test(x.dataset.v)); if (b) { landed = FID + me.uid; show(b.dataset.v) }
}
function drawHr() {
  if (!me) return; peekTry(); drawAtt(); drawToday(); drawBuy(); drawFl(); const segs = hrSegs(), only = segs.length === 1 && segs[0][0] === "my"; $("hrtab").hidden = !segs.length; land();
  const own = gateOn() ? "دوامي" : "إجازاتي"; $("hrlg").textContent = only ? own : "الموارد البشرية"; $("hrsm").textContent = only ? own : "الموظفين"; $("hrn").innerHTML = lvNew.length ? `<span class="dot">${lvNew.length}</span>` : "";
  const on = $("hr").classList.contains("on"); if (!segs.length) { ["stdlg", "lvdlg", "tmdlg"].forEach(i => $(i).classList.remove("on")); if (on) show("chats"); return } if (!on) return;
  if (!segs.some(s => s[0] === hrSeg)) hrSeg = segs[0][0];
  if (!hrCan("hr")) { ["priv", "pins", "year"].forEach(k => { hrSubs[k]?.off(); delete hrSubs[k]; delete hrOk[k] }); priv = {}; pins = {}; lvYear = [] }
  hrDay = hrDay || today(); if (hrSeg === "main") hrDay = today();
  const need = [], mo = hrDay.slice(0, 7), yr = today().slice(0, 4);
  if (hrCan("hr") && hrSeg !== "my") { need.push("staff"); hrSub("staff", FID, col("staff"), l => staff = l) }
  if (hrCan("hr") && (hrSeg === "main" || hrSeg === "staff")) { need.push("priv", "pins"); privSub(); tdSub(); absLoad(); hrSub("pins", FID, col("pins"), l => pins = Object.fromEntries(l.map(x => [x.id, x.pin]))) }
  if (hrSeg === "main" || hrSeg === "att") { need.push("att"); hrSub("att", FID + mo, query(col("attend"), where("mo", "==", mo)), l => att = Object.fromEntries(l.map(x => [x.id, x]))) }
  if (hrSeg === "leave") { need.push("year"); hrSub("year", FID + yr, query(col("leaves"), where("yr", "==", yr)), l => lvYear = l) }
  if (hrSeg === "my") { const m = today().slice(0, 7); need.push("myp"); hrSub("myp", FID + m, query(col("punch"), where("uid", "==", me.uid), where("mo", "==", m)), l => myP = l) }
  $("hrseg").innerHTML = segs.length > 1 ? segs.map(([k, l]) => `<button type="button" data-g="${k}" aria-pressed="${hrSeg === k}">${I(l)}${k === "leave" && lvNew.length ? ` <span class="dot">${lvNew.length}</span>` : ""}</button>`).join("") : "";
  // ما منعيد رسم الصفحة وحدا عم يكتب بقائمة اللصق
  if (["stlist", "pcode"].includes(document.activeElement?.id) && $("hr").contains(document.activeElement) && !hrForce) return; hrForce = false; const keep = $("stlist")?.value || "", opn = $("stpaste")?.open;
  const box = $("hrbody"); if (need.some(k => hrSubs[k]?.err)) { box.innerHTML = `<div class="empty">ما قدرت أفتح بيانات الموارد البشرية. ${lvl() >= 3 ? "تأكد إنك نشرت القواعد الجديدة (Rules) بـ Firebase، وبعدها جرّب مرة تانية." : "احكي مع المدير."}</div><button type="button" class="btn wide" data-retry="1">🔄 جرّب مرة تانية</button>`; return }
  if (need.some(k => !hrOk[k])) { box.innerHTML = `<div class="empty">⏳ جاري التحميل…</div>`; return }
  if (hrSeg !== "staff" && hrSeg !== "my" && !staff.length) { box.innerHTML = `<div class="empty">${hrCan("hr") ? "ابدأ بإضافة الموظفين، وبعدها بيطلع هون الدوام والإجازات والتنبيهات." : "ما في موظفين لسا. مسؤول الموارد البشرية بيضيفهم."}</div>${hrCan("hr") ? `<button type="button" class="btn wide" data-go="staff">${ic("people")} ضيف الموظفين</button>` : ""}`; return }
  box.innerHTML = { main: hrMain, att: () => attView === "day" ? hrDayHtml() : hrMonthHtml(), staff: hrStaffHtml, leave: hrLeaveHtml, my: hrMyHtml }[hrSeg]();
  if (keep && $("stlist")) $("stlist").value = keep; if (opn && $("stpaste")) $("stpaste").open = true;
}
const fmtD = ms => { const d = new Date(ms); return `${WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}` };
const kpi = l => `<div class="kp k${l.length}">${l.map(([n, t, c]) => `<div class="${c || ""}"><b>${n}</b>${t}</div>`).join("")}</div>`;
const moBar = () => { const [y, m] = hrDay.split("-"); return `<div class="pbar"><button type="button" class="small" data-mo="-1" aria-label="الشهر اللي قبله">▶</button><b>${MON[m - 1]} ${y}</b><button type="button" class="small" data-mo="1" ${hrDay.slice(0, 7) === today().slice(0, 7) ? "disabled" : ""} aria-label="الشهر اللي بعده">◀</button></div>` };
/* ---------- الرئيسية ---------- */
function hrMain() {
  const td = today(), l = working(td), m = att[td]?.m || {}, n = k => l.filter(x => m[x.id] === k).length, un = l.filter(x => !m[x.id]).length, unL = l.filter(x => !m[x.id] && shBegun(x, td)), ab = l.filter(x => isAbs(m[x.id])).length, off = isOff(td), al = [];
  const days = pastDays(), abs = l.map(x => [x, hrSum(days, x.id)]).filter(x => x[1].a >= 3).sort((a, b) => b[1].a - a[1].a), und = undec(days);
  const free = activeUsers().filter(u => !staff.some(x => x.uid === u.id)).length, gone = lvl() >= 3 ? staff.filter(x => x.on === false && x.uid && users[x.uid]?.active) : [];
  if (lvNew.length) al.push(["leave", "🌴", `${lvNew.length === 1 ? "طلب إجازة" : lvNew.length + " طلبات إجازة"} بانتظار الموافقة`, lvNew.map(v => v.name).join("، ")]); al.push(...fileAl());
  const c = hrCfg(), forgot = Object.values(days).flatMap(d => Object.entries(d.t || {}).filter(([, t]) => t.i && !t.o && Date.now() - t.i > 576e5).map(([id]) => [id, d.day])).filter(([id]) => stName(id)), lateNow = l.filter(x => lateOf(att[td]?.t?.[x.id], c.gr));
  // أيام مضت من هالشهر وفيها موظفين بدون حالة (من أول يوم انسجّل فيه دوام)
  const first = Object.keys(days).sort()[0], holes = []; if (first) for (let d = first; d < td; d = addDays(d, 1)) if (!isOff(d) && working(d).some(x => !att[d]?.m?.[x.id])) holes.push(d);
  if (holes.length) al.push(["hole:" + holes[0], "📅", holes.length === 1 ? "يوم دوامه ناقص" : `${holes.length} أيام دوامها ناقص`, holes.slice(0, 6).map(d => `${WD[dOf(d).getDay()]} ${+d.slice(8)}`).join("، ") + ". كمّلها حتى تطلع النسب صح"]);
  [td, addDays(td, -1)].forEach((d, i) => { const n = notesOf(att[d]); if (n.length) al.push(["hole:" + d, "📝", `${n.length === 1 ? "ملاحظة" : n.length + " ملاحظات"} من المشرف ${i ? "مبارح" : "اليوم"}`, n.map(x => (x.s ? stName(x.s) + ": " : "") + noteTxt(x)).join(" · ").slice(0, 160)]) });
  if (und.length) al.push(["hole:" + und[0][1], "❓", "غياب لسا ما تحدد مبرر أو لا", und.slice(0, 8).map(([n, d]) => `${n} (${+d.slice(8)}/${+d.slice(5, 7)})`).join("، ")]);
  if (forgot.length) al.push(["hole:" + forgot[0][1], "🚪", "نسيوا يسجّلوا خروج", forgot.map(([id, d]) => `${stName(id)} (${+d.slice(8)}/${+d.slice(5, 7)})`).join("، ")]);
  if (lateNow.length) al.push(["att", "⏰", "تأخروا اليوم", lateNow.map(x => `${x.name} (${dur(lateOf(att[td].t[x.id], c.gr))})`).join("، ")]);
  if (unL.length && !off) al.push(["att", "🗓", `ما انسجّل دوام ${un === l.length ? "اليوم لسا" : unL.length + " من الموظفين اليوم"}`, un === l.length ? "" : unL.map(x => x.name).join("، ")]);
  Object.values(days).forEach(D => working(D.day).forEach(x => { const c = clash(D, x.id); if (c) al.push(["hole:" + D.day, "⚠️", `${x.name}: تسجيلين مختلفين يوم ${+D.day.slice(8)}/${+D.day.slice(5, 7)}`, c]) }));
  if (abs.length) al.push(["mon", "❌", "غياب 3 أيام أو أكثر هالشهر", abs.map(([x, c]) => `${x.name} (${c.a}${c.u ? `، منها ${c.u} غير مبرر` : ""})`).join("، ")]);
  if (gone.length) al.push(["adm", "🔒", "تركوا العمل وحسابهم لسا شغّال", gone.map(x => x.name).join("، ") + ". وقّف الحساب من الإدارة"]);
  if (free) al.push(["staff", "👤", `${free === 1 ? "حساب واحد بالتطبيق مش مربوط" : free + " حسابات بالتطبيق مش مربوطين"} بملف موظف`, ""]);
  if (seeDept("hr")) { const c = tasks.filter(t => t.dept === "hr" && t.status !== "done" && !isLater(t)).length; if (c) al.push(["dep", "📌", `${c === 1 ? "مهمة مفتوحة" : c + " مهام مفتوحة"} بمحادثة ${chName("hr")}`, ""]) }
  const [ml] = monRows(), T = addC(ml.map(x => x.c)), here = n("p") + n("l"), mk = l.length - un;
  return `<p class="okl">${WD[dOf(td).getDay()]} ${dOf(td).getDate()} ${MON[dOf(td).getMonth()]}${off ? " · يوم عطلة" : ""}</p>
  ${kpi([[l.length, "موظف"], [here, "حاضر"], [ab, "غايب", ab ? "bad" : ""], [n("v"), "إجازة"]])}
  ${kpi([[pct(here, mk), "دوام اليوم"], [pct(T.P, expc(T)), "دوام الشهر"], [pct(T.E, expc(T)), "غياب مبرر"], [pct(T.U, expc(T)), "غير مبرر", T.U ? "bad" : ""]])}
  <div class="qb"><button type="button" class="btn" data-go="att">${ic("cal")} سجّل الدوام</button><button type="button" class="ghost" data-lv="1">🌴 إجازة</button><button type="button" class="ghost" data-add="1">+ موظف</button></div>
  <h3 class="ph">بدها انتباهك</h3>${alHtml(al) || `<p class="okl">✓ كل شي تمام، ما في شي بدو متابعة.</p>`}
  ${expc(T) ? grpTable(ml) : ""}`;
}
/* ---------- الدوام ---------- */
const attTog = () => `<div class="sg2" role="group" aria-label="يوم أو شهر"><button type="button" data-av="day" aria-pressed="${attView === "day"}">باليوم</button><button type="button" data-av="month" aria-pressed="${attView === "month"}">ملخص الشهر</button></div>`;
// جهازين سجّلوا شي مختلف لنفس الموظف: مين سجّل شو. فاضي = ما في خلاف ("غايب" و"غايب غير مبرر" مش خلاف)
function clash(D, id) {
  const v = Object.entries(mapOf(D?.r?.[id])).filter(([, k]) => typeof k === "string"), k = new Set(v.map(x => x[1])); if (k.has("e") || k.has("u")) k.delete("a");
  return k.size < 2 ? "" : v.map(([u, q]) => `${nameOf(u) || "حدا"} سجّله ${attNm(q)}`).join("، و");
}
const clashHtml = (x, D) => { const c = clash(D, x.id); return c ? `<small class="bad">⚠️ ${esc(c)}. اكبس الصح.</small>` : "" };
// كبسات الحضور. إذا غايب بيطلع تحتها: مبرر أو غير مبرر، وسبب المبرر
function attBtns(x, D, ks) {
  const k = D?.m?.[x.id], ab = isAbs(k), w = D?.n?.[x.id], id = esc(x.id);
  return `<div class="ats n${ks.length}" role="group" aria-label="دوام ${esc(x.name)}">${ks.map(q => `<button type="button" class="at ${q}" data-st="${id}" data-k="${q}" aria-pressed="${q === "a" ? ab : k === q}"><i>${ATT[q][0]}</i>${ATT[q][1]}</button>`).join("")}</div>` + (!ab ? "" :
    `<div class="abk${k === "a" ? " ask" : ""}" role="group" aria-label="غياب ${esc(x.name)}"><span>الغياب:</span>${Object.entries(ABS).map(([q, t]) => `<button type="button" class="at ${q}" data-ab="${id}" data-k="${q}" aria-pressed="${k === q}">${t}</button>`).join("")}</div>` +
    (k === "e" ? `<div class="why" role="group" aria-label="سبب غياب ${esc(x.name)}">${WHY.map(t => `<button type="button" data-why="${id}" data-w="${t}" aria-pressed="${w === t}">${t}</button>`).join("")}</div>` : ""));
}
// ملاحظات المشرف: على اليوم كله (s فاضي) أو على موظف. الصوت بمستند لحاله بنفس المجموعة (note_…)، فما بيقدر يقراه غير اللي إله علاقة بالحضور
const notesOf = (D, sid) => Object.entries(D?.nt || {}).map(([id, n]) => ({ id, ...n })).filter(n => sid === undefined || (n.s || "") === sid).sort((a, b) => a.at - b.at);
const noteTxt = n => n.x || "🎤 ملاحظة صوتية";
const notesHtml = (l, ro) => l.length ? `<div class="nts">${l.map(n => `<div class="nt"><div>${n.x ? `<p>${esc(n.x)}</p>` : ""}${n.f ? fileHtml({ fileId: n.f, vs: n.v || 1 }) : ""}<small>📝 ${esc(n.by)} ${hm(n.at)}</small></div>${!ro && (n.uid === me.uid || perm("hr")) ? `<button type="button" data-nx="${esc(n.id)}" aria-label="حذف الملاحظة">🗑</button>` : ""}</div>`).join("")}</div>` : "";
// الملاحظات العامة، ومعها ملاحظات أي موظف مش ظاهر بالقائمة
const dayNotes = (D, l) => { const n = notesOf(D).filter(x => !x.s || !l.some(e => e.id === x.s)).map(x => x.s ? { ...x, x: `${stName(x.s) || "موظف"}: ${x.x || ""}` } : x); return n.length ? `<h3 class="ph">📝 ملاحظات اليوم</h3>${notesHtml(n)}` : "" };
function noteDel(b, day) { const n = notesOf(att[day]).find(x => x.id === b.dataset.nx); if (n && twoTap(b, "حذف؟")) saveAtt(day, { nt: { [n.id]: deleteField() } }, { title: `${n.s ? stName(n.s) + " " : ""}${day}`, to: `حذف ملاحظة ${n.by}: ${noteTxt(n)}` }) }
// غيابات لسا ما تحدد إذا مبررة: [الاسم، اليوم]
const undec = days => Object.values(days).flatMap(D => Object.entries(D.m || {}).filter(([id, k]) => k === "a" && stName(id)).map(([id]) => [stName(id), D.day])).sort((a, b) => a[1].localeCompare(b[1]));
function hrDayHtml() {
  const all = working(hrDay), v = shUse() ? shPick("hr") : "*", l = all.filter(x => inSh(x, hrDay, v)), mix = shMix(l, hrDay), m = att[hrDay]?.m || {}, n = k => l.filter(x => m[x.id] === k).length, ab = l.filter(x => isAbs(m[x.id])).length, un = l.filter(x => !m[x.id]).length, d = dOf(hrDay), last = hrDay >= today(), g = hrCfg().gr;
  return attTog() + `<div class="pbar"><button type="button" class="small" data-day="-1" aria-label="اليوم اللي قبله">▶</button><b>${last ? "اليوم، " : ""}${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}${isOff(hrDay) ? " (عطلة)" : ""}</b><button type="button" class="small" data-day="1" ${last ? "disabled" : ""} aria-label="اليوم اللي بعده">◀</button></div>
  ${shUse() ? shPills(all, hrDay, v) : ""}
  ${kpi([[l.length, "موظف"], [n("p") + n("l"), "حاضر"], [ab, "غايب", ab ? "bad" : ""], [n("v"), "إجازة"]])}
  ${un && mix ? `<p class="okl">باقي ${un}. اختار الوردية من فوق حتى تسجّلهم مرة وحدة.</p>` : un ? `<div class="qb"><button type="button" class="btn" data-all="p">✅ ${un === l.length ? "الكل حاضر" : `الباقي حاضرين (${un})`}</button>${un < l.length ? `<button type="button" class="ghost" data-all="a">❌ الباقي غايبين (${un})</button>` : ""}</div>` : l.length ? `<p class="okl">✓ انسجّل دوام الكل${att[hrDay]?.by ? ` · آخر تعديل ${esc(att[hrDay].by)}` : ""}</p>` : ""}${v === "-" || (shs().length > 1 && !shUse()) ? shNone(l, hrDay) : ""}${dayNotes(att[hrDay], all)}` +
    byGrp(l, x => { const t = att[hrDay]?.t?.[x.id], L = lateOf(t, g), E = earlyOf(t, g); return `<div class="hrow"><div class="hn"><b>${esc(x.name)}</b>${x.job ? `<small>${esc(x.job)}</small>` : ""}${L || E ? `<small class="bad">${[L && "تأخر " + dur(L), E && "طلع بكير " + dur(E)].filter(Boolean).join(" · ")}</small>` : ""}${clashHtml(x, att[hrDay])}${shBtn(x, hrDay)}</div><button type="button" class="tmb" data-tm="${esc(x.id)}" aria-label="وقت دخول وخروج ${esc(x.name)}">${t?.i ? `🕗 <bdi>${hm(t.i)}</bdi> لـ <bdi>${t.o ? hm(t.o) : "…"}</bdi>${t.o ? ` (${dur(workOf(t))})` : ""}` : "+ وقت"}</button>${attBtns(x, att[hrDay], ["p", "l", "a", "v"])}${notesHtml(notesOf(att[hrDay], x.id))}</div>` });
}
// ملخص الشهر لموظف. النسب من أيام الشغل بس: أيام العطلة والأيام اللي ما انسجّلت ما بتدخل بالحساب
// الحرف الصغير = أيام، والكبير = أيام الشغل بس (للنسب)
const SUM0 = () => ({ p: 0, l: 0, a: 0, e: 0, u: 0, v: 0, lm: 0, w: 0, P: 0, A: 0, E: 0, U: 0, V: 0, L: 0 });
function hrSum(days, id) {
  const c = SUM0(), g = hrCfg().gr;
  Object.entries(days).forEach(([d, D]) => { const k = D.m?.[id]; if (!(k in ATT) && !(k in ABS)) return; if (isAbs(k)) { c.a++; if (k !== "a") c[k]++ } else c[k]++; const t = D.t?.[id]; if (k === "p" || k === "l") { c.lm += lateOf(t, g) + earlyOf(t, g); c.w += workOf(t) } if (!isOff(d)) { c[isAbs(k) ? "A" : k === "v" ? "V" : "P"]++; if (k === "l") c.L++; if (k in ABS) c[k.toUpperCase()]++ } });
  return c;
}
// نسبة الدوام = أيام الحضور من (الحضور + الغياب + الإجازة)
const pct = (n, d) => d ? Math.round(1000 * n / d) / 10 + "%" : "·", expc = c => c.P + c.A + c.V;
const addC = l => l.reduce((s, x) => { Object.keys(s).forEach(k => s[k] += x[k]); return s }, SUM0());
const pastDays = () => Object.fromEntries(Object.entries(att).filter(([d]) => d <= today()));
const monRows = () => { const days = pastDays(); return [sortSt(staff.map(x => ({ ...x, c: hrSum(days, x.id) })).filter(x => x.on !== false || x.c.p + x.c.l + x.c.a + x.c.v)), Object.values(days).filter(d => Object.keys(d.m || {}).length).length] };
const grpRows = l => { const g = {}; l.forEach(x => (g[x.grp || "بدون قسم"] ||= []).push(x.c)); return Object.entries(g).map(([k, c]) => [k, c.length, addC(c)]) };
const grpTable = l => { const g = grpRows(l); return g.length > 1 ? `<h3 class="ph">نسب الأقسام</h3><div class="tw"><table class="hrt"><thead><tr><th>القسم</th><th>موظفين</th><th>الدوام</th><th>غياب مبرر</th><th>غير مبرر</th><th>الإجازة</th></tr></thead><tbody>${g.map(([k, n, c]) => `<tr><td>${esc(k)}</td><td>${n}</td><td><b>${pct(c.P, expc(c))}</b></td><td>${pct(c.E, expc(c))}</td><td class="${c.U ? "bad" : ""}">${pct(c.U, expc(c))}</td><td>${pct(c.V, expc(c))}</td></tr>`).join("")}</tbody></table></div>` : "" };
// نسب كل وردية: كل يوم بينحسب على الوردية اللي كان فيها الموظف وقتها
function shTable() {
  if (!shUse()) return ""; const days = pastDays(), R = shs().map(s => { const D = {}; Object.values(days).forEach(d => Object.entries(d.m || {}).forEach(([id, k]) => { const x = staff.find(z => z.id === id); if (x && shOf(x, d.day) === s.id) ((D[id] ||= {})[d.day] = { ...d, m: { [id]: k } }) })); return [s.name, Object.keys(D).length, addC(Object.entries(D).map(([id, dd]) => hrSum(dd, id)))] }).filter(r => r[1]);
  return R.length ? `<h3 class="ph">نسب الورديات</h3><div class="tw"><table class="hrt"><thead><tr><th>الوردية</th><th>موظفين</th><th>الدوام</th><th>غياب مبرر</th><th>غير مبرر</th><th>الإجازة</th></tr></thead><tbody>${R.map(([k, n, c]) => `<tr><td>${esc(k)}</td><td>${n}</td><td><b>${pct(c.P, expc(c))}</b></td><td>${pct(c.E, expc(c))}</td><td class="${c.U ? "bad" : ""}">${pct(c.U, expc(c))}</td><td>${pct(c.V, expc(c))}</td></tr>`).join("")}</tbody></table></div>` : "";
}
function hrMonthHtml() {
  const [l, nd] = monRows(), T = addC(l.map(x => x.c)), q = T.a - T.e - T.u;
  return attTog() + moBar() + kpi([[pct(T.P, expc(T)), "نسبة الدوام"], [pct(T.A, expc(T)), "نسبة الغياب", T.A ? "bad" : ""], [pct(T.E, expc(T)), "غياب مبرر"], [pct(T.U, expc(T)), "غير مبرر", T.U ? "bad" : ""]]) + kpi([[pct(T.V, expc(T)), "نسبة الإجازات"], [pct(T.P - T.L, T.P), "حضروا عالوقت"]]) + shTable() + grpTable(l) + `
  <h3 class="ph">نسبة كل موظف</h3><div class="tw"><table class="hrt"><thead><tr><th>الموظف</th><th>الدوام</th><th>الغياب</th><th>مبرر</th><th>غير مبرر</th><th>إجازة</th><th>تأخر</th></tr></thead><tbody>${l.map(x => `<tr><td>${esc(x.name)}${x.on === false ? " (ترك)" : ""}</td><td><b>${pct(x.c.P, expc(x.c))}</b></td><td class="${x.c.A ? "bad" : ""}">${pct(x.c.A, expc(x.c))}</td><td>${x.c.e || "·"}</td><td class="${x.c.u ? "bad" : ""}">${x.c.u || "·"}</td><td>${x.c.v || "·"}</td><td>${x.c.l || "·"}</td></tr>`).join("")}</tbody></table></div>
  <button type="button" class="ghost" data-xl="1">${ic("sheet")} ملف إكسل</button>
  <p class="okl">${nd} يوم مسجّل. النسبة من أيام الشغل بس، والأيام اللي ما انسجّل فيها دوام ما بتنحسب. المتأخر بينحسب حاضر، والغياب المبرر بينحسب غياب بس إله نسبته لحاله.${q ? ` في ${q} غياب لسا ما تحدد إذا مبرر.` : ""}</p>`;
}
/* ---------- الموظفين ---------- */
function hrStaffHtml() {
  if (stV !== "names" && staff.length) return stTog() + { docs: hrDocsHtml, items: hrItemsHtml, abs: hrAbsHtml }[stV]();
  const on = sortSt(staff.filter(x => x.on !== false)), off = sortSt(staff.filter(x => x.on === false)), free = activeUsers().filter(u => !staff.some(x => x.uid === u.id));
  const card = x => { const v = priv[x.id] || {}, p = tel(v.phone); return `<div class="hrow ${x.on === false ? "off" : ""}"><div class="hn"><b>${esc(x.name)}</b><small>${[esc(x.job), x.start ? "من " + dd(x.start) : "", v.end ? "عقده لـ " + dd(v.end) : "", x.uid ? "📱 عنده حساب" : "", x.on === false ? "ترك العمل" + (x.left ? " " + dd(x.left) : "") : ""].filter(Boolean).join(" · ")}</small>${v.note ? `<small>📝 ${esc(v.note)}</small>` : ""}${flags(x)}</div><div class="acts">${p ? `<a class="call" href="tel:${esc(p)}">📞 اتصال</a>` : ""}<button type="button" data-fl="${esc(x.id)}">📁 ملفه</button><button type="button" data-ed="${esc(x.id)}" aria-label="تعديل ${esc(x.name)}">✏️ تعديل</button></div></div>` };
  // اللي بدو انتباه من ملفه: وثيقة، غياب، عهدة ما رجعت
  const flags = x => { const g = gvOut(x), a = x.on === false ? {} : abI(x); return (x.on === false ? "" : docsOf(x).filter(d => docSt(d) !== "ok").map(d => `<small class="bad">📄 ${esc(d.t)}: ${esc(docTxt(d))}</small>`).join("")) + (a.need || a.over ? `<small class="bad">⚠️ ${absS(a)}</small>` : "") + (g.length ? `<small class="${x.on === false ? "bad" : ""}">🧰 معه ${esc(g.map(gvTxt).join("، "))}</small>` : "") };
  // شاشة الباب بدها رقم سري لكل واحد
  const door = gateOn(), noPin = door ? on.filter(x => !pins[x.id]).length : 0;
  return `${staff.length ? stTog() : ""}<button type="button" class="btn wide" data-add="1">+ موظف جديد</button>
  ${free.length ? `<button type="button" class="ghost" data-imp="1">${ic("user")} ضيف اللي عندهم حساب بالتطبيق (${free.length})</button>` : ""}
  <details id="stpaste" ${on.length ? "" : "open"}><summary>${ic("task")} إضافة كتير موظفين مرة وحدة</summary><p>كل موظف بسطر: الاسم، الوظيفة، القسم، الموبايل، تاريخ البدء، الوردية (1 أو 2). فيك تنسخهم من إكسل وتلصقهم هون.</p><textarea id="stlist" rows="5" aria-label="قائمة الموظفين" placeholder="أحمد، عامل قص، القص، 0999000000، 2024-03-01"></textarea><button type="button" class="ghost" data-paste="1">أضف القائمة</button></details>
  ${on.length && door ? `<button type="button" class="ghost" data-pins="1">🔢 ملف الأرقام السرية (إكسل)</button>` : ""}${noPin ? `<button type="button" class="ghost" data-mkpin="1">🔢 اعمل رقم سري لـ ${noPin} ما عندهم</button>` : ""}
  ${byGrp(on, card) || `<div class="empty">ما في موظفين لسا.</div>`}
  ${off.length ? `<button type="button" class="ghost" data-left="1">${hrLeft ? "إخفاء" : "عرض"} اللي تركوا العمل (${off.length})</button>${hrLeft ? off.map(card).join("") : ""}` : ""}`;
}
/* ---------- الإجازات ---------- */
const dd = s => `<bdi class="nb">${esc(s)}</bdi>`;
const lvSpan = v => v.from === v.to ? v.from : `من ${v.from} لـ ${v.to}`;
const lvCard = (v, acts) => `<div class="hrow lv ${esc(v.status)}"><div class="hn"><b>${esc(v.name)}</b><small>${esc(LV[v.type] || v.type)} · ${v.days} يوم · ${v.from === v.to ? dd(v.from) : `من ${dd(v.from)} لـ ${dd(v.to)}`}</small>${v.note ? `<small>📝 ${esc(v.note)}</small>` : ""}<small>${LVS[v.status] || ""}${v.decBy ? ` · ${esc(v.decBy)}` : ""}${v.decNote ? ` · ${esc(v.decNote)}` : ""}</small></div>${acts ? `<div class="acts">${acts}</div>` : ""}</div>`;
// ما حدا بيوافق على إجازته لنفسه، إلا المدير
const lvMay = v => lvl() >= 3 || v.uid !== me.uid;
function hrLeaveHtml() {
  const td = today(), rest = lvYear.filter(v => v.status !== "new").sort((a, b) => b.from.localeCompare(a.from)), act = rest.filter(v => v.status === "ok" && v.to >= td).sort((a, b) => a.from.localeCompare(b.from)), old = rest.filter(v => !act.includes(v)).slice(0, 40), l = sortSt(staff.filter(x => x.on !== false));
  return `<button type="button" class="btn wide" data-lv="1">+ إجازة جديدة</button>
  ${lvNew.length ? `<h3 class="ph">بانتظار الموافقة</h3>` + [...lvNew].sort((a, b) => a.from.localeCompare(b.from)).map(v => { const x = staff.find(s => s.id === v.sid), left = x ? lvDue(x) - lvUsed(lvYear, v.sid) : null; return lvCard({ ...v, note: [v.note, v.type === "y" && left !== null ? `رصيده الباقي ${left} يوم` : ""].filter(Boolean).join(" · ") }, lvMay(v) ? `<button type="button" class="go" data-ok="${esc(v.id)}">✅ موافق</button><button type="button" data-no="${esc(v.id)}">❌ رفض</button>` : `<small>بدها موافقة المدير</small>`) }).join("") : ""}
  <h3 class="ph">إجازات حالية وجاية</h3>${act.map(v => lvCard(v, lvMay(v) ? `<button type="button" data-cx="${esc(v.id)}">إلغاء الإجازة</button>` : "")).join("") || `<p class="okl">ما في إجازات حالية أو جاية.</p>`}
  <h3 class="ph">رصيد الإجازة السنوية ${td.slice(0, 4)}</h3><div class="tw"><table class="hrt"><thead><tr><th>الموظف</th><th>حقه</th><th>أخد</th><th>الباقي</th></tr></thead><tbody>${l.map(x => { const d = lvDue(x), u = lvUsed(lvYear, x.id); return `<tr><td>${esc(x.name)}</td><td>${d}</td><td>${u || "·"}</td><td class="${d - u < 0 ? "bad" : ""}">${d - u}</td></tr>` }).join("")}</tbody></table></div>
  ${old.length ? `<h3 class="ph">السابقة</h3>${old.map(v => lvCard(v)).join("")}` : ""}`;
}
function hrMyHtml() {
  const d = lvDue(mySt), u = lvUsed(lvMine, mySt.id), l = [...myP].filter(p => p.done && p.t).sort((a, b) => b.t - a.t), wait = myP.find(p => !p.done), last = l.find(p => p.res !== "bad" && p.res !== "dup"), inn = last && last.res !== "out" && Date.now() - last.t < 648e5;
  const P = { in: "✅ دخول", back: "↩️ رجعة", out: "🚪 خروج", dup: "مكرر", bad: "ما انقبل" };
  return (hrCfg().ph && gateOn() ? `<div class="pcard"><h3>${inn ? `🟢 إنت بالدوام من ${hm(last.t)}` : "🕗 تسجيل الدوام"}</h3>${wait ? `<p>⏳ وصل طلبك، بانتظار شاشة الباب تأكده…</p>` : `<label>اكتب الرقم الظاهر هلأ على شاشة الباب<input id="pcode" inputmode="numeric" maxlength="4" autocomplete="off" dir="ltr" placeholder="••••"></label><div class="msg-err" id="pcerr">${esc(pcErr)}</div><button type="button" class="btn wide" data-punch="1">${inn ? "🚪 تسجيل خروج" : "✅ تسجيل دخول"}</button>`}</div>` : "") +
    (l.length ? `<details class="pl"><summary>تسجيلاتك هالشهر (${l.length})</summary>${l.slice(0, 70).map(p => `<div>${P[p.res] || ""} <bdi>${hm(p.t)}</bdi> · ${fmtD(p.t)}${p.late ? ` · <span class="bad">تأخير ${dur(p.late)}</span>` : ""}</div>`).join("")}</details>` : "") + `<h3 class="ph">🌴 إجازاتي</h3>` + kpi([[d, "حقك بالسنة"], [u, "أخدت"], [d - u, "الباقي", d - u < 0 ? "bad" : ""]]) + `<button type="button" class="btn wide" data-lv="1">🌴 اطلب إجازة</button>` + ([...lvMine].sort((a, b) => b.at - a.at).map(v => lvCard(v, v.status === "new" ? `<button type="button" data-wd="${esc(v.id)}">إلغاء الطلب</button>` : "")).join("") || `<div class="empty">ما في طلبات لسا. الطلب بيروح لمسؤول الموارد البشرية، وجوابه بيطلعلك هون.</div>`);
}
function lvDlg() {
  const my = hrSeg === "my"; $("lvform").reset(); $("lverr").textContent = ""; $("lvinfo").textContent = ""; $("lvwl").hidden = my; $("lvh").textContent = my ? "🌴 طلب إجازة" : "🌴 إجازة جديدة"; $("lvsave").textContent = my ? "ابعت الطلب" : "حفظ الإجازة";
  $("lvw").innerHTML = my ? "" : `<option value="">اختار الموظف…</option>` + sortSt(staff.filter(x => x.on !== false)).map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
  $("lvt").innerHTML = Object.entries(LV).map(([k, v]) => `<option value="${k}">${v}</option>`).join(""); $("lvf").value = $("lvto").value = today(); $("lvdlg").classList.add("on"); lvInfo();
}
function lvInfo() { const a = $("lvf").value, b = $("lvto").value; $("lvinfo").textContent = a && b && b >= a ? `${lvDays(a, b).length} يوم، بدون أيام العطلة` : "" }
$("lvf").onchange = () => { if ($("lvto").value < $("lvf").value) $("lvto").value = $("lvf").value; lvInfo() }; $("lvto").onchange = lvInfo;
$("lvcancel").onclick = () => $("lvdlg").classList.remove("on");
$("lvform").onsubmit = e => {
  e.preventDefault(); const my = hrSeg === "my", x = my ? mySt : staff.find(s => s.id === $("lvw").value), from = $("lvf").value, to = $("lvto").value, err = t => $("lverr").textContent = t;
  if (!x) return err("اختار الموظف."); if (!from || !to || to < from) return err("تأكد من التواريخ."); const days = lvDays(from, to);
  if (!days.length) return err("هالأيام كلها عطلة."); if (dayDiff(from, to) > 130) return err("أطول إجازة 130 يوم. قسّمها على اتنين.");
  if ((my ? lvMine : [...lvYear, ...lvNew]).some(v => v.sid === x.id && (v.status === "ok" || v.status === "new") && v.from <= to && v.to >= from)) return err("في إجازة تانية بنفس الأيام.");
  // الموارد بتسجّل الإجازة مباشرة. العامل، أو مسؤول الموارد لنفسه، بدو موافقة
  const direct = !my && lvMay({ uid: x.uid || "" }), id = uid(), w = writeBatch(fs), v = { sid: x.id, name: x.name, uid: x.uid || "", type: $("lvt").value, from, to, days: days.length, yr: from.slice(0, 4), note: $("lvn").value.trim(), status: direct ? "ok" : "new", by: me.name, byUid: me.uid, at: Date.now(), ...(direct ? { decBy: me.name, decUid: me.uid, decAt: Date.now(), decNote: "" } : {}) };
  w.set(dc("leaves", id), v); const lg = logOp(w, direct ? "leave_ok" : "leave_new", { title: x.name, to: `${LV[v.type]}، ${days.length} يوم، ${lvSpan(v)}` });
  $("lvdlg").classList.remove("on"); lvCommit(w, direct ? days : [], x.id, "v", lg); if (!direct) toast("🌴 انبعت الطلب", "الجواب بيطلع هون لما يردوا عليه");
};
// الإجازة الموافق عليها بتنكتب لحالها بالدوام
function lvCommit(w, days, sid, val, lg) {
  let n = 0; const run = b => b.commit().catch(er => fail("ما انحفظت الإجازة", er));
  days.forEach(d => { if (n === 40) { run(w); w = writeBatch(fs); n = 0 } n++; w.set(dc("attend", d), { day: d, mo: d.slice(0, 7), m: { [sid]: val }, by: me.name, uid: me.uid, at: Date.now(), lg }, { merge: true }); absPatch(d, { [sid]: val }) }); run(w);
}
function lvDecide(v, st, note) {
  const w = writeBatch(fs); w.update(dc("leaves", v.id), { status: st, decBy: me.name, decUid: me.uid, decAt: Date.now(), decNote: note || "" });
  const lg = logOp(w, st === "ok" ? "leave_ok" : st === "no" ? "leave_no" : "leave_x", { title: v.name, to: `${LV[v.type]}، ${v.days} يوم، ${lvSpan(v)}. كانت ${(LVS[v.status] || "").replace(/^\S+ /, "")}` });
  if (st === "ok") return lvCommit(w, lvDays(v.from, v.to), v.sid, "v", lg);
  // إلغاء إجازة: منشيلها من الأيام الجاية بس، واللي مضى بيضل متل ما انسجّل
  lvCommit(w, v.status === "ok" ? lvDays(v.from, v.to).filter(d => d > today()) : [], v.sid, deleteField(), lg);
}
/* ---------- وقت الدخول والخروج باليد ---------- */
function tmDlg(id) { const x = staff.find(s => s.id === id), t = att[hrDay]?.t?.[id]; if (!x) return; tmId = id; $("tmform").reset(); $("tmerr").textContent = ""; $("tmh").textContent = "🕗 " + x.name; $("tmd").textContent = `${WD[dOf(hrDay).getDay()]} ${hrDay}`; $("tmi").value = t?.i ? hm(t.i) : ""; $("tmo").value = t?.o ? hm(t.o) : ""; $("tmdlg").classList.add("on") }
$("tmcancel").onclick = () => $("tmdlg").classList.remove("on");
$("tmform").onsubmit = e => {
  e.preventDefault(); const x = staff.find(s => s.id === tmId), i = $("tmi").value, o = $("tmo").value; if (!x) return; if (!i && o) return $("tmerr").textContent = "اكتب وقت الدخول كمان.";
  const old = att[hrDay]?.t?.[x.id], w = writeBatch(fs), c = hrCfg(); let v;
  if (!i) v = { t: { [x.id]: deleteField() } };
  else {
    // نفس يوم الدوام: منختار التوقيت الأقرب لبداية دوامه، والخروج قبل الدخول يعني تاني يوم
    const own = c.sh.filter(s => s.id === x.sh), at = (n, h) => { const [H, M] = h.split(":").map(Number), d = dOf(hrDay); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, H, M).getTime() };
    const cand = (own.length ? own : c.sh).flatMap(s => { const [a, z] = shSpan(s, hrDay); return [-1, 0, 1].map(n => [at(n, i), a, z]) }).sort((p, q) => Math.abs(p[0] - p[1]) - Math.abs(q[0] - q[1]))[0], [I, a, z] = cand; let O = 0; if (o) { O = at(-1, o); while (O <= I) O += 864e5 }
    if (O - I > 648e5) return $("tmerr").textContent = "الدوام طلع أطول من 18 ساعة. تأكد من الوقت."; const late = I - a > c.gr * 6e4;
    v = { t: { [x.id]: { i: I, a, z, ...(O ? { o: O } : { o: deleteField() }), b: old?.b || 0 } }, m: { [x.id]: late ? "l" : "p" } };
  }
  const lg = uid(), so = shOf(x, hrDay); if (v.m) { v.r = { [x.id]: rMe(hrDay, x.id, v.m[x.id]) }; if (so) v.s = { [x.id]: so } }
  w.set(dc("attend", hrDay), { day: hrDay, mo: hrDay.slice(0, 7), ...v, by: me.name, uid: me.uid, at: Date.now(), lg }, { merge: true });
  logOp(w, "staff_time", { id: lg, title: `${x.name} ${hrDay}`, to: `${old?.i ? hm(old.i) + "-" + (old.o ? hm(old.o) : "…") + " صار " : ""}${i ? i + "-" + (o || "…") : "بدون وقت"}` }); $("tmdlg").classList.remove("on"); w.commit().catch(er => fail("ما انحفظ الوقت", er)); if (v.m) absPatch(hrDay, v.m);
};
/* ---------- الكبسات ---------- */
// كل كبسة دوام بتنحفظ لحالها، وبتشتغل بدون نت
// وكل كبسة بتنكتب بالسجل: مين، وشو كان قبل، وشو صار
function saveAtt(day, v, log) { const w = writeBatch(fs), lg = log ? logOp(w, log.why || !v.m ? "att_edit" : "att", log) : ""; w.set(dc("attend", day), { day, mo: day.slice(0, 7), ...v, by: me.name, uid: me.uid, at: Date.now(), ...(lg ? { lg } : {}) }, { merge: true }); w.commit().catch(e => fail("ما انحفظ الدوام", e)); if (v.m) absPatch(day, v.m) }
// رأيي أنا بحالة الموظف، بدل كل اللي كنت شايفه وقت الكبسة. إذا في تسجيل ما وصلني لسا، بيضل حد تسجيلي وبيبين الخلاف
const rMe = (day, id, k) => ({ ...Object.fromEntries(Object.keys(mapOf(dayDoc(day)?.r?.[id])).filter(u => u !== me.uid).map(u => [u, deleteField()])), [me.uid]: k });
// تعديل تسجيل يوم مضى بدو سبب. السبب بينحفظ ربع ساعة لنفس اليوم، حتى ما ينسأل مع كل موظف
const isPast = (day, sh) => day < today() && !(day === addDays(today(), -1) && shNight(sh)); let pWhy = null;
async function askPast(day) { if (pWhy?.d === day && Date.now() - pWhy.t < 9e5) return pWhy.w; const w = await askTxt("✏️ ليش عم تعدّل يوم مضى؟", `${WD[dOf(day).getDay()]} ${+day.slice(8)}/${+day.slice(5, 7)}. السبب بينكتب بالسجل.`, { l: ["انسجّل غلط", "وصلني خبر متأخر", "جاب عذر"], ok: "عدّل" }); if (w) pWhy = { d: day, t: Date.now(), w }; return w }
// كبسة على موظف واحد
async function attTap(d, day) {
  const id = d.st || d.ab || d.why, D = att[day], k = D?.m?.[id], w = D?.n?.[id]; if (d.why) return saveAtt(day, { n: { [id]: w === d.w ? deleteField() : d.w } });
  const cf = clash(D, id), nk = !cf && d.st && (d.k === "a" ? isAbs(k) : k === d.k) ? "" : d.k, x = staff.find(z => z.id === id); if (!x || (nk === k && !cf)) return;
  const sh = shOf(x, day), why = k && isPast(day, sh) ? await askPast(day) : ""; if (why === null) return;
  saveAtt(day, { m: { [id]: nk || deleteField() }, r: { [id]: nk ? rMe(day, id, nk) : deleteField() }, ...(nk && sh ? { s: { [id]: sh } } : {}), ...(w && nk !== "e" ? { n: { [id]: deleteField() } } : {}) }, { title: `${x.name} ${day}`, to: `${attNm(k)} صار ${attNm(nk)}${cf ? `. كان في خلاف: ${cf}` : ""}`, ...(why ? { why } : {}) });
}
// الكل دفعة وحدة، بدون ما نغيّر اللي انسجّل
const attAll = (l0, day, k) => { const m = att[day]?.m || {}, l = l0.filter(x => !m[x.id]), O = f => Object.fromEntries(l.map(f).filter(Boolean)); if (l.length) saveAtt(day, { m: O(x => [x.id, k]), r: O(x => [x.id, rMe(day, x.id, k)]), s: O(x => { const s = shOf(x, day); return s && [x.id, s] }) }, { title: day, to: `${attNm(k)} مرة وحدة (${l.length}${shUse() ? "، " + [...new Set(l.map(x => shName(shOf(x, day))))].join(" و") : ""}): ${l.map(x => x.name).join("، ")}` }) };
/* ---------- تاب الحضور ---------- */
// للمشرف اللي عنده "يسجّل الحضور" بس: قائمة أسماء، اليوم ومبارح. ما بيشوف الموارد البشرية، وما بيوصله منها غير الاسم والوظيفة والقسم
const isSup = () => perm("att") && !perm("hr") && !isGate();
let supBack = null, supGrp = null, noteFor = "", dayNow = today();
function drawAtt() {
  const s = isSup(), pr = canProd() && lvl() < 3, on = $("att").classList.contains("on"), box = $("attbody"), dot = `<span class="dot">!</span>`; $("atttab").hidden = !s && !pr; $("attlb").textContent = s ? "الحضور" : "الإنتاج"; $("attic").innerHTML = I(s ? "🗓" : "⚖️");
  if (!s && !perm("hr")) ["staff", "att"].forEach(k => { hrSubs[k]?.off(); delete hrSubs[k]; delete hrOk[k] }); if (!s && !pr) { $("attn").innerHTML = ""; if (on) show("chats"); return }
  // ورقة الإنتاج: نقطة حمرا إذا ورقة مبارح لسا ناقصة
  if (pr) subPday(); else if (hrSubs.pday && lvl() < 3) { hrSubs.pday.off(); delete hrSubs.pday; delete hrOk.pday; pday = {} } const pm = pr && hrOk.pday && (pMiss(addDays(today(), -1)).length > 0 || (!isOff(today()) && pmMiss(today()).length > 0));
  const tog = s && pr ? `<div class="gch two" role="group" aria-label="شو بدك تعبّي"><button type="button" data-av="" aria-pressed="${attV !== "prod"}">${ic("cal")} الحضور</button><button type="button" data-av="prod" aria-pressed="${attV === "prod"}">${ic("scale")} الإنتاج${pm ? " " + dot : ""}</button></div>` : "", paper = () => { $("nform").hidden = true; box.innerHTML = tog + prodHtml(false) };
  if (!s) { $("attn").innerHTML = pm ? dot : ""; if (on) paper(); return }
  const td = today(), y = addDays(td, -1), gk = "attg_" + FID + "_" + me.uid, un = l => l.filter(x => { const k = att[td]?.m?.[x.id]; return !k || k === "a" }).length;
  hrSub("staff", FID, col("staff"), l => staff = l); hrSub("att", FID + td + "s", query(col("attend"), where("day", "in", [y, td])), l => att = Object.fromEntries(l.map(x => [x.id, x])));
  const G = x => x.grp || "بدون قسم", ready = hrOk.staff && hrOk.att, sv = ready && shUse() ? shPick("sup") : "*", bk = supBack ?? (shNight(sv) ? 1 : 0), day = bk ? y : td, all = working(day), gs = [...new Set(all.map(G))]; if (supGrp === null) supGrp = ls.get(gk, ""); const g = gs.length > 1 && gs.includes(supGrp) ? supGrp : "", inG = l => l.filter(x => !g || G(x) === g), pick = l => inG(l).filter(x => inSh(x, day, sv));
  // نقطة حمرا لحد ما يخلص تسجيل اليوم
  $("attn").innerHTML = pm || (ready && !isOff(td) && un(inG(working(td)).filter(x => inSh(x, td, sv) && shBegun(x, td)))) ? dot : ""; if (!on) return; if (tog && attV === "prod") return paper();
  if (hrSubs.staff?.err || hrSubs.att?.err) { $("nform").hidden = true; box.innerHTML = tog + `<div class="empty">ما قدرت أفتح قائمة الحضور. احكي مع المدير.</div><button type="button" class="btn wide" data-retry="1">🔄 جرّب مرة تانية</button>`; return }
  $("nform").hidden = !ready || !staff.length; if (!ready) { box.innerHTML = tog + `<div class="empty">⏳ جاري التحميل…</div>`; return }
  if (!staff.length) { box.innerHTML = tog + `<div class="empty">ما في أسماء لسا. الإدارة بتضيف الموظفين، وبيطلعوا هون لحالهم.</div>`; return }
  const l = pick(all), D = att[day], m = D?.m || {}, n = l.filter(x => !m[x.id]).length, ab = l.filter(x => isAbs(m[x.id])).length, ask = l.filter(x => m[x.id] === "a"), here = l.filter(x => m[x.id] === "p" || m[x.id] === "l").length, lbl = d => `${WD[dOf(d).getDay()]} ${+d.slice(8)}/${+d.slice(5, 7)}`;
  box.dataset.day = day; const nf = all.find(x => x.id === noteFor); if (!nf) noteFor = ""; $("nwho").hidden = !nf; $("nwho").textContent = nf ? `عن ${nf.name} ✕` : ""; $("ntxt").placeholder = nf ? "اكتب أو سجّل صوت…" : bk ? "ملاحظة على يوم مبارح…" : "ملاحظة على اليوم…";
  box.innerHTML = tog + `<div class="sg2" role="group" aria-label="اليوم"><button type="button" data-back="0" aria-pressed="${!bk}">اليوم، ${lbl(td)}</button><button type="button" data-back="1" aria-pressed="${!!bk}">مبارح، ${lbl(y)}</button></div>
  ${shUse() ? shPills(inG(all), day, sv) : ""}
  ${gs.length > 1 ? `<div class="gch" role="group" aria-label="القسم">${["", ...gs].map(k => `<button type="button" data-grp="${esc(k)}" aria-pressed="${g === k}">${esc(k || "الكل")}</button>`).join("")}</div>` : ""}
  ${kpi([[l.length, "موظف"], [here, "حاضر"], [ab, "غايب", ab ? "bad" : ""], [n, "باقي"]])}
  <div id="svw">${attSave()}</div>${bk ? `<p class="okl askl">${shNight(sv) ? `${ic("moon")} ${esc(shName(sv))} بلّشت مبارح، فالتسجيل على يوم مبارح.` : "⚠️ عم تسجّل على يوم مبارح."}</p>` : ""}${isOff(day) ? `<p class="okl">يوم عطلة. سجّل بس إذا كان في شغل.</p>` : ""}${n && shMix(l, day) ? `<p class="okl">باقي ${n}. اختار الوردية من فوق حتى تسجّلهم مرة وحدة.</p>` : n ? `<button type="button" class="btn wide" data-all="p">✅ ${n === l.length ? "الكل حاضر" : `الباقي حاضرين (${n})`}</button>${n === l.length ? `<p class="okl">اكبسها أول شي، وبعدين غيّر بس اللي ما إجا.</p>` : ""}` : ask.length ? `<p class="okl askl">باقي تحدد إذا الغياب مبرر: ${ask.map(x => esc(x.name)).join("، ")}</p>` : l.length ? `<p class="okl">✅ خلص التسجيل</p>${tog && !pDone(day) ? `<button type="button" class="ghost" data-av="prod">${ic("scale")} كمّل على ورقة الإنتاج</button>` : ""}` : `<p class="okl">ما في حدا بهالوردية.</p>`}${sv === "-" || !shUse() ? shNone(l, day) : ""}${dayNotes(D, all)}` +
    byGrp(l, x => `<div class="hrow"><div class="hn"><b>${esc(x.name)}</b>${m[x.id] === "v" ? `<small>🌴 إجازة موافق عليها</small>` : ""}${clashHtml(x, D)}<div class="nl">${x.job ? `<small>${esc(x.job)}</small>` : ""}<button type="button" class="ntb" data-nf="${esc(x.id)}" aria-label="ملاحظة على ${esc(x.name)}">📝 ملاحظة</button>${shBtn(x, day)}</div></div>${attBtns(x, D, ["p", "l", "a"])}${notesHtml(notesOf(D, x.id))}</div>`);
}
// هل وصل التسجيل للسيرفر؟ أهم سؤال عند المشرف قبل ما يسكّر التلفون
// منغيّر سطر الحفظ لحاله بدون ما نعيد رسم القائمة، حتى ما يضيع "حذف؟" أو صوت عم يشتغل
const attLine = () => { const e = $("svw"); if (e && me) e.innerHTML = attSave() };
function attSave() {
  const w = ops.filter(o => o.a && o.s === "w" && Date.now() - o.at > 1200).length, b = ops.filter(o => o.a && o.s === "b").length;
  return b ? `<button type="button" class="svl bad" data-sync="1">🔴 ${b} تسجيل ما انحفظ. اكبس هون</button>` : w ? `<p class="svl wait">⏳ محفوظ عالتلفون، وبيوصل لحاله لما يرجع النت (${w})</p>` : attOk ? `<p class="svl ok">✓ وصل التسجيل للسيرفر <bdi>${hm(attOk)}</bdi></p>` : "";
}
$("nwho").onclick = () => { noteFor = ""; drawAtt() };
$("nform").onsubmit = async e => {
  e.preventDefault(); const t = $("ntxt").value.trim().slice(0, 1000), day = $("attbody").dataset.day, s = noteFor; if (!day || (!t && !pend.n && rec?.w !== "n")) return;
  const a = await prep($("nform"), "n", "ما انضافت الملاحظة"); if (a === null || (!t && !a)) return; $("ntxt").value = ""; drSave("ntxt"); noteFor = "";
  const id = uid(), w = writeBatch(fs), by = { by: me.name, uid: me.uid, at: Date.now() }, n = { s, x: t, ...by };
  if (a) { n.f = "note_" + id; n.v = a.secs; fileCache[n.f] = a.data; w.set(dc("attend", n.f), { day: n.f, mo: n.f.slice(0, 7), data: a.data, ...by }) }
  w.set(dc("attend", day), { day, mo: day.slice(0, 7), nt: { [id]: n }, ...by }, { merge: true }); drawAtt(); toast("📝 انضافت الملاحظة", s ? "على " + stName(s) : "على " + (day === today() ? "اليوم" : "مبارح"));
  w.commit().catch(er => { fail("ما انحفظت الملاحظة", er); if (!$("ntxt").value) $("ntxt").value = t });
};
$("attbody").onclick = e => {
  const b = e.target.closest("button"), d = b?.dataset, day = $("attbody").dataset.day; if (!b) return;
  if ("av" in d) { attV = d.av; drawAtt(); $("attsc").scrollTop = 0; return } if (prodTap(d)) return;
  if (d.retry) { ["staff", "att"].forEach(k => { hrSubs[k]?.off(); delete hrSubs[k] }); return drawAtt() }
  if (d.sync) return syncOpen(); const gg = $("attbody").querySelector("[data-grp][aria-pressed=true]")?.dataset.grp, lg = working(day).filter(x => !gg || (x.grp || "بدون قسم") === gg), sv = shUse() ? shPick("sup") : "*";
  if (shTap(d, day, "sup", lg, drawAtt)) return;
  if (d.back) { supBack = +d.back; drawAtt(); $("attsc").scrollTop = 0; return }
  if ("grp" in d) { supGrp = d.grp; ls.set("attg_" + FID + "_" + me.uid, supGrp); return drawAtt() }
  if (d.all) return attAll(lg.filter(x => inSh(x, day, sv)), day, "p");
  if (d.a === "play") return playVoice(d.f); if (d.nx) return noteDel(b, day);
  if (d.nf) { noteFor = d.nf; drawAtt(); return $("ntxt").focus() }
  if (d.st || d.ab || d.why) attTap(d, day);
};
// التطبيق بيضل مفتوح من يوم ليوم: مع بداية يوم جديد منرجع عاليوم، حتى ما ينكتب الحضور على يوم غلط
const dayTick = () => { if (!me || dayNow === today()) return; if (hrDay === dayNow) hrDay = today(); if (pDay === dayNow) pDay = ""; dayNow = today(); supBack = null; drawHr() };
setInterval(dayTick, 20000); document.addEventListener("visibilitychange", () => { if (!document.hidden) dayTick() });
const PK = ["phone", "end", "note"], SK = ["name", "job", "grp", "start", "leave", "uid", "sh"];
// رقم سري من 4 خانات، ما بيتكرر، وبدون الأرقام السهلة
const newPin = used => { let p, i = 0; do p = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000); while ((used.has(p) || /^(\d)\1+$|1234|4321/.test(p)) && i++ < 500); used.add(p); return p };
let lastPin = null;
const pickF = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k] ?? ""]));
const newStaff = (b, o, used) => { const id = uid(); lastPin = dc("pins", id); b.set(lastPin, { pin: newPin(used) }); b.set(dc("staff", id), { ...pickF(o, SK), on: true, left: "", at: Date.now(), by: me.name, byUid: me.uid }); if (PK.some(k => o[k])) b.set(dc("staffp", id), pickF(o, PK)) };
const twoTap = (b, t) => { if (b.classList.contains("warn")) return true; b.classList.add("warn"); b.textContent = t; return false };
$("hrseg").onclick = e => { const b = e.target.closest("[data-g]"); if (b) { hrForce = true; hrSeg = b.dataset.g; drawHr(); $("hr").scrollTop = 0 } };
$("hrbody").onclick = async e => {
  const b = e.target.closest("button"); if (!b) return; hrForce = true; const d = b.dataset, go = s => { hrSeg = s; drawHr(); $("hr").scrollTop = 0 };
  if (d.go) { if (d.go === "att") attView = "day"; if (d.go === "staff") stV = "names"; return go(d.go) }
  if (d.sv) { stV = d.sv; drawHr(); $("hr").scrollTop = 0; return } if (d.fl) return fileDlg(d.fl, d.sec);
  if (d.al) { if (alGo(d.al)) return; if (d.al === "dep") { $("fdept").value = "hr"; $("fwho").value = ""; show("tasks"); return drawTasks() } if (d.al === "adm") { show("admin"); return $("abar").querySelector('[data-i="1"]')?.click() } if (d.al === "mon") { attView = "month"; return go("att") } if (d.al === "att") attView = "day"; if (d.al.startsWith("hole:")) { hrDay = d.al.slice(5); attView = "day"; return go("att") } if (d.al === "staff") stV = "names"; return go(d.al) }
  if (d.retry) { Object.keys(hrSubs).forEach(k => { if (hrSubs[k].err) { hrSubs[k].off(); delete hrSubs[k] } }); mineAsked = false; return hrStart() }
  if (d.av) { attView = d.av; return drawHr() }
  if (d.day) { const n = addDays(hrDay, +d.day); if (n <= today()) hrDay = n; return drawHr() }
  if (d.mo) { const [y, m] = hrDay.split("-").map(Number), f = iso(new Date(y, m - 1 + +d.mo, 1, 12)), end = iso(new Date(y, m + +d.mo, 0, 12)); if (f <= today()) hrDay = end < today() ? end : today(); return drawHr() }
  if (d.tm) return tmDlg(d.tm);
  if (d.punch) {
    const c = digits($("pcode").value).trim(), err = t => { pcErr = t; hrForce = true; drawHr() };
    if (!/^\d{4}$/.test(c)) return err("اكتب الرقم من 4 خانات."); if (!navigator.onLine) return err("ما في نت. سجّل من شاشة الباب برقمك السري."); pcErr = ""; b.disabled = true;
    // الحفظ بينتظر رد السيرفر، لأنه هو اللي بيتأكد من الرقم والوقت
    try { await setDoc(dc("punch", uid()), { sid: mySt.id, uid: me.uid, name: mySt.name, code: c, at: serverTimestamp(), mo: today().slice(0, 7), done: false }); hrForce = true; drawHr() }
    catch (er) { err(/permission/i.test(er.code || er.message) ? "الرقم غلط أو تغيّر. شوف الرقم الجديد على الشاشة." : "ما انبعت: " + (er.message || er)) } return;
  }
  if (d.a === "play") return playVoice(d.f); if (d.nx) return noteDel(b, hrDay);
  if (d.st || d.ab || d.why) return attTap(d, hrDay);
  if (d.all) { if (d.all === "a" && !twoTap(b, "متأكد؟ كلهم غايبين")) return; return attAll(working(hrDay).filter(x => inSh(x, hrDay, shUse() ? shPick("hr") : "*")), hrDay, d.all) }
  if (shTap(d, hrDay, "hr", working(hrDay), drawHr)) return;
  if (d.left) { hrLeft = !hrLeft; return drawHr() }
  if (d.add) return staffDlg(null);
  if (d.ed) return staffDlg(staff.find(x => x.id === d.ed));
  if (d.lv) { if (hrSeg !== "my" && hrSeg !== "leave") go("leave"); return lvDlg() }
  if (d.ok || d.no) { const v = lvNew.find(x => x.id === (d.ok || d.no)); if (!v) return; if (d.no && !twoTap(b, "متأكد؟ رفض")) return; return lvDecide(v, d.ok ? "ok" : "no") }
  if (d.cx) { const v = lvYear.find(x => x.id === d.cx); if (v && twoTap(b, "متأكد؟")) lvDecide(v, "x"); return }
  if (d.wd) { if (twoTap(b, "متأكد؟")) { const v = lvMine.find(x => x.id === d.wd) || {}, w = writeBatch(fs); w.update(dc("leaves", d.wd), { status: "x" }); logOp(w, "leave_x", { title: v.name || me.name, to: v.from ? lvSpan(v) : "" }); w.commit().catch(er => fail("ما انلغى الطلب", er)) } return }
  if (d.xl) return hrExport(b);
  const used = new Set(Object.values(pins)), add = l => { if (!l.length) return toast("ما انضاف حدا", "الأسماء موجودة من قبل أو القائمة فاضية"); for (let i = 0; i < l.length; i += 100) { const w = writeBatch(fs), p = l.slice(i, i + 100); p.forEach(o => newStaff(w, o, used)); logOp(w, "staff_add", { title: p.map(o => o.name).join("، ").slice(0, 300) }); w.commit().catch(er => fail("ما انضافوا الموظفين", er)) } };
  if (d.pins) return giveFile(xlsx("الأرقام السرية", [["الموظف", "القسم", "الرقم السري"], ...sortSt(staff.filter(x => x.on !== false)).map(x => [x.name, x.grp || "", pins[x.id] || ""])]), "الأرقام-السرية.xlsx");
  if (d.mkpin) { const w = writeBatch(fs); staff.filter(x => x.on !== false && !pins[x.id]).slice(0, 400).forEach(x => w.set(dc("pins", x.id), { pin: newPin(used) })); return w.commit().catch(er => fail("ما انحفظت الأرقام", er)) }
  if (d.imp) return add(activeUsers().filter(u => !staff.some(x => x.uid === u.id)).map(u => ({ name: u.name, job: RL[u.role], uid: u.id })));
  if (d.paste) {
    const has = new Set(staff.map(x => x.name.trim())), l = [], dt = s => { const t = digits(s), a = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/), c = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/), [y, m, q] = a ? [a[1], a[2], a[3]] : c ? [c[3], c[2], c[1]] : []; return y && +m <= 12 && +q <= 31 ? `${y}-${m.padStart(2, "0")}-${q.padStart(2, "0")}` : "" };
    $("stlist").value.split("\n").forEach(r => { const c = r.split(/\t|،|,|;/).map(x => x.trim()), n = (c[0] || "").slice(0, 60); if (!n || has.has(n)) return; has.add(n); l.push({ name: n, job: (c[1] || "").slice(0, 60), grp: (c[2] || "").slice(0, 40), phone: digits(c[3]).slice(0, 25), start: dt(c[4]), sh: (s => (shs().find(z => z.name === s) || shs()[+digits(s) - 1])?.id || "")(c[5] || "") }) });
    $("stlist").value = ""; $("stpaste").open = false; return add(l);
  }
};
/* ---------- ملف الموظف ---------- */
function staffDlg(x) {
  stId = x?.id || ""; $("stform").reset(); $("sth").innerHTML = x ? "✏️ " + esc(x.name) : I("👥 موظف جديد"); $("sterr").textContent = ""; const v = { ...x, ...(x ? pickF(priv[x.id] || {}, PK) : {}) };
  for (const k of [...SK, ...PK]) if (k !== "uid" && k !== "sh") $("st_" + k).value = v[k] ?? "";
  $("st_sh").innerHTML = `<option value="">بدون وردية محددة</option>` + hrCfg().sh.map(s => `<option value="${esc(s.id)}">${esc(s.name)} ${esc(s.from)}-${esc(s.to)}</option>`).join(""); $("st_sh").value = hrCfg().sh.some(s => s.id === v.sh) ? v.sh : ""; $("st_pinl").hidden = !gateOn(); $("st_pin").value = x ? pins[x.id] || "" : newPin(new Set(Object.values(pins)));
  $("stgrps").innerHTML = [...new Set(staff.map(s => s.grp).filter(Boolean))].map(g => `<option value="${esc(g)}"></option>`).join("");
  const used = new Set(staff.filter(s => s.id !== stId).map(s => s.uid)), us = activeUsers().filter(u => !used.has(u.id)); if (x?.uid && !us.some(u => u.id === x.uid)) us.push({ id: x.uid, name: (nameOf(x.uid) || x.name) + " (موقوف)" });
  $("st_uid").innerHTML = `<option value="">بدون حساب</option>` + us.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join(""); $("st_uid").value = x?.uid || "";
  $("stoff").hidden = !x; $("stoff").textContent = x?.on === false ? "↩️ رجع عالعمل" : "🚪 ترك العمل"; $("stoff").classList.remove("warn");
  $("stdel").hidden = !x || lvl() < 3; $("stdel").textContent = "🗑 حذف"; $("stdel").classList.remove("warn"); $("stdlg").classList.add("on");
}
$("stcancel").onclick = () => $("stdlg").classList.remove("on");
function staffSave(p, log, pin) {
  const x = staff.find(s => s.id === stId), w = writeBatch(fs);
  if (x) { w.update(dc("staff", x.id), { ...Object.fromEntries(Object.entries(p).filter(([k]) => !PK.includes(k))), editBy: me.name, editAt: Date.now() }); if (PK.some(k => k in p && (priv[x.id]?.[k] || "") !== p[k])) w.set(dc("staffp", x.id), pickF(p, PK)); if (pin && pins[x.id] !== pin) w.set(dc("pins", x.id), { pin }) } else { newStaff(w, p, new Set()); if (pin) w.set(lastPin, { pin }) }
  logOp(w, x ? "staff_edit" : "staff_add", { title: p.name || x?.name || "", ...(log ? { to: log } : {}) });
  $("stdlg").classList.remove("on"); w.commit().catch(e => fail("ما انحفظ الموظف", e));
}
$("stform").onsubmit = e => {
  e.preventDefault(); const p = {}, x = staff.find(s => s.id === stId); for (const k of [...SK, ...PK]) p[k] = $("st_" + k).value.trim(); if (p.leave !== "") p.leave = Math.max(0, Math.min(365, +p.leave || 0));
  if (!p.name) return $("sterr").textContent = "اكتب اسم الموظف.";
  if (staff.some(s => s.id !== stId && s.on !== false && s.name.trim() === p.name)) return $("sterr").textContent = "في موظف بنفس الاسم. ضيف اسم الأب أو الكنية حتى تفرّق بينهم.";
  const pin = digits($("st_pin").value).trim(); if (gateOn() && !/^\d{4}$/.test(pin)) return $("sterr").textContent = "الرقم السري لازم يكون 4 أرقام."; if (pin && Object.entries(pins).some(([k, v]) => k !== stId && v === pin)) return $("sterr").textContent = "هالرقم السري مستعمل لموظف تاني.";
  const L = { sh: "الوردية", name: "الاسم", job: "الوظيفة", grp: "القسم", start: "تاريخ البدء", leave: "أيام الإجازة", uid: "الحساب", phone: "الموبايل", end: "نهاية العقد", note: "الملاحظة" }, old = x ? { ...x, ...(priv[x.id] || {}) } : {};
  const ch = Object.keys(L).filter(k => String(old[k] ?? "") !== String(p[k])).map(k => { const f = v => k === "sh" ? shName(v) : k === "uid" ? nameOf(v) || "بدون" : v === "" || v == null ? "فاضي" : v; return x ? `${L[k]}: ${f(old[k])} صار ${f(p[k])}` : L[k] }); if (x && (pins[x.id] || "") !== pin) ch.push("الرقم السري"); if (x && !ch.length) return $("stdlg").classList.remove("on"); staffSave(p, x ? ch.join("، ") : "", pin);
};
$("stoff").onclick = e => { const x = staff.find(s => s.id === stId); if (!x) return; if (x.on === false) return staffSave({ on: true, left: "" }, "رجع عالعمل"); const g = gvOut(x); if (!twoTap(e.target, g.length ? `معه عهدة: ${g.map(gvTxt).join("، ")}. متأكد إنه ترك العمل؟` : "متأكد إنه ترك العمل؟")) return; staffSave({ on: false, left: today() }, "ترك العمل"); if (g.length) toast(`🧰 ${x.name} بعده معه عهدة`, g.map(gvTxt).join("، ") + ". اكبس هون لما يرجّعها", () => fileDlg(x.id, "g")) };
$("stdel").onclick = e => { const x = staff.find(s => s.id === stId); if (!x || !twoTap(e.target, "متأكد؟ بينحذف هو وملفه كله")) return; const w = writeBatch(fs), X = xp(x.id); w.delete(dc("staff", x.id)); w.delete(dc("staffp", x.id)); w.delete(dc("staffp", "x_" + x.id)); [...ents(X.d), ...ents(X.w)].forEach(v => { if (v.f) w.delete(dc("sdocs", v.f)) }); w.delete(dc("pins", x.id)); logOp(w, "staff_del", { title: x.name }); $("stdlg").classList.remove("on"); w.commit().catch(er => fail("ما انحذف الموظف", er)) };
/* ---------- ملف الموظف: وثائق، عهدة، غياب وإنذارات ---------- */
// staffp/x_{رقم الموظف}: d = الوثائق {t النوع، no الرقم، exp بتخلص بتاريخ، n ملاحظة، f صورة}
//   g = العهدة {t شو استلم، q كم، d إيمتى، n ملاحظة، rd إيمتى رجّعها، rs كيف رجعت، rn ملاحظة}، w = الإنذارات {d التاريخ، k متفرقة أو متصلة، c كم يوم كان غايب، n ملاحظة، f صورة}
// لحاله عن staffp/{رقم الموظف}، حتى نسخة قديمة من التطبيق على جهاز تاني ما تمسحه. الصور بـ sdocs، وكل هاد بس للي بيدير الموظفين
const DTY = ["هوية", "شهادة صحية", "رخصة سواقة"], GTY = ["عدّة", "لباس", "مفاتيح", "موبايل"], GST = { ok: "سليمة", bad: "خربانة", lost: "ضاعت" }, WK = { sep: "متفرقة", run: "متصلة" };
let stV = "names", fSid = "", kk = null, absC = null, absBusy = false, absTry = 0, hrPk = 0;
const xp = id => priv["x_" + id] || {}, ents = m => Object.entries(m || {}).map(([id, v]) => ({ id, ...v }));
// تاريخ جوّا نص عادي: بيضل 2027-01-05 وما بينقلب مع الكتابة العربية
const dI = s => "\u2066" + s + "\u2069";
// وثيقة، وثيقتين، 3 وثائق، 11 وثيقة
const cnt = (n, one, two, few) => n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : one}`;
// عقد العمل كمان إله تاريخ بيخلص، فبيطلع مع الوثائق
const docsOf = x => [...ents(xp(x.id).d), ...(priv[x.id]?.end ? [{ id: "", t: "عقد العمل", exp: priv[x.id].end, con: 1 }] : [])].map(d => ({ ...d, sid: x.id, who: x.name, lf: d.exp ? dayDiff(today(), d.exp) : null })).sort((a, b) => (a.lf ?? 1e6) - (b.lf ?? 1e6));
const docSt = d => d.lf === null ? "ok" : d.lf < 0 ? "x" : d.lf <= hrCfg().da ? "s" : "ok";
function docTxt(d) {
  const [a, b, c] = d.con ? ["خلص", "بيخلص", "ساري"] : ["خلصت", "بتخلص", "صالحة"];
  return d.lf === null ? "بدون تاريخ انتهاء" : d.lf < 0 ? `${a} من ${nDays(-d.lf)}` : d.lf < 2 ? `${b} ${d.lf ? "بكرا" : "اليوم"}` : docSt(d) === "s" ? `${b} بعد ${nDays(d.lf)}` : `${c} لـ ${dI(d.exp)}`;
}
const gvOut = x => ents(xp(x.id).g).filter(g => !g.rd).sort((a, b) => (a.d || "").localeCompare(b.d || "")), gvTxt = g => g.t + (g.q > 1 ? ` (${num(g.q)})` : "");
/* ---------- عدّ الغياب غير المبرر ---------- */
// آخر سنة بتنقرا مرة باليوم، وبتنحفظ مضغوطة عالجهاز: d = الأيام المسجّلة، s = حرف لكل يوم لكل موظف عنده غياب. مرة بالأسبوع كلها، وباقي الأيام آخر شهر ونص بس
const absKey = () => "abs_" + FID + "_" + me.uid;
async function absLoad() {
  if (!me || !hrCan("hr") || absBusy) return; const td = today(); absC ||= ls.get(absKey(), null);
  if (absC?.at === td || Date.now() - absTry < 6e4) return; absBusy = true; absTry = Date.now(); const f = FID, u = me.uid;
  try {
    const old = absC?.full && absC.full <= td && dayDiff(absC.full, td) < 7 ? absC : null, from = addDays(td, old ? -45 : -372), s = await getDocs(query(col("attend"), where("day", ">=", from), where("day", "<=", td), orderBy("day"))), off = s.metadata.fromCache; count(s);
    // بدون نت بيرجع بس اللي محفوظ عالجهاز، فما منعتبر السنة كاملة، وما منشيل شي من العدد المحفوظ
    if (f !== FID || me?.uid !== u) return; const M = {};
    old?.d.forEach((d, i) => { if (d < from || off) { M[d] = {}; Object.entries(old.s).forEach(([id, t]) => { if (t[i] !== "-") M[d][id] = t[i] }) } }); s.docs.forEach(x => M[x.id] = x.data().m || {});
    const d = Object.keys(M).sort(), ids = new Set(d.flatMap(k => Object.keys(M[k]).filter(id => M[k][id] === "u" || M[k][id] === "a")));
    absC = { full: old ? old.full : off ? "" : td, at: off ? "" : td, d, s: Object.fromEntries([...ids].map(id => [id, d.map(k => M[k][id] || "-").join("")])) };
    if (absC.at) ls.set(absKey(), absC);
  } catch { } finally { absBusy = false; if (absC && !absC.at) absRe(3e4); if (me) drawHr() }
}
// ما كمّلت السنة لأنه ما في نت: منرجع منجرّب لحالنا
let absRt = 0; const absRe = ms => { clearTimeout(absRt); absRt = setTimeout(() => { if (absC && !absC.at) { absTry = 0; absLoad() } }, ms) };
addEventListener("online", () => absRe(2000));
// y0 = من إيمتى المفروض ينعد. إذا الدوام بلّش ينسجّل بعدها منقول هالشي، حتى ما ينفهم العدد إنه عن السنة كلها
const absNote = y0 => absC?.at ? absC.d[0] > y0 ? ` العدّ من ${dd(absC.d[0])}، أول يوم انسجّل فيه الدوام بالتطبيق.` : "" : absBusy ? " ⏳ عم نجيب آخر سنة…" : absC?.full ? " ما في نت، فهاد آخر عدد محفوظ عالجهاز." : " ما قدرت أجيب الأشهر الماضية، فهاد هالشهر بس. جرّب لما يرجع النت.";
// تعديل من هالجهاز على يوم محفوظ
function absPatch(day, m) {
  if (!absC) return; const c = absC; let i = c.d.indexOf(day);
  if (i < 0) { i = c.d.findIndex(d => d > day); if (i < 0) i = c.d.length; c.d.splice(i, 0, day); Object.keys(c.s).forEach(k => c.s[k] = c.s[k].slice(0, i) + "-" + c.s[k].slice(i)) }
  Object.entries(m).forEach(([id, k]) => { const v = typeof k === "string" && k ? k : "-", s = c.s[id] || (v === "u" || v === "a" ? "-".repeat(c.d.length) : ""); if (s) c.s[id] = s.slice(0, i) + v + s.slice(i + 1) }); if (c.at) ls.set(absKey(), c); absC = { ...c };
}
// السنة العقدية بتبلّش من ذكرى تاريخ البدء. إذا التاريخ مش مكتوب منحسب آخر 12 شهر
function cyFrom(x) { const td = today(); if (!x.start || x.start > td) return addDays(td, -364); const [, m, d] = x.start.split("-").map(Number), y = +td.slice(0, 4), f = k => iso(new Date(k, m - 1, d, 12)); return f(y) <= td ? f(y) : f(y - 1) }
// n = أيام متفرقة بالسنة العقدية، run = ورا بعض لحد هلأ (العطلة والأيام اللي ما انسجّلت ما بتقطعها ولا بتنحسب)، q = لسا ما تحدد إذا مبرر
// العد بيمشي على السنة كلها لكل موظف، فمنحفظ النتيجة لحد ما يتغيّر شي من اللي بينحسب منه
let abK = [], abM = {}, abO = {};
function abI(x) { const k = [absC, att, tatt, priv, staff, cfg, today()]; if (k.some((v, i) => v !== abK[i])) { abK = k; abM = {}; abO = {} } return abM[x.id] ||= abCalc(x) }
function abCalc(x) {
  const c = hrCfg(), S = {}, s = absC?.s[x.id], y0 = cyFrom(x), td = today(); if (s) absC.d.forEach((d, i) => { if (s[i] !== "-") S[d] = s[i] });
  for (const M of [att, tatt]) for (const D of Object.values(M)) if (D.m && D.day) { const k = D.m[x.id]; if (k) S[D.day] = k; else delete S[D.day] }  // اللي عالشاشة أحدث من المحفوظ
  let q = 0, rl = []; const list = [];
  for (const d of Object.keys(S).sort()) { if (d > td || (abO[d] ??= isOff(d))) continue; const k = S[d]; if (k === "u") { rl.push(d); if (d >= y0) list.push(d) } else if (k === "a") { if (d >= y0) q++ } else rl = [] }
  // الإنذار بيمشي حاله بس إذا كان بعد ما وصل الحد (c = كم يوم كان غايب وقتها)، متل ما بيطلب القانون
  const n = list.length, run = rl.length, W = ents(xp(x.id).w).sort((a, b) => b.d.localeCompare(a.d) || b.at - a.at), wy = W.filter(w => w.d >= y0), ws = wy.find(w => w.k !== "run" && w.c >= c.a1), wr = run ? W.find(w => w.k === "run" && w.d >= rl[0] && w.c >= c.a2) : null, nr = l => Math.max(l - 2, Math.ceil(l * .7));
  const need = c.a1 && n >= c.a1 && !ws ? "sep" : c.a2 && run >= c.a2 && !wr ? "run" : "", over = c.a3 && n > c.a3 ? "sep" : c.a4 && run > c.a4 ? "run" : "";
  // الحد الجاي: الإنذار، وبعد ما ينذر (أو إذا الإنذار مطفي بالإدارة) حد الفصل
  const l1 = ws || !c.a1 ? c.a3 : c.a1, l2 = wr || !c.a2 ? c.a4 : c.a2, near = need || over ? "" : l2 && run >= nr(l2) ? "run" : l1 && n >= nr(l1) ? "sep" : "";
  return { n, q, run, rl, y0, list, W, wy, need, over, near, wn: !!(over === "run" ? wr : ws), l1, l2 };
}
const absT = (a, k) => k === "run" ? `غايب ${nDays(a.run)} ورا بعض بدون سبب مقبول${a.l2 ? `، والحد ${a.l2}` : ""}` : `غاب ${nDays(a.n)} غير مبرر من ${dI(a.y0)}${a.l1 ? `، والحد ${a.l1}` : ""}`;
const absS = a => !a.over ? "لازم إنذار خطي" : a.wn ? "فات حد الغياب بعد الإنذار" : a.need === a.over ? "فات حد الغياب وما في إنذار خطي" : "فات حد الغياب", absH = (x, a) => `${x.name}: ${absS(a)}`;
/* ---------- التنبيهات ---------- */
// نفسها بالرئيسية وبصفحة "اليوم": [المفتاح، الأيقونة، العنوان، التفاصيل]
function fileAl() {
  if (!hrOk.staff || !hrOk.priv) return []; const al = [], L = working(today()), D = L.flatMap(docsOf), A = L.map(x => [x, abI(x)]), red = A.filter(([, a]) => a.need || a.over), near = A.filter(([, a]) => a.near), gone = staff.filter(x => x.on === false && gvOut(x).length);
  const nm = l => l.slice(0, 6).map(d => `${d.t}، ${d.who} (${docTxt(d)})`).join(" · ") + (l.length > 6 ? ` · وكمان ${l.length - 6}` : ""), n = (l, w) => `${cnt(l.length, "وثيقة", "وثيقتين", "وثائق")} ${w}`;
  red.slice(0, 4).forEach(([x, a]) => al.push([`file:${x.id}:w`, "⚠️", absH(x, a), absT(a, a.over || a.need)])); if (red.length > 4) al.push(["abs", "⚠️", `وكمان ${red.length - 4} فات حد الغياب`, red.slice(4).map(([x]) => x.name).join("، ")]);
  if (near.length) al.push(["abs", "🔸", "قرّبوا من حد الغياب غير المبرر", near.map(([x, a]) => `${x.name} (${a.near === "run" ? `${a.run} من ${a.l2} متصلة` : `${a.n} من ${a.l1}`})`).join("، ")]);
  const ex = D.filter(d => docSt(d) === "x"), so = D.filter(d => docSt(d) === "s"); if (ex.length) al.push(["docs", "📄", n(ex, ex.length === 1 ? "خلص تاريخها" : "خلص تاريخهم"), nm(ex)]); if (so.length) al.push(["docs", "⏳", n(so, "قرّب تاريخها يخلص"), nm(so)]);
  if (gone.length) al.push(["items", "🧰", gone.length === 1 ? "ترك العمل ومعه عهدة" : "تركوا العمل ومعهم عهدة", gone.map(x => `${x.name}: ${gvOut(x).map(gvTxt).join("، ")}`).join(" · ")]);
  return al;
}
const alHtml = l => l.map(([k, i, t, s]) => `<button type="button" class="res al" data-al="${esc(k)}"><span>${I(i)}</span><span><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ""}</span></button>`).join("");
// كبسة على تنبيه: ملف الموظف بيفتح فوق أي شاشة، والقوائم بتفتح بتاب الموظفين. بترجّع false إذا التنبيه مش من هون
function alGo(k) {
  const [a, id, sec] = k.split(":"); if (a === "file") { fileDlg(id, sec); return true } if (!["docs", "items", "abs"].includes(a)) return false;
  hrForce = true; stV = a; hrSeg = "staff"; show("hr"); $("hr").scrollTop = 0; return true;
}
// أول ما يفتح مسؤول الموظفين: كل شي بينحكى مرة لما يصير، وكل ما قرّب أكتر، وبعدها تذكير كل أسبوع لحد ما ينحل
function hrTell() {
  if (!hrCan("hr") || !hrOk.staff || !hrOk.priv) return { l: [], now: null }; const td = today(), old = ls.get("hrt_" + FID + "_" + me.uid, {}), now = {}, l = [];
  const add = (key, s, x, sec, t, sub) => { const o = old[key], nw = !o || o.s !== s || dayDiff(o.d, td) >= 7; now[key] = nw ? { s, d: td } : o; if (nw) l.push({ id: x.id, sec, t, sub }) };
  working(td).forEach(x => { docsOf(x).forEach(d => { if (docSt(d) !== "ok") add(`d:${x.id}:${d.id}`, d.lf < 0 ? "x" : "s" + [3, 7, 14, 1e6].findIndex(n => d.lf <= n), x, "d", `${d.t}: ${x.name}`, docTxt(d)) }); const a = abI(x); if (a.need || a.over) add("w:" + x.id, a.need + "/" + a.over, x, "w", absH(x, a), absT(a, a.over || a.need)) });
  staff.forEach(x => { if (x.on === false && gvOut(x).length) add("g:" + x.id, "g", x, "g", `${x.name} ترك العمل ومعه عهدة`, gvOut(x).map(gvTxt).join("، ")) }); return { l, now };
}
// "اليوم عندك" بتستنى بيانات الموظفين مرة وحدة باليوم. إذا النت ضعيف بتطلع بدونها بعد 5 ثواني
const pkKey = () => "hrk_" + FID + "_" + me.uid;
function hrPeek() {
  if (!hrCan("hr") || isGate() || hrPk === 2 || ls.get(pkKey(), "") === today()) return true; if (hrPk === 1) return false;
  hrPk = 1; hrSub("staff", FID, col("staff"), l => staff = l); privSub(); absLoad(); const f = FID; setTimeout(() => { if (f === FID && me) peekEnd() }, 5000); peekTry(); return hrPk === 2;
}
const privSub = () => hrSub("priv", FID, col("staffp"), l => priv = Object.fromEntries(l.map(x => [x.id, x])));
const peekEnd = () => { if (hrPk !== 1) return; hrPk = 2; if (hrOk.staff && hrOk.priv) ls.set(pkKey(), today()); setTimeout(dayPop) }, peekTry = () => { if (hrPk === 1 && ((hrOk.staff && hrOk.priv && !absBusy) || hrSubs.staff?.err || hrSubs.priv?.err)) peekEnd() };
/* ---------- قوائم تاب الموظفين ---------- */
const stTog = () => { const L = working(today()), n = { docs: L.flatMap(docsOf).filter(d => docSt(d) !== "ok").length, items: staff.filter(x => x.on === false && gvOut(x).length).length, abs: L.filter(x => { const a = abI(x); return a.need || a.over }).length }; return `<div class="sg2" role="group" aria-label="شو بدك تشوف">${[["names", "الأسماء"], ["docs", "الوثائق"], ["items", "العهدة"], ["abs", "الغياب"]].map(([k, l]) => `<button type="button" data-sv="${k}" aria-pressed="${stV === k}">${l}${n[k] ? ` <span class="dot">${n[k]}</span>` : ""}</button>`).join("")}</div>` };
const flRow = (id, sec, b, s, c = "") => `<button type="button" class="res" data-fl="${esc(id)}" data-sec="${sec}"><b>${b}</b><small class="${c}">${s}</small></button>`;
function hrDocsHtml() {
  const L = sortSt(staff.filter(x => x.on !== false)), D = L.flatMap(docsOf).sort((a, b) => (a.lf ?? 1e6) - (b.lf ?? 1e6)), of = k => D.filter(d => docSt(d) === k), none = L.filter(x => !ents(xp(x.id).d).length), sec = (h, l, c) => l.length ? `<h3 class="ph">${h} (${l.length})</h3>${l.map(d => flRow(d.sid, "d", `${esc(d.t)}، ${esc(d.who)}`, `${esc(docTxt(d))}${docSt(d) === "ok" || !d.exp ? "" : ` · ${dd(d.exp)}`}${d.no ? ` · رقم ${dd(d.no)}` : ""}`, c)).join("")}` : "";
  return kpi([[of("x").length, "خلصت", of("x").length ? "bad" : ""], [of("s").length, `خلال ${nDays(hrCfg().da)}`], [of("ok").length, "صالحة"], [none.length, "موظف بدون"]]) + (D.length ? sec("❌ خلص تاريخها", of("x"), "bad") + sec("⏳ قرّبت تخلص", of("s"), "bad") + sec("✅ صالحة", of("ok"), "") : `<p class="okl">ما في وثائق لسا. اكبس على اسم الموظف، وضيف هويته أو شهادته أو رخصته مع تاريخ الانتهاء، والتطبيق بيذكّرك قبل ما تخلص.</p>`) +
    (none.length ? `<h3 class="ph">بدون وثائق (${none.length})</h3>${none.map(x => flRow(x.id, "d", esc(x.name), "+ ضيف وثيقة")).join("")}` : "");
}
function hrItemsHtml() {
  const all = sortSt([...staff]).map(x => [x, gvOut(x)]), on = all.filter(([x]) => x.on !== false), w = on.filter(([, g]) => g.length), gone = all.filter(([x, g]) => x.on === false && g.length), rest = on.filter(([, g]) => !g.length), row = ([x, g], c) => flRow(x.id, "g", esc(x.name), g.map(v => esc(gvTxt(v))).join("، "), c);
  return kpi([[w.length, "معهم عهدة"], [n3(w.reduce((s, [, g]) => s + g.reduce((a, v) => a + (v.q || 1), 0), 0)), "غرض برّا"], [gone.length, "تركوا وما رجّعوا", gone.length ? "bad" : ""]]) + (gone.length ? `<h3 class="ph">🚪 تركوا العمل وما رجّعوا (${gone.length})</h3>${gone.map(r => row(r, "bad")).join("")}` : "") +
    (w.length ? `<h3 class="ph">🧰 شو مع كل واحد</h3>${w.map(r => row(r)).join("")}` : `<p class="okl">ما في عهدة مسجّلة لسا. اكبس على اسم الموظف، وسجّل شو استلم.</p>`) + (rest.length ? `<h3 class="ph">ما معهم شي (${rest.length})</h3>${rest.map(([x]) => flRow(x.id, "g", esc(x.name), "+ سجّل عهدة")).join("")}` : "");
}
const absBar = (n, l) => l ? `<div class="bbar${n >= l ? " r" : ""}"><i style="width:${Math.min(100, Math.round(100 * n / l))}%"></i></div>` : "";
function hrAbsHtml() {
  const l = working(today()).map(x => [x, abI(x)]).filter(([, a]) => a.n || a.run || a.q || a.W.length).sort(([, a], [, b]) => !!(b.need || b.over) - !!(a.need || a.over) || b.n - a.n), c = hrCfg();
  return `<p class="okl">الغياب غير المبرر بالسنة العقدية لكل موظف.${absNote(addDays(today(), -350))}</p>${kpi([[l.filter(([, a]) => a.need).length, "لازم إنذار", l.some(([, a]) => a.need) ? "bad" : ""], [l.filter(([, a]) => a.near).length, "قرّبوا من الحد"], [l.filter(([, a]) => a.wy.length).length, "انذروا هالسنة"]])}` +
    (l.map(([x, a]) => `<button type="button" class="res" data-fl="${esc(x.id)}" data-sec="w"><b>${esc(x.name)}</b><small>${a.n} ${a.l1 ? `من ${a.l1} ` : ""}متفرقة${a.run ? ` · ${a.run} ${a.l2 ? `من ${a.l2} ` : ""}متصلة هلأ` : ""}${a.q ? ` · ${a.q} لسا ما تحدد` : ""}${a.W.length ? ` · آخر إنذار ${dd(a.W[0].d)}` : ""}</small>${a.need || a.over ? `<small class="bad">⚠️ ${absS(a)}</small>` : ""}${absBar(a.n, a.l1)}</button>`).join("") || `<p class="okl">✓ ما في غياب غير مبرر مسجّل.</p>`) +
    (c.a1 || c.a2 ? `<p class="okl">الإنذار الخطي: ${[c.a1 && `بعد ${nDays(c.a1)} متفرقة`, c.a2 && `بعد ${nDays(c.a2)} متصلة`].filter(Boolean).join(" أو ")}. الأرقام بتتغيّر من الإدارة، الموارد البشرية.</p>` : "");
}
/* ---------- شاشة ملف الموظف ---------- */
function fileDlg(id, sec) { fSid = id; drawFl.h = ""; if (hrCan("hr")) { hrSub("staff", FID, col("staff"), l => staff = l); privSub(); absLoad() } $("fldlg").classList.add("on"); drawFl(); const f = $("flform"); f.scrollTop = 0; if (sec && sec !== "d") f.querySelector(`[data-s="${sec}"]`)?.scrollIntoView({ block: "start" }) }
function drawFl() {
  const dl = $("fldlg"); if (!dl.classList.contains("on")) return; const x = staff.find(s => s.id === fSid); if (!hrCan("hr") || (hrOk.staff && !x)) { dl.classList.remove("on"); $("kdlg").classList.remove("on"); return }
  if (!x || !hrOk.priv) { $("flh").textContent = "📁 ملف الموظف"; $("fls").textContent = ""; drawFl.h = ""; $("flb").innerHTML = `<p class="okl">${hrSubs.priv?.err ? "ما قدرت أفتح الملف. تأكد إنك نشرت القواعد (Rules) بـ Firebase." : "⏳ جاري التحميل…"}</p>`; return }
  const D = docsOf(x), G = ents(xp(x.id).g), out = gvOut(x), back = G.filter(g => g.rd).sort((a, b) => b.rd.localeCompare(a.rd)), a = abI(x), c = hrCfg(), gone = x.on === false, pic = (f, t) => f ? `<button type="button" data-a="img" data-f="${esc(f)}">${t}</button>` : "", row = (b, s, acts) => `<div class="hrow"><div class="hn"><b>${b}</b>${s.filter(Boolean).map(t => t[0] === "<" ? t : `<small>${t}</small>`).join("")}</div>${acts ? `<div class="acts">${acts}</div>` : ""}</div>`;
  const sec = (k, h, btn, body) => `<section class="fsec" data-s="${k}"><div class="fh"><h4>${h}</h4>${btn}</div>${body}</section>`, add = (k, l) => `<button type="button" class="small" data-k="${k}">${l}</button>`, by = v => `سجّلها ${esc(v.by || "")}`;
  $("flh").textContent = "📁 " + x.name; $("fls").textContent = [x.job, x.grp, x.start && "من " + dI(x.start), gone && "ترك العمل " + dI(x.left || "")].filter(Boolean).join(" · ");
  const h = sec("d", "📄 الوثائق", add("d", "+ وثيقة"), D.map(d => row(esc(d.t), [`<small class="${docSt(d) === "ok" ? "" : "bad"}">${docSt(d) === "x" ? "❌ " : docSt(d) === "s" ? "⏳ " : ""}${esc(docTxt(d))}${docSt(d) === "ok" ? "" : ` · ${dd(d.exp)}`}</small>`, d.no && `رقم ${dd(d.no)}`, d.n && "📝 " + esc(d.n)], pic(d.f, "📷 الصورة") + (d.con ? `<button type="button" data-ed="1">✏️ تعديل</button>` : `<button type="button" data-k="d" data-id="${esc(d.id)}">✏️ تعديل</button>`))).join("") || `<p class="okl">ما في وثائق لسا. ضيف هويته أو شهادته أو رخصته، والتطبيق بيذكّرك قبل ما تخلص.</p>`) +
    sec("g", "🧰 العهدة", gone ? "" : add("g", "+ عهدة"), (gone && out.length ? `<p class="bad">ترك العمل ولسا معه ${esc(out.map(gvTxt).join("، "))}.</p>` : "") + (out.map(g => row(esc(gvTxt(g)), [`استلم ${dd(g.d || "")}`, g.n && "📝 " + esc(g.n), by(g)], `<button type="button" class="go" data-k="r" data-id="${esc(g.id)}">↩️ رجّعها</button><button type="button" data-k="g" data-id="${esc(g.id)}" aria-label="تعديل ${esc(g.t)}">✏️</button>`)).join("") || `<p class="okl">ما معه شي مسجّل.</p>`) +
      (back.length ? `<details data-o="b"><summary>رجّعهم (${back.length})</summary>${back.map(g => row(esc(gvTxt(g)), [`من ${dd(g.d || "")} لـ ${dd(g.rd)}`, `<small class="${g.rs === "ok" ? "" : "bad"}">${GST[g.rs] || ""}${g.rn ? " · 📝 " + esc(g.rn) : ""}</small>`, `استلمها منه ${esc(g.rby || "")}`], `<button type="button" data-un="${esc(g.id)}">إلغاء الترجيع</button>`)).join("")}</details>` : "")) +
    sec("w", "⚠️ الغياب غير المبرر", gone ? "" : add("w", "✍️ سجّل إنذار"), `${a.need || a.over ? `<p class="bad">${absS(a)}.</p>` : ""}${a.need && a.wy.some(w => (w.k === "run") === (a.need === "run")) ? `<p class="okl">الإنذار المسجّل كان قبل ما يوصل ${a.need === "run" ? a.l2 : a.l1}، والقانون بيطلبه بعدها.</p>` : ""}<div class="abx"><div><b>${a.n}</b>${a.l1 ? ` من ${a.l1}` : ""} متفرقة ${absBar(a.n, a.l1)}</div><div><b>${a.run}</b>${a.l2 ? ` من ${a.l2}` : ""} متصلة هلأ ${absBar(a.run, a.l2)}</div></div>
      <p class="okl">${x.start && x.start <= today() ? `من ${dd(a.y0)}، بداية سنته العقدية.` : "آخر 12 شهر. اكتب تاريخ بدئه بمعلوماته، حتى ينحسب من بداية سنته العقدية."}${a.q ? ` في ${nDays(a.q)} لسا ما تحدد إذا مبرر.` : ""}${absNote(a.y0)}</p>
      ${a.list.length ? `<details data-o="d"><summary>الأيام (${a.list.length})</summary><p class="okl dl">${a.list.map(d => `${WD[dOf(d).getDay()]} ${dd(d)}`).join("، ")}</p></details>` : ""}
      ${a.W.map(w => row("✍️ إنذار خطي " + dd(w.d), [`${w.k === "run" ? "غياب متصل" : "غياب متفرق"}، كان ${nDays(w.c || 0)}`, w.n && "📝 " + esc(w.n), "سجّله " + esc(w.by || "")], pic(w.f, "📷 الورقة") + `<button type="button" data-k="w" data-id="${esc(w.id)}" aria-label="تعديل الإنذار">✏️</button>`)).join("")}
      <details data-o="l"><summary>شو بيقول القانون؟</summary><p class="okl dl">قانون العمل السوري 17 لسنة 2010، المادة 64: قبل الفصل بسبب الغياب بدون سبب مشروع، لازم إنذار خطي بعد 10 أيام متفرقة بالسنة العقدية، أو 5 متصلة. والفصل بيصير بعد أكتر من 20 يوم متفرقة، أو أكتر من 10 متصلة. التطبيق بيعد وبينبّهك بس، فاسأل محامي قبل أي قرار.</p></details>`);
  if (drawFl.h === h) return; const op = [...$("flb").querySelectorAll("details[open]")].map(d => d.dataset.o); drawFl.h = $("flb").innerHTML = h; op.forEach(o => { const d = $("flb").querySelector(`[data-o="${o}"]`); if (d) d.open = true });
}
$("flclose").onclick = () => $("fldlg").classList.remove("on");
$("fled").onclick = () => staffDlg(staff.find(s => s.id === fSid));
$("flb").onclick = e => {
  const b = e.target.closest("button"), d = b?.dataset; if (!b) return; if (d.a) return msgAct(e); if (d.ed) return staffDlg(staff.find(s => s.id === fSid)); if (d.k) return kDlg(d.k, fSid, d.id);
  if (d.un) { const g = xp(fSid).g?.[d.un]; if (g && twoTap(b, "متأكد؟")) xSave(fSid, { g: { [d.un]: { rd: "", rs: "", rn: "", rby: "", ruid: "" } } }, "staff_item", `رجّع ${gvTxt(g)} لعهدته`) }
};
const xSave = (sid, v, act, to, f = () => { }) => { const w = writeBatch(fs); w.set(dc("staffp", "x_" + sid), v, { merge: true }); f(w); logOp(w, act, { title: stName(sid), to: to.slice(0, 300) }); return w.commit().catch(e => fail("ما انحفظ ملف الموظف", e)) };
/* ---------- إضافة وتعديل ---------- */
const KH = { d: ["📄 وثيقة جديدة", "✏️ تعديل الوثيقة"], g: ["🧰 عهدة جديدة", "✏️ تعديل العهدة"], r: ["↩️ رجّع العهدة", "↩️ رجّع العهدة"], w: ["✍️ إنذار خطي", "✏️ تعديل الإنذار"] };
const chipsOf = (l, v, k) => l.map(([q, t]) => `<button type="button" data-${k}="${esc(q)}" aria-pressed="${q === v}">${esc(t)}</button>`).join("");
const KF = {
  d: `<label>نوع الوثيقة<select id="k_t"></select></label><label id="k_tol" hidden>اكتب النوع<input id="k_to" maxlength="40" autocomplete="off"></label><div class="row"><label>رقمها (اختياري)<input id="k_no" maxlength="40" autocomplete="off"></label><label>بتخلص بتاريخ<input id="k_exp" type="date"></label></div><label>ملاحظة (اختياري)<input id="k_n" maxlength="300" autocomplete="off"></label>`,
  g: `<div class="gch wr" id="k_c" role="group" aria-label="شو استلم"></div><label>شو استلم؟<input id="k_t" maxlength="60" autocomplete="off"></label><div class="row"><label>العدد<input id="k_q" maxlength="6" inputmode="numeric" autocomplete="off"></label><label>إيمتى استلم؟<input id="k_d" type="date"></label></div><label>رقمه أو مقاسه أو ملاحظة (اختياري)<input id="k_n" maxlength="300" autocomplete="off"></label>`,
  r: `<label id="k_ql">كم رجّع؟<input id="k_q" maxlength="6" inputmode="numeric" autocomplete="off"></label><div class="szb" id="k_c" role="group" aria-label="كيف رجعت"></div><label>إيمتى؟<input id="k_d" type="date"></label><label>ملاحظة (اختياري)<input id="k_n" maxlength="300" autocomplete="off"></label>`,
  w: `<div class="szb" id="k_c" role="group" aria-label="سبب الإنذار"></div><p class="okl" id="k_i"></p><label>تاريخ الإنذار<input id="k_d" type="date"></label><label>ملاحظة (اختياري)<input id="k_n" maxlength="300" autocomplete="off"></label>`
};
function kDlg(k, sid, id = "") {
  const x = staff.find(s => s.id === sid), e = id ? xp(sid)[k === "r" ? "g" : k]?.[id] : null, c = hrCfg(), td = today(); if (!x || (id && !e)) return; const a = k === "w" ? abI(x) : null;
  kk = { k, sid, id, v: k === "r" ? "ok" : k === "w" ? e?.k || a.need || a.near || (a.run > a.n - a.run ? "run" : "sep") : e?.t || "" }; clearFile("k"); $("kerr").textContent = ""; $("kh").textContent = KH[k][id ? 1 : 0]; $("kt").textContent = k === "r" ? `${x.name}، ${gvTxt(e)}` : x.name; $("kb").innerHTML = KF[k];
  const set = (i, v) => { $("k_" + i).value = v ?? "" };
  if (k === "d") { const l = [...new Set([...c.dt, ...(e ? [e.t] : [])])]; $("k_t").innerHTML = `<option value="">اختار…</option>` + l.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("") + `<option value="__o">نوع تاني…</option>`; set("t", e?.t); set("no", e?.no); set("exp", e?.exp); set("n", e?.n); $("k_t").onchange = () => { $("k_tol").hidden = $("k_t").value !== "__o"; if (!$("k_tol").hidden) $("k_to").focus() } }
  if (k === "g") { set("t", e?.t); set("q", e?.q || 1); set("d", e?.d || td); set("n", e?.n); $("k_t").oninput = kChips }
  if (k === "r") { set("q", e.q || 1); set("d", td); $("k_ql").hidden = !(e.q > 1); $("k_d").max = td }
  if (k === "w") { set("d", e?.d || td); set("n", e?.n); $("k_d").max = td; $("k_d").onchange = kChips }
  kChips(); $("katt").hidden = k !== "d" && k !== "w"; $("kclip").textContent = k === "w" ? "📷 صورة الورقة" : "📷 صورة الوثيقة"; $("khas").textContent = e?.f && k !== "r" ? "في صورة محفوظة. الجديدة بتصير بدالها." : "اختياري. ما بيشوفها غير اللي بيدير الموظفين."; $("kagain").hidden = k !== "g" || !!id; $("kdel").hidden = !id || k === "r"; $("kdel").textContent = "🗑 حذف"; $("kdel").classList.remove("warn");
  $("ksave").textContent = k === "r" ? "رجّعها" : k === "w" && !id ? "سجّل الإنذار" : "حفظ"; $("kdlg").classList.add("on"); $("kform").scrollTop = 0;
}
const wCnt = (x, k, d) => { const a = abI(x); return (k === "run" ? a.rl : a.list).filter(z => z <= d).length };
function kChips() {
  const K = kk, b = $("k_c"); if (!b) return; if (K.k === "g") { K.v = $("k_t").value.trim(); b.innerHTML = chipsOf(hrCfg().gt.map(t => [t, t]), K.v, "c") } if (K.k === "r") b.innerHTML = chipsOf(Object.entries(GST), K.v, "c");
  if (K.k === "w") { const a = abI(staff.find(s => s.id === K.sid)); b.innerHTML = chipsOf([["sep", `غياب متفرق (${a.n})`], ["run", `غياب متصل (${a.run})`]], K.v, "c"); const c = hrCfg(), l = K.v === "run" ? c.a2 : c.a1, m = $("k_d").value ? wCnt(staff.find(s => s.id === K.sid), K.v, $("k_d").value) : 0; $("k_i").textContent = l && m < l ? `بهالتاريخ كان غايب ${m ? nDays(m) : "0 أيام"} بس. القانون بيطلب الإنذار بعد ${l}، فالتطبيق رح يرجع ينبّهك لما يوصلها.` : "بعد ما تسلّمه الورقة، سجّلها هون: إيمتى، وصورة عنها إذا في. هيك بيضل عندك إثبات مين انذر وإيمت." }
}
$("kb").onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return; kk.v = b.dataset.c; if (kk.k === "g") $("k_t").value = kk.v; kChips() };
$("kform").addEventListener("input", () => $("kerr").textContent = "");
$("kcancel").onclick = () => { clearFile("k"); $("kdlg").classList.remove("on") };
$("kdel").onclick = e => {
  const K = kk, o = xp(K.sid)[K.k]?.[K.id]; if (!o || !twoTap(e.target, "متأكد؟ حذف")) return; $("kdlg").classList.remove("on");
  xSave(K.sid, { [K.k]: { [K.id]: deleteField() } }, { d: "staff_doc", g: "staff_item", w: "staff_warn" }[K.k], "حذف " + (K.k === "w" ? "إنذار " + o.d : K.k === "g" ? gvTxt(o) : o.t + (o.exp ? "، " + o.exp : "")), w => { if (o.f) w.delete(dc("sdocs", o.f)) });
};
$("kform").onsubmit = async e => {
  e.preventDefault(); const K = kk, x = staff.find(s => s.id === K?.sid), err = t => { $("kerr").textContent = t }, v = i => $("k_" + i)?.value.trim() || "", again = e.submitter?.value === "again" && !$("kagain").hidden; if (!x) return; err("");
  const S = K.k === "r" ? "g" : K.k, X = xp(x.id)[S] || {}, old = K.id ? X[K.id] : null, id = K.id || uid(), by = { by: me.name, uid: me.uid, at: Date.now() }, more = {}, q = pnum(v("q") || "1"); let o, act, to; if (K.id && !old) return err("هالسطر انحذف. سكّر وجرّب مرة تانية.");
  if (K.k === "d") {
    const t = v("t") === "__o" ? v("to") : v("t"), exp = v("exp"); if (!t) return err("اختار نوع الوثيقة."); if (Object.entries(X).some(([i, y]) => i !== K.id && y.t === t)) return err(`عنده ${t} مسجّلة من قبل. ارجع واكبس "تعديل" جنبها وغيّر التاريخ.`);
    if (!exp && !v("no") && !pend.k && !old?.f) return err("اكتب تاريخ الانتهاء أو الرقم، أو حط صورة."); o = { t, no: v("no"), exp, n: v("n") }; act = "staff_doc"; to = t + (old && (old.exp || "") !== exp ? `، ${old.exp || "بدون تاريخ"} صار ${exp || "بدون تاريخ"}` : exp ? "، بتخلص " + exp : "");
  } else if (K.k === "g") {
    if (!v("t")) return err("اكتب شو استلم."); if (!(q > 0)) return err("العدد لازم يكون رقم."); if (!v("d")) return err("حدد إيمتى استلم."); o = { t: v("t"), q, d: v("d"), n: v("n"), ...(old ? {} : { rd: "", rs: "", rn: "" }) }; act = "staff_item"; to = `${old ? "عدّل" : "استلم"} ${gvTxt(o)}`;
  } else if (K.k === "r") {
    const all = old.q || 1; if (!(q > 0) || q > all) return err(`معه ${num(all)}. اكتب كم رجّع منهم.`); if (!v("d")) return err("حدد إيمتى رجّعها."); const r = { rd: v("d"), rs: K.v, rn: v("n"), rby: me.name, ruid: me.uid };
    // رجّع قسم منهم: الباقي بيضل بعهدته، واللي رجع بيصير سطر لحاله
    if (q < all) { o = { q: n3(all - q) }; more[uid()] = { ...old, q, ...r } } else o = r; act = "staff_item"; to = `رجّع ${gvTxt({ ...old, q })}، ${GST[K.v]}`;
  } else { const d = v("d"); if (!d || d > today()) return err("حدد تاريخ الإنذار."); o = { d, k: K.v, n: v("n"), ...(old && old.k === K.v && old.d === d ? {} : { c: wCnt(x, K.v, d) }) }; act = "staff_warn"; to = `إنذار خطي ${d}، غياب ${WK[K.v]}` }
  const p = K.k === "d" || K.k === "w" ? await prep($("kform"), "k", "ما زبطت الصورة") : undefined; if (p === null) return err("ما زبطت الصورة. جرّب غيرها، أو احفظ بدونها.");
  if (K.k !== "r") Object.assign(o, old ? { eby: me.name, eat: Date.now() } : { f: "", ...by });
  const run = ph => { const w = writeBatch(fs), z = { ...o }; if (ph) { z.f = "sd_" + uid(); fileCache[z.f] = p.data; w.set(dc("sdocs", z.f), { sid: x.id, data: p.data, ...by }); if (old?.f) w.delete(dc("sdocs", old.f)) } w.set(dc("staffp", "x_" + x.id), { [S]: { [id]: z, ...more } }, { merge: true }); logOp(w, act, { title: x.name, to: to.slice(0, 300) }); return w.commit() };
  // الصور بدها القواعد الجديدة. إذا لسا ما انتشرت، المعلومات بتنحفظ بدون الصورة حتى ما يضيع اللي انكتب
  run(!!p).catch(er => p && /permission/i.test(er.code || "") ? run(false).then(() => toast("انحفظت بدون الصورة", lvl() >= 3 ? "انشر القواعد الجديدة (Rules) بـ Firebase، وبعدها ضيف الصورة" : "خبّر المدير ينشر القواعد الجديدة")) : Promise.reject(er)).catch(er => fail("ما انحفظ ملف الموظف", er));
  if (again) { ["t", "n"].forEach(i => $("k_" + i).value = ""); $("k_q").value = "1"; kChips(); toast("🧰 انضافت", `${gvTxt(o)}، ${x.name}`); return $("k_t").focus() }
  $("kdlg").classList.remove("on");
};
/* ---------- ملف إكسل ---------- */
// ملف xlsx بسيط بدون مكتبات: مجلد zip بدون ضغط، وأوراق من اليمين لليسار. sheets = [[الاسم، الأسطر]]
const xlsx = (name, rows) => xlsxAll([[name, rows]]);
function xlsxAll(sheets) {
  const X = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, ""), A = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + i % 26), H = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`, N = "http://schemas.openxmlformats.org/", R = N + "officeDocument/2006/relationships";
  const F = {
    "[Content_Types].xml": `${H}<Types xmlns="${N}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${H}<Relationships xmlns="${N}package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${H}<workbook xmlns="${N}spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${sheets.map(([n], i) => `<sheet name="${X(n).slice(0, 31)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${H}<Relationships xmlns="${N}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`
  };
  sheets.forEach(([, rows], k) => {
    const W = rows[0].map((_, i) => Math.min(40, 4 + rows.reduce((m, r) => Math.max(m, String(r[i] ?? "").length), 0)));
    F[`xl/worksheets/sheet${k + 1}.xml`] = `${H}<worksheet xmlns="${N}spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"${k ? "" : ` tabSelected="1"`}/></sheetViews><cols>${W.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, i) => typeof v === "number" ? `<c r="${A(i)}${y + 1}"><v>${v}</v></c>` : `<c r="${A(i)}${y + 1}" t="inlineStr"><is><t xml:space="preserve">${X(v ?? "")}</t></is></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`;
  });
  const TB = Array.from({ length: 256 }, (_, c) => { for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); return c }), crc = b => { let c = -1; for (const x of b) c = c >>> 8 ^ TB[(c ^ x) & 255]; return (c ^ -1) >>> 0 }, T = new TextEncoder(), out = [], dir = []; let off = 0;
  const le = (...p) => { const a = []; p.forEach(([n, s]) => { for (let i = 0; i < s; i++) a.push(n >>> 8 * i & 255) }); return new Uint8Array(a) };
  for (const [n, s] of Object.entries(F)) { const nb = T.encode(n), d = T.encode(s), c = crc(d), h = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x5A21, 2], [c, 4], [d.length, 4], [d.length, 4], [nb.length, 2], [0, 2]]; const l = le([0x04034b50, 4], ...h); out.push(l, nb, d); dir.push(le([0x02014b50, 4], [20, 2], ...h, [0, 2], [0, 2], [0, 2], [0, 4], [off, 4]), nb); off += l.length + nb.length + d.length }
  const ds = dir.reduce((s, x) => s + x.length, 0), n = dir.length / 2; return new Blob([...out, ...dir, le([0x06054b50, 4], [0, 2], [0, 2], [n, 2], [n, 2], [ds, 4], [off, 4], [0, 2])], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function giveFile(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (matchMedia("(pointer:coarse)").matches && navigator.canShare?.({ files: [f] })) try { return await navigator.share({ files: [f] }) } catch (e) { if (e.name === "AbortError") return }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function hrExport() {
  const mo = hrDay.slice(0, 7), [l] = monRows(), N = (a, b) => b ? Math.round(1000 * a / b) / 10 : "", row = (n, g, j, c) => [n, g, j, N(c.P, expc(c)), N(c.A, expc(c)), N(c.E, expc(c)), N(c.U, expc(c)), N(c.V, expc(c)), c.p + c.l, c.l, c.a, c.e, c.u, c.v, Math.round(c.w / 36e4) / 10, Math.round(c.lm / 6e4)];
  return giveFile(xlsx("دوام " + mo, [["الموظف", "القسم", "الوظيفة", "نسبة الدوام %", "نسبة الغياب %", "غياب مبرر %", "غياب غير مبرر %", "نسبة الإجازات %", "أيام الحضور", "منها تأخير", "أيام الغياب", "منها مبرر", "منها غير مبرر", "إجازة", "ساعات الشغل", "دقايق تأخير وخروج بكير"], ...l.map(x => row(x.name, x.grp || "", x.job || "", x.c)), row("المجموع", "", "", addC(l.map(x => x.c)))]), `دوام-${mo}.xlsx`);
}
/* ---------- نسخة إكسل كاملة (للمدير) ---------- */
// بتنقرا من السيرفر مرة وحدة لما ينكبس الزر. الصور والتسجيلات ما بتدخل بالملف
const XMAX = 10000;
let xfile = null;
async function backup(months) {
  const td = today(), n0 = dOf(td), from = months ? iso(new Date(n0.getFullYear(), n0.getMonth() - months + 1, 1, 12)) : "", t0 = from ? new Date(+from.slice(0, 4), from.slice(5, 7) - 1, 1).getTime() : 0;
  const all = (c, ...q) => getDocsFromServer(query(col(c), ...q)).then(s => { count(s); return s.docs.map(d => ({ id: d.id, ...d.data() })) }), soft = p => p.catch(e => { if (/permission/i.test(e.code || "")) return null; throw e });
  const recent = c => all(c, where("at", ">=", t0), orderBy("at", "desc"), limit(XMAX));
  const [T0, M, S0, P0, A0, L0, Z0, R0] = await Promise.all([recent("tasks"), recent("messages"), soft(all("staff")), soft(all("staffp")), soft(all("attend", where("day", ">=", from || "2000"), where("day", "<", "a"), orderBy("day"), limit(XMAX))), soft(all("leaves")), soft(all("buyp", orderBy("at", "desc"), limit(XMAX))), soft(all("prod", where("day", ">=", from || "2000"), orderBy("day"), limit(XMAX)))]);
  // المهام المفتوحة بتدخل كلها، حتى لو انعملت قبل المدة المختارة
  const T = [...T0, ...tasks.filter(t => (t.status === "todo" || t.status === "doing") && !T0.some(x => x.id === t.id))];
  const G = T.filter(t => isBuy(t) && t.status !== "deleted"), Z = Object.fromEntries((Z0 || []).map(x => [x.id, x])), plain = s => s.replace(/^\S+ /, "");
  const dt = ms => ms ? iso(new Date(ms)) + " " + hm(ms) : "", stt = t => t.status === "deleted" ? "محذوفة" : isLater(t) ? "مجدولة" : t.status === "doing" && t.reviewAt ? "بانتظار التأكيد" : words(t.dept)[SI[t.status]] || "", mx = new Map(M.map(m => [m.id, m])), tx = new Map(T.map(t => [t.id, t]));
  const S = S0 || [], priv = Object.fromEntries((P0 || []).map(x => [x.id, x])), A1 = A0 || [], L = (L0 || []).filter(v => !from || v.to >= from), sn = id => S.find(x => x.id === id), XF = k => sortSt([...S]).flatMap(x => ents((priv["x_" + x.id] || {})[k]).map(v => [x, v])), K = q => isAbs(q) ? "غايب" : ATT[q]?.[1] || "";
  const sheets = [
    ["المهام", [["المهمة", "المحادثة", "الحالة", "الأولوية", "المسؤول", "آخر موعد", "بتظهر بتاريخ", "التكرار", "طلبها", "تاريخ الطلب", "بلّش فيها", "وقت البداية", "أنهاها", "وقت الإنهاء", "حذفها"], ...T.filter(t => !G.includes(t)).map(t => [t.title, chName(t.dept), stt(t), PR[t.prio] || "", t.who || "", t.due || "", t.showAt || "", REP[t.rep] || "", t.by || "", dt(t.at), t.startBy || "", dt(t.startAt), t.doneBy || "", dt(t.doneAt), t.deletedBy || ""])]],
    ["المشتريات", [["البند", "الفئة", "العدد", "الوحدة", "وصل", "باقي", "الحالة", "عاجل", "لقسم", "السبب أو الماكينة", "ملاحظات", "طلبها", "تاريخ الطلب", "المورد", "موعد الباقي", "تسكّر", "سكّره"], ...G.map(t => [t.title, t.cat || "", t.qty || "", t.unit || "", got(t), t.qty ? left(t) : "", plain(BST[bst(t)]), t.prio >= 3 ? "عاجل" : "", t.forD || "", t.why || "", t.note || "", t.by || "", dt(t.at), [...new Set([t.sup, ...rcs(t).map(r => r.x ? "" : r.sup)].filter(Boolean))].join("، "), t.status === "done" ? "" : t.eta || "", dt(t.doneAt), t.doneBy || ""])]],
    ["استلام المشتريات", [["الوقت", "البند", "العدد", "النوع", "المورد", "مين استلم", "سجّلها", "ملاحظة", "السعر", "العملة"], ...G.flatMap(t => rcs(t).map(r => [dt(r.at), t.title, r.q, r.x ? "مشطوب، شطبه " + r.x : r.q < 0 ? "مرتجع" + (r.why ? "، " + r.why : "") : "استلام", r.sup || "", r.who || "", r.by, r.n || "", Z[r.id]?.price || "", Z[r.id]?.price ? Z[r.id].cur : ""]))]],
    ["الرسائل", [["الوقت", "المحادثة", "مين كتب", "الرسالة", "رد على"], ...M.map(m => [dt(m.at), chName(m.ch), m.who, m.deleted ? "محذوفة" : label(m), !m.parent ? "" : m.parent.startsWith("t_") ? m.ttl || tx.get(m.parent.slice(2))?.title || "مهمة" : (x => !x ? "رسالة أقدم" : x.deleted ? "رسالة محذوفة" : label(x).slice(0, 200))(mx.get(m.parent))])]],
    ["حسابات التطبيق", [["الاسم", "اليوزر نيم", "الدور", "الحالة"], ...Object.values(users).map(u => [u.name, u.username, RL[u.role] || "", u.active ? "فعّال" : "موقوف"])]]
  ];
  if (S0 && P0 && A0 && L0) sheets.splice(4, 0,
    ["الموظفين", [["الاسم", "الوظيفة", "القسم", "الموبايل", "تاريخ البدء", "نهاية العقد", "ملاحظة", "الحالة", "الوردية"], ...sortSt([...S]).map(x => [x.name, x.job || "", x.grp || "", priv[x.id]?.phone || "", x.start || "", priv[x.id]?.end || "", priv[x.id]?.note || "", x.on === false ? "ترك العمل " + (x.left || "") : "عم يشتغل", shGet(x.sh)?.name || ""])]],
    ["الدوام", [["التاريخ", "اليوم", "الموظف", "القسم", "الحالة", "الغياب", "السبب", "دخول", "خروج", "الوردية"], ...A1.flatMap(D => Object.entries(D.m || {}).filter(([id, q]) => K(q) && sn(id)).map(([id, q]) => [D.day, WD[dOf(D.day).getDay()], sn(id).name, sn(id).grp || "", K(q), q === "a" ? "ما تحدد" : ABS[q] || "", D.n?.[id] || "", D.t?.[id]?.i ? hm(D.t[id].i) : "", D.t?.[id]?.o ? hm(D.t[id].o) : "", shGet(D.s?.[id] || sn(id).sh)?.name || ""]))]],
    ["ملاحظات المشرف", [["التاريخ", "الموظف", "الملاحظة", "كتبها"], ...A1.flatMap(D => notesOf(D).map(n => [D.day, n.s ? sn(n.s)?.name || "موظف" : "اليوم كله", noteTxt(n), n.by || ""]))]],
    ["الإجازات", [["الموظف", "النوع", "من", "لـ", "عدد الأيام", "الحالة", "مين قرر", "ملاحظة"], ...L.sort((a, b) => b.from.localeCompare(a.from)).map(v => [v.name, LV[v.type] || "", v.from, v.to, v.days, (LVS[v.status] || "").replace(/^\S+ (?=.)/, m => /[\u0600-\u06ff]/.test(m) ? m : ""), v.decBy || "", v.note || ""])]],
    ["وثائق الموظفين", [["الموظف", "الوثيقة", "الرقم", "بتخلص بتاريخ", "ملاحظة", "في صورة", "سجّلها"], ...XF("d").map(([x, v]) => [x.name, v.t || "", v.no || "", v.exp || "", v.n || "", v.f ? "نعم" : "", v.by || ""])]],
    ["العهدة", [["الموظف", "شو استلم", "العدد", "إيمتى استلم", "ملاحظة", "إيمتى رجّع", "كيف رجعت", "ملاحظة الترجيع", "سجّلها"], ...XF("g").map(([x, v]) => [x.name, v.t || "", v.q || 1, v.d || "", v.n || "", v.rd || "", v.rd ? GST[v.rs] || "" : "", v.rn || "", v.by || ""])]],
    ["الإنذارات", [["الموظف", "التاريخ", "نوع الغياب", "كم يوم كان", "ملاحظة", "سجّله"], ...XF("w").map(([x, v]) => [x.name, v.d || "", WK[v.k] || "", v.c || 0, v.n || "", v.by || ""])]]);
  if (R0) sheets.splice(sheets.length - 1, 0, ["الإنتاج", [PXH, ...pRows(R0)]], ...(R0.some(D => ents(D.l).some(v => v.g)) ? [["إنتاج الماكينات", [PMH, ...pmXls(R0)]]] : []));
  return { blob: xlsxAll(sheets), txt: `${T.length - G.length} مهمة، ${G.length} طلب شراء، ${M.length} رسالة${S0 ? `، ${S.length} موظف` : ""}`, cut: [T0, M, A1].some(l => l.length >= XMAX), hr: !!(S0 && P0 && A0 && L0), pr: !!R0 };
}
$("xper").onchange = () => { xfile = null; $("xgo").innerHTML = I("⬇️ جهّز الملف"); $("xst").textContent = "" };
$("xgo").onclick = async () => {
  const b = $("xgo"), say = t => $("xst").textContent = t;
  if (xfile) return giveFile(...xfile);
  b.disabled = true; say("⏳ عم جهّز الملف. إذا البيانات كتيرة بياخد شوي…");
  try {
    const f = FID, x = await backup(+$("xper").value); if (f !== FID || !me) return;
    const file = [x.blob, `نسخة-${(facs.find(z => z.id === FID)?.name || "المعمل").replace(/[\\/:*?"<>|\s]+/g, "-")}-${today()}.xlsx`];
    say(`✓ الملف جاهز: ${x.txt}.${x.cut ? " البيانات كتيرة، فنزل أحدث 10,000 سطر من كل نوع." : ""}${x.hr ? "" : " بيانات الموارد البشرية ما نزلت، تأكد إنك نشرت القواعد (Rules)."}${x.pr ? "" : " ورقة الإنتاج ما نزلت، تأكد إنك نشرت القواعد الجديدة (Rules)."}`);
    // عالتلفون الحفظ بيشتغل بس مع كبسة جديدة
    if (matchMedia("(pointer:coarse)").matches) { xfile = file; b.textContent = "📤 احفظ الملف" } else await giveFile(...file);
  } catch (e) { console.error("excel", e); say(/unavailable|offline|network/i.test((e.code || "") + e.message) ? "ما في نت. النسخة بدها إنترنت، جرّب بعد شوي." : /permission/i.test(e.code || "") ? "ما عندك صلاحية." : "ما زبط الملف: " + (e.message || e)) }
  finally { b.disabled = false }
};
/* ---------- ربط الموارد بالإدارة ---------- */
let hrd = false, shd = [];
const HN = ["l1", "l2", "l3", "gr", "da", "a1", "a2", "a3", "a4"];
function drawASh() { $("hrsh").innerHTML = shd.map((s, i) => `<div class="arow" data-i="${i}"><input class="nm" data-f="name" value="${esc(s.name)}" aria-label="اسم الدوام" maxlength="30"><label class="tm">من <input type="time" data-f="from" value="${esc(s.from)}"></label><label class="tm">لـ <input type="time" data-f="to" value="${esc(s.to)}"></label><button type="button" class="ic" data-x="del" aria-label="حذف">🗑</button></div>`).join("") }
function drawAHr() {
  if (!me || lvl() < 3) return; $("hr_phl").hidden = !gateOn(); const c = hrCfg(), who = k => Object.values(users).filter(u => u.active && u.role < 3 && permOf(u, k)).map(u => u.name).join("، ") || (k === "gate" ? "ما في، وهي اختيارية" : "المدراء بس");
  if (!hrd) { $("hroff").innerHTML = WD.map((d, i) => `<label class="pk"><input type="checkbox" value="${i}" ${c.off.includes(i) ? "checked" : ""}> ${d}</label>`).join(""); HN.forEach(k => $("hr_" + k).value = c[k]); $("hr_hol").value = c.hol.join("\n"); $("hr_dt").value = c.dt.join("\n"); $("hr_gt").value = c.gt.join("\n"); $("hr_ph").checked = c.ph; shd = clone(c.sh); drawASh() }
  $("hrwho").innerHTML = HRP.map(([k, l]) => `<li><b>${I(l)}:</b> ${esc(who(k))}</li>`).join("");
}
const hrTouch = () => { hrd = true; $("hrdirty").textContent = "في تغييرات ما انحفظت" };
$("hrsh").addEventListener("input", e => { const r = e.target.closest("[data-i]"); if (r) shd[+r.dataset.i][e.target.dataset.f] = e.target.value });
$("hrsh").onclick = e => { const b = e.target.closest("[data-x]"); if (!b || shd.length < 2 || !twoTap(b, "متأكد؟")) return; shd.splice(+b.closest("[data-i]").dataset.i, 1); hrTouch(); drawASh() };
$("hraddsh").onclick = () => { shd.push({ id: "s" + uid(), name: "دوام جديد", from: "08:00", to: "16:00" }); hrTouch(); drawASh() };
$("ahr").addEventListener("input", hrTouch);
$("hrsave").onclick = () => {
  const n = (k, mx) => Math.max(0, Math.min(mx, +digits($("hr_" + k).value).replace("٫", ".") || 0)), hol = $("hr_hol").value.split("\n").map(l => digits(l).trim()).filter(Boolean), bad = hol.find(l => !/^\d{4}-\d{2}-\d{2}/.test(l)); if (bad) return $("hrdirty").textContent = `سطر العطلة "${bad.slice(0, 30)}" لازم يبلّش بتاريخ متل 2027-01-01`;
  const tl = (i, d) => { const l = [...new Set($(i).value.split("\n").map(x => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 30); return l.length ? l : d };
  const sh = shd.filter(s => s.from && s.to && s.from !== s.to).map(s => ({ ...s, name: s.name.trim() || "دوام" })), w = writeBatch(fs);
  const hr0 = hrCfg(), hr1 = { off: [...$("hroff").querySelectorAll("input:checked")].map(i => +i.value), l1: n("l1", 365), l2: n("l2", 365), l3: n("l3", 365), gr: n("gr", 240), hol: hol.slice(0, 60), ph: $("hr_ph").checked, sh: sh.length ? sh : SHD, da: n("da", 365), a1: n("a1", 365), a2: n("a2", 365), a3: n("a3", 365), a4: n("a4", 365), dt: tl("hr_dt", DTY), gt: tl("hr_gt", GTY) };
  const HL = { off: ["العطلة", v => v.map(i => WD[i]).join(" و") || "بدون"], sh: ["الورديات", v => v.map(s => `${s.name} ${s.from}-${s.to}`).join(" و")], gr: ["التأخير بعد"], hol: ["العطل الرسمية", v => v.length], l1: ["إجازة أول 5 سنين"], l2: ["إجازة 5-10"], l3: ["إجازة فوق 10"], da: ["تنبيه الوثائق"], dt: ["أنواع الوثائق", v => v.length], gt: ["العهدة", v => v.length], a1: ["إنذار متفرقة"], a2: ["إنذار متصلة"], a3: ["فصل متفرقة"], a4: ["فصل متصلة"] };
  const to = Object.entries(HL).filter(([k]) => JSON.stringify(hr0[k]) !== JSON.stringify(hr1[k])).map(([k, [t, f = v => v]]) => `${t}: ${f(hr0[k])} صار ${f(hr1[k])}`).join("، ");
  w.update(dc("config", "main"), { hr: hr1, lg: logOp(w, "hr_cfg", { to }) }); hrd = false; $("hrdirty").textContent = "";
  w.commit().catch(e => fail("ما انحفظت الإعدادات", e)); toast("✓ انحفظت الإعدادات", "الموارد البشرية");
};
/* ---------- شاشة الباب ---------- */
// حساب عنده صلاحية "شاشة الباب" ما بيشوف غير هالشاشة. بتشتغل بدون نت، والتسجيلات بتنبعت لما يرجع
const isGate = () => !!me && lvl() < 3 && perm("gate");
let gOn = false, gSt = [], gPins = {}, gAtt = {}, gPin = "", gWho = null, gTimer = 0, gCode = "", gPrev = "", gSubs = [], gTick = 0, gRot = 0, gDay = "", gDone = new Set(), gPend = [], gReady = {}, gOffTap = 0;
function gateStop() { if (!gOn) return; gOn = false; gSubs.forEach(f => f()); gSubs = []; clearInterval(gTick); clearInterval(gRot); clearTimeout(gTimer); gPin = ""; gWho = null; gCode = gPrev = ""; gReady = {}; gPend = []; $("gatev").hidden = true }
function gateStart() {
  if (gOn) return; gOn = true; $("gatev").hidden = false; const err = e => { if (!/permission/i.test(e.code || "")) fail("خطأ بشاشة الباب", e) };
  gSubs = [onSnapshot(col("staff"), s => { count(s); gSt = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.on !== false); gReady.s = 1; gQueue() }, err),
  onSnapshot(col("pins"), s => { count(s); gPins = Object.fromEntries(s.docs.map(d => [d.data().pin, d.id])); gReady.p = 1; drawGate() }, err),
  onSnapshot(query(col("punch"), where("done", "==", false)), s => { count(s); gPend = s.docs.filter(d => d.data().at && !gDone.has(d.id)).map(d => ({ id: d.id, ...d.data() })); gQueue() }, err)];
  gAttSub(); gTick = setInterval(() => { gAttSub(); drawGate() }, 1000); gRot = setInterval(gRotate, 60000); gRotate(); drawGate();
  navigator.wakeLock?.request("screen").catch(() => { });
}
document.addEventListener("visibilitychange", () => { if (gOn && !document.hidden) { navigator.wakeLock?.request("screen").catch(() => { }); gRotate() } });
function gAttSub() { const d = today(); if (gDay === d && gSubs.length > 3) return; gDay = d; gClock(); gSubs[3]?.(); gReady.a = 0; gSubs[3] = onSnapshot(query(col("attend"), where("day", "in", [addDays(d, -1), d, addDays(d, 1)])), s => { count(s); gAtt = Object.fromEntries(s.docs.map(x => [x.id, x.data()])); gReady.a = 1; gQueue() }, () => { }) }
// ساعة الجهاز لازم تكون مظبوطة، فمنقارنها بساعة الموقع
let gSkew = 0; async function gClock() { try { const r = await fetch("manifest.webmanifest?t=" + Date.now(), { method: "HEAD", cache: "no-store" }), d = Date.parse(r.headers.get("date")); gSkew = d ? Date.now() - d : 0 } catch { } drawGate() }
// رقم جديد كل دقيقة، حتى ما يقدر حدا يسجّل من البيت
async function gRotate() {
  if (!gOn || !hrCfg().ph) return; if (!navigator.onLine) { gCode = ""; return drawGate() }
  const c = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000), p = gCode; let late = setTimeout(() => { gCode = ""; drawGate() }, 8000);
  try { await setDoc(dc("gate", "now"), { code: c, prev: p, at: serverTimestamp(), uid: me.uid }); clearTimeout(late); if (gOn) { gCode = c; drawGate() } } catch { clearTimeout(late); gCode = ""; drawGate() }
}
function gApply(x, now, pid) {
  const r = punchPlan(x, now, gAtt), w = writeBatch(fs);
  if (r.f) { const v = { day: r.day, mo: r.day.slice(0, 7), t: { [x.id]: r.f.t }, ...(r.f.m ? { m: { [x.id]: r.f.m } } : {}), by: me.name, uid: me.uid, at: Date.now() }; w.set(dc("attend", r.day), v, { merge: true }) }
  const o = { done: true, res: r.res, t: r.t, late: r.late || 0 }; if (pid) w.update(dc("punch", pid), o); else if (x.uid && r.f) w.set(dc("punch", uid()), { sid: x.id, uid: x.uid, name: x.name, code: "", at: serverTimestamp(), mo: iso(new Date(now)).slice(0, 7), ...o });
  if (r.f || pid) w.commit().catch(e => fail("ما انحفظ التسجيل", e)); return r;
}
// اللي سجّلوا من تلفوناتهم: شاشة الباب بتأكد طلبهم، واحد واحد حسب الوقت
function gQueue() {
  drawGate(); if (!gOn || !gReady.s || !gReady.a) return; const p = [...gPend].sort((a, b) => a.at.toMillis() - b.at.toMillis()).find(p => !gDone.has(p.id)); if (!p) return; gDone.add(p.id);
  const x = gSt.find(s => s.id === p.sid && s.uid === p.uid); if (!x) return updateDoc(dc("punch", p.id), { done: true, res: "bad", t: p.at.toMillis(), late: 0 }).catch(() => { }), void setTimeout(gQueue);
  gMsg(x, gApply(x, p.at.toMillis(), p.id), true); setTimeout(gQueue, 50);
}
const GM = { in: "أهلاً", back: "أهلاً من جديد", out: "مع السلامة", dup: "مسجّل من شوي" };
function gMsg(x, r, ph) {
  const t = { in: `تسجّل دخولك <bdi>${hm(r.t)}</bdi>${r.late ? ` · متأخر ${dur(r.late)}` : ""}`, back: `تسجّلت رجعتك <bdi>${hm(r.t)}</bdi>`, out: `تسجّل خروجك <bdi>${hm(r.t)}</bdi> · اشتغلت ${dur(r.work || 0)}`, dup: `آخر تسجيل <bdi>${hm(r.t)}</bdi>` }[r.res] || "";
  const h = `<div class="gm ${r.res}"><b>${GM[r.res] || ""} ${esc(x.name)}</b><span>${t}</span></div>`; if (ph) { $("gphone").innerHTML = "📱 " + h; clearTimeout(gMsg.t); gMsg.t = setTimeout(() => $("gphone").innerHTML = "", 6000); return } $("gbox").innerHTML = h; gHold = true; clearTimeout(gTimer); gTimer = setTimeout(gReset, 3500);
}
let gHold = false; function gReset() { gPin = ""; gWho = null; gHold = false; clearTimeout(gTimer); drawGate(true) }
function drawGate(force) {
  if (!gOn) return; const n = new Date(); $("gclock").textContent = hm(n); $("gdate").textContent = `${WD[n.getDay()]} ${n.getDate()} ${MON[n.getMonth()]}`; $("gcode").innerHTML = hrCfg().ph ? gCode ? `من تلفونك، اكتب هالرقم: <b dir="ltr">${gCode}</b>` : "ما في نت: سجّل برقمك السري من هون" : "";
  $("gwarn").textContent = Math.abs(gSkew) > 12e4 ? "⚠️ ساعة الجهاز غلط. ظبطها على الوقت التلقائي." : ""; const k = gPin + (gWho?.id || "") + (gHold ? "h" : "") + !!(gReady.s && gReady.p && gReady.a); if (!force && drawGate.k === k) return; drawGate.k = k; if (gHold) return;
  if (!(gReady.s && gReady.p && gReady.a)) { $("gbox").innerHTML = `<p>⏳ جاري التحميل…</p>`; return }
  if (gWho) { const r = punchPlan(gWho, Date.now(), gAtt); $("gbox").innerHTML = `<p class="gn">${esc(gWho.name)}</p><button type="button" class="gb ${r.res === "out" ? "out" : ""}" data-ok="1">${r.res === "out" ? "🚪 تسجيل خروج" : "✅ تسجيل دخول"}</button><button type="button" class="ghost" data-c="1">مش أنا</button>`; return }
  $("gbox").innerHTML = `<p>اكتب رقمك السري</p><div class="gd" aria-label="${gPin.length} من 4">${[0, 1, 2, 3].map(i => `<i class="${i < gPin.length ? "on" : ""}"></i>`).join("")}</div><div class="gk">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "c", 0, "b"].map(v => `<button type="button" ${v === "c" ? `data-c="1" aria-label="مسح"` : v === "b" ? `data-b="1" aria-label="رجوع"` : `data-n="${v}"`}>${v === "c" ? "✕" : v === "b" ? "⌫" : v}</button>`).join("")}</div>`;
}
function gKey(n) { if (gHold || gWho || gPin.length > 3) return; gPin += n; clearTimeout(gTimer); gTimer = setTimeout(gReset, 12000); if (gPin.length === 4) { const x = gSt.find(s => s.id === gPins[gPin]); if (x) gWho = x; else { gHold = true; $("gbox").innerHTML = `<div class="gm bad"><b>الرقم غلط</b><span>جرّب مرة تانية أو اسأل الإدارة</span></div>`; gTimer = (clearTimeout(gTimer), setTimeout(gReset, 2000)) } } drawGate() }
$("gbox").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.n) return gKey(b.dataset.n); if (b.dataset.b) { gPin = gPin.slice(0, -1); return drawGate() } if (b.dataset.c) return gReset(); if (b.dataset.ok && gWho) { const x = gWho; gMsg(x, gApply(x, Date.now())) } };
document.addEventListener("keydown", e => { if (!gOn || $("pdlg")?.classList.contains("on")) return; if (/^\d$/.test(e.key)) gKey(e.key); else if (e.key === "Backspace") { gPin = gPin.slice(0, -1); drawGate() } else if (e.key === "Escape") gReset(); else if (e.key === "Enter" && gWho) $("gbox").querySelector("[data-ok]")?.click() });
// الخروج من الشاشة مخفي حتى ما حدا يسكّرها بالغلط: 5 كبسات عالساعة
$("gclock").onclick = () => { gOffTap++; clearTimeout($("gclock").t); $("gclock").t = setTimeout(() => gOffTap = 0, 2500); if (gOffTap >= 5) { gOffTap = 0; $("gout").hidden = false; setTimeout(() => $("gout").hidden = true, 6000) } };
$("gout").onclick = () => $("logout").click();
$("gfull").onclick = () => document.documentElement.requestFullscreen?.().catch(() => { });

/* ================= المعمل اليوم ================= */
// للمدير وهو برا: كل شي مهم بشاشة وحدة. ما إلها بيانات لحالها، بتقرا نفس المهام والحضور
let tatt = {}; const todMore = new Set();
const tdSub = () => { const td = today(); hrSub("tday", FID + td, query(col("attend"), where("day", "in", [addDays(td, -1), td])), l => tatt = Object.fromEntries(l.map(x => [x.id, x]))) };
const nDays = n => n === 1 ? "يوم" : n === 2 ? "يومين" : n <= 10 ? n + " أيام" : n + " يوم";
function drawToday() {
  const mgr = lvl() >= 3, on = $("today").classList.contains("on"); $("todtab").hidden = !mgr;
  if (!on) return; if (!mgr) return show("chats");
  const pr = todV === "prod", dd = dOf(today()), tg = `<div class="thd"><div><h2>${pr ? "ورقة الإنتاج" : "اليوم"}</h2>${pr ? "" : `<p>${WD[dd.getDay()]} ${dd.getDate()} ${MON[dd.getMonth()]}</p>`}</div><button type="button" class="ghost" data-tv="${pr ? "" : "prod"}">${pr ? ic("factory") + " المعمل اليوم" : ic("scale") + " ورقة الإنتاج"}</button></div>`;
  if (todV === "prod") { $("todbody").innerHTML = tg + prodHtml(true); return }
  const td = today(), y = addDays(td, -1), d = dOf(td), d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  hrSub("staff", FID, col("staff"), l => staff = l); tdSub(); privSub(); absLoad(); subPday();
  // المهام
  const open = tasks.filter(t => seeDept(t.dept) && !isBuy(t) && (t.status === "todo" || t.status === "doing") && !isLater(t)), rev = open.filter(t => t.status === "doing" && t.reviewAt).sort((a, b) => a.reviewAt - b.reviewAt);
  const late = open.filter(t => t.due && t.due < td && !rev.includes(t)).sort((a, b) => a.due.localeCompare(b.due)), now = open.filter(t => t.due === td && !rev.includes(t)).sort((a, b) => b.prio - a.prio), none = open.filter(t => !t.whoUid).length;
  const done = tasks.filter(t => t.status === "done" && !isBuy(t) && t.doneAt >= d0).sort((a, b) => b.doneAt - a.doneAt), full = CH.some(c => done.filter(t => t.dept === c[0]).length >= DONE_PAGE);
  const row = (t, s) => `<button type="button" class="res" data-task="${esc(t.id)}"><b>${esc(t.title)}</b><small>${[esc(chName(t.dept)), t.who ? ic("user") + " " + esc(t.who) : ic("user") + " بدون مسؤول", s].filter(Boolean).join(" · ")}</small></button>`;
  const list = (k, h, l, f) => l.length ? `<h3 class="ph">${I(h)} (${l.length})</h3>${(todMore.has(k) ? l : l.slice(0, 5)).map(f).join("")}${l.length > 5 && !todMore.has(k) ? `<button type="button" class="ghost" data-more="${k}">عرض الكل (${l.length})</button>` : ""}` : "";
  // الحضور
  const err = hrSubs.staff?.err || hrSubs.tday?.err, ready = hrOk.staff && hrOk.tday, W = working(td), D = tatt[td], m = D?.m || {}, n = q => W.filter(x => m[x.id] === q).length, here = n("p") + n("l"), ab = W.filter(x => isAbs(m[x.id])), un = W.filter(x => !m[x.id]).length, lt = W.filter(x => m[x.id] === "l"), vac = W.filter(x => m[x.id] === "v");
  const why = x => { const q = m[x.id]; return q === "a" ? "لسا ما تحدد" : ABS[q] + (q === "e" && D.n?.[x.id] ? "، " + D.n[x.id] : "") }, line = (t, l, f = x => esc(x.name)) => l.length ? `<p><b>${t}:</b> ${l.map(f).join("، ")}</p>` : "";
  const yw = working(y), ym = tatt[y]?.m || {}, yab = yw.filter(x => isAbs(ym[x.id])).length, yh = yw.filter(x => ym[x.id] === "p" || ym[x.id] === "l").length;
  const att0 = err ? `<p>ما قدرت أفتح بيانات الحضور. تأكد إنك نشرت القواعد (Rules) بـ Firebase.</p><button type="button" class="ghost" data-retry="1">🔄 جرّب مرة تانية</button>` : !ready ? `<p>⏳ جاري التحميل…</p>` : !staff.length ? `<p>ما في موظفين لسا.</p><button type="button" class="ghost" data-hr="staff">${ic("people")} ضيف الموظفين</button>`
    : `${isOff(td) ? `<p>اليوم عطلة.</p>` : ""}${un === W.length ? (isOff(td) ? "" : `<p class="askl">لسا ما انسجّل حضور اليوم.</p>`) : `<p><b>${here}</b> حاضر من ${W.length}${un ? `، وباقي ${un} ما انسجّلوا` : ""}</p>`}${shUse() ? shs().map(s => { const q = W.filter(x => shOf(x, td) === s.id), h = q.filter(x => m[x.id] === "p" || m[x.id] === "l").length, u = q.filter(x => !m[x.id]).length; return !q.length ? "" : `<p><b>${esc(s.name)}:</b> ${u === q.length ? (Date.now() < shSpan(s, td)[0] ? `بتبلّش <bdi>${esc(s.from)}</bdi>` : "لسا ما انسجّلت") : `${h} حاضر من ${q.length}${u ? `، وباقي ${u}` : ""}`}</p>` }).join("") : ""}${line("❌ غايب", ab, x => `${esc(x.name)} <small>(${esc(why(x))})</small>`)}${line("⏰ متأخر", lt)}${line("🌴 إجازة", vac)}${yh + yab ? `<p class="mu">مبارح: ${yh} حاضر${yab ? `، ${yab} غايب` : ""}</p>` : ""}<button type="button" class="ghost" data-hr="att">${ic("cal")} افتح الدوام</button>`;
  const notes = k => { const l = notesOf(tatt[k]).map(x => x.s ? { ...x, x: `${stName(x.s) || "موظف"}: ${x.x || ""}` } : x); return l.length ? `<h3 class="ph">📝 ملاحظات المشرف ${k === td ? "اليوم" : "مبارح"} (${l.length})</h3>${notesHtml(l, true)}` : "" };
  // المشتريات: الناقص والمتأخر أول شي
  const bo = buys().filter(t => t.status !== "done"), bw = bWatch(), bnw = bo.filter(t => bst(t) === "new").length, bPart = bw.filter(t => ["part", "full"].includes(bst(t))).length, bLt = bw.filter(bLate).length;
  const buy0 = !bo.length ? "" : `<h3 class="ph">${ic("cart")} المشتريات (${bo.length})</h3><p class="okl">${[[bLt, "متأخر"], [bPart, "ناقص"], [bnw, "جديد"]].filter(x => x[0]).map(x => `<b>${x[0]}</b> ${x[1]}`).join(" · ") || "كلها قيد الشراء"}</p>${(todMore.has("buy") ? bw : bw.slice(0, 5)).map(t => `<button type="button" class="res" data-task="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(prog(t))}${bLate(t) ? ` · <span class="bad">${bLate(t)}</span>` : ""}${t.sup ? " · 🏪 " + esc(t.sup) : ""}</small></button>`).join("")}${bw.length > 5 && !todMore.has("buy") ? `<button type="button" class="ghost" data-more="buy">عرض الكل (${bw.length})</button>` : ""}<button type="button" class="ghost" data-bt="1">${ic("cart")} افتح المشتريات</button>`;
  const on0 = ready && W.length && un < W.length, tl = (i, n, t, sub, bad, at) => `<button type="button" class="tl" ${at}>${ic(i)}<span><b>${n}</b><span>${t}</span>${sub ? `<small class="${bad ? "bad" : ""}">${sub}</small>` : ""}</span></button>`;
  const oth = [rev.length && `<b>${rev.length}</b> ناطرة تأكيد`, done.length && `<b>${done.length + (full ? "+" : "")}</b> خلصت اليوم`].filter(Boolean).join(" · ");
  $("todbody").innerHTML = tg + `<div class="tls">${tl("userok", on0 ? here : "–", "حاضر", on0 ? `من ${W.length}` : ready && W.length ? "لسا ما انسجّل" : "", 0, 'data-hr="att"')}${tl("userno", on0 ? ab.length : "–", "غايب", on0 && lt.length ? `${lt.length} متأخر` : "", 0, 'data-hr="att"')}${tl("task", open.length, "مهام مفتوحة", late.length ? `${late.length} متأخرة` : "", 1, 'data-tk="1"')}${tl("cart", bo.length, "طلبات شراء", bLt ? `${bLt} متأخر` : "", 1, 'data-bt="1"')}</div>${oth ? `<p class="okl">${oth}</p>` : ""}
  ${lvNew.length ? `<button type="button" class="res al" data-hr="leave"><span>🌴</span><span><b>${lvNew.length === 1 ? "طلب إجازة" : lvNew.length + " طلبات إجازة"} بانتظار موافقتك</b><small>${lvNew.map(v => esc(v.name)).join("، ")}</small></span></button>` : ""}${alHtml(fileAl())}
  ${list("rev", "✋ ناطرة تأكيدك", rev, t => cardHtml(t))}
  <h3 class="ph">${ic("cal")} الحضور</h3><div class="pcard tod">${att0}</div>${notes(td)}${notes(y)}
  <h3 class="ph">${ic("scale")} الإنتاج</h3><div class="pcard tod">${prodToday()}</div>
  ${buy0}
  ${list("late", "⏰ مهام متأخرة", late, t => row(t, `<span class="bad">متأخرة ${nDays(dayDiff(t.due, td))}</span>`))}
  ${list("now", "📌 موعدها اليوم", now, t => row(t, t.status === "doing" ? "⏳ عم تنعمل" : ""))}
  ${none ? `<button type="button" class="res al" data-none="1"><span>${ic("user")} </span><span><b>${none === 1 ? "مهمة وحدة بدون مسؤول" : none <= 10 ? none + " مهام بدون مسؤول" : none + " مهمة بدون مسؤول"}</b><small>اكبس لتشوفها وتحدد المسؤول</small></span></button>` : ""}
  ${list("done", "✅ خلصت اليوم", done, t => row(t, t.doneBy ? "أنهاها " + esc(t.doneBy) : ""))}
  ${rev.length + late.length + now.length + none + done.length ? "" : `<p class="okl">ما في مهام متأخرة أو موعدها اليوم.</p>`}`;
}
$("todbody").onclick = e => {
  const b = e.target.closest("button"), d = b?.dataset; if (!b) return;
  if (d.id) return taskAct(e);
  if (d.a === "play") return playVoice(d.f);
  if ("tv" in d) { todV = d.tv; pDay = ""; pView = "day"; pmS = { ...pmS, g: "", f: "*" }; if (d.tv && prodCfg().g.length && !pmRows([pDoc(today())]).length && pmRows([pDoc(addDays(today(), -1))]).length) pDay = addDays(today(), -1); drawToday(); $("today").scrollTop = 0; return } if (prodTap(d)) return; if (d.al) return alGo(d.al);
  if (d.more) { todMore.add(d.more); return drawToday() }
  if (d.retry) { ["staff", "tday"].forEach(k => { if (hrSubs[k]?.err) { hrSubs[k].off(); delete hrSubs[k] } }); return drawToday() }
  if (d.bt) return show("buy"); if (d.tk) { $("fdept").value = ""; $("fwho").value = ""; show("tasks"); return drawTasks() }
  if (d.none) { $("fdept").value = ""; $("fwho").value = "none"; show("tasks"); return drawTasks() }
  if (d.hr) { hrSeg = d.hr; if (d.hr === "att") { attView = "day"; hrDay = today() } hrForce = true; return show("hr") }
  if (d.task) { const t = tasks.find(x => x.id === d.task); if (t) isBuy(t) ? goBuy(t) : openTask(t) }
};

/* ================= المشتريات ================= */
// المشتريات قسم لحاله مش محادثة: المدير بيعلّم مين بيشوفه من عند اسم كل شخص. طلب الشراء مهمة بهالقسم، ومعها: qty العدد، unit الوحدة، cat الفئة، forD لأي قسم، why السبب أو الماكينة، note ملاحظة، fileId صورة القطعة
// rc = سجل الاستلام {رقم: {q العدد (بالناقص = مرتجع)، by, uid, at، sup المورد، who مين استلم، n ملاحظة، f صورة، x = انشطبت}}
// الواصل هو مجموع السجل مش رقم لحاله، فإذا سجّل شخصين بنفس الوقت أو بدون نت ما بيضيع شي
// sup وeta = المورد وموعد اللي لسا ما وصل. end: "s" = انسكّر ناقص، "x" = ملغى
// buyp/{رقم الاستلام}: السعر والفاتورة. لحالهم حتى ما يقدر يقراهم غير المدير ومسؤول المشتريات
const CATS = ["قطع غيار", "مواد أولية", "تغليف وكرتون", "زيوت وشحوم", "كهرباء", "عدة وأدوات", "نظافة وسلامة", "مكتب", "غير هيك"];
const UNITS = ["قطعة", "كيلو", "طن", "متر", "ليتر", "علبة", "كرتونة", "كيس", "رول", "طقم"], CUR = ["$", "ل.س", "د.أ"];
const BST = { new: "🆕 جديد", go: "⏳ قيد الشراء", part: "📦 وصل جزء", full: "📦 وصل كله", ok: "✅ اكتمل", s: "✅ انسكّر ناقص", x: "✖️ ملغى" };
const RWHY = ["خربانة", "غلط", "زيادة", "سبب تاني"];
let prices = {}, bf = "", bAll = false, bId = "", bUrg = 1, bq = null, bFl = ""; const bOpen = new Set(), bLog = new Set();
const buyCfg = () => { const b = cfg.buy || {}; return { dept: b.dept || "purchasing", u: b.u ?? 1, n: b.n ?? 7, cats: b.cats?.length ? b.cats : CATS } };
const buyDept = () => buyCfg().dept;
// المهام العادية بقسم المشتريات (kind = task) والمتكررة والمجدولة بتضل على لوحة المهام.
// وطلب انعمل لما كانت المشتريات مربوطة بمحادثة (oldBuy) بيضل يبين بالمشتريات
const isBuy = t => (t.dept === buyDept() ? t.kind !== "task" : t.kind === "buy" && seeDept(buyDept())) && !t.rep && !isLater(t), oldBuy = t => t.dept !== buyDept();
const canRc = () => perm("buy") || perm("done"), canEditB = t => t.status !== "done" && (canEdit(t) || perm("buy"));
const officers = () => activeUsers().filter(u => u.role < 3 && permOf(u, "buy") && userSees(u, buyDept()));
// التذكير بيروح لمسؤول المشتريات. إذا ما في حدا محدد، بيروح للمدير
const amBuyer = () => perm("buy") && (lvl() < 3 || (!!users[me.uid] && !officers().length));
const n3 = x => Math.round(x * 1000) / 1000, num = n => (+n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
// رقم مكتوب بأي شكل: 4 أو ٤ أو 2.5 أو 1,500,000
function pnum(s) {
  let t = digits(s).replace(/[٬\s]/g, "").replace(/،/g, ",").replace("٫", ".");
  t = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", "."); return /^(\d+\.?\d*|\.\d+)$/.test(t) ? n3(+t) : NaN;
}
const rcs = t => Object.entries(t.rc || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => a.at - b.at);
const got = t => n3(rcs(t).reduce((s, r) => s + (r.x ? 0 : r.q), 0)), left = t => t.qty ? Math.max(0, n3(t.qty - got(t))) : 0, unit = t => t.unit && t.unit !== "قطعة" ? " " + t.unit : "";
function bst(t) { const g = got(t); return t.status === "done" ? { x: "x", s: "s" }[t.end] || "ok" : g > 0 ? t.qty && g >= t.qty ? "full" : "part" : t.status === "doing" ? "go" : "new" }
function prog(t) {
  const g = got(t), any = rcs(t).some(r => !r.x), l = left(t);
  if (!t.qty) return any ? `وصل ${num(g)}${unit(t)}${t.status === "done" ? "" : "، ولسا في باقي"}` : "العدد مش محدد";
  return any ? `وصل ${num(g)} من ${num(t.qty)}${unit(t)}${l ? `، باقي ${num(l)}` : ""}` : `العدد: ${num(t.qty)}${unit(t)}`;
}
const dm = s => `${+s.slice(8)}/${+s.slice(5, 7)}`;
// بدو متابعة: فات موعد وصوله، أو ما في موعد وما صار عليه أي حركة (العاجل يوم، والعادي أسبوع، والمدير بيغيّرهم)
const bMove = t => Math.max(t.at || 0, t.startAt || 0, t.buyAt || 0, ...rcs(t).map(r => r.xAt || r.at));
function bLate(t) {
  if (t.status === "done" || bst(t) === "full") return ""; const td = today();
  if (t.eta) return t.eta < td ? `فات موعد وصوله من ${nDays(dayDiff(t.eta, td))}` : "";
  const c = buyCfg(), lim = t.prio >= 3 ? c.u : c.n, ms = Date.now() - bMove(t); return lim && ms >= lim * 864e5 ? `بدون حركة من ${nDays(Math.floor(ms / 864e5))}` : "";
}
const buys = () => seeDept(buyDept()) ? tasks.filter(isBuy) : [], bSort = (a, b) => (b.prio >= 3) - (a.prio >= 3) || (a.at || 0) - (b.at || 0);
// ناقصة أو متأخرة أو وصلت كلها وناطرة تتسكّر
const bWatch = () => buys().filter(t => t.status !== "done" && (bLate(t) || ["part", "full"].includes(bst(t)))).sort((a, b) => !!bLate(b) - !!bLate(a) || bSort(a, b));
const money = t => { const m = {}; rcs(t).forEach(r => { const p = prices[r.id]; if (p && !r.x && p.price) m[p.cur] = n3((m[p.cur] || 0) + p.price) }); return Object.entries(m).map(([c, n]) => `${num(n)} ${c}`).join(" + ") };
const bPhoto = (id, vs, auto) => !id ? "" : vs || auto || fileCache[id] ? `<div class="bph">${fileHtml({ fileId: id, vs })}</div>` : `<button type="button" class="lnk" data-a="img" data-f="${esc(id)}">📷 الصورة</button>`;
function rcRow(t, r) {
  const p = prices[r.id], pv = perm("buy"), own = canRc() && !oldBuy(t) && t.end !== "x" && !r.x && (r.uid === me.uid || pv), b = (k, l) => `<button type="button" class="lnk" data-id="${esc(t.id)}" data-bb="${k}" data-r="${esc(r.id)}">${l}</button>`;
  return `<div class="rcr ${r.x ? "x" : r.q < 0 ? "out" : ""}"><b>${r.q < 0 ? `↩️ رجع ${num(-r.q)}` : `📦 وصل ${num(r.q)}`}${unit(t)}</b> <small>${fmt(r.at)}</small>
  <div>${[r.sup && "🏪 " + esc(r.sup), r.why && esc(r.why), r.who && "استلمها " + esc(r.who), "سجّلها " + esc(r.by), r.x && "شطبها " + esc(r.x)].filter(Boolean).join(" · ")}</div>${r.n ? `<div>📝 ${esc(r.n)}</div>` : ""}${pv && p?.price ? `<div>💰 ${num(p.price)} ${esc(p.cur)}${r.q > 1 ? ` <small>(الواحد ${num(p.price / r.q)})</small>` : ""}</div>` : ""}
  <div class="bl">${bPhoto(r.f, r.vs)}${pv && p?.inv ? `<button type="button" class="lnk" data-a="img" data-f="${esc(p.inv)}">🧾 الفاتورة</button>` : ""}${pv && !r.x && r.q > 0 ? b("pr", p ? "✏️ السعر والفاتورة" : "+ السعر والفاتورة") : ""}${own ? b("rx", "🗑 شطب") : ""}</div></div>`;
}
function buyCard(t, inThread) {
  const s = bst(t), L = bLate(t), id = esc(t.id), fin = t.status === "done", l = rcs(t), g = got(t), old = oldBuy(t), can = canRc() && !old, more = bOpen.has(t.id), w = t.qty ? Math.min(100, Math.max(0, Math.round(100 * g / t.qty))) : 0, ds = can && !fin;
  const B = (k, x, c = "") => `<button type="button" class="${c}" data-id="${id}" data-bb="${k}">${x}</button>`, rl = inThread ? [] : msgs.filter(m => m.parent === keyOf(t) && !m.deleted), n = rl.length, nw = old ? 0 : rl.filter(m => m.uid !== me.uid && m.at > bSeen).length, sups = [...new Set([...(fin ? [] : [t.sup]), ...l.filter(r => !r.x).map(r => r.sup)].filter(Boolean))], cash = perm("buy") ? money(t) : "";
  const ex = [ds && s !== "new" && B("st", "🚚 المورد والموعد"), can && t.end !== "x" && g > 0 && B("out", "↩️ مرتجع"), ds && s === "part" && B("cl", "✅ سكّر بدون الباقي"), canEditB(t) && B("ed", "✏️ تعديل"), !fin && !old && g <= 0 && (can || t.byUid === me.uid) && B("x", "✖️ إلغاء الطلب"), (fin ? owner : lvl() >= 3) && !inThread && `<button type="button" data-id="${id}" data-del="1">🗑 حذف</button>`].filter(Boolean);
  return `<div class="card buy ${s}${L ? " lt" : ""}${bFl === t.id && !inThread ? " flash" : ""}" data-buy="${id}"><div class="bt"><b>${rich(t.title)}</b>${t.prio >= 3 ? `<span class="badge">عاجل</span>` : ""}<span class="bs">${BST[s]}</span></div>
  <div class="bp">${prog(t)}</div>${t.qty && l.some(r => !r.x) ? `<div class="bbar"><i style="width:${w}%"></i></div>` : ""}${L ? `<div class="bad">⏰ ${L}</div>` : ""}
  <div class="meta">${[t.cat && "🏷 " + esc(t.cat), t.forD && "لقسم " + esc(t.forD), t.why && ic("machine") + " " + esc(t.why), `✍️ ${esc(t.by || "")} ${fmt(t.at)}`, sups.length && "🏪 " + sups.map(esc).join("، "), !fin && t.eta && t.eta >= today() && `🚚 ${g > 0 ? "الباقي " : ""}متوقع ${t.eta === today() ? "اليوم" : dm(t.eta)}`, t.who && !fin && ic("user") + " " + esc(t.who), cash && "💰 " + esc(cash), fin && `${s === "x" ? "لغاه" : "سكّره"} ${esc(t.doneBy || "")} ${fmt(t.doneAt)}`, !fin && t.reviewAt && `<span class="rvt">✋ ${esc(t.reviewBy)} قال خلصت</span>`].filter(Boolean).map(x => `<span>${x}</span>`).join("")}</div>
  ${t.note ? `<p class="bn">📝 ${rich(t.note)}</p>` : ""}${old && !fin ? `<p class="bn">من محادثة ${esc(chName(t.dept))}، قبل ما تصير المشتريات قسم لحالها.</p>` : ""}${bPhoto(t.fileId, t.vs, !fin)}
  <div class="acts">${ds ? s === "full" ? B("ok", "✅ سكّر الطلب", "go") : B("in", "📦 وصلت كمية", "go") : ""}${ds && s === "new" ? B("st", "⏳ قيد الشراء") : ""}${l.length ? B("log", `السجل (${l.length}) ${bLog.has(t.id) ? "▴" : "▾"}`) : ""}${inThread ? "" : `<button type="button" data-id="${id}" data-th="1" aria-label="الردود${n ? ` (${n})` : ""}${nw ? `، ${nw} جديد` : ""}">${ic("chat")} ${n ? " " + n : ds ? "" : " رد"}${nw ? `<span class="dot">${nw}</span>` : ""}</button>`}${ex.length ? `<button type="button" data-id="${id}" data-bb="more" aria-label="خيارات" aria-expanded="${more}">${more ? "✕" : ds ? "⋯" : "⋯ خيارات"}</button>` : ""}</div>
  ${more && ex.length ? `<div class="acts bx">${ex.join("")}</div>` : ""}${bLog.has(t.id) && l.length ? `<div class="rcl">${l.map(r => rcRow(t, r)).join("")}</div>` : ""}</div>`;
}
const setOpts = (el, h) => { if (el._h === h) return; const v = el.value; el._h = h; el.innerHTML = h; el.value = v; if (el.selectedIndex < 0) el.value = "" };
// النقطة على التاب: طلبات بدها شغل مني، أو ردود جديدة على طلباتي (بتنشال أول ما ينفتح التاب)
let bSeen = 0;
function buyDot() {
  if (!me) return; const vis = seeDept(buyDept()), h = b => b ? `<span class="dot">${b}</span>` : ""; if (!vis) { $("buyn").innerHTML = ""; return }
  if (secOf(buyDept()) && $("buy").classList.contains("on") && !document.hidden) { seen[buyDept()] = Date.now(); ls.set("seen_" + FID + "_" + me.uid, seen) }
  const ab = amBuyer(), n = canRc() ? buys().filter(t => t.status !== "done" && !oldBuy(t) && (bLate(t) || ["part", "full"].includes(bst(t)) || (ab && bst(t) === "new"))).length : 0, x = h(n || (secOf(buyDept()) ? unread(buyDept()) : 0)); if ($("buyn").innerHTML !== x) $("buyn").innerHTML = x;
}
function drawBuy() {
  if (!me) return; const vis = seeDept(buyDept()), on = $("buy").classList.contains("on"); $("buytab").hidden = !vis; buyDot();
  if (!vis) { if (on && cfgReady) show("chats"); return } if (!on) return;
  const all = buys(), open = all.filter(t => t.status !== "done"), lost = lvl() >= 3 ? open.filter(oldBuy) : [];
  $("badd").hidden = !perm("task");
  if (perm("buy")) hrSub("buyp", FID, query(col("buyp"), orderBy("at", "desc"), limit(200)), l => prices = Object.fromEntries(l.map(x => [x.id, x]))); else if (hrSubs.buyp) { hrSubs.buyp.off(); delete hrSubs.buyp; delete hrOk.buyp; prices = {} }
  const uniq = k => [...new Set(all.map(t => t[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")), opt = l => l.map(x => `<option>${esc(x)}</option>`).join("");
  setOpts($("bwho"), `<option value="">كل الطلبات</option><option value="__me">طلباتي أنا</option>` + uniq("forD").map(x => `<option value="${esc(x)}">لقسم ${esc(x)}</option>`).join("")); setOpts($("bcat"), `<option value="">كل الفئات</option>` + opt(uniq("cat")));
  const fw = $("bwho").value, fc = $("bcat").value, pick = t => (!fw || (fw === "__me" ? t.byUid === me.uid : t.forD === fw)) && (!fc || t.cat === fc);
  const O = open.filter(pick).sort(bSort), late = O.filter(bLate), D = all.filter(t => t.status === "done" && pick(t)).sort((a, b) => b.doneAt - a.doneAt), of = s => O.filter(t => s.includes(bst(t)));
  const d = dOf(today()), m0 = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), okM = D.filter(t => t.end !== "x" && t.doneAt >= m0).length, lim = doneLim[buyDept()] || DONE_PAGE, full = (tasksBy[buyDept()]?.done.length || 0) >= lim;
  const tile = (k, n, t, c = "") => `<button type="button" data-bf="${k}" aria-pressed="${bf === k}" class="${c}"><b>${n}</b>${t}</button>`, sec = (h, l) => l.length ? `<h3 class="ph">${h} (${l.length})</h3>${l.map(t => buyCard(t)).join("")}` : "";
  const rest = l => l.filter(t => !late.includes(t)), dn = bf === "ok" || bAll ? D : D.slice(0, 3), none = t => `<p class="okl">${t}</p>`;
  const doneSec = D.length ? `<h3 class="ph">✅ المكتملة والملغاة${okM ? ` <small>(اكتمل ${okM}${full && okM >= lim ? "+" : ""} هالشهر)</small>` : ""}</h3>${dn.map(t => buyCard(t)).join("")}${dn.length < D.length || full ? `<button type="button" class="ghost" data-bm="1">عرض أكتر</button>` : ""}` : "";
  const body = { new: () => sec("🆕 جديدة", of(["new"])) || none("ما في طلبات جديدة."), part: () => sec("📦 ناقصة", of(["part", "full"])) || none("ما في طلبات ناقصة."), late: () => sec("⏰ متأخرة، بدها متابعة", late) || none("✓ ما في طلبات متأخرة."), ok: () => doneSec || none("ما في طلبات مكتملة لسا.") }[bf];
  $("buybody").innerHTML = `<div class="kp">${tile("new", of(["new"]).length, "جديد")}${tile("part", of(["part", "full"]).length, "ناقص")}${tile("late", late.length, "متأخر", late.length ? "bad" : "")}${tile("ok", okM + (full && okM >= lim ? "+" : ""), "اكتمل")}</div>
  ${lvl() >= 3 && hrSubs.buyp?.err ? `<div class="empty">الاستلام والأسعار ما بيشتغلوا لحد ما تنشر القواعد الجديدة (Rules) بـ Firebase.</div><button type="button" class="ghost" data-retry="1">🔄 نشرتها، جرّب مرة تانية</button>` : lvl() >= 3 && users[me.uid] && !officers().length ? `<button type="button" class="res al" data-bw="1"><span>${ic("user")} </span><span><b>مين مسؤول المشتريات؟</b><small>اكبس هون، وعلّم "مسؤول المشتريات" عند اسمه. بيوصله كل طلب جديد وتذكير بالناقص.</small></span></button>` : ""}
  ${lost.length ? `<button type="button" class="res al" data-mv="1"><span>${ic("cart")}</span><span><b>${lost.length === 1 ? "في طلب قديم" : `في ${lost.length} طلبات قديمة`} بمحادثة ${[...new Set(lost.map(t => esc(chName(t.dept))))].join("، ")}</b><small>اللي بيشوف قسم المشتريات بس ما بيشوفهم. اكبس هون لتنقلهم لهون.</small></span></button>` : ""}
  ${body ? body() + `<button type="button" class="ghost" data-bf="">عرض كل الطلبات</button>` : !all.length ? art(4, "ما في طلبات شراء لسا", perm("task") ? `اكبس "+ طلب شراء"، واكتب البند والعدد.` : "") : `${sec("⏰ متأخرة، بدها متابعة", late)}${sec("📦 ناقصة، ناطرين الباقي", rest(of(["part", "full"])))}${sec("🆕 جديدة", rest(of(["new"])))}${sec("⏳ قيد الشراء", rest(of(["go"])))}${O.length ? "" : none("✓ ما في طلبات مفتوحة.")}${doneSec}`}${secOf(buyDept()) && msgs.some(m => m.ch === buyDept() && !m.parent && !m.deleted) ? `<button type="button" class="ghost" data-bc="1">${ic("chat")} رسايل المشتريات القديمة</button>` : ""}`;
}
$("bwho").onchange = $("bcat").onchange = drawBuy;
$("buybody").onclick = e => {
  const b = e.target.closest("button,a"), d = b?.dataset; if (!b) return; if (d.a) return msgAct(e);
  if (d.id) return taskAct(e);
  if ("bf" in d) { bf = bf === d.bf ? "" : d.bf; drawBuy(); $("buy").scrollTop = 0; return }
  if (d.bm) { if (!bAll && bf !== "ok") bAll = true; else moreDone(buyDept()); return drawBuy() }
  if (d.retry) { hrSubs.buyp?.off(); delete hrSubs.buyp; return drawBuy() }
  if (d.bw) { show("admin"); navGo("apeople") }
  if (d.mv) { b.disabled = true; return buyMove(buys().filter(t => t.status !== "done" && oldBuy(t))) }
  if (d.bc) { goCh(buyDept(), true); show("chats") }
};
// طلبات مفتوحة ضلّت بمحادثة قديمة: القواعد بتخلّي الطلب بمكانه، فمنعمله من جديد بقسم المشتريات باللي باقي منه، والقديم بينشال وبيضل بالسجل
async function buyMove(l, dept = buyDept()) {
  let n = 0;
  for (const t of l) {
    if (t.status !== "todo" && t.status !== "doing") continue;
    const g = got(t), lf = left(t); if (t.qty && !lf) { await setStatus(t.id, t.status === "todo" ? "doing" : "done").catch(() => { }); continue }
    if (t.fileId && !fileCache[t.fileId]) await loadFile(t.fileId);
    const b = writeBatch(fs), lg = uid(), nid = uid(), was = [t.byUid !== me.uid && t.by ? "طلبها " + t.by : "", g > 0 ? `وصل منها ${num(g)}${t.qty ? " من " + num(t.qty) : ""} قبل ما ننقلها` : ""].filter(Boolean).join("، "), d = fileCache[t.fileId], f = {};
    if (d && perm("files")) { f.fileId = "f" + uid(); f.vs = t.vs || 0; fileCache[f.fileId] = d; b.set(dc("files", f.fileId), { data: d, uid: me.uid, at: Date.now(), ch: dept }) }
    b.set(dc("tasks", nid), { kind: "buy", title: t.title, qty: lf || t.qty || 0, unit: t.unit || "قطعة", cat: t.cat || "", forD: t.forD || "", why: t.why || "", note: [t.note, was].filter(Boolean).join("\n").slice(0, 1400), prio: t.prio, sup: t.sup || "", eta: t.eta || "", ...f, dept, who: t.who || "", whoUid: t.whoUid || "", due: "", status: "todo", by: me.name, byUid: me.uid, at: t.at || Date.now() });
    b.update(dc("tasks", t.id), { lg, status: "deleted", prev: t.status, deletedBy: me.name, deletedUid: me.uid, deletedAt: Date.now() });
    logOp(b, "del_task", { id: lg, why: "انتقل لقسم المشتريات", title: t.title, ch: t.dept, task: t.id, prev: t.status }); b.commit().catch(e => fail("ما انتقل الطلب", e)); n++;
    // القواعد بتقبل الطلب الجديد "جديد" بس. اللي كان قيد الشراء بيرجع قيد الشراء فوراً، حتى ما حدا يطلبه مرة تانية
    if (t.status === "doing") { const w = writeBatch(fs); w.update(dc("tasks", nid), { ...bStamp(), ...bStart({ status: "todo" }), status: "doing", sup: t.sup || "", eta: t.eta || "" }); w.commit().catch(e => fail("ما انتقل الطلب", e)) }
  }
  if (n) toast(`🛒 ${n === 1 ? "انتقل طلب واحد" : n === 2 ? "انتقل طلبين" : `انتقلوا ${n} طلبات`} لقسم المشتريات`, "هلأ بيشوفهم كل اللي بيشوف القسم"); drawBuy();
}
// فتح طلب من أي مكان: منروح عالتاب وعالبطاقة نفسها
function goBuy(t) {
  bf = ""; $("bwho").value = ""; $("bcat").value = ""; if (t.status === "done") bAll = true; bFl = t.id; show("buy"); drawBuy();
  const el = () => $("buybody").querySelector(`[data-buy="${CSS.escape(t.id)}"]`); setTimeout(() => el()?.scrollIntoView({ block: "center" }), 30); setTimeout(() => { if (bFl === t.id) { bFl = ""; el()?.classList.remove("flash") } }, 2000)
}
/* ---------- طلب جديد أو تعديل ---------- */
const lists = () => { const u = (f, x = []) => [...new Set([...x, ...buys().flatMap(f)].filter(Boolean))].slice(0, 200).map(v => `<option value="${esc(v)}">`).join(""); $("bitems").innerHTML = u(t => [t.title]); $("bfors").innerHTML = u(t => [t.forD], cfg.channels.filter(c => c.id !== buyDept() && canSeeCh(c)).map(c => c.name)); $("bsups").innerHTML = u(t => [t.sup, ...rcs(t).map(r => r.sup)]) };
const urg = v => { bUrg = v; $("b_urg").querySelectorAll("[data-u]").forEach(x => x.setAttribute("aria-pressed", +x.dataset.u === v)) };
$("b_urg").onclick = e => { const b = e.target.closest("[data-u]"); if (b) urg(+b.dataset.u) };
const forKey = () => "bfor_" + FID + "_" + me.uid;
let bFrom = "";  // رقم الطلب إذا عم ينعمل من رسالة بمحادثة
function buyDlg(t, pre = "", msg = null) {
  const pm = msg ? buyParse(label(msg)) : pre ? buyParse(pre) : null; bFrom = msg?.qid || "";
  bId = t?.id || ""; $("bform").reset(); clearFile("b"); $("berr").textContent = ""; lists();
  $("bh").innerHTML = I(t ? "✏️ تعديل طلب الشراء" : "🛒 طلب شراء جديد"); $("bsave").textContent = t ? "حفظ التعديل" : "ابعت الطلب"; $("bagain").hidden = !!t; $("batt").hidden = !perm("files"); $("bhas").textContent = t?.fileId ? "في مرفق من قبل. إذا اخترت جديد بيصير بداله." : "اختياري";
  const cs = buyCfg().cats, sel = (l, v) => l.map(x => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("");
  $("b_cat").innerHTML = `<option value="">اختار</option>` + sel(t?.cat && !cs.includes(t.cat) ? [...cs, t.cat] : cs, t?.cat); $("b_unit").innerHTML = sel(UNITS, t?.unit || pm?.unit || "قطعة");
  $("b_item").value = (t ? t.title : pm ? pm.title : pre).slice(0, 200); $("b_qty").value = t?.qty || pm?.qty ? String(t?.qty || pm.qty) : ""; $("b_for").value = t ? t.forD || "" : ls.get(forKey(), ""); $("b_why").value = t?.why || ""; $("b_note").value = t?.note || ""; urg(t?.prio >= 3 ? 3 : 1);
  if (msg?.fileId && fileCache[msg.fileId] && perm("files")) { pend.b = { data: fileCache[msg.fileId], secs: msg.vs || 0, pic: !msg.vs }; drawPrev("b") }
  $("bdlg").classList.add("on"); $("bform").scrollTop = 0; $((t && !t.qty) || (pm && !pm.qty) ? "b_qty" : "b_item").focus();
}
$("badd").onclick = () => buyDlg(); $("bcancel").onclick = () => { clearFile("b"); $("bdlg").classList.remove("on") };
// ما منستنى السيرفر: الطلب بينحفظ على الجهاز وبينبعت لحاله لما يرجع النت
const buyErr = async (e, id, rid) => {
  // إذا النت انقطع بعد ما وصلت الكتابة، ممكن يجي رفض وهي محفوظة. منتأكد قبل ما نقول "ما انحفظ"، حتى ما ينسجّل الاستلام مرتين
  if (rid && (await getDoc(dc("tasks", id)).catch(() => null))?.data()?.rc?.[rid]) return;
  fail("ما انحفظ", e); if (/permission/i.test(e?.code || "")) toast("ما انحفظ", lvl() >= 3 ? "انشر القواعد الجديدة (Rules) بـ Firebase، وجرّب مرة تانية" : "ما عندك صلاحية، أو الطلب انسكّر. احكي مع المدير") };
$("bform").onsubmit = async e => {
  e.preventDefault(); const again = e.submitter?.value === "again", err = t => { $("berr").textContent = t }, v = i => $("b_" + i).value.trim(), item = v("item").replace(/\s+/g, " "), qty = pnum(v("qty")), forD = v("for").replace(/\s+/g, " "); err("");
  if (!item) return err("اكتب شو بدك تشتري."); if (!(qty > 0)) return err("العدد لازم يكون رقم، مثلاً 4.");
  const old = bId && tasks.find(x => x.id === bId); if (bId && (!old || !canEditB(old))) return err("هالطلب انسكّر أو انحذف، ما عاد فيك تعدّله.");
  const a = await prep($("bform"), "b", "ما زبط المرفق"); if (a === null) return err("ما زبطت الصورة. جرّب غيرها، أو ابعت الطلب بدونها.");
  const b = writeBatch(fs), f = { title: item, qty, unit: v("unit"), cat: v("cat"), forD, why: v("why"), note: v("note"), prio: bUrg }, sf = x => { const id = "f" + uid(); fileCache[id] = x.data; b.set(dc("files", id), { data: x.data, uid: me.uid, at: Date.now(), ch: old?.dept || buyDept() }); return { fileId: id, vs: x.secs || 0 } };
  if (!old) {
    const o = officers(), w = o.length === 1 ? o[0] : null, id = bFrom || uid(); bFrom = "";
    b.set(dc("tasks", id), { kind: "buy", ...f, ...(a ? sf(a) : {}), dept: buyDept(), who: w?.name || "", whoUid: w?.id || "", due: "", status: "todo", by: me.name, byUid: me.uid, at: Date.now() });
    logOp(b, "buy_new", { title: item, ch: buyDept(), task: id, to: num(qty) + unit(f) }); ls.set(forKey(), forD); bf = "";
    if (again) { ["item", "qty", "why", "note"].forEach(i => $("b_" + i).value = ""); $("bform").scrollTop = 0; $("b_item").focus() } else $("bdlg").classList.remove("on");
    toast("🛒 انبعت الطلب", `${item}، ${num(qty)}${unit(f)}${w && w.id !== me.uid ? " · وصل لـ " + w.name : ""}`);
  } else {
    const N = { title: "البند", qty: "العدد", unit: "الوحدة", cat: "الفئة", forD: "القسم", why: "السبب", note: "الملاحظة" }, ch = Object.keys(N).filter(k => (f[k] || "") !== (old[k] || "")), p = Object.fromEntries(ch.map(k => [k, f[k]])), log = ch.map(k => N[k] + (k === "note" || k === "why" ? "" : ": " + f[k]));
    if ((old.prio >= 3) !== (bUrg >= 3)) { p.prio = bUrg; log.push(bUrg >= 3 ? "عاجل" : "غير عاجل") } if (a) { Object.assign(p, sf(a)); log.push("المرفق") }
    $("bdlg").classList.remove("on"); if (!log.length) return;
    b.update(dc("tasks", old.id), { ...p, editBy: me.name, editUid: me.uid, editAt: Date.now() }); logOp(b, "edit_task", { title: item, ch: old.dept, task: old.id, to: log.join("، ").slice(0, 300) });
  }
  b.commit().catch(er => buyErr(er)); drawBuy();
};
// "4 بسطونات" أو "لاصق عدد 10" من المحادثة: منفهم البند والعدد لحالنا. إذا في أكتر من رقم (قياسات) منترك النص متل ما هو
function buyParse(s) {
  let t = s; mentions(s).forEach(u => { t = t.replaceAll("@" + u.name, " ") }); t = t.replace(/\s+/g, " ").trim(); const x = digits(t), none = { title: t || s, qty: 0, unit: "قطعة" }; if ((x.match(/\d+([.,٫]\d+)?/g) || []).length !== 1) return none;
  const U = { "قطعة": "قطعة", "قطع": "قطعة", "حبة": "قطعة", "حبات": "قطعة", "كيلو": "كيلو", "كغ": "كيلو", "كغم": "كيلو", "طن": "طن", "متر": "متر", "ليتر": "ليتر", "لتر": "ليتر", "علبة": "علبة", "علب": "علبة", "كرتونة": "كرتونة", "كراتين": "كرتونة", "كيس": "كيس", "أكياس": "كيس", "رول": "رول", "رولات": "رول", "طقم": "طقم" }, R = "(\\d+(?:[.,٫]\\d+)?)", K = `(?:\\s*(${Object.keys(U).sort((a, b) => b.length - a.length).join("|")})(?=\\s|$))?`;
  const a = x.match(new RegExp(`^(?:(?:بدنا|بدي|لازمنا|لازم|محتاجين|نحتاج)\\s+)?${R}${K}\\s+(.+)$`)), c = !a && x.match(new RegExp(`^(.+?)\\s+(?:العدد|عدد)\\s*:?\\s*${R}${K}$`)), n = pnum(a ? a[1] : c ? c[2] : ""), u = a ? a[2] : c?.[3], ttl = a ? a[3] : c?.[1];
  // رقم كبير بدون وحدة غالباً رقم قطعة مش عدد (رولمان 6205)
  return !(n > 0) || !ttl || (!u && n > 999) ? none : { title: ttl.trim(), qty: n, unit: U[u] || "قطعة" };
}
/* ---------- استلام، مرتجع، مورد وموعد، سعر، تسكير، إلغاء ---------- */
const QH = { in: "📦 وصلت كمية", out: "↩️ مرتجع", st: "🚚 المورد والموعد", pr: "💰 السعر والفاتورة", cl: "✅ تسكير بدون الباقي", x: "✖️ إلغاء الطلب" };
const QF = { q_a: ["in", "out"], q_whyb: ["out"], q_supl: ["in", "st"], q_etab: ["st"], q_pb: ["in", "pr"], q_det: ["in", "out"], q_nl: ["cl", "x"] };
function qDlg(t, k, r = "") {
  bq = { id: t.id, k, r, rest: k !== "out" && !t.qty ? "close" : "wait", why: "" }; $("qform").reset(); clearFile("q"); clearFile("v"); $("qerr").textContent = ""; lists();
  $("qh").textContent = k === "st" && t.status === "todo" ? "⏳ قيد الشراء" : QH[k]; $("qt").textContent = `${t.title} · ${prog(t)}`;
  Object.entries(QF).forEach(([i, l]) => $(i).hidden = !l.includes(k)); if (!perm("buy")) $("q_pb").hidden = true; $("qatt").hidden = !perm("files"); $("q_det").open = false;
  $("q_nt").textContent = k === "out" ? "كم رجّعت؟" : "كم وصل؟"; $("q_u").textContent = t.unit || "قطعة"; $("q_n").value = k === "in" && left(t) ? String(left(t)) : ""; $("q_whol").hidden = k === "out";
  $("q_sup").value = t.sup || ""; $("q_eta").value = $("q_eta2").value = t.eta && t.eta >= today() ? t.eta : ""; $("q_eta").min = $("q_eta2").min = today();
  $("q_whyb").querySelectorAll("[data-w]").forEach(x => x.setAttribute("aria-pressed", false));
  const p = prices[r]; $("q_cur").innerHTML = CUR.map(c => `<option>${c}</option>`).join(""); $("q_cur").value = p?.cur || ls.get("bcur_" + FID, CUR[0]); $("q_price").value = p?.price ? String(p.price) : ""; $("q_inv").textContent = p?.inv ? "في فاتورة محفوظة. إذا اخترت صورة بتصير بدالها." : "";
  $("qsave").textContent = { in: "حفظ", out: "حفظ المرتجع", st: t.status === "todo" ? "بلّشنا بالشراء" : "حفظ", pr: "حفظ", cl: "سكّر الطلب", x: "إلغاء الطلب" }[k]; $("qsave").value = "1";
  qLive(); $("qdlg").classList.add("on"); $("qform").scrollTop = 0; const n = $("q_n"); if (k === "in" || k === "out") { n.focus(); n.select() }
}
// تحت خانة العدد: كم بيضل بعد هالتسجيل، وشو منعمل بالباقي
function qLive() {
  const t = tasks.find(x => x.id === bq?.id), k = bq?.k, box = $("q_restb"), say = (s, c = "") => { $("q_live").textContent = s; $("q_live").className = "okl " + c }; if (!t || (k !== "in" && k !== "out")) { box.hidden = true; return }
  const n = pnum($("q_n").value), g = got(t), a = n3(k === "in" ? g + n : g - n), rest = t.qty ? Math.max(0, n3(t.qty - a)) : 0; $("q_live").hidden = !(n > 0);
  if (!(n > 0)) { box.hidden = true; return }
  if (k === "out" && n > g) { box.hidden = true; return say(`الواصل كله ${num(g)}، ما فيك ترجّع أكتر.`, "bad") }
  if (t.qty) a > t.qty ? say(`وصل ${num(a)}، أكتر من المطلوب بـ ${num(a - t.qty)}. إذا غلط بالرقم صلّحه.`, "bad") : rest ? say(`بيصير: وصل ${num(a)} من ${num(t.qty)}، باقي ${num(rest)}`, "askl") : say("✅ هيك بيكتمل الطلب"); else say(`بيصير واصل ${num(a)}`);
  const ask = rest > 0 || !t.qty; box.hidden = !ask; if (!ask) return; const w = bq.rest === "wait";
  $("q_restt").textContent = k === "out" ? "شو منعمل بدالها؟" : t.qty ? `باقي ${num(rest)}${unit(t)}. شو منعمل؟` : "هيك اكتمل الطلب؟"; const [x, y] = $("q_restg").children;
  x.textContent = k === "out" ? "⏳ منستنى بدالها" : t.qty ? "⏳ منستنى الباقي" : "⏳ لأ، لسا في باقي"; y.textContent = t.qty ? "✅ منسكّر الطلب" : "✅ إي، اكتمل"; x.setAttribute("aria-pressed", w); y.setAttribute("aria-pressed", !w); $("q_wait").hidden = !w;
}
$("q_n").oninput = () => { $("qerr").textContent = ""; qLive() }; $("q_restg").onclick = e => { const b = e.target.closest("[data-k]"); if (b) { bq.rest = b.dataset.k; qLive() } };
$("q_whyb").onclick = e => { const b = e.target.closest("[data-w]"); if (!b) return; bq.why = bq.why === b.dataset.w ? "" : b.dataset.w; $("q_whyb").querySelectorAll("[data-w]").forEach(x => x.setAttribute("aria-pressed", x.dataset.w === bq.why)) };
$("qform").addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (b) $(b.dataset.for).value = addDays(today(), +b.dataset.d) });
$("qcancel").onclick = () => { clearFile("q"); clearFile("v"); $("qdlg").classList.remove("on") };
const bStamp = () => ({ buyBy: me.name, buyUid: me.uid, buyAt: Date.now() }), bFin = end => ({ status: "done", end, doneBy: me.name, doneUid: me.uid, doneAt: Date.now() }), bWait = () => ({ status: "doing", end: "", doneBy: "", doneUid: "", doneAt: 0 }), bStart = t => t.status === "todo" ? { startBy: me.name, startUid: me.uid, startAt: Date.now() } : {}, rev0 = t => t.reviewAt ? { reviewBy: "", reviewUid: "", reviewAt: 0 } : {};
// كل خطوة بتنكتب بالسجل، وبتطلع رد على الطلب حتى يعرف اللي طلبه
const bSay = (b, t, txt, a) => { const key = keyOf(t), m = { ...newMsg(t.dept, txt), parent: key, ...ttlOf(key) }; put(b, m, a); return m };
const priceSet = (b, t, r, price, cur, inv) => { const p = { task: t.id, price, cur, at: prices[r]?.at || Date.now(), by: me.name, uid: me.uid }; if (inv) { p.inv = "inv_" + uid(); fileCache[p.inv] = inv.data; b.set(dc("buyp", p.inv), { data: inv.data, by: me.name, uid: me.uid }) } b.set(dc("buyp", r), p, { merge: true }); ls.set("bcur_" + FID, cur) };
$("qform").onsubmit = async e => {
  e.preventDefault(); const { id, k, r, rest, why } = bq || {}, t = tasks.find(x => x.id === id), err = s => { $("qerr").textContent = s }, v = i => $(i).value.trim(); err("");
  if (!t || (t.status === "done" && !["out", "pr"].includes(k))) return err("هالطلب انسكّر أو انحذف. سكّر هالشاشة وشوفه مرة تانية.");
  const n = pnum(v("q_n")), io = k === "in" || k === "out", g = got(t), pr = v("q_price") && !$("q_pb").hidden ? pnum(v("q_price")) : 0;
  if (io && !(n > 0)) return err("اكتب العدد رقم، مثلاً 2."); if (k === "out" && n > g) return err(`الواصل كله ${num(g)}، ما فيك ترجّع أكتر.`); if (!(pr >= 0)) return err("السعر لازم يكون رقم.");
  const inv = await prep($("qform"), "v", "ما زبطت الفاتورة"); if (inv === null) return err("ما زبطت صورة الفاتورة. جرّب غيرها."); const a = io ? await prep($("qform"), "q", "ما زبط المرفق") : undefined; if (a === null) return err("ما زبطت الصورة. جرّب غيرها.");
  if (k === "pr" && !pr && !inv) return err("اكتب السعر أو حط صورة الفاتورة.");
  let newRc = ""; const b = writeBatch(fs), sup = v("q_sup"), log = (act, to) => logOp(b, act, { title: t.title, ch: t.dept, task: t.id, to }), up = p => b.update(dc("tasks", t.id), p), nt = io ? v("q_note") : v("q_nx");
  if (io) {
    const rid = newRc = uid(), now = n3(k === "in" ? g + n : g - n), lf = t.qty ? Math.max(0, n3(t.qty - now)) : 0, full = t.qty && !lf, wait = !full && rest === "wait", eta = v("q_eta2"), sup2 = v("q_sup2"), last = full ? "اكتمل الطلب ✅" : wait ? (t.qty ? `باقي ${num(lf)}` : "ولسا في باقي") + (eta ? `، متوقع ${dm(eta)}` : "") : t.qty ? "وانسكّر الطلب بدون الباقي" : "اكتمل الطلب ✅";
    const txt = `${k === "in" ? `📦 وصل ${num(n)}${unit(t)}${sup ? " من " + sup : ""}` : `↩️ رجّعنا ${num(n)}${unit(t)}${why ? ` (${why})` : ""}`}${t.qty ? `، صار الواصل ${num(now)} من ${num(t.qty)}` : ""}، ${last}${nt ? "\n📝 " + nt : ""}`, m = bSay(b, t, txt, a);
    const rc = { q: k === "in" ? n : -n, by: me.name, uid: me.uid, at: Date.now(), ...(k === "in" ? { sup, who: v("q_who") } : { why }), n: nt, ...(m.fileId ? { f: m.fileId, vs: m.vs || 0 } : {}) };
    const st = wait ? { ...bWait(), eta, sup: sup2 || sup || t.sup || "" } : t.status === "done" ? { end: full || !t.qty ? "" : "s" } : bFin(full || !t.qty ? "" : "s");
    up({ ...bStamp(), ...bStart(t), ...rev0(t), ...st, ["rc." + rid]: rc, rcId: rid }); if (k === "in" && (pr || inv)) priceSet(b, t, rid, pr, $("q_cur").value, inv);
    log(k === "in" ? "buy_in" : "buy_out", `${num(n)}${unit(t)}، ${last}`); bOpen.delete(t.id);
  } else if (k === "st") {
    const eta = v("q_eta"), nw = t.status === "todo"; if (!nw && sup === (t.sup || "") && eta === (t.eta || "")) return $("qdlg").classList.remove("on"); const x = [sup && "المورد " + sup, eta && "متوقع يوصل " + dm(eta)].filter(Boolean).join("، ");
    up({ ...bStamp(), ...bStart(t), ...(nw ? { status: "doing" } : {}), sup, eta }); bSay(b, t, nw ? "⏳ الطلب صار قيد الشراء" + (x ? "، " + x : "") : "🚚 " + (x || "انشال المورد والموعد")); log("buy_st", x);
  } else if (k === "cl") { up({ ...bStamp(), ...bStart(t), ...rev0(t), ...bFin("s") }); bSay(b, t, `✅ انسكّر الطلب بدون الباقي، ${prog(t)}${nt ? "\n📝 " + nt : ""}`); log("buy_done", prog(t)) }
  else if (k === "x") { up(bFin("x")); bSay(b, t, "✖️ انلغى الطلب" + (nt ? ": " + nt : "")); log("buy_x", nt) }
  else { priceSet(b, t, r, pr, $("q_cur").value, inv); log("buy_price", pr ? `${num(pr)} ${$("q_cur").value}` : "الفاتورة") }
  $("qdlg").classList.remove("on"); b.commit().catch(er => buyErr(er, t.id, newRc)); drawBuy();
};
function buyAct(t, k, btn) {
  if (k === "more" || k === "log") { const s = k === "more" ? bOpen : bLog; s.has(t.id) ? s.delete(t.id) : s.add(t.id); drawBuy(); return drawThread() }
  if (k === "ed") return canEditB(t) && buyDlg(t);
  if (k === "ok") { const b = writeBatch(fs); b.update(dc("tasks", t.id), { ...bStamp(), ...bStart(t), ...rev0(t), ...bFin("") }); bSay(b, t, `✅ اكتمل الطلب، ${prog(t)}`); logOp(b, "buy_done", { title: t.title, ch: t.dept, task: t.id, to: prog(t) }); return b.commit().catch(er => buyErr(er)) }
  if (k === "rx") {
    // الشطب بيخلي السطر ظاهر ومشطوب باسم اللي شطبه، والعدد بيرجع ينحسب بدونه. إذا رجع الطلب ناقص بيرجع ينفتح
    const r = rcs(t).find(x => x.id === btn.dataset.r); if (!r || r.x || !twoTap(btn, "متأكد؟ شطب")) return; const g = n3(got(t) - r.q), back = t.status === "done" && !t.end && (t.qty ? g < t.qty : g <= 0), b = writeBatch(fs), txt = `${r.q < 0 ? "مرتجع" : "استلام"} ${num(Math.abs(r.q))}${unit(t)}`;
    b.update(dc("tasks", t.id), { ...bStamp(), ...bStart(t), ...(back || t.status === "todo" ? bWait() : {}), [`rc.${r.id}.x`]: me.name, [`rc.${r.id}.xUid`]: me.uid, [`rc.${r.id}.xAt`]: Date.now(), rcId: r.id });
    bSay(b, t, `🗑 انشطب ${txt}، كان مسجّل بالغلط`); logOp(b, "buy_rx", { title: t.title, ch: t.dept, task: t.id, to: txt }); return b.commit().catch(er => buyErr(er));
  }
  qDlg(t, k, btn.dataset.r);
}
/* ---------- إعدادات المشتريات (الإدارة) ---------- */
let bcd = false;
function drawABuy() {
  if (!me || lvl() < 3) return; const c = buyCfg(), o = officers(); $("bc_who").textContent = o.length ? o.map(u => u.name).join("، ") : "ما في حدا محدد، فالتذكير بيطلع للمدير";
  const e = cfg.channels.find(x => x.id === c.dept), see = e ? Object.values(users).filter(u => u.active && u.role < 3 && userSees(u, e.id)).map(u => u.name) : [];
  // قسم لحاله، أو لسا مربوط بمحادثة من قبل، أو مسكّر
  $("bc_sec").innerHTML = !e ? `<p>قسم المشتريات مسكّر هلأ، ما حدا بيشوفه.</p><button type="button" class="ghost" data-bs="1">افتح قسم المشتريات</button>` : !isSec(e) ? `<p class="gnote">المشتريات لسا مربوطة بمحادثة "${esc(e.name)}"، فما بيشوفها غير اللي بيشوف هالمحادثة.</p><button type="button" class="ghost" data-bs="1">افصلها لقسم لحالها</button>` : `<p>بيشوف القسم: <b>${Array.isArray(e.members) ? see.map(esc).join("، ") || "المدراء بس" : "الكل"}</b>. بتغيّره من عند اسم كل شخص.</p><button type="button" class="ghost" data-nv="apeople">👤 اختار مين بيشوفه</button> <button type="button" class="ghost" data-bh="1">سكّر القسم عن الكل</button>`;
  if (bcd) return; $("bc_u").value = c.u; $("bc_n").value = c.n; $("bc_cats").value = c.cats.join("\n");
}
$("abuy").addEventListener("input", () => { bcd = true; $("bcdirty").textContent = "في تغييرات ما انحفظت" });
$("bc_sec").onclick = e => {
  const b = e.target.closest("button"); if (!b || b.dataset.nv) return; if (b.dataset.bh && !twoTap(b, "متأكد؟ الطلبات بتضل محفوظة، بس ما حدا بيشوفها")) return; b.disabled = true;
  if (b.dataset.bh) { const w = writeBatch(fs), lg = uid(), rm = L => { const i = L.findIndex(c => c.id === buyDept() && isSec(c)); if (i >= 0) L.splice(i, 1) }; chanPut(w, rm, lg); logOp(w, "buy_cfg", { id: lg, to: "تسكّر قسم المشتريات" }); return w.commit().catch(er => { fail("ما انحفظ", er); drawABuy() }) }
  const w = writeBatch(fs), lg = uid(), x = chanPut(w, buySec, lg); logOp(w, "buy_cfg", { id: lg, to: "المشتريات صارت قسم لحالها" }); const p = w.commit(); p.catch(er => { fail("ما انحفظ", er); drawABuy() }); split(x, p) };
$("bcsave").onclick = () => {
  const n = i => Math.max(0, Math.min(90, Math.round(pnum($(i).value) || 0))), cats = [...new Set($("bc_cats").value.split("\n").map(x => x.trim().slice(0, 30)).filter(Boolean))].slice(0, 30), w = writeBatch(fs);
  w.update(dc("config", "main"), { buy: { dept: buyDept(), u: n("bc_u"), n: n("bc_n"), cats: cats.length ? cats : CATS }, lg: logOp(w, "buy_cfg", { to: `التذكير: عاجل ${buyCfg().u} صار ${n("bc_u")}، عادي ${buyCfg().n} صار ${n("bc_n")}. الفئات: ${cats.length}` }) }); bcd = false; $("bcdirty").textContent = "";
  w.commit().catch(e => fail("ما انحفظت الإعدادات", e)); toast("✓ انحفظت الإعدادات", "المشتريات");
};

/* ================= ورقة الإنتاج ================= */
// prod/{يوم}: اليوم كله بمستند واحد. l = {رقم الخط: {t اسمه، k كيلو طالع، w كيلو هدر، s دقايق توقف، y السبب، x ملاحظة، off ما اشتغل، no انمسح، by, uid, at}}، li = آخر خط انكتب
// الخطوط وأسباب التوقف من الإدارة (config/main.prod). الكيلوات ما بتنجمع بين الخطوط، لأن نفس الكيلو بيمرق على أكتر من خط
const PWHY = ["عطل ماكينة", "كهرباء", "نقص مواد", "تبديل قالب أو لون", "نقص عمال", "سبب تاني"], PSTOP = [[0, "ما توقف"], [15, "15 د"], [30, "30 د"], [60, "ساعة"], [120, "ساعتين"]];
let pday = {}, pmon = {}, pDay = "", pView = "day", todV = "", attV = "", prL = null;
const prodCfg = () => {
  const p = cfg.prod || {}, A = (Array.isArray(p.l) ? p.l : []).filter(x => x?.id && x.name), G = (p.g || []).filter(g => g?.id).map(g => ({ ...g, u: g.u || "شوال", m: g.del ? [] : A.filter(x => x.g === g.id) })), g = G.filter(g => g.m.length), l = A.filter(x => !x.g);
  return { set: l.length + g.length > 0, l: l.length || g.length ? l : [{ id: "all", name: "المعمل كله" }], g, G, z: p.z || [], c: p.c?.length ? p.c : PCLR, y: p.y?.length ? p.y : PWHY, from: p.from || "" };
};
const canProd = () => !!me && !isGate() && perm("prod");
const pDoc = d => pmon[d] || pday[d], pGot = (D, id) => { const v = D?.l?.[id]; return v && !v.no ? v : null };
// خط انحذف من الإدارة بيضل ظاهر بالأيام اللي إله فيها أرقام
const oldL = D => ents(D?.l).filter(v => !v.no && !v.g);
const pLines = Ds => { const l = prodCfg().l, seen = new Set(l.map(x => x.id)), old = []; Ds.forEach(D => oldL(D).forEach(v => { if (!seen.has(v.id)) { seen.add(v.id); old.push({ id: v.id, name: v.t || "خط محذوف" }) } })); return [...l, ...old] };
// شو ناقص بورقة يوم شغل. بس بعد ما المدير يكتب أسماء الخطوط
const pMiss = day => { const c = prodCfg(); return !c.set || isOff(day) ? [] : [...(day < c.from ? [] : c.l.filter(x => !pGot(pDoc(day), x.id))), ...pmMiss(day)] };
const pPct = (w, k) => w + k > 0 ? Math.round(1000 * w / (w + k)) / 10 + "%" : "·", pDate = d => `${WD[dOf(d).getDay()]} ${+d.slice(8)}/${+d.slice(5, 7)}`;
// وقت التوقف: بالكلام بالجمل، ومختصر بالجداول
const pMin = m => { const h = Math.floor(m / 60), r = m % 60, H = h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h + (h <= 10 ? " ساعات" : " ساعة"); const R = r === 1 ? "دقيقة" : r === 2 ? "دقيقتين" : r + (r < 11 ? " دقايق" : " دقيقة"); return !h ? R : r ? `${H} و${R}` : H }, pHm = m => dur(m * 6e4);
const pTxt = v => v.off ? "ما اشتغل" : [`${num(v.k)} كيلو`, v.w != null && `هدر ${num(v.w)} (${pPct(v.w, v.k)})`, v.s > 0 && `توقف ${pMin(v.s)}${v.y ? `، ${v.y}` : ""}`].filter(Boolean).join(" · ");
const subPday = () => { const td = today(); hrSub("pday", FID + td, query(col("prod"), where("day", "in", [addDays(td, -1), td])), l => pday = Object.fromEntries(l.map(x => [x.id, x]))) };
// نفس الشاشة للمشرف (اليوم ومبارح) وللمدير (أي يوم، وملخص الشهر)
function prodHtml(mgr) {
  const td = today(), y = addDays(td, -1), day = mgr ? pDay || td : supBack ? y : td, mo = day.slice(0, 7), k = mgr ? "pmon" : "pday"; subPday();
  if (mgr) hrSub("pmon", FID + mo, query(col("prod"), where("mo", "==", mo)), l => pmon = Object.fromEntries(l.map(x => [x.id, x])));
  if (hrSubs[k]?.err) return `<div class="empty">${mgr ? "ورقة الإنتاج ما بتشتغل لحد ما تنشر القواعد الجديدة (Rules) بـ Firebase." : "ورقة الإنتاج لسا مش شغّالة. خبّر المدير ينشر القواعد الجديدة."}</div><button type="button" class="btn wide" data-pr="1">🔄 جرّب مرة تانية</button>`;
  if (!hrOk[k]) return `<div class="empty">⏳ جاري التحميل…</div>`;
  if (prodCfg().g.length) return pmHtml(mgr);
  const c = prodCfg(), D = pDoc(day), ym = day === y ? [] : pMiss(y);
  const hint = !c.set ? mgr ? `<button type="button" class="res al" data-pc="1"><span>✏️</span><span><b>جهّز الورقة لكل ماكينة</b><small>هلأ في رقم واحد للمعمل كله. إذا كتبت كم ماكينة عندك، كل ماكينة بيصير إلها إنتاجها وهدرها وتوقفها.</small></span></button>` : "" : "";
  const head = !mgr ? `<div class="sg2" role="group" aria-label="اليوم"><button type="button" data-back="0" aria-pressed="${!supBack}">اليوم، ${pDate(td)}</button><button type="button" data-back="1" aria-pressed="${!!supBack}">مبارح، ${pDate(y)}</button></div>`
    : pModes();
  if (mgr && pView === "month") return head + pMoBar(mo) + prodMonth(mo) + (pDays(mo).some(D => oldL(D).length) ? pXbtn : "") + hint;
  const nav = mgr ? pDayBar(day) : "";
  return head + nav + pYbtn(ym) + (!mgr && supBack ? `<p class="okl askl">⚠️ عم تعبّي ورقة مبارح.</p>` : "") + (!mgr && isOff(day) ? `<p class="okl">يوم عطلة. عبّيها بس إذا كان في شغل.</p>` : "") +
    prodList(day) + hint;
}
function prodList(day) {
  const D = pDoc(day), L = pLines([D]), F = L.map(x => pGot(D, x.id)).filter(Boolean), W = F.reduce((s, v) => s + (v.w || 0), 0), S = F.reduce((s, v) => s + (v.s || 0), 0);
  return kpi([[`${F.length}/${L.length}`, "خطوط تعبّت"], [num(W), "كيلو هدر"], [S ? pHm(S) : "0", "توقف", S ? "bad" : ""]]) +
    L.map(x => { const v = pGot(D, x.id); return `<div class="hrow prl${v ? " ok" : ""}"><div class="hn"><b>${esc(x.name)}</b>${!v ? `<small>لسا ما تعبّى</small>` : v.off ? `<div class="bp">ما اشتغل</div>` : `<div class="bp">${num(v.k)} كيلو</div><small>${v.w != null ? `هدر ${num(v.w)} كيلو (${pPct(v.w, v.k)})` : "الهدر مش مكتوب"}</small>${v.s > 0 ? `<small class="bad">توقف ${pMin(v.s)}${v.y ? "، " + esc(v.y) : ""}</small>` : ""}`}${v?.x ? `<small>📝 ${esc(v.x)}</small>` : ""}${v ? `<small>${esc(v.by)} ${fmt(v.at)}</small>` : ""}</div><div class="acts"><button type="button" class="${v ? "" : "go"}" data-pl="${esc(x.id)}">${v ? "✏️ تعديل" : "✏️ عبّي"}</button></div></div>` }).join("") +
    (F.length === L.length ? `<p class="okl">✅ تعبّت الورقة كلها</p>` : "");
}
// الشهر: لكل خط مجموعه وهدره وتوقفه، وأكتر أسباب التوقف، وكيلو كل يوم
const pDays = mo => Object.values(pmon).filter(D => D.day?.startsWith(mo)).sort((a, b) => a.day.localeCompare(b.day));
const pMoBar = mo => { const [yy, mm] = mo.split("-"); return `<div class="pbar"><button type="button" class="small" data-pm="-1" aria-label="الشهر اللي قبله">▶</button><b>${MON[mm - 1]} ${yy}</b><button type="button" class="small" data-pm="1" ${mo === today().slice(0, 7) ? "disabled" : ""} aria-label="الشهر اللي بعده">◀</button></div>` };
const pDayBar = day => `<div class="pbar"><button type="button" class="small" data-pd="-1" aria-label="اليوم اللي قبله">▶</button><b>${day === today() ? "اليوم، " : ""}${pDate(day)}${isOff(day) ? " (عطلة)" : ""}</b><button type="button" class="small" data-pd="1" ${day === today() ? "disabled" : ""} aria-label="اليوم اللي بعده">◀</button></div>`;
const pXbtn = `<button type="button" class="ghost" data-px="1">${ic("sheet")} ملف إكسل</button>`, pMvBar = `<div class="sg2" role="group" aria-label="يوم أو شهر"><button type="button" data-pv="day" aria-pressed="@d">باليوم</button><button type="button" data-pv="month" aria-pressed="@m">ملخص الشهر</button></div>`, pModes = () => pMvBar.replace("@d", pView === "day").replace("@m", pView === "month");
const pYbtn = l => l.length ? `<button type="button" class="res al" data-py="1"><span>⚠️</span><span><b>ورقة مبارح لسا ناقصة</b><small>${l.map(x => esc(x.name)).join("، ")}. اكبس هون لتعبّيها.</small></span></button>` : "";
function prodMonth(mo) {
  const Ds = pDays(mo).filter(D => oldL(D).length), L = pLines(Ds), A = L.map(x => { const l = Ds.map(D => pGot(D, x.id)).filter(v => v && !v.off), ww = l.filter(v => v.w != null); return { x, n: l.length, k: n3(l.reduce((s, v) => s + v.k, 0)), w: n3(ww.reduce((s, v) => s + v.w, 0)), kw: ww.reduce((s, v) => s + v.k, 0), s: l.reduce((s, v) => s + (v.s || 0), 0) } });
  const Y = {}; Ds.forEach(D => oldL(D).forEach(v => { if (!v.off && v.s > 0) { const y = Y[v.y || "بدون سبب"] ||= { n: 0, s: 0 }; y.n++; y.s += v.s } })); const R = Object.entries(Y).sort((a, b) => b[1].s - a[1].s), T = A.reduce((s, a) => s + a.s, 0);
  return (!Ds.length ? `<p class="okl">ما في أرقام مكتوبة بهالشهر.</p>` :
    kpi([[Ds.length, "أيام مكتوبة"], [num(A.reduce((s, a) => s + a.w, 0)), "كيلو هدر"], [T ? pHm(T) : "0", "توقف", T ? "bad" : ""]]) +
    `<h3 class="ph">كل خط</h3><div class="tw"><table class="hrt pt"><thead><tr><th>الخط</th><th>كيلو</th><th>معدّل اليوم</th><th>هدر</th><th>توقف</th></tr></thead><tbody>${A.map(a => `<tr><td>${esc(a.x.name)}</td><td><b>${num(a.k)}</b></td><td>${a.n ? num(Math.round(a.k / a.n)) : "·"}</td><td>${a.w ? `${num(a.w)} (${pPct(a.w, a.kw)})` : "·"}</td><td class="${a.s ? "bad" : ""}">${a.s ? pHm(a.s) : "·"}</td></tr>`).join("")}</tbody></table></div>` +
    (R.length ? `<h3 class="ph">ليش توقفنا</h3><div class="tw"><table class="hrt pt"><thead><tr><th>السبب</th><th>كم مرة</th><th>الوقت</th></tr></thead><tbody>${R.map(([y, v]) => `<tr><td>${esc(y)}</td><td>${v.n}</td><td><b>${pHm(v.s)}</b></td></tr>`).join("")}</tbody></table></div>` : "") +
    `<h3 class="ph">كيلو كل يوم</h3><div class="tw"><table class="hrt pt"><thead><tr><th>اليوم</th>${L.map(x => `<th>${esc(x.name)}</th>`).join("")}</tr></thead><tbody>${[...Ds].reverse().map(D => `<tr><td><button type="button" class="lnk" data-pg="${D.day}">${pDate(D.day)}</button></td>${L.map(x => { const v = pGot(D, x.id); return `<td>${!v ? "·" : v.off ? "ما اشتغل" : num(v.k)}</td>` }).join("")}</tr>`).join("")}</tbody></table></div>
  <p class="okl">نسبة الهدر = الهدر من (الطالع + الهدر). ما منجمع كيلوات الخطوط مع بعض، لأن نفس الكيلو ممكن يمرق على أكتر من خط.</p>`);
}
const PXH = ["التاريخ", "اليوم", "الخط", "كيلو طالع", "كيلو هدر", "هدر %", "دقايق توقف", "السبب", "ملاحظة", "كتبها"];
const pRows = Ds => Ds.flatMap(D => oldL(D).sort((a, b) => (a.t || "").localeCompare(b.t || "", "ar")).map(v => [D.day, WD[dOf(D.day).getDay()], v.t || "", v.off ? "ما اشتغل" : v.k, v.off ? "" : v.w ?? "", !v.off && v.w != null && v.w + v.k > 0 ? Math.round(1000 * v.w / (v.w + v.k)) / 10 : "", v.off ? "" : v.s || 0, v.y || "", v.x || "", v.by || ""]));
// كبسات ورقة الإنتاج، نفسها بتاب المشرف وبصفحة المدير. بترجّع true إذا الكبسة إلها
function prodTap(d) {
  const mgr = lvl() >= 3, td = today(), M = prodCfg().g.length > 0, day = M ? pmAt(mgr).d : mgr ? pDay || td : supBack ? addDays(td, -1) : td, go = () => { mgr ? drawToday() : drawAtt(); return true }; if (M && pmTap(d, mgr, go)) return true;
  if (d.pl) { prodDlg(day, d.pl); return true }
  if (d.pr) { ["pday", "pmon"].forEach(k => { hrSubs[k]?.off(); delete hrSubs[k] }); return go() }
  if (d.pv) { pView = d.pv; return go() }
  if (d.pd) { const n = addDays(day, +d.pd); if (n <= td) pDay = n; return go() }
  if (d.pm) { const [y, m] = day.split("-").map(Number), f = iso(new Date(y, m - 1 + +d.pm, 1, 12)), end = iso(new Date(y, m + +d.pm, 0, 12)); if (f <= td) pDay = end < td ? end : td; return go() }
  if (d.pg) { pDay = d.pg; pView = "day"; return go() }
  if (d.py) { mgr ? (pDay = addDays(td, -1), pView = "day") : supBack = 1; return go() }
  if (d.px) { const mo = day.slice(0, 7), Ds = pDays(mo), old = pRows(Ds), m = pmXls(Ds); giveFile(xlsxAll([...(m.length ? [["الماكينات " + mo, [PMH, ...m]], ["المجموع " + mo, pmXsum(Ds)]] : []), ...(old.length || !m.length ? [["الإنتاج " + mo, [PXH, ...old]]] : [])]), `إنتاج-${mo}.xlsx`); return true }
  if (d.pc) { show("admin"); navGo("aprod"); return true }
  return false;
}
// ملخص مبارح واليوم بصفحة المدير
function prodToday() {
  const td = today(), y = addDays(td, -1), c = prodCfg(), open = `<button type="button" class="ghost" data-tv="prod">${ic("scale")} افتح ورقة الإنتاج</button>`; if (hrSubs.pday?.err) return `<p>ورقة الإنتاج ما بتشتغل لحد ما تنشر القواعد الجديدة (Rules) بـ Firebase.</p><button type="button" class="ghost" data-pr="1">🔄 نشرتها، جرّب مرة تانية</button>`; if (!hrOk.pday) return `<p>⏳ جاري التحميل…</p>`;
  const day = d => { const D = pDoc(d), l = pLines([D]).map(x => [x, pGot(D, x.id)]), f = l.filter(x => x[1]), m = pMiss(d), M = pmToday(d); return f.length || M ? `<p><b>${d === td ? "اليوم" : "مبارح"}:</b></p>${M}${f.map(([x, v]) => `<p>${esc(x.name)}: ${esc(pTxt(v))}</p>`).join("")}${m.length ? `<p class="askl">لسا ناقص: ${m.map(x => esc(x.name)).join("، ")}</p>` : ""}` : d === y && m.length ? `<p class="askl">ورقة مبارح لسا ما تعبّت.</p>` : "" }, h = day(td) + day(y);
  return (h || `<p>${c.set ? "لسا ما انكتب شي لليوم." : "كل يوم، شو طلع من كل ماكينة، وكم هدر، وكم وقفت وليش. جهّزها مرة وحدة بالإدارة، والمشرف بيعبّيها."}</p>`) + (c.set ? open : `<button type="button" class="ghost" data-pc="1">✏️ جهّز ورقة الإنتاج</button>${h ? open : ""}`);
}
/* ---------- كل ماكينة لحالها، حسب الوردية ---------- */
// config/main.prod: g = أقسام الماكينات [{id, name, q = بالقياس واللون، u وحدة العدّ، f من أي يوم، del انحذف}]، والماكينة سطر بـ l وإلها g. z القياسات، c الألوان، d1 = ورقة وحدة لليوم كله
// سطر الماكينة باليوم مفتاحه {ماكينة}_{وردية}: q = [{z قياس، c لون، n عدد}]، n مجموعهم، k كيلو طالع، w هدر، s وy توقف وسببه، off ما اشتغلت. و{قسم}_{وردية}_rest = كل الباقي ما اشتغلوا، بكتابة وحدة
const PCLR = ["أبيض", "أسود", "ملون"], CDOT = { "أبيض": "#fff", "أسود": "#111", "ملون": "conic-gradient(#e8251a,#f0a020,#2e7d32,#1f5fa8,#e8251a)", "أحمر": "#d81f14", "أخضر": "#2e7d32", "أزرق": "#1f5fa8", "أصفر": "#f2c811", "برتقالي": "#f0861a", "بني": "#7a4b2a", "رمادي": "#8a96a0", "زهري": "#e77aa5", "ذهبي": "#c9a13b" };
let pmS = { g: "", v: "", d: "", f: "*", t: 0 }, pmE = null; // pmS = شو المفتوح بالورقة: القسم والوردية واليوم، f وردية الملخص. pmE = الماكينة المفتوحة للتعبية
const pShs = () => cfg.prod?.d1 || shs().length < 2 ? [{ id: "d", name: "", from: "00:00", to: "00:00" }] : shs(), pShN = v => v === "d" ? "" : shName(v), cdot = c => CDOT[c] ? `<i class="cdt" style="background:${CDOT[c]}" aria-hidden="true"></i>` : "";
const pmGot = (D, m, v) => { const r = pGot(D, `${m.id}_${v}`), a = !r && pGot(D, `${m.g}_${v}_rest`); return r || (a ? { ...a, rest: true } : null) };
const pmLeft = (day, v, gid) => { const D = pDoc(day); return prodCfg().g.filter(g => !gid || g.id === gid).flatMap(g => g.m.filter(m => !pmGot(D, m, v))) };
// الناقص بيوم: سطر لكل وردية خلصت ولسا فيها ماكينات ما انكتب عنها شي
function pmMiss(day) {
  const G = prodCfg().g.filter(g => day >= (g.f || "")); return !G.length ? [] : pShs().filter(s => Date.now() >= shSpan(s, day)[1]).flatMap(s => { const l = G.map(g => [g, pmLeft(day, s.id, g.id).length]).filter(x => x[1]); return l.length ? [{ name: `${s.name ? s.name + ": " : ""}${l.map(([g, n]) => g.name + (n < g.m.length ? ` (باقي ${n})` : "")).join(" و")}`, v: s.id, g: l[0][0].id }] : [] });
}
// الورقة بتتعبّى بآخر الوردية أو بعدها بشوي: إذا اللي خلصت من أقل من 3 ساعات لسا ناقصة منفتح عليها، وإلا عالماشية هلأ.
// ما منرجع لورديّة قبل ما تتجهّز الورقة، ولا لوردية بيوم عطلة ما اشتغلوا فيها
function pAuto() {
  const n = Date.now(), td = today(), S = pShs(), [a, b] = [addDays(td, -1), td].flatMap(d => S.map(s => ({ d, v: s.id, t: shSpan(s, d) }))).filter(x => x.t[0] <= n).sort((p, q) => q.t[0] - p.t[0]);
  const due = x => prodCfg().g.some(g => x.d >= (g.f || "") && pmLeft(x.d, x.v, g.id).length) && (!isOff(x.d) || pmRows([pDoc(x.d)], x.v).length > 0);
  return b && n - b.t[1] < 108e5 && due(b) ? b : a || { d: td, v: S[0].id };
}
// اختيار المستخدم بيضل 3 ساعات من آخر كبسة
function pmAt(mgr) {
  const td = today(), S = pShs(), on = Date.now() - pmS.t < 108e5 && S.some(s => s.id === pmS.v), a = pAuto(); if (mgr) { const d = pDay || td; return { d, v: on ? pmS.v : d === a.d ? a.v : S[0].id } }
  return on && (pmS.d === td || pmS.d === addDays(td, -1)) ? { d: pmS.d, v: pmS.v } : { d: a.d, v: a.v };
}
const pDone = day => { const a = pAuto(); return prodCfg().l.every(x => pGot(pDoc(day), x.id)) && !pmLeft(a.d, a.v).length };
const pTag = (e, u = "") => `<span class="ptg">${cdot(e.c)}<bdi>${esc(e.z)}</bdi> ${esc(e.c)} <b>${num(e.n)}</b>${u ? " " + esc(u) : ""}</span>`, pStop = r => r.s > 0 ? `وقفت ${pMin(r.s)}${r.y ? `، ${r.y}` : ""}` : "";
const pmTxt = (r, g) => r.off ? "متوقفة" + (r.y ? `، ${r.y}` : "") + (r.x ? ` (${r.x})` : "") : [g.q ? `${(r.q || []).map(e => `${e.z} ${e.c} ${num(e.n)}`).join("، ") || 0} ${g.u}` : r.k != null && `${num(r.k)} كيلو`, r.w != null && `هدر ${num(r.w)}`, pStop(r), r.x && `(${r.x})`].filter(Boolean).join(" · ");
// كل سطور الماكينات بهالأيام. اللي انكتبوا "الباقي متوقفين" بيطلع كل واحد لحاله
function pmRows(Ds, v = "*") {
  const G = prodCfg().g, nm = new Map(G.flatMap(g => g.m).map(m => [m.id, m.name])); return Ds.flatMap(D => {
    const R = ents(D?.l).filter(r => r.g && !r.no && (v === "*" || r.sh === v)), own = new Set(R.map(r => r.id));
    return R.flatMap(r => r.rest ? (G.find(g => g.id === r.g)?.m || []).filter(m => !own.has(m.id + "_" + r.sh)).map(m => ({ ...r, m: m.id, t: m.name, day: D.day })) : (m => [{ ...r, m, t: nm.get(m) || r.t || "ماكينة محذوفة", day: D.day }])(r.id.slice(0, -1 - r.sh.length)));
  });
}
const sumBy = (l, k) => n3(l.reduce((s, x) => s + (x[k] || 0), 0));
function pmSum(R, g) {
  const z = name => ({ name, n: 0, k: 0, kn: 0, w: 0, kw: 0, s: 0, on: 0, off: 0 }), M = new Map(g.m.map(m => [m.id, z(m.name)])), Q = {};
  R.filter(r => r.g === g.id).forEach(r => {
    if (!M.has(r.m)) M.set(r.m, z(r.t)); const x = M.get(r.m); if (r.off) { x.off++; return } x.on++; ["n", "k", "w", "s"].forEach(k => x[k] = n3(x[k] + (r[k] || 0))); if (g.q || r.k != null) x.kn++; if (r.w != null) x.kw = n3(x.kw + (r.k || 0));
    (r.q || []).forEach(e => { const q = Q[e.z] ||= {}; q[e.c] = n3((q[e.c] || 0) + e.n) });
  });
  const l = [...M.values()]; return { l, Q, n: sumBy(l, "n"), k: sumBy(l, "k"), kn: sumBy(l, "kn"), w: sumBy(l, "w"), on: l.filter(x => x.on).length, any: l.some(x => x.on || x.off) };
}
const zCmp = L => (a, b) => { const i = L.indexOf(a), j = L.indexOf(b); return i >= 0 && j >= 0 ? i - j : i >= 0 ? -1 : j >= 0 ? 1 : a.localeCompare(b, "ar", { numeric: true }) };
// جدول القياسات والألوان
function pmQtab(x) {
  const c = prodCfg(), Z = Object.keys(x.Q).sort(zCmp(c.z)), K = [...new Set([...c.c, ...Z.flatMap(z => Object.keys(x.Q[z]))])], v = n => n ? num(n) : `<span class="z">0</span>`, S = l => n3(l.reduce((a, b) => a + b, 0)), col = k => S(Z.map(z => x.Q[z][k] || 0)); if (!Z.length) return "";
  return `<div class="tw"><table class="hrt pt pq"><thead><tr><th>القياس</th>${K.map(k => `<th>${cdot(k)} ${esc(k)}</th>`).join("")}<th>المجموع</th></tr></thead><tbody>${Z.map(z => `<tr><td><b><bdi>${esc(z)}</bdi></b></td>${K.map(k => `<td>${v(x.Q[z][k])}</td>`).join("")}<td><b>${num(S(Object.values(x.Q[z])))}</b></td></tr>`).join("")}${Z.length > 1 ? `<tr class="tot"><td>الكل</td>${K.map(k => `<td>${v(col(k))}</td>`).join("")}<td>${num(x.n)}</td></tr>` : ""}</tbody></table></div>`;
}
// شريط لكل ماكينة، والرقم جنبه
function pmBars(x, g, month) {
  const k = g.q ? "n" : x.kn ? "k" : "w", u = k === "n" ? g.u : "كيلو", mx = Math.max(1, ...x.l.map(m => m[k])), d1 = pShs()[0].id === "d";
  return `<h4 class="ph4">${k === "w" ? "هدر" : "إنتاج"} كل ماكينة</h4><div class="tw">${x.l.map(m => { const s = [k !== "w" && m.w > 0 && `هدر ${num(m.w)} كيلو${m.kw ? ` (${pPct(m.w, m.kw)})` : ""}`, m.s > 0 && `وقفت ${pMin(m.s)}`, month && m.on > 1 && `اشتغلت ${d1 ? nDays(m.on) : cnt(m.on, "وردية", "ورديتين", "ورديات")}، بالمعدّل ${num(Math.round(m[k] / m.on))}`].filter(Boolean).join(" · ");
    return `<div class="mbr"><b>${esc(m.name)}</b><span class="${m.on ? "mbt" : ""}" aria-hidden="true">${m[k] ? `<i style="width:${Math.max(2, Math.round(100 * m[k] / mx))}%"></i>` : ""}</span><span class="mbn">${!m.on ? m.off ? "متوقفة" : "ما تعبّت" : k === "k" && !m.kn ? "مش مكتوب" : `<b>${num(m[k])}</b> ${esc(u)}`}</span>${s ? `<small>${s}</small>` : ""}</div>` }).join("")}</div>`;
}
// ملخص يوم أو شهر. f = وردية وحدة، أو "*" الكل
function pmSumHtml(Ds, f, month) {
  const R = pmRows(Ds, f), G = prodCfg().G.filter(g => g.m.length || R.some(r => r.g === g.id)); if (!R.length) return `<p class="okl">${month ? "ما في أرقام مكتوبة بهالشهر." : "لسا ما انكتب شي."}</p>`;
  const cols = l => G.map(g => { const L = l.filter(r => r.g === g.id && !r.off); return `<td>${g.q || L.some(r => r.k != null) ? num(sumBy(L, g.q ? "n" : "k")) : "·"}</td><td>${num(sumBy(L, "w"))}</td>` }).join(""), tab = (h, a, rows) => `<h3 class="ph">${h}</h3><div class="tw"><table class="hrt pt"><thead><tr><th>${a}</th>${G.map(g => `<th>${esc(g.name)}<br><small>${esc(g.q ? g.u : "كيلو")}</small></th><th>هدره<br><small>كيلو</small></th>`).join("")}</tr></thead><tbody>${rows.map(([t, l]) => `<tr><td>${t}</td>${cols(l)}</tr>`).join("")}</tbody></table></div>`;
  const sh = [...new Set(R.map(r => r.sh))].sort(zCmp(pShs().map(s => s.id))), Y = {}; R.forEach(r => { if (!r.y || !(r.off || r.s > 0)) return; const y = Y[r.y] ||= { n: 0, s: 0, off: 0 }; if (r.off) y.off++; else { y.n++; y.s += r.s } }); const W = Object.entries(Y).sort((a, b) => b[1].s - a[1].s || b[1].off - a[1].off), N = month ? [] : R.filter(r => r.x && !r.rest), full = pShs()[0].id === "d" ? "يوم كامل" : "وردية كاملة";
  return G.map(g => { const x = pmSum(R, g); return `<h3 class="ph">${esc(g.name)}</h3>` + (x.any ? kpi([[`${x.on}/${x.l.length}`, "ماكينة اشتغلت"], ...(x.kn ? [[num(g.q ? x.n : x.k), g.q ? esc(g.u) : "كيلو طالع"]] : []), [num(x.w), "كيلو هدر"]]) + (g.q ? pmQtab(x) : "") + (x.on ? pmBars(x, g, month) : "") : `<p class="okl">لسا ما تعبّى.</p>`) }).join("") +
    (sh.length > 1 ? tab("كل وردية", "الوردية", sh.map(v => [esc(pShN(v) || "بدون وردية"), R.filter(r => r.sh === v)])) : "") +
    (W.length ? `<h3 class="ph">ليش وقفت الماكينات</h3><div class="tw"><table class="hrt pt"><thead><tr><th>السبب</th><th>وقت التوقف</th><th>كم مرة</th>${W.some(x => x[1].off) ? `<th>${full}</th>` : ""}</tr></thead><tbody>${W.map(([y, v]) => `<tr><td>${esc(y)}</td><td><b>${v.s ? pHm(v.s) : "·"}</b></td><td>${v.n || "·"}</td>${W.some(x => x[1].off) ? `<td>${v.off || "·"}</td>` : ""}</tr>`).join("")}</tbody></table></div>` : "") +
    (N.length ? `<h3 class="ph">📝 ملاحظات</h3><div class="pcard tod">${N.map(r => `<p><b>${esc(r.t)}${pShN(r.sh) ? "، " + esc(pShN(r.sh)) : ""}:</b> ${esc(r.x)} <small>(${esc(r.by)})</small></p>`).join("")}</div>` : "") +
    (month ? tab("كل يوم", "اليوم", [...new Set(R.map(r => r.day))].sort().reverse().map(d => [`<button type="button" class="lnk" data-pg="${d}">${pDate(d)}</button>`, R.filter(r => r.day === d)])) : "");
}
const shS = n => n.replace(/^الوردية\s+/, ""), pmPills = (a, l, x, t) => `<div class="gch${l.length < 4 ? " two" : ""}" role="group" aria-label="${t}">${l.map(([k, h]) => `<button type="button" data-${a}="${esc(k)}" aria-pressed="${x === k}">${h}</button>`).join("")}</div>`;
// نفس الشاشة للمشرف (اليوم ومبارح) وللمدير (أي يوم، وملخص الشهر)
function pmHtml(mgr) {
  const c = prodCfg(), S = pShs(), td = today(), y = addDays(td, -1), { d: day, v } = pmAt(mgr), mo = day.slice(0, 7), left = Object.fromEntries(c.g.map(g => [g.id, pmLeft(day, v, g.id).length])), flt = S.length > 1 ? pmPills("mf", [["*", "الكل"], ...S.map(s => [s.id, shIc(s.id) + esc(shS(s.name))])], pmS.f, "الوردية") : "";
  if (mgr && pView === "month") { const Ds = pDays(mo), old = Ds.some(D => oldL(D).length); return pModes() + pMoBar(mo) + (!old || pmRows(Ds).length ? flt + pmSumHtml(Ds, pmS.f, true) : "") + (old ? `<h3 class="ph">خطوط بدون ماكينات</h3>` + prodMonth(mo) : "") + (Ds.length ? pXbtn : "") }
  const T = c.g.map(g => [g.id, `${esc(g.name)} <small>${left[g.id] ? "باقي " + left[g.id] : "✓"}</small>`]), sm = ["sum", "الملخص"]; if (c.l.length) T.push(["lines", "خطوط"]); mgr ? T.unshift(sm) : T.push(sm);
  const cur = T.some(t => t[0] === pmS.g) ? pmS.g : mgr ? "sum" : (c.g.find(g => left[g.id]) || c.g[0]).id, g = c.g.find(x => x.id === cur), s = S.find(x => x.id === v), ms = isOff(day) ? [] : pmMiss(day);
  return (mgr ? pModes() + pDayBar(day) : `<div class="sg2" role="group" aria-label="اليوم"><button type="button" data-md="0" aria-pressed="${day === td}">اليوم، ${pDate(td)}</button><button type="button" data-md="1" aria-pressed="${day === y}">مبارح، ${pDate(y)}</button></div>`) + pYbtn(day === y ? [] : pMiss(y)) +
    (cur === "sum" ? flt : g && S.length > 1 ? pmPills("ms", S.map(x => [x.id, shIc(x.id) + esc(S.length > 2 ? shS(x.name) : x.name)]), v, "الوردية") : "") + pmPills("mg", T, cur, "القسم") +
    (!mgr && day === y ? `<p class="okl askl">${shNight(v) && cur !== "lines" ? `${ic("moon")} ${esc(s.name)} بلّشت مبارح، فالورقة على يوم مبارح.` : "⚠️ عم تعبّي ورقة مبارح."}</p>` : "") + (!mgr && isOff(day) ? `<p class="okl">يوم عطلة. عبّيها بس إذا كان في شغل.</p>` : "") +
    (g && Date.now() < shSpan(s, day)[0] ? `<p class="okl askl">⚠️ ${esc(s.name)} لسا ما بلّشت (بتبلّش <bdi>${esc(s.from)}</bdi>). تأكد إنك عالوردية الصح.</p>` : "") +
    (cur === "sum" ? (ms.length && pmRows([pDoc(day)]).length ? `<p class="okl askl">لسا ناقص: ${ms.map(x => esc(x.name)).join("، ")}</p>` : "") + pmSumHtml([pDoc(day)], pmS.f) : g ? pmList(day, v, g) : prodList(day));
}
function pmList(day, v, g) {
  const D = pDoc(day), ids = new Set(g.m.map(m => m.id)), ex = pmRows([D], v).filter(r => r.g === g.id && !ids.has(r.m)).map(r => ({ id: r.m, name: r.t, g: g.id })), L = [...g.m, ...ex].map(m => [m, pmGot(D, m, v)]), F = L.filter(x => x[1]), on = F.map(x => x[1]).filter(r => !r.off), n = L.length - F.length, nx = prodCfg().g.find(x => x.id !== g.id && pmLeft(day, v, x.id).length);
  return kpi([[`${on.length}/${L.length}`, "ماكينة اشتغلت"], [num(sumBy(on, g.q ? "n" : "k")), g.q ? esc(g.u) : "كيلو طالع"], [num(sumBy(on, "w")), "كيلو هدر"]]) +
    L.map(([m, r]) => `<div class="hrow prl${!r ? "" : r.off ? " off" : " ok"}"><div class="hn"><b>${esc(m.name)}</b>${!r ? `<small>لسا ما تعبّت</small>` : r.off ? `<small>متوقفة${r.y ? "، " + esc(r.y) : ""} · ${esc(r.by)} ${fmt(r.at)}</small>` : (g.q ? r.q?.length ? `<div class="ptgs">${r.q.map(e => pTag(e)).join("")}</div>` : "" : r.k != null ? `<div class="bp">${num(r.k)} كيلو</div>` : "") + `<small>${[g.q && `المجموع ${num(r.n || 0)} ${esc(g.u)}`, r.w != null ? `هدر ${num(r.w)} كيلو${!g.q && r.k ? ` (${pPct(r.w, r.k)})` : ""}` : "الهدر مش مكتوب"].filter(Boolean).join(" · ")}</small>${r.s > 0 ? `<small class="bad">${esc(pStop(r))}</small>` : ""}`}${r?.x ? `<small>📝 ${esc(r.x)}</small>` : ""}${r && !r.off ? `<small>${esc(r.by)} ${fmt(r.at)}</small>` : ""}</div><div class="acts">${r ? "" : `<button type="button" data-mo="${esc(m.id)}">متوقفة</button>`}<button type="button" class="${r ? "" : "go"}" data-me="${esc(m.id)}">${r ? "✏️ تعديل" : "✏️ عبّي"}</button></div></div>`).join("") +
    (n ? `<button type="button" class="ghost" data-mr="${esc(g.id)}" data-rv="1">⏸ ${F.length ? n === 1 ? "الباقية متوقفة" : `الباقي (${n}) متوقفين` : "ولا ماكينة اشتغلت"}</button>` : `<p class="okl">✅ ${nx ? "خلص " + esc(g.name) : "تعبّت الورقة كلها"}</p>${nx ? `<button type="button" class="btn wide" data-mg="${esc(nx.id)}">كمّل على ${esc(nx.name)}</button>` : ""}`) +
    (pGot(D, `${g.id}_${v}_rest`) ? `<button type="button" class="ghost" data-mr="${esc(g.id)}" data-rv="0">↩️ رجّع اللي انكتبوا متوقفين مرة وحدة</button>` : "");
}
// كبسات شاشة الماكينات. بترجّع true إذا الكبسة إلها
function pmTap(d, mgr, go) {
  const at = pmAt(mgr), td = today(), y = addDays(td, -1), S = pShs(), set = o => { pmS = { ...pmS, v: at.v, d: at.d, t: Date.now(), ...o }; return go() }, grp = id => { const c = prodCfg(), r = pGot(pDoc(at.d), `${id}_${at.v}`); return c.g.find(g => g.m.some(m => m.id === id)) || c.G.find(g => g.id === r?.g) };
  if (d.mg) return set({ g: d.mg }); if (d.ms) return set({ v: d.ms }); if (d.mf) return set({ f: d.mf });
  if (d.md) { const n = +d.md ? y : td, ok = S.filter(s => shSpan(s, n)[0] <= Date.now()); return set({ d: n, v: ok.some(s => s.id === at.v) ? at.v : (ok.at(-1) || S[0]).id }) }
  if (d.me) { pmDlg(at.d, at.v, d.me); return true }
  if (d.mo) { const g = grp(d.mo), m = g?.m.find(x => x.id === d.mo); if (m) pmSave(at.d, at.v, g, m, { off: true }); return true }
  if (d.mr) { const g = prodCfg().g.find(x => x.id === d.mr); if (g) pmSave(at.d, at.v, g, null, +d.rv ? { off: true } : { no: true }); return true }
  if (d.py) { const x = pMiss(y)[0]; if (mgr) { pDay = y; pView = "day" } return set({ d: y, v: x?.v || at.v, g: x && !x.v ? "lines" : x?.g || pmS.g }) }
  if (d.pl) pmS = { ...pmS, g: "lines", v: at.v, d: at.d, t: Date.now() }; if (d.pg) pmS.g = "sum"; return false;
}
// اليوم بصفحة المدير: سطر لكل قسم
const pmToday = d => { const R = pmRows([pDoc(d)]); return !R.length ? "" : prodCfg().G.map(g => { const x = pmSum(R, g); return x.any ? `<p>${esc(g.name)}: ${x.kn ? `<b>${num(g.q ? x.n : x.k)}</b> ${esc(g.q ? g.u : "كيلو")} · ` : ""}هدر ${num(x.w)} كيلو · اشتغلت ${x.on} من ${x.l.length}</p>` : "" }).join("") };
/* ---------- إكسل: سطر لكل ماكينة ووردية وقياس ولون ---------- */
const PMH = ["التاريخ", "اليوم", "الوردية", "القسم", "الماكينة", "الحالة", "القياس", "اللون", "العدد", "الوحدة", "كيلو طالع", "كيلو هدر", "دقايق توقف", "السبب", "ملاحظة", "كتبها"], zNum = z => /^\d+(\.\d+)?$/.test(z) ? +z : z;
function pmXls(Ds) {
  const c = prodCfg(), G = new Map(c.G.map((g, i) => [g.id, { ...g, i }])), M = new Map(c.g.flatMap(g => g.m).map((m, i) => [m.id, i])), S = pShs().map(s => s.id), at = (x, n = 999) => x ?? n;
  return pmRows(Ds).sort((a, b) => a.day.localeCompare(b.day) || S.indexOf(a.sh) - S.indexOf(b.sh) || at(G.get(a.g)?.i) - at(G.get(b.g)?.i) || at(M.get(a.m)) - at(M.get(b.m))).flatMap(r => {
    const g = G.get(r.g) || {}, q = r.off || !r.q?.length ? [{}] : r.q; return q.map((e, i) => [r.day, WD[dOf(r.day).getDay()], pShN(r.sh), g.name || "", r.t, r.off ? "متوقفة" : "اشتغلت", zNum(e.z || ""), e.c || "", e.n ?? (g.q && !r.off ? 0 : ""), g.q ? g.u : "", ...(i ? ["", "", "", "", ""] : [r.off ? "" : r.k ?? "", r.off ? "" : r.w ?? "", r.off ? "" : r.s || 0, r.y || "", r.x || ""]), r.by || ""]);
  });
}
function pmXsum(Ds) {
  const R = pmRows(Ds), c = prodCfg(), G = c.G.map(g => [g, pmSum(R, g)]).filter(x => x[1].any);
  return [["القسم", "القياس", "اللون", "العدد", "الوحدة"], ...G.filter(([g]) => g.q).flatMap(([g, x]) => Object.keys(x.Q).sort(zCmp(c.z)).flatMap(z => Object.keys(x.Q[z]).sort(zCmp(c.c)).map(k => [g.name, zNum(z), k, x.Q[z][k], g.u]))), [], ["القسم", "الماكينة", "الإنتاج", "الوحدة", "كيلو هدر", "كم وردية اشتغلت", "كم وردية وقفت"], ...G.flatMap(([g, x]) => x.l.map(m => [g.name, m.name, g.q ? m.n : m.k, g.q ? g.u : "كيلو", m.w, m.on, m.off]))];
}
/* ---------- تعبية ماكينة ---------- */
// آخر قياس ولون اشتغلتهم الماكينة، حتى ما يعيد الاختيار كل يوم
const pmLast = id => { const l = [...new Map([...Object.values(pday), ...Object.values(pmon)].filter(D => D?.day).map(D => [D.day, D])).values()].flatMap(D => ents(D.l).filter(r => !r.no && r.q?.length && r.id.startsWith(id + "_"))).sort((a, b) => b.at - a.at)[0]; return l?.q.at(-1) };
function pmDlg(day, v, id) {
  const c = prodCfg(), r0 = pGot(pDoc(day), `${id}_${v}`), g = c.g.find(x => x.m.some(m => m.id === id)) || c.G.find(x => x.id === r0?.g), m = g?.m.find(x => x.id === id) || (g && { id, name: r0.t, g: g.id }), td = today(); if (!m) return; const r = pmGot(pDoc(day), m, v), la = !r0 && g.q ? pmLast(id) : null, val = x => x == null ? "" : String(x);
  pmE = { day, v, g, m, q: (r0?.q || []).map(e => ({ z: e.z, c: e.c, n: String(e.n) })), o: -1, y: r0?.y || "" }; if (!pmE.q.length) { pmE.q = [{ z: la?.z || "", c: la?.c || "", n: "" }]; pmE.o = 0 }
  $("pmform").reset(); $("pmerr").textContent = ""; $("pmh").innerHTML = `${ic("machine")} ${esc(m.name)}`; $("pmt").textContent = [pShN(v), (day === td ? "اليوم، " : day === addDays(td, -1) ? "مبارح، " : "") + pDate(day)].filter(Boolean).join(" · ");
  $("pm_off").checked = !!r?.off; $("pm_k").value = val(r0?.k); $("pm_w").value = val(r0?.w); $("pm_s").value = r0?.s ? String(r0.s) : ""; $("pm_x").value = r0?.x || ""; $("pm_kl").hidden = !!g.q; $("pm_d").open = !!(r0?.s || r0?.x || r?.off);
  const nx = pmNext(); $("pmnext").hidden = !nx; $("pmnext").textContent = nx ? `احفظ، وبعدها ${nx.name}` : ""; $("pmsave").className = nx ? "ghost" : "btn"; $("pmdel").hidden = !r0; $("pmdel").textContent = "🗑 امسح"; $("pmdel").classList.remove("warn");
  pmDraw(); $("pmdlg").classList.add("on"); $("pmform").scrollTop = 0; if (!r0 && !r) (g.q ? la && $("pm_n") : $("pm_k"))?.focus();
}
// الماكينة الجاي اللي لسا ما انكتب عنها شي، بنفس القسم والوردية
const pmNext = () => { const L = pmE.g.m, D = pDoc(pmE.day), i = L.findIndex(m => m.id === pmE.m.id); return [...L.slice(i + 1), ...L.slice(0, Math.max(0, i))].find(m => !pmGot(D, m, pmE.v)) };
// سطور القياسات: واحد مفتوح للكتابة، والباقي مختصرين
function pmDraw() {
  const { g, q, o } = pmE, c = prodCfg(), u = esc(g.u); $("pm_e").hidden = !g.q;
  if (g.q) $("pm_e").innerHTML = q.map((e, i) => {
    if (i !== o) return `<div class="pme mini">${pTag({ ...e, n: pnum(e.n) }, g.u)}<span class="pm2"><button type="button" class="small" data-e="${i}" aria-label="تعديل قياس ${esc(e.z)} ${esc(e.c)}">تعديل</button><button type="button" class="small" data-r="${i}" aria-label="حذف قياس ${esc(e.z)} ${esc(e.c)}">حذف</button></span></div>`;
    const ot = e.zo || !c.z.length || (e.z && !c.z.includes(e.z)), b = (k, x, on, h) => `<button type="button" data-${k}="${esc(x)}" aria-pressed="${on}">${h}</button>`;
    return `<div class="pme"><div class="pmt"><b>القياس</b>${q.length > 1 ? `<button type="button" class="lnk" data-r="${i}">احذف هالقياس</button>` : ""}</div>${c.z.length ? `<div class="gch wr" role="group" aria-label="القياس">${c.z.map(z => b("z", z, !ot && e.z === z, `<bdi>${esc(z)}</bdi>`)).join("")}${b("zo", 1, !!ot, "غيره")}</div>` : ""}${ot ? `<input id="pm_z" maxlength="20" autocomplete="off" aria-label="اكتب القياس" placeholder="اكتب القياس" value="${esc(e.z)}">` : ""}<b>اللون</b><div class="gch wr" role="group" aria-label="اللون">${[...new Set([...c.c, ...(e.c ? [e.c] : [])])].map(k => b("c", k, e.c === k, `${cdot(k)} ${esc(k)}`)).join("")}</div><label>كم ${u}؟<span class="qn"><input id="pm_n" maxlength="9" inputmode="decimal" autocomplete="off" enterkeyhint="next" value="${esc(e.n)}"><b>${u}</b></span></label></div>`;
  }).join("") + `<button type="button" class="pma" data-add="1">+ قياس تاني</button>`;
  pmLive();
}
function pmLive() {
  const { g, q } = pmE, off = $("pm_off").checked, K = $("pm_k").value.trim(), k = g.q ? NaN : pnum(K || "-"), w = pnum($("pm_w").value.trim() || "-"), s = pnum($("pm_s").value) || 0, n = q.map(e => pnum(e.n)).filter(x => x > 0); $("pm_b").hidden = $("pm_sw").hidden = off; $("pm_ds").textContent = off ? "ليش ما اشتغلت؟ (اختياري)" : "⏱ وقفت شوي، أو في ملاحظة؟";
  // 1.250 يعني كيلو وربع. اللي قصده ألف ومية وخمسين بننبهه
  const pt = [["pm_k", k], ["pm_w", w]].find(([i, x]) => x < 1000 && /^\d{1,3}[.٫,]\d{3}$/.test(digits($(i).value).trim())), odd = k > 0 && w > k; $("pm_live").className = "okl" + (pt || odd ? " bad" : "");
  $("pm_live").textContent = pt ? `هيك الرقم ${num(pt[1])} كيلو. إذا قصدك ${digits($(pt[0]).value).replace(/\D/g, "")}، اكتبه بدون نقطة.` : odd ? "الهدر أكتر من الطالع. تأكد من الأرقام." : k > 0 && w >= 0 ? `نسبة الهدر ${pPct(w, k)}` : g.q && n.length > 1 ? `المجموع ${num(n3(n.reduce((a, b) => a + b, 0)))} ${g.u}` : "";
  $("pm_sb").innerHTML = PSTOP.map(([m, t]) => `<button type="button" data-m="${m}" aria-pressed="${s === m}">${t}</button>`).join(""); $("pm_yb").hidden = !(off || s > 0); $("pm_yb").innerHTML = [...new Set([...prodCfg().y, ...(pmE.y ? [pmE.y] : [])])].map(t => `<button type="button" data-y="${esc(t)}" aria-pressed="${pmE.y === t}">${esc(t)}</button>`).join("");
}
// شو ناقص بسطر القياس؟ "" = كامل
const pmBad = e => { const n = pnum(e.n), u = pmE.g.u; return !e.z ? "اختار القياس." : !e.c ? "اختار اللون." : !String(e.n).trim() ? `اكتب كم ${u} من قياس ${e.z} ${e.c}.` : !(n >= 0 && n <= 1e6) ? "العدد لازم يكون رقم." : !Number.isInteger(n) && !/كيلو|طن|متر/.test(u) ? "اكتب العدد بدون نقطة أو فاصلة." : "" };
$("pmform").oninput = e => { if (!pmE) return; $("pmerr").textContent = ""; const x = pmE.q[pmE.o], i = e.target.id; if (x && i === "pm_n") x.n = e.target.value; if (x && i === "pm_z") x.z = digits(e.target.value).trim().replace(/\s+/g, " "); if (i === "pm_off" && e.target.checked) $("pm_d").open = true; pmLive() };
$("pmform").addEventListener("click", e => {
  const b = e.target.closest("button[type=button]"), d = b?.dataset; if (!b || !pmE) return; const q = pmE.q, x = q[pmE.o]; $("pmerr").textContent = "";
  if (d.m) { $("pm_s").value = d.m === "0" ? "" : d.m; return pmLive() } if (d.y) { pmE.y = pmE.y === d.y && $("pm_off").checked ? "" : d.y; return pmLive() }
  if (d.z) { x.z = d.z; x.zo = false } else if (d.zo) { x.z = ""; x.zo = true } else if (d.c) x.c = d.c;
  else if (d.add || d.e) {
    const t = d.e ? q[+d.e] : null, bad = x && pmBad(x); if (bad && !(t && !String(x.n).trim())) { $("pmerr").textContent = bad; return } if (bad) q.splice(pmE.o, 1);
    if (!t) q.push({ z: "", c: "", n: "" }); pmE.o = t ? q.indexOf(t) : q.length - 1;
  } else if (d.r) { const t = q[+d.r], cur = t === x ? null : x; q.splice(+d.r, 1); if (!q.length) q.push({ z: "", c: "", n: "" }); pmE.o = cur ? q.indexOf(cur) : q.length === 1 && !q[0].n ? 0 : -1 } else return;
  pmDraw(); const y = q[pmE.o]; if (d.zo) $("pm_z")?.focus(); else if (d.e || (y && y.z && y.c && !String(y.n).trim())) $("pm_n")?.focus(); if (d.add) $("pm_e").querySelector(".pme:not(.mini)")?.scrollIntoView({ block: "nearest" });
});
// زر "التالي" على لوحة الأرقام بينقل عالخانة اللي بعدها
$("pmform").addEventListener("keydown", e => { const to = { pm_z: "pm_n", pm_n: "pm_w", pm_k: "pm_w" }[e.target.id]; if (e.key === "Enter" && to) { e.preventDefault(); $(to)?.focus() } });
$("pmcancel").onclick = () => $("pmdlg").classList.remove("on");
$("pmdel").onclick = e => { if (!pmE || !twoTap(e.target, "متأكد؟ امسح")) return; const P = pmE; $("pmdlg").classList.remove("on"); pmSave(P.day, P.v, P.g, P.m, { no: true }) };
$("pmform").onsubmit = e => {
  e.preventDefault(); const P = pmE, err = t => { $("pmerr").textContent = t; $("pmerr").scrollIntoView({ block: "nearest" }) }, g = P?.g, off = $("pm_off").checked, T = i => $(i).value.trim(), N = i => T(i) ? pnum(T(i)) : null, k = g?.q ? null : N("pm_k"), w = N("pm_w"), s = N("pm_s") || 0, x = T("pm_x").slice(0, 500), next = e.submitter?.value === "next" && !$("pmnext").hidden, O = {}; if (!P) return; $("pmerr").textContent = "";
  if (!off) {
    if (g.q) for (const [i, q] of P.q.entries()) { const empty = !String(q.n).trim() || pnum(q.n) === 0; if (empty && P.q.length === 1 && (w > 0 || s > 0)) continue; const bad = empty && P.q.length === 1 ? `اكتب كم ${g.u} طلع، أو علّم إنها ما اشتغلت.` : pmBad(q); if (bad) { P.o = i; pmDraw(); return err(bad) } const n = pnum(q.n), K = q.z + "|" + q.c; if (n > 0) O[K] = { z: q.z, c: q.c, n: n3((O[K]?.n || 0) + n) } }
    else if (k === null && w === null) return err("اكتب كم كيلو طلع أو كم كيلو هدر، أو علّم إنها ما اشتغلت.");
    if ((k !== null && !(k >= 0 && k <= 1e6)) || (w !== null && !(w >= 0 && w <= 1e6))) return err("الكيلوات لازم تكون رقم. تأكد منها."); if (!(s >= 0 && s <= 1440)) { $("pm_d").open = true; return err("وقت التوقف بالدقايق، ولحد 1440 (يوم كامل).") } if (s > 0 && !P.y) { $("pm_d").open = true; return err("اختار سبب التوقف.") }
  }
  const c = prodCfg(), q = Object.values(O).sort((a, b) => zCmp(c.z)(a.z, b.z) || zCmp(c.c)(a.c, b.c)); pmSave(P.day, P.v, g, P.m, off ? { off: true, y: P.y, x } : { ...(k === null ? {} : { k }), ...(w === null ? {} : { w }), ...(g.q ? { q, n: sumBy(q, "n") } : {}), s: Math.round(s), y: s > 0 ? P.y : "", x });
  const nx = next && pmNext(); if (nx) return pmDlg(P.day, P.v, nx.id); $("pmdlg").classList.remove("on"); if (!pmLeft(P.day, P.v, g.id).length) toast(`✅ خلص ${g.name}`, [pShN(P.v), pDate(P.day)].filter(Boolean).join("، "));
};
// m فاضية = سطر "الباقي متوقفين" للقسم كله. كل كتابة بتغيّر سطر واحد بس، والقواعد بترفض غير هيك
function pmSave(day, v, g, m, val) {
  const key = m ? `${m.id}_${v}` : `${g.id}_${v}_rest`, D = pDoc(day), old = pGot(D, key), w = writeBatch(fs), by = { by: me.name, uid: me.uid, at: Date.now() }, F = deleteField(), a = old && pmTxt(old, g), b = val.no ? "انمسح" : pmTxt(val, g), id = { t: m?.name || "", g: g.id, sh: v, ...(m ? {} : { rest: true }) }, Q = val.q?.length > 0;
  const D2 = { ...(D || { id: day, day }), l: { ...D?.l, [key]: { ...val, ...id, ...by } } }; if (lvl() >= 3) pmon[day] = D2; if (day >= addDays(today(), -1)) pday[day] = D2; pmS = { ...pmS, g: g.id, v, d: day, t: Date.now() };
  w.set(dc("prod", day), { day, mo: day.slice(0, 7), l: { [key]: { ...id, k: val.k ?? F, w: val.w ?? F, q: Q ? val.q : F, n: Q ? val.n : F, s: val.s || 0, y: val.y || "", x: val.x || "", off: !!val.off, no: !!val.no, ...by } }, li: key, ...by }, { merge: true });
  if (old && a !== b) logOp(w, "prod_edit", { title: [m ? m.name : g.name + "، الباقي", pShN(v), day].filter(Boolean).join("، "), to: `${a} صار ${b}`.slice(0, 300) }); prCommit(w);
}
/* ---------- تعبية خط ---------- */
function prodDlg(day, id) {
  const D = pDoc(day), x = pLines([D]).find(l => l.id === id), v = pGot(D, id), td = today(); if (!x) return; prL = { day, x, y: v?.y || "" }; $("prform").reset(); $("prerr").textContent = "";
  $("prh").innerHTML = ic("scale") + " " + esc(x.name); $("prt").textContent = (day === td ? "اليوم، " : day === addDays(td, -1) ? "مبارح، " : "") + pDate(day); $("pr_off").checked = !!v?.off; $("pr_k").value = v && !v.off ? String(v.k) : ""; $("pr_w").value = v?.w != null ? String(v.w) : ""; $("pr_s").value = v?.s ? String(v.s) : ""; $("pr_x").value = v?.x || "";
  const nx = pNext(); $("prnext").hidden = !nx; $("prnext").textContent = nx ? `احفظ، وبعدها ${nx.name}` : ""; $("prsave").className = nx ? "ghost" : "btn"; $("prdel").hidden = !v; $("prdel").textContent = "🗑 امسح"; $("prdel").classList.remove("warn");
  prLive(); $("prdlg").classList.add("on"); $("prform").scrollTop = 0; if (!v) $("pr_k").focus();
}
// الخط الجاي اللي لسا ما تعبّى بنفس اليوم
const pNext = () => { const D = pDoc(prL.day), L = prodCfg().l, i = L.findIndex(x => x.id === prL.x.id); return [...L.slice(i + 1), ...L.slice(0, Math.max(0, i))].find(x => !pGot(D, x.id)) };
function prLive() {
  const off = $("pr_off").checked, k = pnum($("pr_k").value), w = pnum($("pr_w").value), s = pnum($("pr_s").value) || 0; $("pr_b").hidden = off;
  // 1.250 يعني كيلو وربع. اللي قصده ألف ومية وخمسين بننبهه
  const pt = [["pr_k", k], ["pr_w", w]].find(([i]) => /^\d{1,3}[.٫,]\d{3}$/.test(digits($(i).value).trim()) && pnum($(i).value) < 1000), odd = w > k; $("pr_live").className = "okl" + (pt || odd ? " bad" : "");
  $("pr_live").textContent = pt ? `هيك الرقم ${num(pt[1])} كيلو. إذا قصدك ${digits($(pt[0]).value).replace(/\D/g, "")}، اكتبه بدون نقطة.` : k >= 0 && w >= 0 && k + w > 0 ? odd ? "الهدر أكتر من الطالع. تأكد من الأرقام." : `نسبة الهدر ${pPct(w, k)}` : "";
  $("pr_sb").innerHTML = PSTOP.map(([m, t]) => `<button type="button" data-m="${m}" aria-pressed="${s === m}">${t}</button>`).join(""); $("pr_yb").hidden = !(s > 0); $("pr_yb").innerHTML = [...new Set([...prodCfg().y, ...(prL?.y ? [prL.y] : [])])].map(t => `<button type="button" data-y="${esc(t)}" aria-pressed="${prL?.y === t}">${esc(t)}</button>`).join("");
}
$("prform").oninput = () => { $("prerr").textContent = ""; prLive() };
$("pr_b").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.m) $("pr_s").value = b.dataset.m === "0" ? "" : b.dataset.m; if (b.dataset.y) prL.y = b.dataset.y; prLive() };
// زر "التالي" على لوحة الأرقام بينقل عالخانة اللي بعدها، وما بيحفظ قبل ما تكمل
[["pr_k", "pr_w"], ["pr_w", "pr_s"]].forEach(([a, b]) => $(a).addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $(b).focus() } }));
$("prcancel").onclick = () => $("prdlg").classList.remove("on");
$("prdel").onclick = e => { if (!prL || !twoTap(e.target, "متأكد؟ امسح")) return; prodSave(prL.day, prL.x, { no: true }); $("prdlg").classList.remove("on") };
function prodSave(day, x, v) {
  const D = pDoc(day), old = pGot(D, x.id), w = writeBatch(fs), by = { by: me.name, uid: me.uid, at: Date.now() }, F = deleteField(), a = old && pTxt(old), b = v.no ? "انمسح" : pTxt(v);
  // عالشاشة فوراً، حتى الخط الجاي ينحسب صح قبل ما يرجع خبر الحفظ
  const D2 = { ...(D || { id: day, day }), l: { ...D?.l, [x.id]: { ...v, t: x.name, ...by } } }; if (lvl() >= 3) pmon[day] = D2; if (day >= addDays(today(), -1)) pday[day] = D2;
  w.set(dc("prod", day), { day, mo: day.slice(0, 7), l: { [x.id]: { t: x.name, k: v.k ?? F, w: v.w ?? F, s: v.s || 0, y: v.y || "", x: v.x || "", off: !!v.off, no: !!v.no, ...by } }, li: x.id, ...by }, { merge: true });
  if (old && a !== b) logOp(w, "prod_edit", { title: `${x.name} ${day}`, to: `${a} صار ${b}`.slice(0, 300) });
  prCommit(w);
}
const prCommit = w => { w.commit().catch(e => { fail("ما انحفظت ورقة الإنتاج", e); if (/permission/i.test(e.code || "")) toast("ما انحفظت ورقة الإنتاج", lvl() >= 3 ? "انشر القواعد الجديدة (Rules) بـ Firebase، وجرّب مرة تانية" : "خبّر المدير ينشر القواعد الجديدة") }); lvl() >= 3 ? drawToday() : drawAtt() };
$("prform").onsubmit = e => {
  e.preventDefault(); const P = prL, err = t => { $("prerr").textContent = t }, off = $("pr_off").checked, k = pnum($("pr_k").value), wv = $("pr_w").value.trim(), w = wv ? pnum(wv) : null, sv = $("pr_s").value.trim(), s = sv ? pnum(sv) : 0, x = $("pr_x").value.trim().slice(0, 500), next = e.submitter?.value === "next" && !$("prnext").hidden; if (!P) return; err("");
  if (!off) {
    if (!(k >= 0)) return err("اكتب كم كيلو طلع من الخط، أو علّم إنه ما اشتغل."); if (w !== null && !(w >= 0)) return err("الهدر لازم يكون رقم."); if (k > 1e6 || w > 1e6) return err("الرقم كبير كتير. تأكد منه.");
    if (!(s >= 0 && s <= 1440)) return err("وقت التوقف بالدقايق، ولحد 1440 (يوم كامل)."); if (s > 0 && !P.y) return err("اختار سبب التوقف.");
  }
  prodSave(P.day, P.x, off ? { off: true, x } : { k, w, s: Math.round(s), y: s > 0 ? P.y : "", x }); const nx = next && pNext(); if (nx) return prodDlg(P.day, nx.id);
  $("prdlg").classList.remove("on"); if (!prodCfg().l.some(l => l.id !== P.x.id && !pGot(pDoc(P.day), l.id))) toast("✅ تعبّت ورقة الإنتاج", pDate(P.day));
};
/* ---------- إعدادات الإنتاج (الإدارة) ---------- */
let prd = false, pld = [], pgd = []; const apOpen = new Set();
const clean = s => String(s || "").trim().replace(/\s+/g, " "), nMach = n => cnt(n, "ماكينة", "ماكينتين", "ماكينات"), mId = () => "m" + uid().slice(-9);
// قائمة مكتوبة بأي شكل: بفواصل، أو كل واحد بسطر، أو أرقام بينها فراغ
const pSplit = s => [...new Set(digits(s).split(/[\n,،؛;]+/).flatMap(x => /^[\d\s.]+$/.test(x) ? x.split(/\s+/) : [x]).map(x => clean(x).slice(0, 20)).filter(Boolean))].slice(0, 30);
// "السحب" و11 = سحب 1، سحب 2… والترقيم بيكمّل من أكبر رقم موجود
const mName = (g, L, i = 1) => `${clean(g).replace(/^ال(?=\S{2})/, "") || "ماكينة"} ${Math.max(0, ...L.map(m => +(digits(m.name).match(/(\d+)\s*$/)?.[1] || 0))) + i}`, mGen = (g, n) => Array.from({ length: n }, (_, i) => ({ id: mId(), name: mName(g, [], i + 1) }));
const drawAPl = () => { $("apl").innerHTML = pld.map((x, i) => `<div class="arow" data-i="${i}"><input class="nm" value="${esc(x.name)}" aria-label="اسم الخط" maxlength="30" placeholder="مثلاً: القص"><button type="button" class="ic" data-x="up" ${i ? "" : "disabled"} aria-label="لفوق">▲</button><button type="button" class="ic" data-x="del" aria-label="حذف">🗑</button></div>`).join("") || `<p>ما في خطوط.</p>` };
function drawAPg() {
  $("apg").innerHTML = pgd.map((g, i) => `<div class="apgc" data-g="${i}"><div class="arow"><input class="nm" data-k="name" value="${esc(g.name)}" aria-label="اسم القسم" maxlength="30" placeholder="اسم القسم، مثلاً: القص"><button type="button" class="ic" data-gx="del" aria-label="حذف القسم">🗑</button></div><div class="gch wr" role="group" aria-label="شو بينكتب عن كل ماكينة"><button type="button" data-gt="0" aria-pressed="${!g.q}">كيلو طالع وهدر</button><button type="button" data-gt="1" aria-pressed="${!!g.q}">بالقياس واللون</button></div>${g.q ? `<label class="apu">بشو بتعدّوا؟<input data-k="u" value="${esc(g.u)}" maxlength="15" list="apus"></label>` : ""}${g.m.length ? `<details data-o="${esc(g.id)}" ${apOpen.has(g.id) ? "open" : ""}><summary>${nMach(g.m.length)}: ${esc(g.m[0].name)}${g.m.length > 1 ? ` لـ ${esc(g.m.at(-1).name)}` : ""}</summary><div class="apms">${g.m.map((m, j) => `<div class="arow" data-m="${j}"><input class="nm" value="${esc(m.name)}" aria-label="اسم الماكينة" maxlength="30"><button type="button" class="ic" data-gx="mdel" aria-label="حذف ${esc(m.name)}">🗑</button></div>`).join("")}</div><button type="button" class="ghost" data-gx="add">+ ماكينة</button></details>` : `<label class="apu">كم ماكينة؟<input data-k="cnt" inputmode="numeric" maxlength="2" value="${esc(g.cnt || "")}"></label>`}</div>`).join("");
  $("apq").hidden = pgd.length > 0; $("apgadd").hidden = !pgd.length; $("apzb").hidden = !pgd.some(g => g.q); $("ap_shl").hidden = !pgd.length || shs().length < 2;
}
function drawAProd() {
  if (!me || lvl() < 3) return; $("ap_who").textContent = Object.values(users).filter(u => u.active && u.role < 3 && permOf(u, "prod")).map(u => u.name).join("، ") || "المدراء بس"; if (prd) return;
  const c = prodCfg(); pld = c.set ? clone(c.l) : []; pgd = c.g.map(g => ({ id: g.id, name: g.name, q: !!g.q, u: g.u, m: g.m.map(m => ({ id: m.id, name: m.name })) })); drawAPl(); drawAPg(); if (pld.length) $("apold").open = true;
  $("ap_y").value = c.y.join("\n"); $("ap_z").value = c.z.join("، "); $("ap_c").value = c.c.join("، "); $("ap_sh").checked = !cfg.prod?.d1;
}
const prTouch = () => { prd = true; $("apdirty").textContent = "في تغييرات ما انحفظت" };
$("aprod").addEventListener("input", e => {
  const t = e.target, G = t.closest("[data-g]"), M = t.closest("[data-m]"), r = t.closest("[data-i]"); if (t.closest("#apq")) { $("apq_e").textContent = ""; return }
  if (G) { const g = pgd[+G.dataset.g]; if (M) g.m[+M.dataset.m].name = t.value; else if (t.dataset.k) g[t.dataset.k] = t.value } else if (r) pld[+r.dataset.i].name = t.value; prTouch();
});
$("apl").onclick = e => { const b = e.target.closest("[data-x]"); if (!b) return; const i = +b.closest("[data-i]").dataset.i; if (b.dataset.x === "up") [pld[i - 1], pld[i]] = [pld[i], pld[i - 1]]; else { if (pld[i].name.trim() && !twoTap(b, "متأكد؟")) return; pld.splice(i, 1) } prTouch(); drawAPl() };
$("apadd").onclick = () => { pld.push({ id: "p" + uid(), name: "" }); prTouch(); drawAPl(); $("apl").lastElementChild.querySelector("input").focus() };
$("apg").addEventListener("toggle", e => { const o = e.target.dataset?.o; if (o) e.target.open ? apOpen.add(o) : apOpen.delete(o) }, true);
$("apg").onclick = e => {
  const b = e.target.closest("button"), G = b?.closest("[data-g]"), g = G && pgd[+G.dataset.g], d = b?.dataset; if (!g) return;
  if (d.gt) g.q = d.gt === "1"; else if (d.gx === "add") g.m.push({ id: mId(), name: mName(g.name, g.m) });
  else if (d.gx === "del") { if ((g.m.length || g.name.trim()) && !twoTap(b, "متأكد؟")) return; pgd.splice(+G.dataset.g, 1) }
  else if (d.gx === "mdel") { if (!twoTap(b, "متأكد؟")) return; g.m.splice(+b.closest("[data-m]").dataset.m, 1) } else return;
  if (g.q && (!g.u || g.u === "كيلو")) g.u = "شوال"; prTouch(); drawAPg(); if (d.gx === "add") $("apg").querySelector(`[data-o="${g.id}"] .arow:last-child input`)?.focus();
};
$("apgadd").onclick = () => { pgd.push({ id: "g" + uid(), name: "", q: false, u: "شوال", m: [] }); prTouch(); drawAPg(); $("apg").lastElementChild.querySelector("input").focus() };
// g الأقسام الجديدة، M ماكيناتها، l خطوط بدون ماكينات. قسم انحذف بيضل اسمه محفوظ، حتى تضل أيامه القديمة تطلع بالملخص
function prodPut(l, G, M, z, c, y, d1) {
  const o = cfg.prod || {}, was = prodCfg(), w = writeBatch(fs), nm = (l, g) => [...g, ...l.map(x => x.name)].join("، "), del = (o.g || []).filter(x => !G.some(g => g.id === x.id)).map(x => ({ ...x, del: true })).slice(-20);
  w.update(dc("config", "main"), { prod: { l: [...l.slice(0, 30), ...M], g: [...G, ...del], z, c: c.length ? c : PCLR, y: y.length ? y : PWHY, from: o.from || today(), d1 }, lg: logOp(w, "prod_cfg", { to: `${nm(was.l, was.g.map(g => `${g.name} (${g.m.length})`))} صار ${nm(l, G.map(g => `${g.name} (${M.filter(m => m.g === g.id).length})`))}`.slice(0, 300) }) });
  prd = false; $("apdirty").textContent = ""; w.commit().catch(e => fail("ما انحفظت الإعدادات", e));
}
$("apqgo").onclick = () => {
  const err = t => { $("apq_e").textContent = t }, G = [], M = []; err("");
  for (const [i, q] of [["a", false], ["b", true]]) {
    const name = clean($("apq_" + i).value), T = $(`apq_${i}n`).value.trim(), n = T ? pnum(T) : 0; if (!n && T !== "" && n !== 0) return err("عدد الماكينات لازم يكون رقم."); if (!n) continue; if (!name) return err("اكتب اسم القسم."); if (!Number.isInteger(n) || n > 60) return err("عدد الماكينات رقم صحيح، ولحد 60.");
    const id = "g" + uid(); G.push({ id, name, q, u: q ? "شوال" : "كيلو", f: today() }); M.push(...mGen(name, n).map(m => ({ ...m, g: id })));
  }
  if (!G.length) return err("اكتب كم ماكينة عندك، ولو بقسم واحد."); if (G.length > 1 && G[0].name === G[1].name) return err("في قسمين بنفس الاسم.");
  prodPut(pld.map(x => ({ id: x.id, name: clean(x.name) })).filter(x => x.name), G, M, pSplit($("apq_z").value), pSplit($("ap_c").value), pList(), false); toast("✅ جهزت ورقة الإنتاج", G.map(g => `${g.name}: ${nMach(M.filter(m => m.g === g.id).length)}`).join("، "));
};
const pList = () => [...new Set($("ap_y").value.split("\n").map(x => clean(x).slice(0, 40)).filter(Boolean))].slice(0, 20);
$("apsave").onclick = () => {
  const bad = t => { $("apdirty").textContent = t }, l = pld.map(x => ({ id: x.id, name: clean(x.name) })).filter(x => x.name), dup = L => new Set(L.map(x => x.name)).size < L.length, G = [], M = []; if (dup(l)) return bad("في خطين بنفس الاسم");
  for (const g of pgd) {
    const name = clean(g.name), n = g.cnt ? pnum(g.cnt) : 0; let m = g.m.map(x => ({ id: x.id, name: clean(x.name) })).filter(x => x.name); if (!name && !m.length && !n) continue; if (!name) return bad("اكتب اسم القسم"); if (!m.length && !(Number.isInteger(n) && n > 0 && n <= 60)) return bad(`اكتب كم ماكينة بقسم "${name}"، أو احذفه`);
    if (!m.length) m = mGen(name, n); if (dup(m)) return bad(`في ماكينتين بنفس الاسم بقسم "${name}"`);
    // إذا تغيّر نوع الأرقام (كيلو أو قياس ولون)، منبلّش قسم جديد حتى ما تنخلط الأرقام القديمة بالجديدة
    const o = cfg.prod?.g?.find(x => x.id === g.id), sw = o && !!o.q !== g.q, id = sw ? "g" + uid() : g.id; G.push({ id, name, q: g.q, u: g.q ? clean(g.u) || "شوال" : "كيلو", f: !o || sw ? today() : o.f || today() }); M.push(...m.map(x => ({ id: sw ? mId() : x.id, name: x.name, g: id })));
  }
  if (dup(G)) return bad("في قسمين بنفس الاسم"); if (M.length > 120) return bad("الماكينات كتيرة. الحد 120 ماكينة"); prodPut(l, G, M, pSplit($("ap_z").value), pSplit($("ap_c").value), pList(), !$("ap_sh").checked); toast("✓ انحفظت الإعدادات", "الإنتاج");
};

/* ================= البحث ================= */
function drawSearch() {
  const q = $("q").value.trim().toLowerCase();
  if (!q) { $("results").innerHTML = `<div class="empty">اكتب كلمة لتبحث بكل القنوات والمهام.</div>`; return }
  const hl = s => { const t = esc(s), qq = esc(q), i = t.toLowerCase().indexOf(qq); return i < 0 ? t : t.slice(0, i) + "<mark>" + t.slice(i, i + qq.length) + "</mark>" + t.slice(i + qq.length) };
  const ms = msgs.filter(m => !m.deleted && ((m.text || "") + " " + m.who).toLowerCase().includes(q)).sort((a, b) => b.at - a.at).slice(0, 60);
  const ts = tasks.filter(t => (t.title + " " + t.who).toLowerCase().includes(q)).slice(0, 30);
  $("results").innerHTML = (ts.length ? `<h3>المهام (${ts.length})</h3>` + ts.map(t => `<button class="res" data-task="${esc(t.id)}"><b>${hl(t.title)}</b><small>${esc(chName(t.dept))} · ${esc(isBuy(t) ? BST[bst(t)] : ST.find(x => x[0] === t.status)[1])}${t.who ? " · " + esc(t.who) : ""}</small></button>`).join("") : "") +
    (ms.length ? `<h3>الرسائل (${ms.length})</h3>` + ms.map(m => `<button class="res" data-go="${esc(m.id)}"><b>${esc(m.who)}</b> ${hl(label(m))}<small># ${esc(chName(m.ch))} · ${fmt(m.at)}${m.parent ? " · رد" : ""}</small></button>`).join("") : "") || `<div class="empty">ما لقيت شي بالرسائل المحمّلة.</div>`;
  $("results").innerHTML += `<button class="small" id="deeper" type="button">${ic("search")} دوّر بالرسائل الأقدم كمان</button>`;
}

/* ================= التنقل ================= */
function show(v) {
  if (v !== "chats") backTo = "";
  if (v === "tasks" || v === "today") subAllDone(); if (v === "today") setTimeout(drawToday); if (v === "admin") subLog(); if (v === "hr") setTimeout(drawHr); if (v === "buy") { subDone(buyDept()); if (!$("buy").classList.contains("on")) bSeen = seen[buyDept()] || 0; setTimeout(drawBuy) } if (v === "att") { supBack = null; attV = ""; setTimeout(drawAtt) }
  document.querySelectorAll("nav.tabs button").forEach(x => x.setAttribute("aria-selected", x.dataset.v === v));
  document.querySelectorAll(".view").forEach(x => x.classList.toggle("on", x.id === v));
  if (v === "chats") drawMsgs(); if (v === "search") { drawSearch(); $("q").focus() } if (v === "admin") drawAdmin();
}
// التلفون بيوسع 5 أزرار مرتاحة. إذا أكتر: أول أربعة بيضلوا والباقي بيصير جوّا "المزيد"
function navTabs() { return [...document.querySelectorAll("nav.tabs button[data-v]")].filter(b => !b.hidden) }
function navFit() {
  const l = navTabs(), inm = l.length > 5 ? l.slice(4) : []; document.querySelectorAll("nav.tabs button[data-v]").forEach(b => b.classList.toggle("inm", inm.includes(b))); $("moretab").hidden = !inm.length;
  $("moretab").setAttribute("aria-selected", inm.some(b => b.getAttribute("aria-selected") === "true"));
  const n = inm.reduce((a, b) => a + (+b.querySelector(".dot")?.textContent || (b.querySelector(".dot") ? 1 : 0)), 0), h = n ? `<span class="dot">${n}</span>` : ""; if ($("moren").innerHTML !== h) $("moren").innerHTML = h;
  if ($("moredlg").classList.contains("on")) { if (inm.length) moreDraw(); else $("moredlg").classList.remove("on") }
}
const moreDraw = () => { const h = [...document.querySelectorAll("nav.tabs .inm")].map(b => `<button type="button" data-mv="${b.dataset.v}"><i>${b.querySelector("i").innerHTML}</i><span>${esc((b.querySelector(".lg") || b.querySelector("span")).textContent)}</span>${b.querySelector(":scope>b")?.innerHTML || ""}</button>`).join(""); if ($("morel").innerHTML !== h) $("morel").innerHTML = h };
new MutationObserver(l => { if (l.some(m => !$("moretab").contains(m.target))) navFit() }).observe(document.querySelector("nav.tabs"), { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "aria-selected"] });
$("moretab").onclick = () => { moreDraw(); $("moredlg").classList.add("on") };
$("moredlg").onclick = e => { const b = e.target.closest("[data-mv]"); if (b) { $("moredlg").classList.remove("on"); document.querySelector(`nav.tabs [data-v=${b.dataset.mv}]`).click() } else if (e.target === $("moredlg") || e.target.closest("#moreno")) $("moredlg").classList.remove("on") };
navFit();
function goMsg(id) {
  const m = msgs.find(x => x.id === id); if (!m) return;
  goCh(m.ch, !m.parent && secOf(m.ch)); show("chats");
  if (m.parent) { openThread(m.parent); return }
  const el = document.querySelector(`#msgs .m[data-id="${CSS.escape(id)}"]`);
  if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1800) }
}
document.querySelectorAll("nav.tabs button[data-v]").forEach(b => b.onclick = () => { todV = ""; if (b.dataset.v === "chats" && (backTo || secOf(ch))) { backTo = ""; closeThread(); if (secOf(ch)) goCh(homeCh()) } show(b.dataset.v) });
$("chlist").onclick = e => { const b = e.target.closest("button"); if (!b) return; backTo = ""; closeThread(); goCh(b.dataset.c); $("pins").classList.remove("on"); rebuild() };
$("pinbtn").onclick = () => $("pins").classList.toggle("on");
$("pins").onclick = e => { const d = e.target.closest("[data-go]"); if (d) goMsg(d.dataset.go) };
// ردود طلب شراء انفتحت من تنبيه أو من البحث: الرجعة على المشتريات
$("tclose").onclick = () => { const s = !backTo && secOf(ch) && !secCh; closeThread(); if (s) show("buy") };

/* ================= أفعال الرسائل ================= */
async function msgAct(e) {
  const b = e.target.closest("[data-a]"); if (!b) return;
  const el = b.closest(".m"), a = b.dataset.a; e.preventDefault();
  if (a === "th" && el) return openThread(el.dataset.id);
  if (a === "rev") return askReview(b.dataset.id, true);
  if (a === "img") { const f = b.dataset.f; if (!fileCache[f]) { b.classList.add("wait"); await loadFile(f); b.classList.remove("wait") } if (fileCache[f]) return openLb(fileCache[f]); delete fileCache[f]; return toast("ما قدرت أحمّل الصورة", "تأكد من النت وجرّب مرة تانية") }
  if (a === "play") return playVoice(b.dataset.f);
  if (a === "buy") { const t = tasks.find(x => x.id === b.dataset.id); return t && goBuy(t) }
  const m = msgs.find(x => x.id === el?.dataset.id) || msgs.find(x => x.id === openT); if (!m) return;
  try {
    if (a === "pick") { const p = document.createElement("span"); p.className = "picker"; p.innerHTML = RX.map(x => `<button data-a="rx" data-e="${x}">${x}</button>`).join(""); b.replaceWith(p); return }
    if (a === "rx") { const rx = clone(m.react || {}), l = rx[b.dataset.e] || [], i = l.indexOf(me.uid); i < 0 ? l.push(me.uid) : l.splice(i, 1); rx[b.dataset.e] = l; const w = writeBatch(fs); w.quiet = 1; w.update(dc("messages", m.id), { react: rx }); return await w.commit() }
    if (a === "pin") { const w = writeBatch(fs); w.quiet = 1; w.update(dc("messages", m.id), { pinned: !m.pinned }); return await w.commit() }
    if (a === "mk") {
      // ممكن تكون مهمة قديمة منجزة ومش محمّلة على الشاشة
      const had = navigator.onLine ? await getDoc(dc("tasks", "b" + m.id)).catch(() => null) : null;
      if (had?.exists()) { const s = had.data().status; return toast("هالرسالة إلها مهمة من قبل", s === "deleted" ? "انحذفت، والمدير بيقدر يرجّعها من سجل العمليات" : ST.find(x => x[0] === s)?.[1], () => show("tasks")) }
      const t = req(m); hintEdit("b" + m.id, t); return await addTask("b" + m.id, t);
    }
    if (a === "mkb") {
      // الطلب اللي انعمل من هالرسالة رقمه q + رقمها. إذا انحذف من قبل، بيصير طلب جديد برقم جديد
      const had = navigator.onLine ? await getDoc(dc("tasks", "q" + m.id)).catch(() => null) : null;
      if (m.fileId && !fileCache[m.fileId]) await loadFile(m.fileId);
      return buyDlg(null, "", { ...m, qid: had?.exists() ? "" : "q" + m.id });
    }
    if (a === "st") return await setStatus(b.dataset.id, b.dataset.s);
    if (a === "del") {
      if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟ احذف"; return }
      const w = writeBatch(fs);
      w.update(dc("messages", m.id), { deleted: true, deletedBy: me.name, deletedUid: me.uid, deletedAt: Date.now() });
      logOp(w, "del_msg", { title: label(m), ch: m.ch, msg: m.id, author: m.who });
      await w.commit();
    }
  } catch (er) { fail("ما انحفظ", er) }
}
$("msgs").onclick = e => {
  if (e.target.id === "older") { chLimit[ch] = (chLimit[ch] || PAGE_BG) + PAGE; firstLoad[ch] = false; subMsgs(ch); return }
  msgAct(e);
}; $("tmsgs").onclick = msgAct; $("tparent").onclick = e => e.target.closest("[data-a]") ? msgAct(e) : taskAct(e);

/* ================= الصور ================= */
// فتح الصورة بنافذة فوق الصفحة
function openLb(src) { if (!src) return; $("lbimg").src = src; $("lbdl").href = src; $("lb").hidden = false }
function closeLb() { $("lb").hidden = true; $("lbimg").removeAttribute("src") }
$("lb").onclick = e => { if (!e.target.closest("#lbdl")) closeLb() };
addEventListener("keydown", e => { if (e.key === "Escape" && !$("lb").hidden) closeLb() });
// الصور بتنضغط على الموبايل قبل الرفع وبتنحفظ بقاعدة البيانات (ما بتحتاج خطة Firebase مدفوعة)
async function compress(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("هاد مش ملف صورة");
  for (const [max, q] of [[1280, .72], [1024, .6], [800, .5], [640, .45]]) {
    const r = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const d = c.toDataURL("image/jpeg", q);
    if (d.length < 900000) return d;
  }
  throw new Error("الصورة كبيرة كتير");
}
// نفس شريط الإرفاق بالمحادثة ("") والردود ("t") و"خلصت" ("r"): صورة أو صوت
const pend = { "": null, t: null, r: null, n: null, b: null, q: null, v: null, k: null };
const AFTER = { "": "واضغط محادثة أو مهمة", t: "واضغط رد", r: "", n: "واضغط إضافة", b: "", q: "", v: "", k: "" };
function clearFile(w = "") { if (rec?.w === w) recEnd(false); pend[w] = null; $(w + "file").value = ""; $(w + "fileprev").style.display = "none"; $(w + "fileprev").innerHTML = "" }
function drawPrev(w) {
  const p = pend[w], box = $(w + "fileprev"); if (!p) return clearFile(w);
  box.style.display = "flex";
  box.innerHTML = (p.file || p.pic ? `<img src="${p.pic ? esc(p.data) : URL.createObjectURL(p.file)}" alt=""><span>📷 الصورة جاهزة ${AFTER[w]}</span>` : `<button type="button" class="small" data-p="1" aria-label="اسمع التسجيل">▶️ ${mmss(p.secs)}</button><span>${ic("mic")} التسجيل جاهز ${AFTER[w]}</span>`) + `<button type="button" class="small" data-x="1" aria-label="إلغاء">✕</button>`;
  box.querySelector("[data-x]").onclick = () => clearFile(w);
  if (p.data && !p.pic) box.querySelector("[data-p]").onclick = () => { if (play.id) playStop(); player.src = blobUrl(p.data); player.play().catch(() => { }) };
}
for (const w of Object.keys(pend)) {
  $(w + "clip").onclick = () => $(w + "file").click();
  $(w + "mic").onclick = () => rec ? recEnd(rec.w === w) : recStart(w);
  $(w + "file").onchange = () => {
    const f = $(w + "file").files[0]; if (rec?.w === w) recEnd(false); pend[w] = f ? { file: f } : null; drawPrev(w); if (!f) return;
    // بعد الكاميرا على الموبايل الصفحة أحياناً بتنزاح، فمنرجّعها لمكانها
    scrollTo(0, 0); if (w === "" || w === "t") { const l = $(w ? "tmsgs" : "msgs"); l.scrollTop = l.scrollHeight }
  };
}
// تسجيل صوت لحد دقيقة. AAC أولاً لأنه بيشتغل على كل الأجهزة، وبعده webm (الآيفون بدو iOS 17.4 أو أحدث حتى يسمعه)
var rec = null;
const VMAX = 60, VBYTES = 640000;
const VMIME = window.MediaRecorder ? ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t)) : "";
async function recStart(w) {
  if (!VMIME || !navigator.mediaDevices?.getUserMedia) return toast("هالجهاز ما بيدعم التسجيل", "حدّث المتصفح وجرّب مرة تانية");
  if (play.id) playStop(); clearFile(w);
  let st; const me0 = rec = { w, wait: true };
  try { st = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { rec = null; return toast("ما في إذن للمايك", "اسمح للتطبيق يستعمل المايك من إعدادات المتصفح") }
  if (rec !== me0) return st.getTracks().forEach(t => t.stop());
  const mr = new MediaRecorder(st, { mimeType: VMIME, audioBitsPerSecond: 24000 }), parts = []; let size = 0;
  rec = { w, mr, t0: Date.now(), keep: true };
  const r = rec, box = $(w + "fileprev");
  mr.ondataavailable = e => { if (!e.data.size) return; parts.push(e.data); size += e.data.size; if (size > VBYTES && rec === r) recEnd(true) };
  mr.onstop = () => {
    st.getTracks().forEach(t => t.stop()); if (!r.keep || !parts.length) return;
    const fr = new FileReader(); fr.onload = () => {
      if (fr.result.length > 900000) { clearFile(w); return toast("التسجيل كبير", "سجّل رسالة أقصر") }
      pend[w] = { data: fr.result, secs: Math.max(1, Math.round((r.t1 - r.t0) / 1000)) }; drawPrev(w);
    }; fr.readAsDataURL(new Blob(parts, { type: VMIME }));
  };
  mr.start(1000);
  box.style.display = "flex"; box.innerHTML = `<b class="recd">●</b><span>عم يسجّل <b data-t>0:00</b> من 1:00</span><button type="button" class="small stop" data-k="1">⏹ تم</button><button type="button" class="small" data-k="0" aria-label="إلغاء التسجيل">✕</button>`;
  box.onclick = null; box.querySelectorAll("[data-k]").forEach(b => b.onclick = () => b.dataset.k === "1" ? recEnd(true) : clearFile(w));
  r.timer = setInterval(() => { const s = (Date.now() - r.t0) / 1000, el = box.querySelector("[data-t]"); if (el) el.textContent = mmss(s); if (s >= VMAX) recEnd(true) }, 250);
}
function recEnd(keep) { const r = rec; rec = null; if (!r || !r.mr) return; clearInterval(r.timer); r.keep = keep; r.t1 = Date.now(); if (r.mr.state !== "inactive") r.mr.stop() }

/* ================= المنشن ================= */
function sugFor(inp) {
  const v = inp.value.slice(0, inp.selectionStart), m = v.match(/@([^\s@]*)$/);
  if (!m) { $("sug").style.display = "none"; return }
  const ps = activeUsers().filter(u => u.id !== me.uid && u.name.includes(m[1])).slice(0, 6);
  if (!ps.length) { $("sug").style.display = "none"; return }
  $("sug").innerHTML = ps.map(u => `<button type="button" data-p="${esc(u.name)}">@${esc(u.name)} <small style="opacity:.6">${RL[u.role]}</small></button>`).join(""); $("sug").style.display = "block";
}
$("txt").oninput = () => sugFor($("txt"));
$("sug").onclick = e => { const b = e.target.closest("button"); if (!b) return; const i = $("txt"), pos = i.selectionStart, v = i.value, s = v.slice(0, pos).replace(/@([^\s@]*)$/, "@" + b.dataset.p + " "); i.value = s + v.slice(pos); $("sug").style.display = "none"; i.focus(); i.setSelectionRange(s.length, s.length) };

/* ================= المسودة ================= */
// اللي انكتب وما انبعت بيضل عالجهاز: إذا نزل تحديث، أو تسكّر التطبيق، أو رنّ التلفون، بيرجع بيلاقيه
const drK = (i, k) => `drf_${FID}_${me.uid}_${i}_${k}`, drCtx = i => i === "txt" ? "c" : i === "ttxt" ? openT || "" : "n";
function drSave(i, v = $(i).value) { if (!me) return; const k = drK(i, drCtx(i)); try { v.trim() ? ls.set(k, v) : localStorage.removeItem(k) } catch { } }
function drLoad(i) { if (me && !$(i).value) $(i).value = ls.get(drK(i, drCtx(i)), "") }
["txt", "ttxt", "ntxt"].forEach(i => $(i).addEventListener("input", () => drSave(i)));

/* ================= الإرسال ================= */
// ما منستنى السيرفر: Firestore بيحفظ العملية على الجهاز وبيبعتها لحاله لما يرجع النت.
// الرسالة والصورة والمهمة بنفس الدفعة، يا بيوصلوا كلهم يا ولا شي.
function put(b, m, att) {
  const id = uid(); if (att) { m.fileId = "f" + id; if (att.secs) m.vs = att.secs; fileCache[m.fileId] = att.data; b.set(dc("files", m.fileId), { data: att.data, uid: me.uid, at: Date.now(), ch: m.ch }) }
  b.set(dc("messages", id), m); return id;
}
const newMsg = (c, text) => ({ ch: c, uid: me.uid, who: me.name, text, at: Date.now() });
// تجهيز المرفق: undefined = ما في مرفق، null = ما زبط
async function prep(form, w, what) {
  if (rec?.w === w) { recEnd(true); for (let i = 0; i < 40 && !pend[w]; i++) await new Promise(r => setTimeout(r, 50)) }
  const f = pend[w]; if (!f) return undefined;
  if (f.data) { clearFile(w); return f }
  const btns = form.querySelectorAll("button"); btns.forEach(b => b.disabled = true);
  $(w + "fileprev").textContent = "⏳ جاري تجهيز الصورة…";
  try { const d = await compress(f.file); clearFile(w); return { data: d } }
  catch (er) { fail(what, er); $(w + "fileprev").textContent = "ما انرفعت الصورة: " + (er.message || er); pend[w] = null; return null }
  finally { btns.forEach(b => b.disabled = false) }
}
$("sendf").onsubmit = async e => {
  e.preventDefault(); const isTask = e.submitter?.value === "task", c = ch;
  const t = $("txt").value.trim(); if ((!t && !pend[""] && rec?.w !== "") || !c) return;
  const data = await prep($("sendf"), "", "ما انبعتت الصورة"); if (data === null) return;
  $("txt").value = ""; drSave("txt"); $("sug").style.display = "none";
  const b = writeBatch(fs), m = newMsg(c, t), id = put(b, m, data);
  if (isTask) { const k = req({ id, ...m }); addTask("b" + id, k, b); hintEdit("b" + id, k) }
  drawMsgs.last = null;
  b.commit().catch(er => { fail("ما انبعتت الرسالة", er); if (!$("txt").value) { $("txt").value = t; drSave("txt") } });
};
$("tsend").onsubmit = async e => {
  e.preventDefault(); const t = $("ttxt").value.trim(), key = openT, c = ch; if ((!t && !pend.t && rec?.w !== "t") || !key) return;
  const data = await prep($("tsend"), "t", "ما انبعتت الصورة"); if (data === null) return;
  $("ttxt").value = ""; drSave("ttxt"); drawThread.last = null;
  const b = writeBatch(fs); put(b, { ...newMsg(c, t), parent: key, ...ttlOf(key) }, data);
  b.commit().catch(er => { fail("ما انبعت الرد", er); if (!$("ttxt").value) $("ttxt").value = t });
};
// عنوان المهمة بينحفظ مع الرد حتى يضل النقاش مفهوم إذا انحذفت المهمة
const ttlOf = key => key.startsWith("t_") ? { ttl: String(taskOf(key)?.title || msgs.find(m => m.parent === key && m.ttl)?.ttl || "").slice(0, 300) } : {};
// بعد مهمة من المحادثة بدون مسؤول: اقتراح سريع لتحديده
function hintEdit(id, t) {
  if (t.kind === "buy") return toast(`🛒 طلب شراء: ${t.qty ? num(t.qty) + unit(t) + " " : ""}${t.title}`, t.qty ? "اضغط هون لتكمل الفئة والقسم" : "اضغط هون لتكتب العدد", () => { const x = tasks.find(k => k.id === id); if (x && canEditB(x)) buyDlg(x) });
  if (!t.whoUid) toast("📌 انعملت المهمة", "اضغط هون لتحدد المسؤول والموعد", () => { const x = tasks.find(k => k.id === id); if (x) openEdit(x) }) }

/* ================= المهام: أحداث ================= */
$("fdept").onchange = $("fwho").onchange = drawTasks;
$("tchips").onclick = e => { const b = e.target.closest("[data-w]"); if (b) { $("fwho").value = b.dataset.w; drawTasks() } };
function taskDlg(t, pre) {
  editId = t?.id || ""; $("tform").reset(); $("tderr").textContent = "";
  $("tdh").textContent = t ? "✏️ تعديل المهمة" : "مهمة جديدة"; $("tsave").textContent = t ? "حفظ التعديل" : "حفظ المهمة";
  $("tdept").innerHTML = (t && !CL.some(c => c[0] === t.dept) ? [...CL, [t.dept, chName(t.dept)]] : CL).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("tdept").value = t ? t.dept : pre?.dept || $("fdept").value || (secOf(ch) ? homeCh() : ch); $("tdept").disabled = !!t;
  fillWho($("tdept").value, t?.whoUid || pre?.whoUid);
  $("trep").innerHTML = `<option value="">مرة وحدة</option>` + Object.entries(REP).map(([k, v]) => `<option value="${k}">🔁 ${v}</option>`).join(""); $("trep").value = t ? t.rep || "" : pre?.rep || "";
  $("tshow").min = today();
  $("tshowl").hidden = $("tquick").hidden = !!t && t.status !== "todo";
  if (t) { $("ttitle").value = t.title; $("tprio").value = String(t.prio || 1); $("tdue").value = t.due || ""; $("tshow").value = t.showAt || ""; $("tshow").min = "" }
  tHint(); $("tdlg").classList.add("on"); $("ttitle").focus();
}
// إذا المكتوب شكله شي للشراء (متل "4 بسطونات" أو "شراء شحم") منوديه على طلب الشراء، لأنه فيه العدد وكم وصل منه
const likeBuy = s => { s = (s || "").trim(); return !!s && (/(^|\s)(ال)?(شراء|شرا|نشتري|اشتري|تشتري|مشتريات)(\s|$)/.test(s) || buyParse(s).qty > 0) };
const tHint = () => { $("tbuy").hidden = !!editId || !seeDept(buyDept()) || ($("tdept").value !== buyDept() && !likeBuy($("ttitle").value)) };
$("ttitle").addEventListener("input", tHint);
$("tbuy").onclick = () => { $("tdlg").classList.remove("on"); show("buy"); buyDlg(null, $("ttitle").value.trim()) };
const openEdit = t => taskDlg(t);
$("tdept").onchange = () => { fillWho($("tdept").value, $("twho").value); tHint() };
$("addt").onclick = () => taskDlg();
$("tquick").onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; const d = new Date(); d.setDate(d.getDate() + +b.dataset.d); $("tshow").value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") };
$("schedl").onclick = $("cols").onclick = e => taskAct(e); $("tobuy").onclick = () => show("buy");
// كل 10 دقايق منعيد الرسم حتى تطلع المهام المجدولة بيومها
setInterval(() => { if (me) { drawTasks(); drawBuy(); if (started) { checkMine(); if (!tourPop()) dayPop() } } }, 600000);
$("tcancel").onclick = () => $("tdlg").classList.remove("on");
$("tform").onsubmit = async e => {
  e.preventDefault(); const wu = $("twho").value, title = $("ttitle").value.trim(); if (!title) return;
  const show2 = $("tshow").value > today() ? $("tshow").value : "";
  const old = editId && tasks.find(x => x.id === editId);
  if (editId && (!old || !canEdit(old))) { $("tderr").textContent = "هالمهمة خلصت أو انحذفت، ما عاد فيك تعدّلها."; return }
  $("tdlg").classList.remove("on");
  try {
    const rp = $("trep").value, base = show2 || $("tdue").value || today();
    if (!old) return await addTask(uid(), { ...(rp ? { rep: rp, rd: +base.slice(8) } : {}), title, dept: $("tdept").value, ...($("tdept").value === buyDept() ? { kind: "task" } : {}), prio: +$("tprio").value, who: nameOf(wu), whoUid: wu, due: $("tdue").value, showAt: show2, status: "todo", by: me.name, byUid: me.uid, at: Date.now() });
    // منحفظ بس اللي تغيّر، وبينكتب بالسجل
    const p = {}, log = [], prio = +$("tprio").value, due = $("tdue").value, flat = s => String(s || "").replace(/\s+/g, " ").trim();
    if (flat(title) !== flat(old.title)) { p.title = title; log.push("النص") }
    if (prio !== old.prio) { p.prio = prio; log.push("الأولوية: " + PR[prio]) }
    if (wu !== (old.whoUid || "")) { p.who = nameOf(wu); p.whoUid = wu; log.push("المسؤول: " + (nameOf(wu) || "بدون")) }
    if (due !== (old.due || "")) { p.due = due; log.push("الموعد: " + (due || "بدون")) }
    if (old.status === "todo" && show2 !== (old.showAt > today() ? old.showAt : "")) { p.showAt = show2; log.push("بتظهر: " + (show2 || "هلأ")) }
    // إذا تغيّر التاريخ، التكرار الشهري بيمشي على اليوم الجديد
    if (rp && rp === old.rep && (p.showAt || (p.due && !old.showAt))) p.rd = +(p.showAt || p.due).slice(8);
    if (rp !== (old.rep || "")) { p.rep = rp; p.rd = +(p.showAt || old.showAt || p.due || old.due || today()).slice(8); log.push("التكرار: " + (REP[rp] || "مرة وحدة")) }
    if (!log.length) return;
    const b = writeBatch(fs); b.update(dc("tasks", old.id), { ...p, editBy: me.name, editUid: me.uid, editAt: Date.now() });
    logOp(b, "edit_task", { title: p.title || old.title, ch: old.dept, task: old.id, to: log.join("، ") });
    await b.commit();
  } catch (er) { fail(old ? "ما انحفظ التعديل" : "ما انحفظت المهمة", er) }
};
// كل أزرار بطاقة المهمة (باللوحة وبالنقاش)
async function taskAct(e) {
  const b = e.target.closest("button[data-id]"); if (!b) return; const d = b.dataset, t = tasks.find(x => x.id === d.id); if (!t) return;
  try {
    if (d.bb) return buyAct(t, d.bb, b);
    if (d.th) return openTask(t);
    if (d.edit) return openEdit(t);
    if (d.rev) return askReview(t.id, d.rev === "1");
    if (d.del) return await delTask(t.id);
    if (d.s) await setStatus(t.id, d.s);
  } catch (er) { fail("ما انحفظ التعديل", er) }
}
// "خلصت، تأكدوا": العامل بيبلّغ (مع صورة إذا بده)، والمشرف بيأكد أو بيرجّعها
function askReview(id, on) {
  const t = tasks.find(x => x.id === id); if (!t || t.status !== "doing") return;
  revTask = { id, on }; $("rform").reset(); clearFile("r");
  $("rh").textContent = on ? "✋ خلصت؟" : "↩️ لسا ما خلصت"; $("rt").textContent = t.title;
  $("rnl").textContent = on ? "ملاحظة (اختياري)" : "شو الناقص؟ (اختياري)"; $("ratt").hidden = !perm("files");
  $("rsave").textContent = on ? "ابعت للتأكيد" : "رجّعها"; $("rdlg").classList.add("on");
}
$("rcancel").onclick = () => { clearFile("r"); $("rdlg").classList.remove("on") };
$("rform").onsubmit = async e => {
  e.preventDefault(); const t = tasks.find(x => x.id === revTask?.id), on = revTask?.on; if (!t || t.status !== "doing") return $("rdlg").classList.remove("on");
  const note = $("rnote").value.trim(), data = await prep($("rform"), "r", "ما زبط المرفق"); if (data === null) return;
  try {
    const b = writeBatch(fs), key = keyOf(t);
    b.update(dc("tasks", t.id), on ? { reviewBy: me.name, reviewUid: me.uid, reviewAt: Date.now() } : { reviewBy: "", reviewUid: "", reviewAt: 0 });
    put(b, { ...newMsg(t.dept, (on ? "✋ خلصت، تأكدوا" : "↩️ لسا ما خلصت") + (note ? ": " + note : "")), parent: key, ...ttlOf(key) }, data);
    logOp(b, on ? "review" : "unreview", { title: t.title, ch: t.dept, task: t.id });
    $("rdlg").classList.remove("on"); b.commit().catch(er => fail("ما انحفظ", er));
  } catch (er) { fail("ما انحفظ", er) }
};
$("dclose").onclick = () => $("ddlg").classList.remove("on");
$("dmine").onclick = () => { $("ddlg").classList.remove("on"); const v = $("dmine").dataset.v; if (v === "hr") hrSeg = "main"; v ? show(v) : showMine() };
$("daylist").onclick = e => { const f = e.target.closest("[data-fl]"); if (f) { $("ddlg").classList.remove("on"); return fileDlg(f.dataset.fl, f.dataset.sec) } const b = e.target.closest("[data-open]"), t = b && tasks.find(x => x.id === b.dataset.open); if (t) { $("ddlg").classList.remove("on"); isBuy(t) ? goBuy(t) : openTask(t) } };
$("q").oninput = drawSearch;
$("results").onclick = e => {
  if (e.target.id === "deeper") { subAllDone(); CH.forEach(([k]) => { chLimit[k] = (chLimit[k] || PAGE_BG) + 100; firstLoad[k] = false; subMsgs(k) }); return }
  const b = e.target.closest(".res"); if (!b) return; if (b.dataset.go) return goMsg(b.dataset.go);
  const t = tasks.find(x => x.id === b.dataset.task); if (t) isBuy(t) ? goBuy(t) : openTask(t);
};

/* ================= الملف الشخصي ================= */
$("me").onclick = () => {
  if (!me) return;
  $("pdname").textContent = me.name; $("pdinfo").textContent = `اليوزر نيم: ${me.username} · الصلاحية: ${RL[me.role]}${owner ? " · صاحب التطبيق" : ""}`;
  $("pderr").textContent = ""; $("notif").hidden = !("Notification" in window) || Notification.permission === "granted";
  $("vert").textContent = "نسخة " + VER + " · الجهاز " + DV; $("newpl").textContent = `كلمة سر جديدة (${PWMIN(lvl())} أحرف عالأقل)`; drawSize();
  $("pdlg").classList.add("on");
};
$("phelp").onclick = () => { $("pdlg").classList.remove("on"); tourOpen() };
$("pver").onclick = () => { if (!navigator.serviceWorker?.controller) return location.reload(); askVer = true; $("vert").textContent = "⏳ عم شوف…"; askSw() };
$("pclose").onclick = () => $("pdlg").classList.remove("on");
// الخروج بيمسح كل شي عن الجهاز، فمنتأكد أول إنه كل اللي انكتب وصل
$("logout").onclick = async () => {
  const b = $("logout"); b.disabled = true; let all = false;
  try { all = await Promise.race([L.waitForPendingWrites(fs).then(() => true), new Promise(r => setTimeout(() => r(false), navigator.onLine ? 7000 : 400))]) } catch { }
  b.disabled = false; $("pdlg").classList.remove("on"); const bad = ops.filter(o => o.s === "b").length;
  if ((!all || bad) && await askDlg("⚠️ في شي لسا ما انحفظ", `${all ? "" : `في ${ops.filter(o => o.s === "w").length || "كم"} عملية لسا ما وصلت للسيرفر. `}${bad ? `وفي ${bad} ما انحفظت. ` : ""}إذا طلعت هلأ بيروحوا، لأن الخروج بيمسح كل شي عن هالجهاز.`, "خليني، ما بدي أطلع", "اطلع وامسحهم") === false) return !all || bad ? syncOpen() : 0;
  leaving = true; await signOut(auth);
};
$("notif").onclick = async () => { try { const p = await Notification.requestPermission(); $("pderr").textContent = p === "granted" ? "✓ تفعّلت التنبيهات" : "ما انسمح بالتنبيهات من إعدادات المتصفح"; $("notif").hidden = p === "granted" } catch { } };
$("pform").onsubmit = async e => {
  e.preventDefault(); $("pderr").textContent = "";
  try {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, $("oldp").value));
    if ($("newp").value.length < PWMIN(lvl())) return $("pderr").textContent = `كلمة السر الجديدة ${PWMIN(lvl())} أحرف عالأقل.`;
    await updatePassword(auth.currentUser, $("newp").value);
    $("pform").reset(); $("pderr").textContent = "✓ تغيرت كلمة السر";
  } catch (er) { $("pderr").textContent = /wrong|invalid|credential/.test(er.code || "") ? "كلمة السر الحالية غلط." : /weak/.test(er.code || "") ? "كلمة السر الجديدة ضعيفة." : "ما زبط: " + (er.message || er) }
};

/* ================= الإدارة ================= */
// صاحب التطبيق ما بيوقّفه ولا بينزّل صلاحيته مدير تاني، والقواعد كمان بترفضها
let ownUid = "", ownAsk = false;
function drawAdmin() {
  if (!me || lvl() < 3) return;
  if (!ownAsk) { ownAsk = true; getDoc(doc(fs, "meta", "setup")).then(s => { ownUid = s.data()?.by || ""; drawAPpl() }).catch(() => { ownAsk = false }) }
  drawAHr(); drawABuy(); drawAProd(); drawAPpl(); drawNewPerms(); if (!dirty) drawAChats();
}
/* ---------- مين بيشوف شو ---------- */
// القائمة نفسها (members) بتتعدّل من محلين: من عند اسم الشخص، ومن شاشة المحادثات. بدون قائمة = الكل بيشوفها
const seeList = c => Array.isArray(c.members) ? [...c.members] : Object.values(users).filter(u => u.role < 3 && u.role >= (c.vis || 1)).map(u => u.id);
const setSee = (c, id, on) => { c.members = [...seeList(c).filter(x => x !== id), ...(on ? [id] : [])]; c.vis = 1 };
// سطر قسم المشتريات. إذا كانت المشتريات لسا مربوطة بمحادثة (متل "عام") منعمله هون: كل اللي عم يشوفها هلأ بيضل يشوفها، ومعهم مسؤول المشتريات
function buySec(L) {
  let c = L.find(x => x.id === buyDept() && isSec(x)); if (c) { c.app = "buy"; return c }
  const old = L.find(x => x.id === buyDept()), off = Object.values(users).filter(u => u.role < 3 && permOf(u, "buy")).map(u => u.id); c = L.find(x => x.app === "buy");
  if (!c) { c = { id: old ? "buy" : buyDept(), app: "buy", name: "المشتريات", vis: 1, words: ["مطلوب", "قيد الشراء", "تم الشراء"] }; L.push(c) }
  if (old && !Array.isArray(old.members) && (old.vis || 1) === 1) delete c.members; else c.members = [...new Set([...(old ? seeList(old) : []), ...off])]; return c;
}
// حفظ القائمة. fn بتعدّل نسخة من القائمة، ونفس التعديل بينعمل على اللي لسا ما انحفظ بشاشة المحادثات حتى ما يرجّعه
function chanPut(w, fn, lg) {
  const L = clone(cfg.channels), c = fn(L), was = buyDept(); if (dirty) fn(draft.channels);
  w.update(dc("config", "main"), { channels: L, doneRule: cfg.doneRule || "all", vis: visMap(L), acl: aclMap(L), ...(c?.app === "buy" && c.id !== was ? { buy: { ...(cfg.buy || {}), dept: c.id } } : {}), lg });
  // المشتريات صارت قسم لحالها: الطلبات المفتوحة بتنتقل معها، والمسكّرة بتضل تبين متل ما هي
  return c?.app === "buy" && c.id !== was ? { id: c.id, l: tasks.filter(t => t.dept === was && t.kind === "buy" && !t.rep && (t.status === "todo" || t.status === "doing")) } : null;
}
// الطلبات بتنتقل بعد ما ينحفظ القسم عالسيرفر بشوي، حتى يكون فتح عند اللي بيشوفوه. وإذا ما انتقلت بيضل زر بتاب المشتريات للمدير
const split = (x, done) => { if (!x) return; toast("🛒 صارت المشتريات قسم لحالها", "مين بيشوفها بتحدده من عند اسم كل شخص"); if (x.l.length) done.then(() => setTimeout(() => me && buyMove(x.l.map(t => tasks.find(y => y.id === t.id) || t), x.id), 1500), () => { }) };
const pkBox = (k, l, on, x = "") => `<label class="pk"><input type="checkbox" data-f="${k}"${x} ${on ? "checked" : ""}> <span>${l}</span></label>`;
// المجموعات التلاتة. sees(رقم المحادثة أو "@buy") وcan(صلاحية): شو معلّم هلأ
function permGroups(sees, can, gate) {
  const g = (h, b) => `<fieldset class="pg"><legend>${h}</legend><div class="pks">${b}</div></fieldset>`, C = cfg.channels.filter(c => !isSec(c));
  return g("أي أقسام بيشوف؟", SECS.map(([k, l]) => pkBox(k, I(l), k === "@buy" ? sees(k) : can(k))).join("")) + g("أي محادثات بيشوف؟", C.map(c => pkBox("ch", `${chIc(c.id)} ${esc(c.name)}`, sees(c.id), ` data-c="${esc(c.id)}"`)).join("") || `<span class="wl">ما في محادثات لسا.</span>`) + g("شو بيقدر يعمل؟", CANS.map(([k, l]) => pkBox(k, I(l), can(k))).join("")) +
    `<details class="pgt" ${can("gate") ? "open" : ""}><summary>هالحساب لجهاز عالباب، مش لشخص؟</summary><div class="pks">${pkBox("gate", HRP[2][1], can("gate"))}</div></details>`;
}
const pOpen = new Set();
// ملخص بسطر تحت الاسم، حتى يعرف المدير مين بيشوف شو بدون ما يفتح كل واحد
function pSum(u) {
  if (!u.active) return "موقوف، ما بيقدر يدخل"; if (u.role >= 3) return "بيشوف كل شي وإله كل الصلاحيات"; if (u.perms?.gate === true) return "🚪 جهاز الباب";
  const S = SECS.filter(([k]) => k === "@buy" ? userSees(u, buyDept()) : permOf(u, k)).map(x => x[1].replace(/^\S+ /, "")), C = cfg.channels.filter(c => !isSec(c)), n = C.filter(c => userSees(u, c.id)).length;
  return `${S.length ? S.join("، ") : "بدون أقسام"} · ${!n ? "بدون محادثات" : n === C.length ? "كل المحادثات" : n === 1 ? "محادثة وحدة" : n === 2 ? "محادثتين" : n + " محادثات"}`;
}
function drawAPpl() {
  if (!me || lvl() < 3) return;
  const us = Object.values(users).sort((a, b) => (b.active - a.active) || b.role - a.role || a.name.localeCompare(b.name, "ar")), at = document.activeElement, fk = at?.closest?.("#appl") && at.dataset.f ? [at.closest("[data-u]").dataset.u, at.dataset.f, at.dataset.c] : null;
  $("appl").innerHTML = us.map(u => {
    const op = pOpen.has(u.id), my = u.id === me.uid || u.id === ownUid;
    return `<div class="arow prs ${u.active ? "" : "off"}" data-u="${esc(u.id)}"><button type="button" class="pn" data-x="open" aria-expanded="${op}"><span class="nm">${esc(u.name)}${u.id === me.uid ? " (إنت)" : ""} <span class="un">${esc(u.username)}</span></span><span class="rol">${RL[u.role]}</span><small>${esc(pSum(u))}</small></button>
  ${!op ? "" : `<div class="pb">${u.role >= 3 ? `<p>⭐ المدير بيشوف كل شي وإله كل الصلاحيات.</p>` : permGroups(k => userSees(u, k === "@buy" ? buyDept() : k), k => permOf(u, k)) + (permOf(u, "buy") && !userSees(u, buyDept()) ? `<p class="gnote">⚠️ هو مسؤول المشتريات، بس القسم مش معلّم إله فما بيطلعله. علّم "المشتريات" فوق.</p>` : "") + (u.perms?.gate === true ? `<span class="gnote">🚪 هالحساب بيفتح شاشة الباب بس: لا محادثات، ولا مهام. إذا هو لشخص، <button type="button" class="ic" data-x="ungate">رجّعه حساب عادي</button></span>` : "")}
  <div class="pa"><label class="tm">دوره <select data-f="role" aria-label="الصلاحية" ${my ? "disabled" : ""}>${[1, 2, 3].map(v => `<option value="${v}" ${u.role == v ? "selected" : ""}>${RL[v]}</option>`).join("")}</select></label>
  <button type="button" class="ic" data-x="ren" aria-label="تغيير اسم ${esc(u.name)}">✏️ الاسم</button>
  ${my ? "" : `<button type="button" class="ic" data-x="act">${u.active ? "⏸ إيقاف" : "▶ تفعيل"}</button><button type="button" class="ic" data-x="pdel" aria-label="حذف">🗑</button>`}</div></div>`}</div>`
  }).join("");
  if (fk) [...$("appl").querySelectorAll(`[data-u="${CSS.escape(fk[0])}"] [data-f="${fk[1]}"]`)].find(x => x.dataset.c === fk[2])?.focus({ preventScroll: true });
}
/* ---------- المحادثات ---------- */
function drawAChats() {
  if (!me || lvl() < 3) return;
  if (!dirty) {
    draft = clone(cfg);
    // المحادثات القديمة اللي كانت حسب المستوى (مشرفين/مدراء) بتتحول لأشخاص محددين
    draft.channels.forEach(c => { if ((c.vis || 1) > 1 && !Array.isArray(c.members)) c.members = seeList(c); c.vis = 1 });
  }
  const pickable = activeUsers().filter(u => u.role < 3), G = draft.channels.filter(c => !isSec(c));
  if (dirty) $("adirty").textContent = "في تغييرات ما انحفظت"; else if (!$("adirty").textContent.startsWith("✓")) $("adirty").textContent = "";
  $("achs").innerHTML = draft.channels.map((c, i) => {
    if (isSec(c)) return ""; const w = c.words || ["", "", ""], n = G.indexOf(c); return `<div class="arow" data-i="${i}">
  <input class="nm" data-f="name" value="${esc(c.name)}" aria-label="اسم المحادثة" maxlength="40">
  <select data-f="mode" aria-label="مين بيشوفها"><option value="all" ${Array.isArray(c.members) ? "" : "selected"}>👁 الكل</option><option value="people" ${Array.isArray(c.members) ? "selected" : ""}>👥 أشخاص محددين</option></select>
  <button type="button" class="ic" data-x="up" ${n ? "" : "disabled"} aria-label="لفوق">▲</button><button type="button" class="ic" data-x="dn" ${n < G.length - 1 ? "" : "disabled"} aria-label="لتحت">▼</button>
  <button type="button" class="ic" data-x="del" aria-label="حذف">🗑</button>
  ${Array.isArray(c.members) ? `<div class="pks"><span class="wl">مين بيشوف هالمحادثة؟ (المدراء بيشوفوا كل شي دايماً)</span>${pickable.map(u => `<label class="pk"><input type="checkbox" data-f="m" data-u="${esc(u.id)}" ${c.members.includes(u.id) ? "checked" : ""}> ${esc(u.name)}</label>`).join("") || `<span class="pk">ما في أشخاص لسا. ضيفهم من "شخص جديد".</span>`}</div>` : ""}
  <span class="wl">كلمات الحالات (فاضي = مطلوب / قيد العمل / منجزة):</span>
  ${[0, 1, 2].map(j => `<input class="wd" data-f="w${j}" value="${esc(w[j] || "")}" placeholder="${W0[j]}" aria-label="حالة ${j + 1}" maxlength="20">`).join("")}</div>`
  }).join("");
}
function touch() { dirty = true; $("adirty").textContent = "في تغييرات ما انحفظت" }
$("achs").oninput = $("achs").onchange = e => {
  const row = e.target.closest("[data-i]"), f = e.target.dataset.f; if (!row || !f) return; const c = draft.channels[+row.dataset.i];
  if (f === "name") c.name = e.target.value;
  else if (f === "mode") { if (e.type !== "change") return; if (e.target.value === "people") c.members = c.members || []; else delete c.members; touch(); drawAChats(); return }
  else if (f === "m") { if (e.type !== "change") return; const id = e.target.dataset.u; c.members = (c.members || []).filter(x => x !== id); if (e.target.checked) c.members.push(id) }
  else { c.words = c.words || ["", "", ""]; c.words[+f[1]] = e.target.value.trim() } touch()
};
$("achs").onclick = e => {
  const b = e.target.closest("button[data-x]"); if (!b) return; const i = +b.closest("[data-i]").dataset.i, a = draft.channels, G = a.filter(c => !isSec(c)), sw = d => { const j = a.indexOf(G[G.indexOf(a[i]) + d]); if (j >= 0) [a[i], a[j]] = [a[j], a[i]] };
  if (b.dataset.x === "up") sw(-1);
  else if (b.dataset.x === "dn") sw(1);
  else if (b.dataset.x === "del") { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟ اضغط مرة تانية"; return } if (G.length < 2) return toast("لازم تضل محادثة وحدة عالأقل"); a.splice(i, 1) }
  touch(); drawAChats()
};
$("addch").onclick = () => { draft.channels.push({ id: "c" + uid(), name: "محادثة جديدة", vis: 1 }); touch(); drawAChats(); const ins = $("achs").querySelectorAll(".nm"); ins[ins.length - 1].select() };
// بار التنقل: بينعمل لحاله من عناوين شاشات الإدارة، فأي شاشة جديدة بتطلع فيه
const navs = () => [...document.querySelectorAll("#admin [data-nav]")];
$("abar").innerHTML = navs().map((n, i) => `<button type="button" data-i="${i}">${I(esc(n.dataset.nav))}</button>`).join("");
const navGo = id => $("abar").querySelector(`[data-i="${navs().findIndex(n => n.id === id)}"]`)?.click();
let navLock = 0;
const navMark = i => $("abar").querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-current", i === j));
$("abar").onclick = e => { const b = e.target.closest("[data-i]"); if (!b) return; const a = $("admin"), n = navs()[+b.dataset.i], to = () => a.scrollTop + n.getBoundingClientRect().top - $("abar").getBoundingClientRect().height - a.getBoundingClientRect().top - 8; navMark(+b.dataset.i); navLock = Date.now() + 1500; a.scrollTo({ top: to(), behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  // أول ما تنفتح الإدارة القوائم اللي فوق بتكبر وهي عم تتحمّل، فالمكان بيزحل. منعدّله لحد ما يثبت، إلا إذا الشخص لمس الشاشة
  clearInterval(navFix); const t = Date.now(); let y = -1; navFix = setInterval(() => { const s = a.scrollTop; if (Date.now() - t > 4000 || !a.classList.contains("on")) return clearInterval(navFix); if (s === y && Math.abs(to() - s) > 4 && s + a.clientHeight < a.scrollHeight - 4) { a.scrollTop = to(); navLock = Date.now() + 600 } y = a.scrollTop }, 150) };
// زر بأي شاشة إدارة بياخد على شاشة تانية
$("admin").addEventListener("click", e => { const k = e.target.closest("[data-nv]")?.dataset.nv; if (k) navGo(k) });
let navFix = 0; ["touchstart", "wheel", "mousedown", "keydown"].forEach(v => $("admin").addEventListener(v, () => clearInterval(navFix), { passive: true }));
const navSync = () => { if (Date.now() < navLock) return; const a = $("admin"), y = a.getBoundingClientRect().top + $("abar").offsetHeight + 40, l = navs(); let i = 0; l.forEach((n, j) => { if (n.getBoundingClientRect().top <= y) i = j }); if (a.scrollTop + a.clientHeight >= a.scrollHeight - 4 && a.scrollTop > 0) i = l.length - 1; navMark(i) };
$("admin").addEventListener("scroll", navSync, { passive: true }); $("admin").addEventListener("scrollend", () => { navLock = 0 }); navMark(0);
// شو تغيّر بالمحادثات، بكلمات بسيطة للسجل
function chanDiff(A, B) {
  const o = [], who = c => Array.isArray(c.members) ? c.members.map(nameOf).filter(Boolean).join(" و") || "المدراء بس" : (c.vis || 1) > 1 ? VS[c.vis] : "الكل", wd = c => (c.words || []).filter(Boolean).join(" / ") || "العادية";
  B.forEach(c => { const a = A.find(x => x.id === c.id); if (!a) return o.push(`+ محادثة "${c.name}" (بيشوفها: ${who(c)})`); if (a.name !== c.name) o.push(`"${a.name}" صار اسمه "${c.name}"`); if (who(a) !== who(c)) o.push(`"${c.name}" كان بيشوفها ${who(a)}، صار ${who(c)}`); if (wd(a) !== wd(c)) o.push(`كلمات "${c.name}" صارت ${wd(c)}`) });
  A.forEach(a => { if (!B.some(c => c.id === a.id)) o.push(`انحذفت محادثة "${a.name}"`) }); const ids = l => l.map(x => x.id).filter(i => A.some(x => x.id === i) && B.some(x => x.id === i)).join(); if (ids(A) !== ids(B)) o.push("تغيّر الترتيب"); return o.join("، ") || (JSON.stringify(A) !== JSON.stringify(B) ? "تعديل بسيط" : "");
}
$("asave").onclick = async () => {
  draft.channels.forEach(c => { c.name = (c.name || "").trim() || "محادثة بدون اسم"; if (c.words && !c.words.some(Boolean)) delete c.words });
  const to = chanDiff(cfg.channels, draft.channels), w = writeBatch(fs);
  if (!to) { dirty = false; $("adirty").textContent = "✓ ما في شي تغيّر"; return }
  try { w.update(dc("config", "main"), { channels: draft.channels, doneRule: draft.doneRule || "all", vis: visMap(draft.channels), acl: aclMap(draft.channels), lg: logOp(w, "chan_cfg", { to }) }); await w.commit(); dirty = false; $("adirty").textContent = "✓ انحفظ" }
  catch (er) { fail("ما انحفظت الإعدادات", er) }
};
// سؤال تأكيد. بيرجّع true إذا كبس الزر التاني
const askDlg = (h, t, no, yes) => new Promise(r => { $("cfh").textContent = h; $("cft").textContent = t; $("cfn").textContent = no; $("cfy").textContent = yes; const end = v => { $("cfdlg").classList.remove("on"); r(v) }; $("cfn").onclick = () => end(false); $("cfy").onclick = () => end(true); $("cfdlg").classList.add("on"); $("cfn").focus() });
// سؤال جوابه كلمتين: كبسات جاهزة أو كتابة. بيرجّع null إذا تراجع
const askTxt = (h, t, o = {}) => new Promise(r => {
  $("wdh").textContent = h; $("wdt").textContent = t; $("wdt").hidden = !t; $("wdi").value = o.v || ""; $("wdi").maxLength = o.max || 200; $("wdi").placeholder = o.l ? "أو اكتب سبب تاني…" : ""; $("wdok").textContent = o.ok || "تمام"; $("wderr").textContent = "";
  $("wdl").innerHTML = (o.l || []).map(x => `<button type="button" data-w="${esc(x)}">${esc(x)}</button>`).join("");
  const end = v => { $("wdlg").classList.remove("on"); r(v) };
  $("wdl").onclick = e => { const b = e.target.closest("[data-w]"); if (b) end(b.dataset.w) }; $("wdno").onclick = () => end(null);
  $("wdf").onsubmit = e => { e.preventDefault(); const v = $("wdi").value.trim(); if (!v) return $("wderr").textContent = o.l ? "اختار سبب أو اكتبه." : "اكتبه أول."; end(v) };
  $("wdlg").classList.add("on"); if (!o.l) $("wdi").focus();
});
const gateAsk = n => askDlg("🚪 هاد حساب جهاز الباب؟", `إذا فعّلت هالخيار${n ? ` لـ ${n}` : ""}، الحساب ما بيعود يفتح غير شاشة الأرقام السرية: لا محادثات، ولا مهام، ولا مشتريات. هو للتلفون أو التابلت المعلّق عند باب المعمل بس، مش لشخص.`, "لأ، هاد لشخص", "إي، هاد جهاز الباب");
// علامة وحدة من عند اسم الشخص: محادثة، أو قسم المشتريات ("@buy")
const seePut = (w, id, k, on, lg) => chanPut(w, L => { const c = k === "@buy" ? buySec(L) : L.find(x => x.id === k); if (c && on !== seeList(c).includes(id)) setSee(c, id, on); return c }, lg);
$("appl").onchange = async e => {
  const row = e.target.closest("[data-u]"), u = row && users[row.dataset.u], bx = e.target, f = bx.dataset.f; if (!u || !f) return;
  if (f === "gate" && bx.checked) { bx.checked = false; if (!await gateAsk(u.name)) return; bx.checked = true }
  const on = bx.checked, w = writeBatch(fs), lg = uid(), M = dc("members", u.id); let to = "", sp = null;
  if (f === "role") { to = `${RL[u.role] || ""} صار ${RL[+bx.value]}، بالصلاحيات العادية`; w.update(M, { role: +bx.value, perms: {}, lg }) }
  else if (f === "ch" || f === "@buy") {
    const k = f === "ch" ? bx.dataset.c : f, c = cfg.channels.find(x => x.id === (f === "ch" ? k : buyDept())); to = f === "ch" ? "💬 محادثة " + chName(k) : "🛒 قسم المشتريات";
    if (!on && f === "ch" && c && !Array.isArray(c.members) && (c.vis || 1) === 1) toast(`💬 "${c.name}" ما عادت للكل`, "صارت لأشخاص محددين. أي شخص جديد بتضيفه، علّمله ياها من عند اسمه.");
    sp = seePut(w, u.id, k, on, lg); if (f === "@buy" && !on && permOf(u, "buy")) w.update(M, { "perms.buy": false, lg });
  } else {
    // ورقة الإنتاج كانت تمشي لحالها مع الحضور. هلأ كل قسم علامته لحاله، فمنثبّت اللي كان طالع قبل ما نغيّر
    to = PERMS.find(x => x[0] === f)?.[1] || f; w.update(M, { lg, ["perms." + f]: on, ...((f === "att" || f === "hr") && typeof u.perms?.prod !== "boolean" ? { "perms.prod": permOf(u, "prod") } : {}) });
    if (f === "buy" && on && !userSees(u, buyDept())) sp = seePut(w, u.id, "@buy", true, lg);
  }
  logOp(w, "member_edit", { id: lg, title: u.name, to: to + (f === "role" ? "" : on ? " ✔ (كانت ✘)" : " ✘ (كانت ✔)") });
  const p = w.commit(); p.catch(er => { fail("ما انحفظت الصلاحية", er); drawAPpl() }); split(sp, p);
};
$("appl").onclick = async e => {
  const b = e.target.closest("button[data-x]"); if (!b) return; const id = b.closest("[data-u]").dataset.u, u = users[id];
  if (b.dataset.x === "open") { pOpen.has(id) ? pOpen.delete(id) : pOpen.add(id); return drawAPpl() }
  try {
    const w = writeBatch(fs);
    if (b.dataset.x === "act") w.update(dc("members", id), { active: !u.active, lg: logOp(w, "member_off", { title: u.name, to: u.active ? "موقوف" : "فعّال" }) });
    else if (b.dataset.x === "ungate") w.update(dc("members", id), { "perms.gate": false, lg: logOp(w, "member_edit", { title: u.name, to: PERMS.find(x => x[0] === "gate")[1] + " ✘" }) });
    else if (b.dataset.x === "ren") {
      const n = (await askTxt("✏️ تغيير الاسم", u.name, { v: u.name, max: 30, ok: "حفظ" }))?.replace(/\s+/g, " "); if (!n || n === u.name) return;
      if (Object.values(users).some(x => x.id !== id && x.name === n)) return toast("في شخص بنفس الاسم", "ضيف الكنية حتى تفرّق بينهم");
      // الأسماء القديمة بتضل مقبولة: اللي كتبه بدون نت باسمه القديم ما بيضيع
      w.update(dc("members", id), { name: n, old: [...new Set([...(Array.isArray(u.old) ? u.old : []), u.name])].filter(x => x !== n).slice(-5), lg: logOp(w, "member_name", { title: u.name, to: n }) });
    }
    else { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟"; return } w.delete(dc("members", id)); logOp(w, "member_del", { id: `del_${id}_${u.createdAt}`, title: u.name, to: RL[u.role] }) }
    await w.commit();
  } catch (er) { fail("ما زبط", er) }
};
// إضافة شخص: بننشئ حسابه بنسخة تانية من Firebase حتى ما يطلع المدير من حسابه
$("addp").onsubmit = async e => {
  e.preventDefault(); $("perr").textContent = ""; $("pok").innerHTML = "";
  const name = $("pname").value.trim(), u = $("puser").value.trim().toLowerCase(), p = $("ppass").value, role = +$("prole").value;
  const perms = role >= 3 ? {} : Object.fromEntries(PERMS.map(([k]) => [k, npCan(role, k)]));
  // المحادثات وقسم المشتريات: بس اللي المدير غيّره عن العادي
  const see = role >= 3 ? [] : Object.keys(np.s).filter(k => np.s[k] !== userSees({ role, id: "" }, k === "@buy" ? buyDept() : k));
  if (!validUser(u)) { $("perr").textContent = "اليوزر نيم: 3 أحرف عالأقل، بالإنجليزي، أحرف وأرقام و . _ - بس."; return }
  if (Object.values(users).some(x => x.username === u)) { $("perr").textContent = "هالشخص موجود بهالمعمل."; return }
  const btn = $("addp").querySelector("button"); btn.disabled = true;
  let sec = null;
  try {
    // إذا اليوزر نيم إله حساب بمعمل تاني، منضيفه لهالمعمل بنفس حسابه
    const lg0 = await getDoc(doc(fs, "logins", u)).catch(() => null); let ex = lg0?.exists() ? await getDoc(doc(fs, "users", lg0.data().uid)) : null; if (ex && !ex.exists()) ex = null;
    if (!ex && owner) ex = (await getDocs(query(collection(fs, "users"), where("username", "==", u), limit(1)))).docs[0];
    let newUid, text, fname = facs.find(f => f.id === FID)?.name || APP_NAME;
    const w = writeBatch(fs);
    if (ex) {
      newUid = ex.id;
      text = `أهلاً ${ex.data().name}، انضفت لـ ${fname} بالتطبيق. ادخل بنفس حسابك (${u}) وبدّل المعمل من فوق.`;
    } else {
      if (p.length < PWMIN(role)) { $("perr").textContent = `كلمة السر ${PWMIN(role)} أحرف عالأقل${role >= 3 ? " للمدير" : ""}.`; return }
      sec = initializeApp(cfgFb, "add-" + uid());
      const sa = initializeAuth(sec, { persistence: inMemoryPersistence });
      if (useEmu) connectAuthEmulator(sa, "http://127.0.0.1:9099", { disableWarnings: true });
      const cred = await createUserWithEmailAndPassword(sa, toEmail(u), p);
      await signOut(sa);
      newUid = cred.user.uid;
      w.set(doc(fs, "users", newUid), { name, username: u, owner: false, createdIn: FID, createdAt: Date.now() }); w.set(doc(fs, "logins", u), { uid: newUid });
      text = `أهلاً ${name}، هاد حسابك بتطبيق ${fname}:\nالرابط: ${location.origin + location.pathname}\nاليوزر نيم: ${u}\nكلمة السر: ${p}\n(بتقدر تغيّر كلمة السر من اسمك فوق)`;
    }
    const C = role >= 3 ? [] : cfg.channels.filter(c => !isSec(c) && (np.s[c.id] ?? userSees({ role, id: "" }, c.id))).map(c => c.name), lg = logOp(w, "member_add", { title: ex ? ex.data().name : name, to: RL[role] + (role < 3 ? "، " + [(np.s["@buy"] ?? userSees({ role, id: "" }, buyDept())) && "🛒 المشتريات", permTxt(perms)].filter(Boolean).join("، ") + `. المحادثات: ${C.join("، ") || "ولا وحدة"}` : "") });
    w.set(dc("members", newUid), { uid: newUid, name: ex ? ex.data().name : name, username: u, role, perms, active: true, createdAt: Date.now(), lg });
    const sp = see.length ? chanPut(w, L => { let r; see.forEach(k => { const c = k === "@buy" ? buySec(L) : L.find(x => x.id === k); if (c) setSee(c, newUid, np.s[k]); if (k === "@buy") r = c }); return r }, lg) : null;
    const cm = w.commit(); await cm; split(sp, cm);
    $("pok").innerHTML = `<div class="msg-ok">✓ انضاف ${esc(name)}. ابعتله هالرسالة على الواتساب:</div><div class="copy" id="pmsg"></div><button class="ghost" type="button" id="pcopy">${ic("task")} نسخ الرسالة</button>`;
    $("pmsg").textContent = text;
    $("pcopy").onclick = () => navigator.clipboard?.writeText(text).then(() => $("pcopy").textContent = "✓ انتسخت").catch(() => { });
    $("addp").reset(); np = { p: {}, s: {} }; drawNewPerms();
  } catch (er) { $("perr").textContent = /email-already/.test(er.code || "") ? "اليوزر نيم مستخدم من قبل. إذا الشخص موجود بمعمل تاني، صاحب التطبيق هو اللي بيقدر يضيفه، أو خلّي الشخص يدخل مرة على حسابه وجرّب بعدها." : "ما انضاف: " + (er.message || er) }
  finally { btn.disabled = false; if (sec) deleteApp(sec).catch(() => { }) }
};
const permTxt = p => PERMS.filter(([k]) => p[k]).map(x => x[1]).join("، ");
// شخص جديد: نفس المجموعات التلاتة. np = اللي غيّره المدير عن العادي لهالدور (p صلاحيات، s شو بيشوف)
let np = { p: {}, s: {} };
const npCan = (r, k) => permOf({ role: r, perms: np.p }, k);
function drawNewPerms() {
  const r = +$("prole").value, at = document.activeElement, fk = at?.closest?.("#pperms") ? [at.dataset.f, at.dataset.c] : null;
  $("pperms").innerHTML = r >= 3 ? `<p>⭐ المدير بيشوف كل شي وإله كل الصلاحيات.</p>` : permGroups(k => np.s[k] ?? userSees({ role: r, id: "" }, k === "@buy" ? buyDept() : k), k => npCan(r, k));
  if (fk) [...$("pperms").querySelectorAll("input")].find(x => x.dataset.f === fk[0] && x.dataset.c === fk[1])?.focus({ preventScroll: true });
}
$("prole").onchange = () => { np = { p: {}, s: {} }; drawNewPerms() }; drawNewPerms();
$("pperms").onchange = async e => {
  const b = e.target, k = b.dataset.f, r = +$("prole").value; if (k === "gate" && b.checked) { b.checked = false; if (!await gateAsk($("pname").value.trim())) return; b.checked = true }
  if (k === "ch") np.s[b.dataset.c] = b.checked;
  else if (k === "@buy") { np.s[k] = b.checked; if (!b.checked) np.p.buy = false }
  else { if (k === "att" || k === "hr") np.p.prod ??= npCan(r, "prod"); np.p[k] = b.checked; if (k === "buy" && b.checked) np.s["@buy"] = true }
  drawNewPerms();
};
$("ppass").placeholder = "كلمة السر (مثلاً " + Array.from(crypto.getRandomValues(new Uint8Array(10)), b => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("") + ")";
