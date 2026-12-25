// =========================================================================
// CONFIGURACIÓN Y CONSTANTES DOCTRINALES (ME 1-132 EXACTO)
// =========================================================================
const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter'
];

const FORCE_THRESHOLDS = {
  pie:    { restr: 45, imped: 67, label: 'A Pie' },
  ruedas: { restr: 10, imped: 30, label: 'Ruedas' },
  orugas: { restr: 30, imped: 45, label: 'Orugas' }
};

const ECHELON_SPECS = {
  co:   { name: 'Comando Operacional', ddaa: 'División', cm: 'Brigada', minW: 4000, maxW: 8000 },
  de:   { name: 'EO / División',       ddaa: 'Brigada',  cm: 'Batallón', minW: 1500, maxW: 3000 },
  brig: { name: 'Brigada',             ddaa: 'Batallón', cm: 'Compañía', minW: 500,  maxW: 1000 },
  bat:  { name: 'Batallón',            ddaa: 'Compañía', cm: 'Pelotón',  minW: 250,  maxW: 500 }
};

const state = {
  activeTab: 'terreno',
  terrainMap: null, ccmmMap: null, cmocMap: null,
  coordMode: 'utm', drawMode: 'none',
  vertices: [], aoPolygon: null, aoMarkersGroup: null,
  force: 'pie', dem: null, reliefOverlay: null, reliefDataUrl: null, reliefStats: null,
  vegPolys: [], vegDraft: [], vegDraftLayer: null, vegGroup: null,
  roadsData: [], roadDraft: [], roadDraftLayer: null, roadsGroup: null,
  hydroData: [], hydroDraft: [], hydroDraftLayer: null, hydroGroup: null,
  overpassBusy: false,
  ccmmData: {
    cloud: 25, vis: 18000, temp: 22.5, tMin: 17.2, tMax: 25.4,
    hum: 68, press: 1012, rain: 0.4, rain7: 3.8, wind: 14.5, windDir: 225,
    discharge: 34.2, trend: 'Estable'
  },
  riverPinPos: { lat: -11.9435, lng: -76.6975, name: 'Río Rímac (Chosica)' },
  ccmmLayers: null,
  cmocMode: 'none', cmocSide: 'blue', cmStartPt: null, cmPreviewLayer: null,
  cmItems: [], ddaaItems: [], peaks: [], fireItems: [], killZones: [], coverItems: [], pcItems: [],
  cmocGroups: null
};

function showToast(msg, type = 'info') {
  const box = document.getElementById('toastBox');
  if (!box) return;
  const colors = {
    info: 'bg-obsidian-900/95 border-sky-500/60 text-sky-200',
    success: 'bg-obsidian-900/95 border-emerald-500/60 text-emerald-200',
    warn: 'bg-obsidian-900/95 border-amber-500/60 text-amber-200',
    error: 'bg-obsidian-900/95 border-rose-500/60 text-rose-200'
  };
  const div = document.createElement('div');
  div.className = `pointer-events-auto px-3.5 py-2.5 rounded-xl border backdrop-blur-md text-xs font-medium shadow-2xl transition-opacity duration-300 ${colors[type] || colors.info}`;
  div.textContent = msg;
  box.appendChild(div);
  setTimeout(() => { div.style.opacity = '0'; setTimeout(() => div.remove(), 350); }, 3400);
}

function bindClick(id, fn) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('click', (e) => {
    try { fn(e); } catch (err) {
      console.error(`Error en #${id}:`, err);
      showToast('Error: ' + err.message, 'error');
    }
  });
}

function dStr() { return new Date().toISOString().slice(0, 10); }

function latLngToUTM(lat, lng) {
  const zone = Math.floor((lng + 180) / 6) + 1;
  const hemi = lat >= 0 ? 'N' : 'S';
  const utmProj = `+proj=utm +zone=${zone} ${hemi === 'S' ? '+south ' : ''}+datum=WGS84 +units=m +no_defs`;
  const [e, n] = proj4('EPSG:4326', utmProj, [lng, lat]);
  return { zone, hemi, e: Math.round(e), n: Math.round(n) };
}

function utmToLatLng(zone, hemi, e, n) {
  const utmProj = `+proj=utm +zone=${zone} ${hemi === 'S' ? '+south ' : ''}+datum=WGS84 +units=m +no_defs`;
  const [lng, lat] = proj4(utmProj, 'EPSG:4326', [e, n]);
  return { lat, lng };
}

function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getAOCenter() {
  if (state.vertices.length >= 3) {
    return {
      lat: state.vertices.reduce((s, p) => s + p.lat, 0) / state.vertices.length,
      lng: state.vertices.reduce((s, p) => s + p.lng, 0) / state.vertices.length
    };
  }
  return { lat: -11.943, lng: -76.697 };
}

function pointInPolygon(lat, lng, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lng, yi = poly[i].lat, xj = poly[j].lng, yj = poly[j].lat;
    const intersect = ((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function refreshMapSize(map) {
  if (!map) return;
  try {
    map.invalidateSize(true);
    setTimeout(() => { try { map.invalidateSize(true); } catch (_) {} }, 100);
    setTimeout(() => { try { map.invalidateSize(true); } catch (_) {} }, 350);
  } catch (_) {}
}

function attachResizeObserver(elId, getMap) {
  const el = document.getElementById(elId);
  if (!el || typeof ResizeObserver === 'undefined') return;
  new ResizeObserver(() => { const m = getMap(); if (m) refreshMapSize(m); }).observe(el);
}

function createBaseLayers() {
  const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Esri World Imagery', maxZoom: 18, crossOrigin: true });
  const esriTopo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { attribution: 'Esri World Topo', maxZoom: 18, crossOrigin: true });
  const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { attribution: 'OpenTopoMap', maxZoom: 17, crossOrigin: true });
  const ignWms = L.tileLayer.wms('https://ide.ign.gob.pe/geoservicios/services/Cartografia_Basica/Carta_Nacional_100k/MapServer/WMSServer', { layers: '0', format: 'image/png', transparent: true, opacity: 0.65, attribution: 'IGN Perú / IDEP' });
  return {
    defaultLayer: esriSat,
    baseMaps: { 'Esri Satelital': esriSat, 'Esri Topográfico': esriTopo, 'OpenTopoMap (Curvas)': openTopo },
    overlays: { 'IGN Perú / IDEP (WMS)': ignWms }
  };
}

async function fetchOverpass(query) {
  if (state.overpassBusy) throw new Error('Espera a que termine la consulta OSM actual.');
  state.overpassBusy = true;
  try {
    for (const ep of OVERPASS_ENDPOINTS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 16000);
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (res.ok) return await res.json();
      } catch (_) { clearTimeout(timer); }
    }
    throw new Error('Servidores Overpass ocupados. Usa el trazado manual o intenta nuevamente.');
  } finally {
    setTimeout(() => { state.overpassBusy = false; }, 1200);
  }
}
