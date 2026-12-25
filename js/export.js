// =========================================================================
// EXPORT.JS — KMZ (Relieve separado en 3 capas + 9 Factores Terreno + CMOC), JSON y PDF
// =========================================================================

function coordsToKml(arr, close = false) {
  const list = close && arr.length ? [...arr, arr[0]] : arr;
  return list.map(p => `${(p.lng ?? p[1]).toFixed(6)},${(p.lat ?? p[0]).toFixed(6)},0`).join(' ');
}

function circleToKmlCoords(lat, lng, radiusM, steps = 32) {
  const pts = [], dLat = 1 / 111320, dLng = 1 / (111320 * Math.cos(lat * Math.PI / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({ lat: lat + Math.cos(a) * radiusM * dLat, lng: lng + Math.sin(a) * radiusM * dLng });
  }
  return coordsToKml(pts, false);
}

function escXml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function downloadKMZ(filename, foldersXml, includeSplitRelief = false) {
  const zip = new JSZip();
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escXml(filename)}</name>
  <Style id="aoStyle"><LineStyle><color>ff0b9ef5</color><width>3</width></LineStyle><PolyStyle><color>220b9ef5</color></PolyStyle></Style>
  <Style id="vegImped"><LineStyle><color>ff3d8015</color><width>2</width></LineStyle><PolyStyle><color>663d8015</color></PolyStyle></Style>
  <Style id="vegRestr"><LineStyle><color>ff16cc84</color><width>2</width></LineStyle><PolyStyle><color>4416cc84</color></PolyStyle></Style>
  <Style id="vegAdec"><LineStyle><color>ff99d334</color><width>2</width></LineStyle><PolyStyle><color>3399d334</color></PolyStyle></Style>
  <Style id="soilStyle"><LineStyle><color>ff0677d9</color><width>2</width></LineStyle><PolyStyle><color>440677d9</color></PolyStyle></Style>
  <Style id="hydroStyle"><LineStyle><color>ffffe500</color><width>3</width></LineStyle><PolyStyle><color>55ffe500</color></PolyStyle></Style>
  <Style id="locStyle"><LineStyle><color>ff5e3ff4</color><width>2</width></LineStyle><PolyStyle><color>55481de1</color></PolyStyle></Style>
  <Style id="roadAsf"><LineStyle><color>ff1673f9</color><width>3.5</width></LineStyle></Style>
  <Style id="roadSemi"><LineStyle><color>ff15ccfa</color><width>2.5</width></LineStyle></Style>
  <Style id="roadTrocha"><LineStyle><color>ff0677d9</color><width>2</width></LineStyle></Style>
  <Style id="roadCamino"><LineStyle><color>ff8ae6fd</color><width>1.5</width></LineStyle></Style>
  <Style id="fxInund"><LineStyle><color>ff4444ef</color><width>2</width></LineStyle><PolyStyle><color>662626dc</color></PolyStyle></Style>
  <Style id="fxAfect"><LineStyle><color>fff6823b</color><width>2</width></LineStyle><PolyStyle><color>55eb6325</color></PolyStyle></Style>
  <Style id="blueStyle"><LineStyle><color>fff6823b</color><width>4</width></LineStyle><PolyStyle><color>33f6823b</color></PolyStyle></Style>
  <Style id="redStyle"><LineStyle><color>ff4444ef</color><width>4</width></LineStyle><PolyStyle><color>334444ef</color></PolyStyle></Style>
  <Style id="killStyle"><LineStyle><color>ff2626dc</color><width>3</width></LineStyle><PolyStyle><color>772626dc</color></PolyStyle></Style>
  <Style id="coverStyle"><LineStyle><color>ff5ec522</color><width>2</width></LineStyle><PolyStyle><color>445ec522</color></PolyStyle></Style>
  ${foldersXml}
</Document></kml>`;
  zip.file('doc.kml', kml);

  if (includeSplitRelief && state.dem) {
    if (state.reliefSplitUrls.adecuado)    zip.file('files/relieve_adecuado.png',    state.reliefSplitUrls.adecuado.split(',')[1],    { base64: true });
    if (state.reliefSplitUrls.restrictivo) zip.file('files/relieve_restrictivo.png', state.reliefSplitUrls.restrictivo.split(',')[1], { base64: true });
    if (state.reliefSplitUrls.impeditivo)  zip.file('files/relieve_impeditivo.png',  state.reliefSplitUrls.impeditivo.split(',')[1],  { base64: true });
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  showToast(`${filename} descargado.`, 'success');
}

// --- CARPETAS KML DE TERRENO (9 FACTORES) ---
const kmlAO = () => state.vertices.length < 3 ? '' :
  `<Folder><name>1. Área de Operaciones (AO)</name><Placemark><name>AO</name><styleUrl>#aoStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(state.vertices, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Folder>`;

const kmlReliefSplit = () => {
  if (!state.dem) return '';
  const b = state.dem.bounds;
  let sub = '';
  if (state.reliefSplitUrls.adecuado) {
    sub += `<Folder><name>Relieve - Adecuado</name><GroundOverlay><name>Terreno Adecuado (${state.force.toUpperCase()})</name><Icon><href>files/relieve_adecuado.png</href></Icon><LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox></GroundOverlay></Folder>`;
  }
  if (state.reliefSplitUrls.restrictivo) {
    sub += `<Folder><name>Relieve - Restrictivo</name><GroundOverlay><name>Terreno Restrictivo (${state.force.toUpperCase()})</name><Icon><href>files/relieve_restrictivo.png</href></Icon><LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox></GroundOverlay></Folder>`;
  }
  if (state.reliefSplitUrls.impeditivo) {
    sub += `<Folder><name>Relieve - Impeditivo</name><GroundOverlay><name>Terreno Impeditivo (${state.force.toUpperCase()})</name><Icon><href>files/relieve_impeditivo.png</href></Icon><LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox></GroundOverlay></Folder>`;
  }
  return sub ? `<Folder><name>2. Relieve (ME 1-132)</name>${sub}</Folder>` : '';
};

const kmlVeg = () => !state.vegPolys.length ? '' :
  `<Folder><name>3. Vegetación</name>${state.vegPolys.map(v => {
    const st = v.cls === 'impeditivo' ? '#vegImped' : (v.cls === 'restrictivo' ? '#vegRestr' : '#vegAdec');
    return `<Placemark><name>${escXml(v.vegType)} (${v.cls})</name><styleUrl>${st}</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(v.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  }).join('')}</Folder>`;

const kmlSoil = () => !state.soilPolys.length ? '' :
  `<Folder><name>4. Naturaleza del Suelo</name>${state.soilPolys.map(s =>
    `<Placemark><name>${escXml(s.soilType)} (${escXml(s.res)}) - ${s.cls}</name><styleUrl>#soilStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(s.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`
  ).join('')}</Folder>`;

const kmlHydro = () => !state.hydroData.length ? '' :
  `<Folder><name>5. Hidrografía</name>${state.hydroData.map(h =>
    `<Placemark><name>${escXml(h.name)} [V:${h.vel}m/s P:${h.prof}m - ${h.cls}]</name><styleUrl>#hydroStyle</styleUrl>${
      h.kind === 'lake'
        ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(h.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
        : `<LineString><coordinates>${coordsToKml(h.coords)}</coordinates></LineString>`
    }</Placemark>`
  ).join('')}</Folder>`;

const kmlObras = () => !state.obrasData.length ? '' :
  `<Folder><name>6. Obras de Arte</name>${state.obrasData.map(ob =>
    `<Placemark><name>${escXml(ob.kind)}: ${escXml(ob.name)}</name><description>Capacidad: ${escXml(ob.cap)} | Ancho: ${escXml(ob.ancho)} | Largo: ${escXml(ob.largo)} | Material: ${escXml(ob.material)}</description><Point><coordinates>${ob.lng.toFixed(6)},${ob.lat.toFixed(6)},0</coordinates></Point></Placemark>`
  ).join('')}</Folder>`;

const kmlLoc = () => !state.locPolys.length ? '' :
  `<Folder><name>7. Localidades</name>${state.locPolys.map(l =>
    `<Placemark><name>${escXml(l.name)} (Impeditivo)</name><styleUrl>#locStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(l.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`
  ).join('')}</Folder>`;

const kmlRoads = () => {
  if (!state.roadsData.length) return '';
  const groups = { asfaltada: [], semiasfaltada: [], trocha: [], camino: [] };
  state.roadsData.forEach(r => (groups[r.roadType] || groups.trocha).push(r));
  const labels = { asfaltada: 'Asfaltadas', semiasfaltada: 'Semiasfaltadas / Mejoradas', trocha: 'Trochas Carrozables', camino: 'Caminos / Senderos' };
  const styles = { asfaltada: '#roadAsf', semiasfaltada: '#roadSemi', trocha: '#roadTrocha', camino: '#roadCamino' };
  let sub = '';
  Object.keys(groups).forEach(k => {
    if (!groups[k].length) return;
    sub += `<Folder><name>${labels[k]}</name>${groups[k].map(r =>
      `<Placemark><name>${escXml(r.name)}</name><styleUrl>${styles[k]}</styleUrl><LineString><coordinates>${coordsToKml(r.coords)}</coordinates></LineString></Placemark>`
    ).join('')}</Folder>`;
  });
  return `<Folder><name>8. Sistema de Transportes</name>${sub}</Folder>`;
};

const kmlCcmmFx = () => !state.ccmmFxPolys.length ? '' :
  `<Folder><name>9. Efectos CCMM sobre el Terreno</name>${state.ccmmFxPolys.map(fx =>
    `<Placemark><name>${escXml(fx.name)}</name><styleUrl>${fx.kind === 'inundada' ? '#fxInund' : '#fxAfect'}</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(fx.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`
  ).join('')}</Folder>`;

// --- CARPETAS KML DE CMOC ---
const kmlCM = () => !state.cmItems.length ? '' : `<Folder><name>Corredores de Movilidad (CM)</name>${state.cmItems.map(c => `<Placemark><name>${escXml(c.name)} (${c.widthM}m)</name><styleUrl>#${c.side}Style</styleUrl><LineString><coordinates>${coordsToKml([c.start, c.end])}</coordinates></LineString></Placemark>`).join('')}</Folder>`;
const kmlDDAA = () => !state.ddaaItems.length ? '' : `<Folder><name>Direcciones de Aproximación (DDAA)</name>${state.ddaaItems.map(d => `<Placemark><name>${escXml(d.name)}</name><styleUrl>#${d.side}Style</styleUrl><LineString><coordinates>${coordsToKml([d.start, d.end])}</coordinates></LineString></Placemark>`).join('')}</Folder>`;
const kmlFire = () => !state.fireItems.length ? '' : `<Folder><name>Observación y Campos de Tiro</name>${state.fireItems.map(f => `<Placemark><name>${escXml(f.name)}</name><styleUrl>#${f.side}Style</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${circleToKmlCoords(f.lat, f.lng, f.radiusM)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlKill = () => !state.killZones.length ? '' : `<Folder><name>Zonas de Muerte</name>${state.killZones.map((z, i) => `<Placemark><name>Zona de Muerte ${i + 1}</name><styleUrl>#killStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(z.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlCover = () => !state.coverItems.length ? '' : `<Folder><name>Cubiertas y Abrigos</name>${state.coverItems.map(c => `<Placemark><name>${escXml(c.label)}</name><styleUrl>#coverStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${circleToKmlCoords(c.lat, c.lng, c.radiusM)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlPC = () => !state.pcItems.length ? '' : `<Folder><name>Puntos Críticos</name>${state.pcItems.map(pc => `<Placemark><name>(${pc.num}) ${escXml(pc.name)}</name><description>${escXml(pc.reason)}</description><Point><coordinates>${pc.lng.toFixed(6)},${pc.lat.toFixed(6)},0</coordinates></Point></Placemark>`).join('')}</Folder>`;

// --- GUARDAR / CARGAR JSON ---
function saveProjectJSON() {
  const payload = {
    version: '5.0', date: dStr(), vertices: state.vertices, force: state.force,
    vegPolys: state.vegPolys, soilPolys: state.soilPolys, hydroData: state.hydroData,
    obrasData: state.obrasData, locPolys: state.locPolys, roadsData: state.roadsData,
    ccmmFxPolys: state.ccmmFxPolys,
    cmItems: state.cmItems, ddaaItems: state.ddaaItems, fireItems: state.fireItems,
    coverItems: state.coverItems, pcItems: state.pcItems
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.download = `Variables_Mision_v5_${dStr()}.json`;
  a.click();
  showToast('Proyecto v5 guardado en .json.', 'success');
}

function loadProjectJSON(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      state.vertices = data.vertices || [];
      state.vegPolys = data.vegPolys || [];
      state.soilPolys = data.soilPolys || [];
      state.hydroData = data.hydroData || [];
      state.obrasData = data.obrasData || [];
      state.locPolys = data.locPolys || [];
      state.roadsData = data.roadsData || [];
      state.ccmmFxPolys = data.ccmmFxPolys || [];
      state.cmItems = data.cmItems || [];
      state.ddaaItems = data.ddaaItems || [];
      state.fireItems = data.fireItems || [];
      state.coverItems = data.coverItems || [];
      state.pcItems = data.pcItems || [];
      rebuildAO(false); renderVegLayers(); renderSoilLayers(); renderHydroLayers();
      renderObrasLayers(); renderLocLayers(); renderRoadsLayers(); renderCcmmFxLayers();
      computeKillZones();
      if (state.cmocMap) { syncCMOCBaseObstacles(); renderCMAndDDAA(); renderFireAndKillZones(); renderCoverLayers(); renderPC(); }
      showToast('Proyecto cargado correctamente.', 'success');
    } catch (err) { showToast('Archivo .json inválido.', 'error'); }
  };
  reader.readAsText(file);
}

// --- PDF EJECUTIVO ---
function exportExecutivePDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(9, 14, 26); doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text('VARIABLES DE LA MISIÓN — INFORME EJECUTIVO', 14, 12);
  doc.setFontSize(9); doc.setTextColor(148, 163, 184);
  doc.text(`Doctrina: ME 1-132 / ME 30-32 | Fecha: ${dStr()} | Área AO: ${document.getElementById('aoAreaVal').textContent}`, 14, 19);

  let y = 34; doc.setTextColor(15, 23, 42); doc.setFontSize(11); doc.text('1. RESUMEN DE TERRENO (9 FACTORES ME 1-132)', 14, y); y += 6; doc.setFontSize(9);
  if (state.reliefStats) {
    const s = state.reliefStats;
    doc.text(`Fuerza: ${FORCE_THRESHOLDS[state.force].label} | Cota Mín/Máx: ${s.minE}m / ${s.maxE}m | Pend. Media/Máx: ${s.avgS}% / ${s.maxS}%`, 14, y); y += 5;
    doc.text(`Adecuado: ${s.pA}% (${s.kA} km²) | Restrictivo: ${s.pR}% (${s.kR} km²) | Impeditivo: ${s.pI}% (${s.kI} km²)`, 14, y); y += 5;
  } else { doc.text('Sin análisis DEM ejecutado.', 14, y); y += 5; }
  doc.text(`Vegetación: ${state.vegPolys.length} | Suelo: ${state.soilPolys.length} | Hidrografía: ${state.hydroData.length} | Obras de Arte: ${state.obrasData.length}`, 14, y); y += 5;
  doc.text(`Localidades: ${state.locPolys.length} | Vías: ${state.roadsData.length} | Efectos CCMM: ${state.ccmmFxPolys.length}`, 14, y); y += 6;

  if (state.reliefDataUrl) { doc.addImage(state.reliefDataUrl, 'PNG', 14, y, 78, 56); y += 62; }

  doc.setFontSize(11); doc.text('2. CONDICIONES METEOROLÓGICAS (CCMM)', 14, y); y += 6; doc.setFontSize(9);
  const d = state.ccmmData;
  doc.text(`Temp: ${d.temp}°C | Humedad: ${d.hum}% | Viento: ${d.wind} km/h | Lluvia 7d: ${d.rain7} mm | Caudal GloFAS: ${d.discharge} m³/s`, 14, y); y += 8;

  doc.setFontSize(11); doc.text('3. RESUMEN COC / CMOC Y PUNTOS CRÍTICOS', 14, y); y += 6; doc.setFontSize(9);
  doc.text(`CM: ${state.cmItems.length} | DDAA: ${state.ddaaItems.length} | Campos de Tiro: ${state.fireItems.length} | Zonas de Muerte: ${state.killZones.length} | Cubiertas/Abrigos: ${state.coverItems.length}`, 14, y); y += 6;
  state.pcItems.forEach(pc => { const u = latLngToUTM(pc.lat, pc.lng); doc.text(`(${pc.num}) ${pc.name} — UTM ${u.zone}${u.hemi} ${u.e}E ${u.n}N — ${pc.reason.slice(0, 60)}`, 14, y); y += 5; });
  doc.save(`Informe_Variables_Mision_${dStr()}.pdf`); showToast('PDF Ejecutivo exportado.', 'success');
}
