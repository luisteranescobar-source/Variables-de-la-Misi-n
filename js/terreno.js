// =========================================================================
// TERRENO.JS — Interfaz 1: Los 9 Factores del Terreno (ME 1-132 / ME 30-32)
// =========================================================================

function initTerrainMap() {
  if (typeof L === 'undefined') return showToast('Leaflet no cargó.', 'error');
  const layers = createBaseLayers();
  const map = L.map('terrainMap', { center: [-11.943, -76.697], zoom: 12, layers: [layers.defaultLayer] });
  L.control.layers(layers.baseMaps, layers.overlays, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

  state.aoMarkersGroup = L.layerGroup().addTo(map);
  state.vegGroup       = L.layerGroup().addTo(map);
  state.soilGroup      = L.layerGroup().addTo(map);
  state.hydroGroup     = L.layerGroup().addTo(map);
  state.obrasGroup     = L.layerGroup().addTo(map);
  state.locGroup       = L.layerGroup().addTo(map);
  state.roadsGroup     = L.layerGroup().addTo(map);
  state.ccmmFxGroup    = L.layerGroup().addTo(map);
  state.cocGroup       = L.layerGroup().addTo(map);

  map.on('mousemove', (e) => {
    const { lat, lng } = e.latlng;
    document.getElementById('terrainCoordsBar').textContent =
      `${state.coordMode.toUpperCase()}: ${formatCoordByMode(lat, lng, state.coordMode)} | Lat/Lon: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    updateLiveInspector(lat, lng);

    // Trazado libre (mano alzada) del AO
    if (state.drawMode === 'ao_freehand' && state.isFreehandDown) {
      const last = state.vertices[state.vertices.length - 1];
      if (!last || haversineM(last.lat, last.lng, lat, lng) > 95) {
        state.vertices.push({ lat, lng });
        rebuildAO(true);
      }
    }
  });

  map.on('mousedown', (e) => {
    if (state.drawMode === 'ao_freehand') {
      state.isFreehandDown = true;
      map.dragging.disable();
      state.vertices = [{ lat: e.latlng.lat, lng: e.latlng.lng }];
      rebuildAO(true);
    }
  });

  map.on('mouseup', () => {
    if (state.drawMode === 'ao_freehand' && state.isFreehandDown) {
      state.isFreehandDown = false;
      map.dragging.enable();
      setTerrainDrawMode('none');
      rebuildAO(false);
      showToast(`AO trazado a mano alzada (${state.vertices.length} nodos).`, 'success');
    }
  });

  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    if (state.drawMode === 'ao') addAOVertex(lat, lng);
    else if (state.drawMode === 'veg') addDraftPoint('veg', lat, lng, '#a3e635');
    else if (state.drawMode === 'soil') addDraftPoint('soil', lat, lng, '#d97706');
    else if (state.drawMode === 'hydro') addDraftPoint('hydro', lat, lng, '#00e5ff');
    else if (state.drawMode === 'obra') addObraManualAt(lat, lng);
    else if (state.drawMode === 'loc') addDraftPoint('loc', lat, lng, '#f43f5e');
    else if (state.drawMode === 'road') addDraftPoint('road', lat, lng, '#f59e0b');
    else if (state.drawMode === 'ccmm_fx') addDraftPoint('ccmm_fx', lat, lng, '#38bdf8');
    else if (state.drawMode === 'profile_a' || state.drawMode === 'profile_b') handleProfileClick(lat, lng);
  });

  state.terrainMap = map;
  attachResizeObserver('terrainMap', () => state.terrainMap);
  refreshMapSize(map);
}

function setTerrainDrawMode(mode) {
  state.drawMode = (state.drawMode === mode) ? 'none' : mode;
  state.isFreehandDown = false;
  if (state.terrainMap) state.terrainMap.dragging.enable();

  const mapEl = document.getElementById('terrainMap');
  const banner = document.getElementById('terrainBanner');
  ['btnDrawAO', 'btnDrawAOFreehand', 'btnDrawVeg', 'btnDrawSoil', 'btnDrawHydro', 'btnDrawObra', 'btnDrawLoc', 'btnDrawRoad', 'btnDrawCcmmFx', 'btnEraseTerrain', 'btnElevationProfile']
    .forEach(id => document.getElementById(id)?.classList.remove('tool-active'));

  if (state.drawMode === 'none') {
    mapEl.classList.remove('cursor-crosshair');
    banner.classList.add('hidden');
  } else {
    mapEl.classList.add('cursor-crosshair');
    banner.classList.remove('hidden');
    const mapBtn = {
      ao: 'btnDrawAO', ao_freehand: 'btnDrawAOFreehand', veg: 'btnDrawVeg',
      soil: 'btnDrawSoil', hydro: 'btnDrawHydro', obra: 'btnDrawObra',
      loc: 'btnDrawLoc', road: 'btnDrawRoad', ccmm_fx: 'btnDrawCcmmFx', erase: 'btnEraseTerrain', profile_a: 'btnElevationProfile', profile_b: 'btnElevationProfile'
    };
    const texts = {
      ao: 'TRAZADO AO (PUNTOS): Clic en el mapa para agregar vértices',
      ao_freehand: 'TRAZADO LIBRE AO: Mantén presionado el clic y dibuja el contorno (ej. río o divisoria)',
      veg: 'VEGETACIÓN: Clic para marcar vértices y pulsa "Finalizar"',
      soil: 'SUELO: Clic para marcar vértices y pulsa "Finalizar"',
      hydro: 'HIDROGRAFÍA: Clic a lo largo del cauce y pulsa "Finalizar"',
      obra: 'OBRA DE ARTE: Clic en el mapa para ubicar Puente/Túnel/Canal/Represa',
      loc: 'LOCALIDAD: Clic para marcar el perímetro urbano y pulsa "Finalizar"',
      road: 'VÍA MANUAL: Clic a lo largo de la ruta y pulsa "Finalizar"',
      ccmm_fx: 'EFECTO CCMM: Clic para marcar zona inundada/enlodada y pulsa "Finalizar"',
      erase: 'MODO BORRADOR: Haz clic sobre cualquier elemento (río, vía, puente, zona...) para eliminarlo (o clic derecho en cualquier momento)',
      profile_a: 'PERFIL DE ELEVACIÓN: Clic en el punto inicial (A) del corte topográfico',
      profile_b: 'PERFIL DE ELEVACIÓN: Clic en el punto final (B) para generar el corte'
    };
    document.getElementById(mapBtn[state.drawMode])?.classList.add('tool-active');
    banner.textContent = texts[state.drawMode];
  }
}


// Helper universal para eliminar elementos individuales (clic en Modo Borrador o clic derecho)
function attachTerrainEraser(layer, onDelete, itemName) {
  layer.on('contextmenu', (e) => {
    if (e.originalEvent) e.originalEvent.preventDefault();
    L.DomEvent.stopPropagation(e);
    onDelete();
    showToast(`Eliminado: ${itemName}`, 'info');
  });
  layer.on('click', (e) => {
    if (state.drawMode === 'erase') {
      L.DomEvent.stopPropagation(e);
      onDelete();
      showToast(`Eliminado: ${itemName}`, 'info');
    }
  });
}

// Utilidad genérica de borrador de dibujo
function addDraftPoint(kind, lat, lng, color) {
  const draftKey = kind === 'ccmm_fx' ? 'ccmmFxDraft' : `${kind}Draft`;
  const layerKey = kind === 'ccmm_fx' ? 'ccmmFxDraftLayer' : `${kind}DraftLayer`;
  state[draftKey].push({ lat, lng });
  if (state[layerKey]) state.terrainMap.removeLayer(state[layerKey]);
  state[layerKey] = L.polyline(state[draftKey].map(p => [p.lat, p.lng]), { color, weight: 3, dashArray: '5,5' }).addTo(state.terrainMap);
}

// =========================================================================
// 1. ÁREA DE OPERACIONES (AO)
// =========================================================================
function addAOVertex(lat, lng) { state.vertices.push({ lat, lng }); rebuildAO(false); }

function rebuildAO(lightMode = false) {
  if (!state.terrainMap) return;
  state.aoMarkersGroup.clearLayers();
  if (state.aoPolygon) { state.terrainMap.removeLayer(state.aoPolygon); state.aoPolygon = null; }

  // En modo mano alzada con muchos puntos, no saturamos con decenas de íconos P1..P60
  if (!lightMode && state.vertices.length <= 20) {
    state.vertices.forEach((pt, idx) => {
      const icon = L.divIcon({ className: '', html: `<div class="ao-vertex-icon">P${idx + 1}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
      const m = L.marker([pt.lat, pt.lng], { icon, draggable: true }).addTo(state.aoMarkersGroup);
      m.on('dragend', (ev) => { const pos = ev.target.getLatLng(); state.vertices[idx] = { lat: pos.lat, lng: pos.lng }; rebuildAO(false); });
    });
  }

  if (state.vertices.length >= 3) {
    state.aoPolygon = L.polygon(state.vertices.map(v => [v.lat, v.lng]), {
      color: '#f59e0b', weight: 2.5, dashArray: '6,5', fillColor: '#f59e0b', fillOpacity: 0.05
    }).addTo(state.terrainMap);
  } else if (state.vertices.length === 2) {
    state.aoPolygon = L.polyline(state.vertices.map(v => [v.lat, v.lng]), { color: '#f59e0b', weight: 2.5, dashArray: '6,5' }).addTo(state.terrainMap);
  }

  document.getElementById('badgeAO').textContent = `${state.vertices.length} pts`;
  const list = document.getElementById('aoVertexList');
  if (!state.vertices.length) {
    list.innerHTML = '<div class="text-center italic py-1 text-slate-500">Haz clic en el mapa o ingresa coordenadas</div>';
    document.getElementById('aoAreaVal').textContent = '0.00 km²';
    document.getElementById('aoPerimVal').textContent = '0.00 km';
    return;
  }

  if (!lightMode) {
    list.innerHTML = state.vertices.slice(0, 30).map((pt, i) => `
      <div class="flex items-center justify-between bg-obsidian-900 px-2 py-1 rounded">
        <span class="truncate"><strong class="text-amber-400">P${i + 1}</strong> ${formatCoordByMode(pt.lat, pt.lng, state.coordMode)}</span>
        <button type="button" onclick="removeAOVertex(${i})" class="text-rose-400 hover:text-rose-200 font-bold cursor-pointer ml-1">✕</button>
      </div>`).join('') + (state.vertices.length > 30 ? `<div class="text-center text-[10px] text-slate-500">...y ${state.vertices.length - 30} nodos más</div>` : '');
  }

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
window.removeAOVertex = function(i) { state.vertices.splice(i, 1); rebuildAO(false); };

function loadSampleAO() {
  state.vertices = [
    { lat: -11.926, lng: -76.716 }, { lat: -11.926, lng: -76.678 },
    { lat: -11.960, lng: -76.678 }, { lat: -11.960, lng: -76.716 }
  ];
  rebuildAO(false);
  if (state.aoPolygon && state.terrainMap) state.terrainMap.fitBounds(state.aoPolygon.getBounds(), { padding: [30, 30] });
  showToast('AO de prueba cargado en Chosica / Río Rímac.', 'success');
}

function clearAO() { state.vertices = []; clearRelief(); rebuildAO(false); showToast('AO limpiada.', 'info'); }

// =========================================================================
// 2. RELIEVE DEM (ACHURADO FINO + 3 CAPAS SEPARADAS PARA KMZ)
// =========================================================================
function lng2tile(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
function lat2tile(lat, z) { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z)); }
function tile2lng(x, z) { return x / Math.pow(2, z) * 360 - 180; }
function tile2lat(y, z) { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
function loadImageCORS(url) { return new Promise((res, rej) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => res(img); img.onerror = () => rej(new Error('Error cargando tesela')); img.src = url; }); }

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

  // 1. Estadísticas exactas sobre la grilla DEM nativa
  let minE = Infinity, maxE = -Infinity, sumS = 0, maxS = 0, cA = 0, cR = 0, cI = 0, total = 0;
  for (let y = 0; y < H; y++) {
    const lat = bounds.north - (y / H) * (bounds.north - bounds.south);
    for (let x = 0; x < W; x++) {
      const lng = bounds.west + (x / W) * (bounds.east - bounds.west);
      if (!pointInPolygon(lat, lng, state.vertices)) continue;
      const idx = y * W + x, e = elev[idx], s = slope[idx];
      if (e < minE) minE = e; if (e > maxE) maxE = e;
      sumS += s; if (s > maxS) maxS = s; total++;
      if (s >= th.imped) cI++; else if (s >= th.restr) cR++; else cA++;
    }
  }

  // 2. Renderizado en Alta Definición (hasta 1024px) con interpolación bilineal suave
  //    para eliminar bloques cuadrados en Google Earth y en la web
  const aspect = W / H;
  const outW = aspect >= 1 ? 1024 : Math.round(1024 * aspect);
  const outH = aspect >= 1 ? Math.round(1024 / aspect) : 1024;

  const cAll = document.createElement('canvas'); cAll.width = outW; cAll.height = outH;
  const cAdec = document.createElement('canvas'); cAdec.width = outW; cAdec.height = outH;
  const cRestr = document.createElement('canvas'); cRestr.width = outW; cRestr.height = outH;
  const cImped = document.createElement('canvas'); cImped.width = outW; cImped.height = outH;

  const ctxAll = cAll.getContext('2d'), outAll = ctxAll.createImageData(outW, outH), dAll = outAll.data;
  const ctxA = cAdec.getContext('2d'), outA = ctxA.createImageData(outW, outH), dA = outA.data;
  const ctxR = cRestr.getContext('2d'), outR = ctxR.createImageData(outW, outH), dR = outR.data;
  const ctxI = cImped.getContext('2d'), outI = ctxI.createImageData(outW, outH), dI = outI.data;

  // CRÍTICO: Pre-llenar el RGB de píxeles transparentes (alpha = 0) con el color de su propia capa.
  // Esto elimina al 100% los bordes/halos negros al abrir los 3 PNG en Google Earth Pro.
  const totalOut = outW * outH;
  for (let i = 0; i < totalOut; i++) {
    const p = i * 4;
    dA[p] = 16;  dA[p+1] = 185; dA[p+2] = 129; dA[p+3] = 0;
    dR[p] = 245; dR[p+1] = 158; dR[p+2] = 11;  dR[p+3] = 0;
    dI[p] = 239; dI[p+1] = 68;  dI[p+2] = 68;  dI[p+3] = 0;
  }

  for (let py = 0; py < outH; py++) {
    const fy = (py / (outH - 1)) * (H - 1);
    const y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), wy = fy - y0;
    const lat = bounds.north - (py / (outH - 1)) * (bounds.north - bounds.south);

    for (let px = 0; px < outW; px++) {
      const lng = bounds.west + (px / (outW - 1)) * (bounds.east - bounds.west);
      if (!pointInPolygon(lat, lng, state.vertices)) continue;

      const fx = (px / (outW - 1)) * (W - 1);
      const x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), wx = fx - x0;

      // Interpolación bilineal de la pendiente
      const s00 = slope[y0 * W + x0], s10 = slope[y0 * W + x1];
      const s01 = slope[y1 * W + x0], s11 = slope[y1 * W + x1];
      const s = (s00 * (1 - wx) + s10 * wx) * (1 - wy) + (s01 * (1 - wx) + s11 * wx) * wy;

      const cls = s >= th.imped ? 2 : (s >= th.restr ? 1 : 0);
      const p = (py * outW + px) * 4;

      // Achurado fino doctrinal en HD (líneas nítidas cada 7px)
      const fineHatch = ((px + py) % 7 === 0);
      const fineCross = ((px + py) % 7 === 0) || (((px - py) % 7 + 7) % 7 === 0);

      if (cls === 0) {
        const alpha = style === 'solid' ? 115 : 38;
        dA[p+3] = alpha;
        if (showA) { dAll[p] = 16; dAll[p+1] = 185; dAll[p+2] = 129; dAll[p+3] = alpha; }
      } else if (cls === 1) {
        const alpha = (style === 'solid' || fineHatch) ? (style === 'solid' ? 165 : 215) : 32;
        dR[p+3] = alpha;
        if (showR) { dAll[p] = 245; dAll[p+1] = 158; dAll[p+2] = 11; dAll[p+3] = alpha; }
      } else {
        const alpha = (style === 'solid' || fineCross) ? (style === 'solid' ? 190 : 230) : 42;
        dI[p+3] = alpha;
        if (showI) { dAll[p] = 239; dAll[p+1] = 68; dAll[p+2] = 68; dAll[p+3] = alpha; }
      }
    }
  }

  ctxAll.putImageData(outAll, 0, 0);
  ctxA.putImageData(outA, 0, 0);
  ctxR.putImageData(outR, 0, 0);
  ctxI.putImageData(outI, 0, 0);

  state.reliefDataUrl = cAll.toDataURL('image/png');
  state.reliefSplitUrls = {
    adecuado: cA > 0 ? cAdec.toDataURL('image/png') : null,
    restrictivo: cR > 0 ? cRestr.toDataURL('image/png') : null,
    impeditivo: cI > 0 ? cImped.toDataURL('image/png') : null
  };
  state.reliefSplitRaw = {
    width: outW,
    height: outH,
    adecuado: cA > 0 ? new Uint8Array(dA) : null,
    restrictivo: cR > 0 ? new Uint8Array(dR) : null,
    impeditivo: cI > 0 ? new Uint8Array(dI) : null
  };

  if (state.reliefOverlay) state.terrainMap.removeLayer(state.reliefOverlay);
  state.reliefOverlay = L.imageOverlay(state.reliefDataUrl, [[bounds.south, bounds.west], [bounds.north, bounds.east]], {
    opacity: Number(document.getElementById('rngOpacity').value) / 100
  }).addTo(state.terrainMap);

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
  state.reliefSplitUrls = { adecuado: null, restrictivo: null, impeditivo: null };
  state.reliefSplitRaw = { width: 0, height: 0, adecuado: null, restrictivo: null, impeditivo: null };
  document.getElementById('statsSection').classList.add('hidden');
  document.getElementById('liveInspector').classList.add('hidden');
  document.getElementById('badgeRelieve').textContent = 'Sin DEM';
}

// =========================================================================
// 3. VEGETACIÓN (OSM + SATELITAL POR VERDOR + MANUAL EDITABLE)
// =========================================================================
async function loadVegOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadVegOSM'); btn.textContent = 'Buscando vegetación...';
  try {
    const b = state.aoPolygon.getBounds();
    const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
    const q = `[out:json][timeout:16];(way["natural"~"^(wood|scrub|grassland|heath)$"](${bbox});way["landuse"~"^(forest|orchard|farmland|meadow|vineyard)$"](${bbox}););out body;>;out skel qt;`;
    const data = await fetchOverpass(q);
    const nodes = {}; (data.elements || []).forEach(el => { if (el.type === 'node') nodes[el.id] = { lat: el.lat, lng: el.lon }; });
    let added = 0;
    (data.elements || []).forEach(el => {
      if (el.type === 'way' && el.nodes) {
        const coords = el.nodes.map(id => nodes[id]).filter(Boolean);
        if (coords.length >= 3) {
          const nat = el.tags?.natural || '', lu = el.tags?.landuse || '';
          let vegType = 'Cultivos / Pastizal', cls = 'adecuado';
          if (nat === 'wood' || lu === 'forest') { vegType = 'Árboles / Bosque denso'; cls = 'impeditivo'; }
          else if (nat === 'scrub' || lu === 'orchard' || lu === 'vineyard') { vegType = 'Arbustos / Árboles espaciados'; cls = 'restrictivo'; }
          state.vegPolys.push({ id: 'veg_' + el.id, vegType, cls, name: el.tags?.name || vegType, coords });
          added++;
        }
      }
    });
    renderVegLayers();
    showToast(added ? `Se detectaron ${added} áreas de vegetación (OSM).` : 'OSM no tiene polígonos aquí. Prueba "Detectar por Satélite" o traza manual.', added ? 'success' : 'warn');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Detectar Vegetación (OSM)'; }
}

async function detectVegSatellite() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnDetectVegSat'); btn.textContent = 'Analizando satélite...';
  try {
    const b = state.aoPolygon.getBounds(), z = 13;
    const xMin = lng2tile(b.getWest(), z), xMax = lng2tile(b.getEast(), z);
    const yMin = lat2tile(b.getNorth(), z), yMax = lat2tile(b.getSouth(), z);
    if ((xMax - xMin + 1) * (yMax - yMin + 1) > 12) throw new Error('Reduce un poco el AO para escaneo satelital.');
    const W = (xMax - xMin + 1) * 256, H = (yMax - yMin + 1) * 256;
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    const jobs = [];
    for (let tx = xMin; tx <= xMax; tx++) {
      for (let ty = yMin; ty <= yMax; ty++) {
        const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
        jobs.push(loadImageCORS(url).then(img => ctx.drawImage(img, (tx - xMin) * 256, (ty - yMin) * 256)).catch(() => {}));
      }
    }
    await Promise.all(jobs);
    const data = ctx.getImageData(0, 0, W, H).data;
    const north = tile2lat(yMin, z), south = tile2lat(yMax + 1, z);
    const west = tile2lng(xMin, z), east = tile2lng(xMax + 1, z);
    const cell = 24;
    let added = 0;
    for (let y = 0; y < H; y += cell) {
      for (let x = 0; x < W; x += cell) {
        const latC = north - ((y + cell/2) / H) * (north - south);
        const lngC = west + ((x + cell/2) / W) * (east - west);
        if (!pointInPolygon(latC, lngC, state.vertices)) continue;
        let greenPx = 0, darkGreenPx = 0, tot = 0;
        for (let dy = 0; dy < cell && y + dy < H; dy += 4) {
          for (let dx = 0; dx < cell && x + dx < W; dx += 4) {
            const p = ((y + dy) * W + (x + dx)) * 4;
            const r = data[p], g = data[p+1], bl = data[p+2];
            const exg = 2 * g - r - bl;
            if (exg > 22 && g > r + 8 && g > bl + 8) {
              greenPx++;
              if (g < 105) darkGreenPx++;
            }
            tot++;
          }
        }
        if (tot > 0 && greenPx / tot > 0.45 && added < 35) {
          const dLat = (cell / H) * (north - south) * 0.5, dLng = (cell / W) * (east - west) * 0.5;
          const isDense = (darkGreenPx / greenPx) > 0.5;
          state.vegPolys.push({
            id: 'vegsat_' + Date.now() + '_' + added,
            vegType: isDense ? 'Bosque / Vegetación densa (Sat)' : 'Cultivos / Vegetación media (Sat)',
            cls: isDense ? 'impeditivo' : 'restrictivo',
            name: isDense ? 'Bosque Denso (Sat)' : 'Vegetación Media (Sat)',
            coords: [
              { lat: latC + dLat, lng: lngC - dLng }, { lat: latC + dLat, lng: lngC + dLng },
              { lat: latC - dLat, lng: lngC + dLng }, { lat: latC - dLat, lng: lngC - dLng }
            ]
          });
          added++;
        }
      }
    }
    renderVegLayers();
    showToast(added ? `Detección satelital: ${added} parches de vegetación identificados.` : 'No se detectó vegetación densa en las imágenes satelitales.', added ? 'success' : 'warn');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Detectar por Satélite'; }
}

function finishVegPoly() {
  if (state.vegDraft.length < 3) return showToast('Marca al menos 3 puntos.', 'warn');
  const vegType = document.getElementById('selVegKind').value;
  const cls = document.getElementById('selVegClass').value;
  state.vegPolys.push({ id: 'veg_' + Date.now(), vegType, cls, name: `${vegType} (${cls})`, coords: [...state.vegDraft] });
  state.vegDraft = []; if (state.vegDraftLayer) { state.terrainMap.removeLayer(state.vegDraftLayer); state.vegDraftLayer = null; }
  renderVegLayers(); setTerrainDrawMode('none'); showToast('Vegetación agregada.', 'success');
}

function renderVegLayers() {
  state.vegGroup.clearLayers();
  if (document.getElementById('chkShowVeg').checked) {
    state.vegPolys.forEach((v, idx) => {
      const col = v.cls === 'impeditivo' ? '#15803d' : (v.cls === 'restrictivo' ? '#84cc16' : '#34d399');
      const poly = L.polygon(v.coords.map(p => [p.lat, p.lng]), {
        color: col, weight: 2, fillColor: col, fillOpacity: v.cls === 'impeditivo' ? 0.45 : 0.25,
        dashArray: v.cls === 'restrictivo' ? '5,4' : ''
      }).bindTooltip(`${v.vegType} — ${v.cls.toUpperCase()} (Clic para editar)`).addTo(state.vegGroup);
      attachTerrainEraser(poly, () => { state.vegPolys.splice(idx, 1); renderVegLayers(); }, v.vegType);
      poly.on('click', () => {
        if (state.drawMode === 'erase') return;
        const next = v.cls === 'impeditivo' ? 'restrictivo' : (v.cls === 'restrictivo' ? 'adecuado' : 'impeditivo');
        state.vegPolys[idx].cls = next;
        renderVegLayers();
        showToast(`Vegetación cambiada a ${next.toUpperCase()}.`, 'info');
      });
    });
  }
  document.getElementById('badgeVeg').textContent = `${state.vegPolys.length} zonas`;
  renderVegList();
}

function clearVeg() { state.vegPolys = []; state.vegDraft = []; if (state.vegDraftLayer) { state.terrainMap.removeLayer(state.vegDraftLayer); state.vegDraftLayer = null; } renderVegLayers(); }

// =========================================================================
// 4. NATURALEZA DEL SUELO (SOILGRIDS / OSM + MANUAL ME 1-132)
// =========================================================================
async function detectSoilAuto() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadSoilAuto'); btn.textContent = 'Consultando SoilGrids...';
  try {
    const c = getAOCenter();
    const url = `https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${c.lng.toFixed(4)}&lat=${c.lat.toFixed(4)}&property=clay&property=sand&depth=0-5cm&value=mean`;
    let soilType = 'Arcilloso con arena';
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const layers = data.properties?.layers || [];
        const clay = layers.find(l => l.name === 'clay')?.depths?.[0]?.values?.mean || 250; // g/kg
        const sand = layers.find(l => l.name === 'sand')?.depths?.[0]?.values?.mean || 400;
        if (sand > 650) soilType = 'Arenoso (fino)';
        else if (clay > 400) soilType = state.ccmmData.rain7 > 15 ? 'Arcilloso húmedo' : 'Arcilloso compacto';
        else soilType = 'Arcilloso con arena';
      }
    } catch (_) { /* Respaldo si SoilGrids limita CORS */ }
    const info = SOIL_TYPES_ME1132[soilType];
    state.soilPolys.push({
      id: 'soil_' + Date.now(), soilType, res: info.res, cls: info.defaultCls,
      name: `Suelo dominante: ${soilType}`, coords: [...state.vertices]
    });
    renderSoilLayers();
    showToast(`Suelo estimado: ${soilType} (${info.res}) — ${info.defaultCls.toUpperCase()}.`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Estimar Suelo (SoilGrids)'; }
}

function finishSoilPoly() {
  if (state.soilDraft.length < 3) return showToast('Marca al menos 3 puntos.', 'warn');
  const soilType = document.getElementById('selSoilType').value;
  const cls = document.getElementById('selSoilClass').value;
  const res = SOIL_TYPES_ME1132[soilType]?.res || '--';
  state.soilPolys.push({ id: 'soil_' + Date.now(), soilType, res, cls, name: `${soilType} (${res})`, coords: [...state.soilDraft] });
  state.soilDraft = []; if (state.soilDraftLayer) { state.terrainMap.removeLayer(state.soilDraftLayer); state.soilDraftLayer = null; }
  renderSoilLayers(); setTerrainDrawMode('none'); showToast('Zona de suelo guardada.', 'success');
}

function renderSoilLayers() {
  state.soilGroup.clearLayers();
  if (document.getElementById('chkShowSoil').checked) {
    state.soilPolys.forEach((s, idx) => {
      const col = s.cls === 'impeditivo' ? '#b45309' : (s.cls === 'restrictivo' ? '#d97706' : '#a16207');
      const poly = L.polygon(s.coords.map(p => [p.lat, p.lng]), {
        color: col, weight: 2, dashArray: '4,4', fillColor: col, fillOpacity: 0.22
      }).bindTooltip(`${s.soilType} (${s.res}) — ${s.cls.toUpperCase()} (Clic der. borrar)`).addTo(state.soilGroup);
      attachTerrainEraser(poly, () => { state.soilPolys.splice(idx, 1); renderSoilLayers(); }, s.soilType);
    });
  }
  document.getElementById('badgeSoil').textContent = `${state.soilPolys.length} zonas`;
  renderSoilList();
}
function clearSoil() { state.soilPolys = []; state.soilDraft = []; if (state.soilDraftLayer) { state.terrainMap.removeLayer(state.soilDraftLayer); state.soilDraftLayer = null; } renderSoilLayers(); }

// =========================================================================
// 5. HIDROGRAFÍA (OSM + HEXÁGONOS [V | P] EDITABLES FIG. 4.5)
// =========================================================================
async function loadHydroOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadHydro'); btn.textContent = 'Descargando ríos...';
  try {
    const b = state.aoPolygon.getBounds();
    const q = `[out:json][timeout:16];(way["waterway"~"^(river|stream|canal)$"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()});way["natural"="water"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}););out body;>;out skel qt;`;
    const data = await fetchOverpass(q);
    const nodes = {}; (data.elements || []).forEach(el => { if (el.type === 'node') nodes[el.id] = { lat: el.lat, lng: el.lon }; });
    state.hydroData = state.hydroData.filter(h => h.manual);
    const qFlow = state.ccmmData.discharge || 25;
    (data.elements || []).forEach(el => {
      if (el.type === 'way' && el.nodes) {
        const coords = el.nodes.map(id => nodes[id]).filter(Boolean);
        if (coords.length >= 2) {
          const isLake = el.tags?.natural === 'water';
          const isRiver = el.tags?.waterway === 'river';
          // Estimación doctrinal basada en GloFAS + jerarquía del cauce
          const vel = isLake ? 0.1 : (isRiver ? Number(Math.min(4.5, 0.8 + qFlow / 30).toFixed(1)) : 0.7);
          const prof = isLake ? 3.0 : (isRiver ? Number(Math.min(3.5, 0.7 + qFlow / 40).toFixed(1)) : 0.5);
          const cls = (prof > 1.2 || vel > 1.5) ? 'impeditivo' : (prof > 0.6 ? 'restrictivo' : 'adecuado');
          state.hydroData.push({
            id: 'hyd_' + el.id, name: el.tags?.name || (isLake ? 'Laguna' : (isRiver ? 'Río Principal' : 'Quebrada/Canal')),
            kind: isLake ? 'lake' : 'river', manual: false, vel, prof, cls, coords
          });
        }
      }
    });
    renderHydroLayers(); showToast(`${state.hydroData.length} elementos hidrográficos con estimación [V | P].`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Cargar Ríos y Lagos (OSM)'; }
}

function finishHydroManual() {
  if (state.hydroDraft.length < 2) return showToast('Marca al menos 2 puntos.', 'warn');
  state.hydroData.push({ id: 'hyd_' + Date.now(), name: `Cauce Manual ${state.hydroData.length + 1}`, kind: 'river', manual: true, vel: 1.2, prof: 1.0, cls: 'restrictivo', coords: [...state.hydroDraft] });
  state.hydroDraft = []; if (state.hydroDraftLayer) { state.terrainMap.removeLayer(state.hydroDraftLayer); state.hydroDraftLayer = null; }
  renderHydroLayers(); setTerrainDrawMode('none'); showToast('Cauce manual guardado.', 'success');
}

function renderHydroLayers() {
  state.hydroGroup.clearLayers();
  if (document.getElementById('chkShowHydro').checked) {
    state.hydroData.forEach((h, idx) => {
      const col = h.cls === 'impeditivo' ? '#ef4444' : (h.cls === 'restrictivo' ? '#38bdf8' : '#22d3ee');
      const hLayer = h.kind === 'lake'
        ? L.polygon(h.coords.map(p => [p.lat, p.lng]), { color: col, weight: 2, fillColor: '#00e5ff', fillOpacity: 0.35 }).bindTooltip(`${h.name} | P:${h.prof}m (Clic der. borrar)`).addTo(state.hydroGroup)
        : L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: col, weight: 3.2 }).bindTooltip(`${h.name} | V:${h.vel}m/s P:${h.prof}m (Clic der. borrar)`).addTo(state.hydroGroup);
      attachTerrainEraser(hLayer, () => { state.hydroData.splice(idx, 1); renderHydroLayers(); }, h.name);
      // Mostrar hexágono doctrinal [V | P] en el punto medio (máx 12 para no saturar)
      if (idx < 12 && h.coords.length > 0) {
        const mid = h.coords[Math.floor(h.coords.length / 2)];
        const clsCss = h.cls === 'impeditivo' ? 'imped' : (h.cls === 'restrictivo' ? 'restr' : '');
        const hexIcon = L.divIcon({
          className: '',
          html: `<div class="hydro-hex-wrap" title="Clic para editar V y P"><span class="hydro-hex ${clsCss}">V${h.vel}</span><span class="hydro-hex ${clsCss}">P${h.prof}</span></div>`,
          iconSize: [74, 20], iconAnchor: [37, 10]
        });
        const m = L.marker([mid.lat, mid.lng], { icon: hexIcon }).addTo(state.hydroGroup);
        attachTerrainEraser(m, () => { state.hydroData.splice(idx, 1); renderHydroLayers(); }, h.name);
        m.on('click', () => {
          if (state.drawMode === 'erase') return;
          const nv = prompt(`Velocidad de corriente (m/s) para ${h.name}:`, h.vel);
          if (nv === null) return;
          const np = prompt(`Profundidad (m) para ${h.name}:`, h.prof);
          if (np === null) return;
          h.vel = Number(nv) || h.vel;
          h.prof = Number(np) || h.prof;
          h.cls = (h.prof > 1.2 || h.vel > 1.5) ? 'impeditivo' : (h.prof > 0.6 ? 'restrictivo' : 'adecuado');
          renderHydroLayers();
          showToast(`Actualizado: V=${h.vel} m/s, P=${h.prof} m (${h.cls.toUpperCase()}).`, 'success');
        });
      }
    });
  }
  document.getElementById('badgeHydro').textContent = `${state.hydroData.length} elem`;
  renderHydroList();
}
function clearHydro() { state.hydroData = []; state.hydroDraft = []; if (state.hydroDraftLayer) { state.terrainMap.removeLayer(state.hydroDraftLayer); state.hydroDraftLayer = null; } renderHydroLayers(); }

// =========================================================================
// 6. OBRAS DE ARTE (PUENTES, TÚNELES, CANALES, REPRESAS — ME 1-132)
// =========================================================================
async function loadObrasOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadObras'); btn.textContent = 'Buscando obras de arte...';
  try {
    const b = state.aoPolygon.getBounds();
    const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
    const q = `[out:json][timeout:16];(way["bridge"="yes"](${bbox});way["tunnel"="yes"](${bbox});way["waterway"~"^(dam|canal)$"](${bbox});node["waterway"="dam"](${bbox});way["railway"~"^(rail|light_rail)$"](${bbox}););out center;`;
    const data = await fetchOverpass(q);
    let added = 0;
    (data.elements || []).forEach(el => {
      const lat = el.lat || el.center?.lat, lng = el.lon || el.center?.lon;
      if (!lat || !lng || added >= 40) return;
      const t = el.tags || {};
      let kind = 'Puente';
      if (t.tunnel === 'yes') kind = 'Túnel';
      else if (t.waterway === 'dam') kind = 'Represa';
      else if (t.waterway === 'canal') kind = 'Canal';
      else if (t.railway) kind = 'Vía Férrea';
      state.obrasData.push({
        id: 'ob_' + el.id, kind, name: t.name || `${kind} #${state.obrasData.length + 1}`,
        cap: t.maxweight || 'Por verificar (tn)', ancho: t.width || '-- m', largo: '-- m',
        material: t.surface || 'Concreto/Acero', obs: 'Detectado en OSM (Clic para completar datos ME 1-132)', lat, lng
      });
      added++;
    });
    renderObrasLayers();
    showToast(added ? `Se detectaron ${added} Obras de Arte.` : 'No se encontraron obras en OSM. Puedes agregarlas manualmente.', added ? 'success' : 'warn');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Detectar Obras de Arte (OSM)'; }
}

function addObraManualAt(lat, lng) {
  const kind = document.getElementById('selObraKind').value;
  state.obrasData.push({
    id: 'ob_' + Date.now(), kind, name: `${kind} Manual ${state.obrasData.length + 1}`,
    cap: '30 tn', ancho: '6 m', largo: '25 m', material: 'Concreto', obs: 'Ingresado manualmente', lat, lng
  });
  renderObrasLayers();
  setTerrainDrawMode('none');
  showToast(`${kind} agregado. Haz clic en el marcador para editar su ficha técnica.`, 'success');
}

function renderObrasLayers() {
  state.obrasGroup.clearLayers();
  if (document.getElementById('chkShowObras').checked) {
    state.obrasData.forEach((ob, idx) => {
      const icon = L.divIcon({ className: '', html: `<div class="obra-pin">${ob.kind}: ${ob.name.slice(0, 14)}</div>`, iconSize: [110, 20], iconAnchor: [55, 10] });
      const m = L.marker([ob.lat, ob.lng], { icon }).addTo(state.obrasGroup);
      m.bindTooltip(`<b>${ob.kind} — ${ob.name}</b><br>Cap: ${ob.cap} | Ancho: ${ob.ancho} | Largo: ${ob.largo}<br>Material: ${ob.material}`);
      attachTerrainEraser(m, () => { state.obrasData.splice(idx, 1); renderObrasLayers(); }, `${ob.kind}: ${ob.name}`);
      m.on('click', () => { if (state.drawMode !== 'erase') openEditObra(idx); });
    });
  }
  document.getElementById('badgeObras').textContent = `${state.obrasData.length} obras`;
  renderObrasList();
}

function openEditObra(idx) {
  const ob = state.obrasData[idx]; if (!ob) return;
  document.getElementById('editObraIdx').value = idx;
  document.getElementById('editObraName').value = ob.name;
  document.getElementById('editObraCap').value = ob.cap;
  document.getElementById('editObraAncho').value = ob.ancho;
  document.getElementById('editObraLargo').value = ob.largo;
  document.getElementById('editObraMat').value = ob.material;
  document.getElementById('modalEditObra').classList.remove('hidden');
}

function clearObras() { state.obrasData = []; renderObrasLayers(); }

// =========================================================================
// 7. LOCALIDADES (SOMBRADO URBANO AUTOMÁTICO OSM + MANUAL)
// =========================================================================
async function loadLocOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadLoc'); btn.textContent = 'Buscando localidades...';
  try {
    const b = state.aoPolygon.getBounds();
    const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
    const q = `[out:json][timeout:16];(way["landuse"~"^(residential|commercial|industrial|retail)$"](${bbox}););out body;>;out skel qt;`;
    const data = await fetchOverpass(q);
    const nodes = {}; (data.elements || []).forEach(el => { if (el.type === 'node') nodes[el.id] = { lat: el.lat, lng: el.lon }; });
    let added = 0;
    (data.elements || []).forEach(el => {
      if (el.type === 'way' && el.nodes && added < 45) {
        const coords = el.nodes.map(id => nodes[id]).filter(Boolean);
        if (coords.length >= 3) {
          state.locPolys.push({ id: 'loc_' + el.id, name: el.tags?.name || 'Zona Urbana / Localidad', cls: 'impeditivo', manual: false, coords });
          added++;
        }
      }
    });
    renderLocLayers();
    showToast(added ? `Se sombrearon ${added} áreas urbanas (Impeditivo ME 1-132).` : 'No hay polígonos urbanos en OSM aquí. Puedes trazarlos manualmente.', added ? 'success' : 'warn');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Detectar Localidades (OSM)'; }
}

function finishLocPoly() {
  if (state.locDraft.length < 3) return showToast('Marca al menos 3 puntos.', 'warn');
  state.locPolys.push({ id: 'loc_' + Date.now(), name: `Localidad Manual ${state.locPolys.length + 1}`, cls: 'impeditivo', manual: true, coords: [...state.locDraft] });
  state.locDraft = []; if (state.locDraftLayer) { state.terrainMap.removeLayer(state.locDraftLayer); state.locDraftLayer = null; }
  renderLocLayers(); setTerrainDrawMode('none'); showToast('Localidad agregada.', 'success');
}

function renderLocLayers() {
  state.locGroup.clearLayers();
  if (document.getElementById('chkShowLoc').checked) {
    state.locPolys.forEach((l, idx) => {
      const poly = L.polygon(l.coords.map(p => [p.lat, p.lng]), {
        color: '#f43f5e', weight: 2, dashArray: '3,3', fillColor: '#e11d48', fillOpacity: 0.32
      }).bindTooltip(`${l.name} — IMPEDITIVO (Clic der. borrar)`).addTo(state.locGroup);
      attachTerrainEraser(poly, () => { state.locPolys.splice(idx, 1); renderLocLayers(); }, l.name);
    });
  }
  document.getElementById('badgeLoc').textContent = `${state.locPolys.length} zonas`;
  renderLocList();
}
function clearLoc() { state.locPolys = []; state.locDraft = []; if (state.locDraftLayer) { state.terrainMap.removeLayer(state.locDraftLayer); state.locDraftLayer = null; } renderLocLayers(); }

// =========================================================================
// 8. SISTEMA DE TRANSPORTES (AMPLIADO Y SEPARADO POR TIPO DE VÍA)
// =========================================================================
function classifyRoadType(tags) {
  const hw = tags?.highway || '';
  const surf = (tags?.surface || '').toLowerCase();
  if (['path', 'footway', 'bridleway', 'steps'].includes(hw)) return 'camino';
  if (['track', 'unclassified'].includes(hw) || ['dirt', 'earth', 'ground', 'mud', 'sand'].includes(surf)) return 'trocha';
  if (['gravel', 'compacted', 'fine_gravel', 'unpaved', 'cobblestone'].includes(surf) || hw === 'service') return 'semiasfaltada';
  if (['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'living_street'].includes(hw) || ['asphalt', 'paved', 'concrete'].includes(surf)) return 'asfaltada';
  return 'trocha';
}

async function loadRoadsOSM() {
  if (state.vertices.length < 3) return showToast('Traza el AO primero.', 'warn');
  const btn = document.getElementById('btnLoadRoads'); btn.textContent = 'Descargando red vial completa...';
  try {
    const b = state.aoPolygon.getBounds();
    // Consulta ampliada para incluir calles, caminos, trochas y senderos
    const q = `[out:json][timeout:18];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track|path|bridleway|footway)$"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}););out body;>;out skel qt;`;
    const data = await fetchOverpass(q);
    const nodes = {}; (data.elements || []).forEach(el => { if (el.type === 'node') nodes[el.id] = { lat: el.lat, lng: el.lon }; });
    state.roadsData = state.roadsData.filter(r => r.manual);
    (data.elements || []).forEach(el => {
      if (el.type === 'way' && el.nodes) {
        const coords = el.nodes.map(id => nodes[id]).filter(Boolean);
        if (coords.length >= 2) {
          const rType = classifyRoadType(el.tags);
          state.roadsData.push({ id: 'rd_' + el.id, name: el.tags?.name || `Vía (${rType})`, roadType: rType, manual: false, coords });
        }
      }
    });
    renderRoadsLayers();
    showToast(`Red vial cargada: ${state.roadsData.length} tramos clasificados.`, 'success');
  } catch (err) { showToast(err.message, 'error'); }
  finally { btn.textContent = 'Cargar Red Vial Completa (OSM)'; }
}

function finishRoadManual() {
  if (state.roadDraft.length < 2) return showToast('Marca al menos 2 puntos.', 'warn');
  const rType = document.getElementById('selRoadKind').value;
  state.roadsData.push({ id: 'rd_' + Date.now(), name: `Vía Manual (${rType})`, roadType: rType, manual: true, coords: [...state.roadDraft] });
  state.roadDraft = []; if (state.roadDraftLayer) { state.terrainMap.removeLayer(state.roadDraftLayer); state.roadDraftLayer = null; }
  renderRoadsLayers(); setTerrainDrawMode('none'); showToast('Vía manual guardada.', 'success');
}

function renderRoadsLayers() {
  state.roadsGroup.clearLayers();
  const showAll = document.getElementById('chkShowRoads').checked;
  const fAsf = document.getElementById('chkRoadAsf').checked;
  const fSemi = document.getElementById('chkRoadSemi').checked;
  const fTro = document.getElementById('chkRoadTrocha').checked;
  const fCam = document.getElementById('chkRoadCamino').checked;

  const styles = {
    asfaltada:     { color: '#f97316', weight: 3.5, opacity: 0.95 },
    semiasfaltada: { color: '#facc15', weight: 2.5, opacity: 0.9 },
    trocha:        { color: '#d97706', weight: 2.0, dashArray: '6,4', opacity: 0.85 },
    camino:        { color: '#fde68a', weight: 1.5, dashArray: '2,4', opacity: 0.8 }
  };

  if (showAll) {
    state.roadsData.forEach((r, idx) => {
      if (r.roadType === 'asfaltada' && !fAsf) return;
      if (r.roadType === 'semiasfaltada' && !fSemi) return;
      if (r.roadType === 'trocha' && !fTro) return;
      if (r.roadType === 'camino' && !fCam) return;
      const line = L.polyline(r.coords.map(p => [p.lat, p.lng]), styles[r.roadType] || styles.trocha)
        .bindTooltip(`${r.name} [${r.roadType.toUpperCase()}] (Clic der. borrar)`).addTo(state.roadsGroup);
      attachTerrainEraser(line, () => { state.roadsData.splice(idx, 1); renderRoadsLayers(); }, r.name);
    });
  }
  document.getElementById('badgeRoads').textContent = `${state.roadsData.length} tramos`;
  renderRoadsList();
}
function clearRoads() { state.roadsData = []; state.roadDraft = []; if (state.roadDraftLayer) { state.terrainMap.removeLayer(state.roadDraftLayer); state.roadDraftLayer = null; } renderRoadsLayers(); }

// =========================================================================
// 9. EFECTOS DE LAS CCMM SOBRE EL TERRENO (FIG. 4.7 ME 1-132)
// =========================================================================
function calcCcmmEffectsOnTerrain() {
  if (!state.dem) return showToast('Analiza primero el Relieve (DEM) para detectar zonas bajas inundables.', 'warn');
  const { width: W, height: H, bounds, elev, slope } = state.dem;
  const minE = state.reliefStats ? state.reliefStats.minE : 0;
  const rain7 = state.ccmmData.rain7 || 3.8;
  const step = Math.max(8, Math.floor(Math.min(W, H) / 14));
  let added = 0;

  for (let y = step; y < H - step; y += step) {
    const lat = bounds.north - (y / H) * (bounds.north - bounds.south);
    for (let x = step; x < W - step; x += step) {
      const lng = bounds.west + (x / W) * (bounds.east - bounds.west);
      if (!pointInPolygon(lat, lng, state.vertices)) continue;
      const e = elev[y * W + x], s = slope[y * W + x];
      // Zonas muy bajas y planas = propensas a inundación (Impeditivo) o enlodamiento (Restrictivo)
      if (s < 8 && (e - minE) < 45 && added < 10) {
        const isFlood = (e - minE) < 20 || rain7 > 15;
        const dLat = 0.0022, dLng = 0.0022;
        state.ccmmFxPolys.push({
          id: 'fx_' + Date.now() + '_' + added,
          kind: isFlood ? 'inundada' : 'afectada',
          name: isFlood ? 'Área Inundable / Crecida (Impeditivo)' : 'Área Enlodamiento por Lluvia (Restrictivo)',
          manual: false,
          coords: [
            { lat: lat + dLat, lng: lng - dLng }, { lat: lat + dLat, lng: lng + dLng },
            { lat: lat - dLat, lng: lng + dLng }, { lat: lat - dLat, lng: lng - dLng }
          ]
        });
        added++;
      }
    }
  }
  renderCcmmFxLayers();
  showToast(added ? `Se identificaron ${added} zonas afectadas por CCMM (DEM + lluvia ${rain7} mm).` : 'No se detectaron zonas bajas inundables en el DEM.', added ? 'success' : 'warn');
}

function finishCcmmFxPoly() {
  if (state.ccmmFxDraft.length < 3) return showToast('Marca al menos 3 puntos.', 'warn');
  const kind = document.getElementById('selCcmmFxKind').value;
  state.ccmmFxPolys.push({
    id: 'fx_' + Date.now(), kind,
    name: kind === 'inundada' ? 'Área Inundada Manual (Impeditivo)' : 'Área Afectada Manual (Restrictivo)',
    manual: true, coords: [...state.ccmmFxDraft]
  });
  state.ccmmFxDraft = []; if (state.ccmmFxDraftLayer) { state.terrainMap.removeLayer(state.ccmmFxDraftLayer); state.ccmmFxDraftLayer = null; }
  renderCcmmFxLayers(); setTerrainDrawMode('none'); showToast('Zona de efecto CCMM guardada.', 'success');
}

function renderCcmmFxLayers() {
  state.ccmmFxGroup.clearLayers();
  if (document.getElementById('chkShowCcmmFx').checked) {
    state.ccmmFxPolys.forEach((fx, idx) => {
      const isInund = fx.kind === 'inundada';
      const poly = L.polygon(fx.coords.map(p => [p.lat, p.lng]), {
        color: isInund ? '#ef4444' : '#3b82f6', weight: 2, dashArray: isInund ? '' : '5,4',
        fillColor: isInund ? '#dc2626' : '#2563eb', fillOpacity: 0.32
      }).bindTooltip(`${fx.name} (Clic der. borrar)`).addTo(state.ccmmFxGroup);
      attachTerrainEraser(poly, () => { state.ccmmFxPolys.splice(idx, 1); renderCcmmFxLayers(); }, fx.name);
    });
  }
  document.getElementById('badgeCcmmFx').textContent = `${state.ccmmFxPolys.length} zonas`;
  renderCcmmFxList();
}
function clearCcmmFx() { state.ccmmFxPolys = []; state.ccmmFxDraft = []; if (state.ccmmFxDraftLayer) { state.terrainMap.removeLayer(state.ccmmFxDraftLayer); state.ccmmFxDraftLayer = null; } renderCcmmFxLayers(); }


// =========================================================================
// LISTAS INTERACTIVAS DE CALCOS (UBICAR ◎, EDITAR ✎, ELIMINAR ✕)
// =========================================================================
function focusCoordsOnTerrain(coordsOrPt) {
  if (!state.terrainMap) return;
  if (Array.isArray(coordsOrPt) && coordsOrPt.length > 0) {
    const mid = coordsOrPt[Math.floor(coordsOrPt.length / 2)];
    state.terrainMap.setView([mid.lat, mid.lng], Math.max(state.terrainMap.getZoom(), 15));
  } else if (coordsOrPt && typeof coordsOrPt.lat === 'number') {
    state.terrainMap.setView([coordsOrPt.lat, coordsOrPt.lng], Math.max(state.terrainMap.getZoom(), 16));
  }
}

function renderVegList() {
  const el = document.getElementById('vegList');
  if (!el) return;
  if (!state.vegPolys.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin áreas de vegetación</div>'; return; }
  el.innerHTML = state.vegPolys.map((v, i) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-lime-300 font-semibold">${v.vegType}</span> <span class="text-[9.5px] text-slate-400">(${v.cls})</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusVeg(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="editVegItem(${i})" title="Editar" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteVegItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('');
}
window.focusVeg = (i) => { if (state.vegPolys[i]) focusCoordsOnTerrain(state.vegPolys[i].coords); };
window.editVegItem = (i) => {
  const v = state.vegPolys[i]; if (!v) return;
  const nt = prompt('Tipo de vegetación:', v.vegType);
  if (nt !== null && nt.trim()) v.vegType = nt.trim();
  const nc = prompt('Clasificación (impeditivo / restrictivo / adecuado):', v.cls);
  if (nc && ['impeditivo', 'restrictivo', 'adecuado'].includes(nc.trim().toLowerCase())) v.cls = nc.trim().toLowerCase();
  renderVegLayers();
};
window.deleteVegItem = (i) => { state.vegPolys.splice(i, 1); renderVegLayers(); };

function renderSoilList() {
  const el = document.getElementById('soilList');
  if (!el) return;
  if (!state.soilPolys.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin zonas de suelo</div>'; return; }
  el.innerHTML = state.soilPolys.map((s, i) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-amber-300 font-semibold">${s.soilType}</span> <span class="text-[9.5px] text-slate-400">(${s.res} · ${s.cls})</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusSoil(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="editSoilItem(${i})" title="Editar" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteSoilItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('');
}
window.focusSoil = (i) => { if (state.soilPolys[i]) focusCoordsOnTerrain(state.soilPolys[i].coords); };
window.editSoilItem = (i) => {
  const s = state.soilPolys[i]; if (!s) return;
  const nt = prompt('Tipo de suelo (ME 1-132):', s.soilType);
  if (nt !== null && nt.trim()) s.soilType = nt.trim();
  const nc = prompt('Clasificación (impeditivo / restrictivo / adecuado):', s.cls);
  if (nc && ['impeditivo', 'restrictivo', 'adecuado'].includes(nc.trim().toLowerCase())) s.cls = nc.trim().toLowerCase();
  renderSoilLayers();
};
window.deleteSoilItem = (i) => { state.soilPolys.splice(i, 1); renderSoilLayers(); };

function renderHydroList() {
  const el = document.getElementById('hydroList');
  if (!el) return;
  if (!state.hydroData.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin ríos ni lagos</div>'; return; }
  el.innerHTML = state.hydroData.slice(0, 60).map((h, i) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-cyan-300 font-semibold">${h.name}</span> <span class="text-[9.5px] text-slate-400">V:${h.vel} P:${h.prof} (${h.cls})</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusHydro(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="editHydroItem(${i})" title="Editar V/P" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteHydroItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('');
}
window.focusHydro = (i) => { if (state.hydroData[i]) focusCoordsOnTerrain(state.hydroData[i].coords); };
window.editHydroItem = (i) => {
  const h = state.hydroData[i]; if (!h) return;
  const nn = prompt('Nombre del cauce/cuerpo de agua:', h.name);
  if (nn !== null && nn.trim()) h.name = nn.trim();
  const nv = prompt('Velocidad de corriente (m/s):', h.vel);
  if (nv !== null && !isNaN(Number(nv))) h.vel = Number(nv);
  const np = prompt('Profundidad (m):', h.prof);
  if (np !== null && !isNaN(Number(np))) h.prof = Number(np);
  h.cls = (h.prof > 1.2 || h.vel > 1.5) ? 'impeditivo' : (h.prof > 0.6 ? 'restrictivo' : 'adecuado');
  renderHydroLayers();
};
window.deleteHydroItem = (i) => { state.hydroData.splice(i, 1); renderHydroLayers(); };

function renderObrasList() {
  const el = document.getElementById('obrasList');
  if (!el) return;
  if (!state.obrasData.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin obras de arte</div>'; return; }
  el.innerHTML = state.obrasData.map((ob, i) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-purple-300 font-semibold">${ob.kind}:</span> ${ob.name} <span class="text-[9.5px] text-slate-400">(${ob.cap})</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusObra(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="openEditObra(${i})" title="Editar Ficha" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteObraItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('');
}
window.focusObra = (i) => { if (state.obrasData[i]) focusCoordsOnTerrain(state.obrasData[i]); };
window.deleteObraItem = (i) => { state.obrasData.splice(i, 1); renderObrasLayers(); };

function renderLocList() {
  const el = document.getElementById('locList');
  if (!el) return;
  if (!state.locPolys.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin localidades</div>'; return; }
  el.innerHTML = state.locPolys.map((l, i) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-rose-300 font-semibold">${l.name}</span> <span class="text-[9.5px] text-slate-400">(Impeditivo)</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusLoc(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="editLocItem(${i})" title="Editar" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteLocItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('');
}
window.focusLoc = (i) => { if (state.locPolys[i]) focusCoordsOnTerrain(state.locPolys[i].coords); };
window.editLocItem = (i) => {
  const l = state.locPolys[i]; if (!l) return;
  const nn = prompt('Nombre de la localidad:', l.name);
  if (nn !== null && nn.trim()) { l.name = nn.trim(); renderLocLayers(); }
};
window.deleteLocItem = (i) => { state.locPolys.splice(i, 1); renderLocLayers(); };

function renderRoadsList() {
  const el = document.getElementById('roadsList');
  if (!el) return;
  const q = (document.getElementById('inSearchRoads')?.value || '').trim().toLowerCase();
  const filtered = state.roadsData.map((r, idx) => ({ r, idx })).filter(({ r }) =>
    !q || r.name.toLowerCase().includes(q) || r.roadType.toLowerCase().includes(q)
  );
  if (!filtered.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin vías que coincidan</div>'; return; }
  el.innerHTML = filtered.slice(0, 60).map(({ r, idx }) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-amber-300 font-semibold">${r.name}</span> <span class="text-[9.5px] text-slate-400">[${r.roadType}]</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusRoad(${idx})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="editRoadItem(${idx})" title="Editar" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteRoadItem(${idx})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('') + (filtered.length > 60 ? `<div class="text-center text-[9.5px] text-slate-500">Mostrando 60 de ${filtered.length} vías (usa el buscador)</div>` : '');
}
window.focusRoad = (i) => { if (state.roadsData[i]) focusCoordsOnTerrain(state.roadsData[i].coords); };
window.editRoadItem = (i) => {
  const r = state.roadsData[i]; if (!r) return;
  const nn = prompt('Nombre de la vía:', r.name);
  if (nn !== null && nn.trim()) r.name = nn.trim();
  const nt = prompt('Tipo de vía (asfaltada / semiasfaltada / trocha / camino):', r.roadType);
  if (nt && ['asfaltada', 'semiasfaltada', 'trocha', 'camino'].includes(nt.trim().toLowerCase())) r.roadType = nt.trim().toLowerCase();
  renderRoadsLayers();
};
window.deleteRoadItem = (i) => { state.roadsData.splice(i, 1); renderRoadsLayers(); };

function renderCcmmFxList() {
  const el = document.getElementById('ccmmFxList');
  if (!el) return;
  if (!state.ccmmFxPolys.length) { el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin zonas afectadas</div>'; return; }
  el.innerHTML = state.ccmmFxPolys.map((fx, i) => `
    <div class="flex items-center justify-between gap-1 bg-obsidian-900 px-2 py-1 rounded">
      <div class="truncate"><span class="text-sky-300 font-semibold">${fx.name}</span></div>
      <div class="flex gap-1.5 shrink-0">
        <button type="button" onclick="focusCcmmFx(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
        <button type="button" onclick="editCcmmFxItem(${i})" title="Editar" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
        <button type="button" onclick="deleteCcmmFxItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
      </div>
    </div>`).join('');
}
window.focusCcmmFx = (i) => { if (state.ccmmFxPolys[i]) focusCoordsOnTerrain(state.ccmmFxPolys[i].coords); };
window.editCcmmFxItem = (i) => {
  const fx = state.ccmmFxPolys[i]; if (!fx) return;
  const nn = prompt('Descripción de la zona:', fx.name);
  if (nn !== null && nn.trim()) fx.name = nn.trim();
  const nk = prompt('Tipo (inundada / afectada):', fx.kind);
  if (nk && ['inundada', 'afectada'].includes(nk.trim().toLowerCase())) fx.kind = nk.trim().toLowerCase();
  renderCcmmFxLayers();
};
window.deleteCcmmFxItem = (i) => { state.ccmmFxPolys.splice(i, 1); renderCcmmFxLayers(); };

// =========================================================================
// V14: CALCO DE OBSTÁCULOS COMBINADOS (COC) EN 1 CLIC (FUSIÓN IMPEDITIVO)
// =========================================================================
function toggleCombinedCOC() {
  state.cocOverlayActive = !state.cocOverlayActive;
  const btn = document.getElementById('btnToggleCOC');
  if (btn) {
    btn.classList.toggle('tool-active', state.cocOverlayActive);
    btn.textContent = state.cocOverlayActive ? '◈ COC Activo (Ocultar)' : '◈ Calco COC';
  }
  if (!state.cocGroup) return;
  state.cocGroup.clearLayers();
  if (!state.cocOverlayActive) {
    showToast('Calco COC ocultado.', 'info');
    return;
  }

  let count = 0;
  // 1. Relieve Impeditivo (DEM)
  if (state.dem && state.reliefSplitUrls.impeditivo) {
    const b = state.dem.bounds;
    L.imageOverlay(state.reliefSplitUrls.impeditivo, [[b.south, b.west], [b.north, b.east]], { opacity: 0.82, interactive: false }).addTo(state.cocGroup);
    count++;
  }
  const cocPolyStyle = { color: '#dc2626', weight: 2, fillColor: '#ef4444', fillOpacity: 0.45, dashArray: '4,3' };
  // 2. Vegetación Impeditiva
  state.vegPolys.filter(v => v.cls === 'impeditivo').forEach(v => {
    L.polygon(v.coords.map(p => [p.lat, p.lng]), cocPolyStyle).bindTooltip(`COC Impeditivo (Veg): ${v.vegType}`).addTo(state.cocGroup);
    count++;
  });
  // 3. Suelo Impeditivo
  state.soilPolys.filter(s => s.cls === 'impeditivo').forEach(s => {
    L.polygon(s.coords.map(p => [p.lat, p.lng]), cocPolyStyle).bindTooltip(`COC Impeditivo (Suelo): ${s.soilType}`).addTo(state.cocGroup);
    count++;
  });
  // 4. Hidrografía Impeditiva
  state.hydroData.filter(h => h.cls === 'impeditivo').forEach(h => {
    if (h.kind === 'lake') L.polygon(h.coords.map(p => [p.lat, p.lng]), cocPolyStyle).bindTooltip(`COC Impeditivo (Hidro): ${h.name}`).addTo(state.cocGroup);
    else L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: '#ef4444', weight: 4.5, opacity: 0.9 }).bindTooltip(`COC Impeditivo (Río): ${h.name}`).addTo(state.cocGroup);
    count++;
  });
  // 5. Localidades (todas son Impeditivo ME 1-132)
  state.locPolys.forEach(l => {
    L.polygon(l.coords.map(p => [p.lat, p.lng]), cocPolyStyle).bindTooltip(`COC Impeditivo (Localidad): ${l.name}`).addTo(state.cocGroup);
    count++;
  });
  // 6. Zonas Inundadas por CCMM
  state.ccmmFxPolys.filter(fx => fx.kind === 'inundada').forEach(fx => {
    L.polygon(fx.coords.map(p => [p.lat, p.lng]), cocPolyStyle).bindTooltip(`COC Impeditivo (CCMM): ${fx.name}`).addTo(state.cocGroup);
    count++;
  });

  if (count === 0) {
    showToast('No hay obstáculos impeditivos cargados aún (analiza el Relieve DEM o detecta Localidades/Ríos).', 'warn');
  } else {
    showToast(`Calco COC generado: ${count} capas/elementos impeditivos fusionados.`, 'success');
  }
}

// =========================================================================
// V15: PERFIL DE ELEVACIÓN DINÁMICO (DOCK INFERIOR + LOS + CRESTA MILITAR)
// =========================================================================
function startElevationProfile() {
  if (!state.dem) return showToast('Primero ejecuta "Analizar Relieve (DEM)" en 1. Terreno.', 'warn');
  state.profileStartPt = null;
  setTerrainDrawMode('profile_a');
}

function handleProfileClick(lat, lng) {
  if (state.drawMode === 'profile_a') {
    state.profileStartPt = { lat, lng };
    state.drawMode = 'profile_b';
    document.getElementById('terrainBanner').textContent = 'PERFIL DEM / LOS: Clic en el punto final (B) para generar el corte';
    clearProfileMapLayers();
    state.profileMapRef = state.terrainMap;
    state.profileLayer = L.circleMarker([lat, lng], { radius: 6, color: '#38bdf8', fillColor: '#0ea5e9', fillOpacity: 1 }).addTo(state.terrainMap);
  } else if (state.drawMode === 'profile_b' && state.profileStartPt) {
    const a = state.profileStartPt, b = { lat, lng };
    setTerrainDrawMode('none');
    renderDynamicProfileDock([a, b], '⛰ PERFIL DEM · LOS (A → B)', state.terrainMap);
  }
}

function clearProfileMapLayers() {
  const m = state.profileMapRef || state.terrainMap;
  if (state.profileLayer && m) { try { m.removeLayer(state.profileLayer); } catch (_) {} }
  if (state.profileHoverMarker && m) { try { m.removeLayer(state.profileHoverMarker); } catch (_) {} }
  state.profileLayer = null;
  state.profileHoverMarker = null;
}

function samplePathPoints(pathCoords, numSamples = 72) {
  const segLens = [];
  let totalDistM = 0;
  for (let i = 0; i < pathCoords.length - 1; i++) {
    const d = haversineM(pathCoords[i].lat, pathCoords[i].lng, pathCoords[i + 1].lat, pathCoords[i + 1].lng);
    segLens.push(d);
    totalDistM += d;
  }
  if (totalDistM < 15) return { totalDistM: 0, pts: [] };

  const pts = [];
  for (let i = 0; i <= numSamples; i++) {
    const targetD = (totalDistM * i) / numSamples;
    let acc = 0, segIdx = 0;
    while (segIdx < segLens.length - 1 && acc + segLens[segIdx] < targetD) {
      acc += segLens[segIdx];
      segIdx++;
    }
    const segLen = segLens[segIdx] || 1;
    const f = Math.min(1, Math.max(0, (targetD - acc) / segLen));
    const p0 = pathCoords[segIdx], p1 = pathCoords[segIdx + 1];
    const lat = p0.lat + (p1.lat - p0.lat) * f;
    const lng = p0.lng + (p1.lng - p0.lng) * f;
    const s = sampleDEMAt(lat, lng);
    pts.push({ d: targetD, lat, lng, elev: s ? s.elev : 0, slope: s ? s.slope : 0 });
  }
  return { totalDistM, pts };
}

function renderDynamicProfileDock(pathCoords, title = '⛰ PERFIL DEM · LOS', targetMap = null) {
  if (!state.dem) return showToast('Ejecuta "Analizar Relieve (DEM)" en 1. Terreno primero.', 'warn');
  const map = targetMap || state.terrainMap;
  clearProfileMapLayers();
  state.profileMapRef = map;

  const { totalDistM, pts } = samplePathPoints(pathCoords, 72);
  if (!pts.length) return showToast('La ruta es demasiado corta para generar un perfil.', 'warn');

  const obsH = Math.max(1, Number(document.getElementById('inProfileObsH')?.value) || 2);
  const tgtH = 2;
  const h0 = pts[0].elev + obsH;
  const hEnd = pts[pts.length - 1].elev + tgtH;

  // Evaluar visibilidad LOS punto a punto desde A (y detectar punto de bloqueo)
  let maxAngle = -Infinity;
  let losBlocked = false;
  let firstBlockIdx = -1;
  let minE = Infinity, maxE = -Infinity, maxSlope = 0, topIdx = 0;

  pts.forEach((p, idx) => {
    if (p.elev < minE) minE = p.elev;
    if (p.elev > maxE) { maxE = p.elev; topIdx = idx; }
    if (p.slope > maxSlope) maxSlope = p.slope;

    if (idx === 0) {
      p.visible = true;
      p.losLineElev = h0;
    } else {
      const losElev = h0 + (hEnd - h0) * (p.d / totalDistM);
      p.losLineElev = losElev;
      const ang = (p.elev - h0) / (p.d || 1);
      if (ang >= maxAngle - 1e-6) {
        p.visible = true;
        maxAngle = ang;
      } else {
        p.visible = false;
      }
      if (idx < pts.length - 1 && p.elev > losElev + 1.5) {
        losBlocked = true;
        if (firstBlockIdx === -1) firstBlockIdx = idx;
      }
    }
  });

  // Cresta Topográfica (CT = punto más alto) y Cresta Militar (CM = punto en la ladera hacia B antes de perder vista al pie)
  let milIdx = topIdx;
  if (topIdx > 2 && topIdx < pts.length - 3) {
    // Buscar en el tramo hacia B (o hacia A si la cima está al final) el punto donde la pendiente empieza a caer fuerte
    let bestDrop = -Infinity;
    for (let i = topIdx + 1; i < Math.min(pts.length - 1, topIdx + 14); i++) {
      const drop = pts[i].elev - pts[i + 1].elev;
      if (drop > bestDrop && pts[i].elev > minE + (maxE - minE) * 0.45) {
        bestDrop = drop;
        milIdx = i;
      }
    }
  }

  // Dibujar segmentos verde (visible) y rojo (bloqueado/espacio muerto) en el mapa
  const grp = L.layerGroup();
  for (let i = 0; i < pts.length - 1; i++) {
    const segVis = pts[i + 1].visible;
    L.polyline([[pts[i].lat, pts[i].lng], [pts[i + 1].lat, pts[i + 1].lng]], {
      color: segVis ? '#10b981' : '#ef4444', weight: 4, opacity: 0.92
    }).addTo(grp);
  }
  L.circleMarker([pts[0].lat, pts[0].lng], { radius: 6, color: '#fff', fillColor: '#10b981', fillOpacity: 1 }).bindTooltip(`A (Inicio · ${Math.round(pts[0].elev)}m)`).addTo(grp);
  L.circleMarker([pts[pts.length - 1].lat, pts[pts.length - 1].lng], { radius: 6, color: '#fff', fillColor: '#f43f5e', fillOpacity: 1 }).bindTooltip(`B (Fin · ${Math.round(pts[pts.length - 1].elev)}m)`).addTo(grp);
  state.profileLayer = grp.addTo(map);

  state.profileData = { pathCoords, title, totalDistM, pts, topIdx, milIdx, losBlocked, firstBlockIdx };

  // Actualizar cabecera del dock
  const deltaH = Math.abs(pts[pts.length - 1].elev - pts[0].elev);
  const avgSlope = (deltaH / totalDistM) * 100;
  document.getElementById('profileTitle').textContent = title;
  document.getElementById('profileMeta').textContent =
    `Dist: ${(totalDistM / 1000).toFixed(2)} km · A: ${Math.round(pts[0].elev)}m → B: ${Math.round(pts[pts.length - 1].elev)}m · ΔH: ${Math.round(deltaH)}m · Pend. Máx: ${maxSlope.toFixed(1)}%`;

  const losBadge = document.getElementById('profileLosBadge');
  if (losBadge) {
    losBadge.textContent = losBlocked ? 'LOS BLOQUEADO' : 'LOS DESPEJADO';
    losBadge.className = losBlocked
      ? 'text-[10px] font-mono-tac px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/50 font-bold'
      : 'text-[10px] font-mono-tac px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 font-bold';
  }

  // Construir SVG interactivo compacto
  const W = 720, H = 148, padL = 42, padR = 16, padT = 16, padB = 22;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const eSpan = Math.max(20, maxE - minE);
  const eBase = minE - eSpan * 0.1;
  const eTop = Math.max(maxE, h0, hEnd) + eSpan * 0.12;

  const toX = (d) => padL + (d / totalDistM) * plotW;
  const toY = (e) => padT + plotH - ((e - eBase) / (eTop - eBase)) * plotH;

  let gridSvg = '';
  for (let g = 0; g <= 3; g++) {
    const gy = padT + (plotH * g) / 3;
    const ge = Math.round(eTop - ((eTop - eBase) * g) / 3);
    gridSvg += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="#334155" stroke-opacity="0.45" stroke-width="1"/>`;
    gridSvg += `<text x="${padL - 5}" y="${gy + 3}" fill="#94a3b8" font-size="9" font-family="JetBrains Mono, monospace" text-anchor="end">${ge}m</text>`;
  }
  for (let g = 0; g <= 4; g++) {
    const gx = padL + (plotW * g) / 4;
    const gd = ((totalDistM * g) / 4000).toFixed(2);
    gridSvg += `<text x="${gx}" y="${H - 5}" fill="#94a3b8" font-size="9" font-family="JetBrains Mono, monospace" text-anchor="middle">${gd}km</text>`;
  }

  // Polígonos por segmento (verde = visible, rojo = espacio muerto)
  let segPolys = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1];
    const x1 = toX(p1.d).toFixed(1), y1 = toY(p1.elev).toFixed(1);
    const x2 = toX(p2.d).toFixed(1), y2 = toY(p2.elev).toFixed(1);
    const yb = (padT + plotH).toFixed(1);
    const fill = p2.visible ? 'rgba(16,185,129,0.28)' : 'rgba(239,68,68,0.32)';
    const stroke = p2.visible ? '#10b981' : '#ef4444';
    segPolys += `<polygon points="${x1},${yb} ${x1},${y1} ${x2},${y2} ${x2},${yb}" fill="${fill}"/>`;
    segPolys += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="2.2"/>`;
  }

  // Línea recta LOS A -> B
  const losColor = losBlocked ? '#f43f5e' : '#34d399';
  const losSvg = `<line x1="${toX(0).toFixed(1)}" y1="${toY(h0).toFixed(1)}" x2="${toX(totalDistM).toFixed(1)}" y2="${toY(hEnd).toFixed(1)}" stroke="${losColor}" stroke-width="1.6" stroke-dasharray="5,3"/>`;

  // Marcadores Cresta Topográfica (CT) y Cresta Militar (CM)
  const pTop = pts[topIdx], pMil = pts[milIdx];
  const ctSvg = `<circle cx="${toX(pTop.d).toFixed(1)}" cy="${toY(pTop.elev).toFixed(1)}" r="3.5" fill="#fbbf24" stroke="#000" stroke-width="1"/>
                 <text x="${toX(pTop.d).toFixed(1)}" y="${Math.max(10, toY(pTop.elev) - 6).toFixed(1)}" fill="#fbbf24" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">▲ CT</text>`;
  const cmSvg = (milIdx !== topIdx)
    ? `<circle cx="${toX(pMil.d).toFixed(1)}" cy="${toY(pMil.elev).toFixed(1)}" r="3.5" fill="#38bdf8" stroke="#000" stroke-width="1"/>
       <text x="${toX(pMil.d).toFixed(1)}" y="${Math.max(10, toY(pMil.elev) - 6).toFixed(1)}" fill="#38bdf8" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">◆ CM</text>`
    : '';

  const isLight = document.body.classList.contains('light-mode');
  const bgSvg = isLight ? '#f8fafc' : '#05080f';

  document.getElementById('profileSvgBox').innerHTML = `
    <svg id="profileInteractiveSvg" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="background:${bgSvg};border-radius:8px;width:100%;height:auto;cursor:crosshair;">
      ${gridSvg}
      ${segPolys}
      ${losSvg}
      ${ctSvg}
      ${cmSvg}
      <line id="profileCrosshair" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="#facc15" stroke-width="1.2" stroke-dasharray="3,2" style="display:none;"/>
      <circle id="profileDot" cx="0" cy="0" r="4" fill="#facc15" stroke="#000" stroke-width="1.2" style="display:none;"/>
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="transparent"
        onmousemove="onProfileSvgHover(evt, ${padL}, ${plotW}, ${padT}, ${plotH}, ${eBase}, ${eTop})"
        onmouseleave="onProfileSvgLeave()"/>
    </svg>`;

  document.getElementById('profileDock').classList.remove('hidden');
}

window.onProfileSvgHover = function(evt, padL, plotW, padT, plotH, eBase, eTop) {
  const pd = state.profileData;
  if (!pd || !pd.pts.length) return;
  const svg = document.getElementById('profileInteractiveSvg');
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  const relX = ((evt.clientX - rect.left) / rect.width) * 720;
  const frac = Math.min(1, Math.max(0, (relX - padL) / plotW));
  const idx = Math.min(pd.pts.length - 1, Math.max(0, Math.round(frac * (pd.pts.length - 1))));
  const p = pd.pts[idx];

  const cx = padL + (p.d / pd.totalDistM) * plotW;
  const cy = padT + plotH - ((p.elev - eBase) / (eTop - eBase)) * plotH;
  const ch = document.getElementById('profileCrosshair');
  const dot = document.getElementById('profileDot');
  if (ch) { ch.setAttribute('x1', cx); ch.setAttribute('x2', cx); ch.style.display = 'block'; }
  if (dot) { dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.style.display = 'block'; }

  // Mover marcador en tiempo real en el mapa
  const map = state.profileMapRef || state.terrainMap;
  if (map) {
    if (!state.profileHoverMarker) {
      state.profileHoverMarker = L.circleMarker([p.lat, p.lng], { radius: 7, color: '#000', weight: 2, fillColor: '#facc15', fillOpacity: 1 }).addTo(map);
    } else {
      state.profileHoverMarker.setLatLng([p.lat, p.lng]);
    }
  }

  const th = FORCE_THRESHOLDS[state.force];
  const cls = p.slope >= th.imped ? 'IMPEDITIVO' : (p.slope >= th.restr ? 'RESTRICTIVO' : 'ADECUADO');
  const visTxt = p.visible ? 'Visible' : 'Espacio Muerto';
  const ro = document.getElementById('profileHoverReadout');
  if (ro) {
    ro.firstElementChild.textContent = `Dist: ${(p.d / 1000).toFixed(2)} km · Cota: ${Math.round(p.elev)} m · Pend: ${p.slope.toFixed(1)}% (${cls}) · ${visTxt}`;
  }
};

window.onProfileSvgLeave = function() {
  const ch = document.getElementById('profileCrosshair');
  const dot = document.getElementById('profileDot');
  if (ch) ch.style.display = 'none';
  if (dot) dot.style.display = 'none';
  const map = state.profileMapRef || state.terrainMap;
  if (state.profileHoverMarker && map) { try { map.removeLayer(state.profileHoverMarker); } catch (_) {} state.profileHoverMarker = null; }
};

function clearElevationProfile() {
  clearProfileMapLayers();
  state.profileStartPt = null;
  state.profileData = null;
  document.getElementById('profileDock').classList.add('hidden');
}
