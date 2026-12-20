/* Captura 3D · Profesionales X Piñas
   Toma fotos automáticamente mientras la persona camina, descarta las movidas,
   guarda todo en el celular (IndexedDB) y lo exporta en lotes .zip para subir a Drive. */
{
'use strict';

// ---------- Configuración (se puede cambiar por la URL: ?drive=...&calle=...) ----------
const qs = new URLSearchParams(location.search);
const CFG = {
  calle: qs.get('calle') || 'Calle Sucre',
  inicio: [-3.680361, -79.683635],
  fin: [-3.680584, -79.682754],
  drive: qs.get('drive') || '',
  lote: 50,            // fotos por archivo .zip
  calidad: 0.92,       // calidad JPEG
  avance: 0.2,         // fracción del cuadro que debe avanzar para tomar otra foto (~80 % de superposición)
  minMs: 450,          // tiempo mínimo entre fotos
  maxMs: 2500          // si hay movimiento, toma al menos una foto cada 2,5 s
};

// Cada pasada: dónde camina (py en el dibujo), hacia dónde apunta la cámara (a, grados) e inclinación objetivo.
const PASADAS = [
  {id:'d1', t:'Vereda derecha · de frente', i:'Celular de frente a los edificios de tu derecha.', py:61, a:90, m:90},
  {id:'d2', t:'Vereda derecha · hacia adelante', i:'Gira el celular unos 45° hacia donde caminas.', py:61, a:45, m:90},
  {id:'d3', t:'Vereda derecha · hacia atrás', i:'Gira el celular unos 45° hacia atrás.', py:61, a:135, m:90},
  {id:'i1', t:'Vereda izquierda · de frente', i:'Cruza. Celular de frente a los edificios de tu izquierda.', py:19, a:-90, m:90},
  {id:'i2', t:'Vereda izquierda · hacia adelante', i:'Gira el celular unos 45° hacia donde caminas.', py:19, a:-45, m:90},
  {id:'i3', t:'Vereda izquierda · hacia atrás', i:'Gira el celular unos 45° hacia atrás.', py:19, a:-135, m:90},
  {id:'cd', t:'Fachadas completas de la derecha', i:'Desde la vereda izquierda, apunta a la acera de enfrente. Inclina un poco hacia arriba para que entre el último piso.', py:19, a:90, l:46, m:90, up:1},
  {id:'ci', t:'Fachadas completas de la izquierda', i:'Desde la vereda derecha, apunta a la acera de enfrente, un poco hacia arriba.', py:61, a:-90, l:46, m:90, up:1},
  {id:'po', t:'Portales y corredores', i:'Recorre por dentro los portales. Apunta a los lados y un poco hacia arriba.', py:71, a:0, m:60},
  {id:'tx', t:'Materiales y texturas', i:'Acércate a 1 metro y recorre de frente cada material: pisos, paredes, cerámica, madera, metal, barandas, puertas, ventanas y letreros.', py:61, a:90, l:9, m:80, tex:1},
  {id:'mo', t:'Monumento y esquinas', i:'Da una vuelta completa alrededor del monumento y de cada esquina, mirando siempre al centro.', circ:1, m:40},
  {id:'am', t:'Ambiente: autos y personas', i:'Solo como referencia para la animación. Desde una esquina, deja que pasen los autos, motos y peatones típicos. Tómalos de lejos, sin acercarte a las caras.', py:61, a:-90, l:40, m:25}
];

// ---------- Utilidades ----------
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mapa = p => `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;
let toastT;
function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>e.hidden=true,3200);}

// ---------- Base de datos local ----------
let db;
const req = r => new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
function openDB(){
  return new Promise((res,rej)=>{
    const r = indexedDB.open('pxp-captura',1);
    r.onupgradeneeded = () => { const s=r.result.createObjectStore('fotos',{keyPath:'id',autoIncrement:true}); s.createIndex('pasada','pasada'); };
    r.onsuccess = () => res(db=r.result);
    r.onerror = () => rej(r.error);
  });
}
const store = mode => db.transaction('fotos',mode).objectStore('fotos');
const contar = id => req(store('readonly').index('pasada').count(id));

// ---------- Dibujo de cada pasada (vista desde arriba) ----------
function icono(p){
  const fac='#d9d3c7', ver='#c4bfb4', calle='#5a5a58';
  let s=`<svg viewBox="0 0 120 80" aria-hidden="true"><rect width="120" height="80" fill="${calle}"/>`+
    `<rect width="120" height="14" fill="${fac}"/><rect y="14" width="120" height="10" fill="${ver}"/>`+
    `<rect y="56" width="120" height="10" fill="${ver}"/><rect y="66" width="120" height="14" fill="${fac}"/>`+
    `<line x1="6" y1="40" x2="114" y2="40" stroke="#eee" stroke-width="1.5" stroke-dasharray="7 6"/>`;
  if(p.circ){
    s+=`<circle cx="60" cy="40" r="7" fill="#f4efe6" stroke="#d7191f" stroke-width="2"/>`+
       `<circle cx="60" cy="40" r="20" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/>`+
       `<path d="M80 40l-4-5h8z" fill="#fff"/><circle cx="40" cy="40" r="4" fill="#111" stroke="#fff" stroke-width="1.5"/>`+
       `<path d="M44 40l12-6v12z" fill="#d7191f" opacity=".85"/>`;
  } else {
    const L=p.l||20, r=Math.PI/180, a=p.a, x=60, y=p.py;
    const p1=[x+L*Math.cos((a-28)*r), y+L*Math.sin((a-28)*r)], p2=[x+L*Math.cos((a+28)*r), y+L*Math.sin((a+28)*r)];
    s+=`<path d="M${x} ${y}L${p1[0].toFixed(1)} ${p1[1].toFixed(1)}L${p2[0].toFixed(1)} ${p2[1].toFixed(1)}z" fill="#d7191f" opacity=".85"/>`+
       `<circle cx="${x}" cy="${y}" r="4" fill="#111" stroke="#fff" stroke-width="1.5"/>`+
       `<path d="M24 ${y}h12m-4-3l4 3-4 3M84 ${y}h12m-4-3l4 3-4 3" stroke="#fff" stroke-width="1.5" fill="none" opacity=".9"/>`;
  }
  return s+'</svg>';
}

// ---------- Navegación entre pantallas ----------
const screens = ['inicio','pasadas','captura','enviar'];
function go(id){
  screens.forEach(s => $('#'+s).hidden = s!==id);
  $('.top').hidden = id==='captura';
  window.scrollTo(0,0);
  if(id==='pasadas') renderPasadas();
  if(id==='enviar') renderEnviar();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if(b){ e.preventDefault(); go(b.dataset.go); }
});

async function renderPasadas(){
  const counts = await Promise.all(PASADAS.map(p=>contar(p.id)));
  const total = counts.reduce((a,b)=>a+b,0), meta = PASADAS.reduce((a,p)=>a+p.m,0);
  const next = counts.findIndex((n,i)=>n < PASADAS[i].m*0.6);
  $('#lista').innerHTML = PASADAS.map((p,i)=>`
    <li class="pas${i===next?' next':''}">
      ${icono(p)}
      <div>
        <h3>${i+1}. ${esc(p.t)}</h3>
        <p>${esc(p.i)}</p>
        <div class="meta">
          <span class="n${counts[i]>=p.m*0.6?' ok':''}">${counts[i]} de ~${p.m} fotos</span>
          <button class="btn ${i===next?'primary':'ghost'}" data-pas="${i}">${counts[i]?'Continuar':'Empezar'}</button>
        </div>
      </div>
    </li>`).join('');
  $('#totTxt').textContent = `${total} fotos`;
  $('#totBar').style.width = Math.min(100, total/meta*100)+'%';
}
$('#lista').addEventListener('click', e => {
  const b = e.target.closest('[data-pas]');
  if(b) iniciar(+b.dataset.pas);
});

// ---------- Sensores, voz y pantalla encendida ----------
let gps=null, ori={a:null,b:null,g:null}, giro=0, wake=null, sensoresOk=false;
async function pedirSensores(){
  if(sensoresOk) return;
  sensoresOk = true;
  try{ if(typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); }catch(_){}
  try{ if(typeof DeviceMotionEvent!=='undefined' && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission(); }catch(_){}
  addEventListener('deviceorientation', e => { ori={a:e.alpha,b:e.beta,g:e.gamma}; });
  addEventListener('devicemotion', e => {
    const r=e.rotationRate; if(!r) return;
    const m=Math.hypot(r.alpha||0,r.beta||0,r.gamma||0);
    giro = giro*0.7 + m*0.3;
  });
  if('geolocation' in navigator){
    navigator.geolocation.watchPosition(p=>{gps={lat:p.coords.latitude,lon:p.coords.longitude,acc:p.coords.accuracy,alt:p.coords.altitude};},()=>{}, {enableHighAccuracy:true,maximumAge:2000});
  }
  try{ await navigator.storage?.persist?.(); }catch(_){}
}
let ultimaVoz=0;
function decir(t, ya){
  if(!('speechSynthesis' in window)) return;
  const n=Date.now(); if(!ya && n-ultimaVoz<4500) return; ultimaVoz=n;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(t); u.lang='es-419'; u.rate=1.05; speechSynthesis.speak(u);
}
async function pantallaEncendida(on){
  try{
    if(on && 'wakeLock' in navigator) wake = await navigator.wakeLock.request('screen');
    if(!on && wake){ await wake.release(); wake=null; }
  }catch(_){}
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState==='visible' && cap.activa) pantallaEncendida(true); });

// ---------- Cámara y análisis de imagen ----------
const vid = $('#vid');
const AW=128, AH=96;                         // miniatura para medir avance
const cA=document.createElement('canvas'); cA.width=AW; cA.height=AH; const xA=cA.getContext('2d',{willReadFrequently:true});
const cS=document.createElement('canvas'); cS.width=240; cS.height=180; const xS=cS.getContext('2d',{willReadFrequently:true});
const cF=document.createElement('canvas'); const xF=cF.getContext('2d');
let stream=null;
const cap = {activa:false, pausa:false, idx:0, n:0, ref:null, prev:null, prevT:0, lastShot:0, vel:0, nit:[], ocupado:false, quieto:0, timer:null};

function grises(){
  xA.drawImage(vid,0,0,AW,AH);
  const d=xA.getImageData(0,0,AW,AH).data, g=new Float32Array(AW*AH);
  for(let i=0,j=0;i<g.length;i++,j+=4) g[i]=d[j]*.299+d[j+1]*.587+d[j+2]*.114;
  return g;
}
function perfiles(g){
  const col=new Float32Array(AW), row=new Float32Array(AH);
  for(let y=0;y<AH;y++) for(let x=0;x<AW;x++){ const v=g[y*AW+x]; col[x]+=v; row[y]+=v; }
  const norm=a=>{let m=0;for(const v of a)m+=v;m/=a.length;for(let i=0;i<a.length;i++)a[i]-=m;return a;};
  for(let x=0;x<AW;x++) col[x]/=AH; for(let y=0;y<AH;y++) row[y]/=AW;
  return {col:norm(col), row:norm(row), g};
}
function desplazamiento(a,b){         // mejor corrimiento entre dos perfiles, en fracción del ancho
  const n=a.length, max=Math.floor(n*0.45); let best=0, bestE=Infinity;
  for(let s=-max;s<=max;s++){
    let e=0,c=0;
    for(let i=Math.max(0,-s);i<Math.min(n,n-s);i++){ e+=Math.abs(a[i]-b[i+s]); c++; }
    e/=c; if(e<bestE){bestE=e;best=s;}
  }
  return Math.abs(best)/n;
}
function diferencia(g1,g2){ let s=0; for(let i=0;i<g1.length;i+=3) s+=Math.abs(g1[i]-g2[i]); return s/(g1.length/3); }
function nitidez(){                    // varianza del laplaciano en el centro de la imagen
  const vw=vid.videoWidth, vh=vid.videoHeight, sw=vw/2.5, sh=vh/2.5;
  xS.drawImage(vid,(vw-sw)/2,(vh-sh)/2,sw,sh,0,0,240,180);
  const d=xS.getImageData(0,0,240,180).data, W=240, H=180, g=new Float32Array(W*H);
  for(let i=0,j=0;i<g.length;i++,j+=4) g[i]=d[j]*.299+d[j+1]*.587+d[j+2]*.114;
  let m=0,m2=0,c=0;
  for(let y=1;y<H-1;y++) for(let x=1;x<W-1;x++){
    const i=y*W+x, l=4*g[i]-g[i-1]-g[i+1]-g[i-W]-g[i+W]; m+=l; m2+=l*l; c++;
  }
  m/=c; return m2/c-m*m;
}

async function abrirCamara(){
  if(stream) return;
  stream = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:3840}, height:{ideal:2160}, frameRate:{ideal:30}}});
  vid.srcObject = stream;
  await vid.play().catch(()=>{});
  await new Promise(r => vid.videoWidth ? r() : vid.addEventListener('loadedmetadata', r, {once:true}));
}
function cerrarCamara(){ if(stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; vid.srcObject=null; } }

async function iniciar(i){
  const p = PASADAS[i];
  go('captura');
  $('#capTitulo').textContent = `${i+1}. ${p.t}`;
  $('#capInst').textContent = p.i;
  msg('Preparando cámara…');
  Object.assign(cap,{activa:true,pausa:false,idx:i,ref:null,prev:null,prevT:0,lastShot:0,vel:0,nit:[],quieto:Date.now()});
  cap.n = await contar(p.id);
  $('#capN').textContent = cap.n;
  $('#btnPausa').textContent = 'Pausar';
  const z = p.up ? [95,118] : [78,102];                 // zona de inclinación ideal (beta)
  $('#lvZone').style.top = (100-((z[1]-45)/90*100))+'%';
  $('#lvZone').style.height = ((z[1]-z[0])/90*100)+'%';
  cap.zona = z;
  try{
    await pedirSensores();
    await abrirCamara();
  }catch(err){
    msg('No se pudo abrir la cámara. Revisa los permisos del navegador.','bad');
    return;
  }
  pantallaEncendida(true);
  msg('Listo. Camina despacio.');
  decir(`Pasada ${i+1}. ${p.t}. ${p.i} Empieza a caminar despacio.`, true);
  bucle();
}

function msg(t, cls){ const e=$('#capMsg'); e.textContent=t; e.className='msg'+(cls?' '+cls:''); }

function nivel(){
  if(ori.b==null) return null;
  const b=Math.max(45,Math.min(135,ori.b));
  $('#lvDot').style.top = (100-((b-45)/90*100))+'%';
  if(ori.b < cap.zona[0]-8) return 'Sube un poco el celular';
  if(ori.b > cap.zona[1]+8) return 'Baja un poco el celular';
  return null;
}

async function bucle(){
  if(!cap.activa) return;
  cap.timer = setTimeout(bucle, 130);
  if(cap.pausa || cap.ocupado || !vid.videoWidth) return;
  const now = Date.now();
  const f = perfiles(grises());
  const sh = nitidez();
  cap.nit.push(sh); if(cap.nit.length>40) cap.nit.shift();
  const med = [...cap.nit].sort((a,b)=>a-b)[Math.floor(cap.nit.length*0.6)] || sh;
  const nitida = sh >= med*0.7;
  const q=$('#capQ'); q.className='q '+(sh>=med*0.85?'good':nitida?'mid':'bad');

  // velocidad: cuánto se movió la imagen desde el último análisis
  if(cap.prev){
    const d = Math.max(desplazamiento(cap.prev.col,f.col), desplazamiento(cap.prev.row,f.row));
    const dt = (now-cap.prevT)/1000 || .13;
    cap.vel = cap.vel*0.6 + (d/dt)*0.4;
  }
  cap.prev=f; cap.prevT=now;
  const rapido = cap.vel > 0.55 || giro > 70;
  const sp=$('#capSpd'); sp.style.width=Math.min(100,cap.vel/0.55*70)+'%'; sp.className=rapido?'fast':'';

  // avance respecto de la última foto tomada
  let avance = 1, cambio = 255;
  if(cap.ref){
    avance = Math.max(desplazamiento(cap.ref.col,f.col), desplazamiento(cap.ref.row,f.row));
    cambio = diferencia(cap.ref.g,f.g);
  }
  const movido = avance>0.04 || cambio>10;
  if(movido) cap.quieto = now;

  const aviso = nivel();
  if(rapido){ msg('Más despacio','bad'); decir('Más despacio'); }
  else if(!nitida){ msg('Sostén firme el celular','warn'); }
  else if(aviso){ msg(aviso,'warn'); decir(aviso); }
  else if(now-cap.quieto > 8000){ msg('Avanza un paso','warn'); decir('Avanza un paso'); }
  else msg('Bien, sigue así');

  const toca = !cap.ref || avance>=CFG.avance || cambio>=28 || (movido && now-cap.lastShot>CFG.maxMs);
  if(toca && nitida && !rapido && now-cap.lastShot>=CFG.minMs) await disparar(f, sh);
}

async function disparar(f, sh){
  cap.ocupado = true;
  try{
    const w=vid.videoWidth, h=vid.videoHeight;
    if(cF.width!==w||cF.height!==h){ cF.width=w; cF.height=h; }
    xF.drawImage(vid,0,0,w,h);
    const blob = await new Promise(r=>cF.toBlob(r,'image/jpeg',CFG.calidad));
    if(!blob) throw new Error('sin imagen');
    const p = PASADAS[cap.idx];
    await req(store('readwrite').add({
      pasada:p.id, orden:cap.n+1, t:new Date().toISOString(), w, h, nitidez:Math.round(sh),
      lat:gps?.lat??null, lon:gps?.lon??null, precision:gps?.acc??null, alt:gps?.alt??null,
      rumbo:ori.a, inclinacion:ori.b, giroLateral:ori.g, blob
    }));
    cap.ref=f; cap.lastShot=Date.now(); cap.n++;
    $('#capN').textContent=cap.n;
    const fl=$('#flash'); fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on');
    navigator.vibrate?.(25);
    if(cap.n===p.m) decir('Buen trabajo. Ya tienes suficientes fotos en esta pasada. Termina cuando llegues al final.', true);
  }catch(err){
    msg('No se pudo guardar la foto. ¿Hay espacio libre?','bad');
  }finally{ cap.ocupado=false; }
}

$('#btnPausa').addEventListener('click', () => {
  cap.pausa=!cap.pausa;
  $('#btnPausa').textContent = cap.pausa?'Seguir':'Pausar';
  msg(cap.pausa?'En pausa':'Bien, sigue así', cap.pausa?'warn':'');
  if(!cap.pausa){ cap.ref=null; cap.quieto=Date.now(); }
});
$('#btnFin').addEventListener('click', () => {
  cap.activa=false; clearTimeout(cap.timer);
  cerrarCamara(); pantallaEncendida(false);
  decir(`Pasada terminada con ${cap.n} fotos.`, true);
  toast(`Pasada ${cap.idx+1} guardada: ${cap.n} fotos.`);
  go('pasadas');
});

// ---------- ZIP sin compresión (las JPEG ya vienen comprimidas) ----------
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
const CAMPOS=['medida','vehiculos','personas','notas'];
const notasGuardadas = () => Object.fromEntries(CAMPOS.map(k=>[k,$('#'+k).value.trim()]));
CAMPOS.forEach(id => {
  const el=$('#'+id); el.value=localStorage.getItem('pxp-'+id)||'';
  el.addEventListener('input',()=>localStorage.setItem('pxp-'+id,el.value));
});
const enviados = () => JSON.parse(localStorage.getItem('pxp-enviados')||'[]');

async function renderEnviar(){
  claves = await req(store('readonly').getAllKeys());
  const n = claves.length, lotes = Math.ceil(n/CFG.lote);
  let bytes = 0;
  try{ const est = await navigator.storage?.estimate?.(); bytes = est?.usage||0; }catch(_){}
  $('#envResumen').textContent = n
    ? `Tienes ${n} fotos guardadas${bytes?` (unos ${(bytes/1e9).toFixed(1)} GB)`:''}, en ${lotes} ${lotes===1?'lote':'lotes'} de hasta ${CFG.lote} fotos.`
    : 'Todavía no hay fotos. Vuelve a las pasadas y empieza por la primera.';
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
    const name = `${r.pasada}_${String(r.orden).padStart(4,'0')}_${r.id}.jpg`;
    files.push({name, data:new Uint8Array(await r.blob.arrayBuffer())});
    const {blob, ...m} = r; meta.push({archivo:name, ...m});
  }
  const info = {app:'Captura 3D · Profesionales X Piñas', calle:CFG.calle, inicio:CFG.inicio, fin:CFG.fin, lote:i+1, ...notasGuardadas(), fotos:meta};
  files.push({name:`lote_${String(i+1).padStart(2,'0')}.json`, data:new TextEncoder().encode(JSON.stringify(info,null,1))});
  const nombre = `pinas_${CFG.calle.toLowerCase().replace(/[^a-z0-9]+/g,'-')}_lote${String(i+1).padStart(2,'0')}.zip`;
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
    if(s && navigator.canShare && navigator.canShare({files:[f]})){
      await navigator.share({files:[f], title:f.name});
      marcar(i);
    } else {
      if(s) toast('Este navegador no permite compartir el archivo. Se descargará.');
      const a=document.createElement('a'); a.href=URL.createObjectURL(f); a.download=f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      marcar(i);
    }
  }catch(err){
    if(err && err.name!=='AbortError') toast('No se pudo preparar el lote. Intenta de nuevo.');
  }finally{ b.disabled=false; b.textContent=txt; renderEnviar(); }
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
  localStorage.removeItem('pxp-enviados');
  $('#btnBorrar').textContent='Borrar todas las fotos del celular';
  toast('Fotos borradas.');
  renderEnviar();
});

// ---------- Arranque ----------
$('#calleNombre').textContent = CFG.calle;
$('#lnkInicio').href = mapa(CFG.inicio);
$('#lnkFin').href = mapa(CFG.fin);
if(!window.isSecureContext || !navigator.mediaDevices) toast('Abre esta página con https para usar la cámara.');
openDB().catch(()=>toast('Este navegador no permite guardar fotos. Usa Chrome o Safari actualizados.'));
}
