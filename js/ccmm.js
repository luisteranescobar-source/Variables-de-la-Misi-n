// ============================================================================
// CCMM.JS - Clima en Vivo, Caudal Fluvial sobre Río Real, Tema Base, Tabla 24h y Semáforo
// ============================================================================

window.mapCcmm = null;
let ccmmLayerGroup = null;
let riverMarker = null;

function initCcmmMap() {
  if (window.mapCcmm) return;
  const bases = createBaseLayers();
  window.mapCcmm = L.map('map-ccmm', {
    center: [APP_STATE.ccmm.lat, APP_STATE.ccmm.lng],
    zoom: 12,
    layers: [bases.defaultLayer]
  });
  L.control.layers(bases.baseMaps, bases.overlays, { position: 'topright' }).addTo(window.mapCcmm);
  ccmmLayerGroup = L.layerGroup().addTo(window.mapCcmm);
}

function beaufortScale(kmh) {
  if (kmh < 2) return 'Grado 0 (Calma)';
  if (kmh < 6) return 'Grado 1 (Aire ligero)';
  if (kmh < 12) return 'Grado 2 (Brisa ligera)';
  if (kmh < 20) return 'Grado 3 (Brisa suave)';
  if (kmh < 30) return 'Grado 4 (Brisa moderada)';
  if (kmh < 40) return 'Grado 5 (Brisa dura)';
  if (kmh < 51) return 'Grado 6 (Brisa fuerte)';
  if (kmh < 62) return 'Grado 7 (Ventarrón moderado)';
  return 'Grado 8+ (Ventarrón fuerte)';
}

function cloudOctas(pct) {
  const oct = Math.round((pct / 100) * 8);
  let code = 'CAVOK';
  if (oct >= 1 && oct <= 2) code = 'FEW';
  else if (oct >= 3 && oct <= 4) code = 'SCT (Parcial)';
  else if (oct >= 5 && oct <= 7) code = 'BKN (Fraccionado)';
  else if (oct === 8) code = 'OVC (Cubierto)';
  return { oct, code };
}

function getMoonPhase4(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  const synodic = 29.53058867;
  const knownNew = new Date('2000-01-06T18:14:00Z');
  const diffDays = (d - knownNew) / 86400000;
  const age = ((diffDays % synodic) + synodic) % synodic;
  const illum = Math.round((1 - Math.cos((age / synodic) * 2 * Math.PI)) / 2 * 100);

  if (age < 3.7 || age >= 25.8) return { phase: 'Luna Nueva', detail: `${illum}%`, rise: '06:00', set: '18:00' };
  if (age < 11.1) return { phase: 'Cuarto Creciente', detail: `${illum}%`, rise: '12:00', set: '24:00' };
  if (age < 18.5) return { phase: 'Luna Llena', detail: `${illum}%`, rise: '18:00', set: '06:00' };
  return { phase: 'Cuarto Menguante', detail: `${illum}%`, rise: '00:00', set: '12:00' };
}

async function loadCcmmData() {
  const dateInput = document.getElementById('ccmm-date-input');
  if (dateInput && dateInput.value) APP_STATE.ccmm.date = dateInput.value;
  const lat = APP_STATE.ccmm.lat;
  const lng = APP_STATE.ccmm.lng;

  showToast('Consultando clima (Open-Meteo) y caudal fluvial (GloFAS)...');

  try {
    // 1. Clima y visibilidad (Open-Meteo)
    const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=visibility,precipitation&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum&past_days=7&forecast_days=3&timezone=auto`;
    const wRes = await fetch(wUrl);
    const wData = await wRes.json();

    // 2. Caudal Fluvial (GloFAS)
    const fUrl = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lng}&daily=river_discharge&past_days=3&forecast_days=3`;
    const fRes = await fetch(fUrl);
    const fData = await fRes.json();

    const cur = wData.current || {};
    const daily = wData.daily || {};
    const rain7d = (daily.precipitation_sum || []).slice(0, 7).reduce((a, b) => a + (b || 0), 0);
    const visM = (wData.hourly && wData.hourly.visibility && wData.hourly.visibility[12]) ? wData.hourly.visibility[12] : 15000;

    APP_STATE.ccmm.weather = {
      temp: cur.temperature_2m ?? 22,
      tMin: daily.temperature_2m_min ? daily.temperature_2m_min[7] : 17,
      tMax: daily.temperature_2m_max ? daily.temperature_2m_max[7] : 26,
      hum: cur.relative_humidity_2m ?? 70,
      pres: cur.surface_pressure ?? 1010,
      cloud: cur.cloud_cover ?? 25,
      wind: cur.wind_speed_10m ?? 12,
      windDir: cur.wind_direction_10m ?? 210,
      rainNow: cur.precipitation ?? 0,
      rain7d,
      visM
    };

    // Caudal y ubicación sobre río real si existe en Hidrografía
    const disArr = (fData.daily && fData.daily.river_discharge) ? fData.daily.river_discharge : [15, 16, 16];
    const disNow = disArr[3] ?? disArr[0] ?? 12.5;
    const disPrev = disArr[2] ?? disNow;
    let trend = 'Estable';
    if (disNow > disPrev * 1.1) trend = 'En aumento';
    else if (disNow < disPrev * 0.9) trend = 'En descenso';

    let rLat = lat, rLng = lng, rName = 'Punto de control fluvial (arrastrable)';
    const firstRiver = APP_STATE.hydroFeatures.find(h => !h.isPoly && h.latlngs.length > 0);
    if (firstRiver) {
      const mid = firstRiver.latlngs[Math.floor(firstRiver.latlngs.length / 2)];
      rLat = mid[0]; rLng = mid[1]; rName = firstRiver.name || 'Río detectado en AO';
    } else if (Math.abs(lat - (-11.938)) < 0.15 && Math.abs(lng - (-76.695)) < 0.15) {
      rLat = -11.9432; rLng = -76.6975; rName = 'Río Rímac (Chosica)';
    }

    APP_STATE.ccmm.river = { discharge: disNow, trend, lat: rLat, lng: rLng, name: rName };

    // Prellenar Tema Base con datos reales del día seleccionado
    const moon = getMoonPhase4(APP_STATE.ccmm.date);
    const sr = daily.sunrise && daily.sunrise[7] ? daily.sunrise[7].slice(11, 16) : '05:45';
    const ss = daily.sunset && daily.sunset[7] ? daily.sunset[7].slice(11, 16) : '18:30';
    APP_STATE.ccmm.temaBase.icnm = sr;
    APP_STATE.ccmm.temaBase.fcnv = ss;
    APP_STATE.ccmm.temaBase.moonPhase = moon.phase;
    APP_STATE.ccmm.temaBase.moonDetail = moon.detail;
    APP_STATE.ccmm.temaBase.moonRise = moon.rise;
    APP_STATE.ccmm.temaBase.moonSet = moon.set;

    APP_STATE.ccmm.loaded = true;
    syncTemaBaseInputs();
    renderCcmmCards();
    renderVisibilityBoard();
    renderSemaforoMatrix();
    renderCcmmMap();
    showToast('Datos de CCMM actualizados.');
  } catch (err) {
    console.error(err);
    showToast('No se pudo conectar a Open-Meteo. Puedes editar el Tema Base manualmente.');
    renderVisibilityBoard();
  }
}

function syncTemaBaseInputs() {
  const tb = APP_STATE.ccmm.temaBase;
  const setV = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setV('tb-dia', tb.diaLabel);
  setV('tb-icnm', tb.icnm);
  setV('tb-fcnv', tb.fcnv);
  setV('tb-moon-phase', tb.moonPhase);
  setV('tb-moon-range', tb.moonRange);
  setV('tb-moon-rise', tb.moonRise);
  setV('tb-moon-set', tb.moonSet);
  setV('tb-fog-type', tb.fogType);
  setV('tb-fog-start', tb.fogStart);
  setV('tb-fog-end', tb.fogEnd);
  const chk = document.getElementById('tb-fog-active');
  if (chk) chk.checked = tb.fogActive;
}

function updateTemaBaseFromUI() {
  const tb = APP_STATE.ccmm.temaBase;
  tb.diaLabel = document.getElementById('tb-dia').value || 'DIA "D"';
  tb.icnm = document.getElementById('tb-icnm').value || '05:45';
  tb.fcnv = document.getElementById('tb-fcnv').value || '18:30';
  tb.moonPhase = document.getElementById('tb-moon-phase').value;
  tb.moonRange = document.getElementById('tb-moon-range').value || 'DESDE D AL D+4';
  tb.moonRise = document.getElementById('tb-moon-rise').value || '02:00';
  tb.moonSet = document.getElementById('tb-moon-set').value || '14:00';
  tb.fogActive = document.getElementById('tb-fog-active').checked;
  tb.fogType = document.getElementById('tb-fog-type').value;
  tb.fogStart = document.getElementById('tb-fog-start').value || '04:30';
  tb.fogEnd = document.getElementById('tb-fog-end').value || '07:30';
  renderVisibilityBoard();
  renderSemaforoMatrix();
}

function timeToHourFloat(hhmm) {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return h + (m || 0) / 60;
}

function isHourInRange(hr, startF, endF) {
  if (startF <= endF) return hr >= startF && hr < endF;
  return hr >= startF || hr < endF; // cruza medianoche
}

function compute24hVisibility() {
  const tb = APP_STATE.ccmm.temaBase;
  const icnm = timeToHourFloat(tb.icnm);
  const fcnv = timeToHourFloat(tb.fcnv);
  const mRise = timeToHourFloat(tb.moonRise);
  const mSet = timeToHourFloat(tb.moonSet);
  const fStart = timeToHourFloat(tb.fogStart);
  const fEnd = timeToHourFloat(tb.fogEnd);

  const hours = [];
  for (let i = 0; i < 24; i++) {
    const h = (18 + i) % 24;
    const hMid = h + 0.5;
    const isDay = hMid >= icnm && hMid < fcnv;
    const hasMoon = tb.moonPhase !== 'Luna Nueva' && isHourInRange(hMid, mRise, mSet);
    const hasFog = tb.fogActive && isHourInRange(hMid, fStart, fEnd);

    let state = 'null'; // 'good' | 'lim' | 'null'
    if (isDay) {
      if (hasFog && tb.fogType.includes('Espesa')) state = 'null';
      else if (hasFog) state = 'lim';
      else state = 'good';
    } else {
      if (hasFog && tb.fogType.includes('Espesa')) state = 'null';
      else if (hasMoon) state = 'lim';
      else state = 'null';
    }
    hours.push({ label: String(h).padStart(2, '0') + '00', state });
  }
  return hours;
}

function renderVisibilityBoard() {
  const tb = APP_STATE.ccmm.temaBase;
  const hours = compute24hVisibility();
  document.getElementById('vis-dia-title').textContent = tb.diaLabel;
  document.getElementById('vis-icnm-txt').textContent = `ICNM: ${tb.icnm}`;
  document.getElementById('vis-fcnv-txt').textContent = `FCNV: ${tb.fcnv}`;
  document.getElementById('vis-moon-title').textContent = `${tb.moonPhase.toUpperCase()} (${tb.moonDetail}) ${tb.moonRange}`;
  document.getElementById('vis-moon-rise').textContent = `SALIDA: ${tb.moonRise}`;
  document.getElementById('vis-moon-set').textContent = `PUESTA: ${tb.moonSet}`;
  document.getElementById('vis-fog-txt').textContent = tb.fogActive
    ? `${tb.fogType}: ${tb.fogStart.replace(':','')} A ${tb.fogEnd.replace(':','')}`
    : 'Sin neblina / restricciones adicionales';

  const grid = document.getElementById('vis-bar-grid');
  grid.innerHTML = hours.map(h => {
    const cls = h.state === 'good' ? 'vis-good' : (h.state === 'lim' ? 'vis-lim' : 'vis-null');
    return `<div class="vis-cell"><div class="vis-hour">${h.label}</div><div class="vis-block ${cls}"></div></div>`;
  }).join('');
}

function renderCcmmCards() {
  const w = APP_STATE.ccmm.weather;
  const r = APP_STATE.ccmm.river;
  if (!w) return;
  const oct = cloudOctas(w.cloud);
  document.getElementById('ccmm-cloud').textContent = `${w.cloud}% (${oct.oct}/8) — ${oct.code}`;
  document.getElementById('ccmm-vis').textContent = `${Math.round(w.visM)} m (${w.visM > 1000 ? 'Buena' : 'Limitada'})`;
  document.getElementById('ccmm-temp').textContent = `${w.temp}°C (Mín ${w.tMin}° / Máx ${w.tMax}°)`;
  document.getElementById('ccmm-hum').textContent = `${w.hum}%`;
  document.getElementById('ccmm-pres').textContent = `${Math.round(w.pres)} hPa (${Math.round(w.pres * 0.75)} mmHg)`;
  document.getElementById('ccmm-rain').textContent = `Actual: ${w.rainNow} mm | Acum. 7d: ${w.rain7d.toFixed(1)} mm`;
  document.getElementById('ccmm-wind').textContent = `${w.wind} km/h (${w.windDir}°) — ${beaufortScale(w.wind)}`;
  document.getElementById('ccmm-river-val').textContent = `${r.discharge.toFixed(1)} m³/s (${r.trend})`;
  const utm = latLngToUTM(r.lat, r.lng);
  document.getElementById('ccmm-river-loc').textContent = `${r.name} | UTM ${utm.text}`;
}

function renderSemaforoMatrix() {
  const w = APP_STATE.ccmm.weather || { visM: 12000, rain7d: 2, temp: 22, wind: 10, hum: 65 };
  const tb = APP_STATE.ccmm.temaBase;
  const rows = [
    {
      factor: 'Visibilidad',
      status: tb.fogActive ? 'Marginal' : (w.visM < 1000 ? 'Desfavorable' : 'Favorable'),
      detail: tb.fogActive ? `${tb.fogType} (${tb.fogStart}-${tb.fogEnd})` : `Visibilidad horizontal > ${(w.visM/1000).toFixed(1)} km`
    },
    {
      factor: 'Transitabilidad (Suelo)',
      status: w.rain7d > 35 ? 'Desfavorable' : (w.rain7d > 12 ? 'Marginal' : 'Favorable'),
      detail: `Lluvia acumulada 7 días: ${w.rain7d.toFixed(1)} mm`
    },
    {
      factor: 'Personal (Hombres)',
      status: (w.temp > 32 || w.temp < 4) ? 'Desfavorable' : (w.temp > 28 || w.temp < 10 ? 'Marginal' : 'Favorable'),
      detail: `Temp. ${w.temp}°C | Humedad ${w.hum}%`
    },
    {
      factor: 'Equipos y Armamento',
      status: w.hum > 85 ? 'Marginal' : 'Favorable',
      detail: w.hum > 85 ? 'Humedad alta: riesgo de corrosión/condensación' : 'Condiciones operativas normales'
    },
    {
      factor: 'Comunicaciones / RF',
      status: w.rainNow > 5 ? 'Marginal' : 'Favorable',
      detail: w.rainNow > 5 ? 'Precipitación activa: posible atenuación' : 'Propagación estable'
    }
  ];
  APP_STATE.ccmm.semaforo = rows;
  const tbody = document.getElementById('semaforo-tbody');
  if (!tbody) return;
  tbody.innerHTML = rows.map(r => {
    const color = r.status === 'Favorable' ? '#22c55e' : (r.status === 'Marginal' ? '#f59e0b' : '#ef4444');
    return `<tr><td><b>${r.factor}</b></td><td><span class="sem-dot" style="background:${color}"></span>${r.status}</td><td>${r.detail}</td></tr>`;
  }).join('');
}

function renderCcmmMap() {
  if (!window.mapCcmm || !ccmmLayerGroup) return;
  ccmmLayerGroup.clearLayers();
  if (APP_STATE.aoPoints.length >= 3) {
    const poly = L.polygon(APP_STATE.aoPoints.map(p => [p.lat, p.lng]), {
      color: '#f59e0b', weight: 2, fillOpacity: 0.05
    }).addTo(ccmmLayerGroup);
    window.mapCcmm.fitBounds(poly.getBounds(), { padding: [25, 25] });
  }
  const r = APP_STATE.ccmm.river;
  riverMarker = L.marker([r.lat, r.lng], {
    draggable: true,
    icon: L.divIcon({
      className: 'river-pin',
      html: `<div style="background:#0284c7;color:#fff;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:700;border:2px solid #fff;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.5);">💧 ${r.discharge.toFixed(1)} m³/s</div>`,
      iconSize: [110, 26], iconAnchor: [55, 13]
    })
  }).addTo(ccmmLayerGroup);
  riverMarker.bindPopup(`<b>${r.name}</b><br>Caudal GloFAS: ${r.discharge.toFixed(1)} m³/s<br><i>Arrastra este marcador para reubicarlo en el cauce exacto.</i>`);
  riverMarker.on('dragend', (ev) => {
    const ll = ev.target.getLatLng();
    APP_STATE.ccmm.river.lat = ll.lat;
    APP_STATE.ccmm.river.lng = ll.lng;
    APP_STATE.ccmm.river.name = 'Punto fluvial ajustado manualmente';
    renderCcmmCards();
  });
}

// Exportar Tabla de Visibilidad a SVG editable y PNG
function buildVisibilitySVGString() {
  const tb = APP_STATE.ccmm.temaBase;
  const hours = compute24hVisibility();
  const cellW = 36, startX = 28, barY = 145;
  let cellsSvg = '';
  hours.forEach((h, i) => {
    const x = startX + i * cellW;
    const fill = h.state === 'good' ? '#facc15' : (h.state === 'lim' ? '#94a3b8' : '#0f172a');
    cellsSvg += `<text x="${x + 18}" y="${barY - 8}" font-size="10" font-weight="bold" text-anchor="middle" fill="#0f172a">${h.label}</text>`;
    cellsSvg += `<rect x="${x + 2}" y="${barY}" width="${cellW - 4}" height="32" fill="${fill}" stroke="#cbd5e1" stroke-width="1"/>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="920" height="310" style="font-family:Segoe UI,Arial,sans-serif;">
    <rect width="920" height="310" fill="#1e293b"/>
    <rect x="180" y="14" width="560" height="30" fill="#cbd5e1" stroke="#0f172a"/>
    <text x="460" y="34" font-size="15" font-weight="bold" text-anchor="middle" fill="#0f172a">Condiciones Meteorológicas: Tabla de Visibilidad — ${tb.diaLabel}</text>
    <rect x="360" y="50" width="200" height="18" fill="#facc15"/><text x="460" y="63" font-size="11" font-weight="bold" text-anchor="middle" fill="#000">BUENA VISIBILIDAD</text>
    <rect x="360" y="68" width="200" height="18" fill="#94a3b8"/><text x="460" y="81" font-size="11" font-weight="bold" text-anchor="middle" fill="#000">VISIBILIDAD LIMITADA</text>
    <rect x="360" y="86" width="200" height="18" fill="#0f172a"/><text x="460" y="99" font-size="11" font-weight="bold" text-anchor="middle" fill="#fff">VISIBILIDAD NULA</text>
    <rect x="20" y="118" width="880" height="72" fill="#ffffff" rx="4"/>
    ${cellsSvg}
    <rect x="28" y="210" width="220" height="24" fill="#0f172a"/><text x="138" y="226" font-size="12" font-weight="bold" text-anchor="middle" fill="#fff">ILUMINACIÓN SOLAR</text>
    <rect x="28" y="234" width="220" height="44" fill="#facc15"/><text x="138" y="252" font-size="12" font-weight="bold" text-anchor="middle" fill="#000">ICNM: ${tb.icnm}</text><text x="138" y="270" font-size="12" font-weight="bold" text-anchor="middle" fill="#000">FCNV: ${tb.fcnv}</text>
    <rect x="280" y="210" width="320" height="36" fill="#0f172a"/><text x="440" y="225" font-size="11" font-weight="bold" text-anchor="middle" fill="#fff">ILUMINACIÓN LUNAR</text><text x="440" y="240" font-size="10" font-weight="bold" text-anchor="middle" fill="#fde047">${tb.moonPhase.toUpperCase()} (${tb.moonDetail}) ${tb.moonRange}</text>
    <rect x="280" y="246" width="320" height="32" fill="#bfdbfe"/><text x="440" y="260" font-size="11" font-weight="bold" text-anchor="middle" fill="#0f172a">SALIDA: ${tb.moonRise} | PUESTA: ${tb.moonSet}</text>
    <rect x="630" y="210" width="262" height="24" fill="#0f172a"/><text x="761" y="226" font-size="12" font-weight="bold" text-anchor="middle" fill="#fff">OTROS FACTORES METEOROLÓGICOS</text>
    <rect x="630" y="234" width="262" height="44" fill="#1d4ed8"/><text x="761" y="260" font-size="12" font-weight="bold" text-anchor="middle" fill="#fff">${tb.fogActive ? tb.fogType + ': ' + tb.fogStart + ' a ' + tb.fogEnd : 'Sin restricciones adicionales'}</text>
  </svg>`;
}

function exportVisibilitySVG() {
  const svgStr = buildVisibilitySVGString();
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tabla_visibilidad_${APP_STATE.ccmm.date}.svg`;
  a.click();
  showToast('Tabla de Visibilidad exportada en SVG editable.');
}

function exportVisibilityPNG() {
  const svgStr = buildVisibilitySVGString();
  const img = new Image();
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 920; canvas.height = 310;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `tabla_visibilidad_${APP_STATE.ccmm.date}.png`;
    a.click();
    showToast('Tabla de Visibilidad exportada en PNG.');
  };
  img.src = url;
}
