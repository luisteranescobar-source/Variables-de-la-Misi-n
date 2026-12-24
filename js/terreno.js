/* js/terreno.js — Interfaz 1: AO, Relieve DEM (AWS Terrarium), Vegetación, Transportes e Hidrografía */
window.TerrenoModule = (() => {
  let initialized = false;
  let drawMode = 'none'; // 'ao' | 'veg' | 'road' | 'hydro'
  let aoPoly = null, aoMarkers = [];
  let reliefOverlay = null;
  let vegGroup = null, roadGroup = null, hydroGroup = null;
  let draftPts = [], draftLayer = null;

  const THRESHOLDS = {
    foot: [30, 45],
    wheeled: [10, 25],
    tracked: [20, 45]
  };

  function setMode(mode, msg) {
    drawMode = mode;
    draftPts = [];
    if (draftLayer && App.maps.terreno) { App.maps.terreno.removeLayer(draftLayer); draftLayer = null; }
    const banner = document.getElementById('terrainBanner');
    if (mode === 'none') {
      banner.classList.add('hidden');
    } else {
      banner.textContent = msg;
      banner.classList.remove('hidden');
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    const map = createBaseMap('terrainMap');
    App.maps.terreno = map;
    vegGroup = L.layerGroup().addTo(map);
    roadGroup = L.layerGroup().addTo(map);
    hydroGroup = L.layerGroup().addTo(map);

    map.on('mousemove', (e) => {
      const u = latLngToUTM(e.latlng.lat, e.latlng.lng);
      document.getElementById('terrainCoords').textContent =
        `UTM: ${u.zone}${u.hemi} ${u.e}E ${u.n}N | WGS84: ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
    });

    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      if (drawMode === 'ao') {
        App.state.ao.push({ lat, lng });
        renderAO();
      } else if (drawMode === 'veg' || drawMode === 'road' || drawMode === 'hydro') {
        draftPts.push([lat, lng]);
        if (draftLayer) map.removeLayer(draftLayer);
        draftLayer = drawMode === 'veg'
          ? L.polygon(draftPts, { color: '#10b981', dashArray: '5,5', fillOpacity: 0.25 }).addTo(map)
          : L.polyline(draftPts, { color: drawMode === 'road' ? '#f59e0b' : '#38bdf8', weight: 3, dashArray: '5,5' }).addTo(map);
      }
    });

    bindUI();
    redrawAll();
  }

  function bindUI() {
    bindClick('btnDrawAO', () => {
      if (drawMode === 'ao') setMode('none');
      else setMode('ao', 'TRAZADO DE AO: Haz clic en el mapa para agregar vértices.');
    });

    bindClick('btnTestAO', () => {
      // AO de prueba en Chosica / Río Rímac
      App.state.ao = [
        { lat: -11.922, lng: -76.722 },
        { lat: -11.922, lng: -76.678 },
        { lat: -11.960, lng: -76.678 },
        { lat: -11.960, lng: -76.722 }
      ];
      setMode('none');
      renderAO(true);
      toast('AO de prueba (Chosica / Rímac) cargada', 'ok');
    });

    bindClick('btnClearAO', () => {
      App.state.ao = [];
      setMode('none');
      clearRelief();
      renderAO();
      toast('AO limpiada', 'info');
    });

    document.getElementById('coordMode').addEventListener('change', (e) => {
      const isUtm = e.target.value === 'utm';
      document.getElementById('lblCoord1').textContent = isUtm ? 'Este (E)' : 'Latitud';
      document.getElementById('lblCoord2').textContent = isUtm ? 'Norte (N)' : 'Longitud';
    });

    bindClick('btnAddPoint', () => {
      const mode = document.getElementById('coordMode').value;
      const v1 = parseFloat(document.getElementById('inCoord1').value);
      const v2 = parseFloat(document.getElementById('inCoord2').value);
      if (isNaN(v1) || isNaN(v2)) return toast('Ingresa coordenadas válidas', 'warn');
      if (mode === 'utm') {
        const z = parseInt(document.getElementById('utmZone').value, 10) || 18;
        const h = document.getElementById('utmHemi').value;
        App.state.ao.push(utmToLatLng(v1, v2, z, h));
      } else {
        App.state.ao.push({ lat: v1, lng: v2 });
      }
      renderAO(true);
    });

    // Relieve
    bindClick('btnCalcRelief', analyzeReliefDEM);
    document.querySelectorAll('.force-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.force-btn').forEach(b => b.classList.remove('tool-active'));
        btn.classList.add('tool-active');
        App.state.force = btn.dataset.force;
        if (App.state.dem) renderReliefCanvas();
      });
    });
    ['chkAdec', 'chkRestr', 'chkImped'].forEach(id => {
      document.getElementById(id).addEventListener('change', () => { if (App.state.dem) renderReliefCanvas(); });
    });
    document.getElementById('reliefOpacity').addEventListener('input', (e) => {
      if (reliefOverlay) reliefOverlay.setOpacity(e.target.value / 100);
    });
    bindClick('btnClearRelief', clearRelief);
    bindClick('btnKMZRelief', () => exportSingleKMZ('relieve'));

    // Vegetación
    bindClick('btnDrawVeg', () => setMode('veg', 'VEGETACIÓN: Haz clic para marcar vértices y pulsa Finalizar Polígono.'));
    bindClick('btnFinishVeg', () => {
      if (draftPts.length < 3) return toast('Marca al menos 3 puntos', 'warn');
      const type = document.getElementById('vegType').value;
      App.state.veg.push({ id: Date.now(), type, coords: [...draftPts] });
      setMode('none');
      renderVeg();
      toast('Zona de vegetación agregada', 'ok');
    });
    bindClick('btnClearVeg', () => { App.state.veg = []; renderVeg(); toast('Vegetación limpiada', 'info'); });
    bindClick('btnKMZVeg', () => exportSingleKMZ('veg'));

    // Vías
    bindClick('btnLoadRoads', loadRoadsOSM);
    bindClick('btnDrawRoad', () => setMode('road', 'VÍA MANUAL: Haz clic a lo largo de la vía y pulsa Finalizar Vía.'));
    bindClick('btnFinishRoad', () => {
      if (draftPts.length < 2) return toast('Marca al menos 2 puntos', 'warn');
      App.state.roads.push({ name: 'Vía Manual', category: 'manual', coords: [...draftPts] });
      setMode('none');
      renderRoads();
      toast('Vía manual guardada', 'ok');
    });
    bindClick('btnClearRoads', () => { App.state.roads = []; renderRoads(); toast('Vías limpiadas', 'info'); });
    bindClick('btnKMZRoads', () => exportSingleKMZ('roads'));

    // Hidrografía
    bindClick('btnLoadHydro', loadHydroOSM);
    bindClick('btnDrawHydro', () => setMode('hydro', 'CAUCE MANUAL: Haz clic a lo largo del río/quebrada y pulsa Finalizar Cauce.'));
    bindClick('btnFinishHydro', () => {
      if (draftPts.length < 2) return toast('Marca al menos 2 puntos', 'warn');
      App.state.hydro.push({ name: 'Cauce Manual', type: 'manual', coords: [...draftPts] });
      setMode('none');
      renderHydro();
      toast('Cauce manual guardado', 'ok');
    });
    bindClick('btnClearHydro', () => { App.state.hydro = []; renderHydro(); toast('Hidrografía limpiada', 'info'); });
    bindClick('btnKMZHydro', () => exportSingleKMZ('hydro'));

    // KMZ General Terreno (5 carpetas)
    bindClick('btnExportAllKMZ', exportAllTerrainKMZ);
  }

  function renderAO(fit = false) {
    const map = App.maps.terreno;
    if (!map) return;
    if (aoPoly) { map.removeLayer(aoPoly); aoPoly = null; }
    aoMarkers.forEach(m => map.removeLayer(m));
    aoMarkers = [];

    const pts = App.state.ao;
    document.getElementById('badgeAO').textContent = pts.length + ' pts';
    const list = document.getElementById('aoList');
    list.innerHTML = '';

    pts.forEach((p, idx) => {
      const m = L.circleMarker([p.lat, p.lng], { radius: 5, color: '#f59e0b', fillColor: '#fbbf24', fillOpacity: 1 })
        .bindTooltip('P' + (idx + 1), { permanent: true, direction: 'top' }).addTo(map);
      aoMarkers.push(m);
      const u = latLngToUTM(p.lat, p.lng);
      const row = document.createElement('div');
      row.className = 'list-item mono';
      row.innerHTML = `<span>P${idx+1}: ${u.zone}${u.hemi} ${u.e}E ${u.n}N</span>`;
      const del = document.createElement('button');
      del.className = 'btn btn-red'; del.style.padding = '2px 6px'; del.textContent = '×';
      del.onclick = () => { App.state.ao.splice(idx, 1); renderAO(); };
      row.appendChild(del);
      list.appendChild(row);
    });

    if (pts.length >= 3) {
      aoPoly = L.polygon(pts.map(p => [p.lat, p.lng]), { color: '#f59e0b', weight: 2.5, dashArray: '6,4', fillOpacity: 0.05 }).addTo(map);
      if (fit) map.fitBounds(aoPoly.getBounds(), { padding: [30, 30] });
      // Área y perímetro aproximados
      let perim = 0, area = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        perim += distMeters(a, b);
        const ua = latLngToUTM(a.lat, a.lng), ub = latLngToUTM(b.lat, b.lng);
        area += (ua.e * ub.n - ub.e * ua.n);
      }
      document.getElementById('aoArea').textContent = (Math.abs(area) / 2e6).toFixed(2) + ' km²';
      document.getElementById('aoPerim').textContent = (perim / 1000).toFixed(2) + ' km';
    } else {
      document.getElementById('aoArea').textContent = '0.00 km²';
      document.getElementById('aoPerim').textContent = '0.00 km';
    }
  }

  /* Descarga DEM AWS Terrarium y cálculo de pendientes Horn */
  async function analyzeReliefDEM() {
    if (App.state.ao.length < 3) return toast('Primero traza un Área de Operaciones (mín. 3 puntos)', 'warn');
    const btn = document.getElementById('btnCalcRelief');
    btn.disabled = true; btn.textContent = 'Descargando DEM...';
    try {
      const b = L.polygon(App.state.ao.map(p => [p.lat, p.lng])).getBounds();
      const z = 12;
      const lon2x = (lon) => Math.floor((lon + 180) / 360 * Math.pow(2, z));
      const lat2y = (lat) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * Math.pow(2, z));
      const xMin = lon2x(b.getWest()), xMax = lon2x(b.getEast());
      const yMin = lat2y(b.getNorth()), yMax = lat2y(b.getSouth());

      const cols = (xMax - xMin + 1), rows = (yMax - yMin + 1);
      if (cols * rows > 16) throw new Error('AO muy grande para DEM z12. Reduce un poco el área.');

      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = cols * 256; tileCanvas.height = rows * 256;
      const ctx = tileCanvas.getContext('2d');

      const loadImg = (url) => new Promise((res, rej) => {
        const img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = () => res(img); img.onerror = () => rej(new Error('Fallo al cargar tile DEM'));
        img.src = url;
      });

      for (let tx = xMin; tx <= xMax; tx++) {
        for (let ty = yMin; ty <= yMax; ty++) {
          const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`;
          const img = await loadImg(url);
          ctx.drawImage(img, (tx - xMin) * 256, (ty - yMin) * 256);
        }
      }

      const x2lon = (x) => x / Math.pow(2, z) * 360 - 180;
      const y2lat = (y) => {
        const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z);
        return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
      };
      const tileBounds = L.latLngBounds([y2lat(yMax + 1), x2lon(xMin)], [y2lat(yMin), x2lon(xMax + 1)]);

      const W = 160, H = 160;
      const sampCanvas = document.createElement('canvas');
      sampCanvas.width = W; sampCanvas.height = H;
      const sctx = sampCanvas.getContext('2d');
      sctx.drawImage(tileCanvas, 0, 0, W, H);
      const imgData = sctx.getImageData(0, 0, W, H).data;

      const grid = new Float32Array(W * H);
      let minE = 99999, maxE = -99999;
      for (let i = 0; i < W * H; i++) {
        const r = imgData[i * 4], g = imgData[i * 4 + 1], bl = imgData[i * 4 + 2];
        const elev = (r * 256 + g + bl / 256) - 32768;
        grid[i] = elev;
        if (elev < minE) minE = elev;
        if (elev > maxE) maxE = elev;
      }

      const cellX = distMeters({ lat: tileBounds.getCenter().lat, lng: tileBounds.getWest() }, { lat: tileBounds.getCenter().lat, lng: tileBounds.getEast() }) / W;
      const cellY = distMeters({ lat: tileBounds.getSouth(), lng: tileBounds.getCenter().lng }, { lat: tileBounds.getNorth(), lng: tileBounds.getCenter().lng }) / H;
      const slopes = new Float32Array(W * H);

      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const dzdx = (grid[y * W + (x + 1)] - grid[y * W + (x - 1)]) / (2 * cellX);
          const dzdy = (grid[(y + 1) * W + x] - grid[(y - 1) * W + x]) / (2 * cellY);
          slopes[y * W + x] = Math.sqrt(dzdx * dzdx + dzdy * dzdy) * 100;
        }
      }

      App.state.dem = { grid, slopes, width: W, height: H, bounds: tileBounds, minElev: Math.round(minE), maxElev: Math.round(maxE), stats: {} };
      renderReliefCanvas();
      toast('Relieve DEM calculado con éxito', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = 'Analizar Relieve (DEM Real)';
    }
  }

  function pointInPoly(lat, lng, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].lat, yi = poly[i].lng, xj = poly[j].lat, yj = poly[j].lng;
      const intersect = ((yi > lng) !== (yj > lng)) && (lat < (xj - xi) * (lng - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function renderReliefCanvas() {
    const dem = App.state.dem;
    if (!dem || !App.maps.terreno) return;
    const { width: W, height: H, slopes, bounds } = dem;
    const [t1, t2] = THRESHOLDS[App.state.force] || [30, 45];
    const showA = document.getElementById('chkAdec').checked;
    const showR = document.getElementById('chkRestr').checked;
    const showI = document.getElementById('chkImped').checked;

    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const out = ctx.createImageData(W, H);

    const north = bounds.getNorth(), south = bounds.getSouth(), west = bounds.getWest(), east = bounds.getEast();
    let cA = 0, cR = 0, cI = 0, tot = 0;

    for (let y = 0; y < H; y++) {
      const lat = north - (y / H) * (north - south);
      for (let x = 0; x < W; x++) {
        const lng = west + (x / W) * (east - west);
        if (!pointInPoly(lat, lng, App.state.ao)) continue;
        tot++;
        const s = slopes[y * W + x];
        const idx = (y * W + x) * 4;
        if (s <= t1) {
          cA++;
          if (showA) { out.data[idx] = 16; out.data[idx+1] = 185; out.data[idx+2] = 129; out.data[idx+3] = 140; }
        } else if (s <= t2) {
          cR++;
          if (showR) { out.data[idx] = 245; out.data[idx+1] = 158; out.data[idx+2] = 11; out.data[idx+3] = 175; }
        } else {
          cI++;
          if (showI) { out.data[idx] = 239; out.data[idx+1] = 68; out.data[idx+2] = 68; out.data[idx+3] = 210; }
        }
      }
    }
    ctx.putImageData(out, 0, 0);
    App.state.reliefDataUrl = c.toDataURL('image/png');

    if (reliefOverlay) App.maps.terreno.removeLayer(reliefOverlay);
    const op = document.getElementById('reliefOpacity').value / 100;
    reliefOverlay = L.imageOverlay(App.state.reliefDataUrl, bounds, { opacity: op }).addTo(App.maps.terreno);

    const pA = tot ? ((cA / tot) * 100).toFixed(1) : '0';
    const pR = tot ? ((cR / tot) * 100).toFixed(1) : '0';
    const pI = tot ? ((cI / tot) * 100).toFixed(1) : '0';
    dem.stats = { adec: pA, restr: pR, imped: pI };
    document.getElementById('badgeRelief').textContent = 'DEM OK';
    document.getElementById('reliefStats').classList.remove('hidden');
    document.getElementById('reliefElevRange').textContent = `Cota: ${dem.minElev}m – ${dem.maxElev}m`;
    document.getElementById('pctAdec').textContent = pA + '%';
    document.getElementById('pctRestr').textContent = pR + '%';
    document.getElementById('pctImped').textContent = pI + '%';
  }

  function clearRelief() {
    if (reliefOverlay && App.maps.terreno) { App.maps.terreno.removeLayer(reliefOverlay); reliefOverlay = null; }
    App.state.dem = null; App.state.reliefDataUrl = null;
    document.getElementById('badgeRelief').textContent = 'Sin DEM';
    document.getElementById('reliefStats').classList.add('hidden');
  }

  function renderVeg() {
    if (!vegGroup) return;
    vegGroup.clearLayers();
    document.getElementById('badgeVeg').textContent = App.state.veg.length + ' zonas';
    const list = document.getElementById('vegList');
    list.innerHTML = '';
    App.state.veg.forEach((v, i) => {
      const col = v.type === 'impeditive' ? '#dc2626' : '#10b981';
      L.polygon(v.coords, { color: col, weight: 2, fillColor: col, fillOpacity: 0.35 }).addTo(vegGroup);
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `<span>Veg #${i+1} (${v.type === 'impeditive' ? 'Imped.' : 'Restr.'})</span>`;
      const del = document.createElement('button');
      del.className = 'btn btn-red'; del.style.padding = '2px 6px'; del.textContent = '×';
      del.onclick = () => { App.state.veg.splice(i, 1); renderVeg(); };
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  async function loadRoadsOSM() {
    if (App.state.ao.length < 3) return toast('Traza un AO primero', 'warn');
    const btn = document.getElementById('btnLoadRoads');
    btn.disabled = true; btn.textContent = 'Descargando vías...';
    try {
      const b = L.polygon(App.state.ao.map(p => [p.lat, p.lng])).getBounds();
      const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
      const mode = document.getElementById('roadFilterMode').value;
      const regex = mode === 'tactical'
        ? '^(motorway|trunk|primary|secondary|tertiary|unclassified|track)$'
        : '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|track|road)$';
      const q = `[out:json][timeout:18];way["highway"~"${regex}"](${bbox});out geom;`;
      const data = await fetchOverpass(q);
      const roads = (data.elements || []).filter(el => el.geometry && el.geometry.length > 1).map(el => ({
        name: (el.tags && el.tags.name) || (el.tags && el.tags.highway) || 'Vía',
        category: (el.tags && el.tags.highway) || 'road',
        coords: el.geometry.map(g => [g.lat, g.lon])
      }));
      App.state.roads = roads;
      renderRoads();
      toast(`Vías cargadas: ${roads.length} tramos`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = 'Cargar Carreteras (OSM)';
    }
  }

  function renderRoads() {
    if (!roadGroup) return;
    roadGroup.clearLayers();
    document.getElementById('badgeRoads').textContent = App.state.roads.length + ' tramos';
    App.state.roads.forEach(r => {
      const isMain = ['motorway', 'trunk', 'primary'].includes(r.category);
      L.polyline(r.coords, { color: isMain ? '#f59e0b' : '#fde047', weight: isMain ? 3 : 2, opacity: 0.9 })
        .bindTooltip(r.name).addTo(roadGroup);
    });
  }

  async function loadHydroOSM() {
    if (App.state.ao.length < 3) return toast('Traza un AO primero', 'warn');
    const btn = document.getElementById('btnLoadHydro');
    btn.disabled = true; btn.textContent = 'Descargando ríos...';
    try {
      const b = L.polygon(App.state.ao.map(p => [p.lat, p.lng])).getBounds();
      const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
      const q = `[out:json][timeout:18];(way["waterway"~"^(river|stream|canal)$"](${bbox});way["natural"="water"](${bbox}););out geom;`;
      const data = await fetchOverpass(q);
      const hydro = (data.elements || []).filter(el => el.geometry && el.geometry.length > 1).map(el => ({
        name: (el.tags && el.tags.name) || 'Cauce/Agua',
        type: (el.tags && el.tags.waterway) || 'water',
        coords: el.geometry.map(g => [g.lat, g.lon])
      }));
      App.state.hydro = hydro;
      renderHydro();
      toast(`Hidrografía cargada: ${hydro.length} elementos`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = 'Cargar Ríos y Lagos (OSM)';
    }
  }

  function renderHydro() {
    if (!hydroGroup) return;
    hydroGroup.clearLayers();
    document.getElementById('badgeHydro').textContent = App.state.hydro.length + ' elem';
    App.state.hydro.forEach(h => {
      L.polyline(h.coords, { color: '#38bdf8', weight: 3, opacity: 0.95 }).bindTooltip(h.name).addTo(hydroGroup);
    });
  }

  function exportSingleKMZ(kind) {
    if (kind === 'relieve') {
      if (App.state.ao.length < 3) return toast('Sin AO para exportar', 'warn');
      downloadKMZ('terreno_relieve.kmz', [{ name: 'Relieve (AO)', items: [{ name: 'AO Relieve', type: 'poly', coords: App.state.ao.map(p => [p.lat, p.lng]), color: 'ff00aaff' }] }]);
    } else if (kind === 'veg') {
      downloadKMZ('terreno_vegetacion.kmz', [{ name: 'Vegetación', items: App.state.veg.map((v, i) => ({ name: 'Veg ' + (i+1), type: 'poly', coords: v.coords, color: 'ff00cc66' })) }]);
    } else if (kind === 'roads') {
      downloadKMZ('terreno_vias.kmz', [{ name: 'Sistema de Transporte', items: App.state.roads.map(r => ({ name: r.name, type: 'line', coords: r.coords, color: 'ff00d4ff' })) }]);
    } else if (kind === 'hydro') {
      downloadKMZ('terreno_hidrografia.kmz', [{ name: 'Hidrografía', items: App.state.hydro.map(h => ({ name: h.name, type: 'line', coords: h.coords, color: 'ffffcc00' })) }]);
    }
  }

  function exportAllTerrainKMZ() {
    const folders = [
      { name: 'Área de Operaciones (AO)', items: App.state.ao.length >= 3 ? [{ name: 'AO', type: 'poly', coords: App.state.ao.map(p => [p.lat, p.lng]), color: 'ff00aaff', fill: '2200aaff' }] : [] },
      { name: 'Relieve', items: App.state.dem ? [{ name: `DEM ${App.state.dem.minElev}-${App.state.dem.maxElev}m`, type: 'poly', coords: App.state.ao.map(p => [p.lat, p.lng]), color: 'ff00ff00', fill: '1100ff00' }] : [] },
      { name: 'Vegetación', items: App.state.veg.map((v, i) => ({ name: `Vegetación ${i+1} (${v.type})`, type: 'poly', coords: v.coords, color: 'ff00cc66', fill: '4400cc66' })) },
      { name: 'Sistema de Transporte', items: App.state.roads.map(r => ({ name: r.name, type: 'line', coords: r.coords, color: 'ff00d4ff' })) },
      { name: 'Hidrografía', items: App.state.hydro.map(h => ({ name: h.name, type: 'line', coords: h.coords, color: 'ffffcc00' })) }
    ];
    downloadKMZ('terreno_general_5_carpetas.kmz', folders);
  }

  function redrawAll() {
    renderAO(); renderVeg(); renderRoads(); renderHydro();
    if (App.state.dem) renderReliefCanvas();
  }

  return { init, redrawAll };
})();
