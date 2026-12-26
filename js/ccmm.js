// =========================================================================
// INTERFAZ 2: CCMM
// =========================================================================
function initCCMMMap() {
  if (state.ccmmMap) { refreshMapSize(state.ccmmMap); return; }
  const c = getAOCenter(), layers = createBaseLayers();
  const map = L.map('ccmmMap', { center: [c.lat, c.lng], zoom: 12, layers: [layers.defaultLayer] });
  L.control.layers(layers.baseMaps, layers.overlays, { position: 'topright' }).addTo(map);
  state.ccmmLayers = L.layerGroup().addTo(map);
  state.ccmmMap = map;
  attachResizeObserver('ccmmMap', () => state.ccmmMap);
  renderCCMMMap(); refreshMapSize(map);
}

async function fetchCCMMData() {
  const c = getAOCenter();
  showToast('Consultando Open-Meteo y GloFAS...', 'info');
  try {
    const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(4)}&longitude=${c.lng.toFixed(4)}&current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&past_days=7&forecast_days=2&timezone=auto`;
    const fUrl = `https://flood-api.open-meteo.com/v1/flood?latitude=${c.lat.toFixed(4)}&longitude=${c.lng.toFixed(4)}&daily=river_discharge&forecast_days=3`;
    const [wRes, fRes] = await Promise.all([fetch(wUrl).then(r => r.json()), fetch(fUrl).then(r => r.json()).catch(() => null)]);

    if (wRes && wRes.current) {
      const cur = wRes.current;
      const rain7 = (wRes.daily?.precipitation_sum || []).slice(0, 7).reduce((a, b) => a + (b || 0), 0);
      state.ccmmData.cloud = cur.cloud_cover ?? 20;
      state.ccmmData.temp = cur.temperature_2m ?? 22;
      state.ccmmData.tMin = wRes.daily?.temperature_2m_min?.[7] ?? (state.ccmmData.temp - 4);
      state.ccmmData.tMax = wRes.daily?.temperature_2m_max?.[7] ?? (state.ccmmData.temp + 4);
      state.ccmmData.hum = cur.relative_humidity_2m ?? 65;
      state.ccmmData.press = Math.round(cur.surface_pressure ?? 1012);
      state.ccmmData.rain = cur.precipitation ?? 0;
      state.ccmmData.rain7 = Number(rain7.toFixed(1));
      state.ccmmData.wind = cur.wind_speed_10m ?? 12;
      state.ccmmData.windDir = cur.wind_direction_10m ?? 220;
      state.ccmmData.vis = state.ccmmData.rain > 5 ? 3500 : (state.ccmmData.cloud > 85 ? 8000 : 20000);
    }
    if (fRes && fRes.daily?.river_discharge) {
      const arr = fRes.daily.river_discharge;
      state.ccmmData.discharge = Number((arr[0] ?? 32).toFixed(1));
      state.ccmmData.trend = (arr[1] > arr[0] * 1.1) ? 'En aumento ↑' : ((arr[1] < arr[0] * 0.9) ? 'En descenso ↓' : 'Estable →');
    }
    if (state.hydroData.length > 0 && state.hydroData[0].coords.length > 0) {
      const mid = state.hydroData[0].coords[Math.floor(state.hydroData[0].coords.length / 2)];
      state.riverPinPos = { lat: mid.lat, lng: mid.lng, name: state.hydroData[0].name };
    } else {
      state.riverPinPos = { lat: c.lat, lng: c.lng, name: 'Cauce cercano al AO' };
    }
    renderCCMMCards(); renderCCMMMatrix(); renderCCMMMap();
    showToast('Datos CCMM actualizados.', 'success');
  } catch (err) { showToast('Error al consultar clima: ' + err.message, 'error'); }
}

function syncCCMMInputsFromState() {
  const d = state.ccmmData;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v; };
  setVal('inCcmmCloud', d.cloud);
  setVal('inCcmmVis', d.vis);
  setVal('inCcmmTemp', d.temp);
  setVal('inCcmmTMin', Number(d.tMin).toFixed(1));
  setVal('inCcmmTMax', Number(d.tMax).toFixed(1));
  setVal('inCcmmHum', d.hum);
  setVal('inCcmmPress', d.press);
  setVal('inCcmmRain', d.rain);
  setVal('inCcmmRain7', d.rain7);
  setVal('inCcmmWind', d.wind);
  setVal('inCcmmWindDir', Math.round(d.windDir));
  setVal('inCcmmDischarge', d.discharge);
  setVal('inCcmmTrend', d.trend);
}

function readCCMMFromInputs() {
  const d = state.ccmmData;
  const num = (id, fb) => { const v = Number(document.getElementById(id)?.value); return isNaN(v) ? fb : v; };
  d.cloud     = Math.max(0, Math.min(100, num('inCcmmCloud', d.cloud)));
  d.vis       = Math.max(50, num('inCcmmVis', d.vis));
  d.temp      = num('inCcmmTemp', d.temp);
  d.tMin      = num('inCcmmTMin', d.tMin);
  d.tMax      = num('inCcmmTMax', d.tMax);
  d.hum       = Math.max(0, Math.min(100, num('inCcmmHum', d.hum)));
  d.press     = num('inCcmmPress', d.press);
  d.rain      = Math.max(0, num('inCcmmRain', d.rain));
  d.rain7     = Math.max(0, num('inCcmmRain7', d.rain7));
  d.wind      = Math.max(0, num('inCcmmWind', d.wind));
  d.windDir   = ((num('inCcmmWindDir', d.windDir) % 360) + 360) % 360;
  d.discharge = Math.max(0, num('inCcmmDischarge', d.discharge));
  d.trend     = document.getElementById('inCcmmTrend')?.value || d.trend;
  renderCCMMCards(false);
  renderCCMMMatrix();
  renderCCMMMap();
}

function renderCCMMCards(syncInputs = true) {
  const d = state.ccmmData;
  if (syncInputs) syncCCMMInputsFromState();
  const oct = Math.round(d.cloud / 12.5);
  const code = oct === 0 ? 'SKC' : (oct <= 2 ? 'FEW' : (oct <= 4 ? 'SCT' : (oct <= 7 ? 'BKN' : 'OVC')));
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const card = dirs[Math.round(d.windDir / 45) % 8];

  const elOct = document.getElementById('ccmmCloudOct'); if (elOct) elOct.textContent = `(${oct}/8)`;
  const elCode = document.getElementById('ccmmCode'); if (elCode) elCode.textContent = code;
  const elVisTag = document.getElementById('ccmmVisTag'); if (elVisTag) elVisTag.textContent = d.vis > 5000 ? '· Buena' : '· Reducida';
  const elCard = document.getElementById('ccmmWindCard'); if (elCard) elCard.textContent = card;
  const elBf = document.getElementById('ccmmBeaufort');
  if (elBf) elBf.textContent = d.wind < 6 ? 'Beaufort 1 (Ventolina)' : (d.wind < 20 ? 'Beaufort 3 (Brisa suave)' : (d.wind < 39 ? 'Beaufort 5 (Brisa fresca)' : 'Beaufort 7 (Fuerte)'));

  const u = latLngToUTM(state.riverPinPos.lat, state.riverPinPos.lng);
  document.getElementById('ccmmRiverCoords').textContent = `${state.riverPinPos.name} | UTM ${u.zone}${u.hemi} ${u.e}E ${u.n}N`;
}

function renderCCMMMap() {
  if (!state.ccmmMap || !state.ccmmLayers) return;
  state.ccmmLayers.clearLayers();
  const c = getAOCenter();
  if (state.vertices.length >= 3) L.polygon(state.vertices.map(v => [v.lat, v.lng]), { color: '#f59e0b', weight: 2, fillColor: '#06b6d4', fillOpacity: state.ccmmData.rain > 1 ? 0.25 : 0.08 }).addTo(state.ccmmLayers);
  const rad = (state.ccmmData.windDir * Math.PI) / 180;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const card = dirs[Math.round(state.ccmmData.windDir / 45) % 8];
  const tipLat = c.lat + Math.cos(rad) * 0.016;
  const tipLng = c.lng + Math.sin(rad) * 0.016;
  const headLen = 0.0038;
  const leftAng = rad + (148 * Math.PI / 180);
  const rightAng = rad - (148 * Math.PI / 180);
  const wingL = [tipLat + Math.cos(leftAng) * headLen, tipLng + Math.sin(leftAng) * headLen];
  const wingR = [tipLat + Math.cos(rightAng) * headLen, tipLng + Math.sin(rightAng) * headLen];
  const windTip = `Viento: ${state.ccmmData.wind} km/h · Dir ${Math.round(state.ccmmData.windDir)}° (${card})`;
  L.polyline([[c.lat, c.lng], [tipLat, tipLng]], { color: '#fbbf24', weight: 4, opacity: 0.95 }).bindTooltip(windTip).addTo(state.ccmmLayers);
  L.polygon([[tipLat, tipLng], wingL, wingR], { color: '#fbbf24', weight: 2, fillColor: '#fde047', fillOpacity: 0.95 }).bindTooltip(windTip).addTo(state.ccmmLayers);
  const icon = L.divIcon({ className: '', html: `<div class="glofas-pin">${state.ccmmData.discharge} m³/s</div>`, iconSize: [96, 26], iconAnchor: [48, 13] });
  const pin = L.marker([state.riverPinPos.lat, state.riverPinPos.lng], { icon, draggable: true }).addTo(state.ccmmLayers);
  pin.on('dragend', (ev) => { const pos = ev.target.getLatLng(); state.riverPinPos.lat = pos.lat; state.riverPinPos.lng = pos.lng; renderCCMMCards(); showToast('Pin GloFAS reubicado.', 'info'); });
}

function renderCCMMMatrix() {
  const d = state.ccmmData, fogOn = document.getElementById('tbFogActive').checked;
  const rows = [
    { factor: 'Visibilidad', level: (d.vis < 2000 || fogOn) ? 'yellow' : 'green', val: fogOn ? `${d.vis} m + ${document.getElementById('tbFogLabel').value}` : `${d.vis} m`, desc: fogOn ? 'Visibilidad reducida en horas críticas; requiere medios ópticos/térmicos.' : 'Buena observación terrestre y aérea.' },
    { factor: 'Transitabilidad', level: d.rain7 > 25 ? 'red' : (d.rain7 > 8 ? 'yellow' : 'green'), val: `Acum. 7d: ${d.rain7} mm`, desc: d.rain7 > 25 ? 'Suelos saturados y enlodamiento; restringe vehículos a rueda.' : 'Suelo firme apto para maniobra.' },
    { factor: 'Personal', level: (d.temp > 34 || d.temp < 4) ? 'red' : ((d.temp > 29 || d.hum > 85) ? 'yellow' : 'green'), val: `${d.temp}°C / ${d.hum}% HR`, desc: 'Condiciones térmicas manejables con hidratación estándar.' },
    { factor: 'Equipos y Armamento', level: d.wind > 35 ? 'red' : (d.rain > 5 ? 'yellow' : 'green'), val: `Viento ${d.wind} km/h`, desc: d.wind > 35 ? 'Afecta trayectoria balística y drones ligeros.' : 'Sin restricciones críticas para equipos.' },
    { factor: 'Comunicaciones', level: d.cloud > 90 && d.rain > 10 ? 'yellow' : 'green', val: `Nubosidad ${d.cloud}%`, desc: 'Propagación VHF/UHF y enlaces satelitales estables.' }
  ];
  const badge = {
    green: '<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 text-[10.5px] font-semibold">FAVORABLE</span>',
    yellow: '<span class="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[10.5px] font-semibold">MARGINAL</span>',
    red: '<span class="px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35 text-[10.5px] font-semibold">DESFAVORABLE</span>'
  };
  document.getElementById('ccmmMatrixBody').innerHTML = rows.map(r => `<tr class="hover:bg-slate-800/30"><td class="p-3 font-semibold text-white">${r.factor}</td><td class="p-3">${badge[r.level]}</td><td class="p-3 font-mono-tac text-slate-300">${r.val}</td><td class="p-3 text-slate-400">${r.desc}</td></tr>`).join('');
}

function timeToHourFloat(str) { const [h, m] = (str || '00:00').split(':').map(Number); return (h || 0) + (m || 0) / 60; }

function rebuildVisibilityTable() {
  const dateVal = document.getElementById('tbDate').value || dStr();
  const icnmStr = document.getElementById('tbICNM').value || '05:35';
  const fcnvStr = document.getElementById('tbFCNV').value || '18:30';
  const icnm = timeToHourFloat(icnmStr);
  const fcnv = timeToHourFloat(fcnvStr);
  const phase = document.getElementById('tbMoonPhase').value;
  const dayRange = document.getElementById('tbDayRange').value || 'D AL D+4';
  const mRiseStr = document.getElementById('tbMoonRise').value || '13:00';
  const mSetStr = document.getElementById('tbMoonSet').value || '01:00';
  const mRise = timeToHourFloat(mRiseStr);
  const mSet = timeToHourFloat(mSetStr);
  const fogOn = document.getElementById('tbFogActive').checked;
  const showWin = document.getElementById('tbShowWindows')?.checked ?? true;
  const fogLabel = document.getElementById('tbFogLabel').value || 'Neblina Espesa';
  const fogStartStr = document.getElementById('tbFogStart').value || '04:00';
  const fogEndStr = document.getElementById('tbFogEnd').value || '07:00';
  const fogStart = timeToHourFloat(fogStartStr);
  const fogEnd = timeToHourFloat(fogEndStr);

  const hoursOrder = [];
  for (let i = 0; i < 24; i++) hoursOrder.push((18 + i) % 24);
  const inRange = (h, s, e) => s <= e ? (h >= s && h < e) : (h >= s || h < e);
  const hasMoonLight = !phase.startsWith('Luna Nueva');
  const phaseUpper = phase.replace(/\s*\([^)]*\)/, '').toUpperCase();
  const fmtMil = (t) => (t || '00:00').replace(':', '');

  const totalW = 980;
  const totalH = showWin ? 515 : 465;
  const stripX = 28, stripY = 178, stripW = totalW - 56, stripH = 112;
  const padX = 14, gap = 4;
  const cellW = (stripW - padX * 2 - gap * 23) / 24;
  const barY = stripY + 34, barH = 62;

  let rects = '', labels = '', markers = '';
  const goodHrs = [], covertHrs = [];

  hoursOrder.forEach((hr, idx) => {
    const x = stripX + padX + idx * (cellW + gap);
    const hMid = hr + 0.5;
    const isDay = inRange(hMid, icnm, fcnv);
    const isMoon = hasMoonLight && inRange(hMid, mRise, mSet);
    const isFog = fogOn && inRange(hMid, fogStart, fogEnd);

    let fill = '#0b132b';
    let visName = 'VISIBILIDAD NULA';
    let reason = `Oscuridad total (sin luz solar ni iluminación lunar efectiva)`;
    if (isFog) {
      fill = '#0b132b';
      visName = 'VISIBILIDAD NULA';
      reason = `${fogLabel} activa (${fmtMil(fogStartStr)}–${fmtMil(fogEndStr)})`;
      covertHrs.push(hr);
    } else if (isDay) {
      fill = '#fde047';
      visName = 'BUENA VISIBILIDAD';
      reason = `Luz solar diurna (ICNM ${icnmStr} – FCNV ${fcnvStr})`;
      goodHrs.push(hr);
    } else if (isMoon) {
      fill = '#94a3b8';
      visName = 'VISIBILIDAD LIMITADA';
      reason = `Horario nocturno con iluminación lunar (${phase}, Sal ${mRiseStr} / Pue ${mSetStr})`;
    } else {
      covertHrs.push(hr);
    }
    const hrSpan = `${String(hr).padStart(2, '0')}00–${String((hr + 1) % 24).padStart(2, '0')}00`;
    const tipText = `${hrSpan} · ${visName}: ${reason}`;
    const safeTip = tipText.replace(/'/g, '').replace(/"/g, '');

    rects += `<rect x="${x.toFixed(1)}" y="${barY}" width="${cellW.toFixed(1)}" height="${barH}" fill="${fill}" stroke="#64748b" stroke-width="1" style="cursor:pointer;" onmouseenter="showVisHourReason('${safeTip}')"><title>${safeTip}</title></rect>`;
    labels += `<text x="${(x + cellW / 2).toFixed(1)}" y="${barY - 9}" fill="#0f172a" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">${String(hr).padStart(2, '0')}00</text>`;

    // Marcas exactas al minuto para ICNM y FCNV dentro de su bloque horario
    if (Math.floor(icnm) === hr) {
      const mx = x + (icnm - hr) * cellW;
      markers += `<line x1="${mx.toFixed(1)}" y1="${barY - 3}" x2="${mx.toFixed(1)}" y2="${barY + barH + 3}" stroke="#ef4444" stroke-width="2" stroke-dasharray="3,2"/>`;
      markers += `<text x="${mx.toFixed(1)}" y="${barY + barH + 13}" fill="#dc2626" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">ICNM</text>`;
    }
    if (Math.floor(fcnv) === hr) {
      const mx = x + (fcnv - hr) * cellW;
      markers += `<line x1="${mx.toFixed(1)}" y1="${barY - 3}" x2="${mx.toFixed(1)}" y2="${barY + barH + 3}" stroke="#2563eb" stroke-width="2" stroke-dasharray="3,2"/>`;
      markers += `<text x="${mx.toFixed(1)}" y="${barY + barH + 13}" fill="#1d4ed8" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">FCNV</text>`;
    }
  });

  // Calcular resumen de ventanas tácticas
  const fmtSpan = (arr) => arr.length ? `${String(arr[0]).padStart(2, '0')}00 – ${String((arr[arr.length - 1] + 1) % 24).padStart(2, '0')}00` : 'Ninguna';
  const winSvg = showWin ? `
    <rect x="${stripX}" y="446" width="${stripW}" height="46" rx="8" fill="#1e293b" stroke="#475569" stroke-width="1"/>
    <text x="${stripX + 16}" y="465" fill="#fde047" font-size="11" font-weight="700" font-family="Inter, sans-serif">VENTANAS TÁCTICAS (ME 1-132):</text>
    <text x="${stripX + 215}" y="465" fill="#e2e8f0" font-size="11" font-family="JetBrains Mono, monospace">Observación / Apoyo Aéreo: ${fmtSpan(goodHrs)}</text>
    <text x="${stripX + 16}" y="483" fill="#38bdf8" font-size="11" font-family="JetBrains Mono, monospace">Infiltración / Movimiento Encubierto (Visib. Nula): ${fmtSpan(covertHrs)}</text>
  ` : '';

  const cardY = 312;
  const fogText = fogOn ? `${fogLabel}: ${fmtMil(fogStartStr)} A ${fmtMil(fogEndStr)}` : 'Sin factores restrictivos activos';

  document.getElementById('visTableContainer').innerHTML = `
    <svg id="visTableSVG" xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" style="background:#3b4859;border-radius:12px;">
      <!-- Título Superior -->
      <rect x="220" y="18" width="540" height="38" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.5"/>
      <text x="490" y="42" fill="#0f172a" font-size="16" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">Condiciones Meteorológicas: Tabla de Visibilidad del Día "D"</text>

      <!-- Leyenda Apilada Doctrinal -->
      <rect x="385" y="66" width="210" height="22" fill="#fde047" stroke="#0f172a" stroke-width="1.2"/>
      <text x="490" y="81" fill="#0f172a" font-size="11" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">BUENA VISIBILIDAD</text>
      <rect x="385" y="88" width="210" height="22" fill="#94a3b8" stroke="#0f172a" stroke-width="1.2"/>
      <text x="490" y="103" fill="#0f172a" font-size="11" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">VISIBILIDAD LIMITADA</text>
      <rect x="385" y="110" width="210" height="22" fill="#0b132b" stroke="#0f172a" stroke-width="1.2"/>
      <text x="490" y="125" fill="#ffffff" font-size="11" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">VISIBILIDAD NULA</text>

      <!-- Subtítulo Día D -->
      <text x="490" y="160" fill="#ef4444" font-size="17" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">DÍA "D" — ${dateVal}</text>

      <!-- Franja Blanca de 24 Horas -->
      <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" fill="#ffffff"/>
      ${labels}${rects}${markers}

      <!-- Tarjeta 1: Iluminación Solar -->
      <rect x="${stripX + 18}" y="${cardY}" width="245" height="30" fill="#0f172a"/>
      <text x="${stripX + 140}" y="${cardY + 20}" fill="#ffffff" font-size="12" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">ILUMINACIÓN SOLAR</text>
      <rect x="${stripX + 18}" y="${cardY + 30}" width="245" height="32" fill="#fde047" stroke="#0f172a" stroke-width="1"/>
      <text x="${stripX + 140}" y="${cardY + 51}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">ICNM: ${icnmStr}</text>
      <rect x="${stripX + 18}" y="${cardY + 62}" width="245" height="32" fill="#fde047" stroke="#0f172a" stroke-width="1"/>
      <text x="${stripX + 140}" y="${cardY + 83}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">FCNV: ${fcnvStr}</text>

      <!-- Tarjeta 2: Iluminación Lunar -->
      <rect x="330" y="${cardY}" width="320" height="44" fill="#0f172a"/>
      <text x="490" y="${cardY + 19}" fill="#ffffff" font-size="12" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">ILUMINACIÓN LUNAR</text>
      <text x="490" y="${cardY + 36}" fill="#38bdf8" font-size="10.5" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">${phaseUpper} DESDE ${dayRange}</text>
      <rect x="330" y="${cardY + 44}" width="320" height="32" fill="#bfdbfe" stroke="#0f172a" stroke-width="1"/>
      <text x="490" y="${cardY + 65}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">SALIDA: ${mRiseStr}</text>
      <rect x="330" y="${cardY + 76}" width="320" height="32" fill="#bfdbfe" stroke="#0f172a" stroke-width="1"/>
      <text x="490" y="${cardY + 97}" fill="#0f172a" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">PUESTA: ${mSetStr}</text>

      <!-- Tarjeta 3: Otros Factores Meteorológicos -->
      <rect x="690" y="${cardY}" width="245" height="30" fill="#0f172a"/>
      <text x="812" y="${cardY + 20}" fill="#ffffff" font-size="12" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">Otros factores meteorológicos</text>
      <rect x="690" y="${cardY + 30}" width="245" height="36" fill="#1d4ed8" stroke="#0f172a" stroke-width="1"/>
      <text x="812" y="${cardY + 52}" fill="#ffffff" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="middle">${fogText}</text>

      ${winSvg}
    </svg>`;
}

function exportVisibilitySVG() {
  const svgEl = document.getElementById('visTableSVG'); if (!svgEl) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' }));
  a.download = `Tabla_Visibilidad_${dStr()}.svg`; a.click(); showToast('SVG exportado.', 'success');
}

function exportVisibilityPNG() {
  const svgEl = document.getElementById('visTableSVG'); if (!svgEl) return;
  const img = new Image(), url = URL.createObjectURL(new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' }));
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = svgEl.getAttribute('width') * 2; c.height = svgEl.getAttribute('height') * 2;
    const ctx = c.getContext('2d'); ctx.scale(2, 2); ctx.drawImage(img, 0, 0); URL.revokeObjectURL(url);
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `Tabla_Visibilidad_${dStr()}.png`; a.click(); showToast('PNG exportado.', 'success');
  };
  img.src = url;
}

window.showVisHourReason = function(txt) {
  const el = document.getElementById('visHoverInfo');
  if (el) el.textContent = txt;
};

// =========================================================================
// V14: REDACCIÓN DOCTRINAL AUTOMÁTICA DE EFECTOS DE LAS CCMM (ME 1-132)
// =========================================================================
function copyCcmmDoctrinalReport() {
  const d = state.ccmmData;
  const dateVal = document.getElementById('tbDate').value || dStr();
  const icnm = document.getElementById('tbICNM').value || '05:35';
  const fcnv = document.getElementById('tbFCNV').value || '18:30';
  const phase = document.getElementById('tbMoonPhase').value;
  const fogOn = document.getElementById('tbFogActive').checked;
  const fogLabel = document.getElementById('tbFogLabel').value || 'Neblina Espesa';
  const fogStart = document.getElementById('tbFogStart').value || '04:00';
  const fogEnd = document.getElementById('tbFogEnd').value || '07:00';
  const dirs = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];
  const card = dirs[Math.round(d.windDir / 45) % 8];

  const transText = d.rain7 > 25
    ? `DESFAVORABLE: las precipitaciones acumuladas (${d.rain7} mm en 7 días) saturan el terreno y restringen severamente el movimiento de vehículos a rueda fuera de caminos.`
    : (d.rain7 > 8
      ? `MARGINAL: humedad moderada (${d.rain7} mm en 7 días) que exige precaución en trochas y zonas bajas.`
      : `FAVORABLE: baja precipitación acumulada (${d.rain7} mm en 7 días), manteniendo el suelo firme para la maniobra.`);

  const visText = fogOn
    ? `MARGINAL: visibilidad horizontal base de ${d.vis} m, pero reducida a nula entre las ${fogStart.replace(':','')} y ${fogEnd.replace(':','')} hrs por presencia de ${fogLabel}, favoreciendo infiltraciones y movimientos encubiertos.`
    : `FAVORABLE: visibilidad horizontal de ${d.vis} m con luz solar desde el ICNM (${icnm}) hasta el FCNV (${fcnv}) e iluminación lunar en fase ${phase}.`;

  const text = `EFECTOS DE LAS CONDICIONES METEOROLÓGICAS (ME 1-132) — DÍA "D" (${dateVal})\n` +
    `1. Visibilidad: ${visText}\n` +
    `2. Transitabilidad: ${transText} Caudal fluvial estimado en ${d.discharge} m³/s (${d.trend}).\n` +
    `3. Personal: Temperatura de ${d.temp}°C (Mín ${Number(d.tMin).toFixed(1)}°C / Máx ${Number(d.tMax).toFixed(1)}°C) y humedad relativa de ${d.hum}%, condiciones ${d.temp > 34 || d.temp < 4 ? 'desfavorables que exigen medidas especiales' : 'manejables con hidratación y vestuario estándar'}.\n` +
    `4. Equipos y Armamento: Vientos de ${d.wind} km/h dirección ${card} (${Math.round(d.windDir)}°), ${d.wind > 35 ? 'desfavorables para drones ligeros y tiro de precisión' : 'sin restricciones críticas para el empleo del armamento y aeronaves no tripuladas'}.\n` +
    `5. Comunicaciones: Nubosidad de ${d.cloud}% y presión de ${d.press} hPa; propagación táctica VHF/UHF estable.`;

  const box = document.getElementById('ccmmReportBox');
  if (box) { box.textContent = text; box.classList.remove('hidden'); }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Redacción doctrinal copiada al portapapeles.', 'success'))
      .catch(() => showToast('Redacción generada debajo (cópiala manualmente).', 'info'));
  } else {
    showToast('Redacción doctrinal generada debajo.', 'info');
  }
}
