/* Captura 3D · Proyecto Iglesia (Profesionales X Piñas)
   60 tomas guiadas del paquete de Blender (iglesia/manifest.json): el operador se para en el punto,
   encaja la imagen de Blender con la iglesia real y la foto se toma sola. Exporta capturas_iglesia_retorno.zip
   según iglesia/CONTRATO_RETORNO_BLENDER.md y sube las fotos a subir.php (carpeta capturas/iglesia/).
   Todo funciona sin internet. */
(() => {
'use strict';
const P = window.PXP;
const $ = s => document.querySelector(s);
const BASE = 'iglesia/';
const CACHE_PACK = 'captura3d-iglesia-v1';
const TAGS = ['retablo','altar','vitral','puerta','columna','piso','techo','cupula','banca','fachada','torre','otro'];
const MW = 240, MH = 180;                         // tamaño de las máscaras de encaje

let M = null, SH = [], porId = {};                // manifiesto y tomas
let tomas = {};                                   // shot_id -> [{id, score, ...}] guardadas
let extrasN = 0;
let actual = 0;                                   // índice de la toma que se muestra
const saltadas = new Set(JSON.parse(localStorage.getItem('pxp-ig-saltadas')||'[]'));
let cal = JSON.parse(localStorage.getItem('pxp-ig-cal')||'null');   // {lat,lng,acc,norte,t}

const store = mode => P.db().transaction('iglesia', mode).objectStore('iglesia');
const r1 = x => Math.round(x*10)/10;
const n360 = x => ((x%360)+360)%360;
const clamp = (x,a,b) => Math.max(a, Math.min(b, x));
const plataforma = () => P.IOS ? 'iOS' : (/Android/i.test(navigator.userAgent) ? 'Android' : 'Otro');

// ---------- Carga del paquete ----------
async function cargar(){
  if(M) return M;
  const r = await fetch(BASE+'manifest.json'); M = await r.json();
  SH = M.shots; SH.forEach(s => porId[s.id] = s);
  return M;
}
async function guardarPaqueteOffline(){
  const el = $('#igPack');
  if(!('caches' in window)) return;
  try{
    const c = await caches.open(CACHE_PACK);
    const urls = [BASE+'manifest.json'];
    SH.forEach(s => urls.push(BASE+s.assets.reference_render, BASE+s.assets.transparent_edge_overlay, BASE+s.assets.alignment_edge_mask_240x180));
    let hechos = 0, faltan = [];
    for(const u of urls){ if(await c.match(u)) hechos++; else faltan.push(u); }
    if(!faltan.length){ el.textContent = 'Imágenes de Blender guardadas: funciona sin internet.'; return; }
    if(!navigator.onLine){ el.textContent = `Faltan ${faltan.length} imágenes de Blender. Abre la app una vez con Wi-Fi.`; return; }
    for(const u of faltan){
      try{ const res = await fetch(u, {cache:'no-cache'}); if(res.ok) await c.put(u, res); hechos++; }catch(_){}
      if(hechos % 6 === 0 || hechos === urls.length) el.textContent = `Guardando imágenes para usar sin internet: ${Math.round(hechos/urls.length*100)}%`;
    }
    el.textContent = hechos >= urls.length ? 'Imágenes de Blender guardadas: funciona sin internet.' : 'Algunas imágenes no se guardaron. Abre la app otra vez con Wi-Fi.';
  }catch(_){ el.textContent = ''; }
}

// ---------- Estado de las tomas ----------
async function leerTomas(){
  tomas = {}; extrasN = 0;
  const todas = await P.req(store('readonly').getAll());
  for(const r of todas){
    if(r.tipo==='extra'){ extrasN++; continue; }
    (tomas[r.shot_id] ||= []).push({id:r.id, score:r.metrics.total_score_pct});
  }
}
const hecha = id => (tomas[id]||[]).length > 0;
function siguientePendiente(desde=0){
  for(let k=0;k<SH.length;k++){ const i=(desde+k)%SH.length, s=SH[i]; if(!hecha(s.id) && !saltadas.has(s.id)) return i; }
  for(let k=0;k<SH.length;k++){ const i=(desde+k)%SH.length; if(!hecha(SH[i].id)) return i; }   // quedan solo las saltadas
  return -1;
}

// ---------- Pantalla principal de la iglesia ----------
async function abrir(){
  localStorage.setItem('pxp-proyecto','iglesia');
  try{ await P.listo; }catch(_){ $('#igSigTit').textContent = 'El celular no deja guardar fotos'; $('#igSigTxt').textContent = 'Toca "Revisar el celular" para ver cómo arreglarlo.'; return; }
  try{ await cargar(); }catch(_){ $('#igSigTit').textContent = 'Faltan las imágenes de Blender'; $('#igSigTxt').textContent = 'Conéctate a internet una vez y vuelve a abrir el proyecto Iglesia.'; return; }
  await leerTomas();
  const i = siguientePendiente(actual); if(i>=0) actual = i;
  pintar();
  guardarPaqueteOffline();
}
function pintar(){
  const n = SH.filter(s=>hecha(s.id)).length;
  $('#igBar').style.width = (n/SH.length*100)+'%';
  $('#igTot').textContent = `${n} de ${SH.length}${extrasN?` · ${extrasN} extras`:''}`;
  pintarCal();
  const fin = siguientePendiente(actual) < 0;
  const s = SH[actual];
  $('#igSigPaso').textContent = fin ? '¡Listo!' : `Toma ${actual+1} de ${SH.length} · ${s.zone==='exterior'?'Exterior':'Interior'}${saltadas.has(s.id)?' · saltada antes':''}`;
  $('#igSigImg').src = BASE+s.assets.reference_render;
  $('#igSigTit').textContent = fin ? 'Ya tomaste las 60 fotos' : `${s.id} · ${s.title}`;
  $('#igSigTxt').textContent = fin ? 'Descarga el ZIP para Blender o deja que se suban solas con Wi-Fi. Puedes repetir cualquier toma desde la lista.' : s.instructions_es;
  $('#igSigDonde').textContent = fin ? '' : textoDonde(s);
  $('#igSigBtn').textContent = fin ? 'Descargar ZIP para Blender' : (hecha(s.id) ? 'Repetir esta toma' : 'Abrir cámara');
  $('#igSaltar').hidden = fin;
  $('#igPlano').innerHTML = plano(fin ? null : s);
  const g = $('#igGrid');
  g.innerHTML = SH.map((x,i) => `<li><button data-i="${i}" class="${hecha(x.id)?'ok':''} ${saltadas.has(x.id)?'sal':''}"><img loading="lazy" src="${BASE+x.assets.reference_render}" alt=""><b>${x.id}</b> ${hecha(x.id)?'✓ ':''}${P.esc(x.title)}</button></li>`).join('');
  $('#igEnvTxt').textContent = `${n} tomas guiadas y ${extrasN} extras guardadas en el celular. ${P.CFG.clave ? 'Se suben solas al servidor cuando hay Wi-Fi.' : 'Descarga el ZIP para entregarlo a Blender.'}`;
}
function textoDonde(s){
  const p = s.position_local_m, z = s.optics.phone_zoom_label;
  const lente = z==='0.5x' ? ' Usa el lente 0.5x (gran angular).' : '';
  if(s.zone==='exterior') return `Afuera, a ${Math.round(Math.hypot(p.x-9.6, p.y))} m de la puerta principal. El GPS te guía al punto.${lente}`;
  return `Adentro: párate en el punto rojo del plano (a ${Math.round(p.y)} m de la entrada, ${p.x<9.6-1?'lado izquierdo':p.x>9.6+1?'lado derecho':'al centro'}).${lente}`;
}

// Plano de la iglesia con el punto y el cono de visión de la toma
function plano(s){
  const W=19.27, L=59.04, xs=SH.map(x=>x.position_local_m.x).concat([0,W]), ys=SH.map(x=>x.position_local_m.y).concat([0,L]);
  const x0=Math.min(...xs)-3, x1=Math.max(...xs)+3, y0=Math.min(...ys)-3, y1=Math.max(...ys)+3;
  const vw=x1-x0, vh=y1-y0, X=x=>x-x0, Y=y=>y1-y;
  let h = `<svg viewBox="0 0 ${r1(vw)} ${r1(vh)}" role="img"><rect x="${X(0)}" y="${Y(L)}" width="${W}" height="${L}" fill="#1c2a44" stroke="#5b7bb5" stroke-width=".4"/>`;
  h += `<rect x="${X(0)}" y="${Y(8)}" width="6" height="8" fill="#26385c" stroke="#5b7bb5" stroke-width=".3"/>`;            // torre
  h += `<text x="${X(W/2)}" y="${Y(L-3)}" fill="#8fb0e8" font-size="2.2" text-anchor="middle">ALTAR</text>`;
  h += `<text x="${X(W/2)}" y="${Y(-1.8)}" fill="#8fb0e8" font-size="2" text-anchor="middle">ENTRADA · CALLE</text>`;
  h += `<rect x="${X(W/2-1.2)}" y="${Y(.4)}" width="2.4" height=".8" fill="#ffd23f"/>`;
  for(const x of SH){ const p=x.position_local_m; h += `<circle cx="${r1(X(p.x))}" cy="${r1(Y(p.y))}" r=".55" fill="${hecha(x.id)?'#2ecc71':'#6b7a96'}"/>`; }
  if(s){
    const p=s.position_local_m, yaw=s.orientation_local_deg.yaw_from_church_north, hf=s.optics.hfov_deg, R=7, r=Math.PI/180;
    const a1=(yaw-hf/2)*r, a2=(yaw+hf/2)*r, cx=X(p.x), cy=Y(p.y);
    h += `<path d="M${r1(cx)} ${r1(cy)} L${r1(cx+R*Math.sin(a1))} ${r1(cy-R*Math.cos(a1))} A${R} ${R} 0 0 1 ${r1(cx+R*Math.sin(a2))} ${r1(cy-R*Math.cos(a2))}Z" fill="#d7191f55" stroke="#d7191f" stroke-width=".3"/>`;
    h += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="1.3" fill="#d7191f" stroke="#fff" stroke-width=".4"/><text x="${r1(cx+1.8)}" y="${r1(cy+.8)}" fill="#fff" font-size="2.2" font-weight="700">${s.id}</text>`;
  }
  return h+'</svg>';
}

// ---------- Sensores: brújula absoluta, inclinación y horizonte ----------
let ori = {a:null,b:null,g:null}, absAndroid = false, kIOS = null, sensOk = false, gps = null, gpsWatch = null;
async function sensores(){
  if(gpsWatch==null && navigator.geolocation) gpsWatch = navigator.geolocation.watchPosition(p => gps = {lat:p.coords.latitude, lng:p.coords.longitude, acc:p.coords.accuracy, t:Date.now()}, ()=>{}, {enableHighAccuracy:true, maximumAge:1000});
  if(sensOk) return; sensOk = true;
  try{ if(typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); }catch(_){}
  addEventListener('deviceorientationabsolute', e => { if(e.alpha!=null){ absAndroid = true; ori = {a:e.alpha,b:e.beta,g:e.gamma}; } });
  addEventListener('deviceorientation', e => {
    if(e.beta==null) return;
    if(e.webkitCompassHeading!=null && Math.abs(e.beta) < 60){            // iPhone: alinea alpha con el norte real
      const k = n360(e.alpha + e.webkitCompassHeading - 360);
      kIOS = kIOS==null ? k : n360(kIOS + P.norm180(k-kIOS)*0.15);
    }
    if(!absAndroid) ori = {a:e.alpha,b:e.beta,g:e.gamma};
  });
}
const alphaAbs = () => ori.a==null ? null : (absAndroid ? ori.a : n360(ori.a - (kIOS ?? 0)));
const brujulaReal = () => absAndroid || kIOS!=null;
function pose(){
  const a = alphaAbs(); if(a==null || ori.b==null) return null;
  const r=Math.PI/180, ca=Math.cos(a*r), sa=Math.sin(a*r), cb=Math.cos(ori.b*r), sb=Math.sin(ori.b*r), cg=Math.cos(ori.g*r), sg=Math.sin(ori.g*r);
  const vx=-ca*sg-sa*sb*cg, vy=-sa*sg+ca*sb*cg;                     // hacia dónde mira la cámara trasera
  const rumbo = n360(Math.atan2(vx,vy)/r);
  const pitch = Math.asin(clamp(-cb*cg,-1,1))/r;
  const up = Math.atan2(-cb*sg, sb)/r;                               // dirección de la gravedad en la pantalla
  const roll = Math.abs(P.norm180(up-90)) < Math.abs(P.norm180(up+90)) ? P.norm180(up-90) : P.norm180(up+90);
  const topFlat = n360(360 - a);                                     // a dónde apunta la parte de arriba con el celular plano
  return {rumbo, pitch, roll, topFlat};
}

// ---------- Calibración en la puerta principal ----------
function pintarCal(){
  const b = $('#igCal');
  if(cal){ b.className='igcal ok'; $('#igCalTit').textContent='Iglesia calibrada'; $('#igCalTxt').textContent=`Altar a ${Math.round(cal.norte)}° · GPS ±${Math.round(cal.acc)} m. Si la guía se ve torcida, vuelve a calibrar en la puerta.`; $('#igCalBtn').textContent='Calibrar de nuevo'; }
  else { b.className='igcal falta'; }
}
async function calibrar(){
  await sensores();
  const btn = $('#igCalBtn'); btn.disabled = true; btn.textContent = 'Calibrando… quieto';
  P.decir('Quédate quieto en la puerta, con el celular plano apuntando al altar.', true);
  const lect = [], ini = Date.now();
  await new Promise(res => { const t = setInterval(() => {
    const p = pose(); if(p && Math.abs(ori.b) < 25 && Math.abs(ori.g) < 25) lect.push(p.topFlat);
    if(Date.now()-ini > 4000) { clearInterval(t); res(); }
  }, 100); });
  const espera = Date.now();
  while((!gps || gps.acc > 15) && Date.now()-espera < 20000) await new Promise(r=>setTimeout(r,500));
  btn.disabled = false;
  if(lect.length < 10){ P.toast('Pon el celular plano, con la pantalla hacia el cielo y la parte de arriba hacia el altar.'); pintarCal(); btn.textContent='Calibrar aquí'; return; }
  let sx=0, sy=0; lect.forEach(d => { sx+=Math.sin(d*Math.PI/180); sy+=Math.cos(d*Math.PI/180); });
  const norte = n360(Math.atan2(sx,sy)*180/Math.PI);
  cal = {norte, lat:gps?.lat??null, lng:gps?.lng??null, acc:gps?.acc??999, brujula:brujulaReal(), t:new Date().toISOString()};
  localStorage.setItem('pxp-ig-cal', JSON.stringify(cal));
  P.toast(cal.lat==null ? 'Orientación guardada. Sin GPS: la guía exterior será solo con el plano.' : 'Iglesia calibrada.');
  pintarCal();
}
// Local (x,y en m) <-> GPS, usando la puerta principal (9.6, 0) como referencia
const PUERTA = {x:9.6, y:0};
function localAGps(x, y){
  if(!cal || cal.lat==null) return null;
  const B = cal.norte*Math.PI/180, dx = x-PUERTA.x, dy = y-PUERTA.y;
  const e = dx*Math.cos(B) + dy*Math.sin(B), n = -dx*Math.sin(B) + dy*Math.cos(B);
  return {lat: cal.lat + n/111320, lng: cal.lng + e/(111320*Math.cos(cal.lat*Math.PI/180))};
}
function gpsALocal(lat, lng){
  if(!cal || cal.lat==null) return null;
  const B = cal.norte*Math.PI/180, n = (lat-cal.lat)*111320, e = (lng-cal.lng)*111320*Math.cos(cal.lat*Math.PI/180);
  return {x: PUERTA.x + e*Math.cos(B) - n*Math.sin(B), y: PUERTA.y + e*Math.sin(B) + n*Math.cos(B)};
}

// ---------- Cámara ----------
const C = {stream:null, track:null, raf:0, s:null, okDesde:0, ultimo:0, metr:null, lente:'1', modo:'bordes', mask:null, maskN:0, cv:null, cx:null, buf:null, mag:null, dil:null, tomando:false, extra:false};
async function abrirCamara(i, extra=false){
  if(window.PXP.diag?.pendiente() && !C.diagHecho){ C.diagHecho = true; actual = i; P.toast('Primero revisamos el celular.'); window.PXP.diag.abrir('iglesia'); return; }
  const s = SH[i]; actual = i; C.s = s; C.extra = extra; C.okDesde = 0; C.tomando = false; C.metr = null;
  await sensores();
  P.go('igcam'); P.etapa('iglesia-camara');
  $('#igCode').textContent = extra ? 'Extra' : s.id;
  $('#igZona').textContent = extra ? 'Foto de detalle' : (s.zone==='exterior'?'Exterior':'Interior');
  $('#igTit').textContent = extra ? 'Acércate al detalle y toma la foto con el botón.' : s.title;
  $('#igRender').src = BASE+s.assets.reference_render;
  $('#igOverlay').src = BASE+s.assets.transparent_edge_overlay;
  $('#igProg').textContent = extra ? '' : `${SH.filter(x=>hecha(x.id)).length} de ${SH.length} tomas`;
  $('#igRing').hidden = extra; $('#igEstado').hidden = extra; $('.igauto').hidden = extra;
  $('#igRender').hidden = extra; $('#igOverlay').hidden = extra;
  const opa = Number(localStorage.getItem('pxp-ig-opa') || Math.round((M.global_capture_rules.default_overlay_opacity||0.45)*100));
  $('#igOpa').value = opa; ponerModo(localStorage.getItem('pxp-ig-modo') || 'bordes');
  if(!extra) await cargarMascara(s);
  C.rot = 0; C.giroManual = false; ponerGiro(0);
  const okCam = await encenderCamara(extra ? '1' : (s.optics.phone_zoom_label==='0.5x' ? '0.5' : '1'));
  C.ritmo = 0; C.durMedia = 0;
  P.pantallaEncendida(true);
  if(!extra) P.decir(`${s.id}. ${s.instructions_es}`, true);
  cancelAnimationFrame(C.raf); C.raf = requestAnimationFrame(bucle);
}
async function cargarMascara(s){
  const img = new Image(); img.src = BASE+s.assets.alignment_edge_mask_240x180;
  try{ await img.decode(); }catch(_){ C.mask = null; return; }
  const c = document.createElement('canvas'); c.width=MW; c.height=MH;
  const x = c.getContext('2d', {willReadFrequently:true}); x.drawImage(img,0,0,MW,MH);
  const d = x.getImageData(0,0,MW,MH).data; C.mask = new Uint8Array(MW*MH); C.maskN = 0;
  for(let i=0;i<MW*MH;i++){ if(d[i*4] > 64){ C.mask[i]=1; C.maskN++; } }
}
// Perfil de cada celular: resolución según memoria y velocidad (se ajusta solo)
function perfil(){
  const mem = navigator.deviceMemory || 4, lento = Number(localStorage.getItem('pxp-ig-lento')||0);
  if(P.IOS) return {w:1440, h:1080};
  if(lento >= 2 || mem < 3) return {w:1280, h:960};
  if(mem >= 6 && !lento) return {w:2560, h:1920};
  return {w:1920, h:1440};
}
const esperar = (pr, ms) => Promise.race([pr, new Promise((_,rej)=>setTimeout(()=>rej(Object.assign(new Error('La cámara no respondió'),{name:'Timeout'})), ms))]);
async function encenderCamara(lente){
  apagarCamara(false);
  C.lente = lente; C.errCam = null; ocultarFalla();
  $('#igPill').textContent = 'Abriendo cámara…';
  const ideal = perfil();
  let devId = null;
  if(lente==='0.5'){
    try{ const ds = (await esperar(navigator.mediaDevices.enumerateDevices(), 3000)).filter(d=>d.kind==='videoinput'); const u = ds.find(d=>/ultra|0[.,]5/i.test(d.label)); if(u) devId = u.deviceId; }catch(_){}
  }
  const base = devId ? {deviceId:{exact:devId}} : {facingMode:{ideal:'environment'}};
  // De la más exigente a la más simple: si una falla o se cuelga, se prueba la siguiente
  const intentos = [
    {audio:false, video:{...base, width:{ideal:ideal.w}, height:{ideal:ideal.h}, aspectRatio:{ideal:4/3}}},
    {audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:960}}},
    {audio:false, video:{facingMode:'environment'}},
    {audio:false, video:true},
  ];
  let ultimo = null;
  for(const c of intentos){
    try{ C.stream = await esperar(navigator.mediaDevices.getUserMedia(c), 10000); break; }
    catch(e){ ultimo = e; if(e.name==='NotAllowedError' || e.name==='SecurityError') break; }
  }
  if(!C.stream){ mostrarFalla(ultimo); return false; }
  C.track = C.stream.getVideoTracks()[0];
  const v = $('#igVid'); v.srcObject = C.stream;
  try{ await esperar(v.play(), 6000); }catch(_){}
  await new Promise(r => setTimeout(r, 400));
  if(!v.videoWidth){ mostrarFalla({name:'SinImagen'}); return false; }
  await ajustarImagen();
  let aviso = '';
  if(lente==='0.5' && !devId){
    const cap = C.track.getCapabilities?.() || {};
    if(cap.zoom && cap.zoom.min <= 0.5){ try{ await C.track.applyConstraints({advanced:[{zoom:0.5}]}); }catch(_){ aviso='x'; } }
    else aviso = 'x';
    if(aviso) aviso = 'Este celular no deja usar 0.5x desde la web. Usa 1x y aléjate unos pasos hasta que encaje.';
  }
  $('#igLenteAviso').textContent = aviso;
  document.querySelectorAll('#igLentes button').forEach(b => b.classList.toggle('on', b.dataset.lente===lente));
  return true;
}
// Enfoque, exposición y balance de blancos automáticos y continuos (donde el celular lo permite: casi todos los Android con Chrome)
async function ajustarImagen(){
  const cap = C.track?.getCapabilities?.() || {}, adv = {};
  if(cap.focusMode?.includes('continuous')) adv.focusMode = 'continuous';
  if(cap.exposureMode?.includes('continuous')) adv.exposureMode = 'continuous';
  if(cap.whiteBalanceMode?.includes('continuous')) adv.whiteBalanceMode = 'continuous';
  if(cap.torch) adv.torch = false;
  C.expo = cap.exposureCompensation || null; C.expoVal = 0;
  if(Object.keys(adv).length){ try{ await esperar(C.track.applyConstraints({advanced:[adv]}), 3000); }catch(_){} }
  const st = C.track.getSettings?.() || {};
  C.ajustes = {w:st.width, h:st.height, enfoque:adv.focusMode||'—', exposicion:adv.exposureMode||'—', balance:adv.whiteBalanceMode||'—'};
}
// Medidor de luz con la imagen de la cámara: corrige la exposición si el celular lo permite y avisa al operador
let ultimoAjusteLuz = 0;
function medirLuz(g){
  let suma=0, quemado=0, oscuro=0; const n=g.length;
  for(let i=0;i<n;i+=4){ const x=g[i]; suma+=x; if(x>245) quemado++; else if(x<12) oscuro++; }
  const k=n/4, media=suma/k, pq=quemado/k, po=oscuro/k;
  let estado = 'buena', txt = 'Luz: buena';
  if(media < 55 || po > 0.35){ estado='poca'; txt='Luz: poca'; }
  else if(pq > 0.22 || media > 205){ estado='mucha'; txt='Luz: contraluz'; }
  $('#igLuz').textContent = txt; $('#igLuz').className = 'luz-'+estado;
  const ahora = performance.now();
  if(C.expo && estado!=='buena' && ahora-ultimoAjusteLuz > 900){
    ultimoAjusteLuz = ahora;
    const paso = C.expo.step || 0.33, nuevo = clamp(C.expoVal + (estado==='poca' ? paso*2 : -paso*2), Math.max(C.expo.min,-2), Math.min(C.expo.max,2));
    if(nuevo !== C.expoVal){ C.expoVal = nuevo; C.track?.applyConstraints({advanced:[{exposureCompensation:nuevo}]}).catch(()=>{}); }
  }
  return estado;
}
const FALLAS = {
  NotAllowedError: ['No hay permiso para la cámara', 'camaraNegada'],
  SecurityError: ['No hay permiso para la cámara', 'camaraNegada'],
  NotReadableError: ['La cámara está ocupada por otra app', 'camaraOcupada'],
  AbortError: ['La cámara está ocupada por otra app', 'camaraOcupada'],
  NotFoundError: ['No se encontró la cámara trasera', 'camaraNo'],
  OverconstrainedError: ['La cámara no acepta la configuración', 'camaraNo'],
  Timeout: ['La cámara no respondió', 'camaraLenta'],
  SinImagen: ['La cámara abrió pero no da imagen', 'camaraLenta'],
  NotSupportedError: ['El navegador no deja usar la cámara', 'camaraNegada'],
};
function mostrarFalla(e){
  const [tit, k] = FALLAS[e?.name] || [`No se pudo abrir la cámara (${e?.name||'error'})`, 'camaraLenta'];
  C.errCam = e?.name || 'error';
  (window.__pxpErrores ||= []).push('cámara: '+(e?.name||'')+' '+(e?.message||''));
  $('#igFallaTit').textContent = tit;
  $('#igFallaTxt').textContent = window.PXP.diag?.AYUDA?.[k] || '';
  $('#igFalla').hidden = false; $('#igcam').classList.add('falla');
  $('#igPill').textContent = tit;
}
function ocultarFalla(){ const f=$('#igFalla'); if(f) f.hidden = true; $('#igcam').classList.remove('falla'); }
function apagarCamara(soltar=true){
  cancelAnimationFrame(C.raf);
  if(C.stream){ C.stream.getTracks().forEach(t=>t.stop()); C.stream = null; C.track = null; }
  if(soltar){ $('#igVid').srcObject = null; P.pantallaEncendida(false); ponerGiro(0); }
}
function ponerModo(m){
  C.modo = m; localStorage.setItem('pxp-ig-modo', m);
  document.querySelectorAll('[data-modo]').forEach(b => b.classList.toggle('on', b.dataset.modo===m));
  aplicarOpacidad();
}
function aplicarOpacidad(){
  const o = Number($('#igOpa').value)/100; $('#igOpaV').textContent = Math.round(o*100)+'%';
  localStorage.setItem('pxp-ig-opa', Math.round(o*100));
  $('#igOverlay').style.opacity = C.modo==='fantasma' ? 0 : Math.min(1, o*1.8);
  $('#igRender').style.opacity = C.modo==='bordes' ? 0 : (C.modo==='fantasma' ? o : o*0.6);
}

// Rotación bloqueada (muy común en Android y iPhone): la pantalla queda vertical aunque el celular esté de lado.
// En ese caso la app gira sola su propia pantalla y la imagen de la cámara, así funciona igual sin tocar ajustes.
function ladoDelCelular(){
  if(ori.b==null || ori.g==null) return 0;
  const r=Math.PI/180, cb=Math.cos(ori.b*r), sb=Math.sin(ori.b*r), sg=Math.sin(ori.g*r);
  const up = Math.atan2(-cb*sg, sb)/r;                 // 0 = vertical normal, ±90 = de lado
  if(Math.abs(up) > 50 && Math.abs(up) < 130) return up > 0 ? 90 : -90;
  if(Math.abs(up) < 30) return 0;
  return null;                                         // zona intermedia: se queda como está
}
function ponerGiro(rot){
  const cam = $('#igcam');
  C.rot = rot;
  cam.classList.toggle('rot', !!rot);
  cam.style.setProperty('--rot', rot+'deg');
  if(rot){ cam.style.setProperty('--W', innerHeight+'px'); cam.style.setProperty('--H', innerWidth+'px'); }
  else { cam.style.removeProperty('--W'); cam.style.removeProperty('--H'); }
  requestAnimationFrame(medirEscenario);
}
function medirEscenario(){
  const st = $('#igStage'); if(!st) return;
  st.style.setProperty('--sw', st.offsetWidth+'px'); st.style.setProperty('--sh', st.offsetHeight+'px');
}
addEventListener('resize', () => { if(!$('#igcam').hidden) ponerGiro(innerHeight > innerWidth ? C.rot : 0); });
function revisarGiro(){
  const vertical = innerHeight > innerWidth;
  if(!vertical){ if(C.rot) ponerGiro(0); return; }
  const lado = ladoDelCelular();
  if(C.giroManual && ori.b==null) return;               // sin sensores: se respeta el giro manual
  if(lado != null && lado !== C.rot){ C.giroManual = false; ponerGiro(lado); }
}
// Cuadro de la cámara con la iglesia derecha (si la app está girada, se gira también la imagen)
function fuente(maxLado){
  const v = $('#igVid'), vw = v.videoWidth, vh = v.videoHeight;
  if(!C.rot) return {img:v, w:vw, h:vh};
  const k = Math.min(1, maxLado/Math.max(vw,vh)), W = Math.round(vh*k), H = Math.round(vw*k);
  const c = maxLado > 1000 ? document.createElement('canvas') : (C.rc ||= document.createElement('canvas'));
  if(c.width!==W || c.height!==H){ c.width=W; c.height=H; }
  const x = c.getContext('2d');
  // rot 90: la parte de arriba de la escena está a la derecha del cuadro → girar a la izquierda; rot -90 al revés
  if(C.rot === 90) x.setTransform(0, -k, k, 0, 0, H); else x.setTransform(0, k, -k, 0, W, 0);
  x.drawImage(v, 0, 0); x.setTransform(1,0,0,1,0,0);
  return {img:c, w:W, h:H};
}

// Encaje: bordes de la cámara (Sobel, 240×180) contra la máscara de Blender, descontando el azar
function encaje(){
  const v = $('#igVid'); if(!C.mask || !v.videoWidth) return null;
  if(!C.cv){ C.cv = document.createElement('canvas'); C.cv.width=MW; C.cv.height=MH; C.cx = C.cv.getContext('2d',{willReadFrequently:true}); C.buf = new Float32Array(MW*MH); C.mag = new Float32Array(MW*MH); C.dil = new Uint8Array(MW*MH); }
  const F = fuente(360), vw=F.w, vh=F.h, k=Math.max(MW/vw, MH/vh), sw=MW/k, sh=MH/k;   // mismo recorte que object-fit: cover
  C.cx.drawImage(F.img, (vw-sw)/2, (vh-sh)/2, sw, sh, 0, 0, MW, MH);
  const d = C.cx.getImageData(0,0,MW,MH).data, g = C.buf, m = C.mag;
  for(let i=0,j=0;i<MW*MH;i++,j+=4) g[i] = d[j]*0.299 + d[j+1]*0.587 + d[j+2]*0.114;
  C.luz = medirLuz(g);
  const hist = new Uint32Array(256); let n=0;
  for(let y=1;y<MH-1;y++) for(let x=1;x<MW-1;x++){
    const i=y*MW+x;
    const gx = g[i-MW+1]+2*g[i+1]+g[i+MW+1]-g[i-MW-1]-2*g[i-1]-g[i+MW-1];
    const gy = g[i+MW-1]+2*g[i+MW]+g[i+MW+1]-g[i-MW-1]-2*g[i-MW]-g[i-MW+1];
    const v2 = Math.min(255, Math.hypot(gx,gy)/4); m[i]=v2; hist[v2|0]++; n++;
  }
  let acc=0, th=255; for(; th>0; th--){ acc+=hist[th]; if(acc > n*0.12) break; }       // el 12 % de bordes más fuertes
  C.nitidez = th;                                         // umbral del 12 % de bordes: bajo = foto movida o desenfocada
  th = Math.max(th, 12);
  const dil = C.dil; dil.fill(0);
  for(let y=2;y<MH-2;y++) for(let x=2;x<MW-2;x++){
    if(m[y*MW+x] < th) continue;
    for(let dy=-2;dy<=2;dy++){ const o=(y+dy)*MW+x; dil[o-2]=dil[o-1]=dil[o]=dil[o+1]=dil[o+2]=1; }
  }
  let hit=0, den=0; for(let i=0;i<MW*MH;i++){ den+=dil[i]; if(C.mask[i] && dil[i]) hit++; }
  const recall = C.maskN ? hit/C.maskN : 0, azar = den/(MW*MH);
  const corr = azar >= 0.98 ? 0 : Math.max(0, (recall-azar)/(1-azar));
  return clamp(corr/0.5, 0, 1)*100;        // 0,5 de acierto real ya es un encaje muy bueno con una foto
}

function bucle(t){
  C.raf = requestAnimationFrame(bucle);
  revisarGiro();
  if(C.tomando || !C.s || C.errCam || !C.stream) return;
  const s = C.s, R = M.global_capture_rules, p = pose();
  // Lecturas
  const objYaw = s.orientation_local_deg.yaw_from_church_north, objPitch = s.orientation_local_deg.pitch;
  let dYaw = null, yawLocal = null;
  if(p && cal && brujulaReal()){ yawLocal = n360(p.rumbo - cal.norte); dYaw = P.norm180(yawLocal - objYaw); }
  const dPitch = p ? p.pitch - objPitch : null, roll = p ? p.roll : null;
  $('#igBrujula').textContent = p ? `Brújula: ${Math.round(p.rumbo)}°${dYaw!=null?` (${dYaw>0?'gira a la izquierda':'gira a la derecha'} ${Math.abs(Math.round(dYaw))}°)`:''}` : 'Brújula: –';
  if(dYaw!=null && Math.abs(dYaw) <= R.heading_tolerance_deg) $('#igBrujula').textContent = `Brújula: ${Math.round(p.rumbo)}° ✓`;
  $('#igAngulo').textContent = p ? `Ángulo: ${Math.round(p.pitch)}° / ${Math.round(objPitch)}°` : 'Ángulo: –';
  $('#igHorizonte').textContent = p ? `Horizonte: ${roll>0?'+':''}${r1(roll)}°` : 'Horizonte: –';
  const hz = $('#igHoriz'); hz.firstElementChild.style.transform = `rotate(${roll!=null?-roll:0}deg)`; hz.classList.toggle('ok', roll!=null && Math.abs(roll) <= R.roll_tolerance_deg);
  pintarGps(s);
  if(C.extra){ $('#igPill').textContent = 'Foto de detalle: acércate y toca el botón'; return; }
  // Encaje cada ~200 ms (iPhone 280 ms)
  if(t - C.ultimo < (C.ritmo || (P.IOS ? 280 : 200))) return;
  C.ultimo = t;
  const t0 = performance.now();
  const edge = encaje();
  const dur = performance.now() - t0;                     // celular lento: calcular menos seguido para no congelar la pantalla
  C.durMedia = (C.durMedia || dur)*0.8 + dur*0.2;
  if(C.durMedia > 70 && (C.ritmo||0) < 700){ C.ritmo = Math.min(700, Math.round(C.durMedia*5)); localStorage.setItem('pxp-ig-lento', String(Math.min(3, Number(localStorage.getItem('pxp-ig-lento')||0)+1))); }
  if(edge == null){ $('#igPill').textContent = 'Preparando cámara…'; return; }
  let orient;
  if(dYaw!=null && dPitch!=null) orient = 100*clamp(1-Math.abs(dYaw)/(R.heading_tolerance_deg*3),0,1)*0.6 + 100*clamp(1-Math.abs(dPitch)/(R.pitch_tolerance_deg*3),0,1)*0.4;
  else if(dPitch!=null) orient = 100*clamp(1-Math.abs(dPitch)/(R.pitch_tolerance_deg*3),0,1);
  else orient = 50;
  const total = 0.65*edge + 0.35*orient;
  C.metr = {total_score_pct:r1(total), edge_match_pct:r1(edge), orientation_match_pct:r1(orient), delta_yaw_deg:dYaw!=null?r1(dYaw):null, delta_pitch_deg:dPitch!=null?r1(dPitch):null, roll_deg:roll!=null?r1(roll):null};
  const min = s.guidance.min_alignment_score_pct, nivel = roll!=null && Math.abs(roll) <= R.roll_tolerance_deg;
  const nitida = (C.nitidez ?? 99) >= 16, luzOk = C.luz !== 'poca';
  const ok = total >= min && nivel && nitida && luzOk;
  $('#igPct').textContent = Math.round(total)+'%';
  $('#igRingFg').style.strokeDashoffset = 264*(1-clamp(total/100,0,1));
  $('#igRing').classList.toggle('ok', total>=min); $('#igStage').classList.toggle('ok', ok);
  const est = $('#igEstado'); est.classList.toggle('ok', ok);
  let consejo;
  if(!nivel) consejo = 'Endereza el celular: la línea amarilla debe quedar recta';
  else if(!nitida && total >= min) consejo = 'Quieto: la imagen está movida o desenfocada';
  else if(!luzOk && total >= min) consejo = 'Poca luz: espera a que la cámara aclare o busca más luz';
  else if(dPitch!=null && Math.abs(dPitch) > R.pitch_tolerance_deg) consejo = dPitch < 0 ? 'Inclina el celular hacia arriba' : 'Inclina el celular hacia abajo';
  else if(dYaw!=null && Math.abs(dYaw) > R.heading_tolerance_deg) consejo = dYaw > 0 ? 'Gira un poco a la izquierda' : 'Gira un poco a la derecha';
  else if(!ok && C.luz==='poca') consejo = 'Poca luz: busca más luz o espera a que la cámara se ajuste';
  else if(!ok && C.luz==='mucha') consejo = 'Contraluz: evita el sol de frente';
  else if(!ok) consejo = 'Acércate o aléjate hasta que los bordes coincidan';
  else consejo = $('#igAuto').checked ? 'Quieto… tomando la foto' : 'Bien. Toca el botón para tomar la foto';
  est.textContent = ok ? `✓ ${consejo}` : consejo;
  $('#igPill').textContent = ok ? `Encaje ${Math.round(total)}% · quieto` : `${s.id} · encaje ${Math.round(total)}%`;
  if(ok && $('#igAuto').checked){
    if(!C.okDesde) C.okDesde = t;
    if(t - C.okDesde >= (R.steady_hold_ms||650)) disparar('auto');
  } else C.okDesde = 0;
}
function pintarGps(s){
  const el = $('#igGps');
  if(C.extra || s.zone!=='exterior' || !s.guidance.use_gps){ el.textContent = C.extra ? 'Foto extra' : 'Adentro: guíate por el plano'; el.classList.remove('lejos'); return; }
  const obj = localAGps(s.position_local_m.x, s.position_local_m.y);
  if(!obj){ el.textContent = 'Sin calibrar: guíate por el plano'; el.classList.add('lejos'); return; }
  if(!gps){ el.textContent = 'Buscando GPS…'; el.classList.add('lejos'); return; }
  const n = (obj.lat-gps.lat)*111320, e = (obj.lng-gps.lng)*111320*Math.cos(gps.lat*Math.PI/180), d = Math.hypot(n,e);
  const rad = s.guidance.gps_acceptance_radius_m || 5;
  if(d <= rad + Math.min(gps.acc, 10)){ el.textContent = `✓ En el punto (±${Math.round(gps.acc)} m)`; el.classList.remove('lejos'); return; }
  const p = pose(), haciaPunto = n360(Math.atan2(e,n)*180/Math.PI);
  let dir = '';
  if(p && brujulaReal()){ const dd = P.norm180(haciaPunto - p.rumbo); dir = Math.abs(dd)<30 ? 'al frente' : Math.abs(dd)>150 ? 'atrás' : dd>0 ? 'a tu derecha' : 'a tu izquierda'; }
  el.textContent = `Camina ${Math.round(d)} m ${dir} (±${Math.round(gps.acc)} m)`; el.classList.add('lejos');
}

// ---------- Tomar, revisar y guardar ----------
let pendiente = null;
async function disparar(modo){
  if(C.tomando) return; C.tomando = true;
  const v = $('#igVid'); if(!v.videoWidth){ C.tomando=false; return; }
  const F = fuente(4096), vw=F.w, vh=F.h;
  let w=vw, h=Math.round(vw*3/4); if(h>vh){ h=vh; w=Math.round(vh*4/3); }                    // 4:3 sin deformar
  const c = document.createElement('canvas'); c.width=w; c.height=h;
  c.getContext('2d').drawImage(F.img, (vw-w)/2, (vh-h)/2, w, h, 0, 0, w, h);
  if(F.img !== v){ F.img.width = F.img.height = 0; }
  const f = $('#igFlash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  navigator.vibrate?.(60);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', P.IOS ? 0.9 : 0.94));
  c.width = c.height = 0;
  const p = pose();
  pendiente = {blob, w, h, modo, s:C.s, extra:C.extra, metr:C.metr, pose:p, gps:gps?{...gps}:null, lente:C.lente, t:new Date().toISOString()};
  apagarCamara(true);
  revisar();
}
function revisar(){
  const r = pendiente, url = URL.createObjectURL(r.blob);
  P.go('igrev');
  $('#igRevFoto').src = url;
  $('#igRevOver').src = BASE + r.s.assets.reference_render;
  $('#igRevOver').hidden = r.extra;
  $('#igRevOpa').parentElement && ($('#igRevOpa').hidden = r.extra);
  document.querySelector('label[for=igRevOpa]').hidden = r.extra;
  $('#igRevOver').style.opacity = $('#igRevOpa').value/100;
  $('#igRevTit').textContent = r.extra ? 'Foto extra' : `${r.s.id} · ${r.s.title}`;
  $('#igRevPct').textContent = r.extra ? 'elige qué detalle es' : `encaje ${Math.round(r.metr?.total_score_pct||0)}%`;
  $('#igTags').hidden = !r.extra;
  if(r.extra){
    $('#igTagOps').innerHTML = TAGS.map(t => `<button class="btn ghost light" data-tag="${t}">${t}</button>`).join('');
    $('#igNear').innerHTML = SH.map(x => `<option value="${x.id}" ${x.id===r.s.id?'selected':''}>${x.id} · ${P.esc(x.title)}</option>`).join('');
    $('#igNota').value = ''; r.tag = null;
  }
  $('#igUsar').textContent = r.extra ? 'Guardar foto extra' : 'Usar y seguir';
  P.decir(r.extra ? 'Elige qué detalle es y guarda.' : 'Revisa la foto. Si se ve bien, toca usar y seguir.', true);
}
async function usar(){
  const r = pendiente; if(!r) return;
  if(r.extra && !r.tag){ P.toast('Elige qué detalle es.'); return; }
  const loc = r.gps ? gpsALocal(r.gps.lat, r.gps.lng) : null;
  const rec = {
    tipo: r.extra ? 'extra' : 'toma', shot_id: r.extra ? null : r.s.id, nearest_shot_id: r.extra ? $('#igNear').value : null,
    tag: r.tag || null, nota: r.extra ? $('#igNota').value.trim() : '', modo: r.modo, t: r.t, w: r.w, h: r.h, lente: r.lente === '0.5' ? '0.5x' : '1x', camara: C.ajustes || null, luz: C.luz || null,
    metrics: r.metr || {total_score_pct:0}, pose: r.pose ? {rumbo:r1(r.pose.rumbo), pitch:r1(r.pose.pitch), roll:r1(r.pose.roll)} : null,
    gps: r.gps, local: loc ? {x:r1(loc.x), y:r1(loc.y)} : null, blob: r.blob,
  };
  await P.req(store('readwrite').add(rec));
  URL.revokeObjectURL($('#igRevFoto').src);
  pendiente = null;
  if(!r.extra){ saltadas.delete(r.s.id); localStorage.setItem('pxp-ig-saltadas', JSON.stringify([...saltadas])); }
  await leerTomas();
  const i = siguientePendiente(r.extra ? actual : actual+1);
  P.toast(r.extra ? 'Foto extra guardada.' : `${r.s.id} guardada.`);
  if(i >= 0 && !r.extra){ actual = i; P.go('iglesia'); pintar(); setTimeout(() => abrirCamara(i), 350); }   // sigue con la próxima toma
  else { if(i>=0) actual=i; P.go('iglesia'); pintar(); }
  subirIglesia();
}
function repetir(){ if(!pendiente) return; const {s, extra} = pendiente; URL.revokeObjectURL($('#igRevFoto').src); pendiente = null; abrirCamara(SH.indexOf(s), extra); }

// ---------- Exportar: capturas_iglesia_retorno.zip ----------
function nombreToma(r, v){ return `${r.shot_id}__Cam_Foto_${r.shot_id}__${Math.round(r.metrics.total_score_pct)}pct${v>1?`__v${v}`:''}.jpg`; }
function nombreExtra(r, k){ return `X${P.pad(k,2)}__${r.tag}__${r.nearest_shot_id}.jpg`; }
function luz(r){ return r.shot_id && porId[r.shot_id]?.zone==='interior' ? 'interior_lights_on' : 'daylight_clear'; }
async function indice(){
  const todas = await P.req(store('readonly').getAll());
  const porShot = {}, extras = [];
  todas.forEach(r => r.tipo==='extra' ? extras.push(r) : (porShot[r.shot_id] ||= []).push(r));
  const captures = [], vectors = [], archivos = [];
  for(const s of SH){
    const lista = (porShot[s.id]||[]).sort((a,b)=>a.id-b.id); if(!lista.length) continue;
    const mejor = lista.reduce((m,x) => x.metrics.total_score_pct > m.metrics.total_score_pct ? x : m);
    lista.forEach((r, k) => {
      const file = `photos/${s.zone}/${nombreToma(r, k+1)}`, best = r===mejor;
      archivos.push({file, r});
      captures.push({
        capture_uid: `cap_${s.id}_${P.pad(k+1,3)}`, shot_id: s.id, blender_camera_name: s.blender_camera_name, zone: s.zone, group: s.group,
        file_path: file, is_best_take: best, capture_mode: r.modo, captured_at_iso: r.t,
        image_resolution: {width:r.w, height:r.h, aspect_ratio:'4:3'},
        optics_used: {phone_zoom_label:r.lente, target_focal_35mm_eq:s.optics.focal_length_35mm_eq, target_hfov_deg:s.optics.hfov_deg},
        alignment_metrics: r.metrics,
        pose_measured: {gps: r.gps ? {lat:r.gps.lat, lng:r.gps.lng, accuracy_m:r1(r.gps.acc)} : null,
          local_m_estimated: r.local ? {x:r.local.x, y:r.local.y, z:s.position_local_m.z} : null,
          compass_heading_deg: r.pose?.rumbo ?? null, pitch_deg: r.pose?.pitch ?? null, roll_deg: r.pose?.roll ?? null},
        semantic_tags: (s.landmarks_2d||[]).map(l=>l.id), lighting_condition: luz(r), photographer_note: '',
      });
      if(best){
        const p = s.position_local_m, o = s.orientation_local_deg, m = r.metrics, W=19.27, L=59.04, Z=36.14;
        vectors.push({id:s.id, blender_camera:s.blender_camera_name, file, zone:s.zone, group:s.group,
          pose_vector_12d:[p.x, p.y, p.z, o.yaw_from_church_north, o.pitch, m.roll_deg ?? 0, s.optics.hfov_deg, s.optics.vfov_deg, s.distance_to_target_m, m.total_score_pct, m.delta_yaw_deg ?? 0, m.delta_pitch_deg ?? 0],
          normalized_pose_vec:[+(p.x/W).toFixed(3), +(p.y/L).toFixed(3), +(p.z/Z).toFixed(3), +(o.yaw_from_church_north/360).toFixed(3), +(o.pitch/90).toFixed(3), +((m.roll_deg??0)/90).toFixed(3)],
          semantic_text: `${s.zone==='exterior'?'Exterior':'Interior'} ${s.title}: ${s.instructions_es} Cámara ${s.blender_camera_name} a ${Math.round(s.distance_to_target_m)} m del objetivo, lente ${r.lente} ${s.optics.focal_length_35mm_eq}mm, encaje ${m.total_score_pct}%.`});
      }
    });
  }
  const extra_details = extras.sort((a,b)=>a.id-b.id).map((r,k) => {
    const file = `photos/extras/${nombreExtra(r, k+1)}`; archivos.push({file, r});
    return {capture_uid:`extra_${P.pad(k+1,3)}`, file_path:file, detail_tag:r.tag, nearest_shot_id:r.nearest_shot_id, zone:porId[r.nearest_shot_id]?.zone||'interior',
      use_as_pbr_texture: ['piso','techo','fachada','columna','puerta'].includes(r.tag),
      pose_measured:{compass_heading_deg:r.pose?.rumbo??null, pitch_deg:r.pose?.pitch??null, roll_deg:r.pose?.roll??null}, photographer_note:r.nota||''};
  });
  const best = captures.filter(c=>c.is_best_take);
  const idx = {
    return_schema_version:'1.0.0', source_pack_project:M.project, exported_at_iso:new Date().toISOString(),
    device_info:{platform:plataforma(), user_agent:navigator.userAgent, screen_aspect:'4:3'},
    church_gps_calibration: cal ? {origin_lat: localAGps(0,0)?.lat ?? null, origin_lng: localAGps(0,0)?.lng ?? null, church_north_bearing_deg: r1(cal.norte), calibrated_at_iso: cal.t,
      reference_point: 'puerta principal (x=9.6, y=0)', reference_lat: cal.lat, reference_lng: cal.lng, gps_accuracy_m: r1(cal.acc), true_north_compass: !!cal.brujula} : null,
    summary:{total_manifest_shots:SH.length, captured_unique_shots:best.length, extra_detail_photos:extra_details.length,
      avg_alignment_score_pct: best.length ? r1(best.reduce((s,c)=>s+c.alignment_metrics.total_score_pct,0)/best.length) : 0},
    captures, extra_details,
  };
  return {idx, vectors, archivos};
}
async function exportar(){
  const b = $('#igExport'); b.disabled = true; const t0 = b.textContent; b.textContent = 'Preparando ZIP…';
  try{
    const {idx, vectors, archivos} = await indice();
    if(!archivos.length){ P.toast('Todavía no hay fotos de la iglesia.'); return; }
    const enc = new TextEncoder(), files = [];
    files.push({name:'capture_index.json', data:enc.encode(JSON.stringify(idx, null, 2))});
    files.push({name:'spatial_vectors.jsonl', data:enc.encode(vectors.map(v=>JSON.stringify(v)).join('\n')+'\n')});
    for(const a of archivos) files.push({name:a.file, data:new Uint8Array(await a.r.blob.arrayBuffer())});
    const z = P.zip(files), url = URL.createObjectURL(z), l = document.createElement('a');
    l.href = url; l.download = 'capturas_iglesia_retorno.zip'; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(()=>URL.revokeObjectURL(url), 60000);
    P.toast(`ZIP listo: ${archivos.length} fotos.`);
  }catch(e){ P.toast('No se pudo armar el ZIP: '+e.message); }
  finally{ b.disabled = false; b.textContent = t0; }
}

// ---------- Subida automática a Hostinger (carpeta capturas/iglesia/) ----------
let subiendo = false;
const subidos = new Set(JSON.parse(localStorage.getItem('pxp-ig-subidos')||'[]'));
async function subirIglesia(){
  if(!P.CFG.clave || subiendo || C.stream || !P.db() || !P.hayRedParaSubir()) return;
  if(!M){ try{ await cargar(); }catch(_){ return; } }
  subiendo = true;
  try{
    const {idx, archivos} = await indice();
    for(const a of archivos){
      if(subidos.has(a.r.id)) continue;
      if(C.stream || !P.hayRedParaSubir()) break;
      const fd = new FormData(), nombre = a.file.split('/').pop();
      const {blob, ...meta} = a.r; meta.archivo = a.file;
      fd.append('clave', P.CFG.clave); fd.append('sesion', 'iglesia');
      fd.append('meta', JSON.stringify(meta)); fd.append('foto', blob, nombre);
      fd.append('recorrido', JSON.stringify(idx));                 // en el servidor queda como recorrido.json (= capture_index.json)
      const ctl = new AbortController(), to = setTimeout(()=>ctl.abort(), 60000);
      const res = await fetch('subir.php', {method:'POST', body:fd, signal:ctl.signal}).finally(()=>clearTimeout(to));
      if(!res.ok) throw new Error('HTTP '+res.status);
      subidos.add(a.r.id); localStorage.setItem('pxp-ig-subidos', JSON.stringify([...subidos]));
    }
  }catch(_){}
  finally{ subiendo = false; }
}
setInterval(subirIglesia, 20000);
addEventListener('online', subirIglesia);

// ---------- Eventos ----------
P.alIr.iglesia = abrir;
P.alIr.proyecto = () => { localStorage.removeItem('pxp-proyecto'); };
$('#igCalBtn').addEventListener('click', calibrar);
$('#igSigBtn').addEventListener('click', () => siguientePendiente(actual) < 0 && hecha(SH[actual].id) ? exportar() : abrirCamara(actual));
$('#igSaltar').addEventListener('click', () => { saltadas.add(SH[actual].id); localStorage.setItem('pxp-ig-saltadas', JSON.stringify([...saltadas])); const i = siguientePendiente(actual+1); if(i>=0) actual = i; pintar(); window.scrollTo(0,0); });
$('#igExtra').addEventListener('click', () => abrirCamara(actual, true));
$('#igGrid').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if(!b) return; actual = Number(b.dataset.i); pintar(); window.scrollTo({top:0, behavior:'smooth'}); });
$('#igExport').addEventListener('click', exportar);
$('#igCerrar').addEventListener('click', () => { apagarCamara(true); P.go('iglesia'); });
$('#igGiraForzar').addEventListener('click', () => { C.giroManual = true; ponerGiro(90); });
$('#igGiraSalir').addEventListener('click', () => { apagarCamara(true); P.go('iglesia'); });
$('#igFallaDiag').addEventListener('click', () => { apagarCamara(true); window.PXP.diag.abrir('iglesia'); });
$('#igFallaOtra').addEventListener('click', () => abrirCamara(actual, C.extra));
$('#igDiagBtn').addEventListener('click', () => window.PXP.diag.abrir('iglesia'));
$('#igShutter').addEventListener('click', () => disparar('manual'));
$('#igOpa').addEventListener('input', aplicarOpacidad);
document.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => ponerModo(b.dataset.modo)));
document.querySelectorAll('#igLentes button').forEach(b => b.addEventListener('click', () => encenderCamara(b.dataset.lente).then(()=>{ C.raf = requestAnimationFrame(bucle); })));
$('#igRevOpa').addEventListener('input', e => $('#igRevOver').style.opacity = e.target.value/100);
$('#igRepetir').addEventListener('click', repetir);
$('#igUsar').addEventListener('click', usar);
$('#igTagOps').addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if(!b || !pendiente) return; pendiente.tag = b.dataset.tag; document.querySelectorAll('#igTagOps .btn').forEach(x => x.classList.toggle('on', x===b)); });
document.addEventListener('visibilitychange', () => {
  if(document.hidden && C.stream){ apagarCamara(true); C.dormida = true; }
  else if(!document.hidden && C.dormida && !document.querySelector('#igcam').hidden){ C.dormida = false; abrirCamara(actual, C.extra); }
});
// Si la última vez se eligió la iglesia, volver directo a ella
P.listo.then(subirIglesia);
window.PXP.iglesia = {indice, cargar, abrirCamara, disparar, usar, exportar, estado:()=>({actual, cal, n:Object.keys(tomas).length})};
})();
