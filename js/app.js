/* Viva Bolivia: Rutas GPS — versión web (para computador).
   Datos: los mismos de la app (OpenStreetMap ODbL, Guía Urbana GAMSC, Mi Teleférico, etc.).
   Servicios externos: OpenFreeMap (mapa), Photon (búsqueda de direcciones), Valhalla de FOSSGIS (rutas en auto, moto y a pie). */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } if (html) e.innerHTML = html; return e; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const aviso = (t, ms = 3500) => { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(aviso.t); aviso.t = setTimeout(() => a.hidden = true, ms); };
const km = m => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1).replace('.', ',') + ' km' : Math.round(m) + ' m';
const min = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const bs = v => 'Bs ' + Number(v).toFixed(2).replace('.', ',').replace(',00', '');
function dist(a, b) { const R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r; const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
function decode(str, prec = 5) { const f = 10 ** prec; let i = 0, la = 0, lo = 0; const out = []; while (i < str.length) { for (const k of [0, 1]) { let r = 0, s = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); const d = (r & 1) ? ~(r >> 1) : (r >> 1); if (k === 0) la += d; else lo += d; } out.push([la / f, lo / f]); } return out; }
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); };

const TIPOS = { MICRO: ['Micro', '🚌'], MINIBUS: ['Minibús', '🚐'], TRUFI: ['Trufi', '🚙'], BUS: ['Bus', '🚍'], TELEFERICO: ['Teleférico', '🚡'], TREN: ['Tren', '🚆'], TAXI: ['Taxi', '🚕'], MOTOTAXI: ['Mototaxi', '🛵'] };
const TERM = { TERMINAL: ['Terminal de buses', '🚌'], PARADA: ['Parada interprovincial', '🚏'], AEROPUERTO: ['Aeropuerto', '✈️'], TELEFERICO: ['Estación de teleférico', '🚡'], TREN: ['Estación de tren', '🚆'] };
const CAT = { TURISMO: '🏛️', EDUCACION: '🎓', SALUD: '🏥', HOSPITAL: '🏥', COMIDA: '🍽️', RESTAURANTE: '🍽️', MERCADO: '🧺', BANCO: '🏦', IGLESIA: '⛪', PARQUE: '🌳', HOTEL: '🛏️', TIENDA: '🛍️', GOBIERNO: '🏢', POLICIA: '👮', TRANSPORTE: '🚌', DEPORTE: '⚽', CULTURA: '🎭', COMBUSTIBLE: '⛽', FARMACIA: '💊' };

const S = { bo: null, ciudad: null, ciudades: {}, pueblos: [], indice: [], origen: null, destino: null, modo: 'micro', mkO: null, mkD: null, historia: null, museoSC: null, jerga: null, mapaListo: false, colaMapa: [] };

/* ------------------------------------------------------------------ mapa */
const map = new maplibregl.Map({ container: 'mapa', style: 'https://tiles.openfreemap.org/styles/liberty', center: [-64.6, -16.6], zoom: 5.2, attributionControl: false });
map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> · <a href="https://openfreemap.org" target="_blank">OpenFreeMap</a>' }));
const vacio = { type: 'FeatureCollection', features: [] };
map.on('load', () => {
  map.addSource('lineas', { type: 'geojson', data: vacio });
  map.addSource('ruta', { type: 'geojson', data: vacio });
  map.addSource('caminar', { type: 'geojson', data: vacio });
  map.addLayer({ id: 'lineas-borde', type: 'line', source: 'lineas', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 8, 'line-opacity': .9 } });
  map.addLayer({ id: 'lineas', type: 'line', source: 'lineas', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5 } });
  map.addLayer({ id: 'ruta-borde', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#00502a', 'line-width': 10 } });
  map.addLayer({ id: 'ruta', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['coalesce', ['get', 'color'], '#00C060'], 'line-width': 6 } });
  map.addLayer({ id: 'caminar', type: 'line', source: 'caminar', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#3F5A4B', 'line-width': 4, 'line-dasharray': [1, 1.6] } });
  S.mapaListo = true; S.colaMapa.splice(0).forEach(f => f());
});
const enMapa = f => S.mapaListo ? f() : S.colaMapa.push(f);
const fc = feats => ({ type: 'FeatureCollection', features: feats });
const lineaGeo = (coords, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords.map(p => [p[1], p[0]]) } });
function encuadrar(puntos, pad = 70) { if (!puntos.length) return; const b = new maplibregl.LngLatBounds(); puntos.forEach(p => b.extend([p[1], p[0]])); map.fitBounds(b, { padding: { top: pad, bottom: pad, left: pad, right: pad }, maxZoom: 16, duration: 700 }); }
function limpiarMapa() { enMapa(() => { ['lineas', 'ruta', 'caminar'].forEach(s => map.getSource(s).setData(vacio)); }); }
function marcador(color, ll, texto) { const d = el('div', { class: 'marcador' }); d.style.background = color; const m = new maplibregl.Marker({ element: d, anchor: 'bottom-left' }).setLngLat([ll[1], ll[0]]); if (texto) m.setPopup(new maplibregl.Popup({ offset: 18 }).setHTML(texto)); return m.addTo(map); }
let mkLugar = null;
function verEnMapa(ll, nombre, detalle = '') { irA('mapa'); setTimeout(() => { map.resize(); if (mkLugar) mkLugar.remove(); mkLugar = marcador('#FFC20E', ll, `<b>${esc(nombre)}</b><br><small>${esc(detalle)}</small><br><a href="#" class="irAqui">Cómo llegar aquí</a>`); mkLugar.togglePopup(); map.flyTo({ center: [ll[1], ll[0]], zoom: 15 }); }, 60); }
document.addEventListener('click', e => { if (e.target.matches('.irAqui')) { e.preventDefault(); const p = mkLugar.getLngLat(); const t = mkLugar.getPopup().getElement().querySelector('b')?.textContent || 'Destino'; ponerDestino({ nombre: t, lat: p.lat, lng: p.lng }); mkLugar.remove(); mkLugar = null; } });

/* ------------------------------------------------------------------ navegación */
const SECC = ['mapa', 'lineas', 'terminales', 'lugares', 'historia', 'jerga', 'ayuda', 'info'];
function irA(s, extra) { location.hash = '#/' + s + (extra ? '/' + extra : ''); }
async function ruta() {
  const [, s = 'mapa', x] = location.hash.split('/'); const sec = SECC.includes(s) ? s : 'mapa';
  $$('.seccion').forEach(e => e.classList.toggle('activa', e.id === 's-' + sec || (e.id === 's-mapa')));
  $$('.seccion.pagina').forEach(e => e.classList.toggle('activa', e.id === 's-' + sec));
  $$('#menu a').forEach(a => a.classList.toggle('on', a.dataset.s === sec));
  if (sec === 'mapa') setTimeout(() => map.resize(), 30);
  try {
    if (sec === 'lineas') await pagLineas();
    if (sec === 'terminales') await pagTerminales();
    if (sec === 'lugares') await pagLugares();
    if (sec === 'historia') await pagHistoria(x);
    if (sec === 'jerga') await pagJerga();
    if (sec === 'ayuda') pagAyuda();
    if (sec === 'info') pagInfo();
  } catch (e) { console.error(e); aviso('No se pudo cargar esta parte. Revisa tu conexión a internet.'); }
  window.scrollTo(0, 0); $('#s-' + sec)?.scrollTo?.(0, 0);
}
window.addEventListener('hashchange', ruta);

/* ------------------------------------------------------------------ datos */
async function cargarCiudad(id) {
  if (!S.ciudades[id]) S.ciudades[id] = getJSON(`data/ciudad_${id}.json`).then(d => { d.lineas.forEach(l => { l.pts = null; }); return d; });
  return S.ciudades[id];
}
const pts = l => l.pts || (l.pts = decode(l.trazo));
function ciudadInfo(id) { return S.bo.ciudades.find(c => c.id === id); }
function selectorCiudad(sel, valor, onCambio) {
  sel.innerHTML = S.bo.ciudades.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('');
  sel.value = valor; sel.onchange = () => onCambio(sel.value);
}
async function ponerCiudad(id, volar = true) {
  S.ciudad = id; localStorage.setItem('vb_ciudad', id); $('#ciudad').value = id;
  const c = ciudadInfo(id); if (volar) map.flyTo({ center: [c.lng, c.lat], zoom: 12.3 });
  const d = await cargarCiudad(id); armarIndice(d);
}
function armarIndice(d) {
  const it = [];
  for (const p of S.pueblos) it.push({ n: p[0], d: p[4] ? `Pueblo · ${p[4]}` : 'Pueblo', lat: p[1], lng: p[2], ico: p[3] === 'C' ? '🏙️' : '🏘️', peso: p[3] === 'C' ? 3 : 1 });
  for (const t of S.bo.terminales) it.push({ n: t[0], d: `${TERM[t[1]]?.[0] || t[1]} · ${t[4] || ''}`, lat: t[2], lng: t[3], ico: TERM[t[1]]?.[1] || '🚌', peso: 2 });
  for (const l of d.lugares || []) it.push({ n: l[0], d: (l[4] || '').slice(0, 90), lat: l[2], lng: l[3], ico: CAT[l[1]] || '📍', peso: 2 });
  for (const l of d.lineas) it.push({ n: `Línea ${l.codigo} · ${l.nombre}`, d: TIPOS[l.tipo]?.[0] || l.tipo, linea: l, ico: TIPOS[l.tipo]?.[1] || '🚌', peso: 2 });
  it.forEach(x => x.k = norm(x.n)); S.indice = it;
}

/* ------------------------------------------------------------------ buscador */
let campoActivo = null, selIdx = -1, ultimas = [];
function buscarLocal(q) {
  const w = norm(q).split(' ').filter(Boolean); if (!w.length) return [];
  const r = []; for (const x of S.indice) { if (w.every(p => x.k.includes(p))) { const ini = x.k.startsWith(w[0]) ? 2 : 0; r.push([x, ini + x.peso]); if (r.length > 400) break; } }
  return r.sort((a, b) => b[1] - a[1] || a[0].n.length - b[0].n.length).slice(0, 8).map(a => a[0]);
}
let tPhoton = null, ctrlPhoton = null;
async function buscarPhoton(q) {
  if (ctrlPhoton) ctrlPhoton.abort(); ctrlPhoton = new AbortController();
  const c = ciudadInfo(S.ciudad);
  const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=default&bbox=-69.7,-22.95,-57.4,-9.6&lat=${c.lat}&lon=${c.lng}`;
  const r = await fetch(u, { signal: ctrlPhoton.signal }); const j = await r.json();
  return j.features.filter(f => f.properties.countrycode === 'BO').map(f => { const p = f.properties; return { n: p.name || [p.street, p.housenumber].filter(Boolean).join(' '), d: [p.street && p.name ? p.street : '', p.district, p.city || p.county, p.state].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], ico: '📌' }; }).filter(x => x.n);
}
function pintarSug(lista) {
  ultimas = lista; selIdx = -1; const ul = $('#sugerencias');
  ul.innerHTML = lista.map((x, i) => `<li data-i="${i}"><span class="ico">${x.ico}</span><span><b>${esc(x.n)}</b><small>${esc(x.d || '')}</small></span></li>`).join('');
}
function alEscribir(inp) {
  campoActivo = inp; const q = inp.value.trim();
  if (q.length < 2) { pintarSug([]); return; }
  const loc = buscarLocal(q); pintarSug(loc);
  clearTimeout(tPhoton); tPhoton = setTimeout(async () => { try { const f = await buscarPhoton(q); if (inp.value.trim() !== q) return; pintarSug([...loc, ...f].slice(0, 12)); } catch (e) { } }, 350);
}
function elegir(x) {
  pintarSug([]);
  if (x.linea) { verLinea(x.linea); campoActivo.value = ''; return; }
  const p = { nombre: x.n, lat: x.lat, lng: x.lng };
  if (campoActivo.id === 'origen') ponerOrigen(p); else ponerDestino(p);
}
['origen', 'destino'].forEach(id => {
  const inp = $('#' + id);
  inp.addEventListener('input', () => alEscribir(inp));
  inp.addEventListener('focus', () => { campoActivo = inp; if (inp.value.trim().length >= 2) alEscribir(inp); });
  inp.addEventListener('keydown', e => {
    const n = ultimas.length; if (!n) return;
    if (e.key === 'ArrowDown') { selIdx = (selIdx + 1) % n; e.preventDefault(); }
    else if (e.key === 'ArrowUp') { selIdx = (selIdx - 1 + n) % n; e.preventDefault(); }
    else if (e.key === 'Enter') { elegir(ultimas[Math.max(0, selIdx)]); e.preventDefault(); return; }
    else if (e.key === 'Escape') { pintarSug([]); return; }
    $$('#sugerencias li').forEach((li, i) => li.classList.toggle('sel', i === selIdx));
  });
});
$('#sugerencias').addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); elegir(ultimas[+li.dataset.i]); } });
document.addEventListener('click', e => { if (!e.target.closest('.buscador')) pintarSug([]); });

function ponerOrigen(p, mover = true) { S.origen = p; $('#origen').value = p.nombre; if (S.mkO) S.mkO.remove(); S.mkO = marcador('#009A4E', [p.lat, p.lng], `<b>Partida</b><br>${esc(p.nombre)}`); if (mover && !S.destino) map.flyTo({ center: [p.lng, p.lat], zoom: 14 }); if (S.destino) comoLlegar(); }
function ponerDestino(p, mover = true) { S.destino = p; $('#destino').value = p.nombre; if (S.mkD) S.mkD.remove(); S.mkD = marcador('#C8102E', [p.lat, p.lng], `<b>Destino</b><br>${esc(p.nombre)}`); if (mover && !S.origen) map.flyTo({ center: [p.lng, p.lat], zoom: 14 }); if (S.origen) comoLlegar(); }
map.on('click', e => { if (e.originalEvent.target.closest('.maplibregl-marker')) return; ponerDestino({ nombre: `Punto en el mapa (${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)})`, lat: e.lngLat.lat, lng: e.lngLat.lng }, false); });
map.on('contextmenu', e => ponerOrigen({ nombre: `Punto en el mapa (${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)})`, lat: e.lngLat.lat, lng: e.lngLat.lng }, false));
$('#miUbic').onclick = () => {
  if (!navigator.geolocation) return aviso('Tu navegador no permite usar la ubicación.');
  aviso('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition(p => ponerOrigen({ nombre: 'Mi ubicación', lat: p.coords.latitude, lng: p.coords.longitude }), () => aviso('No se pudo obtener tu ubicación. Escribe el punto de partida o haz clic derecho en el mapa.'), { enableHighAccuracy: true, timeout: 12000 });
};
$$('#modos button').forEach(b => b.onclick = () => { $$('#modos button').forEach(x => x.classList.toggle('on', x === b)); S.modo = b.dataset.m; if (S.origen && S.destino) comoLlegar(); });
$('#comoLlegar').onclick = () => {
  if (!S.destino) { $('#destino').focus(); return aviso('Primero escribe a dónde vas, o haz clic en el mapa.'); }
  if (!S.origen) { $('#origen').focus(); return aviso('Ahora elige el punto de partida: escríbelo, usa tu ubicación o haz clic derecho en el mapa.'); }
  comoLlegar();
};

/* ------------------------------------------------------------------ cómo llegar */
const VALHALLA = { auto: 'auto', moto: 'motorcycle', pie: 'pedestrian' };
async function comoLlegar() {
  const res = $('#resultado'); limpiarMapa();
  if (S.modo === 'micro') return planMicro();
  res.innerHTML = '<div class="tarjeta">Calculando la ruta…</div>';
  const q = { locations: [{ lat: S.origen.lat, lon: S.origen.lng }, { lat: S.destino.lat, lon: S.destino.lng }], costing: VALHALLA[S.modo], units: 'kilometers', language: 'es-ES', directions_options: { language: 'es-ES' } };
  try {
    const r = await fetch('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)));
    const j = await r.json(); if (!j.trip) throw new Error(j.error || 'sin ruta');
    const leg = j.trip.legs[0], coords = decode(leg.shape, 6), sm = j.trip.summary;
    enMapa(() => map.getSource('ruta').setData(fc([lineaGeo(coords, { color: S.modo === 'pie' ? '#0B63C4' : '#00C060' })])));
    encuadrar(coords, 80);
    const nom = { auto: '🚗 En auto', moto: '🏍️ En moto', pie: '🚶 A pie' }[S.modo];
    res.innerHTML = `<div class="tarjeta"><h4>${nom}</h4><div class="resumen"><b>${min(sm.time)}</b><span>${km(sm.length * 1000)}</span></div>
      <ol class="pasos">${leg.maneuvers.map(m => `<li>${esc(m.instruction)}<span>${m.length ? km(m.length * 1000) : ''}</span></li>`).join('')}</ol>
      <p class="tenue">Ruta calculada con datos de OpenStreetMap. El tiempo es aproximado y no incluye el tráfico.</p></div>`;
  } catch (e) { res.innerHTML = `<div class="tarjeta">No se pudo calcular la ruta en este momento. Revisa los puntos o inténtalo de nuevo en un rato.</div>`; }
}
function cercanos(linea, p, maxM) {
  const P = pts(linea); let best = [Infinity, -1];
  for (let i = 0; i < P.length; i++) { const d = dist(P[i], p); if (d < best[0]) best = [d, i]; }
  return best[0] <= maxM ? best : null;
}
function largo(P, a, b) { let s = 0; for (let i = a; i < b; i++) s += dist(P[i], P[i + 1]); return s; }
async function planMicro() {
  const res = $('#resultado'); res.innerHTML = '<div class="tarjeta">Buscando líneas que te lleven…</div>';
  const o = [S.origen.lat, S.origen.lng], d = [S.destino.lat, S.destino.lng], directo = dist(o, d);
  const ids = S.bo.ciudades.filter(c => dist([c.lat, c.lng], o) < c.radioKm * 1000 || dist([c.lat, c.lng], d) < c.radioKm * 1000).map(c => c.id);
  if (!ids.length) { res.innerHTML = '<div class="tarjeta">Todavía no tenemos líneas en esa zona. Prueba en auto, moto o a pie.</div>'; return; }
  const opciones = [];
  for (const id of ids) {
    const c = await cargarCiudad(id);
    for (const l of c.lineas) {
      const a = cercanos(l, o, 600); if (!a) continue; const b = cercanos(l, d, 600); if (!b) continue;
      if (b[1] <= a[1]) continue;
      const P = pts(l), viaje = largo(P, a[1], b[1]); if (viaje > directo * 3.2 + 1500) continue;
      const pie = a[0] + b[0], v = { MICRO: 5.2, MINIBUS: 5.6, TRUFI: 6, BUS: 5.6, TELEFERICO: 4.2, TREN: 8 }[l.tipo] || 5.2;
      opciones.push({ l, a, b, pie, viaje, t: viaje / v + pie / 1.25 + (l.espera || 300), ciudad: id });
    }
  }
  if (!opciones.length) {
    res.innerHTML = `<div class="tarjeta"><h4>No encontramos una línea directa</h4><p>Ninguna línea que conocemos pasa cerca de los dos puntos (a menos de 600 m). Puede que necesites hacer trasbordo, o que esa zona todavía no tenga datos.</p><button class="boton sec" id="probarAuto">Ver la ruta a pie o en auto</button></div>`;
    $('#probarAuto').onclick = () => $('#modos [data-m=pie]').click(); return;
  }
  opciones.sort((x, y) => x.t - y.t);
  const vistas = new Set(), top = [];
  for (const op of opciones) { const k = op.l.codigo + op.l.tipo; if (vistas.has(k)) continue; vistas.add(k); top.push(op); if (top.length === 6) break; }
  const pas = id => ciudadInfo(id)?.pasajes || [];
  res.innerHTML = `<h3 style="margin:4px 0 10px">Líneas que te llevan</h3>` + top.map((op, i) => {
    const pj = pas(op.ciudad).find(p => p.tipo === op.l.tipo);
    return `<div class="tarjeta linea" data-i="${i}" style="display:block">
      <div style="display:flex;gap:12px;align-items:center"><span class="chip" style="background:${op.l.color}">${esc(op.l.codigo)}</span>
      <div class="t"><b>${TIPOS[op.l.tipo]?.[1] || ''} ${esc(TIPOS[op.l.tipo]?.[0] || op.l.tipo)} · ${esc(op.l.nombre)}</b><small>Camina ${km(op.a[0])} hasta la línea · viaja ${km(op.viaje)} · camina ${km(op.b[0])}</small></div></div>
      <div class="resumen" style="margin:8px 0 0"><b style="font-size:20px">~${min(op.t)}</b>${pj ? `<span class="tenue">Pasaje de referencia: ${pj.min === pj.max ? bs(pj.min) : bs(pj.min) + ' a ' + bs(pj.max)}</span>` : ''}</div></div>`;
  }).join('') + `<p class="tenue">Los recorridos y pasajes son de referencia y pueden cambiar. Confirma con el chofer antes de subir.</p>`;
  const dibujar = op => {
    const P = pts(op.l), tramo = P.slice(op.a[1], op.b[1] + 1);
    enMapa(() => { map.getSource('lineas').setData(fc([lineaGeo(P, { color: op.l.color })])); map.getSource('lineas').setData(fc([lineaGeo(P, { color: op.l.color + '55' })])); map.getSource('ruta').setData(fc([lineaGeo(tramo, { color: op.l.color })])); map.getSource('caminar').setData(fc([lineaGeo([o, P[op.a[1]]]), lineaGeo([P[op.b[1]], d])])); });
    encuadrar([o, d, ...tramo]);
    $$('#resultado .linea').forEach(e => e.style.borderColor = e.dataset.i == top.indexOf(op) ? op.l.color : '');
  };
  $$('#resultado .linea').forEach(e => e.onclick = () => dibujar(top[+e.dataset.i])); dibujar(top[0]);
}
function verLinea(l) {
  irA('mapa'); setTimeout(() => { map.resize(); const P = pts(l); enMapa(() => { map.getSource('ruta').setData(vacio); map.getSource('caminar').setData(vacio); map.getSource('lineas').setData(fc([lineaGeo(P, { color: l.color })])); }); encuadrar(P);
    const pj = ciudadInfo(S.ciudad)?.pasajes?.find(p => p.tipo === l.tipo);
    $('#resultado').innerHTML = `<div class="tarjeta"><div style="display:flex;gap:12px;align-items:center"><span class="chip" style="background:${l.color}">${esc(l.codigo)}</span><div class="t"><b>${esc(TIPOS[l.tipo]?.[0] || l.tipo)} ${esc(l.codigo)}</b><small>${esc(l.nombre)}</small></div></div>
    ${l.opera ? `<p class="tenue">Opera: ${esc(l.opera)}</p>` : ''}${l.info ? `<p style="font-size:14px">${esc(l.info)}</p>` : ''}
    ${l.paradas?.length ? `<p style="font-size:13px"><b>Estaciones:</b> ${l.paradas.map(p => esc(p[0])).join(' → ')}</p>` : ''}
    <p class="tenue">Recorrido aproximado: ${km(largo(P, 0, P.length - 1))}${pj ? ` · Pasaje de referencia: ${pj.min === pj.max ? bs(pj.min) : bs(pj.min) + ' a ' + bs(pj.max)}${pj.fecha ? ' (' + esc(pj.fecha) + ')' : ''}` : ''}</p>
    <button class="boton sec" onclick="location.hash='#/lineas'">Ver todas las líneas</button></div>`; }, 60);
}

/* ------------------------------------------------------------------ páginas */
async function pagLineas() {
  const h = $('#lineasHoja'); const c = await cargarCiudad(S.ciudad); const ci = ciudadInfo(S.ciudad);
  h.innerHTML = `<h1>Líneas de transporte</h1><p class="sub">Micros, minibuses, trufis, buses y teleférico. Haz clic en una línea para ver su recorrido en el mapa.</p>
    <div class="barraFiltro"><select id="lCiudad"></select><input class="filtro" id="lFiltro" type="search" placeholder="Busca por número, color, calle o barrio…"></div><div id="lLista"></div>`;
  selectorCiudad($('#lCiudad'), S.ciudad, async id => { await ponerCiudad(id, false); pagLineas(); });
  const pintar = () => {
    const q = norm($('#lFiltro').value), grupos = {};
    for (const l of c.lineas) { if (q && !norm(`${l.codigo} ${l.nombre} ${l.opera || ''} ${l.info || ''}`).includes(q)) continue; (grupos[l.inter ? 'INTER' : l.tipo] ||= []).push(l); }
    const orden = ['TELEFERICO', 'MICRO', 'MINIBUS', 'TRUFI', 'BUS', 'TREN', 'INTER'];
    const ks = Object.keys(grupos).sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
    $('#lLista').innerHTML = ks.length ? ks.map(k => `<div class="grupo"><h2>${k === 'INTER' ? '🛣️ Intermunicipales' : (TIPOS[k]?.[1] || '') + ' ' + (TIPOS[k]?.[0] || k)} <span class="cuenta">${grupos[k].length}</span></h2>
      <div class="rejilla">${tarjetasLineas(grupos[k])}</div></div>`).join('')
      : `<div class="nota">${c.lineas.length ? 'No hay líneas con ese nombre.' : `Todavía no tenemos recorridos de transporte en ${esc(ci.nombre)}. Puedes ver sus terminales y pasajes de referencia.`}</div>`;
    $$('#lLista [data-id]').forEach(e => e.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); verLinea(c.lineas.find(l => l.id === e.dataset.id)); });
  };
  $('#lFiltro').oninput = pintar; pintar();
}
/* Las líneas que solo dicen "Ida" / "Vuelta" se juntan en una sola tarjeta con sus dos sentidos. */
function tarjetasLineas(L) {
  const orden = (a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }) || a.nombre.localeCompare(b.nombre);
  const out = [], juntas = {};
  for (const l of [...L].sort(orden)) {
    if (/^(ida|vuelta)$/i.test(l.nombre)) { (juntas[l.codigo] ||= { l, sentidos: [] }).sentidos.push(l); if (juntas[l.codigo].sentidos.length === 1) out.push(juntas[l.codigo]); }
    else out.push({ l, sentidos: null });
  }
  return out.map(({ l, sentidos }) => sentidos
    ? `<div class="linea tarjeta" data-id="${esc(sentidos[0].id)}" style="margin:0"><span class="chip" style="background:${l.color}">${esc(l.codigo)}</span><div class="t"><b>${esc(TIPOS[l.tipo]?.[0] || 'Línea')} ${esc(l.codigo)}</b><small>${sentidos.sort((a, b) => a.nombre === 'Ida' ? -1 : 1).map(s => `<a href="#" data-id="${esc(s.id)}">${esc(s.nombre)}</a>`).join(' · ')}</small></div></div>`
    : `<div class="linea tarjeta" data-id="${esc(l.id)}" style="margin:0"><span class="chip" style="background:${l.color}">${esc(l.codigo)}</span><div class="t"><b>${esc(l.nombre)}</b><small>${esc(l.opera || TIPOS[l.tipo]?.[0] || '')}</small></div></div>`).join('');
}
async function pagTerminales() {
  const h = $('#terminalesHoja'); const ci = ciudadInfo(S.ciudad);
  h.innerHTML = `<h1>Terminales y pasajes</h1><p class="sub">Pasajes de referencia del transporte urbano y ${S.bo.terminales.length} terminales, paradas interprovinciales, aeropuertos y estaciones de toda Bolivia.</p>
    <div class="barraFiltro"><select id="tCiudad"></select></div><h2>Pasajes de referencia en ${esc(ci.nombre)}</h2>
    <div class="pasajes">${(ci.pasajes || []).map(p => `<div class="pasaje"><div class="tipo">${TIPOS[p.tipo]?.[1] || ''} ${esc((TIPOS[p.tipo]?.[0] || p.tipo).toUpperCase())}</div><b>${p.min === p.max ? bs(p.min) : bs(p.min) + ' – ' + bs(p.max)}</b><div class="tenue">Dato de ${esc(p.fecha || '')}</div>${p.nota ? `<p style="font-size:13px;margin:8px 0 0">${esc(p.nota)}</p>` : ''}</div>`).join('') || '<p>Sin datos de pasajes.</p>'}</div>
    <div class="nota">⚠️ Los pasajes son <b>de referencia</b>: no son oficiales y pueden haber cambiado. Confirma siempre con el chofer o la empresa.</div>
    <h2>Terminales, paradas y aeropuertos</h2><div class="barraFiltro"><input class="filtro" id="tFiltro" type="search" placeholder="Busca por nombre, ciudad o pueblo…"><select id="tTipo"><option value="">Todos los tipos</option>${Object.entries(TERM).map(([k, v]) => `<option value="${k}">${v[1]} ${v[0]}</option>`).join('')}</select></div>
    <table class="tabla"><thead><tr><th>Lugar</th><th>Tipo</th><th>Ubicación</th><th></th></tr></thead><tbody id="tLista"></tbody></table>`;
  selectorCiudad($('#tCiudad'), S.ciudad, async id => { await ponerCiudad(id, false); pagTerminales(); });
  const pintar = () => { const q = norm($('#tFiltro').value), t = $('#tTipo').value;
    const L = S.bo.terminales.filter(x => (!t || x[1] === t) && (!q || norm(x[0] + ' ' + x[4]).includes(q)));
    $('#tLista').innerHTML = L.map((x, i) => `<tr><td><b>${esc(x[0])}</b></td><td>${TERM[x[1]]?.[1] || ''} ${esc(TERM[x[1]]?.[0] || x[1])}</td><td>${esc(x[4] || '')}</td><td><button class="btnMapa" data-i="${S.bo.terminales.indexOf(x)}">Ver en el mapa</button></td></tr>`).join('') || '<tr><td colspan="4">No hay resultados.</td></tr>';
    $$('#tLista .btnMapa').forEach(b => b.onclick = () => { const x = S.bo.terminales[+b.dataset.i]; verEnMapa([x[2], x[3]], x[0], x[4]); }); };
  $('#tFiltro').oninput = pintar; $('#tTipo').onchange = pintar; pintar();
}
async function pagLugares() {
  const h = $('#lugaresHoja'); const c = await cargarCiudad(S.ciudad); const ci = ciudadInfo(S.ciudad); const L = c.lugares || [];
  const cats = [...new Set(L.map(x => x[1]))].sort();
  h.innerHTML = `<h1>Lugares</h1><p class="sub">${L.length.toLocaleString('es')} lugares de ${esc(ci.nombre)}: sitios turísticos, colegios, salud, mercados y más.</p>
    <div class="barraFiltro"><select id="pCiudad"></select><input class="filtro" id="pFiltro" type="search" placeholder="Busca un lugar…"><select id="pCat"><option value="">Todas las categorías</option>${cats.map(k => `<option value="${k}">${CAT[k] || '📍'} ${esc(k.charAt(0) + k.slice(1).toLowerCase())}</option>`).join('')}</select></div>
    <table class="tabla"><thead><tr><th>Lugar</th><th>Categoría</th><th>Detalle</th><th></th></tr></thead><tbody id="pLista"></tbody></table><p class="tenue" id="pMas"></p>`;
  selectorCiudad($('#pCiudad'), S.ciudad, async id => { await ponerCiudad(id, false); pagLugares(); });
  const pintar = () => { const q = norm($('#pFiltro').value), k = $('#pCat').value;
    const F = L.filter(x => (!k || x[1] === k) && (!q || norm(x[0] + ' ' + (x[4] || '')).includes(q))); const V = F.slice(0, 300);
    $('#pLista').innerHTML = V.map(x => `<tr><td><b>${esc(x[0])}</b></td><td>${CAT[x[1]] || '📍'} ${esc(x[1].charAt(0) + x[1].slice(1).toLowerCase())}</td><td>${esc(x[4] || '')}</td><td><button class="btnMapa" data-i="${L.indexOf(x)}">Ver en el mapa</button></td></tr>`).join('') || '<tr><td colspan="4">No hay resultados.</td></tr>';
    $('#pMas').textContent = F.length > 300 ? `Se muestran 300 de ${F.length.toLocaleString('es')}. Escribe en el buscador para encontrar el que buscas.` : '';
    $$('#pLista .btnMapa').forEach(b => b.onclick = () => { const x = L[+b.dataset.i]; verEnMapa([x[2], x[3]], x[0], x[4]); }); };
  $('#pFiltro').oninput = pintar; $('#pCat').onchange = pintar; pintar();
}

/* ------------------------------------------------------------------ historia cultural */
let voz = null;
function escuchar(texto, btn) {
  if (!('speechSynthesis' in window)) return aviso('Tu navegador no puede leer en voz alta.');
  if (speechSynthesis.speaking && voz === btn) { speechSynthesis.cancel(); btn.textContent = '🔊 Escuchar'; voz = null; return; }
  speechSynthesis.cancel(); $$('.escuchar').forEach(b => b.textContent = '🔊 Escuchar');
  const u = new SpeechSynthesisUtterance(texto); u.lang = 'es-ES'; u.rate = .95;
  const v = speechSynthesis.getVoices().find(v => /^es(-|_)(BO|419|MX|US|AR|CO|PE|CL)/i.test(v.lang)) || speechSynthesis.getVoices().find(v => /^es/i.test(v.lang)); if (v) u.voice = v;
  u.onend = () => { btn.textContent = '🔊 Escuchar'; voz = null; }; voz = btn; btn.textContent = '⏹ Detener'; speechSynthesis.speak(u);
}
function ampliar(src, pie) { const v = $('#visor'); $('img', v).src = src; $('figcaption', v).textContent = pie; v.hidden = false; }
$('#visor').onclick = e => { if (e.target.tagName !== 'IMG') $('#visor').hidden = true; };
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#visor').hidden = true; });
function marco(img, pie, credito, color, emoji, anio) {
  return `<div><div class="cuadro" ${img ? `data-zoom="img/${img}" data-pie="${esc(pie)}${credito ? ' — ' + esc(credito) : ''}"` : ''}><div class="lienzo">${img ? `<img src="img/${img}" alt="${esc(pie)}" loading="lazy">` : `<div class="sinFoto" style="background:${color}">${emoji || '🏛️'}<small>${esc(anio || '')}</small></div>`}</div></div>
    ${pie || credito ? `<div class="credito">${esc(pie)}${credito ? ' · ' + esc(credito) : ''}</div>` : ''}</div>`;
}
async function pagHistoria(id) {
  if (!S.historia) [S.historia, S.museoSC] = await Promise.all([getJSON('data/historia.json'), getJSON('data/museo_santacruz.json')]);
  const h = $('#historiaHoja'); speechSynthesis?.cancel?.();
  const deptos = [...S.historia.deptos];
  const sc = { id: 'santacruz', nombre: 'Santa Cruz', capital: 'Santa Cruz de la Sierra', creado: '23 de enero de 1826', lema: 'Museo Camba: la historia del oriente', color: '#00843D', portada: '', salas: S.museoSC.map(s => ({ ...s, img: '' })), cultura: [], epocas: [] };
  const todos = [deptos[0], deptos[1], sc, ...deptos.slice(2)];
  if (!id) {
    h.innerHTML = `<div class="portadaMuseo" style="background-image:url(img/${deptos[0].portada})"><div><h1>Historia Cultural</h1><p>Nueve departamentos, una sola historia</p></div></div><div class="franjaBol"><i></i><i></i><i></i></div>
      <p class="sub" style="font-size:17px;max-width:820px">Bolivia es un país de muchos pueblos, lenguas y paisajes. Elige un departamento y recorre sus salas: cada una cuenta un momento de su historia, con cuadros antiguos, mapas y la voz que te lee el relato.</p>
      <div class="deptos">${todos.map(d => `<div class="depto" data-id="${d.id}"><div class="lienzo" style="${d.portada ? `background-image:url(img/${d.portada})` : `background:${d.color}`}">${d.portada ? '' : '<div class="col">🌴</div>'}</div><div class="placa"><b>${esc(d.nombre)}</b><small>${esc(d.lema)}</small></div></div>`).join('')}</div>`;
    $$('.depto', h).forEach(e => e.onclick = () => irA('historia', e.dataset.id)); return;
  }
  const d = todos.find(x => x.id === id); if (!d) return irA('historia');
  const epocas = d.epocas?.length ? d.epocas : [];
  h.innerHTML = `<button class="volver">← Todos los departamentos</button>
    <div class="portadaMuseo" style="${d.portada ? `background-image:url(img/${d.portada})` : `background:${d.color}`}"><div><h1>${esc(d.nombre)}</h1><p>${esc(d.lema)} · Capital: ${esc(d.capital)} · Creado el ${esc(d.creado)}</p></div></div>
    ${d.portadaCredito ? `<div class="credito" style="margin:-18px 0 22px">${esc(d.portadaPie || '')} · ${esc(d.portadaCredito)}</div>` : ''}
    ${epocas.length ? `<div class="epocas">${epocas.map(e => `<button data-s="${e[1]}">${esc(e[0])}</button>`).join('')}${d.cultura?.length ? '<button data-s="cultura">Su cultura</button>' : ''}</div>` : ''}
    <div class="salas">${d.salas.map((s, i) => `<article class="sala" id="sala-${i}">${marco(s.img, s.pie, s.credito, s.color, s.emoji, s.anio)}
      <div class="texto"><div class="anio">${esc(s.emoji || '')} ${esc(s.anio)}</div><h3>${esc(s.titulo)}</h3><p>${esc(s.texto)}</p>
      <div class="acciones"><button class="escuchar" data-t="${esc(s.titulo + '. ' + s.texto)}">🔊 Escuchar</button>${s.lugar ? `<button class="sec verLugar" data-ll="${s.lugar.join(',')}" data-n="${esc(s.lugarNombre || s.titulo)}">📍 Ver ${esc(s.lugarNombre || 'el lugar')} en el mapa</button>` : ''}</div></div></article>`).join('')}</div>
    ${d.cultura?.length ? `<h2 id="sala-cultura" style="font-size:30px">Su cultura</h2><div class="fichas">${d.cultura.map(c => `<div class="ficha">${c.img ? `<img src="img/${c.img}" alt="${esc(c.pie || c.titulo)}" loading="lazy" data-zoom="img/${c.img}" data-pie="${esc((c.pie || '') + (c.credito ? ' — ' + c.credito : ''))}">` : ''}<div><h4>${esc(c.emoji)} ${esc(c.titulo)}</h4><p>${esc(c.texto)}</p>${c.credito ? `<div class="credito">${esc(c.pie || '')} · ${esc(c.credito)}</div>` : ''}</div></div>`).join('')}</div>` : ''}
    ${id === 'santacruz' ? '<p class="credito">Las salas de Santa Cruz se muestran sin fotografías en la versión web.</p>' : ''}`;
  $('.volver', h).onclick = () => irA('historia');
  $$('.epocas button', h).forEach(b => b.onclick = () => $('#sala-' + b.dataset.s, h)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $$('.escuchar', h).forEach(b => b.onclick = () => escuchar(b.dataset.t, b));
  $$('.verLugar', h).forEach(b => b.onclick = () => { const [la, lo] = b.dataset.ll.split(',').map(Number); verEnMapa([la, lo], b.dataset.n, d.nombre); });
  $$('[data-zoom]', h).forEach(e => e.onclick = () => ampliar(e.dataset.zoom, e.dataset.pie));
}

/* ------------------------------------------------------------------ jerga, ayuda, info */
async function pagJerga() {
  if (!S.jerga) S.jerga = await getJSON('data/jerga.json');
  const h = $('#jergaHoja');
  h.innerHTML = `<h1>Jerga boliviana</h1><p class="sub">${S.jerga.length} palabras y dichos que vas a escuchar en Bolivia, con su significado.</p>
    <div class="barraFiltro"><input class="filtro" id="jFiltro" type="search" placeholder="Busca una palabra…"></div>
    <table class="tabla jergaT"><thead><tr><th>Palabra</th><th>Qué significa</th><th>Ejemplo</th></tr></thead><tbody id="jLista"></tbody></table>`;
  const pintar = () => { const q = norm($('#jFiltro').value); $('#jLista').innerHTML = S.jerga.filter(x => !q || norm(x[0] + ' ' + x[2]).includes(q)).map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[2])}</td><td><i>${esc(x[3])}</i></td></tr>`).join('') || '<tr><td colspan="3">No encontramos esa palabra.</td></tr>'; };
  $('#jFiltro').oninput = pintar; pintar();
}
function pagAyuda() {
  const g = (t, l) => `<h2>${t}</h2><div class="contactos">${l.map(c => `<div class="contacto"><span>${esc(c[0])}${c[2] ? `<br><small class="tenue">${esc(c[2])}</small>` : ''}</span><b>${esc(c[1])}</b></div>`).join('')}</div>`;
  $('#ayudaHoja').innerHTML = `<h1>Ayuda y emergencias</h1><p class="sub">Números de emergencia de Bolivia. Llama gratis desde cualquier teléfono.</p>
    <div class="llamadas"><div class="llamada" style="background:#0B63C4"><span>👮 Policía</span><b>110</b><small>Robos, asaltos o cualquier emergencia</small></div>
    <div class="llamada" style="background:#C8102E"><span>🚑 Ambulancia</span><b>160</b><small>Accidentes y urgencias médicas</small></div>
    <div class="llamada" style="background:#E65100"><span>🚒 Bomberos</span><b>119</b><small>Incendios y rescates</small></div></div>
    <div class="nota">Si estás en peligro o el ladrón sigue cerca, llama primero al <b>110</b>.</div>
    ${g('Emergencias', [['Policía · Radio Patrullas', '110', 'Robos, asaltos, peleas, cualquier emergencia'], ['Bomberos', '119', 'Incendios y rescates'], ['Ambulancias municipales (SISME)', '160', 'Accidentes y urgencias médicas'], ['Policía de Apoyo al Ciudadano (PAC)', '120'], ['FELCC · denuncias de delitos', '122', 'Fuerza Especial de Lucha Contra el Crimen'], ['Tránsito', '111', 'Accidentes de tránsito'], ['Emergencias médicas privadas (UDEM)', '161', 'Servicio privado, con costo'], ['Defensoría de la Niñez y Adolescencia', '156']])}
    ${g('Santa Cruz de la Sierra · Alcaldía', [['Departamento de Emergencia Municipal (DEM)', '800 12 5050'], ['Línea vecinal · COEM', '800 12 5700'], ['Ayuda a mujeres víctimas de violencia sexual', '333-5770'], ['Alumbrado público (calles oscuras)', '800 12 6464'], ['Semáforos dañados', '800 10 3344']])}
    ${g('Santa Cruz de la Sierra · Hospitales', [['Hospital Municipal Francés', '355-5008'], ['Hospital Municipal Bajío del Oriente', '355-5008'], ['Hospital Municipal Plan 3000', '349-4008'], ['Hospital Municipal Villa 1ro de Mayo', '362-1402'], ['Hospital Municipal Pampa de la Isla', '351-8973'], ['Hospital San Juan de Dios', '333-2222', 'Emergencias y traumatología'], ['Hospital Japonés', '346-2031'], ['Hospital de Niños Dr. Mario Ortiz', '337-1170', 'Urgencias pediátricas']])}
    <p class="tenue">Los teléfonos fijos pueden cambiar: si no contestan, llama al 110 o al 160.</p>`;
}
function pagInfo() {
  const F = [['OpenStreetMap', 'Mapas, calles, lugares y recorridos de transporte (licencia ODbL)', 'https://www.openstreetmap.org/copyright'], ['Gobierno Autónomo Municipal de Santa Cruz de la Sierra (Guía Urbana)', 'Recorridos de micros y mapa municipal', 'https://guiaurbana.gmsantacruz.gob.bo/guiaurbana/'], ['Mi Teleférico · datos abiertos (datosbolivia/gtfs)', 'Líneas, estaciones y horarios de Mi Teleférico (licencia CC BY 4.0)', 'https://github.com/datosbolivia/gtfs'], ['Mi Teleférico', 'Tarifas y horarios oficiales', 'https://www.miteleferico.bo'], ['Instituto Nacional de Estadística (INE)', 'Municipios, naciones y pueblos indígenas', 'https://www.ine.gob.bo'], ['Wikimedia Commons', 'Imágenes de la Historia Cultural: cada una muestra su autor y su licencia', 'https://commons.wikimedia.org'], ['OpenFreeMap', 'Mapa base de la web', 'https://openfreemap.org'], ['Photon (komoot)', 'Búsqueda de direcciones', 'https://photon.komoot.io'], ['Valhalla · FOSSGIS', 'Cálculo de rutas en auto, moto y a pie', 'https://valhalla1.openstreetmap.de']];
  $('#infoHoja').innerHTML = `<h1>Información</h1><p class="sub">Viva Bolivia: Rutas GPS · versión web</p>
    <div class="bloque" style="border-left:6px solid var(--rojo)"><b>Aviso importante: sitio independiente · No es del gobierno.</b><br>Viva Bolivia: Rutas GPS es una aplicación independiente y gratuita. No representa ni está afiliada a ningún gobierno ni entidad pública (Alcaldía, Gobernación, Policía u otras), y no ofrece trámites ni servicios del Estado. La información pública que muestra es solo de referencia y se toma de las fuentes indicadas; consulta siempre la fuente original.</div>
    <div class="bloque"><h2 style="margin-top:0">¿Qué puedes hacer aquí?</h2><ul><li>Buscar ciudades, pueblos, terminales y lugares de toda Bolivia.</li><li>Ver cómo llegar en micro, auto, moto o a pie.</li><li>Ver las líneas de micros, minibuses, trufis y teleférico de Santa Cruz, La Paz y El Alto, Cochabamba, Oruro, Sucre, Tarija y Potosí.</li><li>Conocer los pasajes de referencia y las terminales del país.</li><li>Recorrer la Historia Cultural de los 9 departamentos.</li></ul>
    <p>En el celular, la app tiene todavía más: navegación paso a paso, mapas sin internet, el clima y 7 idiomas. <a href="https://play.google.com/store/apps/details?id=bo.santacruz.rutas" target="_blank" rel="noopener">Descárgala gratis en Google Play</a>.</p></div>
    <div class="bloque"><h2 style="margin-top:0">Fuentes</h2><ul class="fuentes">${F.map(f => `<li><b>${esc(f[0])}</b> — ${esc(f[1])}. <a href="${f[2]}" target="_blank" rel="noopener">${esc(f[2].replace('https://', ''))}</a></li>`).join('')}</ul></div>
    <div class="bloque"><p style="margin:0">Hecho con cariño por <b>Luis &amp; María Amaya</b>, misioneros a tiempo integral sirviendo en Bolivia y las naciones.</p></div>`;
}

/* ------------------------------------------------------------------ inicio */
(async () => {
  try {
    const [bo, pt] = await Promise.all([getJSON('data/bolivia.json'), fetch('data/pueblos.tsv').then(r => r.text())]);
    S.bo = bo; S.pueblos = pt.split('\n').filter(Boolean).map(l => { const c = l.split('\t'); return [c[0], +c[1], +c[2], c[3], c[4]]; });
    const guardada = localStorage.getItem('vb_ciudad'); const ini = bo.ciudades.some(c => c.id === guardada) ? guardada : 'santacruz';
    $('#ciudad').innerHTML = bo.ciudades.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('');
    $('#ciudad').onchange = () => ponerCiudad($('#ciudad').value);
    await ponerCiudad(ini, !location.hash || location.hash.startsWith('#/mapa'));
    ruta();
  } catch (e) { console.error(e); aviso('No se pudieron cargar los datos. Revisa tu conexión y recarga la página.', 8000); }
})();
})();
