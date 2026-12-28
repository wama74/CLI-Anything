/* Captura 3D · Motor de tomas guiadas para cualquier proyecto de Blender (Profesionales X Piñas)
   Cada proyecto es un paquete (manifest.json + imágenes de Blender): la Iglesia viene incluida y los demás
   se cargan desde un ZIP (ver CONTRATO_PROYECTO_CAPTURA.md). El operador se para en el punto, encaja la imagen
   de Blender con la realidad y la foto se toma sola cuando la luz, la nitidez y la quietud son buenas.
   Exporta capturas_<proyecto>_retorno.zip (capture_index.json v2.0 con metadatos para hiperrealismo)
   y sube las fotos a subir.php (carpeta capturas/<proyecto>/). Todo funciona sin internet. */
(() => {
'use strict';
const P = window.PXP;
const $ = s => document.querySelector(s);
const CACHE_PACK = 'captura3d-iglesia-v1';
let PR = null;                                    // proyecto abierto: {id, titulo, manifest, asset(ruta)->url, incluido}
const A = r => PR ? PR.asset(r) : '';             // URL de una imagen del paquete
const K = n => (!PR || PR.id==='iglesia') ? 'pxp-ig-'+n : `pxp-pk-${PR.id}-${n}`;   // claves locales por proyecto
const TAGS = ['retablo','altar','vitral','puerta','columna','piso','techo','cupula','banca','fachada','torre','otro'];
const MW = 240, MH = 180;                         // tamaño de las máscaras de encaje

let M = null, SH = [], porId = {};                // manifiesto y tomas
let tomas = {};                                   // shot_id -> [{id, score, ...}] guardadas
let extrasN = 0;
let actual = 0;                                   // índice de la toma que se muestra
let saltadas = new Set();
let cal = null;                                   // {lat,lng,acc,norte,t}
let subidos = new Set();
let oclusion = {};                                // grupo -> true/false (adornos o gente tapando)
let SITIO = {W:19.27, L:59.04, Z:36.14}, REF = {x:9.6, y:0, nombre:'puerta principal'};
const leerLS = (n, def) => { try{ return JSON.parse(localStorage.getItem(K(n))||'null') ?? def; }catch(_){ return def; } };
const guardarLS = (n, v) => localStorage.setItem(K(n), JSON.stringify(v));

const store = mode => P.db().transaction('iglesia', mode).objectStore('iglesia');
const r1 = x => Math.round(x*10)/10;
const n360 = x => ((x%360)+360)%360;
const clamp = (x,a,b) => Math.max(a, Math.min(b, x));
const plataforma = () => P.IOS ? 'iOS' : (/Android/i.test(navigator.userAgent) ? 'Android' : 'Otro');

// ---------- Carga del proyecto ----------
async function cargar(){
  const id = localStorage.getItem('pxp-proyecto-actual') || 'iglesia';
  if(M && PR && PR.id === id) return M;
  PR = await window.PXP.proyectos.abrir(id);
  M = PR.manifest; SH = M.shots; porId = {}; SH.forEach(s => porId[s.id] = s);
  M.global_capture_rules ||= {};
  // Medidas del sitio y punto de calibración (del manifiesto; la Iglesia trae los suyos)
  const d = M.site_dimensions_m || M.coordinate_system?.church_dimensions_m || {};
  const xs = SH.map(x=>x.position_local_m?.x||0), ys = SH.map(x=>x.position_local_m?.y||0);
  SITIO = {W: d.width_x ?? d.width ?? Math.max(1, Math.max(...xs)-Math.min(0,...xs)), L: d.length_y ?? d.length ?? Math.max(1, Math.max(...ys)-Math.min(0,...ys)), Z: d.height_z ?? d.tower_height_z ?? d.height ?? 10};
  const c = M.calibration || {};
  REF = {x: c.reference_point_local_m?.x ?? (PR.id==='iglesia' ? 9.6 : SITIO.W/2), y: c.reference_point_local_m?.y ?? 0, nombre: c.reference_point_name_es || (PR.id==='iglesia' ? 'puerta principal' : 'punto de referencia')};
  saltadas = new Set(leerLS('saltadas', [])); cal = leerLS('cal', null); subidos = new Set(leerLS('subidos', [])); oclusion = leerLS('oclusion', {});
  actual = 0;
  return M;
}
async function guardarPaqueteOffline(){
  const el = $('#igPack');
  if(!PR.incluido){ el.textContent = 'Proyecto guardado en el celular: funciona sin internet.'; return; }
  const BASE = PR.base;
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
  const todas = (await P.req(store('readonly').getAll())).filter(esDelProyecto);
  for(const r of todas){
    if(r.tipo==='extra'){ extrasN++; continue; }
    if(r.tipo==='secuencia') continue;
    (tomas[r.shot_id] ||= []).push({id:r.id, score:r.metrics.total_score_pct});
  }
}
const esDelProyecto = r => (r.proyecto || 'iglesia') === PR.id;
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
  try{ await cargar(); }catch(e){ $('#igSigTit').textContent = 'No se pudo abrir el proyecto'; $('#igSigTxt').textContent = /fetch|network/i.test(e.message) ? 'Conéctate a internet una vez y vuelve a abrirlo.' : e.message; return; }
  $('#igTitulo').textContent = `${PR.titulo} · ${SH.length} tomas`;
  $('#igGridSum').textContent = `Ver las ${SH.length} tomas`;
  $('#igCalTit').textContent = `Falta calibrar: ${REF.nombre}`;
  $('#igCalTxt').textContent = M.calibration?.instructions_es || 'Párate en el centro de la puerta principal, de espaldas a la calle. Pon el celular plano con la parte de arriba apuntando al altar y toca Calibrar.';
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
  $('#igSigImg').src = A(s.assets.reference_render);
  $('#igSigTit').textContent = fin ? `Ya tomaste las ${SH.length} fotos` : `${s.id} · ${s.title}`;
  $('#igSigTxt').textContent = fin ? 'Descarga el ZIP para Blender o deja que se suban solas con Wi-Fi. Puedes repetir cualquier toma desde la lista.' : s.instructions_es + (secuenciaDe(s).length ? ` Después la app te pedirá ${secuenciaDe(s).length} foto${secuenciaDe(s).length>1?'s':''} más desde otro ángulo.` : '') + (propositoDe(s)==='stained_glass_dual' || bracketing(s) ? ' Se toman 2 fotos con distinta luz (automático).' : '');
  $('#igSigLuz').innerHTML = fin ? '' : consejoHora(s);
  $('#igSigDonde').textContent = fin ? '' : textoDonde(s);
  $('#igSigBtn').textContent = fin ? 'Descargar ZIP para Blender' : (hecha(s.id) ? 'Repetir esta toma' : 'Abrir cámara');
  $('#igSaltar').hidden = fin;
  $('#igPlano').innerHTML = plano(fin ? null : s);
  const g = $('#igGrid');
  g.innerHTML = SH.map((x,i) => `<li><button data-i="${i}" class="${hecha(x.id)?'ok':''} ${saltadas.has(x.id)?'sal':''}"><img loading="lazy" src="${A(x.assets.reference_render)}" alt=""><b>${x.id}</b> ${hecha(x.id)?'✓ ':''}${P.esc(x.title)}</button></li>`).join('');
  $('#igEnvTxt').textContent = `${n} tomas guiadas y ${extrasN} extras guardadas en el celular. ${P.CFG.clave ? 'Se suben solas al servidor cuando hay Wi-Fi.' : 'Descarga el ZIP para entregarlo a Blender.'}`;
}
function textoDonde(s){
  const p = s.position_local_m, z = s.optics.phone_zoom_label;
  const lente = z==='0.5x' ? ' Usa el lente 0.5x (gran angular).' : '';
  if(s.where_es) return s.where_es + lente;
  if(s.zone==='exterior') return `Afuera, a ${Math.round(Math.hypot(p.x-REF.x, p.y-REF.y))} m de ${REF.nombre}. El GPS te guía al punto.${lente}`;
  return `Adentro: párate en el punto rojo del plano (a ${Math.round(p.y-REF.y)} m de ${REF.nombre}, ${p.x<REF.x-1?'lado izquierdo':p.x>REF.x+1?'lado derecho':'al centro'}).${lente}`;
}

// Plano de la iglesia con el punto y el cono de visión de la toma
function plano(s){
  const W=SITIO.W, L=SITIO.L, igl = PR.id==='iglesia', xs=SH.map(x=>x.position_local_m.x).concat([0,W]), ys=SH.map(x=>x.position_local_m.y).concat([0,L]);
  const x0=Math.min(...xs)-3, x1=Math.max(...xs)+3, y0=Math.min(...ys)-3, y1=Math.max(...ys)+3;
  const vw=x1-x0, vh=y1-y0, X=x=>x-x0, Y=y=>y1-y;
  let h = `<svg viewBox="0 0 ${r1(vw)} ${r1(vh)}" role="img"><rect x="${X(0)}" y="${Y(L)}" width="${W}" height="${L}" fill="#1c2a44" stroke="#5b7bb5" stroke-width=".4"/>`;
  const fs = Math.max(1.2, Math.min(vw, vh)/25);
  if(igl) h += `<rect x="${X(0)}" y="${Y(8)}" width="6" height="8" fill="#26385c" stroke="#5b7bb5" stroke-width=".3"/>`;            // torre
  h += `<text x="${X(W/2)}" y="${Y(L)+fs*1.4}" fill="#8fb0e8" font-size="${r1(fs)}" text-anchor="middle">${P.esc(M.site_labels_es?.top || (igl?'ALTAR':'FONDO'))}</text>`;
  h += `<text x="${X(W/2)}" y="${Y(0)+fs*1.1}" fill="#8fb0e8" font-size="${r1(fs*.9)}" text-anchor="middle">${P.esc(M.site_labels_es?.bottom || (igl?'ENTRADA · CALLE':'ENTRADA'))}</text>`;
  h += `<rect x="${r1(X(REF.x)-1.2)}" y="${r1(Y(REF.y)-.4)}" width="2.4" height=".8" fill="#ffd23f"/>`;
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
  if(cal){ b.className='igcal ok'; $('#igCalTit').textContent=`${PR.titulo}: calibrado`; $('#igCalTxt').textContent=`Eje del sitio a ${Math.round(cal.norte)}° · GPS ±${Math.round(cal.acc)} m. Si la guía se ve torcida, vuelve a calibrar en ${REF.nombre}.`; $('#igCalBtn').textContent='Calibrar de nuevo'; }
  else { b.className='igcal falta'; }
}
async function calibrar(){
  await sensores();
  const btn = $('#igCalBtn'); btn.disabled = true; btn.textContent = 'Calibrando… quieto';
  P.decir(M.calibration?.voice_es || 'Quédate quieto en la puerta, con el celular plano apuntando al altar.', true);
  const lect = [], ini = Date.now();
  await new Promise(res => { const t = setInterval(() => {
    const p = pose(); if(p && Math.abs(ori.b) < 25 && Math.abs(ori.g) < 25) lect.push(p.topFlat);
    if(Date.now()-ini > 4000) { clearInterval(t); res(); }
  }, 100); });
  const espera = Date.now();
  while((!gps || gps.acc > 15) && Date.now()-espera < 20000) await new Promise(r=>setTimeout(r,500));
  btn.disabled = false;
  if(lect.length < 10){ P.toast('Pon el celular plano, con la pantalla hacia el cielo y la parte de arriba apuntando hacia el fondo del sitio.'); pintarCal(); btn.textContent='Calibrar aquí'; return; }
  let sx=0, sy=0; lect.forEach(d => { sx+=Math.sin(d*Math.PI/180); sy+=Math.cos(d*Math.PI/180); });
  const norte = n360(Math.atan2(sx,sy)*180/Math.PI);
  cal = {norte, lat:gps?.lat??null, lng:gps?.lng??null, acc:gps?.acc??999, brujula:brujulaReal(), t:new Date().toISOString()};
  guardarLS('cal', cal);
  P.toast(cal.lat==null ? 'Orientación guardada. Sin GPS: la guía exterior será solo con el plano.' : 'Calibrado.');
  pintarCal();
}
// Local (x,y en m) <-> GPS, usando el punto de referencia del proyecto (Iglesia: puerta principal 9.6, 0)
function localAGps(x, y){
  if(!cal || cal.lat==null) return null;
  const B = cal.norte*Math.PI/180, dx = x-REF.x, dy = y-REF.y;
  const e = dx*Math.cos(B) + dy*Math.sin(B), n = -dx*Math.sin(B) + dy*Math.cos(B);
  return {lat: cal.lat + n/111320, lng: cal.lng + e/(111320*Math.cos(cal.lat*Math.PI/180))};
}
function gpsALocal(lat, lng){
  if(!cal || cal.lat==null) return null;
  const B = cal.norte*Math.PI/180, n = (lat-cal.lat)*111320, e = (lng-cal.lng)*111320*Math.cos(cal.lat*Math.PI/180);
  return {x: REF.x + e*Math.cos(B) - n*Math.sin(B), y: REF.y + e*Math.sin(B) + n*Math.cos(B)};
}

// ---------- Cámara ----------
const C = {stream:null, track:null, raf:0, s:null, okDesde:0, ultimo:0, metr:null, lente:'1', modo:'bordes', mask:null, maskN:0, cv:null, cx:null, buf:null, mag:null, dil:null, tomando:false, extra:false, seq:null};
// seq = {pasos:[...], k, grupo, rumboBase}: fotos de seguimiento (par PBR, tríada de relieve, agua, tela...) después de la toma principal
async function abrirCamara(i, extra=false, seq=null){
  if(window.PXP.diag?.pendiente() && !C.diagHecho){ C.diagHecho = true; actual = i; P.toast('Primero revisamos el celular.'); window.PXP.diag.abrir('iglesia'); return; }
  const s = SH[i];
  if(!extra && !seq && preguntarOclusion(s, i)) return;
  actual = i; C.s = s; C.extra = extra; C.seq = seq; C.okDesde = 0; C.tomando = false; C.metr = null; C.capturando = false;
  await sensores();
  P.go('igcam'); P.etapa('iglesia-camara');
  const paso = seq ? seq.pasos[seq.k] : null, guiada = !extra && !seq;
  $('#igCode').textContent = extra ? 'Extra' : seq ? `${s.id}·${seq.k+2}` : s.id;
  $('#igZona').textContent = extra ? 'Foto de detalle' : seq ? `Foto ${seq.k+2} de ${seq.pasos.length+1} · ${paso.titulo}` : (s.zone==='exterior'?'Exterior':'Interior');
  $('#igTit').textContent = extra ? 'Acércate al detalle y toma la foto con el botón.' : seq ? paso.instruccion : s.title;
  $('#igRender').src = A(s.assets.reference_render);
  $('#igOverlay').src = A(s.assets.transparent_edge_overlay);
  $('#igProg').textContent = extra ? '' : `${SH.filter(x=>hecha(x.id)).length} de ${SH.length} tomas`;
  $('#igRing').hidden = !guiada; $('#igEstado').hidden = extra; $('.igauto').hidden = extra;
  $('#igRender').hidden = !guiada; $('#igOverlay').hidden = !guiada;
  const opa = Number(localStorage.getItem(K('opa')) || Math.round((M.global_capture_rules.default_overlay_opacity||0.45)*100));
  $('#igOpa').value = opa; ponerModo(localStorage.getItem(K('modo')) || 'bordes');
  if(guiada) await cargarMascara(s);
  C.rot = 0; C.giroManual = false; ponerGiro(0);
  const okCam = await encenderCamara(extra ? '1' : (s.optics?.phone_zoom_label==='0.5x' ? '0.5' : '1'));
  C.ritmo = 0; C.durMedia = 0;
  P.pantallaEncendida(true);
  if(seq) P.decir(paso.instruccion, true);
  else if(!extra) P.decir(`${s.id}. ${s.instructions_es}${propositoDe(s)==='water_caustics' ? ' Toca suavemente el agua y espera un segundo.' : ''}`, true);
  cancelAnimationFrame(C.raf); C.raf = requestAnimationFrame(bucle);
}
async function cargarMascara(s){
  const img = new Image(); img.src = A(s.assets.alignment_edge_mask_240x180);
  try{ await img.decode(); }catch(_){ C.mask = null; return; }
  const c = document.createElement('canvas'); c.width=MW; c.height=MH;
  const x = c.getContext('2d', {willReadFrequently:true}); x.drawImage(img,0,0,MW,MH);
  const d = x.getImageData(0,0,MW,MH).data; C.mask = new Uint8Array(MW*MH); C.maskN = 0;
  for(let i=0;i<MW*MH;i++){ if(d[i*4] > 64){ C.mask[i]=1; C.maskN++; } }
}
// Perfil de cada celular: resolución según memoria y velocidad (se ajusta solo)
function perfil(){
  const mem = navigator.deviceMemory || 4, lento = Number(localStorage.getItem('pxp-lento')||0);
  if(P.IOS) return {w:1440, h:1080};
  if(lento >= 2 || mem < 3) return {w:1280, h:960};
  if(mem >= 8 && !lento) return {w:4032, h:3024};          // 4:3 máximo (12 MP) en celulares con memoria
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
  if(!aviso && lente==='1'){ await zoomAuto(); if(C.zoom !== 1) aviso = `Zoom automático ${C.zoom}x para igualar la imagen de Blender.`; }
  $('#igLenteAviso').textContent = aviso;
  document.querySelectorAll('#igLentes button').forEach(b => b.classList.toggle('on', b.dataset.lente===lente));
  return true;
}
// Zoom automático: iguala el campo de visión de la cámara de Blender (focal equivalente) con la cámara principal (~26 mm)
async function zoomAuto(){
  C.zoom = 1;
  const s = C.s; if(!s || C.extra) return;
  const focal = s.optics?.focal_length_35mm_eq, base = M.global_capture_rules?.phone_main_focal_35mm || 26;
  const cap = C.track?.getCapabilities?.() || {};
  if(!focal || !cap.zoom || Math.abs(focal/base - 1) < 0.08) return;
  // Más cerrado que la principal: acerca (hasta 4x). Más abierto: aleja si el celular permite bajar de 1x (gran angular).
  const z = clamp(+(focal/base).toFixed(2), cap.zoom.min, Math.min(cap.zoom.max, 4));
  if(Math.abs(z - 1) < 0.05) return;
  try{ await esperar(C.track.applyConstraints({advanced:[{zoom:z}]}), 2000); C.zoom = z; }catch(_){}
}
// Enfoque al centro de la toma: punto de interés en el centro y reenfoque si la imagen sale borrosa estando quieto
async function reenfocar(){
  const cap = C.cap || {}; if(!C.track) return;
  const adv = {};
  if(cap.pointsOfInterest !== undefined || 'pointsOfInterest' in (C.track.getSettings?.()||{})) adv.pointsOfInterest = [{x:0.5, y:0.5}];
  if(cap.focusMode?.includes('single-shot')) adv.focusMode = 'single-shot';
  if(!Object.keys(adv).length) return;
  try{ await esperar(C.track.applyConstraints({advanced:[adv]}), 1500); await dormir(500); if(cap.focusMode?.includes('continuous')) await C.track.applyConstraints({advanced:[{focusMode:'continuous'}]}); }catch(_){}
}
// Enfoque, exposición y balance de blancos automáticos y continuos (donde el celular lo permite: casi todos los Android con Chrome)
async function ajustarImagen(){
  const cap = C.track?.getCapabilities?.() || {}, adv = {};
  if(cap.focusMode?.includes('continuous')) adv.focusMode = 'continuous';
  if(cap.exposureMode?.includes('continuous')) adv.exposureMode = 'continuous';
  if(cap.whiteBalanceMode?.includes('continuous')) adv.whiteBalanceMode = 'continuous';
  if(cap.torch) adv.torch = false;
  C.expo = cap.exposureCompensation || null; C.expoVal = 0; C.cap = cap; C.torch = false; C.oscuroDesde = 0;
  // Balance de blancos fijo por zona (exterior / interior): todas las fotos de la zona con el mismo color para Blender
  const wbZona = C.s && !C.extra ? leerLS('wb', {})[C.s.zone] : null;
  if(wbZona && cap.whiteBalanceMode?.includes('manual') && cap.colorTemperature){ adv.whiteBalanceMode = 'manual'; adv.colorTemperature = clamp(wbZona, cap.colorTemperature.min, cap.colorTemperature.max); }
  if(Object.keys(adv).length){ try{ await esperar(C.track.applyConstraints({advanced:[adv]}), 3000); }catch(_){ if(adv.colorTemperature){ delete adv.colorTemperature; adv.whiteBalanceMode='continuous'; try{ await esperar(C.track.applyConstraints({advanced:[adv]}), 3000); }catch(_){} } } }
  const st = C.track.getSettings?.() || {};
  C.ajustes = {w:st.width, h:st.height, enfoque:adv.focusMode||'—', exposicion:adv.exposureMode||'—', balance:adv.whiteBalanceMode||'—', balance_fijo_k: adv.colorTemperature||null};
}
// Medidor de luz con la imagen de la cámara: corrige la exposición si el celular lo permite y avisa al operador
let ultimoAjusteLuz = 0;
function medirLuz(g){
  let suma=0, quemado=0, oscuro=0; const n=g.length;
  for(let i=0;i<n;i+=4){ const x=g[i]; suma+=x; if(x>245) quemado++; else if(x<12) oscuro++; }
  const k=n/4, media=suma/k, pq=quemado/k, po=oscuro/k;
  // Recortes medidos sobre todos los píxeles (quemado > 250, negro < 10) para el semáforo y el índice
  let q2=0, o2=0; for(let i=0;i<n;i++){ const x=g[i]; if(x>250) q2++; else if(x<10) o2++; }
  C.recorte = {altas:q2/n*100, bajas:o2/n*100, media:media};
  let estado = 'buena', txt = 'Luz: buena';
  if(media < 45 || po > 0.35){ estado='poca'; txt='Luz: poca'; }
  else if(pq > 0.22 || media > 205){ estado='mucha'; txt='Luz: contraluz'; }
  $('#igLuz').textContent = txt; $('#igLuz').className = 'luz-'+estado;
  const ahora = performance.now();
  if(C.expo && estado!=='buena' && ahora-ultimoAjusteLuz > 900){
    ultimoAjusteLuz = ahora;
    const paso = C.expo.step || 0.33, nuevo = clamp(C.expoVal + (estado==='poca' ? paso*2 : -paso*2), Math.max(C.expo.min,-2), C.expo.max);
    if(nuevo !== C.expoVal){ C.expoVal = nuevo; C.track?.applyConstraints({advanced:[{exposureCompensation:nuevo}]}).catch(()=>{}); }
  }
  linterna(estado, ahora);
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
// Luz natural primero: la app sube la exposición. Solo si sigue muy oscuro 3 s (y la toma no es de luz natural:
// vitrales, rayos de sol o cielo) enciende la luz del celular. Queda marcado para que Blender no la use como iluminación.
const SOLO_NATURAL = ['stained_glass_dual','atmosphere_godrays','sky_clouds','sss_translucency'];
function linterna(estado, ahora){
  if(!C.cap?.torch || C.torch) return;
  const pr = C.seq ? C.seq.pasos[C.seq.k].proposito : (C.s ? propositoDe(C.s) : null);
  if(estado !== 'poca' || SOLO_NATURAL.includes(pr) || M?.global_capture_rules?.allow_phone_torch === false){ C.oscuroDesde = 0; return; }
  if(C.expo && C.expoVal < C.expo.max - 0.01) { C.oscuroDesde = 0; return; }   // primero agotar la exposición
  if(!C.oscuroDesde){ C.oscuroDesde = ahora; return; }
  if(ahora - C.oscuroDesde < 3000) return;
  C.torch = true;
  C.track?.applyConstraints({advanced:[{torch:true}]}).then(() => { P.toast('💡 Muy oscuro: encendí la luz del celular.'); P.decir('Está muy oscuro. Encendí la luz del celular.', true); }).catch(() => { C.torch = false; });
}
function ocultarFalla(){ const f=$('#igFalla'); if(f) f.hidden = true; $('#igcam').classList.remove('falla'); }
function apagarCamara(soltar=true){
  cancelAnimationFrame(C.raf);
  if(C.stream){ C.stream.getTracks().forEach(t=>t.stop()); C.stream = null; C.track = null; }
  if(soltar){ $('#igVid').srcObject = null; P.pantallaEncendida(false); ponerGiro(0); }
}
function ponerModo(m){
  C.modo = m; localStorage.setItem(K('modo'), m);
  document.querySelectorAll('[data-modo]').forEach(b => b.classList.toggle('on', b.dataset.modo===m));
  aplicarOpacidad();
}
function aplicarOpacidad(){
  const o = Number($('#igOpa').value)/100; $('#igOpaV').textContent = Math.round(o*100)+'%';
  localStorage.setItem(K('opa'), Math.round(o*100));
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

// ---------- Hiperrealismo: propósito de cada toma, secuencias, sol, nitidez y quietud ----------
const PROPOSITOS = ['geometry_parallax','pbr_ortho','pbr_grazing_sheen','stained_glass_dual','water_caustics','atmosphere_godrays','sky_clouds','cloth_drape','sss_translucency'];
// La Iglesia incluida (paquete 1.2, sin propósitos) recibe propósitos razonables; los paquetes nuevos traen capture_purpose
function propositoDe(s){
  if(PROPOSITOS.includes(s.capture_purpose)) return s.capture_purpose;
  if(PR?.id !== 'iglesia') return 'geometry_parallax';
  if(s.group==='interior_vitrales' || /vitral/i.test(s.title) && /cerca|detalle|ventana/i.test(s.title)) return 'stained_glass_dual';
  if(/^(I25|I26|I27|I28|I29|E15|E16|I20|I40|I23)$/.test(s.id)) return 'pbr_ortho';
  return 'geometry_parallax';
}
function materialDe(s){
  if(s.material_family) return s.material_family;
  const t = (s.title+' '+(s.instructions_es||'')).toLowerCase();
  if(/vitral/.test(t)) return 'stained_glass'; if(/retablo|dorad|pan de oro/.test(t)) return 'gold_leaf';
  if(/madera|banca|puerta|talla/.test(t)) return 'mahogany_wood'; if(/m[aá]rmol|piso/.test(t)) return 'marble_floor';
  if(/cer[aá]mic|azulej/.test(t)) return 'glazed_ceramic'; if(/agua|pila|fuente/.test(t)) return 'water';
  if(/tela|mantel|cortina|brocad/.test(t)) return 'brocade_cloth'; if(/vela|cera/.test(t)) return 'wax_marble_sss';
  if(/pintur|muro|pared|columna|cielo raso|b[oó]veda|c[uú]pula/.test(t)) return 'satin_paint';
  return 'concrete';
}
// Doble exposición (EV −2 y EV 0): vitrales y oro del retablo, o cuando el paquete lo pide
const bracketing = s => s.bracketing === 'dual_ev' || propositoDe(s)==='stained_glass_dual' || (PR?.id==='iglesia' && /^(I06|I25|I26|I27|I28)$/.test(s.id));
// Fotos de seguimiento después de la principal (el paquete puede definir capture_sequence; si no, según el propósito)
function secuenciaDe(s){
  if(Array.isArray(s.capture_sequence)) return s.capture_sequence.map((x,k) => ({clave:x.key||`s${k+2}`, titulo:x.title_es||'Otro ángulo', instruccion:x.instruction_es||'', proposito:x.capture_purpose||propositoDe(s), yaw:x.yaw_offset_deg??null, pitch:x.pitch_deg??null, video_s:x.video_seconds||0}));
  const pr = propositoDe(s), seq = s.sequence || (PR?.id==='iglesia' && s.id==='I29' ? 'relief_triad' : null);
  if(seq==='relief_triad') return [
    {clave:'relief_left', titulo:'Relieve: izquierda', instruccion:'Da 2 pasos a la izquierda y gira el celular hacia el relieve (unos 35°).', proposito:'geometry_parallax', yaw:-35},
    {clave:'relief_right', titulo:'Relieve: derecha', instruccion:'Ahora 2 pasos a la derecha del centro y gira hacia el relieve (unos 35°).', proposito:'geometry_parallax', yaw:35}];
  if(pr==='pbr_ortho') return [{clave:'sheen', titulo:'Brillo del material', instruccion:'Listo ✅ Ahora da 1 paso al lado y apunta al mismo punto para captar el brillo.', proposito:'pbr_grazing_sheen', yaw:40}];
  if(pr==='water_caustics') return [{clave:'water_80', titulo:'Agua desde arriba', instruccion:'Toca suave el agua y apunta desde arriba para captar las ondas y cáusticas.', proposito:'water_caustics', pitch:-80, video_s: s.zone==='exterior' ? 3 : 0}];
  if(pr==='cloth_drape') return [{clave:'cloth_close', titulo:'Tela de cerca', instruccion:'Acércate al bordado y tejido, a medio metro.', proposito:'cloth_drape'}];
  return [];
}
// Posición del sol (fórmulas de la NOAA, sin internet): elevación y azimut en grados
function sol(lat, lng, fecha=new Date()){
  const r = Math.PI/180, jd = fecha.getTime()/86400000 + 2440587.5, T = (jd-2451545)/36525;
  const L0 = (280.46646 + T*(36000.76983 + T*0.0003032)) % 360, Mm = 357.52911 + T*(35999.05029 - 0.0001537*T);
  const Cc = Math.sin(Mm*r)*(1.914602 - T*(0.004817+0.000014*T)) + Math.sin(2*Mm*r)*(0.019993-0.000101*T) + Math.sin(3*Mm*r)*0.000289;
  const lon = L0 + Cc - 0.00569 - 0.00478*Math.sin((125.04-1934.136*T)*r);
  const eps = 23 + (26 + (21.448 - T*(46.815 + T*(0.00059 - T*0.001813)))/60)/60 + 0.00256*Math.cos((125.04-1934.136*T)*r);
  const dec = Math.asin(Math.sin(eps*r)*Math.sin(lon*r))/r;
  const y = Math.tan(eps*r/2)**2, e = 0.016708634 - T*(0.000042037 + 0.0000001267*T);
  const eqt = 4/r*(y*Math.sin(2*L0*r) - 2*e*Math.sin(Mm*r) + 4*e*y*Math.sin(Mm*r)*Math.cos(2*L0*r) - 0.5*y*y*Math.sin(4*L0*r) - 1.25*e*e*Math.sin(2*Mm*r));
  const min = fecha.getUTCHours()*60 + fecha.getUTCMinutes() + fecha.getUTCSeconds()/60;
  let ha = (min + eqt + 4*lng)/4 - 180; if(ha < -180) ha += 360;
  const zen = Math.acos(clamp(Math.sin(lat*r)*Math.sin(dec*r) + Math.cos(lat*r)*Math.cos(dec*r)*Math.cos(ha*r), -1, 1))/r;
  let az = Math.atan2(Math.sin(ha*r), Math.cos(ha*r)*Math.sin(lat*r) - Math.tan(dec*r)*Math.cos(lat*r))/r + 180;
  return {elev: 90-zen, az: n360(az)};
}
const hhmm = (d=new Date()) => `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
const enRango = (a, b) => { const m = new Date(), x = m.getHours()*60+m.getMinutes(), [h1,m1]=a.split(':').map(Number), [h2,m2]=b.split(':').map(Number); return x >= h1*60+m1 && x <= h2*60+m2; };
function posSol(){
  const lat = gps?.lat ?? cal?.lat ?? M.project_info?.location?.lat ?? M.location?.lat, lng = gps?.lng ?? cal?.lng ?? M.project_info?.location?.lng ?? M.location?.lng;
  if(lat==null || lng==null) return null;
  const so = sol(lat, lng); so.local = cal ? n360(so.az - cal.norte) : null; return so;
}
// Semáforo de luz: ¿es buen momento para esta toma? Avisa en palabras simples; nunca bloquea por la hora.
function evaluarLuz(s){
  const pr = C.seq ? C.seq.pasos[C.seq.k].proposito : propositoDe(s), so = posSol(), rc = C.recorte || {altas:0, bajas:0, media:120};
  const interior = s.zone !== 'exterior';
  let cielo = interior ? 'interior_only' : (so && so.elev <= 0 ? 'overcast_diffuse' : rc.altas > 3 && (so?.elev ?? 30) > 15 ? 'clear_sun' : rc.altas < 1 && rc.media > 90 ? 'overcast_diffuse' : 'partly_cloudy');
  let nivel = 'optimal', msg = '🟢 Buena luz';
  if(rc.media < 45){ nivel = 'suboptimal_warned'; msg = interior ? '💡 Muy oscuro — enciende las luces cercanas' : '💡 Muy oscuro — espera más claridad o acércate un poco'; }
  else if(pr==='stained_glass_dual' || pr==='atmosphere_godrays'){
    const ideal = so ? so.elev >= 20 && so.elev <= 55 : (enRango('09:00','10:45') || enRango('14:30','16:30'));
    if(ideal){ msg = '✨ Sol entrando por los vitrales — ideal para capturar rayos de luz y color'; }
    else { nivel = 'acceptable'; msg = '🟡 Los rayos de sol se ven mejor de 9:00 a 10:45 o de 14:30 a 16:30'; }
  } else if(pr==='water_caustics'){ msg = '💧 Toca suave el agua y espera 1 segundo para capturar ondas y destellos'; nivel = rc.altas > 0.2 ? 'optimal' : 'acceptable'; }
  else if(['pbr_ortho','pbr_grazing_sheen','geometry_parallax','cloth_drape','sss_translucency'].includes(pr)){
    const suave = enRango('07:30','09:30') || enRango('16:00','17:15');
    if(!interior && (rc.altas > 3 || cielo==='clear_sun') && !suave && (so?.elev ?? 60) > 30){ nivel = 'suboptimal_warned'; msg = '☀️ Luz muy fuerte — si puedes, toma esta foto con luz más suave o más tarde'; }
    else if(rc.altas > 4){ nivel = 'acceptable'; msg = pr.startsWith('pbr') ? '🟡 Hay brillos quemados: muévete un poco para quitarlos' : '🟡 Hay zonas quemadas por la luz'; }
    else if(suave || cielo==='overcast_diffuse' || interior){ msg = '🟢 Luz pareja: buen momento'; }
  } else if(pr==='sky_clouds'){ msg = cielo==='partly_cloudy' ? '🟢 Cielo con nubes: ideal' : '🟡 Mejor con algunas nubes'; nivel = cielo==='partly_cloudy' ? 'optimal' : 'acceptable'; }
  return {nivel, msg, cielo, so, pr};
}
// Consejo de hora para la tarjeta de la siguiente toma
function consejoHora(s){
  const pr = propositoDe(s);
  if(pr==='stained_glass_dual' || pr==='atmosphere_godrays') return '<b>Luz:</b> mejor con sol, de 9:00 a 10:45 (vitrales del este y cúpula) o de 14:30 a 16:30 (oeste).';
  if(pr.startsWith('pbr') && s.zone==='exterior') return '<b>Luz:</b> mejor luz pareja: nublado, o de 7:30 a 9:30 y de 16:00 a 17:15.';
  if(pr==='water_caustics') return '<b>Agua:</b> toca suavemente el agua antes de la foto para que se vean los reflejos.';
  return '';
}
// Nitidez: varianza del laplaciano en el centro de la imagen (bajo = movida o desenfocada)
function laplaciano(g){
  let s1=0, s2=0, n=0;
  for(let y=MH*0.25|0; y<MH*0.75; y++) for(let x=MW*0.25|0; x<MW*0.75; x++){
    const i=y*MW+x, v = 4*g[i]-g[i-1]-g[i+1]-g[i-MW]-g[i+MW]; s1+=v; s2+=v*v; n++;
  }
  const m = s1/n; return s2/n - m*m;
}
// Quietud: giroscopio en grados por segundo (promediado)
let giro = null;
addEventListener('devicemotion', e => { const r = e.rotationRate; if(!r || r.alpha==null) return; const v = Math.hypot(r.alpha||0, r.beta||0, r.gamma||0); giro = giro==null ? v : giro*0.7 + v*0.3; });
const minLap = () => M?.global_capture_rules?.min_sharpness_laplacian ?? 40;
const maxGiro = () => M?.global_capture_rules?.max_gyro_deg_s ?? 3;
// Pregunta de adornos u obstáculos al entrar a ciertos grupos (Iglesia: presbiterio y altar)
function gruposOclusion(){ return M.occlusion_check_groups || (PR.id==='iglesia' ? ['interior_presbiterio'] : []); }
function preguntarOclusion(s, i){
  if(!gruposOclusion().includes(s.group) || s.group in oclusion) return false;
  actual = i; P.go('iglesia'); pintar();
  const g = (M.groups||[]).find(x=>x.id===s.group);
  $('#igOcluTxt').textContent = M.occlusion_question_es || (PR.id==='iglesia' || /altar|presbiterio|retablo/i.test(g?.label||'') ? '¿Hay adornos temporales, árboles o escaleras tapando el altar?' : `¿Hay adornos temporales, escaleras o gente tapando esta zona (${g ? g.label.split('—').pop().trim().toLowerCase() : s.group})?`);
  $('#igOclu').hidden = false; $('#igOclu').dataset.grupo = s.group; $('#igOclu').dataset.i = i;
  $('#igOclu').scrollIntoView({behavior:'smooth', block:'center'});
  P.decir($('#igOcluTxt').textContent, true);
  return true;
}
function responderOclusion(si){
  const box = $('#igOclu'), g = box.dataset.grupo, i = Number(box.dataset.i);
  oclusion[g] = si; guardarLS('oclusion', oclusion); box.hidden = true;
  if(si){
    // Primero las tomas laterales en ángulo del grupo: ven detrás de los adornos
    const lat = SH.map((x,k)=>({x,k})).filter(o => o.x.group===g && !hecha(o.x.id) && (/costado|lateral|izquierd|derech|ala/i.test(o.x.title)));
    if(lat.length){ P.toast('Empezamos por las tomas de costado: se ve mejor detrás de los adornos.'); abrirCamara(lat[0].k); return; }
  }
  abrirCamara(i);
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
  C.lap = laplaciano(g);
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
  if(C.capturando) return;
  if(C.seq){ bucleSecuencia(t, p); return; }
  // Encaje cada ~200 ms (iPhone 280 ms)
  if(t - C.ultimo < (C.ritmo || (P.IOS ? 280 : 200))) return;
  C.ultimo = t;
  const t0 = performance.now();
  const edge = encaje();
  const dur = performance.now() - t0;                     // celular lento: calcular menos seguido para no congelar la pantalla
  C.durMedia = (C.durMedia || dur)*0.8 + dur*0.2;
  if(C.durMedia > 70 && (C.ritmo||0) < 700){ C.ritmo = Math.min(700, Math.round(C.durMedia*5)); localStorage.setItem('pxp-lento', String(Math.min(3, Number(localStorage.getItem('pxp-lento')||0)+1))); }
  if(edge == null){ $('#igPill').textContent = 'Preparando cámara…'; return; }
  const L = C.evalLuz = evaluarLuz(s); pintarSemaforo(L);
  let orient;
  if(dYaw!=null && dPitch!=null) orient = 100*clamp(1-Math.abs(dYaw)/(R.heading_tolerance_deg*3),0,1)*0.6 + 100*clamp(1-Math.abs(dPitch)/(R.pitch_tolerance_deg*3),0,1)*0.4;
  else if(dPitch!=null) orient = 100*clamp(1-Math.abs(dPitch)/(R.pitch_tolerance_deg*3),0,1);
  else orient = 50;
  const total = 0.65*edge + 0.35*orient;
  C.metr = {total_score_pct:r1(total), edge_match_pct:r1(edge), orientation_match_pct:r1(orient), delta_yaw_deg:dYaw!=null?r1(dYaw):null, delta_pitch_deg:dPitch!=null?r1(dPitch):null, roll_deg:roll!=null?r1(roll):null};
  const min = s.guidance.min_alignment_score_pct, nivel = roll!=null && Math.abs(roll) <= R.roll_tolerance_deg;
  const nitida = (C.nitidez ?? 99) >= 16 && (C.lap ?? 999) >= minLap(), luzOk = C.luz !== 'poca', quieto = giro==null || giro <= maxGiro();
  C.metr.sharpness = C.lap!=null ? r1(C.lap) : null; C.metr.gyro = giro!=null ? r1(giro) : null;
  if((C.lap ?? 999) < minLap() && (giro==null || giro <= maxGiro()) && t - (C.ultReenfoque||0) > 2500){ C.ultReenfoque = t; reenfocar(); }
  const ok = total >= min && nivel && nitida && luzOk && quieto;
  $('#igPct').textContent = Math.round(total)+'%';
  $('#igRingFg').style.strokeDashoffset = 264*(1-clamp(total/100,0,1));
  $('#igRing').classList.toggle('ok', total>=min); $('#igStage').classList.toggle('ok', ok);
  const est = $('#igEstado'); est.classList.toggle('ok', ok);
  let consejo;
  if(!nivel) consejo = 'Endereza el celular: la línea amarilla debe quedar recta';
  else if(!quieto && total >= min) consejo = '✋ Mantén quieto el celular…';
  else if(!nitida && total >= min) consejo = '✋ Mantén quieto el celular…';
  else if(!luzOk && total >= min) consejo = 'Poca luz: espera a que la cámara aclare o busca más luz';
  else if(dPitch!=null && Math.abs(dPitch) > R.pitch_tolerance_deg) consejo = dPitch < 0 ? 'Inclina el celular hacia arriba' : 'Inclina el celular hacia abajo';
  else if(dYaw!=null && Math.abs(dYaw) > R.heading_tolerance_deg) consejo = dYaw > 0 ? 'Gira un poco a la izquierda' : 'Gira un poco a la derecha';
  else if(!ok && C.luz==='poca') consejo = 'Poca luz: busca más luz o espera a que la cámara se ajuste';
  else if(!ok && C.luz==='mucha') consejo = 'Contraluz: evita el sol de frente';
  else if(!ok) consejo = 'Acércate o aléjate hasta que los bordes coincidan';
  else consejo = $('#igAuto').checked ? (bracketing(s) ? '✨ Capturando colores y sombras…' : 'Quieto… tomando la foto') : 'Bien. Toca el botón para tomar la foto';
  est.textContent = ok ? `✓ ${consejo}` : consejo;
  $('#igPill').textContent = ok ? `Encaje ${Math.round(total)}% · quieto` : `${s.id} · encaje ${Math.round(total)}%`;
  if(ok && $('#igAuto').checked){
    if(!C.okDesde) C.okDesde = t;
    if(t - C.okDesde >= (bracketing(s) ? 1200 : (R.steady_hold_ms||650))) disparar('auto');
  } else C.okDesde = 0;
}
function pintarSemaforo(L){
  const el = $('#igSem'); if(!el) return;
  el.textContent = L.msg; el.className = 'igsem ' + (L.nivel==='optimal' ? 'v' : L.nivel==='acceptable' ? 'a' : 'r');
}
// Fotos de seguimiento: sin imagen de Blender; se guía por ángulo (si hay brújula), quietud y nitidez
function bucleSecuencia(t, p){
  if(t - C.ultimo < (C.ritmo || (P.IOS ? 280 : 200))) return;
  C.ultimo = t;
  const paso = C.seq.pasos[C.seq.k];
  encaje();                                               // calcula luz, nitidez y recortes (sin máscara devuelve null)
  if(!C.mask){ const v=$('#igVid'); if(v.videoWidth){ const F=fuente(360); if(!C.cv){ C.cv=document.createElement('canvas'); C.cv.width=MW; C.cv.height=MH; C.cx=C.cv.getContext('2d',{willReadFrequently:true}); C.buf=new Float32Array(MW*MH);} C.cx.drawImage(F.img,0,0,MW,MH); const d=C.cx.getImageData(0,0,MW,MH).data; for(let i=0,j=0;i<MW*MH;i++,j+=4) C.buf[i]=d[j]*0.299+d[j+1]*0.587+d[j+2]*0.114; C.luz=medirLuz(C.buf); C.lap=laplaciano(C.buf); } }
  const L = C.evalLuz = evaluarLuz(C.s); pintarSemaforo(L);
  let dYaw = null, dPitch = null;
  if(paso.yaw!=null && p && brujulaReal() && C.seq.rumboBase!=null) dYaw = P.norm180(p.rumbo - n360(C.seq.rumboBase + paso.yaw));
  if(paso.pitch!=null && p) dPitch = p.pitch - paso.pitch;
  const angOk = (dYaw==null || Math.abs(dYaw) <= 12) && (dPitch==null || Math.abs(dPitch) <= 12);
  const nitida = (C.lap ?? 999) >= minLap(), quieto = giro==null || giro <= maxGiro(), luzOk = C.luz !== 'poca';
  const ok = angOk && nitida && quieto && luzOk;
  C.metr = {total_score_pct:null, edge_match_pct:null, orientation_match_pct:null, delta_yaw_deg:dYaw!=null?r1(dYaw):null, delta_pitch_deg:dPitch!=null?r1(dPitch):null, roll_deg:p?r1(p.roll):null, sharpness:C.lap!=null?r1(C.lap):null, gyro:giro!=null?r1(giro):null};
  let consejo;
  if(dPitch!=null && Math.abs(dPitch) > 12) consejo = dPitch < 0 ? 'Inclina el celular hacia arriba' : 'Inclina el celular más hacia abajo';
  else if(dYaw!=null && Math.abs(dYaw) > 12) consejo = dYaw > 0 ? `Gira a la izquierda ${Math.round(Math.abs(dYaw))}°` : `Gira a la derecha ${Math.round(Math.abs(dYaw))}°`;
  else if(!quieto || !nitida) consejo = '✋ Mantén quieto el celular…';
  else if(!luzOk) consejo = '💡 Falta luz';
  else consejo = $('#igAuto').checked ? 'Quieto… tomando la foto' : 'Bien. Toca el botón';
  const est = $('#igEstado'); est.classList.toggle('ok', ok); est.textContent = (ok?'✓ ':'') + consejo;
  $('#igStage').classList.toggle('ok', ok);
  $('#igPill').textContent = `${paso.titulo}${dYaw==null && paso.yaw!=null ? ' · sin brújula: hazlo a ojo' : ''}`;
  if(ok && $('#igAuto').checked){ if(!C.okDesde) C.okDesde = t; if(t - C.okDesde >= 900) disparar('auto'); }
  else C.okDesde = 0;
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
const dormir = ms => new Promise(r => setTimeout(r, ms));
// Un cuadro 4:3 en JPEG 0,95. Con Chrome en Android y memoria suficiente usa la foto completa del sensor (takePhoto).
async function cuadro(){
  const v = $('#igVid');
  if(!C.rot && !P.IOS && (navigator.deviceMemory||4) >= 6 && typeof ImageCapture !== 'undefined' && C.track && !C.sinTake){
    try{
      const ic = new ImageCapture(C.track), b0 = await esperar(ic.takePhoto(), 5000);
      const bm = await createImageBitmap(b0);
      let w=bm.width, h=Math.round(w*3/4); if(h>bm.height){ h=bm.height; w=Math.round(h*4/3); }
      if(Math.max(w,h) >= Math.max(v.videoWidth, v.videoHeight)){
        const c = document.createElement('canvas'); c.width=w; c.height=h;
        c.getContext('2d').drawImage(bm, (bm.width-w)/2, (bm.height-h)/2, w, h, 0, 0, w, h); bm.close?.();
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95)); c.width = c.height = 0;
        if(blob) return {blob, w, h, fuente:'sensor'};
      } else bm.close?.();
    }catch(_){ C.sinTake = true; }                       // este celular no lo permite: se usa el video
  }
  const F = fuente(4096), vw=F.w, vh=F.h;
  let w=vw, h=Math.round(vw*3/4); if(h>vh){ h=vh; w=Math.round(vh*4/3); }                    // 4:3 sin deformar
  const c = document.createElement('canvas'); c.width=w; c.height=h;
  c.getContext('2d').drawImage(F.img, (vw-w)/2, (vh-h)/2, w, h, 0, 0, w, h);
  if(F.img !== v){ F.img.width = F.img.height = 0; }
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', P.IOS ? 0.9 : 0.95));
  c.width = c.height = 0;
  return {blob, w, h, fuente:'video'};
}
// Telemetría de la cámara en el momento de la foto (lo que el celular deja leer)
function telemetria(ev){
  const st = C.track?.getSettings?.() || {}, rc = C.recorte || {};
  return {iso: st.iso ?? null, shutter_speed_s: st.exposureTime ? +(st.exposureTime/10000).toFixed(5) : null, ev_bias: ev ?? C.expoVal ?? 0,
    white_balance_kelvin: st.colorTemperature ?? C.ajustes?.balance_fijo_k ?? null, sharpness_laplacian_score: C.lap!=null ? r1(C.lap) : null,
    motion_blur_detected: (C.lap ?? 999) < minLap() || (giro ?? 0) > maxGiro(), highlight_clipping_pct: rc.altas!=null ? r1(rc.altas) : null,
    shadow_clipping_pct: rc.bajas!=null ? r1(rc.bajas) : null, gyro_stability_deg_s: giro!=null ? r1(giro) : null,
    phone_torch_used: !!C.torch, zoom_factor: C.zoom || 1};
}
async function enfocarUnaVez(){
  if(!C.cap?.focusMode?.includes('single-shot')) return;
  try{ await esperar(C.track.applyConstraints({advanced:[{focusMode:'single-shot'}]}), 1500); await dormir(450); }catch(_){}
}
async function ponerEV(ev){
  if(C.expo){ try{ await esperar(C.track.applyConstraints({advanced:[{exposureCompensation: clamp(ev, C.expo.min, C.expo.max)}]}), 1500); await dormir(700); return 'exposure_compensation'; }catch(_){} }
  if(C.cap?.exposureMode?.includes('manual') && C.cap.exposureTime){
    try{
      const base = C.expBase ??= (C.track.getSettings().exposureTime || C.cap.exposureTime.max/8);
      await esperar(C.track.applyConstraints({advanced:[{exposureMode:'manual', exposureTime: clamp(base*Math.pow(2,ev), C.cap.exposureTime.min, C.cap.exposureTime.max)}]}), 1500); await dormir(700); return 'exposure_time';
    }catch(_){}
  }
  return null;
}
async function disparar(modo){
  if(C.tomando) return; C.tomando = true; C.capturando = true;
  const v = $('#igVid'); if(!v.videoWidth){ C.tomando=false; C.capturando=false; return; }
  const mat = !C.extra ? materialDe(C.s) : null;
  const doble = !C.extra && !C.seq && (bracketing(C.s) || ((mat==='gold_leaf' || mat==='stained_glass') && (C.recorte?.altas ?? 0) > 4));
  const telem0 = telemetria(), luz0 = C.evalLuz || null, metr = C.metr, p = pose();
  // Balance de blancos de la zona: la primera foto lo fija para las siguientes
  if(!C.extra){ const wb = leerLS('wb', {}), k = C.track?.getSettings?.().colorTemperature; if(k && !wb[C.s.zone]){ wb[C.s.zone] = k; guardarLS('wb', wb); } }
  await enfocarUnaVez();
  const flash = () => { const f = $('#igFlash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); navigator.vibrate?.(60); };
  let principal, evm2 = null, bracket = null;
  if(doble){
    $('#igEstado').textContent = '✨ Capturando colores y sombras…'; $('#igPill').textContent = '✨ Capturando colores y sombras… quieto';
    bracket = await ponerEV(-2);
    if(bracket){ evm2 = await cuadro(); flash(); evm2.telem = telemetria(-2); await ponerEV(0); }
  }
  principal = await cuadro(); flash();
  if(C.cap?.focusMode?.includes('continuous')) C.track?.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
  pendiente = {blob:principal.blob, w:principal.w, h:principal.h, fuenteFoto:principal.fuente, modo, s:C.s, extra:C.extra, seq:C.seq ? {...C.seq} : null, metr, pose:p, gps:gps?{...gps}:null, lente:C.lente, t:new Date().toISOString(),
    telem: telem0, evalLuz: luz0, evm2: evm2 ? {blob:evm2.blob, w:evm2.w, h:evm2.h, telem:evm2.telem} : null, bracket: doble ? (bracket || 'unsupported') : null};
  C.capturando = false;
  apagarCamara(true);
  revisar();
}
function revisar(){
  const r = pendiente, url = URL.createObjectURL(r.blob);
  P.go('igrev');
  $('#igRevFoto').src = url;
  $('#igRevOver').src = A(r.s.assets.reference_render);
  $('#igRevOver').hidden = r.extra || !!r.seq;
  $('#igRevOpa').parentElement && ($('#igRevOpa').hidden = r.extra);
  document.querySelector('label[for=igRevOpa]').hidden = r.extra;
  $('#igRevOver').style.opacity = $('#igRevOpa').value/100;
  $('#igRevTit').textContent = r.extra ? 'Foto extra' : r.seq ? `${r.s.id} · ${r.seq.pasos[r.seq.k].titulo}` : `${r.s.id} · ${r.s.title}`;
  $('#igRevPct').textContent = r.extra ? 'elige qué detalle es' : r.seq ? 'foto de seguimiento' : `encaje ${Math.round(r.metr?.total_score_pct||0)}%${r.evm2 ? ' · 2 exposiciones' : r.bracket==='unsupported' ? ' · 1 exposición (el celular no permite 2)' : ''}`;
  $('#igTags').hidden = !r.extra;
  const pr = r.extra ? null : (r.seq ? r.seq.pasos[r.seq.k].proposito : propositoDe(r.s));
  $('#igFx').hidden = !pr || !['atmosphere_godrays','stained_glass_dual','sss_translucency'].includes(pr);
  $('#igFxIncienso').checked = false; $('#igFxRayos').checked = false;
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
  const seqPaso = r.seq ? r.seq.pasos[r.seq.k] : null;
  const rec = {
    proyecto: PR.id, tipo: r.extra ? 'extra' : r.seq ? 'secuencia' : 'toma', shot_id: r.extra ? null : r.s.id, nearest_shot_id: r.extra ? $('#igNear').value : null,
    seq_key: seqPaso?.clave || null, pair_group_id: r.seq ? r.seq.grupo : null, proposito: r.extra ? null : (seqPaso?.proposito || propositoDe(r.s)),
    telem: r.telem || null, eval_luz: r.evalLuz ? {nivel:r.evalLuz.nivel, cielo:r.evalLuz.cielo, elev:r.evalLuz.so?r1(r.evalLuz.so.elev):null, az:r.evalLuz.so?r1(r.evalLuz.so.az):null, hora:hhmm(new Date(r.t))} : null,
    fx: {incienso: $('#igFxIncienso').checked, rayos: $('#igFxRayos').checked}, bracket: r.bracket, evm2: r.evm2 || null, fuente_foto: r.fuenteFoto || null,
    tag: r.tag || null, nota: r.extra ? $('#igNota').value.trim() : '', modo: r.modo, t: r.t, w: r.w, h: r.h, lente: r.lente === '0.5' ? '0.5x' : '1x', camara: C.ajustes || null, luz: C.luz || null,
    metrics: r.metr || {total_score_pct:0}, pose: r.pose ? {rumbo:r1(r.pose.rumbo), pitch:r1(r.pose.pitch), roll:r1(r.pose.roll)} : null,
    gps: r.gps, local: loc ? {x:r1(loc.x), y:r1(loc.y)} : null, blob: r.blob,
  };
  const nuevoId = await P.req(store('readwrite').add(rec));
  URL.revokeObjectURL($('#igRevFoto').src);
  pendiente = null;
  if(!r.extra){ saltadas.delete(r.s.id); guardarLS('saltadas', [...saltadas]); }
  await leerTomas();
  // ¿Siguen fotos de seguimiento (par PBR, relieve, agua...)?
  if(!r.extra){
    const pasos = r.seq ? r.seq.pasos : secuenciaDe(r.s), k = r.seq ? r.seq.k+1 : 0;
    if(k < pasos.length){
      const grupo = r.seq ? r.seq.grupo : `${r.s.id}_${nuevoId}`;
      if(!r.seq){ rec.pair_group_id = grupo; rec.id = nuevoId; await P.req(store('readwrite').put(rec)); }
      P.toast(`Bien. Ahora: ${pasos[k].titulo}.`);
      const seq = {pasos, k, grupo, rumboBase: r.seq ? r.seq.rumboBase : (r.pose?.rumbo ?? null)};
      setTimeout(() => abrirCamara(SH.indexOf(r.s), false, seq), 300);
      if(pasos[k-1]?.video_s) {}                         // (reservado)
      return;
    }
    if(r.seq && r.seq.pasos[r.seq.k].video_s) await grabarVideo(r.s, r.seq);
  }
  if(!r.extra && !r.seq && await ofrecerAmbiente(r)) return;
  const i = siguientePendiente(r.extra || r.seq ? actual+(r.seq?1:0) : actual+1);
  P.toast(r.extra ? 'Foto extra guardada.' : `${r.s.id} lista.`);
  if(i >= 0 && !r.extra){ actual = i; P.go('iglesia'); pintar(); setTimeout(() => abrirCamara(i), 350); }   // sigue con la próxima toma
  else { if(i>=0) actual=i; P.go('iglesia'); pintar(); }
  subirIglesia();
}
function repetir(){ if(!pendiente) return; const {s, extra, seq} = pendiente; URL.revokeObjectURL($('#igRevFoto').src); pendiente = null; abrirCamara(SH.indexOf(s), extra, seq); }
// Video corto del agua (3 s) para las cáusticas de exteriores: se graba al final de la secuencia, si el celular lo permite
async function grabarVideo(s, seq){
  if(typeof MediaRecorder === 'undefined') return;
  if(!confirmarSimple(`¿Grabar 3 segundos del agua? Toca el agua suavemente y apunta como en la última foto.`)) return;
  try{
    await encenderCamara('1'); P.go('igcam'); $('#igPill').textContent = '🎥 Grabando 3 segundos…';
    const rec = new MediaRecorder(C.stream), partes = [];
    rec.ondataavailable = e => e.data.size && partes.push(e.data);
    const fin = new Promise(r => rec.onstop = r); rec.start(); await dormir(3000); rec.stop(); await fin;
    const blob = new Blob(partes, {type: rec.mimeType || 'video/webm'});
    await P.req(store('readwrite').add({proyecto:PR.id, tipo:'video', shot_id:s.id, pair_group_id:seq.grupo, seq_key:'water_video_3s', proposito:'water_caustics', t:new Date().toISOString(), blob, mime:blob.type, metrics:{}}));
    P.toast('Video guardado.');
  }catch(_){ P.toast('No se pudo grabar el video en este celular.'); }
  finally{ apagarCamara(true); }
}
const confirmarSimple = txt => window.confirm(txt);
// Rayos de luz en la nave / cielo sobre el sitio: 1 foto rápida extra cuando el sol lo permite (una vez por sesión)
async function ofrecerAmbiente(r){
  const L = r.evalLuz, ya = leerLS('ambiente', {}), interior = r.s.zone !== 'exterior';
  const clave = interior ? 'godrays' : 'sky';
  if(ya[clave] || !L?.so) return false;
  const rayos = interior && L.so.elev >= 20 && L.so.elev <= 55 && L.cielo !== 'overcast_diffuse';
  const cielo = !interior && L.so.elev > 5 && (L.cielo === 'partly_cloudy' || L.cielo === 'clear_sun');
  if(!rayos && !cielo) return false;
  ya[clave] = true; guardarLS('ambiente', ya);
  const paso = rayos ? {clave:'godrays', titulo:'Rayos de luz en la nave', instruccion:'Hay sol entrando: apunta a los rayos de luz en la nave, sin el sol directo en la foto.', proposito:'atmosphere_godrays'}
                     : {clave:'sky', titulo:'Cielo sobre la iglesia', instruccion:'Apunta al cielo sobre el edificio, con un poco del techo abajo.', proposito:'sky_clouds', pitch:35};
  P.toast(`Buen momento: ${paso.titulo}.`);
  setTimeout(() => abrirCamara(SH.indexOf(r.s), false, {pasos:[paso], k:0, grupo:`${clave}_${Date.now()}`, rumboBase:r.pose?.rumbo ?? null, ambiente:true}), 300);
  return true;
}

// ---------- Exportar: capturas_iglesia_retorno.zip ----------
function nombreToma(r, v){ return r.evm2 ? `${r.shot_id}__Cam_Foto_${r.shot_id}__EV0${v>1?`__v${v}`:''}.jpg` : `${r.shot_id}__Cam_Foto_${r.shot_id}__${Math.round(r.metrics.total_score_pct)}pct${v>1?`__v${v}`:''}.jpg`; }
function nombreSeq(r, v){ return `${r.shot_id}__${r.seq_key}${v>1?`__v${v}`:''}.${r.tipo==='video' ? (/mp4/.test(r.mime||'')?'mp4':'webm') : 'jpg'}`; }
// Metadatos para que Blender logre hiperrealismo (capture_index v2.0)
function metaHiper(r, s){
  const pr = r.proposito || (s ? propositoDe(s) : 'geometry_parallax'), so = r.eval_luz;
  return {
    capture_purpose: pr, pair_group_id: r.pair_group_id || null,
    solar_eval: {local_time_hhmm: so?.hora || hhmm(new Date(r.t)), sun_elevation_deg: so?.elev ?? null, sun_azimuth_deg: so?.az ?? null,
      sky_condition: so?.cielo || (s?.zone==='exterior' ? 'partly_cloudy' : 'interior_only'), lighting_suitability: so?.nivel || 'acceptable'},
    camera_optical_telemetry: r.telem || null,
    surface_and_effects_tags: {material_family: s ? materialDe(s) : null, visible_paint_or_varnish_sheen: pr==='pbr_grazing_sheen',
      visible_volumetric_sunbeams: !!r.fx?.rayos, visible_water_caustics: pr==='water_caustics', visible_sss_translucency: pr==='sss_translucency',
      visible_particles_or_incense: !!r.fx?.incienso, seasonal_or_crowd_occlusion: s && s.group in oclusion ? !!oclusion[s.group] : false,
      reference_scale_cm: s?.reference_scale_cm ?? M.reference_scale_cm ?? null},
  };
}
function nombreExtra(r, k){ return `X${P.pad(k,2)}__${r.tag}__${r.nearest_shot_id}.jpg`; }
function luz(r){ return r.shot_id && porId[r.shot_id]?.zone==='interior' ? 'interior_lights_on' : 'daylight_clear'; }
async function indice(){
  const todas = (await P.req(store('readonly').getAll())).filter(esDelProyecto);
  const porShot = {}, extras = [], seqs = [];
  todas.forEach(r => r.tipo==='extra' ? extras.push(r) : (r.tipo==='secuencia' || r.tipo==='video') ? seqs.push(r) : (porShot[r.shot_id] ||= []).push(r));
  const captures = [], vectors = [], archivos = [];
  for(const s of SH){
    const lista = (porShot[s.id]||[]).sort((a,b)=>a.id-b.id); if(!lista.length) continue;
    const mejor = lista.reduce((m,x) => x.metrics.total_score_pct > m.metrics.total_score_pct ? x : m);
    lista.forEach((r, k) => {
      const file = `photos/${s.zone}/${nombreToma(r, k+1)}`, best = r===mejor;
      archivos.push({file, r});
      let fileEvm2 = null;
      if(r.evm2){ fileEvm2 = `photos/${s.zone}/${r.shot_id}__Cam_Foto_${r.shot_id}__EVm2${k>0?`__v${k+1}`:''}.jpg`; archivos.push({file:fileEvm2, r, blob:r.evm2.blob}); }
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
        exposure_bracket: r.evm2 ? {method: r.bracket, files: {ev_minus2: fileEvm2, ev0: file}, ev_minus2_telemetry: r.evm2.telem || null} : (r.bracket ? {method:'unsupported', files:{ev0:file}} : null),
        photo_source: r.fuente_foto || 'video',
        blender_hyperrealism_meta: metaHiper(r, s),
      });
      if(best){
        const p = s.position_local_m, o = s.orientation_local_deg, m = r.metrics, W=SITIO.W, L=SITIO.L, Z=SITIO.Z;
        vectors.push({id:s.id, blender_camera:s.blender_camera_name, file, zone:s.zone, group:s.group,
          pose_vector_12d:[p.x, p.y, p.z, o.yaw_from_church_north, o.pitch, m.roll_deg ?? 0, s.optics.hfov_deg, s.optics.vfov_deg, s.distance_to_target_m, m.total_score_pct, m.delta_yaw_deg ?? 0, m.delta_pitch_deg ?? 0],
          normalized_pose_vec:[+(p.x/W).toFixed(3), +(p.y/L).toFixed(3), +(p.z/Z).toFixed(3), +(o.yaw_from_church_north/360).toFixed(3), +(o.pitch/90).toFixed(3), +((m.roll_deg??0)/90).toFixed(3)],
          semantic_text: `${s.zone==='exterior'?'Exterior':'Interior'} ${s.title}: ${s.instructions_es} Cámara ${s.blender_camera_name} a ${Math.round(s.distance_to_target_m||0)} m del objetivo, lente ${r.lente} ${s.optics?.focal_length_35mm_eq}mm, encaje ${m.total_score_pct}%. Propósito ${propositoDe(s)}, material ${materialDe(s)}.`});
      }
    });
  }
  const cuentaSeq = {};
  const sequence_captures = seqs.sort((a,b)=>a.id-b.id).map(r => {
    const s = porId[r.shot_id], k = cuentaSeq[r.shot_id+r.seq_key] = (cuentaSeq[r.shot_id+r.seq_key]||0)+1;
    const file = `photos/${s?.zone||'interior'}/${nombreSeq(r, k)}`; archivos.push({file, r});
    return {capture_uid:`seq_${r.shot_id}_${r.seq_key}_${P.pad(k,2)}`, shot_id:r.shot_id, sequence_key:r.seq_key, media: r.tipo==='video' ? 'video' : 'photo', file_path:file, captured_at_iso:r.t,
      image_resolution: r.w ? {width:r.w, height:r.h, aspect_ratio:'4:3'} : null,
      pose_measured: {compass_heading_deg:r.pose?.rumbo??null, pitch_deg:r.pose?.pitch??null, roll_deg:r.pose?.roll??null, gps: r.gps ? {lat:r.gps.lat, lng:r.gps.lng, accuracy_m:r1(r.gps.acc)} : null},
      guidance_deltas: r.metrics ? {delta_yaw_deg:r.metrics.delta_yaw_deg??null, delta_pitch_deg:r.metrics.delta_pitch_deg??null} : null,
      blender_hyperrealism_meta: metaHiper(r, s)};
  });
  const extra_details = extras.sort((a,b)=>a.id-b.id).map((r,k) => {
    const file = `photos/extras/${nombreExtra(r, k+1)}`; archivos.push({file, r});
    return {capture_uid:`extra_${P.pad(k+1,3)}`, file_path:file, detail_tag:r.tag, nearest_shot_id:r.nearest_shot_id, zone:porId[r.nearest_shot_id]?.zone||'interior',
      use_as_pbr_texture: ['piso','techo','fachada','columna','puerta'].includes(r.tag),
      pose_measured:{compass_heading_deg:r.pose?.rumbo??null, pitch_deg:r.pose?.pitch??null, roll_deg:r.pose?.roll??null}, photographer_note:r.nota||'',
      blender_hyperrealism_meta: metaHiper({...r, proposito: ['piso','techo','fachada','columna','puerta'].includes(r.tag) ? 'pbr_ortho' : 'geometry_parallax'}, porId[r.nearest_shot_id])};
  });
  const best = captures.filter(c=>c.is_best_take);
  const idx = {
    return_schema_version:'2.0.0', project_id: PR.id, project_title: PR.titulo, source_pack_project:M.project, source_pack_schema: M.schema_version || null, exported_at_iso:new Date().toISOString(),
    device_info:{platform:plataforma(), user_agent:navigator.userAgent, screen_aspect:'4:3'},
    church_gps_calibration: cal ? {origin_lat: localAGps(0,0)?.lat ?? null, origin_lng: localAGps(0,0)?.lng ?? null, church_north_bearing_deg: r1(cal.norte), calibrated_at_iso: cal.t,
      reference_point: `${REF.nombre} (x=${REF.x}, y=${REF.y})`, reference_lat: cal.lat, reference_lng: cal.lng, gps_accuracy_m: r1(cal.acc), true_north_compass: !!cal.brujula} : null,
    site_conditions: {seasonal_or_crowd_occlusion_by_group: oclusion, white_balance_kelvin_by_zone: leerLS('wb', {})},
    summary:{total_manifest_shots:SH.length, captured_unique_shots:best.length, extra_detail_photos:extra_details.length, sequence_captures:sequence_captures.length,
      avg_alignment_score_pct: best.length ? r1(best.reduce((s,c)=>s+c.alignment_metrics.total_score_pct,0)/best.length) : 0},
    captures, sequence_captures, extra_details,
  };
  return {idx, vectors, archivos};
}
async function exportar(){
  const b = $('#igExport'); b.disabled = true; const t0 = b.textContent; b.textContent = 'Preparando ZIP…';
  try{
    const {idx, vectors, archivos} = await indice();
    if(!archivos.length){ P.toast('Todavía no hay fotos de este proyecto.'); return; }
    const enc = new TextEncoder(), files = [];
    files.push({name:'capture_index.json', data:enc.encode(JSON.stringify(idx, null, 2))});
    files.push({name:'spatial_vectors.jsonl', data:enc.encode(vectors.map(v=>JSON.stringify(v)).join('\n')+'\n')});
    for(const a of archivos) files.push({name:a.file, data:new Uint8Array(await (a.blob || a.r.blob).arrayBuffer())});
    await P.descargar(P.zip(files), `capturas_${PR.id}_retorno.zip`);
    P.toast(`ZIP listo: ${archivos.length} fotos.`);
  }catch(e){ P.toast('No se pudo armar el ZIP: '+e.message); }
  finally{ b.disabled = false; b.textContent = t0; }
}

// ---------- Subida automática a Hostinger (carpeta capturas/iglesia/) ----------
let subiendo = false;
async function subirIglesia(){
  if(!P.CFG.clave || subiendo || C.stream || !P.db() || !P.hayRedParaSubir()) return;
  if(!M){ try{ await cargar(); }catch(_){ return; } }
  if(!PR) return;
  subiendo = true;
  try{
    const {idx, archivos} = await indice();
    for(const a of archivos){
      const uid = a.blob ? a.r.id+'-evm2' : a.r.id;
      if(subidos.has(uid)) continue;
      if(!/\.jpg$/i.test(a.file)){ subidos.add(uid); continue; }   // el servidor solo recibe fotos; el video va en el ZIP
      if(C.stream || !P.hayRedParaSubir()) break;
      const fd = new FormData(), nombre = a.file.split('/').pop();
      const {blob, evm2, ...meta} = a.r; meta.archivo = a.file;
      fd.append('clave', P.CFG.clave); fd.append('sesion', PR.id);
      fd.append('meta', JSON.stringify(meta)); fd.append('foto', a.blob || blob, nombre);
      fd.append('recorrido', JSON.stringify(idx));                 // en el servidor queda como recorrido.json (= capture_index.json)
      const ctl = new AbortController(), to = setTimeout(()=>ctl.abort(), 60000);
      const res = await fetch(P.SERVIDOR+'subir.php', {method:'POST', body:fd, signal:ctl.signal}).finally(()=>clearTimeout(to));
      if(!res.ok) throw new Error('HTTP '+res.status);
      subidos.add(uid); guardarLS('subidos', [...subidos]);
    }
  }catch(_){}
  finally{ subiendo = false; }
}
setInterval(subirIglesia, 20000);
addEventListener('online', subirIglesia);

// ---------- Eventos ----------
P.alIr.iglesia = abrir;
const alIrProyectoPrevio = P.alIr.proyecto;
P.alIr.proyecto = () => { localStorage.removeItem('pxp-proyecto'); alIrProyectoPrevio?.(); };
$('#igCalBtn').addEventListener('click', calibrar);
$('#igSigBtn').addEventListener('click', () => siguientePendiente(actual) < 0 && hecha(SH[actual].id) ? exportar() : abrirCamara(actual));
$('#igSaltar').addEventListener('click', () => { saltadas.add(SH[actual].id); guardarLS('saltadas', [...saltadas]); const i = siguientePendiente(actual+1); if(i>=0) actual = i; pintar(); window.scrollTo(0,0); });
$('#igExtra').addEventListener('click', () => abrirCamara(actual, true));
$('#igGrid').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if(!b) return; actual = Number(b.dataset.i); pintar(); window.scrollTo({top:0, behavior:'smooth'}); });
$('#igExport').addEventListener('click', exportar);
$('#igCerrar').addEventListener('click', () => { apagarCamara(true); P.go('iglesia'); });
$('#igGiraForzar').addEventListener('click', () => { C.giroManual = true; ponerGiro(90); });
$('#igGiraSalir').addEventListener('click', () => { apagarCamara(true); P.go('iglesia'); });
$('#igFallaDiag').addEventListener('click', () => { apagarCamara(true); window.PXP.diag.abrir('iglesia'); });
$('#igFallaOtra').addEventListener('click', () => abrirCamara(actual, C.extra, C.seq));
$('#igOcluNo').addEventListener('click', () => responderOclusion(false));
$('#igOcluSi').addEventListener('click', () => responderOclusion(true));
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
  else if(!document.hidden && C.dormida && !document.querySelector('#igcam').hidden){ C.dormida = false; abrirCamara(actual, C.extra, C.seq); }
});
// Si la última vez se eligió la iglesia, volver directo a ella
P.listo.then(subirIglesia);
window.PXP.iglesia = {indice, cargar, abrirCamara, disparar, usar, exportar, sol, evaluarLuz, secuenciaDe, propositoDe, estado:()=>({actual, cal, n:Object.keys(tomas).length, proyecto:PR?.id, seq:C.seq})};
})();
