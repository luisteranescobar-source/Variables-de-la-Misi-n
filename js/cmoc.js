/* js/cmoc.js — Interfaz 3: COC / CMOC con Corredores en franja real, DDAA, Tiro/ZM, Cubiertas/Abrigos y PC */
window.CMOCModule = (() => {
  let initialized = false;
  let tool = 'none'; // 'cm' | 'fire' | 'cover' | 'pc'
  let cmStart = null;
  let reliefLayer = null, aoLayer = null;
  let gCorridors = null, gFires = null, gCovers = null, gPC = null;

  const ECHELONS = {
    batallon: { label: 'Pelotón', minM: 250, maxM: 500 },
    brigada:  { label: 'Compañía', minM: 500, maxM: 1000 },
    division: { label: 'Batallón', minM: 1000, maxM: 3000 }
  };

  function setTool(t, msg) {
    tool = t; cmStart = null;
    const b = document.getElementById('cmocBanner');
    if (t === 'none') b.classList.add('hidden');
    else { b.textContent = msg; b.classList.remove('hidden'); }
  }

  function init() {
    if (!initialized) {
      initialized = true;
      const map = createBaseMap('cmocMap');
      App.maps.cmoc = map;

      // Panes ordenados para que Cubiertas y Abrigos siempre destaquen sobre Relieve
      map.createPane('paneRelief'); map.getPane('paneRelief').style.zIndex = 350;
      map.createPane('paneCover');  map.getPane('paneCover').style.zIndex = 460;
      map.createPane('paneCM');     map.getPane('paneCM').style.zIndex = 480;
      map.createPane('paneFire');   map.getPane('paneFire').style.zIndex = 500;

      gCovers = L.layerGroup().addTo(map);
      gCorridors = L.layerGroup().addTo(map);
      gFires = L.layerGroup().addTo(map);
      gPC = L.layerGroup().addTo(map);

      map.on('click', onMapClick);
      bindUI();
    }
    syncFromTerrain();
    redrawAll();
  }

  function bindUI() {
    bindClick('btnSyncCMOC', () => { syncFromTerrain(); toast('Capas de Terreno sincronizadas', 'ok'); });
    bindClick('btnClearAllCMOC', () => {
      App.state.cmoc.corridors = []; App.state.cmoc.ddaa = [];
      App.state.cmoc.fires = []; App.state.cmoc.killZones = [];
      App.state.cmoc.covers = []; App.state.cmoc.pcs = [];
      redrawAll(); toast('CMOC limpiado por completo', 'info');
    });
    bindClick('btnKMZAllCMOC', exportAllCMOCKMZ);

    // Visibilidad rápida
    const toggleLayer = (chkId, grp) => {
      document.getElementById(chkId).addEventListener('change', (e) => {
        if (!grp) return;
        if (e.target.checked) grp.addTo(App.maps.cmoc); else App.maps.cmoc.removeLayer(grp);
      });
    };
    document.getElementById('visReliefCMOC').addEventListener('change', (e) => {
      if (!reliefLayer) return;
      if (e.target.checked) reliefLayer.addTo(App.maps.cmoc); else App.maps.cmoc.removeLayer(reliefLayer);
    });
    toggleLayer('visCorridors', gCorridors);
    toggleLayer('visFires', gFires);
    toggleLayer('visCover', gCovers);
    toggleLayer('visPC', gPC);

    // Bando
    bindClick('btnSideBlue', () => {
      App.state.cmoc.side = 'blue';
      document.getElementById('btnSideBlue').classList.add('tool-active');
      document.getElementById('btnSideRed').classList.remove('tool-active');
    });
    bindClick('btnSideRed', () => {
      App.state.cmoc.side = 'red';
      document.getElementById('btnSideRed').classList.add('tool-active');
      document.getElementById('btnSideBlue').classList.remove('tool-active');
    });

    // 1. Corredores / DDAA
    bindClick('btnPlaceCM', () => setTool('cm', 'CORREDOR (CM): 1er clic = Inicio, 2do clic = Fin (dirección).'));
    bindClick('btnGroupDDAA', groupDDAA);
    bindClick('btnClearCM', () => { App.state.cmoc.corridors = []; App.state.cmoc.ddaa = []; renderCorridors(); });
    bindClick('btnKMZCM', () => downloadKMZ('cmoc_corredores_ddaa.kmz', [
      { name: 'Corredores (CM)', items: App.state.cmoc.corridors.map((c, i) => ({ name: 'CM-' + (i+1), type: 'poly', coords: c.poly, color: c.side === 'blue' ? 'ffff6600' : 'ff0000ff' })) },
      { name: 'DDAA', items: App.state.cmoc.ddaa.map(d => ({ name: d.name, type: 'poly', coords: d.poly, color: 'ff00ffff' })) }
    ]));

    // 2. Observación, Tiro y Zona de Muerte
    document.getElementById('fireWeapon').addEventListener('change', (e) => {
      document.getElementById('fireRadius').value = e.target.value;
    });
    bindClick('btnDetectPeaks', detectDominantPeaks);
    bindClick('btnPlaceFire', () => setTool('fire', 'CAMPO DE TIRO: Haz clic en el mapa para colocar el alcance.'));
    bindClick('btnClearFire', () => { App.state.cmoc.fires = []; App.state.cmoc.killZones = []; renderFires(); });
    bindClick('btnKMZFire', () => downloadKMZ('cmoc_tiro_zm.kmz', [
      { name: 'Campos de Tiro', items: App.state.cmoc.fires.map((f, i) => ({ name: f.weapon + ' ' + (i+1), type: 'poly', coords: circlePoly(f.lat, f.lng, f.radiusM), color: 'ff0000ff' })) },
      { name: 'Zonas de Muerte', items: App.state.cmoc.killZones.map((z, i) => ({ name: 'Zona de Muerte ' + (i+1), type: 'poly', coords: z.poly, color: 'ff0000aa' })) }
    ]));

    // 3. Cubiertas y Abrigos
    bindClick('btnDetectCover', detectCoverAndConcealment);
    bindClick('btnPlaceCover', () => setTool('cover', 'CUBIERTA/ABRIGO MANUAL: Haz clic en el mapa para marcar la zona.'));
    bindClick('btnClearCover', () => { App.state.cmoc.covers = []; renderCovers(); });
    bindClick('btnKMZCover', () => downloadKMZ('cmoc_cubiertas_abrigos.kmz', [
      { name: 'Cubiertas y Abrigos', items: App.state.cmoc.covers.map(c => ({ name: c.label, type: 'poly', coords: circlePoly(c.lat, c.lng, c.radiusM), color: 'ff00ff88' })) }
    ]));

    // 4. Puntos Críticos
    bindClick('btnSuggestPC', suggestCriticalPoints);
    bindClick('btnAddPCManual', () => setTool('pc', 'PUNTO CRÍTICO: Haz clic en el mapa para ubicar el PC.'));
    bindClick('btnClearPC', () => { App.state.cmoc.pcs = []; renderPCs(); });
    bindClick('btnKMZPC', () => downloadKMZ('cmoc_puntos_criticos.kmz', [
      { name: 'Puntos Críticos', items: App.state.cmoc.pcs.map(p => ({ name: `PC-${p.num} ${p.name}`, desc: p.desc, type: 'point', lat: p.lat, lng: p.lng })) }
    ]));
  }

  function syncFromTerrain() {
    const map = App.maps.cmoc;
    if (!map) return;
    if (aoLayer) { map.removeLayer(aoLayer); aoLayer = null; }
    if (reliefLayer) { map.removeLayer(reliefLayer); reliefLayer = null; }
    if (App.state.ao.length >= 3) {
      aoLayer = L.polygon(App.state.ao.map(p => [p.lat, p.lng]), { color: '#f59e0b', weight: 2, dashArray: '5,5', fillOpacity: 0.03 }).addTo(map);
      map.fitBounds(aoLayer.getBounds(), { padding: [24, 24] });
    }
    if (App.state.reliefDataUrl && App.state.dem) {
      reliefLayer = L.imageOverlay(App.state.reliefDataUrl, App.state.dem.bounds, { opacity: 0.55, pane: 'paneRelief' }).addTo(map);
    }
  }

  function onMapClick(e) {
    const { lat, lng } = e.latlng;
    if (tool === 'cm') {
      if (!cmStart) {
        cmStart = { lat, lng };
        document.getElementById('cmocBanner').textContent = 'CORREDOR (CM): Ahora haz clic en el punto FINAL (dirección).';
      } else {
        createCorridor(cmStart, { lat, lng });
        setTool('none');
      }
    } else if (tool === 'fire') {
      const r = parseFloat(document.getElementById('fireRadius').value) || 1000;
      const wSel = document.getElementById('fireWeapon');
      const weapon = wSel.options[wSel.selectedIndex].text.split('(')[0].trim();
      App.state.cmoc.fires.push({ id: Date.now(), side: App.state.cmoc.side, weapon, radiusM: r, lat, lng });
      computeKillZones();
      renderFires();
      setTool('none');
    } else if (tool === 'cover') {
      const kind = document.getElementById('coverType').value;
      const label = kind === 'abrigo' ? 'ABRIGO (Fuego)' : (kind === 'cubierta_buena' ? 'CUBIERTA BUENA' : 'CUBIERTA PARCIAL');
      App.state.cmoc.covers.push({ id: Date.now(), kind, label, lat, lng, radiusM: 220 });
      renderCovers();
      setTool('none');
    } else if (tool === 'pc') {
      const num = App.state.cmoc.pcs.length + 1;
      App.state.cmoc.pcs.push({ id: Date.now(), num, name: 'Terreno Clave ' + num, desc: 'Punto Crítico manual (ME 1-132).', lat, lng });
      renderPCs();
      setTool('none');
    }
  }

  /* Construye polígono de flecha en escala real (metros) */
  function buildArrowPoly(a, b, widthM) {
    const dx = (b.lng - a.lng) * Math.cos(a.lat * Math.PI / 180) * 111320;
    const dy = (b.lat - a.lat) * 111320;
    const len = Math.max(100, Math.sqrt(dx * dx + dy * dy));
    const ux = dx / len, uy = dy / len;
    const px = -uy, py = ux;
    const halfW = widthM / 2;
    const headLen = Math.min(len * 0.28, widthM * 0.8);
    const toLL = (x, y) => [a.lat + y / 111320, a.lng + x / (111320 * Math.cos(a.lat * Math.PI / 180))];
    return [
      toLL(px * halfW, py * halfW),
      toLL(ux * (len - headLen) + px * halfW, uy * (len - headLen) + py * halfW),
      toLL(ux * (len - headLen) + px * (halfW * 1.45), uy * (len - headLen) + py * (halfW * 1.45)),
      toLL(ux * len, uy * len),
      toLL(ux * (len - headLen) - px * (halfW * 1.45), uy * (len - headLen) - py * (halfW * 1.45)),
      toLL(ux * (len - headLen) - px * halfW, uy * (len - headLen) - py * halfW),
      toLL(-px * halfW, -py * halfW)
    ];
  }

  function createCorridor(start, end) {
    const echKey = document.getElementById('cmEchelon').value;
    const ech = ECHELONS[echKey];
    let widthM = ech.maxM;

    // Ajuste dinámico según pendientes impeditivas del DEM en el punto medio
    if (App.state.dem) {
      const midLat = (start.lat + end.lat) / 2, midLng = (start.lng + end.lng) / 2;
      const { bounds, width: W, height: H, slopes } = App.state.dem;
      const x = Math.floor(((midLng - bounds.getWest()) / (bounds.getEast() - bounds.getWest())) * W);
      const y = Math.floor(((bounds.getNorth() - midLat) / (bounds.getNorth() - bounds.getSouth())) * H);
      if (x >= 0 && x < W && y >= 0 && y < H) {
        const s = slopes[y * W + x];
        if (s > 35) widthM = Math.round(ech.minM * 0.75);
        else if (s > 20) widthM = Math.round((ech.minM + ech.maxM) / 2);
      }
    }

    const narrow = widthM < ech.minM;
    document.getElementById('cmWidthStatus').textContent = narrow
      ? `⚠ Estrecho (${widthM}m < mín ${ech.minM}m). Sugerencia: bajar escalón.`
      : `✓ Corredor ${ech.label}: ancho efectivo ${widthM}m.`;

    const poly = buildArrowPoly(start, end, widthM);
    App.state.cmoc.corridors.push({
      id: Date.now(), side: App.state.cmoc.side, echelon: ech.label,
      start, end, widthM, minM: ech.minM, narrow, poly, selected: true
    });
    renderCorridors();
  }

  function groupDDAA() {
    const sel = App.state.cmoc.corridors.filter(c => c.selected);
    if (sel.length < 2) return toast('Selecciona al menos 2 Corredores (CM) para agrupar en DDAA', 'warn');
    const avgStart = { lat: sel.reduce((s, c) => s + c.start.lat, 0) / sel.length, lng: sel.reduce((s, c) => s + c.start.lng, 0) / sel.length };
    const avgEnd = { lat: sel.reduce((s, c) => s + c.end.lat, 0) / sel.length, lng: sel.reduce((s, c) => s + c.end.lng, 0) / sel.length };
    const widthM = Math.max(...sel.map(c => c.widthM)) * 1.8;
    const poly = buildArrowPoly(avgStart, avgEnd, widthM);
    const num = App.state.cmoc.ddaa.length + 1;
    App.state.cmoc.ddaa.push({ id: Date.now(), side: sel[0].side, name: 'D-' + num, poly });
    renderCorridors();
    toast(`Dirección de Aproximación D-${num} creada`, 'ok');
  }

  function renderCorridors() {
    if (!gCorridors) return;
    gCorridors.clearLayers();
    const cms = App.state.cmoc.corridors, ddaas = App.state.cmoc.ddaa;
    document.getElementById('badgeCM').textContent = `${cms.length} CM / ${ddaas.length} DDAA`;

    const list = document.getElementById('cmList');
    list.innerHTML = '';
    cms.forEach((c, i) => {
      const col = c.narrow ? '#ef4444' : (c.side === 'blue' ? '#3b82f6' : '#ef4444');
      L.polygon(c.poly, {
        pane: 'paneCM', color: col, weight: 2.5,
        dashArray: c.narrow ? '6,4' : null, fillColor: col, fillOpacity: 0.28
      }).bindTooltip(`CM-${i+1} (${c.echelon} · ${c.widthM}m)`).addTo(gCorridors);

      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" ${c.selected ? 'checked' : ''} /> CM-${i+1} (${c.widthM}m)</label>`;
      row.querySelector('input').onchange = (e) => { c.selected = e.target.checked; };
      list.appendChild(row);
    });

    ddaas.forEach(d => {
      const col = d.side === 'blue' ? '#60a5fa' : '#f87171';
      L.polygon(d.poly, { pane: 'paneCM', color: col, weight: 3.5, dashArray: '10,6', fillOpacity: 0.1 })
        .bindTooltip(d.name, { permanent: true, direction: 'center', className: 'cmoc-label' }).addTo(gCorridors);
    });
  }

  function circlePoly(lat, lng, radiusM, steps = 28) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * 2 * Math.PI;
      const dLat = (radiusM * Math.cos(ang)) / 111320;
      const dLng = (radiusM * Math.sin(ang)) / (111320 * Math.cos(lat * Math.PI / 180));
      pts.push([lat + dLat, lng + dLng]);
    }
    return pts;
  }

  function detectDominantPeaks() {
    if (!App.state.dem) return toast('Primero calcula el Relieve (DEM) en la pestaña Terreno', 'warn');
    const { grid, width: W, height: H, bounds } = App.state.dem;
    const peaks = [];
    for (let y = 8; y < H - 8; y += 14) {
      for (let x = 8; x < W - 8; x += 14) {
        const elev = grid[y * W + x];
        const lat = bounds.getNorth() - (y / H) * (bounds.getNorth() - bounds.getSouth());
        const lng = bounds.getWest() + (x / W) * (bounds.getEast() - bounds.getWest());
        peaks.push({ elev, lat, lng });
      }
    }
    peaks.sort((a, b) => b.elev - a.elev);
    peaks.slice(0, 3).forEach(p => {
      L.circleMarker([p.lat, p.lng], { radius: 6, color: '#c084fc', fillColor: '#a855f7', fillOpacity: 1 })
        .bindTooltip(`▲ Cota ${Math.round(p.elev)}m`, { permanent: true, direction: 'top', className: 'cmoc-label' }).addTo(gFires);
    });
    toast('3 Cotas Dominantes detectadas en el mapa', 'ok');
  }

  function computeKillZones() {
    const fires = App.state.cmoc.fires;
    const zms = [];
    for (let i = 0; i < fires.length; i++) {
      for (let j = i + 1; j < fires.length; j++) {
        const a = fires[i], b = fires[j];
        const d = distMeters(a, b);
        if (d < a.radiusM + b.radiusM) {
          const midLat = (a.lat + b.lat) / 2, midLng = (a.lng + b.lng) / 2;
          const r = Math.max(120, Math.min(a.radiusM, b.radiusM, (a.radiusM + b.radiusM - d) / 2));
          zms.push({ id: Date.now() + i + j, poly: circlePoly(midLat, midLng, r, 18) });
        }
      }
    }
    App.state.cmoc.killZones = zms;
  }

  function renderFires() {
    if (!gFires) return;
    gFires.clearLayers();
    const fires = App.state.cmoc.fires, zms = App.state.cmoc.killZones;
    document.getElementById('badgeFire').textContent = `${fires.length} CT / ${zms.length} ZM`;
    fires.forEach(f => {
      const col = f.side === 'blue' ? '#38bdf8' : '#ef4444';
      L.circle([f.lat, f.lng], { pane: 'paneFire', radius: f.radiusM, color: col, weight: 2, fillColor: col, fillOpacity: 0.14 })
        .bindTooltip(`${f.weapon} (${f.radiusM}m)`).addTo(gFires);
    });
    zms.forEach((z, idx) => {
      L.polygon(z.poly, { pane: 'paneFire', color: '#dc2626', weight: 2.5, fillColor: '#991b1b', fillOpacity: 0.45 })
        .bindTooltip(`☠ ZONA DE MUERTE ${idx+1}`, { permanent: true, direction: 'center', className: 'cmoc-label' }).addTo(gFires);
    });
  }

  function detectCoverAndConcealment() {
    let added = 0;
    // Cubiertas desde Vegetación manual
    App.state.veg.forEach(v => {
      const c = L.polygon(v.coords).getBounds().getCenter();
      App.state.cmoc.covers.push({
        id: Date.now() + added,
        kind: v.type === 'impeditive' ? 'cubierta_buena' : 'cubierta_parcial',
        label: v.type === 'impeditive' ? '🌿 CUBIERTA BUENA (Aérea)' : '🌿 CUBIERTA PARCIAL',
        lat: c.lat, lng: c.lng, radiusM: 240
      });
      added++;
    });
    // Abrigos desde depresiones/quebradas del DEM
    if (App.state.dem) {
      const { grid, width: W, height: H, bounds } = App.state.dem;
      const lows = [];
      for (let y = 12; y < H - 12; y += 20) {
        for (let x = 12; x < W - 12; x += 20) {
          const elev = grid[y * W + x];
          const lat = bounds.getNorth() - (y / H) * (bounds.getNorth() - bounds.getSouth());
          const lng = bounds.getWest() + (x / W) * (bounds.getEast() - bounds.getWest());
          lows.push({ elev, lat, lng });
        }
      }
      lows.sort((a, b) => a.elev - b.elev);
      lows.slice(0, 3).forEach(p => {
        App.state.cmoc.covers.push({ id: Date.now() + added, kind: 'abrigo', label: '🛡 ABRIGO (Contrapendiente)', lat: p.lat, lng: p.lng, radiusM: 220 });
        added++;
      });
    }
    renderCovers();
    toast(added ? `Detectadas ${added} zonas de Cubierta/Abrigo` : 'Agrega Vegetación o calcula DEM primero (o usa Marcar Manual)', added ? 'ok' : 'warn');
  }

  function renderCovers() {
    if (!gCovers) return;
    gCovers.clearLayers();
    document.getElementById('badgeCover').textContent = App.state.cmoc.covers.length + ' zonas';
    App.state.cmoc.covers.forEach(c => {
      const isAbrigo = c.kind === 'abrigo';
      const col = isAbrigo ? '#f59e0b' : '#10b981';
      L.circle([c.lat, c.lng], {
        pane: 'paneCover', radius: c.radiusM, color: col, weight: 3,
        dashArray: isAbrigo ? null : '6,4', fillColor: col, fillOpacity: 0.35
      }).bindTooltip(c.label, { permanent: true, direction: 'center', className: 'cmoc-label' }).addTo(gCovers);
    });
  }

  function suggestCriticalPoints() {
    if (!App.state.dem) return toast('Calcula el Relieve (DEM) primero o usa + PC Manual', 'warn');
    const { grid, width: W, height: H, bounds } = App.state.dem;
    let best = { elev: -99999, lat: 0, lng: 0 };
    for (let y = 10; y < H - 10; y += 6) {
      for (let x = 10; x < W - 10; x += 6) {
        if (grid[y * W + x] > best.elev) {
          best = {
            elev: grid[y * W + x],
            lat: bounds.getNorth() - (y / H) * (bounds.getNorth() - bounds.getSouth()),
            lng: bounds.getWest() + (x / W) * (bounds.getEast() - bounds.getWest())
          };
        }
      }
    }
    const num = App.state.cmoc.pcs.length + 1;
    App.state.cmoc.pcs.push({
      id: Date.now(), num, name: `Cota ${Math.round(best.elev)}m`,
      desc: 'Altura dominante con control de observación y fuegos sobre el AO (ME 1-132).',
      lat: best.lat, lng: best.lng
    });
    renderPCs();
    toast('Punto Crítico sugerido (arrastrable en el mapa)', 'ok');
  }

  function renderPCs() {
    if (!gPC) return;
    gPC.clearLayers();
    const pcs = App.state.cmoc.pcs;
    document.getElementById('badgePC').textContent = pcs.length + ' PC';
    const list = document.getElementById('pcList');
    list.innerHTML = '';
    pcs.forEach((p, idx) => {
      const icon = L.divIcon({ className: '', html: `<div class="pc-marker">${p.num}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
      const m = L.marker([p.lat, p.lng], { icon, draggable: true }).bindPopup(`<b>PC-${p.num}: ${p.name}</b><br>${p.desc}`).addTo(gPC);
      m.on('dragend', () => { const ll = m.getLatLng(); p.lat = ll.lat; p.lng = ll.lng; });

      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `<span><b>PC-${p.num}</b> ${p.name}</span>`;
      const del = document.createElement('button');
      del.className = 'btn btn-red'; del.style.padding = '2px 6px'; del.textContent = '×';
      del.onclick = () => { App.state.cmoc.pcs.splice(idx, 1); renderPCs(); };
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  function exportAllCMOCKMZ() {
    const m = App.state.cmoc;
    downloadKMZ('cmoc_general_6_carpetas.kmz', [
      { name: 'Corredores de Movilidad (CM)', items: m.corridors.map((c, i) => ({ name: `CM-${i+1} (${c.widthM}m)`, type: 'poly', coords: c.poly, color: c.side === 'blue' ? 'ffff6600' : 'ff0000ff' })) },
      { name: 'Direcciones de Aproximación (DDAA)', items: m.ddaa.map(d => ({ name: d.name, type: 'poly', coords: d.poly, color: 'ff00ffff' })) },
      { name: 'Observación y Campos de Tiro', items: m.fires.map((f, i) => ({ name: `${f.weapon} ${i+1}`, type: 'poly', coords: circlePoly(f.lat, f.lng, f.radiusM), color: 'ff0000ff' })) },
      { name: 'Zonas de Muerte', items: m.killZones.map((z, i) => ({ name: `Zona de Muerte ${i+1}`, type: 'poly', coords: z.poly, color: 'ff0000aa' })) },
      { name: 'Cubiertas y Abrigos', items: m.covers.map(c => ({ name: c.label, type: 'poly', coords: circlePoly(c.lat, c.lng, c.radiusM), color: 'ff00ff88' })) },
      { name: 'Puntos Críticos', items: m.pcs.map(p => ({ name: `PC-${p.num} ${p.name}`, desc: p.desc, type: 'point', lat: p.lat, lng: p.lng })) }
    ]);
  }

  function redrawAll() {
    renderCorridors(); renderFires(); renderCovers(); renderPCs();
  }

  return { init, redrawAll };
})();
