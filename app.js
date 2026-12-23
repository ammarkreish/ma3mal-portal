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
let ch = "", openT = null, pending = null, seen = {}, actx = null, firstLoad = {};
let draft = null, dirty = false, confirmLeave = false;
let unsubs = [], chanSubs = {}, settingUp = false, chLimit = {};
const PAGE = 60; // عدد الرسائل اللي بتنحمّل لكل قسم (لتوفير القراءات من قاعدة البيانات)
const fileCache = {};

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
function stopAll() { logs = []; unsubs.forEach(f => f()); unsubs = []; Object.values(chanSubs).forEach(f => f()); chanSubs = {}; msgsBy = {}; tasksBy = {}; msgs = []; tasks = []; users = {} }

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
    applyCfg();
  }, e => fail("خطأ بتحميل الإعدادات", e)));
  unsubs.push(onSnapshot(col("members"), s => {
    users = {}; s.docs.forEach(d => users[d.id] = { id: d.id, ...d.data() });
    drawTasks(); drawMsgs(); if (!dirty) drawAdmin();
  }, e => fail("خطأ بتحميل الأشخاص", e)));
  updateDoc(dc("members", me.uid), { lastSeen: Date.now() }).catch(() => { });
  if (lvl() >= 3) unsubs.push(onSnapshot(query(col("log"), orderBy("at", "desc"), limit(150)), s => { logs = s.docs.map(d => ({ id: d.id, ...d.data() })); drawLog() }, e => fail("خطأ بتحميل السجل", e)));
}

// اشتراك لكل قسم ظاهر: رسائله ومهامه
function syncChannelSubs() {
  const want = new Set(CH.map(c => c[0]));
  for (const k of Object.keys(chanSubs)) if (!want.has(k)) { chanSubs[k](); delete chanSubs[k]; delete msgsBy[k]; delete tasksBy[k] }
  for (const k of want) if (!chanSubs[k]) {
    chLimit[k] = chLimit[k] || PAGE;
    const a = onSnapshot(query(col("messages"), where("ch", "==", k), orderBy("at", "desc"), limit(chLimit[k])), s => {
      const before = new Set((msgsBy[k] || []).map(m => m.id));
      msgsBy[k] = s.docs.map(d => ({ id: d.id, ...d.data() }));
      if (firstLoad[k]) { const fresh = msgsBy[k].filter(m => !before.has(m.id) && m.uid !== me.uid); if (fresh.length) notify(fresh[0]) }
      firstLoad[k] = true;
      rebuild();
    }, e => fail("خطأ بتحميل رسائل " + chName(k), e));
    // المهام المفتوحة كلها + آخر 30 مهمة منجزة
    let open = [], done = [];
    const b = onSnapshot(query(col("tasks"), where("dept", "==", k), where("status", "in", ["todo", "doing"])), s => {
      open = s.docs.map(d => ({ id: d.id, ...d.data() })); tasksBy[k] = [...open, ...done]; rebuildTasks();
    }, e => fail("خطأ بتحميل مهام " + chName(k), e));
    const c = onSnapshot(query(col("tasks"), where("dept", "==", k), where("status", "==", "done"), orderBy("doneAt", "desc"), limit(30)), s => {
      done = s.docs.map(d => ({ id: d.id, ...d.data() })); tasksBy[k] = [...open, ...done]; rebuildTasks();
    }, e => fail("خطأ بتحميل المهام المنجزة " + chName(k), e));
    chanSubs[k] = () => { a(); b(); c() };
  }
  rebuild(); rebuildTasks();
}
function rebuild() { msgs = Object.values(msgsBy).flat(); drawMsgs(); if ($("search").classList.contains("on")) drawSearch() }
function rebuildTasks() { tasks = Object.values(tasksBy).flat(); drawTasks(); drawMsgs() }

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
const ACT = { status: "غيّر حالة", done: "✅ علّم تم", reopen: "↩️ رجّع مهمة", del_task: "🗑 حذف مهمة", restore: "♻️ استرجع مهمة", del_msg: "🗑 حذف رسالة", new_task: "📌 مهمة جديدة", member_add: "👤 ضاف شخص", member_edit: "⚙️ عدّل صلاحيات", member_off: "⏸ وقّف/فعّل شخص", member_del: "🗑 شال شخص" };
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
function notify(m) {
  beep();
  const mention = m.text?.includes("@" + me.name);
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    const title = (mention ? "📣 " : "") + m.who + " · " + chName(m.ch), body = m.text || "📷 صورة";
    navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification(title, { body, icon: "icons/icon-192.png", tag: m.ch }) : new Notification(title, { body })).catch(() => { });
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { markSeen(); drawCh() } });

/* ================= الإعدادات والأقسام ================= */
function visMap(chs) { const v = {}; chs.forEach(c => v[c.id] = c.vis || 1); return v }
function applyCfg() {
  if (me) { $("taskbtn").hidden = !perm("task"); $("addt").hidden = !perm("task"); $("clip").hidden = !perm("files") }
  if (!me) return;
  CH = cfg.channels.filter(canSeeCh).map(c => [c.id, c.name]);
  if (!CH.some(c => c[0] === ch)) { ch = CH[0]?.[0] || ""; closeThread() }
  const fv = $("fdept").value;
  $("fdept").innerHTML = `<option value="">كل الأقسام</option>` + CH.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  $("fdept").value = CH.some(c => c[0] === fv) ? fv : "";
  $("tdept").innerHTML = CH.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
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
async function loadFile(id) {
  fileCache[id] = null;
  try { const s = await getDoc(dc("files", id)); const d = s.data()?.data; fileCache[id] = typeof d === "string" && d.startsWith("data:image/") ? d : ""; drawMsgs() }
  catch { fileCache[id] = "" }
}
function badge(m) {
  const t = tasks.find(x => x.msg === m.id);
  if (!t) return perm("task") ? `<button data-a="mk">📌 حوّلها لمهمة</button>` : "";
  const B = fl(t.dept); let nx = t.status === "todo" ? "doing" : t.status === "doing" ? "done" : ""; if (nx === "done" && !canDone()) nx = "";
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
  return `<div class="m ${mine ? "mine" : ""} ${men ? "men" : ""}" data-id="${esc(m.id)}"><span class="w">${esc(m.who)}</span><span class="t">${fmt(m.at)}</span>${m.pinned ? '<span class="pin">📍</span>' : ""}
 ${m.text ? `<p>${rich(m.text)}</p>` : ""}${fileHtml(m)}
 <div class="acts2">${RX.filter(e => rx[e]?.length).map(e => `<button class="rx ${rx[e].includes(me.uid) ? "me" : ""}" data-a="rx" data-e="${e}" title="${esc(rx[e].map(nameOf).join("، "))}">${e} ${rx[e].length}</button>`).join("")}
 <button data-a="pick" aria-label="تفاعل">😊+</button>
 ${inThread ? "" : `<button data-a="th">↩️ رد</button>${perm("pin") ? `<button data-a="pin">${m.pinned ? "📍 فك التثبيت" : "📍 تثبيت"}</button>` : ""}${badge(m)}`}
 ${canDel ? `<button data-a="del" aria-label="حذف">🗑</button>` : ""}</div>${repsHtml}</div>`;
}
function unread(k) { return msgs.filter(m => m.ch === k && !m.deleted && !m.parent && m.uid !== me.uid && (m.at || 0) > (seen[k] || 0)).length }
function markSeen() { if (!me || document.hidden || !$("chats").classList.contains("on") || !ch) return; seen[ch] = Date.now(); ls.set("seen_" + FID + "_" + me.uid, seen) }
function drawCh() {
  if (!me) return;
  let tot = 0;
  $("chlist").innerHTML = CH.map(([k, v]) => { const n = k === ch && $("chats").classList.contains("on") ? 0 : unread(k); tot += n; return `<button data-c="${esc(k)}" aria-current="${k === ch}" class="${n ? "unread" : ""}"><span># ${esc(v)}</span>${n ? `<span class="dot">${n}</span>` : ""}</button>` }).join("");
  $("chname").textContent = ch ? "# " + chName(ch) : "ما في أقسام";
  $("unr").innerHTML = tot ? `<span class="dot">${tot}</span>` : "";
  document.title = (tot ? `(${tot}) ` : "") + "تنظيم العمل · " + APP_NAME;
  const myOpen = tasks.filter(t => t.whoUid === me.uid && t.status !== "done" && !isLater(t)).length;
  $("mine").innerHTML = myOpen ? `<span class="dot">${myOpen}</span>` : "";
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
  const list = msgs.filter(m => m.ch === ch && !m.parent).sort((a, b) => (a.at || 0) - (b.at || 0));
  const more = (msgsBy[ch]?.length || 0) >= (chLimit[ch] || PAGE) ? `<button class="small" id="older" type="button" style="align-self:center">⬆ تحميل رسائل أقدم</button>` : "";
  box.innerHTML = list.length ? more + list.map(m => msgHtml(m)).join("") : `<div class="empty">${firstLoad[ch] ? "ما في رسائل بهاي القناة لسا. ابدأ المحادثة." : "جاري التحميل…"}</div>`;
  if (near || drawMsgs.last !== ch) { box.scrollTop = box.scrollHeight; drawMsgs.last = ch }
  markSeen(); drawThread();
}
function drawThread() {
  if (!openT) return;
  const p = msgs.find(m => m.id === openT); if (!p) { closeThread(); return }
  $("tparent").innerHTML = `<b>${esc(p.who)}:</b> ${p.text ? rich(p.text) : ""}${fileHtml(p)}`;
  const r = msgs.filter(m => m.parent === openT).sort((a, b) => a.at - b.at);
  const box = $("tmsgs"); box.innerHTML = r.length ? r.map(m => msgHtml(m, true)).join("") : `<div class="empty">ما في ردود لسا.</div>`;
  box.scrollTop = box.scrollHeight;
}
function closeThread() { openT = null; $("thread").classList.remove("on") }
function openThread(id) { openT = id; $("thread").classList.add("on"); drawThread(); $("ttxt").focus() }

/* ================= المهام ================= */
function drawTasks() {
  if (!me) return;
  const fd = $("fdept").value, fw = $("fwho").value;
  const td = today();
  const all = tasks.filter(t => seeDept(t.dept) && (!fd || t.dept === fd) && (!fw || (fw === "me" ? t.whoUid === me.uid : t.whoUid === fw)));
  // المهام المجدولة بتضل مخفية لحد تاريخها، وبعدين بتطلع لحالها بـ "مطلوب"
  const sched = all.filter(t => isLater(t)).sort((a, b) => a.showAt.localeCompare(b.showAt));
  const list = all.filter(t => !isLater(t));
  $("sched").hidden = !sched.length;
  $("schedn").textContent = sched.length;
  $("schedl").innerHTML = sched.map(t => {
    const canDel = perm("del") || t.byUid === me.uid;
    return `<div class="card p${t.prio}"><b>${rich(t.title)}</b><div class="meta"><span>🗓 بتظهر ${esc(t.showAt)}</span><span>${esc(chName(t.dept))}</span>${t.who ? `<span>👤 ${esc(t.who)}</span>` : ""}${t.by ? `<span>✍️ ${esc(t.by)}</span>` : ""}</div>${canDel ? `<div class="acts"><button data-id="${esc(t.id)}" data-del="1">حذف</button></div>` : ""}</div>`
  }).join("");
  $("cols").innerHTML = ST.map(([s, l]) => {
    const c = list.filter(t => t.status === s).sort((a, b) => s === "done" ? (b.doneAt || 0) - (a.doneAt || 0) : b.prio - a.prio || (a.due || "9").localeCompare(b.due || "9")).slice(0, s === "done" ? 50 : 500);
    return `<div class="col ${s}"><h3>${l}<span>${c.length}</span></h3>${c.map(t => {
      // المهمة بتمشي لقدام بس: مطلوب ← قيد العمل ← منجزة. المنجزة مقفولة
      const moves = s === "todo" ? [ST[1]] : s === "doing" && canDone() ? [ST[2]] : [];
      const canDel = s === "done" ? owner : perm("del") || (!t.msg && t.byUid === me.uid);
      return `<div class="card p${t.prio}"><b>${rich(t.title)}</b><div class="meta"><span>${esc(chName(t.dept))}</span>${t.who ? `<span>👤 ${esc(t.who)}</span>` : ""}<span>${PR[t.prio] || ""}</span>${t.due ? `<span class="${t.due < td && s !== "done" ? "late" : ""}">⏰ ${esc(t.due)}</span>` : ""}</div><div class="meta">${t.by ? `<span>✍️ ${esc(t.by)}</span>` : ""}${t.startBy && s !== "todo" ? `<span>⏳ بلّش ${esc(t.startBy)} ${fmt(t.startAt)}</span>` : ""}${t.doneBy && s === "done" ? `<span>✅ أنهاها ${esc(t.doneBy)} ${fmt(t.doneAt)}</span>` : ""}</div><div class="acts">${moves.map(x => `<button data-id="${esc(t.id)}" data-s="${x[0]}">← ${esc(t.msg ? words(t.dept)[SI[x[0]]] : x[1])}</button>`).join("")}${t.msg ? `<button data-go="${esc(t.msg)}">💬 الرسالة</button>` : ""}${canDel ? `<button data-id="${esc(t.id)}" data-del="1">حذف</button>` : ""}${s === "done" ? `<span class="lock">🔒 مقفولة</span>` : ""}</div></div>`
    }).join("") || `<div class="empty">لا شيء</div>`}</div>`
  }).join("");
  const us = activeUsers(), cur = fw;
  $("fwho").innerHTML = `<option value="">كل الأشخاص</option><option value="me">مهامي أنا</option>` + us.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("");
  $("fwho").value = [...$("fwho").options].some(o => o.value === cur) ? cur : "";
  $("twho").innerHTML = `<option value="">بدون</option>` + us.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("");
  drawCh();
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
  $("results").innerHTML = (ts.length ? `<h3>المهام (${ts.length})</h3>` + ts.map(t => `<button class="res" data-task="1"><b>${hl(t.title)}</b><small>${esc(chName(t.dept))} · ${esc(ST.find(x => x[0] === t.status)[1])}${t.who ? " · " + esc(t.who) : ""}</small></button>`).join("") : "") +
    (ms.length ? `<h3>الرسائل (${ms.length})</h3>` + ms.map(m => `<button class="res" data-go="${esc(m.id)}"><b>${esc(m.who)}</b> ${hl(m.text || "📷 صورة")}<small># ${esc(chName(m.ch))} · ${fmt(m.at)}${m.parent ? " · رد" : ""}</small></button>`).join("") : "") || `<div class="empty">ما لقيت شي.</div>`;
}

/* ================= التنقل ================= */
function show(v) {
  document.querySelectorAll("nav.tabs button").forEach(x => x.setAttribute("aria-selected", x.dataset.v === v));
  document.querySelectorAll(".view").forEach(x => x.classList.toggle("on", x.id === v));
  if (v === "chats") drawMsgs(); if (v === "search") { drawSearch(); $("q").focus() } if (v === "admin" && !dirty) drawAdmin();
}
function goMsg(id) {
  const m = msgs.find(x => x.id === id); if (!m) return;
  ch = m.ch; ls.set("ch_" + FID + "_" + me.uid, ch); show("chats");
  if (m.parent) { openThread(m.parent); return }
  const el = document.querySelector(`#msgs .m[data-id="${CSS.escape(id)}"]`);
  if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1800) }
}
document.querySelectorAll("nav.tabs button").forEach(b => b.onclick = () => show(b.dataset.v));
$("chlist").onclick = e => { const b = e.target.closest("button"); if (!b) return; ch = b.dataset.c; ls.set("ch_" + FID + "_" + me.uid, ch); closeThread(); $("pins").classList.remove("on"); drawMsgs() };
$("pinbtn").onclick = () => $("pins").classList.toggle("on");
$("pins").onclick = e => { const d = e.target.closest("[data-go]"); if (d) goMsg(d.dataset.go) };
$("tclose").onclick = closeThread;

/* ================= أفعال الرسائل ================= */
async function msgAct(e) {
  const b = e.target.closest("[data-a]"); if (!b) return;
  const el = b.closest(".m"), m = msgs.find(x => x.id === el?.dataset.id) || msgs.find(x => x.id === openT); if (!m) return;
  const a = b.dataset.a; e.preventDefault();
  try {
    if (a === "img") return openLb(fileCache[b.dataset.f]);
    if (a === "pick") { const p = document.createElement("span"); p.className = "picker"; p.innerHTML = RX.map(x => `<button data-a="rx" data-e="${x}">${x}</button>`).join(""); b.replaceWith(p); return }
    if (a === "rx") { const rx = clone(m.react || {}), l = rx[b.dataset.e] || [], i = l.indexOf(me.uid); i < 0 ? l.push(me.uid) : l.splice(i, 1); rx[b.dataset.e] = l; await updateDoc(dc("messages", m.id), { react: rx }); return }
    if (a === "th") return openThread(m.id);
    if (a === "pin") return await updateDoc(dc("messages", m.id), { pinned: !m.pinned });
    if (a === "mk") return await addTask("b" + m.id, req(m));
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
  if (e.target.id === "older") { chLimit[ch] = (chLimit[ch] || PAGE) + PAGE; firstLoad[ch] = false; chanSubs[ch]?.(); delete chanSubs[ch]; drawMsgs.last = null; syncChannelSubs(); return }
  msgAct(e);
}; $("tmsgs").onclick = msgAct; $("tparent").onclick = msgAct;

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
$("clip").onclick = () => $("file").click();
function clearFile() { pending = null; $("file").value = ""; $("fileprev").style.display = "none"; $("fileprev").innerHTML = "" }
$("file").onchange = () => {
  const f = $("file").files[0]; pending = f || null;
  if (!f) return clearFile();
  const u = URL.createObjectURL(f);
  $("fileprev").style.display = "flex";
  $("fileprev").innerHTML = `<img src="${u}" alt=""><span>📷 اكتب تعليق (اختياري) واضغط محادثة أو مهمة</span><button type="button" class="small" id="fcan" aria-label="إلغاء الصورة">✕</button>`;
  $("fcan").onclick = clearFile;
  // بعد الكاميرا على الموبايل الصفحة أحياناً بتنزاح، فمنرجّعها لمكانها
  scrollTo(0, 0); const box = $("msgs"); box.scrollTop = box.scrollHeight;
};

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
$("sendf").onsubmit = async e => {
  e.preventDefault(); const isTask = e.submitter?.value === "task";
  const t = $("txt").value.trim(); if ((!t && !pending) || !ch) return;
  const id = uid(), msg = { ch, uid: me.uid, who: me.name, text: t, at: Date.now() };
  const btns = $("sendf").querySelectorAll("button"); btns.forEach(b => b.disabled = true);
  try {
    if (pending) {
      $("fileprev").textContent = "⏳ جاري تجهيز الصورة…";
      const data = await compress(pending), fid = "f" + id;
      await setDoc(dc("files", fid), { data, uid: me.uid, at: Date.now() });
      fileCache[fid] = data; msg.fileId = fid;
      clearFile();
    }
    $("txt").value = ""; $("sug").style.display = "none";
    const b = writeBatch(fs);
    b.set(dc("messages", id), msg);
    if (isTask) await addTask("b" + id, req({ id, ...msg }), b);
    await b.commit();
  } catch (er) { fail("ما انبعتت الرسالة", er); if (pending) $("fileprev").textContent = "ما انرفعت الصورة: " + (er.message || er) }
  finally { btns.forEach(b => b.disabled = false) }
};
$("tsend").onsubmit = async e => { e.preventDefault(); const t = $("ttxt").value.trim(); if (!t || !openT) return; $("ttxt").value = ""; try { await setDoc(dc("messages", uid()), { ch, uid: me.uid, who: me.name, text: t, at: Date.now(), parent: openT }) } catch (er) { fail("ما انبعت الرد", er) } };

/* ================= المهام: أحداث ================= */
$("fdept").onchange = $("fwho").onchange = drawTasks;
$("addt").onclick = () => { $("tdept").value = $("fdept").value || ch; $("tshow").min = today(); $("tdlg").classList.add("on"); $("ttitle").focus() };
$("tquick").onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; const d = new Date(); d.setDate(d.getDate() + +b.dataset.d); $("tshow").value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") };
$("schedl").onclick = e => $("cols").onclick(e);
// كل 10 دقايق منعيد الرسم حتى تطلع المهام المجدولة بيومها
setInterval(() => { if (me) drawTasks() }, 600000);
$("tcancel").onclick = () => $("tdlg").classList.remove("on");
$("tform").onsubmit = async e => {
  e.preventDefault(); const wu = $("twho").value;
  const t = { title: $("ttitle").value.trim(), dept: $("tdept").value, prio: +$("tprio").value, who: nameOf(wu), whoUid: wu, due: $("tdue").value, showAt: $("tshow").value > today() ? $("tshow").value : "", status: "todo", by: me.name, byUid: me.uid, at: Date.now() };
  $("tform").reset(); $("tdlg").classList.remove("on");
  try { await addTask(uid(), t) } catch (er) { fail("ما انحفظت المهمة", er) }
};
$("cols").onclick = async e => {
  const g = e.target.closest("button[data-go]"); if (g) return goMsg(g.dataset.go);
  const b = e.target.closest("button[data-id]"); if (!b) return;
  try {
    if (b.dataset.del) { if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "متأكد؟"; b.style.background = "var(--red)"; b.style.color = "#fff"; return } await delTask(b.dataset.id) }
    else await setStatus(b.dataset.id, b.dataset.s);
  } catch (er) { fail("ما انحفظ التعديل", er) }
};
$("q").oninput = drawSearch;
$("results").onclick = e => { const b = e.target.closest(".res"); if (!b) return; if (b.dataset.go) goMsg(b.dataset.go); else show("tasks") };

/* ================= الملف الشخصي ================= */
$("me").onclick = () => {
  if (!me) return;
  $("pdname").textContent = me.name; $("pdinfo").textContent = `اليوزر نيم: ${me.username} · الصلاحية: ${RL[me.role]}${owner ? " · صاحب البورتال" : ""}`;
  $("pderr").textContent = ""; $("notif").hidden = !("Notification" in window) || Notification.permission === "granted";
  $("pdlg").classList.add("on");
};
$("pclose").onclick = () => $("pdlg").classList.remove("on");
$("logout").onclick = async () => { $("pdlg").classList.remove("on"); await signOut(auth) };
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
