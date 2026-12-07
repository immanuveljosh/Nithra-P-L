/* --------------------------------------------------------------------------
   21. Renderer registry
   -------------------------------------------------------------------------- */
const RENDERERS = {
  overview: pageOverview,
  compare: pageCompare,
  apps: pageApps,
  trends: pageTrends,
  yoy: pageYoY,
  revenue: breakdownPage('rev'),
  expenses: breakdownPage('exp'),
  pnl: pagePnl,
  overheads: pageOverheads,
  quality: pageQuality,
  settings: pageSettings
};

/* --------------------------------------------------------------------------
   22. Drill-down drawer
   -------------------------------------------------------------------------- */
function drillAggregate() {
  const pm = state.lastPeriods || buildPeriods();
  return { pm, agg: aggregatePeriods(pm.periods) };
}
function drillMetric(label, value, ico, cls) {
  return '<div class="card kpi ' + (cls || '') + '"><div class="kpi-top"><span class="kpi-ico">' + icon(ico || 'info') + '</span><span class="kpi-label">' + esc(label) + '</span></div><div class="kpi-value sm" title="' + esc(value) + '">' + esc(value) + '</div></div>';
}
function drillLines(title, items, color) {
  return '<div><h4 style="font-size:11px;font-weight:700;margin-bottom:6px;display:flex;align-items:center;gap:6px"><span class="swatch" style="background:' + color + '"></span>' + esc(title) + '</h4>' +
    (items.length
      ? '<table class="data compact" style="min-width:0;width:100%"><tbody>' + items.map(function (x) {
          return '<tr><td style="max-width:180px;overflow:hidden;text-overflow:ellipsis">' + esc(x.line) + '</td><td class="num">' + money(x.amount) + '</td><td class="num">' + pct(x.share) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="table-note">No line items in this period.</div>') +
    '</div>';
}
function openDrill(app) {
  if (!app) return;
  const bag = drillAggregate();
  const pm = bag.pm, agg = bag.agg;
  const a = agg.apps[app];
  if (!a) return;
  const title = $('#drillTitle'), sub = $('#drillSub'), body = $('#drillBody');
  title.innerHTML = '<span class="swatch" style="width:10px;height:10px;background:' + appColor(app) + '"></span>' + esc(app);
  sub.textContent = state.fy + ' · ' + periodLabel() + (pm.weekly ? ' · weekly estimate' : '');
  const revItems = Object.keys(a.revLines || {}).map(function (line) {
    return { line: line, amount: a.revLines[line], share: a.revenue ? a.revLines[line] / a.revenue * 100 : 0 };
  }).sort(function (x, y) { return y.amount - x.amount; }).slice(0, 7);
  const expItems = Object.keys(a.expLines || {}).map(function (line) {
    return { line: line, amount: a.expLines[line], share: a.expenses ? a.expLines[line] / a.expenses * 100 : 0 };
  }).sort(function (x, y) { return y.amount - x.amount; }).slice(0, 7);
  const hasSeries = pm.periods.length > 0;
  body.innerHTML =
    '<div class="grid g-3" style="margin-bottom:12px">' +
      drillMetric('Revenue', money(a.revenue), 'wallet', '') +
      drillMetric('Expenses', money(a.expenses), 'expenses', 'k-amber') +
      drillMetric('Profit / Loss', money(a.profit), 'pnl', a.profit >= 0 ? 'k-green' : 'k-red') +
      drillMetric('Profit %', pct(a.profitPct), 'percent', a.profitPct >= 0 ? 'k-green' : 'k-red') +
      drillMetric('Headcount', hc(a.headcount), 'users', '') +
      drillMetric('Revenue / employee', money(a.perEmployee ? a.perEmployee.revenue : null), 'spark', '') +
    '</div>' +
    '<section class="card" style="margin-bottom:12px"><div class="card-head"><div><h3>Trend in the selected period</h3><p>Revenue, expenses and profit · ' + esc(pm.weekly ? 'estimated weeks' : 'months') + '</p></div></div><div class="card-body">' +
      (hasSeries ? '<div class="chart-wrap sm"><canvas id="drillTrend" role="img" aria-label="Trend for ' + esc(app) + '"></canvas></div>' : emptyState('No trend data', 'Choose a period with reported months.')) +
    '</div></section>' +
    '<div class="grid g-2" style="margin-bottom:12px">' +
      drillLines('Top revenue lines', revItems, appColor(app)) +
      drillLines('Top expense lines', expItems, '#f97316') +
    '</div>' +
    '<div class="toolbar" style="margin-bottom:0">' +
      '<button class="btn primary" type="button" data-drill-link="' + esc(app) + '">' + icon('external') + ' Open full details</button>' +
      '<button class="btn" type="button" data-close-drill="1">Close</button>' +
      '<span style="flex:1"></span><span class="badge">' + esc(periodLabel()) + '</span>' +
    '</div>';
  const drawer = $('#drillDrawer');
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  $('#overlay').classList.add('open');
  setTimeout(function () { try { $('#drillClose').focus(); } catch (e) {} }, 40);
  if (hasSeries) {
    const labels = pm.periods.map(function (p) { return p.label || monthLabel(p.month); });
    makeLineChart('drillTrend', labels, [
      { label: 'Revenue', data: seriesFor(pm, app, 'revenue'), borderColor: cssVar('--accent'), backgroundColor: hexA(cssVar('--accent'), .1), fill: true, tension: .28, pointRadius: 2, borderWidth: 2 },
      { label: 'Expenses', data: seriesFor(pm, app, 'expenses'), borderColor: '#f97316', backgroundColor: 'transparent', tension: .28, pointRadius: 2, borderWidth: 2 },
      { label: 'Profit', data: seriesFor(pm, app, 'profit'), borderColor: '#16a34a', backgroundColor: 'transparent', tension: .28, pointRadius: 2, borderWidth: 2 }
    ], { maxTicks: 14 });
  }
}
function closeDrill() {
  const drawer = $('#drillDrawer');
  if (!drawer || !drawer.classList.contains('open')) return;
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  if (charts.has('drillTrend')) { try { charts.get('drillTrend').destroy(); } catch (e) {} charts.delete('drillTrend'); }
  if (!$('#sidebar').classList.contains('mobile-open')) $('#overlay').classList.remove('open');
}

/* --------------------------------------------------------------------------
   23. Comparison presets
   -------------------------------------------------------------------------- */
function applyPreset(name) {
  const bag = drillAggregate();
  const agg = bag.agg;
  let list = [];
  if (name === 'tamil') list = ['Tamil Job', 'Tamil Matrimony'];
  else if (name === 'jobs') list = ['Tamil Job', 'Telugu Job', 'Tamil Matrimony'];
  else if (name === 'jobapps') list = ['Tamil Job', 'Telugu Job', 'NCS'];
  else if (name === 'top3') list = topApps(agg, 3, 'revenue').map(function (x) { return x.app; });
  list = uniq(list.filter(function (a) { return visibleApps().includes(a) && a !== OTHER; })).slice(0, 4);
  if (list.length < 2) list = visibleApps().filter(function (a) { return a !== OTHER; }).slice(0, 2);
  state.apps = list;
  saveState(); bumpEngine(); renderPage();
  toast('Preset applied', state.apps.map(appShort).join(' vs ') + ' · ' + periodLabel(), 'info', 2800);
}

/* --------------------------------------------------------------------------
   24. Delegated page events
   -------------------------------------------------------------------------- */
function bindDelegates() {
  document.addEventListener('click', function (e) {
    const target = e.target;
    if (!target || !target.closest) return;

    const drillLink = target.closest('[data-drill-link]');
    if (drillLink) {
      e.preventDefault();
      state.detailApp = drillLink.getAttribute('data-drill-link');
      closeDrill(); saveState();
      if (location.hash === '#apps') renderPage(); else location.hash = 'apps';
      return;
    }
    const drill = target.closest('[data-drill]');
    if (drill) { e.preventDefault(); openDrill(drill.getAttribute('data-drill')); return; }
    if (target.closest('[data-close-drill]')) { closeDrill(); return; }

    const rm = target.closest('[data-remove-app]');
    if (rm) {
      const app = rm.getAttribute('data-remove-app');
      if (state.apps.length <= 2) { toast('Keep at least 2 apps', 'Head-to-head comparison needs two apps.', 'warn', 3000); return; }
      state.apps = state.apps.filter(function (a) { return a !== app; });
      saveState(); bumpEngine(); syncAppButton(); renderPage();
      return;
    }

    const openApps = target.closest('[data-open-apps]');
    if (openApps) {
      e.preventDefault();
      closeMobileSidebar();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if ($('#appPopover').classList.contains('hidden')) togglePopover(); else renderAppChecks();
      setTimeout(function () { try { $('#appSelBtn').focus(); } catch (err) {} }, 120);
      return;
    }

    const preset = target.closest('[data-preset]');
    if (preset) { e.preventDefault(); applyPreset(preset.getAttribute('data-preset')); return; }

    const periodBtn = target.closest('[data-set-period]');
    if (periodBtn) {
      e.preventDefault();
      state.period = periodBtn.getAttribute('data-set-period');
      bumpEngine(); saveState(); renderPage();
      return;
    }

    const yoyScopeBtn = target.closest('[data-yoy-scope]');
    if (yoyScopeBtn) {
      e.preventDefault();
      state.yoyScope = yoyScopeBtn.getAttribute('data-yoy-scope');
      ensureYoyState(); saveState(); renderPage();
      return;
    }

    const combo = target.closest('[data-combo-scale]');
    if (combo) {
      state.comboScale = combo.getAttribute('data-combo-scale');
      saveState(); renderPage();
      return;
    }

    const sortEl = target.closest('[data-sort-table]');
    if (sortEl) {
      e.preventDefault();
      const tableId = sortEl.getAttribute('data-sort-table');
      const key = sortEl.getAttribute('data-sort-key');
      const current = state.sort[tableId];
      if (!current || current.key !== key) state.sort[tableId] = { key: key, dir: 'desc' };
      else if (current.dir === 'desc') state.sort[tableId] = { key: key, dir: 'asc' };
      else delete state.sort[tableId];
      renderPage();
      return;
    }

    const csv = target.closest('[data-csv]');
    if (csv) {
      e.preventDefault();
      exportTable(csv.getAttribute('data-csv'), csv.getAttribute('data-file'));
      return;
    }
    const copy = target.closest('[data-copy]');
    if (copy) { e.preventDefault(); copyTable(copy.getAttribute('data-copy')); return; }

    const go = target.closest('[data-goto]');
    if (go) {
      e.preventDefault();
      const id = go.getAttribute('data-goto');
      closePopover();
      if (id) location.hash = id;
      return;
    }
  });

  document.addEventListener('input', function (e) {
    const input = e.target;
    if (!input || !input.closest) return;
    const search = input.closest('[data-search]');
    if (!search) return;
    state.search[search.getAttribute('data-search')] = input.value;
    softRender();
  });

  document.addEventListener('change', function (e) {
    const el = e.target;
    if (!el || !el.matches) return;
    if (el.id === 'cmpFy') {
      state.fy = el.value; normalizeRangeToFy(); bumpEngine(); saveState(); renderPage(); return;
    }
    if (el.id === 'cmpYears') {
      state.compareYears = el.checked; saveState(); renderPage(); return;
    }
    if (el.matches('[data-cmp-month]')) {
      if (el.getAttribute('data-cmp-month') === 'from') state.from = el.value; else state.to = el.value;
      if (state.from > state.to) { if (el.getAttribute('data-cmp-month') === 'from') state.to = state.from; else state.from = state.to; }
      bumpEngine(); saveState(); renderPage(); return;
    }
    if (el.id === 'cmpQuarter') {
      state.quarter = el.value; bumpEngine(); saveState(); renderPage(); return;
    }
    if (el.id === 'cmpMetric') {
      state.metric = el.value; saveState(); renderPage(); return;
    }
    if (el.id === 'yoyMode') {
      state.yoyMode = el.value;
      state.comparePrev = state.yoyMode !== 'off';
      if (state.yoyMode === 'yoy' && state.yoyScope === 'custom') state.yoyScope = 'month';
      if (state.yoyMode === 'custom') {
        state.compareFrom = shiftMonthKey(state.from || state.yoyMonth, -1);
        state.compareTo = shiftMonthKey(state.to || state.yoyMonth, -1);
      }
      ensureYoyState(); saveState(); renderPage(); return;
    }
    if (el.id === 'yoyMonth') {
      state.yoyMonth = el.value; state.to = el.value;
      ensureYoyState(); saveState(); renderPage(); return;
    }
    if (el.id === 'yoyFrom') {
      state.from = el.value; if (state.to < state.from) state.to = state.from;
      saveState(); renderPage(); return;
    }
    if (el.id === 'yoyTo') {
      state.to = el.value; if (state.to < state.from) state.from = state.to;
      saveState(); renderPage(); return;
    }
    if (el.id === 'yoyCompareFrom') {
      state.compareFrom = el.value; if (state.compareTo < state.compareFrom) state.compareTo = state.compareFrom;
      saveState(); renderPage(); return;
    }
    if (el.id === 'yoyCompareTo') {
      state.compareTo = el.value; if (state.compareTo < state.compareFrom) state.compareFrom = state.compareTo;
      saveState(); renderPage(); return;
    }
    if (el.id === 'yoyMetric') {
      state.metric = el.value; saveState(); renderPage(); return;
    }
    if (el.id === 'yoyAllApps') {
      state.yoyAllApps = el.checked; saveState(); renderPage(); return;
    }
    if (el.id === 'detailAppSelect') {
      state.detailApp = el.value; saveState(); renderPage(); return;
    }
    if (el.id === 'trendMetric') {
      state.trendMetric = el.value; saveState(); renderPage(); return;
    }
    if (el.id === 'rideBaselineToggle') {
      state.rideBaseline = el.checked; saveState(); renderPage(); return;
    }
    if (el.matches('[data-map-line]')) {
      if (!hasPerm('manage_mapping')) { el.value = state.mapping[el.getAttribute('data-map-line')] || ''; toast('Permission denied', 'Requires Manage mapping permission.', 'bad'); return; }
      const line = el.getAttribute('data-map-line');
      const value = el.value;
      const before = state.mapping[line] || '';
      if (before === value) return;
      if (value) state.mapping[line] = value; else delete state.mapping[line];
      saveMapping(); bumpEngine(); renderPage();
      toast(value ? 'Line mapped' : 'Line returned to shared bucket', line + (value ? ' → ' + value : ''), 'ok', 2800);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target;
    if (!target || !target.closest) return;
    const drill = target.closest('[data-drill]');
    if (drill) { e.preventDefault(); openDrill(drill.getAttribute('data-drill')); return; }
    const sortEl = target.closest('[data-sort-table]');
    if (sortEl) { e.preventDefault(); sortEl.click(); }
  });
}

/* --------------------------------------------------------------------------
   25. Live Google Sheet connection
   -------------------------------------------------------------------------- */
function gasAvailable() {
  try { return typeof google !== 'undefined' && google.script && google.script.run; } catch (e) { return false; }
}
function apiMode() {
  if (connection.mode === 'gas') return gasAvailable() ? 'gas' : (connection.url ? 'url' : 'none');
  if (connection.mode === 'url') return connection.url ? 'url' : 'none';
  if (gasAvailable()) return 'gas';
  if (connection.url) return 'url';
  return 'none';
}
function endpointUrl() {
  const u = (connection.url || '').trim();
  return /^https?:\/\//i.test(u) ? u : '';
}
function qs(params) {
  return Object.keys(params).filter(function (k) { return params[k] !== '' && params[k] != null; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
}
function gasCall(fn, args, ms) {
  return new Promise(function (resolve, reject) {
    if (!gasAvailable()) { reject(new Error('Apps Script host is not available')); return; }
    let done = false;
    const timer = setTimeout(function () { if (!done) { done = true; reject(new Error('Apps Script call timed out')); } }, ms || 30000);
    const finish = function (err, value) {
      if (done) return;
      done = true; clearTimeout(timer);
      if (err) reject(err instanceof Error ? err : new Error(String(err && err.message || err || 'Apps Script error')));
      else resolve(value);
    };
    try {
      google.script.run.withSuccessHandler(function (v) { finish(null, v); })
        .withFailureHandler(function (err) { finish(err); })[fn].apply(null, args || []);
    } catch (err) { finish(err); }
  });
}
async function fetchJson(url, ms) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms || 18000) : null;
  try {
    const res = await fetch(url, { method: 'GET', cache: 'no-store', redirect: 'follow', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status + (res.status === 401 ? ' — deploy access is restricted' : ''));
      err.noJsonp = true;
      throw err;
    }
    const text = await res.text();
    let parsed;
    try { parsed = JSON.parse(text); }
    catch (e) {
      const err = new Error('The web app returned HTML instead of JSON. Check the /exec URL and access settings.');
      err.noJsonp = true;
      throw err;
    }
    return parsed;
  } finally { if (timer) clearTimeout(timer); }
}
function jsonp(url, ms) {
  return new Promise(function (resolve, reject) {
    const name = '__nitra_jsonp_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
    const script = document.createElement('script');
    let done = false;
    const timer = setTimeout(function () { cleanup(new Error('JSONP request timed out')); }, ms || 18000);
    function cleanup(err) {
      if (done) return;
      done = true; clearTimeout(timer);
      try { delete window[name]; } catch (e) { window[name] = undefined; }
      if (script.parentNode) script.parentNode.removeChild(script);
      if (err) reject(err);
    }
    window[name] = function (data) { cleanup(null); resolve(data); };
    script.onerror = function () { cleanup(new Error('JSONP request failed')); };
    script.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'callback=' + encodeURIComponent(name);
    document.head.appendChild(script);
  });
}
function unwrapResponse(res) {
  if (res == null) throw new Error('The web app returned an empty response');
  if (typeof res === 'string') {
    try { res = JSON.parse(res); } catch (e) { const err = new Error('The web app returned unexpected text'); err.noJsonp = true; throw err; }
  }
  if (res.error) { const err = new Error(res.error); err.noJsonp = true; throw err; }
  if (res.ok === false) { const err = new Error(res.message || 'The web app reported an error'); err.noJsonp = true; throw err; }
  return res;
}
async function checkVersionRemote(mode) {
  const idToken = typeof getAuthIdToken === 'function' ? getAuthIdToken() : '';
  const sv = typeof getSessionVersion === 'function' ? getSessionVersion() : '';
  if (mode === 'gas') return unwrapResponse(await gasCall('getVersion', [{ idToken, token: connection.token || '', sv }], 15000));
  const url = endpointUrl();
  if (!url) throw new Error('No Apps Script web app URL is configured');
  const query = qs({ check: '1', token: connection.token || '', idToken: idToken, sv: sv });
  try {
    return unwrapResponse(await fetchJson(url + '?' + query, 15000));
  } catch (err) {
    if (err && err.noJsonp) throw err;
    return unwrapResponse(await jsonp(url + '?' + query, 15000));
  }
}
async function fetchFullRemote(mode) {
  const idToken = typeof getAuthIdToken === 'function' ? getAuthIdToken() : '';
  const sv = typeof getSessionVersion === 'function' ? getSessionVersion() : '';
  if (mode === 'gas') return unwrapResponse(await gasCall('getData', [{ idToken, token: connection.token || '', sv }], 45000));
  const url = endpointUrl();
  if (!url) throw new Error('No Apps Script web app URL is configured');
  const query = qs({ token: connection.token || '', idToken: idToken, sv: sv, full: '1', t: String(Date.now()) });
  try {
    return unwrapResponse(await fetchJson(url + '?' + query, 45000));
  } catch (err) {
    if (err && err.noJsonp) throw err;
    return unwrapResponse(await jsonp(url + '?' + query, 45000));
  }
}
function companyTotals(data) {
  if (!data || !data.months) return null;
  let revenue = 0, expenses = 0;
  Object.keys(data.months).forEach(function (k) {
    revenue += Number(data.months[k].totalRevenue) || 0;
    expenses += Number(data.months[k].totalExpenses) || 0;
  });
  return { revenue: revenue, expenses: expenses, profit: revenue - expenses };
}
function saveLastGood(data, iso) {
  try {
    localStorage.setItem(LS.lastGood, JSON.stringify({ savedAt: iso || new Date().toISOString(), data: data }));
  } catch (e) {
    try { localStorage.removeItem(LS.lastGood); } catch (err) {}
  }
}
function restoreSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS.lastGood) || 'null');
    if (!raw || !raw.data) return null;
    return { data: normalizeSnapshot(raw.data), savedAt: raw.savedAt || raw.data.meta && raw.data.meta.generatedAt || '' };
  } catch (e) { return null; }
}
function applyLive(payload, origin, manual) {
  const previous = companyTotals(DS.data);
  const raw = payload && (payload.data || payload);
  if (!raw || (!raw.meta && !raw.months)) throw new Error('The live payload has no month data');
  const norm = normalizeSnapshot(raw);
  const next = companyTotals(norm);
  if (!next) throw new Error('The live payload could not be normalized');
  DS.data = norm;
  DS.source = 'live';
  DS.sourceLabel = origin === 'gas' ? 'Google Sheet (Apps Script)' : 'Google Sheet (live)';
  DS.version = payload.version || norm.meta.version || ('live-' + Date.now());
  norm.meta.version = DS.version;
  DS.lastUpdated = payload.lastUpdated || norm.meta.generatedAt || new Date().toISOString();
  DS.online = true;
  DS.failures = 0;
  DS.nextAttempt = 0;
  DS.quality = norm.quality || DS.quality;
  bumpEngine();
  saveLastGood(norm, DS.lastUpdated);
  try { applyFiltersToUI(); } catch (e) {}
  const activeEl = document.activeElement;
  const editingSettings = !manual && activeEl && activeEl.closest && activeEl.closest('#page-settings') && /INPUT|SELECT|TEXTAREA/.test(activeEl.tagName);
  if (!editingSettings) renderPage();
  setStatus('live', 'Live', shortTime(DS.lastUpdated));
  let summary = 'Revenue ' + money(next.revenue) + ' · Net ' + money(next.profit) + ' (' + pct(next.revenue ? next.profit / next.revenue * 100 : null) + ')';
  if (previous && Math.abs(previous.revenue - next.revenue) > 0.5) {
    const ch = (next.revenue - previous.revenue) / Math.abs(previous.revenue || 1) * 100;
    summary += ' · revenue ' + signedPct(ch, 1) + ' vs previous view';
  }
  const toastTitle = payload.updatedBy ? ('Updated by ' + payload.updatedBy) : 'Updated from Google Sheet';
  toast(toastTitle, summary, 'ok', 7000);
  if (manual) console.info('[Nithra] live apply', DS.version, summary);
}
function handlePollError(err, manual) {
  DS.failures += 1;
  const wait = Math.min(300, Math.max(15, Number(connection.interval) || 15) * Math.pow(2, Math.min(DS.failures - 1, 5)));
  DS.nextAttempt = Date.now() + wait * 1000;
  DS.online = false;
  setStatus('offline', 'Offline', '');
  console.warn('[Nithra] live check failed', err);
  if (manual) toast('Live check failed', (err && err.message ? err.message : 'Unknown error') + ' — still showing ' + DS.sourceLabel + '.', 'warn', 8000);
}
async function poll(manual) {
  const mode = apiMode();
  if (mode === 'none') {
    if (manual) toast('No live source connected', 'Open Settings, deploy Code.gs as a web app and paste the /exec URL.', 'warn', 6500);
    return;
  }
  if (!manual && DS.failures && Date.now() < DS.nextAttempt) return;
  if (DS.busy) return;
  const gen = DS.generation || 0;
  DS.busy = true;
  setStatus('refreshing', 'Checking…', '');
  try {
    const meta = await checkVersionRemote(mode);
    if (gen !== (DS.generation || 0)) return;
    DS.lastCheckAt = Date.now();
    if (meta.data && (meta.data.months || meta.data.meta)) {
      applyLive(meta, mode, manual);
      return;
    }
    const remoteVersion = meta.version || meta.updated || '';
    if (remoteVersion && remoteVersion !== DS.version) {
      const payload = await fetchFullRemote(mode);
      if (gen !== (DS.generation || 0)) return;
      applyLive(payload, mode, manual);
    } else {
      DS.online = true;
      DS.failures = 0;
      if (DS.source === 'saved') {
        DS.source = 'live';
        DS.sourceLabel = mode === 'gas' ? 'Google Sheet (Apps Script)' : 'Google Sheet (live)';
      }
      DS.lastUpdated = meta.lastUpdated || DS.lastUpdated;
      setStatus('live', 'Live', shortTime(DS.lastUpdated));
      if (manual) toast('Up to date', 'No changes in the Google Sheet since the last load.', 'ok', 3200);
    }
  } catch (err) {
    if (gen !== (DS.generation || 0)) return;
    handlePollError(err, manual);
  } finally {
    DS.busy = false;
  }
}
function startPolling(immediate) {
  stopPolling();
  if (apiMode() === 'none') return;
  if (immediate) poll(false);
  else DS.bootTimer = setTimeout(function () { poll(false); }, 1600);
  const secs = Number(connection.interval) || 0;
  if (secs > 0) {
    DS.timer = setInterval(function () {
      if (document.hidden) return;
      poll(false);
    }, secs * 1000);
  }
}
function stopPolling() {
  DS.generation = (DS.generation || 0) + 1;
  if (DS.timer) { clearInterval(DS.timer); DS.timer = null; }
  if (DS.bootTimer) { clearTimeout(DS.bootTimer); DS.bootTimer = null; }
}
function refreshNow(manual) {
  if (apiMode() === 'none') {
    if (manual) toast('Snapshot mode', 'Connect a deployed Apps Script web app in Settings for live data.', 'info', 4500);
    return;
  }
  poll(manual);
}

/* --------------------------------------------------------------------------
   26. Excel upload (SheetJS) — mirrors the Python snapshot parser
   -------------------------------------------------------------------------- */
const XL_APPNORM = {
  'tamil-job': 'Tamil Job', 'tamil job': 'Tamil Job', 'tamil-matrimony': 'Tamil Matrimony', 'tamil matrimony': 'Tamil Matrimony',
  'nithra tamil calendar': 'Nithra Tamil Calendar', 'tamil calendar': 'Nithra Tamil Calendar',
  'telugu job': 'Telugu Job', 'homam': 'Homam', 'nithra people': 'Nithra People', 'diya store': 'Diya Store',
  'diya store retail': 'Diya Store Retail', 'ncs': 'NCS', 'nithra ride': 'Nithra Ride',
  'nithra bhoomi': 'Nithra Bhoomi', 'other revenue': 'Other Revenue', 'others': 'Other Revenue'
};
const XL_REVMAP = {
  'services revenue': 'Services Revenue', 'pdf sales': 'PDF Sales', 'astrology': 'Astrology', 'vdo ai': 'VDO-AI',
  'magic bid': 'Magic Bid', 'appilovin': 'Appilovin', 'unity ads': 'Unity Ads', 'google ads remove': 'Google Ads Remove',
  'any mind or any manager': 'Any Mind / Any Manager', 'any mind any manager': 'Any Mind / Any Manager',
  'diya stores retails': 'Diya Retail', 'diya stores online cod': 'Diya Online / COD', 'book sales': 'Book Sales'
};
const XL_EXPMAP = {
  'team staff salary': 'Salary', 'developer salary nithra people': 'Developer Salary', 'consulting fees': 'Consulting Fees',
  'inter team staff salary': 'Inter Team Salary', 'staff sales incentive': 'Incentive', 'camp expenses': 'Camp',
  'advertisement fb': 'FB Ads', 'advertisement google ad words': 'Google Ads', 'advertisement others': 'Other Ads',
  'advertisement whatsapp': 'WhatsApp Ads', 'advertisement whatsapp facebook': 'WhatsApp Ads', 'advertisement msg 91': 'MSG-91',
  'promotion': 'Promotion', 'promotion voice': 'Promotion', 'promotion business activities': 'Promotion', 'promotion data purchase': 'Data Purchase',
  'deprecation laptop mobile': 'Depreciation', 'google cloud': 'Google Cloud', 'office rent': 'Rent',
  'franchise commission': 'Franchise Commission', 'staffwelfare': 'Staff Welfare', 'gst filing charges': 'GST Filing',
  'pooja exp': 'Pooja', 'mobile recharge': 'Mobile Recharge', 'printing stationery': 'Printing & Stationery',
  'traveling exp': 'Travel', 'mobile repair maintenance': 'Mobile Repair', 'mobile phone accessories': 'Mobile Accessories',
  'membership subscription': 'Membership', 'staff seminar exp': 'Staff Seminar', 'staff seminar expenses': 'Staff Seminar',
  'staff training exp yercaud': 'Staff Training', 'flock': 'Flock', 'adobe creative cloud 195100 12': 'Adobe CC',
  'software license': 'Software License', 'application development': 'Application Development', 'sms charges': 'SMS Charges',
  'office r m': 'Office R/M', 'office exp': 'Office Exp', 'function exp': 'Function', 'function expenses': 'Function',
  'function expenses diwali sweets little': 'Function', 'electrical repair maintenance': 'Electrical Repair',
  'computer repair maintenance': 'Computer Repair', 'computer r m': 'Computer Repair', 'vechile fuel exp': 'Vehicle Fuel',
  'computer accessories': 'Computer Accessories', 'payment gateway': 'Payment Gateway', 'internet charges': 'Internet Charges',
  'ennaxa astrology': 'Ennaxa Astrology', 'eb charges': 'EB Charges', 'commission charges': 'Commission Charges',
  'homam iyer': 'Homam Iyer', 'homam general expenses': 'Homam General', 'aws expenses': 'AWS', 'book purchased': 'Book Purchased',
  'frieght charges': 'Freight', 'postal charges': 'Postal', 'vechile maintenance': 'Vehicle Maintenance',
  'vechile insurance': 'Vehicle Insurance', 'vechile insurance tn34f3025 44805 12': 'Vehicle Insurance',
  'ride insurance': 'Ride Insurance', 'purchase of biometric': 'Purchase of Biometric', 'diya return': 'Diya Return',
  'book diya return': 'Diya Return', 'purchase of materials': 'Purchase of Materials', 'staff insurance': 'Staff Insurance',
  'staff medical expenses': 'Staff Medical', 'bank charges': 'Bank Charges', 'bank interest': 'Bank Interest',
  'stock interest': 'Stock Interest', 'laptop rent exp': 'Laptop Rent'
};
const XL_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const XL_MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const XL_CHECKS = { revenue: 275204440.52, expenses: 241163995.10, profit: 34040445.42, profitPct: 12.37 };

function xlNa(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function xlNum(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  if (v == null || v === '') return 0;
  const n = Number(String(v).replace(/[,\s₹]/g, ''));
  return isFinite(n) ? n : 0;
}
function xlRound(v, d) { const f = Math.pow(10, d == null ? 2 : d); return Math.round((Number(v) || 0) * f) / f; }
function xlMonthInfo(name) {
  const m = /^([A-Za-z]+)[\s\-_/]*(\d{2,4})$/.exec(String(name || '').trim());
  if (!m) return null;
  const mon = XL_MONTHS[m[1].toLowerCase().slice(0, 3)];
  if (!mon) return null;
  let year = Number(m[2]);
  if (year < 100) year += 2000;
  if (year < 2000 || year > 2100) return null;
  const key = year + '-' + String(mon).padStart(2, '0');
  return { key: key, label: XL_MONTH_LABELS[mon - 1] + '-' + String(year).slice(2), sheet: name, days: new Date(year, mon, 0).getDate() };
}
function xlHeaderMap(row, sheet, unknownApps) {
  const map = {}; let total = null; let labelCol = 0;
  for (let c = 0; c < row.length; c++) {
    const raw = row[c];
    const n = xlNa(raw);
    if (!n) continue;
    if (n === 'particulars' && c === row.findIndex(function (x) { return xlNa(x) === 'particulars'; })) labelCol = c;
    else if (n === 'total') total = c;
    else if (XL_APPNORM[n]) map[c] = XL_APPNORM[n];
    else if (c > labelCol && unknownApps) unknownApps.push(sheet + ': unknown column "' + String(raw).trim() + '"');
  }
  return { map: map, total: total, labelCol: labelCol };
}
function xlBlock(rows, headerRow, header, kind, sheet, warnings, unknownLines) {
  const lines = {}; let total = null; let totalRow = -1;
  for (let i = headerRow + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const label = row[header.labelCol];
    if (label == null || String(label).trim() === '') continue;
    const n = xlNa(label);
    if (n === 'total') {
      totalRow = i;
      total = header.total != null ? xlNum(row[header.total]) : null;
      break;
    }
    if (n.indexOf('operational profit') === 0) break;
    let canon = kind === 'rev' ? XL_REVMAP[n] : XL_EXPMAP[n];
    if (!canon) {
      canon = String(label).trim();
      warnings.push(sheet + ': unmapped ' + (kind === 'rev' ? 'revenue' : 'expense') + ' line "' + canon + '"');
      if (unknownLines) unknownLines.push(sheet + ': ' + canon);
    }
    Object.keys(header.map).forEach(function (ci) {
      const app = header.map[ci];
      const v = xlNum(row[ci]);
      if (!v) return;
      if (!lines[app]) lines[app] = {};
      lines[app][canon] = xlRound((lines[app][canon] || 0) + v);
    });
  }
  if (total == null) total = xlRound(sum(Object.keys(lines).map(function (app) { return sum(Object.keys(lines[app]).map(function (l) { return lines[app][l]; })); })));
  return { lines: lines, total: total, totalRow: totalRow };
}
function parseWorkbookSheetJS(wb, fileName) {
  if (typeof XLSX === 'undefined') throw new Error('The Excel parser (SheetJS) did not load');
  const warnings = [];
  const unknownApps = [];
  const unknownLines = [];
  const months = {};
  const monthMeta = [];
  const allMonthKeys = {};
  const APPS_LIST = APPS.slice();
  let rideBaseline = [];
  wb.SheetNames.forEach(function (sheetName) {
    const info = xlMonthInfo(sheetName);
    if (info) {
      const ws = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
      const headers = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i] || [];
        for (let c = 0; c < Math.min(row.length, 3); c++) {
          if (xlNa(row[c]) === 'particulars') { headers.push({ row: i, col: c }); break; }
        }
      }
      if (headers.length < 2) {
        warnings.push(sheetName + ': could not find both Income and Expenses "Particulars" headers — skipped');
        return;
      }
      const incH = { row: headers[0].row };
      const expH = { row: headers[1].row };
      const incHeader = xlHeaderMap(rows[incH.row] || [], sheetName, unknownApps);
      const expHeader = xlHeaderMap(rows[expH.row] || [], sheetName, unknownApps);
      incH.map = incHeader.map; incH.total = incHeader.total; incH.labelCol = headers[0].col != null ? headers[0].col : incHeader.labelCol;
      expH.map = expHeader.map; expH.total = expHeader.total; expH.labelCol = headers[1].col != null ? headers[1].col : expHeader.labelCol;
      const inc = xlBlock(rows, incH.row, incH, 'rev', sheetName, warnings, unknownLines);
      const exp = xlBlock(rows, expH.row, expH, 'exp', sheetName, warnings, unknownLines);
      const hc = {};
      let hcTotal = 0;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i] || [];
        const rowLabel = xlNa(row[incH.labelCol]) || xlNa(row[0]);
        if (rowLabel.indexOf('per employee revenue') !== 0) continue;
        Object.keys(incH.map).forEach(function (ci) {
          const app = incH.map[ci];
          let denominator = null;
          try {
            const cell = ws[XLSX.utils.encode_cell({ r: i, c: Number(ci) })];
            const formula = cell && cell.f ? String(cell.f) : '';
            const mm = /\/\s*([0-9.]+)\s*$/.exec(formula);
            if (mm) denominator = parseFloat(mm[1]);
          } catch (e) {}
          if (!denominator) {
            const perEmp = xlNum(row[ci]);
            const rev = xlNum((inc.lines[app] && sum(Object.keys(inc.lines[app]).map(function (l) { return inc.lines[app][l]; }))) || 0);
            if (perEmp > 0 && rev > 0) denominator = rev / perEmp;
          }
          if (denominator) hc[app] = Math.round(denominator);
        });
        if (incH.total != null) {
          let denom = null;
          try {
            const cell = ws[XLSX.utils.encode_cell({ r: i, c: Number(incH.total) })];
            const mm = /\/\s*([0-9.]+)\s*$/.exec(cell && cell.f ? String(cell.f) : '');
            if (mm) denom = parseFloat(mm[1]);
          } catch (e) {}
          if (denom) hcTotal = Math.round(denom);
        }
        break;
      }
      if (!hcTotal) hcTotal = sum(Object.keys(hc).map(function (a) { return hc[a]; }));
      const apps = {};
      let sumRev = 0, sumExp = 0;
      APPS_LIST.forEach(function (app) {
        const present = Object.keys(incH.map).some(function (ci) { return incH.map[ci] === app; });
        const revLines = inc.lines[app] || {};
        const expLines = exp.lines[app] || {};
        const revenue = xlRound(sum(Object.keys(revLines).map(function (l) { return revLines[l]; })));
        const expenses = xlRound(sum(Object.keys(expLines).map(function (l) { return expLines[l]; })));
        const profit = xlRound(revenue - expenses);
        if (!present && app !== OTHER) warnings.push(sheetName + ': ' + app + ' column missing — treated as 0');
        if (inc.totalRow >= 0 && present) {
          const ci = Object.keys(incH.map).find(function (c) { return incH.map[c] === app; });
          const sheetRev = ci != null ? xlNum((rows[inc.totalRow] || [])[ci]) : revenue;
          if (Math.abs(revenue - sheetRev) > 1) warnings.push(sheetName + '/' + app + ': revenue lines ' + revenue.toFixed(2) + ' vs Total ' + sheetRev.toFixed(2));
        }
        if (exp.totalRow >= 0) {
          const ci = Object.keys(expH.map).find(function (c) { return expH.map[c] === app; });
          if (ci != null) {
            const sheetExp = xlNum((rows[exp.totalRow] || [])[ci]);
            if (Math.abs(expenses - sheetExp) > 1) warnings.push(sheetName + '/' + app + ': expense lines ' + expenses.toFixed(2) + ' vs Total ' + sheetExp.toFixed(2));
          }
        }
        if (revenue === 0 && expenses > 0 && app !== OTHER) warnings.push(sheetName + '/' + app + ': zero revenue with expenses');
        sumRev += revenue; sumExp += expenses;
        apps[app] = {
          revenue: revenue, expenses: expenses, profit: profit,
          profitPct: revenue ? xlRound(profit / revenue * 100) : null,
          headcount: hc[app] || 0, revLines: revLines, expLines: expLines, columnMissing: !present
        };
      });
      const totalRevenue = inc.total != null ? xlRound(inc.total) : xlRound(sumRev);
      const totalExpenses = exp.total != null ? xlRound(exp.total) : xlRound(sumExp);
      if (Math.abs(totalRevenue - sumRev) > 1) warnings.push(sheetName + ': Total revenue ' + totalRevenue.toFixed(2) + ' vs sum apps ' + xlRound(sumRev).toFixed(2));
      if (Math.abs(totalExpenses - sumExp) > 1) warnings.push(sheetName + ': Total expenses ' + totalExpenses.toFixed(2) + ' vs sum apps ' + xlRound(sumExp).toFixed(2));
      months[info.key] = {
        label: info.label, sheet: sheetName, days: info.days,
        totalRevenue: totalRevenue, totalExpenses: totalExpenses,
        netProfit: xlRound(totalRevenue - totalExpenses),
        profitPct: totalRevenue ? xlRound((totalRevenue - totalExpenses) / totalRevenue * 100) : null,
        totalHeadcount: hcTotal || sum(APPS_LIST.map(function (a) { return apps[a].headcount; })),
        apps: apps
      };
      monthMeta.push({ key: info.key, label: info.label, sheet: sheetName, days: info.days });
      allMonthKeys[info.key] = true;
    } else if (xlNa(sheetName) === 'ride') {
      try {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null, blankrows: true });
        if (rows.length > 68) {
          ['Jan-26', 'Feb-26', 'Mar-26'].forEach(function (label, idx) {
            const rev = xlNum((rows[4] || [])[idx + 1]);
            const exp = xlNum((rows[67] || [])[idx + 1]);
            if (rev || exp) rideBaseline.push({ label: label, revenue: rev, expenses: exp, profit: xlRound(rev - exp), profitPct: rev ? xlRound((rev - exp) / rev * 100) : null });
          });
        }
      } catch (e) {}
    }
  });
  monthMeta.sort(function (a, b) { return a.key.localeCompare(b.key); });
  if (!monthMeta.length) throw new Error('No month tabs were recognised. Name tabs like Apr-26, May-26 …');
  const allMap = {};
  monthMeta.forEach(function (m) {
    const fy = fyOf(m.key);
    fyMonths(fy).forEach(function (k) {
      if (!allMap[k]) {
        const p = k.split('-');
        const mm = Number(p[1]); const yy = Number(p[0]);
        allMap[k] = { key: k, label: XL_MONTH_LABELS[mm - 1] + '-' + String(yy).slice(2), days: new Date(yy, mm, 0).getDate(), reported: false };
      }
    });
    if (allMap[m.key]) allMap[m.key].reported = true;
  });
  const allMonths = Object.keys(allMap).sort().map(function (k) { return allMap[k]; });
  const keys = Object.keys(months).sort();
  const latestFy = fyOf(keys[keys.length - 1]);
  const ytdKeys = keys.filter(function (k) { return fyOf(k) === latestFy; });
  const ytd = { revenue: 0, expenses: 0 };
  ytdKeys.forEach(function (k) { ytd.revenue += months[k].totalRevenue; ytd.expenses += months[k].totalExpenses; });
  ytd.revenue = xlRound(ytd.revenue); ytd.expenses = xlRound(ytd.expenses);
  ytd.profit = xlRound(ytd.revenue - ytd.expenses);
  ytd.profitPct = ytd.revenue ? xlRound(ytd.profit / ytd.revenue * 100) : null;
  const coversChecks = keys.length === 8 && keys[0] === '2026-04' && keys[keys.length - 1] === '2026-11';
  const meta = {
    title: 'App-wise Profit & Loss Comparison', company: 'Nithra', fy: latestFy, currency: 'INR',
    version: 'upload-' + Date.now(), generatedAt: new Date().toISOString(), sourceFile: fileName,
    apps: APPS_LIST, revLines: REV_LINES, expLines: EXP_LINES,
    months: monthMeta, allMonths: allMonths,
    checks: coversChecks ? XL_CHECKS : null
  };
  return { meta: meta, months: months, ytd: ytd, rideBaseline: rideBaseline, warnings: uniq(warnings), quality: { unknownApps: uniq(unknownApps), unknownLines: uniq(unknownLines), sheets: monthMeta.map(function (m) { return m.sheet; }) } };
}
async function handleExcelUpload(file) {
  if (!file) return;
  if (typeof XLSX === 'undefined') { toast('Excel parser unavailable', 'SheetJS did not load. Check the CDN or your network.', 'bad'); return; }
  try {
    $('#uploadNote') && ($('#uploadNote').innerHTML = 'Reading <b>' + esc(file.name) + '</b>…');
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellFormula: true, cellNF: false });
    const parsed = parseWorkbookSheetJS(wb, file.name);
    const wasPolling = !!DS.timer;
    stopPolling();
    DS.data = normalizeSnapshot(parsed);
    DS.quality = parsed.quality || { unknownApps:[], unknownLines:[], sheets:[] };
    DS.source = 'excel';
    DS.sourceLabel = file.name;
    DS.version = DS.data.meta.version;
    DS.lastUpdated = DS.data.meta.generatedAt;
    DS.online = false;
    bumpEngine();
    normalizeRangeToFy();
    applyFiltersToUI();
    renderPage();
    setStatus('snapshot', 'Excel upload', shortTime(DS.lastUpdated));
    const ytd = parsed.ytd;
    toast('Workbook loaded', parsed.meta.months.length + ' months · revenue ' + money(ytd.revenue) + ' · net ' + money(ytd.profit) + (wasPolling ? ' · live polling paused' : ''), 'ok', 6500);
  } catch (err) {
    console.error(err);
    toast('Could not read the workbook', err.message || 'Unknown error', 'bad', 8000);
    if ($('#uploadNote')) $('#uploadNote').textContent = 'Upload failed — the current data is unchanged.';
  }
}

/* --------------------------------------------------------------------------
   27. Boot
   -------------------------------------------------------------------------- */
function hideBootScreen() {
  const boot = $('#bootScreen');
  if (!boot) return;
  boot.classList.add('gone');
  setTimeout(function () { if (boot.parentNode) boot.remove(); }, 500);
}
try {
  Object.assign(window.__NITRA__, {
    handleExcelUpload: handleExcelUpload,
    parseWorkbookSheetJS: parseWorkbookSheetJS,
    refreshNow: refreshNow,
    poll: poll,
    applyPreset: applyPreset,
    openDrill: openDrill
  });
} catch (e) {}
function init() {
  let snapshot = null;
  try { snapshot = normalizeSnapshot(window.SNAPSHOT); }
  catch (e) { console.error('Snapshot failed', e); }
  if (!snapshot) {
    snapshot = {
      meta: { apps: APPS, revLines: REV_LINES, expLines: EXP_LINES, months: [], allMonths: [], version: 'empty' },
      months: {}, ytd: null, rideBaseline: [], warnings: ['The built-in snapshot could not be read.']
    };
  }
  DS.data = snapshot;
  DS.source = 'snapshot';
  DS.sourceLabel = 'Excel snapshot';
  DS.version = snapshot.meta.version;
  DS.lastUpdated = snapshot.meta.generatedAt || '';
  DS.status = 'snapshot';

  const saved = restoreSaved();
  if (saved && (connection.url || gasAvailable())) {
    DS.data = saved.data;
    DS.source = 'saved';
    DS.sourceLabel = 'Saved live response';
    DS.version = saved.data.meta.version || saved.savedAt;
    DS.lastUpdated = saved.savedAt;
    DS.status = 'saved';
  }

  try {
    if (typeof initAuth === 'function') initAuth();
    buildShell();
    bindDelegates();
  } catch (e) {
    console.error('Shell failed', e);
    $('#pageRoot').innerHTML = '<div class="card card-pad"><div class="callout bad"><strong>The dashboard shell could not start.</strong><br>' + esc(e.message) + '</div></div>';
    hideBootScreen();
    return;
  }

  const hash = (location.hash || '').replace(/^#/, '');
  if (PAGE_DEFS.some(function (p) { return p.id === hash; })) state.page = hash;
  if (!PAGE_DEFS.some(function (p) { return p.id === state.page; })) state.page = 'overview';

  try { syncAppButton(); } catch (e) {}
  setStatus(DS.status === 'saved' ? 'saved' : 'snapshot', DS.status === 'saved' ? 'Saved copy' : 'Snapshot', DS.lastUpdated ? shortTime(DS.lastUpdated) : '');
  try { renderPage(); }
  catch (e) {
    console.error('First render failed', e);
    $('#pageRoot').innerHTML = '<section class="page-section active"><div class="card card-pad"><div class="callout bad"><strong>Could not render the dashboard.</strong><br>' + esc(e.message) + '</div></div></section>';
  }
  hideBootScreen();

  if (typeof Chart === 'undefined') toast('Charts unavailable', 'Chart.js did not load. Tables and totals still work; check the CDN connection.', 'warn', 9000);

  if (typeof AUTH !== 'undefined' && AUTH.user && AUTH.mode !== 'demo') startPolling(false);
  setInterval(function () {
    if ((DS.status === 'live' || DS.status === 'saved') && DS.lastUpdated) {
      const t = $('#statusTime');
      if (t) t.textContent = shortTime(DS.lastUpdated);
    }
  }, 60000);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && DS.timer) poll(false);
  });

  console.info('[Nithra] App-wise P&L ready · ' + Object.keys(DS.data.months).length + ' months · ' + DS.sourceLabel);
}
