/* --------------------------------------------------------------------------
   7. Chart.js helpers
   -------------------------------------------------------------------------- */
const charts = new Map();
function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function themeCharts() {
  if (typeof Chart === 'undefined') return;
  Chart.defaults.font.family = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
  Chart.defaults.font.size = 10;
  Chart.defaults.color = cssVar('--chart-label');
  Chart.defaults.borderColor = cssVar('--chart-grid');
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.legend.labels.boxHeight = 8;
  Chart.defaults.plugins.legend.labels.padding = 12;
  Chart.defaults.plugins.legend.labels.color = cssVar('--text2');
  Chart.defaults.plugins.tooltip.backgroundColor = cssVar('--surface');
  Chart.defaults.plugins.tooltip.titleColor = cssVar('--text');
  Chart.defaults.plugins.tooltip.bodyColor = cssVar('--text2');
  Chart.defaults.plugins.tooltip.borderColor = cssVar('--border2');
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.displayColors = true;
  Chart.defaults.plugins.tooltip.boxPadding = 4;
}
function destroyCharts(prefix) {
  charts.forEach((c, id) => {
    if (!prefix || id.indexOf(prefix) === 0) { try { c.destroy(); } catch (e) {} charts.delete(id); }
  });
}
function mkChart(id, config) {
  const el = document.getElementById(id);
  if (!el || typeof Chart === 'undefined') return null;
  if (charts.has(id)) { try { charts.get(id).destroy(); } catch (e) {} charts.delete(id); }
  const c = new Chart(el, config);
  charts.set(id, c);
  return c;
}
function baseOptions(o) {
  o = o || {};
  const isPct = !!o.pct;
  return {
    responsive:true, maintainAspectRatio:false,
    animation:{ duration:480, easing:'easeOutQuart' },
    interaction:{ mode:o.interaction || 'index', intersect:false },
    layout:{ padding:{ top:4, right:4 } },
    plugins:{
      legend:{ display:o.legend !== false, position:o.legendPosition || 'bottom', labels:{ usePointStyle:true, boxWidth:8, padding:11, font:{ size:10 } } },
      tooltip:{
        mode:o.tooltipMode || 'index', intersect:false,
        callbacks:{
          label:function (ctx) {
            const v = ctx.parsed && ctx.parsed.y != null ? ctx.parsed.y : (ctx.parsed && ctx.parsed.x != null ? ctx.parsed.x : ctx.parsed);
            const label = ctx.dataset.label ? ctx.dataset.label + ': ' : '';
            if (isPct) return label + pct(v);
            if (o.headcount) return label + hc(v);
            return label + money(v);
          }
        }
      }
    },
    scales: o.noScales ? {} : {
      x:{ grid:{ display:!!o.xGrid, color:cssVar('--chart-grid'), drawBorder:false }, ticks:{ maxRotation:o.rotate == null ? 0 : o.rotate, autoSkip:true, maxTicksLimit:o.maxTicks || 14, font:{ size:9.5 } } },
      y:{ beginAtZero:o.beginAtZero !== false, grid:{ color:cssVar('--chart-grid'), drawBorder:false }, ticks:{ callback:function (v) { return isPct ? pct(v, 0) : o.headcount ? hc(v) : moneyAxis(v); }, font:{ size:9.5 } } }
    }
  };
}
function chartShell(id, title, sub, opts) {
  opts = opts || {};
  const hasData = opts.hasData !== false;
  return '<section class="card">' +
    '<div class="card-head"><div><h3>' + esc(title) + '</h3>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' + (opts.actions || '') + '</div>' +
    '<div class="card-body">' +
      (hasData
        ? '<div class="chart-wrap ' + (opts.height || '') + '"><canvas id="' + id + '" role="img" aria-label="' + esc(title) + '"></canvas></div>'
        : emptyState(opts.emptyTitle || 'No data for this period', opts.emptyMsg || 'Try a different month range, or choose apps with reported data.')) +
    '</div></section>';
}
function emptyState(title, msg, ico) {
  return '<div class="empty"><div class="ico">' + icon(ico || 'chart') + '</div><strong>' + esc(title || 'No data') + '</strong>' + (msg ? '<span>' + esc(msg) + '</span>' : '') + '</div>';
}
function donutColors(n) {
  const base = ['#2563eb','#db2777','#7c3aed','#0891b2','#ea580c','#16a34a','#ca8a04','#a16207','#dc2626','#0d9488','#64748b','#94a3b8'];
  return Array.from({ length:n }, (_, i) => base[i % base.length]);
}
function appDatasets(periodMeta, apps, metric, opts) {
  opts = opts || {};
  return apps.map((app, i) => {
    const color = appColor(app);
    return {
      label:appShort(app), data:seriesFor(periodMeta, app, metric),
      borderColor:color, backgroundColor:opts.fill ? hexA(color, .14) : color,
      borderWidth:opts.width || 2, pointRadius:opts.points === false ? 0 : 2.4, pointHoverRadius:4,
      pointBackgroundColor:color, tension:.28, spanGaps:false, fill:!!opts.fill, order:i
    };
  });
}
function hexA(hex, a) {
  const h = hex.replace('#','');
  const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(f, 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function makeBarChart(id, labels, datasets, opts) {
  opts = opts || {};
  const cfg = {
    type:'bar',
    data:{ labels, datasets },
    options:Object.assign(baseOptions(opts), {
      scales:{
        x:{ stacked:!!opts.stacked, grid:{ display:false }, ticks:{ maxRotation:opts.rotate == null ? 0 : opts.rotate, autoSkip:true, maxTicksLimit:opts.maxTicks || 14, font:{ size:9.5 } } },
        y:{ stacked:!!opts.stacked, beginAtZero:true, grid:{ color:cssVar('--chart-grid') }, ticks:{ callback:function (v) { return opts.pct ? pct(v, 0) : opts.headcount ? hc(v) : moneyAxis(v); }, font:{ size:9.5 } } }
      },
      datasets:{ barPercentage:.78, categoryPercentage:opts.stacked ? .72 : .74 }
    })
  };
  return mkChart(id, cfg);
}
function makeLineChart(id, labels, datasets, opts) {
  opts = opts || {};
  const cfg = {
    type:'line',
    data:{ labels, datasets },
    options:Object.assign(baseOptions(opts), {
      elements:{ line:{ tension:.28 } },
      scales:{
        x:{ grid:{ display:false }, ticks:{ maxRotation:opts.rotate == null ? 0 : opts.rotate, autoSkip:true, maxTicksLimit:opts.maxTicks || 16, font:{ size:9.5 } } },
        y:{ beginAtZero:opts.beginAtZero !== false, grid:{ color:cssVar('--chart-grid') }, ticks:{ callback:function (v) { return opts.pct ? pct(v, 0) : opts.headcount ? hc(v) : moneyAxis(v); }, font:{ size:9.5 } } }
      }
    })
  };
  return mkChart(id, cfg);
}

/* --------------------------------------------------------------------------
   8. Shell, navigation & filters
   -------------------------------------------------------------------------- */
function buildNavMenu() {
  const navEl = $('#mainNav');
  if (!navEl) return;
  const allowedPages = PAGE_DEFS.filter(p => canAccessPage(p.id));
  const groups = [];
  allowedPages.forEach(p => { if (!groups.includes(p.group)) groups.push(p.group); });
  navEl.innerHTML = groups.map(g =>
    '<div class="nav-group-label">' + esc(g) + '</div>' +
    allowedPages.filter(p => p.group === g).map(p =>
      '<a class="nav-item" href="#' + p.id + '" data-nav="' + p.id + '" aria-label="' + esc(p.name) + '">' +
      icon(p.icon) + '<span class="nav-label">' + esc(p.name) + '</span>' +
      (p.id === 'quality' ? '<span class="nav-badge" id="qualityBadge">—</span>' : '') +
      (p.id === 'admin-approvals' ? '<span class="nav-badge" id="approvalsBadge">0</span>' : '') +
      '</a>').join('')
  ).join('');
  $$('[data-nav]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); closeMobileSidebar(); closePopover(); location.hash = a.getAttribute('data-nav');
  }));
}
function buildShell() {
  // Replace icon placeholders
  $$('[data-icon]').forEach(el => { el.innerHTML = icon(el.getAttribute('data-icon')); });
  buildNavMenu();
  // Mobile tabs
  $$('.mobile-tabs a').forEach(a => a.addEventListener('click', e => {
    const page = a.getAttribute('data-page');
    if (page === 'more') { e.preventDefault(); openMobileSidebar(); return; }
    e.preventDefault(); location.hash = page;
  }));
  // Collapse
  $('#collapseBtn').addEventListener('click', () => {
    $('#appShell').classList.toggle('collapsed');
    try { localStorage.setItem('nitra_sidebar_collapsed', $('#appShell').classList.contains('collapsed') ? '1' : '0'); } catch (e) {}
    setTimeout(resizeCharts, 240);
  });
  try { if (localStorage.getItem('nitra_sidebar_collapsed') === '1' && window.innerWidth > 860) $('#appShell').classList.add('collapsed'); } catch (e) {}
  // Mobile menu
  $('#mobileMenu').addEventListener('click', openMobileSidebar);
  $('#overlay').addEventListener('click', () => { closeMobileSidebar(); closeDrill(); });
  $('#drillClose').addEventListener('click', closeDrill);
  // Modal escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeMobileSidebar(); closeDrill(); closePopover(); }
  });
  // Refresh
  $('#refreshBtn').addEventListener('click', () => refreshNow(true));
  $('#sidebarRefresh').addEventListener('click', () => refreshNow(true));
  // Print
  $('#printBtn').addEventListener('click', printPage);
  // Number mode
  $$('#numToggle button').forEach(b => b.addEventListener('click', () => {
    state.num = b.getAttribute('data-num'); saveState(); syncNumToggle(); renderPage();
  }));
  // Theme
  $('#themeBtn').addEventListener('click', toggleTheme);
  // Mobile filters
  $('#mobileFiltersBtn').addEventListener('click', () => $('#filterbar').classList.toggle('mobile-open'));
  // App popover
  $('#appSelBtn').addEventListener('click', e => { e.stopPropagation(); togglePopover(); });
  document.addEventListener('click', e => {
    const pop = $('#appPopover');
    if (pop && !pop.classList.contains('hidden') && !pop.contains(e.target) && e.target !== $('#appSelBtn') && !$('#appSelBtn').contains(e.target)) closePopover();
  });
  $('#appSelectAll').addEventListener('click', () => {
    const list = visibleApps().filter(a => a !== OTHER).slice(0, 4);
    state.apps = list; saveState(); bumpEngine(); renderPage(); toast('Apps selected', 'Showing first 4 operating apps (comparison limit).', 'info', 3000);
  });
  $('#appClear').addEventListener('click', () => {
    const list = visibleApps().filter(a => a !== OTHER).slice(0, 2);
    state.apps = list; saveState(); bumpEngine(); renderPage();
  });
  // Global selects
  $('#globalFy').addEventListener('change', e => { state.fy = e.target.value; normalizeRangeToFy(); bumpEngine(); saveState(); renderPage(); });
  $('#globalPeriod').addEventListener('change', e => { state.period = e.target.value; bumpEngine(); saveState(); renderPage(); });
  $('#fromMonth').addEventListener('change', e => { state.from = e.target.value; if (state.to < state.from) state.to = state.from; if (state.yoyScope === 'month') state.yoyMonth = state.from; bumpEngine(); saveState(); renderPage(); });
  $('#toMonth').addEventListener('change', e => { state.to = e.target.value; if (state.to < state.from) state.from = state.to; if (state.yoyScope === 'month') state.yoyMonth = state.to; bumpEngine(); saveState(); renderPage(); });
  $('#globalQuarter').addEventListener('change', e => { state.quarter = e.target.value; bumpEngine(); saveState(); renderPage(); });
  $('#globalMetric').addEventListener('change', e => { state.metric = e.target.value; saveState(); renderPage(); });
  $('#globalCompareMode').addEventListener('change', e => {
    state.yoyMode = e.target.value;
    state.comparePrev = state.yoyMode !== 'off';
    if (state.yoyMode === 'yoy' && state.yoyScope === 'custom') state.yoyScope = 'month';
    if (state.yoyMode === 'custom') {
      state.compareFrom = shiftMonthKey(state.from || state.yoyMonth, -1);
      state.compareTo = shiftMonthKey(state.to || state.yoyMonth, -1);
    }
    saveState(); renderPage();
  });
  // Hash routing
  window.addEventListener('hashchange', () => {
    const page = (location.hash || '').replace('#','') || 'overview';
    if (page === 'more') { openMobileSidebar(); return; }
    if (PAGE_DEFS.some(p => p.id === page)) { state.page = page; saveState(); renderPage(); window.scrollTo({ top:0, behavior:'smooth' }); }
  });
  window.addEventListener('resize', debounce(resizeCharts, 180));
}
function resizeCharts() {
  charts.forEach(c => { try { c.resize(); } catch (e) {} });
}
function openMobileSidebar() { $('#sidebar').classList.add('mobile-open'); $('#overlay').classList.add('open'); }
function closeMobileSidebar() { $('#sidebar').classList.remove('mobile-open'); if (!$('#drillDrawer').classList.contains('open')) $('#overlay').classList.remove('open'); }
function togglePopover() {
  const p = $('#appPopover'); p.classList.toggle('hidden');
  $('#appSelBtn').setAttribute('aria-expanded', String(!p.classList.contains('hidden')));
  if (!p.classList.contains('hidden')) renderAppChecks();
}
function closePopover() { $('#appPopover').classList.add('hidden'); $('#appSelBtn').setAttribute('aria-expanded','false'); }
function syncNumToggle() { $$('#numToggle button').forEach(b => b.classList.toggle('on', b.getAttribute('data-num') === state.num)); }
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  state.theme = next;
  try { localStorage.setItem(LS.theme, next); } catch (e) {}
  themeCharts(); destroyCharts(); renderPage(); updateThemeBtn();
}
function updateThemeBtn() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  $('#themeBtn').innerHTML = icon(dark ? 'sun' : 'moon');
  $('#themeBtn').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  $('#themeBtn').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
}
function renderAppChecks() {
  const list = visibleApps().filter(a => a !== OTHER);
  $('#appCheckList').innerHTML = list.map(app =>
    '<label class="app-check"><input type="checkbox" data-app-check="' + esc(app) + '"' + (state.apps.includes(app) ? ' checked' : '') + '>' +
    '<span class="swatch" style="background:' + appColor(app) + '"></span><span>' + esc(app) + '</span>' +
    '</label>'
  ).join('');
  $$('#appCheckList input[data-app-check]').forEach(cb => cb.addEventListener('change', () => {
    const app = cb.getAttribute('data-app-check');
    if (cb.checked) {
      if (state.apps.length >= 4) { cb.checked = false; toast('Maximum 4 apps', 'Comparison charts support up to 4 apps at a time.', 'warn', 3200); return; }
      if (!state.apps.includes(app)) state.apps.push(app);
    } else {
      if (state.apps.length <= 2) { cb.checked = true; toast('Keep at least 2 apps', 'Head-to-head comparison needs two apps. Use Clear to reset.', 'warn', 3200); return; }
      state.apps = state.apps.filter(a => a !== app);
    }
    saveState(); bumpEngine(); syncAppButton(); renderPage();
  }));
}
function syncAppButton() {
  const avail = visibleApps().filter(a => a !== OTHER);
  state.apps = state.apps.filter(a => avail.includes(a));
  const minApps = Math.min(2, avail.length);
  if (state.apps.length < minApps) {
    const fallback = avail.filter(a => !state.apps.includes(a)).slice(0, minApps - state.apps.length);
    state.apps = state.apps.concat(fallback);
  }
  if (state.apps.length > 4) state.apps = state.apps.slice(0, 4);
  const txt = state.apps.length ? appShort(state.apps[0]) + (state.apps.length > 1 ? ' +' + (state.apps.length - 1) : '') : 'Apps';
  $('#appSelText').textContent = txt;
  $('#appSelCount').textContent = String(state.apps.length);
  $('#appSelBtn').title = state.apps.join(', ');
}
function buildFyOptions() {
  const months = reportedMonths();
  const fys = uniq(months.map(fyOf)).sort().reverse();
  if (!fys.length) fys.push(state.fy);
  $('#globalFy').innerHTML = fys.map(f => '<option value="' + esc(f) + '"' + (f === state.fy ? ' selected' : '') + '>' + esc(f) + '</option>').join('');
  if (!fys.includes(state.fy)) state.fy = fys[0];
}
function populateMonthSelects() {
  const all = allMonthObjects();
  const keys = Object.keys(all).sort();
  const inFy = keys.filter(k => fyOf(k) === state.fy);
  const list = inFy.length ? inFy : keys;
  const opts = list.map(k => {
    const reported = !!DS.data.months[k];
    return '<option value="' + k + '"' + (k === state.from ? ' selected' : '') + '>' + esc(monthLabel(k)) + (reported ? '' : ' · no data') + '</option>';
  }).join('');
  $('#fromMonth').innerHTML = opts;
  $('#toMonth').innerHTML = list.map(k => {
    const reported = !!DS.data.months[k];
    return '<option value="' + k + '"' + (k === state.to ? ' selected' : '') + '>' + esc(monthLabel(k)) + (reported ? '' : ' · no data') + '</option>';
  }).join('');
  // Quarter options
  const qs = ['Q1','Q2','Q3','Q4'].map(q => {
    const qm = quarterMonths(state.fy, q);
    const has = qm.some(k => DS.data.months[k]);
    const label = q + ' (' + monthLabel(qm[0]) + '–' + monthLabel(qm[2]) + ')' + (has ? '' : ' · no data');
    return '<option value="' + q + '"' + (state.quarter === q ? ' selected' : '') + '>' + esc(label) + '</option>';
  }).join('');
  $('#globalQuarter').innerHTML = qs;
}
function normalizeRangeToFy() {
  const all = allMonthObjects();
  const keys = Object.keys(all).sort();
  const inFy = keys.filter(k => fyOf(k) === state.fy);
  const reported = inFy.filter(k => DS.data.months[k]);
  if (!inFy.includes(state.from)) state.from = reported[0] || inFy[0] || keys[0];
  if (!inFy.includes(state.to)) state.to = reported[reported.length - 1] || inFy[inFy.length - 1] || keys[keys.length - 1];
  if (state.from > state.to) { const t = state.from; state.from = state.to; state.to = t; }
}
function applyFiltersToUI() {
  buildFyOptions(); populateMonthSelects(); ensureYoyState();
  $('#globalPeriod').value = state.period;
  $('#globalMetric').value = state.metric;
  $('#globalCompareMode').value = state.yoyMode;
  $('#fromWrap').style.display = (state.period === 'monthly' || state.period === 'custom' || state.period === 'weekly') ? '' : 'none';
  $('#toWrap').style.display = (state.period === 'monthly' || state.period === 'custom' || state.period === 'weekly') ? '' : 'none';
  $('#quarterWrap').style.display = state.period === 'quarterly' ? '' : 'none';
  syncNumToggle(); syncAppButton(); updateThemeBtn();
  $('#sidebarSourceName').textContent = DS.sourceLabel;
  $('#sidebarSourceMeta').textContent = DS.lastUpdated ? ('Updated ' + shortTime(DS.lastUpdated)) : ((DS.data.meta.months || []).length + ' months');
}
function setStatus(kind, text, time) {
  DS.status = kind;
  const chip = $('#statusChip');
  chip.className = 'status-chip ' + kind;
  $('#statusText').textContent = text;
  $('#statusTime').textContent = time || '';
  chip.title = text + (time ? ' · ' + time : '');
  const settings = $('#settingsStatus');
  if (settings) {
    settings.textContent = text;
    const mirror = settings.closest('.status-chip');
    if (mirror) mirror.className = 'status-chip ' + kind;
  }
}
function shortTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    return d.toLocaleDateString('en-IN', { day:'2-digit', month:'short' }) + ' ' + d.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
  } catch (e) { return ''; }
}
function printPage() {
  const old = document.title;
  document.title = 'App-wise P&L — ' + PAGE_TITLES[state.page] + ' — ' + state.fy + ' — ' + periodLabel();
  $('#printMeta').innerHTML = '<h2 style="font-size:16px;margin:0 0 4px">App-wise Profit &amp; Loss Comparison</h2><div style="font-size:11px;color:#555">' + esc(state.fy) + ' · ' + esc(periodLabel()) + ' · ' + esc(state.period) + ' · Generated ' + esc(new Date().toLocaleString('en-IN')) + ' · Source: ' + esc(DS.sourceLabel) + '</div>';
  setTimeout(() => {
    window.print();
    setTimeout(() => { document.title = old; }, 500);
  }, 80);
}

/* --------------------------------------------------------------------------
   9. Small HTML components
   -------------------------------------------------------------------------- */
function lead(title, desc, right) {
  return '<div class="page-lead"><div><h2>' + esc(title) + '</h2>' + (desc ? '<p>' + desc + '</p>' : '') + '</div><div class="period-meta">' + (right || '') + '</div></div>';
}
function pillApp(app, removable) {
  return '<span class="app-pill"><span class="swatch" style="background:' + appColor(app) + '"></span><span>' + esc(appShort(app)) + '</span>' +
    (removable ? '<button type="button" data-remove-app="' + esc(app) + '" aria-label="Remove ' + esc(app) + '">×</button>' : '') + '</span>';
}
function statusBadge(profitPct, profit) {
  if (profitPct == null || !isFinite(profitPct)) return '<span class="tag">No data</span>';
  if (Math.abs(profitPct) <= 2.5) return '<span class="tag be">Break-even</span>';
  return profit >= 0 ? '<span class="tag profit">Profitable</span>' : '<span class="tag loss">Loss-making</span>';
}
function appCell(app) {
  return '<span class="app-cell"><span class="swatch" style="background:' + appColor(app) + '"></span>' + esc(app) + '</span>';
}
function tableTools(tableId, opts) {
  opts = opts || {};
  const canExp = typeof hasPerm !== 'function' || hasPerm('export_data');
  const dis = canExp ? '' : ' disabled title="Requires Export data permission"';
  return '<div class="table-tools">' +
    (opts.search === false ? '' : '<label class="search-box">' + icon('search') + '<input type="search" placeholder="' + esc(opts.placeholder || 'Search…') + '" data-search="' + tableId + '" value="' + esc(state.search[tableId] || '') + '" aria-label="Search table"></label>') +
    '<div class="spacer" style="flex:1"></div>' +
    (opts.extra || '') +
    '<button class="btn sm" type="button" data-copy="' + tableId + '"' + dis + '>' + icon('copy') + ' Copy</button>' +
    '<button class="btn sm" type="button" data-csv="' + tableId + '" data-file="' + esc(opts.file || exportName(tableId)) + '"' + dis + '>' + icon('download') + ' CSV</button>' +
    '</div>';
}
function sortTableRows(rows, tableId, getters) {
  const s = state.sort[tableId];
  if (!s) return rows;
  const g = getters[s.key];
  if (!g) return rows;
  return rows.slice().sort((a, b) => {
    const va = g(a), vb = g(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'number' && typeof vb === 'number') return s.dir === 'asc' ? va - vb : vb - va;
    return s.dir === 'asc' ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
  });
}
function sortHeader(tableId, key, label, opts) {
  opts = opts || {};
  const s = state.sort[tableId];
  const active = s && s.key === key;
  return '<th class="sortable' + (active ? ' sorted' : '') + (opts.num ? ' num' : '') + '" data-sort-table="' + tableId + '" data-sort-key="' + key + '" scope="col" tabindex="0" aria-sort="' + (active ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '"' + (opts.rowspan ? ' rowspan="' + opts.rowspan + '"' : '') + (opts.colspan ? ' colspan="' + opts.colspan + '"' : '') + ' title="Sort by ' + esc(label) + '">' + esc(label) + '<span class="sort-ico">' + (active ? (s.dir === 'asc' ? '▲' : '▼') : '↕') + '</span></th>';
}
function searchFilter(rows, tableId, fields) {
  const q = (state.search[tableId] || '').toLowerCase().trim();
  if (!q) return rows;
  return rows.filter(r => fields.some(f => String(r[f] == null ? '' : r[f]).toLowerCase().includes(q)));
}
function insightList(items) {
  if (!items.length) items = ['No insights for the selected period yet.'];
  return '<div class="insights"><div class="insights-head"><div class="ico">' + icon('spark') + '</div><div><h3>What the numbers say</h3><p>Auto-generated from the current selection</p></div></div><ul class="insight-list">' + items.map(i => '<li>' + i + '</li>').join('') + '</ul></div>';
}
