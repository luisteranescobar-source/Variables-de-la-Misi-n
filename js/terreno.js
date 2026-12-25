// =========================================================================
// INTERFAZ 1: TERRENO
// =========================================================================
function initTerrainMap() {
  if (typeof L === 'undefined') return showToast('Leaflet no cargó.', 'error');
  const layers = createBaseLayers();
  const map = L.map('terrainMap', { center: [-11.943, -76.697], zoom: 12, layers: [layers.defaultLayer] });
  L.control.layers(layers.baseMaps, layers.overlays, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

  state.aoMarkersGroup = L.layerGroup().addTo(map);
  state.vegGroup = L.layerGroup().addTo(map);
  state.roadsGroup = L.layerGroup().addTo(map);
  state.hydroGroup = L.layerGroup().addTo(map);

  map.on('mousemove', (e) => {
    const { lat, lng } = e.latlng;
    const u = latLngToUTM(lat, lng);
    document.getElementById('terrainCoordsBar').textContent = `UTM: ${u.zone}${u.hemi} ${u.e}E ${u.n}N | WGS84: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    updateLiveInspector(lat, lng);
  });

  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    if (state.drawMode === 'ao') addAOVertex(lat, lng);
    else if (state.drawMode === 'veg') addVegDraftPoint(lat, lng);
    else if (state.drawMode === 'road') addRoadDraftPoint(lat, lng);
    else if (state.drawMode === 'hydro') addHydroDraftPoint(lat, lng);
  });

  state.terrainMap = map;
  attachResizeObserver('terrainMap', () => state.terrainMap);
  refreshMapSize(map);
}

function setTerrainDrawMode(mode) {
  state.drawMode = (state.drawMode === mode) ? 'none' : mode;
  const mapEl = document.getElementById('terrainMap');
  const banner = document.getElementById('terrainBanner');
  ['btnDrawAO', 'btnDrawVeg', 'btnDrawRoad', 'btnDrawHydro'].forEach(id => document.getElementById(id)?.classList.remove('tool-active'));
  if (state.drawMode === 'none') {
    mapEl.classList.remove('cursor-crosshair');
    banner.classList.add('hidden');
  } else {
    mapEl.classList.add('cursor-crosshair');
    banner.classList.remove('hidden');
    const mapBtn = { ao: 'btnDrawAO', veg: 'btnDrawVeg', road: 'btnDrawRoad', hydro: 'btnDrawHydro' };
    const texts = {
      ao: 'TRAZADO DE AO: Clic en el mapa para agregar vértices (P1, P2...)',
      veg: 'VEGETACIÓN MANUAL: Clic para marcar vértices y pulsa "Finalizar"',
      road: 'VÍA MANUAL: Clic a lo largo de la ruta y pulsa "Finalizar Vía"',
      hydro: 'CAUCE MANUAL: Clic a lo largo del río/quebrada y pulsa "Finalizar Cauce"'
    };
    document.getElementById(mapBtn[state.drawMode])?.classList.add('tool-active');
    banner.textContent = texts[state.drawMode];
  }
}

function addAOVertex(lat, lng) { state.vertices.push({ lat, lng }); rebuildAO(); }

function rebuildAO() {
  if (!state.terrainMap) return;
  state.aoMarkersGroup.clearLayers();
  if (state.aoPolygon) { state.terrainMap.removeLayer(state.aoPolygon); state.aoPolygon = null; }

  state.vertices.forEach((pt, idx) => {
    const icon = L.divIcon({ className: '', html: `<div class="ao-vertex-icon">P${idx + 1}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] });
    const m = L.marker([pt.lat, pt.lng], { icon, draggable: true }).addTo(state.aoMarkersGroup);
    m.on('dragend', (ev) => { const pos = ev.target.getLatLng(); state.vertices[idx] = { lat: pos.lat, lng: pos.lng }; rebuildAO(); });
  });

  if (state.vertices.length >= 3) {
    state.aoPolygon = L.polygon(state.vertices.map(v => [v.lat, v.lng]), { color: '#f59e0b', weight: 2.5, dashArray: '6,5', fillColor: '#f59e0b', fillOpacity: 0.06 }).addTo(state.terrainMap);
  }

  document.getElementById('badgeAO').textContent = `${state.vertices.length} pts`;
  const list = document.getElementById('aoVertexList');
  if (!state.vertices.length) {
    list.innerHTML = '<div class="text-center italic py-1 text-slate-500">Haz clic en el mapa o ingresa coordenadas</div>';
    document.getElementById('aoAreaVal').textContent = '0.00 km²';
    document.getElementById('aoPerimVal').textContent = '0.00 km';
    return;
  }
  list.innerHTML = state.vertices.map((pt, i) => {
    const u = latLngToUTM(pt.lat, pt.lng);
    return `<div class="flex items-center justify-between bg-obsidian-900 px-2 py-1 rounded">
      <span><strong class="text-amber-400">P${i + 1}</strong> ${u.zone}${u.hemi} ${u.e}E ${u.n}N</span>
      <button type="button" onclick="removeAOVertex(${i})" class="text-rose-400 hover:text-rose-200 font-bold cursor-pointer">✕</button>
    </div>`;
  }).join('');

  let perim = 0;
  for (let i = 0; i < state.vertices.length; i++) {
    const a = state.vertices[i], b = state.vertices[(i + 1) % state.vertices.length];
    if (state.vertices.length > 1) perim += haversineM(a.lat, a.lng, b.lat, b.lng);
  }
  let areaKm2 = 0;
  if (state.vertices.length >= 3) {
    const utms = state.vertices.map(v => latLngToUTM(v.lat, v.lng));
    let sum = 0;
    for (let i = 0; i < utms.length; i++) { const j = (i + 1) % utms.length; sum += utms[i].e * utms[j].n - utms[j].e * utms[i].n; }
    areaKm2 = Math.abs(sum / 2) / 1e6;
  }
  document.getElementById('aoAreaVal').textContent = `${areaKm2.toFixed(2)} km²`;
  document.getElementById('aoPerimVal').textContent = `${(perim / 1000).toFixed(2)} km`;
}
window.removeAOVertex = function(i) { state.vertices.splice(i, 1); rebuildAO(); };

function loadSampleAO() {
  state.vertices = [
    { lat: -11.926, lng: -76.716 }, { lat: -11.926, lng: -76.678 },
    { lat: -11.960, lng: -76.678 }, { lat: -11.960, lng: -76.716 }
  ];
  rebuildAO();
  if (state.aoPolygon && state.terrainMap) state.terrainMap.fitBounds(state.aoPolygon.getBounds(), { padding: [30, 30] });
  showToast('AO de prueba cargado en Chosica / Río Rímac.', 'success');
}

function clearAO() { state.vertices = []; clearRelief(); rebuildAO(); showToast('AO limpiada.', 'info'); }

// --- RELIEVE DEM ---
function lng2tile(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
function lat2tile(lat, z) { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z)); }
function tile2lng(x, z) { return x / Math.pow(2, z) * 360 - 180; }
function tile2lat(y, z) { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
function loadImageCORS(url) { return new Promise((res, rej) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => res(img); img.onerror = () => rej(new Error('Error DEM')); img.src = url; }); }

async function analyzeDEM() {
  if (state.vertices.length < 3) return showToast('Traza al menos 3 vértices del AO primero.', 'warn');
  const btn = document.getElementById('btnAnalyzeDEM');
  btn.textContent = 'Procesando DEM (AWS Terrarium)...';
  try {
    const b = state.aoPolygon.getBounds();
    const z = 12;
    const xMin = lng2tile(b.getWest(), z), xMax = lng2tile(b.getEast(), z);
    const yMin = lat2tile(b.getNorth(), z), yMax = lat2tile(b.getSouth(), z);
    const tilesX = xMax - xMin + 1, tilesY = yMax - yMin + 1;
    if (tilesX * tilesY > 16) throw new Error('AO muy extenso para análisis rápido. Reduce el área.');

    const W = tilesX * 256, H = tilesY * 256;
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const ctx = off.getContext('2d', { willReadFrequently: true });

    const jobs = [];
    for (let tx = xMin; tx <= xMax; tx++) {
      for (let ty = yMin; ty <= yMax; ty++) {
        jobs.push(loadImageCORS(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`).then(img => ctx.drawImage(img, (tx - xMin) * 256, (ty - yMin) * 256)));
      }
    }
    await Promise.all(jobs);

    const imgData = ctx.getImageData(0, 0, W, H).data;
    const elev = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) elev[i] = (imgData[i * 4] * 256 + imgData[i * 4 + 1] + imgData[i * 4 + 2] / 256) - 32768;

    const north = tile2lat(yMin, z), south = tile2lat(yMax + 1, z);
    const west = tile2lng(xMin, z), east = tile2lng(xMax + 1, z);
    const midLat = (north + south) / 2;
    const cellX = haversineM(midLat, west, midLat, east) / W;
    const cellY = haversineM(north, west, south, west) / H;

    const slope = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const a = elev[(y - 1) * W + (x - 1)], b0 = elev[(y - 1) * W + x], c = elev[(y - 1) * W + (x + 1)];
        const d = elev[y * W + (x - 1)], f = elev[y * W + (x + 1)];
        const g = elev[(y + 1) * W + (x - 1)], h = elev[(y + 1) * W + x], k = elev[(y + 1) * W + (x + 1)];
        const dzdx = ((c + 2 * f + k) - (a + 2 * d + g)) / (8 * cellX);
        const dzdy = ((g + 2 * h + k) - (a + 2 * b0 + c)) / (8 * cellY);
        slope[y * W + x] = Math.sqrt(dzdx * dzdx + dzdy * dzdy) * 100;
      }
    }

    state.dem = { width: W, height: H, bounds: { north, south, west, east }, elev, slope, cellAreaKm2: (cellX * cellY) / 1e6 };
    renderReliefOverlay();
    document.getElementById('badgeRelieve').textContent = 'DEM Activo';
    document.getElementById('liveInspector').classList.remove('hidden');
    showToast('Análisis de Relieve DEM completado.', 'success');
  } catch (err) {
    showToast('Error DEM: ' + err.message, 'error');
  } finally {
    btn.textContent = 'Analizar Relieve (DEM)';
  }
}

function renderReliefOverlay() {
  if (!state.dem || !state.terrainMap) return;
  const { width: W, height: H, bounds, elev, slope, cellAreaKm2 } = state.dem;
  const th = FORCE_THRESHOLDS[state.force];
  const showA = document.getElementById('chkAdec').checked;
  const showR = document.getElementById('chkRestr').checked;
  const showI = document.getElementById('chkImped').checked;
  const style = document.getElementById('selReliefStyle').value;

  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const out = ctx.createImageData(W, H);
  const d = out.data;

  let minE = Infinity, maxE = -Infinity, sumS = 0, maxS = 0, cA = 0, cR = 0, cI = 0, total = 0;

  for (let y = 0; y < H; y++) {
    const lat = bounds.north - (y / H) * (bounds.north - bounds.south);
    for (let x = 0; x < W; x++) {
      const lng = bounds.west + (x / W) * (bounds.east - bounds.west);
      if (!pointInPolygon(lat, lng, state.vertices)) continue;
      const idx = y * W + x, e = elev[idx], s = slope[idx];
      if (e < minE) minE = e; if (e > maxE) maxE = e;
      sumS += s; if (s > maxS) maxS = s; total++;

      let cls = s >= th.imped ? 2 : (s >= th.restr ? 1 : 0);
      if (cls === 2) cI++; else if (cls === 1) cR++; else cA++;

      const p = idx * 4;
      if (cls === 0 && showA) {
        d[p] = 16; d[p + 1] = 185; d[p + 2] = 129; d[p + 3] = style === 'solid' ? 120 : 40;
      } else if (cls === 1 && showR) {
        const hatch = ((x + y) % 6 < 2);
        if (style === 'solid' || hatch) { d[p] = 245; d[p + 1] = 158; d[p + 2] = 11; d[p + 3] = style === 'solid' ? 165 : 215; }
      } else if (cls === 2 && showI) {
        const cross = ((x + y) % 6 < 2) || (((x - y) % 6 + 6) % 6 < 2);
        if (style === 'solid' || cross) { d[p] = 239; d[p + 1] = 68; d[p + 2] = 68; d[p + 3] = style === 'solid' ? 185 : 230; }
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  state.reliefDataUrl = c.toDataURL('image/png');

  if (state.reliefOverlay) state.terrainMap.removeLayer(state.reliefOverlay);
  state.reliefOverlay = L.imageOverlay(state.reliefDataUrl, [[bounds.south, bounds.west], [bounds.north, bounds.east]], { opacity: Number(document.getElementById('rngOpacity').value) / 100 }).addTo(state.terrainMap);

  if (total > 0) {
    const pA = (cA / total * 100).toFixed(1), pR = (cR / total * 100).toFixed(1), pI = (cI / total * 100).toFixed(1);
    const kA = (cA * cellAreaKm2).toFixed(2), kR = (cR * cellAreaKm2).toFixed(2), kI = (cI * cellAreaKm2).toFixed(2);
    state.reliefStats = { minE: Math.round(minE), maxE: Math.round(maxE), avgS: (sumS / total).toFixed(1), maxS: maxS.toFixed(1), pA, pR, pI, kA, kR, kI };
    document.getElementById('statsSection').classList.remove('hidden');
    document.getElementById('statElev').textContent = `${state.reliefStats.minE} / ${state.reliefStats.maxE} m`;
    document.getElementById('statSlope').textContent = `${state.reliefStats.avgS}% / ${state.reliefStats.maxS}%`;
    document.getElementById('statAdec').textContent = `${pA}% (${kA} km²)`;
    document.getElementById('statRestr').textContent = `${pR}% (${kR} km²)`;
    document.getElementById('statImped').textContent = `${pI}% (${kI} km²)`;
  }
}

function sampleDEMAt(lat, lng) {
  if (!state.dem) return null;
  const { width: W, height: H, bounds, elev, slope } = state.dem;
  if (lat > bounds.north || lat < bounds.south || lng < bounds.west || lng > bounds.east) return null;
  const x = Math.min(W - 1, Math.max(0, Math.floor((lng - bounds.west) / (bounds.east - bounds.west) * W)));
  const y = Math.min(H - 1, Math.max(0, Math.floor((bounds.north - lat) / (bounds.north - bounds.south) * H)));
  return { elev: elev[y * W + x], slope: slope[y * W + x] };
}

function updateLiveInspector(lat, lng) {
  const s = sampleDEMAt(lat, lng); if (!s) return;
  const th = FORCE_THRESHOLDS[state.force];
  let cls = 'Adecuado', col = 'text-emerald-400';
  if (s.slope >= th.imped) { cls = 'Impeditivo'; col = 'text-rose-400'; }
  else if (s.slope >= th.restr) { cls = 'Restrictivo'; col = 'text-amber-400'; }
  document.getElementById('inspElev').textContent = `Cota: ${Math.round(s.elev)} m`;
  document.getElementById('inspSlope').textContent = `Pendiente: ${s.slope.toFixed(1)}%`;
  const el = document.getElementById('inspClass'); el.textContent = `Clase (${th.label}): ${cls}`; el.className = `font-bold ${col}`;
}

function clearRelief() {
  if (state.reliefOverlay && state.terrainMap) state.terrainMap.removeLayer(state.reliefOverlay);
  state.reliefOverlay = null; state.reliefDataUrl = null; state.dem = null; state.reliefStats = null;
  document.getElementById('statsSection').classList.add('hidden');
  document.getElementById('liveInspector').classList.add('hidden');
  document.getElementById('badgeRelieve').textContent = 'Sin DEM';
}

// --- VEGETACIÓN, VÍAS, HIDROGRAFÍA ---
function addVegDraftPoint(lat, lng) {
  state.vegDraft.push({ lat, lng });
  if (state.vegDraftLayer) state.terrainMap.removeLayer(state.vegDraftLayer);
  state.vegDraftLayer = L.polyline(state.vegDraft.map(p => [p.lat, p.lng]), { color: '#a3e635', dashArray: '4,4' }).addTo(state.terrainMap);
}
function finishVegPoly() {
  if (state.vegDraft.length < 3) return showToast('Marca al menos 3 puntos.', 'warn');
  state.vegPolys.push({ type: document.getElementById('selVegType').value, coords: [...state.vegDraft] });
  state.vegDraft = []; if (state.vegDraftLayer) { state.terrainMap.removeLayer(state.vegDraftLayer); state.vegDraftLayer = null; }
  renderVegLayers(); setTerrainDrawMode('none'); showToast('Vegetación agregada.', 'success');
}
function renderVegLayers() {
  state.vegGroup.clearLayers();
  state.vegPolys.forEach(v => {
    const col = v.type === 'impeditivo' ? '#15803d' : '#84cc16';
    L.polygon(v.coords.map(p => [p.lat, p.lng]), { color: col, weight: 2, fillColor: col, fillOpacity: 0.35 }).bindTooltip(`Vegetación ${v.type.toUpperCase()}`).addTo(state.vegGroup);
  });
  document.getElementById('badgeVeg').textContent = `${state.vegPolys.length} zonas`;
}
function clearVeg() { state.vegPolys = []; state.vegDraft = []; if (state.vegDraftLayer) { state.terrainMap.removeLayer(state.vegDraftLayer); state.vegDraftLayer = null; } renderVegLayers(); }

async function loadRoadsOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadRoads'); btn.textContent = 'Descargando vías...';
  try {
    const b = state.aoPolygon.getBounds();
    const q = `[out:json][timeout:15];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|track)$"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}););out body;>;out skel qt;`;
    const data = await fetchOverpass(q);
    const nodes = {}; (data.elements || []).forEach(el => { if (el.type === 'node') nodes[el.id] = { lat: el.lat, lng: el.lon }; });
    state.roadsData = state.roadsData.filter(r => r.manual);
    (data.elements || []).forEach(el => {
      if (el.type === 'way' && el.nodes) {
        const coords = el.nodes.map(id => nodes[id]).filter(Boolean);
        if (coords.length >= 2) {
          const hw = el.tags?.highway || 'track';
          const cat = ['motorway', 'trunk', 'primary'].includes(hw) ? 'primary' : (['secondary', 'tertiary'].includes(hw) ? 'secondary' : 'track');
          state.roadsData.push({ name: el.tags?.name || `Vía (${hw})`, category: cat, manual: false, coords });
        }
      }
    });
    renderRoadsLayers(); showToast(`${state.roadsData.length} tramos viales cargados.`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Cargar Vías Tácticas (OSM Ligero)'; }
}
function addRoadDraftPoint(lat, lng) {
  state.roadDraft.push({ lat, lng });
  if (state.roadDraftLayer) state.terrainMap.removeLayer(state.roadDraftLayer);
  state.roadDraftLayer = L.polyline(state.roadDraft.map(p => [p.lat, p.lng]), { color: '#f59e0b', weight: 3, dashArray: '5,5' }).addTo(state.terrainMap);
}
function finishRoadManual() {
  if (state.roadDraft.length < 2) return showToast('Marca al menos 2 puntos.', 'warn');
  state.roadsData.push({ name: `Vía Manual ${state.roadsData.length + 1}`, category: 'primary', manual: true, coords: [...state.roadDraft] });
  state.roadDraft = []; if (state.roadDraftLayer) { state.terrainMap.removeLayer(state.roadDraftLayer); state.roadDraftLayer = null; }
  renderRoadsLayers(); setTerrainDrawMode('none'); showToast('Vía manual guardada.', 'success');
}
function renderRoadsLayers() {
  state.roadsGroup.clearLayers();
  if (document.getElementById('chkShowRoads').checked) {
    state.roadsData.forEach(r => {
      const style = r.category === 'primary' ? { color: '#f59e0b', weight: 3.5 } : (r.category === 'secondary' ? { color: '#fbbf24', weight: 2.5 } : { color: '#fde68a', weight: 1.8, dashArray: '4,4' });
      L.polyline(r.coords.map(p => [p.lat, p.lng]), style).bindTooltip(r.name).addTo(state.roadsGroup);
    });
  }
  document.getElementById('badgeRoads').textContent = `${state.roadsData.length} tramos`;
}
function clearRoads() { state.roadsData = []; state.roadDraft = []; if (state.roadDraftLayer) { state.terrainMap.removeLayer(state.roadDraftLayer); state.roadDraftLayer = null; } renderRoadsLayers(); }

async function loadHydroOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadHydro'); btn.textContent = 'Descargando ríos...';
  try {
    const b = state.aoPolygon.getBounds();
    const q = `[out:json][timeout:15];(way["waterway"~"^(river|stream|canal)$"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()});way["natural"="water"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}););out body;>;out skel qt;`;
    const data = await fetchOverpass(q);
    const nodes = {}; (data.elements || []).forEach(el => { if (el.type === 'node') nodes[el.id] = { lat: el.lat, lng: el.lon }; });
    state.hydroData = state.hydroData.filter(h => h.manual);
    (data.elements || []).forEach(el => {
      if (el.type === 'way' && el.nodes) {
        const coords = el.nodes.map(id => nodes[id]).filter(Boolean);
        if (coords.length >= 2) {
          const kind = el.tags?.natural === 'water' ? 'lake' : 'river';
          state.hydroData.push({ name: el.tags?.name || (kind === 'lake' ? 'Laguna' : 'Río/Quebrada'), kind, manual: false, coords });
        }
      }
    });
    renderHydroLayers(); showToast(`${state.hydroData.length} elementos hidrográficos cargados.`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Cargar Ríos y Lagos (OSM)'; }
}
function addHydroDraftPoint(lat, lng) {
  state.hydroDraft.push({ lat, lng });
  if (state.hydroDraftLayer) state.terrainMap.removeLayer(state.hydroDraftLayer);
  state.hydroDraftLayer = L.polyline(state.hydroDraft.map(p => [p.lat, p.lng]), { color: '#00e5ff', weight: 3, dashArray: '5,5' }).addTo(state.terrainMap);
}
function finishHydroManual() {
  if (state.hydroDraft.length < 2) return showToast('Marca al menos 2 puntos.', 'warn');
  state.hydroData.push({ name: `Cauce Manual ${state.hydroData.length + 1}`, kind: 'river', manual: true, coords: [...state.hydroDraft] });
  state.hydroDraft = []; if (state.hydroDraftLayer) { state.terrainMap.removeLayer(state.hydroDraftLayer); state.hydroDraftLayer = null; }
  renderHydroLayers(); setTerrainDrawMode('none'); showToast('Cauce manual guardado.', 'success');
}
function renderHydroLayers() {
  state.hydroGroup.clearLayers();
  if (document.getElementById('chkShowHydro').checked) {
    state.hydroData.forEach(h => {
      if (h.kind === 'lake') L.polygon(h.coords.map(p => [p.lat, p.lng]), { color: '#00e5ff', weight: 2, fillColor: '#00e5ff', fillOpacity: 0.35 }).bindTooltip(h.name).addTo(state.hydroGroup);
      else L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: '#00e5ff', weight: 3 }).bindTooltip(h.name).addTo(state.hydroGroup);
    });
  }
  document.getElementById('badgeHydro').textContent = `${state.hydroData.length} elem`;
}
function clearHydro() { state.hydroData = []; state.hydroDraft = []; if (state.hydroDraftLayer) { state.terrainMap.removeLayer(state.hydroDraftLayer); state.hydroDraftLayer = null; } renderHydroLayers(); }
