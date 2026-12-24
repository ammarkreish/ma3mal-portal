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
  ], doneRule: "all"
};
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
let openReady = {}, extra = {}, extraSubs = {}, thrMsgs = [], thrSub = null, backTo = "", editId = "", revTask = null, logOn = false, started = false, cfgReady = false;

const words = d => { const w = cfg.channels.find(x => x.id === d)?.words; return Array.isArray(w) && w.length === 3 && w.every(x => x && x.trim()) ? w : W0 };
const fl = d => { const w = words(d); return { todo: "📌 " + w[0], doing: "⏳ " + w[1], done: "✅ " + w[2], go: "⏳ بلّشت", fin: "✅ " + w[2] } };
const lvl = () => me?.role || 0;
// صلاحيات كل شخص (بيعدّلها المدير من شاشة الإدارة)
const PERMS = [["task", "📌 ينشئ مهام"], ["done", "✅ يعلّم تم"], ["del", "🗑 يحذف مهام"], ["pin", "📍 يثبّت رسائل"], ["files", "📎 يبعت صور"]];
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
// نقاش المهمة: إذا طلعت من رسالة فالردود على الرسالة، وإلا الردود على المهمة نفسها (t_ + رقمها)
const keyOf = t => t.msg || "t_" + t.id;
const taskOf = k => k.startsWith("t_") ? tasks.find(t => t.id === k.slice(2)) : tasks.find(t => t.msg === k);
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
  msgsBy = {}; tasksBy = {}; msgs = []; tasks = []; users = {}; openReady = {}; firstLoad = {}; chLimit = {}; logOn = false; started = false; cfgReady = false; cfg = clone(DEF); CH = [];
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
    if (s.exists()) { const d = s.data(); if (Array.isArray(d.channels) && d.channels.length) cfg = { channels: d.channels, doneRule: d.doneRule || "all" } }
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
function rebuildTasks() { tasks = Object.values(tasksBy).flatMap(x => [...x.open, ...x.done.filter(d => !x.open.some(o => o.id === d.id))]); drawTasks(); drawMsgs(); if ($("search").classList.contains("on")) drawSearch() }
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
const ACT = { status: "غيّر حالة", done: "✅ علّم تم", reopen: "↩️ رجّع مهمة", del_task: "🗑 حذف مهمة", restore: "♻️ استرجع مهمة", del_msg: "🗑 حذف رسالة", new_task: "📌 مهمة جديدة", edit_task: "✏️ عدّل مهمة", review: "✋ بلّغ إنه خلّص", unreview: "↩️ قال لسا ما خلصت", member_add: "👤 ضاف شخص", member_edit: "⚙️ عدّل صلاحيات", member_off: "⏸ وقّف/فعّل شخص", member_del: "🗑 شال شخص" };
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
  const mention = (m.text || "").includes("@" + me.name), title = (mention ? "📣 " : m.parent ? "↩️ " : "") + m.who + " · " + chName(m.ch), body = m.text || "📷 صورة";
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
  if (me) { $("taskbtn").hidden = !perm("task"); $("addt").hidden = !perm("task"); $("clip").hidden = !perm("files") }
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
  syncChannelSubs();
}

/* ================= الرسائل ================= */
function mentions(text) { return activeUsers().filter(u => text.includes("@" + u.name)) }
function rich(text) {
  let h = esc(text);
  activeUsers().map(u => u.name).sort((a, b) => b.length - a.length).forEach(p => { const e = "@" + esc(p); h = h.split(e).join(`<span class="at">${e}</span>`) });
  return h;
}
function fmt(t) { if (!t) return ""; const d = new Date(t); return d.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit" }) + (d.toDateString() === new Date().toDateString() ? "" : " · " + d.toLocaleDateString("ar", { day: "numeric", month: "short" })) }
function fileHtml(m) {
  if (!m.fileId) return "";
  const src = fileCache[m.fileId];
  if (src === undefined) loadFile(m.fileId);
  return src ? `<a href="#" data-a="img" data-f="${esc(m.fileId)}"><img src="${esc(src)}" alt="صورة" loading="lazy"></a>` : `<img class="loading" alt="جاري تحميل الصورة">`;
}
// الصورة بتنحفظ على الجهاز بعد أول تحميل، فما بتنسحب من السيرفر مرة تانية
const IMGS = "ma3mal-img", imgUrl = id => "./img/" + FID + "/" + id;
async function loadFile(id) {
  fileCache[id] = null;
  try {
    const c = await window.caches?.open(IMGS).catch(() => null), hit = await c?.match(imgUrl(id));
    let d = hit ? await hit.text() : "";
    if (!d) { const s = await getDoc(dc("files", id)); count(s); d = s.data()?.data; if (typeof d === "string" && d.startsWith("data:image/")) c?.put(imgUrl(id), new Response(d)).catch(() => { }) }
    fileCache[id] = typeof d === "string" && d.startsWith("data:image/") ? d : ""; drawMsgs();
  } catch { fileCache[id] = "" }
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
  const w = words(ch);
  $("txt").placeholder = ch === "purchasing" ? "شو لازم نشتري؟" : w !== W0 ? `اكتب رسالة، أو ${w[0]}…` : "اكتب رسالة…";
}
function drawPins() {
  const p = msgs.filter(m => m.ch === ch && m.pinned && !m.deleted).sort((a, b) => b.at - a.at);
  $("pinbtn").textContent = "📍 المثبّتة" + (p.length ? ` (${p.length})` : "");
  $("pins").innerHTML = p.length ? p.map(m => `<div data-go="${esc(m.id)}"><b>${esc(m.who)}:</b> ${esc((m.text || "📷 صورة").slice(0, 140))}</div>`).join("") : `<div>ما في رسائل مثبّتة بهاي القناة. اضغط "📍 تثبيت" تحت أي رسالة مهمة (تعليمات، أرقام موردين…).</div>`;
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
  const n = inThread ? 0 : msgs.filter(m => m.parent === keyOf(t) && !m.deleted).length, id = esc(t.id);
  return `<div class="card p${t.prio} ${rv ? "rv" : ""}"><b>${rich(t.title)}</b><div class="meta">${later ? `<span>🗓 بتظهر ${esc(t.showAt)}</span>` : ""}<span>${esc(chName(t.dept))}</span>${t.who ? `<span>👤 ${esc(t.who)}</span>` : s !== "done" ? `<span>👤 بدون مسؤول</span>` : ""}<span>${PR[t.prio] || ""}</span>${t.due ? `<span class="${t.due < td && s !== "done" ? "late" : ""}">⏰ ${esc(t.due)}</span>` : ""}</div>
 <div class="meta">${t.by ? `<span>✍️ ${esc(t.by)}</span>` : ""}${t.startBy && s !== "todo" ? `<span>⏳ بلّش ${esc(t.startBy)} ${fmt(t.startAt)}</span>` : ""}${rv ? `<span class="rvt">✋ ${esc(t.reviewBy)} قال خلصت ${fmt(t.reviewAt)}، بانتظار التأكيد</span>` : ""}${t.doneBy && s === "done" ? `<span>✅ أنهاها ${esc(t.doneBy)} ${fmt(t.doneAt)}</span>` : ""}${t.editBy ? `<span>✏️ عدّلها ${esc(t.editBy)} ${fmt(t.editAt)}</span>` : ""}</div>
 <div class="acts">${moves.map(x => `<button class="go" data-id="${id}" data-s="${x[0]}">← ${esc(t.msg ? words(t.dept)[SI[x[0]]] : x[1])}</button>`).join("")}${s === "doing" && !canDone() && !rv ? `<button class="go" data-id="${id}" data-rev="1">✋ خلصت، تأكدوا</button>` : ""}${rv && canDone() ? `<button data-id="${id}" data-rev="0">↩️ لسا ما خلصت</button>` : ""}${inThread ? "" : `<button data-id="${id}" data-th="1">💬 ${n ? "الردود (" + n + ")" : "رد"}</button>`}${canEdit(t) ? `<button data-id="${id}" data-edit="1">✏️ تعديل</button>` : ""}${canDel && !inThread ? `<button data-id="${id}" data-del="1">حذف</button>` : ""}${s === "done" ? `<span class="lock">🔒 مقفولة</span>` : ""}</div></div>`;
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
  return { kind: m.ch === "purchasing" ? "buy" : "req", msg: m.id, title: m.text || "📷 صورة", dept: m.ch, prio: m.ch === "machines" ? 3 : 2, who: w?.name || "", whoUid: w?.id || "", due: "", status: "todo", by: m.who, byUid: me.uid, at: Date.now() };
}
async function setStatus(id, s) {
  const t = tasks.find(x => x.id === id) || {}, p = { status: s };
  if (s === "done") { p.doneBy = me.name; p.doneUid = me.uid; p.doneAt = Date.now() } else { p.doneBy = ""; p.doneUid = ""; p.doneAt = 0 }
  if (s === "doing") { p.startBy = me.name; p.startUid = me.uid; p.startAt = Date.now() }
  const b = writeBatch(fs); b.update(dc("tasks", id), p);
  logOp(b, s === "done" ? "done" : "status", { title: t.title || "", ch: t.dept || "", task: id, to: t.msg ? words(t.dept)[SI[s]] : ST.find(x => x[0] === s)[1] });
  await b.commit();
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

/* ================= البحث ================= */
function drawSearch() {
  const q = $("q").value.trim().toLowerCase();
  if (!q) { $("results").innerHTML = `<div class="empty">اكتب كلمة لتبحث بكل القنوات والمهام.</div>`; return }
  const hl = s => { const t = esc(s), qq = esc(q), i = t.toLowerCase().indexOf(qq); return i < 0 ? t : t.slice(0, i) + "<mark>" + t.slice(i, i + qq.length) + "</mark>" + t.slice(i + qq.length) };
  const ms = msgs.filter(m => !m.deleted && ((m.text || "") + " " + m.who).toLowerCase().includes(q)).sort((a, b) => b.at - a.at).slice(0, 60);
  const ts = tasks.filter(t => (t.title + " " + t.who).toLowerCase().includes(q)).slice(0, 30);
  $("results").innerHTML = (ts.length ? `<h3>المهام (${ts.length})</h3>` + ts.map(t => `<button class="res" data-task="${esc(t.id)}"><b>${hl(t.title)}</b><small>${esc(chName(t.dept))} · ${esc(ST.find(x => x[0] === t.status)[1])}${t.who ? " · " + esc(t.who) : ""}</small></button>`).join("") : "") +
    (ms.length ? `<h3>الرسائل (${ms.length})</h3>` + ms.map(m => `<button class="res" data-go="${esc(m.id)}"><b>${esc(m.who)}</b> ${hl(m.text || "📷 صورة")}<small># ${esc(chName(m.ch))} · ${fmt(m.at)}${m.parent ? " · رد" : ""}</small></button>`).join("") : "") || `<div class="empty">ما لقيت شي بالرسائل المحمّلة.</div>`;
  $("results").innerHTML += `<button class="small" id="deeper" type="button">🔎 دوّر بالرسائل الأقدم كمان</button>`;
}

/* ================= التنقل ================= */
function show(v) {
  if (v !== "chats") backTo = "";
  if (v === "tasks") subAllDone(); if (v === "admin") subLog();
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
      logOp(w, "del_msg", { title: m.text || "📷 صورة", ch: m.ch, msg: m.id, author: m.who });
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
// نفس شريط الصورة بالمحادثة ("") وبالردود ("t")
const pend = { "": null, t: null };
function clearFile(w = "") { pend[w] = null; $(w + "file").value = ""; $(w + "fileprev").style.display = "none"; $(w + "fileprev").innerHTML = "" }
for (const w of ["", "t"]) {
  $(w + "clip").onclick = () => $(w + "file").click();
  $(w + "file").onchange = () => {
    const f = $(w + "file").files[0]; pend[w] = f || null;
    if (!f) return clearFile(w);
    const box = $(w + "fileprev"), u = URL.createObjectURL(f);
    box.style.display = "flex";
    box.innerHTML = `<img src="${u}" alt=""><span>📷 اكتب تعليق (اختياري) ${w ? "واضغط رد" : "واضغط محادثة أو مهمة"}</span><button type="button" class="small" aria-label="إلغاء الصورة">✕</button>`;
    box.querySelector("button").onclick = () => clearFile(w);
    // بعد الكاميرا على الموبايل الصفحة أحياناً بتنزاح، فمنرجّعها لمكانها
    scrollTo(0, 0); const l = $(w ? "tmsgs" : "msgs"); l.scrollTop = l.scrollHeight;
  };
}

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
function put(b, m, data) {
  const id = uid(); if (data) { m.fileId = "f" + id; fileCache[m.fileId] = data; b.set(dc("files", m.fileId), { data, uid: me.uid, at: Date.now() }) }
  b.set(dc("messages", id), m); return id;
}
const newMsg = (c, text) => ({ ch: c, uid: me.uid, who: me.name, text, at: Date.now() });
async function prep(form, w, what) {
  const f = pend[w]; if (!f) return "";
  const btns = form.querySelectorAll("button"); btns.forEach(b => b.disabled = true);
  $(w + "fileprev").textContent = "⏳ جاري تجهيز الصورة…";
  try { const d = await compress(f); clearFile(w); return d }
  catch (er) { fail(what, er); $(w + "fileprev").textContent = "ما انرفعت الصورة: " + (er.message || er); pend[w] = null; return null }
  finally { btns.forEach(b => b.disabled = false) }
}
$("sendf").onsubmit = async e => {
  e.preventDefault(); const isTask = e.submitter?.value === "task", c = ch;
  const t = $("txt").value.trim(); if ((!t && !pend[""]) || !c) return;
  const data = await prep($("sendf"), "", "ما انبعتت الصورة"); if (data === null) return;
  $("txt").value = ""; $("sug").style.display = "none";
  const b = writeBatch(fs), m = newMsg(c, t), id = put(b, m, data);
  if (isTask) { const k = req({ id, ...m }); addTask("b" + id, k, b); hintEdit("b" + id, k) }
  drawMsgs.last = null;
  b.commit().catch(er => { fail("ما انبعتت الرسالة", er); if (!$("txt").value) $("txt").value = t });
};
$("tsend").onsubmit = async e => {
  e.preventDefault(); const t = $("ttxt").value.trim(), key = openT, c = ch; if ((!t && !pend.t) || !key) return;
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
function taskDlg(t) {
  editId = t?.id || ""; $("tform").reset(); $("tderr").textContent = "";
  $("tdh").textContent = t ? "✏️ تعديل المهمة" : "مهمة جديدة"; $("tsave").textContent = t ? "حفظ التعديل" : "حفظ المهمة";
  $("tdept").innerHTML = CH.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("tdept").value = t ? t.dept : $("fdept").value || ch; $("tdept").disabled = !!t;
  fillWho($("tdept").value, t?.whoUid); $("tshow").min = today();
  $("tshowl").hidden = $("tquick").hidden = !!t && t.status !== "todo";
  if (t) { $("ttitle").value = t.title; $("tprio").value = String(t.prio || 1); $("tdue").value = t.due || ""; $("tshow").value = t.showAt || ""; $("tshow").min = "" }
  $("tdlg").classList.add("on"); $("ttitle").focus();
}
const openEdit = t => taskDlg(t);
$("tdept").onchange = () => fillWho($("tdept").value, $("twho").value);
$("addt").onclick = () => taskDlg();
$("tquick").onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; const d = new Date(); d.setDate(d.getDate() + +b.dataset.d); $("tshow").value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") };
$("schedl").onclick = $("cols").onclick = e => taskAct(e);
// كل 10 دقايق منعيد الرسم حتى تطلع المهام المجدولة بيومها
setInterval(() => { if (me) { drawTasks(); if (started) { checkMine(); dayPop() } } }, 600000);
$("tcancel").onclick = () => $("tdlg").classList.remove("on");
$("tform").onsubmit = async e => {
  e.preventDefault(); const wu = $("twho").value, title = $("ttitle").value.trim(); if (!title) return;
  const show2 = $("tshow").value > today() ? $("tshow").value : "";
  const old = editId && tasks.find(x => x.id === editId);
  if (editId && (!old || !canEdit(old))) { $("tderr").textContent = "هالمهمة خلصت أو انحذفت، ما عاد فيك تعدّلها."; return }
  $("tdlg").classList.remove("on");
  try {
    if (!old) return await addTask(uid(), { title, dept: $("tdept").value, prio: +$("tprio").value, who: nameOf(wu), whoUid: wu, due: $("tdue").value, showAt: show2, status: "todo", by: me.name, byUid: me.uid, at: Date.now() });
    // منحفظ بس اللي تغيّر، وبينكتب بالسجل
    const p = {}, log = [], prio = +$("tprio").value, due = $("tdue").value, flat = s => String(s || "").replace(/\s+/g, " ").trim();
    if (flat(title) !== flat(old.title)) { p.title = title; log.push("النص") }
    if (prio !== old.prio) { p.prio = prio; log.push("الأولوية: " + PR[prio]) }
    if (wu !== (old.whoUid || "")) { p.who = nameOf(wu); p.whoUid = wu; log.push("المسؤول: " + (nameOf(wu) || "بدون")) }
    if (due !== (old.due || "")) { p.due = due; log.push("الموعد: " + (due || "بدون")) }
    if (old.status === "todo" && show2 !== (old.showAt > today() ? old.showAt : "")) { p.showAt = show2; log.push("بتظهر: " + (show2 || "هلأ")) }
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
    if (d.del) { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟"; b.style.background = "var(--red)"; b.style.color = "#fff"; return } return await delTask(t.id) }
    if (d.s) await setStatus(t.id, d.s);
  } catch (er) { fail("ما انحفظ التعديل", er) }
}
// "خلصت، تأكدوا": العامل بيبلّغ (مع صورة إذا بده)، والمشرف بيأكد أو بيرجّعها
function askReview(id, on) {
  const t = tasks.find(x => x.id === id); if (!t || t.status !== "doing") return;
  revTask = { id, on }; $("rform").reset(); $("rprev").innerHTML = "";
  $("rh").textContent = on ? "✋ خلصت؟" : "↩️ لسا ما خلصت"; $("rt").textContent = t.title;
  $("rnl").textContent = on ? "ملاحظة (اختياري)" : "شو الناقص؟ (اختياري)"; $("rclip").hidden = !perm("files");
  $("rsave").textContent = on ? "ابعت للتأكيد" : "رجّعها"; $("rsave").disabled = false; $("rdlg").classList.add("on");
}
$("rclip").onclick = () => $("rfile").click();
$("rfile").onchange = () => { const f = $("rfile").files[0]; $("rprev").innerHTML = f ? `<img src="${URL.createObjectURL(f)}" alt=""> 📷 الصورة جاهزة` : "" };
$("rcancel").onclick = () => $("rdlg").classList.remove("on");
$("rform").onsubmit = async e => {
  e.preventDefault(); const t = tasks.find(x => x.id === revTask?.id), on = revTask?.on; if (!t || t.status !== "doing") return $("rdlg").classList.remove("on");
  const f = $("rfile").files[0], note = $("rnote").value.trim(); $("rsave").disabled = true;
  try {
    const data = f ? await compress(f) : "", b = writeBatch(fs), key = keyOf(t);
    b.update(dc("tasks", t.id), on ? { reviewBy: me.name, reviewUid: me.uid, reviewAt: Date.now() } : { reviewBy: "", reviewUid: "", reviewAt: 0 });
    put(b, { ...newMsg(t.dept, (on ? "✋ خلصت، تأكدوا" : "↩️ لسا ما خلصت") + (note ? ": " + note : "")), parent: key, ...ttlOf(key) }, data);
    logOp(b, on ? "review" : "unreview", { title: t.title, ch: t.dept, task: t.id });
    $("rdlg").classList.remove("on"); b.commit().catch(er => fail("ما انحفظ", er));
  } catch (er) { $("rprev").textContent = "ما زبطت الصورة: " + (er.message || er); $("rsave").disabled = false }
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
$("asave").onclick = async () => {
  draft.channels.forEach(c => { c.name = (c.name || "").trim() || "قسم بدون اسم"; if (c.words && !c.words.some(Boolean)) delete c.words });
  try { await setDoc(dc("config", "main"), { channels: draft.channels, doneRule: draft.doneRule || "all", vis: visMap(draft.channels), acl: aclMap(draft.channels) }); dirty = false; $("adirty").textContent = "✓ انحفظ" }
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
