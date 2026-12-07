/* --------------------------------------------------------------------------
   17. Profit & Loss page
   -------------------------------------------------------------------------- */
function pagePnl(ctx) {
  const { pm, agg, prev } = ctx;
  const periods = pm.periods;
  const opApps = visibleApps().filter(a => a !== OTHER);
  const withData = opApps.filter(a => agg.apps[a] && agg.apps[a].hasData);
  const heatApps = withData.slice().sort((a, b) => agg.apps[b].profit - agg.apps[a].profit);

  // Heatmap
  let maxAbs = 1;
  heatApps.forEach(app => periods.forEach(p => {
    const m = processedMonth(p.month); const a = m && m.apps[app];
    if (a && !a.columnMissing) maxAbs = Math.max(maxAbs, Math.abs(a.profit || 0));
  }));
  function heatCell(app, p) {
    const m = processedMonth(p.month); const a = m && m.apps[app];
    if (!a || a.columnMissing) return '<td class="heat na" title="No data">—</td>';
    const v = a.profit || 0;
    const alpha = v === 0 ? 0 : 0.10 + 0.44 * Math.min(1, Math.abs(v) / maxAbs);
    const bg = v === 0 ? 'transparent' : (v > 0 ? 'rgba(22,163,74,' + alpha.toFixed(3) + ')' : 'rgba(220,38,38,' + alpha.toFixed(3) + ')');
    return '<td class="heat' + (v === 0 ? ' zero' : '') + '" style="background:' + bg + '" title="' + esc(app) + ' · ' + esc(p.label) + ': ' + esc(money(v)) + '">' + moneyAxis(v) + '<span class="cell-sub">' + (v >= 0 ? 'profit' : 'loss') + '</span></td>';
  }
  const heatHTML = '<section class="card"><div class="card-head"><div><h3>Profit / loss heat-map</h3><p>Rows = apps · columns = ' + (pm.weekly ? 'estimated weeks' : 'months') + ' · intensity scales with absolute profit</p></div><span class="badge">' + esc(periodLabel()) + '</span></div><div class="card-body">' +
    (heatApps.length && periods.length ? '<div class="heat-scroll"><table class="heat"><thead><tr><th>App</th>' + periods.map(p => '<th>' + esc(p.label) + '</th>').join('') + '<th>Period total</th></tr></thead><tbody>' +
      heatApps.map(app => '<tr><td>' + appCell(app) + '</td>' + periods.map(p => heatCell(app, p)).join('') + '<td class="heat" style="background:var(--surface2)">' + money(agg.apps[app].profit) + '</td></tr>').join('') +
      '</tbody></table></div><div class="legend"><span class="legend-swatch" style="background:linear-gradient(90deg,rgba(220,38,38,.55),rgba(220,38,38,.12))"></span><span>Loss</span><span style="margin-left:10px" class="legend-swatch" style="background:linear-gradient(90deg,rgba(22,163,74,.12),rgba(22,163,74,.55))"></span><span>Profit</span><span style="margin-left:auto;color:var(--muted)">Hover any cell for the exact value.</span></div>' : emptyState('No data for this period', 'Pick a month range with reported data.')) +
    '</div></section>';

  // Detailed table
  const rows = opApps.map(app => {
    const a = agg.apps[app] || {};
    const mom = momData(app, 'profit');
    return { app, revenue:a.revenue || 0, expenses:a.expenses || 0, profit:a.profit || 0, profitPct:a.profitPct, headcount:a.headcount || 0, hasData:!!a.hasData, mom, shared:false };
  });
  const other = agg.apps[OTHER];
  if (other) rows.push({ app:OTHER, revenue:other.revenue, expenses:other.expenses, profit:other.profit, profitPct:other.profitPct, headcount:other.headcount, hasData:other.hasData, mom:momData(OTHER, 'profit'), shared:true });
  const rankMap = {};
  opApps.slice().sort((a, b) => (agg.apps[b].profit || 0) - (agg.apps[a].profit || 0)).forEach((app, i) => { if (agg.apps[app] && agg.apps[app].hasData) rankMap[app] = i + 1; });
  const getters = {
    rank:r => rankMap[r.app] == null ? 999 : rankMap[r.app], app:r => r.app,
    revenue:r => r.revenue, expenses:r => r.expenses, profit:r => r.profit,
    profitPct:r => r.profitPct, mom:r => r.mom.chips.length ? r.mom.chips[r.mom.chips.length - 1].pct : null
  };
  let sorted = sortTableRows(rows, 'pnlTable', getters);
  if (!state.sort['pnlTable']) sorted = sorted.slice().sort((a, b) => (rankMap[a.app] || 999) - (rankMap[b.app] || 999));
  sorted = searchFilter(sorted, 'pnlTable', ['app']);
  const tableHTML = '<section class="card"><div class="card-head"><div><h3>Detailed P&amp;L comparison</h3><p>Rank by profit · loss rows highlighted · MoM chips use the last three reported months</p></div></div><div class="card-body">' +
    tableTools('pnlTable', { search:true, file:exportName('profit and loss') }) +
    '<div class="table-scroll"><table class="data" id="pnlTable"><thead><tr>' +
      sortHeader('pnlTable', 'rank', 'Rank', { num:true }) + sortHeader('pnlTable', 'app', 'App') +
      sortHeader('pnlTable', 'revenue', 'Revenue', { num:true }) + sortHeader('pnlTable', 'expenses', 'Expenses', { num:true }) +
      sortHeader('pnlTable', 'profit', 'Profit / Loss', { num:true }) + sortHeader('pnlTable', 'profitPct', 'Profit %', { num:true }) +
      '<th class="num">MoM (profit)</th><th class="num">6-month spark</th><th>Status</th>' +
    '</tr></thead><tbody>' +
    (sorted.length ? sorted.map(r => {
      const loss = r.profit < 0 && !r.shared;
      const color = r.profit >= 0 ? 'var(--green)' : 'var(--red)';
      return '<tr class="' + (loss ? 'loss-row ' : '') + (r.shared ? 'shared-row' : '') + '">' +
        '<td><span class="rank-chip">' + (r.shared ? '—' : r.hasData ? rankMap[r.app] : '—') + '</span></td>' +
        '<td>' + appCell(r.app) + (r.shared ? ' <span class="badge grey">Shared</span>' : '') + '</td>' +
        '<td class="num">' + (r.hasData ? money(r.revenue) : '<span class="na">No data</span>') + '</td>' +
        '<td class="num">' + (r.hasData ? money(r.expenses) : '<span class="na">No data</span>') + '</td>' +
        '<td class="num ' + (r.profit >= 0 ? 'pos' : 'neg') + '">' + (r.hasData ? money(r.profit) : '<span class="na">No data</span>') + '</td>' +
        '<td class="num">' + (r.hasData ? pct(r.profitPct) : '—') + '</td>' +
        '<td class="num">' + (r.hasData ? momChipsHTML(r.mom.chips) : '—') + '</td>' +
        '<td class="num">' + (r.hasData ? sparkline(r.mom.spark, color, 78, 20) : '—') + '</td>' +
        '<td>' + (r.hasData ? statusBadge(r.profitPct, r.profit) : '<span class="tag">No data</span>') + '</td>' +
      '</tr>';
    }).join('') : '<tr class="empty-row"><td colspan="9">No apps match your search.</td></tr>') +
    '<tr class="total-row"><td></td><td>Company total</td><td class="num">' + money(agg.company.revenue) + '</td><td class="num">' + money(agg.company.expenses) + '</td><td class="num ' + (agg.company.profit >= 0 ? 'pos' : 'neg') + '">' + money(agg.company.profit) + '</td><td class="num">' + pct(agg.company.profitPct) + '</td><td class="num">—</td><td class="num">—</td><td>' + statusBadge(agg.company.profitPct, agg.company.profit) + '</td></tr>' +
    '</tbody></table></div>' +
    '<div class="table-note">' + (state.allocate ? 'Operating app expenses include allocated shared overheads; the sum of operating profits reconciles to company net profit. ' : 'Shared overheads are shown as an unranked memo row and are included in company totals but not in app rankings. ') + 'Break-even badge = |profit %| ≤ 2.5%.</div>' +
    '</div></section>';

  // Reconciliation
  const opProfit = round2(sum(opApps.map(a => agg.apps[a].profit || 0)));
  const variance = state.allocate
    ? round2(opProfit - agg.company.profit)
    : round2(opProfit + (other ? other.profit : 0) - agg.company.profit);
  const recon = '<div class="card card-pad" style="margin-top:14px"><div class="recon">' +
    '<div><span>Operating profit sum</span><strong class="' + (opProfit >= 0 ? 'pos' : 'neg') + '">' + money(opProfit) + '</strong></div>' +
    '<div><span>Shared overhead net</span><strong>' + money(other ? other.profit : 0) + (state.allocate ? ' <small style="font-weight:500;color:var(--muted)">(allocated)</small>' : '') + '</strong></div>' +
    '<div><span>Company net profit</span><strong class="' + (agg.company.profit >= 0 ? 'pos' : 'neg') + '">' + money(agg.company.profit) + '</strong></div>' +
    '<div><span>Variance</span><strong class="' + (Math.abs(variance) <= 1 ? 'pos' : 'neg') + '">' + money(variance) + '</strong></div>' +
    '<div style="flex:1;min-width:180px;font-size:10.5px;color:var(--muted)">' + (state.allocate ? 'Allocation is on: operating profit sum should equal company profit. Variance checks the rounding of app-level allocation.' : 'Allocation is off: operating profit + shared overhead net = company profit. Enable allocation in Overheads & Mapping to attribute overheads to apps.') + '</div>' +
  '</div></div>';

  return lead('Profit & loss', 'The full margin picture: heat-map by month, ranked app table, loss flags and break-even checks.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>' + (pm.weekly ? '<span class="badge amber">Weekly = estimated from monthly data</span>' : '')) +
    '<div style="margin-bottom:14px">' + heatHTML + '</div>' + tableHTML + recon;
}

/* --------------------------------------------------------------------------
   18. Overheads & Mapping page
   -------------------------------------------------------------------------- */
function originalOtherLineTotals(pm) {
  const out = {}; REV_LINES.forEach(l => out[l] = 0);
  pm.periods.forEach(p => {
    const raw = DS.data.months[p.month]; if (!raw) return;
    const o = raw.apps[OTHER]; if (!o) return;
    Object.keys(o.revLines || {}).forEach(line => out[line] = (out[line] || 0) + o.revLines[line] * (p.weight == null ? 1 : p.weight));
  });
  Object.keys(out).forEach(k => out[k] = round2(out[k]));
  return out;
}
function allocationPreview(pm, agg) {
  const other = agg.apps[OTHER];
  if (!other) return { net:0, shares:{} };
  const net = round2(other.revenue - other.expenses);
  let ops = visibleApps().filter(a => a !== OTHER && agg.apps[a] && agg.apps[a].hasData);
  if (!ops.length) ops = visibleApps().filter(a => a !== OTHER);
  const weights = {};
  if (state.allocBasis === 'equal') ops.forEach(a => weights[a] = 1);
  else if (state.allocBasis === 'headcount') ops.forEach(a => weights[a] = agg.apps[a].headcount || 0);
  else ops.forEach(a => weights[a] = agg.apps[a].revenue || 0);
  let total = sum(Object.values(weights));
  if (total <= 0) { ops.forEach(a => weights[a] = 1); total = ops.length || 1; }
  const shares = {};
  ops.forEach(a => shares[a] = { share:weights[a] / total, amount:round2(-net * weights[a] / total) });
  return { net, shares };
}
function pageOverheads(ctx) {
  const { pm, agg } = ctx;
  const other = agg.apps[OTHER] || { revenue:0, expenses:0, profit:0, profitPct:null, headcount:0, revLines:{}, expLines:{} };
  const lineTotals = originalOtherLineTotals(pm);
  const preview = allocationPreview(pm, agg);
  const opApps = visibleApps().filter(a => a !== OTHER);

  const canMap = hasPerm('manage_mapping');
  const disMap = canMap ? '' : ' disabled title="Requires Manage mapping/overheads permission"';
  const mappingRows = REV_LINES.map(line => {
    const amt = lineTotals[line] || 0;
    const target = state.mapping[line] || '';
    return '<div class="mapping-row"><div><strong style="font-size:11.5px">' + esc(line) + '</strong><div style="font-size:9.5px;color:var(--muted)">' + (amt ? 'Other Revenue line' : 'No value this period') + '</div></div><div class="amt">' + money(amt) + '</div><div><select data-map-line="' + esc(line) + '" aria-label="Assign ' + esc(line) + '"' + disMap + '><option value="">Leave in Other Revenue</option>' + opApps.map(a => '<option value="' + esc(a) + '"' + (target === a ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></div></div>';
  }).join('');

  const reconProfit = sum(opApps.map(a => agg.apps[a].profit || 0));
  const allocatedRows = opApps.map(a => {
    const p = preview.shares[a] || { share:0, amount:0 };
    return '<tr><td>' + appCell(a) + '</td><td class="num">' + pct(p.share * 100) + '</td><td class="num">' + money(p.amount) + '</td><td class="num">' + hc(agg.apps[a].headcount) + '</td><td class="num">' + money(agg.apps[a].revenue) + '</td></tr>';
  }).join('');

  const html = lead('Shared overheads & line mapping', 'Other Revenue is a shared-overhead bucket, not an operating app. Reassign its revenue lines, or allocate the net overhead across operating apps so profits reconcile.', '<span class="badge blue">' + esc(state.fy) + '</span><span class="badge">' + esc(periodLabel()) + '</span>') +
    '<div class="grid g-3" style="margin-bottom:14px">' +
      '<div class="card kpi"><div class="kpi-top"><span class="kpi-ico">' + icon('overhead') + '</span><span class="kpi-label">Shared overhead revenue</span></div><div class="kpi-value">' + money(other.revenue) + '</div><div class="kpi-sub">Other Revenue lines after reassignment</div></div>' +
      '<div class="card kpi k-amber"><div class="kpi-top"><span class="kpi-ico">' + icon('expenses') + '</span><span class="kpi-label">Shared overhead expenses</span></div><div class="kpi-value">' + money(other.expenses) + '</div><div class="kpi-sub">Costs held outside operating apps</div></div>' +
      '<div class="card kpi ' + (other.profit >= 0 ? 'k-green' : 'k-red') + '"><div class="kpi-top"><span class="kpi-ico">' + icon('pnl') + '</span><span class="kpi-label">Net overhead</span></div><div class="kpi-value">' + money(other.profit) + '</div><div class="kpi-sub">' + (other.profit < 0 ? 'Cost to allocate' : 'Surplus to allocate') + '</div></div>' +
    '</div>' +
    '<div class="grid g-2" style="margin-bottom:14px">' +
      '<section class="card"><div class="card-head"><div><h3>Allocation & merging</h3><p>Applies to every page, chart and table</p></div></div><div class="card-body">' +
        '<div class="switch-row"><div><strong>Allocate shared overheads</strong><span>Distribute net overhead across operating apps so app profits sum to company net.</span></div><label class="switch"><input type="checkbox" id="allocToggle"' + (state.allocate ? ' checked' : '') + disMap + ' aria-label="Allocate shared overheads"><i></i></label></div>' +
        '<div class="switch-row"><div><strong>Allocation basis</strong><span>Revenue is the default; headcount and equal shares are also available.</span></div><select id="allocBasis"' + disMap + ' style="height:30px;border:1px solid var(--border);border-radius:7px;background:var(--surface);font-size:11px">' +
          [['revenue','Revenue'],['headcount','Headcount'],['equal','Equal']].map(b => '<option value="' + b[0] + '"' + (state.allocBasis === b[0] ? ' selected' : '') + '>' + b[1] + '</option>').join('') + '</select></div>' +
        '<div class="switch-row"><div><strong>Merge Diya Store + Diya Store Retail</strong><span>Combine revenue, expenses, profit, line items and headcount everywhere.</span></div><label class="switch"><input type="checkbox" id="mergeDiyaToggle"' + (state.mergeDiya ? ' checked' : '') + disMap + ' aria-label="Merge Diya Store and Diya Store Retail"><i></i></label></div>' +
        '<div class="callout ' + (state.allocate && Math.abs(reconProfit - agg.company.profit) > 1 ? 'warn' : 'info') + '" style="margin-top:10px">' +
          (state.allocate ? (Math.abs(reconProfit - agg.company.profit) > 1 ? 'Allocation check: operating profit sum ' + money(reconProfit) + ' vs company ' + money(agg.company.profit) + '. Variance ' + money(reconProfit - agg.company.profit) + ' — check rounding or data mappings.' : 'Allocation reconciles: operating profit sum <b>' + money(reconProfit) + '</b> equals company net profit.') : 'Allocation is off. Operating profit sum is <b>' + money(reconProfit) + '</b>; add shared overhead net <b>' + money(other.profit) + '</b> to arrive at company profit.') +
        '</div>' +
      '</div></section>' +
      '<section class="card"><div class="card-head"><div><h3>Allocation preview</h3><p>Basis: ' + esc(state.allocBasis) + ' · net overhead ' + money(other.profit) + '</p></div><span class="badge ' + (state.allocate ? 'green' : '') + '">' + (state.allocate ? 'Applied' : 'Preview') + '</span></div><div class="card-body">' +
        '<div class="table-scroll short"><table class="data compact"><thead><tr><th>App</th><th class="num">Share</th><th class="num">Allocated</th><th class="num">Headcount</th><th class="num">Revenue</th></tr></thead><tbody>' + allocatedRows +
        '<tr class="total-row"><td>Total</td><td class="num">100%</td><td class="num">' + money(sum(opApps.map(a => (preview.shares[a] || {}).amount || 0))) + '</td><td class="num">' + hc(sum(opApps.map(a => agg.apps[a].headcount))) + '</td><td class="num">' + money(sum(opApps.map(a => agg.apps[a].revenue))) + '</td></tr></tbody></table></div>' +
        '<div class="table-note">A positive allocation adds cost to the app; a negative value is a credit (when shared revenue exceeds shared expenses).</div>' +
      '</div></section>' +
    '</div>' +
    '<section class="card"><div class="card-head"><div><h3>Other Revenue line mapping</h3><p>Move a shared line into an app before allocation. Synced to server defaults for everyone when permitted.</p></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm primary" type="button" id="mappingSaveServer"' + disMap + '>' + icon('check') + ' Save defaults</button><button class="btn sm" type="button" id="mappingExport"' + (hasPerm('export_data') ? '' : ' disabled title="Requires Export data permission"') + '>' + icon('download') + ' JSON</button><button class="btn sm" type="button" id="mappingImportBtn"' + disMap + '>' + icon('upload') + ' Import</button><button class="btn sm danger" type="button" id="mappingReset"' + disMap + '>Reset</button><input type="file" id="mappingFile" accept="application/json" hidden></div></div><div class="card-body">' +
      '<div class="table-scroll" style="max-height:520px"><div style="padding:4px 4px 0">' + mappingRows + '</div></div>' +
      '<div class="table-note">Mapping changes move revenue between apps; company totals stay the same. Use Reset to return every line to Other Revenue.</div>' +
    '</div></section>';

  afterRender.push(() => {
    $('#allocToggle').addEventListener('change', e => { state.allocate = e.target.checked; bumpEngine(); saveState(); renderPage(); });
    $('#allocBasis').addEventListener('change', e => { state.allocBasis = e.target.value; bumpEngine(); saveState(); renderPage(); });
    $('#mergeDiyaToggle').addEventListener('change', e => {
      state.mergeDiya = e.target.checked;
      if (state.mergeDiya) state.apps = state.apps.map(a => a === 'Diya Store Retail' ? 'Diya Store' : a);
      state.apps = uniq(state.apps);
      if (state.detailApp === 'Diya Store Retail') state.detailApp = 'Diya Store';
      bumpEngine(); saveState(); renderPage();
    });
    $('#mappingReset').addEventListener('click', () => {
      if (!hasPerm('manage_mapping')) { toast('Permission denied', 'Requires Manage mapping permission.', 'bad'); return; }
      state.mapping = {}; saveMapping(); if (typeof persistServerMapping === 'function') persistServerMapping(); bumpEngine(); renderPage(); toast('Mapping reset', 'All Other Revenue lines are back in the shared bucket.', 'ok');
    });
    if ($('#mappingSaveServer')) $('#mappingSaveServer').addEventListener('click', async () => {
      if (!hasPerm('manage_mapping')) { toast('Permission denied', 'Requires Manage mapping permission.', 'bad'); return; }
      if (typeof persistServerMapping === 'function') { await persistServerMapping(true); }
    });
    $('#mappingExport').addEventListener('click', () => {
      if (!hasPerm('export_data')) { toast('Permission denied', 'Requires Export data permission.', 'bad'); return; }
      downloadFile('nitra-other-revenue-mapping.json', JSON.stringify({ version:1, mapping:state.mapping }, null, 2), 'application/json');
    });
    $('#mappingImportBtn').addEventListener('click', () => $('#mappingFile').click());
    $('#mappingFile').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const obj = JSON.parse(r.result);
          const m = obj.mapping || obj;
          if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('Invalid mapping file');
          state.mapping = {}; Object.keys(m).forEach(k => { if (visibleApps().includes(m[k]) && m[k] !== OTHER) state.mapping[k] = m[k]; });
          saveMapping(); bumpEngine(); renderPage(); toast('Mapping imported', Object.keys(state.mapping).length + ' line assignments applied.', 'ok');
        } catch (err) { toast('Import failed', err.message, 'bad'); }
      };
      r.readAsText(f);
    });
  });

  return html;
}

/* --------------------------------------------------------------------------
   19. Data Quality page
   -------------------------------------------------------------------------- */
function pageQuality(ctx) {
  const months = reportedMonths();
  const refKeys = months.filter(k => k >= '2026-04' && k <= '2026-11');
  const ytd = { revenue:0, expenses:0 };
  refKeys.forEach(k => { const m = DS.data.months[k]; if (m) { ytd.revenue += m.totalRevenue; ytd.expenses += m.totalExpenses; } });
  ytd.profit = ytd.revenue - ytd.expenses;
  ytd.profitPct = ytd.revenue ? ytd.profit / ytd.revenue * 100 : null;
  const checks = DS.data.meta.checks || { revenue:275204440.52, expenses:241163995.10, profit:34040445.42, profitPct:12.37 };
  const hasRef = refKeys.length === 8 && state.fy === 'FY 26-27';
  const checkRows = hasRef ? ['revenue','expenses','profit','profitPct'].map(k => {
    const exp = checks[k], act = ytd[k];
    const diff = act - exp;
    const pass = k === 'profitPct' ? Math.abs(diff) < 0.02 : Math.abs(diff) < 2;
    return { k, label:k === 'profitPct' ? 'Profit %' : k.charAt(0).toUpperCase() + k.slice(1), expected:exp, actual:act, diff, pass };
  }) : [];
  const allPass = checkRows.length > 0 && checkRows.every(r => r.pass);
  const checkHTML = '<section class="card"><div class="card-head"><div><h3>YTD check values · Apr–Nov 26</h3><p>Independent validation against the known workbook totals</p></div><span class="badge ' + (allPass ? 'green' : hasRef ? 'red' : 'grey') + '">' + (allPass ? 'All checks pass' : hasRef ? 'Check variance' : 'Reference only') + '</span></div><div class="card-body">' +
    (hasRef ? '<div class="table-scroll short"><table class="data"><thead><tr><th>Measure</th><th class="num">Expected</th><th class="num">Actual</th><th class="num">Difference</th><th>Status</th></tr></thead><tbody>' +
      checkRows.map(r => '<tr><td>' + esc(r.label) + '</td><td class="num">' + (r.k === 'profitPct' ? pct(r.expected) : money(r.expected)) + '</td><td class="num">' + (r.k === 'profitPct' ? pct(r.actual) : money(r.actual)) + '</td><td class="num">' + (r.k === 'profitPct' ? signedPP(r.diff) : money(r.diff)) + '</td><td>' + (r.pass ? '<span class="tag profit">Pass</span>' : '<span class="tag loss">Variance</span>') + '</td></tr>').join('') +
      '</tbody></table></div><div class="table-note">Tolerance: Rs. 1 for amounts, 0.02 pp for percentages. Reference window is fixed at Apr–Nov 26.</div>'
      : '<div class="callout info"><strong>Reference checks apply to FY 26-27 Apr–Nov 26.</strong><br>The current selection reports ' + refKeys.length + ' of the 8 reference months, so the fixed check values are not comparable. Actual totals are shown in the coverage table below.</div>') +
    '</div></section>';

  // Missing columns + zero revenue
  const missingMap = {};
  const zeroCells = [];
  months.forEach(k => {
    const m = DS.data.months[k];
    APPS.forEach(app => {
      const a = m.apps[app];
      if (a.columnMissing) { (missingMap[app] = missingMap[app] || []).push(monthLabel(k)); }
      else if (a.revenue === 0 && a.expenses > 0) zeroCells.push({ month:monthLabel(k), app, expenses:a.expenses });
    });
  });
  const missingRows = Object.keys(missingMap).map(app => '<tr><td>' + appCell(app) + '</td><td>' + esc(missingMap[app].join(', ')) + '</td><td class="num">' + missingMap[app].length + '</td><td><span class="tag be">Treated as 0</span></td></tr>').join('');
  const missingHTML = '<section class="card"><div class="card-head"><div><h3>Missing app columns</h3><p>Columns found by header name; a missing column is never treated as a structural break</p></div><span class="badge amber">' + Object.keys(missingMap).length + ' apps affected</span></div><div class="card-body">' +
    (missingRows ? '<div class="table-scroll short"><table class="data"><thead><tr><th>App</th><th>Months missing</th><th class="num">Count</th><th>Handling</th></tr></thead><tbody>' + missingRows + '</tbody></table></div>' : emptyState('No missing columns', 'Every app column was found in every month.')) + '</div></section>';

  const zeroHTML = '<section class="card"><div class="card-head"><div><h3>Zero-revenue cells with expenses</h3><p>Usually a pre-launch or suspended app — flagged, not dropped</p></div><span class="badge ' + (zeroCells.length ? 'amber' : 'green') + '">' + zeroCells.length + '</span></div><div class="card-body">' +
    (zeroCells.length ? '<div class="table-scroll short"><table class="data"><thead><tr><th>Month</th><th>App</th><th class="num">Expenses</th><th>Note</th></tr></thead><tbody>' + zeroCells.slice(0, 40).map(z => '<tr><td>' + esc(z.month) + '</td><td>' + appCell(z.app) + '</td><td class="num">' + money(z.expenses) + '</td><td><span class="tag be">No revenue</span></td></tr>').join('') + '</tbody></table></div>' : emptyState('No zero-revenue expenses', 'No app has expenses with zero revenue in the reported months.')) + '</div></section>';

  // Unreported months
  const all = DS.data.meta.allMonths || [];
  const unreported = all.filter(m => !DS.data.months[m.key]);
  const unreportedHTML = '<section class="card"><div class="card-head"><div><h3>Unreported FY months</h3><p>Months with no tab in the workbook. They show as blank, never as zero.</p></div><span class="badge">' + unreported.length + '</span></div><div class="card-body"><div style="display:flex;flex-wrap:wrap;gap:6px">' +
    (unreported.length ? unreported.map(m => '<span class="badge grey">' + esc(m.label) + '</span>').join('') : '<span class="badge green">All 12 months reported</span>') +
    '</div></div></section>';

  // Warnings
  const warnings = DS.data.warnings || [];
  const warningsHTML = '<section class="card"><div class="card-head"><div><h3>Parser &amp; validation warnings</h3><p>Returned by the data layer; the dashboard keeps working when a warning fires</p></div><span class="badge ' + (warnings.length ? 'amber' : 'green') + '">' + warnings.length + '</span></div><div class="card-body">' +
    (warnings.length ? '<div style="display:flex;flex-direction:column;gap:6px">' + warnings.map(w => {
      const lvl = /missing|variance|unmapped|zero revenue/i.test(w) ? 'warn' : 'info';
      return '<div style="display:flex;gap:8px;align-items:flex-start;padding:7px 9px;border:1px solid var(--border);border-radius:8px;background:var(--surface2)"><span class="severity ' + lvl + '">' + (lvl === 'warn' ? 'Warn' : 'Info') + '</span><span style="font-size:11px;color:var(--text2)">' + esc(w) + '</span></div>';
    }).join('') + '</div>' : emptyState('No warnings', 'The parser found no structural issues.')) + '</div></section>';

  // Unknown lines/columns
  const unknown = DS.quality.unknownApps.concat(DS.quality.unknownLines);
  const unknownHTML = '<section class="card"><div class="card-head"><div><h3>New or unknown fields</h3><p>Columns or line items not in the canonical map</p></div><span class="badge ' + (unknown.length ? 'amber' : 'green') + '">' + unknown.length + '</span></div><div class="card-body">' +
    (unknown.length ? '<div style="display:flex;flex-wrap:wrap;gap:6px">' + unknown.map(u => '<span class="badge amber">' + esc(u) + '</span>').join('') + '</div><div class="table-note">Unknown fields are preserved as raw labels so no money is dropped; add them to the canonical map for best results.</div>' : '<div class="callout info"><strong>Snapshot is fully mapped.</strong> All app columns and line items in the embedded Excel snapshot match the canonical map. Unknown fields from an uploaded workbook will appear here.</div>') + '</div></section>';

  // App coverage table
  const coverage = APPS.map(app => {
    const present = months.filter(k => !DS.data.months[k].apps[app].columnMissing).length;
    const missing = months.length - present;
    const zero = zeroCells.filter(z => z.app === app).length;
    const rev = sum(months.map(k => DS.data.months[k].apps[app].revenue));
    return { app, present, missing, zero, rev };
  });
  const coverageHTML = '<section class="card"><div class="card-head"><div><h3>App coverage</h3><p>Reported months, missing months and zero-revenue flags</p></div><span class="badge">' + months.length + ' months</span></div><div class="card-body"><div class="table-scroll short"><table class="data compact"><thead><tr><th>App</th><th class="num">Months present</th><th class="num">Missing</th><th class="num">Zero-revenue cells</th><th class="num">YTD revenue</th></tr></thead><tbody>' +
    coverage.map(r => '<tr><td>' + appCell(r.app) + '</td><td class="num">' + r.present + '</td><td class="num">' + (r.missing || '—') + '</td><td class="num">' + (r.zero || '—') + '</td><td class="num">' + money(r.rev) + '</td></tr>').join('') +
    '</tbody></table></div></div></section>';

  const passCount = checkRows.filter(r => r.pass).length;
  return lead('Data quality', 'How the workbook was read, what was missing and whether the totals reconcile. Nothing is silently dropped.', (hasRef ? '<span class="badge ' + (passCount === 4 ? 'green' : 'amber') + '">' + passCount + '/4 checks pass</span>' : '<span class="badge grey">Reference checks n/a</span>') + '<span class="badge">' + months.length + ' months reported</span>') +
    '<div class="grid g-2" style="margin-bottom:14px">' + checkHTML + missingHTML + '</div>' +
    '<div class="grid g-2" style="margin-bottom:14px">' + zeroHTML + unreportedHTML + '</div>' +
    '<div class="grid g-2" style="margin-bottom:14px">' + warningsHTML + unknownHTML + '</div>' +
    coverageHTML;
}

/* --------------------------------------------------------------------------
   20. Settings page
   -------------------------------------------------------------------------- */
function pageSettings() {
  const isGAS = typeof google !== 'undefined' && google.script && google.script.run;
  const canSet = hasPerm('change_settings');
  const disSet = canSet ? '' : ' disabled title="Requires Change settings permission"';
  const size = (() => { try { return JSON.stringify(DS.data).length; } catch (e) { return 0; } })();
  const html = lead('Settings & connection', 'Configure the live Google Sheet link, appearance, offline Excel fallback and data storage.', '<span class="badge ' + (isGAS ? 'green' : '') + '">' + (isGAS ? 'Apps Script host detected' : 'Standalone / hosted page') + '</span>') +
    '<div class="grid g-2">' +
      '<section class="card"><div class="card-head"><div><h3>Live Google Sheet connection</h3><p>Polls a lightweight version endpoint, then downloads full data only when it changes.</p></div><span class="status-chip ' + (DS.status || 'snapshot') + '" style="padding:4px 8px"><span class="dot"></span><span id="settingsStatus">' + esc($('#statusText') ? $('#statusText').textContent : 'Snapshot') + '</span></span></div><div class="card-body">' +
        '<div class="callout info" style="margin-bottom:12px"><strong>Source spreadsheet:</strong> <a href="' + SPREADSHEET_URL + '" target="_blank" rel="noopener">' + esc(SPREADSHEET_ID) + '</a><br>The sheet is private. A deployed Apps Script web app reads it with your authorization and returns JSON.</div>' +
        '<div class="form-grid">' +
          '<label class="field"><span>Connection mode</span><select id="setMode"' + disSet + '>' + [['auto','Auto (Apps Script, else URL)'],['gas','Apps Script HtmlService (google.script.run)'],['url','Web app URL (token optional)']].map(x => '<option value="' + x[0] + '"' + (connection.mode === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select><small>Auto uses google.script.run when hosted inside Apps Script.</small></label>' +
          '<label class="field"><span>Refresh interval</span><select id="setInterval"' + disSet + '>' + [['15','Every 15 seconds'],['30','Every 30 seconds'],['60','Every minute'],['300','Every 5 minutes'],['0','Off']].map(x => '<option value="' + x[0] + '"' + (String(connection.interval) === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select><small>Checks only; full payload downloads on version change.</small></label>' +
          '<label class="field full"><span>Apps Script web app URL</span><input id="setUrl" type="url"' + disSet + ' placeholder="https://script.google.com/macros/s/AKfy…/exec" value="' + esc(connection.url || '') + '"><small>Deploy Code.gs as a web app. Use the /exec URL, not /dev.</small></label>' +
          '<label class="field full"><span>Access token (optional)</span><input id="setToken" type="password"' + disSet + ' autocomplete="off" placeholder="Only if TOKEN is set in Apps Script properties" value="' + esc(connection.token || '') + '"><small>Stored in this browser only. Prefer Google Sign-In + Users tab for real team access control.</small></label>' +
        '</div>' +
        '<div class="toolbar" style="margin-top:12px;margin-bottom:0"><button class="btn primary" type="button" id="setSave"' + disSet + '>' + icon('check') + ' Save & connect</button><button class="btn" type="button" id="setTest"' + disSet + '>' + icon('link') + ' Test connection</button><button class="btn danger" type="button" id="setDisconnect"' + disSet + '>Disconnect</button></div>' +
        '<div class="callout warn" style="margin-top:12px"><strong>Security:</strong> “Anyone with link” plus a token embedded in a public page exposes the data. Prefer Apps Script HtmlService with org-only access, or put the external site behind Netlify password / Cloudflare Access / Firebase Auth.</div>' +
      '</div></section>' +
      '<section class="card"><div class="card-head"><div><h3>Appearance & display</h3><p>Theme and number format apply everywhere.</p></div></div><div class="card-body">' +
        '<div class="switch-row"><div><strong>Dark mode</strong><span>Follows your system until you choose.</span></div><label class="switch"><input type="checkbox" id="setDark"' + (document.documentElement.getAttribute('data-theme') === 'dark' ? ' checked' : '') + '><i></i></label></div>' +
        '<div class="switch-row"><div><strong>Compare with previous period</strong><span>Show change arrows on KPI cards.</span></div><label class="switch"><input type="checkbox" id="setCompare"' + (state.comparePrev ? ' checked' : '') + '><i></i></label></div>' +
        '<div class="switch-row"><div><strong>Number format</strong><span>Exact Indian grouping, lakhs or crores.</span></div><div class="segmented" id="setNum">' + [['exact','Exact'],['lakh','Lakhs'],['crore','Crores']].map(x => '<button type="button" data-set-num="' + x[0] + '" class="' + (state.num === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div></div>' +
        '<div class="switch-row"><div><strong>Reset filters</strong><span>FY, period, apps, metric and toggles.</span></div><button class="btn sm" type="button" id="resetFilters">Reset</button></div>' +
      '</div></section>' +
    '</div>' +
    '<div class="grid g-2" style="margin-top:14px">' +
      '<section class="card"><div class="card-head"><div><h3>Offline Excel fallback</h3><p>Upload a new workbook to refresh without changing code. Offline only — live data takes precedence.</p></div></div><div class="card-body">' +
        '<div class="callout" style="margin-bottom:10px">Parses each monthly tab by finding the Income and Expenses “Particulars” blocks, mapping header names to app columns and reading the Total, Operational Profit/Loss and Per Employee rows. Formulas are used for headcount when present.</div>' +
        '<label class="field"><span>Excel file (.xlsx / .xls)</span><input type="file" id="excelUpload" accept=".xlsx,.xls,.xlsm"></label>' +
        '<div class="toolbar" style="margin-top:10px;margin-bottom:0"><button class="btn" type="button" id="useSnapshot">' + icon('database') + ' Reload built-in snapshot</button><button class="btn danger" type="button" id="clearSaved">Clear saved live data</button></div>' +
        '<div class="table-note" id="uploadNote">Current source: <b>' + esc(DS.sourceLabel) + '</b> · ' + esc(DS.version || 'snapshot') + '</div>' +
      '</div></section>' +
      '<section class="card"><div class="card-head"><div><h3>Data source & storage</h3><p>What this browser is showing right now</p></div></div><div class="card-body">' +
        '<div class="recon" style="margin-bottom:12px"><div><span>Source</span><strong style="font-size:12px">' + esc(DS.sourceLabel) + '</strong></div><div><span>Status</span><strong style="font-size:12px">' + esc(DS.status) + '</strong></div><div><span>Last updated</span><strong style="font-size:12px">' + esc(DS.lastUpdated ? shortTime(DS.lastUpdated) : '—') + '</strong></div><div><span>Payload</span><strong style="font-size:12px">' + Math.round(size / 1024) + ' KB</strong></div></div>' +
        '<div class="field"><span>Version</span><input readonly value="' + esc(DS.version || '') + '"></div>' +
        '<div class="callout ' + (DS.online ? 'info' : '') + '" style="margin-top:10px">' + (DS.online ? 'Live connection is active. Polling respects your refresh interval and pauses when the tab is hidden.' : 'No live connection is active. The dashboard is using the built-in Excel snapshot or a saved response.') + '</div>' +
        '<div class="table-note">Last good live response is cached in localStorage. Fallback order: live → last saved → built-in snapshot.</div>' +
      '</div></section>' +
    '</div>' +
    '<details class="card" style="margin-top:14px"><summary style="padding:14px 16px;cursor:pointer;font-size:13px;font-weight:700">Hosting setup &amp; sheet consistency checklist</summary><div class="card-body" style="border-top:1px solid var(--border)">' +
      '<div class="grid g-2"><div><h4 style="font-size:12px;margin-bottom:6px">Option A — Apps Script HtmlService (recommended)</h4><ol style="font-size:11.5px;color:var(--text2);line-height:1.7;padding-left:18px;margin:0"><li>Create an Apps Script project bound to the sheet.</li><li>Add <b>Code.gs</b> and the dashboard as an HTML file named <b>Index.html</b>.</li><li>Deploy → New deployment → Web app → Execute as <b>Me</b> → Access <b>Anyone within your organization</b>.</li><li>Open the deployment URL with <b>?page=dashboard</b>. The page uses google.script.run, so access is enforced by the deployment. Leave <b>DASHBOARD_TOKEN</b> unset in this mode (or enter the same token in Settings).</li></ol></div>' +
      '<div><h4 style="font-size:12px;margin-bottom:6px">Option B — External host behind login</h4><ol style="font-size:11.5px;color:var(--text2);line-height:1.7;padding-left:18px;margin:0"><li>Deploy the same Code.gs web app with access <b>Anyone</b> (required for browser fetch).</li><li>Set a script property <b>DASHBOARD_TOKEN</b> and paste the same value in Settings.</li><li>Host the HTML behind Netlify password, Cloudflare Access or Firebase Auth.</li><li>Do not publish the page with “Anyone with link” and a token — it exposes the data.</li></ol></div></div>' +
      '<div class="callout warn" style="margin-top:12px"><strong>Keep these consistent in the sheet:</strong> one tab per month named <b>Mon-YY</b> or <b>Month-YY</b>; an Income block and an Expenses block, each with a <b>Particulars</b> header row; one column per app with a recognisable header name; a <b>Total</b> column; "Operational Profit / Loss" and "Profit %" rows; headcount as the denominator in the Per Employee formulas. Extra tabs are ignored except the Ride baseline.</div>' +
    '</div></details>';

  afterRender.push(() => {
    $('#setSave').addEventListener('click', () => {
      if (!hasPerm('change_settings')) { toast('Permission denied', 'Requires Change settings permission.', 'bad'); return; }
      const rawUrl = $('#setUrl').value.trim();
      if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
        toast('Invalid URL', 'Apps Script web app URL must start with https:// or http://.', 'bad');
        return;
      }
      connection.mode = $('#setMode').value;
      connection.url = rawUrl;
      connection.token = $('#setToken').value.trim();
      connection.interval = Number($('#setInterval').value) || 0;
      try { localStorage.setItem(LS.connection, JSON.stringify(connection)); } catch (e) {}
      startPolling(true);
      toast('Connection saved', connection.url ? 'Checking the web app now…' : 'No URL set — using the snapshot.', 'ok');
    });
    $('#setTest').addEventListener('click', () => { saveConnectionFromForm(); refreshNow(true); });
    $('#setDisconnect').addEventListener('click', () => {
      connection.url = ''; connection.mode = 'url'; connection.token = '';
      try { localStorage.setItem(LS.connection, JSON.stringify(connection)); } catch (e) {}
      stopPolling(); DS.online = false; setStatus('snapshot', 'Snapshot', ''); renderPage();
      toast('Disconnected', 'Live polling stopped. Built-in snapshot remains available.', 'info');
    });
    $('#setDark').addEventListener('change', e => { if ((document.documentElement.getAttribute('data-theme') === 'dark') !== e.target.checked) toggleTheme(); });
    $('#setCompare').addEventListener('change', e => { state.comparePrev = e.target.checked; saveState(); renderPage(); });
    $$('#setNum button').forEach(b => b.addEventListener('click', () => { state.num = b.getAttribute('data-set-num'); saveState(); syncNumToggle(); renderPage(); }));
    $('#resetFilters').addEventListener('click', resetFilters);
    $('#excelUpload').addEventListener('change', e => {
      const f = e.target.files[0]; if (f) handleExcelUpload(f);
    });
    $('#useSnapshot').addEventListener('click', () => {
      const wasPolling = !!DS.timer;
      stopPolling();
      DS.data = normalizeSnapshot(SNAPSHOT); DS.quality = DS.data.quality || { unknownApps:[], unknownLines:[], sheets:[] }; DS.source = 'snapshot'; DS.sourceLabel = 'Excel snapshot';
      DS.version = DS.data.meta.version; DS.lastUpdated = DS.data.meta.generatedAt || ''; DS.status = 'snapshot';
      bumpEngine(); setStatus('snapshot', 'Snapshot', ''); renderPage();
      toast('Snapshot reloaded', 'The embedded Apr–Nov 26 workbook is active.' + (wasPolling ? ' Live polling paused — use Save & connect to resume.' : ''), 'ok', 5200);
    });
    $('#clearSaved').addEventListener('click', () => {
      try { localStorage.removeItem(LS.lastGood); } catch (e) {}
      toast('Saved response cleared', 'The next live fetch will rebuild the cache.', 'info');
    });
  });
  return html;
}
function saveConnectionFromForm() {
  if ($('#setMode')) connection.mode = $('#setMode').value;
  if ($('#setUrl')) connection.url = $('#setUrl').value.trim();
  if ($('#setToken')) connection.token = $('#setToken').value.trim();
  if ($('#setInterval')) connection.interval = Number($('#setInterval').value) || 0;
  try { localStorage.setItem(LS.connection, JSON.stringify(connection)); } catch (e) {}
}
function resetFilters() {
  state.fy = (uniq(reportedMonths().map(fyOf)).sort().reverse()[0]) || state.fy;
  state.period = 'yearly'; state.metric = 'profit'; state.comparePrev = true;
  state.yoyMode = 'yoy'; state.yoyScope = 'month'; state.yoyMonth = '';
  state.compareFrom = ''; state.compareTo = ''; state.yoyAllApps = false;
  state.mergeDiya = false; state.allocate = false; state.allocBasis = 'revenue';
  state.apps = ['Tamil Job','Tamil Matrimony'];
  state.detailApp = 'Tamil Job'; state.rideBaseline = false; state.comboScale = 'auto'; state.compareYears = false; state.trendMetric = ''; state.chartMetric = '';
  state.search = {}; state.sort = {}; state.mapping = {};
  normalizeRangeToFy(); saveMapping(); saveState(); bumpEngine(); renderPage();
  toast('Filters reset', 'Back to FY 26-27, Apr–Nov, Tamil Job vs Tamil Matrimony.', 'ok');
}
