// ============================================================================
// CONFIG.JS - Estado Global, Doctrina ME 1-132 / ME 30-32 y Utilidades Geo/UTM
// ============================================================================

const APP_STATE = {
  activeTab: 'terreno',
  aoPoints: [], // [{lat, lng}, ...]
  aoAreaKm2: 0,
  aoPerimeterKm: 0,

  // Relieve DEM
  dem: {
    loaded: false,
    bounds: null, // {north, south, east, west}
    width: 0,
    height: 0,
    elevations: null, // Float32Array
    slopesPct: null,  // Float32Array
    slopesDeg: null,  // Float32Array
    minElev: 0,
    maxElev: 0,
    avgSlope: 0,
    maxSlope: 0,
    force: 'pie', // 'pie' | 'ruedas' | 'orugas'
    filters: { adecuado: true, restrictivo: true, impeditivo: true },
    style: 'achurado', // 'achurado' | 'solido'
    opacity: 0.78,
    stats: { adecuado: 0, restrictivo: 0, impeditivo: 0, totalPx: 0 }
  },

  // Capas Terreno
  vegPolygons: [],     // [{id, type: 'restrictivo'|'impeditivo', name, latlngs: [[lat,lng],...]}]
  roadsFeatures: [],   // [{id, name, highway, latlngs: [[lat,lng],...]}]
  hydroFeatures: [],   // [{id, name, type: 'osm'|'manual', isPoly: bool, latlngs: [[lat,lng],...]}]

  // CCMM
  ccmm: {
    loaded: false,
    date: new Date().toISOString().slice(0, 10),
    lat: -11.938,
    lng: -76.695,
    weather: null,
    river: {
      discharge: 0,
      trend: 'Estable',
      lat: -11.938,
      lng: -76.695,
      name: 'Río más cercano'
    },
    temaBase: {
      diaLabel: 'DIA "D"',
      icnm: '05:30',
      fcnv: '18:30',
      moonPhase: 'Cuarto Menguante',
      moonDetail: '45%',
      moonRange: 'DESDE D AL D+4',
      moonRise: '02:15',
      moonSet: '14:30',
      fogActive: true,
      fogType: 'Neblina Espesa',
      fogStart: '04:30',
      fogEnd: '07:30'
    },
    semaforo: []
  },

  // CMOC (Interfaz 3)
  cmoc: {
    escalon: 'brigada', // 'co' | 'de' | 'brigada' | 'batallon'
    side: 'amigo',      // 'amigo' | 'enemigo'
    corridors: [],      // [{id, name, side, escalon, widthM, maxWidthM, minWidthM, status, p1:{lat,lng}, p2:{lat,lng}}]
    ddaas: [],          // [{id, name, side, escalon, corridorIds:[], polygon:[[lat,lng],...]}]
    highPoints: [],     // [{id, elev, lat, lng}]
    fireFields: [],     // [{id, name, side, weapon, radiusM, lat, lng}]
    deathZones: [],     // [{id, label, areaKm2, geojson}]
    coverShelters: [],  // [{id, kind:'abrigo'|'cubierta', quality:'parcial'|'bueno', note, lat, lng}]
    criticalPoints: []  // [{id, num, name, reason, lat, lng}]
  }
};

// Tabla doctrinal de Escalones (ME 1-132 pág. 4-18 + Batallón para pequeñas unidades)
const ESCALONES_DOCTRINA = {
  co:       { label: 'Comando Operacional', ddaaVal: 'EO / División', cmVal: 'Brigada',  minW: 2500, maxW: 5000, sepMax: 5000 },
  de:       { label: 'EO / División (DE)',  ddaaVal: 'Brigada',       cmVal: 'Batallón', minW: 1000, maxW: 2000, sepMax: 2000 },
  brigada:  { label: 'Brigada (GUC)',       ddaaVal: 'Batallón',      cmVal: 'Compañía', minW: 500,  maxW: 1000, sepMax: 1000 },
  batallon: { label: 'Batallón (Unidad)',   ddaaVal: 'Compañía',      cmVal: 'Pelotón',  minW: 250,  maxW: 500,  sepMax: 500 }
};

// Catálogo de Armas y Observación para Campos de Tiro
const WEAPON_CATALOG = {
  fusil:      { name: 'Fusil / Tiro Rasante', radiusM: 500 },
  ametrall:   { name: 'Ametralladora Pesada', radiusM: 1000 },
  mortero81:  { name: 'Mortero 81 mm',        radiusM: 3000 },
  obs_visual: { name: 'Observación Visual',   radiusM: 2000 },
  custom:     { name: 'Personalizado',        radiusM: 800 }
};

// Clasificación de pendiente según ME 1-132 (pág. 4-7)
function classifySlopeME1132(slopePct, force) {
  if (force === 'pie') {
    if (slopePct <= 45) return 'adecuado';
    if (slopePct <= 67) return 'restrictivo';
    return 'impeditivo';
  }
  if (force === 'ruedas') {
    if (slopePct <= 10) return 'adecuado';
    if (slopePct <= 30) return 'restrictivo';
    return 'impeditivo';
  }
  if (force === 'orugas') {
    if (slopePct <= 30) return 'adecuado';
    if (slopePct <= 45) return 'restrictivo';
    return 'impeditivo';
  }
  return 'adecuado';
}

// Conversión Lat/Lon <-> UTM (WGS84) usando proj4
function latLngToUTM(lat, lng) {
  const zone = Math.floor((lng + 180) / 6) + 1;
  const hemi = lat >= 0 ? 'N' : 'S';
  const projStr = `+proj=utm +zone=${zone} ${hemi === 'S' ? '+south' : ''} +datum=WGS84 +units=m +no_defs`;
  const [easting, northing] = proj4('EPSG:4326', projStr, [lng, lat]);
  return {
    zone,
    hemi,
    easting: Math.round(easting),
    northing: Math.round(northing),
    text: `${zone}${hemi} ${Math.round(easting)}E ${Math.round(northing)}N`
  };
}

function utmToLatLng(zone, hemi, easting, northing) {
  const projStr = `+proj=utm +zone=${zone} ${hemi === 'S' ? '+south' : ''} +datum=WGS84 +units=m +no_defs`;
  const [lng, lat] = proj4(projStr, 'EPSG:4326', [Number(easting), Number(northing)]);
  return { lat, lng };
}

// Utilidad de notificación Toast
let toastTimer = null;
function showToast(msg, duration = 3200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = 'none'; }, duration);
}

// Acordeones
function toggleAccordion(btn) {
  const item = btn.closest('.acc-item');
  if (item) item.classList.toggle('open');
}

// Cambio de pestaña principal
function switchTab(tabName) {
  APP_STATE.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-view').forEach(v => {
    v.classList.toggle('active', v.id === `view-${tabName}`);
  });

  if (tabName === 'terreno' && window.mapTerreno) {
    setTimeout(() => window.mapTerreno.invalidateSize(), 120);
  }
  if (tabName === 'ccmm') {
    if (window.initCcmmMap) window.initCcmmMap();
    setTimeout(() => {
      if (window.mapCcmm) window.mapCcmm.invalidateSize();
      if (!APP_STATE.ccmm.loaded && window.loadCcmmData) window.loadCcmmData();
    }, 150);
  }
  if (tabName === 'cmoc') {
    if (window.initCmocMap) window.initCmocMap();
    setTimeout(() => {
      if (window.mapCmoc) window.mapCmoc.invalidateSize();
      if (window.syncCmocBaseLayers) window.syncCmocBaseLayers();
    }, 150);
  }
}

// Creación de capas base limpias (sin OSM 403 ni Dark roto)
function createBaseLayers() {
  const esriTopo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Esri World Topo Map', maxZoom: 18, crossOrigin: true
  });
  const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Esri World Imagery', maxZoom: 18, crossOrigin: true
  });
  const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    attribution: 'OpenTopoMap', maxZoom: 17, crossOrigin: true
  });
  const ignWms = L.tileLayer.wms('https://www.idep.gob.pe/geoportal/services/DATOS_GEOESPACIALES/CARTA_NACIONAL/MapServer/WMSServer', {
    layers: '0', format: 'image/png', transparent: true, attribution: 'IGN Perú / IDEP'
  });
  return {
    defaultLayer: esriTopo,
    baseMaps: {
      'Topográfico (Esri)': esriTopo,
      'Satelital (Esri)': esriSat,
      'Curvas de Nivel (OpenTopo)': openTopo
    },
    overlays: {
      'Carta Nacional IGN/IDEP (WMS)': ignWms
    }
  };
}

// Consulta Overpass con servidores espejo
async function fetchOverpassWithMirrors(queryStr) {
  const mirrors = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter'
  ];
  for (const url of mirrors) {
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 16000);
      const res = await fetch(url, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(queryStr),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: controller.signal
      });
      clearTimeout(id);
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      // intenta siguiente espejo
    }
  }
  throw new Error('Los servidores de OpenStreetMap están ocupados. Intenta con un AO más pequeño o vuelve a intentar.');
}

// Punto dentro de polígono (ray-casting)
function pointInPolygon(lat, lng, polyLatLngs) {
  let inside = false;
  for (let i = 0, j = polyLatLngs.length - 1; i < polyLatLngs.length; j = i++) {
    const xi = polyLatLngs[i].lng, yi = polyLatLngs[i].lat;
    const xj = polyLatLngs[j].lng, yj = polyLatLngs[j].lat;
    const intersect = ((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Obtener datos DEM en cualquier lat/lng
function sampleDemAt(lat, lng) {
  const d = APP_STATE.dem;
  if (!d.loaded || !d.bounds) return null;
  const { north, south, east, west } = d.bounds;
  if (lat > north || lat < south || lng < west || lng > east) return null;
  const col = Math.floor(((lng - west) / (east - west)) * (d.width - 1));
  const row = Math.floor(((north - lat) / (north - south)) * (d.height - 1));
  const idx = row * d.width + col;
  if (idx < 0 || idx >= d.elevations.length) return null;
  return {
    elev: d.elevations[idx],
    slopePct: d.slopesPct[idx],
    slopeDeg: d.slopesDeg[idx]
  };
}
