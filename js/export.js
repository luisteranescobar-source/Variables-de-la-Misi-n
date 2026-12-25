// =========================================================================
// KMZ, JSON Y PDF
// =========================================================================
function coordsToKml(arr, close = false) { const list = close && arr.length ? [...arr, arr[0]] : arr; return list.map(p => `${(p.lng ?? p[1]).toFixed(6)},${(p.lat ?? p[0]).toFixed(6)},0`).join(' '); }
function circleToKmlCoords(lat, lng, radiusM, steps = 32) {
  const pts = [], dLat = 1 / 111320, dLng = 1 / (111320 * Math.cos(lat * Math.PI / 180));
  for (let i = 0; i <= steps; i++) { const a = (i / steps) * Math.PI * 2; pts.push({ lat: lat + Math.cos(a) * radiusM * dLat, lng: lng + Math.sin(a) * radiusM * dLng }); }
  return coordsToKml(pts, false);
}

async function downloadKMZ(filename, foldersXml, includeReliefImg = false) {
  const zip = new JSZip();
  const kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${filename}</name>
    <Style id="aoStyle"><LineStyle><color>ff0b9ef5</color><width>3</width></LineStyle><PolyStyle><color>220b9ef5</color></PolyStyle></Style>
    <Style id="vegStyle"><LineStyle><color>ff16cc84</color><width>2</width></LineStyle><PolyStyle><color>5516cc84</color></PolyStyle></Style>
    <Style id="roadStyle"><LineStyle><color>ff0b9ef5</color><width>3</width></LineStyle></Style>
    <Style id="hydroStyle"><LineStyle><color>ffffe500</color><width>3</width></LineStyle></Style>
    <Style id="blueStyle"><LineStyle><color>fff6823b</color><width>4</width></LineStyle><PolyStyle><color>33f6823b</color></PolyStyle></Style>
    <Style id="redStyle"><LineStyle><color>ff4444ef</color><width>4</width></LineStyle><PolyStyle><color>334444ef</color></PolyStyle></Style>
    <Style id="killStyle"><LineStyle><color>ff2626dc</color><width>3</width></LineStyle><PolyStyle><color>772626dc</color></PolyStyle></Style>
    <Style id="coverStyle"><LineStyle><color>ff5ec522</color><width>2</width></LineStyle><PolyStyle><color>445ec522</color></PolyStyle></Style>
    ${foldersXml}</Document></kml>`;
  zip.file('doc.kml', kml);
  if (includeReliefImg && state.reliefDataUrl) zip.file('relief.png', state.reliefDataUrl.split(',')[1], { base64: true });
  const a = document.createElement('a'); a.href = URL.createObjectURL(await zip.generateAsync({ type: 'blob' })); a.download = filename; a.click();
  showToast(`${filename} descargado.`, 'success');
}

const kmlAO = () => state.vertices.length < 3 ? '' : `<Folder><name>Área de Operaciones (AO)</name><Placemark><name>AO</name><styleUrl>#aoStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(state.vertices, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Folder>`;
const kmlRelief = () => (!state.dem || !state.reliefDataUrl) ? '' : `<Folder><name>Relieve</name><GroundOverlay><name>Calco de Relieve ME 1-132</name><Icon><href>relief.png</href></Icon><LatLonBox><north>${state.dem.bounds.north}</north><south>${state.dem.bounds.south}</south><east>${state.dem.bounds.east}</east><west>${state.dem.bounds.west}</west></LatLonBox></GroundOverlay></Folder>`;
const kmlVeg = () => !state.vegPolys.length ? '' : `<Folder><name>Vegetación</name>${state.vegPolys.map((v, i) => `<Placemark><name>Vegetación ${i + 1} (${v.type})</name><styleUrl>#vegStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(v.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlRoads = () => !state.roadsData.length ? '' : `<Folder><name>Sistema de Transporte</name>${state.roadsData.map(r => `<Placemark><name>${r.name.replace(/&/g, '&amp;')}</name><styleUrl>#roadStyle</styleUrl><LineString><coordinates>${coordsToKml(r.coords)}</coordinates></LineString></Placemark>`).join('')}</Folder>`;
const kmlHydro = () => !state.hydroData.length ? '' : `<Folder><name>Hidrografía</name>${state.hydroData.map(h => `<Placemark><name>${h.name.replace(/&/g, '&amp;')}</name><styleUrl>#hydroStyle</styleUrl><LineString><coordinates>${coordsToKml(h.coords)}</coordinates></LineString></Placemark>`).join('')}</Folder>`;
const kmlCM = () => !state.cmItems.length ? '' : `<Folder><name>Corredores de Movilidad (CM)</name>${state.cmItems.map(c => `<Placemark><name>${c.name} (${c.widthM}m)</name><styleUrl>#${c.side}Style</styleUrl><LineString><coordinates>${coordsToKml([c.start, c.end])}</coordinates></LineString></Placemark>`).join('')}</Folder>`;
const kmlDDAA = () => !state.ddaaItems.length ? '' : `<Folder><name>Direcciones de Aproximación (DDAA)</name>${state.ddaaItems.map(d => `<Placemark><name>${d.name}</name><styleUrl>#${d.side}Style</styleUrl><LineString><coordinates>${coordsToKml([d.start, d.end])}</coordinates></LineString></Placemark>`).join('')}</Folder>`;
const kmlFire = () => !state.fireItems.length ? '' : `<Folder><name>Observación y Campos de Tiro</name>${state.fireItems.map(f => `<Placemark><name>${f.name}</name><styleUrl>#${f.side}Style</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${circleToKmlCoords(f.lat, f.lng, f.radiusM)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlKill = () => !state.killZones.length ? '' : `<Folder><name>Zonas de Muerte</name>${state.killZones.map((z, i) => `<Placemark><name>Zona de Muerte ${i + 1}</name><styleUrl>#killStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(z.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlCover = () => !state.coverItems.length ? '' : `<Folder><name>Cubiertas y Abrigos</name>${state.coverItems.map(c => `<Placemark><name>${c.label}</name><styleUrl>#coverStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${circleToKmlCoords(c.lat, c.lng, c.radiusM)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Folder>`;
const kmlPC = () => !state.pcItems.length ? '' : `<Folder><name>Puntos Críticos</name>${state.pcItems.map(pc => `<Placemark><name>(${pc.num}) ${pc.name}</name><description>${pc.reason}</description><Point><coordinates>${pc.lng.toFixed(6)},${pc.lat.toFixed(6)},0</coordinates></Point></Placemark>`).join('')}</Folder>`;

function saveProjectJSON() {
  const payload = { version: '3.1', date: dStr(), vertices: state.vertices, force: state.force, vegPolys: state.vegPolys, roadsData: state.roadsData, hydroData: state.hydroData, cmItems: state.cmItems, ddaaItems: state.ddaaItems, fireItems: state.fireItems, coverItems: state.coverItems, pcItems: state.pcItems };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })); a.download = `Variables_Mision_${dStr()}.json`; a.click();
  showToast('Proyecto guardado en .json.', 'success');
}

function loadProjectJSON(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      state.vertices = data.vertices || []; state.vegPolys = data.vegPolys || []; state.roadsData = data.roadsData || []; state.hydroData = data.hydroData || [];
      state.cmItems = data.cmItems || []; state.ddaaItems = data.ddaaItems || []; state.fireItems = data.fireItems || []; state.coverItems = data.coverItems || []; state.pcItems = data.pcItems || [];
      rebuildAO(); renderVegLayers(); renderRoadsLayers(); renderHydroLayers(); computeKillZones();
      if (state.cmocMap) { syncCMOCBaseObstacles(); renderCMAndDDAA(); renderFireAndKillZones(); renderCoverLayers(); renderPC(); }
      showToast('Proyecto cargado.', 'success');
    } catch (err) { showToast('Archivo .json inválido.', 'error'); }
  };
  reader.readAsText(file);
}

function exportExecutivePDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(9, 14, 26); doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text('VARIABLES DE LA MISIÓN — INFORME EJECUTIVO', 14, 12);
  doc.setFontSize(9); doc.setTextColor(148, 163, 184);
  doc.text(`Doctrina: ME 1-132 / ME 30-32 | Fecha: ${dStr()} | Área AO: ${document.getElementById('aoAreaVal').textContent}`, 14, 19);

  let y = 34; doc.setTextColor(15, 23, 42); doc.setFontSize(11); doc.text('1. RESUMEN DE TERRENO Y RELIEVE (DEM)', 14, y); y += 6; doc.setFontSize(9);
  if (state.reliefStats) {
    const s = state.reliefStats;
    doc.text(`Fuerza: ${FORCE_THRESHOLDS[state.force].label} | Cota Mín/Máx: ${s.minE}m / ${s.maxE}m | Pend. Media/Máx: ${s.avgS}% / ${s.maxS}%`, 14, y); y += 5;
    doc.text(`Adecuado: ${s.pA}% (${s.kA} km²) | Restrictivo: ${s.pR}% (${s.kR} km²) | Impeditivo: ${s.pI}% (${s.kI} km²)`, 14, y); y += 7;
  } else { doc.text('Sin análisis DEM ejecutado.', 14, y); y += 7; }
  if (state.reliefDataUrl) { doc.addImage(state.reliefDataUrl, 'PNG', 14, y, 80, 60); y += 66; }

  doc.setFontSize(11); doc.text('2. CONDICIONES METEOROLÓGICAS (CCMM)', 14, y); y += 6; doc.setFontSize(9);
  const d = state.ccmmData;
  doc.text(`Temp: ${d.temp}°C | Humedad: ${d.hum}% | Viento: ${d.wind} km/h | Lluvia 7d: ${d.rain7} mm | Caudal GloFAS: ${d.discharge} m³/s`, 14, y); y += 8;

  doc.setFontSize(11); doc.text('3. RESUMEN COC / CMOC Y PUNTOS CRÍTICOS', 14, y); y += 6; doc.setFontSize(9);
  doc.text(`CM: ${state.cmItems.length} | DDAA: ${state.ddaaItems.length} | Campos de Tiro: ${state.fireItems.length} | Zonas de Muerte: ${state.killZones.length} | Cubiertas/Abrigos: ${state.coverItems.length}`, 14, y); y += 6;
  state.pcItems.forEach(pc => { const u = latLngToUTM(pc.lat, pc.lng); doc.text(`(${pc.num}) ${pc.name} — UTM ${u.zone}${u.hemi} ${u.e}E ${u.n}N — ${pc.reason.slice(0, 60)}`, 14, y); y += 5; });
  doc.save(`Informe_Variables_Mision_${dStr()}.pdf`); showToast('PDF Ejecutivo exportado.', 'success');
}
