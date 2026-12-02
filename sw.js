/* AGF 2026 12/4 가이드 오프라인 저장.
   화면(index.html)은 저장본을 먼저 보여 주고 뒤에서 새로 받아 둔다.
   사진은 한 번 본 것(또는 「사진 전부 받기」로 받은 것)을 저장해 두고 다시 받지 않는다.
   SHELL 이름을 바꾸면 화면 저장본만 새로 받는다. 사진 파일 내용이 바뀌면 IMG 이름을 바꾼다. */
const SHELL = 'agf-shell-v1', IMG = 'agf-img-v1', FONT = 'agf-font-v1', DATA = 'agf-data-v1';
const KEEP = [SHELL, IMG, FONT, DATA];
const SHELL_FILES = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const BASE = new URL('./', self.location).href;
const BASE_PATH = new URL(BASE).pathname;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL)
    .then(c => c.addAll(SHELL_FILES.map(f => new Request(BASE + f, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('agf-') && !KEEP.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const keepable = res => !!res && (res.ok || res.type === 'opaque');
const later = (e, p) => { try { e.waitUntil(p.catch(() => {})); } catch (err) { /* 응답은 이미 돌려줌 */ } };

async function cacheFirst(e, name){
  const cache = await caches.open(name);
  const hit = await cache.match(e.request, {ignoreVary: true});
  if (hit) return hit;
  const res = await fetch(e.request);
  if (keepable(res)) later(e, cache.put(e.request, res.clone()));
  return res;
}

async function staleWhileRevalidate(e, name){
  const cache = await caches.open(name);
  const hit = await cache.match(e.request, {ignoreVary: true});
  const net = fetch(e.request).then(res => keepable(res) ? cache.put(e.request, res.clone()).then(() => res) : res);
  if (hit) { later(e, net); return hit; }
  return net;
}

/* 최신 소식(updates.json)·커뮤니티 화제(trend.json): 통신이 되면 늘 새로 받고, 안 되면 마지막 저장본.
   「지금 수집」 반영 확인용 ?run=…&t=… 요청도 주소 뒷부분을 떼고 한 칸에만 저장한다 */
async function networkFirst(e, name){
  const cache = await caches.open(name);
  const key = e.request.url.split('?')[0];
  try {
    const res = await fetch(e.request);
    if (res.ok) later(e, cache.put(key, res.clone()));
    return res;
  } catch (err) {
    const hit = await cache.match(key, {ignoreVary: true}) || await cache.match(e.request, {ignoreVary: true, ignoreSearch: true});
    if (hit) return hit;
    throw err;
  }
}

async function shellPage(e){
  const cache = await caches.open(SHELL);
  const key = BASE + 'index.html';
  const hit = await cache.match(key);
  const net = fetch(key, {cache: 'no-cache'}).then(res => res.ok ? cache.put(key, res.clone()).then(() => res) : res);
  if (hit) { later(e, net); return hit; }
  return net.catch(() => new Response('오프라인입니다. 통신이 될 때 한 번 열어 두면 다음부터는 통신 없이도 열립니다.',
    {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.href.startsWith(BASE)) {
    const rel = url.pathname.slice(BASE_PATH.length);
    if (req.mode === 'navigate') {
      if (rel === '' || rel === 'index.html') e.respondWith(shellPage(e));
      return;
    }
    if (rel.startsWith('img/')) { e.respondWith(cacheFirst(e, IMG)); return; }
    if (rel === 'updates.json' || rel === 'trend.json') { e.respondWith(networkFirst(e, DATA)); return; }
    /* index.html을 직접 받는 요청(새 버전 받기)과 build.json은 저장본을 거치지 않는다 */
    if (rel !== 'index.html' && SHELL_FILES.includes(rel)) { e.respondWith(staleWhileRevalidate(e, SHELL)); return; }
    return;
  }
  if (url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(e, FONT)); return; }
  if (url.hostname === 'fonts.googleapis.com') { e.respondWith(staleWhileRevalidate(e, FONT)); return; }
});
