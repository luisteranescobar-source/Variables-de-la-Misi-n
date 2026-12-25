// =========================================================================
// INTERFAZ 3: COC / CMOC
// =========================================================================
function initCMOCMap() {
  if (state.cmocMap) { refreshMapSize(state.cmocMap); return; }
  const c = getAOCenter(), layers = createBaseLayers();
  const map = L.map('cmocMap', { center: [c.lat, c.lng], zoom: 12, layers: [layers.defaultLayer] });
  L.control.layers(layers.baseMaps, layers.overlays, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

  state.cmocGroups = {
    base: L.layerGroup().addTo(map), cm: L.layerGroup().addTo(map), ddaa: L.layerGroup().addTo(map),
    peaks: L.layerGroup().addTo(map), fire: L.layerGroup().addTo(map), kill: L.layerGroup().addTo(map),
    cover: L.layerGroup().addTo(map), pc: L.layerGroup().addTo(map)
  };

  map.on('mousemove', (e) => { if (state.cmocMode === 'cm_start' || state.cmocMode === 'cm_end') updateCMPreview(e.latlng.lat, e.latlng.lng); });
  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    if (state.cmocMode === 'cm_start') {
      state.cmStartPt = { lat, lng }; state.cmocMode = 'cm_end';
      document.getElementById('cmocBanner').textContent = 'CORREDOR (CM): Clic en el punto destino para fijar orientación';
    } else if (state.cmocMode === 'cm_end') finalizeCM(state.cmStartPt, { lat, lng });
    else if (state.cmocMode === 'fire') placeFireCircle(lat, lng);
    else if (state.cmocMode === 'cover_manual') placeCoverManual(lat, lng);
    else if (state.cmocMode === 'pc') { addPC(lat, lng, `PC-${state.pcItems.length + 1}`, 'Terreno clave agregado manualmente'); setCMOCMode('none'); }
  });

  state.cmocMap = map; attachResizeObserver('cmocMap', () => state.cmocMap);
  syncCMOCBaseObstacles(); refreshMapSize(map);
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
  ['btnPlaceCM', 'btnPlaceFire', 'btnPlaceCoverManual', 'btnPlacePC', 'btnEraseCMOC'].forEach(id => document.getElementById(id)?.classList.remove('tool-active'));
  if (state.cmPreviewLayer && state.cmocMap) { state.cmocMap.removeLayer(state.cmPreviewLayer); state.cmPreviewLayer = null; }
  state.cmStartPt = null;
  if (state.cmocMode === 'none') { mapEl.classList.remove('cursor-crosshair'); banner.classList.add('hidden'); }
  else {
    mapEl.classList.add('cursor-crosshair'); banner.classList.remove('hidden');
    const mapBtn = { cm_start: 'btnPlaceCM', fire: 'btnPlaceFire', cover_manual: 'btnPlaceCoverManual', pc: 'btnPlacePC', erase: 'btnEraseCMOC' };
    const texts = { cm_start: 'CORREDOR (CM): Clic en el inicio', fire: 'CAMPO DE TIRO: Clic en el mapa o cota dominante', cover_manual: 'CUBIERTA/ABRIGO: Clic en el mapa', pc: 'PUNTO CRÍTICO: Clic en el mapa', erase: 'MODO BORRADOR CMOC: Clic sobre cualquier corredor, DDAA, campo de tiro, cubierta o PC para eliminarlo' };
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
  if (state.reliefDataUrl && state.dem) L.imageOverlay(state.reliefDataUrl, [[state.dem.bounds.south, state.dem.bounds.west], [state.dem.bounds.north, state.dem.bounds.east]], { opacity: 0.55 }).addTo(state.cmocGroups.base);
  state.vegPolys.forEach(v => L.polygon(v.coords.map(p => [p.lat, p.lng]), { color: '#65a30d', weight: 1.5, fillOpacity: 0.25 }).addTo(state.cmocGroups.base));
  state.hydroData.forEach(h => L.polyline(h.coords.map(p => [p.lat, p.lng]), { color: '#00e5ff', weight: 2.5 }).addTo(state.cmocGroups.base));
}

function computeDynamicWidthM(lat, lng) {
  const spec = ECHELON_SPECS[document.getElementById('selEchelon').value];
  if (!state.dem) return { widthM: spec.maxW, valid: true, spec };
  const th = FORCE_THRESHOLDS[state.force]; let freeRadius = spec.maxW / 2; const degPerM = 1 / 111320;
  for (let dist = 100; dist <= spec.maxW / 2; dist += 100) {
    let hit = false;
    for (let ang = 0; ang < 360; ang += 45) {
      const r = ang * Math.PI / 180, s = sampleDEMAt(lat + Math.cos(r) * dist * degPerM, lng + Math.sin(r) * dist * degPerM);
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
  state.cmPreviewLayer = L.circle([lat, lng], { radius: widthM / 2, color: col, weight: 2, dashArray: '4,4', fillOpacity: 0.2 }).addTo(state.cmocMap);
  const st = document.getElementById('cmWidthStatus');
  st.textContent = valid ? `Ancho libre: ${widthM} m (${spec.cm}: ${spec.minW}–${spec.maxW} m)` : `Estrecho (${widthM} m < mín ${spec.minW} m). Baja de escalón.`;
  st.className = `text-[11px] font-mono-tac bg-obsidian-950 border rounded-lg px-2.5 py-1.5 ${valid ? 'text-emerald-300 border-slate-800' : 'text-rose-300 border-rose-500/60'}`;
}

function finalizeCM(start, end) {
  const { widthM, spec } = computeDynamicWidthM((start.lat + end.lat) / 2, (start.lng + end.lng) / 2);
  state.cmItems.push({ id: 'cm_' + Date.now(), name: `CM-${state.cmItems.length + 1} (${spec.cm})`, side: state.cmocSide, echelon: spec.cm, start, end, widthM, selected: true });
  setCMOCMode('none'); renderCMAndDDAA(); showToast(`Corredor agregado (${widthM} m).`, 'success');
}

function groupSelectedDDAA() {
  const sel = state.cmItems.filter(c => c.selected);
  if (sel.length < 2) return showToast('Selecciona al menos 2 Corredores.', 'warn');
  const avgStart = { lat: sel.reduce((s, c) => s + c.start.lat, 0) / sel.length, lng: sel.reduce((s, c) => s + c.start.lng, 0) / sel.length };
  const avgEnd = { lat: sel.reduce((s, c) => s + c.end.lat, 0) / sel.length, lng: sel.reduce((s, c) => s + c.end.lng, 0) / sel.length };
  state.ddaaItems.push({ id: 'ddaa_' + Date.now(), name: `D-${state.ddaaItems.length + 1}`, side: sel[0].side, start: avgStart, end: avgEnd, widthM: Math.round(sel.reduce((s, c) => s + c.widthM, 0) * 1.25), cmIds: sel.map(c => c.id) });
  renderCMAndDDAA(); showToast(`DDAA D-${state.ddaaItems.length} creada.`, 'success');
}

function renderCMAndDDAA() {
  if (!state.cmocGroups) return;
  state.cmocGroups.cm.clearLayers(); state.cmocGroups.ddaa.clearLayers();
  state.cmItems.forEach((c, idx) => {
    const col = c.side === 'blue' ? '#3b82f6' : '#ef4444';
    const l = L.polyline([[c.start.lat, c.start.lng], [c.end.lat, c.end.lng]], { color: col, weight: 5, opacity: 0.85 }).bindTooltip(`${c.name} | ${c.widthM} m (Clic der. borrar)`).addTo(state.cmocGroups.cm);
    attachCmocEraser(l, () => { state.cmItems.splice(idx, 1); renderCMAndDDAA(); }, c.name);
    L.circleMarker([c.end.lat, c.end.lng], { radius: 5, color: col, fillColor: '#fff', fillOpacity: 1 }).addTo(state.cmocGroups.cm);
  });
  state.ddaaItems.forEach((d, idx) => {
    const col = d.side === 'blue' ? '#1d4ed8' : '#b91c1c';
    const l = L.polyline([[d.start.lat, d.start.lng], [d.end.lat, d.end.lng]], { color: col, weight: 12, opacity: 0.45 }).bindTooltip(`DDAA ${d.name} (Clic der. borrar)`).addTo(state.cmocGroups.ddaa);
    attachCmocEraser(l, () => { state.ddaaItems.splice(idx, 1); renderCMAndDDAA(); }, `DDAA ${d.name}`);
    L.marker([d.end.lat, d.end.lng], { icon: L.divIcon({ className: '', html: `<div class="px-2 py-0.5 rounded bg-obsidian-950 border ${d.side === 'blue' ? 'border-blue-400 text-blue-300' : 'border-rose-400 text-rose-300'} font-mono-tac text-[11px] font-bold">${d.name}</div>`, iconSize: [40, 22] }) }).addTo(state.cmocGroups.ddaa);
  });
  const list = document.getElementById('cmList');
  list.innerHTML = !state.cmItems.length ? '<div class="text-center italic py-1 text-slate-500">Sin Corredores</div>' : state.cmItems.map((c, i) => `
    <label class="flex items-center justify-between bg-obsidian-900 px-2 py-1 rounded cursor-pointer">
      <span class="flex items-center gap-1.5"><input type="checkbox" ${c.selected ? 'checked' : ''} onchange="toggleCMSelect(${i}, this.checked)" class="accent-amber-400" /><span class="${c.side === 'blue' ? 'text-blue-300' : 'text-rose-300'} font-semibold">${c.name}</span></span>
      <span class="font-mono-tac text-[10px]">${c.widthM}m</span>
    </label>`).join('');
  updateCOCBadges();
}
window.toggleCMSelect = function(i, val) { if (state.cmItems[i]) state.cmItems[i].selected = val; };

function detectPeaks() {
  if (!state.dem) return showToast('Ejecuta "Analizar Relieve (DEM)" primero.', 'warn');
  const { width: W, height: H, bounds, elev } = state.dem, step = Math.max(4, Math.floor(Math.min(W, H) / 28)), candidates = [];
  for (let y = step; y < H - step; y += step) {
    const lat = bounds.north - (y / H) * (bounds.north - bounds.south);
    for (let x = step; x < W - step; x += step) {
      const lng = bounds.west + (x / W) * (bounds.east - bounds.west);
      if (pointInPolygon(lat, lng, state.vertices)) candidates.push({ lat, lng, elev: elev[y * W + x] });
    }
  }
  candidates.sort((a, b) => b.elev - a.elev); state.peaks = [];
  for (const c of candidates) { if (state.peaks.every(p => haversineM(p.lat, p.lng, c.lat, c.lng) > 650)) { state.peaks.push(c); if (state.peaks.length >= 6) break; } }
  state.cmocGroups.peaks.clearLayers();
  state.peaks.forEach(p => {
    const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="peak-icon">▲ ${Math.round(p.elev)}m</div>`, iconSize: [68, 20], iconAnchor: [34, 10] }) }).addTo(state.cmocGroups.peaks);
    m.on('click', () => { if (state.cmocMode === 'fire') placeFireCircle(p.lat, p.lng); });
  });
  showToast(`${state.peaks.length} cotas dominantes detectadas.`, 'success');
}

function placeFireCircle(lat, lng) {
  const sel = document.getElementById('selWeapon').value;
  const radiusM = sel === 'custom' ? Math.max(100, Number(document.getElementById('inCustomRadius').value) || 1000) : Number(sel);
  const label = sel === 'custom' ? `Alcance ${radiusM}m` : document.getElementById('selWeapon').selectedOptions[0].text;
  state.fireItems.push({ id: 'ct_' + Date.now(), name: label, side: state.cmocSide, lat, lng, radiusM });
  computeKillZones(); renderFireAndKillZones(); showToast(`Campo de Tiro colocado (${radiusM} m).`, 'success');
}

function computeKillZones() {
  state.killZones = [];
  for (let i = 0; i < state.fireItems.length; i++) {
    for (let j = i + 1; j < state.fireItems.length; j++) {
      const a = state.fireItems[i], b = state.fireItems[j], dist = haversineM(a.lat, a.lng, b.lat, b.lng);
      if (dist < a.radiusM + b.radiusM && dist > 10) {
        const pts = [], steps = 36, dLat = 1 / 111320, dLng = 1 / (111320 * Math.cos(a.lat * Math.PI / 180));
        for (let k = 0; k < steps; k++) { const ang = (k / steps) * Math.PI * 2, lat = a.lat + Math.cos(ang) * a.radiusM * dLat, lng = a.lng + Math.sin(ang) * a.radiusM * dLng; if (haversineM(lat, lng, b.lat, b.lng) <= b.radiusM) pts.push([lat, lng]); }
        for (let k = 0; k < steps; k++) { const ang = (k / steps) * Math.PI * 2, lat = b.lat + Math.cos(ang) * b.radiusM * dLat, lng = b.lng + Math.sin(ang) * b.radiusM * dLng; if (haversineM(lat, lng, a.lat, a.lng) <= a.radiusM) pts.push([lat, lng]); }
        if (pts.length >= 3) {
          const cLat = pts.reduce((s, p) => s + p[0], 0) / pts.length, cLng = pts.reduce((s, p) => s + p[1], 0) / pts.length;
          pts.sort((p1, p2) => Math.atan2(p1[0] - cLat, p1[1] - cLng) - Math.atan2(p2[0] - cLat, p2[1] - cLng));
          state.killZones.push({ id: `zm_${i}_${j}`, center: [cLat, cLng], coords: pts });
        }
      }
    }
  }
}

function renderFireAndKillZones() {
  if (!state.cmocGroups) return;
  state.cmocGroups.fire.clearLayers(); state.cmocGroups.kill.clearLayers();
  state.fireItems.forEach((f, idx) => {
    const col = f.side === 'blue' ? '#38bdf8' : '#f87171';
    const ci = L.circle([f.lat, f.lng], { radius: f.radiusM, color: col, weight: 2, dashArray: '6,4', fillColor: col, fillOpacity: 0.12 }).bindTooltip(`${f.name} (Clic der. borrar)`).addTo(state.cmocGroups.fire);
    attachCmocEraser(ci, () => { state.fireItems.splice(idx, 1); computeKillZones(); renderFireAndKillZones(); }, f.name);
  });
  state.killZones.forEach((z, idx) => {
    L.polygon(z.coords, { color: '#ef4444', weight: 2.5, fillColor: '#dc2626', fillOpacity: 0.42 }).bindTooltip(`ZONA DE MUERTE #${idx + 1}`).addTo(state.cmocGroups.kill);
    L.marker(z.center, { icon: L.divIcon({ className: '', html: `<div class="px-2 py-0.5 rounded bg-rose-950/95 border border-rose-400 text-rose-200 text-[10px] font-bold whitespace-nowrap">ZONA DE MUERTE</div>`, iconSize: [104, 18], iconAnchor: [52, 9] }) }).addTo(state.cmocGroups.kill);
  });
  updateCOCBadges();
}

function detectCoverAndShelter() {
  state.coverItems = state.coverItems.filter(c => !c.auto);
  state.vegPolys.forEach((v, i) => {
    const cLat = v.coords.reduce((s, p) => s + p.lat, 0) / v.coords.length, cLng = v.coords.reduce((s, p) => s + p.lng, 0) / v.coords.length;
    state.coverItems.push({ id: 'cov_v_' + i, label: v.type === 'impeditivo' ? 'Cubierta Buena (Veg. Alta/Aviación)' : 'Cubierta Parcial (Veg.)', lat: cLat, lng: cLng, radiusM: 220, auto: true });
  });
  if (state.dem) {
    const { width: W, height: H, bounds, elev } = state.dem, step = Math.max(6, Math.floor(Math.min(W, H) / 18)), lows = [];
    for (let y = step; y < H - step; y += step) {
      const lat = bounds.north - (y / H) * (bounds.north - bounds.south);
      for (let x = step; x < W - step; x += step) {
        const lng = bounds.west + (x / W) * (bounds.east - bounds.west);
        if (pointInPolygon(lat, lng, state.vertices)) lows.push({ lat, lng, elev: elev[y * W + x] });
      }
    }
    lows.sort((a, b) => a.elev - b.elev);
    lows.slice(0, 4).forEach((l, i) => state.coverItems.push({ id: 'cov_d_' + i, label: `Abrigo Natural (Quebrada ${Math.round(l.elev)}m)`, lat: l.lat, lng: l.lng, radiusM: 180, auto: true }));
  }
  renderCoverLayers(); showToast(`${state.coverItems.length} zonas de Cubiertas y Abrigos detectadas.`, 'success');
}

function placeCoverManual(lat, lng) {
  const label = document.getElementById('selCoverType').value;
  state.coverItems.push({ id: 'cov_m_' + Date.now(), label, lat, lng, radiusM: 200, auto: false });
  renderCoverLayers(); setCMOCMode('none'); showToast(`${label} marcada.`, 'success');
}

function renderCoverLayers() {
  if (!state.cmocGroups) return;
  state.cmocGroups.cover.clearLayers();
  state.coverItems.forEach((c, idx) => {
    const col = c.label.includes('Abrigo') ? '#14b8a6' : '#22c55e';
    const ci = L.circle([c.lat, c.lng], { radius: c.radiusM, color: col, weight: 2, dashArray: '4,4', fillColor: col, fillOpacity: 0.22 }).bindTooltip(`${c.label} (Clic der. borrar)`).addTo(state.cmocGroups.cover);
    attachCmocEraser(ci, () => { state.coverItems.splice(idx, 1); renderCoverLayers(); }, c.label);
  });
  updateCOCBadges();
}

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
  document.getElementById('badgeCover').textContent = `${state.coverItems.length} zonas`;
  document.getElementById('badgePC').textContent = `${state.pcItems.length} PC`;
}
