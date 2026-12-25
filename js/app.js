// =========================================================================
// APP.JS — Navegación, Panel Móvil e Inicialización de Eventos
// =========================================================================

function switchTab(tab) {
  state.activeTab = tab;
  document.getElementById('viewTerreno').classList.toggle('hidden', tab !== 'terreno');
  document.getElementById('viewCCMM').classList.toggle('hidden', tab !== 'ccmm');
  document.getElementById('viewCOC').classList.toggle('hidden', tab !== 'coc');
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const active = btn.dataset.tab === tab;
    btn.className = `tab-btn px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition ${active ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40' : 'text-slate-400 hover:text-white border border-transparent'}`;
  });
  document.getElementById('btnTopKMZ').textContent = tab === 'coc' ? 'KMZ CMOC' : 'KMZ Terreno';
  if (tab === 'terreno') refreshMapSize(state.terrainMap);
  if (tab === 'ccmm') setTimeout(() => { initCCMMMap(); refreshMapSize(state.ccmmMap); }, 100);
  if (tab === 'coc') setTimeout(() => { initCMOCMap(); syncCMOCBaseObstacles(); refreshMapSize(state.cmocMap); }, 100);
}

function toggleMobileSidebar() {
  const el = state.activeTab === 'coc' ? document.getElementById('cmocSidebar') : document.getElementById('terrainSidebar');
  if (el) el.classList.toggle('open');
  refreshMapSize(state.terrainMap); refreshMapSize(state.cmocMap);
}

window.onload = function() {
  document.getElementById('tbDate').value = dStr();
  initTerrainMap(); renderCCMMCards(); renderCCMMMatrix(); rebuildVisibilityTable(); updateCOCBadges();

  bindClick('btnStartApp', () => { document.getElementById('landingScreen').classList.add('hidden'); refreshMapSize(state.terrainMap); });
  bindClick('btnGoLanding', () => document.getElementById('landingScreen').classList.remove('hidden'));
  bindClick('btnToggleSidebar', toggleMobileSidebar);
  bindClick('btnFloatSidebarTerrain', toggleMobileSidebar);
  bindClick('btnFloatSidebarCMOC', toggleMobileSidebar);
  document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  document.querySelectorAll('.acc-toggle').forEach(btn => btn.addEventListener('click', () => document.getElementById(btn.dataset.acc)?.classList.toggle('hidden')));

  bindClick('btnSaveProject', saveProjectJSON);
  bindClick('btnLoadProject', () => document.getElementById('inputLoadProject').click());
  document.getElementById('inputLoadProject').addEventListener('change', (e) => { if (e.target.files[0]) loadProjectJSON(e.target.files[0]); e.target.value = ''; });
  bindClick('btnExportPDF', exportExecutivePDF);
  bindClick('btnTopKMZ', () => {
    if (state.activeTab === 'coc') {
      const xml = kmlCM() + kmlDDAA() + kmlFire() + kmlKill() + kmlCover() + kmlPC();
      return xml.trim() ? downloadKMZ(`CMOC_General_${dStr()}.kmz`, xml, false) : showToast('Agrega elementos en CMOC primero.', 'warn');
    }
    const xml = kmlAO() + kmlRelief() + kmlVeg() + kmlRoads() + kmlHydro();
    return xml.trim() ? downloadKMZ(`Terreno_General_${dStr()}.kmz`, xml, Boolean(state.reliefDataUrl)) : showToast('Traza el AO primero.', 'warn');
  });

  bindClick('btnDrawAO', () => setTerrainDrawMode('ao'));
  bindClick('btnLoadSampleAO', loadSampleAO);
  bindClick('btnClearAO', clearAO);
  bindClick('btnCoordUTM', () => { document.getElementById('utmInputs').classList.remove('hidden'); document.getElementById('llInputs').classList.add('hidden'); });
  bindClick('btnCoordLL', () => { document.getElementById('llInputs').classList.remove('hidden'); document.getElementById('utmInputs').classList.add('hidden'); });
  bindClick('btnAddPointManual', () => {
    const z = Number(document.getElementById('inUtmZone').value) || 18, h = document.getElementById('inUtmHemi').value, e = Number(document.getElementById('inUtmE').value), n = Number(document.getElementById('inUtmN').value);
    if (!e || !n) return showToast('Ingresa Este y Norte válidos.', 'warn');
    const p = utmToLatLng(z, h, e, n); addAOVertex(p.lat, p.lng); state.terrainMap.setView([p.lat, p.lng], 13);
  });
  bindClick('btnAddPointLL', () => {
    const lat = Number(document.getElementById('inLat').value), lng = Number(document.getElementById('inLng').value);
    if (isNaN(lat) || isNaN(lng)) return showToast('Coordenadas inválidas.', 'warn');
    addAOVertex(lat, lng); state.terrainMap.setView([lat, lng], 13);
  });

  bindClick('btnAnalyzeDEM', analyzeDEM);
  document.querySelectorAll('.force-btn').forEach(btn => btn.addEventListener('click', () => {
    state.force = btn.dataset.force;
    document.querySelectorAll('.force-btn').forEach(b => {
      b.className = b.dataset.force === state.force
        ? 'force-btn py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 cursor-pointer transition'
        : 'force-btn py-1.5 rounded-lg text-xs font-semibold bg-obsidian-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer transition';
    });
    renderReliefOverlay();
  }));
  ['chkAdec', 'chkRestr', 'chkImped', 'selReliefStyle'].forEach(id => document.getElementById(id).addEventListener('change', renderReliefOverlay));
  document.getElementById('rngOpacity').addEventListener('input', (e) => { document.getElementById('lblOpacity').textContent = `${e.target.value}%`; if (state.reliefOverlay) state.reliefOverlay.setOpacity(e.target.value / 100); });
  bindClick('btnOpenMEModal', () => document.getElementById('modalME').classList.remove('hidden'));
  bindClick('btnCloseMEModal', () => document.getElementById('modalME').classList.add('hidden'));
  bindClick('btnClearRelief', clearRelief);
  bindClick('btnExportReliefKMZ', () => state.reliefDataUrl ? downloadKMZ(`Relieve_${dStr()}.kmz`, kmlRelief(), true) : showToast('Analiza el Relieve DEM primero.', 'warn'));

  bindClick('btnDrawVeg', () => setTerrainDrawMode('veg')); bindClick('btnFinishVeg', finishVegPoly); bindClick('btnClearVeg', clearVeg);
  bindClick('btnExportVegKMZ', () => state.vegPolys.length ? downloadKMZ(`Vegetacion_${dStr()}.kmz`, kmlVeg()) : showToast('Sin vegetación.', 'warn'));

  bindClick('btnLoadRoads', loadRoadsOSM); bindClick('btnDrawRoad', () => setTerrainDrawMode('road')); bindClick('btnFinishRoad', finishRoadManual);
  document.getElementById('chkShowRoads').addEventListener('change', renderRoadsLayers); bindClick('btnClearRoads', clearRoads);
  bindClick('btnExportRoadsKMZ', () => state.roadsData.length ? downloadKMZ(`Vias_${dStr()}.kmz`, kmlRoads()) : showToast('Sin vías.', 'warn'));

  bindClick('btnLoadHydro', loadHydroOSM); bindClick('btnDrawHydro', () => setTerrainDrawMode('hydro')); bindClick('btnFinishHydro', finishHydroManual);
  document.getElementById('chkShowHydro').addEventListener('change', renderHydroLayers); bindClick('btnClearHydro', clearHydro);
  bindClick('btnExportHydroKMZ', () => state.hydroData.length ? downloadKMZ(`Hidrografia_${dStr()}.kmz`, kmlHydro()) : showToast('Sin hidrografía.', 'warn'));

  bindClick('btnRefreshCCMM', fetchCCMMData);
  ['tbDate', 'tbICNM', 'tbFCNV', 'tbMoonPhase', 'tbDayRange', 'tbMoonRise', 'tbMoonSet', 'tbFogLabel', 'tbFogStart', 'tbFogEnd', 'tbFogActive'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => { rebuildVisibilityTable(); renderCCMMMatrix(); });
    document.getElementById(id).addEventListener('input', rebuildVisibilityTable);
  });
  bindClick('btnExportVisPNG', exportVisibilityPNG); bindClick('btnExportVisSVG', exportVisibilitySVG);

  bindClick('btnSyncCMOC', () => { syncCMOCBaseObstacles(); showToast('Terreno sincronizado en CMOC.', 'success'); });
  bindClick('btnClearAllCMOC', () => {
    state.cmItems = []; state.ddaaItems = []; state.peaks = []; state.fireItems = []; state.killZones = []; state.coverItems = []; state.pcItems = [];
    if (state.cmocGroups) Object.keys(state.cmocGroups).forEach(k => { if (k !== 'base') state.cmocGroups[k].clearLayers(); });
    renderCMAndDDAA(); renderFireAndKillZones(); renderCoverLayers(); renderPC(); showToast('CMOC limpiado.', 'info');
  });
  bindClick('btnExportCMOCGeneralKMZ', () => {
    const xml = kmlCM() + kmlDDAA() + kmlFire() + kmlKill() + kmlCover() + kmlPC();
    return xml.trim() ? downloadKMZ(`CMOC_General_${dStr()}.kmz`, xml, false) : showToast('Agrega elementos en CMOC primero.', 'warn');
  });
  bindClick('btnSideBlue', () => {
    state.cmocSide = 'blue';
    document.getElementById('btnSideBlue').className = 'side-btn py-1.5 rounded-lg text-xs font-semibold bg-blue-500/20 border border-blue-400/60 text-blue-200 cursor-pointer';
    document.getElementById('btnSideRed').className = 'side-btn py-1.5 rounded-lg text-xs font-semibold bg-obsidian-950 border border-slate-800 text-slate-400 cursor-pointer';
  });
  bindClick('btnSideRed', () => {
    state.cmocSide = 'red';
    document.getElementById('btnSideRed').className = 'side-btn py-1.5 rounded-lg text-xs font-semibold bg-rose-500/20 border border-rose-400/60 text-rose-200 cursor-pointer';
    document.getElementById('btnSideBlue').className = 'side-btn py-1.5 rounded-lg text-xs font-semibold bg-obsidian-950 border border-slate-800 text-slate-400 cursor-pointer';
  });

  bindClick('btnPlaceCM', () => setCMOCMode('cm_start')); bindClick('btnGroupDDAA', groupSelectedDDAA);
  bindClick('btnClearCM', () => { state.cmItems = []; state.ddaaItems = []; renderCMAndDDAA(); });
  bindClick('btnExportCMKMZ', () => (state.cmItems.length || state.ddaaItems.length) ? downloadKMZ(`CM_DDAA_${dStr()}.kmz`, kmlCM() + kmlDDAA()) : showToast('Sin CM/DDAA.', 'warn'));

  bindClick('btnDetectPeaks', detectPeaks); bindClick('btnPlaceFire', () => setCMOCMode('fire'));
  bindClick('btnClearFire', () => { state.fireItems = []; state.killZones = []; renderFireAndKillZones(); });
  bindClick('btnExportFireKMZ', () => state.fireItems.length ? downloadKMZ(`Tiro_ZM_${dStr()}.kmz`, kmlFire() + kmlKill()) : showToast('Sin Campos de Tiro.', 'warn'));

  bindClick('btnDetectCover', detectCoverAndShelter); bindClick('btnPlaceCoverManual', () => setCMOCMode('cover_manual'));
  bindClick('btnClearCover', () => { state.coverItems = []; renderCoverLayers(); });
  bindClick('btnExportCoverKMZ', () => state.coverItems.length ? downloadKMZ(`Cubiertas_Abrigos_${dStr()}.kmz`, kmlCover()) : showToast('Sin Cubiertas.', 'warn'));

  bindClick('btnSuggestPC', suggestPC); bindClick('btnPlacePC', () => setCMOCMode('pc'));
  bindClick('btnClearPC', () => { state.pcItems = []; renderPC(); });
  bindClick('btnExportPCKMZ', () => state.pcItems.length ? downloadKMZ(`Puntos_Criticos_${dStr()}.kmz`, kmlPC()) : showToast('Sin Puntos Críticos.', 'warn'));

  bindClick('btnCloseEditPC', () => document.getElementById('modalEditPC').classList.add('hidden'));
  bindClick('btnSaveEditPC', () => {
    const i = Number(document.getElementById('editPCId').value);
    if (state.pcItems[i]) { state.pcItems[i].name = document.getElementById('editPCName').value.trim() || state.pcItems[i].name; state.pcItems[i].reason = document.getElementById('editPCReason').value.trim(); renderPC(); }
    document.getElementById('modalEditPC').classList.add('hidden');
  });

  window.addEventListener('resize', () => { refreshMapSize(state.terrainMap); refreshMapSize(state.ccmmMap); refreshMapSize(state.cmocMap); });
};
