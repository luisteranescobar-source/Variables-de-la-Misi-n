
function setSidebarCollapsed(collapsed) {
  state.sidebarCollapsed = collapsed;
  ['terrainSidebar', 'cmocSidebar'].forEach(id => document.getElementById(id)?.classList.toggle('collapsed', collapsed));
  ['btnExpandTerrain', 'btnExpandCMOC'].forEach(id => document.getElementById(id)?.classList.toggle('hidden', !collapsed));
  setTimeout(() => {
    refreshMapSize(state.terrainMap);
    refreshMapSize(state.cmocMap);
  }, 240);
}

function applyTheme(theme) {
  state.theme = theme;
  const isLight = theme === 'light';
  document.body.classList.toggle('light-mode', isLight);
  const btn = document.getElementById('btnToggleTheme');
  if (btn) btn.textContent = isLight ? '☾' : '☀';
  try { localStorage.setItem('vm_theme', theme); } catch (_) {}
  if (state.profileData) {
    renderDynamicProfileDock(state.profileData.pathCoords, state.profileData.title, state.profileMapRef);
  }
}

function toggleTheme() {
  applyTheme(state.theme === 'light' ? 'dark' : 'light');
}

function initSavedTheme() {
  try {
    const saved = localStorage.getItem('vm_theme');
    if (saved === 'light' || saved === 'dark') applyTheme(saved);
  } catch (_) {}
}


function togglePresentationMode(forceState = null) {
  const active = forceState !== null ? forceState : !document.body.classList.contains('presentation-mode');
  document.body.classList.toggle('presentation-mode', active);
  const ov = document.getElementById('presentationOverlay');
  if (ov) ov.classList.toggle('hidden', !active);
  const sub = document.getElementById('presSubtitle');
  if (sub) {
    const names = { terreno: 'ESTUDIO DE TERRENO (9 FACTORES)', ccmm: 'CONDICIONES METEOROLÓGICAS (CCMM)', coc: 'CALCO MODIFICADO DE OBSTÁCULOS COMBINADOS (CMOC)' };
    sub.textContent = `MODO EXPOSICIÓN · ${names[state.activeTab] || 'CALCO TÁCTICO'} · ${dStr()}`;
  }
  setTimeout(() => {
    refreshMapSize(state.terrainMap);
    refreshMapSize(state.ccmmMap);
    refreshMapSize(state.cmocMap);
  }, 80);
}

// =========================================================================
// APP.JS — Navegación, Panel Móvil y Enlaces de Eventos (v5)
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

function updateCoordFormatUI() {
  const mode = document.getElementById('selCoordFormat').value;
  state.coordMode = mode;
  ['inputsDD', 'inputsGMS', 'inputsUTM', 'inputsMGRS'].forEach(id => document.getElementById(id).classList.add('hidden'));
  if (mode === 'dd') document.getElementById('inputsDD').classList.remove('hidden');
  if (mode === 'gms') document.getElementById('inputsGMS').classList.remove('hidden');
  if (mode === 'utm') document.getElementById('inputsUTM').classList.remove('hidden');
  if (mode === 'mgrs') document.getElementById('inputsMGRS').classList.remove('hidden');
  rebuildAO(false); if (typeof renderFireList === 'function') renderFireList(); if (typeof renderPeaksList === 'function') renderPeaksList();
}

function addPointBySelectedFormat() {
  const mode = state.coordMode;
  try {
    let pt;
    if (mode === 'dd') {
      const lat = Number(document.getElementById('inLat').value), lng = Number(document.getElementById('inLng').value);
      if (isNaN(lat) || isNaN(lng)) throw new Error('Lat/Lon inválidos');
      pt = { lat, lng };
    } else if (mode === 'gms') {
      const lat = gmsToDD(document.getElementById('inGmsLatD').value, document.getElementById('inGmsLatM').value, document.getElementById('inGmsLatS').value, document.getElementById('inGmsLatH').value);
      const lng = gmsToDD(document.getElementById('inGmsLngD').value, document.getElementById('inGmsLngM').value, document.getElementById('inGmsLngS').value, document.getElementById('inGmsLngH').value);
      pt = { lat, lng };
    } else if (mode === 'utm') {
      const z = Number(document.getElementById('inUtmZone').value) || 18, h = document.getElementById('inUtmHemi').value;
      const e = Number(document.getElementById('inUtmE').value), n = Number(document.getElementById('inUtmN').value);
      if (!e || !n) throw new Error('Este/Norte inválidos');
      pt = utmToLatLng(z, h, e, n);
    } else if (mode === 'mgrs') {
      pt = mgrsToLatLng(document.getElementById('inMGRS').value);
    }
    addAOVertex(pt.lat, pt.lng);
    state.terrainMap.setView([pt.lat, pt.lng], 13);
  } catch (err) {
    showToast(err.message, 'warn');
  }
}

window.onload = function() {
  document.getElementById('tbDate').value = dStr();
  initTerrainMap(); renderCCMMCards(); renderCCMMMatrix(); rebuildVisibilityTable(); updateCOCBadges();

  // Portada y Navegación
  bindClick('btnStartApp', () => { document.getElementById('landingScreen').classList.add('hidden'); refreshMapSize(state.terrainMap); });
  bindClick('btnGoLanding', () => document.getElementById('landingScreen').classList.remove('hidden'));
  bindClick('btnToggleSidebar', toggleMobileSidebar);
  bindClick('btnFloatSidebarTerrain', toggleMobileSidebar);
  bindClick('btnFloatSidebarCMOC', toggleMobileSidebar);
  document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  document.querySelectorAll('.acc-toggle').forEach(btn => btn.addEventListener('click', () => {
    const target = document.getElementById(btn.dataset.acc);
    if (!target) return;
    const wasHidden = target.classList.contains('hidden');
    const sidebar = btn.closest('.sidebar');
    if (sidebar) {
      sidebar.querySelectorAll('.acc-toggle').forEach(other => {
        const el = document.getElementById(other.dataset.acc);
        if (el && el !== target) el.classList.add('hidden');
      });
    }
    target.classList.toggle('hidden', !wasHidden);
  }));

  // Globales
  bindClick('btnSaveProject', saveProjectJSON);
  bindClick('btnLoadProject', () => document.getElementById('inputLoadProject').click());
  document.getElementById('inputLoadProject').addEventListener('change', (e) => { if (e.target.files[0]) loadProjectJSON(e.target.files[0]); e.target.value = ''; });
  bindClick('btnExportPDF', exportExecutivePDF);
  bindClick('btnPresentationMode', () => togglePresentationMode(true));
  bindClick('btnExitPresentation', () => togglePresentationMode(false));
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && document.body.classList.contains('presentation-mode')) togglePresentationMode(false); });
  bindClick('btnTopKMZ', () => {
    if (state.activeTab === 'coc') {
      const xml = kmlCM() + kmlDDAA() + kmlFire() + kmlKill() + kmlCover() + kmlPC();
      return xml.trim() ? downloadKMZ(`CMOC_General_${dStr()}.kmz`, xml, false, Boolean(state.shelterRaw)) : showToast('Agrega elementos en CMOC primero.', 'warn');
    }
    const xml = kmlAO() + kmlReliefSplit() + kmlVeg() + kmlSoil() + kmlHydro() + kmlObras() + kmlLoc() + kmlRoads() + kmlCcmmFx();
    return xml.trim() ? downloadKMZ(`Terreno_General_${dStr()}.kmz`, xml, Boolean(state.dem)) : showToast('Traza el AO primero.', 'warn');
  });

  // 1. AO
  bindClick('btnEraseTerrain', () => setTerrainDrawMode('erase'));
  bindClick('btnToggleCOC', toggleCombinedCOC);
  bindClick('btnExportCOCKMZ', exportCOCKMZ);
  bindClick('btnElevationProfile', startElevationProfile);
  bindClick('btnCloseProfile', () => document.getElementById('profileDock').classList.add('hidden'));
  bindClick('btnClearProfile', clearElevationProfile);
  document.getElementById('inProfileObsH')?.addEventListener('change', () => {
    if (state.profileData) renderDynamicProfileDock(state.profileData.pathCoords, state.profileData.title, state.profileMapRef);
  });
  bindClick('btnCollapseTerrain', () => setSidebarCollapsed(true));
  bindClick('btnExpandTerrain', () => setSidebarCollapsed(false));
  bindClick('btnCollapseCMOC', () => setSidebarCollapsed(true));
  bindClick('btnExpandCMOC', () => setSidebarCollapsed(false));
  bindClick('btnToggleTheme', toggleTheme);
  initSavedTheme();
  bindClick('btnDrawAO', () => setTerrainDrawMode('ao'));
  bindClick('btnDrawAOFreehand', () => setTerrainDrawMode('ao_freehand'));
  bindClick('btnLoadSampleAO', loadSampleAO);
  bindClick('btnClearAO', clearAO);
  document.getElementById('selCoordFormat').addEventListener('change', updateCoordFormatUI);
  bindClick('btnAddPointManual', addPointBySelectedFormat);

  // 2. Relieve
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
  bindClick('btnExportReliefKMZ', () => state.dem ? downloadKMZ(`Relieve_Separado_${dStr()}.kmz`, kmlReliefSplit(), true) : showToast('Analiza el Relieve DEM primero.', 'warn'));

  // 3. Vegetación
  bindClick('btnLoadVegOSM', loadVegOSM);
  bindClick('btnDetectVegSat', detectVegSatellite);
  bindClick('btnDrawVeg', () => setTerrainDrawMode('veg'));
  bindClick('btnFinishVeg', finishVegPoly);
  document.getElementById('chkShowVeg').addEventListener('change', renderVegLayers);
  bindClick('btnClearVeg', clearVeg);
  bindClick('btnExportVegKMZ', () => state.vegPolys.length ? downloadKMZ(`Vegetacion_${dStr()}.kmz`, kmlVeg()) : showToast('Sin vegetación.', 'warn'));

  // 4. Naturaleza del Suelo
  bindClick('btnLoadSoilAuto', detectSoilAuto);
  bindClick('btnDrawSoil', () => setTerrainDrawMode('soil'));
  bindClick('btnFinishSoil', finishSoilPoly);
  document.getElementById('chkShowSoil').addEventListener('change', renderSoilLayers);
  bindClick('btnClearSoil', clearSoil);
  bindClick('btnExportSoilKMZ', () => state.soilPolys.length ? downloadKMZ(`Naturaleza_Suelo_${dStr()}.kmz`, kmlSoil()) : showToast('Sin zonas de suelo.', 'warn'));

  // 5. Hidrografía
  bindClick('btnLoadHydro', loadHydroOSM);
  bindClick('btnDrawHydro', () => setTerrainDrawMode('hydro'));
  bindClick('btnFinishHydro', finishHydroManual);
  document.getElementById('chkShowHydro').addEventListener('change', renderHydroLayers);
  bindClick('btnClearHydro', clearHydro);
  bindClick('btnExportHydroKMZ', () => state.hydroData.length ? downloadKMZ(`Hidrografia_${dStr()}.kmz`, kmlHydro()) : showToast('Sin hidrografía.', 'warn'));

  // 6. Obras de Arte
  bindClick('btnLoadObras', loadObrasOSM);
  bindClick('btnDrawObra', () => setTerrainDrawMode('obra'));
  document.getElementById('chkShowObras').addEventListener('change', renderObrasLayers);
  bindClick('btnClearObras', clearObras);
  bindClick('btnExportObrasKMZ', () => state.obrasData.length ? downloadKMZ(`Obras_de_Arte_${dStr()}.kmz`, kmlObras()) : showToast('Sin obras de arte.', 'warn'));
  bindClick('btnCloseEditObra', () => document.getElementById('modalEditObra').classList.add('hidden'));
  bindClick('btnDeleteObra', () => {
    const i = Number(document.getElementById('editObraIdx').value);
    if (state.obrasData[i]) { state.obrasData.splice(i, 1); renderObrasLayers(); showToast('Obra de arte eliminada.', 'info'); }
    document.getElementById('modalEditObra').classList.add('hidden');
  });
  bindClick('btnSaveEditObra', () => {
    const i = Number(document.getElementById('editObraIdx').value);
    if (state.obrasData[i]) {
      state.obrasData[i].name = document.getElementById('editObraName').value.trim() || state.obrasData[i].name;
      state.obrasData[i].cap = document.getElementById('editObraCap').value.trim();
      state.obrasData[i].ancho = document.getElementById('editObraAncho').value.trim();
      state.obrasData[i].largo = document.getElementById('editObraLargo').value.trim();
      state.obrasData[i].material = document.getElementById('editObraMat').value.trim();
      renderObrasLayers();
    }
    document.getElementById('modalEditObra').classList.add('hidden');
  });

  // 7. Localidades
  bindClick('btnLoadLoc', loadLocOSM);
  bindClick('btnDrawLoc', () => setTerrainDrawMode('loc'));
  bindClick('btnFinishLoc', finishLocPoly);
  document.getElementById('chkShowLoc').addEventListener('change', renderLocLayers);
  bindClick('btnClearLoc', clearLoc);
  bindClick('btnExportLocKMZ', () => state.locPolys.length ? downloadKMZ(`Localidades_${dStr()}.kmz`, kmlLoc()) : showToast('Sin localidades.', 'warn'));

  // 8. Sistema de Transportes
  bindClick('btnLoadRoads', loadRoadsOSM);
  bindClick('btnDrawRoad', () => setTerrainDrawMode('road'));
  bindClick('btnFinishRoad', finishRoadManual);
  ['chkShowRoads', 'chkRoadAsf', 'chkRoadSemi', 'chkRoadTrocha', 'chkRoadCamino'].forEach(id =>
    document.getElementById(id).addEventListener('change', renderRoadsLayers)
  );
  document.getElementById('inSearchRoads')?.addEventListener('input', renderRoadsList);
  bindClick('btnClearRoads', clearRoads);
  bindClick('btnExportRoadsKMZ', () => state.roadsData.length ? downloadKMZ(`Sistema_Transportes_${dStr()}.kmz`, kmlRoads()) : showToast('Sin vías.', 'warn'));

  // 9. Efectos CCMM sobre el Terreno
  bindClick('btnCalcCcmmFx', calcCcmmEffectsOnTerrain);
  bindClick('btnDrawCcmmFx', () => setTerrainDrawMode('ccmm_fx'));
  bindClick('btnFinishCcmmFx', finishCcmmFxPoly);
  document.getElementById('chkShowCcmmFx').addEventListener('change', renderCcmmFxLayers);
  bindClick('btnClearCcmmFx', clearCcmmFx);
  bindClick('btnExportCcmmFxKMZ', () => state.ccmmFxPolys.length ? downloadKMZ(`Efectos_CCMM_Terreno_${dStr()}.kmz`, kmlCcmmFx()) : showToast('Sin zonas de efectos CCMM.', 'warn'));

  // Interfaz 2: CCMM
    bindClick('btnRefreshCCMM', fetchCCMMData);
  ['inCcmmCloud', 'inCcmmVis', 'inCcmmTemp', 'inCcmmTMin', 'inCcmmTMax', 'inCcmmHum', 'inCcmmPress', 'inCcmmRain', 'inCcmmRain7', 'inCcmmWind', 'inCcmmWindDir', 'inCcmmDischarge', 'inCcmmTrend'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', readCCMMFromInputs);
    el.addEventListener('change', readCCMMFromInputs);
  });
  ['tbDate', 'tbICNM', 'tbFCNV', 'tbMoonPhase', 'tbDayRange', 'tbMoonRise', 'tbMoonSet', 'tbFogLabel', 'tbFogStart', 'tbFogEnd', 'tbFogActive', 'tbShowWindows'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => { rebuildVisibilityTable(); renderCCMMMatrix(); });
    document.getElementById(id).addEventListener('input', rebuildVisibilityTable);
  });
  bindClick('btnExportVisPNG', exportVisibilityPNG); bindClick('btnExportVisSVG', exportVisibilitySVG);
  bindClick('btnCopyCcmmReport', copyCcmmDoctrinalReport);

  // Interfaz 3: COC / CMOC
  bindClick('btnEraseCMOC', () => setCMOCMode('erase'));
  bindClick('btnSyncCMOC', () => { syncCMOCBaseObstacles(); showToast('Terreno sincronizado en CMOC.', 'success'); });
  bindClick('btnClearAllCMOC', () => {
    state.cmItems = []; state.ddaaItems = []; state.peaks = []; state.ridgeLines = []; state.fireItems = []; state.killZones = []; state.coverItems = []; state.shelterOrigin = null; state.shelterRaw = null; state.pcItems = [];
    if (state.cmocGroups) Object.keys(state.cmocGroups).forEach(k => { if (k !== 'base') state.cmocGroups[k].clearLayers(); });
    renderCMAndDDAA(); renderFireAndKillZones(); renderCoverLayers(); renderPC(); showToast('CMOC limpiado.', 'info');
  });
  bindClick('btnExportCMOCGeneralKMZ', () => {
    const xml = kmlCM() + kmlDDAA() + kmlFire() + kmlKill() + kmlCover() + kmlPC();
    return xml.trim() ? downloadKMZ(`CMOC_General_${dStr()}.kmz`, xml, false, Boolean(state.shelterRaw)) : showToast('Agrega elementos en CMOC primero.', 'warn');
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
  bindClick('btnCompareDDAA', openCompareDDAAModal);
  bindClick('btnCloseCompareDDAA', () => document.getElementById('modalCompareDDAA').classList.add('hidden'));
  bindClick('btnClearCM', () => { state.cmItems = []; state.ddaaItems = []; renderCMAndDDAA(); });
  bindClick('btnExportCMKMZ', () => (state.cmItems.length || state.ddaaItems.length) ? downloadKMZ(`CM_DDAA_${dStr()}.kmz`, kmlCM() + kmlDDAA()) : showToast('Sin CM/DDAA.', 'warn'));

  bindClick('btnDetectPeaks', detectPeaks); bindClick('btnPlaceFire', () => setCMOCMode('fire'));
  bindClick('btnFireModeNormal', () => setFireViewMode('normal'));
  bindClick('btnFireModeRealistic', () => setFireViewMode('realistic'));
  bindClick('btnClearFire', () => { state.fireItems = []; state.killZones = []; renderFireAndKillZones(); });
  bindClick('btnExportFireKMZ', () => state.fireItems.length ? downloadKMZ(`Tiro_ZM_${dStr()}.kmz`, kmlFire() + kmlKill()) : showToast('Sin Campos de Tiro.', 'warn'));

  bindClick('btnPlaceShelterObs', () => setCMOCMode('shelter_obs'));
  bindClick('btnDetectCover', detectCoverAndShelter); bindClick('btnPlaceCoverManual', () => setCMOCMode('cover_manual'));
  bindClick('btnClearCover', clearCoverAndShelter);
  bindClick('btnExportCoverKMZ', () => (state.coverItems.length || state.shelterRaw) ? downloadKMZ(`Cubiertas_Abrigos_${dStr()}.kmz`, kmlCover(), false, Boolean(state.shelterRaw)) : showToast('Sin Cubiertas ni Abrigos.', 'warn'));

  bindClick('btnSuggestPC', suggestPC); bindClick('btnPlacePC', () => setCMOCMode('pc'));
  bindClick('btnClearPC', () => { state.pcItems = []; renderPC(); });
  bindClick('btnExportPCKMZ', () => state.pcItems.length ? downloadKMZ(`Puntos_Criticos_${dStr()}.kmz`, kmlPC()) : showToast('Sin Puntos Críticos.', 'warn'));

  bindClick('btnCloseEditPC', () => document.getElementById('modalEditPC').classList.add('hidden'));
  bindClick('btnDeletePCModal', () => {
    const i = Number(document.getElementById('editPCId').value);
    if (state.pcItems[i]) { state.pcItems.splice(i, 1); renderPC(); showToast('Punto Crítico eliminado.', 'info'); }
    document.getElementById('modalEditPC').classList.add('hidden');
  });
  bindClick('btnSaveEditPC', () => {
    const i = Number(document.getElementById('editPCId').value);
    if (state.pcItems[i]) { state.pcItems[i].name = document.getElementById('editPCName').value.trim() || state.pcItems[i].name; state.pcItems[i].reason = document.getElementById('editPCReason').value.trim(); renderPC(); }
    document.getElementById('modalEditPC').classList.add('hidden');
  });

  window.addEventListener('resize', () => { refreshMapSize(state.terrainMap); refreshMapSize(state.ccmmMap); refreshMapSize(state.cmocMap); });
};
