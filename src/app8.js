/* ==========================================================================
   29. Admin Panel Pages, Login & Role-Based UI Controls
   ========================================================================== */
const ADMIN_UI = {
  dataTab: 'entry',
  entryMonth: '',
  entryApp: '',
  entryDraft: null,
  importPreview: null,
  approvalFilter: 'Pending',
  auditFilter: 'ALL',
  auditSearch: '',
  userSearch: '',
  userRoleFilter: 'ALL',
  userStatusFilter: 'ALL',
  userSelected: {},
  roleDrafts: null,
  securityTestLog: null
};

function getAdminStateSync() {
  if (AUTH.mode === 'demo' || apiMode() === 'none') {
    const res = demoExecute({ action:'adminState' });
    AUTH.locks = res.locks || {};
    return res;
  }
  if (!AUTH.adminCache && !AUTH.adminFetching) {
    AUTH.adminFetching = true;
    adminApi({ method:'GET', action:'adminState' })
      .then(res => { AUTH.adminCache = res; AUTH.locks = res.locks || {}; renderPage(); })
      .catch(err => toast('Admin load failed', err.message, 'bad'))
      .finally(() => { AUTH.adminFetching = false; });
  }
  return AUTH.adminCache || { locks:AUTH.locks || {}, versions:{}, appMeta:{}, users:[], roles:[], approvals:[], recycleBin:[], auditLog:[], backups:[], serverConfig:AUTH.serverConfig, loading:true };
}

function invalidateAdminCache() {
  AUTH.adminCache = null;
}

function pageNoPermission(ctx) {
  const reqPage = (ctx && ctx.requestedPage) || state.page;
  const user = AUTH.user || { role:'Guest', email:'' };
  return '<div class="card card-pad" style="max-width:560px;margin:28px auto;text-align:center">' +
    '<div class="empty">' +
      '<div class="ico">' + icon('lock') + '</div>' +
      '<strong>No permission to view this page</strong>' +
      '<span>Your current role (<b>' + esc(user.role) + '</b>) does not include access to <code>#' + esc(reqPage) + '</code>. Contact a Super Admin if you need access.</span>' +
      '<div style="margin-top:14px"><button class="btn primary" type="button" data-goto="overview">Back to Overview</button></div>' +
    '</div>' +
  '</div>';
}

/* --------------------------------------------------------------------------
   Admin 1: Monthly Data Entry, Bulk Import, Locks, Recycle Bin & Structure
   -------------------------------------------------------------------------- */
function pageAdminData() {
  const st = getAdminStateSync();
  const months = reportedMonths();
  const allApps = (DS.data.meta.apps || APPS).filter(a => isAppAllowed(a));
  if (!ADMIN_UI.entryMonth || !months.includes(ADMIN_UI.entryMonth)) ADMIN_UI.entryMonth = months[months.length - 1] || '';
  if (!ADMIN_UI.entryApp || !allApps.includes(ADMIN_UI.entryApp)) ADMIN_UI.entryApp = allApps[0] || '';

  const tabs = [
    { id:'entry', label:'Monthly entry' },
    { id:'import', label:'Bulk import (Excel / CSV)' },
    { id:'locks', label:'Month locks' },
    { id:'recycle', label:'Recycle bin (' + (st.recycleBin || []).filter(r => !r.restoredAt).length + ')' },
    { id:'structure', label:'Lines & apps' }
  ];
  const tabBar = '<div class="admin-tabs">' + tabs.map(t =>
    '<button type="button" data-admin-datatab="' + t.id + '" class="' + (ADMIN_UI.dataTab === t.id ? 'on' : '') + '">' + esc(t.label) + '</button>'
  ).join('') + '</div>';

  let body = '';
  if (ADMIN_UI.dataTab === 'entry') body = renderDataEntryTab(st, months, allApps);
  else if (ADMIN_UI.dataTab === 'import') body = renderBulkImportTab(st);
  else if (ADMIN_UI.dataTab === 'locks') body = renderLocksTab(st, months);
  else if (ADMIN_UI.dataTab === 'recycle') body = renderRecycleTab(st);
  else body = renderStructureTab(st, months, allApps);

  afterRender.push(() => {
    $$('[data-admin-datatab]').forEach(b => b.addEventListener('click', () => {
      ADMIN_UI.dataTab = b.getAttribute('data-admin-datatab');
      renderPage();
    }));
  });

  return lead('Monthly data entry & imports', 'Add or edit month-wise app revenue & expenses, import workbooks, manage month locks and restore soft-deleted entries.', '<span class="badge blue">' + esc(AUTH.user.role) + '</span>' + (AUTH.user.isScoped ? '<span class="badge amber">Scoped: ' + esc(AUTH.user.scope.join(', ')) + '</span>' : '<span class="badge">All apps</span>')) +
    tabBar + body;
}

function buildEntryDraft(mk, app, st) {
  const m = DS.data.months[mk];
  const a = (m && m.apps[app]) || { revenue:0, expenses:0, headcount:0, revLines:{}, expLines:{} };
  const revKeys = uniq(REV_LINES.concat(Object.keys(a.revLines || {})));
  const expKeys = uniq(EXP_LINES.concat(Object.keys(a.expLines || {})));
  const recVer = (st.versions && st.versions[mk + '|' + app] && st.versions[mk + '|' + app].version) || 1;
  return {
    key: mk + '|' + app,
    monthKey: mk,
    app,
    version: recVer,
    headcount: a.headcount || 0,
    allowNeg: false,
    reason: '',
    rev: (() => { const o = {}; revKeys.forEach(k => o[k] = Number((a.revLines || {})[k]) || 0); return o; })(),
    exp: (() => { const o = {}; expKeys.forEach(k => o[k] = Number((a.expLines || {})[k]) || 0); return o; })()
  };
}

function renderDataEntryTab(st, months, allApps) {
  const mk = ADMIN_UI.entryMonth, app = ADMIN_UI.entryApp;
  if (!ADMIN_UI.entryDraft || ADMIN_UI.entryDraft.key !== mk + '|' + app) {
    ADMIN_UI.entryDraft = buildEntryDraft(mk, app, st);
  }
  const d = ADMIN_UI.entryDraft;
  const isLocked = !!(st.locks && st.locks[mk]);
  const isPast = months.length && mk < months[months.length - 1];
  const canEdit = hasPerm('edit_data') || hasPerm('add_data');
  const canUnlockBypass = hasPerm('approve_changes') || hasPerm('delete_data') || hasPerm('manage_users');
  const blockedByLock = isLocked && !canUnlockBypass;
  const readOnly = !canEdit || blockedByLock;
  const dis = readOnly ? ' disabled' : '';

  const liveRev = round2(sum(Object.values(d.rev || {})));
  const liveExp = round2(sum(Object.values(d.exp || {})));
  const liveProf = round2(liveRev - liveExp);
  const livePct = liveRev ? round2(liveProf / liveRev * 100) : null;

  const pickerCard = '<section class="card" style="margin-bottom:14px"><div class="card-body">' +
    '<div class="yoy-controls-row">' +
      '<label class="yoy-inline-field"><span>Month</span><select id="admEntryMonth">' + months.map(k => '<option value="' + k + '"' + (k === mk ? ' selected' : '') + '>' + esc(monthLabel(k)) + (st.locks && st.locks[k] ? ' (Locked)' : '') + '</option>').join('') + '</select></label>' +
      '<label class="yoy-inline-field"><span>App</span><select id="admEntryApp">' + allApps.map(a => '<option value="' + esc(a) + '"' + (a === app ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></label>' +
      '<label class="yoy-inline-field"><span>Headcount</span><input type="number" min="0" step="1" class="entry-input" id="admHeadcount" value="' + d.headcount + '"' + dis + '></label>' +
      '<label class="fb-check"><input type="checkbox" id="admAllowNeg"' + (d.allowNeg ? ' checked' : '') + dis + '> Refund / allow negative revenue</label>' +
      '<div style="flex:1"></div>' +
      (hasPerm('add_data') ? '<button class="btn sm" type="button" id="admCreateMonthBtn">+ Add / Copy month</button>' : '') +
      '<button class="btn sm" type="button" id="admReloadEntry">' + icon('refresh') + ' Reload</button>' +
    '</div>' +
    '<div class="summary-line" style="margin:12px 0 0">' +
      icon('table') +
      '<span>Record <b>v' + d.version + '</b></span>' +
      (isLocked ? '<span class="badge amber">Month Locked' + (blockedByLock ? ' (Editors blocked)' : ' (Admin override)') + '</span>' : '<span class="badge green">Unlocked</span>') +
      (isPast ? '<span class="badge">Past month — reason required</span>' : '') +
      (AUTH.serverConfig.approvalsRequired && !hasPerm('approve_changes') ? '<span class="badge blue">Edits route to Approvals</span>' : '') +
      '<span style="margin-left:auto">Live Total: Rev <b id="liveEntryRev">' + money(liveRev) + '</b> · Exp <b id="liveEntryExp">' + money(liveExp) + '</b> · Profit <b id="liveEntryProf" class="' + (liveProf >= 0 ? 'pos' : 'neg') + '">' + money(liveProf) + '</b> (<b id="liveEntryPct">' + pct(livePct) + '</b>)</span>' +
    '</div>' +
  '</div></section>';

  const revTable = '<section class="card"><div class="card-head"><div><h3>Revenue lines</h3><p>' + esc(monthLabel(mk)) + ' · ' + esc(app) + '</p></div><strong id="liveRevHead">' + money(liveRev) + '</strong></div><div class="card-body"><div class="table-scroll short"><table class="data compact"><thead><tr><th>Line item</th><th class="num">Amount (Rs.)</th></tr></thead><tbody>' +
    Object.keys(d.rev).map(line => '<tr><td>' + esc(line) + '</td><td class="num"><input type="number" step="0.01" class="entry-input" data-entry-kind="rev" data-entry-line="' + esc(line) + '" value="' + (d.rev[line] || '') + '"' + dis + '></td></tr>').join('') +
  '</tbody></table></div></div></section>';

  const expTable = '<section class="card"><div class="card-head"><div><h3>Expense lines</h3><p>' + esc(monthLabel(mk)) + ' · ' + esc(app) + '</p></div><strong id="liveExpHead">' + money(liveExp) + '</strong></div><div class="card-body"><div class="table-scroll short"><table class="data compact"><thead><tr><th>Line item</th><th class="num">Amount (Rs.)</th></tr></thead><tbody>' +
    Object.keys(d.exp).map(line => '<tr><td>' + esc(line) + '</td><td class="num"><input type="number" step="0.01" class="entry-input" data-entry-kind="exp" data-entry-line="' + esc(line) + '" value="' + (d.exp[line] || '') + '"' + dis + '></td></tr>').join('') +
  '</tbody></table></div></div></section>';

  const saveBar = '<section class="card card-pad" style="margin-top:14px">' +
    '<div class="yoy-controls-row">' +
      '<label class="field" style="flex:1;min-width:240px"><span>Reason for change ' + (isLocked || isPast ? '(required)' : '(optional)') + '</span><input id="admReason" type="text" placeholder="e.g. Final vendor invoice booked"' + dis + ' value="' + esc(d.reason || '') + '"></label>' +
      '<button class="btn primary" type="button" id="admSaveEntry"' + dis + ' title="' + (blockedByLock ? 'Month is locked for Editors' : !canEdit ? 'Requires Add/Edit permission' : '') + '">' + icon('check') + (AUTH.serverConfig.approvalsRequired && !hasPerm('approve_changes') ? ' Submit for approval' : ' Save to sheet') + '</button>' +
      '<button class="btn danger" type="button" id="admDeleteEntry"' + (!hasPerm('delete_data') || blockedByLock ? ' disabled title="Requires Delete data permission"' : '') + '>Soft delete entry</button>' +
    '</div>' +
  '</section>';

  afterRender.push(() => {
    $('#admEntryMonth').addEventListener('change', e => { ADMIN_UI.entryMonth = e.target.value; ADMIN_UI.entryDraft = null; renderPage(); });
    $('#admEntryApp').addEventListener('change', e => { ADMIN_UI.entryApp = e.target.value; ADMIN_UI.entryDraft = null; renderPage(); });
    $('#admReloadEntry').addEventListener('click', () => { ADMIN_UI.entryDraft = null; invalidateAdminCache(); renderPage(); });
    $('#admHeadcount').addEventListener('input', e => { ADMIN_UI.entryDraft.headcount = Math.max(0, Number(e.target.value) || 0); });
    $('#admAllowNeg').addEventListener('change', e => { ADMIN_UI.entryDraft.allowNeg = e.target.checked; });
    $('#admReason').addEventListener('input', e => { ADMIN_UI.entryDraft.reason = e.target.value; });

    const refreshLiveTotals = () => {
      const r = round2(sum(Object.values(ADMIN_UI.entryDraft.rev)));
      const x = round2(sum(Object.values(ADMIN_UI.entryDraft.exp)));
      const p = round2(r - x);
      const pc = r ? round2(p / r * 100) : null;
      $('#liveEntryRev').textContent = money(r);
      $('#liveRevHead').textContent = money(r);
      $('#liveEntryExp').textContent = money(x);
      $('#liveExpHead').textContent = money(x);
      $('#liveEntryProf').textContent = money(p);
      $('#liveEntryProf').className = p >= 0 ? 'pos' : 'neg';
      $('#liveEntryPct').textContent = pct(pc);
    };
    $$('[data-entry-kind]').forEach(inp => inp.addEventListener('input', () => {
      const kind = inp.getAttribute('data-entry-kind');
      const line = inp.getAttribute('data-entry-line');
      const val = inp.value === '' ? 0 : Number(inp.value);
      if (!isFinite(val) || (kind === 'rev' && val < 0 && !ADMIN_UI.entryDraft.allowNeg) || (kind === 'exp' && val < 0)) {
        inp.classList.add('bad');
      } else {
        inp.classList.remove('bad');
        ADMIN_UI.entryDraft[kind][line] = val;
        refreshLiveTotals();
      }
    }));

    $('#admSaveEntry').addEventListener('click', async () => {
      const badInputs = $$('.entry-input.bad');
      if (badInputs.length) { toast('Validation failed', 'Fix highlighted invalid or negative cells before saving.', 'bad'); return; }
      try {
        const res = await adminApi({
          action: 'saveEntry',
          monthKey: mk,
          app,
          revLines: ADMIN_UI.entryDraft.rev,
          expLines: ADMIN_UI.entryDraft.exp,
          headcount: ADMIN_UI.entryDraft.headcount,
          allowNegativeRevenue: ADMIN_UI.entryDraft.allowNeg,
          reason: ADMIN_UI.entryDraft.reason,
          expectedVersion: ADMIN_UI.entryDraft.version
        });
        invalidateAdminCache();
        ADMIN_UI.entryDraft = null;
        reloadEffectiveSnapshot();
        renderPage();
        toast(res.pending ? 'Submitted for approval' : 'Entry saved', res.message || (monthLabel(mk) + ' · ' + app + ' saved.'), 'ok');
      } catch (err) { toast('Save blocked', err.message, 'bad', 6500); }
    });

    $('#admDeleteEntry').addEventListener('click', async () => {
      const ok = await confirmModal('Soft delete month entry?', 'Move all figures for ' + monthLabel(mk) + ' · ' + app + ' into the Recycle Bin (recoverable within 30 days)?', 'Move to Recycle Bin');
      if (!ok) return;
      try {
        await adminApi({ action:'softDeleteEntry', monthKey:mk, app, reason:ADMIN_UI.entryDraft.reason || 'Removed via Admin Data Entry' });
        invalidateAdminCache();
        ADMIN_UI.entryDraft = null;
        reloadEffectiveSnapshot();
        renderPage();
        toast('Moved to Recycle Bin', monthLabel(mk) + ' · ' + app + ' can be restored within 30 days.', 'ok');
      } catch (err) { toast('Delete blocked', err.message, 'bad'); }
    });

    if ($('#admCreateMonthBtn')) $('#admCreateMonthBtn').addEventListener('click', () => {
      openAdminModal('Add new month tab',
        '<div class="form-grid">' +
          '<label class="field full"><span>Month tab name (e.g. Dec-26)</span><input id="newMonthTab" placeholder="Dec-26"></label>' +
          '<label class="field full"><span>Copy values from month (optional)</span><select id="copyMonthSrc"><option value="">Blank template</option>' + months.map(k => '<option value="' + k + '">' + esc(monthLabel(k)) + '</option>').join('') + '</select></label>' +
          '<label class="field full"><span>Reason / note</span><input id="newMonthReason" placeholder="Monthly P&L opening"></label>' +
        '</div>' +
        '<div class="toolbar" style="margin:14px 0 0;justify-content:flex-end"><button class="btn primary" type="button" id="confirmNewMonth">Create month</button></div>',
        () => {
          $('#confirmNewMonth').addEventListener('click', async () => {
            try {
              const r = await adminApi({ action:'createMonth', tabName:$('#newMonthTab').value, copyFromKey:$('#copyMonthSrc').value, reason:$('#newMonthReason').value });
              closeAdminModal();
              invalidateAdminCache();
              reloadEffectiveSnapshot();
              ADMIN_UI.entryMonth = r.monthKey || ADMIN_UI.entryMonth;
              ADMIN_UI.entryDraft = null;
              renderPage();
              toast('Month created', r.label + ' added cleanly.', 'ok');
            } catch (err) { toast('Create failed', err.message, 'bad'); }
          });
        });
    });
  });

  return pickerCard + '<div class="grid g-2">' + revTable + expTable + '</div>' + saveBar;
}

function renderBulkImportTab(st) {
  const canAdd = hasPerm('add_data');
  const prev = ADMIN_UI.importPreview;
  afterRender.push(() => {
    $('#admBulkFile').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        let rows = [];
        if (/\.csv$/i.test(f.name)) {
          const text = await f.text();
          rows = text.split(/\r?\n/).filter(Boolean).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '').trim()));
        } else {
          if (typeof XLSX === 'undefined') throw new Error('SheetJS parser is unavailable.');
          const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type:'array' });
          const ws = wb.Sheets[wb.SheetNames[0]];
          rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:'' });
        }
        // Validate CSV/Excel grid: expected columns: Month, App, Kind(rev/exp), Line, Amount
        const items = [];
        const grouped = {};
        const header = (rows[0] || []).map(x => String(x).toLowerCase());
        const hasHeader = header.some(h => h.includes('month') || h.includes('app'));
        rows.slice(hasHeader ? 1 : 0).forEach((r, idx) => {
          if (!r || r.length < 4) return;
          const mInfo = xlMonthInfo(String(r[0]));
          const appName = XL_APPNORM[xlNa(r[1])] || '';
          const kind = String(r[2] || '').toLowerCase().startsWith('r') ? 'rev' : 'exp';
          const line = String(r[3] || '').trim();
          const rawAmt = String(r[4] == null ? '' : r[4]).replace(/[,\s₹]/g, '');
          const amt = Number(rawAmt);
          const errs = [];
          if (!mInfo) errs.push('Invalid month "' + r[0] + '"');
          if (!appName) errs.push('Unknown app "' + r[1] + '"');
          else if (!isAppAllowed(appName)) errs.push('App outside scope');
          if (!line) errs.push('Missing line name');
          if (rawAmt === '' || !isFinite(amt)) errs.push('Non-numeric amount "' + r[4] + '"');
          if (mInfo && st.locks && st.locks[mInfo.key] && !hasPerm('approve_changes')) errs.push('Month is locked');
          items.push({ row: idx + (hasHeader ? 2 : 1), month: mInfo ? mInfo.label : r[0], monthKey: mInfo ? mInfo.key : '', app: appName || r[1], kind, line, amt, rawAmt:r[4], errors:errs });
          if (!errs.length) {
            const gk = mInfo.key + '|' + appName;
            if (!grouped[gk]) grouped[gk] = { monthKey:mInfo.key, app:appName, revLines:{}, expLines:{} };
            const bucket = kind === 'rev' ? grouped[gk].revLines : grouped[gk].expLines;
            bucket[line] = round2((bucket[line] || 0) + amt);
          }
        });
        ADMIN_UI.importPreview = { fileName:f.name, items, validEntries:Object.values(grouped) };
        renderPage();
      } catch (err) { toast('Preview failed', err.message, 'bad'); }
    });
    if ($('#admConfirmImport')) $('#admConfirmImport').addEventListener('click', async () => {
      if (!prev || !prev.validEntries.length) return;
      try {
        await adminApi({ action:'bulkImport', entries:prev.validEntries, reason:'Bulk import from ' + prev.fileName });
        ADMIN_UI.importPreview = null;
        invalidateAdminCache();
        reloadEffectiveSnapshot();
        renderPage();
        toast('Bulk import complete', prev.validEntries.length + ' month-app entries saved.', 'ok');
      } catch (err) { toast('Import failed', err.message, 'bad'); }
    });
  });
  const errCount = prev ? prev.items.filter(x => x.errors.length).length : 0;
  return '<section class="card"><div class="card-head"><div><h3>Bulk import (CSV / Excel)</h3><p>Columns: Month (e.g. Nov-26), App, Type (rev/exp), Line Item, Amount. Previews validation errors before saving.</p></div></div><div class="card-body">' +
    '<div class="yoy-controls-row">' +
      '<label class="field" style="flex:1"><span>Select .csv or .xlsx file</span><input type="file" id="admBulkFile" accept=".csv,.xlsx,.xls"' + (canAdd ? '' : ' disabled') + '></label>' +
      (prev ? '<button class="btn primary" type="button" id="admConfirmImport"' + (!canAdd || !prev.validEntries.length || errCount > 0 ? ' disabled' : '') + '>Confirm & save (' + prev.validEntries.length + ' entries)</button>' : '') +
    '</div>' +
    (prev ? '<div class="callout ' + (errCount ? 'warn' : 'info') + '" style="margin-top:12px">Previewing <b>' + esc(prev.fileName) + '</b>: ' + prev.items.length + ' rows · ' + (prev.items.length - errCount) + ' valid · <b>' + errCount + ' errors</b>.</div>' +
      '<div class="table-scroll short" style="margin-top:10px"><table class="data compact"><thead><tr><th>Row</th><th>Month</th><th>App</th><th>Type</th><th>Line</th><th class="num">Amount</th><th>Validation</th></tr></thead><tbody>' +
      prev.items.slice(0, 80).map(r => '<tr class="' + (r.errors.length ? 'loss-row' : '') + '"><td>' + r.row + '</td><td>' + esc(r.month) + '</td><td>' + esc(r.app) + '</td><td>' + r.kind + '</td><td>' + esc(r.line) + '</td><td class="num">' + esc(r.rawAmt) + '</td><td>' + (r.errors.length ? '<span class="tag loss">' + esc(r.errors.join('; ')) + '</span>' : '<span class="tag profit">Valid</span>') + '</td></tr>').join('') +
      '</tbody></table></div>' : '<div class="table-note" style="margin-top:8px">Sample CSV row: <code>Dec-26,Tamil Job,rev,Services Revenue,520000</code></div>') +
  '</div></section>';
}

function renderLocksTab(st, months) {
  const canLock = hasAnyPerm(['approve_changes','delete_data','manage_users','manage_roles']);
  afterRender.push(() => {
    $$('[data-toggle-lock]').forEach(btn => btn.addEventListener('click', async () => {
      const mk = btn.getAttribute('data-toggle-lock');
      const next = btn.getAttribute('data-next') === '1';
      try {
        await adminApi({ action:'toggleLock', monthKey:mk, locked:next, reason:next ? 'Closed month locked' : 'Unlocked for adjustments' });
        invalidateAdminCache();
        renderPage();
        toast(next ? 'Month locked' : 'Month unlocked', monthLabel(mk), 'ok');
      } catch (err) { toast('Action blocked', err.message, 'bad'); }
    }));
  });
  return '<section class="card"><div class="card-head"><div><h3>Month lock status</h3><p>Locked months block Editor edits; Admins and Super Admins must supply a reason to edit or unlock.</p></div></div><div class="card-body"><div class="table-scroll short"><table class="data"><thead><tr><th>Month</th><th>Status</th><th>Locked by</th><th>Reason</th><th class="num">Action</th></tr></thead><tbody>' +
    months.map(k => {
      const lk = st.locks && st.locks[k];
      return '<tr><td><b>' + esc(monthLabel(k)) + '</b></td><td>' + (lk ? '<span class="tag loss">Locked</span>' : '<span class="tag profit">Open</span>') + '</td><td>' + esc(lk ? lk.lockedBy : '—') + '</td><td>' + esc(lk ? lk.reason : '—') + '</td><td class="num"><button class="btn sm" type="button" data-toggle-lock="' + k + '" data-next="' + (lk ? '0' : '1') + '"' + (canLock ? '' : ' disabled title="Requires Admin permission"') + '>' + (lk ? 'Unlock' : 'Lock') + '</button></td></tr>';
    }).join('') +
  '</tbody></table></div></div></section>';
}

function renderRecycleTab(st) {
  const items = st.recycleBin || [];
  afterRender.push(() => {
    $$('[data-restore-rb]').forEach(btn => btn.addEventListener('click', async () => {
      try {
        await adminApi({ action:'restoreEntry', id:btn.getAttribute('data-restore-rb') });
        invalidateAdminCache();
        reloadEffectiveSnapshot();
        renderPage();
        toast('Restored entry', 'Values written back from Recycle Bin.', 'ok');
      } catch (err) { toast('Restore failed', err.message, 'bad'); }
    }));
  });
  return '<section class="card"><div class="card-head"><div><h3>Recycle Bin (30-day recovery)</h3><p>Soft-deleted month entries remain recoverable for 30 days.</p></div></div><div class="card-body">' +
    (items.length ? '<div class="table-scroll short"><table class="data"><thead><tr><th>Deleted</th><th>Month</th><th>App</th><th>Deleted by</th><th>Reason</th><th>Status</th><th class="num">Action</th></tr></thead><tbody>' +
      items.map(x => {
        const daysLeft = Math.max(0, Math.ceil((new Date(x.expiresAt).getTime() - Date.now()) / 86400000));
        return '<tr><td>' + esc(shortTime(x.deletedAt)) + '</td><td>' + esc(monthLabel(x.monthKey)) + '</td><td>' + esc(x.app) + '</td><td>' + esc(x.deletedName || x.deletedBy) + '</td><td>' + esc(x.reason) + '</td><td>' + (x.restoredAt ? '<span class="tag profit">Restored</span>' : '<span class="badge amber">' + daysLeft + 'd left</span>') + '</td><td class="num">' + (!x.restoredAt && daysLeft > 0 ? '<button class="btn sm primary" type="button" data-restore-rb="' + esc(x.id) + '">Restore</button>' : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : emptyState('Recycle Bin is empty', 'Soft-deleted month entries will appear here.', 'table')) +
  '</div></section>';
}

function renderStructureTab(st, months, allApps) {
  const canEdit = hasPerm('edit_data');
  const canManageApps = hasAnyPerm(['manage_roles','manage_users','edit_data']);
  afterRender.push(() => {
    $('#admAddLineBtn').addEventListener('click', async () => {
      try {
        await adminApi({ action:'addLine', monthKey:$('#admLineMonth').value, kind:$('#admLineKind').value, lineName:$('#admLineName').value });
        invalidateAdminCache(); ADMIN_UI.entryDraft = null; renderPage(); toast('Line added', $('#admLineName').value, 'ok');
      } catch (err) { toast('Failed', err.message, 'bad'); }
    });
    $('#admRenameLineBtn').addEventListener('click', async () => {
      try {
        await adminApi({ action:'renameLine', monthKey:$('#admRenMonth').value, kind:$('#admRenKind').value, oldName:$('#admRenOld').value, newName:$('#admRenNew').value });
        invalidateAdminCache(); ADMIN_UI.entryDraft = null; reloadEffectiveSnapshot(); renderPage(); toast('Line renamed', $('#admRenOld').value + ' → ' + $('#admRenNew').value, 'ok');
      } catch (err) { toast('Failed', err.message, 'bad'); }
    });
    $('#admAddAppBtn').addEventListener('click', async () => {
      try {
        await adminApi({ action:'addApp', appName:$('#admNewAppName').value });
        invalidateAdminCache(); reloadEffectiveSnapshot(); renderPage(); toast('App added', $('#admNewAppName').value, 'ok');
      } catch (err) { toast('Failed', err.message, 'bad'); }
    });
    $$('[data-retire-app]').forEach(b => b.addEventListener('click', async () => {
      const app = b.getAttribute('data-retire-app');
      const retire = b.getAttribute('data-retire') === '1';
      try {
        await adminApi({ action:'retireApp', appName:app, retired:retire });
        invalidateAdminCache(); renderPage(); toast(retire ? 'App retired' : 'App reactivated', app + ' keeps all historical months.', 'ok');
      } catch (err) { toast('Failed', err.message, 'bad'); }
    }));
  });
  const appMeta = st.appMeta || {};
  return '<div class="grid g-2">' +
    '<section class="card"><div class="card-head"><div><h3>Add or rename P&amp;L line item</h3></div></div><div class="card-body">' +
      '<div class="form-grid">' +
        '<label class="field"><span>Type</span><select id="admLineKind"><option value="rev">Revenue</option><option value="exp">Expense</option></select></label>' +
        '<label class="field"><span>Month</span><select id="admLineMonth">' + months.map(k => '<option value="' + k + '">' + esc(monthLabel(k)) + '</option>').join('') + '</select></label>' +
        '<label class="field full"><span>New line name</span><input id="admLineName" placeholder="e.g. AI Sponsorship"></label>' +
      '</div><button class="btn sm primary" style="margin-top:8px" type="button" id="admAddLineBtn"' + (canEdit ? '' : ' disabled') + '>+ Add line item</button>' +
      '<hr style="border:0;border-top:1px solid var(--border);margin:14px 0">' +
      '<div class="form-grid">' +
        '<label class="field"><span>Type</span><select id="admRenKind"><option value="rev">Revenue</option><option value="exp">Expense</option></select></label>' +
        '<label class="field"><span>Month (blank = all)</span><select id="admRenMonth"><option value="">All reported months</option>' + months.map(k => '<option value="' + k + '">' + esc(monthLabel(k)) + '</option>').join('') + '</select></label>' +
        '<label class="field"><span>Existing line name</span><input id="admRenOld" placeholder="e.g. Camp"></label>' +
        '<label class="field"><span>New line name</span><input id="admRenNew" placeholder="e.g. Field Camp"></label>' +
      '</div><button class="btn sm" style="margin-top:8px" type="button" id="admRenameLineBtn"' + (canEdit ? '' : ' disabled') + '>Rename line</button>' +
    '</div></section>' +
    '<section class="card"><div class="card-head"><div><h3>Add or retire apps</h3><p>Retired apps keep all historical P&amp;L records.</p></div></div><div class="card-body">' +
      '<div style="display:flex;gap:8px;margin-bottom:12px"><input id="admNewAppName" class="field" style="flex:1;height:32px;border:1px solid var(--border);border-radius:8px;padding:0 10px" placeholder="New app name (e.g. Nithra Quiz)"><button class="btn sm primary" type="button" id="admAddAppBtn"' + (canManageApps ? '' : ' disabled') + '>+ Add app</button></div>' +
      '<div class="table-scroll short"><table class="data compact"><thead><tr><th>App</th><th>Status</th><th class="num">Action</th></tr></thead><tbody>' +
      allApps.filter(a => a !== OTHER).map(a => {
        const ret = !!(appMeta[a] && appMeta[a].retired);
        return '<tr><td>' + appCell(a) + '</td><td>' + (ret ? '<span class="badge grey">Retired (history kept)</span>' : '<span class="badge green">Active</span>') + '</td><td class="num"><button class="btn sm" type="button" data-retire-app="' + esc(a) + '" data-retire="' + (ret ? '0' : '1') + '"' + (canManageApps ? '' : ' disabled') + '>' + (ret ? 'Reactivate' : 'Retire') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
    '</div></section>' +
  '</div>';
}

/* --------------------------------------------------------------------------
   Admin 2: Pending Approvals Queue
   -------------------------------------------------------------------------- */
function pageAdminApprovals() {
  const st = getAdminStateSync();
  const list = (st.approvals || []).filter(a => ADMIN_UI.approvalFilter === 'ALL' || a.status === ADMIN_UI.approvalFilter);
  const canApprove = hasPerm('approve_changes');
  afterRender.push(() => {
    $$('[data-ap-filter]').forEach(b => b.addEventListener('click', () => { ADMIN_UI.approvalFilter = b.getAttribute('data-ap-filter'); renderPage(); }));
    $$('[data-ap-act]').forEach(b => b.addEventListener('click', async () => {
      const id = b.getAttribute('data-ap-id');
      const act = b.getAttribute('data-ap-act');
      const cmt = ($('#apCmt_' + id) && $('#apCmt_' + id).value) || '';
      try {
        await adminApi({ action: act === 'approve' ? 'approveChange' : 'rejectChange', id, comment: cmt });
        invalidateAdminCache();
        reloadEffectiveSnapshot();
        renderPage();
        toast(act === 'approve' ? 'Approved & applied' : 'Change rejected', id, act === 'approve' ? 'ok' : 'warn');
      } catch (err) { toast('Failed', err.message, 'bad'); }
    }));
  });
  return lead('Pending approvals', 'Review Editor submissions side by side before writing to the sheet.', '<span class="badge ' + (AUTH.serverConfig.approvalsRequired ? 'blue' : 'grey') + '">Workflow: ' + (AUTH.serverConfig.approvalsRequired ? 'On (Editors require approval)' : 'Off (toggle in Admin Settings)') + '</span>') +
    '<div class="admin-tabs"><button type="button" data-ap-filter="Pending" class="' + (ADMIN_UI.approvalFilter === 'Pending' ? 'on' : '') + '">Pending</button><button type="button" data-ap-filter="ALL" class="' + (ADMIN_UI.approvalFilter === 'ALL' ? 'on' : '') + '">All history</button></div>' +
    (list.length ? '<div style="display:flex;flex-direction:column;gap:12px">' + list.map(ap => {
      const oldD = JSON.parse(ap.oldJson || '{}'), newD = JSON.parse(ap.newJson || '{}');
      const changedLines = [];
      ['revLines','expLines'].forEach(k => {
        const oMap = oldD[k] || {}, nMap = newD[k] || {};
        uniq(Object.keys(oMap).concat(Object.keys(nMap))).forEach(ln => {
          const ov = Number(oMap[ln]) || 0, nv = Number(nMap[ln]) || 0;
          if (Math.abs(ov - nv) > 0.001) changedLines.push(ln + ': ' + money(ov) + ' → ' + money(nv));
        });
      });
      return '<section class="card card-pad">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><strong>' + esc(monthLabel(ap.monthKey)) + ' · ' + esc(ap.app) + '</strong><span class="badge ' + (ap.status === 'Pending' ? 'amber' : ap.status === 'Approved' ? 'green' : 'red') + '">' + esc(ap.status) + '</span><span style="font-size:11px;color:var(--muted)">Submitted by <b>' + esc(ap.submittedName || ap.submittedBy) + '</b> (' + esc(shortTime(ap.createdAt)) + ') · Reason: ' + esc(ap.reason) + '</span></div>' +
        '<div class="diff-box"><div><b>Previous</b><br>Rev: ' + money(oldD.revenue) + ' · Exp: ' + money(oldD.expenses) + ' · Profit: ' + money(oldD.profit) + '</div><div><b>Proposed</b><br>Rev: ' + money(newD.revenue) + ' · Exp: ' + money(newD.expenses) + ' · Profit: ' + money(newD.profit) + '</div></div>' +
        (changedLines.length ? '<div class="table-note" style="margin-top:6px"><b>Line changes:</b> ' + esc(changedLines.slice(0, 8).join(' | ')) + (changedLines.length > 8 ? ' (+' + (changedLines.length - 8) + ' more)' : '') + '</div>' : '') +
        (ap.status === 'Pending' && canApprove ? '<div class="toolbar" style="margin:10px 0 0"><input id="apCmt_' + esc(ap.id) + '" style="flex:1;height:30px;border:1px solid var(--border);border-radius:7px;padding:0 9px;font-size:11.5px" placeholder="Approval / rejection comment"><button class="btn sm primary" type="button" data-ap-act="approve" data-ap-id="' + esc(ap.id) + '">Approve & save</button><button class="btn sm danger" type="button" data-ap-act="reject" data-ap-id="' + esc(ap.id) + '">Reject</button></div>' : (ap.comment ? '<div class="table-note">Review note by ' + esc(ap.reviewedBy) + ': ' + esc(ap.comment) + '</div>' : '')) +
      '</section>';
    }).join('') + '</div>' : '<div class="card card-pad">' + emptyState('No pending changes', 'All submitted changes have been reviewed.', 'check') + '</div>');
}

/* --------------------------------------------------------------------------
   Admin 3: Users & Multiple Admins Management
   -------------------------------------------------------------------------- */
function pageAdminUsers() {
  const st = getAdminStateSync();
  const users = st.users || [];
  const roles = st.roles || [];
  const isSuper = AUTH.user.role === 'Super Admin' || hasPerm('manage_roles');
  const q = ADMIN_UI.userSearch.toLowerCase().trim();
  const filtered = users.filter(u =>
    (!q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)) &&
    (ADMIN_UI.userRoleFilter === 'ALL' || u.role === ADMIN_UI.userRoleFilter) &&
    (ADMIN_UI.userStatusFilter === 'ALL' || u.status === ADMIN_UI.userStatusFilter)
  );
  const roleOpts = roles.filter(r => isSuper || (r.name !== 'Super Admin' && r.name !== 'Admin')).map(r => r.name);

  function openUserForm(existing) {
    const sc = existing ? normalizeScopeList(existing.scope) : ['*'];
    const allAppsSelected = sc.length === 1 && sc[0] === '*';
    const allowedRoles = (existing && !isSuper && (existing.role === 'Super Admin' || existing.role === 'Admin')) ? [existing.role] : roleOpts;
    openAdminModal(existing ? 'Edit user · ' + existing.email : 'Invite new user',
      '<div class="form-grid">' +
        '<label class="field full"><span>Google email</span><input id="usrEmail" type="email" value="' + esc(existing ? existing.email : '') + '"' + (existing ? ' readonly' : '') + ' placeholder="manager@nithra.co"></label>' +
        '<label class="field"><span>Display name</span><input id="usrName" value="' + esc(existing ? existing.name : '') + '" placeholder="Full name"></label>' +
        '<label class="field"><span>Role</span><select id="usrRole">' + allowedRoles.map(r => '<option value="' + esc(r) + '"' + (existing && existing.role === r ? ' selected' : '') + '>' + esc(r) + '</option>').join('') + '</select></label>' +
        '<div class="field full"><span>App access scope</span>' +
          '<label class="fb-check" style="height:26px"><input type="checkbox" id="usrAllApps"' + (allAppsSelected ? ' checked' : '') + '> All apps (full company access)</label>' +
          '<div class="scope-checks" id="usrScopeBox"' + (allAppsSelected ? ' style="opacity:.45;pointer-events:none"' : '') + '>' +
            APPS.map(a => '<label><input type="checkbox" value="' + esc(a) + '"' + (!allAppsSelected && sc.includes(a) ? ' checked' : '') + '> ' + esc(a) + '</label>').join('') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="toolbar" style="margin:14px 0 0;justify-content:flex-end"><button class="btn primary" type="button" id="usrSaveBtn">' + (existing ? 'Save changes' : 'Send invite') + '</button></div>',
      () => {
        $('#usrAllApps').addEventListener('change', e => {
          $('#usrScopeBox').style.opacity = e.target.checked ? '.45' : '1';
          $('#usrScopeBox').style.pointerEvents = e.target.checked ? 'none' : 'auto';
        });
        $('#usrSaveBtn').addEventListener('click', async () => {
          const scope = $('#usrAllApps').checked ? ['*'] : $$('#usrScopeBox input:checked').map(x => x.value);
          try {
            await adminApi({
              action: existing ? 'updateUser' : 'inviteUser',
              email: $('#usrEmail').value.trim(),
              name: $('#usrName').value.trim(),
              role: $('#usrRole').value,
              scope
            });
            closeAdminModal(); invalidateAdminCache(); renderPage();
            toast(existing ? 'User updated' : 'User invited', $('#usrEmail').value.trim(), 'ok');
          } catch (err) { toast('User update blocked', err.message, 'bad'); }
        });
      });
  }

  afterRender.push(() => {
    $('#usrInviteBtn').addEventListener('click', () => openUserForm(null));
    $('#usrSearch').addEventListener('input', e => { ADMIN_UI.userSearch = e.target.value; softRender(); });
    $('#usrRoleFilt').addEventListener('change', e => { ADMIN_UI.userRoleFilter = e.target.value; renderPage(); });
    $('#usrStatusFilt').addEventListener('change', e => { ADMIN_UI.userStatusFilter = e.target.value; renderPage(); });
    $$('[data-usr-chk]').forEach(c => c.addEventListener('change', () => { ADMIN_UI.userSelected[c.getAttribute('data-usr-chk')] = c.checked; renderPage(); }));
    const bulkAct = async op => {
      const emails = Object.keys(ADMIN_UI.userSelected).filter(k => ADMIN_UI.userSelected[k]);
      if (!emails.length) { toast('Select users first', 'Tick one or more checkboxes.', 'warn'); return; }
      try {
        await adminApi({ action:'bulkUsers', op, emails });
        ADMIN_UI.userSelected = {}; invalidateAdminCache(); renderPage();
        toast('Bulk update complete', emails.length + ' user(s) updated.', 'ok');
      } catch (err) { toast('Failed', err.message, 'bad'); }
    };
    $('#usrBulkSusp').addEventListener('click', () => bulkAct('suspend'));
    $('#usrBulkAct').addEventListener('click', () => bulkAct('reactivate'));

    $$('[data-usr-edit]').forEach(b => b.addEventListener('click', () => {
      const em = b.getAttribute('data-usr-edit');
      const u = users.find(x => x.email === em); if (u) openUserForm(u);
    }));
    $$('[data-usr-toggle]').forEach(b => b.addEventListener('click', async () => {
      const em = b.getAttribute('data-usr-toggle');
      const stNext = b.getAttribute('data-next');
      if (stNext === 'Suspended' && !(await confirmModal('Suspend user?', 'Immediately block ' + em + ' from signing in or calling APIs?', 'Suspend'))) return;
      try { await adminApi({ action:'updateUser', email:em, status:stNext }); invalidateAdminCache(); renderPage(); toast('Status updated', em + ' → ' + stNext, 'ok'); }
      catch (err) { toast('Blocked', err.message, 'bad'); }
    }));
    $$('[data-usr-reset]').forEach(b => b.addEventListener('click', async () => {
      const em = b.getAttribute('data-usr-reset');
      try { await adminApi({ action:'resetSession', email:em }); invalidateAdminCache(); renderPage(); toast('Session reset', em + ' will be signed out on next check.', 'ok'); }
      catch (err) { toast('Blocked', err.message, 'bad'); }
    }));
    $$('[data-usr-remove]').forEach(b => b.addEventListener('click', async () => {
      const em = b.getAttribute('data-usr-remove');
      if (!(await confirmModal('Remove user permanently?', 'Remove ' + em + ' from the Users access list? Historical audit logs are preserved.', 'Remove user'))) return;
      try { await adminApi({ action:'removeUser', email:em }); invalidateAdminCache(); renderPage(); toast('User removed', em, 'ok'); }
      catch (err) { toast('Blocked', err.message, 'bad'); }
    }));
  });

  return lead('Users & team access', 'Invite Google accounts, assign roles and restrict app scope. At least one active Super Admin must always exist.', '<button class="btn primary" type="button" id="usrInviteBtn">+ Invite user</button>') +
    '<div class="card card-pad" style="margin-bottom:14px"><div class="table-tools" style="margin-bottom:0">' +
      '<label class="search-box">' + icon('search') + '<input id="usrSearch" type="search" placeholder="Search name or email…" value="' + esc(ADMIN_UI.userSearch) + '"></label>' +
      '<select id="usrRoleFilt" style="height:30px;border:1px solid var(--border);border-radius:8px;padding:0 8px;background:var(--surface)"><option value="ALL">All roles</option>' + roles.map(r => '<option value="' + esc(r.name) + '"' + (ADMIN_UI.userRoleFilter === r.name ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') + '</select>' +
      '<select id="usrStatusFilt" style="height:30px;border:1px solid var(--border);border-radius:8px;padding:0 8px;background:var(--surface)"><option value="ALL">All statuses</option>' + ['Active','Invited','Suspended'].map(s => '<option value="' + s + '"' + (ADMIN_UI.userStatusFilter === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<button class="btn sm" type="button" id="usrBulkSusp">Bulk suspend</button>' +
      '<button class="btn sm" type="button" id="usrBulkAct">Bulk reactivate</button>' +
    '</div></div>' +
    '<section class="card"><div class="card-body"><div class="table-scroll"><table class="data"><thead><tr><th style="width:28px"></th><th>User</th><th>Role</th><th>App scope</th><th>Status</th><th>Last login</th><th>Created by</th><th class="num">Actions</th></tr></thead><tbody>' +
    (filtered.length ? filtered.map(u => {
      const sc = normalizeScopeList(u.scope);
      const canModify = isSuper || (u.role !== 'Super Admin' && u.role !== 'Admin');
      return '<tr><td><input type="checkbox" data-usr-chk="' + esc(u.email) + '"' + (ADMIN_UI.userSelected[u.email] ? ' checked' : '') + (canModify ? '' : ' disabled') + '></td>' +
        '<td><strong>' + esc(u.name) + '</strong><div style="font-size:10px;color:var(--muted)">' + esc(u.email) + '</div></td>' +
        '<td><span class="badge blue">' + esc(u.role) + '</span></td>' +
        '<td style="max-width:190px;white-space:normal;font-size:10.5px">' + esc(sc[0] === '*' ? 'All apps' : sc.join(', ')) + '</td>' +
        '<td><span class="tag ' + (u.status === 'Active' ? 'profit' : u.status === 'Suspended' ? 'loss' : 'be') + '">' + esc(u.status) + '</span></td>' +
        '<td>' + esc(u.lastLogin ? shortTime(u.lastLogin) : 'Never') + '</td>' +
        '<td>' + esc(u.createdBy) + '</td>' +
        '<td class="num"><div style="display:inline-flex;gap:4px">' +
          '<button class="btn sm" type="button" data-usr-edit="' + esc(u.email) + '"' + (canModify ? '' : ' disabled title="Requires Super Admin"') + '>Edit</button>' +
          '<button class="btn sm" type="button" data-usr-toggle="' + esc(u.email) + '" data-next="' + (u.status === 'Suspended' ? 'Active' : 'Suspended') + '"' + (canModify ? '' : ' disabled title="Requires Super Admin"') + '>' + (u.status === 'Suspended' ? 'Reactivate' : 'Suspend') + '</button>' +
          '<button class="btn sm" type="button" data-usr-reset="' + esc(u.email) + '"' + (canModify ? '' : ' disabled') + '>Reset session</button>' +
          '<button class="btn sm danger" type="button" data-usr-remove="' + esc(u.email) + '"' + (canModify ? '' : ' disabled') + '>Remove</button>' +
        '</div></td></tr>';
    }).join('') : '<tr class="empty-row"><td colspan="8">No matching users.</td></tr>') +
    '</tbody></table></div></div></section>';
}

/* --------------------------------------------------------------------------
   Admin 4: Roles & Permission Matrix
   -------------------------------------------------------------------------- */
function pageAdminRoles() {
  const st = getAdminStateSync();
  const roles = st.roles || [];
  afterRender.push(() => {
    $('#roleCreateBtn').addEventListener('click', () => {
      openAdminModal('Create custom role',
        '<div class="field" style="margin-bottom:12px"><span>Role name</span><input id="newRoleName" placeholder="e.g. Finance Auditor"></div>' +
        '<div class="scope-checks">' + ALL_PERMS.map(p => '<label><input type="checkbox" data-new-rp="' + p.key + '"' + (p.key === 'view_dashboard' ? ' checked' : '') + '> ' + esc(p.label) + '</label>').join('') + '</div>' +
        '<div class="toolbar" style="margin:14px 0 0;justify-content:flex-end"><button class="btn primary" type="button" id="saveNewRoleBtn">Create role</button></div>',
        () => {
          $('#saveNewRoleBtn').addEventListener('click', async () => {
            const perms = {}; ALL_PERMS.forEach(p => { perms[p.key] = !!$('[data-new-rp="' + p.key + '"]').checked; });
            try {
              await adminApi({ action:'saveRole', name:$('#newRoleName').value.trim(), perms });
              closeAdminModal(); invalidateAdminCache(); renderPage();
              toast('Custom role saved', $('#newRoleName').value.trim(), 'ok');
            } catch (err) { toast('Failed', err.message, 'bad'); }
          });
        });
    });

    $$('[data-save-role]').forEach(btn => btn.addEventListener('click', async () => {
      const rName = btn.getAttribute('data-save-role');
      const perms = {};
      ALL_PERMS.forEach(p => {
        const cb = document.querySelector('[data-role-perm="' + rName + '|' + p.key + '"]');
        perms[p.key] = !!(cb && cb.checked);
      });
      try {
        await adminApi({ action:'saveRole', name:rName, perms });
        invalidateAdminCache();
        if (AUTH.user.role === rName) AUTH.user.perms = Object.assign({}, perms);
        renderPage();
        toast('Role matrix saved', rName + ' permissions updated.', 'ok');
      } catch (err) { toast('Blocked', err.message, 'bad'); }
    }));

    $$('[data-del-role]').forEach(btn => btn.addEventListener('click', async () => {
      const rName = btn.getAttribute('data-del-role');
      if (!(await confirmModal('Delete custom role?', 'Delete role "' + rName + '"?', 'Delete role'))) return;
      try { await adminApi({ action:'deleteRole', name:rName }); invalidateAdminCache(); renderPage(); toast('Role deleted', rName, 'ok'); }
      catch (err) { toast('Blocked', err.message, 'bad'); }
    }));
  });

  return lead('Roles & permissions matrix', 'Every permission check is enforced by the Apps Script backend on reads and writes. Super Admin core cannot be demoted or locked out.', '<button class="btn primary" type="button" id="roleCreateBtn">+ Create custom role</button>') +
    '<section class="card"><div class="card-body"><div class="table-scroll"><table class="data matrix-table"><thead><tr><th>Permission</th>' +
      roles.map(r => '<th>' + esc(r.name) + (r.builtIn ? '' : ' <span class="badge">Custom</span>') + '</th>').join('') +
    '</tr></thead><tbody>' +
      ALL_PERMS.map(p => '<tr><td><strong>' + esc(p.label) + '</strong><div style="font-size:9.5px;color:var(--muted)"><code>' + esc(p.key) + '</code></div></td>' +
        roles.map(r => {
          const locked = r.name === 'Super Admin';
          return '<td><input type="checkbox" data-role-perm="' + esc(r.name) + '|' + p.key + '"' + (r.perms[p.key] ? ' checked' : '') + (locked ? ' disabled title="Super Admin permissions are protected"' : '') + '></td>';
        }).join('') +
      '</tr>').join('') +
      '<tr class="total-row"><td>Actions</td>' + roles.map(r => '<td>' + (r.name === 'Super Admin' ? '<span class="badge blue">Protected</span>' : '<div style="display:inline-flex;gap:4px"><button class="btn sm primary" type="button" data-save-role="' + esc(r.name) + '">Save</button>' + (!r.builtIn ? '<button class="btn sm danger" type="button" data-del-role="' + esc(r.name) + '">Del</button>' : '') + '</div>') + '</td>').join('') + '</tr>' +
    '</tbody></table></div></div></section>';
}

/* --------------------------------------------------------------------------
   Admin 5: Append-only Audit Log
   -------------------------------------------------------------------------- */
function pageAdminAudit() {
  const st = getAdminStateSync();
  const logs = st.auditLog || [];
  const q = ADMIN_UI.auditSearch.toLowerCase().trim();
  const filtered = logs.filter(l =>
    (ADMIN_UI.auditFilter === 'ALL' || l.action === ADMIN_UI.auditFilter) &&
    (!q || [l.user, l.email, l.action, l.page, l.target, l.reason, l.oldVal, l.newVal].some(v => String(v || '').toLowerCase().includes(q)))
  );
  const actions = uniq(logs.map(l => l.action).filter(Boolean));
  afterRender.push(() => {
    $('#audSearch').addEventListener('input', e => { ADMIN_UI.auditSearch = e.target.value; softRender(); });
    $('#audAct').addEventListener('change', e => { ADMIN_UI.auditFilter = e.target.value; renderPage(); });
  });
  return lead('Audit log', 'Append-only security and data change history. Entries cannot be edited or deleted from the UI.', '<span class="badge blue">Append-only · ' + logs.length + ' events</span>') +
    '<section class="card"><div class="card-body">' +
      tableTools('auditTable', { search:false, file:exportName('audit log'), extra:'<label class="search-box">' + icon('search') + '<input id="audSearch" type="search" placeholder="Search user, target, reason…" value="' + esc(ADMIN_UI.auditSearch) + '"></label><select id="audAct" style="height:30px;border:1px solid var(--border);border-radius:8px;padding:0 8px;background:var(--surface)"><option value="ALL">All actions</option>' + actions.map(a => '<option value="' + esc(a) + '"' + (ADMIN_UI.auditFilter === a ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select>' }) +
      '<div class="table-scroll"><table class="data compact" id="auditTable"><thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Page / Target</th><th>Old value</th><th>New value</th><th>Reason</th><th>Status</th></tr></thead><tbody>' +
      (filtered.length ? filtered.slice(0, 200).map(l =>
        '<tr class="' + (l.status === 'DENIED' ? 'loss-row' : '') + '"><td>' + esc(new Date(l.ts).toLocaleString('en-IN')) + '</td><td><b>' + esc(l.user) + '</b><div style="font-size:9.5px;color:var(--muted)">' + esc(l.email) + ' · ' + esc(l.role) + '</div></td><td><code>' + esc(l.action) + '</code></td><td>' + esc(l.page) + (l.target ? ' · <b>' + esc(l.target) + '</b>' : '') + '</td><td style="max-width:160px;overflow:hidden;text-overflow:ellipsis">' + esc(l.oldVal || '—') + '</td><td style="max-width:160px;overflow:hidden;text-overflow:ellipsis">' + esc(l.newVal || '—') + '</td><td>' + esc(l.reason || '—') + '</td><td><span class="tag ' + (l.status === 'DENIED' ? 'loss' : l.status === 'PENDING' ? 'be' : 'profit') + '">' + esc(l.status) + '</span></td></tr>'
      ).join('') : '<tr class="empty-row"><td colspan="8">No audit events match.</td></tr>') +
      '</tbody></table></div></div></section>';
}

/* --------------------------------------------------------------------------
   Admin 6: System Settings, Backups & Direct-API Security Test
   -------------------------------------------------------------------------- */
function pageAdminSettings() {
  const st = getAdminStateSync();
  const cfg = Object.assign({}, AUTH.serverConfig, st.serverConfig || {});
  const canCfg = hasPerm('change_settings');
  const disCfg = canCfg ? '' : ' disabled title="Requires Change settings permission"';
  afterRender.push(() => {
    $('#admSetSave').addEventListener('click', async () => {
      try {
        await adminApi({
          action:'updateServerConfig',
          approvalsRequired: $('#admCfgApprovals').checked,
          inactivityMinutes: Number($('#admCfgIdle').value) || 30,
          googleClientId: $('#admCfgClientId').value.trim()
        });
        invalidateAdminCache();
        AUTH.serverConfig.approvalsRequired = $('#admCfgApprovals').checked;
        AUTH.serverConfig.inactivityMinutes = Number($('#admCfgIdle').value) || 30;
        AUTH.serverConfig.googleClientId = $('#admCfgClientId').value.trim();
        renderPage();
        toast('Admin settings saved', 'Applied across sessions & backend.', 'ok');
      } catch (err) { toast('Save blocked', err.message, 'bad'); }
    });
    $('#admBackupNow').addEventListener('click', async () => {
      try {
        const res = await adminApi({ action:'createBackup' });
        invalidateAdminCache(); renderPage();
        toast('Backup created', (res.backup && res.backup.name) || 'Saved snapshot.', 'ok');
      } catch (err) { toast('Backup failed', err.message, 'bad'); }
    });
    $('#admRunSecTest').addEventListener('click', async () => {
      const checks = [];
      const tryDirect = async (label, req) => {
        try { await adminApi(req); checks.push({ label, outcome:'ALLOWED (200 OK)', ok:true }); }
        catch (err) { checks.push({ label, outcome:'BLOCKED (' + (err.status || 403) + ': ' + err.message + ')', ok:false }); }
      };
      await tryDirect('Direct API: Soft-delete Tamil Job (Nov-26)', { action:'softDeleteEntry', monthKey:'2026-11', app:'Tamil Job', reason:'Security self-test' });
      await tryDirect('Direct API: Read Users list', { action:'users', method:'GET' });
      await tryDirect('Direct API: Edit locked month Apr-26', { action:'saveEntry', monthKey:'2026-04', app:'Tamil Matrimony', revLines:{}, expLines:{}, reason:'Security test' });
      ADMIN_UI.securityTestLog = checks;
      renderPage();
    });
  });

  return lead('Admin & security settings', 'Team-wide workflow switches, Google Sign-In Client ID, inactivity auto-logout, backups and direct-API security verification.', '') +
    '<div class="grid g-2">' +
      '<section class="card"><div class="card-head"><div><h3>Governance & auth configuration</h3></div></div><div class="card-body">' +
        '<div class="switch-row"><div><strong>Require Admin approval for Editor edits</strong><span>When ON, Editor saves enter Approvals queue instead of overwriting the sheet directly.</span></div><label class="switch"><input type="checkbox" id="admCfgApprovals"' + (cfg.approvalsRequired ? ' checked' : '') + disCfg + '><i></i></label></div>' +
        '<div class="form-grid" style="margin-top:10px">' +
          '<label class="field"><span>Inactivity auto-logout (minutes)</span><input type="number" id="admCfgIdle" min="5" max="480" value="' + (cfg.inactivityMinutes || 30) + '"' + disCfg + '></label>' +
          '<label class="field"><span>Google OAuth Client ID</span><input id="admCfgClientId" placeholder="123456-abc.apps.googleusercontent.com" value="' + esc(cfg.googleClientId || '') + '"' + disCfg + '></label>' +
        '</div>' +
        '<div class="toolbar" style="margin:12px 0 0"><button class="btn primary" type="button" id="admSetSave"' + disCfg + '>Save server settings</button><button class="btn" type="button" id="admBackupNow"' + disCfg + '>Create backup now</button></div>' +
      '</div></section>' +
      '<section class="card"><div class="card-head"><div><h3>Direct-API bypass security test</h3><p>Executes API requests directly as <b>' + esc(AUTH.user.role) + '</b> bypassing UI buttons.</p></div><button class="btn sm" type="button" id="admRunSecTest">Run security check</button></div><div class="card-body">' +
        (ADMIN_UI.securityTestLog ? '<div style="display:flex;flex-direction:column;gap:6px">' + ADMIN_UI.securityTestLog.map(c => '<div style="padding:7px 9px;border:1px solid var(--border);border-radius:8px;font-size:11px"><b>' + esc(c.label) + '</b><br><span class="' + (c.ok ? 'pos' : 'neg') + '">' + esc(c.outcome) + '</span></div>').join('') + '</div>' : '<div class="callout info">Click <b>Run security check</b> while signed in as Editor or Viewer to verify server-side rejections are logged to Audit Log.</div>') +
      '</div></section>' +
    '</div>';
}

RENDERERS['no-permission'] = pageNoPermission;
RENDERERS['admin-data'] = pageAdminData;
RENDERERS['admin-approvals'] = pageAdminApprovals;
RENDERERS['admin-users'] = pageAdminUsers;
RENDERERS['admin-roles'] = pageAdminRoles;
RENDERERS['admin-audit'] = pageAdminAudit;
RENDERERS['admin-settings'] = pageAdminSettings;

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
