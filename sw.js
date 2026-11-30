/* 꼬마 탐험대: 앱처럼 설치해서 인터넷 없이도 열리게 하는 일꾼 (올리기용 site 에만 들어간다)
   · 첫 화면(index.html)은 인터넷이 되면 새것을 받고, 안 되면 기기에 둔 것을 연다.
   · 그림과 음원은 주소 끝에 내용 지문이 붙어 있어서, 한 번 받으면 기기에 둔 것을 쓴다. */
const C = 'kkoma-v1';
const SHELL = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const isAsset = u => /\/(img|audio|voice)\/[^/]+$/.test(u.pathname) || /\/icon-\d+\.png$/.test(u.pathname) || /manifest\.webmanifest$/.test(u.pathname);
const timeout = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });

async function page(req) {                                  // 첫 화면: 새것 먼저, 안 되면 둔 것
  const c = await caches.open(C);
  /* 주소로 새로 받는다 (화면 이동 요청은 그대로 다시 쓸 수 없다) */
  try { const rs = await timeout(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), 6000); if (rs && rs.ok) { c.put('./', rs.clone()); } return rs; }
  catch (e) { const hit = await c.match('./'); if (hit) return hit; throw e; }
}
async function whole(url) {                                 // 그림 · 음원: 둔 것 먼저, 없으면 받아서 둔다
  const c = await caches.open(C); let rs = await c.match(url);
  if (rs) return rs;
  rs = await fetch(url);
  if (rs && rs.status === 200) c.put(url, rs.clone());
  return rs;
}
async function asset(req) {
  const range = req.headers.get('range'), rs = await whole(req.url);
  if (!range || !rs || rs.status !== 200) return rs;
  const m = /bytes=(\d+)-(\d*)/.exec(range); if (!m) return rs;   // 음원은 일부분만 달라고 하기도 한다
  const buf = await rs.arrayBuffer(), from = Number(m[1]), to = m[2] ? Math.min(Number(m[2]), buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(from, to + 1), { status: 206, statusText: 'Partial Content', headers: { 'Content-Type': rs.headers.get('Content-Type') || 'application/octet-stream', 'Content-Range': 'bytes ' + from + '-' + to + '/' + buf.byteLength, 'Content-Length': String(to - from + 1), 'Accept-Ranges': 'bytes' } });
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url); if (u.origin !== location.origin) return;      // 기기 연결(다른 주소)은 건드리지 않는다
  if (req.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname)) { e.respondWith(page(req)); return; }
  if (isAsset(u)) e.respondWith(asset(req).catch(() => fetch(req)));
});
/* 화면이 지금 쓰는 그림 · 음원 목록을 알려 주면, 목록에 없는 옛 파일을 지운다 */
self.addEventListener('message', e => {
  const d = e.data || {}; if (d.type !== 'keep' || !Array.isArray(d.urls)) return;
  const want = {}; d.urls.forEach(x => { want[new URL(x, location.href).href] = 1; });
  e.waitUntil(caches.open(C).then(c => c.keys().then(ks => Promise.all(ks.map(k => { const u = new URL(k.url); return /\/(img|audio|voice)\//.test(u.pathname) && !want[k.url] ? c.delete(k) : null; })))));
});
