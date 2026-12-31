/* Viva Bolivia: Rutas GPS — versión web (para computador).
   Datos: los mismos de la app (OpenStreetMap ODbL, Overture Maps, Mi Teleférico, etc.).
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

const S = { bo: null, ciudad: null, ciudades: {}, pueblos: [], indice: [], origen: null, destino: null, modo: 'publico', mkO: null, mkD: null, historia: null, museoSC: null, jerga: null, mapaListo: false, colaMapa: [] };

/* ------------------------------------------------------------------ colores
   Igual que en la app (domain/Tablero.kt): el color es el que dice el tablero. Teleférico y tren conservan su tono. */
const COLORES = [['roj', '#C62828'], ['azul', '#1565C0'], ['celeste', '#0288D1'], ['verde', '#2E7D32'], ['lechuga', '#558B2F'], ['amarill', '#F9A825'], ['naranja', '#EF6C00'], ['blanc', '#90A4AE'], ['platead', '#78909C'], ['plom', '#78909C'], ['gris', '#78909C'], ['negr', '#212121'], ['morad', '#7B1FA2'], ['lila', '#9575CD'], ['violeta', '#7B1FA2'], ['rosad', '#D81B60'], ['fucsia', '#C2185B'], ['guind', '#880E4F'], ['cafe', '#6D4C41'], ['marron', '#6D4C41'], ['turquesa', '#00838F'], ['dorad', '#B8860B']];
const SIN_COLOR = ['#6A1B9A', '#6D4C41', '#546E7A', '#AD1457'];
const neutro = l => SIN_COLOR[[...String(l.codigo)].reduce((s, x) => s + x.charCodeAt(0), 0) % 3]; // "93" en verde parecería "93 Verde"
const colorTablero = l => { if (l.tipo === 'TELEFERICO' || l.tipo === 'TREN') return l.color; for (const p of norm(l.codigo).split(/[^a-z]+/)) { const c = COLORES.find(([r]) => p.startsWith(r) && p.length <= r.length + 2); if (c) return c[1]; } return null; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const tinta = h => { const [r, g, b] = rgb(h); return (r * 299 + g * 587 + b * 114) / 1000 > 155 ? '#1B1B1B' : '#fff'; }; // sobre amarillo, letra oscura
/** Un color por tramo: el del tablero; si no tiene, uno distinto a los demás del viaje. Dos seguidos iguales: el segundo más oscuro. */
function coloresViaje(ls) {
  const propio = ls.map(colorTablero), usados = propio.filter(Boolean), r = [];
  const lejos = (a, b) => { const x = rgb(a), y = rgb(b); return x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) >= 90; };
  propio.forEach((p, i) => { let x = p; if (!x) { x = [neutro(ls[i]), ...SIN_COLOR].find(s => usados.every(u => lejos(u, s))) || SIN_COLOR[i % 4]; usados.push(x); }
    r.push(r[i - 1] === x ? '#' + rgb(x).map(v => Math.trunc(v * .6).toString(16).padStart(2, '0')).join('') : x); });
  return r;
}
/** Nombres del mapa en español (el estilo original los pone en inglés). */
function nombresEsp(m) {
  const capas = ['place', 'poi', 'transportation_name', 'water_name', 'waterway', 'aerodrome_label'];
  m.getStyle().layers.forEach(l => { if (l.type === 'symbol' && capas.includes(l['source-layer']) && !/shield|arrow/.test(l.id)) m.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name']]); });
}

/* ------------------------------------------------------------------ mapa */
const LOCALE = { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar', 'NavigationControl.ResetBearing': 'Orientar al norte', 'AttributionControl.ToggleAttribution': 'Créditos del mapa', 'Popup.Close': 'Cerrar', 'Map.Title': 'Mapa', 'ScaleControl.Meters': 'm', 'ScaleControl.Kilometers': 'km', 'CooperativeGesturesHandler.WindowsHelpText': 'Usa Ctrl + la rueda del ratón para acercar o alejar el mapa', 'CooperativeGesturesHandler.MacHelpText': 'Usa ⌘ + la rueda para acercar o alejar el mapa', 'CooperativeGesturesHandler.MobileHelpText': 'Usa dos dedos para mover el mapa' };
const map = new maplibregl.Map({ locale: LOCALE, container: 'mapa', style: 'https://tiles.openfreemap.org/styles/liberty', center: [-64.6, -16.6], zoom: 5.2, attributionControl: false });
map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> · <a href="https://openfreemap.org" target="_blank">OpenFreeMap</a>' }));
const vacio = { type: 'FeatureCollection', features: [] };
map.on('load', () => {
  nombresEsp(map);
  map.addSource('lineas', { type: 'geojson', data: vacio });
  map.addSource('ruta', { type: 'geojson', data: vacio });
  map.addSource('caminar', { type: 'geojson', data: vacio });
  map.addLayer({ id: 'lineas-borde', type: 'line', source: 'lineas', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 8, 'line-opacity': .9 } });
  map.addLayer({ id: 'lineas', type: 'line', source: 'lineas', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5 } });
  map.addLayer({ id: 'ruta-borde', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#00502a', 'line-width': 10 } });
  map.addLayer({ id: 'ruta', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['coalesce', ['get', 'color'], '#00C060'], 'line-width': 6 } });
  map.addLayer({ id: 'caminar', type: 'line', source: 'caminar', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#3F5A4B', 'line-width': 4, 'line-dasharray': [1, 1.6] } });
  capaLugares();
  S.mapaListo = true; S.colaMapa.splice(0).forEach(f => f());
});
const enMapa = f => S.mapaListo ? f() : S.colaMapa.push(f);
const fc = feats => ({ type: 'FeatureCollection', features: feats });
const lineaGeo = (coords, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords.map(p => [p[1], p[0]]) } });
function encuadrar(puntos, pad = 70) { if (!puntos.length) return; const b = new maplibregl.LngLatBounds(); puntos.forEach(p => b.extend([p[1], p[0]])); map.fitBounds(b, { padding: { top: pad, bottom: pad, left: pad, right: pad }, maxZoom: 16, duration: 700 }); }
function limpiarMapa() { enMapa(() => { ['lineas', 'ruta', 'caminar'].forEach(s => map.getSource(s).setData(vacio)); }); }
function marcador(color, ll, texto) { const d = el('div', { class: 'marcador' }); d.style.background = color; const m = new maplibregl.Marker({ element: d, anchor: 'bottom-left' }).setLngLat([ll[1], ll[0]]); if (texto) m.setPopup(new maplibregl.Popup({ offset: 18 }).setHTML(texto)); return m.addTo(map); }
let mkLugar = null;
function verEnMapa(ll, nombre, detalle = '') { irA('mapa'); if (window.esCel?.() || matchMedia('(max-width:820px)').matches) setTimeout(() => hoja('baja'), 80); setTimeout(() => { map.resize(); if (mkLugar) mkLugar.remove(); mkLugar = marcador('#FFC20E', ll, `<b>${esc(nombre)}</b><br><small>${esc(detalle)}</small><br><a href="#" class="irAqui">Cómo llegar aquí</a>`); mkLugar.togglePopup(); map.flyTo({ center: [ll[1], ll[0]], zoom: 15 }); }, 60); }
document.addEventListener('click', e => { if (e.target.matches('.irAqui')) { e.preventDefault(); const p = mkLugar.getLngLat(); const t = mkLugar.getPopup().getElement().querySelector('b')?.textContent || 'Destino'; ponerDestino({ nombre: t, lat: p.lat, lng: p.lng }); mkLugar.remove(); mkLugar = null; } });

/* ------------------------------------------------------------------ navegación */
const SECC = ['mapa', 'departamentos', 'lineas', 'terminales', 'lugares', 'historia', 'jerga', 'ayuda', 'info'];
function irA(s, extra) { location.hash = '#/' + s + (extra ? '/' + extra : ''); }
async function ruta() {
  const [, s = 'mapa', x] = location.hash.split('/'); const sec = SECC.includes(s) ? s : 'mapa';
  $$('.seccion').forEach(e => e.classList.toggle('activa', e.id === 's-' + sec || (e.id === 's-mapa')));
  $$('.seccion.pagina').forEach(e => e.classList.toggle('activa', e.id === 's-' + sec));
  document.body.classList.toggle('enMapa', sec === 'mapa');
  $$('#menu a, #tabs a').forEach(a => a.classList.toggle('on', a.dataset.s === sec));
  $('#btnMas')?.classList.toggle('on', ['terminales', 'lugares', 'jerga', 'ayuda', 'info'].includes(sec)); $('#masHoja').classList.remove('abierto');
  if (sec === 'mapa') setTimeout(() => map.resize(), 30);
  try {
    if (sec === 'departamentos') await pagDeptos(x);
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
  if (!S.ciudades[id]) { const pr = getJSON(`data/ciudad_${id}.json`).then(d => { d.lineas.forEach(l => { l.pts = null; l.ciudad = id; l.color = colorTablero(l) || (l.tipo === 'MICRO' ? neutro(l) : l.color); }); pr.listo = d; return d; }); S.ciudades[id] = pr; }
  return S.ciudades[id];
}
const pts = l => l.pts || (l.pts = decode(l.trazo));
/* El mismo recorrido con un punto cada 25 m (solo en memoria): así se encuentra la línea aunque pase en medio de una avenida recta. */
const fino = l => l.fino || (l.fino = pts(l).reduce((o, p) => {
  const a = o[o.length - 1]; if (a) { const n = Math.ceil(dist(a, p) / 25); for (let k = 1; k < n; k++) o.push([a[0] + (p[0] - a[0]) * k / n, a[1] + (p[1] - a[1]) * k / n]); }
  o.push(p); return o;
}, []));
/* Donde dos líneas pasan más cerca: primero a saltos de 200 m y luego afinando cada 25 m. [metros, punto de P, punto de Q] */
function cruce(P, desde, Q, hasta) {
  const C = 0.0055, celdas = new Map(), pares = [];
  for (let j = 0; j < hasta; j += 8) { const k = Math.floor(Q[j][0] / C) + ',' + Math.floor(Q[j][1] / C); if (!celdas.has(k)) celdas.set(k, []); celdas.get(k).push(j); }
  for (let i = desde + 1; i < P.length; i += 8) { const x = Math.floor(P[i][0] / C), y = Math.floor(P[i][1] / C);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of celdas.get((x + a) + ',' + (y + b)) || []) { const d = dist(P[i], Q[j]); if (d < 600) pares.push([d, i, j]); } }
  let best = [Infinity, 0, 0]; pares.sort((a, b) => a[0] - b[0]);
  for (const [, i0, j0] of pares.slice(0, 4)) for (let i = Math.max(desde + 1, i0 - 8); i <= Math.min(P.length - 1, i0 + 8); i++) for (let j = Math.max(0, j0 - 8); j < Math.min(hasta, j0 + 9); j++) { const d = dist(P[i], Q[j]); if (d < best[0]) best = [d, i, j]; }
  return best;
}
function ciudadInfo(id) { return S.bo.ciudades.find(c => c.id === id); }
const DEPTO = { santacruz: 'Santa Cruz', cochabamba: 'Cochabamba', lapaz: 'La Paz', oruro: 'Oruro', sucre: 'Chuquisaca', potosi: 'Potosí', tarija: 'Tarija', trinidad: 'Beni', cobija: 'Pando' };
const ETIQ = { santacruz: 'Santa Cruz · Santa Cruz de la Sierra', lapaz: 'La Paz · La Paz y El Alto', sucre: 'Chuquisaca · Sucre', trinidad: 'Beni · Trinidad', cobija: 'Pando · Cobija' };
const etiqueta = c => ETIQ[c.id] || c.nombre;
const opcionesCiudad = () => S.bo.ciudades.map(c => `<option value="${c.id}">${esc(etiqueta(c))}</option>`).join('');
function selectorCiudad(sel, valor, onCambio) {
  sel.innerHTML = opcionesCiudad();
  sel.value = valor; sel.onchange = () => onCambio(sel.value);
}
async function ponerCiudad(id, volar = true) {
  S.ciudad = id; localStorage.setItem('vb_ciudad', id); $('#ciudad').value = id;
  const c = ciudadInfo(id); if (volar) map.flyTo({ center: [c.lng, c.lat], zoom: 12.3 });
  await cargarCiudad(id); armarIndice();
}
/* Todas las ciudades se cargan en segundo plano: así el buscador encuentra el teleférico, el tren o cualquier línea de Bolivia. */
async function cargarTodas() { await Promise.all(S.bo.ciudades.map(c => cargarCiudad(c.id).catch(() => null))); S.todasListas = true; armarIndice(); }
const tipoNombre = t => TIPOS[t]?.[0] || t;
function armarIndice() {
  const it = [], vistas = new Set();
  for (const p of S.pueblos) it.push({ n: p[0], d: p[4] ? `Pueblo · ${p[4]}` : 'Pueblo', lat: p[1], lng: p[2], ico: p[3] === 'C' ? '🏙️' : '🏘️', peso: p[3] === 'C' ? 3 : 1 });
  for (const m of S.dep?.munis || []) it.push({ n: m[1], d: `Municipio · ${DEPS.find(d => d.id === m[2])?.n || ''}`, lat: m[3], lng: m[4], ico: '🏢', peso: 3, extra: 'municipio' });
  for (const t of S.bo.terminales) it.push({ n: t[0], d: `${TERM[t[1]]?.[0] || t[1]} · ${t[4] || ''}`, lat: t[2], lng: t[3], ico: TERM[t[1]]?.[1] || '🚌', peso: 3, extra: TERM[t[1]]?.[0] });
  for (const [id, pr] of Object.entries(S.ciudades)) {
    const d = pr.listo; if (!d) continue;
    if (id === S.ciudad) for (const l of d.lugares || []) it.push({ n: l[0], d: (l[4] || '').slice(0, 90), lat: l[2], lng: l[3], ico: CAT[l[1]] || '📍', peso: 2 });
    for (const l of d.lineas) {
      const cn = ciudadInfo(id)?.nombre || '';
      it.push({ n: `${tipoNombre(l.tipo)} ${l.codigo} · ${l.nombre}`, d: `${cn}${l.opera ? ' · ' + l.opera : ''}`, linea: l, ico: TIPOS[l.tipo]?.[1] || '🚌', peso: l.tipo === 'TELEFERICO' || l.tipo === 'TREN' ? 3 : 2, extra: `${l.opera || ''} ${l.tipo === 'TELEFERICO' ? 'teleferico mi teleferico cable' : ''} ${l.tipo === 'TREN' ? 'tren mi tren ferrocarril' : ''} ${l.tipo === 'BUS' ? 'bus pumakatari puma katari' : ''}` });
      for (const p of l.paradas || []) { const k = p[0] + l.tipo + l.codigo; if (vistas.has(k)) continue; vistas.add(k);
        it.push({ n: `Estación ${p[0]}`, d: `${tipoNombre(l.tipo)} ${l.codigo} · ${cn}`, lat: p[1], lng: p[2], ico: TIPOS[l.tipo]?.[1] || '🚏', peso: 3, extra: tipoNombre(l.tipo) }); }
    }
  }
  it.forEach(x => x.k = norm(x.n + ' ' + (x.extra || '') + ' ' + (x.linea ? x.d : ''))); S.indice = it;
}

/* ------------------------------------------------------------------ lugares y esquinas de toda Bolivia */
/* Van en cuadros pequeños (data/lug): solo se baja la zona que se mira o donde se busca.
   Lugar: [nombre, categoría, tipo, lat, lng, por confirmar, dirección, teléfono, detalle] · Esquina: [calle, calle, zona, lat, lng] */
const CL = [['Mercado', '🧺'], ['Centro comercial', '🏬'], ['Supermercado', '🛒'], ['Restaurante', '🍽️'], ['Pizzería', '🍕'], ['Cafetería', '☕'], ['Comida rápida', '🍔'], ['Deporte', '⚽'], ['Empresa', '💼'], ['Tienda', '🛍️'], ['Banco', '🏦'], ['Farmacia', '💊'], ['Salud', '🏥'], ['Educación', '🎓'], ['Hotel', '🛏️'], ['Transporte', '🚌'], ['Plaza o parque', '🌳'], ['Iglesia', '⛪'], ['Gasolinera', '⛽'], ['Policía', '👮'], ['Oficina pública', '🏛️'], ['Turismo', '🏞️'], ['Cultura', '🎭'], ['Otro', '📍']];
const CUADROS = new Map(); let pLug = null;
const indiceLug = () => pLug ||= getJSON('data/lug/indice.json').catch(e => { pLug = null; throw e; });
const detalleLug = (l, T) => [T.tipos[l[2]] || CL[l[1]][0], l[6], l[5] ? 'por confirmar' : ''].filter(Boolean).join(' · ');
async function cuadros(clase, s, w, n, e) {
  const T = await indiceLug(), a = [s, w, n, e].map(v => v * 1e5), F = T[clase].filter(t => t[1] <= a[2] && t[3] >= a[0] && t[2] <= a[3] && t[4] >= a[1]).map(t => t[0]);
  await Promise.all(F.map(async f => { if (!CUADROS.has(f)) { const d = await getJSON(`data/lug/${f}.json`); CUADROS.set(f, d); } }));
  return F;
}
function capaLugares() {
  CL.forEach((k, i) => { const v = document.createElement('canvas'); v.width = v.height = 52; const g = v.getContext('2d'); g.beginPath(); g.arc(26, 26, 23, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#009A4E'; g.stroke(); g.font = '26px "Segoe UI Emoji","Noto Color Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k[1], 26, 28); map.addImage('lug' + i, g.getImageData(0, 0, 52, 52), { pixelRatio: 2 }); });
  map.addSource('lugares', { type: 'geojson', data: vacio });
  map.addLayer({ id: 'lugares', type: 'symbol', source: 'lugares', minzoom: 13.5, layout: { 'icon-image': ['concat', 'lug', ['get', 'c']], 'icon-size': .92, 'icon-padding': 4, 'symbol-sort-key': ['get', 'o'], 'text-field': ['step', ['zoom'], '', 15.5, ['get', 'n']], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'text-max-width': 9, 'text-optional': true }, paint: { 'text-color': '#12352a', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } });
  map.on('moveend', pintarLugares); map.on('mouseenter', 'lugares', () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', 'lugares', () => map.getCanvas().style.cursor = '');
  pintarLugares();
}
let turnoLug = 0, pintados = '';
async function pintarLugares() {
  const turno = ++turnoLug; if (map.getZoom() < 13.3) { if (pintados) { pintados = ''; map.getSource('lugares').setData(vacio); } return; }
  try {
    const b = map.getBounds(), T = await indiceLug(), F = await cuadros('lug', b.getSouth(), b.getWest(), b.getNorth(), b.getEast()); if (turno !== turnoLug) return;
    const s = F.join(); if (s === pintados) return; pintados = s;
    const L = []; for (const f of F) CUADROS.get(f).forEach((l, i) => L.push({ type: 'Feature', properties: { f, i, n: l[0], c: l[1], o: (l[5] ? 1e4 : 0) + i }, geometry: { type: 'Point', coordinates: [l[4] / 1e5, l[3] / 1e5] } }));
    map.getSource('lugares').setData(fc(L));
    map.getStyle().layers.forEach(y => { if (/^poi/.test(y.id)) map.setLayoutProperty(y.id, 'visibility', 'none'); }); // los del mapa base saldrían repetidos
  } catch (e) { console.error(e); }
}
async function fichaLugar(l) {
  const T = await indiceLug(), ll = [l[3] / 1e5, l[4] / 1e5]; if (mkLugar) mkLugar.remove();
  mkLugar = marcador('#FFC20E', ll, `<b>${esc(l[0])}</b><br><small>${CL[l[1]][1]} ${esc(detalleLug(l, T))}</small>${l[7] ? `<br><small>📞 ${esc(l[7])}</small>` : ''}${l[8] ? `<br><small>${esc(l[8])}</small>` : ''}<br><a href="#" class="irAqui">Cómo llegar aquí</a>`); mkLugar.togglePopup();
}
/* Para buscar: los lugares y esquinas a unos 17 km a la redonda de donde se está. */
let cercaLug = [], claveLug = '';
async function cargarCerca() {
  const [la, lo] = centroBusqueda(), k = la.toFixed(2) + ',' + lo.toFixed(2); if (k === claveLug) return false;
  const z = [la - .15, lo - .16, la + .15, lo + .16], [T, F, E] = await Promise.all([indiceLug(), cuadros('lug', ...z), cuadros('esq', ...z)]);
  const L = []; for (const f of F) for (const l of CUADROS.get(f)) L.push({ n: l[0], d: detalleLug(l, T), lat: l[3] / 1e5, lng: l[4] / 1e5, ico: CL[l[1]][1], peso: l[5] ? 1 : 2, k: norm(l[0] + ' ' + (T.tipos[l[2]] || CL[l[1]][0]) + ' ' + (l[6] || '')) });
  for (const f of E) for (const l of CUADROS.get(f)) L.push({ n: `${l[0]} esq. ${l[1]}`, d: 'Esquina' + (l[2] ? ' · ' + l[2] : ''), lat: l[3] / 1e5, lng: l[4] / 1e5, ico: '✚', peso: 1.5, k: norm(l[0] + ' ' + l[1]), esq: 1 });
  cercaLug = L; claveLug = k; return true;
}

/* ------------------------------------------------------------------ buscador */
let campoActivo = null, selIdx = -1, ultimas = [];
function buscarLocal(q) {
  const w = norm(q).split(' ').filter(Boolean); if (!w.length) return [];
  const r = []; for (const x of S.indice) { if (w.every(p => x.k.includes(p))) { const ini = x.k.startsWith(w[0]) ? 2 : 0; r.push([x, ini + x.peso]); if (r.length > 400) break; } }
  const we = w.filter(p => !['y', 'e', 'esq', 'esquina', 'con'].includes(p)), fr = w.join(' '); let nl = 0;
  for (const x of cercaLug) { const u = x.esq ? we : w; if (!u.length || (x.esq && u.length < 2) || !u.every(p => x.k.includes(p))) continue; const m = norm(x.n); r.push([x, x.peso + (x.esq && we.length < w.length ? 6 : 0) + (m.startsWith(fr) ? 3 : m.includes(fr) ? 1.5 : 0)]); if (++nl > 1500) break; }
  const cb = centroBusqueda(); r.forEach(x => { if (x[0].lat != null && dist(cb, [x[0].lat, x[0].lng]) < 60000) x[1] += 1.5; });
  return r.sort((a, b) => b[1] - a[1] || a[0].n.length - b[0].n.length).slice(0, 8).map(a => a[0]);
}
let tPhoton = null, ctrlPhoton = null;
async function buscarPhoton(q) {
  if (ctrlPhoton) ctrlPhoton.abort(); ctrlPhoton = new AbortController();
  const c = centroBusqueda();
  const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=default&bbox=-69.7,-22.95,-57.4,-9.6&lat=${c[0]}&lon=${c[1]}`;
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
  let loc = buscarLocal(q); pintarSug(loc);
  cargarCerca().then(si => { if (si && inp.value.trim() === q) { loc = buscarLocal(q); pintarSug(loc); } }).catch(() => { });
  clearTimeout(tPhoton); tPhoton = setTimeout(async () => { try { const f = await buscarPhoton(q); if (inp.value.trim() !== q) return; pintarSug([...loc, ...f].slice(0, 12)); } catch (e) { } }, 350);
}
function elegir(x) {
  pintarSug([]);
  if (x.linea) { if (x.linea.ciudad !== S.ciudad) ponerCiudad(x.linea.ciudad, false); verLinea(x.linea); campoActivo.value = ''; return; }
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

function ciudadCerca(p) { const c = S.bo.ciudades.map(c => [c, dist([c.lat, c.lng], [p.lat, p.lng])]).filter(x => x[1] < x[0].radioKm * 1000).sort((a, b) => a[1] - b[1])[0]; if (c && c[0].id !== S.ciudad) ponerCiudad(c[0].id, false); }
function ponerOrigen(p, mover = true) { ciudadCerca(p); S.origen = p; $('#origen').value = p.nombre; if (S.mkO) S.mkO.remove(); S.mkO = marcador('#009A4E', [p.lat, p.lng], `<b>Partida</b><br>${esc(p.nombre)}`); if (mover && !S.destino) map.flyTo({ center: [p.lng, p.lat], zoom: 14 }); if (S.destino) comoLlegar(); }
function ponerDestino(p, mover = true) { ciudadCerca(p); S.destino = p; $('#destino').value = p.nombre; if (S.mkD) S.mkD.remove(); S.mkD = marcador('#C8102E', [p.lat, p.lng], `<b>Destino</b><br>${esc(p.nombre)}`); if (mover && !S.origen) map.flyTo({ center: [p.lng, p.lat], zoom: 14 }); if (S.origen) comoLlegar(); }
map.on('click', e => { if (e.originalEvent.target.closest('.maplibregl-marker')) return;
  const h = map.getLayer('lugares') ? map.queryRenderedFeatures(e.point, { layers: ['lugares'] })[0] : null; if (h) return fichaLugar(CUADROS.get(h.properties.f)[h.properties.i]);
  ponerDestino({ nombre: `Punto en el mapa (${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)})`, lat: e.lngLat.lat, lng: e.lngLat.lng }, false); });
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
const MODOS = {
  publico: { n: '🚌 Transporte público', c: null },
  auto: { n: '🚗 En auto', c: 'auto' }, taxi: { n: '🚕 En taxi o radiotaxi', c: 'taxi' }, moto: { n: '🏍️ En moto', c: 'motorcycle' },
  mototaxi: { n: '🛵 En mototaxi', c: 'motorcycle' }, bici: { n: '🚲 En bicicleta', c: 'bicycle' }, pie: { n: '🚶 A pie', c: 'pedestrian' },
  ciudades: { n: '🧭 Entre ciudades', c: 'auto' },
};
const NOTA_MODO = {
  taxi: 'El taxi y el radiotaxi no tienen taxímetro: acuerda el precio con el chofer antes de subir. Prefiere radiotaxis con número y nombre de empresa visibles.',
  mototaxi: 'El mototaxi es común en ciudades y pueblos del oriente y la Amazonía (por ejemplo Trinidad, Riberalta, Cobija). Acuerda el precio antes y usa casco.',
  bici: 'Ruta sugerida para bicicleta según OpenStreetMap. Ten cuidado en avenidas con mucho tráfico.',
};
let ultimaRuta = null;
async function comoLlegar() {
  const res = $('#resultado'); limpiarMapa(); pararSeguir();
  const lejos = dist([S.origen.lat, S.origen.lng], [S.destino.lat, S.destino.lng]) > 35000;
  if (S.modo === 'publico') return lejos ? planCiudades(true) : planPublico();
  if (S.modo === 'ciudades') return planCiudades(false);
  res.innerHTML = '<div class="tarjeta">Calculando la ruta…</div>';
  try {
    const r = await rutaValhalla(MODOS[S.modo].c === 'taxi' ? 'auto' : MODOS[S.modo].c);
    enMapa(() => map.getSource('ruta').setData(fc([lineaGeo(r.coords, { color: S.modo === 'pie' ? '#0B63C4' : S.modo === 'bici' ? '#7B1FA2' : '#00C060' })])));
    encuadrar(r.coords, 80);
    ultimaRuta = { pasos: r.pasos, coords: r.coords, titulo: MODOS[S.modo].n };
    res.innerHTML = `<div class="tarjeta"><h4>${MODOS[S.modo].n}</h4><div class="resumen"><b>${min(r.t)}</b><span>${km(r.m)}</span></div>
      ${NOTA_MODO[S.modo] ? `<div class="nota" style="margin:6px 0 10px">${NOTA_MODO[S.modo]}</div>` : ''}
      <button class="boton" id="btnSeguir">▶ Seguir la ruta</button>
      <ol class="pasos">${r.pasos.map(p => `<li>${esc(p.t)}<span>${p.m ? km(p.m) : ''}</span></li>`).join('')}</ol>
      <p class="tenue">Ruta calculada con datos de OpenStreetMap. El tiempo es aproximado y no incluye el tráfico.</p></div>`;
    $('#btnSeguir').onclick = () => seguir(ultimaRuta);
  } catch (e) { res.innerHTML = `<div class="tarjeta">No se pudo calcular la ruta en este momento. Revisa los puntos o inténtalo de nuevo en un rato.</div>`; }
}
const conTiempo = (u, ms) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return fetch(u, { signal: c.signal }).finally(() => clearTimeout(t)); };
/* Primero Valhalla (FOSSGIS); si no responde, el servidor OSRM de FOSSGIS. */
async function rutaValhalla(costing, a = S.origen, b = S.destino) {
  try { return await rutaValhalla1(costing, a, b); } catch (e) { return await rutaOsrm(costing, a, b); }
}
const GIRO = { left: 'a la izquierda', right: 'a la derecha', 'slight left': 'levemente a la izquierda', 'slight right': 'levemente a la derecha', 'sharp left': 'cerrado a la izquierda', 'sharp right': 'cerrado a la derecha', straight: 'derecho', uturn: 'en U' };
async function rutaOsrm(costing, a, b) {
  const perfil = costing === 'bicycle' ? 'routed-bike/route/v1/bike' : costing === 'pedestrian' ? 'routed-foot/route/v1/foot' : 'routed-car/route/v1/driving';
  const r = await conTiempo(`https://routing.openstreetmap.de/${perfil}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=polyline6&steps=true`, 25000);
  const j = await r.json(); if (j.code !== 'Ok') throw new Error(j.code);
  const ro = j.routes[0], coords = decode(ro.geometry, 6), vel = costing === 'pedestrian' ? 1.3 : costing === 'bicycle' ? 4.2 : null;
  const pasos = ro.legs[0].steps.map(s => { const m = s.maneuver, calle = s.name ? ` por ${s.name}` : '', g = GIRO[m.modifier] || '';
    const t = m.type === 'depart' ? `Sal${calle}.` : m.type === 'arrive' ? 'Llegaste a tu destino.' : m.type === 'roundabout' || m.type === 'rotary' ? `En la rotonda, toma la salida ${m.exit || ''}${calle}.` : m.type === 'continue' || m.type === 'new name' ? `Sigue ${g || 'derecho'}${calle}.` : m.type === 'merge' ? `Incorpórate${calle}.` : m.type === 'fork' ? `En la bifurcación, ve ${g}${calle}.` : `Gira ${g}${calle}.`;
    return { t, m: s.distance, p: [m.location[1], m.location[0]] }; });
  return { coords, t: vel ? ro.distance / vel : ro.duration, m: ro.distance, pasos };
}
async function rutaValhalla1(costing, a, b) {
  const q = { locations: [{ lat: a.lat, lon: a.lng }, { lat: b.lat, lon: b.lng }], costing, units: 'kilometers', language: 'es-ES', directions_options: { language: 'es-ES' } };
  const r = await conTiempo('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)), 12000);
  const j = await r.json(); if (!j.trip) throw new Error(j.error || 'sin ruta');
  const leg = j.trip.legs[0], coords = decode(leg.shape, 6);
  return { coords, t: j.trip.summary.time, m: j.trip.summary.length * 1000, pasos: leg.maneuvers.map(m => ({ t: m.instruction, m: m.length * 1000, p: coords[m.begin_shape_index] })) };
}
function cercanos(linea, p, maxM) {
  const P = fino(linea); let best = [Infinity, -1];
  for (let i = 0; i < P.length; i++) { const d = dist(P[i], p); if (d < best[0]) best = [d, i]; }
  return best[0] <= maxM ? best : null;
}
function largo(P, a, b) { let s = 0; for (let i = a; i < b; i++) s += dist(P[i], P[i + 1]); return s; }
const VEL = { MICRO: 5.2, MINIBUS: 5.6, TRUFI: 6, BUS: 5.6, TELEFERICO: 4.6, TREN: 9 };
const ESPERA = { MICRO: 360, MINIBUS: 300, TRUFI: 300, BUS: 480, TELEFERICO: 90, TREN: 900 };
function pasajeDe(l) { const p = ciudadInfo(l.ciudad)?.pasajes?.find(x => x.tipo === l.tipo); return p ? [p.min, p.max] : null; }
function costoTotal(tramos) {
  let a = 0, b = 0, prev = null;
  for (const t of tramos) {
    const l = t.l;
    if (prev && l.tipo === 'TELEFERICO' && prev.tipo === 'TELEFERICO') { if (l.codigo.split(' ')[0] !== prev.codigo.split(' ')[0]) { a += 2; b += 2; } prev = l; continue; }
    const p = pasajeDe(l); if (!p) return null; a += p[0]; b += p[1]; prev = l;
  }
  return [a, b];
}
/* Paradas con nombre entre dos puntos de la línea (teleférico, tren, PumaKatari…). */
function paradasEntre(l, ia, ib) {
  if (!l.paradas?.length) return [];
  const P = fino(l), idx = l.paradas.map(p => { let b = [Infinity, 0]; for (let i = 0; i < P.length; i++) { const d = dist(P[i], [p[1], p[2]]); if (d < b[0]) b = [d, i]; } return [b[1], p]; });
  return idx.filter(x => x[0] >= ia - 2 && x[0] <= ib + 2).map(x => x[1]);
}
async function planPublico() {
  const res = $('#resultado'); res.innerHTML = '<div class="tarjeta">Buscando micros, minibuses, trufis, buses, teleférico y tren que te lleven…</div>';
  const o = [S.origen.lat, S.origen.lng], d = [S.destino.lat, S.destino.lng], directo = dist(o, d);
  const ids = S.bo.ciudades.filter(c => dist([c.lat, c.lng], o) < c.radioKm * 1000 || dist([c.lat, c.lng], d) < c.radioKm * 1000).map(c => c.id);
  const lineas = (await Promise.all(ids.map(cargarCiudad))).flatMap(c => c.lineas);
  if (!lineas.length) { res.innerHTML = '<div class="tarjeta">Todavía no tenemos recorridos de transporte en esa zona. Prueba en taxi, auto, moto o a pie, o mira las terminales en «Transporte y pasajes».</div>'; return; }
  const A = [], B = [];
  for (const l of lineas) { const a = cercanos(l, o, 650); if (a) A.push({ l, a }); const b = cercanos(l, d, 650); if (b) B.push({ l, b }); }
  const ops = [];
  // directas
  for (const x of A) { const y = B.find(z => z.l === x.l); if (!y || y.b[1] <= x.a[1]) continue; const P = fino(x.l), v = largo(P, x.a[1], y.b[1]); if (v > directo * 3.2 + 1500) continue;
    const tramos = [{ l: x.l, i: x.a[1], j: y.b[1], v }];
    ops.push({ tramos, pieIni: x.a[0], pieFin: y.b[0], pieT: 0, t: v / (VEL[x.l.tipo] || 5.2) + (x.a[0] + y.b[0]) / 1.25 + (ESPERA[x.l.tipo] || 300) }); }
  // con un trasbordo
  const Ac = A.sort((p, q) => p.a[0] - q.a[0]).slice(0, 40), Bc = B.sort((p, q) => p.b[0] - q.b[0]).slice(0, 40);
  for (const x of Ac) { const P = fino(x.l);
    for (const y of Bc) { if (y.l === x.l || (y.l.codigo === x.l.codigo && y.l.tipo === x.l.tipo)) continue; const Q = fino(y.l);
      const best = cruce(P, x.a[1], Q, y.b[1]);
      if (best[0] > 400) continue;
      const v1 = largo(P, x.a[1], best[1]), v2 = largo(Q, best[2], y.b[1]); if (v1 + v2 > directo * 3 + 2500) continue;
      const tramos = [{ l: x.l, i: x.a[1], j: best[1], v: v1 }, { l: y.l, i: best[2], j: y.b[1], v: v2 }];
      ops.push({ tramos, pieIni: x.a[0], pieFin: y.b[0], pieT: best[0], t: v1 / (VEL[x.l.tipo] || 5.2) + v2 / (VEL[y.l.tipo] || 5.2) + (x.a[0] + y.b[0] + best[0]) / 1.25 + (ESPERA[x.l.tipo] || 300) + (ESPERA[y.l.tipo] || 300) + 120 }); } }
  if (!ops.length) {
    res.innerHTML = `<div class="tarjeta"><h4>No encontramos cómo ir en transporte público</h4><p>Ninguna línea que conocemos (ni con un trasbordo) une esos dos puntos. Puede que esa zona todavía no tenga datos.</p><button class="boton sec" id="probarTaxi">Ver la ruta en taxi</button></div>`;
    $('#probarTaxi').onclick = () => $('#modos [data-m=taxi]').click(); return;
  }
  ops.sort((p, q) => p.t - q.t);
  const vistas = new Set(), top = [];
  for (const op of ops) { const k = op.tramos.map(t => t.l.tipo + t.l.codigo).join('>'); if (vistas.has(k)) continue; vistas.add(k); top.push(op); if (top.length === 7) break; }
  top.forEach(op => { const cs = coloresViaje(op.tramos.map(t => t.l)); op.tramos.forEach((t, k) => t.color = cs[k]); });
  res.innerHTML = `<h3 style="margin:4px 0 10px">Cómo ir en transporte público</h3>` + top.map((op, i) => {
    const c = costoTotal(op.tramos);
    return `<div class="tarjeta linea" data-i="${i}" style="display:block"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${op.tramos.map(t => `<span class="chip" style="background:${t.color};color:${tinta(t.color)}" title="${esc(tipoNombre(t.l.tipo))}">${TIPOS[t.l.tipo]?.[1] || ''} ${esc(t.l.codigo)}</span>`).join('<span class="tenue">→</span>')}</div>
      <div class="t" style="margin-top:6px">${op.tramos.map(t => `<b>${esc(tipoNombre(t.l.tipo))} ${esc(t.l.codigo)} · ${esc(t.l.nombre)}</b>`).join('')}<small>Caminas ${km(op.pieIni + op.pieFin + op.pieT)} en total${op.tramos.length > 1 ? ' · 1 trasbordo' : ' · sin trasbordo'}</small></div>
      <div class="resumen" style="margin:8px 0 0"><b style="font-size:20px">~${min(op.t)}</b>${c ? `<span class="tenue">Pasaje de referencia: ${c[0] === c[1] ? bs(c[0]) : bs(c[0]) + ' a ' + bs(c[1])}</span>` : ''}</div></div>`;
  }).join('') + `<button class="boton" id="btnSeguir">▶ Seguir la ruta elegida</button><p class="tenue">Los recorridos y pasajes son de referencia y pueden cambiar. Confirma con el chofer antes de subir.</p>`;
  let elegida = top[0];
  const dibujar = op => {
    elegida = op; const feats = [], walk = [], todo = [o, d];
    let prevFin = o;
    op.tramos.forEach((t, k) => { const P = fino(t.l), tramo = P.slice(t.i, t.j + 1); feats.push(lineaGeo(tramo, { color: t.color })); walk.push(lineaGeo([prevFin, tramo[0]])); prevFin = tramo[tramo.length - 1]; todo.push(...tramo); });
    walk.push(lineaGeo([prevFin, d]));
    enMapa(() => { map.getSource('lineas').setData(vacio); map.getSource('ruta').setData(fc(feats)); map.getSource('caminar').setData(fc(walk)); });
    encuadrar(todo); $$('#resultado .linea').forEach(e => e.style.borderColor = +e.dataset.i === top.indexOf(op) ? op.tramos[0].color : '');
  };
  $$('#resultado .linea').forEach(e => e.onclick = () => dibujar(top[+e.dataset.i])); dibujar(top[0]);
  $('#btnSeguir').onclick = () => seguir(pasosPublico(elegida, o, d));
}
function pasosPublico(op, o, d) {
  const pasos = [], coords = [o];
  op.tramos.forEach((t, k) => {
    const P = fino(t.l), sube = P[t.i], baja = P[t.j], nombre = `${tipoNombre(t.l.tipo)} ${t.l.codigo} (${t.l.nombre})`;
    const est = paradasEntre(t.l, t.i, t.j);
    const subeN = est.length ? `la estación ${est[0][0]}` : 'la parada más cercana';
    pasos.push({ t: k === 0 ? `Camina hasta ${subeN} y espera el ${nombre}.` : `Trasbordo: camina hasta ${subeN} y sube al ${nombre}.`, p: sube, ico: '🚶' });
    pasos.push({ t: `Sube al ${nombre}.${t.l.info ? ' ' + t.l.info : ''}`, p: sube, ico: TIPOS[t.l.tipo]?.[1] || '🚌', color: t.color });
    est.slice(1, -1).forEach(s => pasos.push({ t: `Pasas por la estación ${s[0]}.`, p: [s[1], s[2]], ico: '•', color: t.color }));
    pasos.push({ t: `Bájate ${est.length > 1 ? 'en la estación ' + est[est.length - 1][0] : 'aquí'}.`, p: baja, ico: '🔔', bajar: true });
    coords.push(...P.slice(t.i, t.j + 1));
  });
  pasos.push({ t: `Camina hasta tu destino: ${S.destino.nombre}.`, p: d, ico: '🏁' }); coords.push(d);
  return { pasos, coords, titulo: 'Transporte público' };
}
async function planCiudades(desdePublico) {
  const res = $('#resultado'); const o = [S.origen.lat, S.origen.lng], d = [S.destino.lat, S.destino.lng];
  const cerca = (p, r) => S.bo.terminales.map(t => ({ t, m: dist(p, [t[2], t[3]]) })).filter(x => x.m < r).sort((a, b) => a.m - b.m);
  const lista = (p) => { const L = cerca(p, 40000); const g = {}; L.forEach(x => (g[x.t[1]] ||= []).length < 3 && g[x.t[1]].push(x)); return Object.entries(g).map(([k, v]) => `<div style="margin:6px 0"><b>${TERM[k]?.[1] || ''} ${esc(TERM[k]?.[0] || k)}</b>${v.map(x => `<div class="tenue">• ${esc(x.t[0])} · a ${km(x.m)} <a href="#" class="irTerm" data-ll="${x.t[2]},${x.t[3]}" data-n="${esc(x.t[0])}">ver</a></div>`).join('')}</div>`).join('') || '<p class="tenue">No hay terminales registradas cerca.</p>'; };
  res.innerHTML = `<div class="tarjeta"><h4>🧭 Viaje entre ciudades</h4>${desdePublico ? '<p class="tenue">Los puntos están en ciudades distintas: para ir de una ciudad a otra se usa bus interdepartamental, avión, tren o lancha.</p>' : ''}
    <p style="font-size:14px">Opciones en Bolivia: <b>🚌 bus interdepartamental</b> desde las terminales, <b>✈️ avión</b> desde los aeropuertos, <b>🚆 tren</b> (oriente y occidente) y <b>⛴️ lancha</b> en el lago Titicaca y en los ríos de la Amazonía.</p>
    <h4 style="margin-top:12px">Cerca de tu partida</h4>${lista(o)}<h4 style="margin-top:12px">Cerca de tu destino</h4>${lista(d)}
    <div id="porCarretera" class="tenue">Calculando la ruta por carretera…</div></div>`;
  $$('#resultado .irTerm').forEach(a => a.onclick = e => { e.preventDefault(); const [la, lo] = a.dataset.ll.split(',').map(Number); verEnMapa([la, lo], a.dataset.n); });
  try { const r = await rutaValhalla('auto'); enMapa(() => map.getSource('ruta').setData(fc([lineaGeo(r.coords, { color: '#00C060' })]))); encuadrar(r.coords, 60);
    ultimaRuta = { pasos: r.pasos, coords: r.coords, titulo: 'Por carretera' };
    $('#porCarretera').innerHTML = `<h4 style="margin-top:12px;color:var(--texto)">🛣️ Por carretera (auto o bus)</h4><div class="resumen"><b>${min(r.t)}</b><span>${km(r.m)}</span></div><button class="boton sec" id="btnSeguir">▶ Seguir la ruta por carretera</button>`;
    $('#btnSeguir').onclick = () => seguir(ultimaRuta);
  } catch (e) { $('#porCarretera').textContent = 'No se pudo calcular la ruta por carretera en este momento.'; }
}

/* ------------------------------------------------------------------ seguir la ruta */
const SEG = { r: null, i: 0, watch: null, mk: null, avisado: false };
function seguir(r) {
  if (!r?.pasos?.length) return;
  SEG.r = r; SEG.i = 0; SEG.avisado = false; pintarSeguir(); irPaso(0);
}
function pararSeguir() { if (SEG.watch != null) navigator.geolocation.clearWatch(SEG.watch); SEG.watch = null; if (SEG.mk) { SEG.mk.remove(); SEG.mk = null; } $('#seguir')?.remove(); SEG.r = null; }
function pintarSeguir() {
  $('#seguir')?.remove();
  const box = el('div', { id: 'seguir', class: 'seguir' });
  box.innerHTML = `<div class="segCab"><b>▶ ${esc(SEG.r.titulo)}</b><button class="mini" id="segCerrar" title="Terminar">✕</button></div>
    <div class="segPaso"><span id="segIco"></span><div><div id="segTxt"></div><small id="segDist" class="tenue"></small></div></div>
    <div class="segBtns"><button class="boton sec" id="segAnt">◀ Anterior</button><span id="segNum" class="tenue"></span><button class="boton sec" id="segSig">Siguiente ▶</button></div>
    <button class="boton" id="segGps">📍 Seguir con mi ubicación (GPS)</button>
    <ol class="pasos" id="segLista">${SEG.r.pasos.map((p, k) => `<li data-k="${k}" style="cursor:pointer">${p.ico ? p.ico + ' ' : ''}${esc(p.t)}</li>`).join('')}</ol>`;
  $('.panel').prepend(box); box.scrollIntoView({ block: 'start' });
  $('#segCerrar').onclick = pararSeguir; $('#segAnt').onclick = () => irPaso(SEG.i - 1); $('#segSig').onclick = () => irPaso(SEG.i + 1);
  $$('#segLista li').forEach(li => li.onclick = () => irPaso(+li.dataset.k));
  $('#segGps').onclick = activarGps;
}
function irPaso(k, volar = true) {
  const P = SEG.r.pasos; SEG.i = Math.max(0, Math.min(P.length - 1, k)); const p = P[SEG.i];
  $('#segIco').textContent = p.ico || '➡️'; $('#segTxt').textContent = p.t; $('#segNum').textContent = `Paso ${SEG.i + 1} de ${P.length}`;
  $$('#segLista li').forEach((li, j) => { li.style.fontWeight = j === SEG.i ? '700' : ''; li.style.color = j < SEG.i ? '#8aa596' : ''; });
  if (volar && p.p && SEG.watch == null) map.flyTo({ center: [p.p[1], p.p[0]], zoom: 16.5, duration: 800 });
}
function activarGps() {
  if (!navigator.geolocation) return aviso('Tu navegador no permite usar la ubicación.');
  if (SEG.watch != null) { navigator.geolocation.clearWatch(SEG.watch); SEG.watch = null; $('#segGps').textContent = '📍 Seguir con mi ubicación (GPS)'; return; }
  $('#segGps').textContent = '⏸ Dejar de seguir mi ubicación'; aviso('Siguiendo tu ubicación. En el computador puede ser poco exacta; en el celular funciona mejor con la app.', 5000);
  SEG.watch = navigator.geolocation.watchPosition(pos => {
    const yo = [pos.coords.latitude, pos.coords.longitude];
    if (!SEG.mk) { const dv = el('div', { class: 'yo' }); SEG.mk = new maplibregl.Marker({ element: dv }).setLngLat([yo[1], yo[0]]).addTo(map); } else SEG.mk.setLngLat([yo[1], yo[0]]);
    map.easeTo({ center: [yo[1], yo[0]], zoom: Math.max(map.getZoom(), 16), duration: 500 });
    const P = SEG.r.pasos; let k = SEG.i;
    while (k < P.length - 1 && P[k].p && dist(yo, P[k].p) < 35) k++;
    if (k !== SEG.i) irPaso(k, false);
    const sig = P[SEG.i]; if (sig.p) $('#segDist').textContent = `A ${km(dist(yo, sig.p))} de este paso`;
    const bajar = P.slice(SEG.i).find(x => x.bajar); if (bajar && dist(yo, bajar.p) < 300 && !SEG.avisado) { SEG.avisado = true; aviso('🔔 ¡Prepárate para bajar! Tu parada está cerca.', 8000); }
    if (dist(yo, P[P.length - 1].p) < 40) { aviso('🏁 ¡Llegaste a tu destino!', 6000); }
  }, () => { aviso('No se pudo obtener tu ubicación. Puedes avanzar los pasos con los botones.'); activarGps(); }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 });
}
function verLinea(l) {
  irA('mapa'); setTimeout(() => { map.resize(); const P = pts(l); enMapa(() => { map.getSource('ruta').setData(vacio); map.getSource('caminar').setData(vacio); map.getSource('lineas').setData(fc([lineaGeo(P, { color: l.color })])); }); encuadrar(P);
    const pj = pasajeDe(l), cn = ciudadInfo(l.ciudad)?.nombre || '';
    const est = l.paradas || [];
    $('#resultado').innerHTML = `<div class="tarjeta"><div style="display:flex;gap:12px;align-items:center"><span class="chip" style="background:${l.color};color:${tinta(l.color)}">${TIPOS[l.tipo]?.[1] || ''} ${esc(l.codigo)}</span><div class="t"><b>${esc(tipoNombre(l.tipo))} ${esc(l.codigo)} · ${esc(cn)}</b><small>${esc(l.nombre)}</small></div></div>
    ${l.opera ? `<p class="tenue">Opera: ${esc(l.opera)}</p>` : ''}${l.info ? `<p style="font-size:14px">${esc(l.info)}</p>` : ''}
    ${est.length ? `<p style="font-size:13px;margin-bottom:4px"><b>Estaciones (${est.length}):</b></p><ol class="pasos" style="max-height:220px">${est.map((p, k) => `<li class="est" data-k="${k}" style="cursor:pointer"><span class="chip" style="background:${l.color};color:${tinta(l.color)};min-width:26px;height:22px">${k + 1}</span> ${esc(p[0])}</li>`).join('')}</ol>` : ''}
    <p class="tenue">Recorrido aproximado: ${km(largo(P, 0, P.length - 1))}${pj ? ` · Pasaje de referencia: ${pj[0] === pj[1] ? bs(pj[0]) : bs(pj[0]) + ' a ' + bs(pj[1])}` : ''}${l.tipo === 'TELEFERICO' ? ' · Trasbordo entre líneas de teleférico: Bs 2' : ''}</p>
    <button class="boton" id="btnSeguirLinea">▶ Seguir el recorrido</button> <button class="boton sec" onclick="location.hash='#/lineas'" style="margin-top:8px;width:100%">Ver todas las líneas</button></div>`;
    $$('#resultado .est').forEach(li => li.onclick = () => { const p = est[+li.dataset.k]; map.flyTo({ center: [p[2], p[1]], zoom: 16 }); });
    $('#btnSeguirLinea').onclick = () => {
      const pasos = est.length ? est.map((p, k) => ({ t: k === 0 ? `Sube en la estación ${p[0]}.` : k === est.length - 1 ? `Última estación: ${p[0]}.` : `Estación ${p[0]}.`, p: [p[1], p[2]], ico: TIPOS[l.tipo]?.[1], bajar: k === est.length - 1 }))
        : P.filter((_, k) => k % Math.max(1, Math.floor(P.length / 25)) === 0).concat([P[P.length - 1]]).map((p, k, A) => ({ t: k === 0 ? `Inicio del recorrido del ${tipoNombre(l.tipo)} ${l.codigo}.` : k === A.length - 1 ? 'Fin del recorrido.' : `Tramo ${k} del recorrido.`, p, ico: TIPOS[l.tipo]?.[1] }));
      seguir({ pasos, coords: P, titulo: `${tipoNombre(l.tipo)} ${l.codigo} · ${l.nombre}` });
    };
  }, 60);
}

/* ------------------------------------------------------------------ páginas */
let filtroTipo = '';
async function pagLineas() {
  const h = $('#lineasHoja'); const c = await cargarCiudad(S.ciudad); const ci = ciudadInfo(S.ciudad);
  const tipos = [...new Set(c.lineas.map(l => l.inter ? 'INTER' : l.tipo))];
  if (filtroTipo && !tipos.includes(filtroTipo)) filtroTipo = '';
  h.innerHTML = `<h1>Líneas de transporte</h1><p class="sub">Micros, minibuses, trufis, buses, teleférico y tren. Haz clic en una línea para ver su recorrido y seguirlo en el mapa.</p>
    <div class="barraFiltro"><select id="lCiudad"></select><input class="filtro" id="lFiltro" type="search" placeholder="Busca por número, color, estación, calle o barrio…"></div>
    <div class="chips" id="lTipos"><button data-t="" class="${filtroTipo ? '' : 'on'}">Todas (${c.lineas.length})</button>${['TELEFERICO', 'TREN', 'BUS', 'MICRO', 'MINIBUS', 'TRUFI', 'INTER'].filter(t => tipos.includes(t)).map(t => `<button data-t="${t}" class="${filtroTipo === t ? 'on' : ''}">${t === 'INTER' ? '🛣️ Intermunicipales' : TIPOS[t][1] + ' ' + TIPOS[t][0]} (${c.lineas.filter(l => (l.inter ? 'INTER' : l.tipo) === t).length})</button>`).join('')}</div>
    <div id="lLista"></div>`;
  selectorCiudad($('#lCiudad'), S.ciudad, async id => { await ponerCiudad(id, false); pagLineas(); });
  $$('#lTipos button').forEach(b => b.onclick = () => { filtroTipo = b.dataset.t; $$('#lTipos button').forEach(x => x.classList.toggle('on', x === b)); pintar(); });
  const pintar = () => {
    const q = norm($('#lFiltro').value), grupos = {};
    for (const l of c.lineas) { const g = l.inter ? 'INTER' : l.tipo; if (filtroTipo && g !== filtroTipo) continue; if (q && !norm(`${l.codigo} ${l.nombre} ${l.opera || ''} ${l.info || ''} ${tipoNombre(l.tipo)} ${(l.paradas || []).map(p => p[0]).join(' ')}`).includes(q)) continue; (grupos[g] ||= []).push(l); }
    const orden = ['TELEFERICO', 'TREN', 'BUS', 'MICRO', 'MINIBUS', 'TRUFI', 'INTER'];
    const ks = Object.keys(grupos).sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
    $('#lLista').innerHTML = ks.length ? ks.map(k => `<div class="grupo"><h2>${k === 'INTER' ? '🛣️ Intermunicipales' : (TIPOS[k]?.[1] || '') + ' ' + (TIPOS[k]?.[0] || k)} <span class="cuenta">${grupos[k].length}</span></h2>
      <div class="rejilla">${tarjetasLineas(grupos[k])}</div></div>`).join('')
      : `<div class="nota">${c.lineas.length ? 'No hay líneas con ese nombre.' : `Todavía no tenemos recorridos de transporte en ${esc(ci.nombre)}. Puedes ver sus terminales y pasajes de referencia en «Transporte y pasajes».`}</div>`;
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
    ? `<div class="linea tarjeta" data-id="${esc(sentidos[0].id)}" style="margin:0"><span class="chip" style="background:${l.color};color:${tinta(l.color)}">${esc(l.codigo)}</span><div class="t"><b>${esc(tipoNombre(l.tipo))} ${esc(l.codigo)}</b><small>${sentidos.sort((a, b) => a.nombre === 'Ida' ? -1 : 1).map(s => `<a href="#" data-id="${esc(s.id)}">${esc(s.nombre)}</a>`).join(' · ')}</small></div></div>`
    : `<div class="linea tarjeta" data-id="${esc(l.id)}" style="margin:0"><span class="chip" style="background:${l.color};color:${tinta(l.color)}">${esc(l.codigo)}</span><div class="t"><b>${esc(l.nombre)}</b><small>${esc(l.opera || tipoNombre(l.tipo))}${l.paradas?.length ? ` · ${l.paradas.length} estaciones` : ''}</small></div></div>`).join('');
}
const FORMAS = [
  ['MICRO', '🚌', 'Micro', 'Bus urbano mediano con número y color de línea. Es el transporte más usado en Santa Cruz, Cochabamba, Tarija, Trinidad y otras ciudades.'],
  ['MINIBUS', '🚐', 'Minibús', 'Vehículo de unos 14 pasajeros. Muy común en La Paz, El Alto, Oruro, Cochabamba, Sucre y Potosí. Para donde le hagas señas.'],
  ['TRUFI', '🚙', 'Trufi', 'Auto o vagoneta con ruta fija y pasaje fijo. Común en Cochabamba, Santa Cruz, Tarija y para ir a los pueblos cercanos.'],
  ['BUS', '🚍', 'Bus urbano', 'Buses grandes de ruta fija, como PumaKatari en La Paz y los buses municipales de otras ciudades.'],
  ['TELEFERICO', '🚡', 'Teleférico', 'Mi Teleférico une La Paz y El Alto con 10 líneas de colores. Trasbordo entre líneas: Bs 2.'],
  ['TREN', '🚆', 'Tren', 'Mi Tren en Cochabamba (líneas Verde, Roja y Amarilla) y trenes entre ciudades en el oriente y el occidente.'],
  ['TAXI', '🚕', 'Taxi y radiotaxi', 'En toda Bolivia. No usan taxímetro: el precio se acuerda antes de subir. El radiotaxi se pide por teléfono o aplicación.'],
  ['MOTOTAXI', '🛵', 'Mototaxi', 'Moto con chofer, común en el oriente y la Amazonía (Trinidad, Riberalta, Cobija, Guayaramerín y pueblos). Pide casco.'],
  ['INTER', '🚌', 'Bus interdepartamental', 'Une las ciudades y pueblos desde las terminales de buses. Compra el pasaje en la terminal.'],
  ['AVION', '✈️', 'Avión', 'Vuelos nacionales entre los aeropuertos de las capitales y de varias ciudades intermedias.'],
  ['LANCHA', '⛴️', 'Lancha y barco', 'Cruce del estrecho de Tiquina y paseos a la Isla del Sol en el lago Titicaca; barcos y lanchas por los ríos del Beni y Pando.'],
  ['BICI', '🚲', 'Bicicleta y a pie', 'En el mapa puedes calcular rutas en bicicleta o caminando.'],
];
async function pagTerminales() {
  const h = $('#terminalesHoja'); const ci = ciudadInfo(S.ciudad);
  if (!S.todasListas) await cargarTodas();
  const cuenta = t => Object.values(S.ciudades).map(p => p.listo).filter(Boolean).reduce((s, c) => s + c.lineas.filter(l => (t === 'INTER' ? l.inter : l.tipo === t && !l.inter)).length, 0);
  const term = k => S.bo.terminales.filter(t => t[1] === k).length;
  const dato = { INTER: `${term('TERMINAL') + term('PARADA')} terminales y paradas`, AVION: `${term('AEROPUERTO')} aeropuertos`, TREN: `${cuenta('TREN')} recorridos · ${term('TREN')} estaciones`, TELEFERICO: `${cuenta('TELEFERICO')} recorridos · ${term('TELEFERICO')} estaciones` };
  h.innerHTML = `<h1>Transporte y pasajes</h1><p class="sub">Todas las formas de moverse en Bolivia, los pasajes de referencia y ${S.bo.terminales.length} terminales, paradas, aeropuertos y estaciones.</p>
    <h2>Formas de transporte en Bolivia</h2><div class="formas">${FORMAS.map(f => { const n = ['MICRO', 'MINIBUS', 'TRUFI', 'BUS'].includes(f[0]) ? `${cuenta(f[0])} recorridos` : dato[f[0]] || ''; const ir = ['MICRO', 'MINIBUS', 'TRUFI', 'BUS', 'TELEFERICO', 'TREN', 'INTER'].includes(f[0]);
      return `<div class="forma"><div class="fIco">${f[1]}</div><div><b>${f[2]}</b><p>${f[3]}</p>${n ? `<small class="tenue">${n}</small>` : ''}${ir ? ` <a href="#" class="verTipo" data-t="${f[0]}">Ver líneas</a>` : ''}</div></div>`; }).join('')}</div>
    <div class="barraFiltro" style="margin-top:26px"><select id="tCiudad"></select></div><h2>Pasajes de referencia en ${esc(ci.nombre)}</h2>
    <div class="pasajes">${(ci.pasajes || []).map(p => `<div class="pasaje"><div class="tipo">${TIPOS[p.tipo]?.[1] || ''} ${esc(tipoNombre(p.tipo).toUpperCase())}</div><b>${p.min === p.max ? bs(p.min) : bs(p.min) + ' – ' + bs(p.max)}</b><div class="tenue">Dato de ${esc(p.fecha || '')}</div>${p.nota ? `<p style="font-size:13px;margin:8px 0 0">${esc(p.nota)}</p>` : ''}</div>`).join('') || '<p>Todavía no tenemos pasajes de referencia para esta ciudad.</p>'}</div>
    <div class="nota">⚠️ Los pasajes son <b>de referencia</b>: no son oficiales y pueden haber cambiado. El taxi, el mototaxi y los pasajes entre ciudades no tienen tarifa fija: confirma siempre el precio antes de subir.</div>
    <h2>Terminales, paradas, aeropuertos y estaciones</h2><div class="barraFiltro"><input class="filtro" id="tFiltro" type="search" placeholder="Busca por nombre, ciudad o pueblo…"><select id="tTipo"><option value="">Todos los tipos</option>${Object.entries(TERM).map(([k, v]) => `<option value="${k}">${v[1]} ${v[0]}</option>`).join('')}</select></div>
    <table class="tabla"><thead><tr><th>Lugar</th><th>Tipo</th><th>Ubicación</th><th></th></tr></thead><tbody id="tLista"></tbody></table>`;
  selectorCiudad($('#tCiudad'), S.ciudad, async id => { await ponerCiudad(id, false); pagTerminales(); });
  $$('.verTipo', h).forEach(a => a.onclick = e => { e.preventDefault(); filtroTipo = a.dataset.t; const t = a.dataset.t;
    const conLineas = S.bo.ciudades.find(c => S.ciudades[c.id]?.listo?.lineas.some(l => (t === 'INTER' ? l.inter : l.tipo === t)) && c.id === S.ciudad) || S.bo.ciudades.find(c => S.ciudades[c.id]?.listo?.lineas.some(l => (t === 'INTER' ? l.inter : l.tipo === t)));
    if (conLineas && conLineas.id !== S.ciudad) ponerCiudad(conLineas.id, false).then(() => irA('lineas')); else irA('lineas'); });
  const pintar = () => { const q = norm($('#tFiltro').value), t = $('#tTipo').value;
    const L = S.bo.terminales.filter(x => (!t || x[1] === t) && (!q || norm(x[0] + ' ' + x[4]).includes(q)));
    $('#tLista').innerHTML = L.map(x => `<tr><td><b>${esc(x[0])}</b></td><td>${TERM[x[1]]?.[1] || ''} ${esc(TERM[x[1]]?.[0] || x[1])}</td><td>${esc(x[4] || '')}</td><td><button class="btnMapa" data-i="${S.bo.terminales.indexOf(x)}">Ver en el mapa</button></td></tr>`).join('') || '<tr><td colspan="4">No hay resultados.</td></tr>';
    $$('#tLista .btnMapa').forEach(b => b.onclick = () => { const x = S.bo.terminales[+b.dataset.i]; verEnMapa([x[2], x[3]], x[0], x[4]); }); };
  $('#tFiltro').oninput = pintar; $('#tTipo').onchange = pintar; pintar();
}

async function pagLugares() {
  const h = $('#lugaresHoja'); const c = await cargarCiudad(S.ciudad); const ci = ciudadInfo(S.ciudad); void c;
  h.innerHTML = '<h1>Lugares</h1><p class="sub">Cargando los lugares…</p>';
  const T = await indiceLug(), g = ci.radioKm / 111, gl = g / Math.cos(ci.lat * Math.PI / 180), F0 = await cuadros('lug', ci.lat - g, ci.lng - gl, ci.lat + g, ci.lng + gl);
  if (ci.id !== S.ciudad) return;
  const L = F0.flatMap(f => CUADROS.get(f)).filter(l => dist([ci.lat, ci.lng], [l[3] / 1e5, l[4] / 1e5]) < ci.radioKm * 1000).sort((a, b) => (a[5] || 0) - (b[5] || 0)).map(l => ({ l, d: detalleLug(l, T), k: norm(l[0] + ' ' + (T.tipos[l[2]] || '') + ' ' + (l[6] || '')) }));
  const cats = [...new Set(L.map(x => x.l[1]))].sort((a, b) => CL[a][0].localeCompare(CL[b][0], 'es'));
  h.innerHTML = `<h1>Lugares</h1><p class="sub">${L.length.toLocaleString('es')} lugares de ${esc(ci.nombre)} y sus alrededores: sitios turísticos, colegios, salud, mercados, negocios y más. En toda Bolivia hay ${T.total.toLocaleString('es')}: acerca el mapa para verlos.</p>
    <div class="barraFiltro"><select id="pCiudad"></select><input class="filtro" id="pFiltro" type="search" placeholder="Busca un lugar…"><select id="pCat"><option value="">Todas las categorías</option>${cats.map(k => `<option value="${k}">${CL[k][1]} ${CL[k][0]}</option>`).join('')}</select></div>
    <table class="tabla"><thead><tr><th>Lugar</th><th>Categoría</th><th>Detalle</th><th></th></tr></thead><tbody id="pLista"></tbody></table><p class="tenue" id="pMas"></p>`;
  selectorCiudad($('#pCiudad'), S.ciudad, async id => { await ponerCiudad(id, false); pagLugares(); });
  const pintar = () => { const q = norm($('#pFiltro').value), k = $('#pCat').value;
    const F = L.filter(x => (!k || x.l[1] === +k) && (!q || x.k.includes(q))); const V = F.slice(0, 300);
    $('#pLista').innerHTML = V.map((x, i) => `<tr><td><b>${esc(x.l[0])}</b></td><td>${CL[x.l[1]][1]} ${CL[x.l[1]][0]}</td><td>${esc(x.d)}</td><td><button class="btnMapa" data-i="${i}">Ver en el mapa</button></td></tr>`).join('') || '<tr><td colspan="4">No hay resultados.</td></tr>';
    $('#pMas').textContent = F.length > 300 ? `Se muestran 300 de ${F.length.toLocaleString('es')}. Escribe en el buscador para encontrar el que buscas.` : '';
    $$('#pLista .btnMapa').forEach(b => b.onclick = () => { const x = V[+b.dataset.i]; verEnMapa([x.l[3] / 1e5, x.l[4] / 1e5], x.l[0], x.d); }); };
  $('#pFiltro').oninput = pintar; $('#pCat').onchange = pintar; pintar();
}

/* ------------------------------------------------------------------ departamentos */
const DEPS = [ // id de la base → ciudad principal, sala de Historia Cultural y color
  { id: 1, n: 'La Paz', ciudad: 'lapaz', hist: 'lapaz', cap: 'La Paz (sede de gobierno)', col: '#C8102E', ico: '🏔️' },
  { id: 2, n: 'Oruro', ciudad: 'oruro', hist: 'oruro', cap: 'Oruro', col: '#6D4C41', ico: '🎭' },
  { id: 3, n: 'Potosí', ciudad: 'potosi', hist: 'potosi', cap: 'Potosí', col: '#8D6E63', ico: '⛰️' },
  { id: 4, n: 'Cochabamba', ciudad: 'cochabamba', hist: 'cochabamba', cap: 'Cochabamba', col: '#00897B', ico: '🌽' },
  { id: 5, n: 'Chuquisaca', ciudad: 'sucre', hist: 'chuquisaca', cap: 'Sucre (capital constitucional)', col: '#8E2434', ico: '🏛️' },
  { id: 6, n: 'Tarija', ciudad: 'tarija', hist: 'tarija', cap: 'Tarija', col: '#7B1FA2', ico: '🍇' },
  { id: 7, n: 'Santa Cruz', ciudad: 'santacruz', hist: 'santacruz', cap: 'Santa Cruz de la Sierra', col: '#00843D', ico: '🌴' },
  { id: 8, n: 'Beni', ciudad: 'trinidad', hist: 'beni', cap: 'Trinidad', col: '#2E7D32', ico: '🐆' },
  { id: 9, n: 'Pando', ciudad: 'cobija', hist: 'pando', cap: 'Cobija', col: '#1565C0', ico: '🌳' },
];
const CLASE = { C: ['Ciudad', '🏙️'], P: ['Pueblo', '🏘️'], A: ['Comunidad', '🏡'] };
async function datosDeptos() {
  if (!S.dep) S.dep = await getJSON('data/deptos.json');
  if (!S.historia) [S.historia, S.museoSC] = await Promise.all([getJSON('data/historia.json'), getJSON('data/museo_santacruz.json')]);
  return S.dep;
}
const comunidadesDe = id => (S.com ||= {})[id] ||= getJSON(`data/comunidades_${id}.json`);
const termDe = n => S.bo.terminales.filter(t => (t[4] || '').split(',').pop().trim() === n);
const numero = v => Number(v).toLocaleString('es');
let miniMapa = null;
async function pagDeptos(id) {
  const B = await datosDeptos(), h = $('#deptosHoja'); if (!S.todasListas) cargarTodas();
  const munisDe = d => B.munis.filter(m => m[2] === d);
  if (!id) {
    const com = await Promise.all(DEPS.map(d => comunidadesDe(d.id)));
    const filas = DEPS.map((d, i) => { const M = munisDe(d.id), ids = new Set(M.map(m => m[0])); return { d, mun: M.length, com: com[i].length, etn: B.etnias.filter(e => e.munis.some(m => ids.has(m))).length, lug: M.reduce((s, m) => s + m[5], 0), ter: termDe(d.n).length, pla: B.saberes.filter(s => s.d === d.id && s.k === 'plato').length, fie: B.saberes.filter(s => s.d === d.id && s.k === 'fiesta').length }; });
    const tot = k => filas.reduce((s, f) => s + f[k], 0);
    h.innerHTML = `<h1>Departamentos de Bolivia</h1><p class="sub">Los 9 departamentos con sus municipios, ciudades, pueblos y comunidades, naciones y pueblos indígenas, comidas típicas, fiestas, terminales y transporte.</p>
      <div class="cifras">${[['🏛️', 9, 'departamentos'], ['🏢', tot('mun'), 'municipios'], ['🏡', tot('com'), 'ciudades, pueblos y comunidades'], ['🪶', B.etnias.length, 'naciones y pueblos indígenas'], ['📍', tot('lug'), 'lugares registrados'], ['🚌', S.bo.terminales.length, 'terminales, aeropuertos y estaciones']].map(c => `<div class="cifra"><span>${c[0]}</span><b>${numero(c[1])}</b><small>${c[2]}</small></div>`).join('')}</div>
      <div class="deptosGrid">${filas.map(f => `<a class="deptoCard" href="#/departamentos/${f.d.id}" style="--c:${f.d.col}"><div class="dcIco">${f.d.ico}</div><div><b>${esc(f.d.n)}</b><small>Capital: ${esc(f.d.cap)}</small><div class="dcDatos">${f.mun} municipios · ${numero(f.com)} comunidades · ${f.etn} pueblos indígenas</div></div></a>`).join('')}</div>
      <h2>Comparación entre departamentos</h2>
      <table class="tabla"><thead><tr><th>Departamento</th><th>Municipios</th><th>Ciudades, pueblos y comunidades</th><th>Naciones y pueblos indígenas</th><th>Lugares registrados</th><th>Terminales y aeropuertos</th><th>Comidas y fiestas</th></tr></thead>
      <tbody>${filas.map(f => `<tr><td><a href="#/departamentos/${f.d.id}"><b>${esc(f.d.n)}</b></a></td><td>${f.mun}</td><td>${numero(f.com)}</td><td>${f.etn}</td><td>${numero(f.lug)}</td><td>${f.ter}</td><td>${f.pla} comidas · ${f.fie} fiestas</td></tr>`).join('')}
      <tr><td><b>Bolivia</b></td><td><b>${tot('mun')}</b></td><td><b>${numero(tot('com'))}</b></td><td><b>${B.etnias.length}</b></td><td><b>${numero(tot('lug'))}</b></td><td><b>${S.bo.terminales.length}</b></td><td><b>${tot('pla')} comidas · ${tot('fie')} fiestas</b></td></tr></tbody></table>
      <h2>Naciones y pueblos indígenas de Bolivia</h2><p class="sub">La Constitución reconoce 36 idiomas oficiales además del castellano. Aquí están los ${B.etnias.length} pueblos que registra la base de la app y los departamentos donde viven.</p>
      <div class="barraFiltro"><input class="filtro" id="eFiltro" type="search" placeholder="Busca un pueblo o un idioma…"></div><div class="etnias" id="eLista"></div>
      <p class="tenue">${esc(B.fuente)}. Los datos son de referencia.</p>`;
    const depDe = e => [...new Set(e.munis.map(m => B.munis.find(x => x[0] === m)?.[2]).filter(Boolean))].map(i => DEPS.find(d => d.id === i)?.n).filter(Boolean);
    const pintarE = () => { const q = norm($('#eFiltro').value); $('#eLista').innerHTML = B.etnias.filter(e => !q || norm(e.n + ' ' + e.l + ' ' + e.x).includes(q)).map(e => `<div class="etnia"><b>🪶 ${esc(e.n)}</b><small>Idioma: ${esc(e.l)}</small><p>${esc(e.x)}</p><div class="tenue">📍 ${esc(depDe(e).join(', ') || '—')}</div></div>`).join('') || '<p>No hay resultados.</p>'; };
    $('#eFiltro').oninput = pintarE; pintarE(); return;
  }
  const d = DEPS.find(x => x.id === +id); if (!d) return irA('departamentos');
  const M = munisDe(d.id).sort((a, b) => b[5] - a[5]), ids = new Set(M.map(m => m[0])), nomMuni = Object.fromEntries(B.munis.map(m => [m[0], m[1]]));
  const C = await comunidadesDe(d.id), E = B.etnias.filter(e => e.munis.some(m => ids.has(m)));
  const sab = B.saberes.filter(s => s.d === d.id), T = termDe(d.n);
  const hd = S.historia.deptos.find(x => x.id === d.hist), ciudad = await cargarCiudad(d.ciudad).catch(() => null), ci = ciudadInfo(d.ciudad);
  const comPorMuni = {}; C.forEach(c => comPorMuni[c[4]] = (comPorMuni[c[4]] || 0) + 1);
  const etnPorMuni = {}; E.forEach(e => e.munis.forEach(m => (etnPorMuni[m] ||= []).push(e.n)));
  const lin = ciudad?.lineas || [], tiposL = [...new Set(lin.map(l => l.tipo))];
  h.innerHTML = `<a class="volverV" href="#/departamentos">← Los 9 departamentos</a>
    <div class="cabDepto" style="--c:${d.col}"><div class="cdIco">${d.ico}</div><div><h1>${esc(d.n)}</h1><p>Capital: <b>${esc(d.cap)}</b>${hd ? ` · Creado el ${esc(hd.creado)} · <i>${esc(hd.lema)}</i>` : ''}</p></div></div>
    <nav class="indice">${[['resumen', 'Resumen'], ['mapaDep', 'Mapa'], ['municipios', 'Municipios'], ['pueblos', 'Pueblos indígenas'], ['sabores', 'Comidas y fiestas'], ['comunidades', 'Ciudades y comunidades'], ['transporte', 'Transporte'], ['historia', 'Historia']].map(x => `<a href="#" data-a="${x[0]}">${x[1]}</a>`).join('')}</nav>
    <section id="a-resumen"><div class="cifras">${[['🏢', M.length, 'municipios'], ['🏡', C.length, 'ciudades, pueblos y comunidades'], ['🪶', E.length, 'naciones y pueblos indígenas'], ['📍', M.reduce((s, m) => s + m[5], 0), 'lugares registrados'], ['🚌', T.length, 'terminales, aeropuertos y estaciones'], ['🛣️', lin.length, 'recorridos de transporte urbano']].map(c => `<div class="cifra" style="--c:${d.col}"><span>${c[0]}</span><b>${numero(c[1])}</b><small>${c[2]}</small></div>`).join('')}</div></section>
    <section id="a-mapaDep"><h2>Mapa del departamento</h2><p class="tenue">Cada círculo es un municipio; el tamaño indica cuántos lugares tiene registrados. Haz clic para ver sus datos.</p><div id="miniMapa" class="miniMapa"></div></section>
    <section id="a-municipios"><h2>Municipios <span class="cuenta">${M.length}</span></h2><div class="barraFiltro"><input class="filtro" id="mFiltro" type="search" placeholder="Busca un municipio…"></div>
      <table class="tabla"><thead><tr><th>Municipio</th><th>Ciudades, pueblos y comunidades</th><th>Pueblos indígenas</th><th>Lugares</th><th></th></tr></thead><tbody id="mLista"></tbody></table></section>
    <section id="a-pueblos"><h2>Naciones y pueblos indígenas <span class="cuenta">${E.length}</span></h2>
      <div class="etnias">${E.map(e => `<div class="etnia" style="border-top-color:${d.col}"><b>🪶 ${esc(e.n)}</b><small>Idioma: ${esc(e.l)}</small><p>${esc(e.x)}</p><div class="tenue">📍 ${esc(e.munis.filter(m => ids.has(m)).map(m => nomMuni[m]).join(', '))}</div></div>`).join('') || '<p>Sin datos.</p>'}</div></section>
    <section id="a-sabores"><h2>Comidas típicas y fiestas</h2><div class="dosCol">
      <div><h3>🍲 Comidas típicas</h3>${sab.filter(s => s.k === 'plato').map(s => `<div class="saber"><b>${esc(s.n)}</b><p>${esc(s.x)}</p></div>`).join('') || '<p class="tenue">Sin datos.</p>'}</div>
      <div><h3>🎉 Fiestas</h3>${sab.filter(s => s.k === 'fiesta').map(s => `<div class="saber"><b>${esc(s.n)}</b>${s.f ? `<small>📅 ${esc(s.f)}${s.m ? ' · ' + esc(nomMuni[s.m] || '') : ''}</small>` : ''}<p>${esc(s.x)}</p></div>`).join('') || '<p class="tenue">Sin datos.</p>'}</div></div></section>
    <section id="a-comunidades"><h2>Ciudades, pueblos y comunidades <span class="cuenta">${numero(C.length)}</span></h2>
      <div class="barraFiltro"><input class="filtro" id="cFiltro" type="search" placeholder="Busca una comunidad o pueblo…"><select id="cMuni"><option value="">Todos los municipios</option>${[...M].sort((a, b) => a[1].localeCompare(b[1])).map(m => `<option value="${m[0]}">${esc(m[1])}</option>`).join('')}</select><select id="cClase"><option value="">Todas</option><option value="C">🏙️ Ciudades</option><option value="P">🏘️ Pueblos</option><option value="A">🏡 Comunidades</option></select><select id="cEtnia"><option value="">Todos los pueblos indígenas</option>${E.map(e => `<option value="${e.id}">${esc(e.n)}</option>`).join('')}</select></div>
      <table class="tabla"><thead><tr><th>Nombre</th><th>Tipo</th><th>Municipio</th><th>Pueblo indígena</th><th></th></tr></thead><tbody id="cLista"></tbody></table><p class="tenue" id="cMas"></p></section>
    <section id="a-transporte"><h2>Transporte</h2>
      <p>${lin.length ? `En <b>${esc(ci?.nombre || d.cap)}</b> hay <b>${lin.length}</b> recorridos: ${tiposL.map(t => `${TIPOS[t]?.[1] || ''} ${tipoNombre(t)} (${lin.filter(l => l.tipo === t).length})`).join(', ')}. <a href="#" id="verLineasDep">Ver las líneas</a>` : `Todavía no tenemos recorridos de transporte urbano en ${esc(d.cap)}. Para moverte puedes usar taxi${['Beni', 'Pando'].includes(d.n) ? ', mototaxi' : ''} o caminar; mira abajo las terminales para viajar a otras ciudades.`}</p>
      ${ci?.pasajes?.length ? `<div class="pasajes">${ci.pasajes.map(p => `<div class="pasaje"><div class="tipo">${TIPOS[p.tipo]?.[1] || ''} ${esc(tipoNombre(p.tipo).toUpperCase())}</div><b>${p.min === p.max ? bs(p.min) : bs(p.min) + ' – ' + bs(p.max)}</b><div class="tenue">Pasaje de referencia · ${esc(p.fecha || '')}</div></div>`).join('')}</div>` : ''}
      <h3>Terminales, paradas, aeropuertos y estaciones <span class="cuenta">${T.length}</span></h3>
      <table class="tabla"><thead><tr><th>Lugar</th><th>Tipo</th><th>Ubicación</th><th></th></tr></thead><tbody>${T.map(t => `<tr><td><b>${esc(t[0])}</b></td><td>${TERM[t[1]]?.[1] || ''} ${esc(TERM[t[1]]?.[0] || t[1])}</td><td>${esc(t[4])}</td><td><button class="btnMapa" data-ll="${t[2]},${t[3]}" data-n="${esc(t[0])}">Ver en el mapa</button></td></tr>`).join('') || '<tr><td colspan="4">Sin datos.</td></tr>'}</tbody></table></section>
    <section id="a-historia"><h2>Historia Cultural</h2>${hd || d.id === 7 ? `<a class="histLink" href="#/historia/${d.hist}" style="${hd ? `background-image:linear-gradient(90deg,rgba(20,14,10,.9),rgba(20,14,10,.3)),url(img/${hd.portada})` : `background:${d.col}`}"><b>Recorre las salas de ${esc(d.n)}</b><span>${hd ? `${hd.salas.length} salas · ${hd.cultura?.length || 0} fichas de cultura` : 'Museo Camba'} →</span></a>` : ''}</section>
    <p class="tenue">${esc(B.fuente)}. Los datos son de referencia y pueden tener errores; ayúdanos a mejorarlos desde la app.</p>`;
  $$('.indice a', h).forEach(a => a.onclick = e => { e.preventDefault(); $('#a-' + a.dataset.a, h).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $$('.btnMapa[data-ll]', h).forEach(b => b.onclick = () => { const [la, lo] = b.dataset.ll.split(',').map(Number); verEnMapa([la, lo], b.dataset.n, d.n); });
  $('#verLineasDep')?.addEventListener('click', e => { e.preventDefault(); filtroTipo = ''; ponerCiudad(d.ciudad, false).then(() => irA('lineas')); });
  const pintarM = () => { const q = norm($('#mFiltro').value); $('#mLista').innerHTML = M.filter(m => !q || norm(m[1]).includes(q)).map(m => `<tr><td><b>${esc(m[1])}</b></td><td>${numero(comPorMuni[m[0]] || 0)}</td><td>${esc((etnPorMuni[m[0]] || []).join(', ') || '—')}</td><td>${numero(m[5])}</td><td><button class="btnMapa" data-m="${m[0]}">Ver comunidades</button> <button class="btnMapa" data-ll="${m[3]},${m[4]}" data-n="${esc(m[1])}">Mapa</button></td></tr>`).join('');
    $$('#mLista .btnMapa[data-ll]').forEach(b => b.onclick = () => { const [la, lo] = b.dataset.ll.split(',').map(Number); verEnMapa([la, lo], 'Municipio de ' + b.dataset.n, d.n); });
    $$('#mLista .btnMapa[data-m]').forEach(b => b.onclick = () => { $('#cMuni').value = b.dataset.m; pintarC(); $('#a-comunidades').scrollIntoView({ behavior: 'smooth' }); }); };
  const pintarC = () => { const q = norm($('#cFiltro').value), mu = +$('#cMuni').value, cl = $('#cClase').value, et = +$('#cEtnia').value;
    const F = C.filter(c => (!mu || c[4] === mu) && (!cl || c[3] === cl) && (!et || c[6].includes(et)) && (!q || norm(c[0]).includes(q))), V = F.slice(0, 300), nE = Object.fromEntries(B.etnias.map(e => [e.id, e.n]));
    $('#cLista').innerHTML = V.map((c, i) => `<tr><td><b>${esc(c[0])}</b></td><td>${CLASE[c[3]]?.[1] || ''} ${CLASE[c[3]]?.[0] || ''}</td><td>${esc(nomMuni[c[4]] || '')}</td><td>${esc(c[6].map(x => nE[x]).join(', ') || '—')}</td><td><button class="btnMapa" data-i="${C.indexOf(c)}">Ver en el mapa</button></td></tr>`).join('') || '<tr><td colspan="5">No hay resultados.</td></tr>';
    $('#cMas').textContent = F.length > 300 ? `Se muestran 300 de ${numero(F.length)}. Usa el buscador o elige un municipio para ver más.` : `${numero(F.length)} resultados.`;
    $$('#cLista .btnMapa').forEach(b => b.onclick = () => { const c = C[+b.dataset.i]; verEnMapa([c[1], c[2]], c[0], `${nomMuni[c[4]] || ''}, ${d.n}`); }); };
  $('#mFiltro').oninput = pintarM; ['cFiltro', 'cMuni', 'cClase', 'cEtnia'].forEach(x => $('#' + x).addEventListener(x === 'cFiltro' ? 'input' : 'change', pintarC)); pintarM(); pintarC();
  // mapa del departamento
  if (miniMapa) { miniMapa.remove(); miniMapa = null; }
  miniMapa = new maplibregl.Map({ locale: LOCALE, container: 'miniMapa', style: 'https://tiles.openfreemap.org/styles/liberty', bounds: (() => { const b = new maplibregl.LngLatBounds(); M.forEach(m => b.extend([m[4], m[3]])); return b; })(), fitBoundsOptions: { padding: 40 }, attributionControl: false, cooperativeGestures: true });
  miniMapa.addControl(new maplibregl.NavigationControl(), 'top-right'); miniMapa.addControl(new maplibregl.AttributionControl({ compact: true }));
  miniMapa.on('load', () => {
    nombresEsp(miniMapa);
    miniMapa.addSource('m', { type: 'geojson', data: fc(M.map(m => ({ type: 'Feature', properties: { n: m[1], l: m[5], c: comPorMuni[m[0]] || 0, e: (etnPorMuni[m[0]] || []).join(', ') }, geometry: { type: 'Point', coordinates: [m[4], m[3]] } }))) });
    miniMapa.addLayer({ id: 'm', type: 'circle', source: 'm', paint: { 'circle-color': d.col, 'circle-opacity': .75, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'l']], 0, 5, 20, 12, 80, 28] } });
    miniMapa.addLayer({ id: 'mt', type: 'symbol', source: 'm', layout: { 'text-field': ['get', 'n'], 'text-size': 11, 'text-offset': [0, 1.4], 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
    miniMapa.on('click', 'm', e => { const p = e.features[0].properties; new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`<b>${esc(p.n)}</b><br>${numero(p.c)} ciudades, pueblos y comunidades<br>${numero(p.l)} lugares registrados${p.e ? `<br>🪶 ${esc(p.e)}` : ''}`).addTo(miniMapa); });
    miniMapa.on('mouseenter', 'm', () => miniMapa.getCanvas().style.cursor = 'pointer'); miniMapa.on('mouseleave', 'm', () => miniMapa.getCanvas().style.cursor = '');
  });
}

/* ------------------------------------------------------------------ dónde estoy / dónde busco */
const U = { dep: 0, muni: 0, com: null, etnia: 0, centro: null };
function centroBusqueda() { if (U.centro) return U.centro; const c = ciudadInfo(S.ciudad); return [c.lat, c.lng]; }
async function armarUbicacion() {
  const B = await datosDeptos();
  const sd = $('#uDep'), sm = $('#uMuni'), sc = $('#uCom'), se = $('#uEtnia');
  sd.innerHTML = '<option value="">Elige el departamento…</option>' + DEPS.map(d => `<option value="${d.id}">${d.ico} ${esc(d.n)}</option>`).join('');
  sd.onchange = () => elegirDep(+sd.value, true); sm.onchange = () => elegirMuni(+sm.value, true); se.onchange = () => { U.etnia = +se.value; llenarCom(); };
  sc.onchange = () => { const c = U.lista?.[+sc.value]; if (c) elegirCom(c, true); };
  $('#uGps').onclick = () => detectar(true);
  try { const p = await navigator.permissions?.query({ name: 'geolocation' }); if (p?.state === 'granted' || !localStorage.getItem('vb_gps_pedido')) detectar(false); } catch (e) { detectar(false); }
}
async function elegirDep(id, mover) {
  U.dep = id; U.muni = 0; U.com = null; U.etnia = 0; const d = DEPS.find(x => x.id === id);
  $('#uDep').value = id || ''; const M = S.dep.munis.filter(m => m[2] === id).sort((a, b) => a[1].localeCompare(b[1]));
  $('#uMuni').innerHTML = '<option value="">Todos los municipios</option>' + M.map(m => `<option value="${m[0]}">${esc(m[1])}</option>`).join(''); $('#uMuni').disabled = !id;
  if (!id) { $('#uCom').disabled = $('#uEtnia').disabled = true; return; }
  if (d.ciudad !== S.ciudad) ponerCiudad(d.ciudad, false);
  if (mover) { const b = new maplibregl.LngLatBounds(); M.forEach(m => b.extend([m[4], m[3]])); map.fitBounds(b, { padding: 40, duration: 800 }); U.centro = [ciudadInfo(d.ciudad).lat, ciudadInfo(d.ciudad).lng]; }
  U.coms = await comunidadesDe(id); llenarEtnias(); llenarCom(); resumenUbic();
}
async function elegirMuni(id, mover) {
  U.muni = id; U.com = null; U.etnia = 0; $('#uMuni').value = id || '';
  const m = S.dep.munis.find(x => x[0] === id); if (m && mover) { map.flyTo({ center: [m[4], m[3]], zoom: 11.5 }); U.centro = [m[3], m[4]]; }
  llenarEtnias(); llenarCom(); resumenUbic();
}
function elegirCom(c, mover) {
  U.com = c; if (c[4] !== U.muni) { U.muni = c[4]; $('#uMuni').value = c[4]; llenarEtnias(); }
  if (mover) map.flyTo({ center: [c[2], c[1]], zoom: c[3] === 'C' ? 13 : 14.5 }); U.centro = [c[1], c[2]];
  llenarCom(); resumenUbic();
}
function etniasAqui() { const ids = U.muni ? [U.muni] : S.dep.munis.filter(m => m[2] === U.dep).map(m => m[0]); return S.dep.etnias.filter(e => e.munis.some(m => ids.includes(m))); }
function llenarEtnias() { const E = etniasAqui(); $('#uEtnia').innerHTML = `<option value="">Todos los pueblos indígenas (${E.length})</option>` + E.map(e => `<option value="${e.id}">🪶 ${esc(e.n)}</option>`).join(''); $('#uEtnia').disabled = !E.length; $('#uEtnia').value = U.etnia || ''; }
function llenarCom() {
  const base = (U.coms || []).filter(c => !U.muni || c[4] === U.muni); let L = base.filter(c => !U.etnia || c[6].includes(U.etnia)), todas = false;
  if (U.etnia && !L.length) { L = base; todas = true; } L = L.slice(0, 1500);
  U.lista = L; const sc = $('#uCom'); sc.disabled = !L.length;
  sc.innerHTML = `<option value="">${L.length ? (todas ? `Comunidades del municipio (${numero(L.length)})` : U.etnia ? `Comunidades de este pueblo indígena (${numero(L.length)})` : `Ciudad, pueblo o comunidad (${numero(L.length)})`) : 'Sin comunidades registradas'}</option>` + L.map((c, i) => `<option value="${i}">${CLASE[c[3]]?.[1] || ''} ${esc(c[0])}</option>`).join('');
  if (U.com) { const i = L.indexOf(U.com); if (i >= 0) sc.value = i; }
}
function resumenUbic(gps) {
  const d = DEPS.find(x => x.id === U.dep), m = S.dep.munis.find(x => x[0] === U.muni), nE = Object.fromEntries(S.dep.etnias.map(e => [e.id, e.n]));
  const et = U.com?.[6]?.length ? U.com[6].map(x => nE[x]) : U.muni ? etniasAqui().map(e => e.n) : [];
  const partes = [U.com && (!m || norm(U.com[0]) !== norm(m[1])) ? `${CLASE[U.com[3]]?.[0] || ''} ${U.com[0]}` : '', m ? `municipio de ${m[1]}` : '', d?.n].filter(Boolean);
  const corto = [U.com ? U.com[0] : m ? m[1] : '', d?.n].filter(Boolean).join(', ');
  $('#uResumen').innerHTML = partes.length ? `<span class="uCorto">${gps ? '📍' : '🔎'} ${esc(corto)}</span><span class="uLargo">${gps ? '📍 <b>Estás en:</b>' : '🔎 <b>Buscando en:</b>'} ${esc(partes.join(', '))}</span><span class="uExtra">${et.length ? `<br>🪶 ${esc(et.join(', '))}` : ''}${d ? ` · <a href="#/departamentos/${d.id}">ver todo sobre ${esc(d.n)}</a>` : ''}</span>` : '';
}
async function detectar(manual) {
  if (!navigator.geolocation) { if (manual) aviso('Tu navegador no permite usar la ubicación. Elige el departamento en la lista.'); return; }
  localStorage.setItem('vb_gps_pedido', '1'); $('#uResumen').textContent = '📍 Buscando dónde estás…';
  navigator.geolocation.getCurrentPosition(async pos => {
    const yo = [pos.coords.latitude, pos.coords.longitude];
    if (yo[0] < -23.2 || yo[0] > -9.5 || yo[1] < -69.8 || yo[1] > -57.3) { $('#uResumen').innerHTML = '📍 Parece que no estás en Bolivia. Elige el departamento que quieres ver.'; return; }
    const cerca = S.dep.munis.map(m => [m, dist(yo, [m[3], m[4]])]).sort((a, b) => a[1] - b[1]).slice(0, 6);
    const deps = [...new Set(cerca.map(x => x[0][2]))]; let mejor = null;
    for (const dId of deps) { const C = await comunidadesDe(dId); for (const c of C) { const dd = dist(yo, [c[1], c[2]]); if (!mejor || dd < mejor[1]) mejor = [c, dd, dId]; } }
    const dep = mejor ? mejor[2] : cerca[0][0][2];
    await elegirDep(dep, false);
    // municipio: el de las comunidades más próximas (acierta mejor en los límites)
    const C = U.coms.map(c => [c, dist(yo, [c[1], c[2]])]).sort((a, b) => a[1] - b[1]).slice(0, 7), votos = {};
    C.forEach(x => votos[x[0][4]] = (votos[x[0][4]] || 0) + 1); const mu = +Object.entries(votos).sort((a, b) => b[1] - a[1])[0]?.[0] || cerca[0][0][0];
    await elegirMuni(mu, false); if (mejor && mejor[1] < 3000) elegirCom(mejor[0], false); U.centro = yo;
    resumenUbic(true); map.flyTo({ center: [yo[1], yo[0]], zoom: 14 });
    ponerOrigen({ nombre: 'Mi ubicación', lat: yo[0], lng: yo[1] }, false);
  }, () => { $('#uResumen').innerHTML = manual ? '📍 No se pudo obtener tu ubicación. Elige el departamento en la lista.' : ''; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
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
  const F = [['OpenStreetMap', 'Mapas, calles, lugares y recorridos de transporte (licencia ODbL)', 'https://www.openstreetmap.org/copyright'], ['Gobierno Autónomo Municipal de Santa Cruz de la Sierra (Guía Urbana)', 'Lugares municipales y algunos recorridos de micros', 'https://guiaurbana.gmsantacruz.gob.bo/guiaurbana/'], ['Overture Maps Foundation', 'Negocios y lugares de toda Bolivia (licencia CDLA Permissive 2.0)', 'https://docs.overturemaps.org/attribution/'], ['Mi Teleférico · datos abiertos (datosbolivia/gtfs)', 'Líneas, estaciones y horarios de Mi Teleférico (licencia CC BY 4.0)', 'https://github.com/datosbolivia/gtfs'], ['Mi Teleférico', 'Tarifas y horarios oficiales', 'https://www.miteleferico.bo'], ['Instituto Nacional de Estadística (INE)', 'Municipios, naciones y pueblos indígenas', 'https://www.ine.gob.bo'], ['Wikimedia Commons', 'Imágenes de la Historia Cultural: cada una muestra su autor y su licencia', 'https://commons.wikimedia.org'], ['OpenFreeMap', 'Mapa base de la web', 'https://openfreemap.org'], ['Photon (komoot)', 'Búsqueda de direcciones', 'https://photon.komoot.io'], ['Valhalla · FOSSGIS', 'Cálculo de rutas en auto, taxi, moto, bicicleta y a pie', 'https://valhalla1.openstreetmap.de'], ['OSRM · FOSSGIS', 'Cálculo de rutas de respaldo', 'https://routing.openstreetmap.de']];
  $('#infoHoja').innerHTML = `<h1>Información</h1><p class="sub">Viva Bolivia: Rutas GPS · versión web</p>
    <div class="bloque" style="border-left:6px solid var(--rojo)"><b>Aviso importante: sitio independiente · No es del gobierno.</b><br>Viva Bolivia: Rutas GPS es una aplicación independiente y gratuita. No representa ni está afiliada a ningún gobierno ni entidad pública (Alcaldía, Gobernación, Policía u otras), y no ofrece trámites ni servicios del Estado. La información pública que muestra es solo de referencia y se toma de las fuentes indicadas; consulta siempre la fuente original.</div>
    <div class="bloque"><h2 style="margin-top:0">¿Qué puedes hacer aquí?</h2><ul><li>Buscar ciudades, pueblos, terminales y lugares de toda Bolivia.</li><li>Ver cómo llegar en transporte público (micro, minibús, trufi, bus, teleférico y tren), taxi, auto, moto, mototaxi, bicicleta, a pie o entre ciudades, y seguir la ruta paso a paso.</li><li>Ver las líneas de micros, minibuses, trufis y teleférico y tren de Santa Cruz, La Paz y El Alto, Cochabamba, Oruro, Sucre, Tarija y Potosí.</li><li>Conocer los pasajes de referencia y las terminales del país.</li><li>Recorrer la Historia Cultural de los 9 departamentos.</li></ul>
    <p>En el celular, la app tiene todavía más: navegación paso a paso, mapas sin internet, el clima y 7 idiomas. <a href="https://play.google.com/store/apps/details?id=bo.santacruz.rutas" target="_blank" rel="noopener">Descárgala gratis en Google Play</a>.</p></div>
    <div class="bloque"><h2 style="margin-top:0">Fuentes</h2><ul class="fuentes">${F.map(f => `<li><b>${esc(f[0])}</b> — ${esc(f[1])}. <a href="${f[2]}" target="_blank" rel="noopener">${esc(f[2].replace('https://', ''))}</a></li>`).join('')}</ul></div>`;
}

/* ------------------------------------------------------------------ celular */
const esCel = () => matchMedia('(max-width:820px)').matches;
function hoja(estado) { const p = $('#panel'); p.classList.remove('alta', 'baja'); if (estado) p.classList.add(estado); $('#asaTxt').textContent = estado === 'alta' ? 'Toca para achicar' : 'Toca para ver más'; if (estado !== 'alta') p.scrollTop = 0; }
$('#asa').onclick = () => hoja($('#panel').classList.contains('alta') ? 'baja' : 'alta');
(() => { let y0 = null; const a = $('#asa'); a.addEventListener('touchstart', e => y0 = e.touches[0].clientY, { passive: true }); a.addEventListener('touchend', e => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; if (dy < -30) hoja('alta'); else if (dy > 30) hoja('baja'); y0 = null; }); })();
$('#btnMas').onclick = () => $('#masHoja').classList.toggle('abierto');
$('#masHoja').onclick = e => { if (e.target.id === 'masHoja') $('#masHoja').classList.remove('abierto'); };
$('#uToggle').onclick = () => { const u = $('#ubic'); u.classList.toggle('cerrado'); $('#uToggle').textContent = u.classList.contains('cerrado') ? 'Cambiar' : 'Listo'; if (esCel() && !u.classList.contains('cerrado')) hoja('alta'); };
['origen', 'destino'].forEach(id => $('#' + id).addEventListener('focus', () => { if (esCel()) hoja('alta'); }));
new MutationObserver(() => { const r = !!$('#resultado').querySelector('.tarjeta, h3'); $('#panel').classList.toggle('conRes', r); if (esCel() && r) { hoja(''); $('#panel').scrollTop = 0; } }).observe($('#resultado'), { childList: true });
if (esCel()) hoja('baja');
document.addEventListener('click', e => { const sug = e.target.closest('#sugerencias li'); if (sug && esCel()) setTimeout(() => hoja(''), 50); });

/* ------------------------------------------------------------------ inicio */
(async () => {
  try {
    const [bo, pt] = await Promise.all([getJSON('data/bolivia.json'), fetch('data/pueblos.tsv').then(r => r.text())]);
    S.bo = bo; S.pueblos = pt.split('\n').filter(Boolean).map(l => { const c = l.split('\t'); return [c[0], +c[1], +c[2], c[3], c[4]]; });
    const guardada = localStorage.getItem('vb_ciudad'); const ini = bo.ciudades.some(c => c.id === guardada) ? guardada : 'santacruz';
    $('#ciudad').innerHTML = opcionesCiudad();
    $('#ciudad').onchange = () => ponerCiudad($('#ciudad').value);
    await ponerCiudad(ini, !location.hash || location.hash.startsWith('#/mapa'));
    ruta(); cargarTodas(); datosDeptos().then(() => { armarIndice(); armarUbicacion(); }).catch(() => {});
  } catch (e) { console.error(e); aviso('No se pudieron cargar los datos. Revisa tu conexión y recarga la página.', 8000); }
})();
})();
