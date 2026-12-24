// ============================================================================
// TERRENO.JS - Mapa Terreno, AO (UTM/LatLon), Motor DEM, Vegetación, Vías e Hidrografía
// ============================================================================

window.mapTerreno = null;
let aoLayerGroup = null;
let aoPolygonLayer = null;
let reliefOverlay = null;
let vegLayerGroup = null;
let roadsLayerGroup = null;
let hydroLayerGroup = null;

let terrenoDrawMode = null; // null | 'ao' | 'veg' | 'hydro'
let tempDrawPoints = [];
let tempDrawLayer = null;

function initTerrenoMap() {
  if (window.mapTerreno) return;
  const bases = createBaseLayers();
  window.mapTerreno = L.map('map-terreno', {
    center: [-11.938, -76.695],
    zoom: 13,
    layers: [bases.defaultLayer]
  });

  L.control.layers(bases.baseMaps, bases.overlays, { position: 'topright' }).addTo(window.mapTerreno);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(window.mapTerreno);

  aoLayerGroup = L.layerGroup().addTo(window.mapTerreno);
  vegLayerGroup = L.layerGroup().addTo(window.mapTerreno);
  roadsLayerGroup = L.layerGroup().addTo(window.mapTerreno);
  hydroLayerGroup = L.layerGroup().addTo(window.mapTerreno);
  tempDrawLayer = L.layerGroup().addTo(window.mapTerreno);

  window.mapTerreno.on('mousemove', (e) => {
    const utm = latLngToUTM(e.latlng.lat, e.latlng.lng);
    const hud = document.getElementById('hud-coords-terreno');
    if (hud) hud.textContent = `UTM: ${utm.text} | WGS84: ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
    updateInspectorHUD(e.latlng.lat, e.latlng.lng);
  });

  window.mapTerreno.on('click', (e) => {
    if (terrenoDrawMode === 'ao') {
      addAoPoint(e.latlng.lat, e.latlng.lng);
    } else if (terrenoDrawMode === 'veg' || terrenoDrawMode === 'hydro') {
      tempDrawPoints.push([e.latlng.lat, e.latlng.lng]);
      renderTempDraw();
    }
  });
}

function updateInspectorHUD(lat, lng) {
  const sample = sampleDemAt(lat, lng);
  const elElev = document.getElementById('insp-elev');
  const elSlope = document.getElementById('insp-slope');
  const elPie = document.getElementById('insp-pie');
  const elRuedas = document.getElementById('insp-ruedas');
  const elOrugas = document.getElementById('insp-orugas');
  if (!sample) {
    if (elElev) elElev.textContent = '-- msnm';
    if (elSlope) elSlope.textContent = '-- % (--°)';
    return;
  }
  elElev.textContent = `${Math.round(sample.elev)} msnm`;
  elSlope.textContent = `${sample.slopePct.toFixed(1)}% (${sample.slopeDeg.toFixed(1)}°)`;
  const fmt = (c) => c === 'adecuado' ? 'ADEC' : (c === 'restrictivo' ? 'REST' : 'IMPED');
  elPie.textContent = fmt(classifySlopeME1132(sample.slopePct, 'pie'));
  elRuedas.textContent = fmt(classifySlopeME1132(sample.slopePct, 'ruedas'));
  elOrugas.textContent = fmt(classifySlopeME1132(sample.slopePct, 'orugas'));
}

// --- MODO TRAZADO AO ---
function toggleDrawAoMode() {
  if (terrenoDrawMode === 'ao') {
    setTerrenoDrawMode(null);
  } else {
    setTerrenoDrawMode('ao');
    showToast('Haz clic en el mapa para agregar vértices del AO.');
  }
}

function setTerrenoDrawMode(mode) {
  terrenoDrawMode = mode;
  tempDrawPoints = [];
  if (tempDrawLayer) tempDrawLayer.clearLayers();
  document.getElementById('btn-draw-ao')?.classList.toggle('active-mode', mode === 'ao');
  document.getElementById('btn-draw-veg')?.classList.toggle('active-mode', mode === 'veg');
  document.getElementById('btn-draw-hydro')?.classList.toggle('active-mode', mode === 'hydro');
}

function addAoPoint(lat, lng) {
  APP_STATE.aoPoints.push({ lat, lng });
  renderAoPolygon();
}

function addAoPointManual() {
  const mode = document.getElementById('coord-mode-select').value;
  try {
    let pt;
    if (mode === 'utm') {
      const zone = Number(document.getElementById('in-utm-zone').value);
      const hemi = document.getElementById('in-utm-hemi').value;
      const e = Number(document.getElementById('in-utm-e').value);
      const n = Number(document.getElementById('in-utm-n').value);
      if (!zone || !e || !n) return showToast('Completa Zona, Este y Norte.');
      pt = utmToLatLng(zone, hemi, e, n);
    } else {
      const lat = Number(document.getElementById('in-lat').value);
      const lng = Number(document.getElementById('in-lng').value);
      if (isNaN(lat) || isNaN(lng)) return showToast('Ingresa Latitud y Longitud válidas.');
      pt = { lat, lng };
    }
    addAoPoint(pt.lat, pt.lng);
    window.mapTerreno.panTo([pt.lat, pt.lng]);
  } catch (err) {
    showToast('Error al convertir coordenadas.');
  }
}

function switchCoordInputMode() {
  const mode = document.getElementById('coord-mode-select').value;
  document.getElementById('inputs-utm').style.display = mode === 'utm' ? 'block' : 'none';
  document.getElementById('inputs-latlon').style.display = mode === 'latlon' ? 'block' : 'none';
}

function loadSampleAoChosica() {
  // AO táctico en Chosica / Valle del Río Rímac (~18 km2, con cerros, río y carretera central)
  APP_STATE.aoPoints = [
    { lat: -11.918, lng: -76.725 },
    { lat: -11.918, lng: -76.670 },
    { lat: -11.955, lng: -76.670 },
    { lat: -11.955, lng: -76.725 }
  ];
  setTerrenoDrawMode(null);
  renderAoPolygon();
  window.mapTerreno.fitBounds(APP_STATE.aoPoints.map(p => [p.lat, p.lng]), { padding: [30, 30] });
  showToast('AO de prueba cargado (Chosica / Río Rímac). Pulsa ANALIZAR RELIEVE.');
}

function clearAo() {
  APP_STATE.aoPoints = [];
  APP_STATE.aoAreaKm2 = 0;
  APP_STATE.aoPerimeterKm = 0;
  APP_STATE.dem.loaded = false;
  if (reliefOverlay) { window.mapTerreno.removeLayer(reliefOverlay); reliefOverlay = null; }
  renderAoPolygon();
  updateDemStatsUI();
  showToast('Área de Operaciones limpiada.');
}

function removeAoPoint(idx) {
  APP_STATE.aoPoints.splice(idx, 1);
  renderAoPolygon();
}

function renderAoPolygon() {
  if (!aoLayerGroup) return;
  aoLayerGroup.clearLayers();
  aoPolygonLayer = null;

  const pts = APP_STATE.aoPoints;
  const listEl = document.getElementById('ao-points-list');
  if (listEl) {
    if (pts.length === 0) {
      listEl.innerHTML = '<div style="color:#64748b;text-align:center;padding:6px;">Sin vértices trazados</div>';
    } else {
      listEl.innerHTML = pts.map((p, i) => {
        const utm = latLngToUTM(p.lat, p.lng);
        return `<div class="list-item"><span><b>P${i+1}</b> ${utm.easting}E ${utm.northing}N</span><button class="btn sm red" onclick="removeAoPoint(${i})">✕</button></div>`;
      }).join('');
    }
  }

  pts.forEach((p, i) => {
    const marker = L.marker([p.lat, p.lng], {
      draggable: true,
      icon: L.divIcon({
        className: 'ao-vertex-icon',
        html: `<div style="background:#f59e0b;color:#000;font-weight:800;font-size:10px;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid #fff;">P${i+1}</div>`,
        iconSize: [20, 20], iconAnchor: [10, 10]
      })
    }).addTo(aoLayerGroup);
    marker.on('dragend', (ev) => {
      const ll = ev.target.getLatLng();
      APP_STATE.aoPoints[i] = { lat: ll.lat, lng: ll.lng };
      renderAoPolygon();
    });
  });

  if (pts.length >= 3) {
    const latlngs = pts.map(p => [p.lat, p.lng]);
    aoPolygonLayer = L.polygon(latlngs, {
      color: '#f59e0b', weight: 2.5, dashArray: '6,4', fillOpacity: 0.04
    }).addTo(aoLayerGroup);

    const turfCoords = [...pts.map(p => [p.lng, p.lat]), [pts[0].lng, pts[0].lat]];
    const poly = turf.polygon([turfCoords]);
    APP_STATE.aoAreaKm2 = turf.area(poly) / 1e6;
    APP_STATE.aoPerimeterKm = turf.length(turf.polygonToLine(poly), { units: 'kilometers' });

    const center = turf.centroid(poly).geometry.coordinates;
    APP_STATE.ccmm.lng = center[0];
    APP_STATE.ccmm.lat = center[1];
  } else {
    APP_STATE.aoAreaKm2 = 0;
    APP_STATE.aoPerimeterKm = 0;
  }

  const elArea = document.getElementById('ao-area-val');
  const elPerim = document.getElementById('ao-perim-val');
  if (elArea) elArea.textContent = `${APP_STATE.aoAreaKm2.toFixed(2)} km²`;
  if (elPerim) elPerim.textContent = `${APP_STATE.aoPerimeterKm.toFixed(2)} km`;
}

// --- MOTOR DE RELIEVE DEM (AWS TERRARIUM) ---
function lng2tile(lon, zoom) { return Math.floor((lon + 180) / 360 * Math.pow(2, zoom)); }
function lat2tile(lat, zoom) { return Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * Math.pow(2, zoom)); }
function tile2lng(x, z) { return (x / Math.pow(2, z) * 360 - 180); }
function tile2lat(y, z) { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return (180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))); }

async function analyzeTerrainRelief() {
  if (APP_STATE.aoPoints.length < 3) return showToast('Traza al menos 3 puntos para definir el AO.');
  const btn = document.getElementById('btn-analyze-dem');
  if (btn) { btn.disabled = true; btn.textContent = 'Descargando DEM...'; }

  try {
    const lats = APP_STATE.aoPoints.map(p => p.lat);
    const lngs = APP_STATE.aoPoints.map(p => p.lng);
    const north = Math.max(...lats), south = Math.min(...lats);
    const east = Math.max(...lngs), west = Math.min(...lngs);

    // Elegir zoom DEM óptimo para velocidad (< 12 tiles)
    let z = 12;
    if (APP_STATE.aoAreaKm2 > 80) z = 11;
    if (APP_STATE.aoAreaKm2 > 300) z = 10;
    if (APP_STATE.aoAreaKm2 < 8) z = 13;

    const xMin = lng2tile(west, z), xMax = lng2tile(east, z);
    const yMin = lat2tile(north, z), yMax = lat2tile(south, z);
    const cols = xMax - xMin + 1;
    const rows = yMax - yMin + 1;

    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = cols * 256;
    tileCanvas.height = rows * 256;
    const tCtx = tileCanvas.getContext('2d', { willReadFrequently: true });

    const promises = [];
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
        promises.push(new Promise((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            tCtx.drawImage(img, (x - xMin) * 256, (y - yMin) * 256);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        }));
      }
    }
    await Promise.all(promises);

    const tileNorth = tile2lat(yMin, z), tileSouth = tile2lat(yMax + 1, z);
    const tileWest = tile2lng(xMin, z), tileEast = tile2lng(xMax + 1, z);

    // Muestrear grilla de cálculo (máx 260x260 para fluidez total)
    const gridW = Math.min(260, Math.max(120, Math.round(cols * 90)));
    const gridH = Math.min(260, Math.max(120, Math.round(rows * 90)));
    const elevations = new Float32Array(gridW * gridH);
    const slopesPct = new Float32Array(gridW * gridH);
    const slopesDeg = new Float32Array(gridW * gridH);

    const imgData = tCtx.getImageData(0, 0, tileCanvas.width, tileCanvas.height).data;
    const tw = tileCanvas.width, th = tileCanvas.height;

    let minE = Infinity, maxE = -Infinity;
    for (let r = 0; r < gridH; r++) {
      const lat = north - (r / (gridH - 1)) * (north - south);
      const py = Math.min(th - 1, Math.max(0, Math.floor(((tileNorth - lat) / (tileNorth - tileSouth)) * th)));
      for (let c = 0; c < gridW; c++) {
        const lng = west + (c / (gridW - 1)) * (east - west);
        const px = Math.min(tw - 1, Math.max(0, Math.floor(((lng - tileWest) / (tileEast - tileWest)) * tw)));
        const idx4 = (py * tw + px) * 4;
        const R = imgData[idx4], G = imgData[idx4 + 1], B = imgData[idx4 + 2];
        const elev = (R * 256 + G + B / 256) - 32768;
        elevations[r * gridW + c] = elev;
        if (pointInPolygon(lat, lng, APP_STATE.aoPoints)) {
          if (elev < minE) minE = elev;
          if (elev > maxE) maxE = elev;
        }
      }
    }

    // Cálculo de pendiente (Algoritmo de Horn)
    const midLatRad = ((north + south) / 2) * Math.PI / 180;
    const dx = ((east - west) * 111320 * Math.cos(midLatRad)) / (gridW - 1);
    const dy = ((north - south) * 110540) / (gridH - 1);

    let sumSlope = 0, cntSlope = 0, maxS = 0;
    for (let r = 1; r < gridH - 1; r++) {
      const lat = north - (r / (gridH - 1)) * (north - south);
      for (let c = 1; c < gridW - 1; c++) {
        const lng = west + (c / (gridW - 1)) * (east - west);
        const z1 = elevations[(r-1)*gridW + (c-1)], z2 = elevations[(r-1)*gridW + c], z3 = elevations[(r-1)*gridW + (c+1)];
        const z4 = elevations[r*gridW + (c-1)],     z6 = elevations[r*gridW + (c+1)];
        const z7 = elevations[(r+1)*gridW + (c-1)], z8 = elevations[(r+1)*gridW + c], z9 = elevations[(r+1)*gridW + (c+1)];
        const dzdx = ((z3 + 2*z6 + z9) - (z1 + 2*z4 + z7)) / (8 * dx);
        const dzdy = ((z7 + 2*z8 + z9) - (z1 + 2*z2 + z3)) / (8 * dy);
        const riseRun = Math.sqrt(dzdx * dzdx + dzdy * dzdy);
        const pct = riseRun * 100;
        const deg = Math.atan(riseRun) * 180 / Math.PI;
        slopesPct[r * gridW + c] = pct;
        slopesDeg[r * gridW + c] = deg;
        if (pointInPolygon(lat, lng, APP_STATE.aoPoints)) {
          sumSlope += pct; cntSlope++;
          if (pct > maxS) maxS = pct;
        }
      }
    }

    APP_STATE.dem.loaded = true;
    APP_STATE.dem.bounds = { north, south, east, west };
    APP_STATE.dem.width = gridW;
    APP_STATE.dem.height = gridH;
    APP_STATE.dem.elevations = elevations;
    APP_STATE.dem.slopesPct = slopesPct;
    APP_STATE.dem.slopesDeg = slopesDeg;
    APP_STATE.dem.minElev = isFinite(minE) ? minE : 0;
    APP_STATE.dem.maxElev = isFinite(maxE) ? maxE : 0;
    APP_STATE.dem.avgSlope = cntSlope > 0 ? sumSlope / cntSlope : 0;
    APP_STATE.dem.maxSlope = maxS;

    renderReliefOverlay();
    showToast('Análisis de Relieve DEM completado.');
  } catch (err) {
    console.error(err);
    showToast('Error al procesar DEM. Verifica tu conexión.');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'ANALIZAR RELIEVE (DEM)'; }
  }
}

function buildReliefCanvasDataUrl() {
  const d = APP_STATE.dem;
  if (!d.loaded) return null;
  const { width, height, bounds, slopesPct, force, filters, style } = d;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const data = img.data;

  let cAdec = 0, cRest = 0, cImped = 0, total = 0;
  for (let r = 0; r < height; r++) {
    const lat = bounds.north - (r / (height - 1)) * (bounds.north - bounds.south);
    for (let c = 0; c < width; c++) {
      const lng = bounds.west + (c / (width - 1)) * (bounds.east - bounds.west);
      if (!pointInPolygon(lat, lng, APP_STATE.aoPoints)) continue;

      const pct = slopesPct[r * width + c];
      const cls = classifySlopeME1132(pct, force);
      total++;
      if (cls === 'adecuado') cAdec++;
      else if (cls === 'restrictivo') cRest++;
      else cImped++;

      if (!filters[cls]) continue;

      const idx = (r * width + c) * 4;
      if (cls === 'adecuado') {
        data[idx] = 34; data[idx+1] = 197; data[idx+2] = 94; data[idx+3] = style === 'achurado' ? 45 : 95;
      } else if (cls === 'restrictivo') {
        const hatch = (style === 'achurado') ? ((r + c) % 5 === 0) : true;
        data[idx] = 245; data[idx+1] = 158; data[idx+2] = 11; data[idx+3] = hatch ? 205 : 55;
      } else {
        const cross = (style === 'achurado') ? (((r + c) % 5 === 0) || ((r - c + 500) % 5 === 0)) : true;
        data[idx] = 239; data[idx+1] = 68; data[idx+2] = 68; data[idx+3] = cross ? 225 : 70;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  d.stats = { adecuado: cAdec, restrictivo: cRest, impeditivo: cImped, totalPx: total };
  return canvas.toDataURL('image/png');
}

function renderReliefOverlay() {
  if (!APP_STATE.dem.loaded) return;
  const dataUrl = buildReliefCanvasDataUrl();
  const b = APP_STATE.dem.bounds;
  if (reliefOverlay) window.mapTerreno.removeLayer(reliefOverlay);
  reliefOverlay = L.imageOverlay(dataUrl, [[b.south, b.west], [b.north, b.east]], {
    opacity: APP_STATE.dem.opacity
  }).addTo(window.mapTerreno);
  updateDemStatsUI();
}

function updateDemStatsUI() {
  const d = APP_STATE.dem;
  const elCota = document.getElementById('stat-cota');
  const elPend = document.getElementById('stat-pend');
  if (!d.loaded || d.stats.totalPx === 0) {
    if (elCota) elCota.textContent = '-- / -- m';
    if (elPend) elPend.textContent = '-- / -- %';
    return;
  }
  elCota.textContent = `${Math.round(d.minElev)} / ${Math.round(d.maxElev)} m`;
  elPend.textContent = `${d.avgSlope.toFixed(1)}% / ${d.maxSlope.toFixed(1)}%`;

  const pA = (d.stats.adecuado / d.stats.totalPx) * 100;
  const pR = (d.stats.restrictivo / d.stats.totalPx) * 100;
  const pI = (d.stats.impeditivo / d.stats.totalPx) * 100;

  document.getElementById('stat-adec-txt').textContent = `${pA.toFixed(1)}% (${(APP_STATE.aoAreaKm2*pA/100).toFixed(2)} km²)`;
  document.getElementById('stat-rest-txt').textContent = `${pR.toFixed(1)}% (${(APP_STATE.aoAreaKm2*pR/100).toFixed(2)} km²)`;
  document.getElementById('stat-imped-txt').textContent = `${pI.toFixed(1)}% (${(APP_STATE.aoAreaKm2*pI/100).toFixed(2)} km²)`;
  document.getElementById('bar-adec').style.width = `${pA}%`;
  document.getElementById('bar-rest').style.width = `${pR}%`;
  document.getElementById('bar-imped').style.width = `${pI}%`;
}

function setForceType(force) {
  APP_STATE.dem.force = force;
  ['pie', 'ruedas', 'orugas'].forEach(f => {
    document.getElementById(`btn-force-${f}`)?.classList.toggle('active-mode', f === force);
  });
  renderReliefOverlay();
}

function updateReliefFilters() {
  APP_STATE.dem.filters.adecuado = document.getElementById('chk-adec').checked;
  APP_STATE.dem.filters.restrictivo = document.getElementById('chk-rest').checked;
  APP_STATE.dem.filters.impeditivo = document.getElementById('chk-imped').checked;
  APP_STATE.dem.style = document.getElementById('sel-relief-style').value;
  APP_STATE.dem.opacity = Number(document.getElementById('rng-relief-opacity').value) / 100;
  document.getElementById('lbl-relief-opacity').textContent = `${Math.round(APP_STATE.dem.opacity * 100)}%`;
  renderReliefOverlay();
}

// --- VEGETACIÓN MANUAL ---
function startDrawVegetation() {
  if (terrenoDrawMode === 'veg') {
    finishTempDraw();
  } else {
    setTerrenoDrawMode('veg');
    showToast('Haz clic en el mapa para trazar el polígono de vegetación y luego pulsa "Cerrar Polígono".');
  }
}

function renderTempDraw() {
  tempDrawLayer.clearLayers();
  if (tempDrawPoints.length === 0) return;
  const color = terrenoDrawMode === 'veg' ? '#22c55e' : '#38bdf8';
  L.polyline(tempDrawPoints, { color, weight: 3, dashArray: '4,4' }).addTo(tempDrawLayer);
  tempDrawPoints.forEach(pt => L.circleMarker(pt, { radius: 4, color: '#fff', fillColor: color, fillOpacity: 1 }).addTo(tempDrawLayer));
}

function finishTempDraw() {
  if (terrenoDrawMode === 'veg') {
    if (tempDrawPoints.length < 3) { setTerrenoDrawMode(null); return showToast('Se necesitan al menos 3 puntos para un polígono de vegetación.'); }
    const type = document.getElementById('sel-veg-type').value;
    APP_STATE.vegPolygons.push({
      id: Date.now(),
      type,
      name: `Vegetación ${APP_STATE.vegPolygons.length + 1} (${type === 'impeditivo' ? 'Impeditivo' : 'Restrictivo'})`,
      latlngs: [...tempDrawPoints]
    });
    renderVegLayer();
    showToast('Polígono de vegetación guardado.');
  } else if (terrenoDrawMode === 'hydro') {
    if (tempDrawPoints.length < 2) { setTerrenoDrawMode(null); return showToast('Se necesitan al menos 2 puntos para un cauce manual.'); }
    APP_STATE.hydroFeatures.push({
      id: Date.now(),
      name: `Cauce Manual ${APP_STATE.hydroFeatures.length + 1}`,
      type: 'manual',
      isPoly: false,
      latlngs: [...tempDrawPoints]
    });
    renderHydroLayer();
    showToast('Cauce hidrográfico manual guardado.');
  }
  setTerrenoDrawMode(null);
}

function renderVegLayer() {
  if (!vegLayerGroup) return;
  vegLayerGroup.clearLayers();
  const listEl = document.getElementById('veg-list');
  if (listEl) {
    listEl.innerHTML = APP_STATE.vegPolygons.length === 0
      ? '<div style="color:#64748b;text-align:center;padding:4px;">Sin polígonos manuales</div>'
      : APP_STATE.vegPolygons.map((v, i) => `<div class="list-item"><span>${v.name}</span><button class="btn sm red" onclick="deleteVeg(${i})">✕</button></div>`).join('');
  }
  APP_STATE.vegPolygons.forEach(v => {
    const color = v.type === 'impeditivo' ? '#15803d' : '#4ade80';
    L.polygon(v.latlngs, {
      color, weight: 2, fillColor: color, fillOpacity: v.type === 'impeditivo' ? 0.48 : 0.28,
      dashArray: v.type === 'impeditivo' ? '' : '5,4'
    }).bindPopup(`<b>${v.name}</b><br>ME 1-132: Cubierta aérea y obstáculo de movilidad.`).addTo(vegLayerGroup);
  });
}

function deleteVeg(i) { APP_STATE.vegPolygons.splice(i, 1); renderVegLayer(); }
function clearVeg() { APP_STATE.vegPolygons = []; renderVegLayer(); showToast('Vegetación limpiada.'); }

// --- SISTEMA DE TRANSPORTES (OSM) ---
async function loadRoadsOSM() {
  if (APP_STATE.aoPoints.length < 3) return showToast('Define primero el AO.');
  const btn = document.getElementById('btn-load-roads');
  btn.disabled = true; btn.textContent = 'Buscando vías...';
  try {
    const lats = APP_STATE.aoPoints.map(p => p.lat), lngs = APP_STATE.aoPoints.map(p => p.lng);
    const bbox = `${Math.min(...lats)},${Math.min(...lngs)},${Math.max(...lats)},${Math.max(...lngs)}`;
    const q = `[out:json][timeout:18];(way["highway"~"motorway|trunk|primary|secondary|tertiary|unclassified|track|residential"](${bbox}););out geom;`;
    const data = await fetchOverpassWithMirrors(q);
    APP_STATE.roadsFeatures = (data.elements || []).filter(el => el.geometry && el.geometry.length > 1).map(el => ({
      id: el.id,
      name: (el.tags && el.tags.name) ? el.tags.name : `Vía (${el.tags?.highway || 'camino'})`,
      highway: el.tags?.highway || 'road',
      latlngs: el.geometry.map(g => [g.lat, g.lon])
    }));
    renderRoadsLayer();
    showToast(`Se cargaron ${APP_STATE.roadsFeatures.length} tramos viales.`);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Cargar Carreteras y Caminos (OSM)';
  }
}

function renderRoadsLayer() {
  if (!roadsLayerGroup) return;
  roadsLayerGroup.clearLayers();
  const countEl = document.getElementById('roads-count');
  if (countEl) countEl.textContent = `${APP_STATE.roadsFeatures.length} vías detectadas`;
  APP_STATE.roadsFeatures.forEach(r => {
    const isMain = ['motorway', 'trunk', 'primary', 'secondary'].includes(r.highway);
    L.polyline(r.latlngs, {
      color: isMain ? '#f97316' : '#fbbf24',
      weight: isMain ? 3.5 : 2,
      opacity: 0.9
    }).bindPopup(`<b>${r.name}</b><br>Tipo: ${r.highway}`).addTo(roadsLayerGroup);
  });
}

function clearRoads() { APP_STATE.roadsFeatures = []; renderRoadsLayer(); }

// --- HIDROGRAFÍA (OSM + MANUAL) ---
async function loadHydroOSM() {
  if (APP_STATE.aoPoints.length < 3) return showToast('Define primero el AO.');
  const btn = document.getElementById('btn-load-hydro');
  btn.disabled = true; btn.textContent = 'Buscando ríos...';
  try {
    const lats = APP_STATE.aoPoints.map(p => p.lat), lngs = APP_STATE.aoPoints.map(p => p.lng);
    const bbox = `${Math.min(...lats)},${Math.min(...lngs)},${Math.max(...lats)},${Math.max(...lngs)}`;
    const q = `[out:json][timeout:18];(way["waterway"~"river|stream|canal"](${bbox});way["natural"="water"](${bbox}););out geom;`;
    const data = await fetchOverpassWithMirrors(q);
    const manualOnly = APP_STATE.hydroFeatures.filter(h => h.type === 'manual');
    const osmHydro = (data.elements || []).filter(el => el.geometry && el.geometry.length > 1).map(el => ({
      id: el.id,
      name: (el.tags && el.tags.name) ? el.tags.name : (el.tags?.natural === 'water' ? 'Laguna / Cuerpo de agua' : 'Río / Quebrada'),
      type: 'osm',
      isPoly: el.tags?.natural === 'water',
      latlngs: el.geometry.map(g => [g.lat, g.lon])
    }));
    APP_STATE.hydroFeatures = [...manualOnly, ...osmHydro];
    renderHydroLayer();
    showToast(`Se cargaron ${osmHydro.length} elementos hidrográficos.`);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Cargar Ríos y Lagos (OSM)';
  }
}

function startDrawHydroManual() {
  if (terrenoDrawMode === 'hydro') {
    finishTempDraw();
  } else {
    setTerrenoDrawMode('hydro');
    showToast('Haz clic en el mapa para trazar el cauce celeste y pulsa "Guardar Cauce".');
  }
}

function renderHydroLayer() {
  if (!hydroLayerGroup) return;
  hydroLayerGroup.clearLayers();
  const countEl = document.getElementById('hydro-count');
  if (countEl) countEl.textContent = `${APP_STATE.hydroFeatures.length} cursos/cuerpos de agua`;
  APP_STATE.hydroFeatures.forEach(h => {
    if (h.isPoly) {
      L.polygon(h.latlngs, { color: '#0ea5e9', weight: 2, fillColor: '#38bdf8', fillOpacity: 0.45 })
        .bindPopup(`<b>${h.name}</b>`).addTo(hydroLayerGroup);
    } else {
      L.polyline(h.latlngs, { color: '#38bdf8', weight: 3.5, opacity: 0.95 })
        .bindPopup(`<b>${h.name}</b>`).addTo(hydroLayerGroup);
    }
  });
}

function clearHydro() { APP_STATE.hydroFeatures = []; renderHydroLayer(); }
