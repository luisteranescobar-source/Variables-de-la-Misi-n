// =========================================================================
// CONFIG.JS — Estado Global, Doctrina ME 1-132 / ME 30-32 y Georreferencia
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
  co:   { name: 'Comando Operacional', ddaa: 'División', cm: 'Brigada',  sym: 'X',   minW: 4000, maxW: 8000 },
  de:   { name: 'EO / División',       ddaa: 'Brigada',  cm: 'Batallón', sym: '||',  minW: 1000, maxW: 2000 },
  brig: { name: 'Brigada',             ddaa: 'Batallón', cm: 'Compañía', sym: '|',   minW: 500,  maxW: 1000 },
  bat:  { name: 'Batallón',            ddaa: 'Compañía', cm: 'Pelotón',  sym: '•••', minW: 250,  maxW: 500 }
};

// Tabla ME 1-132 pág. 4-9: Naturaleza del Suelo según resistencia
const SOIL_TYPES_ME1132 = {
  'Rocoso':              { res: '7 - 50 Kg/cm²',    defaultCls: 'adecuado' },
  'Pedregoso':           { res: '5 - 7 Kg/cm²',     defaultCls: 'adecuado' },
  'Arenoso (grueso)':    { res: '4 - 5 Kg/cm²',     defaultCls: 'adecuado' },
  'Arenoso (fino)':      { res: '2 - 3 Kg/cm²',     defaultCls: 'restrictivo' },
  'Arcilloso con arena': { res: '2 - 3 Kg/cm²',     defaultCls: 'adecuado' },
  'Arcilloso compacto':  { res: '2 - 3 Kg/cm²',     defaultCls: 'adecuado' },
  'Arcilloso húmedo':    { res: '0.5 - 1 Kg/cm²',   defaultCls: 'restrictivo' },
  'Lama':                { res: '0.5 - 1 Kg/cm²',   defaultCls: 'impeditivo' },
  'Pantanoso':           { res: '< 0.5 Kg/cm²',     defaultCls: 'impeditivo' }
};

const state = {
  activeTab: 'terreno',
  terrainMap: null, ccmmMap: null, cmocMap: null,

  // 1. AO
  coordMode: 'dd', // 'dd' | 'gms' | 'utm' | 'mgrs'
  drawMode: 'none', // 'none' | 'ao' | 'ao_freehand' | 'veg' | 'soil' | 'hydro' | 'obra' | 'loc' | 'road' | 'ccmm_fx'
  isFreehandDown: false,
  vertices: [], aoPolygon: null, aoMarkersGroup: null,

  // 2. Relieve DEM
  force: 'pie', dem: null, reliefOverlay: null,
  reliefDataUrl: null,
  reliefSplitUrls: { adecuado: null, restrictivo: null, impeditivo: null },
  reliefSplitRaw: { width: 0, height: 0, adecuado: null, restrictivo: null, impeditivo: null },
  reliefStats: null,

  // 3. Vegetación
  vegPolys: [], // [{ id, vegType, cls: 'impeditivo'|'restrictivo'|'adecuado', name, coords }]
  vegDraft: [], vegDraftLayer: null, vegGroup: null,

  // 4. Naturaleza del Suelo
  soilPolys: [], // [{ id, soilType, res, cls, name, coords }]
  soilDraft: [], soilDraftLayer: null, soilGroup: null,

  // 5. Hidrografía
  hydroData: [], // [{ id, name, kind:'river'|'lake', manual, vel, prof, cls, coords }]
  hydroDraft: [], hydroDraftLayer: null, hydroGroup: null,

  // 6. Obras de Arte
  obrasData: [], // [{ id, kind:'Puente'|'Túnel'|'Canal'|'Represa'|'Vía/Aero', name, cap, ancho, largo, material, obs, lat, lng }]
  obrasGroup: null,

  // 7. Localidades
  locPolys: [], // [{ id, name, cls:'impeditivo', manual, coords }]
  locDraft: [], locDraftLayer: null, locGroup: null,

  // 8. Sistema de Transportes
  roadsData: [], // [{ id, name, roadType:'asfaltada'|'semiasfaltada'|'trocha'|'camino', manual, coords }]
  roadDraft: [], roadDraftLayer: null, roadsGroup: null,

  // 9. Efectos CCMM sobre el Terreno
  ccmmFxPolys: [], // [{ id, kind:'inundada'|'afectada', name, manual, coords }]
  ccmmFxDraft: [], ccmmFxDraftLayer: null, ccmmFxGroup: null,

  overpassBusy: false,
  cocOverlayActive: false, cocGroup: null,
  profileStartPt: null, profileLayer: null, profileHoverMarker: null, profileData: null, profileMapRef: null,
  sidebarCollapsed: false, theme: 'dark',

  // Interfaz 2: CCMM
  ccmmData: {
    cloud: 25, vis: 18000, temp: 22.5, tMin: 17.2, tMax: 25.4,
    hum: 68, press: 1012, rain: 0.4, rain7: 3.8, wind: 14.5, windDir: 225,
    discharge: 34.2, trend: 'Estable'
  },
  riverPinPos: { lat: -11.9435, lng: -76.6975, name: 'Río Rímac (Chosica)' },
  ccmmLayers: null,

  // Interfaz 3: COC / CMOC
  cmocMode: 'none', cmocSide: 'blue', cmStartPt: null, cmPreviewLayer: null,
  fireViewMode: 'realistic', highlightedCmId: null, highlightedDdaaId: null, highlightedFireId: null, highlightedPeakIdx: null,
  cmItems: [], ddaaItems: [], peaks: [], ridgeLines: [], fireItems: [], killZones: [], coverItems: [], shelterOrigin: null, shelterOverlay: null, shelterRaw: null, pcItems: [],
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
  setTimeout(() => { div.style.opacity = '0'; setTimeout(() => div.remove(), 350); }, 3500);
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

// --- CONVERSIONES GEORREFERENCIADAS (DD, GMS, UTM, MGRS) ---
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

function ddToGMS(val, isLat) {
  const dir = isLat ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'W');
  const abs = Math.abs(val);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = ((mFloat - m) * 60).toFixed(1);
  return `${d}°${m}'${s}"${dir}`;
}

function gmsToDD(d, m, s, dir) {
  let dd = Math.abs(Number(d) || 0) + (Number(m) || 0) / 60 + (Number(s) || 0) / 3600;
  if (dir === 'S' || dir === 'W') dd = -dd;
  return dd;
}

// Conversión simplificada MGRS <-> LatLng (soporta banda y cuadrícula 100km)
const MGRS_LAT_BANDS = 'CDEFGHJKLMNPQRSTUVWX';
const MGRS_E_SETS = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'];
const MGRS_N_SETS = ['ABCDEFGHJKLMNPQRSTUV', 'FGHJKLMNPQRSTUVABCDE'];

function latLngToMGRS(lat, lng) {
  const u = latLngToUTM(lat, lng);
  const bandIdx = Math.min(19, Math.max(0, Math.floor((lat + 80) / 8)));
  const band = MGRS_LAT_BANDS[bandIdx] || 'L';
  const setIdx = (u.zone - 1) % 3;
  const colIdx = Math.max(0, Math.min(7, Math.floor(u.e / 100000) - 1));
  const rowIdx = Math.floor((u.n % 2000000) / 100000);
  const eLetter = MGRS_E_SETS[setIdx][colIdx] || 'L';
  const nLetter = MGRS_N_SETS[(u.zone - 1) % 2][rowIdx % 20] || 'M';
  const eStr = String(u.e % 100000).padStart(5, '0');
  const nStr = String(u.n % 100000).padStart(5, '0');
  return `${u.zone}${band} ${eLetter}${nLetter} ${eStr} ${nStr}`;
}

function mgrsToLatLng(mgrsStr) {
  const clean = mgrsStr.trim().toUpperCase().replace(/\s+/g, '');
  const m = clean.match(/^(\d{1,2})([C-X])([A-Z])([A-Z])(\d+)$/);
  if (!m) throw new Error('Formato MGRS inválido (Ej: 18L TM 15200 81200)');
  const zone = Number(m[1]), band = m[2], eLet = m[3], nLet = m[4], digits = m[5];
  if (digits.length % 2 !== 0) throw new Error('Dígitos MGRS deben ser pares');
  const half = digits.length / 2;
  const scale = Math.pow(10, 5 - half);
  const eLocal = Number(digits.slice(0, half)) * scale;
  const nLocal = Number(digits.slice(half)) * scale;

  const colIdx = MGRS_E_SETS[(zone - 1) % 3].indexOf(eLet);
  const rowIdx = MGRS_N_SETS[(zone - 1) % 2].indexOf(nLet);
  if (colIdx < 0 || rowIdx < 0) throw new Error('Letras de cuadrícula MGRS inválidas');

  const easting = (colIdx + 1) * 100000 + eLocal;
  const hemi = band < 'N' ? 'S' : 'N';
  const approxLat = (MGRS_LAT_BANDS.indexOf(band) * 8) - 76;
  const approxUtmN = latLngToUTM(approxLat, (zone - 1) * 6 - 180 + 3).n;
  const base2M = Math.floor(approxUtmN / 2000000) * 2000000;
  let northing = base2M + rowIdx * 100000 + nLocal;
  if (Math.abs(northing - approxUtmN) > 1000000) {
    northing += (northing < approxUtmN) ? 2000000 : -2000000;
  }
  return utmToLatLng(zone, hemi, easting, northing);
}

function formatCoordByMode(lat, lng, mode) {
  if (mode === 'dd') return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  if (mode === 'gms') return `${ddToGMS(lat, true)} ${ddToGMS(lng, false)}`;
  if (mode === 'utm') { const u = latLngToUTM(lat, lng); return `${u.zone}${u.hemi} ${u.e}E ${u.n}N`; }
  if (mode === 'mgrs') return latLngToMGRS(lat, lng);
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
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
      const timer = setTimeout(() => ctrl.abort(), 18000);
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
    setTimeout(() => { state.overpassBusy = false; }, 1000);
  }
}
