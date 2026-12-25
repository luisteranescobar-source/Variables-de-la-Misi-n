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

function renderCCMMCards() {
  const d = state.ccmmData, oct = Math.round(d.cloud / 12.5);
  const code = oct === 0 ? 'SKC' : (oct <= 2 ? 'FEW' : (oct <= 4 ? 'SCT' : (oct <= 7 ? 'BKN' : 'OVC')));
  document.getElementById('ccmmCloud').textContent = `${d.cloud}% (${oct}/8)`;
  document.getElementById('ccmmCode').textContent = code;
  document.getElementById('ccmmVis').textContent = `${d.vis} m (${d.vis > 5000 ? 'Buena' : 'Reducida'})`;
  document.getElementById('ccmmTemp').textContent = `${d.temp}°C (${d.tMin.toFixed(1)}/${d.tMax.toFixed(1)})`;
  document.getElementById('ccmmHum').textContent = `${d.hum} %`;
  document.getElementById('ccmmPress').textContent = `${d.press} hPa`;
  document.getElementById('ccmmRain').textContent = `${d.rain} mm`;
  document.getElementById('ccmmRain7').textContent = `${d.rain7} mm`;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  document.getElementById('ccmmWind').textContent = `${d.wind} km/h (${dirs[Math.round(d.windDir / 45) % 8]})`;
  document.getElementById('ccmmBeaufort').textContent = d.wind < 6 ? 'Grado 1 (Ventolina)' : (d.wind < 20 ? 'Grado 3 (Brisa suave)' : (d.wind < 39 ? 'Grado 5 (Brisa fresca)' : 'Grado 7 (Fuerte)'));
  document.getElementById('ccmmDischarge').textContent = `${d.discharge} m³/s`;
  document.getElementById('ccmmTrend').textContent = d.trend;
  const u = latLngToUTM(state.riverPinPos.lat, state.riverPinPos.lng);
  document.getElementById('ccmmRiverCoords').textContent = `${state.riverPinPos.name} | UTM ${u.zone}${u.hemi} ${u.e}E ${u.n}N`;
}

function renderCCMMMap() {
  if (!state.ccmmMap || !state.ccmmLayers) return;
  state.ccmmLayers.clearLayers();
  const c = getAOCenter();
  if (state.vertices.length >= 3) L.polygon(state.vertices.map(v => [v.lat, v.lng]), { color: '#f59e0b', weight: 2, fillColor: '#06b6d4', fillOpacity: state.ccmmData.rain > 1 ? 0.25 : 0.08 }).addTo(state.ccmmLayers);
  const rad = (state.ccmmData.windDir * Math.PI) / 180;
  L.polyline([[c.lat, c.lng], [c.lat + Math.cos(rad) * 0.015, c.lng + Math.sin(rad) * 0.015]], { color: '#fbbf24', weight: 3.5 }).bindTooltip(`Viento ${state.ccmmData.wind} km/h`).addTo(state.ccmmLayers);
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
  const icnm = timeToHourFloat(document.getElementById('tbICNM').value);
  const fcnv = timeToHourFloat(document.getElementById('tbFCNV').value);
  const phase = document.getElementById('tbMoonPhase').value;
  const dayRange = document.getElementById('tbDayRange').value;
  const mRise = timeToHourFloat(document.getElementById('tbMoonRise').value);
  const mSet = timeToHourFloat(document.getElementById('tbMoonSet').value);
  const fogOn = document.getElementById('tbFogActive').checked;
  const fogLabel = document.getElementById('tbFogLabel').value;
  const fogStart = timeToHourFloat(document.getElementById('tbFogStart').value);
  const fogEnd = timeToHourFloat(document.getElementById('tbFogEnd').value);

  const hoursOrder = []; for (let i = 0; i < 24; i++) hoursOrder.push((18 + i) % 24);
  const inRange = (h, s, e) => s <= e ? (h >= s && h < e) : (h >= s || h < e);
  const hasMoonLight = !phase.startsWith('Luna Nueva');

  const cellW = 34, startX = 24, barY = 72, barH = 44, totalW = startX * 2 + 24 * cellW, totalH = 175;
  let rects = '', labels = '';

  hoursOrder.forEach((hr, idx) => {
    const x = startX + idx * cellW, hMid = hr + 0.5;
    const isDay = inRange(hMid, icnm, fcnv), isMoon = hasMoonLight && inRange(hMid, mRise, mSet), isFog = fogOn && inRange(hMid, fogStart, fogEnd);
    const fill = isDay ? (isFog ? '#64748b' : '#facc15') : ((isMoon && !isFog) ? '#64748b' : '#020617');
    rects += `<rect x="${x}" y="${barY}" width="${cellW}" height="${barH}" fill="${fill}" stroke="#334155" stroke-width="1"/>`;
    labels += `<text x="${x + cellW / 2}" y="${barY - 8}" fill="#cbd5e1" font-size="10" font-family="JetBrains Mono, monospace" text-anchor="middle">${String(hr).padStart(2, '0')}00</text>`;
  });

  document.getElementById('visTableContainer').innerHTML = `
    <svg id="visTableSVG" xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" style="background:#05080f;border-radius:10px;">
      <text x="${startX}" y="24" fill="#fbbf24" font-size="13" font-weight="bold" font-family="Inter, sans-serif">TABLA DE VISIBILIDAD DÍA "D" (${dateVal}) — ${dayRange}</text>
      <text x="${startX}" y="42" fill="#94a3b8" font-size="11" font-family="Inter, sans-serif">ICNM: ${document.getElementById('tbICNM').value} | FCNV: ${document.getElementById('tbFCNV').value} | Luna: ${phase} (Sal: ${document.getElementById('tbMoonRise').value} / Pue: ${document.getElementById('tbMoonSet').value}) ${fogOn ? '| ' + fogLabel : ''}</text>
      ${labels}${rects}
      <rect x="${startX}" y="136" width="14" height="14" fill="#facc15" stroke="#475569"/>
      <text x="${startX + 20}" y="147" fill="#e2e8f0" font-size="11" font-family="Inter, sans-serif">Visibilidad Buena (Luz Solar)</text>
      <rect x="${startX + 210}" y="136" width="14" height="14" fill="#64748b" stroke="#475569"/>
      <text x="${startX + 230}" y="147" fill="#e2e8f0" font-size="11" font-family="Inter, sans-serif">Visibilidad Limitada (Luna / Neblina)</text>
      <rect x="${startX + 460}" y="136" width="14" height="14" fill="#020617" stroke="#475569"/>
      <text x="${startX + 480}" y="147" fill="#e2e8f0" font-size="11" font-family="Inter, sans-serif">Visibilidad Nula (Oscuridad Total)</text>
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
