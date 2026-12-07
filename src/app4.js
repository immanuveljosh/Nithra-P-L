/* --------------------------------------------------------------------------
   14. App Details page
   -------------------------------------------------------------------------- */
const LINE_PALETTE = ['#2563eb','#db2777','#7c3aed','#0891b2','#ea580c','#16a34a','#ca8a04','#dc2626','#0d9488','#64748b','#a16207','#9333ea'];
function lineColor(i) { return LINE_PALETTE[i % LINE_PALETTE.length]; }

function appMonthlySeries(app, line, months, kind) {
  return months.map(k => {
    const pm = processedMonth(k);
    const a = pm && pm.apps[app];
    if (!a || a.columnMissing) return null;
    const map = kind === 'rev' ? a.revLines : a.expLines;
    return map[line] || 0;
  });
}
function lineSeriesAcross(pm, line, kind) {
  return pm.periods.map(p => {
    const m = processedMonth(p.month);
    if (!m) return null;
    let total = 0; let any = false;
    Object.keys(m.apps).forEach(app => {
      if (m.apps[app].columnMissing) return;
      const map = kind === 'rev' ? m.apps[app].revLines : m.apps[app].expLines;
      total += (map[line] || 0) * (p.weight == null ? 1 : p.weight); any = true;
    });
    return any ? total : null;
  });
}
function lineAggregate(agg) {
  const out = {};
  Object.keys(agg.apps).forEach(app => {
    const ad = agg.apps[app];
    ['revLines','expLines'].forEach(kind => {
      const key = kind === 'revLines' ? 'rev' : 'exp';
      Object.keys(ad[kind] || {}).forEach(line => {
        if (!out[line]) out[line] = { line, kind:key, total:0, apps:{} };
        out[line].total += ad[kind][line];
        out[line].apps[app] = (out[line].apps[app] || 0) + ad[kind][line];
      });
    });
  });
  Object.keys(out).forEach(line => {
    const entries = Object.keys(out[line].apps).map(a => ({ app:a, v:out[line].apps[a] })).sort((a, b) => b.v - a.v);
    out[line].topApp = entries[0] ? entries[0].app : '';
    out[line].topValue = entries[0] ? entries[0].v : 0;
  });
  return out;
}
function topLineNames(agg, kind, n) {
  const aggLines = lineAggregate(agg);
  return Object.values(aggLines).filter(x => x.kind === kind).sort((a, b) => b.total - a.total).slice(0, n).map(x => x.line);
}
function momData(app, field) {
  const rows = appMonthly(app, field || 'profit').filter(x => x.value != null);
  const last = rows.slice(-4);
  const chips = [];
  for (let i = 1; i < last.length; i++) {
    const prev = last[i - 1].value, cur = last[i].value;
    let pctv = null;
    if (Math.abs(prev) > 1e-9) pctv = (cur - prev) / Math.abs(prev) * 100;
    chips.push({ label:last[i].label, pct:pctv, cur, prev });
  }
  return { chips, spark:rows.slice(-6).map(x => x.value), labels:rows.slice(-6).map(x => x.label) };
}
function momChipsHTML(chips) {
  if (!chips.length) return '<span class="na">—</span>';
  return '<div class="mom-chips">' + chips.slice(-3).map(c =>
    '<span class="mom-chip ' + (c.pct == null ? '' : c.pct >= 0 ? 'up' : 'down') + '" title="' + esc(c.label) + ': ' + money(c.prev) + ' → ' + money(c.cur) + '">' + (c.pct == null ? '—' : signedPct(c.pct, 0)) + '</span>'
  ).join('') + '</div>';
}

function pageApps(ctx) {
  const { pm, agg } = ctx;
  let app = state.detailApp;
  if (!visibleApps().includes(app)) app = visibleApps()[0];
  state.detailApp = app;
  const a = agg.apps[app] || { revenue:0, expenses:0, profit:0, profitPct:null, headcount:0, revLines:{}, expLines:{}, perEmployee:{} };
  const isOther = app === OTHER;
  const months = pm.months.length ? pm.months : reportedMonths();
  const labels = months.map(monthLabel);
  const select = '<label class="fb-field" style="min-width:210px"><span>App</span><select id="detailAppSelect" aria-label="Choose app">' +
    visibleApps().map(x => '<option value="' + esc(x) + '"' + (x === app ? ' selected' : '') + '>' + esc(x) + (x === OTHER ? ' · shared overhead' : '') + '</option>').join('') + '</select></label>';

  const kpis = [
    ['Revenue', money(a.revenue), 'wallet', ''],
    ['Expenses', money(a.expenses), 'expenses', 'k-amber'],
    ['Profit / Loss', money(a.profit), 'pnl', a.profit >= 0 ? 'k-green' : 'k-red'],
    ['Profit %', pct(a.profitPct), 'percent', a.profitPct >= 0 ? 'k-green' : 'k-red'],
    ['Headcount', hc(a.headcount), 'users', ''],
    ['Revenue / employee', money(a.perEmployee.revenue), 'spark', '']
  ];
  const kpiHTML = '<div class="grid g-kpi">' + kpis.map(k =>
    '<div class="card kpi ' + k[3] + '"><div class="kpi-top"><span class="kpi-ico">' + icon(k[2]) + '</span><span class="kpi-label">' + esc(k[0]) + '</span></div><div class="kpi-value" title="' + esc(k[1]) + '">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(periodLabel()) + '</div></div>'
  ).join('') + '</div>';

  const trendHTML = chartShell('detTrend', 'Monthly trend', 'Revenue, expenses and profit · ' + esc(app), { height:'', hasData:months.length > 0 });
  const revTop = Object.keys(a.revLines || {}).sort((x, y) => a.revLines[y] - a.revLines[x]).slice(0, 6);
  const expGroups = groupTotals(a);
  const revChart = chartShell('detRev', 'Revenue streams', 'Top streams for ' + app + ' · stacked by month', { height:'sm', hasData:revTop.length > 0 });
  const expChart = chartShell('detExp', 'Expense structure', 'Cost groups · stacked by month', { height:'sm', hasData:Object.keys(a.expLines || {}).length > 0 });

  const revLines = Object.keys(a.revLines || {}).map(line => ({ line, amount:a.revLines[line], share:a.revenue ? a.revLines[line] / a.revenue * 100 : 0 })).sort((x, y) => y.amount - x.amount);
  const expLines = Object.keys(a.expLines || {}).map(line => ({ line, amount:a.expLines[line], share:a.expenses ? a.expLines[line] / a.expenses * 100 : 0 })).sort((x, y) => y.amount - x.amount);

  const revTable = '<section class="card"><div class="card-head"><div><h3>Revenue line items</h3><p>All revenue streams for ' + esc(app) + ' · ' + esc(periodLabel()) + '</p></div></div><div class="card-body">' + tableTools('detRevTable', { search:true, file:exportName('revenue lines ' + app) }) +
    '<div class="table-scroll short"><table class="data" id="detRevTable"><thead><tr><th>Line</th><th class="num">Amount</th><th class="num">% of revenue</th><th class="num">Share bar</th></tr></thead><tbody>' +
    (revLines.length ? revLines.map(r => '<tr><td>' + esc(r.line) + '</td><td class="num">' + money(r.amount) + '</td><td class="num">' + pct(r.share) + '</td><td class="num"><span class="rank-bar" style="display:inline-block;width:90px"><i style="display:block;width:' + clamp(r.share, 2, 100) + '%;height:100%;background:' + appColor(app) + '"></i></span></td></tr>').join('') : '<tr class="empty-row"><td colspan="4">No revenue lines in this period.</td></tr>') +
    '</tbody></table></div></div></section>';

  const expTable = '<section class="card"><div class="card-head"><div><h3>Expense line items</h3><p>All expense lines for ' + esc(app) + ' · ' + esc(periodLabel()) + '</p></div></div><div class="card-body">' + tableTools('detExpTable', { search:true, file:exportName('expense lines ' + app) }) +
    '<div class="table-scroll"><table class="data" id="detExpTable"><thead><tr><th>Line</th><th class="num">Amount</th><th class="num">% of expenses</th><th class="num">Share bar</th></tr></thead><tbody>' +
    (expLines.length ? expLines.map(r => '<tr><td>' + esc(r.line) + '</td><td class="num">' + money(r.amount) + '</td><td class="num">' + pct(r.share) + '</td><td class="num"><span class="rank-bar" style="display:inline-block;width:90px"><i style="display:block;width:' + clamp(r.share, 1, 100) + '%;height:100%;background:' + (r.line === 'Shared Overhead Allocation' ? '#94a3b8' : '#f97316') + '"></i></span></td></tr>').join('') : '<tr class="empty-row"><td colspan="4">No expense lines in this period.</td></tr>') +
    '</tbody></table></div></div></section>';

  const top5 = expLines.slice(0, 5);
  const top5HTML = '<section class="card"><div class="card-head"><div><h3>Top 5 expense lines</h3><p>Largest cost drivers · ' + esc(app) + '</p></div></div><div class="card-body"><div class="rank-list">' +
    top5.map((r, i) => '<div class="rank-row" style="grid-template-columns:22px 10px minmax(90px,1fr) 80px 50px"><span class="rank-num">' + (i + 1) + '</span><span class="swatch" style="background:' + (r.line === 'Shared Overhead Allocation' ? '#94a3b8' : '#f97316') + '"></span><span class="rank-name" title="' + esc(r.line) + '">' + esc(r.line) + '</span><span class="rank-val">' + money(r.amount) + '</span><span class="rank-pct">' + pct(r.share) + '</span></div>').join('') +
    '</div></div></section>';

  const mom = momData(app, 'revenue');
  const momCards = mom.chips.slice(-3).map(c =>
    '<div class="growth-card"><span>' + esc(c.label) + '</span><strong class="' + (c.pct == null ? '' : c.pct >= 0 ? 'pos' : 'neg') + '">' + (c.pct == null ? '—' : signedPct(c.pct, 1)) + '</strong><small>' + money(c.prev) + ' → ' + money(c.cur) + '</small></div>'
  ).join('');
  const momHTML = '<section class="card"><div class="card-head"><div><h3>MoM revenue growth</h3><p>Last three reported month transitions · ' + esc(app) + '</p></div><span style="display:flex;align-items:center;gap:6px;color:var(--muted);font-size:10px">' + sparkline(mom.spark, appColor(app), 100, 28) + '</span></div><div class="card-body"><div class="growth-cards">' +
    (momCards || '<div class="callout">Not enough monthly data for MoM growth.</div>') + '</div></div></section>';

  if (isOther) {
    afterRender.push(() => {});
  }

  // Ride baseline
  const baseline = DS.data.rideBaseline || [];
  const showRide = app === 'Nithra Ride' && baseline.length;
  const rideHTML = showRide ? '<section class="card"><div class="card-head"><div><h3>Pre-FY baseline · Jan–Mar 26</h3><p>From the Ride detail tab — a reference for the launch period</p></div><label class="fb-check"><input type="checkbox" id="rideBaselineToggle"' + (state.rideBaseline ? ' checked' : '') + '> Show baseline in trend</label></div><div class="card-body"><div class="grid g-3">' +
    baseline.map(b => '<div class="growth-card"><span>' + esc(b.label) + '</span><strong class="' + (b.profit >= 0 ? 'pos' : 'neg') + '">' + money(b.profit) + '</strong><small>Rev ' + money(b.revenue) + ' · Exp ' + money(b.expenses) + ' · ' + pct(b.profitPct) + '</small></div>').join('') +
    '</div></div></section>' : '';

  afterRender.push(() => {
    const trendLabels = (state.rideBaseline && showRide) ? baseline.map(b => b.label).concat(labels) : labels;
    const revData = (state.rideBaseline && showRide) ? baseline.map(b => b.revenue).concat(months.map(k => { const m = processedMonth(k); return m && m.apps[app] ? m.apps[app].revenue : null; })) : months.map(k => { const m = processedMonth(k); return m && m.apps[app] ? m.apps[app].revenue : null; });
    const expData = (state.rideBaseline && showRide) ? baseline.map(b => b.expenses).concat(months.map(k => { const m = processedMonth(k); return m && m.apps[app] ? m.apps[app].expenses : null; })) : months.map(k => { const m = processedMonth(k); return m && m.apps[app] ? m.apps[app].expenses : null; });
    const profData = (state.rideBaseline && showRide) ? baseline.map(b => b.profit).concat(months.map(k => { const m = processedMonth(k); return m && m.apps[app] ? m.apps[app].profit : null; })) : months.map(k => { const m = processedMonth(k); return m && m.apps[app] ? m.apps[app].profit : null; });
    makeLineChart('detTrend', trendLabels, [
      { label:'Revenue', data:revData, borderColor:cssVar('--accent'), backgroundColor:hexA(cssVar('--accent'), .08), fill:true, tension:.28, pointRadius:2.2, borderWidth:2 },
      { label:'Expenses', data:expData, borderColor:'#f97316', backgroundColor:'transparent', tension:.28, pointRadius:2.2, borderWidth:2 },
      { label:'Profit', data:profData, borderColor:'#16a34a', backgroundColor:'transparent', tension:.28, pointRadius:2.2, borderWidth:2 }
    ]);
    if (revTop.length) {
      makeBarChart('detRev', labels, revTop.map((line, i) => ({
        label:line, data:appMonthlySeries(app, line, months, 'rev'), backgroundColor:lineColor(i), borderRadius:2
      })).concat([{ label:'Other streams', data:months.map(k => { const m = processedMonth(k); const ad = m && m.apps[app]; if (!ad || ad.columnMissing) return null; return Math.max(0, (ad.revenue || 0) - revTop.reduce((s, l) => s + (ad.revLines[l] || 0), 0)); }), backgroundColor:'#cbd5e1', borderRadius:2 }]), { stacked:true, maxTicks:12 });
    }
    if (Object.keys(a.expLines).length) {
      makeBarChart('detExp', labels, GROUPS.map(g => ({
        label:g, data:months.map(k => { const m = processedMonth(k); const ad = m && m.apps[app]; if (!ad || ad.columnMissing) return null; return sum(Object.keys(ad.expLines).filter(l => fmtGroup(l) === g).map(l => ad.expLines[l])); }), backgroundColor:GROUP_COLORS[g], borderRadius:2
      })), { stacked:true, maxTicks:12 });
    }
  });

  return lead('App deep-dive · ' + app, isOther ? 'Other Revenue is the shared-overhead bucket, not an operating app. Use Overheads & Mapping to reassign its revenue lines.' : 'Revenue streams, cost structure, line-item detail and momentum for one app.', select + '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>') +
    (isOther ? '<div class="callout info" style="margin-bottom:14px">' + icon('info') + ' This bucket is excluded from Best/Worst app rankings. Its net cost is the shared overhead that can be allocated across operating apps.</div>' : '') +
    kpiHTML + '<div class="grid g-2" style="margin-top:14px">' + trendHTML + momHTML + '</div>' +
    (rideHTML ? '<div style="margin-top:14px">' + rideHTML + '</div>' : '') +
    '<div class="grid g-2" style="margin-top:14px">' + revChart + expChart + '</div>' +
    '<div style="margin-top:14px">' + top5HTML + '</div>' +
    '<div class="grid g-2" style="margin-top:14px">' + revTable + expTable + '</div>';
}

/* --------------------------------------------------------------------------
   15. Trends page
   -------------------------------------------------------------------------- */
function pageTrends(ctx) {
  const { pm, agg } = ctx;
  const apps = state.apps.filter(a => visibleApps().includes(a) && a !== OTHER);
  const labels = pm.periods.map(p => p.label);
  const has = pm.periods.length > 0;
  const metric = state.trendMetric || state.metric;
  const trend = chartShell('trLine', 'Multi-app trend', metricShort(metric) + ' · ' + apps.map(appShort).join(' vs '), { hasData:has && apps.length > 0, height:'lg' });
  const combo = chartShell('trCombo', 'Revenue, expenses & profit %', 'Bars = revenue and expenses · line = profit % (right axis)', { hasData:has, height:'lg' });

  const monthRows = pm.periods.map(p => {
    const m = processedMonth(p.month);
    return { p, m };
  });
  const totalRevenue = agg.company.revenue, totalExp = agg.company.expenses;
  const header = '<div class="card-head"><div><h3>Month-over-month table</h3><p>Company totals, margins and period-over-period change</p></div>' + tableTools('trTable', { search:false, file:exportName('trends') }) + '</div>';
  const table = '<section class="card">' + header + '<div class="card-body"><div class="table-scroll"><table class="data" id="trTable"><thead><tr><th>Period</th><th class="num">Revenue</th><th class="num">Expenses</th><th class="num">Profit/Loss</th><th class="num">Profit %</th><th class="num">MoM revenue</th><th class="num">MoM profit</th></tr></thead><tbody>' +
    monthRows.map(({ p, m }, i) => {
      if (!m) return '<tr><td>' + esc(p.label) + '</td><td class="na" colspan="6">No data</td></tr>';
      const prev = i > 0 ? monthRows[i - 1].m : null;
      const revMom = prev && prev.company.revenue ? (m.company.revenue - prev.company.revenue) / prev.company.revenue * 100 : null;
      const profMom = prev && Math.abs(prev.company.profit) > 1e-9 ? (m.company.profit - prev.company.profit) / Math.abs(prev.company.profit) * 100 : null;
      return '<tr><td>' + esc(p.label) + '</td><td class="num">' + money(m.company.revenue) + '</td><td class="num">' + money(m.company.expenses) + '</td><td class="num ' + (m.company.profit >= 0 ? 'pos' : 'neg') + '">' + money(m.company.profit) + '</td><td class="num">' + pct(m.company.profitPct) + '</td><td class="num">' + (revMom == null ? '—' : '<span class="momo ' + (revMom >= 0 ? 'up' : 'down') + '">' + (revMom >= 0 ? '▲' : '▼') + ' ' + signedPct(revMom, 1) + '</span>') + '</td><td class="num">' + (profMom == null ? '—' : '<span class="momo ' + (profMom >= 0 ? 'up' : 'down') + '">' + (profMom >= 0 ? '▲' : '▼') + ' ' + signedPct(profMom, 1) + '</span>') + '</td></tr>';
    }).join('') +
    '<tr class="total-row"><td>Total</td><td class="num">' + money(totalRevenue) + '</td><td class="num">' + money(totalExp) + '</td><td class="num ' + (agg.company.profit >= 0 ? 'pos' : 'neg') + '">' + money(agg.company.profit) + '</td><td class="num">' + pct(agg.company.profitPct) + '</td><td class="num">—</td><td class="num">—</td></tr>' +
    '</tbody></table></div></div></section>';

  afterRender.push(() => {
    if (!has) return;
    makeLineChart('trLine', labels, appDatasets(pm, apps, metric), { pct:metric === 'profitPct', headcount:metric === 'headcount', maxTicks:16 });
    const rev = companySeries(pm, 'revenue');
    const exp = companySeries(pm, 'expenses');
    const pcts = companySeries(pm, 'profitPct');
    mkChart('trCombo', {
      data:{
        labels,
        datasets:[
          { type:'bar', label:'Revenue', data:rev, backgroundColor:hexA('#2563eb', .82), borderRadius:3, yAxisID:'y', order:2 },
          { type:'bar', label:'Expenses', data:exp, backgroundColor:hexA('#f97316', .72), borderRadius:3, yAxisID:'y', order:3 },
          { type:'line', label:'Profit %', data:pcts, borderColor:'#16a34a', backgroundColor:'transparent', borderWidth:2.2, pointRadius:2, yAxisID:'y1', tension:.28, order:1 }
        ]
      },
      options:Object.assign(baseOptions({ maxTicks:16 }), {
        scales:{
          x:{ grid:{ display:false }, ticks:{ maxRotation:labels.length > 8 ? 35 : 0, autoSkip:true, maxTicksLimit:16, font:{ size:9.5 } } },
          y:{ beginAtZero:true, grid:{ color:cssVar('--chart-grid') }, ticks:{ callback:v => moneyAxis(v), font:{ size:9.5 } } },
          y1:{ position:'right', grid:{ display:false }, min:state.comboScale === 'focus' ? -100 : undefined, max:state.comboScale === 'focus' ? 100 : undefined, ticks:{ callback:v => pct(v, 0), font:{ size:9.5 } } }
        }
      })
    });
  });

  const comboActions = '<div class="segmented" role="group" aria-label="Profit % scale"><button type="button" data-combo-scale="auto" class="' + (state.comboScale === 'auto' ? 'on' : '') + '">Auto %</button><button type="button" data-combo-scale="focus" class="' + (state.comboScale === 'focus' ? 'on' : '') + '">Focus −100 to +100</button></div>';
  const trendActions = '<select id="trendMetric" aria-label="Trend metric" style="height:28px;border:1px solid var(--border);border-radius:7px;background:var(--surface);font-size:11px">' +
    [['revenue','Revenue'],['expenses','Expenses'],['profit','Profit/Loss'],['profitPct','Profit %'],['perEmployee','Per Employee'],['headcount','Headcount']].map(m => '<option value="' + m[0] + '"' + (metric === m[0] ? ' selected' : '') + '>' + m[1] + '</option>').join('') + '</select>';

  return lead('Trends over time', 'See momentum, margin shifts and the shape of the business across months or estimated weeks.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>' + (pm.weekly ? '<span class="badge amber">Weekly = estimated from monthly data</span>' : '')) +
    '<div class="grid g-2" style="margin-bottom:14px">' +
      chartShell('trLine', 'Multi-app trend', metricShort(metric) + ' · ' + apps.map(appShort).join(' vs '), { hasData:has && apps.length > 0, height:'lg', actions:trendActions }) +
      chartShell('trCombo', 'Revenue, expenses & profit %', 'Bars = revenue and expenses · line = profit % (right axis)', { hasData:has, height:'lg', actions:comboActions }) +
    '</div>' + table;
}

/* --------------------------------------------------------------------------
   16. Revenue page
   -------------------------------------------------------------------------- */
function breakdownPage(kind) {
  return function (ctx) {
    const { pm, agg } = ctx;
    const isRev = kind === 'rev';
    const noun = isRev ? 'Revenue' : 'Expenses';
    const apps = visibleApps();
    const labels = pm.periods.map(p => p.label);
    const total = isRev ? agg.company.revenue : agg.company.expenses;
    const has = pm.periods.length > 0 && total !== 0;
    const topLines = topLineNames(agg, kind, 9);
    const lineAgg = lineAggregate(agg);
    const allLines = Object.values(lineAgg).filter(x => x.kind === kind);
    const lineTotal = sum(allLines.map(x => x.total));

    const chartApps = chartShell('bdApps', noun + ' by app', 'Stacked across ' + (pm.weekly ? 'weeks' : 'months') + ' · all apps', { hasData:has, height:'lg' });
    const chartLines = chartShell('bdLines', noun + ' by line item', 'Top ' + topLines.length + ' lines + other · stacked across ' + (pm.weekly ? 'weeks' : 'months'), { hasData:has && topLines.length > 0, height:'lg' });

    const appRows = apps.map(app => {
      const a = agg.apps[app];
      return { app, revenue:a.revenue, expenses:a.expenses, profit:a.profit, value:isRev ? a.revenue : a.expenses, headcount:a.headcount, perEmployee:isRev ? a.perEmployee.revenue : a.perEmployee.expenses, shared:app === OTHER };
    });
    const getters = { app:r => r.app, value:r => r.value, share:r => total ? r.value / total * 100 : 0, perEmployee:r => r.perEmployee, headcount:r => r.headcount };
    let appRowsSorted = sortTableRows(appRows, 'bdAppTable', getters);
    if (!state.sort['bdAppTable']) appRowsSorted = appRowsSorted.slice().sort((a, b) => b.value - a.value);
    appRowsSorted = appRowsSorted.filter(r => !state.search['bdAppTable'] || r.app.toLowerCase().includes(state.search['bdAppTable'].toLowerCase()));
    const rankMap = {}; appRows.slice().sort((a, b) => b.value - a.value).forEach((r, i) => { if (!r.shared) rankMap[r.app] = i + 1; });

    const appTable = '<section class="card"><div class="card-head"><div><h3>' + noun + ' by app</h3><p>Contribution and per-employee intensity</p></div></div><div class="card-body">' +
      tableTools('bdAppTable', { search:true, file:exportName(noun.toLowerCase() + ' by app') }) +
      '<div class="table-scroll short"><table class="data" id="bdAppTable"><thead><tr>' +
        sortHeader('bdAppTable', 'app', 'App') + sortHeader('bdAppTable', 'value', noun, { num:true }) + sortHeader('bdAppTable', 'share', 'Share', { num:true }) + sortHeader('bdAppTable', 'headcount', 'Headcount', { num:true }) + sortHeader('bdAppTable', 'perEmployee', 'Per employee', { num:true }) +
      '</tr></thead><tbody>' +
      (appRowsSorted.length ? appRowsSorted.map(r => '<tr class="' + (r.shared ? 'shared-row' : '') + '"><td><span class="rank-chip">' + (r.shared ? '—' : rankMap[r.app]) + '</span> ' + appCell(r.app) + (r.shared ? ' <span class="badge grey">Shared</span>' : '') + '</td><td class="num">' + money(r.value) + '</td><td class="num">' + pct(total ? r.value / total * 100 : 0) + '</td><td class="num">' + hc(r.headcount) + '</td><td class="num">' + money(r.perEmployee) + '</td></tr>').join('') : '<tr class="empty-row"><td colspan="5">No data for this period.</td></tr>') +
      '<tr class="total-row"><td>Total</td><td class="num">' + money(isRev ? total : total) + '</td><td class="num">100%</td><td class="num">' + hc(agg.company.headcount) + '</td><td class="num">' + money(isRev ? agg.company.perEmployee.revenue : agg.company.perEmployee.expenses) + '</td></tr>' +
      '</tbody></table></div></div></section>';

    const lineRows = allLines.map(r => ({ line:r.line, total:r.total, share:isRev ? (agg.company.revenue ? r.total / agg.company.revenue * 100 : 0) : (agg.company.expenses ? r.total / agg.company.expenses * 100 : 0), topApp:r.topApp, topValue:r.topValue, kind:r.kind }));
    let lineRowsSorted = sortTableRows(lineRows, 'bdLineTable', { line:r => r.line, total:r => r.total, share:r => r.share, topApp:r => r.topApp });
    if (!state.sort['bdLineTable']) lineRowsSorted = lineRowsSorted.slice().sort((a, b) => b.total - a.total);
    lineRowsSorted = searchFilter(lineRowsSorted, 'bdLineTable', ['line','topApp']);

    const lineTable = '<section class="card"><div class="card-head"><div><h3>' + noun + ' line items</h3><p>' + allLines.length + ' active lines · share of company ' + noun.toLowerCase() + '</p></div></div><div class="card-body">' +
      tableTools('bdLineTable', { search:true, file:exportName(noun.toLowerCase() + ' by line') }) +
      '<div class="table-scroll"><table class="data" id="bdLineTable"><thead><tr>' +
        sortHeader('bdLineTable', 'line', 'Line item') + sortHeader('bdLineTable', 'total', 'Amount', { num:true }) + sortHeader('bdLineTable', 'share', 'Share', { num:true }) + sortHeader('bdLineTable', 'topApp', 'Top app') + '<th class="num">Top app amount</th>' +
      '</tr></thead><tbody>' +
      (lineRowsSorted.length ? lineRowsSorted.map(r => '<tr><td>' + esc(r.line) + '</td><td class="num">' + money(r.total) + '</td><td class="num">' + pct(r.share) + '</td><td>' + (r.topApp ? appCell(r.topApp) : '—') + '</td><td class="num">' + money(r.topValue) + '</td></tr>').join('') : '<tr class="empty-row"><td colspan="5">No ' + noun.toLowerCase() + ' lines for this period.</td></tr>') +
      '<tr class="total-row"><td>Total</td><td class="num">' + money(lineTotal) + '</td><td class="num">100%</td><td></td><td class="num"></td></tr>' +
      '</tbody></table></div></div></section>';

    afterRender.push(() => {
      if (!has) return;
      makeBarChart('bdApps', labels, apps.map(app => ({
        label:appShort(app), data:seriesFor(pm, app, isRev ? 'revenue' : 'expenses'),
        backgroundColor:appColor(app), borderRadius:2
      })), { stacked:true, maxTicks:16 });
      const datasets = topLines.map((line, i) => ({ label:line, data:lineSeriesAcross(pm, line, kind), backgroundColor:lineColor(i), borderRadius:2 }));
      datasets.push({ label:'Other lines', data:pm.periods.map(p => {
        const m = processedMonth(p.month); if (!m) return null;
        let all = 0, top = 0;
        Object.keys(m.apps).forEach(app => {
          if (m.apps[app].columnMissing) return;
          const map = isRev ? m.apps[app].revLines : m.apps[app].expLines;
          Object.keys(map).forEach(line => { all += map[line] * (p.weight == null ? 1 : p.weight); if (topLines.includes(line)) top += map[line] * (p.weight == null ? 1 : p.weight); });
        });
        return Math.max(0, all - top);
      }), backgroundColor:'#cbd5e1', borderRadius:2 });
      makeBarChart('bdLines', labels, datasets, { stacked:true, maxTicks:16 });
    });

    return lead(noun + ' breakdown', 'Where the money comes from and where it goes — by app, by line item and across time.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>' + (pm.weekly ? '<span class="badge amber">Weekly = estimated from monthly data</span>' : '')) +
      '<div class="grid g-2" style="margin-bottom:14px">' + chartApps + chartLines + '</div>' +
      '<div class="grid g-2">' + appTable + lineTable + '</div>';
  };
}
