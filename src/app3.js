/* --------------------------------------------------------------------------
   10. Render orchestration
   -------------------------------------------------------------------------- */
let afterRender = [];
function renderPage() {
  const root = $('#pageRoot');
  if (typeof syncAuthUI === 'function') syncAuthUI();
  let page = PAGE_DEFS.some(p => p.id === state.page) ? state.page : 'overview';
  state.page = page;
  const permitted = typeof canAccessPage === 'function' ? canAccessPage(page) : true;
  if (!permitted) page = 'no-permission';
  normalizeRangeToFy();
  applyFiltersToUI();
  const pm = buildPeriods();
  const agg = aggregatePeriods(pm.periods);
  const prev = previousAggregate(pm, agg);
  state.lastPeriods = pm;
  updateHeading(page);
  if (typeof closeDrill === 'function') closeDrill();
  destroyCharts();
  afterRender = [];
  root.setAttribute('aria-busy', 'true');
  try {
    const renderer = RENDERERS[page] || RENDERERS['no-permission'];
    const html = renderer({ pm, agg, prev, requestedPage: state.page });
    root.innerHTML = '<section class="page-section active" id="page-' + page + '" aria-label="' + esc(PAGE_TITLES[page] || page) + '">' + html + '</section>';
  } catch (err) {
    console.error(err);
    root.innerHTML = '<section class="page-section active">' + lead(PAGE_TITLES[page] || 'Page', '') + '<div class="card card-pad"><div class="callout bad"><strong>Could not render this page.</strong><br>' + esc(err.message) + '</div></div></section>';
  }
  themeCharts();
  afterRender.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  afterRender = [];
  updateQualityBadge();
  saveState();
  root.setAttribute('aria-busy', 'false');
  syncNav(page);
  if (window.innerWidth <= 860) $('#filterbar').classList.remove('mobile-open');
}
function updateHeading(page) {
  const title = PAGE_TITLES[page] || 'Overview';
  $('#pageTitle').textContent = title;
  document.title = 'App-wise P&L — ' + title + ' — Nithra';
  let crumb = '<span>Dashboard</span><span class="sep">/</span><span>' + esc(title) + '</span>';
  if (page === 'compare') {
    crumb = '<span>Analyse</span><span class="sep">/</span><span>App Comparison</span><span class="sep">/</span><span>' + esc(state.apps.map(appShort).join(' vs ')) + '</span>';
  } else if (page === 'apps') {
    crumb = '<span>Analyse</span><span class="sep">/</span><span>App Details</span><span class="sep">/</span><span>' + esc(state.detailApp) + '</span>';
  } else {
    const def = PAGE_DEFS.find(p => p.id === page);
    if (def) crumb = '<span>' + esc(def.group) + '</span><span class="sep">/</span><span>' + esc(title) + '</span>';
  }
  $('#breadcrumb').innerHTML = crumb;
}
function syncNav(page) {
  $$('#mainNav .nav-item').forEach(a => {
    const on = a.getAttribute('data-nav') === page;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $$('.mobile-tabs a').forEach(a => {
    const p = a.getAttribute('data-page');
    const on = p === page || (p === 'more' && !['overview','compare','apps','trends'].includes(page));
    a.classList.toggle('active', on);
  });
}
function updateQualityBadge() {
  const b = $('#qualityBadge');
  if (!b) return;
  const n = (DS.data.warnings || []).length;
  b.textContent = n ? String(n) : 'OK';
  b.style.background = n ? 'var(--amber-bg)' : 'var(--green-bg)';
  b.style.color = n ? 'var(--amber)' : 'var(--green)';
}
const softRender = debounce(function () {
  const active = document.activeElement;
  let focus = null;
  if (active && (active.getAttribute('data-search') || active.id)) {
    focus = { search:active.getAttribute('data-search'), id:active.id, start:active.selectionStart };
  }
  renderPage();
  if (focus && focus.search) {
    const el = document.querySelector('[data-search="' + focus.search + '"]');
    if (el) { el.focus(); try { el.setSelectionRange(focus.start, focus.start); } catch (e) {} }
  } else if (focus && focus.id) {
    const el = document.getElementById(focus.id); if (el) el.focus();
  }
}, 180);

/* --------------------------------------------------------------------------
   11. Insights
   -------------------------------------------------------------------------- */
function buildInsights(ctx) {
  const { pm, agg } = ctx;
  const months = pm.months.filter(k => DS.data.months[k]);
  const operating = visibleApps().filter(a => a !== OTHER);
  const out = [];
  if (!months.length || !operating.length) return out;

  // Loss-making months
  let worstRun = { app:null, count:0 };
  operating.forEach(app => {
    let count = 0;
    months.forEach(k => {
      const m = processedMonth(k); const a = m && m.apps[app];
      if (a && !a.columnMissing && a.profit < 0) count++;
    });
    if (count > worstRun.count) worstRun = { app, count };
  });
  if (worstRun.count >= 2) {
    out.push('<b>' + esc(worstRun.app) + '</b> was loss-making in <b>' + worstRun.count + ' of ' + months.length + '</b> reported months in this period.');
  }

  // Revenue growth first → last
  const first = months[0], last = months[months.length - 1];
  let bestGrowth = null;
  operating.forEach(app => {
    const m1 = processedMonth(first), m2 = processedMonth(last);
    const a1 = m1 && m1.apps[app], a2 = m2 && m2.apps[app];
    if (!a1 || !a2 || a1.columnMissing || a2.columnMissing || !a1.revenue || !a2.revenue) return;
    const g = (a2.revenue - a1.revenue) / a1.revenue * 100;
    if (!bestGrowth || g > bestGrowth.g) bestGrowth = { app, g, a1:a1.revenue, a2:a2.revenue };
  });
  if (bestGrowth && Math.abs(bestGrowth.g) >= 1) {
    out.push('<b>' + esc(bestGrowth.app) + '</b> revenue ' + (bestGrowth.g >= 0 ? 'grew' : 'fell') + ' <b>' + signedPct(bestGrowth.g, 1) + '</b> from ' + esc(monthLabel(first)) + ' to ' + esc(monthLabel(last)) + ' (' + money(bestGrowth.a1) + ' → ' + money(bestGrowth.a2) + ').');
  }

  // Ads share of revenue
  let adsLead = null;
  operating.forEach(app => {
    const a = agg.apps[app];
    if (!a || !a.revenue) return;
    const ads = sum(Object.keys(a.expLines).filter(l => fmtGroup(l) === 'Ads').map(l => a.expLines[l]));
    const share = ads / a.revenue * 100;
    if (!adsLead || share > adsLead.share) adsLead = { app, share, ads };
  });
  if (adsLead && adsLead.share > 0) {
    out.push('Ads cost is <b>' + pct(adsLead.share) + '</b> of revenue for <b>' + esc(adsLead.app) + '</b> (' + money(adsLead.ads) + ' in this period).');
  }

  // Concentration
  const totalRev = sum(operating.map(a => agg.apps[a] ? agg.apps[a].revenue : 0));
  if (totalRev > 0) {
    const top = topApps(agg, 1, 'revenue')[0];
    if (top) out.push('<b>' + esc(top.app) + '</b> contributed <b>' + pct(top.v / totalRev * 100) + '</b> of operating revenue; the top three apps account for <b>' + pct(sum(topApps(agg, 3, 'revenue').map(x => x.v)) / totalRev * 100) + '</b>.');
  }

  // Per-employee leader
  const perEmp = operating.map(app => ({ app, v:agg.apps[app] ? agg.apps[app].perEmployee.revenue : null, a:agg.apps[app] })).filter(x => x.v && x.a.headcount);
  perEmp.sort((a, b) => b.v - a.v);
  if (perEmp[0]) out.push('<b>' + esc(perEmp[0].app) + '</b> leads revenue per employee at <b>' + money(perEmp[0].v) + '</b> (' + hc(perEmp[0].a.headcount) + ' people).');

  // Company loss months
  if (months.length >= 3) {
    const losses = months.filter(k => { const m = DS.data.months[k]; return m && (m.totalRevenue - m.totalExpenses) < 0; });
    if (losses.length) out.push('The company posted a net loss in <b>' + losses.length + '</b> month' + (losses.length > 1 ? 's' : '') + ' (' + losses.map(k => esc(monthLabel(k))).join(', ') + ').');
  }
  return out.slice(0, 6);
}

/* --------------------------------------------------------------------------
   12. Overview page
   -------------------------------------------------------------------------- */
function pageOverview(ctx) {
  const { pm, agg, prev } = ctx;
  const company = agg.company;
  const prevCompany = prev ? prev.agg.company : null;
  const bw = bestWorst(agg);
  const totalMonths = (DS.data.meta.allMonths || []).filter(m => fyOf(m.key) === state.fy).length || 12;
  const reported = pm.months.length;
  const bestData = bw.best ? agg.apps[bw.best] : null;
  const worstData = bw.worst ? agg.apps[bw.worst] : null;
  const prevBest = bw.best && prev ? prev.agg.apps[bw.best] : null;
  const prevWorst = bw.worst && prev ? prev.agg.apps[bw.worst] : null;
  const kpis = [
    { label:'Total Revenue', icon:'wallet', cls:'', value:money(company.revenue), sub:reported + ' reported month' + (reported === 1 ? '' : 's') + ' · ' + (state.fy || ''), ch:changeInfo(company.revenue, prevCompany && prevCompany.revenue, false), href:'#revenue' },
    { label:'Total Expenses', icon:'expenses', cls:'k-amber', value:money(company.expenses), sub:'incl. shared overheads', ch:changeInfo(company.expenses, prevCompany && prevCompany.expenses, true), href:'#expenses' },
    { label:'Net Profit / Loss', icon:'pnl', cls:company.profit >= 0 ? 'k-green' : 'k-red', value:money(company.profit), sub:'Revenue − expenses', ch:changeInfo(company.profit, prevCompany && prevCompany.profit, false), href:'#pnl' },
    { label:'Overall Profit %', icon:'percent', cls:company.profitPct >= 0 ? 'k-green' : 'k-red', value:pct(company.profitPct), sub:'Margin on revenue', ch:changeInfo(company.profitPct, prevCompany && prevCompany.profitPct, false, true), href:'#pnl' },
    { label:'Best performing app', icon:'trophy', cls:'k-green', value:bw.best || '—', valueSm:true, sub:bestData ? money(bestData.profit) + ' profit · ' + pct(bestData.profitPct) : 'No app data', ch:bestData ? changeInfo(bestData.profit, prevBest && prevBest.profit, false) : null, href:'#compare' },
    { label:'Worst performing app', icon:'alert', cls:'k-red', value:bw.worst || '—', valueSm:true, sub:worstData ? money(worstData.profit) + ' profit · ' + pct(worstData.profitPct) : 'No app data', ch:worstData ? changeInfo(worstData.profit, prevWorst && prevWorst.profit, false) : null, href:'#compare' }
  ];
  const kpiHTML = '<div class="grid g-kpi">' + kpis.map(k =>
    '<div class="card kpi ' + k.cls + '">' +
      '<div class="kpi-top"><span class="kpi-ico">' + icon(k.icon) + '</span><span class="kpi-label">' + esc(k.label) + '</span></div>' +
      '<div class="kpi-value' + (k.valueSm ? ' sm' : '') + '" title="' + esc(k.value) + '">' + esc(k.value) + '</div>' +
      '<div class="kpi-sub">' + esc(k.sub) + '</div>' +
      deltaHTML(k.ch) +
      '<a class="kpi-link" data-goto="' + k.href.replace('#','') + '" aria-label="Open ' + esc(k.label) + '"></a>' +
    '</div>').join('') + '</div>';

  // Mini trend monthly (FY reported months)
  const miniKeys = pm.type === 'yearly' ? pm.months : pm.months;
  const miniLabels = miniKeys.map(monthLabel);
  const miniRev = miniKeys.map(k => { const m = processedMonth(k); return m ? m.company.revenue : null; });
  const miniProfit = miniKeys.map(k => { const m = processedMonth(k); return m ? m.company.profit : null; });
  const miniHTML = miniKeys.length
    ? chartShell('ovMini', 'Revenue & profit trend', 'Monthly company totals in the selected period', { height:'sm', actions:'<span class="badge blue">' + esc(state.fy) + '</span>' })
    : chartShell('ovMini', 'Revenue & profit trend', '', { hasData:false });

  // Donut
  const donutApps = visibleApps().filter(a => agg.apps[a] && agg.apps[a].revenue > 0);
  const donutTotal = sum(donutApps.map(a => agg.apps[a].revenue));
  const donutHTML = chartShell('ovDonut', 'Revenue share', 'Contribution of each app to total revenue', { height:'sm', hasData:donutTotal > 0, emptyTitle:'No revenue in this period' });

  // Insight
  const insightsHTML = insightList(buildInsights(ctx));

  // Rank list top / bottom
  const ranked = topApps(agg, null, 'profit');
  const maxAbs = Math.max.apply(null, ranked.map(x => Math.abs(x.v || 0)).concat([1]));
  function rankRows(list) {
    return list.map((x, i) => {
      const pctShare = x.data.revenue ? x.v / x.data.revenue * 100 : 0;
      return '<div class="rank-row">' +
        '<span class="rank-num">' + (i + 1) + '</span>' +
        '<span class="swatch" style="background:' + appColor(x.app) + '"></span>' +
        '<span class="rank-name" title="' + esc(x.app) + '">' + esc(x.app) + '</span>' +
        '<span class="rank-bar"><i style="width:' + clamp(Math.abs(x.v || 0) / maxAbs * 100, 3, 100) + '%;background:' + (x.v >= 0 ? 'var(--green)' : 'var(--red)') + '"></i></span>' +
        '<span class="rank-val ' + (x.v >= 0 ? 'pos' : 'neg') + '">' + money(x.v) + '</span>' +
      '</div>';
    }).join('');
  }
  const topList = ranked.slice(0, 5);
  const bottomList = ranked.slice(-4).filter(x => !topList.includes(x));
  const rankHTML = '<div class="grid g-1-2">' +
    '<section class="card"><div class="card-head"><div><h3>Top &amp; bottom by profit</h3><p>Operating apps, shared overheads excluded</p></div></div><div class="card-body tight">' +
      '<div class="rank-list">' + rankRows(topList) + '</div>' +
      (bottomList.length ? '<div style="font-size:9.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted2);margin:10px 4px 4px">Bottom</div><div class="rank-list">' + rankRows(bottomList) + '</div>' : '') +
    '</div></section>' + donutHTML + '</div>';

  // Performance cards
  const perf = operatingWithData(agg);
  const perfHTML = '<section class="card"><div class="card-head"><div><h3>App performance</h3><p>Ranked by profit in the selected period · click any card for a breakdown</p></div><span class="badge">' + perf.length + ' apps</span></div><div class="card-body"><div class="perf-grid">' +
    perf.map((x, i) => {
      const a = agg.apps[x.app];
      return '<div class="card perf-card" data-drill="' + esc(x.app) + '" role="button" tabindex="0" aria-label="Open details for ' + esc(x.app) + '" style="--app-color:' + appColor(x.app) + '">' +
        '<div class="perf-head"><span class="perf-rank">' + (i + 1) + '</span><span class="swatch" style="background:' + appColor(x.app) + '"></span><span class="perf-name">' + esc(x.app) + '</span>' + statusBadge(a.profitPct, a.profit) + '</div>' +
        '<div class="perf-metrics">' +
          '<div><span>Revenue</span><strong>' + money(a.revenue) + '</strong></div>' +
          '<div><span>Expenses</span><strong>' + money(a.expenses) + '</strong></div>' +
          '<div><span>Profit</span><strong class="' + (a.profit >= 0 ? 'pos' : 'neg') + '">' + money(a.profit) + '</strong></div>' +
        '</div>' +
        '<div class="perf-foot"><span>Profit % <b>' + pct(a.profitPct) + '</b></span><span>Rev/emp <b>' + money(a.perEmployee.revenue) + '</b></span></div>' +
      '</div>';
    }).join('') + '</div></div></section>';

  afterRender.push(() => {
    if (miniKeys.length) makeLineChart('ovMini', miniLabels, [
      { label:'Revenue', data:miniRev, borderColor:cssVar('--accent'), backgroundColor:hexA(cssVar('--accent'), .1), fill:true, tension:.3, pointRadius:2.4, borderWidth:2, yAxisID:'y' },
      { label:'Profit', data:miniProfit, borderColor:'#16a34a', backgroundColor:'transparent', fill:false, tension:.3, pointRadius:2.2, borderWidth:2, yAxisID:'y' }
    ], { maxTicks:12 });
    if (donutTotal > 0) {
      mkChart('ovDonut', {
        type:'doughnut',
        data:{ labels:donutApps.map(a => a), datasets:[{ data:donutApps.map(a => agg.apps[a].revenue), backgroundColor:donutApps.map(a => appColor(a)), borderWidth:0, hoverOffset:6 }] },
        options:{
          responsive:true, maintainAspectRatio:false, cutout:'64%',
          plugins:{
            legend:{ position:'right', labels:{ usePointStyle:true, boxWidth:8, padding:8, font:{ size:9.5 }, filter:item => true } },
            tooltip:{ callbacks:{ label:function (c) { const v = c.parsed; return c.label + ': ' + money(v) + ' (' + pct(v / donutTotal * 100) + ')'; } } }
          }
        }
      });
    }
  });

  return lead((state.fy || 'FY') + ' at a glance', 'Revenue, costs, margins and the apps that drive them. ' + esc(periodLabel()) + ' · ' + reported + ' of ' + totalMonths + ' FY months reported.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>' + (pm.weekly ? '<span class="badge amber">Weekly = estimated from monthly data</span>' : '')) +
    kpiHTML +
    '<div class="grid g-2-1" style="margin-top:14px">' + miniHTML + insightsHTML + '</div>' +
    '<div style="margin-top:14px">' + rankHTML + '</div>' +
    '<div style="margin-top:14px">' + perfHTML + '</div>';
}
function operatingWithData(agg) {
  return visibleApps().filter(a => a !== OTHER && agg.apps[a] && agg.apps[a].hasData)
    .map(a => ({ app:a, v:agg.apps[a].profit }))
    .sort((a, b) => b.v - a.v);
}

/* --------------------------------------------------------------------------
   13. App Comparison page
   -------------------------------------------------------------------------- */
function pageCompare(ctx) {
  const { pm, agg, prev } = ctx;
  const apps = state.apps.filter(a => visibleApps().includes(a));
  const fys = uniq(reportedMonths().map(fyOf)).sort().reverse();
  const multiFy = fys.length >= 2;
  if (!multiFy) state.compareYears = false;
  const priorYearAgg = (state.compareYears && multiFy && !pm.weekly)
    ? yoyAggregate(pm.months.map(k => shiftMonthKey(k, -1)))
    : null;
  const stepper = '<div class="card" style="margin-bottom:14px">' +
    '<div class="stepper">' +
      '<div class="step"><div class="step-head"><span class="step-num">1</span><strong>Choose apps</strong></div>' +
        '<div class="step-apps">' + apps.map(a => pillApp(a, true)).join('') + '</div>' +
        '<button class="btn sm ghost" style="margin-top:5px;padding-left:0" type="button" data-open-apps="1">' + icon('layers') + ' Edit apps (2–4)</button>' +
      '</div>' +
      '<div class="step"><div class="step-head"><span class="step-num">2</span><strong>Choose year</strong></div>' +
        '<select id="cmpFy" aria-label="Financial year">' + fys.map(f => '<option value="' + esc(f) + '"' + (f === state.fy ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' +
        '<label class="fb-check" style="height:auto;margin-top:6px;font-size:10px;color:' + (multiFy ? 'var(--text2)' : 'var(--muted)') + '"><input type="checkbox" id="cmpYears"' + (state.compareYears && multiFy ? ' checked' : '') + (multiFy ? '' : ' disabled title="Only one FY is available in the current data"') + '> Compare same period across years</label>' +
      '</div>' +
      '<div class="step"><div class="step-head"><span class="step-num">3</span><strong>Choose period</strong></div>' +
        '<div class="mini-seg">' +
          [['monthly','Monthly'],['quarterly','Quarterly'],['yearly','Yearly YTD'],['custom','Custom'],['weekly','Weekly']].map(x => '<button type="button" data-set-period="' + x[0] + '" class="' + (state.period === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') +
        '</div>' +
        ((state.period === 'monthly' || state.period === 'custom' || state.period === 'weekly') ? '<div style="display:flex;gap:4px;margin-top:5px"><select data-cmp-month="from" aria-label="From month">' + monthOptions(state.from) + '</select><select data-cmp-month="to" aria-label="To month">' + monthOptions(state.to) + '</select></div>' : '') +
        (state.period === 'quarterly' ? '<select id="cmpQuarter" aria-label="Quarter" style="margin-top:5px">' + ['Q1','Q2','Q3','Q4'].map(q => '<option value="' + q + '"' + (q === state.quarter ? ' selected' : '') + '>' + q + ' · ' + monthLabel(quarterMonths(state.fy, q)[0]) + '–' + monthLabel(quarterMonths(state.fy, q)[2]) + '</option>').join('') + '</select>' : '') +
        (state.period === 'weekly' ? '<div class="hint">Weekly is estimated from monthly values.</div>' : '') +
      '</div>' +
      '<div class="step"><div class="step-head"><span class="step-num">4</span><strong>Choose metric</strong></div>' +
        '<select id="cmpMetric" aria-label="Metric">' +
          [['revenue','Revenue'],['expenses','Expenses'],['profit','Profit/Loss'],['profitPct','Profit %'],['perEmployee','Per Employee'],['headcount','Headcount']].map(m => '<option value="' + m[0] + '"' + (state.metric === m[0] ? ' selected' : '') + '>' + m[1] + '</option>').join('') +
        '</select>' +
        '<div class="hint">Selected: ' + esc(metricShort(state.metric)) + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="presets"><span>Presets</span>' +
      '<button class="preset" type="button" data-preset="tamil">Tamil Job vs Tamil Matrimony</button>' +
      '<button class="preset" type="button" data-preset="jobs">Job apps vs Matrimony</button>' +
      '<button class="preset" type="button" data-preset="jobapps">All Job apps</button>' +
      '<button class="preset" type="button" data-preset="top3">Top 3 by revenue</button>' +
    '</div>' +
    '<div class="summary-line">' + icon('compare') + '<span>Comparing <b>' + esc(apps.map(appShort).join(' vs ')) + '</b> · ' + esc(state.fy) + (priorYearAgg ? ' vs <b>' + esc(shiftFy(state.fy, -1)) + '</b>' : '') + ' · ' + esc(periodLabel()) + ' · <b>' + esc(metricLabel(state.metric)) + '</b></span>' + (pm.weekly ? '<span class="badge amber">Weekly = estimated from monthly data</span>' : '') + (priorYearAgg ? '<button class="btn sm" type="button" data-goto="yoy">Full YoY view</button>' : '') + '</div>' +
  '</div>';

  if (apps.length < 2) {
    return lead('Head-to-head app comparison', 'Select two to four apps to compare revenue, costs, profit and efficiency.', '<span class="badge blue">' + esc(state.fy) + '</span>') + stepper +
      '<div class="card card-pad">' + emptyState('Choose at least two apps', 'Use the Apps selector in the top bar or the button in step 1.', 'compare') + '</div>';
  }

  const diffs = computeWinners(agg, apps);
  const h2h = '<div class="h2h-grid">' + apps.map(app => {
    const a = agg.apps[app];
    const pa = priorYearAgg && priorYearAgg.apps ? priorYearAgg.apps[app] : null;
    const yoyRev = pa && pa.reported && pa.revenue ? ' · PY ' + money(pa.revenue) : '';
    const yoyProf = pa && pa.reported ? ' · PY ' + money(pa.profit) : '';
    const metrics = [
      ['Revenue', money(a.revenue) + (state.compareYears ? '' : ''), diffs.revenue === app, 'Highest', yoyRev],
      ['Expenses', money(a.expenses), diffs.expenses === app, 'Lowest', ''],
      ['Profit / Loss', money(a.profit), diffs.profit === app, 'Highest', yoyProf],
      ['Profit %', pct(a.profitPct), diffs.profitPct === app, 'Highest', pa && pa.reported ? ' · PY ' + pct(pa.profitPct) : ''],
      ['Headcount', hc(a.headcount), diffs.headcount === app, 'Largest', ''],
      ['Revenue / employee', money(a.perEmployee.revenue), diffs.perEmployee === app, 'Highest', '']
    ];
    return '<div class="card h2h-card" style="--app-color:' + appColor(app) + '">' +
      '<div class="h2h-head"><span class="swatch" style="background:' + appColor(app) + '"></span><strong>' + esc(app) + '</strong>' + statusBadge(a.profitPct, a.profit) + '</div>' +
      '<div class="h2h-metrics">' + metrics.map(m => '<div class="h2h-metric"><span>' + esc(m[0]) + (m[4] ? ' <small style="color:var(--muted2)">' + esc(m[4]) + '</small>' : '') + '</span><strong class="' + (m[0] === 'Profit / Loss' || m[0] === 'Profit %' ? (a.profit >= 0 ? 'pos' : 'neg') : '') + '">' + esc(m[1]) + '</strong>' + (m[2] ? '<span class="win">' + m[3] + '</span>' : '') + '</div>').join('') + '</div>' +
      '<div style="margin-top:10px;padding-left:4px">' + '<button class="btn sm ghost" type="button" data-drill="' + esc(app) + '">' + icon('eye') + ' Drill down</button></div>' +
    '</div>';
  }).join('') + '</div>';

  const first = apps[0], second = apps[1];
  const a1 = agg.apps[first], a2 = agg.apps[second];
  let diffSentence = '';
  if (a1 && a2) {
    const revDiff = a2.revenue - a1.revenue;
    const pctDiff = (a2.profitPct || 0) - (a1.profitPct || 0);
    const revPart = revDiff >= 0
      ? '<b>' + esc(second) + '</b> earned <b>' + money(Math.abs(revDiff)) + ' more revenue</b> than ' + esc(first)
      : '<b>' + esc(first) + '</b> earned <b>' + money(Math.abs(revDiff)) + ' more revenue</b> than ' + esc(second);
    const pctPart = (a1.profitPct == null || a2.profitPct == null)
      ? ' (margin comparison unavailable because one app has zero revenue).'
      : pctDiff >= 0
        ? " but <b>" + esc(second) + "</b>'s profit % was <b>" + NF.format(Math.abs(pctDiff)) + ' points higher</b>.'
        : " while <b>" + esc(first) + "</b>'s profit % was <b>" + NF.format(Math.abs(pctDiff)) + ' points higher</b>.';
    diffSentence = revPart + pctPart;
  }
  const diffPanel = '<div class="diff-panel"><span class="ico">' + icon('info') + '</span><div>' + diffSentence + ' <span style="color:var(--muted)">Compared over ' + esc(periodLabel()) + '.</span></div></div>';

  // Grouped revenue/expenses/profit per app
  const hasAny = apps.some(a => agg.apps[a] && (agg.apps[a].revenue || agg.apps[a].expenses));
  const barChart = chartShell('cmpBars', 'Revenue vs expenses vs profit', 'Selected apps · ' + periodLabel(), { hasData:hasAny, actions:'<span class="badge blue">' + esc(metricShort(state.metric)) + '</span>' });

  // By month chosen metric
  const monthLabels = pm.periods.map(p => p.label);
  const monthlyDatasets = apps.map(app => ({
    label:appShort(app), data:seriesFor(pm, app, state.metric),
    backgroundColor:appColor(app), borderColor:appColor(app), borderWidth:1, borderRadius:4
  }));
  const monthChart = chartShell('cmpMonth', metricShort(state.metric) + ' by ' + (pm.weekly ? 'week' : 'month'), 'Each app across the selected period', { hasData:hasAny, height:'sm', actions:'<span class="badge">' + esc(periodLabel()) + '</span>' });

  // trend
  const trendChart = chartShell('cmpTrend', 'Trend comparison', metricShort(state.metric) + ' · selected apps', { hasData:hasAny, height:'sm' });

  // expense groups
  const groupData = apps.map(app => groupTotals(agg.apps[app]));
  const groupChart = chartShell('cmpGroups', 'Expense group comparison', 'Stacked cost structure · Salary, Ads, Camp, Software/Cloud, Office, Other', { hasData:hasAny, height:'sm' });

  // top 10 expense lines side by side
  const lineRows = topExpenseLines(agg, apps, 10);
  const maxApps = apps;
  const topLinesTable = '<section class="card"><div class="card-head"><div><h3>Top 10 expense lines</h3><p>Largest shared cost lines, side by side</p></div><button class="btn sm" type="button" data-csv="cmpLines" data-file="' + esc(exportName('comparison expense lines')) + '">' + icon('download') + ' CSV</button></div><div class="card-body">' +
    '<div class="table-scroll short"><table class="data compact" id="cmpLines"><thead><tr><th>Expense line</th>' + maxApps.map(a => '<th class="num">' + esc(appShort(a)) + '</th>').join('') + '<th class="num">Spread</th><th class="num">% of total expenses</th></tr></thead><tbody>' +
      (lineRows.length ? lineRows.map(r => '<tr><td>' + esc(r.line) + '</td>' + maxApps.map(a => '<td class="num">' + money(r.values[a] || 0) + '</td>').join('') + '<td class="num">' + money(r.spread) + '</td><td class="num">' + pct(r.total / (sum(apps.map(a => agg.apps[a].expenses)) || 1) * 100) + '</td></tr>').join('') : '<tr class="empty-row"><td colspan="' + (maxApps.length + 3) + '">No expense lines for this selection.</td></tr>') +
    '</tbody></table></div><div class="table-note">Spread = highest minus lowest app spend on the line. Shared overhead allocation is included when enabled.</div></div></section>';

  // Revenue per rupee chart
  const ratioData = apps.map(a => { const x = agg.apps[a]; return x && x.expenses ? x.revenue / x.expenses : null; });
  const ratioChart = chartShell('cmpRatio', 'Revenue per Rs. 1 spent', 'Operating efficiency in the selected period', { hasData:hasAny, height:'sm' });

  // Month table
  const tableRows = pm.periods.map(p => {
    const pmn = processedMonth(p.month);
    return { p, m:pmn };
  });
  const monthTable = '<section class="card"><div class="card-head"><div><h3>Month-by-month comparison</h3><p>Revenue, expenses, profit and margin for each app · difference is ' + esc(appShort(first)) + ' minus ' + esc(appShort(second)) + ' profit</p></div>' + tableTools('cmpTable', { search:false, file:exportName('comparison by month') }) + '</div><div class="card-body">' +
    '<div class="table-scroll"><table class="data" id="cmpTable"><thead><tr><th>Period</th>' +
      apps.map(a => '<th class="num" colspan="4">' + esc(appShort(a)) + '</th>').join('') +
      '<th class="num">Difference</th></tr><tr><th></th>' + apps.map(() => '<th class="num">Rev</th><th class="num">Exp</th><th class="num">Profit</th><th class="num">%</th>').join('') + '<th class="num">Profit</th></tr></thead><tbody>' +
      tableRows.map(({ p, m }) => '<tr><td>' + esc(p.label) + '</td>' + apps.map(a => {
        const ad = m && m.apps[a];
        if (!ad || ad.columnMissing) return '<td class="na">No data</td><td class="na">No data</td><td class="na">No data</td><td class="na">—</td>';
        return '<td class="num">' + money(ad.revenue) + '</td><td class="num">' + money(ad.expenses) + '</td><td class="num ' + (ad.profit >= 0 ? 'pos' : 'neg') + '">' + money(ad.profit) + '</td><td class="num">' + pct(ad.profitPct) + '</td>';
      }).join('') + '<td class="num">' + diffCell(m, first, second) + '</td></tr>').join('') +
      '<tr class="total-row"><td>Total</td>' + apps.map(a => '<td class="num">' + money(agg.apps[a].revenue) + '</td><td class="num">' + money(agg.apps[a].expenses) + '</td><td class="num ' + (agg.apps[a].profit >= 0 ? 'pos' : 'neg') + '">' + money(agg.apps[a].profit) + '</td><td class="num">' + pct(agg.apps[a].profitPct) + '</td>').join('') + '<td class="num">' + money(agg.apps[first].profit - agg.apps[second].profit) + '</td></tr>' +
    '</tbody></table></div><div class="table-note">‘No data’ means the app column was missing or the month was unreported — it is excluded from averages and totals.</div></div></section>';

  afterRender.push(() => {
    if (hasAny) {
      makeBarChart('cmpBars', apps.map(appShort), [
        { label:'Revenue', data:apps.map(a => agg.apps[a].revenue), backgroundColor:'#2563eb', borderRadius:4 },
        { label:'Expenses', data:apps.map(a => agg.apps[a].expenses), backgroundColor:'#f97316', borderRadius:4 },
        { label:'Profit', data:apps.map(a => agg.apps[a].profit), backgroundColor:apps.map(a => agg.apps[a].profit >= 0 ? '#16a34a' : '#dc2626'), borderRadius:4 }
      ], { maxTicks:8, tooltipMode:'index' });
      makeBarChart('cmpMonth', monthLabels, monthlyDatasets, { pct:state.metric === 'profitPct', headcount:state.metric === 'headcount', rotate:monthLabels.length > 8 ? 35 : 0, maxTicks:16 });
      makeLineChart('cmpTrend', pm.periods.map(p => p.label), appDatasets(pm, apps, state.metric), { pct:state.metric === 'profitPct', headcount:state.metric === 'headcount', maxTicks:16 });
      makeBarChart('cmpGroups', apps.map(appShort), GROUPS.map(g => ({
        label:g, data:groupData.map(x => x[g] || 0), backgroundColor:GROUP_COLORS[g], borderRadius:3
      })), { stacked:true, maxTicks:8 });
      makeBarChart('cmpRatio', apps.map(appShort), [{
        label:'Revenue per Rs. 1', data:ratioData, backgroundColor:apps.map(appColor), borderRadius:4
      }], { headcount:false, maxTicks:8 });
    }
  });

  return lead('Head-to-head comparison', 'Pick 2–4 apps, a period and a metric. Winners are marked per metric; missing months show “No data”.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>') +
    stepper + diffPanel + '<div style="margin-top:14px">' + h2h + '</div>' +
    '<div class="grid g-2" style="margin-top:14px">' + barChart + monthChart + '</div>' +
    '<div class="grid g-2" style="margin-top:14px">' + trendChart + groupChart + '</div>' +
    '<div style="margin-top:14px">' + ratioChart + '</div>' +
    '<div style="margin-top:14px">' + topLinesTable + '</div>' +
    '<div style="margin-top:14px">' + monthTable + '</div>';
}
function monthOptions(selected) {
  return Object.keys(allMonthObjects()).sort().filter(k => fyOf(k) === state.fy).map(k =>
    '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + esc(monthLabel(k)) + (DS.data.months[k] ? '' : ' · no data') + '</option>').join('');
}
function computeWinners(agg, apps) {
  const pick = (fn, min) => {
    let best = null;
    apps.forEach(a => {
      const v = fn(agg.apps[a]);
      if (v == null || !isFinite(v)) return;
      if (best == null || (min ? v < fn(agg.apps[best]) : v > fn(agg.apps[best]))) best = a;
    });
    return best;
  };
  return {
    revenue:pick(a => a.revenue),
    expenses:pick(a => a.expenses, true),
    profit:pick(a => a.profit),
    profitPct:pick(a => a.profitPct),
    headcount:pick(a => a.headcount),
    perEmployee:pick(a => a.perEmployee && a.perEmployee.revenue)
  };
}
function diffCell(m, a, b) {
  if (!m) return '<span class="na">No data</span>';
  const x = m.apps[a], y = m.apps[b];
  if (!x || !y || x.columnMissing || y.columnMissing) return '<span class="na">No data</span>';
  const d = x.profit - y.profit;
  return '<span class="' + (d >= 0 ? 'pos' : 'neg') + '">' + money(d) + '</span>';
}
function groupTotals(appData) {
  const out = { 'Salary':0, 'Ads':0, 'Camp':0, 'Software/Cloud':0, 'Office':0, 'Other':0 };
  if (!appData) return out;
  Object.keys(appData.expLines || {}).forEach(line => {
    const g = fmtGroup(line); out[g] = (out[g] || 0) + (appData.expLines[line] || 0);
  });
  return out;
}
function topExpenseLines(agg, apps, n) {
  const totals = {};
  apps.forEach(a => {
    const ad = agg.apps[a]; if (!ad) return;
    Object.keys(ad.expLines).forEach(line => totals[line] = (totals[line] || 0) + ad.expLines[line]);
  });
  return Object.keys(totals).map(line => {
    const values = {}; apps.forEach(a => values[a] = (agg.apps[a] && agg.apps[a].expLines[line]) || 0);
    const nums = apps.map(a => values[a]);
    return { line, values, total:totals[line], spread:Math.max.apply(null, nums) - Math.min.apply(null, nums) };
  }).sort((a, b) => b.total - a.total).slice(0, n);
}

/* --------------------------------------------------------------------------
   14. Year-over-Year page
   -------------------------------------------------------------------------- */
function pageYoY(ctx) {
  const d = buildYoy();
  const metric = state.metric;
  const curAgg = d.currentAgg, prevAgg = d.priorAgg;
  const curApps = curAgg.apps, prevApps = prevAgg.apps;
  const baseApps = d.appList.slice();
  const priorAny = d.priorAvailable;
  const priorMonthMissing = d.priorMissing.length > 0;
  const missingPriorText = d.priorMissing.length === 1
    ? 'No data for ' + monthLabel(d.priorMissing[0])
    : (d.priorMissing.length ? 'No prior-year data for ' + d.priorMissing.length + ' months' : '');
  const hasCur = a => !!(curApps[a] && curApps[a].reported > 0);
  const hasPrior = a => !!(prevApps[a] && prevApps[a].reported > 0);
  const newApps = priorAny ? baseApps.filter(a => hasCur(a) && !hasPrior(a)) : [];
  const comparable = baseApps.filter(a => hasCur(a) && hasPrior(a));
  const curFull = yoyTotalsFor(curAgg, baseApps, state.yoyAllApps);
  const prevFull = yoyTotalsFor(prevAgg, baseApps, state.yoyAllApps);
  const newCur = newApps.length ? yoyTotalsFor(curAgg, newApps, false) : { revenue:0, expenses:0, profit:0, headcount:0 };
  const curLike = newApps.length ? yoySubtractTotals(curFull, newCur) : curFull;
  const prevLike = prevFull;
  if (newApps.length) {
    curLike.headcount = round2(sum(comparable.map(a => (curApps[a] && curApps[a].headcount) || 0)));
    prevLike.headcount = round2(sum(comparable.map(a => (prevApps[a] && prevApps[a].headcount) || 0)));
  }
  const curShort = d.currentKeys.length === 1 ? monthLabel(d.currentKeys[0]) : (d.currentKeys.length ? 'This period' : 'This year');
  const priorShort = d.priorKeys.length === 1 ? monthLabel(d.priorKeys[0]) : (d.priorKeys.length ? 'the prior period' : 'last year');
  const curLabelFull = d.curLabel;
  const priorLabelFull = d.priorLabel;
  const appsLabel = d.appsLabel;
  const modeLabel = { off:'Comparison off', yoy:'Same month last year', prev:'Previous month', custom:'Custom periods' }[d.mode] || d.mode;
  const scopeLabel = { month:'Month', range:'Range', ytd:'Full YTD' }[d.scope] || d.scope;

  const customPool = uniq(Object.keys(allMonthObjects()).concat(fyMonths(shiftFy(state.fy, -1))).concat([state.compareFrom, state.compareTo]).filter(Boolean)).sort();
  const customOptions = selected => customPool.map(k =>
    '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + esc(monthLabel(k)) + (DS.data.months[k] ? '' : ' · no data') + '</option>').join('');
  const modeOptions = [['off','Off'],['yoy','Same month last year (YoY)'],['prev','Previous month'],['custom','Custom (2 periods)']];
  const metricOptions = [['revenue','Revenue'],['expenses','Expenses'],['profit','Profit/Loss'],['profitPct','Profit %'],['perEmployee','Per Employee'],['headcount','Headcount']];

  const periodControls = d.mode === 'custom'
    ? '<div class="yoy-custom-row">' +
        '<div class="yoy-custom-block"><span class="yoy-control-label">Current period</span><div class="yoy-pair"><select id="yoyFrom" aria-label="Current period from">' + customOptions(state.from) + '</select><span>to</span><select id="yoyTo" aria-label="Current period to">' + customOptions(state.to) + '</select></div></div>' +
        '<div class="yoy-custom-block"><span class="yoy-control-label">Compare with</span><div class="yoy-pair"><select id="yoyCompareFrom" aria-label="Compare period from">' + customOptions(state.compareFrom) + '</select><span>to</span><select id="yoyCompareTo" aria-label="Compare period to">' + customOptions(state.compareTo) + '</select></div></div>' +
      '</div>'
    : '<div class="yoy-period-row">' +
        '<div class="yoy-scope" role="group" aria-label="Comparison basis">' +
          ['month','range','ytd'].map(s => '<button type="button" data-yoy-scope="' + s + '" class="' + (d.scope === s ? 'on' : '') + '">' + (s === 'month' ? 'Month' : s === 'range' ? 'Range' : 'Full YTD') + '</button>').join('') +
        '</div>' +
        (d.scope === 'month'
          ? '<label class="yoy-inline-field"><span>Month</span><select id="yoyMonth">' + monthOptions(state.yoyMonth) + '</select></label>'
          : d.scope === 'range'
            ? '<div class="yoy-pair"><select id="yoyFrom" aria-label="From month">' + monthOptions(state.from) + '</select><span>to</span><select id="yoyTo" aria-label="To month">' + monthOptions(state.to) + '</select></div>'
            : '<span class="yoy-ytd-note">' + esc(fyMonths(state.fy)[0] ? monthLabel(fyMonths(state.fy)[0]) : 'Apr') + ' → latest reported month in ' + esc(state.fy) + '</span>') +
      '</div>';

  const controls = '<section class="card yoy-controls"><div class="card-body">' +
    '<div class="yoy-controls-row">' +
      '<label class="yoy-inline-field"><span>Compare mode</span><select id="yoyMode" aria-label="Compare mode">' + modeOptions.map(o => '<option value="' + o[0] + '"' + (d.mode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' +
      '<div class="yoy-period-wrap">' + periodControls + '</div>' +
      '<label class="yoy-inline-field"><span>Metric</span><select id="yoyMetric" aria-label="Metric">' + metricOptions.map(o => '<option value="' + o[0] + '"' + (metric === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' +
      '<div class="yoy-apps-wrap"><span class="yoy-control-label">Apps</span><div class="yoy-apps-buttons"><button class="btn sm" type="button" data-open-apps="1">' + icon('layers') + ' ' + (state.yoyAllApps ? 'All apps' : baseApps.length + ' selected') + '</button><label class="fb-check"><input type="checkbox" id="yoyAllApps"' + (state.yoyAllApps ? ' checked' : '') + '> All apps</label></div></div>' +
    '</div>' +
    '<div class="summary-line yoy-summary-line">' + icon('compare') + '<span><b>' + esc(curLabelFull) + '</b> vs <b>' + esc(priorLabelFull) + '</b> &nbsp;|&nbsp; ' + esc(appsLabel) + ' &nbsp;|&nbsp; <b>' + esc(metricLabel(metric)) + '</b></span>' +
      '<span class="badge' + (d.mode === 'off' ? ' grey' : ' blue') + '">' + esc(modeLabel) + '</span>' +
      (d.mode !== 'custom' ? '<span class="badge">' + esc(scopeLabel) + '</span>' : '<span class="badge">Custom</span>') +
      (priorMonthMissing ? '<span class="badge amber">' + esc(missingPriorText) + '</span>' : '') +
    '</div>' +
  '</div></section>';

  let banner = '';
  if (d.mode === 'off') {
    banner = '<div class="callout info yoy-banner">' + icon('info') + '<div><strong>Comparison is off.</strong> Choose <b>Same month last year (YoY)</b> in the top bar or above to compare like for like.</div></div>';
  } else if (priorMonthMissing) {
    banner = '<div class="callout warn yoy-banner">' + icon('alert') + '<div><strong>' + esc(missingPriorText) + '.</strong> Add the missing month tab' + (d.priorMissing.length > 1 ? 's' : '') + ' (for example <b>' + esc(monthLabel(d.priorMissing[0])) + '</b>) to the Google Sheet, or upload an Excel workbook that includes the prior financial year. Growth is left blank rather than showing a misleading 0%. <button class="btn sm" type="button" data-goto="settings">Open data settings</button></div></div>';
  } else if (!d.currentAvailable) {
    banner = '<div class="callout warn yoy-banner">' + icon('alert') + '<div><strong>No current-period data.</strong> Pick a month that has been reported.</div></div>';
  } else if (newApps.length) {
    banner = '<div class="callout info yoy-banner">' + icon('info') + '<div><strong>' + esc(newApps.join(', ')) + '</strong> ' + (newApps.length === 1 ? 'has' : 'have') + ' no reported data in ' + esc(priorLabelFull) + ' and ' + (newApps.length === 1 ? 'is' : 'are') + ' excluded from total growth. They are marked <b>New / no prior data</b> in the table.</div></div>';
  } else if (priorAny) {
    banner = '<div class="callout info yoy-banner">' + icon('check') + '<div><strong>Like-for-like comparison.</strong> Overhead allocation, Diya merge and Other Revenue mapping are applied identically to both periods. Apps with no prior-year data are excluded from total growth.</div></div>';
  }

  // KPI cards
  const kpiDefs = [
    { key:'revenue', label:'Total Revenue', icon:'wallet', cls:'', invert:false, fmt:v => money(v) },
    { key:'expenses', label:'Total Expenses', icon:'expenses', cls:'k-amber', invert:true, fmt:v => money(v) },
    { key:'profit', label:'Net Profit / Loss', icon:'pnl', invert:false, fmt:v => money(v) },
    { key:'profitPct', label:'Profit %', icon:'percent', invert:false, isPct:true, fmt:v => pct(v) },
    { key:'headcount', label:'Headcount', icon:'users', invert:false, headcount:true, fmt:v => hc(v) }
  ];
  const kpiHTML = '<div class="grid g-yoy-kpi">' + kpiDefs.map(def => {
    const curVal = d.currentAvailable ? curLike[def.key] : null;
    const prevVal = priorAny ? prevLike[def.key] : null;
    const diff = yoyDiff(curVal, prevVal, !!def.isPct);
    const cls = def.key === 'profit' || def.key === 'profitPct' ? (curVal >= 0 ? 'k-green' : 'k-red') : def.cls;
    const priorSub = priorAny ? 'Last year: ' + (def.fmt(prevVal) || '—') : (missingPriorText || 'No prior-year data');
    return '<div class="card kpi yoy-kpi ' + cls + '">' +
      '<div class="kpi-top"><span class="kpi-ico">' + icon(def.icon) + '</span><span class="kpi-label">' + esc(def.label) + '</span></div>' +
      '<div class="kpi-value" title="' + esc(def.fmt(curVal)) + '">' + esc(def.fmt(curVal)) + '</div>' +
      '<div class="kpi-sub">' + esc(priorSub) + '</div>' +
      (priorAny ? yoyDeltaHTML(diff, def.invert, 'vs ' + priorShort, def.headcount ? 'headcount' : 'money') : '<span class="kpi-change neutral">' + esc(missingPriorText || 'No comparable prior period') + '</span>') +
      '<div class="yoy-kpi-foot">' + esc(curShort) + (newApps.length ? ' · like-for-like' : '') + '</div>' +
    '</div>';
  }).join('') + '</div>';

  // Side-by-side comparison table
  const rows = baseApps.map(app => {
    const c = curApps[app] || {};
    const p = prevApps[app] || {};
    const curValid = hasCur(app), prevValid = hasPrior(app);
    const curRev = curValid ? (c.revenue || 0) : null;
    const prevRev = prevValid ? (p.revenue || 0) : null;
    const curExp = curValid ? (c.expenses || 0) : null;
    const prevExp = prevValid ? (p.expenses || 0) : null;
    const curProfit = curValid ? (c.profit || 0) : null;
    const prevProfit = prevValid ? (p.profit || 0) : null;
    const curPct = curValid ? c.profitPct : null;
    const prevPct = prevValid ? p.profitPct : null;
    return {
      app, curValid, prevValid, newApp:priorAny && curValid && !prevValid,
      curRev, prevRev, curExp, prevExp, curProfit, prevProfit, curPct, prevPct,
      revD: curRev != null && prevRev != null ? curRev - prevRev : null,
      revPct: curRev != null && prevRev != null && Math.abs(prevRev) > 1e-9 ? (curRev - prevRev) / Math.abs(prevRev) * 100 : null,
      expD: curExp != null && prevExp != null ? curExp - prevExp : null,
      expPct: curExp != null && prevExp != null && Math.abs(prevExp) > 1e-9 ? (curExp - prevExp) / Math.abs(prevExp) * 100 : null,
      profitD: curProfit != null && prevProfit != null ? curProfit - prevProfit : null,
      profitPctChg: curProfit != null && prevProfit != null && Math.abs(prevProfit) > 1e-9 ? (curProfit - prevProfit) / Math.abs(prevProfit) * 100 : null,
      pp: curPct != null && prevPct != null ? curPct - prevPct : null
    };
  });
  const getters = {
    app:r => r.app,
    revenue:r => r.curRev, revenuePrior:r => r.prevRev, revenueDelta:r => r.revD, revenuePct:r => r.revPct,
    expenses:r => r.curExp, expensesPrior:r => r.prevExp, expensesDelta:r => r.expD, expensesPct:r => r.expPct,
    profit:r => r.curProfit, profitPrior:r => r.prevProfit, profitDelta:r => r.profitD, profitPctChg:r => r.profitPctChg,
    profitPct:r => r.curPct, profitPctPrior:r => r.prevPct, profitPctDelta:r => r.pp
  };
  let sorted = sortTableRows(rows, 'yoyTable', getters);
  if (!state.sort['yoyTable']) sorted = sorted.slice().sort((a, b) => (b.curProfit == null ? -1e18 : b.curProfit) - (a.curProfit == null ? -1e18 : a.curProfit));
  sorted = searchFilter(sorted, 'yoyTable', ['app']);
  const tableApps = newApps.length ? comparable : rows.filter(r => r.curValid || r.prevValid).map(r => r.app);
  const totCur = yoyTotalsFor(curAgg, tableApps, false);
  const totPrev = yoyTotalsFor(prevAgg, tableApps, false);
  const moneyDelta = v => v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + money(v);
  const pctDelta = v => v == null || !isFinite(v) ? '—' : signedPct(v);
  const noPriorCell = missingPriorText ? '<span class="na">' + esc(missingPriorText) + '</span>' : '<span class="na">No data</span>';
  const priorCell = (row, value) => !row.prevValid
    ? (priorMonthMissing ? noPriorCell : (row.newApp ? '<span class="yoy-new">New / no prior data</span>' : '<span class="na">No data</span>'))
    : value;
  const curCell = (row, value) => row.curValid ? value : '<span class="na">No data</span>';
  const deltaCls = (v, invert) => v == null ? '' : (invert ? (v > 0 ? 'neg' : v < 0 ? 'pos' : '') : (v >= 0 ? 'pos' : 'neg'));
  const tableHTML = '<section class="card"><div class="card-head"><div><h3>Side-by-side P&amp;L comparison</h3><p>' + esc(curLabelFull) + ' vs ' + esc(priorLabelFull) + ' · loss-making rows are highlighted · totals exclude apps without prior-year data when comparing</p></div></div><div class="card-body">' +
    tableTools('yoyTable', { search:true, file:exportName('year over year') }) +
    '<div class="table-scroll yoy-table-scroll"><table class="data yoy-table" id="yoyTable"><thead>' +
      '<tr>' + sortHeader('yoyTable', 'app', 'App', { rowspan:2 }) + '<th class="num" colspan="4" scope="colgroup">Revenue</th><th class="num" colspan="4" scope="colgroup">Expenses</th><th class="num" colspan="4" scope="colgroup">Profit / Loss</th><th class="num" colspan="3" scope="colgroup">Profit %</th></tr>' +
      '<tr>' +
        [['revenue',curShort],['revenuePrior',priorShort],['revenueDelta','Change'],['revenuePct','Change %']].map(p => sortHeader('yoyTable', p[0], p[1], { num:true })).join('') +
        [['expenses',curShort],['expensesPrior',priorShort],['expensesDelta','Change'],['expensesPct','Change %']].map(p => sortHeader('yoyTable', p[0], p[1], { num:true })).join('') +
        [['profit',curShort],['profitPrior',priorShort],['profitDelta','Change'],['profitPctChg','Change %']].map(p => sortHeader('yoyTable', p[0], p[1], { num:true })).join('') +
        [['profitPct',curShort],['profitPctPrior',priorShort],['profitPctDelta','Points']].map(p => sortHeader('yoyTable', p[0], p[1], { num:true })).join('') +
      '</tr></thead><tbody>' +
      (sorted.length ? sorted.map(r => {
        const loss = r.curProfit != null && r.curProfit < 0;
        return '<tr class="' + (loss ? 'loss-row ' : '') + '">' +
          '<td>' + appCell(r.app) + '</td>' +
          '<td class="num">' + curCell(r, money(r.curRev)) + '</td><td class="num">' + priorCell(r, money(r.prevRev)) + '</td><td class="num ' + deltaCls(r.revD, false) + '">' + moneyDelta(r.revD) + '</td><td class="num">' + pctDelta(r.revPct) + '</td>' +
          '<td class="num">' + curCell(r, money(r.curExp)) + '</td><td class="num">' + priorCell(r, money(r.prevExp)) + '</td><td class="num ' + deltaCls(r.expD, true) + '">' + moneyDelta(r.expD) + '</td><td class="num">' + pctDelta(r.expPct) + '</td>' +
          '<td class="num ' + (r.curProfit == null ? '' : (r.curProfit >= 0 ? 'pos' : 'neg')) + '">' + curCell(r, money(r.curProfit)) + '</td><td class="num">' + priorCell(r, money(r.prevProfit)) + '</td><td class="num ' + deltaCls(r.profitD, false) + '">' + moneyDelta(r.profitD) + '</td><td class="num">' + pctDelta(r.profitPctChg) + '</td>' +
          '<td class="num">' + curCell(r, pct(r.curPct)) + '</td><td class="num">' + priorCell(r, pct(r.prevPct)) + '</td><td class="num ' + deltaCls(r.pp, false) + '">' + (r.pp == null ? '—' : signedPP(r.pp)) + '</td>' +
        '</tr>';
      }).join('') : '<tr class="empty-row"><td colspan="16">No apps match your search.</td></tr>') +
      '<tr class="total-row"><td>Total <span class="yoy-total-label">' + (newApps.length ? 'like-for-like' : 'displayed apps') + '</span></td>' +
        '<td class="num">' + money(totCur.revenue) + '</td><td class="num">' + (priorAny ? money(totPrev.revenue) : noPriorCell) + '</td><td class="num ' + deltaCls(priorAny ? totCur.revenue - totPrev.revenue : null, false) + '">' + (priorAny ? moneyDelta(totCur.revenue - totPrev.revenue) : '—') + '</td><td class="num">' + (priorAny && totPrev.revenue ? pctDelta((totCur.revenue - totPrev.revenue) / Math.abs(totPrev.revenue) * 100) : '—') + '</td>' +
        '<td class="num">' + money(totCur.expenses) + '</td><td class="num">' + (priorAny ? money(totPrev.expenses) : noPriorCell) + '</td><td class="num ' + deltaCls(priorAny ? totCur.expenses - totPrev.expenses : null, true) + '">' + (priorAny ? moneyDelta(totCur.expenses - totPrev.expenses) : '—') + '</td><td class="num">' + (priorAny && totPrev.expenses ? pctDelta((totCur.expenses - totPrev.expenses) / Math.abs(totPrev.expenses) * 100) : '—') + '</td>' +
        '<td class="num ' + (totCur.profit >= 0 ? 'pos' : 'neg') + '">' + money(totCur.profit) + '</td><td class="num">' + (priorAny ? money(totPrev.profit) : noPriorCell) + '</td><td class="num ' + deltaCls(priorAny ? totCur.profit - totPrev.profit : null, false) + '">' + (priorAny ? moneyDelta(totCur.profit - totPrev.profit) : '—') + '</td><td class="num">' + (priorAny && totPrev.profit ? pctDelta((totCur.profit - totPrev.profit) / Math.abs(totPrev.profit) * 100) : '—') + '</td>' +
        '<td class="num">' + pct(totCur.profitPct) + '</td><td class="num">' + (priorAny ? pct(totPrev.profitPct) : '—') + '</td><td class="num ' + deltaCls(priorAny && totCur.profitPct != null && totPrev.profitPct != null ? totCur.profitPct - totPrev.profitPct : null, false) + '">' + (priorAny && totCur.profitPct != null && totPrev.profitPct != null ? signedPP(totCur.profitPct - totPrev.profitPct) : '—') + '</td>' +
      '</tr>' +
    '</tbody></table></div>' +
    '<div class="table-note">“New / no prior data” means the app did not exist or was not reported in the prior period; it is excluded from total growth. “' + esc(missingPriorText || 'No data') + '” means the prior-year month itself is missing. Profit % change is shown in percentage points (pp).</div>' +
  '</div></section>';

  // Grouped bar data
  const barsHave = baseApps.some(a => hasCur(a) || (priorAny && hasPrior(a)));
  const barsChart = chartShell('yoyBars', metricLabel(metric) + ' by app', curShort + ' vs ' + priorShort + ' · selected apps', { hasData:barsHave, actions:'<span class="badge blue">' + esc(metricShort(metric)) + '</span>' });

  // Profit movement
  const groupApps = state.yoyAllApps ? null : baseApps;
  const curGroupsAll = yoyGroupTotals(curAgg, groupApps);
  const prevGroups = yoyGroupTotals(prevAgg, groupApps);
  const newGroups = newApps.length ? yoyGroupTotals(curAgg, newApps) : { Salary:0, Ads:0, Camp:0, 'Software/Cloud':0, Office:0, Other:0 };
  const curGroups = {
    Salary:round2(curGroupsAll.Salary - (newGroups.Salary || 0)),
    Ads:round2(curGroupsAll.Ads - (newGroups.Ads || 0)),
    Camp:round2(curGroupsAll.Camp - (newGroups.Camp || 0)),
    'Software/Cloud':round2(curGroupsAll['Software/Cloud'] - (newGroups['Software/Cloud'] || 0)),
    Office:round2(curGroupsAll.Office - (newGroups.Office || 0)),
    Other:round2(curGroupsAll.Other - (newGroups.Other || 0))
  };
  const liveOther = round2(curLike.expenses - curGroups.Salary - curGroups.Ads);
  const prevOther = round2(prevLike.expenses - prevGroups.Salary - prevGroups.Ads);
  const revDelta = round2(curLike.revenue - prevLike.revenue);
  const salDelta = round2(curGroups.Salary - prevGroups.Salary);
  const adsDelta = round2(curGroups.Ads - prevGroups.Ads);
  const otherDelta = round2(liveOther - prevOther);
  const profitDelta = round2(curLike.profit - prevLike.profit);
  const moveHave = priorAny && d.currentAvailable;
  const moveChart = chartShell('yoyMove', 'What moved profit / loss', (priorShort === 'the prior period' ? 'Prior period' : priorShort) + ' → ' + curShort + ' · profit impact of each driver', { hasData:moveHave, height:'sm', emptyTitle:missingPriorText || 'No comparison available', emptyMsg:'Add the prior-year month tab to see the profit bridge.' });

  // Trend
  const prevFy = shiftFy(state.fy, -1);
  const fyLabels = MONTH_NAMES.slice(3).concat(MONTH_NAMES.slice(0, 3));
  const trendCurKeys = fyMonths(state.fy), trendPrevKeys = fyMonths(prevFy);
  const trendCur = trendCurKeys.map(k => { const pm = processedMonth(k); return pm ? yoyCompanyVal(pm.company, metric) : null; });
  const trendPrev = trendPrevKeys.map(k => { const pm = processedMonth(k); return pm ? yoyCompanyVal(pm.company, metric) : null; });
  const trendHave = trendCur.some(v => v != null) || trendPrev.some(v => v != null);
  const trendChart = chartShell('yoyTrend', '12-month trend · ' + state.fy + ' vs ' + prevFy, 'Apr to Mar · company totals · same months line up across both years', { hasData:trendHave, height:'sm', actions:'<span class="badge blue">' + esc(metricShort(metric)) + '</span>' });

  // Line comparison tables
  function lineTableHTML(id, title, sub, kind) {
    const curMap = yoyLineTotals(curAgg, kind);
    const prevMap = yoyLineTotals(prevAgg, kind);
    const lines = uniq(Object.keys(curMap).concat(Object.keys(prevMap))).map(line => ({
      line, cur:curMap[line] || 0, prior:prevMap[line] || 0
    })).filter(x => x.cur || x.prior).sort((a, b) => Math.max(b.cur, b.prior) - Math.max(a.cur, a.prior)).slice(0, 10);
    return '<section class="card"><div class="card-head"><div><h3>' + esc(title) + '</h3><p>' + esc(sub) + '</p></div><button class="btn sm" type="button" data-csv="' + id + '" data-file="' + esc(exportName(title)) + '">' + icon('download') + ' CSV</button></div><div class="card-body">' +
      '<div class="table-scroll short"><table class="data compact" id="' + id + '"><thead><tr><th>Line</th><th class="num">' + esc(curShort) + '</th><th class="num">' + esc(priorShort) + '</th><th class="num">Change</th><th class="num">Change %</th></tr></thead><tbody>' +
      (lines.length ? lines.map(x => {
        const diff = priorAny ? x.cur - x.prior : null;
        const p = priorAny && x.prior ? diff / Math.abs(x.prior) * 100 : null;
        return '<tr><td>' + esc(x.line) + '</td><td class="num">' + money(x.cur) + '</td><td class="num">' + (priorAny ? money(x.prior) : noPriorCell) + '</td><td class="num ' + deltaCls(diff, kind === 'exp') + '">' + (priorAny ? moneyDelta(diff) : '—') + '</td><td class="num">' + (priorAny ? pctDelta(p) : '—') + '</td></tr>';
      }).join('') : '<tr class="empty-row"><td colspan="5">No lines for this period.</td></tr>') +
      '</tbody></table></div><div class="table-note">Top 10 lines by the larger of the two periods. Shared overhead lines are included.</div></div></section>';
  }
  const expLinesTable = lineTableHTML('yoyExpLines', 'Top 10 expense lines', 'Where the cost moved between the two periods', 'exp');
  const revLinesTable = lineTableHTML('yoyRevLines', 'Revenue streams', 'Magic Bid, Astrology, Services and other streams', 'rev');

  // Insights
  const insights = [];
  if (!priorAny) {
    insights.push('<b>No prior-year months are loaded.</b> Add tabs named like <b>' + esc(d.priorKeys.length ? monthLabel(d.priorKeys[0]) : 'Nov-25') + '</b> to the sheet or upload an FY 25-26 workbook to unlock growth comparisons.');
  } else {
    const revMoves = comparable.map(app => {
      const c = curApps[app], p = prevApps[app];
      if (!c || !p || !p.revenue) return null;
      return { app, cur:c.revenue, prev:p.revenue, pct:(c.revenue - p.revenue) / Math.abs(p.revenue) * 100 };
    }).filter(Boolean).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 2);
    revMoves.forEach(x => {
      insights.push('<b>' + esc(x.app) + '</b> revenue is <b>' + (x.pct >= 0 ? 'up ' : 'down ') + esc(pct(Math.abs(x.pct))) + '</b> vs ' + esc(priorShort) + ' (' + money(x.prev) + ' → ' + money(x.cur) + ').');
    });
    const adsPct = prevGroups.Ads ? adsDelta / Math.abs(prevGroups.Ads) * 100 : null;
    if (adsDelta) {
      insights.push('Ads cost <b>' + (adsDelta > 0 ? 'rose ' : 'fell ') + money(Math.abs(adsDelta)) + '</b>' + (adsPct != null ? ' (' + signedPct(adsPct) + ')' : '') + ' vs ' + esc(priorShort) + '.');
    }
    const drivers = [
      { label:'revenue', v:revDelta },
      { label:'salary cost', v:-salDelta },
      { label:'ads cost', v:-adsDelta },
      { label:'other expenses', v:-otherDelta }
    ].sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    if (drivers[0] && drivers[0].v) {
      insights.push('The biggest profit driver was <b>' + esc(drivers[0].label) + '</b>, ' + (drivers[0].v >= 0 ? 'adding ' : 'reducing profit by ') + '<b>' + money(Math.abs(drivers[0].v)) + '</b>; net profit moved ' + (profitDelta >= 0 ? 'up ' : 'down ') + '<b>' + money(Math.abs(profitDelta)) + '</b>.');
    }
    if (curLike.profitPct != null && prevLike.profitPct != null) {
      insights.push('Profit margin is <b>' + pct(curLike.profitPct) + '</b> vs <b>' + pct(prevLike.profitPct) + '</b> (' + signedPP(curLike.profitPct - prevLike.profitPct) + ').');
    }
    if (curLike.headcount && prevLike.headcount) {
      insights.push('Headcount is <b>' + hc(curLike.headcount) + '</b> vs <b>' + hc(prevLike.headcount) + '</b> (' + (curLike.headcount >= prevLike.headcount ? '+' : '') + hc(curLike.headcount - prevLike.headcount) + ').');
    }
    if (newApps.length) {
      insights.push('<b>' + esc(newApps.join(', ')) + '</b> ' + (newApps.length === 1 ? 'has' : 'have') + ' no prior-year data and ' + (newApps.length === 1 ? 'is' : 'are') + ' excluded from total growth.');
    }
  }

  afterRender.push(() => {
    if (barsHave) {
      const labels = baseApps.map(appShort);
      const curData = baseApps.map(a => hasCur(a) ? yoyAppVal(curApps[a], metric) : null);
      const prevData = baseApps.map(a => priorAny && hasPrior(a) ? yoyAppVal(prevApps[a], metric) : null);
      makeBarChart('yoyBars', labels, [
        { label:priorShort === 'the prior period' ? 'Prior period' : priorShort, data:prevData, backgroundColor:'#94a3b8', borderColor:'#94a3b8', borderWidth:1, borderRadius:4 },
        { label:curShort, data:curData, backgroundColor:cssVar('--accent'), borderColor:cssVar('--accent'), borderWidth:1, borderRadius:4 }
      ], { pct:metric === 'profitPct', headcount:metric === 'headcount', rotate:labels.length > 6 ? 30 : 0, maxTicks:12, tooltipMode:'index' });
    }
    if (moveHave) {
      const moveLabels = ['Revenue', 'Salary cost', 'Ads cost', 'Other costs', 'Net profit'];
      const moveVals = [revDelta, -salDelta, -adsDelta, -otherDelta, profitDelta];
      makeBarChart('yoyMove', moveLabels, [{
        label:'Profit impact',
        data:moveVals,
        backgroundColor:moveVals.map((v, i) => i === moveVals.length - 1 ? (v >= 0 ? '#16a34a' : '#dc2626') : (v >= 0 ? '#22c55e' : '#ef4444')),
        borderRadius:4
      }], { maxTicks:6, tooltipMode:'index' });
    }
    if (trendHave) {
      makeLineChart('yoyTrend', fyLabels, [
        { label:prevFy, data:trendPrev, borderColor:'#94a3b8', backgroundColor:'transparent', borderWidth:2, pointRadius:2.2, tension:.28, spanGaps:false },
        { label:state.fy, data:trendCur, borderColor:cssVar('--accent'), backgroundColor:hexA(cssVar('--accent'), .1), fill:true, borderWidth:2, pointRadius:2.4, tension:.28, spanGaps:false }
      ], { pct:metric === 'profitPct', headcount:metric === 'headcount', maxTicks:12 });
    }
  });

  return lead('Year-over-year comparison', 'Like-for-like comparison of the same period across financial years. Prior-year months are detected from tab names, and missing months are never shown as zero.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(metricLabel(metric)) + '</span>' + (priorMonthMissing ? '<span class="badge amber">' + esc(missingPriorText) + '</span>' : '')) +
    controls + banner + kpiHTML +
    '<div style="margin-top:14px">' + tableHTML + '</div>' +
    '<div class="grid g-2" style="margin-top:14px">' + barsChart + moveChart + '</div>' +
    '<div style="margin-top:14px">' + trendChart + '</div>' +
    '<div class="grid g-2" style="margin-top:14px">' + expLinesTable + revLinesTable + '</div>' +
    '<div style="margin-top:14px">' + insightList(insights) + '</div>';
}

