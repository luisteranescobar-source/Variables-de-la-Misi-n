// ============================================================================
// CMOC.JS - Interfaz 3: COC/CMOC, Corredores Dinámicos, DDAA, Campos de Tiro,
//           Zonas de Muerte, Cubiertas/Abrigos y Puntos Críticos
// ============================================================================

window.mapCmoc = null;
let cmocBaseGroup = null;
let cmocReliefOverlay = null;
let cmocCorridorGroup = null;
let cmocDdaaGroup = null;
let cmocFireGroup = null;
let cmocDeathGroup = null;
let cmocCoverGroup = null;
let cmocCriticalGroup = null;
let cmocPreviewGroup = null;

let cmocTool = null; // null | 'corridor' | 'fire' | 'critical'
let corridorStartPt = null;

function initCmocMap() {
  if (window.mapCmoc) return;
  const bases = createBaseLayers();
  window.mapCmoc = L.map('map-cmoc', {
    center: [APP_STATE.ccmm.lat, APP_STATE.ccmm.lng],
    zoom: 13,
    layers: [bases.defaultLayer]
  });
  L.control.layers(bases.baseMaps, bases.overlays, { position: 'topright' }).addTo(window.mapCmoc);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(window.mapCmoc);

  cmocBaseGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocCorridorGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocDdaaGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocFireGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocDeathGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocCoverGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocCriticalGroup = L.layerGroup().addTo(window.mapCmoc);
  cmocPreviewGroup = L.layerGroup().addTo(window.mapCmoc);

  window.mapCmoc.on('mousemove', (e) => {
    const utm = latLngToUTM(e.latlng.lat, e.latlng.lng);
    const hud = document.getElementById('hud-coords-cmoc');
    if (hud) hud.textContent = `UTM: ${utm.text} | WGS84: ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
    if (cmocTool === 'corridor') {
      renderCorridorLivePreview(e.latlng);
    }
  });

  window.mapCmoc.on('click', (e) => {
    if (cmocTool === 'corridor') {
      handleCorridorClick(e.latlng);
    } else if (cmocTool === 'fire') {
      addFireFieldAt(e.latlng.lat, e.latlng.lng);
    } else if (cmocTool === 'critical') {
      addCriticalPointAt(e.latlng.lat, e.latlng.lng, 'Punto Crítico manual', 'Definido por el operador según ME 1-132');
    }
  });
}

function syncCmocBaseLayers() {
  if (!window.mapCmoc || !cmocBaseGroup) return;
  cmocBaseGroup.clearLayers();
  if (cmocReliefOverlay) { window.mapCmoc.removeLayer(cmocReliefOverlay); cmocReliefOverlay = null; }

  if (APP_STATE.aoPoints.length >= 3) {
    const poly = L.polygon(APP_STATE.aoPoints.map(p => [p.lat, p.lng]), {
      color: '#f59e0b', weight: 2, dashArray: '6,4', fillOpacity: 0.03
    }).addTo(cmocBaseGroup);
    window.mapCmoc.fitBounds(poly.getBounds(), { padding: [25, 25] });
  }

  if (APP_STATE.dem.loaded) {
    const dataUrl = buildReliefCanvasDataUrl();
    const b = APP_STATE.dem.bounds;
    cmocReliefOverlay = L.imageOverlay(dataUrl, [[b.south, b.west], [b.north, b.east]], { opacity: 0.55 }).addTo(window.mapCmoc);
  }

  APP_STATE.vegPolygons.forEach(v => {
    const color = v.type === 'impeditivo' ? '#15803d' : '#4ade80';
    L.polygon(v.latlngs, { color, weight: 1.5, fillColor: color, fillOpacity: 0.35 }).addTo(cmocBaseGroup);
  });
  APP_STATE.hydroFeatures.forEach(h => {
    if (h.isPoly) L.polygon(h.latlngs, { color: '#0ea5e9', weight: 1.5, fillOpacity: 0.4 }).addTo(cmocBaseGroup);
    else L.polyline(h.latlngs, { color: '#38bdf8', weight: 2.5 }).addTo(cmocBaseGroup);
  });

  renderAllCmocOverlays();
}

function setCmocTool(tool) {
  cmocTool = (cmocTool === tool) ? null : tool;
  corridorStartPt = null;
  if (cmocPreviewGroup) cmocPreviewGroup.clearLayers();
  document.getElementById('btn-tool-corridor')?.classList.toggle('active-mode', cmocTool === 'corridor');
  document.getElementById('btn-tool-fire')?.classList.toggle('active-mode', cmocTool === 'fire');
  document.getElementById('btn-tool-critical')?.classList.toggle('active-mode', cmocTool === 'critical');

  if (cmocTool === 'corridor') showToast('Mueve el cursor para ver el ancho dinámico. Clic 1: inicio, Clic 2: dirección.');
  if (cmocTool === 'fire') showToast('Haz clic en una cota dominante o punto del mapa para colocar el Campo de Tiro.');
  if (cmocTool === 'critical') showToast('Haz clic en el mapa para agregar un Punto Crítico.');
}

function setCmocSide(side) {
  APP_STATE.cmoc.side = side;
  document.getElementById('btn-side-amigo')?.classList.toggle('active-mode', side === 'amigo');
  document.getElementById('btn-side-enemigo')?.classList.toggle('active-mode', side === 'enemigo');
}

function updateEscalonInfo() {
  const esc = document.getElementById('sel-cmoc-escalon').value;
  APP_STATE.cmoc.escalon = esc;
  const info = ESCALONES_DOCTRINA[esc];
  document.getElementById('lbl-escalon-info').innerHTML =
    `<b>CM:</b> ${info.cmVal} (${info.minW}–${info.maxW} m) | <b>DDAA:</b> ${info.ddaaVal}`;
}

// Verifica si un punto es terreno impeditivo (DEM o Vegetación impeditiva)
function isPointImpeditive(lat, lng) {
  const sample = sampleDemAt(lat, lng);
  if (sample && classifySlopeME1132(sample.slopePct, APP_STATE.dem.force) === 'impeditivo') return true;
  for (const v of APP_STATE.vegPolygons) {
    if (v.type === 'impeditivo') {
      const poly = v.latlngs.map(p => ({ lat: p[0], lng: p[1] }));
      if (pointInPolygon(lat, lng, poly)) return true;
    }
  }
  return false;
}

// Calcula el ancho libre disponible alrededor de un punto (achicándose ante terreno impeditivo)
function computeDynamicCorridorWidth(lat, lng, escalonKey) {
  const doc = ESCALONES_DOCTRINA[escalonKey];
  if (!APP_STATE.dem.loaded) {
    return { widthM: doc.maxW, status: 'ok', msg: `Ancho máximo (${doc.maxW} m)` };
  }
  const maxHalf = doc.maxW / 2;
  const stepM = 50;
  let clearHalf = maxHalf;

  // Muestrear en 4 direcciones perpendiculares/diagonales para detectar estrechamiento
  const dirs = [[0, 1], [1, 0], [0.707, 0.707], [0.707, -0.707]];
  for (const [dLatU, dLngU] of dirs) {
    let distPos = 0, distNeg = 0;
    for (let m = stepM; m <= maxHalf; m += stepM) {
      const pLat = lat + (dLatU * m) / 110540;
      const pLng = lng + (dLngU * m) / (111320 * Math.cos(lat * Math.PI / 180));
      if (isPointImpeditive(pLat, pLng)) break;
      distPos = m;
    }
    for (let m = stepM; m <= maxHalf; m += stepM) {
      const pLat = lat - (dLatU * m) / 110540;
      const pLng = lng - (dLngU * m) / (111320 * Math.cos(lat * Math.PI / 180));
      if (isPointImpeditive(pLat, pLng)) break;
      distNeg = m;
    }
    const dirWidth = distPos + distNeg;
    if (dirWidth < clearHalf * 2) clearHalf = dirWidth / 2;
  }

  const finalW = Math.round(clearHalf * 2);
  if (finalW < doc.minW) {
    return { widthM: Math.max(80, finalW), status: 'narrow', msg: `Estrecho (${finalW} m < mín ${doc.minW} m). Sugiere bajar escalón.` };
  }
  if (finalW < doc.maxW) {
    return { widthM: finalW, status: 'adjusted', msg: `Ajustado por terreno impeditivo: ${finalW} m` };
  }
  return { widthM: doc.maxW, status: 'ok', msg: `Ancho óptimo: ${doc.maxW} m` };
}

function renderCorridorLivePreview(latlng) {
  if (!cmocPreviewGroup) return;
  cmocPreviewGroup.clearLayers();
  const res = computeDynamicCorridorWidth(latlng.lat, latlng.lng, APP_STATE.cmoc.escalon);
  const color = res.status === 'narrow' ? '#ef4444' : (APP_STATE.cmoc.side === 'amigo' ? '#3b82f6' : '#f97316');

  L.circle([latlng.lat, latlng.lng], {
    radius: res.widthM / 2, color, weight: 2, dashArray: '5,4', fillOpacity: 0.15
  }).addTo(cmocPreviewGroup);

  if (corridorStartPt) {
    L.polyline([[corridorStartPt.lat, corridorStartPt.lng], [latlng.lat, latlng.lng]], {
      color, weight: 4, dashArray: '6,4'
    }).addTo(cmocPreviewGroup);
  }

  const lbl = document.getElementById('lbl-corridor-live');
  if (lbl) {
    lbl.textContent = res.msg;
    lbl.style.color = res.status === 'narrow' ? '#f87171' : '#4ade80';
  }
}

function handleCorridorClick(latlng) {
  if (!corridorStartPt) {
    corridorStartPt = { lat: latlng.lat, lng: latlng.lng };
    showToast('Punto inicial fijado. Haz clic en el punto final para orientar la flecha del Corredor.');
    return;
  }
  const midLat = (corridorStartPt.lat + latlng.lat) / 2;
  const midLng = (corridorStartPt.lng + latlng.lng) / 2;
  const doc = ESCALONES_DOCTRINA[APP_STATE.cmoc.escalon];
  const res = computeDynamicCorridorWidth(midLat, midLng, APP_STATE.cmoc.escalon);

  APP_STATE.cmoc.corridors.push({
    id: Date.now(),
    name: `CM-${APP_STATE.cmoc.corridors.length + 1} (${doc.cmVal})`,
    side: APP_STATE.cmoc.side,
    escalon: APP_STATE.cmoc.escalon,
    widthM: res.widthM,
    maxWidthM: doc.maxW,
    minWidthM: doc.minW,
    status: res.status,
    p1: { ...corridorStartPt },
    p2: { lat: latlng.lat, lng: latlng.lng }
  });

  corridorStartPt = null;
  cmocPreviewGroup.clearLayers();
  renderAllCmocOverlays();
  showToast(res.status === 'narrow'
    ? 'Corredor agregado con ALERTA: paso menor al mínimo doctrinal.'
    : `Corredor de Movilidad agregado (${res.widthM} m).`);
}

function groupCorridorsIntoDDAA() {
  const side = APP_STATE.cmoc.side;
  const sideCorridors = APP_STATE.cmoc.corridors.filter(c => c.side === side);
  if (sideCorridors.length < 2) {
    return showToast(`Necesitas al menos 2 Corredores de Movilidad (${side === 'amigo' ? 'Amigos' : 'Enemigos'}) para formar una DDAA.`);
  }
  const doc = ESCALONES_DOCTRINA[APP_STATE.cmoc.escalon];
  const pts = [];
  sideCorridors.forEach(c => {
    pts.push(turf.point([c.p1.lng, c.p1.lat]));
    pts.push(turf.point([c.p2.lng, c.p2.lat]));
  });
  const fc = turf.featureCollection(pts);
  const hull = turf.convex(fc) || turf.bboxPolygon(turf.bbox(fc));
  const buffered = turf.buffer(hull, Math.max(0.2, doc.minW / 2000), { units: 'kilometers' });
  const coords = buffered.geometry.coordinates[0].map(c => [c[1], c[0]]);

  APP_STATE.cmoc.ddaas.push({
    id: Date.now(),
    name: `DDAA-${APP_STATE.cmoc.ddaas.length + 1} (${doc.ddaaVal})`,
    side,
    escalon: APP_STATE.cmoc.escalon,
    corridorIds: sideCorridors.map(c => c.id),
    polygon: coords
  });
  renderAllCmocOverlays();
  showToast(`Dirección de Aproximación (${doc.ddaaVal}) generada agrupando ${sideCorridors.length} corredores.`);
}

// --- OBSERVACIÓN, CAMPOS DE TIRO Y ZONAS DE MUERTE ---
function detectHighPointsDEM() {
  if (!APP_STATE.dem.loaded) return showToast('Primero ejecuta "ANALIZAR RELIEVE (DEM)" en la pestaña Terreno.');
  const d = APP_STATE.dem;
  const candidates = [];
  const step = Math.max(4, Math.floor(d.width / 18));

  for (let r = step; r < d.height - step; r += step) {
    for (let c = step; c < d.width - step; c += step) {
      let bestE = -Infinity, bestR = r, bestC = c;
      for (let rr = r - step; rr <= r + step; rr += 2) {
        for (let cc = c - step; cc <= c + step; cc += 2) {
          if (rr < 0 || rr >= d.height || cc < 0 || cc >= d.width) continue;
          const e = d.elevations[rr * d.width + cc];
          if (e > bestE) { bestE = e; bestR = rr; bestC = cc; }
        }
      }
      const lat = d.bounds.north - (bestR / (d.height - 1)) * (d.bounds.north - d.bounds.south);
      const lng = d.bounds.west + (bestC / (d.width - 1)) * (d.bounds.east - d.bounds.west);
      if (pointInPolygon(lat, lng, APP_STATE.aoPoints)) {
        candidates.push({ elev: bestE, lat, lng });
      }
    }
  }

  candidates.sort((a, b) => b.elev - a.elev);
  const selected = [];
  for (const cand of candidates) {
    if (selected.length >= 6) break;
    const tooClose = selected.some(s => turf.distance([s.lng, s.lat], [cand.lng, cand.lat], { units: 'kilometers' }) < 0.7);
    if (!tooClose) selected.push({ id: Date.now() + selected.length, elev: Math.round(cand.elev), lat: cand.lat, lng: cand.lng });
  }

  APP_STATE.cmoc.highPoints = selected;
  renderAllCmocOverlays();
  showToast(`Se identificaron ${selected.length} cotas dominantes en el AO.`);
}

function updateWeaponRadiusUI() {
  const key = document.getElementById('sel-cmoc-weapon').value;
  const w = WEAPON_CATALOG[key];
  if (w && key !== 'custom') {
    document.getElementById('in-cmoc-radius').value = w.radiusM;
  }
}

function addFireFieldAt(lat, lng) {
  const key = document.getElementById('sel-cmoc-weapon').value;
  const radiusM = Number(document.getElementById('in-cmoc-radius').value) || 500;
  const wName = WEAPON_CATALOG[key]?.name || 'Arma';
  APP_STATE.cmoc.fireFields.push({
    id: Date.now(),
    name: `${wName} (${radiusM} m)`,
    side: APP_STATE.cmoc.side,
    weapon: wName,
    radiusM,
    lat, lng
  });
  computeDeathZones();
  renderAllCmocOverlays();
  showToast(`Campo de tiro colocado (${radiusM} m).`);
}

function computeDeathZones() {
  const fields = APP_STATE.cmoc.fireFields;
  const zones = [];
  const circles = fields.map(f => turf.circle([f.lng, f.lat], f.radiusM / 1000, { steps: 36, units: 'kilometers' }));

  for (let i = 0; i < circles.length; i++) {
    for (let j = i + 1; j < circles.length; j++) {
      try {
        const inter = turf.intersect(circles[i], circles[j]);
        if (inter) {
          const areaKm2 = turf.area(inter) / 1e6;
          if (areaKm2 > 0.001) {
            zones.push({
              id: Date.now() + i * 100 + j,
              label: `Zona de Muerte ${zones.length + 1}`,
              areaKm2,
              geojson: inter
            });
          }
        }
      } catch (e) {}
    }
  }
  APP_STATE.cmoc.deathZones = zones;
}

// --- CUBIERTAS Y ABRIGOS ---
function analyzeCoverAndShelter() {
  if (!APP_STATE.dem.loaded) return showToast('Primero analiza el Relieve (DEM) en la pestaña Terreno.');
  const items = [];
  const d = APP_STATE.dem;
  const step = Math.max(8, Math.floor(d.width / 12));

  // Detectar abrigos (depresiones / quebradas locales en el DEM)
  for (let r = step; r < d.height - step; r += step) {
    for (let c = step; c < d.width - step; c += step) {
      const e = d.elevations[r * d.width + c];
      const eAvg = (d.elevations[(r-step)*d.width + c] + d.elevations[(r+step)*d.width + c] +
                    d.elevations[r*d.width + (c-step)] + d.elevations[r*d.width + (c+step)]) / 4;
      if (eAvg - e > 18) {
        const lat = d.bounds.north - (r / (d.height - 1)) * (d.bounds.north - d.bounds.south);
        const lng = d.bounds.west + (c / (d.width - 1)) * (d.bounds.east - d.bounds.west);
        if (pointInPolygon(lat, lng, APP_STATE.aoPoints) && items.length < 6) {
          items.push({
            id: Date.now() + items.length,
            kind: 'abrigo',
            quality: (eAvg - e > 35) ? 'bueno' : 'parcial',
            note: `Depresión/contrapendiente (-${Math.round(eAvg - e)} m): Abrigo contra fuego directo`,
            lat, lng
          });
        }
      }
    }
  }

  // Cubiertas desde vegetación manual
  APP_STATE.vegPolygons.forEach((v, idx) => {
    const mid = v.latlngs[0];
    items.push({
      id: Date.now() + 50 + idx,
      kind: 'cubierta',
      quality: v.type === 'impeditivo' ? 'bueno' : 'parcial',
      note: `${v.name}: Cubierta contra observación terrestre y aérea enemiga`,
      lat: mid[0], lng: mid[1]
    });
  });

  APP_STATE.cmoc.coverShelters = items;
  renderAllCmocOverlays();
  showToast(`Se identificaron ${items.length} zonas de Cubiertas y Abrigos.`);
}

// --- PUNTOS CRÍTICOS (TERRENO CLAVE) ---
function suggestCriticalPoints() {
  if (APP_STATE.cmoc.highPoints.length === 0 && APP_STATE.dem.loaded) {
    detectHighPointsDEM();
  }
  const top = APP_STATE.cmoc.highPoints.slice(0, 3);
  if (top.length === 0) return showToast('Analiza primero el Relieve (DEM) para sugerir cotas dominantes.');

  top.forEach((hp, idx) => {
    addCriticalPointAt(hp.lat, hp.lng, `PC-${APP_STATE.cmoc.criticalPoints.length + 1} (Cota ${hp.elev}m)`,
      'Altura dominante sugerida: proporciona observación y dominio sobre direcciones de aproximación (ME 1-132).');
  });
  showToast('Puntos Críticos sugeridos. Puedes editarlos o borrarlos manualmente.');
}

function addCriticalPointAt(lat, lng, name, reason) {
  const num = APP_STATE.cmoc.criticalPoints.length + 1;
  APP_STATE.cmoc.criticalPoints.push({
    id: Date.now() + Math.floor(Math.random() * 1000),
    num,
    name: name || `PC-${num}`,
    reason: reason || 'Terreno clave definido por el operador.',
    lat, lng
  });
  renderAllCmocOverlays();
}

function editCriticalPoint(idx) {
  const pc = APP_STATE.cmoc.criticalPoints[idx];
  if (!pc) return;
  const newName = prompt('Nombre del Punto Crítico:', pc.name);
  if (newName !== null && newName.trim()) pc.name = newName.trim();
  const newReason = prompt('Justificación táctica (ME 1-132):', pc.reason);
  if (newReason !== null && newReason.trim()) pc.reason = newReason.trim();
  renderAllCmocOverlays();
}

function deleteCriticalPoint(idx) {
  APP_STATE.cmoc.criticalPoints.splice(idx, 1);
  APP_STATE.cmoc.criticalPoints.forEach((p, i) => p.num = i + 1);
  renderAllCmocOverlays();
}

function deleteCorridor(idx) { APP_STATE.cmoc.corridors.splice(idx, 1); renderAllCmocOverlays(); }
function deleteDdaa(idx) { APP_STATE.cmoc.ddaas.splice(idx, 1); renderAllCmocOverlays(); }
function deleteFireField(idx) { APP_STATE.cmoc.fireFields.splice(idx, 1); computeDeathZones(); renderAllCmocOverlays(); }

// --- RENDERIZADO GENERAL CMOC ---
function renderAllCmocOverlays() {
  if (!window.mapCmoc) return;
  cmocCorridorGroup.clearLayers();
  cmocDdaaGroup.clearLayers();
  cmocFireGroup.clearLayers();
  cmocDeathGroup.clearLayers();
  cmocCoverGroup.clearLayers();
  cmocCriticalGroup.clearLayers();

  // Corredores
  APP_STATE.cmoc.corridors.forEach((c) => {
    const color = c.status === 'narrow' ? '#ef4444' : (c.side === 'amigo' ? '#3b82f6' : '#f97316');
    L.polyline([[c.p1.lat, c.p1.lng], [c.p2.lat, c.p2.lng]], { color, weight: 5, opacity: 0.9 })
      .bindPopup(`<b>${c.name}</b><br>Ancho efectivo: ${c.widthM} m<br>Fuerza: ${c.side.toUpperCase()}`).addTo(cmocCorridorGroup);
    L.circleMarker([c.p2.lat, c.p2.lng], { radius: 6, color: '#fff', fillColor: color, fillOpacity: 1 }).addTo(cmocCorridorGroup);
  });

  // DDAA
  APP_STATE.cmoc.ddaas.forEach((d) => {
    const color = d.side === 'amigo' ? '#2563eb' : '#dc2626';
    L.polygon(d.polygon, { color, weight: 3, dashArray: '8,4', fillColor: color, fillOpacity: 0.14 })
      .bindPopup(`<b>${d.name}</b><br>Fuerza: ${d.side.toUpperCase()}`).addTo(cmocDdaaGroup);
  });

  // Cotas dominantes
  APP_STATE.cmoc.highPoints.forEach((hp) => {
    L.marker([hp.lat, hp.lng], {
      icon: L.divIcon({
        className: 'hp-icon',
        html: `<div style="background:#0f172a;color:#fde047;border:1.5px solid #fde047;padding:2px 5px;border-radius:4px;font-size:10px;font-weight:800;white-space:nowrap;">▲ ${hp.elev}m</div>`,
        iconSize: [52, 20], iconAnchor: [26, 10]
      })
    }).on('click', () => {
      if (cmocTool === 'fire') addFireFieldAt(hp.lat, hp.lng);
    }).addTo(cmocFireGroup);
  });

  // Campos de tiro
  APP_STATE.cmoc.fireFields.forEach((f) => {
    const color = f.side === 'amigo' ? '#38bdf8' : '#f87171';
    L.circle([f.lat, f.lng], { radius: f.radiusM, color, weight: 2, fillColor: color, fillOpacity: 0.14 })
      .bindPopup(`<b>${f.name}</b><br>Bando: ${f.side.toUpperCase()}`).addTo(cmocFireGroup);
  });

  // Zonas de Muerte
  APP_STATE.cmoc.deathZones.forEach((z) => {
    L.geoJSON(z.geojson, {
      style: { color: '#ef4444', weight: 2.5, fillColor: '#dc2626', fillOpacity: 0.42 }
    }).bindPopup(`<b>☠ ${z.label}</b><br>Intersección de fuegos<br>Área: ${z.areaKm2.toFixed(3)} km²`).addTo(cmocDeathGroup);
  });

  // Cubiertas y Abrigos
  APP_STATE.cmoc.coverShelters.forEach((cs) => {
    const bg = cs.kind === 'abrigo' ? '#64748b' : '#16a34a';
    const sym = cs.kind === 'abrigo' ? '🛡' : '🌲';
    L.marker([cs.lat, cs.lng], {
      icon: L.divIcon({
        className: 'cs-icon',
        html: `<div style="background:${bg};color:#fff;border:1.5px solid #fff;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;">${sym}</div>`,
        iconSize: [22, 22], iconAnchor: [11, 11]
      })
    }).bindPopup(`<b>${cs.kind.toUpperCase()} (${cs.quality})</b><br>${cs.note}`).addTo(cmocCoverGroup);
  });

  // Puntos Críticos
  APP_STATE.cmoc.criticalPoints.forEach((pc, idx) => {
    const m = L.marker([pc.lat, pc.lng], {
      draggable: true,
      icon: L.divIcon({
        className: 'pc-icon',
        html: `<div style="background:#facc15;color:#000;border:2px solid #000;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;box-shadow:0 3px 10px rgba(0,0,0,0.6);">${pc.num}</div>`,
        iconSize: [26, 26], iconAnchor: [13, 13]
      })
    }).bindPopup(`<b>PC-${pc.num}: ${pc.name}</b><br>${pc.reason}`).addTo(cmocCriticalGroup);
    m.on('dragend', (ev) => {
      const ll = ev.target.getLatLng();
      APP_STATE.cmoc.criticalPoints[idx].lat = ll.lat;
      APP_STATE.cmoc.criticalPoints[idx].lng = ll.lng;
    });
  });

  updateCmocListsUI();
}

function updateCmocListsUI() {
  const cList = document.getElementById('cmoc-corridors-list');
  if (cList) {
    cList.innerHTML = APP_STATE.cmoc.corridors.length === 0
      ? '<div style="color:#64748b;text-align:center;padding:4px;">Sin corredores</div>'
      : APP_STATE.cmoc.corridors.map((c, i) => `<div class="list-item"><span>${c.name} (${c.widthM}m)</span><button class="btn sm red" onclick="deleteCorridor(${i})">✕</button></div>`).join('');
  }
  const dList = document.getElementById('cmoc-ddaa-list');
  if (dList) {
    dList.innerHTML = APP_STATE.cmoc.ddaas.length === 0
      ? '<div style="color:#64748b;text-align:center;padding:4px;">Sin DDAA agrupadas</div>'
      : APP_STATE.cmoc.ddaas.map((d, i) => `<div class="list-item"><span>${d.name}</span><button class="btn sm red" onclick="deleteDdaa(${i})">✕</button></div>`).join('');
  }
  const fList = document.getElementById('cmoc-fire-list');
  if (fList) {
    fList.innerHTML = APP_STATE.cmoc.fireFields.length === 0
      ? '<div style="color:#64748b;text-align:center;padding:4px;">Sin campos de tiro</div>'
      : APP_STATE.cmoc.fireFields.map((f, i) => `<div class="list-item"><span>${f.name}</span><button class="btn sm red" onclick="deleteFireField(${i})">✕</button></div>`).join('');
  }
  const dzCount = document.getElementById('cmoc-death-count');
  if (dzCount) dzCount.textContent = `${APP_STATE.cmoc.deathZones.length} Zonas de Muerte detectadas`;

  const pcList = document.getElementById('cmoc-pc-list');
  if (pcList) {
    pcList.innerHTML = APP_STATE.cmoc.criticalPoints.length === 0
      ? '<div style="color:#64748b;text-align:center;padding:4px;">Sin puntos críticos</div>'
      : APP_STATE.cmoc.criticalPoints.map((p, i) => `<div class="list-item"><span><b>(${p.num})</b> ${p.name}</span><div><button class="btn sm" onclick="editCriticalPoint(${i})">✎</button> <button class="btn sm red" onclick="deleteCriticalPoint(${i})">✕</button></div></div>`).join('');
  }
}
