/* Captura 3D · Revisar el celular
   Revisa todo lo que la captura necesita (navegador, cámara, sensores, GPS, espacio, memoria, imágenes guardadas)
   y le dice al operador qué activar o desactivar. Arma un informe para mandarlo por WhatsApp. */
(() => {
'use strict';
const P = window.PXP;
const $ = s => document.querySelector(s);
const UA = navigator.userAgent;
const ANDROID = /Android/i.test(UA);
const conTiempo = (pr, ms, txt='tiempo') => Promise.race([pr, new Promise((_,rej)=>setTimeout(()=>rej(Object.assign(new Error(txt),{name:'Timeout'})), ms))]);

// Pasos para arreglar cada cosa, según el sistema
const AYUDA = {
  navegadorApp: ANDROID
    ? 'Estás dentro de WhatsApp, Facebook u otra app. Toca los 3 puntos ⋮ arriba a la derecha y elige "Abrir en Chrome".'
    : 'Estás dentro de otra app. Toca el botón de compartir y elige "Abrir en Safari".',
  navegadorViejo: ANDROID ? 'Actualiza Google Chrome desde Play Store y vuelve a abrir el enlace en Chrome.' : 'Actualiza el iPhone (Ajustes › General › Actualización de software) y usa Safari.',
  camaraNegada: ANDROID
    ? 'Toca el candado 🔒 junto a la dirección › Permisos › Cámara › Permitir. Si no aparece: Ajustes del teléfono › Apps › Chrome › Permisos › Cámara › Permitir.'
    : 'Ajustes › Safari › Cámara › Permitir. Luego recarga la página.',
  camaraOcupada: 'Otra app está usando la cámara. Cierra la cámara, WhatsApp, videollamadas o linterna, y toca "Revisar de nuevo". Si sigue, reinicia el celular.',
  camaraNo: 'No se encontró la cámara trasera. Reinicia el celular y vuelve a probar.',
  camaraLenta: 'La cámara tarda demasiado en abrir. Cierra todas las apps abiertas, reinicia el celular y vuelve a probar.',
  sensoresNo: ANDROID
    ? 'El celular no entrega los sensores de movimiento. En Chrome: candado 🔒 › Configuración del sitio › "Sensores de movimiento" › Permitir. La captura igual funciona, pero sin guía de giro: usa el botón "Ya lo tengo de lado".'
    : 'Ajustes › Safari › "Movimiento y orientación" › activar. Luego recarga y toca Permitir.',
  brujulaNo: 'La brújula no da el norte real. Calibra la brújula: abre Google Maps, toca el punto azul y mueve el celular dibujando un 8. Sin esto, guíate por el plano.',
  gpsNegado: ANDROID
    ? 'Activa la Ubicación (baja la barra de arriba › Ubicación). Luego: candado 🔒 › Permisos › Ubicación › Permitir.'
    : 'Ajustes › Privacidad › Localización › Safari › "Al usar la app" y "Ubicación exacta".',
  gpsLento: 'El GPS no encuentra señal. Sal al aire libre, lejos de paredes, y espera un minuto. Activa "Precisión de ubicación de Google" en Ajustes › Ubicación.',
  espacio: ANDROID
    ? 'Falta espacio. Borra videos o fotos que no necesites, o en Ajustes › Almacenamiento libera espacio. Se necesitan al menos 400 MB.'
    : 'Falta espacio. Ajustes › General › Almacenamiento del iPhone. Se necesitan al menos 400 MB.',
  almacen: ANDROID
    ? 'Chrome no deja guardar datos. No uses pestaña de incógnito. En Chrome: ⋮ › Configuración › Configuración de sitios › Cookies › permitir.'
    : 'No uses navegación privada y desactiva Ajustes › Safari › "Bloquear todas las cookies".',
  memoria: 'Celular con poca memoria. Cierra todas las otras apps antes de capturar (botón de apps recientes › "Cerrar todo"). La app ya usa una resolución más liviana.',
  bateria: 'Batería baja. Cárgala o desactiva el "Ahorro de batería", porque frena la cámara y el GPS.',
  paquete: 'Faltan imágenes de Blender en el celular. Conéctate a Wi-Fi, abre el proyecto Iglesia y espera a que diga "funciona sin internet".',
  lento: 'El celular es lento para el % de encaje. La app ya lo calcula con menos frecuencia. Cierra otras apps.',
};

let INF = {}; // último informe
const fila = (id, estado, titulo, detalle, ayuda) => ({id, estado, titulo, detalle, ayuda});

async function revisar(conCamara=true){
  const L = [];
  const add = f => { L.push(f); pintar(L); };
  $('#dgEstado').textContent = 'Revisando…';
  $('#dgLista').innerHTML = '';

  // 0. Qué celular es (modelo y versión de Android, si Chrome lo dice)
  let modelo = '', version = '';
  try{ const h = await navigator.userAgentData?.getHighEntropyValues?.(['model','platformVersion']); modelo = h?.model || ''; version = h?.platformVersion || ''; }catch(_){}
  if(!modelo){ const m = UA.match(/Android ([\d.]+);\s*([^;)]+)/); if(m){ version = version || m[1]; modelo = m[2] === 'K' ? '' : m[2]; } }
  INF.modelo = modelo; INF.version = version;
  const verNum = parseFloat(version) || 0;
  add(fila('cel', ANDROID && verNum && verNum < 9 ? 'aviso' : 'ok', 'Celular',
    ANDROID ? `${modelo || 'Android'}${version ? ' · Android '+version.split('.')[0] : ''} · ${navigator.hardwareConcurrency||'?'} núcleos` : (P.IOS ? 'iPhone' : 'Otro equipo'),
    ANDROID && verNum && verNum < 9 ? 'Android muy antiguo: puede fallar la cámara web. Si es posible, usa un celular con Android 10 o más nuevo.' : ''));

  // 1. Navegador
  const enApp = /; wv\)|FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger/i.test(UA);
  const chrome = UA.match(/Chrome\/(\d+)/), ver = chrome ? +chrome[1] : null;
  if(P.APP) add(fila('nav','ok','Navegador','App Captura 3D para Android (todo incluido).',''));
  else if(enApp) add(fila('nav','mal','Navegador','Abierta dentro de otra app (no en Chrome/Safari).', AYUDA.navegadorApp));
  else if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) add(fila('nav','mal','Navegador','Este navegador no permite usar la cámara desde la web.', AYUDA.navegadorViejo));
  else {
    // Navegador recomendado: Android → Google Chrome; iPhone → Safari
    const nom = /Firefox|FxiOS/i.test(UA) ? 'Firefox' : /SamsungBrowser/i.test(UA) ? 'Samsung Internet' : /OPR|Opera/i.test(UA) ? 'Opera'
      : /EdgA|EdgiOS/i.test(UA) ? 'Edge' : /MiuiBrowser|HuaweiBrowser|HeyTapBrowser|UCBrowser/i.test(UA) ? 'navegador del fabricante'
      : /CriOS/i.test(UA) ? 'Chrome (iPhone)' : chrome ? 'Chrome' : P.IOS ? 'Safari' : 'otro';
    INF.navegador_nombre = nom;
    if(ANDROID && nom !== 'Chrome') add(fila('nav', nom==='Samsung Internet' || nom==='Edge' ? 'aviso' : 'mal', 'Navegador', `Estás usando ${nom}.`,
      `Para esta app usa Google Chrome: es el que mejor maneja la cámara, la brújula y el trabajo sin internet${nom==='Firefox'?' (Firefox no da la brújula real)':''}. Copia el enlace y ábrelo en Chrome. Si no lo tienes, instálalo desde Play Store.`));
    else if(P.IOS && nom !== 'Safari') add(fila('nav','aviso','Navegador',`Estás usando ${nom}.`, 'En iPhone funciona mejor en Safari: copia el enlace y ábrelo en Safari.'));
    else if(ANDROID && ver && ver < 100) add(fila('nav','aviso','Navegador',`Chrome ${ver} es antiguo.`, AYUDA.navegadorViejo));
    else add(fila('nav','ok','Navegador', ANDROID ? `Google Chrome ${ver||''}` : nom, ''));
  }

  // 2. Almacenamiento para fotos (IndexedDB) y espacio libre
  let dbOk = !!P.db();
  if(!dbOk){ try{ await conTiempo(P.listo, 4000); dbOk = !!P.db(); }catch(_){} }
  add(dbOk ? fila('db','ok','Guardar fotos','El celular puede guardar las fotos.','') : fila('db','mal','Guardar fotos','El navegador no deja guardar fotos en el celular.', AYUDA.almacen));
  try{
    const e = await navigator.storage?.estimate?.();
    if(e && e.quota){
      const libreMB = Math.round((e.quota - (e.usage||0))/1048576);
      add(libreMB < 400 ? fila('esp','mal','Espacio libre',`Solo ${libreMB} MB disponibles para la app.`, AYUDA.espacio)
                        : fila('esp','ok','Espacio libre',`${libreMB >= 1024 ? (libreMB/1024).toFixed(1)+' GB' : libreMB+' MB'} disponibles.`, ''));
    }
    const persist = await navigator.storage?.persist?.().catch(()=>false);
    INF.persistente = !!persist;
  }catch(_){}

  // 3. Memoria y batería
  const mem = navigator.deviceMemory;
  if(mem) add(mem < 2 ? fila('mem','aviso','Memoria',`${mem} GB de RAM: poca.`, AYUDA.memoria) : fila('mem','ok','Memoria',`${mem} GB de RAM o más.`,''));
  try{
    const b = await navigator.getBattery?.();
    if(b) add(!b.charging && b.level < 0.2 ? fila('bat','aviso','Batería',`${Math.round(b.level*100)} %.`, AYUDA.bateria) : fila('bat','ok','Batería',`${Math.round(b.level*100)} %${b.charging?' (cargando)':''}.`,''));
  }catch(_){}

  // 4. Imágenes de Blender guardadas
  try{
    const c = await caches.open('captura3d-iglesia-v1'), n = (await c.keys()).length;
    if(P.APP) add(fila('pack','ok','Imágenes de Blender','Incluidas en la app: funciona sin internet.',''));
    else add(n >= 181 ? fila('pack','ok','Imágenes de Blender','Guardadas: funciona sin internet.','') : fila('pack', navigator.onLine?'aviso':'mal','Imágenes de Blender',`${n} de 181 guardadas.`, AYUDA.paquete));
  }catch(_){ add(fila('pack','aviso','Imágenes de Blender','No se pudo revisar.', AYUDA.paquete)); }

  // 5. Sensores de movimiento y brújula
  const sens = await probarSensores();
  if(!sens.algo) add(fila('sens','aviso','Sensores de movimiento','No llegan datos de inclinación ni giro.', AYUDA.sensoresNo));
  else add(fila('sens','ok','Sensores de movimiento','Inclinación y giro funcionan.',''));
  if(sens.algo) add(sens.absoluta ? fila('bru','ok','Brújula','Da el norte real.','') : fila('bru','aviso','Brújula','No da el norte real.', AYUDA.brujulaNo));

  // 6. Cámara
  if(conCamara) add(await probarCamara());

  // 7. GPS
  add(await probarGps());

  // 8. Velocidad
  const ms = medirVelocidad();
  INF.encaje_ms = ms;
  add(ms > 60 ? fila('vel','aviso','Velocidad',`El cálculo de encaje tarda ${ms} ms.`, AYUDA.lento) : fila('vel','ok','Velocidad',`Encaje en ${ms} ms.`,''));

  const malos = L.filter(f=>f.estado==='mal').length, avisos = L.filter(f=>f.estado==='aviso').length;
  $('#dgEstado').textContent = malos ? `Hay ${malos} cosa${malos>1?'s':''} que arreglar antes de capturar.` : avisos ? 'Se puede capturar. Revisa los avisos en amarillo.' : 'Todo listo para capturar.';
  $('#dgEstado').className = 'dgestado ' + (malos ? 'mal' : avisos ? 'aviso' : 'ok');
  INF = {...INF, fecha:new Date().toISOString(), sistema: ANDROID?'Android':(P.IOS?'iPhone':'otro'), navegador:UA, pantalla:`${screen.width}x${screen.height} @${devicePixelRatio}`,
    resultados: L.map(f=>`${f.estado==='ok'?'✅':f.estado==='aviso'?'⚠️':'❌'} ${f.titulo}: ${f.detalle}`), etapa_cierre: localStorage.getItem('pxp-etapa'), errores: (window.__pxpErrores||[]).slice(-5)};
  localStorage.setItem('pxp-diag', JSON.stringify({t:Date.now(), malos, avisos}));
  return {malos, avisos};
}

function probarSensores(){
  return new Promise(async res => {
    try{ if(typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); }catch(_){}
    let algo=false, absoluta=false;
    const f = e => { if(e.beta!=null) algo = true; if(e.absolute || e.webkitCompassHeading!=null || e.type==='deviceorientationabsolute') absoluta = absoluta || e.alpha!=null || e.webkitCompassHeading!=null; };
    addEventListener('deviceorientation', f); addEventListener('deviceorientationabsolute', f);
    setTimeout(() => { removeEventListener('deviceorientation', f); removeEventListener('deviceorientationabsolute', f); INF.sensores={algo,absoluta}; res({algo, absoluta}); }, 2000);
  });
}

async function probarCamara(){
  let st = null;
  try{
    st = await conTiempo(navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1440}}}), 12000, 'camara');
    const tr = st.getVideoTracks()[0], s = tr.getSettings?.() || {}, cap = tr.getCapabilities?.() || {};
    INF.camara = {w:s.width, h:s.height, zoom:cap.zoom||null, etiqueta:tr.label};
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st;
    await conTiempo(v.play().catch(()=>{}), 5000, 'video');
    await new Promise(r => setTimeout(r, 600));
    const ok = v.videoWidth > 0;
    st.getTracks().forEach(t=>t.stop());
    if(!ok) return fila('cam','mal','Cámara','La cámara abre pero no entrega imagen.', AYUDA.camaraLenta);
    const z = cap.zoom && cap.zoom.min <= 0.5 ? ' · lente 0.5x disponible' : '';
    return fila('cam','ok','Cámara',`Funciona (${s.width||v.videoWidth}×${s.height||v.videoHeight})${z}.`,'');
  }catch(e){
    st?.getTracks().forEach(t=>t.stop());
    INF.camara_error = e.name + ': ' + e.message;
    if(e.name==='NotAllowedError' || e.name==='SecurityError') return fila('cam','mal','Cámara','Permiso de cámara negado.', AYUDA.camaraNegada);
    if(e.name==='NotReadableError' || e.name==='AbortError') return fila('cam','mal','Cámara','La cámara está ocupada por otra app.', AYUDA.camaraOcupada);
    if(e.name==='NotSupportedError') return fila('cam','mal','Cámara','El navegador no deja usar la cámara.', AYUDA.camaraNegada + ' ' + AYUDA.navegadorViejo);
    if(e.name==='NotFoundError' || e.name==='OverconstrainedError') return fila('cam','mal','Cámara','No se encontró la cámara trasera.', AYUDA.camaraNo);
    if(e.name==='Timeout') return fila('cam','mal','Cámara','La cámara no respondió en 12 segundos.', AYUDA.camaraLenta + ' Si apareció un aviso de permiso, toca Permitir.');
    return fila('cam','mal','Cámara',`Error: ${e.name}.`, AYUDA.camaraLenta);
  }
}

function probarGps(){
  return new Promise(res => {
    if(!navigator.geolocation){ res(fila('gps','mal','GPS','El navegador no tiene GPS.', AYUDA.navegadorViejo)); return; }
    navigator.geolocation.getCurrentPosition(
      p => { INF.gps_precision = Math.round(p.coords.accuracy); res(p.coords.accuracy > 30 ? fila('gps','aviso','GPS',`Funciona, pero con ±${Math.round(p.coords.accuracy)} m.`, AYUDA.gpsLento) : fila('gps','ok','GPS',`Funciona (±${Math.round(p.coords.accuracy)} m).`,'')); },
      e => { INF.gps_error = e.code; res(e.code===1 ? fila('gps','mal','GPS','Permiso de ubicación negado o ubicación apagada.', AYUDA.gpsNegado) : fila('gps','aviso','GPS','No encontró señal todavía.', AYUDA.gpsLento)); },
      {enableHighAccuracy:true, timeout:15000, maximumAge:30000});
  });
}

function medirVelocidad(){
  const W=240, H=180, g = new Float32Array(W*H).map(()=>Math.random()*255), m = new Float32Array(W*H);
  const t0 = performance.now();
  for(let y=1;y<H-1;y++) for(let x=1;x<W-1;x++){ const i=y*W+x; const gx=g[i-W+1]+2*g[i+1]+g[i+W+1]-g[i-W-1]-2*g[i-1]-g[i+W-1]; const gy=g[i+W-1]+2*g[i+W]+g[i+W+1]-g[i-W-1]-2*g[i-W]-g[i-W+1]; m[i]=Math.hypot(gx,gy); }
  return Math.max(1, Math.round((performance.now()-t0)*2.5));   // el encaje completo hace ~2,5 veces este trabajo
}

function pintar(L){
  $('#dgLista').innerHTML = L.map(f => `<li class="dg ${f.estado}"><span class="dgi">${f.estado==='ok'?'✓':f.estado==='aviso'?'!':'✕'}</span><div><b>${P.esc(f.titulo)}</b> <span>${P.esc(f.detalle)}</span>${f.ayuda?`<p class="dgfix">${P.esc(f.ayuda)}</p>`:''}</div></li>`).join('');
}

function informeTexto(){
  return ['Captura 3D · informe del celular', INF.modelo ? `Modelo: ${INF.modelo} · Android ${INF.version}` : '', ...(INF.resultados||[]), '', `Sistema: ${INF.sistema}`, `Pantalla: ${INF.pantalla}`,
    INF.camara ? `Cámara: ${INF.camara.w}x${INF.camara.h} ${INF.camara.etiqueta||''}` : '', INF.camara_error ? `Error cámara: ${INF.camara_error}` : '',
    INF.etapa_cierre && INF.etapa_cierre!=='inicio' ? `Última etapa antes de cerrarse: ${INF.etapa_cierre}` : '',
    ...(INF.errores||[]).map(e=>`Error: ${e}`), `Navegador: ${INF.navegador}`, `Fecha: ${INF.fecha}`].filter(Boolean).join('\n');
}
async function compartir(){
  const t = informeTexto();
  try{ if(navigator.share){ await navigator.share({title:'Informe Captura 3D', text:t}); return; } }catch(_){}
  try{ await navigator.clipboard.writeText(t); P.toast('Informe copiado. Pégalo en WhatsApp.'); }
  catch(_){ location.href = 'https://wa.me/?text=' + encodeURIComponent(t); }
}

// Errores que antes dejaban la app "congelada": se guardan y se muestran
window.__pxpErrores = [];
const anotar = m => { window.__pxpErrores.push(String(m).slice(0,160)); const p = $('#igPill'); if(p && !$('#igcam').hidden) p.textContent = 'Error: ' + String(m).slice(0,80) + ' · toca ✕ y "Revisar el celular"'; };
addEventListener('error', e => anotar(e.message || 'error'));
addEventListener('unhandledrejection', e => anotar(e.reason?.message || e.reason || 'error'));

// Pantalla
let volverA = 'iglesia';
P.alIr.igdiag = () => revisar(true);
$('#dgOtra').addEventListener('click', () => revisar(true));
$('#dgSeguir').addEventListener('click', () => P.go(volverA));
$('#dgInforme').addEventListener('click', compartir);
window.PXP.diag = {
  revisar, informeTexto, AYUDA,
  abrir(desde='iglesia'){ volverA = desde; P.go('igdiag'); },
  // ¿hay que revisar antes de la primera captura? (nunca revisado, o la última vez hubo fallas)
  pendiente(){ const d = JSON.parse(localStorage.getItem('pxp-diag')||'null'); return !d || d.malos > 0; },
};
})();
