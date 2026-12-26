// =========================================================================
// CMOC.JS — Interfaz 3: COC / CMOC Doctrinal (ME 1-132) — v12
// - Corredores (>——<) en modo continuo + brillo al seleccionar en lista
// - DDAA: flechas huecas curvas + ramificación real en Y (un solo tronco limpio) + lista DDAA
// - Líneas de Fe (Crestas) reales por flujo D8 sobre DEM invertido (cero bucles) + desplegable de cotas
// - Observación y Campos de Tiro: Alcance Normal vs Realista + clic en nombre=editar, clic en tarjeta=iluminar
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
  const isChk = (id) => Boolean(document.getElementById(id)?.checked);

  // 1. Área de Operaciones (AO)
  if (state.vertices.length >= 3) {
    const poly = L.polygon(state.vertices.map(v => [v.lat, v.lng]), { color: '#f59e0b', weight: 2, dashArray: '6,5', fillOpacity: 0.04 }).addTo(state.cmocGroups.base);
    state.cmocMap.fitBounds(poly.getBounds(), { padding: [25, 25] });
  }

  // 2. Relieve DEM (respetando la opacidad y los filtros actuales de Terreno)
  if (state.reliefDataUrl && state.dem) {
    const op = Math.min(0.75, (Number(document.getElementById('rngOpacity')?.value) || 75) / 100);
    L.imageOverlay(state.reliefDataUrl, [[state.dem.bounds.south, state.dem.bounds.west], [state.dem.bounds.north, state.dem.bounds.east]], { opacity: op, interactive: false }).addTo(state.cmocGroups.base);
  }

  // 3. Vegetación (solo si está marcada en Terreno)
  if (isChk('chkShowVeg')) {
    state.vegPolys.forEach(v => {
      const col = v.cls === 'impeditivo' ? '#15803d' : (v.cls === 'restrictivo' ? '#84cc16' : '#34d399');
      L.polygon(v.coords.map(p => [p.lat, p.lng]), {
        color: col, weight: 1.8, fillColor: col, fillOpacity: v.cls === 'impeditivo' ? 0.42 : 0.22,
        dashArray: v.cls === 'restrictivo' ? '5,4' : '', interactive: false
      }).addTo(state.cmocGroups.base);
    });
  }

  // 4. Naturaleza del Suelo (solo si está marcada en Terreno)
  if (isChk('chkShowSoil')) {
    state.soilPolys.forEach(s => {
      const col = s.cls === 'impeditivo' ? '#b45309' : (s.cls === 'restrictivo' ? '#d97706' : '#a16207');
      L.polygon(s.coords.map(p => [p.lat, p.lng]), {
        color: col, weight: 1.8, dashArray: '4,4', fillColor: col, fillOpacity: 0.20, interactive: false
      }).addTo(state.cmocGroups.base);
    });
  }

  // 5. Hidrografía (solo si está marcada en Terreno)
  if (isChk('chkShowHydro')) {
    state.hydroData.forEach(h => {
      const col = h.cls === 'impeditivo' ? '#ef4444' : (h.cls === 'restrictivo' ? '#38bdf8' : '#22d3ee');
      if (h.kind === 'lake') {
        L.polygon(h.coords.map(p => [p.lat, p.lng]), { color: col, weight: 2, fillColor: '#00e5ff', fillOpacity: 0.32, interactive: false }).addTo(state.cmocGroups.base);
      } else {
        L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: col, weight: 2.8, interactive: false }).addTo(state.cmocGroups.base);
      }
    });
  }

  // 6. Obras de Arte (solo si están marcadas en Terreno)
  if (isChk('chkShowObras')) {
    state.obrasData.forEach(ob => {
      const icon = L.divIcon({ className: '', html: `<div class="obra-pin" style="pointer-events:none;">${ob.kind}: ${ob.name.slice(0, 12)}</div>`, iconSize: [100, 18], iconAnchor: [50, 9] });
      L.marker([ob.lat, ob.lng], { icon, interactive: false }).addTo(state.cmocGroups.base);
    });
  }

  // 7. Localidades (solo si están marcadas en Terreno)
  if (isChk('chkShowLoc')) {
    state.locPolys.forEach(l => {
      L.polygon(l.coords.map(p => [p.lat, p.lng]), {
        color: '#f43f5e', weight: 1.8, dashArray: '3,3', fillColor: '#e11d48', fillOpacity: 0.32, interactive: false
      }).addTo(state.cmocGroups.base);
    });
  }

  // 8. Sistema de Transportes (respetando los 4 sub-filtros de Terreno)
  if (isChk('chkShowRoads')) {
    const fAsf = isChk('chkRoadAsf'), fSemi = isChk('chkRoadSemi'), fTro = isChk('chkRoadTrocha'), fCam = isChk('chkRoadCamino');
    const styles = {
      asfaltada:     { color: '#f97316', weight: 3.0, opacity: 0.9, interactive: false },
      semiasfaltada: { color: '#facc15', weight: 2.2, opacity: 0.85, interactive: false },
      trocha:        { color: '#d97706', weight: 1.8, dashArray: '6,4', opacity: 0.8, interactive: false },
      camino:        { color: '#fde68a', weight: 1.4, dashArray: '2,4', opacity: 0.75, interactive: false }
    };
    state.roadsData.forEach(r => {
      if (r.roadType === 'asfaltada' && !fAsf) return;
      if (r.roadType === 'semiasfaltada' && !fSemi) return;
      if (r.roadType === 'trocha' && !fTro) return;
      if (r.roadType === 'camino' && !fCam) return;
      L.polyline(r.coords.map(p => [p.lat, p.lng]), styles[r.roadType] || styles.trocha).addTo(state.cmocGroups.base);
    });
  }

  // 9. Efectos CCMM sobre el Terreno (solo si están marcados en Terreno)
  if (isChk('chkShowCcmmFx')) {
    state.ccmmFxPolys.forEach(fx => {
      const isInund = fx.kind === 'inundada';
      L.polygon(fx.coords.map(p => [p.lat, p.lng]), {
        color: isInund ? '#ef4444' : '#3b82f6', weight: 1.8, dashArray: isInund ? '' : '5,4',
        fillColor: isInund ? '#dc2626' : '#2563eb', fillOpacity: 0.30, interactive: false
      }).addTo(state.cmocGroups.base);
    });
  }

  // 10. Si el Calco COC (fusión impeditiva) está activo en Terreno, reflejarlo también
  if (state.cocOverlayActive) {
    if (state.dem && state.reliefSplitUrls.impeditivo) {
      const b = state.dem.bounds;
      L.imageOverlay(state.reliefSplitUrls.impeditivo, [[b.south, b.west], [b.north, b.east]], { opacity: 0.8, interactive: false }).addTo(state.cmocGroups.base);
    }
    const cocStyle = { color: '#dc2626', weight: 2, fillColor: '#ef4444', fillOpacity: 0.45, dashArray: '4,3', interactive: false };
    state.vegPolys.filter(v => v.cls === 'impeditivo').forEach(v => L.polygon(v.coords.map(p => [p.lat, p.lng]), cocStyle).addTo(state.cmocGroups.base));
    state.soilPolys.filter(s => s.cls === 'impeditivo').forEach(s => L.polygon(s.coords.map(p => [p.lat, p.lng]), cocStyle).addTo(state.cmocGroups.base));
    state.hydroData.filter(h => h.cls === 'impeditivo').forEach(h => {
      if (h.kind === 'lake') L.polygon(h.coords.map(p => [p.lat, p.lng]), cocStyle).addTo(state.cmocGroups.base);
      else L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: '#ef4444', weight: 4.5, opacity: 0.9, interactive: false }).addTo(state.cmocGroups.base);
    });
    state.locPolys.forEach(l => L.polygon(l.coords.map(p => [p.lat, p.lng]), cocStyle).addTo(state.cmocGroups.base));
    state.ccmmFxPolys.filter(fx => fx.kind === 'inundada').forEach(fx => L.polygon(fx.coords.map(p => [p.lat, p.lng]), cocStyle).addTo(state.cmocGroups.base));
  }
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

// =========================================================================
// CONSTRUCCIÓN DE FLECHAS HUECAS CURVAS Y RAMIFICADAS EN Y (ÁRBOL LIMPIO)
// =========================================================================
function computeSpineAndHalfW(corridors, startOverride = null) {
  let sumDx = 0, sumDy = 0;
  corridors.forEach(c => { const d = latLngDeltaM(c.start, c.end); sumDx += d.dx; sumDy += d.dy; });
  const mag = Math.sqrt(sumDx * sumDx + sumDy * sumDy) || 1;
  const gUx = sumDx / mag, gUy = sumDy / mag;
  const ref = startOverride || corridors[0].start;

  const sorted = [...corridors].sort((a, b) => {
    const ma = { lat: (a.start.lat + a.end.lat) / 2, lng: (a.start.lng + a.end.lng) / 2 };
    const mb = { lat: (b.start.lat + b.end.lat) / 2, lng: (b.start.lng + b.end.lng) / 2 };
    const da = latLngDeltaM(ref, ma), db = latLngDeltaM(ref, mb);
    return (da.dx * gUx + da.dy * gUy) - (db.dx * gUx + db.dy * gUy);
  });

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

  const rawSpine = [];
  if (startOverride) rawSpine.push(startOverride);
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

  let maxHalfW = 400;
  stations.forEach(st => {
    if (st.items.length === 1) {
      maxHalfW = Math.max(maxHalfW, st.items[0].widthM * 0.56 + 130);
    } else {
      let spread = 0;
      for (let i = 0; i < st.items.length; i++) {
        for (let j = i + 1; j < st.items.length; j++) {
          const mi = { lat: (st.items[i].start.lat + st.items[i].end.lat) / 2, lng: (st.items[i].start.lng + st.items[i].end.lng) / 2 };
          const mj = { lat: (st.items[j].start.lat + st.items[j].end.lat) / 2, lng: (st.items[j].start.lng + st.items[j].end.lng) / 2 };
          spread = Math.max(spread, haversineM(mi.lat, mi.lng, mj.lat, mj.lng));
        }
      }
      const avgW = st.items.reduce((s, c) => s + c.widthM, 0) / st.items.length;
      maxHalfW = Math.max(maxHalfW, spread / 2 + avgW * 0.50 + 140);
    }
  });

  return { spine, halfW: maxHalfW };
}

function offsetSpineWalls(spine, halfW) {
  const left = [], right = [];
  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    const d = latLngDeltaM(prev, next);
    const l = Math.sqrt(d.dx * d.dx + d.dy * d.dy) || 1;
    const ux = d.dx / l, uy = d.dy / l;
    const px = -uy, py = ux;
    left.push(offsetLatLngM(spine[i].lat, spine[i].lng, px * halfW, py * halfW));
    right.push(offsetLatLngM(spine[i].lat, spine[i].lng, -px * halfW, -py * halfW));
  }
  return { left, right };
}

function buildArrowHeadAtEnd(spine, halfW) {
  const pEnd = spine[spine.length - 1], pPrev = spine[spine.length - 2] || spine[0];
  const d = latLngDeltaM(pPrev, pEnd);
  const l = Math.sqrt(d.dx * d.dx + d.dy * d.dy) || 1;
  const ux = d.dx / l, uy = d.dy / l;
  const px = -uy, py = ux;
  const headHalfW = halfW * 1.36;
  const headLen = Math.max(460, halfW * 1.12);
  return {
    wingLeft:  offsetLatLngM(pEnd.lat, pEnd.lng, px * headHalfW, py * headHalfW),
    tip:       offsetLatLngM(pEnd.lat, pEnd.lng, ux * headLen, uy * headLen),
    wingRight: offsetLatLngM(pEnd.lat, pEnd.lng, -px * headHalfW, -py * headHalfW)
  };
}

// Reconstruye TODAS las DDAA: si 2+ comparten corredores base, construye un único
// tronco común que se abre en ramas limpias en Y (sin paredes internas cruzadas)
function rebuildAllDdaaGeometries() {
  const cmById = {};
  state.cmItems.forEach(c => { cmById[c.id] = c; });

  // Agrupar DDAA conectadas por corredores compartidos del mismo bando
  const visited = new Set();
  const clusters = [];

  for (let i = 0; i < state.ddaaItems.length; i++) {
    if (visited.has(i)) continue;
    const cluster = [i];
    visited.add(i);
    let changed = true;
    while (changed) {
      changed = false;
      for (let j = 0; j < state.ddaaItems.length; j++) {
        if (visited.has(j)) continue;
        const dj = state.ddaaItems[j];
        const shares = cluster.some(ci => {
          const dc = state.ddaaItems[ci];
          return dc.side === dj.side && (dc.cmIds || []).some(id => (dj.cmIds || []).includes(id));
        });
        if (shares) { cluster.push(j); visited.add(j); changed = true; }
      }
    }
    clusters.push(cluster);
  }

  clusters.forEach(cluster => {
    if (cluster.length === 1) {
      const d = state.ddaaItems[cluster[0]];
      const cms = (d.cmIds || []).map(id => cmById[id]).filter(Boolean);
      if (cms.length < 1) { d.polylines = []; d.tip = null; return; }
      const { spine, halfW } = computeSpineAndHalfW(cms, null);
      const walls = offsetSpineWalls(spine, halfW);
      const head = buildArrowHeadAtEnd(spine, halfW);
      d.polylines = [[...walls.left, head.wingLeft, head.tip, head.wingRight, ...walls.right.reverse()]];
      d.tip = head.tip;
      d.isBranched = false;
      return;
    }

    // Clúster ramificado (2+ DDAA que comparten corredores base)
    const dList = cluster.map(idx => state.ddaaItems[idx]);
    // Corredores comunes a todas las DDAA del clúster (el tronco)
    let commonIds = [...(dList[0].cmIds || [])];
    for (let k = 1; k < dList.length; k++) {
      commonIds = commonIds.filter(id => (dList[k].cmIds || []).includes(id));
    }
    const trunkCms = commonIds.map(id => cmById[id]).filter(Boolean);

    if (trunkCms.length === 0) {
      // Fallback: dibujar cada una curva independiente
      dList.forEach(d => {
        const cms = (d.cmIds || []).map(id => cmById[id]).filter(Boolean);
        if (!cms.length) return;
        const { spine, halfW } = computeSpineAndHalfW(cms, null);
        const walls = offsetSpineWalls(spine, halfW);
        const head = buildArrowHeadAtEnd(spine, halfW);
        d.polylines = [[...walls.left, head.wingLeft, head.tip, head.wingRight, ...walls.right.reverse()]];
        d.tip = head.tip;
        d.isBranched = false;
      });
      return;
    }

    // 1. Geometría del tronco común
    const trunk = computeSpineAndHalfW(trunkCms, null);
    const trunkWalls = offsetSpineWalls(trunk.spine, trunk.halfW);
    const forkPt = trunk.spine[trunk.spine.length - 1];
    const forkPrev = trunk.spine[trunk.spine.length - 2] || trunk.spine[0];
    const td = latLngDeltaM(forkPrev, forkPt);
    const tl = Math.sqrt(td.dx * td.dx + td.dy * td.dy) || 1;
    const tUx = td.dx / tl, tUy = td.dy / tl;

    // 2. Construir cada rama exclusiva desde forkPt y ordenarlas de izquierda a derecha
    const branches = dList.map(d => {
      const exclCms = (d.cmIds || []).filter(id => !commonIds.includes(id)).map(id => cmById[id]).filter(Boolean);
      const useCms = exclCms.length ? exclCms : trunkCms;
      const br = computeSpineAndHalfW(useCms, forkPt);
      const brWalls = offsetSpineWalls(br.spine, br.halfW);
      const head = buildArrowHeadAtEnd(br.spine, br.halfW);
      const bd = latLngDeltaM(forkPt, head.tip);
      // Ángulo relativo respecto a la dirección del tronco (positivo = izquierda, negativo = derecha)
      const cross = tUx * bd.dy - tUy * bd.dx;
      const dot = tUx * bd.dx + tUy * bd.dy;
      const relAngle = Math.atan2(cross, dot);
      return { d, br, brWalls, head, relAngle };
    });

    // Ordenar de izquierda (relAngle mayor) a derecha (relAngle menor)
    branches.sort((a, b) => b.relAngle - a.relAngle);

    // 3. Coser las paredes externas e internas en una verdadera Y hueca sin líneas cruzadas
    // Limpiar polylines de todas y asignar segmentos limpios a cada DDAA
    branches.forEach(b => { b.d.polylines = []; b.d.tip = b.head.tip; b.d.isBranched = true; });

    // Rama más izquierda: lleva el borde izquierdo del tronco + borde izquierdo de la rama + punta
    const firstB = branches[0];
    const lastB = branches[branches.length - 1];

    // Borde izquierdo continuo: tronco izquierdo → rama izquierda → punta izquierda
    const leftOuter = [...trunkWalls.left, ...firstB.brWalls.left.slice(1), firstB.head.wingLeft, firstB.head.tip, firstB.head.wingRight];
    firstB.d.polylines.push(leftOuter);

    // Borde derecho continuo: punta derecha → rama derecha → tronco derecho (invertido)
    const rightOuter = [lastB.head.wingLeft, lastB.head.tip, lastB.head.wingRight, ...[...lastB.brWalls.right].reverse(), ...[...trunkWalls.right].reverse().slice(1)];
    lastB.d.polylines.push(rightOuter);

    // Uniones en V internas entre cada par consecutivo de ramas (intersección exacta en ENU, cero cruces)
    const intersectRays2D = (a1, a2, b1, b2) => {
      const r = a1;
      const p1 = { x: 0, y: 0 };
      const p2 = latLngDeltaM(r, a2);
      const q1 = latLngDeltaM(r, b1);
      const q2 = latLngDeltaM(r, b2);
      const rdx = p2.dx - p1.x, rdy = p2.dy - p1.y;
      const sdx = q2.dx - q1.dx, sdy = q2.dy - q1.dy;
      const denom = rdx * sdy - rdy * sdx;
      if (Math.abs(denom) < 1e-4) return null;
      const t = ((q1.dx - p1.x) * sdy - (q1.dy - p1.y) * sdx) / denom;
      return offsetLatLngM(r.lat, r.lng, rdx * t, rdy * t);
    };

    for (let k = 0; k < branches.length - 1; k++) {
      const bLeft = branches[k];
      const bRight = branches[k + 1];
      const rw = bLeft.brWalls.right;
      const lw = bRight.brWalls.left;
      // Tomar segmentos ya separados (desde el tercio medio hacia el origen) para intersectar limpiamente
      const iL = Math.min(rw.length - 1, Math.max(1, Math.floor(rw.length * 0.35)));
      const iR = Math.min(lw.length - 1, Math.max(1, Math.floor(lw.length * 0.35)));
      let vPt = intersectRays2D(rw[iL], rw[Math.max(0, iL - 1)], lw[iR], lw[Math.max(0, iR - 1)]);
      if (!vPt || haversineM(forkPt.lat, forkPt.lng, vPt.lat, vPt.lng) > trunk.halfW * 2.4) {
        // Respaldo seguro sobre la bisectriz hacia adelante
        vPt = offsetLatLngM(forkPt.lat, forkPt.lng, tUx * (trunk.halfW * 0.65), tUy * (trunk.halfW * 0.65));
      }
      // Recortar cualquier punto de las paredes internas que quede detrás de vPt
      const trimAfterV = (pts) => {
        const res = [];
        for (let idx = 0; idx < pts.length; idx++) {
          const dv = latLngDeltaM(vPt, pts[idx]);
          if (dv.dx * tUx + dv.dy * tUy > 120) res.push(pts[idx]);
        }
        return res;
      };
      const cleanLeftInner = trimAfterV(rw);
      const cleanRightInner = trimAfterV(lw);

      const innerLeftWall = [bLeft.head.wingRight, ...[...cleanLeftInner].reverse(), vPt];
      const innerRightWall = [vPt, ...cleanRightInner, bRight.head.wingLeft];

      bLeft.d.polylines.push(innerLeftWall);
      bRight.d.polylines.push(innerRightWall);
    }

    // Si hubiera ramas centrales (3+ ramas), agregar su punta de flecha
    for (let k = 1; k < branches.length - 1; k++) {
      const bm = branches[k];
      bm.d.polylines.push([bm.head.wingLeft, bm.head.tip, bm.head.wingRight]);
    }
  });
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

function evaluateCorridorTerrainDoctrinal(start, end) {
  const th = FORCE_THRESHOLDS[state.force];
  const samples = 14;
  let hitsImped = false, hitsRestr = false;
  let impedReason = '', restrReason = '';

  const checkPt = (lat, lng) => {
    // 1. Pendiente DEM
    const s = sampleDEMAt(lat, lng);
    if (s) {
      if (s.slope >= th.imped) { hitsImped = true; impedReason = `Relieve Impeditivo (${s.slope.toFixed(1)}% ≥ ${th.imped}%)`; return; }
      if (s.slope >= th.restr && !hitsRestr) { hitsRestr = true; restrReason = `Relieve Restrictivo (${s.slope.toFixed(1)}% ≥ ${th.restr}%)`; }
    }
    // 2. Localidades (siempre Impeditivo ME 1-132)
    for (const l of state.locPolys) {
      if (pointInPolygon(lat, lng, l.coords)) { hitsImped = true; impedReason = `Localidad (${l.name})`; return; }
    }
    // 3. Vegetación Impeditiva / Restrictiva
    for (const v of state.vegPolys) {
      if (pointInPolygon(lat, lng, v.coords)) {
        if (v.cls === 'impeditivo') { hitsImped = true; impedReason = `Vegetación Impeditiva (${v.vegType})`; return; }
        if (v.cls === 'restrictivo' && !hitsRestr) { hitsRestr = true; restrReason = `Vegetación Restrictiva (${v.vegType})`; }
      }
    }
    // 4. Suelo Impeditivo / Restrictivo
    for (const so of state.soilPolys) {
      if (pointInPolygon(lat, lng, so.coords)) {
        if (so.cls === 'impeditivo') { hitsImped = true; impedReason = `Suelo Impeditivo (${so.soilType})`; return; }
        if (so.cls === 'restrictivo' && !hitsRestr) { hitsRestr = true; restrReason = `Suelo Restrictivo (${so.soilType})`; }
      }
    }
    // 5. Efectos CCMM (Inundadas = Impeditivo, Enlodadas = Restrictivo)
    for (const fx of state.ccmmFxPolys) {
      if (pointInPolygon(lat, lng, fx.coords)) {
        if (fx.kind === 'inundada') { hitsImped = true; impedReason = `Zona Inundada (${fx.name})`; return; }
        if (!hitsRestr) { hitsRestr = true; restrReason = `Zona Enlodada (${fx.name})`; }
      }
    }
  };

  for (let i = 0; i <= samples; i++) {
    const frac = i / samples;
    const lat = start.lat + (end.lat - start.lat) * frac;
    const lng = start.lng + (end.lng - start.lng) * frac;
    checkPt(lat, lng);
    if (hitsImped) break;
  }
  return { hitsImped, impedReason, hitsRestr, restrReason };
}

function finalizeCM(start, end) {
  const midLat = (start.lat + end.lat) / 2, midLng = (start.lng + end.lng) / 2;
  const { widthM, valid, spec } = computeDynamicWidthM(midLat, midLng);

  // 1. BLOQUEO DOCTRINAL: Nunca permitir terreno Impeditivo
  const terrCheck = evaluateCorridorTerrainDoctrinal(start, end);
  if (terrCheck.hitsImped) {
    state.cmStartPt = null;
    state.cmocMode = 'cm_start';
    if (state.cmPreviewLayer && state.cmocMap) { state.cmocMap.removeLayer(state.cmPreviewLayer); state.cmPreviewLayer = null; }
    document.getElementById('cmocBanner').textContent = 'BLOQUEADO: Un Corredor de Movilidad NUNCA puede pasar por terreno Impeditivo. Elige otro paso.';
    showToast(`BLOQUEADO (ME 1-132): El corredor atraviesa ${terrCheck.impedReason}. Nunca puede cruzar terreno impeditivo.`, 'error');
    return;
  }

  // 2. BLOQUEO DOCTRINAL: Ancho mínimo del escalón (ej. >= 500 m para Compañía)
  if (!valid || widthM < spec.minW) {
    state.cmStartPt = null;
    state.cmocMode = 'cm_start';
    if (state.cmPreviewLayer && state.cmocMap) { state.cmocMap.removeLayer(state.cmPreviewLayer); state.cmPreviewLayer = null; }
    document.getElementById('cmocBanner').textContent = `BLOQUEADO: Paso estrecho (${widthM} m < mín ${spec.minW} m). Baja de escalón o busca un paso más ancho.`;
    showToast(`BLOQUEADO (ME 1-132): Ancho libre ${widthM} m es menor al mínimo doctrinal de ${spec.minW} m para ${spec.cm}.`, 'error');
    return;
  }

  // 3. CONFIRMACIÓN OBLIGATORIA: Terreno Restrictivo (muy raras veces permitido)
  if (terrCheck.hitsRestr) {
    const ok = confirm(
      `ADVERTENCIA DOCTRINAL (ME 1-132):

` +
      `Este Corredor de Movilidad atraviesa terreno RESTRICTIVO (${terrCheck.restrReason}).
` +
      `Según el reglamento, muy raras veces un Corredor de Movilidad pasa por terreno restrictivo.

` +
      `¿Deseas confirmar y colocar el corredor de todas formas?`
    );
    if (!ok) {
      state.cmStartPt = null;
      state.cmocMode = 'cm_start';
      if (state.cmPreviewLayer && state.cmocMap) { state.cmocMap.removeLayer(state.cmPreviewLayer); state.cmPreviewLayer = null; }
      document.getElementById('cmocBanner').textContent = 'CORREDOR (CM) [MODO CONTINUO]: Cancelado. Elige un nuevo inicio.';
      showToast('Colocación de corredor en terreno restrictivo cancelada.', 'info');
      return;
    }
  }

  const newItem = {
    id: 'cm_' + Date.now(),
    name: `CM-${state.cmItems.length + 1} (${spec.cm})`,
    sym: spec.sym,
    side: state.cmocSide,
    echelon: spec.cm,
    start, end, widthM, selected: true
  };
  state.cmItems.push(newItem);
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

  const ddaa = {
    id: 'ddaa_' + Date.now(),
    name: `D-${state.ddaaItems.length + 1}`,
    side: sel[0].side,
    cmIds: sel.map(c => c.id),
    polylines: [],
    tip: null
  };
  state.ddaaItems.push(ddaa);
  renderCMAndDDAA();
  showToast(`DDAA ${ddaa.name} creada (${sel.length} corredores).`, 'success');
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

window.highlightDDAA = function(ddaaId) {
  state.highlightedDdaaId = (state.highlightedDdaaId === ddaaId) ? null : ddaaId;
  const target = state.ddaaItems.find(d => d.id === state.highlightedDdaaId);
  if (target && target.tip && state.cmocMap) {
    state.cmocMap.panTo([target.tip.lat, target.tip.lng], { animate: true });
  }
  renderCMAndDDAA();
};

window.deleteDDAA = function(idx) {
  state.ddaaItems.splice(idx, 1);
  renderCMAndDDAA();
};

function renderCMAndDDAA() {
  if (!state.cmocGroups) return;
  rebuildAllDdaaGeometries();
  state.cmocGroups.cm.clearLayers();
  state.cmocGroups.ddaa.clearLayers();

  // Corredores (>——<)
  state.cmItems.forEach((c, idx) => {
    const isHl = state.highlightedCmId === c.id;
    const col = c.side === 'blue' ? '#3b82f6' : '#ef4444';
    const g = buildCorridorGeometry(c.start, c.end, c.widthM);
    const delFn = () => { state.cmItems.splice(idx, 1); renderCMAndDDAA(); };

    if (isHl) {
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

  // DDAA (Flechas huecas curvas / ramificadas en Y limpia)
  state.ddaaItems.forEach((d, idx) => {
    const isHl = state.highlightedDdaaId === d.id;
    const col = d.side === 'blue' ? '#2563eb' : '#dc2626';
    const delFn = () => { state.ddaaItems.splice(idx, 1); renderCMAndDDAA(); };

    (d.polylines || []).forEach(line => {
      if (line.length < 2) return;
      if (isHl) {
        L.polyline(line.map(p => [p.lat, p.lng]), { color: '#facc15', weight: 11, opacity: 0.55, interactive: false }).addTo(state.cmocGroups.ddaa);
      }
      const l = L.polyline(line.map(p => [p.lat, p.lng]), { color: isHl ? '#fef08a' : col, weight: 4.5, opacity: 0.94 })
        .bindTooltip(`DDAA ${d.name} (${d.cmIds?.length || 2} CM) (Clic der. borrar)`).addTo(state.cmocGroups.ddaa);
      attachCmocEraser(l, delFn, `DDAA ${d.name}`);
    });

    if (d.tip) {
      const tm = L.marker([d.tip.lat, d.tip.lng], {
        icon: L.divIcon({
          className: '',
          html: `<div class="px-2 py-0.5 rounded bg-obsidian-950 border-2 ${isHl ? 'border-amber-400 text-amber-200' : (d.side === 'blue' ? 'border-blue-400 text-blue-300' : 'border-rose-400 text-rose-300')} font-mono-tac text-[11px] font-extrabold">${d.name}</div>`,
          iconSize: [42, 22], iconAnchor: [21, 11]
        })
      }).addTo(state.cmocGroups.ddaa);
      attachCmocEraser(tm, delFn, `DDAA ${d.name}`);
    }
  });

  // Lista CM
  const list = document.getElementById('cmList');
  list.innerHTML = !state.cmItems.length ? '<div class="text-center italic py-1 text-slate-500">Sin Corredores</div>' : state.cmItems.map((c, i) => {
    const isHl = state.highlightedCmId === c.id;
    return `
    <div onclick="highlightCM('${c.id}')" class="flex items-center justify-between px-2 py-1 rounded cursor-pointer transition ${isHl ? 'bg-amber-500/20 border border-amber-400/70' : 'bg-obsidian-900 hover:bg-slate-800/90 border border-transparent'}">
      <span class="flex items-center gap-1.5">
        <input type="checkbox" ${c.selected ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleCMSelect(${i}, this.checked)" class="accent-amber-400" />
        <span class="${isHl ? 'text-amber-200' : (c.side === 'blue' ? 'text-blue-300' : 'text-rose-300')} font-semibold">${c.name} [${c.sym || '|'}]</span>
      </span>
      <span class="flex items-center gap-1.5 shrink-0">
        <span class="font-mono-tac text-[10px] ${isHl ? 'text-amber-300 font-bold' : 'text-slate-400'}">${c.widthM}m</span>
        <button type="button" onclick="event.stopPropagation(); profileCorridor(${i})" title="Ver Perfil DEM / LOS de este corredor" class="text-sky-400 hover:text-sky-200 text-xs cursor-pointer">⛰</button>
      </span>
    </div>`;
  }).join('');

  // Lista DDAA
  const dList = document.getElementById('ddaaList');
  if (dList) {
    dList.innerHTML = !state.ddaaItems.length ? '<div class="text-center italic py-1 text-slate-500">Sin DDAA creadas</div>' : state.ddaaItems.map((d, i) => {
      const isHl = state.highlightedDdaaId === d.id;
      return `
      <div onclick="highlightDDAA('${d.id}')" class="flex items-center justify-between px-2 py-1 rounded cursor-pointer transition ${isHl ? 'bg-amber-500/20 border border-amber-400/70' : 'bg-obsidian-900 hover:bg-slate-800/90 border border-transparent'}">
        <span class="truncate font-semibold ${isHl ? 'text-amber-200' : (d.side === 'blue' ? 'text-blue-300' : 'text-rose-300')}">${d.name} <span class="text-[9.5px] text-slate-400 font-normal">(${d.cmIds?.length || 0} CM${d.isBranched ? ' · Rama' : ''})</span></span>
        <span class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="event.stopPropagation(); profileDDAA(${i})" title="Ver Perfil DEM / LOS de esta DDAA" class="text-sky-400 hover:text-sky-200 text-xs cursor-pointer">⛰</button>
          <button type="button" onclick="event.stopPropagation(); deleteDDAA(${i})" title="Eliminar DDAA" class="text-rose-400 hover:text-rose-200 font-bold cursor-pointer">✕</button>
        </span>
      </div>`;
    }).join('');
  }
  updateCOCBadges();
}
window.toggleCMSelect = function(i, val) { if (state.cmItems[i]) state.cmItems[i].selected = val; };

// =========================================================================
// 2. LÍNEAS DE FE (CRESTAS REALES POR FLUJO D8 SOBRE DEM INVERTIDO — CERO BUCLES)
// =========================================================================
function detectPeaks() {
  if (!state.dem) return showToast('Ejecuta "Analizar Relieve (DEM)" en la pestaña Terreno primero.', 'warn');
  const { width: W, height: H, bounds, elev } = state.dem;

  // 1. Grilla de trabajo (~90px) + 2 pasadas de suavizado 3x3
  const gSize = 90;
  const aspect = W / H;
  const gW = aspect >= 1 ? gSize : Math.max(30, Math.round(gSize * aspect));
  const gH = aspect >= 1 ? Math.max(30, Math.round(gSize / aspect)) : gSize;
  let gElev = new Float32Array(gW * gH);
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

  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(gElev);
    for (let y = 1; y < gH - 1; y++) {
      for (let x = 1; x < gW - 1; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += gElev[(y + dy) * gW + (x + dx)];
        next[y * gW + x] = s / 9;
      }
    }
    gElev = next;
  }

  // 2. Flujo D8 sobre DEM INVERTIDO: invE = maxE - gElev
  //    Las crestas (filos superiores) se convierten en "cauces" donde converge el flujo.
  const N = gW * gH;
  const invE = new Float32Array(N);
  for (let i = 0; i < N; i++) invE[i] = maxE - gElev[i];

  const flowTo = new Int32Array(N);
  flowTo.fill(-1);
  const inDegree = new Int32Array(N);

  const offsets = [[-1, -1, 1.414], [0, -1, 1], [1, -1, 1.414], [-1, 0, 1], [1, 0, 1], [-1, 1, 1.414], [0, 1, 1], [1, 1, 1.414]];
  for (let y = 1; y < gH - 1; y++) {
    for (let x = 1; x < gW - 1; x++) {
      const idx = y * gW + x;
      if (!gInAO[idx]) continue;
      let bestSlope = 0, bestTarget = -1;
      const e0 = invE[idx];
      for (const [dx, dy, dist] of offsets) {
        const ni = (y + dy) * gW + (x + dx);
        if (!gInAO[ni]) continue;
        const sl = (e0 - invE[ni]) / dist;
        if (sl > bestSlope) { bestSlope = sl; bestTarget = ni; }
      }
      if (bestTarget >= 0) {
        flowTo[idx] = bestTarget;
        inDegree[bestTarget]++;
      }
    }
  }

  // 3. Acumulación de flujo topológica (DAG garantizado: CERO bucles posibles)
  const accum = new Float32Array(N);
  accum.fill(1);
  const queue = [];
  for (let i = 0; i < N; i++) if (gInAO[i] && inDegree[i] === 0) queue.push(i);
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    const v = flowTo[u];
    if (v >= 0) {
      accum[v] += accum[u];
      inDegree[v]--;
      if (inDegree[v] === 0) queue.push(v);
    }
  }

  // 4. Extraer líneas de fe (crestas) donde el flujo invertido converge sobre terreno elevado
  const elevFloor = minE + (maxE - minE) * 0.20;
  const ridgeThresh = 14;
  const isRidge = new Uint8Array(N);
  const ridgeInDeg = new Int32Array(N);

  for (let i = 0; i < N; i++) {
    if (gInAO[i] && accum[i] >= ridgeThresh && gElev[i] >= elevFloor) {
      isRidge[i] = 1;
    }
  }
  for (let i = 0; i < N; i++) {
    if (isRidge[i] && flowTo[i] >= 0 && isRidge[flowTo[i]]) {
      ridgeInDeg[flowTo[i]]++;
    }
  }

  const toLL = (idx) => {
    const gx = idx % gW, gy = Math.floor(idx / gW);
    return {
      lat: bounds.north - (gy / (gH - 1)) * (bounds.north - bounds.south),
      lng: bounds.west + (gx / (gW - 1)) * (bounds.east - bounds.west)
    };
  };

  // Trazar cada rama de cresta desde sus nacientes (ridgeInDeg === 0) siguiendo flowTo
  state.ridgeLines = [];
  const traced = new Uint8Array(N);
  const starts = [];
  for (let i = 0; i < N; i++) if (isRidge[i] && ridgeInDeg[i] === 0) starts.push(i);
  // Ordenar nacientes por elevación descendente para priorizar las crestas principales
  starts.sort((a, b) => gElev[b] - gElev[a]);

  for (const sIdx of starts) {
    const chain = [];
    let cur = sIdx;
    while (cur >= 0 && isRidge[cur]) {
      chain.push(toLL(cur));
      if (traced[cur]) break; // se une limpiamente a una cresta ya trazada (sin duplicar ni hacer bucles)
      traced[cur] = 1;
      cur = flowTo[cur];
    }
    if (chain.length >= 4) {
      state.ridgeLines.push(smoothPolylineChaikin(chain, 1));
    }
  }

  // 5. Detectar Cotas Dominantes (máximos locales sobre las crestas)
  const peakCands = [];
  for (let i = 0; i < N; i++) {
    if (isRidge[i] && flowTo[i] === -1) {
      const ll = toLL(i);
      peakCands.push({ lat: ll.lat, lng: ll.lng, elev: gElev[i] });
    }
  }
  // Complementar con los puntos más altos del AO si hubiera pocos sumideros
  for (let i = 0; i < N; i++) {
    if (isRidge[i]) {
      const ll = toLL(i);
      peakCands.push({ lat: ll.lat, lng: ll.lng, elev: gElev[i] });
    }
  }
  peakCands.sort((a, b) => b.elev - a.elev);
  state.peaks = [];
  for (const c of peakCands) {
    if (state.peaks.every(p => haversineM(p.lat, p.lng, c.lat, c.lng) > 520)) {
      state.peaks.push(c);
      if (state.peaks.length >= 8) break;
    }
  }

  renderPeaksAndRidges();
  showToast(`${state.ridgeLines.length} líneas de fe (crestas reales) y ${state.peaks.length} cotas dominantes.`, 'success');
}

window.highlightPeak = function(idx) {
  state.highlightedPeakIdx = (state.highlightedPeakIdx === idx) ? null : idx;
  const p = state.peaks[idx];
  if (p && state.cmocMap) state.cmocMap.setView([p.lat, p.lng], Math.max(state.cmocMap.getZoom(), 14));
  renderPeaksAndRidges();
};

function renderPeaksList() {
  const sum = document.getElementById('peaksDropdownSummary');
  const el = document.getElementById('peaksList');
  if (sum) sum.textContent = `Listado de Cotas Dominantes (${state.peaks.length})`;
  if (!el) return;
  if (!state.peaks.length) {
    el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin cotas detectadas</div>';
    return;
  }
  el.innerHTML = state.peaks.map((p, i) => {
    const isHl = state.highlightedPeakIdx === i;
    return `
    <div onclick="highlightPeak(${i})" class="flex items-center justify-between gap-1 px-2 py-1 rounded cursor-pointer transition ${isHl ? 'bg-amber-500/20 border border-amber-400/70' : 'bg-obsidian-900 hover:bg-slate-800/90 border border-transparent'}">
      <div class="truncate">
        <span class="font-bold ${isHl ? 'text-amber-300' : 'text-sky-300'}">▲ Cota ${i + 1}: ${Math.round(p.elev)} m</span>
        <div class="text-[9px] font-mono-tac text-slate-400 truncate">${formatCoordByMode(p.lat, p.lng, state.coordMode)}</div>
      </div>
      <span class="text-emerald-400 text-[10px] shrink-0">◎</span>
    </div>`;
  }).join('');
}

function renderPeaksAndRidges() {
  if (!state.cmocGroups) return;
  state.cmocGroups.ridges.clearLayers();
  state.cmocGroups.peaks.clearLayers();

  state.ridgeLines.forEach(line => {
    L.polyline(line.map(p => [p.lat, p.lng]), {
      color: '#38bdf8', weight: 2.6, dashArray: '7,4', opacity: 0.92
    }).bindTooltip('Línea de Fe / Cresta topográfica').addTo(state.cmocGroups.ridges);
  });

  state.peaks.forEach((p, idx) => {
    const isHl = state.highlightedPeakIdx === idx;
    const m = L.marker([p.lat, p.lng], {
      draggable: true,
      icon: L.divIcon({
        className: '',
        html: `<div class="peak-icon" style="cursor:grab;${isHl ? 'border:2px solid #facc15;box-shadow:0 0 14px #facc15;color:#fef08a;' : ''}">▲ ${Math.round(p.elev)}m</div>`,
        iconSize: [74, 22], iconAnchor: [37, 11]
      })
    }).addTo(state.cmocGroups.peaks);

    m.bindTooltip(`Cota ${idx + 1} (${Math.round(p.elev)} msnm) — Arrastrable sobre la línea de fe`);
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

  renderPeaksList();
}

// =========================================================================
// MOTOR DE LÍNEA DE VISTA REAL (VIEWSHED PÍXEL A PÍXEL) + MODO NORMAL/REALISTA
// =========================================================================

// --- UTILIDADES DE SECTOR DE TIRO (ABANICO) ---
function azimuthToCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function bearingDegFromTo(lat1, lng1, lat2, lng2) {
  const d = latLngDeltaM({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 });
  return (Math.atan2(d.dx, d.dy) * 180 / Math.PI + 360) % 360;
}

function isAngleInSector(bearing, azimuthDeg, sectorDeg) {
  if (!sectorDeg || sectorDeg >= 360) return true;
  let diff = Math.abs(bearing - azimuthDeg) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff <= (sectorDeg / 2);
}

function buildSectorPolygonCoords(lat, lng, radiusM, azimuthDeg, sectorDeg, steps = 28) {
  const pts = [{ lat, lng }];
  const startA = azimuthDeg - sectorDeg / 2;
  for (let i = 0; i <= steps; i++) {
    const ang = (startA + (sectorDeg * i) / steps) * Math.PI / 180;
    pts.push(offsetLatLngM(lat, lng, Math.sin(ang) * radiusM, Math.cos(ang) * radiusM));
  }
  pts.push({ lat, lng });
  return pts;
}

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
  if (mode === 'realistic' && !state.dem) {
    showToast('Sin DEM cargado: ejecuta "Analizar Relieve (DEM)" en 1. Terreno para que el Alcance Realista calcule sombras del relieve.', 'warn');
  } else {
    showToast(`Modo cambiado a: ${mode === 'normal' ? 'Alcance Normal (Círculos completos)' : 'Alcance Realista (Relieve DEM)'}.`, 'info');
  }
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
  const { hObsAdd = 3.5, hTgtAdd = 2.0, clearanceM = 5.0, gridMax = 180, clipToAO = false, sectorDeg = 360, azimuthDeg = 0 } = opts;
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
      if (sectorDeg < 360 && dist > 15 && !isAngleInSector(bearingDegFromTo(oLat, oLng, lat, lng), azimuthDeg, sectorDeg)) continue;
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
  const grid = computeViewshedGrid(f.lat, f.lng, f.radiusM, { hObsAdd: 3.5, hTgtAdd: 2.0, clearanceM: 5.0, gridMax: 180, clipToAO: false, sectorDeg: f.sectorDeg || 360, azimuthDeg: f.azimuthDeg || 0 });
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

  const sectorDeg = Number(document.getElementById('selFireSector')?.value) || 360;
  const azimuthDeg = ((Number(document.getElementById('inFireAzimuth')?.value) || 0) % 360 + 360) % 360;
  const item = { id: 'ct_' + Date.now(), name: label, pointType, side: state.cmocSide, lat, lng, radiusM, sectorDeg, azimuthDeg };
  rebuildFireItemViewshed(item);
  state.fireItems.push(item);
  computeKillZones();
  renderFireAndKillZones();
  if (state.fireViewMode === 'realistic' && !state.dem) {
    showToast(`${pointType} colocado (Sin DEM: analiza el Relieve en 1. Terreno para sombras reales).`, 'warn');
  } else {
    showToast(`${pointType} colocado (${radiusM} m).`, 'success');
  }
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
          const dist = haversineM(f.lat, f.lng, lat, lng);
          if (dist <= f.radiusM && isAngleInSector(bearingDegFromTo(f.lat, f.lng, lat, lng), f.azimuthDeg || 0, f.sectorDeg || 360)) {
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

window.highlightFireItem = function(fireId) {
  state.highlightedFireId = (state.highlightedFireId === fireId) ? null : fireId;
  const f = state.fireItems.find(x => x.id === state.highlightedFireId);
  if (f && state.cmocMap) state.cmocMap.panTo([f.lat, f.lng], { animate: true });
  renderFireAndKillZones();
};

function renderFireAndKillZones() {
  if (!state.cmocGroups) return;
  state.cmocGroups.fire.clearLayers();
  state.cmocGroups.kill.clearLayers();
  const isNormal = state.fireViewMode === 'normal';

  state.fireItems.forEach((f, idx) => {
    const isHl = state.highlightedFireId === f.id;
    const col = f.side === 'blue' ? '#38bdf8' : '#f87171';
    const delFn = () => { state.fireItems.splice(idx, 1); computeKillZones(); renderFireAndKillZones(); };

    const secDeg = f.sectorDeg || 360;
    const azDeg = f.azimuthDeg || 0;
    const secPts = secDeg < 360 ? buildSectorPolygonCoords(f.lat, f.lng, f.radiusM, azDeg, secDeg) : null;

    f._hlLayer = null;
    if (isHl) {
      f._hlLayer = secPts
        ? L.polygon(secPts.map(p => [p.lat, p.lng]), { color: '#facc15', weight: 6, opacity: 0.6, fillOpacity: 0.0, interactive: false }).addTo(state.cmocGroups.fire)
        : L.circle([f.lat, f.lng], { radius: f.radiusM, color: '#facc15', weight: 6, opacity: 0.6, fillOpacity: 0.0, interactive: false }).addTo(state.cmocGroups.fire);
    }

    const ringOpts = {
      color: isHl ? '#fef08a' : col,
      weight: isHl ? 3 : (isNormal ? 2.2 : 1.8),
      dashArray: isNormal ? '' : '6,5',
      fillColor: col,
      fillOpacity: isNormal ? 0.24 : 0.0
    };
    const ring = secPts
      ? L.polygon(secPts.map(p => [p.lat, p.lng]), ringOpts).bindTooltip(`${f.pointType} — ${f.name} (${f.radiusM} m · Sector ${secDeg}° Az ${azDeg}°)`).addTo(state.cmocGroups.fire)
      : L.circle([f.lat, f.lng], { radius: f.radiusM, ...ringOpts }).bindTooltip(`${f.pointType} — ${f.name} (${f.radiusM} m)`).addTo(state.cmocGroups.fire);
    f._ringLayer = ring;
    attachCmocEraser(ring, delFn, f.name);

    if (!isNormal && f.overlay && f.overlay.dataUrl) {
      const b = f.overlay.bounds;
      L.imageOverlay(f.overlay.dataUrl, [[b.south, b.west], [b.north, b.east]], { opacity: 0.85, interactive: false }).addTo(state.cmocGroups.fire);
    }

    const ptLabel = f.pointType || (/visor|observaci|binocul/i.test(f.name) ? 'Punto de Observación' : 'Punto de Tiro');
    const originPin = L.marker([f.lat, f.lng], {
      draggable: true,
      icon: L.divIcon({
        className: '',
        html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:rgba(9,14,26,0.95);border:${isHl ? '2px solid #facc15' : '1.5px solid ' + col};color:${isHl ? '#fef08a' : '#f8fafc'};font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:${isHl ? '0 0 16px #facc15' : '0 3px 10px rgba(0,0,0,0.75)'};cursor:grab;"><span style="width:8px;height:8px;border-radius:50%;background:${isHl ? '#facc15' : col};display:inline-block;"></span>${ptLabel}</div>`,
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

    // 4. Manija giratoria arrastrable en el mapa para rotar el Sector Abanico 360°
    if (secDeg < 360) {
      const azRad = azDeg * Math.PI / 180;
      const handlePt = offsetLatLngM(f.lat, f.lng, Math.sin(azRad) * f.radiusM, Math.cos(azRad) * f.radiusM);
      const rotHandle = L.marker([handlePt.lat, handlePt.lng], {
        draggable: true,
        icon: L.divIcon({
          className: '',
          html: `<div style="display:inline-flex;align-items:center;gap:3px;padding:2px 6px;border-radius:999px;background:#090e1a;border:1.5px solid #facc15;color:#fef08a;font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.85);cursor:grab;">↻ ${String(Math.round(azDeg)).padStart(3,'0')}° ${azimuthToCardinal(azDeg)}</div>`,
          iconSize: [74, 20], iconAnchor: [37, 10]
        })
      }).bindTooltip('Arrastra para girar la dirección (Azimut) del sector de tiro 360°').addTo(state.cmocGroups.fire);

      f._rotHandle = rotHandle;
      rotHandle.on('drag', (ev) => {
        const pos = ev.target.getLatLng();
        const az = Math.round(bearingDegFromTo(f.lat, f.lng, pos.lat, pos.lng));
        f.azimuthDeg = az;
        const pts = buildSectorPolygonCoords(f.lat, f.lng, f.radiusM, az, secDeg).map(p => [p.lat, p.lng]);
        if (f._ringLayer && f._ringLayer.setLatLngs) f._ringLayer.setLatLngs(pts);
        if (f._hlLayer && f._hlLayer.setLatLngs) f._hlLayer.setLatLngs(pts);
        const lbl = document.getElementById('lblFireAz_' + idx);
        if (lbl) lbl.textContent = `${String(az).padStart(3,'0')}° ${azimuthToCardinal(az)}`;
      });
      rotHandle.on('dragend', (ev) => {
        const pos = ev.target.getLatLng();
        f.azimuthDeg = Math.round(bearingDegFromTo(f.lat, f.lng, pos.lat, pos.lng));
        rebuildFireItemViewshed(f);
        computeKillZones();
        renderFireAndKillZones();
      });
    } else {
      f._rotHandle = null;
    }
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

// Lista de Observación/Tiro:
// - Clic SOLO sobre el nombre = editar
// - Clic en cualquier otra parte de la tarjeta = iluminar/ubicar en el mapa
// - Clic en ✕ = eliminar
function renderFireList() {
  const el = document.getElementById('fireList');
  if (!el) return;
  if (!state.fireItems.length) {
    el.innerHTML = '<div class="text-center italic py-1 text-slate-500">Sin puntos de observación/tiro</div>';
    return;
  }
  el.innerHTML = state.fireItems.map((f, i) => {
    const isHl = state.highlightedFireId === f.id;
    return `
    <div onclick="highlightFireItem('${f.id}')" class="px-2 py-1.5 rounded space-y-0.5 cursor-pointer transition ${isHl ? 'bg-amber-500/20 border border-amber-400/70' : 'bg-obsidian-900 hover:bg-slate-800/90 border border-slate-800/80'}">
      <div class="flex items-center justify-between gap-1">
        <span onclick="event.stopPropagation(); editFireItem(${i})" title="Clic en el nombre para editar" class="truncate font-semibold underline decoration-dotted underline-offset-2 hover:text-white ${isHl ? 'text-amber-200' : (f.side === 'blue' ? 'text-sky-300' : 'text-rose-300')}">${f.pointType}: ${f.name}</span>
        <button type="button" onclick="event.stopPropagation(); deleteFireItem(${i})" title="Eliminar" class="text-rose-400 hover:text-rose-200 font-bold cursor-pointer shrink-0 ml-1">✕</button>
      </div>
      <div class="text-[9.5px] font-mono-tac text-slate-400 truncate">${formatCoordByMode(f.lat, f.lng, state.coordMode)} · ${f.radiusM}m${(f.sectorDeg && f.sectorDeg < 360) ? ` · Sector ${f.sectorDeg}° · Az ${String(Math.round(f.azimuthDeg || 0)).padStart(3,'0')}° ${azimuthToCardinal(f.azimuthDeg || 0)}` : ''}</div>
      ${(f.sectorDeg && f.sectorDeg < 360) ? `
      <div onclick="event.stopPropagation()" class="flex items-center gap-2 pt-1">
        <span class="text-[9px] font-mono-tac text-amber-300 shrink-0">↻ Az</span>
        <input type="range" min="0" max="359" value="${Math.round(f.azimuthDeg || 0)}"
          oninput="previewFireAzimuth(${i}, this.value)"
          onchange="commitFireAzimuth(${i}, this.value)"
          class="flex-1 accent-amber-400 cursor-pointer" />
        <span id="lblFireAz_${i}" class="text-[9.5px] font-mono-tac text-amber-200 w-12 text-right shrink-0">${String(Math.round(f.azimuthDeg || 0)).padStart(3,'0')}° ${azimuthToCardinal(f.azimuthDeg || 0)}</span>
      </div>` : ''}
    </div>`;
  }).join('');
}

window.editFireItem = (i) => {
  const f = state.fireItems[i]; if (!f) return;
  const nn = prompt('Nombre / Arma o Sensor:', f.name);
  if (nn !== null && nn.trim()) {
    f.name = nn.trim();
    f.pointType = /visor|observaci|binocul/i.test(f.name) ? 'Punto de Observación' : 'Punto de Tiro';
  }
  const nr = prompt('Alcance / Radio (m):', f.radiusM);
  if (nr !== null && !isNaN(Number(nr)) && Number(nr) >= 100) f.radiusM = Number(nr);
  const ns = prompt('Cobertura angular (360, 120, 90, 60):', f.sectorDeg || 360);
  if (ns !== null && !isNaN(Number(ns)) && Number(ns) >= 15) f.sectorDeg = Math.min(360, Number(ns));
  if ((f.sectorDeg || 360) < 360) {
    const na = prompt('Azimut / Dirección (0°=N, 90°=E, 180°=S, 270°=O):', f.azimuthDeg || 0);
    if (na !== null && !isNaN(Number(na))) f.azimuthDeg = ((Number(na) % 360) + 360) % 360;
  }
  rebuildFireItemViewshed(f);
  computeKillZones();
  renderFireAndKillZones();
};
window.previewFireAzimuth = (i, val) => {
  const f = state.fireItems[i]; if (!f) return;
  const az = ((Number(val) % 360) + 360) % 360;
  f.azimuthDeg = az;
  const lbl = document.getElementById('lblFireAz_' + i);
  if (lbl) lbl.textContent = `${String(Math.round(az)).padStart(3,'0')}° ${azimuthToCardinal(az)}`;
  const secDeg = f.sectorDeg || 360;
  if (secDeg < 360) {
    const pts = buildSectorPolygonCoords(f.lat, f.lng, f.radiusM, az, secDeg).map(p => [p.lat, p.lng]);
    if (f._ringLayer && f._ringLayer.setLatLngs) f._ringLayer.setLatLngs(pts);
    if (f._hlLayer && f._hlLayer.setLatLngs) f._hlLayer.setLatLngs(pts);
    if (f._rotHandle) {
      const azRad = az * Math.PI / 180;
      const hp = offsetLatLngM(f.lat, f.lng, Math.sin(azRad) * f.radiusM, Math.cos(azRad) * f.radiusM);
      f._rotHandle.setLatLng([hp.lat, hp.lng]);
    }
  }
};
window.commitFireAzimuth = (i, val) => {
  const f = state.fireItems[i]; if (!f) return;
  f.azimuthDeg = ((Number(val) % 360) + 360) % 360;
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

// =========================================================================
// V14: TABLA COMPARATIVA DE DIRECCIONES DE APROXIMACIÓN (ME 1-132)
// =========================================================================
function openCompareDDAAModal() {
  if (!state.ddaaItems.length) {
    return showToast('Primero agrupa al menos 1 o 2 DDAA para compararlas.', 'warn');
  }
  const cmById = {};
  state.cmItems.forEach(c => { cmById[c.id] = c; });

  const rows = state.ddaaItems.map(d => {
    const cms = (d.cmIds || []).map(id => cmById[id]).filter(Boolean);
    let totalLenM = 0, minW = Infinity, maxW = 0;
    const centers = [];
    cms.forEach(c => {
      totalLenM += haversineM(c.start.lat, c.start.lng, c.end.lat, c.end.lng);
      if (c.widthM < minW) minW = c.widthM;
      if (c.widthM > maxW) maxW = c.widthM;
      centers.push({ lat: (c.start.lat + c.end.lat) / 2, lng: (c.start.lng + c.end.lng) / 2 });
    });
    if (!cms.length) { minW = 0; maxW = 0; }

    // Puntos Críticos dentro de 1.2 km de algún corredor de la DDAA
    const nearPC = state.pcItems.filter(pc =>
      centers.some(ct => haversineM(ct.lat, ct.lng, pc.lat, pc.lng) <= 1200)
    ).length;

    // Cubiertas/Abrigos dentro de 1.0 km
    const nearCov = state.coverItems.filter(cv =>
      centers.some(ct => haversineM(ct.lat, ct.lng, cv.lat, cv.lng) <= 1000)
    ).length;

    // Puntaje doctrinal simple: mayor ancho mínimo + acceso a PC + cubiertas - longitud excesiva
    const score = (minW / 100) + nearPC * 3 + nearCov * 1.5 - (totalLenM / 4000);
    return {
      name: d.name, side: d.side, cmCount: cms.length,
      lenKm: (totalLenM / 1000).toFixed(2),
      minW, maxW, nearPC, nearCov, score
    };
  });

  rows.sort((a, b) => b.score - a.score);
  const best = rows[0];

  document.getElementById('compareDDAABody').innerHTML = rows.map((r, i) => `
    <tr class="${i === 0 ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}">
      <td class="p-2.5 font-bold ${r.side === 'blue' ? 'text-sky-300' : 'text-rose-300'}">${r.name} ${i === 0 ? '★' : ''}</td>
      <td class="p-2.5 text-slate-200">${r.cmCount} CM</td>
      <td class="p-2.5 text-slate-200">${r.lenKm} km</td>
      <td class="p-2.5 text-amber-300">${r.minW}m / ${r.maxW}m</td>
      <td class="p-2.5 text-amber-200">${r.nearPC} PC</td>
      <td class="p-2.5 text-emerald-300">${r.nearCov} zonas</td>
      <td class="p-2.5 font-sans font-bold ${i === 0 ? 'text-emerald-400' : 'text-slate-400'}">${i === 0 ? 'MÁS FAVORABLE' : 'ALTERNA'}</td>
    </tr>`).join('');

  document.getElementById('compareDDAAConclusion').innerHTML =
    `<strong>Conclusión Doctrinal (ME 1-132):</strong> La Dirección de Aproximación <strong class="text-white">${best.name}</strong> presenta la mejor combinación de espacio de maniobra (ancho mínimo ${best.minW} m), longitud (${best.lenKm} km), acceso a Puntos Críticos (${best.nearPC}) y cubiertas disponibles (${best.nearCov}), constituyendo la opción más favorable para la maniobra principal.`;

  document.getElementById('modalCompareDDAA').classList.remove('hidden');
}

window.profileCorridor = function(i) {
  const c = state.cmItems[i]; if (!c) return;
  renderDynamicProfileDock([c.start, c.end], `⛰ PERFIL ${c.name}`, state.cmocMap);
};

window.profileDDAA = function(i) {
  const d = state.ddaaItems[i]; if (!d) return;
  const cmById = {}; state.cmItems.forEach(c => { cmById[c.id] = c; });
  const cms = (d.cmIds || []).map(id => cmById[id]).filter(Boolean);
  if (!cms.length) return showToast('Esta DDAA no tiene corredores válidos.', 'warn');
  const { spine } = computeSpineAndHalfW(cms, null);
  renderDynamicProfileDock(spine, `⛰ PERFIL DDAA ${d.name}`, state.cmocMap);
};
