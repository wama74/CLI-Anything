/* Captura 3D · Proyectos
   La app se instala una sola vez. Cada equipo de Blender manda un ZIP de proyecto (ver CONTRATO_PROYECTO_CAPTURA.md):
   manifest.json + imágenes de referencia. Aquí se abre el ZIP, se guarda en el celular (sirve sin internet)
   y se ofrece en la pantalla inicial junto a los proyectos incluidos. */
(() => {
'use strict';
const P = window.PXP;
const $ = s => document.querySelector(s);

// Proyectos incluidos en la app
const INCLUIDOS = [
  {id:'iglesia', titulo:'Iglesia', descripcion:'60 tomas guiadas con la imagen de Blender encima: exterior e interior.', base:'iglesia/', incluido:true},
];

const packs = mode => P.db().transaction('packs', mode).objectStore('packs');
const urls = {};      // id -> {ruta: blobURL}

// ---------- Leer ZIP (sin librerías; "stored" y "deflate") ----------
async function leerZip(file){
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let e = buf.length - 22;
  while(e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if(e < 0) throw new Error('No es un archivo ZIP válido');
  const n = dv.getUint16(e+10, true); let p = dv.getUint32(e+16, true);
  const dec = new TextDecoder(), salida = {};
  for(let i=0;i<n;i++){
    if(dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP dañado');
    const metodo = dv.getUint16(p+10, true), comp = dv.getUint32(p+20, true);
    const ln = dv.getUint16(p+28, true), le = dv.getUint16(p+30, true), lc = dv.getUint16(p+32, true), off = dv.getUint32(p+42, true);
    const nombre = dec.decode(buf.subarray(p+46, p+46+ln));
    p += 46 + ln + le + lc;
    if(nombre.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store)/.test(nombre)) continue;
    const ini = off + 30 + dv.getUint16(off+26, true) + dv.getUint16(off+28, true);
    const datos = buf.subarray(ini, ini + comp);
    let bytes;
    if(metodo === 0) bytes = datos;
    else if(metodo === 8){
      if(typeof DecompressionStream === 'undefined') throw new Error('Este celular no puede abrir ZIP comprimidos. Actualiza Chrome.');
      bytes = new Uint8Array(await new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    } else throw new Error(`Compresión ${metodo} no soportada (usa ZIP normal)`);
    salida[nombre] = bytes;
  }
  return salida;
}
const tipo = n => /\.png$/i.test(n) ? 'image/png' : /\.jpe?g$/i.test(n) ? 'image/jpeg' : /\.json$/i.test(n) ? 'application/json' : /\.md$/i.test(n) ? 'text/markdown' : 'application/octet-stream';

// Valida y guarda un ZIP de proyecto
async function cargarZip(file){
  const arch = await leerZip(file);
  // El manifest puede venir en la raíz o dentro de una carpeta
  const rutaM = Object.keys(arch).filter(k => /(^|\/)manifest\.json$/i.test(k)).sort((a,b)=>a.length-b.length)[0];
  if(!rutaM) throw new Error('El ZIP no trae manifest.json');
  const raiz = rutaM.slice(0, rutaM.length - 'manifest.json'.length);
  let M; try{ M = JSON.parse(new TextDecoder().decode(arch[rutaM])); }catch(_){ throw new Error('manifest.json no se puede leer (JSON inválido)'); }
  if(!Array.isArray(M.shots) || !M.shots.length) throw new Error('manifest.json no trae la lista "shots"');
  const info = M.project_info || {};
  const id = String(info.id || M.project || file.name.replace(/\.zip$/i,'')).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-|-$/g,'').slice(0,40) || 'proyecto';
  if(INCLUIDOS.some(x => x.id === id) && !info.id) throw new Error('Este proyecto ya está incluido en la app');
  const archivos = {}, faltan = [];
  for(const [k,v] of Object.entries(arch)){ if(k.startsWith(raiz) && k !== rutaM) archivos[k.slice(raiz.length)] = new Blob([v], {type:tipo(k)}); }
  for(const s of M.shots) for(const a of Object.values(s.assets||{})) if(a && !archivos[a]) faltan.push(a);
  const reg = {id, titulo: info.title_es || info.title || M.project || id, descripcion: info.description_es || info.description || `${M.shots.length} tomas guiadas.`,
    ubicacion: info.location || null, manifest: M, archivos, cargado: new Date().toISOString(), faltan: faltan.length};
  await P.req(packs('readwrite').put(reg));
  delete urls[id];
  return reg;
}

async function lista(){
  let cargados = [];
  try{ cargados = await P.req(packs('readonly').getAll()); }catch(_){}
  return [...INCLUIDOS, ...cargados.map(r => ({id:r.id, titulo:r.titulo, descripcion:r.descripcion, cargado:r.cargado, faltan:r.faltan}))];
}

// Abre un proyecto para el motor de captura: {id, titulo, manifest, asset(ruta)->url}
async function abrir(id){
  const inc = INCLUIDOS.find(x => x.id === id);
  if(inc){
    const M = await (await fetch(inc.base + 'manifest.json')).json();
    return {id, titulo: inc.titulo, incluido:true, base: inc.base, manifest: M, asset: r => r ? inc.base + r : ''};
  }
  const reg = await P.req(packs('readonly').get(id));
  if(!reg) throw new Error('Proyecto no encontrado');
  const u = urls[id] ||= {};
  return {id, titulo: reg.titulo, incluido:false, manifest: reg.manifest,
    asset: r => { if(!r) return ''; if(!u[r] && reg.archivos[r]) u[r] = URL.createObjectURL(reg.archivos[r]); return u[r] || ''; }};
}
async function borrar(id){ await P.req(packs('readwrite').delete(id)); }

// ---------- Pantalla inicial: tarjetas de proyectos ----------
async function pintar(){
  const cont = $('#proysExtra'); if(!cont) return;
  await P.listo.catch(()=>{});
  const L = (await lista()).filter(p => !p.incluido);
  cont.innerHTML = L.map(p => `<div class="proywrap"><button class="proy" data-proy="${P.esc(p.id)}">
      <svg viewBox="0 0 120 70" aria-hidden="true"><rect width="120" height="70" fill="#1c2a44"/><path d="M20 58 L60 14 L100 58 Z" fill="none" stroke="#7fb0ff" stroke-width="3"/><circle cx="60" cy="40" r="6" fill="#d7191f"/></svg>
      <b>${P.esc(p.titulo)}</b><span>${P.esc(p.descripcion)}${p.faltan?` · ⚠️ faltan ${p.faltan} imágenes`:''}</span></button>
      <button class="btn ghost proyx" data-borrar="${P.esc(p.id)}" aria-label="Quitar ${P.esc(p.titulo)}">Quitar</button></div>`).join('');
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-proy]');
  if(b){ e.preventDefault(); localStorage.setItem('pxp-proyecto-actual', b.dataset.proy); P.go('iglesia'); return; }
  const x = e.target.closest('[data-borrar]');
  if(x){ e.preventDefault(); x.dataset.ok ? (await borrar(x.dataset.borrar), pintar(), P.toast('Proyecto quitado. Las fotos tomadas siguen guardadas.')) : (x.dataset.ok='1', x.textContent='Toca otra vez para quitar'); }
});
$('#zipProyecto')?.addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  const est = $('#zipEstado'); est.textContent = 'Abriendo el proyecto…'; est.className = 'small';
  try{
    const r = await cargarZip(f);
    est.textContent = `✓ Proyecto "${r.titulo}" cargado: ${r.manifest.shots.length} tomas.${r.faltan?` Ojo: faltan ${r.faltan} imágenes en el ZIP.`:''}`;
    await pintar();
  }catch(err){ est.textContent = '✕ ' + err.message; est.className = 'small err'; }
});
P.alIr.proyecto = () => { pintar(); };
window.PXP.proyectos = {lista, abrir, cargarZip, leerZip, pintar, INCLUIDOS};
P.listo.then(pintar).catch(()=>{});
})();
