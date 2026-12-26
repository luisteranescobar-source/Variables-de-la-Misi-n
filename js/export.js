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


// --- CODIFICADOR PNG DIRECTO (UNPREMULTIPLIED RGBA — CERO HALOS NEGROS EN GOOGLE EARTH) ---
const PNG_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function pngCrc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = PNG_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(typeStr, data) {
  const chunk = new Uint8Array(12 + data.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = typeStr.charCodeAt(i);
  chunk.set(data, 8);
  dv.setUint32(8 + data.length, pngCrc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

function zlibStoreFallback(raw) {
  const maxBlock = 65535;
  const numBlocks = Math.ceil(raw.length / maxBlock) || 1;
  const out = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
  out[0] = 0x78; out[1] = 0x01;
  let pos = 2, srcPos = 0, s1 = 1, s2 = 0;
  for (let i = 0; i < raw.length; i++) {
    s1 = (s1 + raw[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  for (let b = 0; b < numBlocks; b++) {
    const len = Math.min(maxBlock, raw.length - srcPos);
    const isLast = (b === numBlocks - 1) ? 1 : 0;
    out[pos++] = isLast;
    out[pos++] = len & 0xff; out[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff; out[pos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(srcPos, srcPos + len), pos);
    pos += len; srcPos += len;
  }
  const adler = ((s2 << 16) | s1) >>> 0;
  const dv = new DataView(out.buffer);
  dv.setUint32(pos, adler, false);
  return out;
}

async function encodeRawRGBAtoPNG(width, height, rgba) {
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  let compressed;
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate');
      const writer = cs.writable.getWriter();
      writer.write(raw);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      compressed = new Uint8Array(buf);
    } catch (_) {
      compressed = zlibStoreFallback(raw);
    }
  } else {
    compressed = zlibStoreFallback(raw);
  }

  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, width, false);
  idv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIHDR = pngChunk('IHDR', ihdr);
  const cIDAT = pngChunk('IDAT', compressed);
  const cIEND = pngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(sig.length + cIHDR.length + cIDAT.length + cIEND.length);
  let p = 0;
  png.set(sig, p); p += sig.length;
  png.set(cIHDR, p); p += cIHDR.length;
  png.set(cIDAT, p); p += cIDAT.length;
  png.set(cIEND, p);
  return png;
}

async function downloadKMZ(filename, foldersXml, includeSplitRelief = false, includeShelterImg = false) {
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

  if (includeSplitRelief && state.dem && state.reliefSplitRaw) {
    const { width, height, adecuado, restrictivo, impeditivo } = state.reliefSplitRaw;
    if (adecuado)    zip.file('files/relieve_adecuado.png',    await encodeRawRGBAtoPNG(width, height, adecuado));
    if (restrictivo) zip.file('files/relieve_restrictivo.png', await encodeRawRGBAtoPNG(width, height, restrictivo));
    if (impeditivo)  zip.file('files/relieve_impeditivo.png',  await encodeRawRGBAtoPNG(width, height, impeditivo));
  }
  if (includeShelterImg && state.shelterRaw && state.shelterRaw.rgba) {
    zip.file('files/abrigos_cmoc.png', await encodeRawRGBAtoPNG(state.shelterRaw.width, state.shelterRaw.height, state.shelterRaw.rgba));
  }
  if (foldersXml.includes('files/tiro_')) {
    for (let i = 0; i < state.fireItems.length; i++) {
      const ov = state.fireItems[i].overlay;
      if (ov && ov.rgba) zip.file(`files/tiro_${i}.png`, await encodeRawRGBAtoPNG(ov.width, ov.height, ov.rgba));
    }
  }
  if (foldersXml.includes('files/zm_combined.png') && state.killZones[0]?.rgba) {
    const z = state.killZones[0];
    zip.file('files/zm_combined.png', await encodeRawRGBAtoPNG(z.width, z.height, z.rgba));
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

// --- CARPETAS KML DE CMOC (v8: >——<, Flecha DDAA, Viewshed, Abrigos DEM) ---
const kmlCM = () => {
  if (!state.cmItems.length) return '';
  return `<Folder><name>Corredores de Movilidad (CM)</name>${state.cmItems.map(c => {
    const g = buildCorridorGeometry(c.start, c.end, c.widthM);
    return `<Placemark><name>${escXml(c.name)} [${escXml(c.sym || '|')}] (${c.widthM}m)</name><styleUrl>#${c.side}Style</styleUrl>
      <MultiGeometry>
        <LineString><coordinates>${coordsToKml(g.axis)}</coordinates></LineString>
        <LineString><coordinates>${coordsToKml(g.forkStart)}</coordinates></LineString>
        <LineString><coordinates>${coordsToKml(g.forkEnd)}</coordinates></LineString>
      </MultiGeometry></Placemark>`;
  }).join('')}</Folder>`;
};

const kmlDDAA = () => {
  if (!state.ddaaItems.length) return '';
  if (typeof rebuildAllDdaaGeometries === 'function') rebuildAllDdaaGeometries();
  return `<Folder><name>Direcciones de Aproximación (DDAA)</name>${state.ddaaItems.map(d => {
    const lines = (d.polylines && d.polylines.length) ? d.polylines : (d.outline ? [d.outline] : []);
    return `<Placemark><name>${escXml(d.name)}</name><styleUrl>#${d.side}Style</styleUrl><MultiGeometry>${
      lines.map(l => `<LineString><coordinates>${coordsToKml(l)}</coordinates></LineString>`).join('')
    }</MultiGeometry></Placemark>`;
  }).join('')}</Folder>`;
};

const kmlFire = () => {
  let xml = '';
  if (state.ridgeLines.length) {
    xml += `<Folder><name>Líneas de Fe (Crestas)</name>${state.ridgeLines.map((l, i) =>
      `<Placemark><name>Línea de Fe ${i + 1}</name><styleUrl>#hydroStyle</styleUrl><LineString><coordinates>${coordsToKml(l)}</coordinates></LineString></Placemark>`
    ).join('')}</Folder>`;
  }
  if (state.fireItems.length) {
    xml += `<Folder><name>Observación y Campos de Tiro (Viewshed DEM)</name>${state.fireItems.map((f, i) => {
      const b = f.overlay?.bounds;
      const ovXml = b ? `<GroundOverlay><name>${escXml(f.name)} (Área Visible)</name><Icon><href>files/tiro_${i}.png</href></Icon><LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox></GroundOverlay>` : '';
      const ptLabel = f.pointType || (/visor|observaci|binocul/i.test(f.name) ? 'Punto de Observación' : 'Punto de Tiro');
      const ptXml = `<Placemark><name>${escXml(ptLabel)} — ${escXml(f.name)}</name><Point><coordinates>${f.lng.toFixed(6)},${f.lat.toFixed(6)},0</coordinates></Point></Placemark>`;
      const ringCoords = (f.sectorDeg && f.sectorDeg < 360 && typeof buildSectorPolygonCoords === 'function')
        ? coordsToKml(buildSectorPolygonCoords(f.lat, f.lng, f.radiusM, f.azimuthDeg || 0, f.sectorDeg), false)
        : circleToKmlCoords(f.lat, f.lng, f.radiusM);
      const ringXml = `<Placemark><name>${escXml(f.name)} (Rango ${f.radiusM}m${(f.sectorDeg && f.sectorDeg < 360) ? ` Sector ${f.sectorDeg}°` : ''})</name><styleUrl>#${f.side}Style</styleUrl><LineString><coordinates>${ringCoords}</coordinates></LineString></Placemark>`;
      return ptXml + ovXml + ringXml;
    }).join('')}</Folder>`;
  }
  return xml;
};

const kmlKill = () => !state.killZones.length ? '' : `<Folder><name>Zonas de Muerte</name>${state.killZones.map(z => `<GroundOverlay><name>Zonas de Muerte (Intersección Real)</name><Icon><href>files/zm_combined.png</href></Icon><LatLonBox><north>${z.bounds.north}</north><south>${z.bounds.south}</south><east>${z.bounds.east}</east><west>${z.bounds.west}</west></LatLonBox></GroundOverlay>`).join('')}</Folder>`;

const kmlCover = () => {
  let sub = '';
  if (state.shelterRaw && state.dem) {
    const b = state.shelterRaw.bounds || state.dem.bounds;
    if (state.shelterOrigin) {
      sub += `<Placemark><name>Punto de Vista del Enemigo (${(state.shelterOrigin.radiusM/1000).toFixed(1)} km)</name><Point><coordinates>${state.shelterOrigin.lng.toFixed(6)},${state.shelterOrigin.lat.toFixed(6)},0</coordinates></Point></Placemark>`;
    }
    sub += `<GroundOverlay><name>Abrigos (Espacios Muertos DEM)</name><Icon><href>files/abrigos_cmoc.png</href></Icon><LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox></GroundOverlay>`;
  }
  sub += state.coverItems.map(c => {
    const ring = (c.coords && c.coords.length >= 3) ? coordsToKml(c.coords, true) : circleToKmlCoords(c.lat, c.lng, c.radiusM);
    return `<Placemark><name>${escXml(c.label)}</name><styleUrl>#coverStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  }).join('');
  return sub ? `<Folder><name>Cubiertas y Abrigos</name>${sub}</Folder>` : '';
};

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

// --- V15: EXPORTAR CALCO COC COMPLETO (FUSIÓN IMPEDITIVO) ---
function kmlCOC() {
  let sub = '';
  if (state.dem && state.reliefSplitUrls.impeditivo) {
    const b = state.dem.bounds;
    sub += `<GroundOverlay><name>Relieve Impeditivo (${state.force.toUpperCase()})</name><Icon><href>files/relieve_impeditivo.png</href></Icon><LatLonBox><north>${b.north}</north><south>${b.south}</south><east>${b.east}</east><west>${b.west}</west></LatLonBox></GroundOverlay>`;
  }
  state.vegPolys.filter(v => v.cls === 'impeditivo').forEach(v => {
    sub += `<Placemark><name>COC Veg Impeditiva: ${escXml(v.vegType)}</name><styleUrl>#fxInund</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(v.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  });
  state.soilPolys.filter(s => s.cls === 'impeditivo').forEach(s => {
    sub += `<Placemark><name>COC Suelo Impeditivo: ${escXml(s.soilType)}</name><styleUrl>#fxInund</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(s.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  });
  state.hydroData.filter(h => h.cls === 'impeditivo').forEach(h => {
    sub += `<Placemark><name>COC Hidro Impeditiva: ${escXml(h.name)}</name><styleUrl>#redStyle</styleUrl>${
      h.kind === 'lake'
        ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(h.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
        : `<LineString><coordinates>${coordsToKml(h.coords)}</coordinates></LineString>`
    }</Placemark>`;
  });
  state.locPolys.forEach(l => {
    sub += `<Placemark><name>COC Localidad: ${escXml(l.name)}</name><styleUrl>#locStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(l.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  });
  state.ccmmFxPolys.filter(fx => fx.kind === 'inundada').forEach(fx => {
    sub += `<Placemark><name>COC Inundación: ${escXml(fx.name)}</name><styleUrl>#fxInund</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${coordsToKml(fx.coords, true)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  });
  return sub ? `<Folder><name>Calco de Obstáculos Combinados (COC - Impeditivo)</name>${sub}</Folder>` : '';
}

async function exportCOCKMZ() {
  const xml = kmlAO() + kmlCOC();
  if (!kmlCOC()) return showToast('No hay obstáculos impeditivos cargados para exportar el Calco COC.', 'warn');
  await downloadKMZ(`Calco_COC_${dStr()}.kmz`, xml, Boolean(state.dem && state.reliefSplitUrls.impeditivo));
}
