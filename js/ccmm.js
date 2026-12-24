/* js/ccmm.js — Interfaz 2: Open-Meteo, GloFAS arrastrable, Tema Base, Tabla Visibilidad PNG/SVG y Semáforo */
window.CCMMModule = (() => {
  let initialized = false;
  let aoLayer = null, riverMarker = null;

  function init() {
    if (!initialized) {
      initialized = true;
      const map = createBaseMap('ccmmMap');
      App.maps.ccmm = map;

      riverMarker = L.marker([App.state.ccmm.riverLat, App.state.ccmm.riverLng], { draggable: true }).addTo(map)
        .bindPopup('Caudal Fluvial (arrastra sobre el río real)');
      riverMarker.on('dragend', () => {
        const pos = riverMarker.getLatLng();
        App.state.ccmm.riverLat = pos.lat;
        App.state.ccmm.riverLng = pos.lng;
        updateRiverText();
        fetchRiver(pos.lat, pos.lng);
      });

      bindClick('btnLoadCCMM', loadWeatherAndRiver);
      bindClick('btnExportVisPNG', exportVisPNG);
      bindClick('btnExportVisSVG', exportVisSVG);
      ['tbRange', 'tbICNM', 'tbFCNV', 'tbMoonPhase', 'tbMoonRise', 'tbMoonSet', 'tbFogStart', 'tbFogEnd'].forEach(id => {
        document.getElementById(id).addEventListener('input', drawVisibilitySVG);
      });
      drawVisibilitySVG();
    }
    syncAO();
  }

  function syncAO() {
    const map = App.maps.ccmm;
    if (!map) return;
    if (aoLayer) { map.removeLayer(aoLayer); aoLayer = null; }
    if (App.state.ao.length >= 3) {
      aoLayer = L.polygon(App.state.ao.map(p => [p.lat, p.lng]), { color: '#f59e0b', weight: 2, fillOpacity: 0.08 }).addTo(map);
      map.fitBounds(aoLayer.getBounds(), { padding: [24, 24] });
      const c = aoLayer.getBounds().getCenter();
      if (!App.state.ccmm.loaded) {
        App.state.ccmm.riverLat = c.lat;
        App.state.ccmm.riverLng = c.lng;
        riverMarker.setLatLng(c);
        updateRiverText();
      }
    }
  }

  function updateRiverText() {
    const u = latLngToUTM(App.state.ccmm.riverLat, App.state.ccmm.riverLng);
    document.getElementById('ccmmRiverCoords').textContent =
      `Punto Caudal: ${u.zone}${u.hemi} ${u.e}E ${u.n}N (${App.state.ccmm.riverLat.toFixed(4)}, ${App.state.ccmm.riverLng.toFixed(4)})`;
  }

  async function loadWeatherAndRiver() {
    const pos = riverMarker.getLatLng();
    const btn = document.getElementById('btnLoadCCMM');
    btn.disabled = true; btn.textContent = 'Cargando...';
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat}&longitude=${pos.lng}&current=temperature_2m,relative_humidity_2m,surface_pressure,cloud_cover,visibility,rain,wind_speed_10m&timezone=auto`;
      const res = await fetch(url);
      const data = await res.json();
      const cur = data.current || {};
      const c = App.state.ccmm;
      c.loaded = true;
      c.temp = cur.temperature_2m; c.hum = cur.relative_humidity_2m; c.pres = cur.surface_pressure;
      c.cloud = cur.cloud_cover; c.vis = cur.visibility; c.rain = cur.rain; c.wind = cur.wind_speed_10m;

      document.getElementById('ccmmTemp').textContent = `${c.temp ?? '--'} °C`;
      document.getElementById('ccmmHum').textContent = `${c.hum ?? '--'}% / ${c.pres ?? '--'} hPa`;
      const oct = c.cloud != null ? Math.round((c.cloud / 100) * 8) : '--';
      document.getElementById('ccmmCloud').textContent = `${c.cloud ?? '--'}% (${oct}/8)`;
      document.getElementById('ccmmVis').textContent = `${c.vis ?? '--'} m`;
      document.getElementById('ccmmRain').textContent = `${c.rain ?? 0} mm`;
      document.getElementById('ccmmWind').textContent = `${c.wind ?? '--'} km/h`;

      await fetchRiver(pos.lat, pos.lng);
      renderSemaforo();
      toast('Datos CCMM actualizados', 'ok');
    } catch (err) {
      toast('Error cargando clima: ' + err.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = 'Actualizar Clima';
    }
  }

  async function fetchRiver(lat, lng) {
    try {
      const url = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lng}&daily=river_discharge&forecast_days=3`;
      const res = await fetch(url);
      const data = await res.json();
      const arr = (data.daily && data.daily.river_discharge) || [];
      const val = arr[0] != null ? Number(arr[0]).toFixed(1) : '--';
      App.state.ccmm.riverDischarge = val;
      document.getElementById('ccmmRiver').textContent = val + ' m³/s';
      const trend = (arr[2] > arr[0] * 1.1) ? 'Creciente ▲' : (arr[2] < arr[0] * 0.9 ? 'Decreciente ▼' : 'Estable —');
      document.getElementById('ccmmRiverTrend').textContent = trend;
    } catch (e) {}
  }

  function renderSemaforo() {
    const c = App.state.ccmm;
    const rows = [
      { f: 'Visibilidad y Observación', s: (c.vis < 1000 ? 'rojo' : c.vis < 3000 ? 'amarillo' : 'verde'), o: `Visibilidad ${c.vis ?? '--'} m, nubosidad ${c.cloud ?? '--'}%.` },
      { f: 'Transitabilidad (Lluvia)', s: (c.rain > 10 ? 'rojo' : c.rain > 2 ? 'amarillo' : 'verde'), o: `Precipitación actual ${c.rain ?? 0} mm.` },
      { f: 'Personal y Equipos (Temp)', s: (c.temp > 34 || c.temp < 4 ? 'rojo' : c.temp > 29 ? 'amarillo' : 'verde'), o: `Temperatura ${c.temp ?? '--'} °C, humedad ${c.hum ?? '--'}%.` },
      { f: 'Aviación y Drones (Viento)', s: (c.wind > 38 ? 'rojo' : c.wind > 20 ? 'amarillo' : 'verde'), o: `Viento superficial ${c.wind ?? '--'} km/h.` }
    ];
    const body = document.getElementById('semaforoBody');
    body.innerHTML = rows.map(r => {
      const lbl = r.s === 'verde' ? 'FAVORABLE' : (r.s === 'amarillo' ? 'MARGINAL' : 'DESFAVORABLE');
      return `<tr><td>${r.f}</td><td><span class="pill-${r.s}">${lbl}</span></td><td>${r.o}</td></tr>`;
    }).join('');
  }

  function timeToHour(t) {
    if (!t) return 0;
    const [h, m] = t.split(':').map(Number);
    return h + (m || 0) / 60;
  }

  function hourToX(h) {
    // Eje de 18:00 a 17:59 (24 horas)
    const rel = (h >= 18) ? (h - 18) : (h + 6);
    return 60 + (rel / 24) * 870;
  }

  function drawVisibilitySVG() {
    const svg = document.getElementById('visChartSVG');
    const range = document.getElementById('tbRange').value || 'D al D+4';
    const icnm = timeToHour(document.getElementById('tbICNM').value);
    const fcnv = timeToHour(document.getElementById('tbFCNV').value);
    const moon = document.getElementById('tbMoonPhase').value;
    const fogS = timeToHour(document.getElementById('tbFogStart').value);
    const fogE = timeToHour(document.getElementById('tbFogEnd').value);

    let html = `<rect x="0" y="0" width="960" height="220" fill="#0b1120"/>`;
    html += `<text x="60" y="24" fill="#f8fafc" font-size="13" font-weight="700" font-family="Inter,sans-serif">TABLA DE VISIBILIDAD Y LUMINOSIDAD (1800–1700) · ${range} · Luna: ${moon}</text>`;

    // Barra de oscuridad (18:00 a ICNM) y luz diurna (ICNM a 18:00)
    const xICNM = hourToX(icnm);
    const xFCNV = hourToX(fcnv);
    html += `<rect x="60" y="55" width="${Math.max(0, xICNM - 60)}" height="50" fill="#1e293b" stroke="#475569"/>`;
    html += `<rect x="${xICNM}" y="55" width="${Math.max(0, 930 - xICNM)}" height="50" fill="#fef08a" fill-opacity="0.85" stroke="#eab308"/>`;
    html += `<text x="70" y="84" fill="#94a3b8" font-size="11" font-weight="700">OSCURIDAD (${moon})</text>`;
    html += `<text x="${xICNM + 10}" y="84" fill="#713f12" font-size="11" font-weight="700">LUZ DIURNA (ICNM ${document.getElementById('tbICNM').value} — FCNV ${document.getElementById('tbFCNV').value})</text>`;

    // Franja de neblina
    const xFS = hourToX(fogS), xFE = hourToX(fogE);
    if (xFE > xFS) {
      html += `<rect x="${xFS}" y="115" width="${xFE - xFS}" height="32" fill="#38bdf8" fill-opacity="0.35" stroke="#38bdf8" stroke-dasharray="4,3"/>`;
      html += `<text x="${xFS + 6}" y="135" fill="#e0f2fe" font-size="10" font-weight="700">NEBLINA (${document.getElementById('tbFogStart').value}–${document.getElementById('tbFogEnd').value})</text>`;
    }

    // Marcas de horas
    for (let i = 0; i <= 24; i += 2) {
      const hr = (18 + i) % 24;
      const x = 60 + (i / 24) * 870;
      html += `<line x1="${x}" y1="50" x2="${x}" y2="165" stroke="#334155" stroke-width="1"/>`;
      html += `<text x="${x - 14}" y="182" fill="#94a3b8" font-size="10" font-family="monospace">${String(hr).padStart(2, '0')}00</text>`;
    }
    svg.innerHTML = html;
  }

  function exportVisSVG() {
    const svg = document.getElementById('visChartSVG');
    const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tabla_visibilidad_ccmm.svg'; a.click();
    toast('Tabla exportada a SVG', 'ok');
  }

  function exportVisPNG() {
    const svg = document.getElementById('visChartSVG');
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 960; c.height = 220;
      c.getContext('2d').drawImage(img, 0, 0);
      const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'tabla_visibilidad_ccmm.png'; a.click();
      toast('Tabla exportada a PNG', 'ok');
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg.outerHTML)));
  }

  return { init };
})();
