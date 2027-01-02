// ============================================================
// Bingo 75 — Service worker (app instalável + abre sem internet)
// ============================================================
// Arquivos do site: sempre a versão da rede; a cópia guardada só entra se a
// rede falhar ou demorar. Assim uma atualização publicada aparece na hora.
// Supabase nunca passa por aqui: estado de sorteio em cache seria perigoso.
const CACHE = 'bingo75-v7';
const NETWORK_TIMEOUT = 4000;

const PAGES = ['menu', 'painel', 'projetor', 'check', 'cartelas'].map((p) => `/${p}.html`);
const ASSETS = [
  'styles.css', 'mobile.css', 'supabase-config.js', 'dialog.js', 'sync.js', 'premios.js', 'cartelas.js', 'pdf-export.js',
  'leitor-cartela.js', 'leitor-cartela.bin', 'conferencia.js',
  'painel.js', 'projetor.js', 'tela-ativa.js', 'instalar.js', 'favicon.svg', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png'
].map((f) => '/' + f);

// Bibliotecas externas com versão fixa na URL: a cópia guardada serve direto.
const CDN_HOSTS = ['cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const CDN_FILES = [
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js',
  'https://unpkg.com/lucide@1.98.0/dist/umd/lucide.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'
];

// A Vercel (cleanUrls) serve /menu.html em /menu, e "?v=" ou "?modo=" não mudam
// o arquivo: tudo vira a mesma chave para a cópia ser encontrada sem internet.
function localKey(url) {
  let path = new URL(url).pathname;
  if (path === '/') path = '/index';
  return path.replace(/\.html$/, '');
}

async function saveLocal(key, response) {
  // Resposta que veio de redirecionamento não pode responder a uma navegação
  const clean = new Response(await response.blob(), { status: 200, headers: response.headers });
  await (await caches.open(CACHE)).put(key, clean);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Cada arquivo por si: um CDN fora do ar não pode impedir a instalação
    await Promise.allSettled([
      ...[...PAGES, ...ASSETS].map(async (path) => {
        const res = await fetch(path, { cache: 'reload' });
        if (res.ok) await saveLocal(localKey(new URL(path, self.location.origin)), res);
      }),
      ...CDN_FILES.map((url) => cache.add(url))
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('bingo75-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function networkFirst(event) {
  const key = localKey(event.request.url);
  const network = fetch(event.request).then((res) => {
    if (res.ok) event.waitUntil(saveLocal(key, res.clone()).catch(() => {}));
    return res;
  });
  event.waitUntil(network.catch(() => {}));

  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT));
  const first = await Promise.race([network.catch(() => null), timeout]);
  if (first) return first;
  return (await caches.match(key)) || network;
}

async function cacheFirst(event) {
  const cached = await caches.match(event.request.url);
  if (cached) return cached;
  const res = await fetch(event.request);
  if (res.ok || res.type === 'opaque') {
    const copy = res.clone();
    event.waitUntil(caches.open(CACHE).then((c) => c.put(event.request.url, copy)).catch(() => {}));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin) event.respondWith(networkFirst(event));
  else if (CDN_HOSTS.includes(url.hostname)) event.respondWith(cacheFirst(event));
});
