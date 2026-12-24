/* js/core.js — Estado global, utilidades UTM/WGS84, mapas base, KMZ, JSON y PDF */
window.App = {
  state: {
    activeTab: 'terreno',
    ao: [], // [{lat, lng}]
    force: 'foot',
    dem: null, // { grid, slopes, width, height, bounds, minElev, maxElev, stats }
    reliefDataUrl: null,
    veg: [], // [{id, type, coords:[[lat,lng]]}]
    roads: [], // [{name, category, coords:[[lat,lng]]}]
    hydro: [], // [{name, type, coords:[[lat,lng]]}]
    ccmm: {
      loaded: false,
      temp: null, hum: null, pres: null, cloud: null, vis: null, rain: null, wind: null,
      riverDischarge: null, riverLat: -11.943, riverLng: -76.697
    },
    cmoc: {
      side: 'blue',
      corridors: [], // [{id, side, echelon, start, end, widthM, minM, maxM, poly, selected}]
      ddaa: [], // [{id, side, name, poly}]
      fires: [], // [{id, side, weapon, radiusM, lat, lng}]
      killZones: [], // [{id, poly}]
      covers: [], // [{id, kind, label, lat, lng, radiusM}]
      pcs: [] // [{id, num, name, desc, lat, lng}]
    }
  },
  maps: { terreno: null, ccmm: null, cmoc: null },
  overpassBusy: false,
  OVERPASS_URLS: [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.openstreetmap.ru/api/interpreter'
  ]
};

function toast(msg, type = 'info') {
  const box = document.getElementById('toastBox');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.remove(); }, 4200);
}

function bindClick(id, fn) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('click', (e) => {
    try { fn(e); } catch (err) {
      console.error('Error en #' + id, err);
      toast('Error: ' + err.message, 'err');
    }
  });
}

/* Conversión aproximada WGS84 <-> UTM (Zona 18S Perú y general) */
function latLngToUTM(lat, lng) {
  const zone = Math.floor((lng + 180) / 6) + 1;
  const hemi = lat >= 0 ? 'N' : 'S';
  const a = 6378137.0, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = 2 * f - f * f, ep2 = e2 / (1 - e2);
  const rad = Math.PI / 180;
  const phi = lat * rad, lam = lng * rad;
  const lam0 = ((zone - 1) * 6 - 180 + 3) * rad;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const T = Math.tan(phi) ** 2;
  const C = ep2 * Math.cos(phi) ** 2;
  const A = Math.cos(phi) * (lam - lam0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64) * phi - (3 * e2 / 8 + 3 * e2 ** 2 / 32) * Math.sin(2 * phi) + (15 * e2 ** 2 / 256) * Math.sin(4 * phi));
  const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6) + 500000;
  let Northing = k0 * (M + N * Math.tan(phi) * (A ** 2 / 2 + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24));
  if (lat < 0) Northing += 10000000;
  return { zone, hemi, e: Math.round(E), n: Math.round(Northing) };
}

function utmToLatLng(easting, northing, zone, hemi) {
  const a = 6378137.0, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = 2 * f - f * f, e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const x = easting - 500000;
  const y = hemi === 'S' ? northing - 10000000 : northing;
  const M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16) * Math.sin(4 * mu);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(phi1) ** 2);
  const T1 = Math.tan(phi1) ** 2;
  const C1 = (e2 / (1 - e2)) * Math.cos(phi1) ** 2;
  const R1 = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(phi1) ** 2, 1.5);
  const D = x / (N1 * k0);
  const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2) * D ** 4 / 24);
  const lam0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const lng = lam0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6) / Math.cos(phi1);
  return { lat: lat * 180 / Math.PI, lng: lng * 180 / Math.PI };
}

function distMeters(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function createBaseMap(containerId) {
  const map = L.map(containerId, { zoomControl: true, preferCanvas: true }).setView([-11.943, -76.697], 12);
  const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Esri World Imagery', maxZoom: 18, crossOrigin: true
  });
  const esriTopo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Esri World Topo', maxZoom: 18, crossOrigin: true
  });
  const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    attribution: 'OpenTopoMap', maxZoom: 17, crossOrigin: true
  });
  const ignWms = L.tileLayer.wms('https://www.idep.gob.pe/geoportal/services/IMAGENES/ORTOFOTO/MapServer/WMSServer', {
    layers: '0', format: 'image/png', transparent: true, attribution: 'IDEP / IGN Perú'
  });
  esriSat.addTo(map);
  L.control.layers({
    'Satelital (Esri)': esriSat,
    'Topográfico (Esri)': esriTopo,
    'OpenTopoMap': openTopo
  }, { 'IGN Perú / IDEP': ignWms }).addTo(map);
  return map;
}

async function fetchOverpass(query) {
  if (App.overpassBusy) throw new Error('Espera a que termine la consulta OSM actual.');
  App.overpassBusy = true;
  try {
    for (const url of App.OVERPASS_URLS) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 16000);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl.signal
        });
        clearTimeout(t);
        if (res.ok) return await res.json();
      } catch (e) {}
    }
    throw new Error('Servidores Overpass ocupados. Usa el trazado manual o intenta en unos segundos.');
  } finally {
    setTimeout(() => { App.overpassBusy = false; }, 1000);
  }
}

/* Generador KMZ con carpetas */
async function downloadKMZ(filename, folders) {
  const esc = (s) => String(s || '').replace(/[<>&'"]/g, (c) => ({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));
  let kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
<name>${esc(filename)}</name>
`;
  for (const f of folders) {
    kml += `<Folder><name>${esc(f.name)}</name>
`;
    for (const item of f.items) {
      kml += `<Placemark><name>${esc(item.name)}</name><description>${esc(item.desc || '')}</description>
`;
      if (item.color) {
        kml += `<Style><LineStyle><color>${item.color}</color><width>${item.width || 2}</width></LineStyle><PolyStyle><color>${item.fill || '55ffffff'}</color></PolyStyle></Style>
`;
      }
      if (item.type === 'point') {
        kml += `<Point><coordinates>${item.lng},${item.lat},0</coordinates></Point>
`;
      } else if (item.type === 'line') {
        const c = item.coords.map(p => `${p[1]},${p[0]},0`).join(' ');
        kml += `<LineString><tessellate>1</tessellate><coordinates>${c}</coordinates></LineString>
`;
      } else if (item.type === 'poly') {
        const pts = [...item.coords];
        if (pts.length && (pts[0][0] !== pts[pts.length-1][0] || pts[0][1] !== pts[pts.length-1][1])) pts.push(pts[0]);
        const c = pts.map(p => `${p[1]},${p[0]},0`).join(' ');
        kml += `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${c}</coordinates></LinearRing></outerBoundaryIs></Polygon>
`;
      }
      kml += `</Placemark>
`;
    }
    kml += `</Folder>
`;
  }
  kml += `</Document></kml>`;
  const zip = new JSZip();
  zip.file('doc.kml', kml);
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename.endsWith('.kmz') ? filename : filename + '.kmz';
  a.click();
  toast('KMZ descargado: ' + a.download, 'ok');
}

/* Guardar / Cargar JSON */
function saveProjectJSON() {
  const payload = {
    version: 2,
    ao: App.state.ao,
    force: App.state.force,
    veg: App.state.veg,
    roads: App.state.roads,
    hydro: App.state.hydro,
    cmoc: App.state.cmoc
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'proyecto_variables_mision.json';
  a.click();
  toast('Proyecto guardado (.json)', 'ok');
}

function loadProjectJSON(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      App.state.ao = data.ao || [];
      App.state.veg = data.veg || [];
      App.state.roads = data.roads || [];
      App.state.hydro = data.hydro || [];
      if (data.cmoc) App.state.cmoc = Object.assign(App.state.cmoc, data.cmoc);
      if (window.TerrenoModule) TerrenoModule.redrawAll();
      if (window.CMOCModule) CMOCModule.redrawAll();
      toast('Proyecto cargado correctamente', 'ok');
    } catch (err) {
      toast('Archivo JSON inválido', 'err');
    }
  };
  reader.readAsText(file);
}

/* Exportar PDF Ejecutivo */
function exportExecutivePDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text('VARIABLES DE LA MISION — RESUMEN EJECUTIVO (ME 1-132)', 14, 18);
  doc.setFontSize(10);
  doc.text('Fecha: ' + new Date().toLocaleString(), 14, 25);

  let y = 35;
  doc.setFontSize(12);
  doc.text('1. ESTUDIO DE TERRENO', 14, y); y += 7;
  doc.setFontSize(10);
  doc.text(`Vertices AO: ${App.state.ao.length} | Vegetacion: ${App.state.veg.length} zonas | Vias: ${App.state.roads.length} | Hidrografia: ${App.state.hydro.length}`, 14, y); y += 6;
  if (App.state.dem && App.state.dem.stats) {
    const s = App.state.dem.stats;
    doc.text(`Relieve (${App.state.force}): Adecuado ${s.adec}% | Restrictivo ${s.restr}% | Impeditivo ${s.imped}%`, 14, y); y += 6;
  }

  y += 4;
  doc.setFontSize(12);
  doc.text('2. CONDICIONES METEOROLOGICAS (CCMM)', 14, y); y += 7;
  doc.setFontSize(10);
  const c = App.state.ccmm;
  doc.text(`Temp: ${c.temp ?? '--'} C | Hum: ${c.hum ?? '--'}% | Lluvia: ${c.rain ?? '--'} mm | Viento: ${c.wind ?? '--'} km/h | Caudal: ${c.riverDischarge ?? '--'} m3/s`, 14, y); y += 8;

  doc.setFontSize(12);
  doc.text('3. RESUMEN COC / CMOC', 14, y); y += 7;
  doc.setFontSize(10);
  const m = App.state.cmoc;
  doc.text(`Corredores (CM): ${m.corridors.length} | DDAA: ${m.ddaa.length} | Campos de Tiro: ${m.fires.length} | Zonas de Muerte: ${m.killZones.length}`, 14, y); y += 6;
  doc.text(`Cubiertas/Abrigos: ${m.covers.length} | Puntos Criticos: ${m.pcs.length}`, 14, y); y += 8;

  if (m.pcs.length) {
    doc.text('Puntos Criticos (UTM WGS84):', 14, y); y += 6;
    m.pcs.forEach(pc => {
      const u = latLngToUTM(pc.lat, pc.lng);
      doc.text(`- PC-${pc.num} (${pc.name}): ${u.zone}${u.hemi} ${u.e}E ${u.n}N`, 16, y);
      y += 5;
      if (y > 275) { doc.addPage(); y = 20; }
    });
  }
  doc.save('variables_de_la_mision_resumen.pdf');
  toast('PDF Ejecutivo generado', 'ok');
}

/* Inicialización de navegación y eventos globales */
document.addEventListener('DOMContentLoaded', () => {
  // Acordeones
  document.querySelectorAll('.acc-header').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.acc);
      if (target) target.classList.toggle('hidden');
    });
  });

  // Portada -> App
  bindClick('btnEnterApp', () => {
    document.getElementById('landingPage').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    if (window.innerWidth <= 860) {
      document.getElementById('sidebarTerreno').classList.add('mobile-closed');
      document.getElementById('sidebarCMOC').classList.add('mobile-closed');
    }
    if (window.TerrenoModule) TerrenoModule.init();
    setTimeout(() => { if (App.maps.terreno) App.maps.terreno.invalidateSize(true); }, 150);
  });

  bindClick('btnBackLanding', () => {
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('landingPage').classList.remove('hidden');
  });

  bindClick('btnToggleSidebar', () => {
    const id = App.state.activeTab === 'cmoc' ? 'sidebarCMOC' : 'sidebarTerreno';
    const sb = document.getElementById(id);
    if (sb) sb.classList.toggle('mobile-closed');
  });

  // Cambio de pestañas
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      App.state.activeTab = tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-view').forEach(v => v.classList.add('hidden'));
      document.getElementById('view-' + tab).classList.remove('hidden');

      if (tab === 'terreno' && App.maps.terreno) {
        setTimeout(() => App.maps.terreno.invalidateSize(true), 120);
      } else if (tab === 'ccmm') {
        if (window.CCMMModule) CCMMModule.init();
        setTimeout(() => { if (App.maps.ccmm) App.maps.ccmm.invalidateSize(true); }, 150);
      } else if (tab === 'cmoc') {
        if (window.CMOCModule) CMOCModule.init();
        setTimeout(() => { if (App.maps.cmoc) App.maps.cmoc.invalidateSize(true); }, 150);
      }
    });
  });

  bindClick('btnSaveJson', saveProjectJSON);
  bindClick('btnLoadJson', () => document.getElementById('inputLoadJson').click());
  document.getElementById('inputLoadJson').addEventListener('change', (e) => {
    if (e.target.files[0]) loadProjectJSON(e.target.files[0]);
  });
  bindClick('btnExportPDF', exportExecutivePDF);
  bindClick('btnShowME', () => document.getElementById('modalME').classList.remove('hidden'));
  bindClick('btnCloseME', () => document.getElementById('modalME').classList.add('hidden'));
});
