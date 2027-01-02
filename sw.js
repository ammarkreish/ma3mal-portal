// خدمة التطبيق: بتفتح النسخة المحفوظة على الجهاز فوراً، وبعدها بتشوف من وراها إذا في نسخة أحدث.
// النسخة الجديدة بتنحفظ كلها مع بعض: إذا انقطع النت بالنص، أو انرفع ملف وانتسى ملف، بتضل النسخة القديمة شغّالة.
const PRE = "ma3mal-app-", IMGS = "ma3mal-img", DONE = "./__ok";
const FILES = ["./", "app.css", "app.js", "lib.js", "firebase-config.js", "manifest.webmanifest", "icons/icon-192.png", "icons/favicon.png", "art.webp"];
// الصور مش شرط: إذا انتسى ملفها، التطبيق بيشتغل وبتنزل لما تنرفع
const OPT = ["art.webp"];
// رقم النسخة مكتوب بهالملفات التلاتة، ولازم يكون نفسه
const VERS = { "./": /data-v="(\d+)"/, "app.css": /^\/\* v(\d+) \*\//, "app.js": /const VER = "(\d+)"/ };
const abs = f => new URL(f, registration.scope).href;
const NAME = u => { const p = new URL(u); p.search = p.hash = ""; const h = p.href.replace(/index\.html$/, ""); return FILES.find(f => abs(f) === h) };
// ومكتبة Firebase إلها رقمها لحالها، ولازم يكون الرقم اللي بدو ياه app.js
const LIB = [/^\/\* lib (\d+) \*\//, /const LIB = "(\d+)"/];
let cur = "", busy = null;
const pages = new Map();   // كل صفحة مفتوحة بتضل على ملفات النسخة اللي فتحت فيها

async function current() {
  if (cur && await caches.has(cur)) return cur;
  for (const k of (await caches.keys()).filter(k => k.startsWith(PRE)).sort().reverse()) if (await (await caches.open(k)).match(DONE)) return cur = k;
  return cur = "";
}
const tell = async m => { for (const c of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) c.postMessage(m) };
const same = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true };

// بيرجّع: same = ما في جديد، new = نزلت نسخة جديدة، mix = الملفات عالسيرفر مش من نفس النسخة
async function update() {
  const name = await current(), old = name ? await caches.open(name) : null;
  const got = await Promise.all(FILES.map(async f => {
    const had = await old?.match(abs(f)), tag = had?.headers.get("etag");
    const r = await fetch(abs(f), { cache: "no-store", headers: tag ? { "If-None-Match": tag } : {} });
    if (r.status === 304 && had) return { f, body: await had.arrayBuffer(), h: had.headers };
    if (!r.ok) { if (OPT.includes(f)) return null; throw new Error(f + " " + r.status) }
    const body = await r.arrayBuffer(), h = {}; for (const k of ["content-type", "etag"]) if (r.headers.get(k)) h[k] = r.headers.get(k);
    return { f, body, h, diff: !had || !same(body, await had.arrayBuffer()), tag: true };
  })).then(l => l.filter(Boolean));
  const save = async (c, l) => { for (const x of l) await c.put(abs(x.f), new Response(x.body, { headers: x.h })) };
  if (!got.some(x => x.diff)) { await save(old, got.filter(x => x.tag)); return "same" }
  const num = (f, re) => new TextDecoder().decode(got.find(x => x.f === f).body).match(re)?.[1];
  const v = Object.entries(VERS).map(([f, re]) => num(f, re));
  if (!v[0] || v.some(x => x !== v[0]) || num("lib.js", LIB[0]) !== num("app.js", LIB[1])) return "mix";
  const next = PRE + Math.max(Date.now(), name ? +name.slice(PRE.length) + 1 : 0), c = await caches.open(next);
  await save(c, got); await c.put(DONE, new Response("1")); cur = next;
  // منترك النسخة اللي قبلها للصفحات المفتوحة هلأ، ومنمسح الأقدم. ما منقرّب على كاش تطبيقات تانية بنفس العنوان
  for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== next && k !== name) await caches.delete(k);
  return name ? "new" : "first";
}
const refresh = () => busy ||= update().finally(() => { busy = null });
const check = () => refresh().then(t => tell({ t }), () => tell({ t: "net" }));

self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(refresh().then(async t => { if (!await current()) throw new Error("نسخة ناقصة: " + t) })) });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("message", e => { if (e.data === "check") e.waitUntil(check()) });

async function serve(e, f, nav) {
  const name = !nav && pages.get(e.clientId) || await current();
  if (nav && name) { pages.set(e.resultingClientId, name); if (pages.size > 30) pages.delete(pages.keys().next().value) }
  const hit = name && await (await caches.open(name)).match(abs(f));
  return hit || fetch(e.request);
}
self.addEventListener("fetch", e => {
  const r = e.request, nav = r.mode === "navigate"; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  const f = NAME(r.url); if (!f || (nav && f !== "./")) return;
  e.respondWith(serve(e, f, nav));
  if (nav) e.waitUntil(new Promise(ok => setTimeout(ok, 1500)).then(check));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow("./")));
});
