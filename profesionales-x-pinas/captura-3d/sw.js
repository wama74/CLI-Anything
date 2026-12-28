/* Captura 3D · trabajo sin internet.
   Guarda la app en el celular. Con señal usa la versión más reciente; sin señal (o muy débil) abre la copia guardada. */
const V = 'captura3d-v18';
const PACK = 'captura3d-iglesia-v1';   // imágenes de Blender de la iglesia (las guarda la app al abrir el proyecto)
const SHELL = ['./', 'index.html', 'app.js?v=18', 'app.css?v=18', 'iglesia.js?v=18','proyectos.js?v=18', 'diag.js?v=18', 'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest?v=18', 'requisitos-captura.md'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== PACK).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function guardar(req, res){ if(res && res.ok){ const c = res.clone(); caches.open(V).then(ca => ca.put(req, c)); } return res; }

// Red primero, pero si tarda más de 3,5 s o falla, la copia guardada.
function redPrimero(req){
  return new Promise(resolve => {
    let listo = false;
    const desdeCache = () => caches.match(req, {ignoreSearch:true}).then(m => m || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
    const t = setTimeout(() => { desdeCache().then(m => { if(m && !listo){ listo = true; resolve(m); } }); }, 3500);
    fetch(req).then(res => { guardar(req, res); if(!listo){ listo = true; clearTimeout(t); resolve(res); } })
      .catch(() => { desdeCache().then(m => { if(!listo){ listo = true; clearTimeout(t); resolve(m || Response.error()); } }); });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const u = new URL(req.url);
  if(u.pathname.endsWith('subir.php') || u.pathname.endsWith('.apk') || u.pathname.includes('/capturas/')) return;
  if(u.origin === location.origin && u.pathname.includes('/iglesia/') && !u.pathname.endsWith('manifest.json')){
    // Imágenes de Blender: no cambian, primero la copia guardada (así no espera a una señal débil)
    e.respondWith(caches.match(req, {ignoreSearch:true}).then(m => m || fetch(req).then(res => { if(res.ok){ const c = res.clone(); caches.open(PACK).then(ca => ca.put(req, c)); } return res; })));
    return;
  }
  if(u.origin === location.origin){ e.respondWith(redPrimero(req)); return; }
  if(/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){
    e.respondWith(caches.match(req).then(m => m || fetch(req).then(res => { const c = res.clone(); caches.open(V).then(ca => ca.put(req, c)); return res; })));
  }
});
