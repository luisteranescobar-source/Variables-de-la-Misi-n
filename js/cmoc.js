// =========================================================================
// CMOC.JS — Interfaz 3: COC / CMOC Doctrinal (ME 1-132) — v11
// - Corredores (>——<) en modo continuo + brillo al seleccionar en lista
// - DDAA: flechas huecas curvas (spline) + bifurcación limpia en ramas
// - Líneas de Fe (Crestas) reales detectadas sobre toda la grilla DEM
// - Observación y Campos de Tiro: Alcance Normal vs Realista (DEM) + listado con coordenadas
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
      document.getElementById('cmocBanner').textContent = 'CORREDOR (CM) [CONTINUO]: Clic en el destino (Esc o botón para salir)';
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

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.cmocMode !== 'none') setCMOCMode('none');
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
  // Si se vuelve a pulsar el mismo botón (incluyendo cm_end cuando se pulsa cm_start), desactivar
  if (state.cmocMode === mode || (mode === 'cm_start' && state.cmocMode === 'cm_end')) {
    state.cmocMode = 'none';
  } else {
    state.cmocMode = mode;
  }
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
      cm_start: 'CORREDOR (CM) [MODO CONTINUO]: Clic inicio → Clic fin (pulsa el botón o Esc para salir)',
      fire: 'OBSERVACIÓN / TIRO [MODO CONTINUO]: Clic para colocar puntos (pulsa el botón o Esc para salir)',
      shelter_obs: 'ABRIGOS: Clic en el Punto de Vista del Enemigo',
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

function buildCorridorGeometry(start, end, widthM) {
  const { dx, dy } = latLngDeltaM(start, end);
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / len, uy = dy / len;
  const px = -uy, py = ux;
  const halfW = widthM / 2;
  const forkDepth = Math.min(len * 0.22, Math.max(120, halfW * 0.65));

  const sTop = offsetLatLngM(start.lat, start.lng, -ux * forkDepth + px * halfW, -uy * forkDepth + py * halfW);
  const sBot = offsetLatLngM(start.lat, start.lng, -ux * forkDepth - px * halfW, -uy * forkDepth - py * halfW);
  const eTop = offsetLatLngM(end.lat, end.lng, ux * forkDepth + px * halfW, uy * forkDepth + py * halfW);
  const eBot = offsetLatLngM(end.lat, end.lng, ux * forkDepth - px * halfW, uy * forkDepth - py * halfW);
  const mid = { lat: (start.lat + end.lat) / 2, lng: (start.lng + end.lng) / 2 };

  return { axis: [start, end], forkStart: [sTop, start, sBot], forkEnd: [eTop, end, eBot], mid };
}

// Suavizado Chaikin para curvas suaves de DDAA
function smoothPolylineChaikin(pts, iterations = 2) {
  let cur = pts;
  for (let it = 0; it < iterations; it++) {
    if (cur.length < 3) break;
    const next = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i], b = cur[i + 1];
      next.push({ lat: a.lat * 0.75 + b.lat * 0.25, lng: a.lng * 0.75 + b.lng * 0.25 });
      next.push({ lat: a.lat * 0.25 + b.lat * 0.75, lng: a.lng * 0.25 + b.lng * 0.75 });
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

// Construye flecha hueca CURVA siguiendo la trayectoria de los corredores (y soporta bifurcación)
function buildCurvedDdaaArrow(corridors, branchFromPt = null) {
  // Ordenar corredores según su proyección sobre la dirección general de avance
  let sumDx = 0, sumDy = 0;
  corridors.forEach(c => { const d = latLngDeltaM(c.start, c.end); sumDx += d.dx; sumDy += d.dy; });
  const mag = Math.sqrt(sumDx * sumDx + sumDy * sumDy) || 1;
  const gUx = sumDx / mag, gUy = sumDy / mag;
  const ref = corridors[0].start;

  const sorted = [...corridors].sort((a, b) => {
    const ma = { lat: (a.start.lat + a.end.lat) / 2, lng: (a.start.lng + a.end.lng) / 2 };
    const mb = { lat: (b.start.lat + b.end.lat) / 2, lng: (b.start.lng + b.end.lng) / 2 };
    const da = latLngDeltaM(ref, ma), db = latLngDeltaM(ref, mb);
    return (da.dx * gUx + da.dy * gUy) - (db.dx * gUx + db.dy * gUy);
  });

  // Agrupar corredores paralelos cercanos en "estaciones" a lo largo del eje
  const stations = [];
  sorted.forEach(c => {
    const mid = { lat: (c.start.lat + c.end.lat) / 2, lng: (c.start.lng + c.end.lng) / 2 };
    const d = latLngDeltaM(ref, mid);
    const proj = d.dx * gUx + d.dy * gUy;
    const last = stations[stations.length - 1];
    if (last && Math.abs(proj - last.proj) < 650) {
      last.items.push(c);
      last.proj = (last.proj + proj) / 2;
    } else {
      stations.push({ proj, items: [c] });
    }
  });

  // Construir espina dorsal (spine) curva pasando por el centro de cada estación
  const rawSpine = [];
  if (branchFromPt) rawSpine.push(branchFromPt);
  else {
    const first = stations[0].items;
    rawSpine.push({
      lat: first.reduce((s, c) => s + c.start.lat, 0) / first.length,
      lng: first.reduce((s, c) => s + c.start.lng, 0) / first.length
    });
  }
  stations.forEach(st => {
    rawSpine.push({
      lat: st.items.reduce((s, c) => s + (c.start.lat + c.end.lat) / 2, 0) / st.items.length,
      lng: st.items.reduce((s, c) => s + (c.start.lng + c.end.lng) / 2, 0) / st.items.length
    });
  });
  const lastItems = stations[stations.length - 1].items;
  rawSpine.push({
    lat: lastItems.reduce((s, c) => s + c.end.lat, 0) / lastItems.length,
    lng: lastItems.reduce((s, c) => s + c.end.lng, 0) / lastItems.length
  });

  const spine = smoothPolylineChaikin(rawSpine, 2);

  // Ancho envolvente basado en los corredores (más margen limpio)
  let maxHalfW = 420;
  stations.forEach(st => {
    if (st.items.length === 1) {
      maxHalfW = Math.max(maxHalfW, st.items[0].widthM * 0.58 + 140);
    } else {
      // Distancia transversal entre corredores paralelos + sus semianchos
      let spread = 0;
      for (let i = 0; i < st.items.length; i++) {
        for (let j = i + 1; j < st.items.length; j++) {
          const mi = { lat: (st.items[i].start.lat + st.items[i].end.lat) / 2, lng: (st.items[i].start.lng + st.items[i].end.lng) / 2 };
          const mj = { lat: (st.items[j].start.lat + st.items[j].end.lat) / 2, lng: (st.items[j].start.lng + st.items[j].end.lng) / 2 };
          spread = Math.max(spread, haversineM(mi.lat, mi.lng, mj.lat, mj.lng));
        }
      }
      const avgW = st.items.reduce((s, c) => s + c.widthM, 0) / st.items.length;
      maxHalfW = Math.max(maxHalfW, spread / 2 + avgW * 0.52 + 150);
    }
  });

  // Calcular bordes izquierdo y derecho paralelos a la curva
  const leftPts = [], rightPts = [];
  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    const d = latLngDeltaM(prev, next);
    const l = Math.sqrt(d.dx * d.dx + d.dy * d.dy) || 1;
    const ux = d.dx / l, uy = d.dy / l;
    const px = -uy, py = ux;
    leftPts.push(offsetLatLngM(spine[i].lat, spine[i].lng, px * maxHalfW, py * maxHalfW));
    rightPts.push(offsetLatLngM(spine[i].lat, spine[i].lng, -px * maxHalfW, -py * maxHalfW));
  }

  // Punta de flecha en el extremo final siguiendo la tangente final
  const pEnd = spine[spine.length - 1], pPrev = spine[spine.length - 2] || spine[0];
  const dEnd = latLngDeltaM(pPrev, pEnd);
  const lEnd = Math.sqrt(dEnd.dx * dEnd.dx + dEnd.dy * dEnd.dy) || 1;
  const eUx = dEnd.dx / lEnd, eUy = dEnd.dy / lEnd;
  const ePx = -eUy, ePy = eUx;

  const headHalfW = maxHalfW * 1.38;
  const headLen = Math.max(480, maxHalfW * 1.15);
  const wingLeft  = offsetLatLngM(pEnd.lat, pEnd.lng, ePx * headHalfW, ePy * headHalfW);
  const tip       = offsetLatLngM(pEnd.lat, pEnd.lng, eUx * headLen, eUy * headLen);
  const wingRight = offsetLatLngM(pEnd.lat, pEnd.lng, -ePx * headHalfW, -ePy * headHalfW);

  const outline = [...leftPts, wingLeft, tip, wingRight, ...rightPts.reverse()];
  return { outline, tip, spine };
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
  const newItem = {
    id: 'cm_' + Date.now(),
    name: `CM-${state.cmItems.length + 1} (${spec.cm})`,
    sym: spec.sym,
    side: state.cmocSide,
    echelon: spec.cm,
    start, end, widthM, selected: true
  };
  state.cmItems.push(newItem);
  // MODO CONTINUO: queda listo para el siguiente corredor sin desactivar el botón
  state.cmStartPt = null;
  state.cmocMode = 'cm_start';
  if (state.cmPreviewLayer && state.cmocMap) { state.cmocMap.removeLayer(state.cmPreviewLayer); state.cmPreviewLayer = null; }
  document.getElementById('cmocBanner').textContent = 'CORREDOR (CM) [MODO CONTINUO]: Listo para el siguiente inicio (botón o Esc para salir)';
  renderCMAndDDAA();
  showToast(`Corredor ${newItem.name} (${widthM} m) trazado.`, 'success');
}

function groupSelectedDDAA() {
  const sel = state.cmItems.filter(c => c.selected);
  if (sel.length < 2) return showToast('Selecciona al menos 2 Corredores para agrupar en DDAA.', 'warn');

  const selIds = new Set(sel.map(c => c.id));
  // Detectar si comparte corredores base con una DDAA ya existente (ramificación limpia)
  let sharedParent = null;
  let sharedCms = [];
  for (const existing of state.ddaaItems) {
    const common = sel.filter(c => (existing.cmIds || []).includes(c.id));
    if (common.length > 0 && common.length < sel.length) {
      sharedParent = existing;
      sharedCms = common;
      break;
    }
  }

  let arrow;
  if (sharedParent) {
    const exclusive = sel.filter(c => !(sharedParent.cmIds || []).includes(c.id));
    // Punto de bifurcación: extremo final promedio de los corredores compartidos
    const branchPt = {
      lat: sharedCms.reduce((s, c) => s + c.end.lat, 0) / sharedCms.length,
      lng: sharedCms.reduce((s, c) => s + c.end.lng, 0) / sharedCms.length
    };
    arrow = buildCurvedDdaaArrow(exclusive, branchPt);
    showToast(`Rama DDAA D-${state.ddaaItems.length + 1} bifurcada limpiamente desde ${sharedParent.name}.`, 'success');
  } else {
    arrow = buildCurvedDdaaArrow(sel, null);
    showToast(`DDAA curva D-${state.ddaaItems.length + 1} generada envolviendo ${sel.length} corredores.`, 'success');
  }

  state.ddaaItems.push({
    id: 'ddaa_' + Date.now(),
    name: `D-${state.ddaaItems.length + 1}`,
    side: sel[0].side,
    outline: arrow.outline,
    tip: arrow.tip,
    cmIds: [...selIds],
    branchedFrom: sharedParent ? sharedParent.id : null
  });
  renderCMAndDDAA();
}

window.highlightCM = function(cmId) {
  state.highlightedCmId = (state.highlightedCmId === cmId) ? null : cmId;
  const target = state.cmItems.find(c => c.id === state.highlightedCmId);
  if (target && state.cmocMap) {
    const mid = { lat: (target.start.lat + target.end.lat) / 2, lng: (target.start.lng + target.end.lng) / 2 };
    state.cmocMap.panTo([mid.lat, mid.lng], { animate: true });
  }
  renderCMAndDDAA();
};

function renderCMAndDDAA() {
  if (!state.cmocGroups) return;
  state.cmocGroups.cm.clearLayers();
  state.cmocGroups.ddaa.clearLayers();

  // Corredores (>——<) con magnitud en el centro y brillo si está resaltado
  state.cmItems.forEach((c, idx) => {
    const isHl = state.highlightedCmId === c.id;
    const col = c.side === 'blue' ? '#3b82f6' : '#ef4444';
    const g = buildCorridorGeometry(c.start, c.end, c.widthM);
    const delFn = () => { state.cmItems.splice(idx, 1); renderCMAndDDAA(); };

    if (isHl) {
      // Halo brillante dorado para identificar claramente el corredor seleccionado en la lista
      L.polyline(g.axis.map(p => [p.lat, p.lng]), { color: '#facc15', weight: 10, opacity: 0.65, interactive: false }).addTo(state.cmocGroups.cm);
      L.polyline(g.forkStart.map(p => [p.lat, p.lng]), { color: '#facc15', weight: 10, opacity: 0.65, interactive: false }).addTo(state.cmocGroups.cm);
      L.polyline(g.forkEnd.map(p => [p.lat, p.lng]), { color: '#facc15', weight: 10, opacity: 0.65, interactive: false }).addTo(state.cmocGroups.cm);
    }

    const lAxis = L.polyline(g.axis.map(p => [p.lat, p.lng]), { color: isHl ? '#fef08a' : col, weight: isHl ? 4 : 3.2, opacity: 0.95 })
      .bindTooltip(`${c.name} [${c.sym || '|'}] | Ancho: ${c.widthM} m (Clic der. borrar)`).addTo(state.cmocGroups.cm);
    const lS = L.polyline(g.forkStart.map(p => [p.lat, p.lng]), { color: isHl ? '#fef08a' : col, weight: isHl ? 4 : 3.2, opacity: 0.95 }).addTo(state.cmocGroups.cm);
    const lE = L.polyline(g.forkEnd.map(p => [p.lat, p.lng]), { color: isHl ? '#fef08a' : col, weight: isHl ? 4 : 3.2, opacity: 0.95 }).addTo(state.cmocGroups.cm);
    attachCmocEraser(lAxis, delFn, c.name);
    attachCmocEraser(lS, delFn, c.name);
    attachCmocEraser(lE, delFn, c.name);

    const symMarker = L.marker([g.mid.lat, g.mid.lng], {
      icon: L.divIcon({
        className: '',
        html: `<div style="background:#090e1a;border:${isHl ? '2px solid #facc15' : '1.5px solid ' + col};color:#fff;padding:1px 6px;border-radius:4px;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:${isHl ? '0 0 14px #facc15' : '0 2px 6px rgba(0,0,0,0.8)'};">${c.sym || '|'}</div>`,
        iconSize: [28, 20], iconAnchor: [14, 10]
      })
    }).addTo(state.cmocGroups.cm);
    attachCmocEraser(symMarker, delFn, c.name);
  });

  // DDAA (Flechas huecas curvas / ramificadas)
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
  list.innerHTML = !state.cmItems.length ? '<div class="text-center italic py-1 text-slate-500">Sin Corredores</div>' : state.cmItems.map((c, i) => {
    const isHl = state.highlightedCmId === c.id;
    return `
    <div onclick="highlightCM('${c.id}')" class="flex items-center justify-between px-2 py-1 rounded cursor-pointer transition ${isHl ? 'bg-amber-500/20 border border-amber-400/70' : 'bg-obsidian-900 hover:bg-slate-800/90 border border-transparent'}">
      <span class="flex items-center gap-1.5">
        <input type="checkbox" ${c.selected ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleCMSelect(${i}, this.checked)" class="accent-amber-400" />
        <span class="${isHl ? 'text-amber-200' : (c.side === 'blue' ? 'text-blue-300' : 'text-rose-300')} font-semibold">${c.name} [${c.sym || '|'}]</span>
      </span>
      <span class="font-mono-tac text-[10px] ${isHl ? 'text-amber-300 font-bold' : 'text-slate-400'}">${c.widthM}m</span>
    </div>`;
  }).join('');
  updateCOCBadges();
}
window.toggleCMSelect = function(i, val) { if (state.cmItems[i]) state.cmItems[i].selected = val; };

// =========================================================================
// 2. LÍNEAS DE FE (CRESTAS TOPOGRÁFICAS REALES SOBRE TODA LA GRILLA DEM)
// =========================================================================
function detectPeaks() {
  if (!state.dem) return showToast('Ejecuta "Analizar Relieve (DEM)" en la pestaña Terreno primero.', 'warn');
  const { width: W, height: H, bounds, elev } = state.dem;

  // 1. Grilla de trabajo submuestreada (~95px) con suavizado para extraer crestas limpias
  const gSize = 95;
  const aspect = W / H;
  const gW = aspect >= 1 ? gSize : Math.max(30, Math.round(gSize * aspect));
  const gH = aspect >= 1 ? Math.max(30, Math.round(gSize / aspect)) : gSize;
  const gElev = new Float32Array(gW * gH);
  const gInAO = new Uint8Array(gW * gH);

  let minE = Infinity, maxE = -Infinity;
  for (let gy = 0; gy < gH; gy++) {
    const lat = bounds.north - (gy / (gH - 1)) * (bounds.north - bounds.south);
    const sy = Math.min(H - 1, Math.floor((gy / (gH - 1)) * (H - 1)));
    for (let gx = 0; gx < gW; gx++) {
      const lng = bounds.west + (gx / (gW - 1)) * (bounds.east - bounds.west);
      const sx = Math.min(W - 1, Math.floor((gx / (gW - 1)) * (W - 1)));
      const e = elev[sy * W + sx];
      gElev[gy * gW + gx] = e;
      if (pointInPolygon(lat, lng, state.vertices)) {
        gInAO[gy * gW + gx] = 1;
        if (e < minE) minE = e;
        if (e > maxE) maxE = e;
      }
    }
  }

  // Suavizado 3x3 para eliminar micro-ruido
  const sm = new Float32Array(gW * gH);
  for (let y = 1; y < gH - 1; y++) {
    for (let x = 1; x < gW - 1; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += gElev[(y + dy) * gW + (x + dx)];
      sm[y * gW + x] = s / 9;
    }
  }

  // 2. Detectar celdas de cresta (filo superior donde el terreno cae hacia ambos lados en al menos un eje)
  const isRidge = new Uint8Array(gW * gH);
  const elevFloor = minE + (maxE - minE) * 0.22; // descartar lomas mínimas en el fondo del valle
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]]; // 4 ejes ortogonales/diagonales

  for (let y = 2; y < gH - 2; y++) {
    for (let x = 2; x < gW - 2; x++) {
      const idx = y * gW + x;
      if (!gInAO[idx] || sm[idx] < elevFloor) continue;
      const e0 = sm[idx];
      // Comprobar si es máximo transversal en alguno de los 4 ejes (con caída real a ambos lados)
      let ridgeScore = 0;
      for (const [dx, dy] of dirs) {
        const eA = sm[(y + dy * 2) * gW + (x + dx * 2)];
        const eB = sm[(y - dy * 2) * gW + (x - dx * 2)];
        const dropA = e0 - eA, dropB = e0 - eB;
        if (dropA > 3.5 && dropB > 3.5) {
          ridgeScore = Math.max(ridgeScore, Math.min(dropA, dropB));
        }
      }
      if (ridgeScore > 4.5) isRidge[idx] = 1;
    }
  }

  // 3. Encadenar celdas de cresta en polilíneas continuas (principales y secundarias)
  const visited = new Uint8Array(gW * gH);
  const toLL = (gx, gy) => ({
    lat: bounds.north - (gy / (gH - 1)) * (bounds.north - bounds.south),
    lng: bounds.west + (gx / (gW - 1)) * (bounds.east - bounds.west)
  });

  state.ridgeLines = [];
  const ridgePeaks = [];

  for (let y = 2; y < gH - 2; y++) {
    for (let x = 2; x < gW - 2; x++) {
      const startIdx = y * gW + x;
      if (!isRidge[startIdx] || visited[startIdx]) continue;

      // Caminar siguiendo celdas de cresta vecinas (priorizando la más alta)
      const chain = [];
      let cx = x, cy = y;
      while (true) {
        const ci = cy * gW + cx;
        visited[ci] = 1;
        chain.push({ gx: cx, gy: cy, elev: sm[ci] });

        let bestNx = -1, bestNy = -1, bestE = -Infinity;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < 2 || nx >= gW - 2 || ny < 2 || ny >= gH - 2) continue;
            const ni = ny * gW + nx;
            if (isRidge[ni] && !visited[ni] && sm[ni] > bestE) {
              bestE = sm[ni]; bestNx = nx; bestNy = ny;
            }
          }
        }
        if (bestNx < 0) break;
        cx = bestNx; cy = bestNy;
      }

      if (chain.length >= 4) {
        const llPts = smoothPolylineChaikin(chain.map(p => toLL(p.gx, p.gy)), 1);
        state.ridgeLines.push(llPts);
        // Guardar el punto más alto de esta cresta como candidato a cota dominante
        chain.sort((a, b) => b.elev - a.elev);
        const top = chain[0];
        const topLL = toLL(top.gx, top.gy);
        ridgePeaks.push({ lat: topLL.lat, lng: topLL.lng, elev: top.elev });
      }
    }
  }

  // Seleccionar hasta 8 cotas dominantes bien distribuidas sobre las crestas detectadas
  ridgePeaks.sort((a, b) => b.elev - a.elev);
  state.peaks = [];
  for (const c of ridgePeaks) {
    if (state.peaks.every(p => haversineM(p.lat, p.lng, c.lat, c.lng) > 550)) {
      state.peaks.push(c);
      if (state.peaks.length >= 8) break;
    }
  }

  renderPeaksAndRidges();
  showToast(`${state.ridgeLines.length} líneas de fe (crestas) y ${state.peaks.length} cotas dominantes detectadas.`, 'success');
}

function renderPeaksAndRidges() {
  if (!state.cmocGroups) return;
  state.cmocGroups.ridges.clearLayers();
  state.cmocGroups.peaks.clearLayers();

  state.ridgeLines.forEach(line => {
    L.polyline(line.map(p => [p.lat, p.lng]), {
      color: '#38bdf8', weight: 2.6, dashArray: '7,4', opacity: 0.9
    }).bindTooltip('Línea de Fe / Cresta topográfica (arrastra las cotas sobre ella)').addTo(state.cmocGroups.ridges);
  });

  state.peaks.forEach((p, idx) => {
    const m = L.marker([p.lat, p.lng], {
      draggable: true,
      icon: L.divIcon({
        className: '',
        html: `<div class="peak-icon" style="cursor:grab;">▲ ${Math.round(p.elev)}m</div>`,
        iconSize: [72, 22], iconAnchor: [36, 11]
      })
    }).addTo(state.cmocGroups.peaks);

    m.bindTooltip('Cota arrastrable sobre la línea de fe; clic en modo Punto para disparar/observar desde aquí.');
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

// =========================================================================
// MOTOR DE LÍNEA DE VISTA REAL (VIEWSHED PÍXEL A PÍXEL) + MODO NORMAL/REALISTA
// =========================================================================
function setFireViewMode(mode) {
  state.fireViewMode = mode;
  const btnN = document.getElementById('btnFireModeNormal');
  const btnR = document.getElementById('btnFireModeRealistic');
  if (btnN && btnR) {
    btnN.className = mode === 'normal'
      ? 'py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500/20 border border-rose-400/60 text-rose-200 cursor-pointer transition'
      : 'py-1.5 rounded-lg text-[11px] font-semibold bg-obsidian-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer transition';
    btnR.className = mode === 'realistic'
      ? 'py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500/20 border border-rose-400/60 text-rose-200 cursor-pointer transition'
      : 'py-1.5 rounded-lg text-[11px] font-semibold bg-obsidian-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer transition';
  }
  computeKillZones();
  renderFireAndKillZones();
  showToast(`Modo cambiado a: ${mode === 'normal' ? 'Alcance Normal (Círculos completos)' : 'Alcance Realista (Relieve DEM)'}.`, 'info');
}

function isPointVisibleDEM(oLat, oLng, hObs, tLat, tLng, hTgt, distM, clearanceM = 4.5) {
  if (distM < 110) return true;
  const steps = Math.min(50, Math.max(10, Math.floor(distM / 70)));
  const dLat = tLat - oLat, dLng = tLng - oLng, dH = hTgt - hObs;
  for (let k = 1; k < steps; k++) {
    const frac = k / steps;
    const midDist = distM * frac;
    const sMid = sampleDEMAt(oLat + dLat * frac, oLng + dLng * frac);
    if (!sMid) continue;
    const losElev = hObs + dH * frac;
    const nearBonus = midDist < 350 ? (1 - midDist / 350) * 6.0 : 0;
    if (sMid.elev > losElev + clearanceM + nearBonus) return false;
  }
  return true;
}

function computeViewshedGrid(oLat, oLng, radiusM, opts = {}) {
  const { hObsAdd = 3.5, hTgtAdd = 2.0, clearanceM = 5.0, gridMax = 180, clipToAO = false } = opts;
  const s0 = sampleDEMAt(oLat, oLng);
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos(oLat * Math.PI / 180));

  let north = oLat + dLat, south = oLat - dLat, east = oLng + dLng, west = oLng - dLng;
  if (clipToAO && state.dem) {
    north = Math.min(north, state.dem.bounds.north);
    south = Math.max(south, state.dem.bounds.south);
    east  = Math.min(east,  state.dem.bounds.east);
    west  = Math.max(west,  state.dem.bounds.west);
  }

  const aspect = ((east - west) * Math.cos(oLat * Math.PI / 180)) / (north - south || 1e-6);
  const outW = aspect >= 1 ? gridMax : Math.max(40, Math.round(gridMax * aspect));
  const outH = aspect >= 1 ? Math.max(40, Math.round(gridMax / aspect)) : gridMax;

  const mask = new Uint8Array(outW * outH);
  mask.fill(255);
  const hasDem = Boolean(state.dem && s0);
  const hObs = hasDem ? (s0.elev + hObsAdd) : 0;

  for (let py = 0; py < outH; py++) {
    const lat = north - (py / (outH - 1)) * (north - south);
    for (let px = 0; px < outW; px++) {
      const lng = west + (px / (outW - 1)) * (east - west);
      const dist = haversineM(oLat, oLng, lat, lng);
      if (dist > radiusM) continue;
      if (clipToAO && state.vertices.length >= 3 && !pointInPolygon(lat, lng, state.vertices)) continue;
      if (!hasDem) { mask[py * outW + px] = 1; continue; }
      const sTgt = sampleDEMAt(lat, lng);
      if (!sTgt) { mask[py * outW + px] = 1; continue; }
      mask[py * outW + px] = isPointVisibleDEM(oLat, oLng, hObs, lat, lng, sTgt.elev + hTgtAdd, dist, clearanceM) ? 1 : 0;
    }
  }
  return { width: outW, height: outH, bounds: { north, south, east, west }, mask };
}

function buildMaskOverlayData(grid, rgb, alphaVal, targetMaskVal = 1) {
  const { width, height, mask } = grid;
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(width, height);
  const d = img.data;
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    d[p] = rgb[0]; d[p + 1] = rgb[1]; d[p + 2] = rgb[2];
    d[p + 3] = (mask[i] === targetMaskVal) ? alphaVal : 0;
  }
  ctx.putImageData(img, 0, 0);
  return { dataUrl: c.toDataURL('image/png'), rgba: new Uint8Array(d), width, height, bounds: grid.bounds };
}

function rebuildFireItemViewshed(f) {
  const grid = computeViewshedGrid(f.lat, f.lng, f.radiusM, { hObsAdd: 3.5, hTgtAdd: 2.0, clearanceM: 5.0, gridMax: 180, clipToAO: false });
  const rgb = f.side === 'blue' ? [56, 189, 248] : [248, 113, 113];
  f.grid = grid;
  f.overlay = buildMaskOverlayData(grid, rgb, 125, 1);
}

function placeFireViewshed(lat, lng) {
  const sel = document.getElementById('selWeapon').value;
  const radiusM = sel === 'custom' ? Math.max(100, Number(document.getElementById('inCustomRadius').value) || 1000) : Number(sel);
  const label = sel === 'custom' ? `Alcance ${radiusM}m` : document.getElementById('selWeapon').selectedOptions[0].text;
  const isObs = /visor|observaci|binocul/i.test(label);
  const pointType = isObs ? 'Punto de Observación' : 'Punto de Tiro';

  const item = { id: 'ct_' + Date.now(), name: label, pointType, side: state.cmocSide, lat, lng, radiusM };
  rebuildFireItemViewshed(item);
  state.fireItems.push(item);
  computeKillZones();
  renderFireAndKillZones();
  showToast(`${pointType} colocado (${radiusM} m).`, 'success');
}

function computeKillZones() {
  state.killZones = [];
  if (state.fireItems.length < 2) return;

  let north = -90, south = 90, east = -180, west = 180;
  state.fireItems.forEach(f => {
    const dLat = f.radiusM / 111320;
    const dLng = f.radiusM / (111320 * Math.cos(f.lat * Math.PI / 180));
    if (f.lat + dLat > north) north = f.lat + dLat;
    if (f.lat - dLat < south) south = f.lat - dLat;
    if (f.lng + dLng > east)  east  = f.lng + dLng;
    if (f.lng - dLng < west)  west  = f.lng - dLng;
  });
  if (north <= south || east <= west) return;

  const outW = 200, outH = 200;
  const c = document.createElement('canvas'); c.width = outW; c.height = outH;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(outW, outH);
  const d = img.data;

  const isNormal = state.fireViewMode === 'normal';
  let hitCount = 0, sumLat = 0, sumLng = 0;

  for (let py = 0; py < outH; py++) {
    const lat = north - (py / (outH - 1)) * (north - south);
    for (let px = 0; px < outW; px++) {
      const lng = west + (px / (outW - 1)) * (east - west);
      let visCnt = 0;
      for (const f of state.fireItems) {
        if (isNormal) {
          if (haversineM(f.lat, f.lng, lat, lng) <= f.radiusM) {
            visCnt++;
            if (visCnt >= 2) break;
          }
        } else {
          const g = f.grid;
          if (!g) continue;
          const b = g.bounds;
          if (lat > b.north || lat < b.south || lng < b.west || lng > b.east) continue;
          const gx = Math.min(g.width - 1, Math.max(0, Math.floor((lng - b.west) / (b.east - b.west) * (g.width - 1))));
          const gy = Math.min(g.height - 1, Math.max(0, Math.floor((b.north - lat) / (b.north - b.south) * (g.height - 1))));
          if (g.mask[gy * g.width + gx] === 1) {
            visCnt++;
            if (visCnt >= 2) break;
          }
        }
      }
      const p = (py * outW + px) * 4;
      d[p] = 220; d[p + 1] = 38; d[p + 2] = 38;
      if (visCnt >= 2) {
        d[p + 3] = 175;
        hitCount++; sumLat += lat; sumLng += lng;
      } else {
        d[p + 3] = 0;
      }
    }
  }

  if (hitCount > 8) {
    ctx.putImageData(img, 0, 0);
    state.killZones.push({
      id: 'zm_combined',
      center: [sumLat / hitCount, sumLng / hitCount],
      bounds: { north, south, east, west },
      width: outW, height: outH,
      dataUrl: c.toDataURL('image/png'),
      rgba: new Uint8Array(d)
    });
  }
}

function renderFireAndKillZones() {
  if (!state.cmocGroups) return;
  state.cmocGroups.fire.clearLayers();
  state.cmocGroups.kill.clearLayers();
  const isNormal = state.fireViewMode === 'normal';

  state.fireItems.forEach((f, idx) => {
    const col = f.side === 'blue' ? '#38bdf8' : '#f87171';
    const delFn = () => { state.fireItems.splice(idx, 1); computeKillZones(); renderFireAndKillZones(); };

    // 1. Circunferencia: rellena en Modo Normal, solo contorno punteado en Modo Realista
    const ring = L.circle([f.lat, f.lng], {
      radius: f.radiusM,
      color: col,
      weight: isNormal ? 2.2 : 1.8,
      dashArray: isNormal ? '' : '6,5',
      fillColor: col,
      fillOpacity: isNormal ? 0.24 : 0.0
    }).bindTooltip(`${f.pointType} — ${f.name} (${f.radiusM} m)`).addTo(state.cmocGroups.fire);
    attachCmocEraser(ring, delFn, f.name);

    // 2. En Modo Realista, sombrear solo el viewshed real DEM
    if (!isNormal && f.overlay && f.overlay.dataUrl) {
      const b = f.overlay.bounds;
      L.imageOverlay(f.overlay.dataUrl, [[b.south, b.west], [b.north, b.east]], { opacity: 0.85, interactive: false }).addTo(state.cmocGroups.fire);
    }

    // 3. Pin arrastrable con etiqueta clara
    const ptLabel = f.pointType || (/visor|observaci|binocul/i.test(f.name) ? 'Punto de Observación' : 'Punto de Tiro');
    const originPin = L.marker([f.lat, f.lng], {
      draggable: true,
      icon: L.divIcon({
        className: '',
        html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:rgba(9,14,26,0.94);border:1.5px solid ${col};color:#f8fafc;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.75);cursor:grab;"><span style="width:8px;height:8px;border-radius:50%;background:${col};display:inline-block;"></span>${ptLabel}</div>`,
        iconSize: [130, 22], iconAnchor: [65, 11]
      })
    }).bindTooltip(`${ptLabel} — ${f.name} (Arrastra para mover)`).addTo(state.cmocGroups.fire);
    attachCmocEraser(originPin, delFn, `${ptLabel} (${f.name})`);
    originPin.on('dragend', (ev) => {
      const pos = ev.target.getLatLng();
      f.lat = pos.lat; f.lng = pos.lng;
      rebuildFireItemViewshed(f);
      computeKillZones();
      renderFireAndKillZones();
    });
  });

  state.killZones.forEach((z) => {
    const b = z.bounds;
    L.imageOverlay(z.dataUrl, [[b.south, b.west], [b.north, b.east]], { opacity: 0.88, interactive: false }).addTo(state.cmocGroups.kill);
    L.marker(z.center, {
      icon: L.divIcon({
        className: '',
        html: `<div class="px-2 py-0.5 rounded bg-rose-950/95 border border-rose-400 text-rose-200 text-[10px] font-bold whitespace-nowrap">ZONA DE MUERTE</div>`,
        iconSize: [104, 18], iconAnchor: [52, 9]
      })
    }).addTo(state.cmocGroups.kill);
  });

  renderFireList();
  updateCOCBadges();
}

function renderFireList() {
  const el = document.getElementById('fireList');
  if (!el) return;
  if (!state.fireItems.length) {
    el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin puntos de observación/tiro</div>';
    return;
  }
  el.innerHTML = state.fireItems.map((f, i) => `
    <div class="bg-obsidian-900 px-2 py-1.5 rounded space-y-0.5 border border-slate-800/80">
      <div class="flex items-center justify-between gap-1">
        <span class="truncate font-semibold ${f.side === 'blue' ? 'text-sky-300' : 'text-rose-300'}">${f.pointType}: ${f.name}</span>
        <div class="flex gap-1.5 shrink-0">
          <button type="button" onclick="focusFireItem(${i})" title="Ubicar" class="text-emerald-400 hover:text-emerald-200 cursor-pointer">◎</button>
          <button type="button" onclick="editFireItem(${i})" title="Editar" class="text-sky-400 hover:text-sky-200 cursor-pointer">✎</button>
          <button type="button" onclick="deleteFireItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
        </div>
      </div>
      <div class="text-[9.5px] font-mono-tac text-slate-400 truncate">${formatCoordByMode(f.lat, f.lng, state.coordMode)} · ${f.radiusM}m</div>
    </div>`).join('');
}
window.focusFireItem = (i) => { const f = state.fireItems[i]; if (f && state.cmocMap) state.cmocMap.setView([f.lat, f.lng], Math.max(state.cmocMap.getZoom(), 14)); };
window.editFireItem = (i) => {
  const f = state.fireItems[i]; if (!f) return;
  const nn = prompt('Nombre / Arma o Sensor:', f.name);
  if (nn !== null && nn.trim()) {
    f.name = nn.trim();
    f.pointType = /visor|observaci|binocul/i.test(f.name) ? 'Punto de Observación' : 'Punto de Tiro';
  }
  const nr = prompt('Alcance / Radio (m):', f.radiusM);
  if (nr !== null && !isNaN(Number(nr)) && Number(nr) >= 100) f.radiusM = Number(nr);
  rebuildFireItemViewshed(f);
  computeKillZones();
  renderFireAndKillZones();
};
window.deleteFireItem = (i) => { state.fireItems.splice(i, 1); computeKillZones(); renderFireAndKillZones(); };

// =========================================================================
// 3. CUBIERTAS Y ABRIGOS (ABRIGOS POR LÍNEA DE VISTA INVERTIDA + VEGETACIÓN)
// =========================================================================
function placeShelterOrigin(lat, lng) {
  if (!state.dem) return showToast('Primero ejecuta "Analizar Relieve (DEM)" en la pestaña Terreno.', 'warn');
  const radiusM = Math.max(500, Number(document.getElementById('inShelterRadius')?.value) || 5000);
  state.shelterOrigin = { lat, lng, radiusM };
  computeInvertedShelterOverlay();
  showToast(`Abrigos calculados desde el Punto de Vista del Enemigo (${radiusM} m).`, 'success');
}

function computeInvertedShelterOverlay() {
  if (!state.cmocGroups || !state.dem || !state.shelterOrigin) return;
  state.cmocGroups.shelter.clearLayers();
  const { lat: oLat, lng: oLng, radiusM } = state.shelterOrigin;

  const grid = computeViewshedGrid(oLat, oLng, radiusM, {
    hObsAdd: 3.5, hTgtAdd: 2.0, clearanceM: 5.5, gridMax: 240, clipToAO: true
  });
  const overlay = buildMaskOverlayData(grid, [20, 184, 166], 145, 0);
  state.shelterRaw = { width: overlay.width, height: overlay.height, rgba: overlay.rgba, bounds: overlay.bounds };

  const b = overlay.bounds;
  L.imageOverlay(overlay.dataUrl, [[b.south, b.west], [b.north, b.east]], { opacity: 0.78, interactive: false }).addTo(state.cmocGroups.shelter);
  L.circle([oLat, oLng], { radius: radiusM, color: '#14b8a6', weight: 1.5, dashArray: '6,6', fillOpacity: 0.0 }).addTo(state.cmocGroups.shelter);

  const obsPin = L.marker([oLat, oLng], {
    draggable: true,
    icon: L.divIcon({
      className: '',
      html: `<div class="px-2 py-0.5 rounded-full bg-teal-950 border-2 border-teal-400 text-teal-200 text-[10px] font-mono-tac font-bold whitespace-nowrap shadow-lg">👁 Punto de Vista del Enemigo (${(radiusM/1000).toFixed(1)}km)</div>`,
      iconSize: [215, 22], iconAnchor: [107, 11]
    })
  }).addTo(state.cmocGroups.shelter);
  obsPin.bindTooltip('Arrastra este punto para recalcular las zonas de Abrigo (desenfiladas tras elevaciones).');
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
