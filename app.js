// بورتال تنظيم العمل بالمعمل
// كل البيانات على Firebase (Auth + Firestore). ما في أي اتصال بـ Claude.
import { firebaseConfig, APP_NAME, USER_DOMAIN } from "./firebase-config.js";
import {
  initializeApp, deleteApp,
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged,
  updatePassword, EmailAuthProvider, reauthenticateWithCredential, connectAuthEmulator, setPersistence,
  inMemoryPersistence,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, collectionGroup, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, query, where, orderBy, limit
} from "./vendor/firebase.js";

/* ================= إعداد ================= */
const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") };
const clone = o => JSON.parse(JSON.stringify(o));

const notConfigured = firebaseConfig.apiKey.startsWith("PASTE");
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const useEmu = isLocal && (notConfigured || new URLSearchParams(location.search).has("emu"));
const cfgFb = useEmu ? { apiKey: "demo-key", authDomain: "demo-ma3mal.firebaseapp.com", projectId: "demo-ma3mal", appId: "demo" } : firebaseConfig;

$("appname").textContent = APP_NAME;
document.title = "تنظيم العمل · " + APP_NAME;

if (notConfigured && !useEmu) {
  gate("box", `<h2>البورتال لسا مش مربوط بـ Firebase</h2><p>افتح ملف <b>firebase-config.js</b> وحط إعدادات مشروع Firebase تبعك. الخطوات كاملة بملف README.md.</p>`);
  throw new Error("firebase-config.js not filled");
}

const app = initializeApp(cfgFb);
const auth = getAuth(app);
let fs;
try { fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }) }
catch { fs = initializeFirestore(app, {}) }
if (useEmu) { connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(fs, "127.0.0.1", 8080) }
if ("serviceWorker" in navigator && !isLocal) navigator.serviceWorker.register("sw.js").catch(() => { });

const DEF = {
  channels: [
    { id: "general", name: "عام", vis: 1 },
    { id: "machines", name: "الماكنات", vis: 1, words: ["عطل مفتوح", "قيد الإصلاح", "تم الإصلاح"] },
    { id: "production", name: "الإنتاج والخلطات", vis: 1 },
    { id: "admin", name: "الإدارة والمالية", vis: 2 },
    { id: "purchasing", name: "المشتريات", vis: 1, words: ["مطلوب", "قيد الشراء", "تم الشراء"] },
    { id: "hr", name: "الموارد البشرية", vis: 2 }
  ], doneRule: "all",
  machines: [], reasons: ["كهربا", "ميكانيك", "حرارة", "سكين / قص", "هوا / ضغط", "مواد / خلطة", "غير شي"],
  shifts: [{ id: "s1", name: "الصباحية", from: "08:00", to: "16:00" }, { id: "s2", name: "المسائية", from: "16:00", to: "00:00" }, { id: "s3", name: "الليلية", from: "00:00", to: "08:00" }],
  machDept: "machines", shiftDept: "production"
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
let cfg = clone(DEF), CH = [], users = {};
let msgsBy = {}, tasksBy = {}, msgs = [], tasks = [];
let ch = "", openT = null, seen = {}, actx = null, firstLoad = {};
let draft = null, dirty = false, confirmLeave = false;
let unsubs = [], chanSubs = {}, settingUp = false, chLimit = {};
// توفير القراءات: القسم المفتوح بيحمّل آخر 40 رسالة، وباقي الأقسام آخر 20 بس. الأقدم بينطلب بزر.
const PAGE = 40, PAGE_BG = 20, DONE_PAGE = 20;
const fileCache = {};
let openReady = {}, extra = {}, extraSubs = {}, thrMsgs = [], thrSub = null, backTo = "", editId = "", revTask = null, monthFaults = [], allFaults = [], shiftRows = [], logOn = false, started = false, cfgReady = false;

const words = d => { const w = cfg.channels.find(x => x.id === d)?.words; return Array.isArray(w) && w.length === 3 && w.every(x => x && x.trim()) ? w : W0 };
const fl = d => { const w = words(d); return { todo: "📌 " + w[0], doing: "⏳ " + w[1], done: "✅ " + w[2], go: "⏳ بلّشت", fin: "✅ " + w[2] } };
const lvl = () => me?.role || 0;
// صلاحيات كل شخص (بيعدّلها المدير من شاشة الإدارة)
const PERMS = [["task", "📌 ينشئ مهام"], ["done", "✅ يعلّم تم"], ["del", "🗑 يحذف مهام"], ["pin", "📍 يثبّت رسائل"], ["files", "📎 يبعت صور وصوت"], ["shift", "🔄 يسلّم وردية"]];
const DEFP = (role, k) => role >= 3 || k === "task" || k === "files" || role >= 2;
const permOf = (u, k) => u.role >= 3 ? true : typeof u.perms?.[k] === "boolean" ? u.perms[k] : DEFP(u.role, k);
const perm = k => me ? permOf(me, k) : false;
const permBoxes = (get, role) => PERMS.map(([k, l]) => `<label class="pk"><input type="checkbox" data-f="${k}" ${get(k) || role >= 3 ? "checked" : ""} ${role >= 3 ? "disabled" : ""}> ${l}</label>`).join("");
const canDone = () => perm("done");
const chName = k => cfg.channels.find(c => c.id === k)?.name || "قسم محذوف";
const seeDept = d => CH.some(c => c[0] === d);
// مين بيشوف القسم: المدير بيشوف كل شي. غير هيك يا الكل، يا الأشخاص المختارين بالاسم
const canSeeCh = c => lvl() >= 3 || ((c.vis || 1) <= lvl() && (!Array.isArray(c.members) || c.members.includes(me.uid)));
const aclMap = chs => { const a = {}; chs.forEach(c => { if (Array.isArray(c.members)) a[c.id] = c.members }); return a };
const activeUsers = () => Object.values(users).filter(u => u.active).sort((a, b) => a.name.localeCompare(b.name, "ar"));
const nameOf = id => users[id]?.name || "";
// هل هالشخص بيشوف هالقسم؟ (حتى ما نعطي مهمة لحدا ما بيقدر يشوفها)
const userSees = (u, d) => { const c = cfg.channels.find(x => x.id === d); return u.role >= 3 || (!!c && (c.vis || 1) <= u.role && (!Array.isArray(c.members) || c.members.includes(u.id))) };
const plantCfg = d => ({ machines: d.machines || [], reasons: d.reasons?.length ? d.reasons : DEF.reasons, shifts: d.shifts?.length ? d.shifts : DEF.shifts, machDept: d.machDept || DEF.machDept, shiftDept: d.shiftDept || DEF.shiftDept });
const label = m => m.text || (m.vs ? "🎤 رسالة صوتية" : "📷 صورة");
const machOf = id => cfg.machines.find(m => m.id === id);
const hasMach = () => cfg.machines.length > 0 && seeDept(cfg.machDept);
const machName = t => machOf(t.mach)?.name || t.machName || "";
// نقاش المهمة: إذا طلعت من رسالة فالردود على الرسالة، وإلا الردود على المهمة نفسها (t_ + رقمها)
const keyOf = t => t.msg || "t_" + t.id;
const taskOf = k => { const f = k.startsWith("t_") ? t => t.id === k.slice(2) : t => t.msg === k; return tasks.find(f) || monthFaults.find(f) || allFaults.find(f) };
const canEdit = t => (t.status === "todo" || t.status === "doing") && (t.byUid === me.uid || lvl() >= 2);
const toEmail = u => u.trim().toLowerCase() + "@" + USER_DOMAIN;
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
onAuthStateChanged(auth, async u => {
  if (settingUp) return;
  stopAll();
  if (!u) { me = null; await showLogin(); return }
  status("جاري التحميل…");
  try {
    const s = await getDoc(doc(fs, "users", u.uid));
    if (!s.exists()) { await signOut(auth); $("lerr").textContent = "حسابك مش موجود بالبورتال. احكي مع المدير."; return }
    owner = s.data().owner === true;
    // المعامل اللي الشخص عضو فيها
    const ms = await getDocs(query(collectionGroup(fs, "members"), where("uid", "==", u.uid)));
    const mine = ms.docs.map(d => ({ fid: d.ref.parent.parent.id, ...d.data() })).filter(m => m.active);
    if (!mine.length) { await signOut(auth); $("lerr").textContent = "حسابك موقوف أو مش مضاف لأي معمل. احكي مع المدير."; return }
    facs = await Promise.all(mine.map(async m => ({ id: m.fid, name: (await getDoc(doc(fs, "factories", m.fid))).data()?.name || "معمل" })));
    facs.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    const want = ls.get("fac_" + u.uid, "");
    FID = facs.some(f => f.id === want) ? want : facs[0].id;
    const m = mine.find(x => x.fid === FID);
    me = { uid: u.uid, ...m };
    drawFacs();
    seen = ls.get("seen_" + FID + "_" + u.uid, {});
    ch = ls.get("ch_" + FID + "_" + u.uid, "general");
    $("gate").classList.remove("on");
    $("me").textContent = me.name;
    start();
  } catch (e) { await showLogin(); fail("ما قدرت أحمّل حسابك", e) }
});

async function showLogin() {
  let setup = true;
  try { setup = (await getDoc(doc(fs, "meta", "setup"))).exists() } catch { }
  gate(setup ? "loginf" : "setupf");
  status("");
}

$("loginf").onsubmit = async e => {
  e.preventDefault(); $("lerr").textContent = "";
  const u = $("lu").value.trim().toLowerCase();
  if (!validUser(u)) { $("lerr").textContent = "اليوزر نيم لازم يكون بالإنجليزي (أحرف وأرقام)."; return }
  try { await signInWithEmailAndPassword(auth, toEmail(u), $("lp").value); $("lp").value = "" }
  catch (er) { $("lerr").textContent = /invalid|wrong|not-found|credential/.test(er.code || "") ? "اليوزر نيم أو كلمة السر غلط." : /too-many/.test(er.code || "") ? "محاولات كتير، استنى شوي وجرّب." : "ما قدرت أدخل: " + (er.message || er) }
};

$("setupf").onsubmit = async e => {
  e.preventDefault(); $("serr").textContent = "";
  const name = $("sn").value.trim(), u = $("su").value.trim().toLowerCase(), p = $("sp").value;
  if (!validUser(u)) { $("serr").textContent = "اليوزر نيم: 3 أحرف عالأقل، بالإنجليزي، أحرف وأرقام و . _ - بس."; return }
  if (p !== $("sp2").value) { $("serr").textContent = "كلمتين السر مش متطابقين."; return }
  settingUp = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, toEmail(u), p);
    const b = writeBatch(fs), f = "f" + uid();
    b.set(doc(fs, "users", cred.user.uid), { name, username: u, owner: true, createdAt: Date.now() });
    newFactoryOps(b, f, APP_NAME, { uid: cred.user.uid, name, username: u });
    b.set(doc(fs, "meta", "setup"), { at: Date.now(), by: cred.user.uid });
    await b.commit();
    location.reload();
  } catch (er) { settingUp = false; $("serr").textContent = /email-already/.test(er.code || "") ? "اليوزر نيم مستخدم." : "ما زبط الإعداد: " + (er.message || er) }
};

/* ================= الاشتراكات ================= */
let logs = [];
function stopAll() {
  logs = []; unsubs.forEach(f => f()); unsubs = [];
  Object.values(chanSubs).forEach(o => Object.values(o).forEach(f => f())); chanSubs = {};
  Object.values(extraSubs).forEach(f => f()); extraSubs = {}; extra = {}; thrSub?.(); thrSub = null; thrMsgs = [];
  msgsBy = {}; tasksBy = {}; msgs = []; tasks = []; users = {}; openReady = {}; firstLoad = {}; chLimit = {}; logOn = false; started = false; monthFaults = []; allFaults = []; shiftRows = []; plantOff(); cfgReady = false; cfg = clone(DEF); CH = [];
}
// عدّاد القراءات للاختبار بس
const count = s => { if (useEmu && !s.metadata.fromCache) window.__reads = (window.__reads || 0) + (s.docChanges ? s.docChanges().length : 1) };

function start() {
  status("");
  unsubs.push(onSnapshot(dc("members", me.uid), s => {
    if (!s.exists() || !s.data().active) { $("lerr").textContent = "حسابك موقوف أو انحذف. احكي مع المدير."; signOut(auth); return }
    const d = s.data();
    me = { uid: me.uid, ...d }; $("me").textContent = me.name;
    applyCfg(); // الدور أو الصلاحيات ممكن يكونوا تغيروا
  }, () => signOut(auth)));
  unsubs.push(onSnapshot(dc("config", "main"), s => {
    if (s.exists()) { const d = s.data(); if (Array.isArray(d.channels) && d.channels.length) cfg = { channels: d.channels, doneRule: d.doneRule || "all", ...plantCfg(d) } }
    cfgReady = true; applyCfg();
  }, e => fail("خطأ بتحميل الإعدادات", e)));
  unsubs.push(onSnapshot(col("members"), s => {
    count(s); users = {}; s.docs.forEach(d => users[d.id] = { id: d.id, ...d.data() });
    drawTasks(); drawMsgs(); if (!dirty) drawAdmin();
  }, e => fail("خطأ بتحميل الأشخاص", e)));
  updateDoc(dc("members", me.uid), { lastSeen: Date.now() }).catch(() => { });
}
// السجل بينحمّل بس لما المدير يفتح شاشة الإدارة
function subLog() {
  if (logOn || lvl() < 3) return; logOn = true;
  unsubs.push(onSnapshot(query(col("log"), orderBy("at", "desc"), limit(100)), s => { count(s); logs = s.docs.map(d => ({ id: d.id, ...d.data() })); drawLog() }, e => fail("خطأ بتحميل السجل", e)));
}

// اشتراك لكل قسم ظاهر: رسائله ومهامه المفتوحة. المنجزة بتنحمّل لما ينفتح القسم أو لوحة المهام
function syncChannelSubs() {
  const want = new Set(CH.map(c => c[0]));
  for (const k of Object.keys(chanSubs)) if (!want.has(k)) { Object.values(chanSubs[k]).forEach(f => f()); delete chanSubs[k]; delete msgsBy[k]; delete tasksBy[k]; delete openReady[k] }
  for (const k of want) if (!chanSubs[k]) { chanSubs[k] = {}; tasksBy[k] = { open: [], done: [] }; subMsgs(k); subOpen(k) }
  if (ch) subDone(ch);
  if ($("tasks").classList.contains("on")) subAllDone();
  rebuild(); rebuildTasks();
}
function subMsgs(k) {
  chLimit[k] = chLimit[k] || (k === ch ? PAGE : PAGE_BG);
  chanSubs[k].m?.();
  chanSubs[k].m = onSnapshot(query(col("messages"), where("ch", "==", k), orderBy("at", "desc"), limit(chLimit[k])), { includeMetadataChanges: true }, s => {
    count(s);
    const before = new Set((msgsBy[k] || []).map(m => m.id));
    msgsBy[k] = s.docs.map(d => ({ id: d.id, ...d.data(), pend: d.metadata.hasPendingWrites }));
    const fresh = firstLoad[k] ? msgsBy[k].filter(m => !before.has(m.id) && m.uid !== me.uid && !m.deleted) : [];
    firstLoad[k] = true;
    rebuild();
    if (fresh.length) notify(fresh);
  }, e => fail("خطأ بتحميل رسائل " + chName(k), e));
}
function subOpen(k) {
  chanSubs[k].o = onSnapshot(query(col("tasks"), where("dept", "==", k), where("status", "in", ["todo", "doing"])), s => {
    count(s); tasksBy[k].open = s.docs.map(d => ({ id: d.id, ...d.data() })); openReady[k] = true; rebuildTasks(); onReady();
  }, e => fail("خطأ بتحميل مهام " + chName(k), e));
}
function subDone(k) {
  if (!chanSubs[k] || chanSubs[k].d) return;
  chanSubs[k].d = onSnapshot(query(col("tasks"), where("dept", "==", k), where("status", "==", "done"), orderBy("doneAt", "desc"), limit(DONE_PAGE)), s => {
    count(s); tasksBy[k].done = s.docs.map(d => ({ id: d.id, ...d.data() })); rebuildTasks();
  }, e => fail("خطأ بتحميل المهام المنجزة " + chName(k), e));
}
const subAllDone = () => CH.forEach(c => subDone(c[0]));
// رسالة قديمة مش محمّلة (مثلاً وصلها رد جديد): منجيبها لحالها
function need(id) {
  if (!id || id.startsWith("t_") || extraSubs[id] || Object.keys(extraSubs).length > 40 || msgs.some(m => m.id === id)) return;
  extraSubs[id] = onSnapshot(dc("messages", id), s => { count(s); if (s.exists()) { extra[id] = { id, ...s.data() }; rebuild() } }, () => { });
}
function rebuild() {
  const all = new Map();
  for (const m of [...Object.values(extra), ...thrMsgs, ...Object.values(msgsBy).flat()]) if (seeDept(m.ch)) all.set(m.id, m);
  msgs = [...all.values()];
  drawMsgs(); if ($("search").classList.contains("on")) drawSearch();
  msgs.filter(m => m.ch === ch && m.parent && !m.deleted).forEach(m => need(m.parent));
}
function rebuildTasks() { tasks = Object.values(tasksBy).flatMap(x => [...x.open, ...x.done.filter(d => !x.open.some(o => o.id === d.id))]); drawTasks(); drawMsgs(); drawPlant(); if ($("search").classList.contains("on")) drawSearch() }
// أول ما توصل مهام كل الأقسام: منفحص شو الجديد عليي
function onReady() {
  if (!CH.length || !CH.every(c => openReady[c[0]])) return;
  if (!started) {
    started = true;
    // العامل بيفتح لوحة المهام على مهامه إذا عنده مهام
    if (lvl() === 1 && myOpen().length) { $("fwho").value = "me"; drawTasks() }
    dayPop();
  }
  checkMine();
}
const myOpen = () => tasks.filter(t => t.whoUid === me.uid && (t.status === "todo" || t.status === "doing") && !isLater(t));
// تنبيه لما تنعطى مهمة: منتذكر على الجهاز المهام اللي انحكى عنها
function checkMine() {
  const key = "asg_" + FID + "_" + me.uid, old = ls.get(key, null), known = new Set(old || []);
  tasks.forEach(t => { if (known.has(t.id) && t.whoUid !== me.uid) known.delete(t.id) });
  const fresh = myOpen().filter(t => !known.has(t.id));
  fresh.forEach(t => known.add(t.id));
  ls.set(key, [...known].slice(-300));
  const tell = old ? fresh.filter(t => (t.editUid || t.byUid) !== me.uid) : [];
  if (!tell.length) return;
  beep();
  const one = tell.length === 1 ? tell[0] : null;
  const title = one ? `📌 مهمة جديدة إلك من ${one.editBy || one.by || ""}` : `📌 عندك ${tell.length} مهام جديدة`, body = one ? one.title + (one.due ? " · ⏰ " + one.due : "") : tell.map(t => t.title).join("، ");
  toast(title, body, () => one ? openTask(one) : showMine()); sysNote(title, body, "task");
}
function showMine() { show("tasks"); $("fwho").value = "me"; drawTasks() }
// "اليوم عندك": مرة وحدة باليوم، وبس إذا في شي مستعجل
function dayPop() {
  const key = "day_" + FID + "_" + me.uid, td = today();
  if (ls.get(key, "") === td || document.hidden || document.querySelector(".dlg.on") || document.activeElement?.value) return;
  const mine = myOpen(), late = mine.filter(t => t.due && t.due < td), now = mine.filter(t => t.due === td || (t.showAt === td && !(t.due && t.due < td)));
  const rev = canDone() ? tasks.filter(t => t.status === "doing" && t.reviewAt) : [];
  if (!late.length && !now.length && !rev.length) return;
  ls.set(key, td);
  const li = (h, l) => l.length ? `<h4>${h} (${l.length})</h4>` + l.slice(0, 6).map(t => `<button type="button" class="res" data-open="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(chName(t.dept))}${t.due ? " · ⏰ " + esc(t.due) : ""}</small></button>`).join("") : "";
  $("daylist").innerHTML = li("⏰ متأخرة", late) + li("🗓 موعدها اليوم", now) + li("✋ بانتظار تأكيدك", rev);
  $("ddlg").classList.add("on");
}

/* ================= السجل والمعامل ================= */
// كل عملية مهمة بتنكتب بالسجل باسم صاحبها، بنفس دفعة الحفظ
function logOp(b, act, extra = {}) { b.set(dc("log", uid()), { at: Date.now(), uid: me.uid, who: me.name, act, ...extra }) }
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
  try { await b.commit(); ls.set("fac_" + me.uid, f); location.reload() } catch (er) { $("ferr").textContent = "ما انعمل: " + (er.message || er) }
};
const ACT = { status: "غيّر حالة", done: "✅ علّم تم", reopen: "↩️ رجّع مهمة", del_task: "🗑 حذف مهمة", restore: "♻️ استرجع مهمة", del_msg: "🗑 حذف رسالة", new_task: "📌 مهمة جديدة", edit_task: "✏️ عدّل مهمة", review: "✋ بلّغ إنه خلّص", unreview: "↩️ قال لسا ما خلصت", mach: "🏭 غيّر حالة ماكينة", shift: "🔄 سلّم وردية", shift_edit: "✏️ عدّل تسليم وردية", shift_recv: "✋ استلم وردية", member_add: "👤 ضاف شخص", member_edit: "⚙️ عدّل صلاحيات", member_off: "⏸ وقّف/فعّل شخص", member_del: "🗑 شال شخص" };
function drawLog() {
  if (!me || lvl() < 3) return;
  const f = $("lfilter").value;
  const list = logs.filter(l => !f || l.act === f || (f === "del" && /^del_/.test(l.act)));
  $("alog").innerHTML = list.length ? list.slice(0, 100).map(l => `<div class="lrow"><b>${esc(l.who)}</b> ${ACT[l.act] || esc(l.act)}${l.title ? `: <span class="lt">${esc(String(l.title).slice(0, 120))}</span>` : ""}${l.to ? ` ← ${esc(l.to)}` : ""}${l.ch ? ` <small># ${esc(chName(l.ch))}</small>` : ""} <small>${fmt(l.at)}</small>${l.act === "del_task" && l.task ? ` <button class="small" data-restore="${esc(l.task)}" data-prev="${esc(l.prev || "todo")}">♻️ استرجاع</button>` : ""}</div>`).join("") : `<div class="lrow">ما في عمليات لسا.</div>`;
}
$("lfilter").onchange = drawLog;
$("alog").onclick = async e => {
  const b = e.target.closest("[data-restore]"); if (!b) return;
  try { const t = await getDoc(dc("tasks", b.dataset.restore)); const w = writeBatch(fs); w.update(dc("tasks", b.dataset.restore), { status: b.dataset.prev, deletedBy: "", deletedUid: "", deletedAt: 0 }); logOp(w, "restore", { title: t.data()?.title || "", ch: t.data()?.dept || "", task: b.dataset.restore }); await w.commit(); b.remove() }
  catch (er) { fail("ما انسترجعت", er) }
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
document.addEventListener("visibilitychange", () => { if (!document.hidden && me) { markSeen(); drawCh(); if (started) dayPop() } });

/* ================= الإعدادات والأقسام ================= */
function visMap(chs) { const v = {}; chs.forEach(c => v[c.id] = c.vis || 1); return v }
function applyCfg() {
  if (me) { $("taskbtn").hidden = !perm("task"); $("addt").hidden = !perm("task"); ["clip", "mic", "tclip", "tmic"].forEach(i => $(i).hidden = !perm("files")) }
  if (!me || !cfgReady) return;
  CH = cfg.channels.filter(canSeeCh).map(c => [c.id, c.name]);
  if (!CH.some(c => c[0] === ch)) { ch = CH[0]?.[0] || ""; closeThread() }
  const fv = $("fdept").value;
  $("fdept").innerHTML = `<option value="">كل الأقسام</option>` + CH.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("fdept").value = CH.some(c => c[0] === fv) ? fv : "";
  if (!$("tdlg").classList.contains("on")) $("tdept").innerHTML = CH.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("admtab").hidden = lvl() < 3;
  if (lvl() >= 3) drawLog();
  if (lvl() < 3 && $("admin").classList.contains("on")) show("chats");
  if (!dirty) drawAdmin();
  syncChannelSubs(); drawPlant();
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
    const c = await window.caches?.open(IMGS).catch(() => null), hit = await c?.match(imgUrl(id));
    let d = hit ? await hit.text() : "";
    if (!d) { const s = await getDoc(dc("files", id)); count(s); d = s.data()?.data; if (OKF(d)) c?.put(imgUrl(id), new Response(d)).catch(() => { }) }
    fileCache[id] = OKF(d) ? d : ""; drawMsgs();
  } catch { fileCache[id] = "" }
}
// تشغيل الصوت: مشغّل واحد لكل الصفحة، حتى ما يوقف لما ينعاد رسم الرسايل
const player = new Audio(), play = { id: "", wait: false };
function blobUrl(d) { const [h, b] = d.split(","), s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return URL.createObjectURL(new Blob([u], { type: h.match(/^data:(audio\/[^;,]+)/)?.[1] || "audio/mp4" })) }
function playStop() { player.pause(); if (player.src.startsWith("blob:")) URL.revokeObjectURL(player.src); play.id = ""; play.wait = false; drawMsgs() }
player.onended = () => { if (!play.wait) playStop() };  // الملف الفاضي اللي بيفتح المشغّل كمان بيخلص، فمنتجاهله
async function playVoice(id) {
  if (play.id === id) return playStop();
  if (play.id) playStop();
  play.id = id;
  if (!fileCache[id]) {
    // الآيفون بيسمح بالصوت بس مع اللمسة نفسها، فمنفتح المشغّل قبل ما يوصل الملف
    play.wait = true; player.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="; player.play().catch(() => { }); drawMsgs();
    await loadFile(id);
    if (play.id !== id) return;
    if (!fileCache[id]) { delete fileCache[id]; playStop(); return toast("ما قدرت أحمّل الصوت", "تأكد من النت وجرّب مرة تانية") }
  }
  play.wait = false; player.src = blobUrl(fileCache[id]);
  try { await player.play() } catch (e) { if (e.name !== "AbortError") { playStop(); e.name === "NotSupportedError" ? toast("هالجهاز ما بيقدر يشغّل هالتسجيل", "حدّث نظام الجهاز وجرّب مرة تانية") : toast("ما اشتغل الصوت", "اضغط عليه مرة تانية") } return }
  drawMsgs();
}
function badge(m) {
  const t = tasks.find(x => x.msg === m.id);
  if (!t) return perm("task") ? `<button data-a="mk">📌 حوّلها لمهمة</button>` : "";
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
  $("chlist").innerHTML = CH.map(([k, v]) => { const n = k === ch && $("chats").classList.contains("on") ? 0 : unread(k); tot += n; return `<button data-c="${esc(k)}" aria-current="${k === ch}" class="${n ? "unread" : ""}"><span># ${esc(v)}</span>${n ? `<span class="dot">${n}</span>` : ""}</button>` }).join("");
  $("chname").textContent = ch ? "# " + chName(ch) : "ما في أقسام";
  $("unr").innerHTML = tot ? `<span class="dot">${tot}</span>` : "";
  document.title = (tot ? `(${tot}) ` : "") + "تنظيم العمل · " + APP_NAME;
  const mo = myOpen().length, rv = canDone() ? tasks.filter(t => t.status === "doing" && t.reviewAt).length : 0;
  $("mine").innerHTML = (mo ? `<span class="dot">${mo}</span>` : "") + (rv ? `<span class="dot rev">✋${rv}</span>` : "");
  const w = words(ch), fb = ch === cfg.machDept && hasMach(); $("taskbtn").textContent = fb ? "🔧 عطل" : "📌 مهمة";
  $("txt").placeholder = ch === "purchasing" ? "شو لازم نشتري؟" : w !== W0 ? `اكتب رسالة، أو ${w[0]}…` : "اكتب رسالة…";
}
function drawPins() {
  const p = msgs.filter(m => m.ch === ch && m.pinned && !m.deleted).sort((a, b) => b.at - a.at);
  $("pinbtn").textContent = "📍 المثبّتة" + (p.length ? ` (${p.length})` : "");
  $("pins").innerHTML = p.length ? p.map(m => `<div data-go="${esc(m.id)}"><b>${esc(m.who)}:</b> ${esc(label(m).slice(0, 140))}</div>`).join("") : `<div>ما في رسائل مثبّتة بهاي القناة. اضغط "📍 تثبيت" تحت أي رسالة مهمة (تعليمات، أرقام موردين…).</div>`;
}
function drawMsgs() {
  if (!me) return;
  drawCh(); drawPins();
  const box = $("msgs"), near = box.scrollHeight - box.scrollTop - box.clientHeight < 150;
  // نقاش مهمة انعملت من اللوحة بيطلع بالقسم كبطاقة صغيرة، عند آخر رد
  const tk = {}; msgs.forEach(m => { if (m.ch === ch && m.parent?.startsWith("t_") && !m.deleted) { const x = tk[m.parent] = tk[m.parent] || { key: m.parent, at: 0, ttl: "" }; if (m.at > x.at) x.at = m.at; x.ttl = m.ttl || x.ttl } });
  const list = [...msgs.filter(m => m.ch === ch && !m.parent), ...Object.values(tk)].sort((a, b) => (a.at || 0) - (b.at || 0));
  const more = (msgsBy[ch]?.length || 0) >= (chLimit[ch] || PAGE_BG) ? `<button class="small" id="older" type="button" style="align-self:center">⬆ تحميل رسائل أقدم</button>` : "";
  box.innerHTML = list.length ? more + list.map(m => m.key ? tkHtml(m) : msgHtml(m)).join("") : `<div class="empty">${firstLoad[ch] ? "ما في رسائل بهاي القناة لسا. ابدأ المحادثة." : "جاري التحميل…"}</div>`;
  if (near || drawMsgs.last !== ch) { box.scrollTop = box.scrollHeight; drawMsgs.last = ch }
  markSeen(); drawThread();
}
function tkHtml(x) {
  const t = taskOf(x.key), rs = msgs.filter(m => m.parent === x.key).sort((a, b) => (a.at || 0) - (b.at || 0));
  return `<div class="m tk" data-id="${esc(x.key)}"><span class="w">📌 مهمة</span><p>${rich(t?.title || x.ttl || "مهمة")}</p><div class="acts2"><button data-a="th">↩️ رد</button>${t ? `<span class="badge ${t.status === "doing" && t.reviewAt ? "rev" : t.status}">${t.status === "doing" && t.reviewAt ? "✋ بانتظار التأكيد" : fl(t.dept)[t.status]}</span>` : ""}</div><div class="reps">${rs.length > 5 ? `<button class="more" data-a="th">عرض كل الردود (${rs.length})</button>` : ""}${rs.slice(-5).map(r => msgHtml(r, true)).join("")}</div></div>`;
}
function drawThread() {
  if (!openT) return;
  const p = openT.startsWith("t_") ? null : msgs.find(m => m.id === openT), t = taskOf(openT), r = msgs.filter(m => m.parent === openT).sort((a, b) => a.at - b.at);
  $("tparent").innerHTML = t ? cardHtml(t, true) + (p ? fileHtml(p) : "") : p ? `<b>${esc(p.who)}:</b> ${p.text ? rich(p.text) : ""}${fileHtml(p)}` : `<b>${esc(r.find(m => m.ttl)?.ttl || "جاري التحميل…")}</b>`;
  $("thead").textContent = t ? "📌 المهمة والردود" : "الردود";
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
    thrSub?.(); thrMsgs = []; clearFile("t"); openT = id;
    // كل ردود هالنقاش، حتى القديمة
    thrSub = onSnapshot(query(col("messages"), where("ch", "==", ch), where("parent", "==", id), limit(200)), { includeMetadataChanges: true }, s => { count(s); thrMsgs = s.docs.map(d => ({ id: d.id, ...d.data(), pend: d.metadata.hasPendingWrites })); rebuild() }, e => fail("خطأ بتحميل الردود", e));
  }
  need(id); $("thread").classList.add("on"); drawThread(); if (matchMedia("(min-width:801px)").matches) $("ttxt").focus();
}
// فتح نقاش من أي شاشة، والرجعة لنفس الشاشة لما ينسكّر
function openKey(key, dept) {
  const from = document.querySelector(".view.on")?.id;
  if (openT) { backTo = ""; closeThread() }
  ch = dept; ls.set("ch_" + FID + "_" + me.uid, ch); subDone(ch); show("chats"); backTo = from && from !== "chats" ? from : "";
  openThread(key);
}
const openTask = t => openKey(keyOf(t), t.dept);

/* ================= المهام ================= */
function cardHtml(t, inThread) {
  const s = t.status, td = today(), later = isLater(t), rv = s === "doing" && t.reviewAt;
  // المهمة بتمشي لقدام بس: مطلوب ← قيد العمل ← منجزة. المنجزة مقفولة
  const moves = later ? [] : s === "todo" ? [ST[1]] : s === "doing" && canDone() ? [ST[2]] : [];
  const canDel = s === "done" ? owner : perm("del") || (!t.msg && t.byUid === me.uid);
  const n = inThread ? 0 : msgs.filter(m => m.parent === keyOf(t) && !m.deleted).length, id = esc(t.id), flt = t.kind === "fault", live = flt && s !== "done" && !rv;
  return `<div class="card p${t.prio} ${rv ? "rv" : ""}"><b>${rich(t.title)}</b><div class="meta">${later ? `<span>🗓 بتظهر ${esc(t.showAt)}</span>` : ""}<span>${esc(chName(t.dept))}</span>${t.mach && !flt ? `<span>🏭 ${esc(machName(t))}</span>` : ""}${REP[t.rep] ? `<span>🔁 ${REP[t.rep]}</span>` : ""}${flt && (t.stop || t.downAcc) ? `<span class="${live && t.stop ? "late" : ""}">⛔ ${live && t.stop ? "واقفة من" : "وقفت"} ${dur(down(t))}</span>` : ""}${t.who ? `<span>👤 ${esc(t.who)}</span>` : s !== "done" ? `<span>👤 بدون مسؤول</span>` : ""}<span>${PR[t.prio] || ""}</span>${t.due ? `<span class="${t.due < td && s !== "done" ? "late" : ""}">⏰ ${esc(t.due)}</span>` : ""}</div>
 <div class="meta">${t.by ? `<span>✍️ ${esc(t.by)}</span>` : ""}${t.startBy && s !== "todo" ? `<span>⏳ بلّش ${esc(t.startBy)} ${fmt(t.startAt)}</span>` : ""}${rv ? `<span class="rvt">✋ ${esc(t.reviewBy)} قال خلصت ${fmt(t.reviewAt)}، بانتظار التأكيد</span>` : ""}${t.doneBy && s === "done" ? `<span>✅ أنهاها ${esc(t.doneBy)} ${fmt(t.doneAt)}</span>` : ""}${t.editBy ? `<span>✏️ عدّلها ${esc(t.editBy)} ${fmt(t.editAt)}</span>` : ""}</div>
 <div class="acts">${moves.map(x => `<button class="go" data-id="${id}" data-s="${x[0]}">← ${esc(t.msg ? words(t.dept)[SI[x[0]]] : x[1])}</button>`).join("")}${s === "doing" && !canDone() && !rv ? `<button class="go" data-id="${id}" data-rev="1">✋ خلصت، تأكدوا</button>` : ""}${live ? `<button data-id="${id}" data-run="${t.stop ? 1 : 0}">${t.stop ? "▶️ رجعت اشتغلت" : "⛔ وقفت"}</button>` : ""}${rv && canDone() ? `<button data-id="${id}" data-rev="0">↩️ لسا ما خلصت</button>` : ""}${inThread ? "" : `<button data-id="${id}" data-th="1">💬 ${n ? "الردود (" + n + ")" : "رد"}</button>`}${canEdit(t) ? `<button data-id="${id}" data-edit="1">✏️ تعديل</button>` : ""}${canDel && !inThread ? `<button data-id="${id}" data-del="1">حذف</button>` : ""}${s === "done" ? `<span class="lock">🔒 مقفولة</span>` : ""}</div></div>`;
}
function drawTasks() {
  if (!me) return;
  const fd = $("fdept").value, us = activeUsers();
  let fw = $("fwho").value;
  $("fwho").innerHTML = `<option value="">كل المهام</option><option value="me">مهامي أنا</option><option value="none">بدون مسؤول</option><option value="rev">✋ بانتظار التأكيد</option>` + us.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("");
  if (![...$("fwho").options].some(o => o.value === fw)) fw = "";
  $("fwho").value = fw;
  const inDept = tasks.filter(t => seeDept(t.dept) && (!fd || t.dept === fd)), openNow = inDept.filter(t => t.status !== "done" && !isLater(t));
  const pick = (t, w) => !w || (w === "me" ? t.whoUid === me.uid : w === "none" ? !t.whoUid : w === "rev" ? t.status === "doing" && !!t.reviewAt : t.whoUid === w);
  $("tchips").innerHTML = [["me", "مهامي"], ["none", "بدون مسؤول"], ["rev", "✋ للتأكيد"], ["", "الكل"]].map(([w, l]) => { const n = openNow.filter(t => pick(t, w)).length; return `<button type="button" data-w="${w}" aria-pressed="${fw === w}">${l}${n ? ` <i>${n}</i>` : ""}</button>` }).join("");
  const all = inDept.filter(t => pick(t, fw));
  // المهام المجدولة بتضل مخفية لحد تاريخها، وبعدين بتطلع لحالها بـ "مطلوب"
  const sched = all.filter(t => isLater(t)).sort((a, b) => a.showAt.localeCompare(b.showAt));
  const list = all.filter(t => !isLater(t));
  $("sched").hidden = !sched.length;
  $("schedn").textContent = sched.length;
  $("schedl").innerHTML = sched.map(t => cardHtml(t)).join("");
  $("cols").innerHTML = ST.filter(x => fw !== "rev" || x[0] === "doing").map(([s, l]) => {
    const c = list.filter(t => t.status === s).sort((a, b) => s === "done" ? (b.doneAt || 0) - (a.doneAt || 0) : !!b.reviewAt - !!a.reviewAt || b.prio - a.prio || (a.due || "9").localeCompare(b.due || "9")).slice(0, s === "done" ? 50 : 500);
    return `<div class="col ${s}"><h3>${l}<span>${c.length}</span></h3>${c.map(t => cardHtml(t)).join("") || `<div class="empty">لا شيء</div>`}</div>`
  }).join("");
  drawCh();
}
// المسؤول: بس الناس اللي بيشوفوا هالقسم
function fillWho(dept, cur) {
  $("twho").innerHTML = `<option value="">بدون</option>` + activeUsers().filter(u => userSees(u, dept) || u.id === cur).map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("");
  $("twho").value = cur || ""; if ($("twho").selectedIndex < 0) $("twho").value = "";
}
const isLater = t => t.status === "todo" && !!t.showAt && t.showAt > today();
function req(m) {
  const w = mentions(m.text || "")[0];
  return { kind: m.ch === "purchasing" ? "buy" : "req", msg: m.id, title: label(m), dept: m.ch, prio: m.ch === "machines" ? 3 : 2, who: w?.name || "", whoUid: w?.id || "", due: "", status: "todo", by: m.who, byUid: me.uid, at: Date.now() };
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
    if (t.mach) { n.mach = t.mach; n.machName = t.machName || "" }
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
  const t = tasks.find(x => x.id === id) || {}, b = writeBatch(fs);
  b.update(dc("tasks", id), { status: "deleted", prev: t.status || "todo", deletedBy: me.name, deletedUid: me.uid, deletedAt: Date.now() });
  logOp(b, "del_task", { title: t.title || "", ch: t.dept || "", task: id, prev: t.status || "todo" });
  await b.commit();
}
async function addTask(id, t, b0) {
  const b = b0 || writeBatch(fs); b.set(dc("tasks", id), t);
  logOp(b, "new_task", { title: t.title, ch: t.dept, task: id, ...(t.showAt ? { to: "🗓 " + t.showAt } : {}) });
  if (!b0) await b.commit();
}

/* ================= المعمل: الماكنات والورديات ================= */
let seg = "", month = "", mSub = null, mKey = "", sSub = null, sKey = "", wkBack = 0, fltR = "", fltS = true, fltFrom = "", macId = "", shEdit = null;
function plantOff() { mSub?.(); sSub?.(); mSub = sSub = null; mKey = sKey = ""; month = ""; wkBack = 0 }
const MON = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const dur = ms => { const m = Math.round(ms / 60000), h = Math.floor(m / 60); return h >= 48 ? `${Math.floor(h / 24)} يوم${h % 24 ? ` و${h % 24} س` : ""}` : h ? `${h} س${m % 60 ? ` ${m % 60} د` : ""}` : `${m} د` };
// مدة توقف العطل: الوقفات اللي خلصت + الوقفة الحالية لحد ما حدا يقول خلصت
const downEnd = t => t.reviewAt || (t.status === "done" ? t.doneAt : 0) || Date.now();
const down = t => (t.downAcc || 0) + (t.stop ? Math.max(0, downEnd(t) - (t.stopAt || t.at)) : 0);
const openFaults = () => tasks.filter(t => t.kind === "fault" && (t.status === "todo" || t.status === "doing"));
const stoppedNow = () => openFaults().filter(t => t.stop && !t.reviewAt);
const machOpts = cur => { const g = {}; cfg.machines.forEach(m => (g[m.grp || ""] = g[m.grp || ""] || []).push(m)); const o = l => l.map(m => `<option value="${esc(m.id)}" ${m.id === cur ? "selected" : ""}>${esc(m.name)}</option>`).join(""); return Object.entries(g).map(([k, l]) => k ? `<optgroup label="${esc(k)}">${o(l)}</optgroup>` : o(l)).join("") };
function subMonth() {
  if (!hasMach()) return; month = month || today().slice(0, 7);
  const k = cfg.machDept + month; if (mKey === k) return; mKey = k; mSub?.(); monthFaults = [];
  mSub = onSnapshot(query(col("tasks"), where("dept", "==", cfg.machDept), where("kind", "==", "fault"), where("mo", "==", month)), s => { count(s); monthFaults = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => t.status !== "deleted"); drawPlant() }, e => fail("خطأ بتحميل الأعطال", e));
}
// رقم الأسبوع (بيبلّش السبت)، حتى نحمّل أسبوعين بس
const wkOf = day => Math.floor((Math.round(Date.UTC(...day.split("-").map((x, i) => i === 1 ? x - 1 : +x)) / 864e5) - 2) / 7);
function subShifts() {
  if (!seeDept(cfg.shiftDept)) return;
  const w = wkOf(today()) - wkBack * 2, k = cfg.shiftDept + w; if (sKey === k) return; sKey = k; sSub?.(); shiftRows = [];
  sSub = onSnapshot(query(col("shifts"), where("dept", "==", cfg.shiftDept), where("wk", "in", [w, w - 1])), s => { count(s); shiftRows = s.docs.map(d => ({ id: d.id, ...d.data() })); drawPlant() }, e => fail("خطأ بتحميل الورديات", e));
}
function drawPlantTab() {
  const any = hasMach() || seeDept(cfg.shiftDept) || lvl() >= 3; $("planttab").hidden = !any;
  if (!any && $("plant").classList.contains("on")) show("chats");
  const n = hasMach() ? stoppedNow().length : 0; $("pstop").innerHTML = n ? `<span class="dot">${n}</span>` : "";
}
function drawPlant() {
  if (!me) return; drawPlantTab(); if (!$("plant").classList.contains("on")) return;
  const okM = seeDept(cfg.machDept), okS = seeDept(cfg.shiftDept);
  if (!seg || (seg === "mach" && !okM) || (seg === "shift" && !okS)) seg = okM ? "mach" : "shift";
  $("pseg").innerHTML = (okM ? `<button type="button" data-g="mach" aria-pressed="${seg === "mach"}">🏭 الماكنات</button>` : "") + (okS ? `<button type="button" data-g="shift" aria-pressed="${seg === "shift"}">🔄 الورديات</button>` : "");
  if (!okM && !okS) { $("pbody").innerHTML = `<div class="empty">حدد قسم الأعطال وقسم الورديات من ⚙️ الإدارة، تحت "الماكنات والورديات".</div>`; return }
  if (seg === "mach") { subMonth(); drawMach() } else { subShifts(); drawShifts() }
  if ($("mdlg").classList.contains("on")) drawFile();
}
function drawMach() {
  if (!cfg.machines.length) { $("pbody").innerHTML = `<div class="empty">ما في ماكنات لسا. ${lvl() >= 3 ? "ضيفها من ⚙️ الإدارة، تحت \"الماكنات والورديات\"." : "المدير بيضيفها من الإدارة."}</div>`; return }
  const cur = month === today().slice(0, 7), [y, m] = month.split("-"), all = monthFaults, tot = all.reduce((s, t) => s + down(t), 0), st = stoppedNow();
  const g = {}; cfg.machines.forEach(x => (g[x.grp || ""] = g[x.grp || ""] || []).push(x));
  $("pbody").innerHTML = `<div class="pbar"><button type="button" class="small" data-mo="-1" aria-label="الشهر اللي قبله">▶</button><b>${MON[m - 1]} ${y}</b><button type="button" class="small" data-mo="1" ${cur ? "disabled" : ""} aria-label="الشهر اللي بعده">◀</button></div>
  <div class="kp"><div><b>${st.length}</b>واقفة هلأ</div><div><b>${all.length}</b>عطل بالشهر</div><div><b>${dur(tot)}</b>توقف بالشهر</div></div>
  ${perm("task") ? `<button type="button" class="btn wide" data-flt="">🔧 بلّغ عن عطل</button>` : ""}` + Object.entries(g).map(([k, l]) => (k ? `<h3 class="ph">${esc(k)}</h3>` : "") + l.map(x => {
    const of = openFaults().filter(t => t.mach === x.id), s = of.find(t => t.stop && !t.reviewAt), f = all.filter(t => t.mach === x.id), dn = f.reduce((a, t) => a + down(t), 0);
    return `<div class="mc ${s ? "bad" : of.length ? "warn" : ""}"><div class="mt"><b>${esc(x.name)}</b><span class="ms">${s ? `⛔ واقفة من ${dur(down(s))}` : of.length ? "🟡 عطل مفتوح وشغالة" : "🟢 شغالة"}</span></div><small>${f.length ? `${f.length === 1 ? "عطل واحد" : f.length + " أعطال"} بالشهر · توقف ${dur(dn)}` : "بدون أعطال بالشهر"}</small><div class="acts">${perm("task") ? `<button type="button" data-flt="${esc(x.id)}">🔧 عطل</button>` : ""}<button type="button" data-mf="${esc(x.id)}">📂 الملف</button></div></div>`
  }).join("")).join("");
}
// ملف الماكينة
function drawFile() {
  const x = machOf(macId); if (!x) return $("mdlg").classList.remove("on");
  const seen = new Set(), f = [...openFaults(), ...monthFaults, ...allFaults].filter(t => t.mach === macId && !seen.has(t.id) && seen.add(t.id)).sort((a, b) => b.at - a.at);
  const by = {}; f.forEach(t => by[t.reason] = (by[t.reason] || 0) + 1);
  const rep = tasks.filter(t => t.mach === macId && t.kind !== "fault" && t.status !== "done").sort((a, b) => (a.showAt || a.due || "").localeCompare(b.showAt || b.due || ""));
  $("mdh").textContent = "🏭 " + x.name;
  $("mdb").innerHTML = `<p>${x.who && nameOf(x.who) ? `المسؤول: ${esc(nameOf(x.who))} · ` : ""}${f.length} عطل ظاهر · توقف ${dur(f.reduce((s, t) => s + down(t), 0))}</p>
  ${f.length ? `<div class="rs">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span>${esc(k)} <b>${n}</b></span>`).join("")}</div>` : ""}
  <h4>🔁 الصيانة والمهام الجاية</h4>${rep.map(t => `<button type="button" class="res" data-open="${esc(t.id)}"><b>${esc(t.title)}</b><small>${t.showAt || t.due ? "🗓 " + esc(t.showAt || t.due) : "هلأ"}${REP[t.rep] ? " · " + REP[t.rep] : ""}${t.who ? " · 👤 " + esc(t.who) : ""}</small></button>`).join("") || `<p>ما في صيانة مسجّلة.</p>`}
  ${perm("task") ? `<button type="button" class="ghost" data-maint="1">+ صيانة دورية لهالماكينة</button>` : ""}
  <h4>🔧 الأعطال</h4>${f.slice(0, 60).map(t => `<button type="button" class="res" data-key="${esc(keyOf(t))}"><b>${esc(t.reason || t.title)}</b><small>${fmt(t.at)} · ${esc(t.status === "done" ? "✅ " + words(t.dept)[2] + (t.doneBy ? " (" + t.doneBy + ")" : "") : t.reviewAt ? "✋ بانتظار التأكيد" : "مفتوح")}${down(t) ? " · ⛔ " + dur(down(t)) : ""}</small></button>`).join("") || `<p>ما في أعطال بهالشهر.</p>`}
  <button type="button" class="ghost" data-hist="1">📚 كل تاريخ الماكينة</button>`;
}
// بلاغ عطل
function faultDlg(id, note) {
  fltFrom = ""; fltR = ""; fltS = true; clearFile("f"); $("flform").reset(); $("fltnote").value = note || ""; $("flerr").textContent = "";
  $("flm").innerHTML = `<option value="">اختار الماكينة…</option>` + machOpts(id); $("flm").value = id || ""; $("fatt").hidden = !perm("files"); drawFlt(); $("fltdlg").classList.add("on");
}
function drawFlt() {
  $("flr").innerHTML = cfg.reasons.map(r => `<button type="button" data-r="${esc(r)}" aria-pressed="${fltR === r}">${esc(r)}</button>`).join("");
  $("fls").innerHTML = `<button type="button" data-s="1" aria-pressed="${fltS}">⛔ واقفة</button><button type="button" data-s="0" aria-pressed="${!fltS}">🟡 شغالة بس فيها مشكلة</button>`;
}
$("flr").onclick = e => { const b = e.target.closest("[data-r]"); if (b) { fltR = b.dataset.r; $("flerr").textContent = ""; drawFlt() } };
$("flm").onchange = () => $("flerr").textContent = "";
$("fls").onclick = e => { const b = e.target.closest("[data-s]"); if (b) { fltS = b.dataset.s === "1"; drawFlt() } };
$("flcancel").onclick = () => { if (fltFrom && !$("txt").value) $("txt").value = fltFrom; clearFile("f"); $("fltdlg").classList.remove("on") };
$("flform").onsubmit = async e => {
  e.preventDefault(); const x = machOf($("flm").value), note = $("fltnote").value.trim(), stop = fltS, why = fltR;
  if (!x) { $("flerr").textContent = "اختار الماكينة."; return } if (!why) { $("flerr").textContent = "اختار السبب."; return }
  const att = await prep($("flform"), "f", "ما زبط المرفق"); if (att === null) return;
  $("fltdlg").classList.remove("on");
  const now = Date.now(), b = writeBatch(fs), m = newMsg(cfg.machDept, `🔧 عطل ${x.name}: ${why}${stop ? " · الماكينة واقفة" : ""}${note ? "\n" + note : ""}`), id = put(b, m, att), u = users[x.who], k = req({ id, ...m });
  if (u?.active && userSees(u, cfg.machDept)) { k.who = u.name; k.whoUid = u.id }
  addTask("b" + id, { ...k, kind: "fault", title: `${x.name}: ${why}${note ? " · " + note : ""}`, mach: x.id, machName: x.name, reason: why, stop, stopAt: stop ? now : 0, downAcc: 0, mo: today().slice(0, 7), prio: stop ? 3 : 2 }, b);
  b.commit().catch(er => fail("ما انبعت البلاغ", er)); toast("🔧 انبعت البلاغ", x.name + ": " + why);
};
// وقفت / رجعت اشتغلت: لحساب وقت التوقف بدقة
async function setRun(t, up) {
  const now = Date.now(), b = writeBatch(fs);
  b.update(dc("tasks", t.id), { stop: !up, stopAt: up ? 0 : now, downAcc: (t.downAcc || 0) + (up ? Math.max(0, now - (t.stopAt || t.at)) : 0), editBy: me.name, editUid: me.uid, editAt: now });
  put(b, { ...newMsg(t.dept, up ? "▶️ الماكينة رجعت اشتغلت" : "⛔ الماكينة وقفت"), parent: keyOf(t), ...ttlOf(keyOf(t)) });
  logOp(b, "mach", { title: machName(t), ch: t.dept, task: t.id, to: up ? "رجعت اشتغلت" : "وقفت" }); await b.commit();
}
$("pseg").onclick = e => { const b = e.target.closest("[data-g]"); if (b) { seg = b.dataset.g; drawPlant() } };
$("pbody").onclick = async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.mo) { const [y, m] = month.split("-").map(Number); month = iso(new Date(y, m - 1 + +d.mo, 1, 12)).slice(0, 7); return drawPlant() }
  if (d.flt !== undefined) return faultDlg(d.flt);
  if (d.mf) { macId = d.mf; allFaults = []; $("mdlg").classList.add("on"); return drawFile() }
  if (d.wk) { wkBack = Math.max(0, wkBack + +d.wk); return drawPlant() }
  if (d.new !== undefined) return shiftDlg(null, d.day, d.new);
  const r = shiftRows.find(x => x.id === d.sh); if (!r) return;
  if (d.do === "edit") return shiftDlg(r);
  if (d.do === "talk") return openKey(r.msg, r.dept);
  if (d.do === "recv") try {
    const w = writeBatch(fs); w.update(dc("shifts", r.id), { recvBy: me.name, recvUid: me.uid, recvAt: Date.now() });
    put(w, { ...newMsg(r.dept, "✋ استلمت الوردية"), parent: r.msg }); logOp(w, "shift_recv", { title: r.shName + " " + r.day, ch: r.dept }); await w.commit();
  } catch (er) { fail("ما انحفظ الاستلام", er) }
};
$("mdclose").onclick = () => $("mdlg").classList.remove("on");
$("mdb").onclick = async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset, off = () => $("mdlg").classList.remove("on");
  if (d.open) { const t = tasks.find(x => x.id === d.open); if (t) { off(); openTask(t) } return }
  if (d.key) { off(); return openKey(d.key, cfg.machDept) }
  if (d.maint) { off(); return taskDlg(null, { dept: cfg.machDept, mach: macId, rep: "m1", whoUid: machOf(macId)?.who }) }
  if (d.hist) try { b.disabled = true; b.textContent = "⏳ جاري التحميل…"; const s = await getDocs(query(col("tasks"), where("dept", "==", cfg.machDept), where("mach", "==", macId))); count(s); allFaults = s.docs.map(x => ({ id: x.id, ...x.data() })).filter(t => t.kind === "fault" && t.status !== "deleted"); drawFile() } catch (er) { fail("ما قدرت أحمّل التاريخ", er) }
};

/* ---------- تسليم الوردية ---------- */
const shSpan = (s, day) => { const p = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m }, d = dOf(day), at = (n, t) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 0, t).getTime(); return [at(0, p(s.from)), at(p(s.to) <= p(s.from) ? 1 : 0, p(s.to))] };
// الوردية اللي لازم تتسلّم هلأ: اللي خلصت من أقل من ساعتين وما تسلّمت، وإلا الشغالة
function shNow() {
  const now = Date.now(), c = []; for (const n of [0, -1]) for (const s of cfg.shifts) { const day = addDays(today(), n), [a, b] = shSpan(s, day); c.push({ s, day, a, b, has: shiftRows.some(r => r.id === day + "_" + s.id) }) }
  return c.find(x => x.b <= now && now - x.b < 72e5 && !x.has) || c.find(x => x.a <= now && now < x.b) || c[0];
}
const kg = n => (+n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
const wasteP = r => r.total + r.waste > 0 ? (100 * r.waste / (r.total + r.waste)).toFixed(1) + "%" : "0%";
function drawShifts() {
  const td = today(), can = perm("shift"), rows = [...shiftRows].sort((a, b) => b.day.localeCompare(a.day) || (b.from || "").localeCompare(a.from || "")), now = Date.now(), cur = shNow();
  // ورديات خلصت بآخر يومين وما تسلّمت (بس إذا المعمل بلّش يستعمل التسليم)
  const miss = !wkBack && rows.length ? [0, -1, -2].flatMap(n => cfg.shifts.map(s => ({ s, day: addDays(td, n) }))).filter(x => { const e = shSpan(x.s, x.day)[1]; return e < now && now - e < 1728e5 && x.day >= rows[rows.length - 1].day && !rows.some(r => r.id === x.day + "_" + x.s.id) }) : [];
  $("pbody").innerHTML = (can && !wkBack ? `<button type="button" class="btn wide" data-new="${esc(cur.s.id)}" data-day="${cur.day}">📝 سلّم الوردية ${esc(cur.s.name)}</button>` : "") + miss.map(x => `<div class="mc warn"><div class="mt"><b>${esc(x.s.name)} · ${x.day}</b><span class="ms">⚠️ ما تسلّمت</span></div>${can ? `<div class="acts"><button type="button" data-new="${esc(x.s.id)}" data-day="${x.day}">📝 سلّمها هلأ</button></div>` : ""}</div>`).join("") +
    (rows.map(r => `<div class="mc"><div class="mt"><b>${esc(r.shName)} · ${esc(r.day)}</b><span class="ms">${r.recvBy ? `✋ استلمها ${esc(r.recvBy)}` : "بانتظار الاستلام"}</span></div><small>✍️ ${esc(r.by)} ${fmt(r.at)}${r.editBy ? ` · ✏️ عدّلها ${esc(r.editBy)}` : ""}</small>
    <div class="kp"><div><b>${kg(r.total)}</b>إنتاج كغ</div><div><b>${kg(r.waste)}</b>هدر كغ</div><div><b>${wasteP(r)}</b>نسبة الهدر</div></div>
    ${r.prods?.some(p => p.name) ? `<p>📦 ${r.prods.map(p => `${esc(p.name || "بدون اسم")}: ${kg(p.qty)} كغ`).join("، ")}</p>` : ""}${r.stops ? `<p>⛔ <b>التوقف:</b> ${esc(r.stops)}</p>` : ""}${r.issues ? `<p>⚠️ <b>المشاكل:</b> ${esc(r.issues)}</p>` : ""}${r.next ? `<p class="nx">👉 <b>للوردية الجاية:</b> ${esc(r.next)}</p>` : ""}
    <div class="acts">${!r.recvBy && r.uid !== me.uid ? `<button type="button" class="go" data-sh="${esc(r.id)}" data-do="recv">✋ استلمت الوردية</button>` : ""}${r.msg ? `<button type="button" data-sh="${esc(r.id)}" data-do="talk">💬 رد</button>` : ""}${r.uid === me.uid || lvl() >= 2 ? `<button type="button" data-sh="${esc(r.id)}" data-do="edit">✏️ تعديل</button>` : ""}</div></div>`).join("") || `<div class="empty">ما في تسليمات بهالأسبوعين.</div>`) +
    `<div class="pbar"><button type="button" class="small" data-wk="1">⬇ أسبوعين أقدم</button>${wkBack ? `<button type="button" class="small" data-wk="-1">⬆ أحدث</button>` : ""}</div>`;
}
const prow = p => `<div class="prow"><input data-n aria-label="الصنف أو رمزه" placeholder="الصنف أو رمزه (اختياري)" maxlength="80" value="${esc(p?.name || "")}"><input data-q type="number" inputmode="decimal" min="0" step="any" aria-label="الكمية كغ" placeholder="كغ" value="${p?.qty ? esc(p.qty) : ""}"></div>`;
function shiftDlg(r, day, sid) {
  shEdit = r || null; $("shform").reset(); $("sherr").textContent = "";
  $("shh").textContent = r ? "✏️ تعديل التسليم" : "📝 تسليم وردية";
  $("shs").innerHTML = (r && !cfg.shifts.some(s => s.id === r.sh) ? `<option value="${esc(r.sh)}">${esc(r.shName)}</option>` : "") + cfg.shifts.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${s.from} - ${s.to})</option>`).join("");
  $("shs").value = r ? r.sh : sid || cfg.shifts[0].id; $("shd").value = r ? r.day : day || today(); $("shd").max = today(); $("shs").disabled = $("shd").disabled = !!r;
  $("shp").innerHTML = (r?.prods?.length ? r.prods : [null]).map(prow).join("");
  $("shw").value = r ? r.waste || "" : ""; $("shi").value = r?.issues || ""; $("shn").value = r?.next || ""; $("sht").value = r?.stops || ""; if (!r) fillStops();
  $("shdlg").classList.add("on");
}
// التوقف بيتعبّى لحاله من أعطال الماكنات اللي صارت بوقت الوردية
function fillStops() {
  const s = cfg.shifts.find(x => x.id === $("shs").value); if (!s || !$("shd").value || shEdit) return; if (hasMach()) subMonth();
  const [a, b] = shSpan(s, $("shd").value), seen = new Set(), by = {};
  [...tasks, ...monthFaults].filter(t => t.kind === "fault" && t.stop && !seen.has(t.id) && seen.add(t.id)).forEach(t => { const x = Math.min(b, downEnd(t), Date.now()) - Math.max(a, t.stopAt || t.at); if (x > 6e4) by[machName(t)] = (by[machName(t)] || 0) + x });
  $("sht").value = Object.entries(by).map(([k, v]) => `${k}: ${dur(v)}`).join("، ");
}
$("shs").onchange = $("shd").onchange = fillStops;
$("shadd").onclick = () => $("shp").insertAdjacentHTML("beforeend", prow());
$("shcancel").onclick = () => $("shdlg").classList.remove("on");
$("shform").onsubmit = async e => {
  e.preventDefault(); const r = shEdit, s = cfg.shifts.find(x => x.id === $("shs").value) || (r && { id: r.sh, name: r.shName, from: r.from }), day = $("shd").value; if (!s || !day) return;
  const prods = [...$("shp").children].map(x => ({ name: x.querySelector("[data-n]").value.trim(), qty: +x.querySelector("[data-q]").value || 0, erpId: "" })).filter(p => p.qty > 0), total = prods.reduce((n, p) => n + p.qty, 0), waste = +$("shw").value || 0;
  const v = { prods, total, waste, stops: $("sht").value.trim(), issues: $("shi").value.trim(), next: $("shn").value.trim() }, id = day + "_" + s.id;
  if (!total && !v.stops && !v.issues) { $("sherr").textContent = "اكتب الإنتاج، أو ليش ما في إنتاج (توقف أو مشكلة)."; return }
  if (!r && shiftRows.some(x => x.id === id)) { $("sherr").textContent = "هالوردية مسلّمة من قبل. عدّلها من بطاقتها."; return }
  $("shdlg").classList.remove("on");
  try {
    const b = writeBatch(fs);
    if (r) { b.update(dc("shifts", r.id), { ...v, editBy: me.name, editUid: me.uid, editAt: Date.now() }); if (r.msg) put(b, { ...newMsg(r.dept, `✏️ عدّلت التسليم: إنتاج ${kg(total)} كغ، هدر ${kg(waste)} كغ`), parent: r.msg }) }
    else {
      const txt = `🔄 تسليم الوردية ${s.name} · ${day}\nإنتاج ${kg(total)} كغ · هدر ${kg(waste)} كغ (${wasteP(v)})${v.stops ? "\n⛔ " + v.stops : ""}${v.issues ? "\n⚠️ " + v.issues : ""}${v.next ? "\n👉 للجاية: " + v.next : ""}`.slice(0, 3900);
      const msg = put(b, newMsg(cfg.shiftDept, txt)); b.set(dc("shifts", id), { ...v, day, sh: s.id, shName: s.name, from: s.from, dept: cfg.shiftDept, wk: wkOf(day), by: me.name, uid: me.uid, at: Date.now(), msg });
    }
    logOp(b, r ? "shift_edit" : "shift", { title: s.name + " " + day, ch: r ? r.dept : cfg.shiftDept }); await b.commit();
  } catch (er) { fail(/permission/i.test(er.message) && !r ? "ما انحفظ التسليم. يمكن هالوردية مسلّمة من قبل" : "ما انحفظ التسليم", er) }
};

/* ================= البحث ================= */
function drawSearch() {
  const q = $("q").value.trim().toLowerCase();
  if (!q) { $("results").innerHTML = `<div class="empty">اكتب كلمة لتبحث بكل القنوات والمهام.</div>`; return }
  const hl = s => { const t = esc(s), qq = esc(q), i = t.toLowerCase().indexOf(qq); return i < 0 ? t : t.slice(0, i) + "<mark>" + t.slice(i, i + qq.length) + "</mark>" + t.slice(i + qq.length) };
  const ms = msgs.filter(m => !m.deleted && ((m.text || "") + " " + m.who).toLowerCase().includes(q)).sort((a, b) => b.at - a.at).slice(0, 60);
  const ts = tasks.filter(t => (t.title + " " + t.who).toLowerCase().includes(q)).slice(0, 30);
  $("results").innerHTML = (ts.length ? `<h3>المهام (${ts.length})</h3>` + ts.map(t => `<button class="res" data-task="${esc(t.id)}"><b>${hl(t.title)}</b><small>${esc(chName(t.dept))} · ${esc(ST.find(x => x[0] === t.status)[1])}${t.who ? " · " + esc(t.who) : ""}</small></button>`).join("") : "") +
    (ms.length ? `<h3>الرسائل (${ms.length})</h3>` + ms.map(m => `<button class="res" data-go="${esc(m.id)}"><b>${esc(m.who)}</b> ${hl(label(m))}<small># ${esc(chName(m.ch))} · ${fmt(m.at)}${m.parent ? " · رد" : ""}</small></button>`).join("") : "") || `<div class="empty">ما لقيت شي بالرسائل المحمّلة.</div>`;
  $("results").innerHTML += `<button class="small" id="deeper" type="button">🔎 دوّر بالرسائل الأقدم كمان</button>`;
}

/* ================= التنقل ================= */
function show(v) {
  if (v !== "chats") backTo = "";
  if (v === "tasks") subAllDone(); if (v === "admin") subLog(); if (v === "plant") setTimeout(drawPlant);
  document.querySelectorAll("nav.tabs button").forEach(x => x.setAttribute("aria-selected", x.dataset.v === v));
  document.querySelectorAll(".view").forEach(x => x.classList.toggle("on", x.id === v));
  if (v === "chats") drawMsgs(); if (v === "search") { drawSearch(); $("q").focus() } if (v === "admin" && !dirty) drawAdmin();
}
function goMsg(id) {
  const m = msgs.find(x => x.id === id); if (!m) return;
  ch = m.ch; ls.set("ch_" + FID + "_" + me.uid, ch); subDone(ch); show("chats");
  if (m.parent) { openThread(m.parent); return }
  const el = document.querySelector(`#msgs .m[data-id="${CSS.escape(id)}"]`);
  if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1800) }
}
document.querySelectorAll("nav.tabs button").forEach(b => b.onclick = () => { if (b.dataset.v === "chats" && backTo) { backTo = ""; closeThread() } show(b.dataset.v) });
$("chlist").onclick = e => { const b = e.target.closest("button"); if (!b) return; backTo = ""; closeThread(); ch = b.dataset.c; ls.set("ch_" + FID + "_" + me.uid, ch); subDone(ch); $("pins").classList.remove("on"); rebuild() };
$("pinbtn").onclick = () => $("pins").classList.toggle("on");
$("pins").onclick = e => { const d = e.target.closest("[data-go]"); if (d) goMsg(d.dataset.go) };
$("tclose").onclick = closeThread;

/* ================= أفعال الرسائل ================= */
async function msgAct(e) {
  const b = e.target.closest("[data-a]"); if (!b) return;
  const el = b.closest(".m"), a = b.dataset.a; e.preventDefault();
  if (a === "th" && el) return openThread(el.dataset.id);
  if (a === "rev") return askReview(b.dataset.id, true);
  if (a === "img") return openLb(fileCache[b.dataset.f]);
  if (a === "play") return playVoice(b.dataset.f);
  const m = msgs.find(x => x.id === el?.dataset.id) || msgs.find(x => x.id === openT); if (!m) return;
  try {
    if (a === "pick") { const p = document.createElement("span"); p.className = "picker"; p.innerHTML = RX.map(x => `<button data-a="rx" data-e="${x}">${x}</button>`).join(""); b.replaceWith(p); return }
    if (a === "rx") { const rx = clone(m.react || {}), l = rx[b.dataset.e] || [], i = l.indexOf(me.uid); i < 0 ? l.push(me.uid) : l.splice(i, 1); rx[b.dataset.e] = l; await updateDoc(dc("messages", m.id), { react: rx }); return }
    if (a === "pin") return await updateDoc(dc("messages", m.id), { pinned: !m.pinned });
    if (a === "mk") {
      // ممكن تكون مهمة قديمة منجزة ومش محمّلة على الشاشة
      const had = navigator.onLine ? await getDoc(dc("tasks", "b" + m.id)).catch(() => null) : null;
      if (had?.exists()) { const s = had.data().status; return toast("هالرسالة إلها مهمة من قبل", s === "deleted" ? "انحذفت، والمدير بيقدر يرجّعها من سجل العمليات" : ST.find(x => x[0] === s)?.[1], () => show("tasks")) }
      const t = req(m); hintEdit("b" + m.id, t); return await addTask("b" + m.id, t);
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
// نفس شريط الإرفاق بالمحادثة ("") والردود ("t") و"خلصت" ("r") والعطل ("f"): صورة أو صوت
const pend = { "": null, t: null, r: null, f: null };
const AFTER = { "": "واضغط محادثة أو مهمة", t: "واضغط رد", r: "", f: "" };
function clearFile(w = "") { if (rec?.w === w) recEnd(false); pend[w] = null; $(w + "file").value = ""; $(w + "fileprev").style.display = "none"; $(w + "fileprev").innerHTML = "" }
function drawPrev(w) {
  const p = pend[w], box = $(w + "fileprev"); if (!p) return clearFile(w);
  box.style.display = "flex";
  box.innerHTML = (p.file ? `<img src="${URL.createObjectURL(p.file)}" alt=""><span>📷 الصورة جاهزة ${AFTER[w]}</span>` : `<button type="button" class="small" data-p="1" aria-label="اسمع التسجيل">▶️ ${mmss(p.secs)}</button><span>🎤 التسجيل جاهز ${AFTER[w]}</span>`) + `<button type="button" class="small" data-x="1" aria-label="إلغاء">✕</button>`;
  box.querySelector("[data-x]").onclick = () => clearFile(w);
  if (p.data) box.querySelector("[data-p]").onclick = () => { if (play.id) playStop(); player.src = blobUrl(p.data); player.play().catch(() => { }) };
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
  try { st = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { rec = null; return toast("ما في إذن للمايك", "اسمح للبوابة تستعمل المايك من إعدادات المتصفح") }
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

/* ================= الإرسال ================= */
// ما منستنى السيرفر: Firestore بيحفظ العملية على الجهاز وبيبعتها لحاله لما يرجع النت.
// الرسالة والصورة والمهمة بنفس الدفعة، يا بيوصلوا كلهم يا ولا شي.
function put(b, m, att) {
  const id = uid(); if (att) { m.fileId = "f" + id; if (att.secs) m.vs = att.secs; fileCache[m.fileId] = att.data; b.set(dc("files", m.fileId), { data: att.data, uid: me.uid, at: Date.now() }) }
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
  // بقسم الماكنات زر المهمة بيفتح بلاغ عطل: أي ماكينة وشو السبب
  if (isTask && c === cfg.machDept && hasMach()) { if (rec?.w === "") return; const p = pend[""]; clearFile(""); faultDlg("", t); fltFrom = t; pend.f = p; if (p) drawPrev("f"); $("txt").value = ""; return }
  const data = await prep($("sendf"), "", "ما انبعتت الصورة"); if (data === null) return;
  $("txt").value = ""; $("sug").style.display = "none";
  const b = writeBatch(fs), m = newMsg(c, t), id = put(b, m, data);
  if (isTask) { const k = req({ id, ...m }); addTask("b" + id, k, b); hintEdit("b" + id, k) }
  drawMsgs.last = null;
  b.commit().catch(er => { fail("ما انبعتت الرسالة", er); if (!$("txt").value) $("txt").value = t });
};
$("tsend").onsubmit = async e => {
  e.preventDefault(); const t = $("ttxt").value.trim(), key = openT, c = ch; if ((!t && !pend.t && rec?.w !== "t") || !key) return;
  const data = await prep($("tsend"), "t", "ما انبعتت الصورة"); if (data === null) return;
  $("ttxt").value = ""; drawThread.last = null;
  const b = writeBatch(fs); put(b, { ...newMsg(c, t), parent: key, ...ttlOf(key) }, data);
  b.commit().catch(er => { fail("ما انبعت الرد", er); if (!$("ttxt").value) $("ttxt").value = t });
};
// عنوان المهمة بينحفظ مع الرد حتى يضل النقاش مفهوم إذا انحذفت المهمة
const ttlOf = key => key.startsWith("t_") ? { ttl: String(taskOf(key)?.title || msgs.find(m => m.parent === key && m.ttl)?.ttl || "").slice(0, 300) } : {};
// بعد مهمة من المحادثة بدون مسؤول: اقتراح سريع لتحديده
function hintEdit(id, t) { if (!t.whoUid) toast("📌 انعملت المهمة", "اضغط هون لتحدد المسؤول والموعد", () => { const x = tasks.find(k => k.id === id); if (x) openEdit(x) }) }

/* ================= المهام: أحداث ================= */
$("fdept").onchange = $("fwho").onchange = drawTasks;
$("tchips").onclick = e => { const b = e.target.closest("[data-w]"); if (b) { $("fwho").value = b.dataset.w; drawTasks() } };
function taskDlg(t, pre) {
  editId = t?.id || ""; $("tform").reset(); $("tderr").textContent = "";
  $("tdh").textContent = t ? "✏️ تعديل المهمة" : "مهمة جديدة"; $("tsave").textContent = t ? "حفظ التعديل" : "حفظ المهمة";
  $("tdept").innerHTML = CH.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("tdept").value = t ? t.dept : pre?.dept || $("fdept").value || ch; $("tdept").disabled = !!t;
  fillWho($("tdept").value, t?.whoUid || pre?.whoUid); fillMach(t?.mach || pre?.mach || "", t);
  $("trep").innerHTML = `<option value="">مرة وحدة</option>` + Object.entries(REP).map(([k, v]) => `<option value="${k}">🔁 ${v}</option>`).join(""); $("trep").value = t ? t.rep || "" : pre?.rep || "";
  $("trepl").hidden = t?.kind === "fault"; $("tshow").min = today();
  $("tshowl").hidden = $("tquick").hidden = !!t && t.status !== "todo";
  if (t) { $("ttitle").value = t.title; $("tprio").value = String(t.prio || 1); $("tdue").value = t.due || ""; $("tshow").value = t.showAt || ""; $("tshow").min = "" }
  $("tdlg").classList.add("on"); $("ttitle").focus();
}
const openEdit = t => taskDlg(t);
function fillMach(cur, t) {
  const on = $("tdept").value === cfg.machDept && cfg.machines.length > 0 && t?.kind !== "fault"; $("tmachl").hidden = !on;
  $("tmach").innerHTML = `<option value="">بدون</option>` + machOpts(cur); $("tmach").value = on ? cur : "";
}
$("tdept").onchange = () => { fillWho($("tdept").value, $("twho").value); fillMach("") };
$("addt").onclick = () => taskDlg();
$("tquick").onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; const d = new Date(); d.setDate(d.getDate() + +b.dataset.d); $("tshow").value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") };
$("schedl").onclick = $("cols").onclick = e => taskAct(e);
// كل 10 دقايق منعيد الرسم حتى تطلع المهام المجدولة بيومها
setInterval(() => { if (me && $("plant").classList.contains("on") && seg === "mach" && !document.hidden) drawPlant() }, 60000);
setInterval(() => { if (me) { drawTasks(); if (started) { checkMine(); dayPop() } } }, 600000);
$("tcancel").onclick = () => $("tdlg").classList.remove("on");
$("tform").onsubmit = async e => {
  e.preventDefault(); const wu = $("twho").value, title = $("ttitle").value.trim(); if (!title) return;
  const show2 = $("tshow").value > today() ? $("tshow").value : "";
  const old = editId && tasks.find(x => x.id === editId);
  if (editId && (!old || !canEdit(old))) { $("tderr").textContent = "هالمهمة خلصت أو انحذفت، ما عاد فيك تعدّلها."; return }
  $("tdlg").classList.remove("on");
  try {
    const rp = $("trep").value, mc = $("tmachl").hidden ? "" : $("tmach").value, base = show2 || $("tdue").value || today();
    if (!old) return await addTask(uid(), { ...(rp ? { rep: rp, rd: +base.slice(8) } : {}), ...(mc ? { mach: mc, machName: machOf(mc)?.name || "" } : {}), title, dept: $("tdept").value, prio: +$("tprio").value, who: nameOf(wu), whoUid: wu, due: $("tdue").value, showAt: show2, status: "todo", by: me.name, byUid: me.uid, at: Date.now() });
    // منحفظ بس اللي تغيّر، وبينكتب بالسجل
    const p = {}, log = [], prio = +$("tprio").value, due = $("tdue").value, flat = s => String(s || "").replace(/\s+/g, " ").trim();
    if (flat(title) !== flat(old.title)) { p.title = title; log.push("النص") }
    if (prio !== old.prio) { p.prio = prio; log.push("الأولوية: " + PR[prio]) }
    if (wu !== (old.whoUid || "")) { p.who = nameOf(wu); p.whoUid = wu; log.push("المسؤول: " + (nameOf(wu) || "بدون")) }
    if (due !== (old.due || "")) { p.due = due; log.push("الموعد: " + (due || "بدون")) }
    if (old.status === "todo" && show2 !== (old.showAt > today() ? old.showAt : "")) { p.showAt = show2; log.push("بتظهر: " + (show2 || "هلأ")) }
    // إذا تغيّر التاريخ، التكرار الشهري بيمشي على اليوم الجديد
    if (rp && rp === old.rep && (p.showAt || (p.due && !old.showAt))) p.rd = +(p.showAt || p.due).slice(8);
    if (!$("trepl").hidden && rp !== (old.rep || "")) { p.rep = rp; p.rd = +(p.showAt || old.showAt || p.due || old.due || today()).slice(8); log.push("التكرار: " + (REP[rp] || "مرة وحدة")) }
    if (!$("tmachl").hidden && mc !== (old.mach || "")) { p.mach = mc; p.machName = machOf(mc)?.name || ""; log.push("الماكينة: " + (p.machName || "بدون")) }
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
    if (d.th) return openTask(t);
    if (d.edit) return openEdit(t);
    if (d.rev) return askReview(t.id, d.rev === "1");
    if (d.run) return await setRun(t, d.run === "1");
    if (d.del) { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟"; b.style.background = "var(--red)"; b.style.color = "#fff"; return } return await delTask(t.id) }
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
$("dmine").onclick = () => { $("ddlg").classList.remove("on"); showMine() };
$("daylist").onclick = e => { const b = e.target.closest("[data-open]"), t = b && tasks.find(x => x.id === b.dataset.open); if (t) { $("ddlg").classList.remove("on"); openTask(t) } };
$("q").oninput = drawSearch;
$("results").onclick = e => {
  if (e.target.id === "deeper") { subAllDone(); CH.forEach(([k]) => { chLimit[k] = (chLimit[k] || PAGE_BG) + 100; firstLoad[k] = false; subMsgs(k) }); return }
  const b = e.target.closest(".res"); if (!b) return; if (b.dataset.go) return goMsg(b.dataset.go);
  const t = tasks.find(x => x.id === b.dataset.task); if (t) openTask(t);
};

/* ================= الملف الشخصي ================= */
$("me").onclick = () => {
  if (!me) return;
  $("pdname").textContent = me.name; $("pdinfo").textContent = `اليوزر نيم: ${me.username} · الصلاحية: ${RL[me.role]}${owner ? " · صاحب البورتال" : ""}`;
  $("pderr").textContent = ""; $("notif").hidden = !("Notification" in window) || Notification.permission === "granted";
  $("pdlg").classList.add("on");
};
$("pclose").onclick = () => $("pdlg").classList.remove("on");
$("logout").onclick = async () => { $("pdlg").classList.remove("on"); window.caches?.delete(IMGS).catch(() => { }); await signOut(auth) };
$("notif").onclick = async () => { try { const p = await Notification.requestPermission(); $("pderr").textContent = p === "granted" ? "✓ تفعّلت التنبيهات" : "ما انسمح بالتنبيهات من إعدادات المتصفح"; $("notif").hidden = p === "granted" } catch { } };
$("pform").onsubmit = async e => {
  e.preventDefault(); $("pderr").textContent = "";
  try {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, $("oldp").value));
    await updatePassword(auth.currentUser, $("newp").value);
    $("pform").reset(); $("pderr").textContent = "✓ تغيرت كلمة السر";
  } catch (er) { $("pderr").textContent = /wrong|invalid|credential/.test(er.code || "") ? "كلمة السر الحالية غلط." : /weak/.test(er.code || "") ? "كلمة السر الجديدة ضعيفة (6 أحرف عالأقل)." : "ما زبط: " + (er.message || er) }
};

/* ================= الإدارة ================= */
function drawAdmin() {
  if (!me || lvl() < 3) return;
  if (!pdirty) drawAPlant();
  if (!dirty) {
    draft = clone(cfg);
    // الأقسام القديمة اللي كانت حسب المستوى (مشرفين/مدراء) بتتحول لأشخاص محددين
    draft.channels.forEach(c => { if ((c.vis || 1) > 1 && !Array.isArray(c.members)) c.members = Object.values(users).filter(u => u.role >= c.vis && u.role < 3).map(u => u.id); c.vis = 1 });
  }
  const pickable = activeUsers().filter(u => u.role < 3);
  $("adirty").textContent = dirty ? "في تغييرات ما انحفظت" : "";
  const n = draft.channels.length;
  $("achs").innerHTML = draft.channels.map((c, i) => {
    const w = c.words || ["", "", ""]; return `<div class="arow" data-i="${i}">
  <input class="nm" data-f="name" value="${esc(c.name)}" aria-label="اسم القسم" maxlength="40">
  <select data-f="mode" aria-label="مين بيشوفه"><option value="all" ${Array.isArray(c.members) ? "" : "selected"}>👁 الكل</option><option value="people" ${Array.isArray(c.members) ? "selected" : ""}>👥 أشخاص محددين</option></select>
  <button type="button" class="ic" data-x="up" ${i ? "" : "disabled"} aria-label="لفوق">▲</button><button type="button" class="ic" data-x="dn" ${i < n - 1 ? "" : "disabled"} aria-label="لتحت">▼</button>
  <button type="button" class="ic" data-x="del" aria-label="حذف">🗑</button>
  ${Array.isArray(c.members) ? `<div class="pks"><span class="wl">مين بيشوف هالقسم؟ (المدراء بيشوفوا كل الأقسام دايماً)</span>${pickable.map(u => `<label class="pk"><input type="checkbox" data-f="m" data-u="${esc(u.id)}" ${c.members.includes(u.id) ? "checked" : ""}> ${esc(u.name)}</label>`).join("") || `<span class="pk">ما في أشخاص لسا. ضيفهم من تحت.</span>`}</div>` : ""}
  <span class="wl">كلمات الحالات (فاضي = مطلوب / قيد العمل / منجزة):</span>
  ${[0, 1, 2].map(j => `<input class="wd" data-f="w${j}" value="${esc(w[j] || "")}" placeholder="${W0[j]}" aria-label="حالة ${j + 1}" maxlength="20">`).join("")}</div>`
  }).join("");
  const us = Object.values(users).sort((a, b) => (b.active - a.active) || b.role - a.role || a.name.localeCompare(b.name, "ar"));
  $("appl").innerHTML = us.map(u => `<div class="arow ${u.active ? "" : "off"}" data-u="${esc(u.id)}"><span class="nm">${esc(u.name)}${u.id === me.uid ? " (إنت)" : ""} <span class="un">${esc(u.username)}</span></span>
  <select data-f="role" aria-label="الصلاحية" ${u.id === me.uid ? "disabled" : ""}>${[1, 2, 3].map(v => `<option value="${v}" ${u.role == v ? "selected" : ""}>${RL[v]}</option>`).join("")}</select>
  <div class="pks">${u.role >= 3 ? `<span class="pk">⭐ المدير إله كل الصلاحيات</span>` : permBoxes(k => permOf(u, k), u.role)}</div>
  ${u.id === me.uid ? "" : `<button type="button" class="ic" data-x="act" style="padding:0 10px">${u.active ? "⏸ إيقاف" : "▶ تفعيل"}</button><button type="button" class="ic" data-x="pdel" aria-label="حذف">🗑</button>`}</div>`).join("");
}
function touch() { dirty = true; $("adirty").textContent = "في تغييرات ما انحفظت" }
$("achs").oninput = $("achs").onchange = e => {
  const row = e.target.closest("[data-i]"), f = e.target.dataset.f; if (!row || !f) return; const c = draft.channels[+row.dataset.i];
  if (f === "name") c.name = e.target.value;
  else if (f === "mode") { if (e.type !== "change") return; if (e.target.value === "people") c.members = c.members || []; else delete c.members; dirty = true; drawAdmin(); return }
  else if (f === "m") { if (e.type !== "change") return; const id = e.target.dataset.u; c.members = (c.members || []).filter(x => x !== id); if (e.target.checked) c.members.push(id) }
  else { c.words = c.words || ["", "", ""]; c.words[+f[1]] = e.target.value.trim() } touch()
};
$("achs").onclick = e => {
  const b = e.target.closest("button[data-x]"); if (!b) return; const i = +b.closest("[data-i]").dataset.i, a = draft.channels;
  if (b.dataset.x === "up") [a[i - 1], a[i]] = [a[i], a[i - 1]];
  else if (b.dataset.x === "dn") [a[i + 1], a[i]] = [a[i], a[i + 1]];
  else if (b.dataset.x === "del") { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟ اضغط مرة تانية"; return } if (a.length < 2) return; a.splice(i, 1) }
  dirty = true; drawAdmin()
};
$("addch").onclick = () => { draft.channels.push({ id: "c" + uid(), name: "قسم جديد", vis: 1 }); dirty = true; drawAdmin(); const ins = $("achs").querySelectorAll(".nm"); ins[ins.length - 1].select() };
/* الماكنات والورديات */
let pd = null, pdirty = false;
function drawAPlant() {
  if (!me || lvl() < 3) return; if (!pdirty) pd = clone(plantCfg(cfg));
  const so = v => (cfg.channels.some(c => c.id === v) ? "" : `<option value="${esc(v)}" selected>اختار القسم…</option>`) + cfg.channels.map(c => `<option value="${esc(c.id)}" ${c.id === v ? "selected" : ""}>${esc(c.name)}</option>`).join("");
  $("pmd").innerHTML = so(pd.machDept); $("psd").innerHTML = so(pd.shiftDept); $("pdirty").textContent = pdirty ? "في تغييرات ما انحفظت" : "";
  $("amach").innerHTML = pd.machines.map((m, i) => `<div class="arow" data-i="${i}"><input class="nm" data-f="name" value="${esc(m.name)}" aria-label="اسم الماكينة" maxlength="60"><input class="wd" data-f="grp" value="${esc(m.grp || "")}" placeholder="المجموعة (سحب، قص…)" aria-label="المجموعة" maxlength="30"><select data-f="who" aria-label="مسؤول الصيانة"><option value="">👤 بدون مسؤول</option>${activeUsers().filter(u => userSees(u, pd.machDept)).map(u => `<option value="${esc(u.id)}" ${u.id === m.who ? "selected" : ""}>👤 ${esc(u.name)}</option>`).join("")}</select><button type="button" class="ic" data-x="del" aria-label="حذف">🗑</button></div>`).join("") || `<p>ما في ماكنات لسا. ضيف وحدة وحدة، أو الصق القائمة كلها مرة وحدة.</p>`;
  $("preas").value = pd.reasons.join("، ");
  $("ashift").innerHTML = pd.shifts.map((s, i) => `<div class="arow" data-i="${i}"><input class="nm" data-f="name" value="${esc(s.name)}" aria-label="اسم الوردية" maxlength="30"><label class="tm">من <input type="time" data-f="from" value="${esc(s.from)}"></label><label class="tm">لـ <input type="time" data-f="to" value="${esc(s.to)}"></label><button type="button" class="ic" data-x="del" aria-label="حذف">🗑</button></div>`).join("");
}
const ptouch = () => { pdirty = true; $("pdirty").textContent = "في تغييرات ما انحفظت" };
for (const [id, k] of [["amach", "machines"], ["ashift", "shifts"]]) {
  $(id).oninput = $(id).onchange = e => { const r = e.target.closest("[data-i]"), f = e.target.dataset.f; if (r && f) { pd[k][+r.dataset.i][f] = e.target.value; ptouch() } };
  $(id).onclick = e => { const b = e.target.closest("[data-x]"); if (!b) return; if (k === "shifts" && pd.shifts.length < 2) return; if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟"; return } pd[k].splice(+b.closest("[data-i]").dataset.i, 1); ptouch(); drawAPlant() };
}
$("pmd").onchange = e => { pd.machDept = e.target.value; ptouch(); drawAPlant() }; $("psd").onchange = e => { pd.shiftDept = e.target.value; ptouch() };
$("preas").oninput = e => { pd.reasons = e.target.value.split(/[،,\n]/).map(x => x.trim()).filter(Boolean).slice(0, 10); ptouch() };
$("addm").onclick = () => { pd.machines.push({ id: "m" + uid(), name: "", grp: pd.machines.at(-1)?.grp || "", who: "" }); ptouch(); drawAPlant(); $("amach").lastElementChild.querySelector(".nm").focus() };
$("addsh").onclick = () => { pd.shifts.push({ id: "s" + uid(), name: "وردية جديدة", from: "08:00", to: "16:00" }); ptouch(); drawAPlant() };
// لصق قائمة: كل ماكينة بسطر، والسطر اللي بيبلّش بـ # هو اسم مجموعة
$("pasteadd").onclick = () => { let g = ""; const has = new Set(pd.machines.map(m => m.name.trim())); $("pastem").value.split("\n").map(x => x.trim()).filter(Boolean).forEach(l => { if (l[0] === "#") { g = l.slice(1).trim().slice(0, 30); return } const n = l.slice(0, 60); if (!has.has(n)) { has.add(n); pd.machines.push({ id: "m" + uid(), name: n, grp: g, who: "" }) } }); $("pastem").value = ""; $("pastebox").open = false; ptouch(); drawAPlant() };
$("psave").onclick = async () => {
  pd.machines = pd.machines.map(m => ({ ...m, name: m.name.trim(), grp: (m.grp || "").trim() })).filter(m => m.name); pd.shifts = pd.shifts.filter(s => s.from && s.to).map(s => ({ ...s, name: s.name.trim() || "وردية" })); if (!pd.reasons.length) pd.reasons = [...DEF.reasons]; if (!pd.shifts.length) pd.shifts = clone(DEF.shifts);
  const v = clone(pd); pdirty = false; toast("✓ انحفظ", `${v.machines.length} ماكينة، ${v.shifts.length} ورديات`);
  updateDoc(dc("config", "main"), v).catch(er => { pdirty = true; fail("ما انحفظت الماكنات", er) });
};
$("asave").onclick = async () => {
  draft.channels.forEach(c => { c.name = (c.name || "").trim() || "قسم بدون اسم"; if (c.words && !c.words.some(Boolean)) delete c.words });
  try { await updateDoc(dc("config", "main"), { channels: draft.channels, doneRule: draft.doneRule || "all", vis: visMap(draft.channels), acl: aclMap(draft.channels) }); dirty = false; $("adirty").textContent = "✓ انحفظ" }
  catch (er) { fail("ما انحفظت الإعدادات", er) }
};
$("appl").onchange = async e => {
  const row = e.target.closest("[data-u]"); if (!row) return;
  const f = e.target.dataset.f;
  try {
    const w = writeBatch(fs), u = users[row.dataset.u];
    if (f === "role") w.update(dc("members", row.dataset.u), { role: +e.target.value, perms: {} });
    else w.update(dc("members", row.dataset.u), { ["perms." + f]: e.target.checked });
    logOp(w, "member_edit", { title: u?.name || "", to: f === "role" ? RL[+e.target.value] : (PERMS.find(x => x[0] === f)?.[1] || f) + (e.target.checked ? " ✔" : " ✘") });
    await w.commit();
  } catch (er) { fail("ما انحفظت الصلاحية", er) }
};
$("appl").onclick = async e => {
  const b = e.target.closest("button[data-x]"); if (!b) return; const id = b.closest("[data-u]").dataset.u, u = users[id];
  try {
    const w = writeBatch(fs);
    if (b.dataset.x === "act") { w.update(dc("members", id), { active: !u.active }); logOp(w, "member_off", { title: u.name, to: u.active ? "موقوف" : "فعّال" }) }
    else { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟"; return } w.delete(dc("members", id)); logOp(w, "member_del", { title: u.name }) }
    await w.commit();
  } catch (er) { fail("ما زبط", er) }
};
// إضافة شخص: بننشئ حسابه بنسخة تانية من Firebase حتى ما يطلع المدير من حسابه
$("addp").onsubmit = async e => {
  e.preventDefault(); $("perr").textContent = ""; $("pok").innerHTML = "";
  const name = $("pname").value.trim(), u = $("puser").value.trim().toLowerCase(), p = $("ppass").value, role = +$("prole").value;
  const perms = {}; $("pperms").querySelectorAll("input").forEach(i => perms[i.dataset.f] = i.checked);
  if (!validUser(u)) { $("perr").textContent = "اليوزر نيم: 3 أحرف عالأقل، بالإنجليزي، أحرف وأرقام و . _ - بس."; return }
  if (Object.values(users).some(x => x.username === u)) { $("perr").textContent = "هالشخص موجود بهالمعمل."; return }
  const btn = $("addp").querySelector("button"); btn.disabled = true;
  let sec = null;
  try {
    // إذا اليوزر نيم إله حساب بمعمل تاني، منضيفه لهالمعمل بنفس حسابه
    const ex = (await getDocs(query(collection(fs, "users"), where("username", "==", u), limit(1)))).docs[0];
    let newUid, text, fname = facs.find(f => f.id === FID)?.name || APP_NAME;
    const w = writeBatch(fs);
    if (ex) {
      newUid = ex.id;
      text = `أهلاً ${ex.data().name}، انضفت لـ ${fname} بالبورتال. ادخل بنفس حسابك (${u}) وبدّل المعمل من فوق.`;
    } else {
      if (p.length < 6) { $("perr").textContent = "كلمة السر 6 أحرف عالأقل."; return }
      sec = initializeApp(cfgFb, "add-" + uid());
      const sa = getAuth(sec); await setPersistence(sa, inMemoryPersistence);
      if (useEmu) connectAuthEmulator(sa, "http://127.0.0.1:9099", { disableWarnings: true });
      const cred = await createUserWithEmailAndPassword(sa, toEmail(u), p);
      await signOut(sa);
      newUid = cred.user.uid;
      w.set(doc(fs, "users", newUid), { name, username: u, owner: false, createdIn: FID, createdAt: Date.now() });
      text = `أهلاً ${name}، هاد حسابك ببورتال ${fname}:\nالرابط: ${location.origin + location.pathname}\nاليوزر نيم: ${u}\nكلمة السر: ${p}\n(بتقدر تغيّر كلمة السر من اسمك فوق)`;
    }
    w.set(dc("members", newUid), { uid: newUid, name: ex ? ex.data().name : name, username: u, role, perms, active: true, createdAt: Date.now() });
    logOp(w, "member_add", { title: ex ? ex.data().name : name, to: RL[role] });
    await w.commit();
    $("pok").innerHTML = `<div class="msg-ok">✓ انضاف ${esc(name)}. ابعتله هالرسالة على الواتساب:</div><div class="copy" id="pmsg"></div><button class="ghost" type="button" id="pcopy">📋 نسخ الرسالة</button>`;
    $("pmsg").textContent = text;
    $("pcopy").onclick = () => navigator.clipboard?.writeText(text).then(() => $("pcopy").textContent = "✓ انتسخت").catch(() => { });
    $("addp").reset();
  } catch (er) { $("perr").textContent = /email-already/.test(er.code || "") ? "اليوزر نيم مستخدم من قبل." : "ما انضاف: " + (er.message || er) }
  finally { btn.disabled = false; if (sec) deleteApp(sec).catch(() => { }) }
};
const drawNewPerms = () => { const r = +$("prole").value; $("pperms").innerHTML = `<span class="wl">الصلاحيات (بتقدر تغيّرها بعدين):</span>` + permBoxes(k => DEFP(r, k), r) };
$("prole").onchange = drawNewPerms; drawNewPerms();
$("ppass").placeholder = "كلمة السر (مثلاً " + Math.random().toString(36).slice(2, 8) + ")";
