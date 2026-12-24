// ============================================================================
// EXPORT.JS - Guardar/Cargar JSON, Exportadores KMZ (Individuales y Carpetas) y PDF
// ============================================================================

function saveProjectJSON() {
  const payload = {
    version: '3.0',
    savedAt: new Date().toISOString(),
    aoPoints: APP_STATE.aoPoints,
    vegPolygons: APP_STATE.vegPolygons,
    roadsFeatures: APP_STATE.roadsFeatures,
    hydroFeatures: APP_STATE.hydroFeatures,
    ccmm: {
      date: APP_STATE.ccmm.date,
      lat: APP_STATE.ccmm.lat,
      lng: APP_STATE.ccmm.lng,
      river: APP_STATE.ccmm.river,
      temaBase: APP_STATE.ccmm.temaBase
    },
    cmoc: APP_STATE.cmoc
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `proyecto_variables_mision_${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  showToast('Proyecto guardado en .json');
}

function triggerLoadProjectJSON() {
  document.getElementById('file-load-json')?.click();
}

function handleLoadProjectJSON(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      APP_STATE.aoPoints = data.aoPoints || [];
      APP_STATE.vegPolygons = data.vegPolygons || [];
      APP_STATE.roadsFeatures = data.roadsFeatures || [];
      APP_STATE.hydroFeatures = data.hydroFeatures || [];
      if (data.ccmm) {
        APP_STATE.ccmm.date = data.ccmm.date || APP_STATE.ccmm.date;
        APP_STATE.ccmm.lat = data.ccmm.lat ?? APP_STATE.ccmm.lat;
        APP_STATE.ccmm.lng = data.ccmm.lng ?? APP_STATE.ccmm.lng;
        if (data.ccmm.river) APP_STATE.ccmm.river = data.ccmm.river;
        if (data.ccmm.temaBase) APP_STATE.ccmm.temaBase = data.ccmm.temaBase;
      }
      if (data.cmoc) APP_STATE.cmoc = { ...APP_STATE.cmoc, ...data.cmoc };

      renderAoPolygon();
      renderVegLayer();
      renderRoadsLayer();
      renderHydroLayer();
      syncTemaBaseInputs();
      renderVisibilityBoard();
      if (window.mapCmoc) syncCmocBaseLayers();
      if (APP_STATE.aoPoints.length >= 3) {
        window.mapTerreno.fitBounds(APP_STATE.aoPoints.map(p => [p.lat, p.lng]), { padding: [25, 25] });
      }
      showToast('Proyecto .json cargado correctamente. Pulsa ANALIZAR RELIEVE si deseas regenerar el DEM.');
    } catch (err) {
      showToast('Error al leer el archivo .json.');
    }
  };
  reader.readAsText(file);
  ev.target.value = '';
}

// --- UTILIDADES KML / KMZ ---
function coordsToKmlStr(latlngs, closePoly = false) {
  const arr = latlngs.map(p => Array.isArray(p) ? `${p[1]},${p[0]},0` : `${p.lng},${p.lat},0`);
  if (closePoly && arr.length > 0) arr.push(arr[0]);
  return arr.join(' ');
}

function buildAoFolderKML() {
  if (APP_STATE.aoPoints.length < 3) return '';
  return `<Folder><name>Área de Operaciones (AO)</name>
    <Placemark><name>Polígono AO (${APP_STATE.aoAreaKm2.toFixed(2)} km²)</name>
      <Style><LineStyle><color>ff0b9ef5</color><width>3</width></LineStyle><PolyStyle><color>220b9ef5</color></PolyStyle></Style>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKmlStr(APP_STATE.aoPoints, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
    </Placemark></Folder>`;
}

function buildReliefFolderKML(includeImgRef) {
  if (!APP_STATE.dem.loaded || !includeImgRef) return '';
  const b = APP_STATE.dem.bounds;
  return `<Folder><name>Relieve (ME 1-132)</name>
    <GroundOverlay><name>Calco de Relieve (${APP_STATE.dem.force.toUpperCase()})</name>
      <Icon><href>files/relieve.png</href></Icon>
      <LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox>
    </GroundOverlay></Folder>`;
}

function buildVegFolderKML() {
  if (APP_STATE.vegPolygons.length === 0) return '';
  const pms = APP_STATE.vegPolygons.map(v => `
    <Placemark><name>${v.name}</name>
      <Style><LineStyle><color>ff3d8015</color><width>2</width></LineStyle><PolyStyle><color>663d8015</color></PolyStyle></Style>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKmlStr(v.latlngs, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
    </Placemark>`).join('');
  return `<Folder><name>Vegetación</name>${pms}</Folder>`;
}

function buildRoadsFolderKML() {
  if (APP_STATE.roadsFeatures.length === 0) return '';
  const pms = APP_STATE.roadsFeatures.map(r => `
    <Placemark><name>${r.name.replace(/&/g,'&amp;')}</name>
      <Style><LineStyle><color>ff1673f9</color><width>2.5</width></LineStyle></Style>
      <LineString><coordinates>${coordsToKmlStr(r.latlngs, false)}</coordinates></LineString>
    </Placemark>`).join('');
  return `<Folder><name>Sistema de Transporte</name>${pms}</Folder>`;
}

function buildHydroFolderKML() {
  if (APP_STATE.hydroFeatures.length === 0) return '';
  const pms = APP_STATE.hydroFeatures.map(h => `
    <Placemark><name>${h.name.replace(/&/g,'&amp;')}</name>
      <Style><LineStyle><color>fff8bd38</color><width>3</width></LineStyle><PolyStyle><color>66f8bd38</color></PolyStyle></Style>
      ${h.isPoly
        ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKmlStr(h.latlngs, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
        : `<LineString><coordinates>${coordsToKmlStr(h.latlngs, false)}</coordinates></LineString>`}
    </Placemark>`).join('');
  return `<Folder><name>Hidrografía</name>${pms}</Folder>`;
}

function buildCmocFolderKML(onlyPart = 'all') {
  let out = '';
  if (onlyPart === 'all' || onlyPart === 'corridors') {
    const pms = APP_STATE.cmoc.corridors.map(c => `
      <Placemark><name>${c.name} (${c.widthM}m)</name>
        <Style><LineStyle><color>${c.side === 'amigo' ? 'fff6823b' : 'ff4444ef'}</color><width>4</width></LineStyle></Style>
        <LineString><coordinates>${c.p1.lng},${c.p1.lat},0 ${c.p2.lng},${c.p2.lat},0</coordinates></LineString>
      </Placemark>`).join('');
    if (pms) out += `<Folder><name>Corredores de Movilidad (CM)</name>${pms}</Folder>`;
  }
  if (onlyPart === 'all' || onlyPart === 'ddaa') {
    const pms = APP_STATE.cmoc.ddaas.map(d => `
      <Placemark><name>${d.name}</name>
        <Style><LineStyle><color>${d.side === 'amigo' ? 'ffeb6325' : 'ff2626dc'}</color><width>3</width></LineStyle><PolyStyle><color>33eb6325</color></PolyStyle></Style>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKmlStr(d.polygon, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>`).join('');
    if (pms) out += `<Folder><name>Direcciones de Aproximación (DDAA)</name>${pms}</Folder>`;
  }
  if (onlyPart === 'all' || onlyPart === 'fire') {
    const pms = APP_STATE.cmoc.fireFields.map(f => {
      const poly = turf.circle([f.lng, f.lat], f.radiusM / 1000, { steps: 32, units: 'kilometers' }).geometry.coordinates[0].map(c => [c[1], c[0]]);
      return `<Placemark><name>${f.name}</name>
        <Style><LineStyle><color>fff8bd38</color><width>2</width></LineStyle><PolyStyle><color>22f8bd38</color></PolyStyle></Style>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKmlStr(poly, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>`;
    }).join('');
    if (pms) out += `<Folder><name>Observación y Campos de Tiro</name>${pms}</Folder>`;

    const dz = APP_STATE.cmoc.deathZones.map(z => {
      const ring = z.geojson.geometry.type === 'Polygon' ? z.geojson.geometry.coordinates[0] : z.geojson.geometry.coordinates[0][0];
      const ll = ring.map(c => [c[1], c[0]]);
      return `<Placemark><name>${z.label}</name>
        <Style><LineStyle><color>ff4444ef</color><width>2.5</width></LineStyle><PolyStyle><color>772626dc</color></PolyStyle></Style>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKmlStr(ll, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>`;
    }).join('');
    if (dz) out += `<Folder><name>Zonas de Muerte</name>${dz}</Folder>`;
  }
  if (onlyPart === 'all' || onlyPart === 'cover') {
    const pms = APP_STATE.cmoc.coverShelters.map(cs => `
      <Placemark><name>${cs.kind.toUpperCase()} (${cs.quality})</name><description>${cs.note}</description>
        <Point><coordinates>${cs.lng},${cs.lat},0</coordinates></Point>
      </Placemark>`).join('');
    if (pms) out += `<Folder><name>Cubiertas y Abrigos</name>${pms}</Folder>`;
  }
  if (onlyPart === 'all' || onlyPart === 'critical') {
    const pms = APP_STATE.cmoc.criticalPoints.map(pc => `
      <Placemark><name>PC-${pc.num}: ${pc.name}</name><description>${pc.reason}</description>
        <Point><coordinates>${pc.lng},${pc.lat},0</coordinates></Point>
      </Placemark>`).join('');
    if (pms) out += `<Folder><name>Puntos Críticos</name>${pms}</Folder>`;
  }
  return out;
}

async function generateKMZ(filename, foldersKml, includeReliefImg = false) {
  if (!foldersKml.trim()) return showToast('No hay elementos en esta capa para exportar.');
  const zip = new JSZip();
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${filename}</name>${foldersKml}</Document></kml>`;
  zip.file('doc.kml', kml);
  if (includeReliefImg && APP_STATE.dem.loaded) {
    const dataUrl = buildReliefCanvasDataUrl();
    const base64 = dataUrl.split(',')[1];
    zip.file('files/relieve.png', base64, { base64: true });
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${filename}.kmz`;
  a.click();
  showToast(`Exportado: ${filename}.kmz`);
}

function exportKmzTerrenoSingle(part) {
  if (part === 'relieve') generateKMZ('calco_relieve', buildAoFolderKML() + buildReliefFolderKML(true), true);
  if (part === 'veg') generateKMZ('calco_vegetacion', buildVegFolderKML(), false);
  if (part === 'roads') generateKMZ('calco_transportes', buildRoadsFolderKML(), false);
  if (part === 'hydro') generateKMZ('calco_hidrografia', buildHydroFolderKML(), false);
}

function exportKmzTerrenoGeneral() {
  const kml = buildAoFolderKML() + buildReliefFolderKML(true) + buildVegFolderKML() + buildRoadsFolderKML() + buildHydroFolderKML();
  generateKMZ('estudio_terreno_general', kml, true);
}

function exportKmzCmocSingle(part) {
  generateKMZ(`cmoc_${part}`, buildCmocFolderKML(part), false);
}

function exportKmzCmocGeneral() {
  const kml = buildAoFolderKML() + buildCmocFolderKML('all');
  generateKMZ('cmoc_completo_carpetas', kml, false);
}

// --- EXPORTACIÓN PDF COMPUESTA ---
async function exportReportPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text('VARIABLES DE LA MISIÓN — INFORME TÁCTICO (ME 1-132)', 12, 12);
  doc.setFontSize(9);
  doc.text(`Fecha: ${new Date().toLocaleString()} | Área AO: ${APP_STATE.aoAreaKm2.toFixed(2)} km² | Fuerza: ${APP_STATE.dem.force.toUpperCase()}`, 12, 19);

  // Canvas compuesto del AO + Relieve
  let y = 32;
  if (APP_STATE.dem.loaded) {
    const relUrl = buildReliefCanvasDataUrl();
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.text('1. Calco de Relieve y Estadísticas del Terreno', 12, y);
    y += 4;
    doc.addImage(relUrl, 'PNG', 12, y, 90, 62);
    doc.setFontSize(9);
    const d = APP_STATE.dem;
    const pA = d.stats.totalPx ? (d.stats.adecuado / d.stats.totalPx * 100).toFixed(1) : '0';
    const pR = d.stats.totalPx ? (d.stats.restrictivo / d.stats.totalPx * 100).toFixed(1) : '0';
    const pI = d.stats.totalPx ? (d.stats.impeditivo / d.stats.totalPx * 100).toFixed(1) : '0';
    doc.text(`Cota Mín / Máx: ${Math.round(d.minElev)} m / ${Math.round(d.maxElev)} m`, 108, y + 10);
    doc.text(`Pendiente Media / Máx: ${d.avgSlope.toFixed(1)}% / ${d.maxSlope.toFixed(1)}%`, 108, y + 17);
    doc.text(`Terreno Adecuado: ${pA}%`, 108, y + 26);
    doc.text(`Terreno Restrictivo: ${pR}%`, 108, y + 33);
    doc.text(`Terreno Impeditivo: ${pI}%`, 108, y + 40);
    doc.text(`Vegetación manual: ${APP_STATE.vegPolygons.length} polígonos`, 108, y + 49);
    doc.text(`Vías: ${APP_STATE.roadsFeatures.length} | Hidrografía: ${APP_STATE.hydroFeatures.length}`, 108, y + 56);
    y += 70;
  }

  // Matriz Semáforo CCMM
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text('2. Matriz de Efectos de las CCMM (Semáforo Doctrinal)', 12, y);
  y += 6;
  doc.setFontSize(9);
  (APP_STATE.ccmm.semaforo || []).forEach(r => {
    doc.text(`• ${r.factor}: [${r.status.toUpperCase()}] — ${r.detail}`, 14, y);
    y += 5.5;
  });

  // Resumen Ejecutivo CMOC
  y += 6;
  doc.setFontSize(11);
  doc.text('3. Resumen Ejecutivo del CMOC', 12, y);
  y += 6;
  doc.setFontSize(9);
  doc.text(`• Corredores de Movilidad: ${APP_STATE.cmoc.corridors.length} | Direcciones de Aproximación (DDAA): ${APP_STATE.cmoc.ddaas.length}`, 14, y); y += 5.5;
  doc.text(`• Campos de Tiro: ${APP_STATE.cmoc.fireFields.length} | Zonas de Muerte detectadas: ${APP_STATE.cmoc.deathZones.length}`, 14, y); y += 5.5;
  doc.text(`• Cubiertas y Abrigos: ${APP_STATE.cmoc.coverShelters.length} | Puntos Críticos: ${APP_STATE.cmoc.criticalPoints.length}`, 14, y); y += 6;

  APP_STATE.cmoc.criticalPoints.forEach(pc => {
    const utm = latLngToUTM(pc.lat, pc.lng);
    doc.text(`   - PC-${pc.num} (${pc.name}): UTM ${utm.text} — ${pc.reason.slice(0, 65)}`, 14, y);
    y += 5;
  });

  doc.save(`informe_variables_mision_${new Date().toISOString().slice(0,10)}.pdf`);
  showToast('Informe PDF generado correctamente.');
}
