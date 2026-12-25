// =========================================================================
// CMOC.JS — Interfaz 3: COC / CMOC Doctrinal (ME 1-132) — v8
// - Corredores de Movilidad (>——<) a escala real con magnitud en el centro
// - DDAA como flecha hueca envolvente de 2+ corredores
// - Observación y Campos de Tiro: Líneas de fe (crestas), cotas arrastrables y Viewshed real (DEM)
// - Cubiertas y Abrigos: Abrigos por línea de vista invertida + Cubiertas de vegetación
// =========================================================================

function initCMOCMap() {
  if (state.cmocMap) { refreshMapSize(state.cmocMap); return; }
  const c = getAOCenter(), layers = createBaseLayers();
  const map = L.map('cmocMap', { center: [c.lat, c.lng], zoom: 12, layers: [layers.defaultLayer] });
  L.control.layers(layers.baseMaps, layers.overlays, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

  state.cmocGroups = {
    base: L.layerGroup().addTo(map),
    cm: L.layerGroup().addTo(map),
    ddaa: L.layerGroup().addTo(map),
    ridges: L.layerGroup().addTo(map),
    peaks: L.layerGroup().addTo(map),
    fire: L.layerGroup().addTo(map),
    kill: L.layerGroup().addTo(map),
    shelter: L.layerGroup().addTo(map),
    cover: L.layerGroup().addTo(map),
    pc: L.layerGroup().addTo(map)
  };

  map.on('mousemove', (e) => {
    if (state.cmocMode === 'cm_start' || state.cmocMode === 'cm_end') {
      updateCMPreview(e.latlng.lat, e.latlng.lng);
    }
  });

  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    if (state.cmocMode === 'cm_start') {
      state.cmStartPt = { lat, lng };
      state.cmocMode = 'cm_end';
      document.getElementById('cmocBanner').textContent = 'CORREDOR (CM): Clic en el punto destino para fijar longitud y orientación';
    } else if (state.cmocMode === 'cm_end') {
      finalizeCM(state.cmStartPt, { lat, lng });
    } else if (state.cmocMode === 'fire') {
      placeFireViewshed(lat, lng);
    } else if (state.cmocMode === 'shelter_obs') {
      placeShelterOrigin(lat, lng);
      setCMOCMode('none');
    } else if (state.cmocMode === 'cover_manual') {
      placeCoverManual(lat, lng);
    } else if (state.cmocMode === 'pc') {
      addPC(lat, lng, `PC-${state.pcItems.length + 1}`, 'Terreno clave agregado manualmente');
      setCMOCMode('none');
    }
  });

  state.cmocMap = map;
  attachResizeObserver('cmocMap', () => state.cmocMap);
  syncCMOCBaseObstacles();
  refreshMapSize(map);
}

function attachCmocEraser(layer, onDelete, itemName) {
  layer.on('contextmenu', (e) => {
    if (e.originalEvent) e.originalEvent.preventDefault();
    L.DomEvent.stopPropagation(e);
    onDelete();
    showToast(`Eliminado: ${itemName}`, 'info');
  });
  layer.on('click', (e) => {
    if (state.cmocMode === 'erase') {
      L.DomEvent.stopPropagation(e);
      onDelete();
      showToast(`Eliminado: ${itemName}`, 'info');
    }
  });
}

function setCMOCMode(mode) {
  state.cmocMode = (state.cmocMode === mode) ? 'none' : mode;
  const mapEl = document.getElementById('cmocMap'), banner = document.getElementById('cmocBanner');
  ['btnPlaceCM', 'btnPlaceFire', 'btnPlaceShelterObs', 'btnPlaceCoverManual', 'btnPlacePC', 'btnEraseCMOC']
    .forEach(id => document.getElementById(id)?.classList.remove('tool-active'));
  if (state.cmPreviewLayer && state.cmocMap) { state.cmocMap.removeLayer(state.cmPreviewLayer); state.cmPreviewLayer = null; }
  state.cmStartPt = null;

  if (state.cmocMode === 'none') {
    mapEl.classList.remove('cursor-crosshair');
    banner.classList.add('hidden');
  } else {
    mapEl.classList.add('cursor-crosshair');
    banner.classList.remove('hidden');
    const mapBtn = {
      cm_start: 'btnPlaceCM', fire: 'btnPlaceFire', shelter_obs: 'btnPlaceShelterObs',
      cover_manual: 'btnPlaceCoverManual', pc: 'btnPlacePC', erase: 'btnEraseCMOC'
    };
    const texts = {
      cm_start: 'CORREDOR (CM): Clic en el inicio del corredor (ancho dinámico en vivo)',
      fire: 'OBSERVACIÓN / CAMPO DE TIRO: Clic en una cota o punto del mapa (cálculo real con DEM)',
      shelter_obs: 'ABRIGOS (LÍNEA DE VISTA INVERTIDA): Clic en el punto de observación/fuego enemigo',
      cover_manual: 'CUBIERTA MANUAL: Clic en el mapa para marcar área de cubierta',
      pc: 'PUNTO CRÍTICO: Clic en el mapa para ubicar el Terreno Clave',
      erase: 'MODO BORRADOR CMOC: Clic sobre cualquier elemento para eliminarlo'
    };
    document.getElementById(mapBtn[state.cmocMode])?.classList.add('tool-active');
    banner.textContent = texts[state.cmocMode];
  }
}

function syncCMOCBaseObstacles() {
  if (!state.cmocMap || !state.cmocGroups) return;
  state.cmocGroups.base.clearLayers();
  if (state.vertices.length >= 3) {
    const poly = L.polygon(state.vertices.map(v => [v.lat, v.lng]), { color: '#f59e0b', weight: 2, dashArray: '6,5', fillOpacity: 0.04 }).addTo(state.cmocGroups.base);
    state.cmocMap.fitBounds(poly.getBounds(), { padding: [25, 25] });
  }
  if (state.reliefDataUrl && state.dem) {
    L.imageOverlay(state.reliefDataUrl, [[state.dem.bounds.south, state.dem.bounds.west], [state.dem.bounds.north, state.dem.bounds.east]], { opacity: 0.52 }).addTo(state.cmocGroups.base);
  }
  state.vegPolys.forEach(v => L.polygon(v.coords.map(p => [p.lat, p.lng]), { color: '#65a30d', weight: 1.5, fillOpacity: 0.25 }).addTo(state.cmocGroups.base));
  state.hydroData.forEach(h => L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: '#00e5ff', weight: 2.5 }).addTo(state.cmocGroups.base));
}

// =========================================================================
// UTILIDADES GEOMÉTRICAS EN METROS (LOCAL ENU)
// =========================================================================
function offsetLatLngM(lat, lng, dxEastM, dyNorthM) {
  const dLat = dyNorthM / 111320;
  const dLng = dxEastM / (111320 * Math.cos(lat * Math.PI / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}

function latLngDeltaM(p1, p2) {
  const midLat = (p1.lat + p2.lat) / 2;
  return {
    dx: (p2.lng - p1.lng) * 111320 * Math.cos(midLat * Math.PI / 180),
    dy: (p2.lat - p1.lat) * 111320
  };
}

// Construye la geometría doctrinal >——< a escala real en metros
function buildCorridorGeometry(start, end, widthM) {
  const { dx, dy } = latLngDeltaM(start, end);
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / len, uy = dy / len;       // vector unitario eje
  const px = -uy, py = ux;                  // vector unitario perpendicular
  const halfW = widthM / 2;
  const forkDepth = Math.min(len * 0.22, Math.max(120, halfW * 0.65));

  // Horquilla inicio (>): sale hacia atrás y se abre a widthM de punta a punta
  const sTop = offsetLatLngM(start.lat, start.lng, -ux * forkDepth + px * halfW, -uy * forkDepth + py * halfW);
  const sBot = offsetLatLngM(start.lat, start.lng, -ux * forkDepth - px * halfW, -uy * forkDepth - py * halfW);

  // Horquilla fin (<): sale hacia adelante y se abre a widthM de punta a punta
  const eTop = offsetLatLngM(end.lat, end.lng, ux * forkDepth + px * halfW, uy * forkDepth + py * halfW);
  const eBot = offsetLatLngM(end.lat, end.lng, ux * forkDepth - px * halfW, uy * forkDepth - py * halfW);

  const mid = { lat: (start.lat + end.lat) / 2, lng: (start.lng + end.lng) / 2 };
  const angleDeg = Math.atan2(dx, dy) * 180 / Math.PI; // rumbo geográfico

  return {
    axis: [start, end],
    forkStart: [sTop, start, sBot],
    forkEnd: [eTop, end, eBot],
    mid,
    angleDeg
  };
}

// Construye la flecha hueca envolvente para DDAA que encierra 2+ corredores
function buildDdaaArrowPolygon(corridors) {
  // Dirección promedio de los corredores
  let sumDx = 0, sumDy = 0, sumLat = 0, sumLng = 0, cnt = 0;
  corridors.forEach(c => {
    const d = latLngDeltaM(c.start, c.end);
    sumDx += d.dx; sumDy += d.dy;
    sumLat += c.start.lat + c.end.lat; sumLng += c.start.lng + c.end.lng; cnt += 2;
  });
  const origin = { lat: sumLat / cnt, lng: sumLng / cnt };
  const mag = Math.sqrt(sumDx * sumDx + sumDy * sumDy) || 1;
  const ux = sumDx / mag, uy = sumDy / mag;
  const px = -uy, py = ux;

  // Proyectar todos los vértices de horquillas de todos los corredores en (u, p)
  let minU = Infinity, maxU = -Infinity, minP = Infinity, maxP = -Infinity;
  corridors.forEach(c => {
    const g = buildCorridorGeometry(c.start, c.end, c.widthM);
    [...g.forkStart, ...g.forkEnd].forEach(pt => {
      const d = latLngDeltaM(origin, pt);
      const u = d.dx * ux + d.dy * uy;
      const p = d.dx * px + d.dy * py;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (p < minP) minP = p; if (p > maxP) maxP = p;
    });
  });

  const padSide = 180;
  const padBack = 160;
  const halfShaft = Math.max(350, (maxP - minP) / 2 + padSide);
  const centerP = (minP + maxP) / 2;
  const shaftStartU = minU - padBack;
  const headBaseU = maxU + 120;
  const headTipU = headBaseU + Math.max(450, halfShaft * 1.1);
  const headHalfW = halfShaft * 1.38;

  const toLL = (u, p) => offsetLatLngM(origin.lat, origin.lng, ux * u + px * p, uy * u + py * p);

  // Contorno de flecha abierta por atrás (como en el boceto del usuario)
  const outline = [
    toLL(shaftStartU, centerP + halfShaft),
    toLL(headBaseU,   centerP + halfShaft),
    toLL(headBaseU,   centerP + headHalfW),
    toLL(headTipU,    centerP),
    toLL(headBaseU,   centerP - headHalfW),
    toLL(headBaseU,   centerP - halfShaft),
    toLL(shaftStartU, centerP - halfShaft)
  ];
  const tip = toLL(headTipU, centerP);
  return { outline, tip };
}

// =========================================================================
// 1. CORREDORES DE MOVILIDAD (CM) Y DDAA
// =========================================================================
function computeDynamicWidthM(lat, lng) {
  const spec = ECHELON_SPECS[document.getElementById('selEchelon').value];
  if (!state.dem) return { widthM: spec.maxW, valid: true, spec };
  const th = FORCE_THRESHOLDS[state.force];
  let freeRadius = spec.maxW / 2;
  const degPerM = 1 / 111320;
  for (let dist = 100; dist <= spec.maxW / 2; dist += 100) {
    let hit = false;
    for (let ang = 0; ang < 360; ang += 45) {
      const r = ang * Math.PI / 180;
      const s = sampleDEMAt(lat + Math.cos(r) * dist * degPerM, lng + Math.sin(r) * dist * degPerM);
      if (s && s.slope >= th.imped) { hit = true; break; }
    }
    if (hit) { freeRadius = Math.max(50, dist - 50); break; }
  }
  const w = Math.min(spec.maxW, Math.round(freeRadius * 2));
  return { widthM: w, valid: w >= spec.minW, spec };
}

function updateCMPreview(lat, lng) {
  const { widthM, valid, spec } = computeDynamicWidthM(lat, lng);
  if (state.cmPreviewLayer) state.cmocMap.removeLayer(state.cmPreviewLayer);
  const col = valid ? (state.cmocSide === 'blue' ? '#3b82f6' : '#ef4444') : '#f43f5e';
  const grp = L.layerGroup();

  if (state.cmStartPt) {
    const geom = buildCorridorGeometry(state.cmStartPt, { lat, lng }, widthM);
    L.polyline(geom.axis.map(p => [p.lat, p.lng]), { color: col, weight: 3, dashArray: '6,4' }).addTo(grp);
    L.polyline(geom.forkStart.map(p => [p.lat, p.lng]), { color: col, weight: 3 }).addTo(grp);
    L.polyline(geom.forkEnd.map(p => [p.lat, p.lng]), { color: col, weight: 3 }).addTo(grp);
  } else {
    L.circle([lat, lng], { radius: widthM / 2, color: col, weight: 2, dashArray: '4,4', fillOpacity: 0.14 }).addTo(grp);
  }
  state.cmPreviewLayer = grp.addTo(state.cmocMap);

  const st = document.getElementById('cmWidthStatus');
  st.textContent = valid ? `Ancho libre: ${widthM} m (${spec.cm} [${spec.sym}]: ${spec.minW}–${spec.maxW} m)` : `Estrecho (${widthM} m < mín ${spec.minW} m). Baja de escalón.`;
  st.className = `text-[11px] font-mono-tac bg-obsidian-950 border rounded-lg px-2.5 py-1.5 ${valid ? 'text-emerald-300 border-slate-800' : 'text-rose-300 border-rose-500/60'}`;
}

function finalizeCM(start, end) {
  const { widthM, spec } = computeDynamicWidthM((start.lat + end.lat) / 2, (start.lng + end.lng) / 2);
  state.cmItems.push({
    id: 'cm_' + Date.now(),
    name: `CM-${state.cmItems.length + 1} (${spec.cm})`,
    sym: spec.sym,
    side: state.cmocSide,
    echelon: spec.cm,
    start, end, widthM, selected: true
  });
  setCMOCMode('none');
  renderCMAndDDAA();
  showToast(`Corredor ${spec.cm} (${widthM} m) trazado.`, 'success');
}

function groupSelectedDDAA() {
  const sel = state.cmItems.filter(c => c.selected);
  if (sel.length < 2) return showToast('Selecciona al menos 2 Corredores para agrupar en DDAA.', 'warn');
  const arrow = buildDdaaArrowPolygon(sel);
  state.ddaaItems.push({
    id: 'ddaa_' + Date.now(),
    name: `D-${state.ddaaItems.length + 1}`,
    side: sel[0].side,
    outline: arrow.outline,
    tip: arrow.tip,
    cmIds: sel.map(c => c.id)
  });
  renderCMAndDDAA();
  showToast(`Dirección de Aproximación D-${state.ddaaItems.length} generada envolviendo ${sel.length} corredores.`, 'success');
}

function renderCMAndDDAA() {
  if (!state.cmocGroups) return;
  state.cmocGroups.cm.clearLayers();
  state.cmocGroups.ddaa.clearLayers();

  // Corredores (>——<) con magnitud en el centro
  state.cmItems.forEach((c, idx) => {
    const col = c.side === 'blue' ? '#3b82f6' : '#ef4444';
    const g = buildCorridorGeometry(c.start, c.end, c.widthM);
    const delFn = () => { state.cmItems.splice(idx, 1); renderCMAndDDAA(); };

    const lAxis = L.polyline(g.axis.map(p => [p.lat, p.lng]), { color: col, weight: 3.2, opacity: 0.95 })
      .bindTooltip(`${c.name} [${c.sym || '|'}] | Ancho: ${c.widthM} m (Clic der. borrar)`).addTo(state.cmocGroups.cm);
    const lS = L.polyline(g.forkStart.map(p => [p.lat, p.lng]), { color: col, weight: 3.2, opacity: 0.95 }).addTo(state.cmocGroups.cm);
    const lE = L.polyline(g.forkEnd.map(p => [p.lat, p.lng]), { color: col, weight: 3.2, opacity: 0.95 }).addTo(state.cmocGroups.cm);
    attachCmocEraser(lAxis, delFn, c.name);
    attachCmocEraser(lS, delFn, c.name);
    attachCmocEraser(lE, delFn, c.name);

    // Símbolo de magnitud en el centro del eje
    const symMarker = L.marker([g.mid.lat, g.mid.lng], {
      icon: L.divIcon({
        className: '',
        html: `<div style="background:#090e1a;border:1.5px solid ${col};color:#fff;padding:1px 6px;border-radius:4px;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.8);">${c.sym || '|'}</div>`,
        iconSize: [28, 20], iconAnchor: [14, 10]
      })
    }).addTo(state.cmocGroups.cm);
    attachCmocEraser(symMarker, delFn, c.name);
  });

  // DDAA (Flecha hueca envolvente)
  state.ddaaItems.forEach((d, idx) => {
    const col = d.side === 'blue' ? '#2563eb' : '#dc2626';
    const delFn = () => { state.ddaaItems.splice(idx, 1); renderCMAndDDAA(); };
    if (d.outline && d.outline.length >= 4) {
      const l = L.polyline(d.outline.map(p => [p.lat, p.lng]), { color: col, weight: 4.5, opacity: 0.92 })
        .bindTooltip(`DDAA ${d.name} (${d.cmIds?.length || 2} CM) (Clic der. borrar)`).addTo(state.cmocGroups.ddaa);
      attachCmocEraser(l, delFn, `DDAA ${d.name}`);
      if (d.tip) {
        const tm = L.marker([d.tip.lat, d.tip.lng], {
          icon: L.divIcon({
            className: '',
            html: `<div class="px-2 py-0.5 rounded bg-obsidian-950 border-2 ${d.side === 'blue' ? 'border-blue-400 text-blue-300' : 'border-rose-400 text-rose-300'} font-mono-tac text-[11px] font-extrabold">${d.name}</div>`,
            iconSize: [42, 22], iconAnchor: [21, 11]
          })
        }).addTo(state.cmocGroups.ddaa);
        attachCmocEraser(tm, delFn, `DDAA ${d.name}`);
      }
    }
  });

  const list = document.getElementById('cmList');
  list.innerHTML = !state.cmItems.length ? '<div class="text-center italic py-1 text-slate-500">Sin Corredores</div>' : state.cmItems.map((c, i) => `
    <label class="flex items-center justify-between bg-obsidian-900 px-2 py-1 rounded cursor-pointer">
      <span class="flex items-center gap-1.5"><input type="checkbox" ${c.selected ? 'checked' : ''} onchange="toggleCMSelect(${i}, this.checked)" class="accent-amber-400" /><span class="${c.side === 'blue' ? 'text-blue-300' : 'text-rose-300'} font-semibold">${c.name} [${c.sym || '|'}]</span></span>
      <span class="font-mono-tac text-[10px]">${c.widthM}m</span>
    </label>`).join('');
  updateCOCBadges();
}
window.toggleCMSelect = function(i, val) { if (state.cmItems[i]) state.cmItems[i].selected = val; };

// =========================================================================
// 2. OBSERVACIÓN Y CAMPOS DE TIRO (LÍNEAS DE FE, COTAS MÓVILES Y VIEWSHED)
// =========================================================================
function detectPeaks() {
  if (!state.dem) return showToast('Ejecuta "Analizar Relieve (DEM)" en la pestaña Terreno primero.', 'warn');
  const { width: W, height: H, bounds, elev } = state.dem;
  const step = Math.max(4, Math.floor(Math.min(W, H) / 28));
  const candidates = [];

  for (let y = step; y < H - step; y += step) {
    const lat = bounds.north - (y / H) * (bounds.north - bounds.south);
    for (let x = step; x < W - step; x += step) {
      const lng = bounds.west + (x / W) * (bounds.east - bounds.west);
      if (pointInPolygon(lat, lng, state.vertices)) {
        candidates.push({ lat, lng, elev: elev[y * W + x], x, y });
      }
    }
  }
  candidates.sort((a, b) => b.elev - a.elev);
  state.peaks = [];
  for (const c of candidates) {
    if (state.peaks.every(p => haversineM(p.lat, p.lng, c.lat, c.lng) > 650)) {
      state.peaks.push({ lat: c.lat, lng: c.lng, elev: c.elev });
      if (state.peaks.length >= 6) break;
    }
  }

  // Trazar Líneas de Fe (Crestas) locales desde cada cota dominante siguiendo la divisoria de aguas
  state.ridgeLines = [];
  state.peaks.forEach(pk => {
    const line = traceRidgeFromPeak(pk.lat, pk.lng);
    if (line.length >= 2) state.ridgeLines.push(line);
  });

  renderPeaksAndRidges();
  showToast(`${state.peaks.length} cotas dominantes (arrastrables) y ${state.ridgeLines.length} líneas de fe trazadas.`, 'success');
}

function traceRidgeFromPeak(startLat, startLng) {
  // Traza en dos direcciones opuestas siguiendo los puntos más altos locales (cresta)
  const pts = [{ lat: startLat, lng: startLng }];
  const stepM = 160;
  let bestAng = 0, bestE = -Infinity;
  for (let a = 0; a < 360; a += 30) {
    const r = a * Math.PI / 180;
    const p = offsetLatLngM(startLat, startLng, Math.sin(r) * stepM, Math.cos(r) * stepM);
    const s = sampleDEMAt(p.lat, p.lng);
    if (s && s.elev > bestE) { bestE = s.elev; bestAng = a; }
  }
  const walk = (angInit) => {
    const seg = [];
    let cur = { lat: startLat, lng: startLng }, ang = angInit;
    for (let k = 0; k < 7; k++) {
      let nextBest = null, nextE = -Infinity, nextAng = ang;
      for (let da = -45; da <= 45; da += 15) {
        const r = (ang + da) * Math.PI / 180;
        const cand = offsetLatLngM(cur.lat, cur.lng, Math.sin(r) * stepM, Math.cos(r) * stepM);
        if (!pointInPolygon(cand.lat, cand.lng, state.vertices)) continue;
        const s = sampleDEMAt(cand.lat, cand.lng);
        if (s && s.elev > nextE) { nextE = s.elev; nextBest = cand; nextAng = ang + da; }
      }
      if (!nextBest) break;
      seg.push(nextBest);
      cur = nextBest; ang = nextAng;
    }
    return seg;
  };
  const fwd = walk(bestAng);
  const bwd = walk((bestAng + 180) % 360).reverse();
  return [...bwd, ...pts, ...fwd];
}

function renderPeaksAndRidges() {
  if (!state.cmocGroups) return;
  state.cmocGroups.ridges.clearLayers();
  state.cmocGroups.peaks.clearLayers();

  // Líneas de Fe (Crestas)
  state.ridgeLines.forEach(line => {
    L.polyline(line.map(p => [p.lat, p.lng]), {
      color: '#38bdf8', weight: 2.5, dashArray: '8,5', opacity: 0.85
    }).bindTooltip('Línea de Fe / Cresta (arrastra las cotas a lo largo de esta línea)').addTo(state.cmocGroups.ridges);
  });

  // Cotas Dominantes Arrastrables
  state.peaks.forEach((p, idx) => {
    const m = L.marker([p.lat, p.lng], {
      draggable: true,
      icon: L.divIcon({
        className: '',
        html: `<div class="peak-icon" style="cursor:grab;">▲ ${Math.round(p.elev)}m</div>`,
        iconSize: [72, 22], iconAnchor: [36, 11]
      })
    }).addTo(state.cmocGroups.peaks);

    m.bindTooltip('Arrastra esta cota sobre la línea de fe para ubicar tu cresta militar; clic en modo Campo de Tiro para disparar desde aquí.');
    m.on('dragend', (ev) => {
      const pos = ev.target.getLatLng();
      const s = sampleDEMAt(pos.lat, pos.lng);
      state.peaks[idx].lat = pos.lat;
      state.peaks[idx].lng = pos.lng;
      if (s) state.peaks[idx].elev = s.elev;
      renderPeaksAndRidges();
      showToast(`Cota reubicada: ${Math.round(state.peaks[idx].elev)} msnm.`, 'info');
    });
    m.on('click', () => {
      if (state.cmocMode === 'fire') placeFireViewshed(p.lat, p.lng);
    });
  });
}

// Cálculo real de Línea de Vista (Viewshed 360°) sobre el DEM
function computeViewshedPolygon(lat, lng, radiusM) {
  const numRays = 72;
  const pts = [];
  const s0 = sampleDEMAt(lat, lng);
  if (!state.dem || !s0) {
    // Sin DEM: círculo estándar
    for (let i = 0; i < numRays; i++) {
      const a = (i / numRays) * Math.PI * 2;
      const p = offsetLatLngM(lat, lng, Math.sin(a) * radiusM, Math.cos(a) * radiusM);
      pts.push([p.lat, p.lng]);
    }
    return pts;
  }

  const hObs = s0.elev + 2.5; // altura observador/arma +2.5m
  const steps = 45;
  const stepDist = radiusM / steps;

  for (let i = 0; i < numRays; i++) {
    const a = (i / numRays) * Math.PI * 2;
    const sinA = Math.sin(a), cosA = Math.cos(a);
    let maxSlopeAngle = -Infinity;
    let reachedDist = stepDist;

    for (let k = 1; k <= steps; k++) {
      const d = k * stepDist;
      const p = offsetLatLngM(lat, lng, sinA * d, cosA * d);
      const s = sampleDEMAt(p.lat, p.lng);
      if (!s) { reachedDist = d; break; }
      const angle = (s.elev - hObs) / d;
      if (angle >= maxSlopeAngle - 0.002) {
        maxSlopeAngle = Math.max(maxSlopeAngle, angle);
        reachedDist = d;
      } else {
        // Bloqueado por una elevación anterior: cortamos el rayo aquí
        break;
      }
    }
    const endPt = offsetLatLngM(lat, lng, sinA * reachedDist, cosA * reachedDist);
    pts.push([endPt.lat, endPt.lng]);
  }
  return pts;
}

function placeFireViewshed(lat, lng) {
  const sel = document.getElementById('selWeapon').value;
  const radiusM = sel === 'custom' ? Math.max(100, Number(document.getElementById('inCustomRadius').value) || 1000) : Number(sel);
  const label = sel === 'custom' ? `Alcance ${radiusM}m` : document.getElementById('selWeapon').selectedOptions[0].text;
  const polyCoords = computeViewshedPolygon(lat, lng, radiusM);

  state.fireItems.push({
    id: 'ct_' + Date.now(),
    name: label,
    side: state.cmocSide,
    lat, lng, radiusM,
    polyCoords
  });
  computeKillZones();
  renderFireAndKillZones();
  showToast(`Campo de Tiro / Observación calculado con relieve DEM (${radiusM} m).`, 'success');
}

function pointInLatLngArray(lat, lng, arr) {
  let inside = false;
  for (let i = 0, j = arr.length - 1; i < arr.length; j = i++) {
    const yi = arr[i][0], xi = arr[i][1], yj = arr[j][0], xj = arr[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function computeKillZones() {
  state.killZones = [];
  for (let i = 0; i < state.fireItems.length; i++) {
    for (let j = i + 1; j < state.fireItems.length; j++) {
      const a = state.fireItems[i], b = state.fireItems[j];
      if (!a.polyCoords || !b.polyCoords) continue;
      if (haversineM(a.lat, a.lng, b.lat, b.lng) > a.radiusM + b.radiusM) continue;

      const pts = [];
      a.polyCoords.forEach(p => { if (pointInLatLngArray(p[0], p[1], b.polyCoords)) pts.push(p); });
      b.polyCoords.forEach(p => { if (pointInLatLngArray(p[0], p[1], a.polyCoords)) pts.push(p); });

      if (pts.length >= 3) {
        const cLat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
        const cLng = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        pts.sort((p1, p2) => Math.atan2(p1[0] - cLat, p1[1] - cLng) - Math.atan2(p2[0] - cLat, p2[1] - cLng));
        state.killZones.push({ id: `zm_${i}_${j}`, center: [cLat, cLng], coords: pts });
      }
    }
  }
}

function renderFireAndKillZones() {
  if (!state.cmocGroups) return;
  state.cmocGroups.fire.clearLayers();
  state.cmocGroups.kill.clearLayers();

  state.fireItems.forEach((f, idx) => {
    const col = f.side === 'blue' ? '#38bdf8' : '#f87171';
    const delFn = () => { state.fireItems.splice(idx, 1); computeKillZones(); renderFireAndKillZones(); };
    const poly = L.polygon(f.polyCoords, { color: col, weight: 2, dashArray: '5,4', fillColor: col, fillOpacity: 0.18 })
      .bindTooltip(`${f.name} — Alcance real DEM (Clic der. borrar)`).addTo(state.cmocGroups.fire);
    attachCmocEraser(poly, delFn, f.name);

    const originPin = L.circleMarker([f.lat, f.lng], { radius: 5, color: '#fff', fillColor: col, fillOpacity: 1 }).addTo(state.cmocGroups.fire);
    attachCmocEraser(originPin, delFn, f.name);
  });

  state.killZones.forEach((z, idx) => {
    L.polygon(z.coords, { color: '#ef4444', weight: 2.5, fillColor: '#dc2626', fillOpacity: 0.45 })
      .bindTooltip(`ZONA DE MUERTE #${idx + 1}`).addTo(state.cmocGroups.kill);
    L.marker(z.center, {
      icon: L.divIcon({
        className: '',
        html: `<div class="px-2 py-0.5 rounded bg-rose-950/95 border border-rose-400 text-rose-200 text-[10px] font-bold whitespace-nowrap">ZONA DE MUERTE</div>`,
        iconSize: [104, 18], iconAnchor: [52, 9]
      })
    }).addTo(state.cmocGroups.kill);
  });
  updateCOCBadges();
}

// =========================================================================
// 3. CUBIERTAS Y ABRIGOS (ABRIGOS POR LÍNEA DE VISTA INVERTIDA + VEGETACIÓN)
// =========================================================================
function placeShelterOrigin(lat, lng) {
  if (!state.dem) return showToast('Primero ejecuta "Analizar Relieve (DEM)" en la pestaña Terreno.', 'warn');
  const radiusM = Math.max(500, Number(document.getElementById('inShelterRadius')?.value) || 5000);
  state.shelterOrigin = { lat, lng, radiusM };
  computeInvertedShelterOverlay();
  showToast(`Abrigos calculados (zonas ocultas fuera de la vista desde el punto en ${radiusM} m).`, 'success');
}

function computeInvertedShelterOverlay() {
  if (!state.cmocGroups || !state.dem || !state.shelterOrigin) return;
  state.cmocGroups.shelter.clearLayers();
  const { lat: oLat, lng: oLng, radiusM } = state.shelterOrigin;
  const { width: W, height: H, bounds } = state.dem;
  const s0 = sampleDEMAt(oLat, oLng);
  if (!s0) return;
  const hObs = s0.elev + 3.0;

  // Grilla de cálculo rápido (240px) para abrigos (espacios muertos)
  const aspect = W / H;
  const outW = aspect >= 1 ? 260 : Math.round(260 * aspect);
  const outH = aspect >= 1 ? Math.round(260 / aspect) : 260;

  const c = document.createElement('canvas'); c.width = outW; c.height = outH;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(outW, outH);
  const d = img.data;

  // Pre-llenar RGB teal (#14b8a6) con alpha 0 (cero halos negros)
  for (let i = 0; i < outW * outH; i++) {
    const p = i * 4; d[p] = 20; d[p+1] = 184; d[p+2] = 166; d[p+3] = 0;
  }

  for (let py = 0; py < outH; py++) {
    const lat = bounds.north - (py / (outH - 1)) * (bounds.north - bounds.south);
    for (let px = 0; px < outW; px++) {
      const lng = bounds.west + (px / (outW - 1)) * (bounds.east - bounds.west);
      if (!pointInPolygon(lat, lng, state.vertices)) continue;
      const dist = haversineM(oLat, oLng, lat, lng);
      if (dist > radiusM || dist < 60) continue;

      const sTgt = sampleDEMAt(lat, lng);
      if (!sTgt) continue;
      const targetAngle = (sTgt.elev - hObs) / dist;

      // Muestrear 14 puntos intermedios entre el observador y el objetivo
      let hidden = false;
      for (let k = 1; k <= 14; k++) {
        const frac = k / 15;
        const mLat = oLat + (lat - oLat) * frac;
        const mLng = oLng + (lng - oLng) * frac;
        const sMid = sampleDEMAt(mLat, mLng);
        if (sMid && ((sMid.elev - hObs) / (dist * frac)) > targetAngle + 0.002) {
          hidden = true;
          break;
        }
      }
      if (hidden) {
        const p = (py * outW + px) * 4;
        d[p+3] = 135; // Pintar como ABRIGO (espacio muerto / desenfilado)
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  const dataUrl = c.toDataURL('image/png');
  state.shelterRaw = { width: outW, height: outH, rgba: new Uint8Array(d) };

  L.imageOverlay(dataUrl, [[bounds.south, bounds.west], [bounds.north, bounds.east]], { opacity: 0.72 }).addTo(state.cmocGroups.shelter);

  // Circunferencia de referencia del alcance visual y marcador arrastrable
  L.circle([oLat, oLng], { radius: radiusM, color: '#14b8a6', weight: 1.5, dashArray: '6,6', fillOpacity: 0.02 }).addTo(state.cmocGroups.shelter);
  const obsPin = L.marker([oLat, oLng], {
    draggable: true,
    icon: L.divIcon({
      className: '',
      html: `<div class="px-2 py-0.5 rounded-full bg-teal-950 border-2 border-teal-400 text-teal-200 text-[10px] font-mono-tac font-bold whitespace-nowrap shadow-lg">👁 Obs/Fuego (${(radiusM/1000).toFixed(1)}km)</div>`,
      iconSize: [120, 22], iconAnchor: [60, 11]
    })
  }).addTo(state.cmocGroups.shelter);
  obsPin.bindTooltip('Arrastra este punto para recalcular automáticamente las zonas de Abrigo (ocultas al fuego/vista).');
  obsPin.on('dragend', (ev) => {
    const pos = ev.target.getLatLng();
    state.shelterOrigin.lat = pos.lat;
    state.shelterOrigin.lng = pos.lng;
    computeInvertedShelterOverlay();
  });
  updateCOCBadges();
}

function detectCoverAndShelter() {
  state.coverItems = state.coverItems.filter(c => !c.auto);
  if (!state.vegPolys.length) {
    return showToast('Primero detecta o traza Vegetación en la pestaña Terreno (o usa "Marcar Manual").', 'warn');
  }
  state.vegPolys.forEach((v, i) => {
    const cLat = v.coords.reduce((s, p) => s + p.lat, 0) / v.coords.length;
    const cLng = v.coords.reduce((s, p) => s + p.lng, 0) / v.coords.length;
    state.coverItems.push({
      id: 'cov_v_' + i,
      label: v.cls === 'impeditivo' ? 'Cubierta Buena (Bosque / Aviación)' : 'Cubierta Parcial (Vegetación)',
      lat: cLat, lng: cLng, radiusM: 180, coords: v.coords, auto: true
    });
  });
  renderCoverLayers();
  showToast(`Se importaron ${state.vegPolys.length} zonas de Cubierta desde Vegetación.`, 'success');
}

function placeCoverManual(lat, lng) {
  const label = document.getElementById('selCoverType').value;
  state.coverItems.push({ id: 'cov_m_' + Date.now(), label, lat, lng, radiusM: 200, auto: false });
  renderCoverLayers();
  setCMOCMode('none');
  showToast(`${label} marcada.`, 'success');
}

function renderCoverLayers() {
  if (!state.cmocGroups) return;
  state.cmocGroups.cover.clearLayers();
  state.coverItems.forEach((c, idx) => {
    const col = c.label.includes('Abrigo') ? '#14b8a6' : '#22c55e';
    const layer = (c.coords && c.coords.length >= 3)
      ? L.polygon(c.coords.map(p => [p.lat, p.lng]), { color: col, weight: 2, dashArray: '4,4', fillColor: col, fillOpacity: 0.28 }).bindTooltip(`${c.label} (Clic der. borrar)`).addTo(state.cmocGroups.cover)
      : L.circle([c.lat, c.lng], { radius: c.radiusM, color: col, weight: 2, dashArray: '4,4', fillColor: col, fillOpacity: 0.22 }).bindTooltip(`${c.label} (Clic der. borrar)`).addTo(state.cmocGroups.cover);
    attachCmocEraser(layer, () => { state.coverItems.splice(idx, 1); renderCoverLayers(); }, c.label);
  });
  updateCOCBadges();
}

function clearCoverAndShelter() {
  state.coverItems = [];
  state.shelterOrigin = null;
  state.shelterRaw = null;
  if (state.cmocGroups) {
    state.cmocGroups.cover.clearLayers();
    state.cmocGroups.shelter.clearLayers();
  }
  updateCOCBadges();
}

// =========================================================================
// 4. PUNTOS CRÍTICOS (TERRENO CLAVE)
// =========================================================================
function suggestPC() {
  if (state.peaks.length === 0 && state.dem) detectPeaks();
  const basePts = state.peaks.length ? state.peaks.slice(0, 3) : [getAOCenter()];
  basePts.forEach(p => addPC(p.lat, p.lng, `PC-${state.pcItems.length + 1} (${p.elev ? Math.round(p.elev) + 'm' : 'Clave'})`, 'Altura dominante con control de observación y campos de tiro (ME 1-132).'));
  showToast('Puntos Críticos sugeridos.', 'success');
}

function addPC(lat, lng, name, reason) {
  state.pcItems.push({ id: 'pc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), num: state.pcItems.length + 1, name, reason, lat, lng });
  renderPC();
}

function renderPC() {
  if (!state.cmocGroups) return;
  state.cmocGroups.pc.clearLayers();
  state.pcItems.forEach((pc, idx) => {
    pc.num = idx + 1;
    const m = L.marker([pc.lat, pc.lng], { icon: L.divIcon({ className: '', html: `<div class="pc-marker">${pc.num}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }), draggable: true }).addTo(state.cmocGroups.pc);
    m.bindTooltip(`<strong>${pc.name}</strong><br>${pc.reason}`);
    attachCmocEraser(m, () => { state.pcItems.splice(idx, 1); renderPC(); }, pc.name);
    m.on('dragend', (ev) => { const pos = ev.target.getLatLng(); pc.lat = pos.lat; pc.lng = pos.lng; renderPC(); });
  });
  const list = document.getElementById('pcList');
  list.innerHTML = !state.pcItems.length ? '<div class="text-center italic py-1 text-slate-500">Sin Puntos Críticos</div>' : state.pcItems.map((pc, i) => `
    <div class="bg-obsidian-900 border border-slate-800 rounded p-2 space-y-0.5">
      <div class="flex items-center justify-between">
        <span class="font-semibold text-amber-300">(${pc.num}) ${pc.name}</span>
        <div class="flex gap-2">
          <button type="button" onclick="openEditPC(${i})" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
          <button type="button" onclick="deletePC(${i})" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
        </div>
      </div>
      <div class="text-[10px] text-slate-400 leading-tight">${pc.reason}</div>
    </div>`).join('');
  updateCOCBadges();
}
window.openEditPC = function(i) { const pc = state.pcItems[i]; if (!pc) return; document.getElementById('editPCId').value = i; document.getElementById('editPCName').value = pc.name; document.getElementById('editPCReason').value = pc.reason; document.getElementById('modalEditPC').classList.remove('hidden'); };
window.deletePC = function(i) { state.pcItems.splice(i, 1); renderPC(); };

function updateCOCBadges() {
  document.getElementById('badgeCM').textContent = `${state.cmItems.length} CM / ${state.ddaaItems.length} DDAA`;
  document.getElementById('badgeFire').textContent = `${state.fireItems.length} CT / ${state.killZones.length} ZM`;
  document.getElementById('badgeCover').textContent = `${state.coverItems.length + (state.shelterOrigin ? 1 : 0)} zonas`;
  document.getElementById('badgePC').textContent = `${state.pcItems.length} PC`;
}
