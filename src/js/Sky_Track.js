   /*************************************************************************
     * 1. CONSTANTS, STATE DEFINITIONS, SORTING & BATCH SELECTION
     *************************************************************************/
    const STATE_KEYS = ['Follow', 'Acquiring', 'Stow', 'Standby'];
    const STATE_COLORS = {
      Follow:    '#00870e',
      Acquiring: '#7f7f7f',
      Stow:      '#87007a',
      Standby:   '#ffbb00'
    };

    let appMode = 'single';
    let currentView = 'single'; // 'single' | 'compare' | 'gallery'
    let fileQueue = []; // { id, origIndex, file, rawText, name, status, parsedData, dataUrl, selectedForCompare, error }
    let activeItemId = null;

    let sortState = { column: 'index', dir: 'asc' };

    const fileInput = document.getElementById('fileInput');
    const dropzone = document.getElementById('dropzone');
    const skytrackCanvas = document.getElementById('skytrackCanvas');
    const compareCanvas = document.getElementById('compareCanvas');
    const emptyState = document.getElementById('emptyState');

    function normalizeStateName(raw) {
      if (!raw) return null;
      const s = String(raw).trim();
      if (!s || s.toLowerCase() === 'nan') return null;
      const low = s.toLowerCase();
      if (low.startsWith('acq')) return 'Acquiring';
      if (low === 'follow' || low === 'track' || low === 'autotrack') return 'Follow';
      if (low === 'stow' || low === 'stowed') return 'Stow';
      if (low === 'standby' || low === 'idle') return 'Standby';
      return s;
    }

    function setMode(mode) {
      appMode = mode;
      document.getElementById('tabSingle').classList.toggle('active', mode === 'single');
      document.getElementById('tabBatch').classList.toggle('active', mode === 'batch');
      if (mode === 'single') {
        fileInput.removeAttribute('multiple');
      } else {
        fileInput.setAttribute('multiple', 'multiple');
      }
    }

    function switchView(view) {
      currentView = view;
      document.getElementById('singleViewContainer').style.display = view === 'single' ? 'block' : 'none';
      document.getElementById('compareViewContainer').style.display = view === 'compare' ? 'block' : 'none';
      document.getElementById('galleryViewContainer').style.display = view === 'gallery' ? 'block' : 'none';

      document.getElementById('btnViewSingle').classList.toggle('active-view', view === 'single');
      document.getElementById('btnViewCompare').classList.toggle('active-view', view === 'compare');
      document.getElementById('btnViewGallery').classList.toggle('active-view', view === 'gallery');

      if (view === 'compare') {
        render3x3ComparisonMatrix();
        const sel = getSelectedCompareItems();
        const totDur = sel.reduce((acc, it) => acc + it.parsedData.totalDuration, 0);
        document.getElementById('activePlotTitle').textContent =
          `3×3 Comparative Sky Track Matrix (${sel.length} Selected Pass${sel.length === 1 ? '' : 'es'})`;
        document.getElementById('activePlotSubtitle').textContent =
          `Shared Legend & Combined Phase Allocation | Total Duration Across Selected Logs: ${totDur.toFixed(1)} s`;
      } else if (view === 'single' && activeItemId) {
        selectQueueItem(activeItemId, false);
      }

      updateStatisticalSummaryPanel();
    }

    function getSelectedCompareItems() {
      return getSortedDoneItems().filter(f => f.selectedForCompare).slice(0, 9);
    }

    function toggleCompareSelection(id, event) {
      if (event) event.stopPropagation();
      const item = fileQueue.find(f => f.id === id);
      if (!item) return;

      if (!item.selectedForCompare) {
        const currentCount = fileQueue.filter(f => f.selectedForCompare).length;
        if (currentCount >= 9) {
          alert('Up to 9 log files can be selected simultaneously for the 3×3 Comparative Matrix.');
          updateQueueUI();
          updateSummaryTable();
          return;
        }
        item.selectedForCompare = true;
      } else {
        item.selectedForCompare = false;
      }

      updateQueueUI();
      updateSummaryTable();
      if (currentView === 'compare') {
        render3x3ComparisonMatrix();
      }
      updateStatisticalSummaryPanel();
    }

    function batchSelectCompare(action) {
      const sortedDone = getSortedDoneItems();
      if (action === 'none') {
        fileQueue.forEach(item => { item.selectedForCompare = false; });
      } else if (action === 'top9') {
        fileQueue.forEach(item => { item.selectedForCompare = false; });
        sortedDone.slice(0, 9).forEach(item => { item.selectedForCompare = true; });
      } else if (action === 'invert') {
        const currentlyUnchecked = sortedDone.filter(item => !item.selectedForCompare);
        fileQueue.forEach(item => { item.selectedForCompare = false; });
        currentlyUnchecked.slice(0, 9).forEach(item => { item.selectedForCompare = true; });
      }
      updateQueueUI();
      updateSummaryTable();
      if (currentView === 'compare') render3x3ComparisonMatrix();
      updateStatisticalSummaryPanel();
    }

    function toggleHeaderSelectAll(chkEl) {
      if (chkEl.checked) {
        batchSelectCompare('top9');
      } else {
        batchSelectCompare('none');
      }
    }

    function setSortColumn(col) {
      if (sortState.column === col) {
        sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc';
      } else {
        sortState.column = col;
        sortState.dir = 'asc';
      }
      updateSummaryTable();
      if (currentView === 'compare') render3x3ComparisonMatrix();
    }

    function getSortedDoneItems() {
      const done = fileQueue.filter(f => f.status === 'done' && f.parsedData);
      const dirMult = sortState.dir === 'asc' ? 1 : -1;

      return done.slice().sort((a, b) => {
        const da = a.parsedData, db = b.parsedData;
        const totA = Math.max(1e-6, da.totalDuration);
        const totB = Math.max(1e-6, db.totalDuration);
        let va, vb;
        switch (sortState.column) {
          case 'index': va = a.origIndex; vb = b.origIndex; break;
          case 'fileName': return dirMult * da.fileName.localeCompare(db.fileName, undefined, { numeric: true });
          case 'date': va = da.rows[0]?.utcMs || 0; vb = db.rows[0]?.utcMs || 0; break;
          case 'targetName': return dirMult * da.targetName.localeCompare(db.targetName);
          case 'startUtc': va = da.rows[0]?.utcMs || 0; vb = db.rows[0]?.utcMs || 0; break;
          case 'duration': va = da.totalDuration; vb = db.totalDuration; break;
          case 'followPct': va = (da.stateDurations.Follow || 0) / totA; vb = (db.stateDurations.Follow || 0) / totB; break;
          case 'acquiringPct': va = (da.stateDurations.Acquiring || 0) / totA; vb = (db.stateDurations.Acquiring || 0) / totB; break;
          case 'stowPct': va = (da.stateDurations.Stow || 0) / totA; vb = (db.stateDurations.Stow || 0) / totB; break;
          case 'standbyPct': va = (da.stateDurations.Standby || 0) / totA; vb = (db.stateDurations.Standby || 0) / totB; break;
          case 'reliability': va = da.trackMetrics?.reliability ?? -1; vb = db.trackMetrics?.reliability ?? -1; break;
          case 'trackAcc': va = da.trackMetrics?.overallAcc ?? Infinity; vb = db.trackMetrics?.overallAcc ?? Infinity; break;
          default: va = a.origIndex; vb = b.origIndex;
        }
        if (va < vb) return -1 * dirMult;
        if (va > vb) return 1 * dirMult;
        return 0;
      });
    }

    /*************************************************************************
     * 2. FILE UPLOAD & QUEUE HANDLERS
     *************************************************************************/
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files?.length) handleFilesSelected(e.dataTransfer.files);
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files?.length) handleFilesSelected(e.target.files);
    });

    function handleFilesSelected(fileListObj) {
      const incoming = Array.from(fileListObj).filter(f => f.name.toLowerCase().endsWith('.csv') || f.type === 'text/csv');
      if (!incoming.length) return alert('Please select valid *.csv files.');

      if (appMode === 'single' && incoming.length === 1) {
        fileQueue = [];
      }
      const baseLen = fileQueue.length;
      incoming.forEach((f, idx) => {
        const curSelected = fileQueue.filter(x => x.selectedForCompare).length;
        fileQueue.push({
          id: 'item_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 6),
          origIndex: baseLen + idx + 1,
          file: f,
          name: f.name,
          status: 'queued',
          parsedData: null,
          dataUrl: null,
          selectedForCompare: curSelected < 9,
          error: null
        });
      });

      updateQueueUI();
      processQueue();
    }

    document.getElementById('btnClearQueue').addEventListener('click', () => {
      fileQueue = [];
      activeItemId = null;
      skytrackCanvas.style.display = 'none';
      emptyState.style.display = 'block';
      setProgress(0, 'Idle — Waiting for input', 0);
      updateQueueUI();
      updateSummaryTable();
      updateStatisticalSummaryPanel();
      updateBatchGallery();
      switchView('single');
    });

    document.getElementById('btnProcessAll').addEventListener('click', () => {
      fileQueue.forEach(item => { item.status = 'queued'; });
      processQueue();
    });

    function setProgress(percent, statusText, activeStage) {
      document.getElementById('progressBarFill').style.width = `${Math.min(100, Math.max(0, percent))}%`;
      document.getElementById('progressPercentText').textContent = `${Math.round(percent)}%`;
      document.getElementById('progressStatusText').textContent = statusText;
      ['stepParse', 'stepState', 'stepAstro', 'stepRender'].forEach((id, idx) => {
        const el = document.getElementById(id);
        el.classList.remove('active', 'done');
        if (activeStage > idx + 1) el.classList.add('done');
        else if (activeStage === idx + 1) el.classList.add('active');
      });
    }

    const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 12)));

    /*************************************************************************
     * 3. CSV PARSER (USING 'Channel0 SNR |(Signal-AGC_Zero)|' BY DEFAULT)
     *************************************************************************/
    function parseCSVLine(line) {
      const res = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQ = !inQ;
        else if (ch === ',' && !inQ) { res.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      res.push(cur.trim());
      return res;
    }

    function angularSeparationDeg(az1, el1, az2, el2) {
      const rad = Math.PI / 180.0;
      const e1 = el1 * rad, e2 = el2 * rad;
      const dAz = (az1 - az2) * rad;
      const cosVal = Math.sin(e1) * Math.sin(e2) + Math.cos(e1) * Math.cos(e2) * Math.cos(dAz);
      return Math.acos(Math.max(-1, Math.min(1, cosVal))) * (180.0 / Math.PI);
    }

    function circularMeanAzDeg(az1, az2) {
      const r1 = (az1 * Math.PI) / 180.0;
      const r2 = (az2 * Math.PI) / 180.0;
      const s = Math.sin(r1) + Math.sin(r2);
      const c = Math.cos(r1) + Math.cos(r2);
      return ((Math.atan2(s, c) * 180.0) / Math.PI + 360.0) % 360.0;
    }

    /*************************************************************************
     * 3b. CONTACT RELIABILITY, TRACKING ACCURACY & POINTING RESOLUTION
     *     - Interval [i, i+1] is attributed to row i (same convention as state durations)
     *     - Az/El errors use Ped Commanded vs Ped Current (PED_RavenPed), Az wrapped to ±180°
     *************************************************************************/
    const RELIABILITY_LAMBDA_PER_HR = 0.01;

    function fmt3(v, unit = '') {
      return (v === null || v === undefined || !isFinite(v)) ? 'N/A' : `${v.toFixed(3)}${unit}`;
    }

    function wrapDeg180(d) {
      return ((((d + 180) % 360) + 360) % 360) - 180;
    }

    function computeTrackingMetrics(rows) {
      const isActive = s => !!s && s !== 'Standby';
      let contactSec = 0;
      let azErrInt = 0, azSec = 0, elErrInt = 0, elSec = 0;
      let minAzInc = Infinity, minElInc = Infinity;
      let hasCmdAz = false, hasCmdEl = false;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const dt = r.dt || 0;
        const azOn = isActive(r.azState);
        const elOn = isActive(r.elState);
        const azOk = isFinite(r.cmdAz) && isFinite(r.pedCurAz);
        const elOk = isFinite(r.cmdEl) && isFinite(r.pedCurEl);
        if (isFinite(r.cmdAz)) hasCmdAz = true;
        if (isFinite(r.cmdEl)) hasCmdEl = true;

        if (azOn && elOn) contactSec += dt;
        if (azOn && azOk) { azErrInt += Math.abs(wrapDeg180(r.cmdAz - r.pedCurAz)) * dt; azSec += dt; }
        if (elOn && elOk) { elErrInt += Math.abs(r.cmdEl - r.pedCurEl) * dt; elSec += dt; }

        // Pointing resolution: smallest non-zero step between adjacent commanded samples (non-Standby)
        if (i > 0) {
          const p = rows[i - 1];
          if (azOn && isActive(p.azState) && isFinite(r.cmdAz) && isFinite(p.cmdAz)) {
            const inc = Math.abs(wrapDeg180(r.cmdAz - p.cmdAz));
            if (inc > 1e-12 && inc < minAzInc) minAzInc = inc;
          }
          if (elOn && isActive(p.elState) && isFinite(r.cmdEl) && isFinite(p.cmdEl)) {
            const inc = Math.abs(r.cmdEl - p.cmdEl);
            if (inc > 1e-12 && inc < minElInc) minElInc = inc;
          }
        }
      }

      const contactHours = contactSec / 3600.0;
      const azAcc = azSec > 0 ? azErrInt / azSec : null;
      const elAcc = elSec > 0 ? elErrInt / elSec : null;
      const overallAcc = (azAcc !== null && elAcc !== null) ? Math.hypot(azAcc, elAcc) : null;
      const incs = [minAzInc, minElInc].filter(isFinite);

      return {
        hasCommanded: hasCmdAz || hasCmdEl,
        contactSec,
        contactHours,
        // No non-Standby contact (all-Standby pass) → R undefined (N/A), excluded from cross-log stats
        reliability: contactSec > 0 ? Math.exp(-RELIABILITY_LAMBDA_PER_HR * contactHours) : null,
        azAcc, elAcc, overallAcc,
        azErrInt, azSec, elErrInt, elSec,
        minAzInc: isFinite(minAzInc) ? minAzInc : null,
        minElInc: isFinite(minElInc) ? minElInc : null,
        pointingRes: incs.length ? Math.max(...incs) : null
      };
    }

    // Aggregate stats across logs: mean, sample SD, min, max over per-log values + pooled (time-weighted) accuracy
    function aggregateTrackMetrics(items) {
      const tms = items.map(it => it.parsedData.trackMetrics).filter(Boolean);
      const stat = (vals) => {
        const v = vals.filter(x => x !== null && x !== undefined && isFinite(x));
        if (!v.length) return { n: 0, mean: null, sd: null, min: null, max: null };
        const mean = v.reduce((a, b) => a + b, 0) / v.length;
        const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1)) : null;
        return { n: v.length, mean, sd, min: Math.min(...v), max: Math.max(...v) };
      };
      const azErr = tms.reduce((a, t) => a + t.azErrInt, 0), azSec = tms.reduce((a, t) => a + t.azSec, 0);
      const elErr = tms.reduce((a, t) => a + t.elErrInt, 0), elSec = tms.reduce((a, t) => a + t.elSec, 0);
      const pooledAz = azSec > 0 ? azErr / azSec : null;
      const pooledEl = elSec > 0 ? elErr / elSec : null;
      const totalContactHrs = tms.reduce((a, t) => a + t.contactHours, 0);
      return {
        reliability: stat(tms.map(t => t.reliability)),
        contactHours: stat(tms.filter(t => t.contactSec > 0).map(t => t.contactHours)),
        allStandbyCount: tms.filter(t => !(t.contactSec > 0)).length,
        azAcc: stat(tms.map(t => t.azAcc)),
        elAcc: stat(tms.map(t => t.elAcc)),
        overallAcc: stat(tms.map(t => t.overallAcc)),
        pointingRes: stat(tms.map(t => t.pointingRes)),
        pooledAz, pooledEl,
        pooledOverall: (pooledAz !== null && pooledEl !== null) ? Math.hypot(pooledAz, pooledEl) : null,
        totalContactHrs,
        pooledReliability: Math.exp(-RELIABILITY_LAMBDA_PER_HR * totalContactHrs),
        logsWithCmd: tms.filter(t => t.hasCommanded).length
      };
    }

    function parseSCARLogText(csvText, fileName) {
      const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
      if (lines.length < 3) throw new Error('CSV needs at least 2 header rows + data.');

      const headerGroup = parseCSVLine(lines[0]);
      const headerParam = parseCSVLine(lines[1]);

      function findCol(groupPrefix, paramName) {
        for (let i = 0; i < headerParam.length; i++) {
          const g = (headerGroup[i] || '').split('.')[0].trim();
          const p = (headerParam[i] || '').trim();
          if ((!groupPrefix || g === groupPrefix) && p.toLowerCase() === paramName.toLowerCase()) return i;
        }
        return -1;
      }

      const colDate = findCol('PED_RavenPed', 'Date (UTC)');
      const colTime = findCol('PED_RavenPed', 'Time (UTC)');
      const colAzState = findCol('PED_RavenPed', 'Ped AZ State');
      const colElState = findCol('PED_RavenPed', 'Ped EL State');
      const colTrueAz = findCol('PED_RavenPed', 'Ped True Current Az');
      const colTrueEl = findCol('PED_RavenPed', 'Ped True Current El');
      const colPedAz = findCol('PED_RavenPed', 'Ped Current Az');
      const colPedEl = findCol('PED_RavenPed', 'Ped Current El');
      const colCmdAz = findCol('PED_RavenPed', 'Ped Commanded Az');
      const colCmdEl = findCol('PED_RavenPed', 'Ped Commanded El');

      // Primary Power Parameter: 'Channel0 SNR |(Signal-AGC_Zero)|'
      // Note: May not exist in all logs. If missing, do not plot signal strength and gracefully denote in subtext.
      let colSnr0 = findCol('RX_Quasonix', 'Channel0 SNR |(Signal-AGC_Zero)|');
      if (colSnr0 === -1) colSnr0 = findCol(null, 'Channel0 SNR |(Signal-AGC_Zero)|');

      const colLat = findCol('PLAT_Base', 'Latitude');
      const colLon = findCol('PLAT_Base', 'Longitude');
      const colAlt = findCol('PLAT_Base', 'Altitude (m)');
      const colHeading = findCol('PLAT_Base', 'Heading');
      const colSlavedUid = findCol('TGT_TargetList', 'Beam 1 Slaved Source');

      // Discover all target slots under TGT_TargetList
      const targetSlots = [];
      for (let i = 0; i < headerParam.length; i++) {
        const g = (headerGroup[i] || '').split('.')[0].trim();
        const p = (headerParam[i] || '').trim();
        if (g === 'TGT_TargetList' && p === 'TargetName') {
          const slot = { colName: i, colUid: -1, colType: -1, colPedAz: -1, colPedEl: -1, colTrueAz: -1, colTrueEl: -1 };
          for (let j = i + 1; j < Math.min(headerParam.length, i + 16); j++) {
            const gj = (headerGroup[j] || '').split('.')[0].trim();
            const pj = (headerParam[j] || '').trim();
            if (gj !== 'TGT_TargetList' || pj === 'TargetName') break;
            if (pj === 'UID') slot.colUid = j;
            else if (pj === 'Target Type') slot.colType = j;
            else if (pj === 'Ped Az') slot.colPedAz = j;
            else if (pj === 'Ped El') slot.colPedEl = j;
            else if (pj === 'True Az') slot.colTrueAz = j;
            else if (pj === 'True El') slot.colTrueEl = j;
          }
          targetSlots.push(slot);
        }
      }

      const usingTrueTrack = colTrueAz !== -1 && colTrueEl !== -1;
      const azCol = usingTrueTrack ? colTrueAz : colPedAz;
      const elCol = usingTrueTrack ? colTrueEl : colPedEl;
      if (colDate === -1 || colTime === -1 || azCol === -1 || elCol === -1) {
        throw new Error('Missing required Az/El/UTC columns.');
      }

      const rows = [];
      let targetNameFound = '';
      let targetUidFound = '';
      let latVal = 35.139221, lonVal = -106.59475, altVal = 1555.9, headingVal = 0.0;
      const satSamples = [];

      for (let r = 2; r < lines.length; r++) {
        const cols = parseCSVLine(lines[r]);
        if (cols.length <= Math.max(colDate, colTime, azCol, elCol)) continue;
        const dStr = cols[colDate], tStr = cols[colTime];
        const azVal = parseFloat(cols[azCol]), elVal = parseFloat(cols[elCol]);
        if (!dStr || !tStr || isNaN(azVal) || isNaN(elVal)) continue;

        const dParts = dStr.split(/[_\/-]/).map(Number);
        const tParts = tStr.split(':');
        if (dParts.length < 3 || tParts.length < 3) continue;
        const sFloat = parseFloat(tParts[2]);
        const sInt = Math.floor(sFloat);
        const msInt = Math.round((sFloat - sInt) * 1000);
        const utcMs = Date.UTC(dParts[0], dParts[1] - 1, dParts[2], Number(tParts[0]), Number(tParts[1]), sInt, msInt);

        const azSt = colAzState !== -1 ? normalizeStateName(cols[colAzState]) : 'Follow';
        const elSt = colElState !== -1 ? normalizeStateName(cols[colElState]) : 'Follow';
        const sigVal = (colSnr0 !== -1 && cols[colSnr0] !== undefined && cols[colSnr0] !== '' && !isNaN(parseFloat(cols[colSnr0])))
          ? parseFloat(cols[colSnr0])
          : null;

        if (colLat !== -1 && !isNaN(parseFloat(cols[colLat]))) latVal = parseFloat(cols[colLat]);
        if (colLon !== -1 && !isNaN(parseFloat(cols[colLon]))) lonVal = parseFloat(cols[colLon]);
        if (colAlt !== -1 && !isNaN(parseFloat(cols[colAlt]))) altVal = parseFloat(cols[colAlt]);
        if (colHeading !== -1 && !isNaN(parseFloat(cols[colHeading]))) headingVal = parseFloat(cols[colHeading]);

        const rowPedCurAz = colPedAz !== -1 ? parseFloat(cols[colPedAz]) : NaN;
        const rowPedCurEl = colPedEl !== -1 ? parseFloat(cols[colPedEl]) : NaN;

        const slavedUid = colSlavedUid !== -1 && cols[colSlavedUid] !== undefined ? cols[colSlavedUid].trim() : '';
        let matchedSlot = null;

        // Match target slot by TargetName as identifier (also supporting active Beam 1 Slaved Source UID)
        for (const slot of targetSlots) {
          const tName = cols[slot.colName] ? cols[slot.colName].trim() : '';
          if (!tName || tName.toLowerCase() === 'nan') continue;
          const tUid = slot.colUid !== -1 && cols[slot.colUid] ? cols[slot.colUid].trim() : '';
          if (targetNameFound && tName === targetNameFound) {
            matchedSlot = slot;
            break;
          }
          if (!targetNameFound && slavedUid && slavedUid !== '-1' && (tUid === slavedUid || tName === slavedUid)) {
            matchedSlot = slot;
            break;
          }
          if (!matchedSlot) matchedSlot = slot;
        }

        if (matchedSlot) {
          const tName = cols[matchedSlot.colName].trim();
          const tUid = matchedSlot.colUid !== -1 && cols[matchedSlot.colUid] ? cols[matchedSlot.colUid].trim() : '';
          if (!targetNameFound) targetNameFound = tName;
          if (!targetUidFound && tUid && tUid.toLowerCase() !== 'nan') targetUidFound = tUid;

          const tPedAz = matchedSlot.colPedAz !== -1 ? parseFloat(cols[matchedSlot.colPedAz]) : NaN;
          const tPedEl = matchedSlot.colPedEl !== -1 ? parseFloat(cols[matchedSlot.colPedEl]) : NaN;
          const tTrueAz = matchedSlot.colTrueAz !== -1 ? parseFloat(cols[matchedSlot.colTrueAz]) : NaN;
          const tTrueEl = matchedSlot.colTrueEl !== -1 ? parseFloat(cols[matchedSlot.colTrueEl]) : NaN;

          let plotSatAz = NaN, plotSatEl = NaN;
          if (usingTrueTrack) {
            if (!isNaN(tTrueAz) && !isNaN(tTrueEl)) {
              plotSatAz = ((tTrueAz % 360) + 360) % 360;
              plotSatEl = Math.max(0, Math.min(90, tTrueEl));
            } else if (!isNaN(tPedAz) && !isNaN(tPedEl)) {
              // Align TGT_TargetList Ped Az/El to Ped True Current Az/El frame
              const rotOffset = !isNaN(rowPedCurAz) ? (((azVal - rowPedCurAz) % 360) + 360) % 360 : headingVal;
              const elOffset = !isNaN(rowPedCurEl) ? (elVal - rowPedCurEl) : 0.0;
              plotSatAz = (((tPedAz + rotOffset) % 360) + 360) % 360;
              plotSatEl = Math.max(0, Math.min(90, tPedEl + elOffset));
            }
          } else {
            if (!isNaN(tPedAz) && !isNaN(tPedEl)) {
              plotSatAz = ((tPedAz % 360) + 360) % 360;
              plotSatEl = Math.max(0, Math.min(90, tPedEl));
            } else if (!isNaN(tTrueAz) && !isNaN(tTrueEl)) {
              plotSatAz = ((tTrueAz % 360) + 360) % 360;
              plotSatEl = Math.max(0, Math.min(90, tTrueEl));
            }
          }

          if (!isNaN(plotSatAz) && !isNaN(plotSatEl)) {
            satSamples.push({
              az: plotSatAz,
              el: plotSatEl,
              pedAz: !isNaN(tPedAz) ? tPedAz : plotSatAz,
              pedEl: !isNaN(tPedEl) ? tPedEl : plotSatEl,
              trueAz: !isNaN(tTrueAz) ? tTrueAz : plotSatAz,
              trueEl: !isNaN(tTrueEl) ? tTrueEl : plotSatEl
            });
          }
        }

        rows.push({
          utcMs, dateStr: dStr, timeStr: tStr,
          az: ((azVal % 360) + 360) % 360,
          el: Math.max(0, Math.min(90, elVal)),
          azState: azSt, elState: elSt,
          sig: sigVal,
          pedCurAz: rowPedCurAz,
          pedCurEl: rowPedCurEl,
          cmdAz: colCmdAz !== -1 ? parseFloat(cols[colCmdAz]) : NaN,
          cmdEl: colCmdEl !== -1 ? parseFloat(cols[colCmdEl]) : NaN
        });
      }

      if (rows.length < 2) throw new Error('Insufficient valid telemetry rows.');
      rows.sort((a, b) => a.utcMs - b.utcMs);

      let lastValid = null;
      let mismatchCount = 0;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].azState && rows[i].azState === rows[i].elState) {
          rows[i].state = rows[i].azState;
          lastValid = rows[i].state;
        } else {
          rows[i].state = lastValid;
          mismatchCount++;
        }
      }
      const firstValid = rows.find(r => r.state != null)?.state || 'Standby';
      for (let i = 0; i < rows.length; i++) {
        if (!rows[i].state) rows[i].state = firstValid;
      }

      const t0 = rows[0].utcMs;
      const stateDurations = { Follow: 0, Acquiring: 0, Stow: 0, Standby: 0 };
      const stateSampleCounts = { Follow: 0, Acquiring: 0, Stow: 0, Standby: 0 };
      const stateSigSums = { Follow: 0, Acquiring: 0, Stow: 0, Standby: 0 };
      const stateSigCounts = { Follow: 0, Acquiring: 0, Stow: 0, Standby: 0 };

      let maxSig = -Infinity, minSig = Infinity, sumSig = 0, cntSig = 0;
      let maxSlewRateDegSec = 0;
      let totalAngularPathDeg = 0;

      for (let i = 0; i < rows.length; i++) {
        rows[i].tSec = (rows[i].utcMs - t0) / 1000.0;
        const st = rows[i].state;
        if (rows[i].sig !== null) {
          if (rows[i].sig > maxSig) maxSig = rows[i].sig;
          if (rows[i].sig < minSig) minSig = rows[i].sig;
          sumSig += rows[i].sig;
          cntSig++;
          if (stateSigSums[st] !== undefined) {
            stateSigSums[st] += rows[i].sig;
            stateSigCounts[st] += 1;
          }
        }

        if (i < rows.length - 1) {
          const dt = Math.max(0, (rows[i + 1].utcMs - rows[i].utcMs) / 1000.0);
          rows[i].dt = dt;
          stateDurations[st] = (stateDurations[st] || 0) + dt;
          stateSampleCounts[st] = (stateSampleCounts[st] || 0) + 1;

          if (dt > 0) {
            const dAng = angularSeparationDeg(rows[i].az, rows[i].el, rows[i + 1].az, rows[i + 1].el);
            totalAngularPathDeg += dAng;
            const rate = dAng / dt;
            if (rate > maxSlewRateDegSec) maxSlewRateDegSec = rate;
          }
        } else {
          rows[i].dt = 0;
        }
      }

      const trackMetrics = computeTrackingMetrics(rows);

      const stateAvgSig = {};
      STATE_KEYS.forEach(k => {
        stateAvgSig[k] = stateSigCounts[k] > 0 ? (stateSigSums[k] / stateSigCounts[k]) : null;
      });

      const hasSignalStrength = colSnr0 !== -1 && cntSig > 0;
      const totalDuration = (rows[rows.length - 1].utcMs - rows[0].utcMs) / 1000.0;
      const totalIntervals = Math.max(1, rows.length - 1);

      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const startDt = new Date(rows[0].utcMs);
      const formattedDate = `${String(startDt.getUTCDate()).padStart(2, '0')} ${months[startDt.getUTCMonth()]} ${startDt.getUTCFullYear()}`;
      const startTimeShort = rows[0].timeStr.split('.')[0] + ' Z';
      const stopTimeShort = rows[rows.length - 1].timeStr.split('.')[0] + ' Z';

      const jdStart = (rows[0].utcMs / 86400000.0) + 2440587.5;
      const jdEnd = (rows[rows.length - 1].utcMs / 86400000.0) + 2440587.5;
      const sunStart = computeSunAzEl(jdStart, latVal, lonVal);
      const sunEnd = computeSunAzEl(jdEnd, latVal, lonVal);
      const moonStart = computeMoonAzEl(jdStart, latVal, lonVal, altVal);
      const moonEnd = computeMoonAzEl(jdEnd, latVal, lonVal, altVal);

      const sunMid = { az: circularMeanAzDeg(sunStart.az, sunEnd.az), el: (sunStart.el + sunEnd.el) / 2 };
      const moonMid = { az: circularMeanAzDeg(moonStart.az, moonEnd.az), el: (moonStart.el + moonEnd.el) / 2 };
      let minSunSepDeg = Infinity, minMoonSepDeg = Infinity;
      for (let i = 0; i < rows.length; i++) {
        const dSun = Math.min(
          angularSeparationDeg(rows[i].az, rows[i].el, sunStart.az, sunStart.el),
          angularSeparationDeg(rows[i].az, rows[i].el, sunEnd.az, sunEnd.el),
          angularSeparationDeg(rows[i].az, rows[i].el, sunMid.az, sunMid.el)
        );
        const dMoon = Math.min(
          angularSeparationDeg(rows[i].az, rows[i].el, moonStart.az, moonStart.el),
          angularSeparationDeg(rows[i].az, rows[i].el, moonEnd.az, moonEnd.el),
          angularSeparationDeg(rows[i].az, rows[i].el, moonMid.az, moonMid.el)
        );
        if (dSun < minSunSepDeg) minSunSepDeg = dSun;
        if (dMoon < minMoonSepDeg) minMoonSepDeg = dMoon;
      }

      // Compute average satellite position across the pass (circular mean for Az, arithmetic mean for El)
      let satellitePos = null;
      if (satSamples.length > 0) {
        let sinSum = 0, cosSum = 0, elSum = 0, pedAzSin = 0, pedAzCos = 0, pedElSum = 0;
        for (const s of satSamples) {
          const rad = (s.az * Math.PI) / 180.0;
          sinSum += Math.sin(rad);
          cosSum += Math.cos(rad);
          elSum += s.el;
          const pRad = (s.pedAz * Math.PI) / 180.0;
          pedAzSin += Math.sin(pRad);
          pedAzCos += Math.cos(pRad);
          pedElSum += s.pedEl;
        }
        satellitePos = {
          az: ((Math.atan2(sinSum, cosSum) * 180.0) / Math.PI + 360.0) % 360.0,
          el: elSum / satSamples.length,
          pedAz: ((Math.atan2(pedAzSin, pedAzCos) * 180.0) / Math.PI + 360.0) % 360.0,
          pedEl: pedElSum / satSamples.length,
          uid: targetUidFound || targetNameFound || null,
          targetName: targetNameFound || 'AUTOTRACK'
        };
      }

      // Compute Acquiring phase block info (start/stop UTC time & mean Az/El of Acquire point)
      let acquiringInfo = null;
      const acqRows = rows.filter(r => r.state === 'Acquiring');
      if (acqRows.length > 0) {
        let acqSin = 0, acqCos = 0, acqElSum = 0;
        for (const r of acqRows) {
          const rad = (r.az * Math.PI) / 180.0;
          acqSin += Math.sin(rad);
          acqCos += Math.cos(rad);
          acqElSum += r.el;
        }
        const acqStartShort = acqRows[0].timeStr.split('.')[0];
        const acqStopShort = acqRows[acqRows.length - 1].timeStr.split('.')[0];
        acquiringInfo = {
          startTimeShort: acqStartShort + ' Z',
          stopTimeShort: acqStopShort + ' Z',
          timeRangeText: `${acqStartShort}–${acqStopShort} Z`,
          az: ((Math.atan2(acqSin, acqCos) * 180.0) / Math.PI + 360.0) % 360.0,
          el: acqElSum / acqRows.length,
          sampleCount: acqRows.length
        };
      }

      return {
        fileName,
        targetName: targetNameFound || 'AUTOTRACK',
        targetUid: targetUidFound || targetNameFound || null,
        satellitePos,
        acquiringInfo,
        formattedDate, startTimeShort, stopTimeShort,
        totalDuration,
        totalIntervals,
        stateDurations,
        stateSampleCounts,
        stateAvgSig,
        stateSigSums,
        stateSigCounts,
        hasSignalStrength,
        mismatchCount,
        maxSig: hasSignalStrength ? maxSig : null,
        minSig: hasSignalStrength ? minSig : null,
        meanSig: hasSignalStrength ? (sumSig / cntSig) : null,
        sumSig,
        cntSig,
        maxSlewRateDegSec,
        totalAngularPathDeg,
        minSunSepDeg,
        minMoonSepDeg,
        trackMetrics,
        lat: latVal, lon: lonVal, alt: altVal, rows,
        sunStart, sunEnd, moonStart, moonEnd
      };
    }

    /*************************************************************************
     * 4. STATISTICAL CONFIDENCE INTERVALS & PHASE SIGNAL STRENGTH PANEL
     *************************************************************************/
    function computeWilson95CI(k, n) {
      if (n <= 0) return { p: 0, se: 0, low: 0, high: 0 };
      const z = 1.959964;
      const z2 = z * z;
      const p = k / n;
      const se = Math.sqrt((p * (1 - p)) / n);
      const denom = 1 + z2 / n;
      const center = (p + z2 / (2 * n)) / denom;
      const halfWidth = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
      return {
        p,
        se,
        low: Math.max(0, center - halfWidth),
        high: Math.min(1, center + halfWidth)
      };
    }

    function updateStatisticalSummaryPanel() {
      const doneItems = fileQueue.filter(f => f.status === 'done' && f.parsedData);
      const scopeBadge = document.getElementById('statsScopeBadge');
      const propBody = document.getElementById('stateProportionsTableBody');
      const hlBody = document.getElementById('highLevelStatsBody');

      if (!doneItems.length) {
        scopeBadge.textContent = 'Scope: Waiting for data';
        return;
      }

      let scopeItems = [];
      if (currentView === 'compare') {
        scopeItems = getSelectedCompareItems();
        scopeBadge.textContent = `Scope: 3×3 Comparative Matrix (${scopeItems.length} Selected Logs)`;
      } else if (currentView === 'gallery' || doneItems.length > 1) {
        scopeItems = doneItems;
        scopeBadge.textContent = `Scope: All Processed Batch Logs (${scopeItems.length} Logs)`;
      } else {
        const active = doneItems.find(f => f.id === activeItemId) || doneItems[0];
        scopeItems = [active];
        scopeBadge.textContent = `Scope: Active Pass (${active.parsedData.fileName})`;
      }

      if (!scopeItems.length) scopeItems = doneItems;

      const totalTime = scopeItems.reduce((acc, it) => acc + it.parsedData.totalDuration, 0);
      const totalN = scopeItems.reduce((acc, it) => acc + it.parsedData.totalIntervals, 0);

      // Compute pooled per-phase Average Signal Strength (dB)
      const phaseAvgMap = {};
      STATE_KEYS.forEach(stKey => {
        const sumS = scopeItems.reduce((acc, it) => acc + (it.parsedData.stateSigSums[stKey] || 0), 0);
        const cntS = scopeItems.reduce((acc, it) => acc + (it.parsedData.stateSigCounts[stKey] || 0), 0);
        phaseAvgMap[stKey] = cntS > 0 ? (sumS / cntS) : null;
      });

      propBody.innerHTML = STATE_KEYS.map(stKey => {
        const stColor = STATE_COLORS[stKey];
        const obsTime = scopeItems.reduce((acc, it) => acc + (it.parsedData.stateDurations[stKey] || 0), 0);
        const obsK = scopeItems.reduce((acc, it) => acc + (it.parsedData.stateSampleCounts[stKey] || 0), 0);

        const pTime = totalTime > 0 ? obsTime / totalTime : 0;
        const kEff = pTime * totalN;
        const ci = computeWilson95CI(kEff, totalN);

        const avgSigVal = phaseAvgMap[stKey];
        const avgSigStr = avgSigVal !== null
          ? `<span style="font-family:monospace; font-weight:700; color:#0f172a;">${avgSigVal.toFixed(2)} dB</span>`
          : `<span style="color:var(--text-muted);">N/A (No Obs)</span>`;

        return `<tr>
          <td style="font-weight:600;">
            <span class="state-dot" style="background:${stColor};"></span>${stKey}
          </td>
          <td>${obsTime.toFixed(1)} s</td>
          <td>${obsK} / ${totalN}</td>
          <td><strong>${(pTime * 100).toFixed(2)}%</strong> <span style="color:var(--text-muted);font-size:10px;">(&plusmn;${(ci.se * 100).toFixed(1)}%)</span></td>
          <td style="font-family:monospace; font-weight:600; color:#0f172a;">
            [${(ci.low * 100).toFixed(2)}%, ${(ci.high * 100).toFixed(2)}%]
          </td>
          <td>${avgSigStr}</td>
        </tr>`;
      }).join('');

      const totSigSum = scopeItems.reduce((acc, it) => acc + (it.parsedData.sumSig || 0), 0);
      const totSigCnt = scopeItems.reduce((acc, it) => acc + (it.parsedData.cntSig || 0), 0);
      const overallMeanSig = totSigCnt > 0 ? (totSigSum / totSigCnt) : null;

      const peakSlew = Math.max(...scopeItems.map(it => it.parsedData.maxSlewRateDegSec || 0));
      const totalPath = scopeItems.reduce((acc, it) => acc + (it.parsedData.totalAngularPathDeg || 0), 0);
      const minSun = Math.min(...scopeItems.map(it => it.parsedData.minSunSepDeg ?? 180));
      const minMoon = Math.min(...scopeItems.map(it => it.parsedData.minMoonSepDeg ?? 180));
      const totalMismatches = scopeItems.reduce((acc, it) => acc + (it.parsedData.mismatchCount || 0), 0);
      const logsWithSig = scopeItems.filter(it => it.parsedData.hasSignalStrength).length;

      document.getElementById('kpiAvgFollowSig').textContent = phaseAvgMap.Follow !== null ? `${phaseAvgMap.Follow.toFixed(2)} dB` : 'N/A';
      document.getElementById('kpiAvgFollowSub').textContent = `Stow Avg: ${phaseAvgMap.Stow !== null ? phaseAvgMap.Stow.toFixed(2) + ' dB' : 'N/A'}`;

      document.getElementById('kpiAvgAcqSig').textContent = phaseAvgMap.Acquiring !== null ? `${phaseAvgMap.Acquiring.toFixed(2)} dB` : 'N/A';
      document.getElementById('kpiAvgAllSub').textContent = `Overall Pass Avg: ${overallMeanSig !== null ? overallMeanSig.toFixed(2) + ' dB' : 'N/A'}`;

      document.getElementById('kpiMaxSlew').textContent = `${peakSlew.toFixed(1)} °/s`;
      document.getElementById('kpiPathLenSub').textContent = `Total Angular Path: ${totalPath.toFixed(1)}°`;

      document.getElementById('kpiMinAstroSep').textContent = `${Math.min(minSun, minMoon).toFixed(1)}°`;
      document.getElementById('kpiAstroSub').textContent = `Sun: ${minSun.toFixed(1)}° | Moon: ${minMoon.toFixed(1)}°`;

      // Contact Reliability, Tracking Accuracy & Pointing Resolution aggregates (all rounded to 3 dp)
      const tmAgg = aggregateTrackMetrics(scopeItems);
      const multi = scopeItems.length > 1;
      const sdTxt = s => (s.sd !== null ? ` &plusmn; ${fmt3(s.sd)}` : '');
      const rangeTxt = (s, unit = '') => s.n > 1 ? ` <span style="color:var(--text-muted);">[${fmt3(s.min, unit)}, ${fmt3(s.max, unit)}]</span>` : '';

      document.getElementById('kpiReliability').textContent = fmt3(tmAgg.reliability.mean);
      document.getElementById('kpiReliabilitySub').textContent = multi
        ? `Min: ${fmt3(tmAgg.reliability.min)} | Mean contact: ${fmt3(tmAgg.contactHours.mean, ' h')}`
        : `Contact (non-Standby): ${fmt3(tmAgg.totalContactHrs, ' h')}`;
      document.getElementById('kpiTrackAcc').textContent = fmt3(tmAgg.pooledOverall, '°');
      document.getElementById('kpiTrackAccSub').textContent = `Az: ${fmt3(tmAgg.pooledAz, '°')} | El: ${fmt3(tmAgg.pooledEl, '°')}`;

      const trackRows = [
        [
          'Est. Pass Contact Reliability (R)',
          multi
            ? `Mean: <strong>${fmt3(tmAgg.reliability.mean)}</strong>${sdTxt(tmAgg.reliability)}${rangeTxt(tmAgg.reliability)}`
            : `<strong>${fmt3(tmAgg.reliability.mean)}</strong> (t = ${fmt3(tmAgg.totalContactHrs, ' h')})`,
          'R = e^(−0.01·t), t = non-Standby hrs; rough lower bound (no failures observed in pass)' +
            (tmAgg.allStandbyCount > 0 ? ` • ${tmAgg.allStandbyCount} all-Standby pass${tmAgg.allStandbyCount === 1 ? '' : 'es'} reported N/A & excluded` : '')
        ],
        [
          'Az / El Tracking Accuracy',
          `Az: <strong>${fmt3(tmAgg.pooledAz, '°')}</strong> | El: <strong>${fmt3(tmAgg.pooledEl, '°')}</strong>` +
            (multi ? `<br/><span style="color:var(--text-muted);font-size:10px;">Per-log mean Az ${fmt3(tmAgg.azAcc.mean, '°')}${sdTxt(tmAgg.azAcc)} | El ${fmt3(tmAgg.elAcc.mean, '°')}${sdTxt(tmAgg.elAcc)}</span>` : ''),
          'Time-weighted mean |Ped Commanded − Ped Current| (excl. Standby)'
        ],
        [
          'Overall Tracking Accuracy',
          `<strong>${fmt3(tmAgg.pooledOverall, '°')}</strong>` +
            (multi ? ` <span style="color:var(--text-muted);font-size:10px;">(per-log ${fmt3(tmAgg.overallAcc.mean, '°')}${sdTxt(tmAgg.overallAcc)})</span>${rangeTxt(tmAgg.overallAcc, '°')}` : ''),
          'RSS composite √(Az² + El²)'
        ],
        [
          'Pointing Resolution',
          multi
            ? `Mean: <strong>${fmt3(tmAgg.pointingRes.mean, '°')}</strong>${rangeTxt(tmAgg.pointingRes, '°')}`
            : `<strong>${fmt3(tmAgg.pointingRes.mean, '°')}</strong>`,
          'max(min ΔCmd Az, min ΔCmd El), non-zero adjacent steps' +
            (tmAgg.logsWithCmd < scopeItems.length ? ` • ${scopeItems.length - tmAgg.logsWithCmd} log(s) lack Commanded Az/El` : '')
        ]
      ];

      const activeTrackSec = scopeItems.reduce((acc, it) => acc + (it.parsedData.stateDurations.Follow || 0) + (it.parsedData.stateDurations.Acquiring || 0), 0);
      const lockEfficiency = totalTime > 0 ? (activeTrackSec / totalTime) * 100 : 0;

      hlBody.innerHTML = [
        [
          'Phase Avg Signal Strength (Follow / Acquiring)',
          `Follow: <strong>${phaseAvgMap.Follow !== null ? phaseAvgMap.Follow.toFixed(2) + ' dB' : 'N/A'}</strong> | Acq: <strong>${phaseAvgMap.Acquiring !== null ? phaseAvgMap.Acquiring.toFixed(2) + ' dB' : 'N/A'}</strong>`,
          'Mean Channel0 SNR |(Signal-AGC_Zero)| (0 dB ideal)'
        ],
        [
          'Phase Avg Signal Strength (Stow / Standby)',
          `Stow: <strong>${phaseAvgMap.Stow !== null ? phaseAvgMap.Stow.toFixed(2) + ' dB' : 'N/A'}</strong> | Stby: <strong>${phaseAvgMap.Standby !== null ? phaseAvgMap.Standby.toFixed(2) + ' dB' : 'N/A'}</strong>`,
          'Non-tracking pedestal states'
        ],
        [
          'Signal Strength Telemetry Availability',
          `${logsWithSig} of ${scopeItems.length} log${scopeItems.length === 1 ? '' : 's'} contain SNR column`,
          logsWithSig === scopeItems.length ? 'Full signal ribbon rendered' : 'Missing logs omit ribbon gracefully'
        ],
        [
          'Active Track & Acquisition Duty Cycle',
          `${lockEfficiency.toFixed(2)}% (${activeTrackSec.toFixed(1)}s / ${totalTime.toFixed(1)}s) • ${totalMismatches} mismatch${totalMismatches === 1 ? '' : 'es'}`,
          'Closed-loop tracking proportion'
        ],
        [
          'Solar / Lunar Keep-Out Margin (8.0° Threshold)',
          `Sun: ${minSun.toFixed(1)}° (${minSun >= 8 ? 'CLEAR' : 'INTRUSION'}) | Moon: ${minMoon.toFixed(1)}° (${minMoon >= 8 ? 'CLEAR' : 'INTRUSION'})`,
          'Closest topocentric approach'
        ],
        ...trackRows
      ].map(row => `<tr>
        <td style="font-weight:600;">${row[0]}</td>
        <td>${row[1]}</td>
        <td style="color:var(--text-muted);">${row[2]}</td>
      </tr>`).join('');
    }

    /*************************************************************************
     * 5. EPHEMERIS, SPLINE & ZERO-GREEN SYMMETRIC COLOR SCALE
     *************************************************************************/
    function computeSunAzEl(jd, latDeg, lonDeg) {
      const rad = Math.PI / 180.0, deg = 180.0 / Math.PI;
      const n = jd - 2451545.0;
      const L = ((280.460 + 0.9856474 * n) % 360 + 360) % 360;
      const g = (((357.528 + 0.9856003 * n) % 360 + 360) % 360) * rad;
      const lam = (((L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360 + 360) % 360) * rad;
      const eps = (23.439 - 0.0000004 * n) * rad;
      const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
      const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
      const gmst = ((18.697374558 + 24.06570982441908 * n) % 24 + 24) % 24;
      const lmst = (((gmst * 15.0 + lonDeg) % 360 + 360) % 360) * rad;
      const ha = lmst - ra, lat = latDeg * rad;
      const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
      const el = Math.asin(Math.max(-1, Math.min(1, sinEl))) * deg;
      const y = -Math.sin(ha) * Math.cos(dec);
      const x = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha);
      return { az: ((Math.atan2(y, x) * deg) + 360.0) % 360.0, el };
    }

    function computeMoonAzEl(jd, latDeg, lonDeg, altM = 0) {
      const rad = Math.PI / 180.0, deg = 180.0 / Math.PI;
      const T = (jd - 2451545.0) / 36525.0;
      const Lp = (((218.3164477 + 481267.88123421 * T) % 360 + 360) % 360) * rad;
      const D  = (((297.8501921 + 445267.1114034 * T) % 360 + 360) % 360) * rad;
      const M  = (((357.5291092 + 35999.0502909 * T) % 360 + 360) % 360) * rad;
      const Mp = (((134.9633964 + 477198.8675055 * T) % 360 + 360) % 360) * rad;
      const F  = (((93.2720950 + 483202.0175233 * T) % 360 + 360) % 360) * rad;

      const lon = (Lp * deg) + 6.288774 * Math.sin(Mp) + 1.274027 * Math.sin(2 * D - Mp) + 0.658314 * Math.sin(2 * D) + 0.213618 * Math.sin(2 * Mp) - 0.185116 * Math.sin(M) - 0.114332 * Math.sin(2 * F);
      const latM = 5.128122 * Math.sin(F) + 0.280602 * Math.sin(Mp + F) + 0.277693 * Math.sin(Mp - F) + 0.173237 * Math.sin(2 * D - F);
      const distKm = 385000.56 - 20905.355 * Math.cos(Mp) - 3699.111 * Math.cos(2 * D - Mp) - 2955.968 * Math.cos(2 * D) - 569.925 * Math.cos(2 * Mp);

      const lam = (((lon % 360) + 360) % 360) * rad, bet = latM * rad, eps = (23.439291 - 0.0130042 * T) * rad;
      const xEc = Math.cos(bet) * Math.cos(lam);
      const yEc = Math.cos(eps) * Math.cos(bet) * Math.sin(lam) - Math.sin(eps) * Math.sin(bet);
      const zEc = Math.sin(eps) * Math.cos(bet) * Math.sin(lam) + Math.cos(eps) * Math.sin(bet);
      const ra = Math.atan2(yEc, xEc), dec = Math.asin(Math.max(-1, Math.min(1, zEc)));

      const n = jd - 2451545.0;
      const gmst = ((18.697374558 + 24.06570982441908 * n) % 24 + 24) % 24;
      const lmst = (((gmst * 15.0 + lonDeg) % 360 + 360) % 360) * rad;
      const ha = lmst - ra, lat = latDeg * rad;

      const sinPi = 6378.14 / distKm;
      const u = Math.atan(0.99664719 * Math.tan(lat));
      const rhoSinPhi = 0.99664719 * Math.sin(u) + (altM / 6378140.0) * Math.sin(lat);
      const rhoCosPhi = Math.cos(u) + (altM / 6378140.0) * Math.cos(lat);

      const dRa = Math.atan2(-rhoCosPhi * sinPi * Math.sin(ha), Math.cos(dec) - rhoCosPhi * sinPi * Math.cos(ha));
      const raTop = ra + dRa;
      const decTop = Math.atan2((Math.sin(dec) - rhoSinPhi * sinPi) * Math.cos(dRa), Math.cos(dec) - rhoCosPhi * sinPi * Math.cos(ha));
      const haTop = lmst - raTop;

      const sinEl = Math.sin(lat) * Math.sin(decTop) + Math.cos(lat) * Math.cos(decTop) * Math.cos(haTop);
      const el = Math.asin(Math.max(-1, Math.min(1, sinEl))) * deg;
      const y = -Math.sin(haTop) * Math.cos(decTop);
      const x = Math.cos(lat) * Math.sin(decTop) - Math.sin(lat) * Math.cos(decTop) * Math.cos(haTop);
      return { az: ((Math.atan2(y, x) * deg) + 360.0) % 360.0, el };
    }

    function solveCubicSpline(t, y) {
      const n = t.length;
      if (n < 2) return () => y[0] || 0;
      if (n === 2) {
        return (tq) => {
          const h = t[1] - t[0];
          return h <= 0 ? y[0] : y[0] + ((tq - t[0]) / h) * (y[1] - y[0]);
        };
      }
      const h = new Float64Array(n - 1);
      for (let i = 0; i < n - 1; i++) h[i] = Math.max(1e-6, t[i + 1] - t[i]);
      const alpha = new Float64Array(n - 1);
      for (let i = 1; i < n - 1; i++) {
        alpha[i] = (3.0 / h[i]) * (y[i + 1] - y[i]) - (3.0 / h[i - 1]) * (y[i] - y[i - 1]);
      }
      const l = new Float64Array(n), mu = new Float64Array(n), z = new Float64Array(n);
      l[0] = 1.0;
      for (let i = 1; i < n - 1; i++) {
        l[i] = 2.0 * (t[i + 1] - t[i - 1]) - h[i - 1] * mu[i - 1];
        mu[i] = h[i] / l[i];
        z[i] = (alpha[i] - h[i - 1] * z[i - 1]) / l[i];
      }
      l[n - 1] = 1.0;
      const c = new Float64Array(n), b = new Float64Array(n - 1), d = new Float64Array(n - 1);
      for (let j = n - 2; j >= 0; j--) {
        c[j] = z[j] - mu[j] * c[j + 1];
        b[j] = (y[j + 1] - y[j]) / h[j] - h[j] * (c[j + 1] + 2.0 * c[j]) / 3.0;
        d[j] = (c[j + 1] - c[j]) / (3.0 * h[j]);
      }
      return function evaluate(tq) {
        let lo = 0, hi = n - 2;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (tq < t[mid]) hi = mid - 1;
          else if (tq > t[mid + 1]) lo = mid + 1;
          else { lo = mid; break; }
        }
        const idx = Math.max(0, Math.min(n - 2, lo));
        const dt = tq - t[idx];
        return y[idx] + b[idx] * dt + c[idx] * dt * dt + d[idx] * dt * dt * dt;
      };
    }

    // Option B Symmetric Color Scale: 0 dB is Green (#16a34a), transitioning through Yellow/Amber to Red (#dc2626) at the extreme.
    // Values outside [minSig, maxSig] are clamped to the endpoint colors.
    function getSignalColor(sigVal, minSig, maxSig, alpha = 1.0) {
      const clampedVal = Math.max(minSig, Math.min(maxSig, sigVal));
      const maxAbsExtreme = Math.max(1e-6, Math.abs(minSig), Math.abs(maxSig));
      // Normalized distance from 0 dB in [0, 1]
      const u = Math.max(0, Math.min(1, Math.abs(clampedVal) / maxAbsExtreme));

      // 4-stop smooth interpolation:
      // u = 0.00 -> Green  RGB(22, 163, 74)   (#16a34a)
      // u = 0.35 -> Lime   RGB(132, 204, 22)  (#84cc16)
      // u = 0.68 -> Amber  RGB(245, 158, 11)  (#f59e0b)
      // u = 1.00 -> Red    RGB(220, 38, 38)   (#dc2626)
      let r, g, b;
      if (u <= 0.35) {
        const f = u / 0.35;
        r = Math.round(22 + f * (132 - 22));
        g = Math.round(163 + f * (204 - 163));
        b = Math.round(74 + f * (22 - 74));
      } else if (u <= 0.68) {
        const f = (u - 0.35) / 0.33;
        r = Math.round(132 + f * (245 - 132));
        g = Math.round(204 + f * (158 - 204));
        b = Math.round(22 + f * (11 - 22));
      } else {
        const f = (u - 0.68) / 0.32;
        r = Math.round(245 + f * (220 - 245));
        g = Math.round(158 + f * (38 - 158));
        b = Math.round(11 + f * (38 - 11));
      }
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    /*************************************************************************
     * 6. OPTIMAL COLLISION-AVOIDING CALLOUT PLACEMENT SOLVER
     *************************************************************************/
    function findOptimalCalloutPlacement(targetPt, boxW, boxH, cx, cy, R, allDensePts, sunPts, moonPts, existingBoxes) {
      const distCandidates = [115, 145, 175, 210, 245, 280];
      const angleCandidatesDeg = [
        -135, -150, -120, -105, -165,
         -60,  -45,  -75,  -30,  -15,
         135,  150,  120,  165,  105,
          45,   30,   60,   75,   15,
         180,  -90,   90,    0
      ];

      const elLabelRad = (132 * Math.PI) / 180.0;
      const elLabelPts = [15, 30, 45, 60, 75].map(elRing => {
        const rRing = ((90 - elRing) / 90) * R;
        return {
          x: cx + (rRing + 18) * Math.sin(elLabelRad),
          y: cy - (rRing + 18) * Math.cos(elLabelRad)
        };
      });

      let bestBox = { x: targetPt.x - boxW - 90, y: targetPt.y - boxH - 60, w: boxW, h: boxH };
      let bestScore = Infinity;

      const step = Math.max(1, Math.floor(allDensePts.length / 180));
      const sampleTrack = [];
      for (let i = 0; i < allDensePts.length; i += step) sampleTrack.push(allDensePts[i]);

      for (const d of distCandidates) {
        for (const aDeg of angleCandidatesDeg) {
          const rad = (aDeg * Math.PI) / 180.0;
          const bCx = targetPt.x + d * Math.cos(rad);
          const bCy = targetPt.y + d * Math.sin(rad);
          const bx = bCx - boxW / 2;
          const by = bCy - boxH / 2;

          let penalty = 0;

          const corners = [
            { x: bx, y: by },
            { x: bx + boxW, y: by },
            { x: bx, y: by + boxH },
            { x: bx + boxW, y: by + boxH }
          ];
          for (const c of corners) {
            const distFromCenter = Math.hypot(c.x - cx, c.y - cy);
            if (distFromCenter > R - 18) {
              penalty += 50000 + (distFromCenter - R) * 500;
            }
          }

          for (const eb of existingBoxes) {
            const pad = 24;
            const overlapX = Math.max(0, Math.min(bx + boxW + pad, eb.x + eb.w + pad) - Math.max(bx - pad, eb.x - pad));
            const overlapY = Math.max(0, Math.min(by + boxH + pad, eb.y + eb.h + pad) - Math.max(by - pad, eb.y - pad));
            if (overlapX > 0 && overlapY > 0) {
              penalty += 80000 + overlapX * overlapY * 50;
            }
          }

          for (const pt of sampleTrack) {
            const dx = Math.max(bx - pt.x, 0, pt.x - (bx + boxW));
            const dy = Math.max(by - pt.y, 0, pt.y - (by + boxH));
            const distToBox = Math.hypot(dx, dy);
            if (distToBox < 22) {
              penalty += (22 - distToBox) * 320;
            }
          }

          for (const elPt of elLabelPts) {
            const dx = Math.max(bx - elPt.x, 0, elPt.x - (bx + boxW));
            const dy = Math.max(by - elPt.y, 0, elPt.y - (by + boxH));
            const distToLbl = Math.hypot(dx, dy);
            if (distToLbl < 28) {
              penalty += (28 - distToLbl) * 650;
            }
          }

          for (const astroPt of [...sunPts, ...moonPts]) {
            const distToAstro = Math.hypot(bCx - astroPt.x, bCy - astroPt.y);
            if (distToAstro < astroPt.r + 55) {
              penalty += (astroPt.r + 55 - distToAstro) * 450;
            }
          }

          penalty += Math.abs(d - 165) * 0.4;

          if (penalty < bestScore) {
            bestScore = penalty;
            bestBox = { x: bx, y: by, w: boxW, h: boxH };
          }
        }
      }

      return bestBox;
    }

    /*************************************************************************
     * 7. POLAR SKY TRACK RENDERER (SINGLE & 3x3 SUBPLOTS)
     *************************************************************************/
    function drawPolarSkyTrackOnContext(ctx, data, options, geom) {
      const { cx, cy, R, isMini } = geom;

      const azElToXY = (azDeg, elDeg) => {
        const r = ((90.0 - Math.max(0, Math.min(90, elDeg))) / 90.0) * R;
        const th = (azDeg * Math.PI) / 180.0;
        return { x: cx + r * Math.sin(th), y: cy - r * Math.cos(th) };
      };

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = '#fafbfc';
      ctx.fill();
      ctx.clip();

      // Elevation concentric rings
      ctx.strokeStyle = '#d0d7de';
      ctx.lineWidth = isMini ? 1.0 : 1.5;
      for (let elRing = 15; elRing <= 75; elRing += 15) {
        const rRing = ((90 - elRing) / 90) * R;
        ctx.beginPath();
        ctx.arc(cx, cy, rRing, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Azimuth radial lines
      for (let azLine = 0; azLine < 360; azLine += 30) {
        const th = (azLine * Math.PI) / 180.0;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.sin(th), cy - R * Math.cos(th));
        ctx.stroke();
      }

      // Topocentric Solar & Lunar Locations (Exact Start & End Centroid Rings)
      const sunZones = [], moonZones = [];
      if (options.showAstro) {
        const keepOutPx = (options.solarRadiusDeg / 90.0) * R;

        const drawBody = (startPos, endPos, fillRgba, strokeHex, dotHex, zoneStore) => {
          if (startPos.el < 0 && endPos.el < 0) return;
          const pStart = azElToXY(startPos.az, startPos.el);
          const pEnd = azElToXY(endPos.az, endPos.el);
          zoneStore.push({ x: pStart.x, y: pStart.y, r: keepOutPx }, { x: pEnd.x, y: pEnd.y, r: keepOutPx });

          ctx.beginPath();
          ctx.arc(pStart.x, pStart.y, keepOutPx, 0, Math.PI * 2);
          ctx.fillStyle = fillRgba;
          ctx.fill();
          ctx.strokeStyle = strokeHex;
          ctx.lineWidth = isMini ? 1.2 : 2.2;
          ctx.setLineDash(isMini ? [4, 3] : [7, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(pEnd.x, pEnd.y, keepOutPx * 0.92, 0, Math.PI * 2);
          ctx.fillStyle = fillRgba;
          ctx.fill();
          ctx.strokeStyle = strokeHex;
          ctx.lineWidth = isMini ? 0.9 : 1.6;
          ctx.setLineDash([]);
          ctx.stroke();

          if (Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) > 2) {
            ctx.beginPath();
            ctx.moveTo(pStart.x, pStart.y);
            ctx.lineTo(pEnd.x, pEnd.y);
            ctx.strokeStyle = dotHex;
            ctx.lineWidth = isMini ? 1.0 : 1.6;
            ctx.stroke();
          }

          const dotR = isMini ? 4.0 : 9.5;
          ctx.beginPath();
          ctx.arc(pStart.x, pStart.y, dotR, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = dotHex;
          ctx.lineWidth = isMini ? 1.3 : 2.3;
          ctx.setLineDash(isMini ? [2, 2] : [4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(pEnd.x, pEnd.y, dotR * 0.92, 0, Math.PI * 2);
          ctx.fillStyle = dotHex;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = isMini ? 1.0 : 1.8;
          ctx.stroke();
        };

        drawBody(data.sunStart, data.sunEnd, 'rgba(245, 166, 35, 0.14)', '#d77a00', '#d77a00', sunZones);
        drawBody(data.moonStart, data.moonEnd, 'rgba(23, 105, 170, 0.13)', '#1769aa', '#1769aa', moonZones);
      }

      // Build continuous segments (no gap interpolation)
      const rawPoints = data.rows.map(r => {
        const xy = azElToXY(r.az, r.el);
        return { ...r, x: xy.x, y: xy.y };
      });

      const segments = [];
      let curSeg = [rawPoints[0]];
      for (let i = 1; i < rawPoints.length; i++) {
        if (rawPoints[i].tSec - rawPoints[i - 1].tSec > options.gapThresholdSec) {
          segments.push(curSeg);
          curSeg = [rawPoints[i]];
        } else {
          curSeg.push(rawPoints[i]);
        }
      }
      if (curSeg.length > 0) segments.push(curSeg);

      const denseSegments = segments.map(seg => {
        if (!options.enableSpline || seg.length < 3 || options.splineDensity <= 1) return seg;
        const tArr = seg.map(p => p.tSec);
        const fx = solveCubicSpline(tArr, seg.map(p => p.x));
        const fy = solveCubicSpline(tArr, seg.map(p => p.y));
        const fSig = data.hasSignalStrength
          ? solveCubicSpline(tArr, seg.map(p => p.sig ?? 0))
          : null;

        const dense = [];
        for (let i = 0; i < seg.length - 1; i++) {
          const steps = options.splineDensity;
          for (let s = 0; s < steps; s++) {
            const tq = tArr[i] + (s / steps) * (tArr[i + 1] - tArr[i]);
            dense.push({
              tSec: tq, x: fx(tq), y: fy(tq),
              state: seg[i].state,
              sig: (data.hasSignalStrength && seg[i].sig !== null && fSig) ? fSig(tq) : null
            });
          }
        }
        dense.push(seg[seg.length - 1]);
        return dense;
      });

      // Continuous Signal Strength dB Ribbon (Only if column exists in log)
      if (options.showSigRibbon && data.hasSignalStrength) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = isMini ? 9.5 : 22.0;
        denseSegments.forEach(dSeg => {
          for (let i = 0; i < dSeg.length - 1; i++) {
            const p0 = dSeg[i], p1 = dSeg[i + 1];
            if (p0.sig === null || Math.hypot(p1.x - p0.x, p1.y - p0.y) < 0.25) continue;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.strokeStyle = getSignalColor(p0.sig, options.sigMin, options.sigMax, 0.24);
            ctx.stroke();
          }
        });
      }

      // Pedestal State Track Line
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = isMini ? 3.4 : 7.5;
      denseSegments.forEach(dSeg => {
        for (let i = 0; i < dSeg.length - 1; i++) {
          const p0 = dSeg[i], p1 = dSeg[i + 1];
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = STATE_COLORS[p0.state] || '#00870e';
          ctx.stroke();
        }
      });

      // Subtle, Elegant Movement Direction Chevrons
      const allDense = denseSegments.flat();
      let chevronCount = 0;
      let lastChevronPt = null;
      for (let i = 4; i < allDense.length - 4; i++) {
        const p = allDense[i];
        const distFromCenter = Math.hypot(p.x - cx, p.y - cy);
        const speed = Math.hypot(allDense[i + 2].x - allDense[i - 2].x, allDense[i + 2].y - allDense[i - 2].y);
        if (distFromCenter > 0.28 * R && distFromCenter < 0.72 * R && speed > (isMini ? 3.2 : 11.0)) {
          if (!lastChevronPt || Math.hypot(p.x - lastChevronPt.x, p.y - lastChevronPt.y) > (isMini ? 75 : 220)) {
            const ang = Math.atan2(allDense[i + 3].y - allDense[i - 3].y, allDense[i + 3].x - allDense[i - 3].x);
            drawSubtleDirectionIndicator(ctx, p.x, p.y, ang, isMini ? 0.58 : 1.05);
            lastChevronPt = p;
            chevronCount++;
            if (chevronCount >= (isMini ? 1 : 2)) break;
          }
        }
      }

      // Target Satellite Emoji Overlay (Single Plot & 3x3 Subplots)
      const satZones = [];
      if (options.showSatellite && data.satellitePos) {
        const satPt = azElToXY(data.satellitePos.az, data.satellitePos.el);
        const satAvoidR = isMini ? 16 : 34;
        satZones.push({ x: satPt.x, y: satPt.y, r: satAvoidR });

        ctx.save();
        ctx.beginPath();
        ctx.arc(satPt.x, satPt.y, isMini ? 11.5 : 22.0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.75)';
        ctx.lineWidth = isMini ? 1.3 : 2.2;
        ctx.stroke();

        ctx.font = `${isMini ? 16 : 30}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🛰️', satPt.x, satPt.y + (isMini ? 0.5 : 1.0));
        ctx.restore();
      }

      ctx.restore(); // End polar clip

      // Outer black border of polar plot
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = isMini ? 2.0 : 3.0;
      ctx.stroke();

      // Azimuth labels around circle
      ctx.fillStyle = '#374151';
      ctx.font = `${isMini ? 11.5 : 21}px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelStep = isMini ? 60 : 30;
      for (let azDeg = 0; azDeg < 360; azDeg += labelStep) {
        const label = azDeg === 0 ? 'N' : `${String(azDeg).padStart(3, '0')}°`;
        const rLbl = R + (isMini ? 15 : 34);
        const th = (azDeg * Math.PI) / 180.0;
        ctx.fillText(label, cx + rLbl * Math.sin(th), cy - rLbl * Math.cos(th));
      }

      if (!isMini) {
        ctx.font = '18px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
        const labelAzRad = (132 * Math.PI) / 180.0;
        for (let elRing = 15; elRing <= 75; elRing += 15) {
          const rRing = ((90 - elRing) / 90) * R;
          ctx.fillText(`${elRing}°`, cx + (rRing + 18) * Math.sin(labelAzRad), cy - (rRing + 18) * Math.cos(labelAzRad));
        }

        const firstPt = rawPoints[0];
        const lastPt = rawPoints[rawPoints.length - 1];
        const boxW = 158, boxH = 72;
        const avoidZones = [...sunZones, ...moonZones, ...satZones];

        const startPlacement = findOptimalCalloutPlacement(
          firstPt, boxW, boxH, cx, cy, R, allDense, avoidZones, [], []
        );
        const stopPlacement = findOptimalCalloutPlacement(
          lastPt, boxW, boxH, cx, cy, R, allDense, avoidZones, [], [startPlacement]
        );

        drawCalloutBox(ctx, {
          boxX: startPlacement.x, boxY: startPlacement.y, boxW, boxH,
          title: 'START',
          timeText: data.startTimeShort,
          coordText: `Az ${firstPt.az.toFixed(1)}° | El ${firstPt.el.toFixed(1)}°`,
          borderColor: '#1b8a2a', targetX: firstPt.x, targetY: firstPt.y
        });
        drawCalloutBox(ctx, {
          boxX: stopPlacement.x, boxY: stopPlacement.y, boxW, boxH,
          title: 'STOP',
          timeText: data.stopTimeShort,
          coordText: `Az ${lastPt.az.toFixed(1)}° | El ${lastPt.el.toFixed(1)}°`,
          borderColor: '#c92a2a', targetX: lastPt.x, targetY: lastPt.y
        });

        // ACQUIRING Callout Box (Rendered when Acquiring phase exists; gray outline; 3-line layout)
        if (data.acquiringInfo) {
          const acqXY = azElToXY(data.acquiringInfo.az, data.acquiringInfo.el);
          const acqTargetPt = { x: acqXY.x, y: acqXY.y, az: data.acquiringInfo.az, el: data.acquiringInfo.el };
          const acqBoxW = 188, acqBoxH = 72;
          const acqPlacement = findOptimalCalloutPlacement(
            acqTargetPt, acqBoxW, acqBoxH, cx, cy, R, allDense, avoidZones, [], [startPlacement, stopPlacement]
          );
          drawCalloutBox(ctx, {
            boxX: acqPlacement.x, boxY: acqPlacement.y, boxW: acqBoxW, boxH: acqBoxH,
            title: 'ACQUIRING',
            timeText: data.acquiringInfo.timeRangeText,
            coordText: `Az ${data.acquiringInfo.az.toFixed(1)}° | El ${data.acquiringInfo.el.toFixed(1)}°`,
            borderColor: STATE_COLORS.Acquiring,
            targetX: acqTargetPt.x, targetY: acqTargetPt.y
          });
        }
      }
    }

    /*************************************************************************
     * 8. SINGLE & 3x3 CANVAS RENDERERS (2310x1472)
     *************************************************************************/
    function renderSkyTrackPlot(canvas, data, options) {
      const ctx = canvas.getContext('2d');
      const W = 2310, H = 1472;
      canvas.width = W;
      canvas.height = H;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      const cx = 839.0, cy = 749.0, R = 559.0;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#141c24';
      ctx.font = 'bold 43px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Antenna Sky Track', cx + 32, 46);

      ctx.fillStyle = '#4b5563';
      ctx.font = '23px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      const subExtra = !data.hasSignalStrength ? ' | Signal Strength Unavailable' : '';
      ctx.fillText(`${data.formattedDate} | ${data.targetName} | ${data.startTimeShort}–${data.stopTimeShort}${subExtra}`, cx + 32, 85);

      drawPolarSkyTrackOnContext(ctx, data, options, { cx, cy, R, isMini: false });

      drawLegendCard(ctx, 1728, 179, 552, 404, options);
      drawTrackSummaryCard(ctx, 1728, 628, 552, 350, data.totalDuration, data.stateDurations);
      drawStateAllocationChart(ctx, 1728, 1020, 552, 290, data.totalDuration, data.stateDurations);

      // Tucked into the empty lower-left corner outside the polar plot
      drawTrackMetricsCard(ctx, 18, 1076, 352, 306, data.trackMetrics);

      drawFooterCaptions(ctx, options, data.hasSignalStrength ? 'present' : 'missing');
    }

    function render3x3ComparisonMatrix() {
      const ctx = compareCanvas.getContext('2d');
      const W = 2310, H = 1472;
      compareCanvas.width = W;
      compareCanvas.height = H;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      const selectedItems = getSelectedCompareItems();
      const options = getPipelineOptions();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#141c24';
      ctx.font = 'bold 43px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Antenna Sky Track', 871, 46);

      const dateStr = selectedItems[0]?.parsedData?.formattedDate || 'Comparative Run';
      const firstStart = selectedItems[0]?.parsedData?.startTimeShort || '';
      const lastStop = selectedItems[selectedItems.length - 1]?.parsedData?.stopTimeShort || '';
      ctx.fillStyle = '#4b5563';
      ctx.font = '23px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText(
        `${dateStr} | 3×3 Comparative Multi-Log Matrix (${selectedItems.length} Selected Pass${selectedItems.length === 1 ? '' : 'es'}) | ${firstStart}–${lastStop}`,
        871,
        85
      );

      const gridX = 80, gridY = 140, gridW = 1570, gridH = 1200;
      const cellW = gridW / 3, cellH = gridH / 3;
      const padX = 28, padY = 26;

      let combinedDuration = 0;
      const combinedStates = { Follow: 0, Acquiring: 0, Stow: 0, Standby: 0 };
      let sigAvailableCount = 0;

      for (let slot = 0; slot < 9; slot++) {
        const rIdx = Math.floor(slot / 3);
        const cIdx = slot % 3;
        const boxX = gridX + cIdx * cellW + padX / 2;
        const boxY = gridY + rIdx * cellH + padY / 2;
        const boxW = cellW - padX;
        const boxH = cellH - padY;

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2.0;
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeRect(boxX, boxY, boxW, boxH);

        const item = selectedItems[slot];
        if (!item || !item.parsedData) {
          ctx.fillStyle = '#94a3b8';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
          ctx.fillText(`Slot #${slot + 1} — Empty (Select log in queue)`, boxX + boxW / 2, boxY + boxH / 2);
          continue;
        }

        const d = item.parsedData;
        if (d.hasSignalStrength) sigAvailableCount++;
        combinedDuration += d.totalDuration;
        STATE_KEYS.forEach(k => { combinedStates[k] += (d.stateDurations[k] || 0); });

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
        ctx.fillText(`#${slot + 1}  ${d.fileName.replace(/\.csv$/i, '')}`, boxX + 16, boxY + 12);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#374151';
        ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
        ctx.fillText(`${d.totalDuration.toFixed(1)} s`, boxX + boxW - 16, boxY + 12);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
        const noSigNote = !d.hasSignalStrength ? ' • No Signal Strength Col' : '';
        ctx.fillText(`${d.targetName} (${d.startTimeShort}–${d.stopTimeShort})${noSigNote}`, boxX + 16, boxY + 34);

        const polarCx = boxX + boxW * 0.44;
        const polarCy = boxY + boxH * 0.56;
        const polarR  = Math.min(boxW, boxH) * 0.345;
        drawPolarSkyTrackOnContext(ctx, d, options, {
          cx: polarCx, cy: polarCy, R: polarR, isMini: true
        });

        // SMALL, SIMPLIFIED SUPERIMPOSED 4-STATE HISTOGRAM INSET
        const insW = 126;
        const insH = 66;
        const insX = boxX + boxW - insW - 10;
        const insY = boxY + boxH - insH - 10;

        ctx.save();
        ctx.fillStyle = 'rgba(250, 251, 252, 0.94)';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.2;
        ctx.fillRect(insX, insY, insW, insH);
        ctx.strokeRect(insX, insY, insW, insH);

        const tot = Math.max(1e-6, d.totalDuration);
        const miniBars = [
          { color: STATE_COLORS.Follow,    pct: ((d.stateDurations.Follow || 0) / tot) * 100,    yOff: 7 },
          { color: STATE_COLORS.Acquiring, pct: ((d.stateDurations.Acquiring || 0) / tot) * 100, yOff: 21 },
          { color: STATE_COLORS.Stow,      pct: ((d.stateDurations.Stow || 0) / tot) * 100,      yOff: 35 },
          { color: STATE_COLORS.Standby,   pct: ((d.stateDurations.Standby || 0) / tot) * 100,   yOff: 49 }
        ];

        const maxBarW = insW - 44;
        miniBars.forEach(mb => {
          const bw = Math.max(2, (mb.pct / 100) * maxBarW);
          ctx.fillStyle = mb.color;
          ctx.fillRect(insX + 5, insY + mb.yOff, bw, 9.5);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#1e293b';
          ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
          ctx.fillText(`${Math.round(mb.pct)}%`, insX + 5 + bw + 4, insY + mb.yOff + 5);
        });
        ctx.restore();

        // SMALL TRACK METRICS INSET (upper-right of cell, outside polar plot)
        drawMiniTrackMetricsInset(ctx, insX, boxY + 54, insW, 88, d.trackMetrics);
      }

      drawLegendCard(ctx, 1728, 179, 552, 404, options);
      drawTrackSummaryCard(ctx, 1728, 628, 552, 350, combinedDuration, combinedStates);
      drawStateAllocationChart(ctx, 1728, 1020, 552, 290, combinedDuration, combinedStates);

      const sigStatus = sigAvailableCount === 0
        ? 'missing'
        : (sigAvailableCount < selectedItems.length ? 'partial' : 'present');
      drawFooterCaptions(ctx, options, sigStatus);
    }

    /*************************************************************************
     * 9. SUBTLE MOVEMENT DIRECTION INDICATOR & SIDEBAR HELPERS
     *************************************************************************/
    function drawSubtleDirectionIndicator(ctx, x, y, angleRad, scale = 1.0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angleRad);
      ctx.scale(scale, scale);

      const drawChevron = (xOffset) => {
        ctx.beginPath();
        ctx.moveTo(xOffset - 7, -8.5);
        ctx.lineTo(xOffset + 4, 0);
        ctx.lineTo(xOffset - 7, 8.5);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 5.5;
        ctx.stroke();

        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      };

      drawChevron(-5);
      drawChevron(6);
      ctx.restore();
    }

    function drawFooterCaptions(ctx, options, sigStatus = 'present') {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#374151';
      ctx.font = '20px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Azimuth — Clockwise from True North | Radial rings represent elevation', 14, 1412);

      let sigSubtext = `Signal Strength (dB) shown as continuous color ribbon (values outside [${options.sigMin}, ${options.sigMax}] dB clamped to colorbar endpoints)`;
      if (sigStatus === 'missing') {
        sigSubtext = 'Signal Strength (dB) data unavailable in log; color ribbon omitted';
      } else if (sigStatus === 'partial') {
        sigSubtext = `Signal Strength (dB) clamped to [${options.sigMin}, ${options.sigMax}] dB (ribbon omitted for logs without SNR data)`;
      }

      ctx.fillStyle = '#6b7280';
      ctx.font = '14.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText(
        `Track position: Ped True Current Az / Ped True Current El | State mismatches use preceding valid matched Ped AZ/Ped EL State | Observed-only spline smoothing; no gap interpolation | ${sigSubtext} | 4th TES`,
        14,
        1452
      );
    }

    function drawCalloutBox(ctx, cfg) {
      const { boxX, boxY, boxW = 158, boxH = 72, title, timeText, coordText, borderColor, targetX, targetY } = cfg;

      const startX = Math.max(boxX, Math.min(boxX + boxW, targetX));
      const startY = Math.max(boxY, Math.min(boxY + boxH, targetY));
      const angle = Math.atan2(targetY - startY, targetX - startX);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(targetX - 9 * Math.cos(angle), targetY - 9 * Math.sin(angle));
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(targetX, targetY);
      ctx.lineTo(targetX - 15 * Math.cos(angle - 0.30), targetY - 15 * Math.sin(angle - 0.30));
      ctx.lineTo(targetX - 15 * Math.cos(angle + 0.30), targetY - 15 * Math.sin(angle + 0.30));
      ctx.closePath();
      ctx.fillStyle = borderColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(targetX, targetY, 5.0, 0, Math.PI * 2);
      ctx.fillStyle = borderColor;
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '15.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText(title, boxX + 8, boxY + 6);
      ctx.fillText(timeText, boxX + 8, boxY + 26);
      ctx.fillText(coordText, boxX + 8, boxY + 47);
      ctx.restore();
    }

    function drawLegendCard(ctx, x, y, w, h, options) {
      ctx.save();
      ctx.fillStyle = '#fafbfc';
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 2.2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 23px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('LEGEND', x + 38, y + 28);

      ctx.fillStyle = '#4b5563';
      ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Pedestal State', x + 38, y + 56);

      const states = [
        { label: 'Standby',   color: STATE_COLORS.Standby,   yOff: 84 },
        { label: 'Stow',      color: STATE_COLORS.Stow,      yOff: 110 },
        { label: 'Follow',    color: STATE_COLORS.Follow,    yOff: 136 },
        { label: 'Acquiring', color: STATE_COLORS.Acquiring, yOff: 162 }
      ];
      ctx.font = '15.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      states.forEach(st => {
        ctx.beginPath();
        ctx.moveTo(x + 44, y + st.yOff);
        ctx.lineTo(x + 110, y + st.yOff);
        ctx.strokeStyle = st.color;
        ctx.lineWidth = 7.0;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.fillStyle = '#374151';
        ctx.fillText(st.label, x + 135, y + st.yOff);
      });

      ctx.beginPath();
      ctx.moveTo(x + 44, y + 196);
      ctx.lineTo(x + 110, y + 196);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4.0;
      ctx.lineCap = 'round';
      ctx.stroke();
      drawSubtleDirectionIndicator(ctx, x + 77, y + 196, 0, 1.0);

      ctx.fillStyle = '#374151';
      ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Indicator for Movement Direction', x + 135, y + 196);

      ctx.beginPath();
      ctx.moveTo(x + 38, y + 222);
      ctx.lineTo(x + w - 38, y + 222);
      ctx.strokeStyle = '#d1d5db';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#4b5563';
      ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Solar / Lunar / Target Location', x + 38, y + 243);

      ctx.beginPath();
      ctx.arc(x + 61, y + 267, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#d77a00';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#374151';
      ctx.font = '14.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Sun Start Location', x + 104, y + 267);

      ctx.beginPath();
      ctx.arc(x + 318, y + 267, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#1769aa';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText('Moon Start Location', x + 360, y + 267);

      ctx.beginPath();
      ctx.arc(x + 61, y + 291, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d77a00';
      ctx.fill();
      ctx.fillStyle = '#374151';
      ctx.fillText('Sun End Location', x + 104, y + 291);

      ctx.beginPath();
      ctx.arc(x + 318, y + 291, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#1769aa';
      ctx.fill();
      ctx.fillStyle = '#374151';
      ctx.fillText('Moon End Location', x + 360, y + 291);

      // Target Satellite Emoji Legend Entry
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + 61, y + 314, 10.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.font = '15px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🛰️', x + 61, y + 315);
      ctx.restore();
      ctx.fillStyle = '#374151';
      ctx.font = '14.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Target Satellite Location (TGT_TargetList)', x + 104, y + 314);

      // Signal Strength (dB) Colorbar (0 dB = Green -> 25 dB = Red)
      ctx.fillStyle = '#4b5563';
      ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Signal Strength (dB)', x + 38, y + 334);

      const cbX = x + 56, cbY = y + 348, cbW = 440, cbH = 14;
      const grad = ctx.createLinearGradient(cbX, cbY, cbX + cbW, cbY);
      const stops = 20;
      for (let s = 0; s <= stops; s++) {
        const u = s / stops;
        const val = options.sigMin + u * (options.sigMax - options.sigMin);
        grad.addColorStop(u, getSignalColor(val, options.sigMin, options.sigMax, 1.0));
      }
      ctx.fillStyle = grad;
      ctx.fillRect(cbX, cbY, cbW, cbH);
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cbX, cbY, cbW, cbH);

      ctx.fillStyle = '#374151';
      ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      const numTicks = 6;
      for (let i = 0; i < numTicks; i++) {
        const u = i / (numTicks - 1);
        const tVal = options.sigMin + u * (options.sigMax - options.sigMin);
        const tx = cbX + u * cbW;
        ctx.beginPath();
        ctx.moveTo(tx, cbY + cbH);
        ctx.lineTo(tx, cbY + cbH + 4);
        ctx.stroke();
        const lbl = Number.isInteger(tVal) ? String(tVal) : tVal.toFixed(1);
        ctx.fillText(lbl, tx, cbY + cbH + 6);
      }
      ctx.restore();
    }

    function drawTrackSummaryCard(ctx, x, y, w, h, totalDuration, stateDurations) {
      ctx.save();
      ctx.fillStyle = '#fafbfc';
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 2.2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 23px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('TRACK SUMMARY', x + 44, y + 38);

      ctx.fillStyle = '#6b7280';
      ctx.font = '20px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Track Duration', x + 44, y + 82);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText(`${totalDuration.toFixed(1)} s`, x + w - 38, y + 82);

      ctx.beginPath();
      ctx.moveTo(x + 44, y + 112);
      ctx.lineTo(x + w - 38, y + 112);
      ctx.strokeStyle = '#d1d5db';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#4b5563';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('State Time', x + 44, y + 142);

      const items = [
        { key: 'Follow',    color: STATE_COLORS.Follow,    yOff: 182 },
        { key: 'Acquiring', color: STATE_COLORS.Acquiring, yOff: 218 },
        { key: 'Stow',      color: STATE_COLORS.Stow,      yOff: 254 },
        { key: 'Standby',   color: STATE_COLORS.Standby,   yOff: 290 }
      ];
      ctx.font = '18px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      items.forEach(item => {
        const val = stateDurations[item.key] || 0;
        ctx.beginPath();
        ctx.moveTo(x + 48, y + item.yOff);
        ctx.lineTo(x + 80, y + item.yOff);
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#374151';
        ctx.fillText(item.key, x + 104, y + item.yOff);

        ctx.textAlign = 'right';
        ctx.fillText(`${val.toFixed(1)} s`, x + w - 38, y + item.yOff);
      });
      ctx.restore();
    }

    function fillTextFit(ctx, text, x, y, maxW, fontPx, fontTpl) {
      let px = fontPx;
      ctx.font = fontTpl(px);
      while (px > 9 && ctx.measureText(text).width > maxW) {
        px -= 0.5;
        ctx.font = fontTpl(px);
      }
      ctx.fillText(text, x, y);
    }

    function drawTrackMetricsCard(ctx, x, y, w, h, tm) {
      const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.save();
      ctx.fillStyle = '#fafbfc';
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 2.2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1f2937';
      ctx.font = `bold 23px ${FONT}`;
      ctx.fillText('TRACK METRICS', x + 22, y + 30);

      ctx.beginPath();
      ctx.moveTo(x + 22, y + 54);
      ctx.lineTo(x + w - 22, y + 54);
      ctx.strokeStyle = '#d1d5db';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const rowsSpec = tm ? [
        ['Contact Time (non-Stby)', fmt3(tm.contactHours, ' h')],
        ['Contact Reliability (R)', fmt3(tm.reliability)],
        ['Az Tracking Accuracy', fmt3(tm.azAcc, '°')],
        ['El Tracking Accuracy', fmt3(tm.elAcc, '°')],
        ['Overall Tracking Accuracy', fmt3(tm.overallAcc, '°')],
        ['Pointing Resolution', fmt3(tm.pointingRes, '°')]
      ] : [];

      rowsSpec.forEach((r, i) => {
        const ry = y + 80 + i * 30;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#111827';
        ctx.font = `bold 17px ${FONT}`;
        ctx.fillText(r[1], x + w - 22, ry);
        const valW = ctx.measureText(r[1]).width;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#374151';
        fillTextFit(ctx, r[0], x + 22, ry, w - 44 - valW - 10, 16.5, px => `${px}px ${FONT}`);
      });

      ctx.beginPath();
      ctx.moveTo(x + 22, y + 252);
      ctx.lineTo(x + w - 22, y + 252);
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#6b7280';
      const notes = [
        'R = e^(−0.01·t), t = non-Standby hrs; rough lower-bound',
        'estimate given no failures observed within the pass window.',
        'Accuracy: time-wtd mean |Cmd − Current| (excl. Standby); RSS.'
      ];
      notes.forEach((n, i) => fillTextFit(ctx, n, x + 22, y + 266 + i * 15, w - 40, 12, px => `${px}px ${FONT}`));
      ctx.restore();
    }

    function drawMiniTrackMetricsInset(ctx, x, y, w, h, tm) {
      if (!tm) return;
      const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.save();
      ctx.fillStyle = 'rgba(250, 251, 252, 0.94)';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      const lines = [
        ['R', fmt3(tm.reliability)],
        ['Az Acc', fmt3(tm.azAcc, '°')],
        ['El Acc', fmt3(tm.elAcc, '°')],
        ['Trk Acc', fmt3(tm.overallAcc, '°')],
        ['Pt Res', fmt3(tm.pointingRes, '°')]
      ];
      ctx.textBaseline = 'middle';
      lines.forEach((ln, i) => {
        const ly = y + 11 + i * 16.5;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = `10px ${FONT}`;
        ctx.fillText(ln[0], x + 6, ly);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#1e293b';
        ctx.font = `bold 10.5px ${FONT}`;
        ctx.fillText(ln[1], x + w - 6, ly);
      });
      ctx.restore();
    }

    function drawStateAllocationChart(ctx, x, y, w, h, totalDuration, stateDurations) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 21px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('STATE TIME ALLOCATION', x, y + 26);

      const chartX = x, chartY = y + 36, chartW = w, chartH = h - 36;
      ctx.fillStyle = '#fafbfc';
      ctx.fillRect(chartX, chartY, chartW, chartH);

      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      [25, 50, 75].forEach(pct => {
        const gx = chartX + (pct / 100) * chartW;
        ctx.beginPath();
        ctx.moveTo(gx, chartY);
        ctx.lineTo(gx, chartY + chartH);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      const total = Math.max(1e-6, totalDuration);
      const bars = [
        { key: 'Follow',    color: STATE_COLORS.Follow,    pct: ((stateDurations.Follow || 0) / total) * 100,    yCenter: chartY + 36 },
        { key: 'Acquiring', color: STATE_COLORS.Acquiring, pct: ((stateDurations.Acquiring || 0) / total) * 100, yCenter: chartY + 98 },
        { key: 'Stow',      color: STATE_COLORS.Stow,      pct: ((stateDurations.Stow || 0) / total) * 100,      yCenter: chartY + 160 },
        { key: 'Standby',   color: STATE_COLORS.Standby,   pct: ((stateDurations.Standby || 0) / total) * 100,   yCenter: chartY + 222 }
      ];

      const barH = 44;
      bars.forEach(b => {
        const bw = (b.pct / 100) * chartW;
        ctx.fillStyle = b.color;
        ctx.fillRect(chartX, b.yCenter - barH / 2, bw, barH);

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1f2937';
        ctx.font = '17px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
        ctx.fillText(b.key, chartX - 6, b.yCenter);

        ctx.fillStyle = b.pct > 90 ? '#ffffff' : '#374151';
        ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
        if (b.pct > 90) {
          ctx.textAlign = 'right';
          ctx.fillText(`${b.pct.toFixed(1)}%`, chartX + bw - 8, b.yCenter);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(`${b.pct.toFixed(1)}%`, chartX + bw + 8, b.yCenter);
        }
      });

      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 3.0;
      ctx.strokeRect(chartX, chartY, chartW, chartH);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#1f2937';
      ctx.font = '16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      [0, 25, 50, 75, 100].forEach(pct => {
        const tx = chartX + (pct / 100) * chartW;
        ctx.beginPath();
        ctx.moveTo(tx, chartY + chartH);
        ctx.lineTo(tx, chartY + chartH + 5);
        ctx.stroke();
        ctx.fillText(String(pct), tx, chartY + chartH + 8);
      });

      ctx.font = '19px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.fillText('Percent of Track Time', chartX + chartW / 2, chartY + chartH + 30);
      ctx.restore();
    }

    /*************************************************************************
     * 10. QUEUE EXECUTION & UI SYNC
     *************************************************************************/
    function getPipelineOptions() {
      const gapThresholdSec = parseFloat(document.getElementById('inpGapThreshold').value) || 5.0;
      const splineDensity = parseInt(document.getElementById('inpSplineDensity').value, 10) || 12;
      const sigMin = parseFloat(document.getElementById('inpSigMin').value);
      const sigMax = parseFloat(document.getElementById('inpSigMax').value);
      const solarRadiusDeg = parseFloat(document.getElementById('inpSolarRadius').value) || 8.0;

      document.getElementById('lblGap').textContent = `${gapThresholdSec.toFixed(1)} s`;
      document.getElementById('lblSpline').textContent = `${splineDensity}x`;

      return {
        gapThresholdSec, splineDensity,
        sigMin: isNaN(sigMin) ? 0 : sigMin,
        sigMax: isNaN(sigMax) ? 25 : sigMax,
        solarRadiusDeg,
        enableSpline: document.getElementById('chkSpline').checked,
        showSigRibbon: document.getElementById('chkShowSig').checked,
        showAstro: document.getElementById('chkShowAstro').checked,
        showSatellite: document.getElementById('chkShowSatellite').checked
      };
    }

    async function processQueue() {
      const total = fileQueue.length;
      if (!total) return;

      document.getElementById('btnProcessAll').disabled = true;
      document.getElementById('btnClearQueue').disabled = true;
      const options = getPipelineOptions();

      for (let i = 0; i < total; i++) {
        const item = fileQueue[i];
        if (item.status === 'done' && item.parsedData) continue;
        item.status = 'processing';
        updateQueueUI();

        try {
          setProgress(((i + 0.15) / total) * 100, `[${i + 1}/${total}] Parsing CSV: ${item.name}...`, 1);
          await nextFrame();
          const text = item.rawText ? item.rawText : await item.file.text();

          setProgress(((i + 0.45) / total) * 100, `[${i + 1}/${total}] Resolving states & Signal Strength...`, 2);
          await nextFrame();
          const parsed = parseSCARLogText(text, item.name);

          setProgress(((i + 0.70) / total) * 100, `[${i + 1}/${total}] Computing Solar/Lunar Ephemeris...`, 3);
          await nextFrame();
          item.parsedData = parsed;

          setProgress(((i + 0.90) / total) * 100, `[${i + 1}/${total}] Rendering 2310x1472 Sky Track...`, 4);
          await nextFrame();
          renderSkyTrackPlot(skytrackCanvas, parsed, options);
          item.dataUrl = skytrackCanvas.toDataURL('image/png');
          item.status = 'done';
          if (!activeItemId) activeItemId = item.id;
        } catch (err) {
          console.error(err);
          item.status = 'error';
          item.error = err.message || 'Processing failed';
        }
        updateQueueUI();
        updateSummaryTable();
        updateStatisticalSummaryPanel();
        updateBatchGallery();
      }

      setProgress(100, `Completed (${fileQueue.filter(f => f.status === 'done').length}/${total} files processed)`, 5);
      document.getElementById('btnProcessAll').disabled = false;
      document.getElementById('btnClearQueue').disabled = false;
      document.getElementById('btnViewSingle').disabled = false;
      document.getElementById('btnViewCompare').disabled = false;
      document.getElementById('btnViewGallery').disabled = false;
      document.getElementById('btnDownloadCurrent').disabled = false;
      document.getElementById('btnExportSummaryCsv').disabled = false;

      if (currentView === 'compare') {
        render3x3ComparisonMatrix();
      } else if (activeItemId) {
        selectQueueItem(activeItemId, false);
      }
      updateStatisticalSummaryPanel();
    }

    function selectQueueItem(id, forceSingleView = true) {
      const item = fileQueue.find(f => f.id === id);
      if (!item || !item.parsedData) return;
      activeItemId = id;

      const options = getPipelineOptions();
      renderSkyTrackPlot(skytrackCanvas, item.parsedData, options);
      item.dataUrl = skytrackCanvas.toDataURL('image/png');

      emptyState.style.display = 'none';
      skytrackCanvas.style.display = 'block';

      if (forceSingleView && currentView !== 'single') {
        switchView('single');
      }

      if (currentView === 'single') {
        const d = item.parsedData;
        const followAvgText = d.stateAvgSig.Follow !== null ? `${d.stateAvgSig.Follow.toFixed(2)} dB` : (d.hasSignalStrength ? 'N/A' : 'Unavailable in Log');
        document.getElementById('activePlotTitle').textContent =
          `${d.fileName} — ${d.targetName}`;
        document.getElementById('activePlotSubtitle').textContent =
          `${d.formattedDate} | ${d.startTimeShort}–${d.stopTimeShort} | Duration: ${d.totalDuration.toFixed(1)} s | Follow Avg Signal Strength: ${followAvgText}`;
      }
      updateQueueUI();
      updateStatisticalSummaryPanel();
    }

    function reRenderAllViews() {
      const options = getPipelineOptions();
      fileQueue.forEach(item => {
        if (item.parsedData) {
          renderSkyTrackPlot(skytrackCanvas, item.parsedData, options);
          item.dataUrl = skytrackCanvas.toDataURL('image/png');
        }
      });
      if (activeItemId) {
        const active = fileQueue.find(f => f.id === activeItemId);
        if (active?.parsedData) renderSkyTrackPlot(skytrackCanvas, active.parsedData, options);
      }
      if (currentView === 'compare') render3x3ComparisonMatrix();
      updateBatchGallery();
      updateStatisticalSummaryPanel();
    }

    function updateQueueUI() {
      const listEl = document.getElementById('fileList');
      const selCount = fileQueue.filter(f => f.selectedForCompare).length;
      document.getElementById('compareCountBadge').textContent = `${selCount} / 9 checked`;

      const hdrChk = document.getElementById('chkHeaderAll');
      if (hdrChk) hdrChk.checked = selCount > 0;

      if (!fileQueue.length) {
        listEl.innerHTML = `<li style="padding:14px; text-align:center; color:var(--text-muted); font-size:11px;">
          No files loaded yet. Upload CSVs or click "Load 9-Log 3&times;3 Comparative Demo".
        </li>`;
        return;
      }

      listEl.innerHTML = fileQueue.map(item => {
        const isSel = item.id === activeItemId ? 'selected' : '';
        let badgeClass = 'badge-queued', badgeText = 'Queued';
        if (item.status === 'processing') { badgeClass = 'badge-processing'; badgeText = 'Processing'; }
        else if (item.status === 'done') { badgeClass = 'badge-done'; badgeText = 'Plotted'; }
        else if (item.status === 'error') { badgeClass = 'badge-error'; badgeText = 'Error'; }

        let sub = item.error || 'Waiting...';
        if (item.parsedData) {
          const d = item.parsedData;
          const sigInfo = d.hasSignalStrength
            ? (d.meanSig !== null ? `Avg ${d.meanSig.toFixed(1)} dB` : 'SNR OK')
            : 'No SNR Col';
          sub = `${d.targetName} • ${d.totalDuration.toFixed(1)}s • ${sigInfo}`;
        }

        return `<li class="file-item ${isSel}" onclick="selectQueueItem('${item.id}', true)">
          <div class="file-left">
            <input type="checkbox" class="compare-chk" title="Include in 3x3 Comparative Matrix"
              ${item.selectedForCompare ? 'checked' : ''}
              onclick="toggleCompareSelection('${item.id}', event)" />
            <div class="file-info">
              <div class="file-name">${item.name}</div>
              <div class="file-meta">${sub}</div>
            </div>
          </div>
          <span class="badge ${badgeClass}">${badgeText}</span>
        </li>`;
      }).join('');
    }

    function formatPhaseCell(sec, tot, avgSig, colorCss) {
      const pct = ((sec / tot) * 100).toFixed(1);
      const avgStr = avgSig !== null ? `Avg: ${avgSig.toFixed(1)} dB` : `Avg: —`;
      return `<div class="phase-cell-main" style="color:${colorCss};">${sec.toFixed(1)}s (${pct}%)</div>
              <div class="phase-cell-sub">${avgStr}</div>`;
    }

    function updateSummaryTable() {
      const tbody = document.getElementById('summaryTableBody');
      const sortedDone = getSortedDoneItems();

      const allCols = ['index','fileName','targetName','startUtc','duration','followPct','acquiringPct','stowPct','standbyPct','reliability','trackAcc'];
      allCols.forEach(c => {
        const el = document.getElementById('sort_' + c);
        if (!el) return;
        const th = el.parentElement;
        if (sortState.column === c) {
          el.textContent = sortState.dir === 'asc' ? '▲' : '▼';
          th.classList.add('sorted-active');
        } else {
          el.textContent = '↕';
          th.classList.remove('sorted-active');
        }
      });

      if (!sortedDone.length) {
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; color:var(--text-muted); padding:18px;">
          Processed runs will appear here with 3&times;3 selection toggles, 4-state durations/proportions, per-phase Average Signal Strength (dB), contact reliability and tracking accuracy.
        </td></tr>`;
        return;
      }

      tbody.innerHTML = sortedDone.map((item) => {
        const d = item.parsedData;
        const tot = Math.max(1e-6, d.totalDuration);
        const fSec = d.stateDurations.Follow || 0;
        const aSec = d.stateDurations.Acquiring || 0;
        const sSec = d.stateDurations.Stow || 0;
        const bSec = d.stateDurations.Standby || 0;
        const tm = d.trackMetrics || {};

        return `<tr>
          <td>
            <input type="checkbox" class="compare-chk" ${item.selectedForCompare ? 'checked' : ''}
              onclick="toggleCompareSelection('${item.id}', event)" />
          </td>
          <td>${item.origIndex}</td>
          <td style="font-weight:600;" title="${d.fileName}">${d.fileName}</td>
          <td title="${d.targetName}">${d.targetName}</td>
          <td>
            <div class="phase-cell-main" style="font-weight:600;">${d.formattedDate}</div>
            <div class="phase-cell-sub">${d.startTimeShort.replace(' Z','')}–${d.stopTimeShort}</div>
          </td>
          <td><strong>${d.totalDuration.toFixed(1)}s</strong></td>
          <td>${formatPhaseCell(fSec, tot, d.stateAvgSig.Follow, 'var(--follow)')}</td>
          <td>${formatPhaseCell(aSec, tot, d.stateAvgSig.Acquiring, '#475569')}</td>
          <td>${formatPhaseCell(sSec, tot, d.stateAvgSig.Stow, 'var(--stow)')}</td>
          <td>${formatPhaseCell(bSec, tot, d.stateAvgSig.Standby, '#b45309')}</td>
          <td title="R = e^(−0.01·${fmt3(tm.contactHours)} h) | Pointing Resolution ${fmt3(tm.pointingRes, '°')}">
            <div class="phase-cell-main" style="color:var(--primary);">${fmt3(tm.reliability)}</div>
            <div class="phase-cell-sub">Res ${fmt3(tm.pointingRes, '°')}</div>
          </td>
          <td title="Overall ${fmt3(tm.overallAcc, '°')} | Az ${fmt3(tm.azAcc, '°')} | El ${fmt3(tm.elAcc, '°')}">
            <div class="phase-cell-main" style="color:var(--primary);">${fmt3(tm.overallAcc, '°')}</div>
            <div class="phase-cell-sub">${fmt3(tm.azAcc)} | ${fmt3(tm.elAcc)}</div>
          </td>
          <td>
            <div style="display:flex; gap:3px;">
              <button class="btn btn-outline btn-xs" style="padding:3px 5px;" onclick="selectQueueItem('${item.id}', true)">View</button>
              <button class="btn btn-primary btn-xs" style="padding:3px 5px;" onclick="downloadItemPng('${item.id}')">PNG</button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }

    function updateBatchGallery() {
      const grid = document.getElementById('batchGalleryGrid');
      const doneItems = getSortedDoneItems();
      if (!doneItems.length) { grid.innerHTML = ''; return; }
      grid.innerHTML = doneItems.map((item) => {
        const d = item.parsedData;
        return `<div class="batch-card">
          <div class="batch-card-header">
            <span>${String(item.origIndex).padStart(4, '0')} — ${d.fileName} (${d.targetName})</span>
            <button class="btn btn-outline btn-xs" onclick="downloadItemPng('${item.id}')">Save PNG</button>
          </div>
          <img src="${item.dataUrl}" alt="${d.fileName}" onclick="selectQueueItem('${item.id}', true)" />
        </div>`;
      }).join('');
    }

    /*************************************************************************
     * 11. EXPORT UTILITIES & DEMO DATA GENERATORS
     *************************************************************************/
    function downloadItemPng(id) {
      const idx = fileQueue.findIndex(f => f.id === id);
      if (idx === -1) return;
      const item = fileQueue[idx];
      if (!item.dataUrl) return;
      const base = item.parsedData.fileName.replace(/\.csv$/i, '');
      const cleanTgt = item.parsedData.targetName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      const a = document.createElement('a');
      a.href = item.dataUrl;
      a.download = `${String(fileQueue.length === 1 ? 26 : item.origIndex).padStart(4, '0')}_${base}__${cleanTgt}__skytrack.png`;
      a.click();
    }

    function downloadActiveViewPng() {
      if (currentView === 'compare') {
        render3x3ComparisonMatrix();
        const a = document.createElement('a');
        a.href = compareCanvas.toDataURL('image/png');
        a.download = `SCAR_3x3_Comparative_SkyTrack_Matrix.png`;
        a.click();
      } else if (activeItemId) {
        downloadItemPng(activeItemId);
      }
    }

    document.getElementById('btnExportSummaryCsv').addEventListener('click', () => {
      const doneItems = getSortedDoneItems();
      if (!doneItems.length) return;

      const headers = [
        'FileName','Date_UTC','TargetName','Start_UTC','Stop_UTC','Track_Duration_s',
        'Follow_s','Follow_pct','Follow_Avg_Signal_Strength_dB',
        'Acquiring_s','Acquiring_pct','Acquiring_Avg_Signal_Strength_dB',
        'Stow_s','Stow_pct','Stow_Avg_Signal_Strength_dB',
        'Standby_s','Standby_pct','Standby_Avg_Signal_Strength_dB',
        'Peak_Slew_Rate_deg_s',
        'Contact_Time_nonStandby_hr','Est_Contact_Reliability_R',
        'Az_Tracking_Accuracy_deg','El_Tracking_Accuracy_deg','Overall_Tracking_Accuracy_deg',
        'Pointing_Resolution_deg'
      ];
      const csv3 = v => (v === null || v === undefined || !isFinite(v)) ? '' : v.toFixed(3);
      const lines = [headers.join(',')];

      doneItems.forEach(item => {
        const d = item.parsedData;
        const tot = Math.max(1e-6, d.totalDuration);
        const f = d.stateDurations.Follow || 0;
        const a = d.stateDurations.Acquiring || 0;
        const s = d.stateDurations.Stow || 0;
        const b = d.stateDurations.Standby || 0;
        lines.push([
          `"${d.fileName}"`, `"${d.formattedDate}"`, `"${d.targetName}"`,
          `"${d.startTimeShort}"`, `"${d.stopTimeShort}"`, d.totalDuration.toFixed(2),
          f.toFixed(2), ((f / tot) * 100).toFixed(2), d.stateAvgSig.Follow !== null ? d.stateAvgSig.Follow.toFixed(2) : '',
          a.toFixed(2), ((a / tot) * 100).toFixed(2), d.stateAvgSig.Acquiring !== null ? d.stateAvgSig.Acquiring.toFixed(2) : '',
          s.toFixed(2), ((s / tot) * 100).toFixed(2), d.stateAvgSig.Stow !== null ? d.stateAvgSig.Stow.toFixed(2) : '',
          b.toFixed(2), ((b / tot) * 100).toFixed(2), d.stateAvgSig.Standby !== null ? d.stateAvgSig.Standby.toFixed(2) : '',
          d.maxSlewRateDegSec.toFixed(2),
          csv3(d.trackMetrics?.contactHours), csv3(d.trackMetrics?.reliability),
          csv3(d.trackMetrics?.azAcc), csv3(d.trackMetrics?.elAcc), csv3(d.trackMetrics?.overallAcc),
          csv3(d.trackMetrics?.pointingRes)
        ].join(','));
      });

      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'SCAR_Batch_Track_Summary_Phase_Signal_Strength.csv';
      link.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('btnLoadDemoSingle').addEventListener('click', () => {
      setMode('single');
      fileQueue = [{
        id: 'demo_single',
        origIndex: 1,
        file: null,
        rawText: buildVariantSampleCSV(0, 'SBIRS GEO 3 (USA 282)', 0, 1.0, 0, false, true),
        name: 'JD286Y26-025.csv',
        status: 'queued',
        parsedData: null,
        dataUrl: null,
        selectedForCompare: true,
        error: null
      }];
      activeItemId = null;
      switchView('single');
      updateQueueUI();
      processQueue();
    });

    document.getElementById('btnLoadDemo9').addEventListener('click', async () => {
      setMode('batch');
      const specs = [
        ['JD286Y26-025.csv', 'SBIRS GEO 3 (USA 282)', 0,    1.00,  0.0, false, true],
        ['JD286Y26-026.csv', 'SBIRS GEO 4 (USA 283)', 38,   0.96, -3.5, true,  true],
        ['JD286Y26-027.csv', 'WGS 9 (USA 275)',      -42,   1.02, -8.0, true,  true],
        ['JD286Y26-028.csv', 'AEHF 4 (USA 288)',      82,   0.92,  2.1, true,  true],
        ['JD286Y26-029.csv', 'MUOS 5 (USA 270)',     125,   0.98, -11.5,true,  true],
        ['JD286Y26-030.csv', 'TDRS 13 (TDRS M)',     -88,   0.95, -5.2, true,  true],
        ['JD286Y26-031.csv', 'SBIRS GEO 3 (USA 282)', 15,   1.00, -14.0,false, true],
        ['JD286Y26-032.csv', 'GOES 18 (GOES-T)',     -25,   0.94,  0.0, true,  false], // Demonstrates graceful missing SNR column handling
        ['JD286Y26-033.csv', 'DSCS III B-7',          55,   0.97, -6.8, true,  true]
      ];
      fileQueue = specs.map((sp, idx) => ({
        id: 'demo9_' + idx,
        origIndex: idx + 1,
        file: null,
        rawText: buildVariantSampleCSV(idx, sp[1], sp[2], sp[3], sp[4], sp[5], sp[6]),
        name: sp[0],
        status: 'queued',
        parsedData: null,
        dataUrl: null,
        selectedForCompare: true,
        error: null
      }));
      activeItemId = null;
      updateQueueUI();
      await processQueue();
      switchView('compare');
    });

    function buildVariantSampleCSV(idxOffset, targetName, azOffset, elScale, snrOffset, includeAcquiring, includeSnrCol = true) {
      const h1 = includeSnrCol
        ? 'PED_RavenPed,PED_RavenPed.1,PED_RavenPed.2,PED_RavenPed.3,PED_RavenPed.4,PED_RavenPed.5,PED_RavenPed.6,PED_RavenPed.7,PED_RavenPed.8,PED_RavenPed.20,PLAT_Base,PLAT_Base.1,PLAT_Base.2,PLAT_Base.7,RX_Quasonix,RX_Quasonix.16,TGT_TargetList.4,TGT_TargetList.5,TGT_TargetList.6,TGT_TargetList.8,TGT_TargetList.9,TGT_TargetList.10,TGT_TargetList.11'
        : 'PED_RavenPed,PED_RavenPed.1,PED_RavenPed.2,PED_RavenPed.3,PED_RavenPed.4,PED_RavenPed.5,PED_RavenPed.6,PED_RavenPed.7,PED_RavenPed.8,PED_RavenPed.20,PLAT_Base,PLAT_Base.1,PLAT_Base.2,PLAT_Base.7,RX_Quasonix,TGT_TargetList.4,TGT_TargetList.5,TGT_TargetList.6,TGT_TargetList.8,TGT_TargetList.9,TGT_TargetList.10,TGT_TargetList.11';
      const h2 = includeSnrCol
        ? 'Date (UTC),Time (UTC),Time (Local),Ped AZ State,Ped EL State,Ped Current Az,Ped Current El,Ped True Current Az,Ped True Current El,AGC1 dB,Latitude,Longitude,Altitude (m),Heading,SignalStrength0,Channel0 SNR |(Signal-AGC_Zero)|,Beam 1 Slaved Source,TargetName,UID,Ped Az,Ped El,True Az,True El'
        : 'Date (UTC),Time (UTC),Time (Local),Ped AZ State,Ped EL State,Ped Current Az,Ped Current El,Ped True Current Az,Ped True Current El,AGC1 dB,Latitude,Longitude,Altitude (m),Heading,SignalStrength0,Beam 1 Slaved Source,TargetName,UID,Ped Az,Ped El,True Az,True El';

      const acqSt = includeAcquiring ? 'Acquiring' : 'Follow';
      const rotOffset = 92.056; // True Az - Ped Az relationship from JD286Y26-025.csv (Heading ~91.39 deg)
      const elDiff = -0.372;   // True El - Ped El relationship from JD286Y26-025.csv

      const satTrueAz = (((247.825 + azOffset) % 360) + 360) % 360;
      const satTrueEl = Math.max(5, Math.min(89.5, 90 - (90 - 22.680) * elScale));
      const satPedAz = (((satTrueAz - rotOffset) % 360) + 360) % 360;
      const satPedEl = Math.max(0, Math.min(90, satTrueEl - elDiff));

      // Exact keyframes and Channel0 SNR |(Signal-AGC_Zero)| values from JD286Y26-025.csv
      const baseRows = [
        ['19:12:51.73','Standby','Standby',324.1333,88.4043,-0.0205,-63.51,54.31],
        ['19:12:52.80','Stow','Stow',324.0570,88.4027,-0.0185,-63.51,54.31],
        ['19:13:07.17','Stow','Stow',324.1000,88.4035,-48.500,-63.51,54.31],
        ['19:13:14.39','Stow','Stow',324.1100,88.4037,0.000,-63.51,54.31],
        ['19:13:22.59','Standby','Stow',324.1100,88.4037,0.130,-63.51,54.31],
        ['19:13:23.63','Standby','Standby',324.1100,88.4037,0.050,-63.51,54.31],
        ['19:13:30.83','Standby','Standby',324.1100,88.4037,0.130,-63.51,0.00],
        ['19:13:31.85','Follow','Follow',25.933,88.650,0.120,-63.45,0.06],
        ['19:13:32.90','Follow','Follow',105.430,74.330,0.670,-63.32,0.19],
        ['19:13:33.92','Follow','Follow',137.320,46.430,-0.420,-63.07,0.44],
        ['19:13:34.93','Follow','Follow',167.990,28.190,-0.340,-64.07,0.56],
        ['19:13:35.96','Follow','Follow',199.030,24.010,0.040,-63.20,0.31],
        ['19:13:36.99','Follow','Follow',229.150,23.210,-0.200,-63.70,0.19],
        ['19:13:38.01','Follow','Follow',245.190,22.900,4.850,-58.12,4.85],
        ['19:13:39.04',acqSt,acqSt,247.840,22.690,18.880,-44.14,19.38],
        ['19:14:45.00',acqSt,acqSt,247.830,22.685,18.966,-43.95,19.38],
        ['19:16:15.00',acqSt,acqSt,247.820,22.675,18.830,-44.13,19.25],
        ['19:17:58.82',acqSt,acqSt,247.810,22.670,18.690,-44.13,19.12],
        ['19:17:59.84','Stow','Stow',244.710,25.960,-49.430,-44.13,19.12],
        ['19:18:00.87','Stow','Stow',227.260,44.650,-53.010,-63.07,3.81],
        ['19:18:01.90','Stow','Stow',205.210,73.760,-53.010,-63.07,3.81],
        ['19:18:02.93','Stow','Stow',236.250,89.030,-52.270,-63.07,3.81],
        ['19:18:03.97','Stow','Stow',324.020,88.400,-53.150,-63.07,3.81],
        ['19:18:05.01','Stow','Stow',324.100,88.410,-53.020,-63.07,3.81],
        ['19:18:06.05','Stow','Stow',324.104,88.404,-52.590,-63.07,3.81]
      ];

      // Ped Commanded Az/El (PED_RavenPed) appended as trailing columns
      const lines = [h1 + ',PED_RavenPed.9,PED_RavenPed.10', h2 + ',Ped Commanded Az,Ped Commanded El'];
      baseRows.forEach((r, rIdx) => {
        const az = (((r[3] + azOffset) % 360) + 360) % 360;
        const el = Math.max(5, Math.min(89.5, 90 - (90 - r[4]) * elScale));
        const pedCurAz = (((az - rotOffset) % 360) + 360) % 360;
        const pedCurEl = Math.max(0, Math.min(90, el - elDiff));
        const agc = r[5];
        const sig0 = r[6];
        const snr = Math.max(0, r[7] + (r[7] > 1 ? snrOffset : 0));

        // Commanded position per axis: Standby holds current position, Stow commands 0/90,
        // Follow/Acquiring command the target (with small deterministic ephemeris drift).
        const drift = rIdx * 0.0001 * (1 + (idxOffset % 3));
        const cmdFor = (st, cur, stowVal, tgtVal) => {
          if (st === 'Standby') return cur;
          if (st === 'Stow') return stowVal;
          return tgtVal - drift;
        };
        const cmdAz = (((cmdFor(r[1], pedCurAz, 0, satPedAz)) % 360) + 360) % 360;
        const cmdEl = cmdFor(r[2], pedCurEl, 90, satPedEl);
        const cmdCols = `,${cmdAz.toFixed(6)},${cmdEl.toFixed(6)}`;

        if (includeSnrCol) {
          lines.push(`2026_10_13,${r[0]},13:${r[0].slice(3)},${r[1]},${r[2]},${pedCurAz.toFixed(4)},${pedCurEl.toFixed(4)},${az.toFixed(4)},${el.toFixed(4)},${agc.toFixed(3)},35.139221,-106.59475,1555.90,91.39,${sig0.toFixed(2)},${snr.toFixed(2)},20,${targetName},20,${satPedAz.toFixed(3)},${satPedEl.toFixed(3)},${satTrueAz.toFixed(3)},${satTrueEl.toFixed(3)}${cmdCols}`);
        } else {
          lines.push(`2026_10_13,${r[0]},13:${r[0].slice(3)},${r[1]},${r[2]},${pedCurAz.toFixed(4)},${pedCurEl.toFixed(4)},${az.toFixed(4)},${el.toFixed(4)},${agc.toFixed(3)},35.139221,-106.59475,1555.90,91.39,${sig0.toFixed(2)},20,${targetName},20,${satPedAz.toFixed(3)},${satPedEl.toFixed(3)},${satTrueAz.toFixed(3)},${satTrueEl.toFixed(3)}${cmdCols}`);
        }
      });
      return lines.join('\n');
    }