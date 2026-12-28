/* Captura 3D · Profesionales X Piñas
   1. Se mide la calle (inicio y final con GPS, anchos con cinta).
   2. La app genera estaciones cada pocos metros en la acera derecha, la izquierda y el centro.
   3. En cada estación guía el giro y la inclinación del celular y dispara sola cuando está en posición.
   4. Entre estaciones cuenta los pasos. Además hay pasadas caminando para letreros, materiales, etc.
   Cada foto queda etiquetada con estación, toma, posición planificada y sensores, lista para reconstruir. */
{
'use strict';

// ---------- Configuración (por URL: ?calle=...&drive=...&clave=...&res=alta) ----------
const qs = new URLSearchParams(location.search);
// Los parámetros del enlace se recuerdan, para que al abrir desde el ícono (sin el enlace) siga funcionando.
for(const k of ['clave','drive','calle']){ const v=qs.get(k); if(v) try{ localStorage.setItem('pxp-cfg-'+k, v); }catch(_){} }
const recordado = k => qs.get(k) || localStorage.getItem('pxp-cfg-'+k) || '';
// Dentro de la app de Android (todo incluido) la web se sirve desde el propio celular: las fotos se suben al servidor de siempre.
const APP = !!window.AndroidPXP;
const SERVIDOR = APP ? 'https://cap3dwm.arqwama.com/' : '';
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const CFG = {
  calle: recordado('calle') || 'Calle Sucre',
  inicio: [-3.680361, -79.683635],
  fin: [-3.680584, -79.682754],
  drive: recordado('drive'),
  clave: recordado('clave'),            // con clave, cada foto se sube a subir.php en el mismo servidor
  sesion: (qs.get('sesion') || '').replace(/[^\w-]/g,''),   // vacío: carpeta por fecha de cada foto
  maxLado: qs.get('res')==='alta' ? 3840 : IOS ? 1600 : 1920,   // resolución liviana; menor en iPhone para no agotar memoria
  ritmo: IOS ? 220 : 130,                  // ms entre análisis de imagen
  lote: 50,
  calidad: 0.9,
  avance: 0.2, minMs: 450, maxMs: 2500,
  zancada: 0.75                             // metros por paso
};

// Bandas verticales según la inclinación del celular (beta: 90 = vertical)
let BANDAS = {muyarriba:{zona:[118,140]}, arriba:{zona:[102,125]}, medio:{zona:[80,100]}, abajo:{zona:[55,77]}};
const bandaDe = b => b==null ? 'medio' : b>=118 ? 'muyarriba' : b>=101 ? 'arriba' : b<78 ? 'abajo' : 'medio';

// Líneas de estaciones. rel = giro respecto de "mirar hacia el final de la calle" (+ derecha, - izquierda).
const CALIBRA = {id:'calle', rel:0, b:'medio', t:'Apunta hacia el final de la calle y quédate quieto', cal:1};
let LINEAS = [
  {id:'der', n:'Acera derecha', L:'D', paso:3, txt:'Camina por la acera derecha, de espaldas al inicio.', tomas:[
    {id:'frente', rel:-90, b:'medio', t:'Gira a tu izquierda, de frente a la acera de enfrente'},
    {id:'frente-arriba', rel:-90, b:'arriba', t:'Sube el celular a los pisos altos de enfrente'},
    {id:'frente-abajo', rel:-90, b:'abajo', t:'Baja el celular a la vereda de enfrente'},
    {id:'diag-adelante', rel:-45, b:'medio', t:'Gira en diagonal hacia adelante'},
    {id:'diag-atras', rel:-135, b:'medio', t:'Gira en diagonal hacia atrás'}]},
  {id:'izq', n:'Acera izquierda', L:'I', paso:3, txt:'Cruza y camina por la acera izquierda, de espaldas al inicio.', tomas:[
    {id:'frente', rel:90, b:'medio', t:'Gira a tu derecha, de frente a la acera de enfrente'},
    {id:'frente-arriba', rel:90, b:'arriba', t:'Sube el celular a los pisos altos de enfrente'},
    {id:'frente-abajo', rel:90, b:'abajo', t:'Baja el celular a la vereda de enfrente'},
    {id:'diag-adelante', rel:45, b:'medio', t:'Gira en diagonal hacia adelante'},
    {id:'diag-atras', rel:135, b:'medio', t:'Gira en diagonal hacia atrás'}]},
  {id:'cen', n:'Centro de la calle', L:'C', paso:6, txt:'Solo cuando no pasen autos. Si hay tráfico, salta esta línea o hazla con un ayudante que vigile.', tomas:[
    {id:'derecha', rel:90, b:'medio', t:'Gira a tu derecha, a las fachadas de ese lado'},
    {id:'derecha-arriba', rel:90, b:'arriba', t:'Sube el celular a los pisos altos'},
    {id:'izquierda', rel:-90, b:'medio', t:'Gira a tu izquierda, a las fachadas de ese lado'},
    {id:'izquierda-arriba', rel:-90, b:'arriba', t:'Sube el celular a los pisos altos'},
    {id:'atras', rel:180, b:'medio', t:'Date la vuelta, mirando hacia el inicio de la calle'}]}
];

// Pasadas caminando (captura continua)
let PASADAS = [
  {id:'le', t:'Letreros y elementos urbanos', i:'Fotografía de frente cada letrero, señal, semáforo, poste, banca, árbol, basurero, reja y toldo. Acércate lo necesario para que se lea.', py:61, a:90, l:14, m:60},
  {id:'tx', t:'Materiales y texturas', i:'A 1 metro, recorre de frente cada material: pisos, paredes, cerámica, madera, metal, vidrio, barandas, puertas y ventanas.', py:61, a:90, l:9, m:80},
  {id:'po', t:'Portales y corredores', i:'Recorre por dentro los portales. Apunta a los lados, al techo y al piso.', py:71, a:0, m:60},
  {id:'mo', t:'Monumento y esquinas', i:'Da una vuelta completa alrededor del monumento y de cada esquina, mirando siempre al centro.', circ:1, m:40},
  {id:'es', t:'Referencias de escala', i:'Extiende la cinta en la vereda y fotografíala. Luego, la persona de referencia de pie junto a una puerta y junto a un árbol, de cuerpo entero y de frente.', py:61, a:90, l:20, m:15},
  {id:'am', t:'Ambiente: autos y personas', i:'Solo como referencia para la animación. Desde una esquina, deja que pasen los autos, motos y peatones típicos. Tómalos de lejos, sin acercarte a las caras.', py:61, a:-90, l:40, m:25}
];

let PREGUNTAS = null, PLAN_VERSION = 'interno';
// El plan de captura sale de requisitos-captura.md (bloque ```json). Si no se puede leer, se usa el plan interno de arriba.
async function cargarPlan(){
  try{
    const txt = await (await fetch('requisitos-captura.md', {cache:'no-cache'})).text();
    const m = txt.match(/```json\s*([\s\S]*?)```/); if(!m) return;
    const P = JSON.parse(m[1]);
    if(P.bandas) BANDAS = Object.fromEntries(Object.entries(P.bandas).map(([k,z])=>[k,{zona:z}]));
    const toma = t => ({id:t.id, rel:+t.giro||0, b:t.banda||'medio', t:t.texto, cal:t.calibra?1:0});
    if(Array.isArray(P.lineas) && P.lineas.length) LINEAS = P.lineas.map(l=>({id:l.id, tipo:l.tipo||'calle', n:l.nombre, L:l.letra, paso:+l.paso_m||3,
      puntos:+l.puntos||1, pasosOrbita:+l.pasos||0, mover:l.mover||'', txt:l.texto||'', tomas:(l.tomas||[]).map(toma)}));
    if(Array.isArray(P.pasadas) && P.pasadas.length) PASADAS = P.pasadas.map(p=>({id:p.id, t:p.titulo, i:p.texto, m:+p.objetivo||30, ...(p.icono||{py:61,a:90})}));
    if(Array.isArray(P.preguntas)) PREGUNTAS = P.preguntas;
    PLAN_VERSION = P.version || 'md';
  }catch(_){ /* sin plan externo: se queda el interno */ }
}
// Preguntas por defecto si el markdown no trae ninguna (equivalen a las del plan).
const PREG_INTERNAS = [
  {id:'ancho_acera_der', momento:'inicio', lineas:['der'], campo:'m_vder', tipo:'medida', texto:'Mide con la cinta el ancho de la acera donde estás', ayuda:'Desde el borde de la calle hasta la pared.'},
  {id:'ancho_acera_izq', momento:'inicio', lineas:['izq'], campo:'m_vizq', tipo:'medida', texto:'Mide con la cinta el ancho de esta acera', ayuda:'Desde el borde de la calle hasta la pared.'},
  {id:'ancho_calzada', momento:'inicio', lineas:['der','izq','cen'], campo:'m_calzada', tipo:'medida', texto:'Mide el ancho de la calzada, de bordillo a bordillo', ayuda:'Solo si no pasan autos. Si no puedes, toca No sé.'},
  {id:'alto_puerta', momento:'primera', lineas:['der','izq'], campo:'m_puerta', tipo:'medida', texto:'Mide el alto de la puerta más cercana', ayuda:'Del piso al marco de arriba.'},
  {id:'estatura_referencia', momento:'primera', lineas:['der'], campo:'m_persona', tipo:'medida', texto:'Si te acompaña alguien, ¿cuánto mide?', ayuda:'Referencia de altura.'},
  {id:'pisos_enfrente', momento:'estacion', cada:4, lineas:['der','izq'], tipo:'opciones', opciones:['1','2','3','4','5','6','7','8+'], texto:'¿Cuántos pisos tiene el edificio que tienes enfrente?'},
  {id:'material_enfrente', momento:'estacion', cada:4, lineas:['der','izq'], tipo:'opciones', opciones:['Pintura lisa','Ladrillo','Cerámica','Vidrio','Piedra','Madera','Metal','Mixto'], texto:'¿Qué material domina en esa fachada?'}
];
const yaRespondida = id => respuestas.some(r=>r.id===id);
async function hacerPreguntas(momento, lin, e){
  for(const q of (PREGUNTAS||PREG_INTERNAS)){
    if(!cap.activa) return;
    if(q.momento!==momento || (q.lineas && !q.lineas.includes(lin.id))) continue;
    if(momento==='estacion' && (e.k % (q.cada||4))!==0) continue;
    if(momento==='primera' && e.k!==0) continue;
    if(momento!=='estacion' && (q.campo ? !vacio(q.campo) : yaRespondida(q.id))) continue;   // no repetir lo que ya se sabe
    await preguntar({id:q.id, estacion:e?e.id:null, txt:q.texto, ayuda:q.ayuda||'', ops:q.tipo==='opciones'?q.opciones:null, medida:q.tipo==='medida', campo:q.campo||null});
  }
}

// ---------- Utilidades ----------
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mapa = p => `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;
const pad = (n,k) => String(n).padStart(k,'0');
const num = (id,def) => { const v=parseFloat(String($('#'+id).value).replace(',','.')); return isFinite(v)&&v>0 ? v : def; };
const norm180 = x => ((x+540)%360)-180;
let toastT;
function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>e.hidden=true,3500);}

// ---------- Recorrido ----------
function leerRuta(){
  try{ const r=JSON.parse(localStorage.getItem('pxp-ruta')); if(r&&r.ini&&r.fin) return r; }catch(_){}
  return {ini:CFG.inicio, fin:CFG.fin, accIni:null, accFin:null, gpsIni:false, gpsFin:false};
}
let ruta = leerRuta();
const guardarRuta = () => localStorage.setItem('pxp-ruta', JSON.stringify(ruta));
function enu(lat,lon){
  const R=6371000, r=Math.PI/180;
  return [(lon-ruta.ini[1])*r*R*Math.cos(ruta.ini[0]*r), (lat-ruta.ini[0])*r*R];
}
function geom(){
  const B=enu(ruta.fin[0],ruta.fin[1]), L=Math.hypot(B[0],B[1]) || 1;
  return {L, ux:B[0]/L, uy:B[1]/L, rumbo:(Math.atan2(B[0],B[1])*180/Math.PI+360)%360};
}
function posicion(g){                       // metros a lo largo de la calle y desvío lateral (+ izquierda)
  if(!g) return null;
  const P=enu(g.lat,g.lon), G=geom();
  return {d:P[0]*G.ux+P[1]*G.uy, lat:G.ux*P[1]-G.uy*P[0], acc:g.acc};
}
function anchos(){ return {calzada:num('m_calzada',7), der:num('m_vder',2), izq:num('m_vizq',2)}; }
function estaciones(lin){                   // estaciones repartidas a lo largo de la calle (o puntos de una vuelta)
  if(lin.tipo==='orbita') return {n:lin.puntos, sep:null, pasos:lin.pasosOrbita, lista:Array.from({length:lin.puntos},(_,k)=>({k, id:lin.L+pad(k+1,2), d:null, lat:null}))};
  const G=geom(), n=Math.max(2, Math.round(G.L/lin.paso)+1), sep=G.L/(n-1), A=anchos();
  const lat = lin.id==='der' ? -(A.calzada/2+A.der/2) : lin.id==='izq' ? (A.calzada/2+A.izq/2) : 0;
  return {n, sep, pasos:Math.max(2,Math.round(sep/CFG.zancada)), lista:Array.from({length:n},(_,k)=>({k, id:lin.L+pad(k+1,2), d:+(k*sep).toFixed(2), lat:+lat.toFixed(2)}))};
}
function textoRuta(){
  const G=geom();
  const fuente = ruta.gpsIni && ruta.gpsFin ? 'marcados con GPS' : ruta.gpsIni || ruta.gpsFin ? 'uno marcado con GPS y otro del mapa' : 'tomados del mapa; márcalos en el sitio';
  $('#rutaTxt').textContent = `Largo: ${Math.round(G.L)} m. Puntos ${fuente}.`;
}
function marcarPunto(cual, boton){
  if(!('geolocation' in navigator)){ toast('Este celular no tiene GPS disponible en el navegador.'); return; }
  const lect=[], txt=boton.textContent; boton.disabled=true;
  // Sin internet el GPS tarda más en encontrar satélites: espera hasta 60 s y termina antes si ya hay buena precisión.
  const ini = Date.now();
  toast(navigator.onLine ? 'Midiendo con GPS. Quédate quieto unos segundos.' : 'Sin internet el GPS puede tardar hasta un minuto. Quédate quieto, a cielo abierto.');
  boton.textContent='Buscando satélites…';
  const id = navigator.geolocation.watchPosition(p=>{ lect.push(p.coords); boton.textContent=`Midiendo… ±${Math.round(p.coords.accuracy)} m`; }, ()=>{}, {enableHighAccuracy:true, maximumAge:0, timeout:60000});
  const t = setInterval(()=>{
    const ms=Date.now()-ini, buenas=lect.filter(c=>c.accuracy<=10).length;
    if(!(ms>=60000 || (ms>=9000 && buenas>=5) || (ms>=25000 && lect.length>=5))) return;
    clearInterval(t); navigator.geolocation.clearWatch(id); boton.disabled=false; boton.textContent=txt;
    if(!lect.length){ toast('No llegó señal de GPS. Sal a cielo abierto e intenta de nuevo.'); return; }
    let sw=0,la=0,lo=0; for(const c of lect){ const w=1/Math.max(1,c.accuracy)**2; sw+=w; la+=c.latitude*w; lo+=c.longitude*w; }
    const acc=Math.min(...lect.map(c=>c.accuracy));
    if(cual==='ini'){ ruta.ini=[la/sw,lo/sw]; ruta.accIni=acc; ruta.gpsIni=true; } else { ruta.fin=[la/sw,lo/sw]; ruta.accFin=acc; ruta.gpsFin=true; }
    guardarRuta(); renderPlan();
    toast(`${cual==='ini'?'Inicio':'Final'} marcado (±${Math.round(acc)} m).`);
  }, 500);
}

// ---------- Base de datos local ----------
let db;
const req = r => new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
// Abre la base de fotos. En iPhone a veces falla la mejora de versión (otra pestaña abierta o base dañada tras un cierre):
// se reintenta sin versión, luego subiendo versión y, como último recurso, con una base nueva. Nunca se borran fotos.
function abrirBase(nombre, version){
  return new Promise((res,rej)=>{
    let r; try{ r = version ? indexedDB.open(nombre, version) : indexedDB.open(nombre); }catch(e){ rej(e); return; }
    r.onupgradeneeded = () => {
      const d=r.result;
      if(!d.objectStoreNames.contains('fotos')){ const s=d.createObjectStore('fotos',{keyPath:'id',autoIncrement:true}); s.createIndex('pasada','pasada'); }
      if(!d.objectStoreNames.contains('iglesia')){ const s=d.createObjectStore('iglesia',{keyPath:'id',autoIncrement:true}); s.createIndex('shot','shot_id'); }
      if(!d.objectStoreNames.contains('packs')) d.createObjectStore('packs',{keyPath:'id'});
    };
    r.onblocked = () => toast('Cierra las otras pestañas de esta app y recarga.');
    r.onsuccess = () => { const d=r.result; d.onversionchange = () => d.close(); res(d); };
    r.onerror = () => rej(r.error);
  });
}
const completa = d => ['fotos','iglesia','packs'].every(n => d.objectStoreNames.contains(n));
async function openDB(){
  const nombre = localStorage.getItem('pxp-db') || 'pxp-captura';
  let ultimo;
  try{ const d = await abrirBase(nombre, 3); if(completa(d)) return db=d; d.close(); }catch(e){ ultimo=e; }
  try{
    const d = await abrirBase(nombre);
    if(completa(d)) return db=d;
    const v = d.version + 1; d.close();
    const d2 = await abrirBase(nombre, v); if(completa(d2)) return db=d2;
  }catch(e){ ultimo=e; }
  try{
    const nuevo = 'pxp-captura-b'; const d = await abrirBase(nuevo, 3);
    if(completa(d)){ localStorage.setItem('pxp-db', nuevo); return db=d; }
  }catch(e){ ultimo=e; }
  const err = new Error(ultimo?.name || 'IndexedDB'); err.detalle = ultimo; throw err;
}
const store = mode => db.transaction('fotos',mode).objectStore('fotos');
const contar = id => req(store('readonly').index('pasada').count(id));
// Tomas hechas por estación: {'D05': Set('calle','frente',...)}
async function hechas(){
  const out={};
  await new Promise((res,rej)=>{
    const r=store('readonly').openCursor();
    r.onsuccess=()=>{ const c=r.result; if(!c) return res(); const v=c.value; if(v.estacion){ (out[v.estacion] ||= new Set()).add(v.toma); } c.continue(); };
    r.onerror=()=>rej(r.error);
  });
  return out;
}
const estLista = (h,lin,e) => { const s=h[e.id]; return s && s.size >= tomasDe(lin).length; };

// ---------- Dibujos ----------
function icono(p){
  const fac='#d9d3c7', ver='#c4bfb4', calle='#5a5a58';
  let s=`<svg viewBox="0 0 120 80" aria-hidden="true"><rect width="120" height="80" fill="${calle}"/>`+
    `<rect width="120" height="14" fill="${fac}"/><rect y="14" width="120" height="10" fill="${ver}"/>`+
    `<rect y="56" width="120" height="10" fill="${ver}"/><rect y="66" width="120" height="14" fill="${fac}"/>`+
    `<line x1="6" y1="40" x2="114" y2="40" stroke="#eee" stroke-width="1.5" stroke-dasharray="7 6"/>`;
  if(p.circ){
    s+=`<circle cx="60" cy="40" r="7" fill="#f4efe6" stroke="#d7191f" stroke-width="2"/><circle cx="60" cy="40" r="20" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/>`+
       `<path d="M80 40l-4-5h8z" fill="#fff"/><circle cx="40" cy="40" r="4" fill="#111" stroke="#fff" stroke-width="1.5"/><path d="M44 40l12-6v12z" fill="#d7191f" opacity=".85"/>`;
  } else {
    const L=p.l||20, r=Math.PI/180, a=p.a, x=60, y=p.py;
    const p1=[x+L*Math.cos((a-28)*r), y+L*Math.sin((a-28)*r)], p2=[x+L*Math.cos((a+28)*r), y+L*Math.sin((a+28)*r)];
    s+=`<path d="M${x} ${y}L${p1[0].toFixed(1)} ${p1[1].toFixed(1)}L${p2[0].toFixed(1)} ${p2[1].toFixed(1)}z" fill="#d7191f" opacity=".85"/>`+
       `<circle cx="${x}" cy="${y}" r="4" fill="#111" stroke="#fff" stroke-width="1.5"/>`;
  }
  return s+'</svg>';
}
// Mapa de estaciones: el inicio a la izquierda, la acera izquierda arriba y la derecha abajo.
function plano(h){
  const W=600, x0=40, x1=560, G=geom(), X=d=>x0+(x1-x0)*Math.max(0,Math.min(1,d/G.L));
  const fila={izq:38, cen:85, der:132};
  let s=`<svg viewBox="0 0 ${W} 176" role="img" aria-label="Mapa de estaciones">`+
    `<rect width="${W}" height="176" fill="#5a5a58"/>`+
    `<rect width="${W}" height="28" fill="#d9d3c7"/><rect y="28" width="${W}" height="20" fill="#c4bfb4"/>`+
    `<rect y="122" width="${W}" height="20" fill="#c4bfb4"/><rect y="142" width="${W}" height="34" fill="#d9d3c7"/>`+
    `<line x1="${x0}" y1="85" x2="${x1}" y2="85" stroke="#eee" stroke-width="2" stroke-dasharray="12 10" opacity=".5"/>`+
    `<text x="8" y="19" font-size="13" fill="#333" font-weight="600">Fachadas izquierda</text>`+
    `<text x="8" y="166" font-size="13" fill="#333" font-weight="600">Fachadas derecha</text>`+
    `<text x="${x0}" y="108" font-size="13" fill="#fff" font-weight="700" text-anchor="middle">Inicio</text>`+
    `<text x="${x1}" y="108" font-size="13" fill="#fff" font-weight="700" text-anchor="middle">Final</text>`+
    `<path d="M${W/2-30} 108h60m-8-5l8 5-8 5" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/>`;
  for(const lin of LINEAS.filter(l=>l.tipo!=='orbita')){
    const E=estaciones(lin); let sig=true;
    for(const e of E.lista){
      const ok=estLista(h,lin,e), parcial=!ok && h[e.id];
      const next = !ok && sig; if(next) sig=false;
      s+=`<circle cx="${X(e.d).toFixed(1)}" cy="${fila[lin.id]}" r="${next?6.5:4.5}" fill="${ok?'#2ecc71':parcial?'#ffd23f':next?'#d7191f':'#fff'}" stroke="${next?'#fff':'#222'}" stroke-width="${next?2:1}"/>`;
    }
  }
  const p=posicion(gps);
  if(p && gps && p.d>-15 && p.d<G.L+15){
    const y = Math.max(30, Math.min(146, 85 - p.lat/ (anchos().calzada/2+anchos().izq) * 47));
    s+=`<circle cx="${X(p.d).toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="#2f80ed" stroke="#fff" stroke-width="2.5"/>`;
  }
  return s+'</svg>';
}

// ---------- Navegación ----------
const PANTALLA_COMPLETA = ['captura','igcam'];
const alIr = {};                              // otros módulos (iglesia.js) registran aquí qué hacer al entrar a su pantalla
function go(id){
  document.querySelectorAll('main.screen').forEach(m => m.hidden = m.id!==id);
  $('.top').hidden = PANTALLA_COMPLETA.includes(id);
  window.scrollTo(0,0);
  if(id==='pasadas'){ localStorage.setItem('pxp-proyecto','urbano'); vigilarGPS(); renderPlan(); }
  if(id==='enviar') renderEnviar();
  alIr[id]?.();
}
document.addEventListener('click', e => { const b=e.target.closest('[data-go]'); if(b){ e.preventDefault(); go(b.dataset.go); } });

let H={};
async function renderPlan(){
  textoRuta();
  H = await hechas();
  const pl=$('#plano');
  pl.innerHTML = plano(H)+`<figcaption>Verde: estación lista. Amarillo: a medias. Rojo: la siguiente. Azul: tú, según el GPS.</figcaption>`;
  const tarjeta = (lin,i) => {
    const E=estaciones(lin), ok=E.lista.filter(e=>estLista(H,lin,e)).length, nt=tomasDe(lin).length;
    if(lin.tipo==='orbita') return `<li class="pas"><div>
      <h3>${esc(lin.n)} · ${E.n} ${E.n===1?'punto':'puntos'}</h3>
      <p>${esc(lin.txt)} ${nt} fotos por punto.</p>
      <div class="meta"><span class="n${ok===E.n?' ok':''}">${ok} de ${E.n} listos</span>
      <button class="btn ghost" data-lin="${i}">${ok?'Continuar':'Empezar'}</button></div></div></li>`;
    return `<li class="pas${ok<E.n?' ':''}"><div>
      <h3>${esc(lin.n)} · ${E.n} estaciones cada ${E.sep.toFixed(1)} m</h3>
      <p>${esc(lin.txt)} Entre estaciones: unos ${E.pasos} pasos. ${nt} fotos por estación.</p>
      <div class="meta"><span class="n${ok===E.n?' ok':''}">${ok} de ${E.n} listas</span>
      <button class="btn ${ok<E.n && LINEAS.slice(0,i).filter(l=>l.tipo!=='orbita').every(l=>estaciones(l).lista.every(e=>estLista(H,l,e)))?'primary':'ghost'}" data-lin="${i}">${ok?'Continuar':'Empezar'}</button></div></div></li>`;
  };
  $('#lineas').innerHTML = LINEAS.map((l,i)=>l.tipo!=='orbita'?tarjeta(l,i):'').join('');
  $('#orbitas').innerHTML = LINEAS.map((l,i)=>l.tipo==='orbita'?tarjeta(l,i):'').join('');
  const counts = await Promise.all(PASADAS.map(p=>contar(p.id)));
  $('#lista').innerHTML = PASADAS.map((p,i)=>`
    <li class="pas">${icono(p)}<div>
      <h3>${esc(p.t)}</h3><p>${esc(p.i)}</p>
      <div class="meta"><span class="n${counts[i]>=p.m*0.6?' ok':''}">${counts[i]} de ~${p.m} fotos</span>
      <button class="btn ghost" data-pas="${i}">${counts[i]?'Continuar':'Empezar'}</button></div></div></li>`).join('');
  const total = await req(store('readonly').count());
  const meta = LINEAS.reduce((a,l)=>a+estaciones(l).n*tomasDe(l).length,0) + PASADAS.reduce((a,p)=>a+p.m,0);
  $('#totTxt').textContent = `${total} de ~${meta} fotos`;
  $('#totBar').style.width = Math.min(100,total/meta*100)+'%';
  estadoSubida();
  siguienteTarea(counts);
}

// ---------- Siguiente tarea: el operador solo toca Continuar ----------
const saltadas = () => JSON.parse(localStorage.getItem('pxp-saltadas')||'[]');
let tareaActual=null;
function siguienteTarea(counts){
  const sal = saltadas(), tareas = [];
  tareas.push({k:'ini', hecho:ruta.gpsIni, tit:'Marca el inicio de la calle', txt:'Párate en el punto de inicio, a cielo abierto, y toca Continuar. Quédate quieto mientras el GPS mide.', btn:'Marcar inicio aquí'});
  tareas.push({k:'fin', hecho:ruta.gpsFin, tit:'Marca el final de la calle', txt:'Camina hasta el punto final y toca Continuar. Quédate quieto mientras el GPS mide.', btn:'Marcar final aquí'});
  LINEAS.forEach((l,i)=>{
    const E=estaciones(l), ok=E.lista.filter(e=>estLista(H,l,e)).length;
    tareas.push({k:'lin:'+l.id, i, tipo:'lin', hecho:ok>=E.n, tit:l.n, saltable:true,
      txt:`${l.txt} ${ok?`Llevas ${ok} de ${E.n}.`:''}`.trim(), btn: ok?'Continuar':'Empezar'});
  });
  PASADAS.forEach((p,i)=>{
    const opc = /opcional/i.test(p.t);
    tareas.push({k:'pas:'+p.id, i, tipo:'pas', hecho:counts[i]>=p.m*0.6, tit:p.t, saltable:true, opcional:opc, txt:p.i, btn: counts[i]?'Continuar':'Empezar'});
  });
  const pend = tareas.filter(t=>!t.hecho && !sal.includes(t.k));
  const n = tareas.length, hechas_ = tareas.filter(t=>t.hecho).length;
  tareaActual = pend[0] || {k:'enviar', tit:'¡Captura completa!', txt: CFG.clave ? 'Conéctate a Wi-Fi y deja la app abierta: las fotos se suben solas. También puedes revisar el envío.' : 'Ahora envía las fotos por lotes.', btn:'Ver el envío'};
  $('#sigPaso').textContent = pend.length ? `Tarea ${tareas.indexOf(tareaActual)+1} de ${n} · ${hechas_} listas${tareaActual.opcional?' · opcional':''}` : `${n} de ${n} tareas`;
  $('#sigTit').textContent = tareaActual.tit;
  $('#sigTxt').textContent = tareaActual.txt;
  $('#sigBtn').textContent = tareaActual.btn;
  $('#sigSaltar').hidden = !tareaActual.saltable;
}
$('#sigBtn').addEventListener('click', e => {
  const t=tareaActual; if(!t) return;
  if(t.k==='ini' || t.k==='fin') marcarPunto(t.k, e.currentTarget);
  else if(t.tipo==='lin') iniciarLinea(t.i);
  else if(t.tipo==='pas') iniciarPasada(t.i);
  else go('enviar');
});
$('#sigSaltar').addEventListener('click', () => {
  const t=tareaActual; if(!t||!t.saltable) return;
  const s=saltadas(); s.push(t.k); localStorage.setItem('pxp-saltadas', JSON.stringify(s));
  toast(`Saltaste "${t.tit}". Puedes hacerla después desde el plan completo.`);
  renderPlan();
});
$('#lista').addEventListener('click', e => { const b=e.target.closest('[data-pas]'); if(b) iniciarPasada(+b.dataset.pas); });
for(const id of ['#lineas','#orbitas']) $(id).addEventListener('click', e => { const b=e.target.closest('[data-lin]'); if(b) iniciarLinea(+b.dataset.lin); });
$('#btnIni').addEventListener('click', e => marcarPunto('ini', e.currentTarget));
$('#btnFinR').addEventListener('click', e => marcarPunto('fin', e.currentTarget));

// ---------- Sensores ----------
let gps=null, ori={a:null,b:null,g:null}, giro=0, wake=null, sensoresOk=false, gpsWatch=null, pasos=0;
function vigilarGPS(){
  if(gpsWatch!==null || !('geolocation' in navigator)) return;
  gpsWatch = navigator.geolocation.watchPosition(p=>{
    gps={lat:p.coords.latitude,lon:p.coords.longitude,acc:p.coords.accuracy,alt:p.coords.altitude,t:Date.now()};
    const ps=posicion(gps), el=$('#gpsTxt'), G=geom();
    if(el && ps) el.textContent = (ps.d<-10||ps.d>G.L+10) ? `Estás fuera del recorrido (±${Math.round(gps.acc)} m).` : `Estás a ${Math.max(0,Math.round(ps.d))} m del inicio (±${Math.round(gps.acc)} m).`;
  },()=>{}, {enableHighAccuracy:true,maximumAge:1000});
}
let picoArriba=false, ultimoPaso=0, filtro=9.8;
async function pedirSensores(){
  vigilarGPS();
  if(sensoresOk) return;
  sensoresOk = true;
  try{ if(typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); }catch(_){}
  try{ if(typeof DeviceMotionEvent!=='undefined' && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission(); }catch(_){}
  addEventListener('deviceorientation', e => { if(e.beta!=null) ori={a:e.alpha,b:e.beta,g:e.gamma,brujula:e.webkitCompassHeading??null}; });
  addEventListener('devicemotion', e => {
    const r=e.rotationRate; if(r) giro = giro*0.7 + Math.hypot(r.alpha||0,r.beta||0,r.gamma||0)*0.3;
    const a=e.accelerationIncludingGravity; if(!a) return;
    filtro = filtro*0.75 + Math.hypot(a.x||0,a.y||0,a.z||0)*0.25;          // contador de pasos sencillo
    const now=Date.now();
    if(!picoArriba && filtro>10.9 && now-ultimoPaso>330){ picoArriba=true; pasos++; ultimoPaso=now; }
    else if(picoArriba && filtro<10.1) picoArriba=false;
  });
  try{ await navigator.storage?.persist?.(); }catch(_){}
}
// Dirección a la que mira la cámara trasera (grados, horario), a partir de alpha/beta/gamma.
function rumboCamara(){
  if(ori.a==null||ori.b==null||ori.g==null) return null;
  const r=Math.PI/180, ca=Math.cos(ori.a*r), sa=Math.sin(ori.a*r), cb=Math.cos(ori.b*r), sb=Math.sin(ori.b*r), cg=Math.cos(ori.g*r), sg=Math.sin(ori.g*r);
  const vx=-ca*sg-sa*sb*cg, vy=-sa*sg+ca*sb*cg;
  return (Math.atan2(vx,vy)*180/Math.PI+360)%360;
}
let ultimaVoz=0, ultimoTexto='';
function decir(t, ya){
  if(!('speechSynthesis' in window)) return;
  const n=Date.now(); if(!ya && (n-ultimaVoz<4500 || (t===ultimoTexto && n-ultimaVoz<9000))) return;
  ultimaVoz=n; ultimoTexto=t;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(t); u.lang='es-419'; u.rate=1.05; speechSynthesis.speak(u);
}
async function pantallaEncendida(on){
  try{ if(on && 'wakeLock' in navigator) wake = await navigator.wakeLock.request('screen'); if(!on && wake){ await wake.release(); wake=null; } }catch(_){}
}
// Al salir de la app se apaga la cámara (en iPhone, dejarla encendida en segundo plano provoca cierres).
document.addEventListener('visibilitychange', async () => {
  if(!cap.activa) return;
  if(document.visibilityState==='hidden'){ cerrarCamara(); }
  else { try{ await abrirCamara(); cap.prev=null; cap.ref=null; pantallaEncendida(true); }catch(_){ msg('Toca Terminar y vuelve a entrar para reabrir la cámara.','bad'); } }
});
// Diagnóstico: si la página se cierra sola, al volver se dice en qué etapa estaba.
const etapa = t => { try{ localStorage.setItem('pxp-etapa', t); }catch(_){} };
addEventListener('pagehide', () => etapa('ok'));
addEventListener('error', e => { try{ localStorage.setItem('pxp-error', String(e.message||e).slice(0,200)); }catch(_){} });

// ---------- Cámara y análisis ----------
const vid = $('#vid');
const AW=128, AH=96;
const bufG=[new Float32Array(AW*AH),new Float32Array(AW*AH),new Float32Array(AW*AH)]; let bufI=0;
const bufS=new Float32Array(240*180);
const cA=document.createElement('canvas'); cA.width=AW; cA.height=AH; const xA=cA.getContext('2d',{willReadFrequently:true});
const cS=document.createElement('canvas'); cS.width=240; cS.height=180; const xS=cS.getContext('2d',{willReadFrequently:true});
const cF=document.createElement('canvas'); const xF=cF.getContext('2d');
let stream=null;
const cap = {activa:false};

function grises(){
  xA.drawImage(vid,0,0,AW,AH);
  const d=xA.getImageData(0,0,AW,AH).data, g=bufG[bufI=(bufI+1)%3];
  for(let i=0,j=0;i<g.length;i++,j+=4) g[i]=d[j]*.299+d[j+1]*.587+d[j+2]*.114;
  return g;
}
function perfiles(g){
  const col=new Float32Array(AW), row=new Float32Array(AH);
  for(let y=0;y<AH;y++) for(let x=0;x<AW;x++){ const v=g[y*AW+x]; col[x]+=v; row[y]+=v; }
  const nm=a=>{let m=0;for(const v of a)m+=v;m/=a.length;for(let i=0;i<a.length;i++)a[i]-=m;return a;};
  for(let x=0;x<AW;x++) col[x]/=AH; for(let y=0;y<AH;y++) row[y]/=AW;
  return {col:nm(col), row:nm(row), g};
}
function desplazamiento(a,b){
  const n=a.length, max=Math.floor(n*0.45); let best=0, bestE=Infinity;
  for(let s=-max;s<=max;s++){
    let e=0,c=0;
    for(let i=Math.max(0,-s);i<Math.min(n,n-s);i++){ e+=Math.abs(a[i]-b[i+s]); c++; }
    e/=c; if(e<bestE){bestE=e;best=s;}
  }
  return Math.abs(best)/n;
}
function diferencia(g1,g2){ let s=0; for(let i=0;i<g1.length;i+=3) s+=Math.abs(g1[i]-g2[i]); return s/(g1.length/3); }
function nitidez(){
  const vw=vid.videoWidth, vh=vid.videoHeight, sw=vw/2.5, sh=vh/2.5;
  xS.drawImage(vid,(vw-sw)/2,(vh-sh)/2,sw,sh,0,0,240,180);
  const d=xS.getImageData(0,0,240,180).data, W=240, H_=180, g=bufS;
  for(let i=0,j=0;i<g.length;i++,j+=4) g[i]=d[j]*.299+d[j+1]*.587+d[j+2]*.114;
  let m=0,m2=0,c=0;
  for(let y=1;y<H_-1;y++) for(let x=1;x<W-1;x++){ const i=y*W+x, l=4*g[i]-g[i-1]-g[i+1]-g[i-W]-g[i+W]; m+=l; m2+=l*l; c++; }
  m/=c; return m2/c-m*m;
}
async function abrirCamara(){
  if(stream) return;
  const alta = CFG.maxLado>1920;
  etapa('abriendo la cámara');
  stream = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:alta?3840:IOS?1280:1920}, height:{ideal:alta?2160:IOS?720:1080}, frameRate:{ideal:30}}});
  vid.srcObject = stream;
  await vid.play().catch(()=>{});
  await new Promise(r => vid.videoWidth ? r() : vid.addEventListener('loadedmetadata', r, {once:true}));
  const s = stream.getVideoTracks()[0]?.getSettings?.() || {};
  etapa('capturando');
  cap.camara = {ancho:s.width||vid.videoWidth, alto:s.height||vid.videoHeight, agente:navigator.userAgent};
}
function cerrarCamara(){ if(stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; vid.srcObject=null; } }
function msg(t, cls){ const e=$('#capMsg'); e.textContent=t; e.className='msg'+(cls?' '+cls:''); }
function pintarZona(b){
  const z=BANDAS[b].zona;
  $('#lvZone').style.top = (100-((z[1]-45)/90*100))+'%';
  $('#lvZone').style.height = ((z[1]-z[0])/90*100)+'%';
}
function inclinacion(b){                     // aviso si el celular no está en la banda pedida
  if(ori.b==null) return null;
  $('#lvDot').style.top = (100-((Math.max(45,Math.min(135,ori.b))-45)/90*100))+'%';
  pintarZona(b);
  const z=BANDAS[b].zona;
  if(ori.b < z[0]-4) return 'Sube un poco el celular';
  if(ori.b > z[1]+4) return 'Baja un poco el celular';
  return null;
}

// Análisis común de cada cuadro
function analizar(){
  const now=Date.now(), f=perfiles(grises()), sh=nitidez();
  cap.nit.push(sh); if(cap.nit.length>40) cap.nit.shift();
  const med=[...cap.nit].sort((a,b)=>a-b)[Math.floor(cap.nit.length*0.6)] || sh;
  const nitida = sh >= med*0.7;
  $('#capQ').className='q '+(sh>=med*0.85?'good':nitida?'mid':'bad');
  if(cap.prev){
    const d=Math.max(desplazamiento(cap.prev.col,f.col), desplazamiento(cap.prev.row,f.row));
    cap.vel = cap.vel*0.6 + (d/(((now-cap.prevT)/1000)||.13))*0.4;
  }
  cap.prev=f; cap.prevT=now;
  const rapido = cap.vel>0.55 || giro>70;
  const sp=$('#capSpd'); sp.style.width=Math.min(100,cap.vel/0.55*70)+'%'; sp.className=rapido?'fast':'';
  let avance=1, cambio=255;
  if(cap.ref){ avance=Math.max(desplazamiento(cap.ref.col,f.col), desplazamiento(cap.ref.row,f.row)); cambio=diferencia(cap.ref.g,f.g); }
  const quieto = cap.vel<0.12 && giro<15;
  if(quieto){ cap.firme ||= now; } else cap.firme=0;
  return {now,f,sh,nitida,rapido,avance,cambio,firmeMs:cap.firme?now-cap.firme:0};
}

function prepararCaptura(titulo, inst){
  go('captura');
  $('#capTitulo').textContent = titulo;
  $('#capInst').textContent = inst;
  $('#btnPausa').textContent = 'Pausar';
  $('#btnLlegue').hidden = true;
  $('#capGiro').hidden = true;
  $('#capTira').innerHTML = '';
  msg('Preparando cámara…');
  Object.assign(cap,{activa:true,pausa:false,ref:null,prev:null,prevT:0,lastShot:0,vel:0,nit:[],ocupado:false,quieto:Date.now(),firme:0});
}
async function arrancar(saludo){
  try{ await pedirSensores(); await abrirCamara(); }
  catch(err){ msg('No se pudo abrir la cámara. Revisa los permisos del navegador.','bad'); return false; }
  pantallaEncendida(true);
  decir(saludo, true);
  bucle();
  return true;
}
function bucle(){
  if(!cap.activa) return;
  cap.timer = setTimeout(bucle, CFG.ritmo);
  if(cap.pausa || cap.ocupado || !vid.videoWidth) return;
  (cap.modo==='est' ? pasoEstacion : pasoContinuo)();
}

// ---------- Preguntas guiadas durante la captura ----------
const respuestas = JSON.parse(localStorage.getItem('pxp-resp')||'[]');
const vacio = id => !String(localStorage.getItem('pxp-'+id)||'').trim();
function preguntar({id, txt, ayuda='', ops=null, medida=false, campo=null, estacion=null}){
  return new Promise(res=>{
    if(!cap.activa) return res(null);
    cap.pausa=true;
    $('#preg').hidden=false; $('#pregTxt').textContent=txt; $('#pregAyuda').textContent=ayuda;
    $('#pregOps').innerHTML = ops ? ops.map(o=>`<button class="btn" data-v="${esc(o)}">${esc(o)}</button>`).join('') : '';
    $('#pregOps').hidden=!ops; $('#pregIn').hidden=!medida; $('#pregVal').value='';
    decir(txt+(ayuda?'. '+ayuda:''), true);
    const onOps=e=>{ const b=e.target.closest('[data-v]'); if(b) fin(b.dataset.v); };
    const onOk=()=>{ const v=parseFloat($('#pregVal').value.replace(',','.')); if(isFinite(v)&&v>0) fin(v); else toast('Escribe la medida en metros, por ejemplo 2,10'); };
    const onNo=()=>fin(null);
    function fin(v){
      $('#preg').hidden=true;
      $('#pregOps').removeEventListener('click',onOps); $('#pregOk').removeEventListener('click',onOk); $('#pregNo').removeEventListener('click',onNo);
      cap.pausa=false; cap.firme=0;
      if(v!=null && v!==''){
        respuestas.push({id, estacion, valor:v, t:new Date().toISOString()});
        localStorage.setItem('pxp-resp',JSON.stringify(respuestas));
        if(campo){ const val=String(v).replace('.',','); const el=$('#'+campo); if(el) el.value=val; localStorage.setItem('pxp-'+campo,val); }
      }
      res(v);
    }
    $('#pregOps').addEventListener('click',onOps); $('#pregOk').addEventListener('click',onOk); $('#pregNo').addEventListener('click',onNo);
  });
}

// ---------- Modo estaciones ----------
async function iniciarLinea(i){
  const lin=LINEAS[i], E=estaciones(lin);
  H = await hechas();
  const k = Math.max(0, E.lista.findIndex(e=>!estLista(H,lin,e)));
  prepararCaptura(lin.n, lin.txt);
  Object.assign(cap,{modo:'est', lin, E, k, toma:0, fase:'toma', ref0:null, avisada:-1});
  cap.n = await req(store('readonly').count());
  $('#capN').textContent = cap.n;
  $('#capPasosT').textContent = 'pasos';
  pintarTira();
  const donde = lin.tipo==='orbita' ? (E.n>1 ? `Empieza en el punto ${E.lista[k].id}.` : '') : `Párate en la estación ${E.lista[k].id}, a ${Math.round(E.lista[k].d)} metros del inicio.`;
  if(!await arrancar(`${lin.n}. ${lin.txt} ${donde}`)) return;
  // Medidas que hacen falta: se piden en el sitio, según requisitos-captura.md
  await hacerPreguntas('inicio', lin, null);
  cap.E = estaciones(lin);
  cap.avisada = -1;
}
const tomasDe = lin => lin.tipo==='orbita' ? lin.tomas : [CALIBRA, ...lin.tomas];
function pintarTira(){
  const lin=cap.lin, E=cap.E;
  $('#capTira').innerHTML = E.lista.map(e=>`<i class="${e.k===cap.k?'aqui':estLista(H,lin,e)?'ok':''}"></i>`).join('');
  const e=E.lista[cap.k], t=tomasDe(lin);
  $('#capTitulo').textContent = lin.tipo==='orbita' ? `${lin.n} · punto ${e.id}` : `${lin.n} · estación ${e.id} · ${Math.round(e.d)} m`;
  $('#capInst').textContent = cap.fase==='mover' ? textoMover() : `Toma ${cap.toma+1} de ${t.length}: ${t[Math.min(cap.toma,t.length-1)].t}.`;
}
function textoMover(){
  const E=cap.E, sig=E.lista[cap.k+1]?.id||'';
  return cap.lin.tipo==='orbita' && cap.lin.mover ? `${cap.lin.mover.replace('{pasos}',E.pasos)} (punto ${sig}).` : `Avanza unos ${E.pasos} pasos hasta la estación ${sig}.`;
}
function pasoEstacion(){
  if(cap.fase!=='toma' && cap.fase!=='mover') return;
  const a = analizar(), lin=cap.lin, t=tomasDe(lin);
  if(cap.fase==='mover'){
    const dados = pasos-cap.pasos0, E=cap.E;
    $('#capPasos').textContent = `${Math.min(dados,E.pasos)}/${E.pasos}`;
    $('#capGiro').hidden = true;
    msg(cap.lin.tipo==='orbita' ? `${E.pasos} pasos a tu derecha` : `Avanza ${E.pasos} pasos`, '');
    if(dados>=E.pasos) siguienteEstacion();
    return;
  }
  const toma=t[cap.toma];
  if(cap.avisada!==cap.toma){ cap.avisada=cap.toma; pintarTira(); decir(toma.t, true); }
  const hdg = rumboCamara();
  let alineado=true, delta=0;
  if(!toma.cal && hdg!=null && cap.ref0!=null){
    delta = norm180(toma.rel - norm180(hdg-cap.ref0));
    alineado = Math.abs(delta) < 14;
    const g=$('#capGiro'); g.hidden=false; g.style.transform=`rotate(${Math.max(-120,Math.min(120,delta))}deg)`; g.classList.toggle('ok',alineado);
  } else {
    $('#capGiro').hidden = true;
    if(!toma.cal && hdg==null) alineado = !cap.ref || a.cambio>18 || a.avance>0.25;   // sin brújula: basta con que la imagen cambie
  }
  const inc = inclinacion(toma.b);
  $('#capPasos').textContent='–';
  if(a.rapido){ msg('Más despacio','bad'); decir('Más despacio'); return; }
  if(!alineado){ const txt = delta>0?'Gira a tu derecha':'Gira a tu izquierda'; msg(hdg==null?toma.t:txt,'warn'); return; }
  if(inc){ msg(inc,'warn'); decir(inc); return; }
  if(a.firmeMs<500 || !a.nitida){ msg('Quieto un momento…'); return; }
  if(a.now-cap.lastShot<700) return;
  disparar(a, {estacion:cap.E.lista[cap.k], toma, hdg}).then(ok=>{
    if(!ok) return;
    if(toma.cal) cap.ref0 = hdg;
    cap.toma++;
    if(cap.toma>=t.length) terminarEstacion(); else pintarTira();
  });
}
async function terminarEstacion(){
  const E=cap.E, e=E.lista[cap.k];
  (H[e.id] ||= new Set());
  cap.fase='pregunta';
  // Preguntas que solo la persona en el sitio puede responder
  await hacerPreguntas('estacion', cap.lin, e);
  await hacerPreguntas('primera', cap.lin, e);
  if(!cap.activa) return;
  if(cap.k>=E.n-1){
    decir(`${cap.lin.n} terminada. Toca Terminar.`, true);
    msg(`${cap.lin.n} completa`, '');
    cap.fase='fin'; cap.pausa=true;
    return;
  }
  cap.fase='mover'; cap.pasos0=pasos; cap.ref=null;
  $('#btnLlegue').hidden=false;
  pintarTira();
  decir(`Listo. ${textoMover()}`, true);
}
function siguienteEstacion(){
  cap.k++; cap.toma=0; cap.fase='toma'; cap.avisada=-1; cap.ref0=null; cap.firme=0;
  $('#btnLlegue').hidden=true;
  navigator.vibrate?.([40,60,40]);
  pintarTira();
}
$('#btnLlegue').addEventListener('click', () => { if(cap.fase==='mover') siguienteEstacion(); });

// ---------- Modo caminando ----------
async function iniciarPasada(i){
  const p=PASADAS[i];
  prepararCaptura(p.t, p.i);
  Object.assign(cap,{modo:'cont', idx:i});
  cap.n = await contar(p.id);
  $('#capN').textContent = cap.n;
  $('#capPasosT').textContent = 'velocidad';
  $('#capPasos').textContent = '';
  pintarZona('medio');
  await arrancar(`${p.t}. ${p.i}`);
}
function pasoContinuo(){
  const a=analizar(), p=PASADAS[cap.idx];
  const movido = a.avance>0.04 || a.cambio>10;
  if(movido) cap.quieto=a.now;
  const inc = ori.b!=null && (ori.b<40 || ori.b>140) ? 'Endereza el celular' : null;
  if(ori.b!=null) $('#lvDot').style.top = (100-((Math.max(45,Math.min(135,ori.b))-45)/90*100))+'%';
  if(a.rapido){ msg('Más despacio','bad'); decir('Más despacio'); }
  else if(!a.nitida) msg('Sostén firme el celular','warn');
  else if(inc){ msg(inc,'warn'); decir(inc); }
  else if(a.now-cap.quieto>8000){ msg('Avanza un paso o apunta a otro detalle','warn'); decir('Avanza un paso'); }
  else msg('Bien, sigue así');
  const toca = !cap.ref || a.avance>=CFG.avance || a.cambio>=28 || (movido && a.now-cap.lastShot>CFG.maxMs);
  if(toca && a.nitida && !a.rapido && a.now-cap.lastShot>=CFG.minMs){
    disparar(a, null).then(ok=>{ if(ok && cap.n===p.m) decir('Buen trabajo. Ya tienes suficientes fotos en esta pasada.', true); });
  }
}

// ---------- Disparo y guardado ----------
async function disparar(a, est){
  cap.ocupado = true;
  try{
    const vw=vid.videoWidth, vh=vid.videoHeight, k=Math.min(1, CFG.maxLado/Math.max(vw,vh));
    const w=Math.round(vw*k), h=Math.round(vh*k);
    if(cF.width!==w||cF.height!==h){ cF.width=w; cF.height=h; }
    xF.drawImage(vid,0,0,w,h);
    const blob = await new Promise(r=>cF.toBlob(r,'image/jpeg',CFG.calidad));
    if(!blob) throw new Error('sin imagen');
    const gpsOk = gps && Date.now()-gps.t<15000, ps = gpsOk ? posicion(gps) : null;
    const rec = {
      t:new Date().toISOString(), w, h, nitidez:Math.round(a.sh), banda:bandaDe(ori.b),
      inclinacion:ori.b, giroLateral:ori.g, alpha:ori.a, brujula:ori.brujula??null,
      lat:gpsOk?gps.lat:null, lon:gpsOk?gps.lon:null, precision:gpsOk?gps.acc:null, alt:gpsOk?gps.alt:null,
      gps_dist_m: ps?+ps.d.toFixed(1):null, gps_lateral_m: ps?+ps.lat.toFixed(1):null, camara:cap.camara, blob
    };
    if(est){
      Object.assign(rec,{pasada:'est-'+cap.lin.id, linea:cap.lin.id, estacion:est.estacion.id, toma:est.toma.id,
        x_m:est.estacion.d, y_m:est.estacion.lat, giro_objetivo:est.toma.rel,
        giro_medido: est.hdg!=null && cap.ref0!=null ? +norm180(est.hdg-cap.ref0).toFixed(1) : null, orden:cap.n+1});
    } else {
      rec.pasada = PASADAS[cap.idx].id; rec.orden = cap.n+1;
    }
    rec.id = await req(store('readwrite').add(rec));
    if(est) (H[est.estacion.id] ||= new Set()).add(est.toma.id);
    cap.ref={col:a.f.col,row:a.f.row,g:Float32Array.from(a.f.g)}; cap.lastShot=Date.now(); cap.n++;
    $('#capN').textContent=cap.n;
    const fl=$('#flash'); fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on');
    navigator.vibrate?.(25);
    subir();
    return true;
  }catch(err){
    msg('No se pudo guardar la foto. ¿Hay espacio libre?','bad');
    return false;
  }finally{ cap.ocupado=false; }
}

$('#btnPausa').addEventListener('click', () => {
  if(cap.fase==='fin') return;
  cap.pausa=!cap.pausa;
  $('#btnPausa').textContent = cap.pausa?'Seguir':'Pausar';
  msg(cap.pausa?'En pausa':'Bien, sigue así', cap.pausa?'warn':'');
  if(!cap.pausa){ cap.ref=null; cap.quieto=Date.now(); }
});
$('#btnFin').addEventListener('click', () => {
  $('#preg').hidden=true;
  cap.activa=false; clearTimeout(cap.timer);
  cerrarCamara(); pantallaEncendida(false); etapa('inicio');
  speechSynthesis?.cancel?.();
  toast(`Guardado. Llevas ${cap.n||0} fotos en total.`);
  go('pasadas');
  setTimeout(subir, 1500);
});

// ---------- Nombres y datos para reconstruir ----------
// Estaciones: D05_frente-arriba_123.jpg · Caminando: le_0012_456.jpg
const nombreFoto = r => r.estacion ? `${r.estacion}_${r.toma}_${r.id}.jpg` : `${r.pasada}_${pad(r.orden,4)}_${r.id}.jpg`;
function infoRecorrido(){
  const G=geom();
  return {calle:CFG.calle, inicio:ruta.ini, final:ruta.fin, precision_inicio_m:ruta.accIni, precision_final_m:ruta.accFin,
    respuestas,
    largo_m:+G.L.toFixed(1), rumbo_calle_grados:+G.rumbo.toFixed(1), anchos_m:anchos(),
    plan_version:PLAN_VERSION,
    escala:{bordillo_alto_m:num('m_bordillo',null), puerta_alto_m:num('m_puerta',null), persona_estatura_m:num('m_persona',null), piso_alto_m:num('m_piso',null)},
    ejes:'x = metros desde el inicio hacia el final; y = metros a la izquierda (+) o a la derecha (-) del eje de la calle; giros en grados respecto de mirar hacia el final (+ derecha)',
    lineas:LINEAS.map(l=>{ const E=estaciones(l); return {id:l.id, nombre:l.n, tipo:l.tipo||'calle', separacion_m:E.sep==null?null:+E.sep.toFixed(2), estaciones:E.lista.map(e=>({id:e.id,x_m:e.d,y_m:e.lat})), tomas:tomasDe(l).map(t=>({id:t.id,giro:t.rel,banda:t.b}))}; })};
}

// ---------- Subida automática (Hostinger u otro servidor con PHP) ----------
const subidos = new Set(JSON.parse(localStorage.getItem('pxp-subidos')||'[]'));
let subiendo=false, errSub=0;
function estadoSubida(){
  const el=$('#subTxt'); if(!el) return;
  if(!CFG.clave){ el.hidden=true; return; }
  el.hidden=false;
  req(store('readonly').count()).then(n=>{ el.textContent = `Subidas al servidor: ${Math.min(subidos.size,n)} de ${n}${errSub?' · sin conexión, se reintentará':''}.`; });
}
const soloWifi = () => localStorage.getItem('pxp-solowifi')!=='0';
function hayRedParaSubir(){
  if(!navigator.onLine) return false;
  const c=navigator.connection;
  if(soloWifi() && c && c.type && !['wifi','ethernet'].includes(c.type)) return false;   // en iPhone no se sabe: se intenta
  return true;
}
async function subir(){
  // Las fotos se suben cuando hay conexión y no se está capturando (así la cámara no se pone lenta).
  if(!CFG.clave || subiendo || cap.activa || !hayRedParaSubir() || !db) return;
  subiendo=true;
  try{
    const ids = await req(store('readonly').getAllKeys());
    for(const id of ids){
      if(subidos.has(id)) continue;
      if(cap.activa || !hayRedParaSubir()) break;
      const r = await req(store('readonly').get(id)); if(!r) continue;
      const {blob, ...meta} = r; meta.archivo = nombreFoto(r);
      const fd = new FormData();
      fd.append('clave', CFG.clave); fd.append('sesion', CFG.sesion || String(r.t||'').slice(0,10) || 'general');
      fd.append('meta', JSON.stringify(meta)); fd.append('foto', blob, meta.archivo);
      fd.append('recorrido', JSON.stringify({...infoRecorrido(), observaciones:notasGuardadas()}));
      const ctl = new AbortController(), to = setTimeout(()=>ctl.abort(), 60000);   // señal débil: no quedarse colgado
      const res = await fetch(SERVIDOR+'subir.php', {method:'POST', body:fd, signal:ctl.signal}).finally(()=>clearTimeout(to));
      if(!res.ok) throw new Error('HTTP '+res.status);
      subidos.add(id); localStorage.setItem('pxp-subidos', JSON.stringify([...subidos]));
      errSub=0; estadoSubida(); pintarRed();
    }
  }catch(e){ errSub++; estadoSubida(); }
  finally{ subiendo=false; }
}
setInterval(subir, 15000);

// ---------- Indicador de conexión (cambia solo entre con y sin internet) ----------
async function pintarRed(){
  const el=$('#red'); if(!el || !db) return;
  const n = await req(store('readonly').count()), pend = CFG.clave ? Math.max(0, n-subidos.size) : 0;
  const on = navigator.onLine;
  el.className = 'red '+(on?'on':'off');
  el.textContent = on
    ? (pend ? (cap.activa ? `${pend} por subir al terminar` : `Con internet · subiendo ${pend}`) : 'Con internet')
    : `Sin internet · todo se guarda${pend?` · ${pend} por subir`:''}`;
}
addEventListener('online', () => { toast('Volvió la conexión. Las fotos se subirán solas.'); pintarRed(); subir(); });
addEventListener('offline', () => { toast('Sin internet: sigue trabajando, todo se guarda en el celular.'); pintarRed(); });
setInterval(pintarRed, 5000);
navigator.connection?.addEventListener?.('change', () => { pintarRed(); subir(); });

// ---------- ZIP sin compresión ----------
const CRC = (()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zip(files){
  const enc=new TextEncoder(), parts=[], cent=[]; let off=0;
  for(const f of files){
    const n=enc.encode(f.name), d=f.data, crc=crc32(d);
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true);
    h.setUint16(12,0x21,true); h.setUint32(14,crc,true); h.setUint32(18,d.length,true); h.setUint32(22,d.length,true); h.setUint16(26,n.length,true);
    parts.push(h,n,d);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x0800,true);
    c.setUint16(14,0x21,true); c.setUint32(16,crc,true); c.setUint32(20,d.length,true); c.setUint32(24,d.length,true); c.setUint16(28,n.length,true); c.setUint32(42,off,true);
    cent.push(c,n);
    off += 30+n.length+d.length;
  }
  const cs = cent.reduce((s,x)=>s+x.byteLength,0);
  const e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true); e.setUint16(8,files.length,true); e.setUint16(10,files.length,true); e.setUint32(12,cs,true); e.setUint32(16,off,true);
  return new Blob([...parts,...cent,e],{type:'application/zip'});
}

// ---------- Enviar ----------
let claves=[];
const CAMPOS=['m_calzada','m_vder','m_vizq','m_bordillo','m_puerta','m_persona','m_piso','vehiculos','personas','notas'];
const notasGuardadas = () => Object.fromEntries(['vehiculos','personas','notas'].map(k=>[k,$('#'+k).value.trim()]));
CAMPOS.forEach(id => {
  const el=$('#'+id); el.value=localStorage.getItem('pxp-'+id)||'';
  el.addEventListener('input',()=>{ localStorage.setItem('pxp-'+id,el.value); if(id.startsWith('m_v')||id==='m_calzada') $('#plano').innerHTML = plano(H)+$('#plano figcaption')?.outerHTML; });
});
const enviados = () => JSON.parse(localStorage.getItem('pxp-enviados')||'[]');

async function renderEnviar(){
  claves = await req(store('readonly').getAllKeys());
  const n = claves.length, lotes = Math.ceil(n/CFG.lote);
  let bytes = 0;
  try{ const est = await navigator.storage?.estimate?.(); bytes = est?.usage||0; }catch(_){}
  $('#envResumen').textContent = n
    ? `Tienes ${n} fotos guardadas${bytes?` (unos ${(bytes/1e9).toFixed(1)} GB)`:''}, en ${lotes} ${lotes===1?'lote':'lotes'} de hasta ${CFG.lote} fotos.${CFG.clave?` Ya se subieron ${Math.min(subidos.size,n)} al servidor; los lotes sirven de respaldo.`:''}`
    : 'Todavía no hay fotos. Vuelve al plan y empieza por el paso 1.';
  const ld=$('#lnkDrive'); ld.hidden=!CFG.drive; if(CFG.drive) ld.href=CFG.drive;
  const env = enviados();
  $('#lotes').innerHTML = Array.from({length:lotes},(_,i)=>{
    const a=i*CFG.lote+1, b=Math.min(n,(i+1)*CFG.lote);
    return `<li class="lote${env.includes(i)?' done':''}"><div><b>Lote ${i+1}</b><br><span class="small">Fotos ${a} a ${b}${env.includes(i)?' · enviado':''}</span></div>
      <div class="acts"><button class="btn primary" data-share="${i}">Compartir</button><button class="btn ghost" data-dl="${i}">Descargar</button></div></li>`;
  }).join('');
}
async function armarLote(i){
  const ids = claves.slice(i*CFG.lote,(i+1)*CFG.lote);
  const files=[], meta=[];
  for(const id of ids){
    const r = await req(store('readonly').get(id));
    if(!r) continue;
    const name = nombreFoto(r);
    files.push({name, data:new Uint8Array(await r.blob.arrayBuffer())});
    const {blob, ...m} = r; meta.push({archivo:name, ...m});
  }
  const info = {app:'Captura 3D · Profesionales X Piñas', lote:i+1, recorrido:infoRecorrido(), observaciones:notasGuardadas(), fotos:meta};
  files.push({name:`lote_${pad(i+1,2)}.json`, data:new TextEncoder().encode(JSON.stringify(info,null,1))});
  const nombre = `pinas_${CFG.calle.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-')}_lote${pad(i+1,2)}.zip`;
  return new File([zip(files)], nombre, {type:'application/zip'});
}
function marcar(i){ const e=enviados(); if(!e.includes(i)){e.push(i);localStorage.setItem('pxp-enviados',JSON.stringify(e));} }
$('#lotes').addEventListener('click', async e => {
  const s=e.target.closest('[data-share]'), d=e.target.closest('[data-dl]');
  const b = s||d; if(!b) return;
  const i = +(s?s.dataset.share:d.dataset.dl);
  const txt=b.textContent; b.disabled=true; b.textContent='Preparando…';
  try{
    const f = await armarLote(i);
    if(s && navigator.canShare && navigator.canShare({files:[f]})){ await navigator.share({files:[f], title:f.name}); marcar(i); }
    else {
      if(s) toast('Este navegador no permite compartir el archivo. Se descargará.');
      await descargar(f, f.name);
      marcar(i);
    }
  }catch(err){ if(err && err.name!=='AbortError') toast('No se pudo preparar el lote. Intenta de nuevo.'); }
  finally{ b.disabled=false; b.textContent=txt; renderEnviar(); }
});
let borrarArmado=0;
$('#btnBorrar').addEventListener('click', async () => {
  if(Date.now()-borrarArmado > 5000){
    borrarArmado=Date.now();
    $('#btnBorrar').textContent='Toca otra vez para borrar todo';
    setTimeout(()=>{ $('#btnBorrar').textContent='Borrar todas las fotos del celular'; },5000);
    return;
  }
  borrarArmado=0;
  await req(store('readwrite').clear());
  localStorage.removeItem('pxp-enviados'); localStorage.removeItem('pxp-subidos'); localStorage.removeItem('pxp-resp'); localStorage.removeItem('pxp-saltadas'); respuestas.length=0; subidos.clear(); H={};
  $('#btnBorrar').textContent='Borrar todas las fotos del celular';
  toast('Fotos borradas.');
  renderEnviar();
});

// ---------- Arranque ----------
$('#calleNombre').textContent = CFG.calle;
$('#lnkInicio').href = mapa(CFG.inicio);
$('#lnkFin').href = mapa(CFG.fin);
if(!window.isSecureContext || !navigator.mediaDevices) toast('Abre esta página con https para usar la cámara.');
{
  const e=localStorage.getItem('pxp-etapa'), err=localStorage.getItem('pxp-error');
  if(e && e!=='ok' && e!=='inicio') setTimeout(()=>toast(`La app se cerró sola mientras estaba ${e}. Tus fotos guardadas siguen aquí.`), 800);
  if(err){ console.warn('Último error:', err); localStorage.removeItem('pxp-error'); }
  etapa('inicio');
}
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
// Instalar como app: Android (Chrome) muestra su ventana de instalación con un toque; en iPhone se explica cómo.
{
  const caja=$('#instalar'), btn=$('#instBtn'), txt=$('#instTxt');
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let aviso=null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); aviso=e; if(!instalada && !APP) caja.hidden=false; });
  addEventListener('appinstalled', () => { caja.hidden=true; toast('Listo: Captura 3D quedó instalada con su ícono.'); });
  if(!instalada && IOS){ caja.hidden=false; btn.textContent='Cómo'; txt.textContent='En Safari toca Compartir ⬆️ y luego "Agregar a pantalla de inicio".'; }
  // Opción 2 (solo Android y si no se abrió desde la app ya instalada)
  const dentroApk = document.referrer.startsWith('android-app://org.profesionalesxpinas');
  if(APP){ caja.hidden = true; }
  else if(/Android/i.test(navigator.userAgent) && !dentroApk && !instalada) $('#apkBox').hidden = false;
  $('#apkBtn')?.addEventListener('click', () => setTimeout(() => toast('Abre el archivo descargado (barra de notificaciones › Captura3D.apk) y toca Instalar.'), 800));
  btn?.addEventListener('click', async () => {
    if(aviso){ aviso.prompt(); const r = await aviso.userChoice; aviso=null; if(r.outcome==='accepted') caja.hidden=true; return; }
    toast(IOS ? 'Toca Compartir ⬆️ abajo y elige "Agregar a pantalla de inicio".' : 'En Chrome: menú ⋮ arriba a la derecha › "Instalar app" o "Agregar a pantalla principal".');
  });
}
{ const w=$('#soloWifi'); if(w){ w.checked=soloWifi(); w.addEventListener('change',()=>{ localStorage.setItem('pxp-solowifi', w.checked?'1':'0'); subir(); }); } }
// Lo que comparten los dos proyectos (lo usa iglesia.js)
// Guardar un archivo: en el navegador se descarga; en la app de Android va a la carpeta Descargas, por partes.
async function descargar(blob, nombre){
  if(APP){
    const id = window.AndroidPXP.guardarInicio(nombre), paso = 512*1024;
    for(let i=0;i<blob.size;i+=paso){
      const b = new Uint8Array(await blob.slice(i, i+paso).arrayBuffer());
      let s=''; for(let k=0;k<b.length;k+=0x8000) s += String.fromCharCode.apply(null, b.subarray(k, k+0x8000));
      if(!window.AndroidPXP.guardarParte(id, btoa(s))) throw new Error('No se pudo guardar');
    }
    const ruta = window.AndroidPXP.guardarFin(id);
    toast('Guardado en Descargas: ' + (ruta || nombre)); return;
  }
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
// Clave para subir fotos (en la app no hay enlace con ?clave=)
function ponerClave(v){ v=String(v||'').trim(); CFG.clave=v; try{ localStorage.setItem('pxp-cfg-clave', v); }catch(_){} }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-clave-ok]'); if(!b) return;
  const inp = b.parentElement.querySelector('input'); ponerClave(inp.value); inp.value=''; pintarClaves(); toast(CFG.clave ? 'Clave guardada. Las fotos se subirán solas con Wi-Fi.' : 'Clave borrada.'); subir();
});
function pintarClaves(){ document.querySelectorAll('.clavebox').forEach(c => { c.querySelector('.claveest').textContent = CFG.clave ? '✓ Clave puesta: las fotos se suben solas.' : 'Sin clave: las fotos se guardan en el celular. Pide la clave a Walter.'; }); }
window.PXP = {go, alIr, toast, decir, pantallaEncendida, req, zip, esc, pad, norm180, msgCaptura:msg, IOS, CFG,
  db:()=>db, listo:null, hayRedParaSubir, etapa, APP, SERVIDOR, descargar, pintarClaves};
pintarClaves();
window.PXP.listo = Promise.all([openDB(), cargarPlan()]);
window.PXP.listo.then(()=>{ pintarRed(); subir(); }).catch(e=>{
  const ios = IOS ? ' En iPhone: Ajustes › Safari › desactiva "Bloquear todas las cookies" y no uses navegación privada.' : '';
  const el=$('#toast'); el.textContent=`No se pudo abrir el almacenamiento de fotos (${e.message}).${ios} Luego recarga la página.`; el.hidden=false;
});
}
