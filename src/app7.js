/* ==========================================================================
   28. Authentication, RBAC Engine, Demo Simulator & Admin API Client
   ========================================================================== */
const ALL_PERMS = [
  { key:'view_dashboard', label:'View dashboard' },
  { key:'view_specific_only', label:'View specific apps only' },
  { key:'add_data', label:'Add data' },
  { key:'edit_data', label:'Edit data' },
  { key:'delete_data', label:'Delete data' },
  { key:'approve_changes', label:'Approve changes' },
  { key:'manage_mapping', label:'Manage mapping/overheads' },
  { key:'manage_users', label:'Manage users' },
  { key:'manage_roles', label:'Manage roles' },
  { key:'export_data', label:'Export data' },
  { key:'view_audit', label:'View audit log' },
  { key:'change_settings', label:'Change settings (Sheet link)' }
];

function defaultPermsForRole(role) {
  const p = {};
  ALL_PERMS.forEach(x => { p[x.key] = false; });
  p.view_dashboard = true;
  if (role === 'Super Admin') {
    ALL_PERMS.forEach(x => { if (x.key !== 'view_specific_only') p[x.key] = true; });
  } else if (role === 'Admin') {
    ['add_data','edit_data','delete_data','approve_changes','manage_mapping','manage_users','export_data','view_audit'].forEach(k => p[k] = true);
  } else if (role === 'Editor') {
    ['view_specific_only','add_data','edit_data','export_data'].forEach(k => p[k] = true);
  } else if (role === 'Viewer') {
    p.export_data = true;
  }
  return p;
}

function seedDemoStore() {
  return {
    users: [
      { email:'superadmin@nithra.co', name:'Karthik Raja', role:'Super Admin', scope:['*'], status:'Active', lastLogin:'2026-12-07T09:00:00Z', createdBy:'system', sessionVersion:1 },
      { email:'admin@nithra.co', name:'Priya Nair', role:'Admin', scope:['*'], status:'Active', lastLogin:'2026-12-07T08:45:00Z', createdBy:'superadmin@nithra.co', sessionVersion:1 },
      { email:'editor.matrimony@nithra.co', name:'Suresh Kumar', role:'Editor', scope:['Tamil Matrimony'], status:'Active', lastLogin:'2026-12-06T18:10:00Z', createdBy:'admin@nithra.co', sessionVersion:1 },
      { email:'viewer.jobs@nithra.co', name:'Divya M', role:'Viewer', scope:['Tamil Job','Telugu Job','NCS'], status:'Active', lastLogin:'2026-12-05T14:20:00Z', createdBy:'admin@nithra.co', sessionVersion:1 }
    ],
    roles: [
      { name:'Super Admin', builtIn:true, perms:defaultPermsForRole('Super Admin') },
      { name:'Admin', builtIn:true, perms:defaultPermsForRole('Admin') },
      { name:'Editor', builtIn:true, perms:defaultPermsForRole('Editor') },
      { name:'Viewer', builtIn:true, perms:defaultPermsForRole('Viewer') }
    ],
    locks: {
      '2026-04': { lockedBy:'admin@nithra.co', lockedAt:'2026-05-05T10:00:00Z', reason:'Apr-26 accounts closed' }
    },
    approvals: [],
    recycleBin: [],
    versions: {},
    appMeta: {},
    backups: [],
    dataEdits: {},
    addedMonths: {},
    addedApps: [],
    serverConfig: {
      mapping:{}, allocate:false, allocBasis:'revenue', mergeDiya:false,
      approvalsRequired:false, inactivityMinutes:30, googleClientId:''
    },
    auditLog: [
      { ts:'2026-12-07T08:00:00Z', user:'Karthik Raja', email:'superadmin@nithra.co', role:'Super Admin', action:'SYSTEM_INIT', page:'Auth', target:'RBAC', oldVal:'', newVal:'Seeded demo store', reason:'Initial setup', status:'OK' }
    ]
  };
}

function loadDemoStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS.demoRbac) || 'null');
    if (raw && Array.isArray(raw.users) && Array.isArray(raw.roles)) return raw;
  } catch (e) {}
  const seeded = seedDemoStore();
  saveDemoStore(seeded);
  return seeded;
}
function saveDemoStore(store) {
  try { localStorage.setItem(LS.demoRbac, JSON.stringify(store)); } catch (e) {}
}

const AUTH = {
  user: null,
  mode: 'demo',
  idToken: '',
  locks: {},
  serverConfig: { mapping:{}, allocate:false, allocBasis:'revenue', mergeDiya:false, approvalsRequired:false, inactivityMinutes:30, googleClientId:'' },
  adminCache: null,
  lastActivity: Date.now(),
  idleTimer: null
};
window.__AUTH__ = AUTH;

function getAuthIdToken() { return AUTH.idToken || ''; }
function getSessionVersion() { return (AUTH.user && AUTH.user.sessionVersion) || 1; }

function normalizeScopeList(rawScope) {
  if (Array.isArray(rawScope)) {
    const a = rawScope.map(x => String(x).trim()).filter(Boolean);
    return a.length ? a : ['*'];
  }
  const s = String(rawScope || '*').trim();
  if (!s || s === '*' || s.toLowerCase() === 'all') return ['*'];
  return s.split(',').map(x => x.trim()).filter(Boolean);
}

function buildEffectiveSnapshot(baseRaw) {
  const raw = JSON.parse(JSON.stringify(baseRaw || window.SNAPSHOT));
  if (AUTH.mode === 'demo') {
    const store = loadDemoStore();
    (store.addedApps || []).forEach(a => {
      if (raw.meta && Array.isArray(raw.meta.apps) && !raw.meta.apps.includes(a)) raw.meta.apps.push(a);
    });
    Object.keys(store.addedMonths || {}).forEach(k => {
      raw.months[k] = JSON.parse(JSON.stringify(store.addedMonths[k]));
      if (raw.meta && Array.isArray(raw.meta.months) && !raw.meta.months.some(m => m.key === k)) {
        raw.meta.months.push({ key:k, label:raw.months[k].label, sheet:raw.months[k].sheet, days:raw.months[k].days });
        if (Array.isArray(raw.meta.allMonths)) {
          const ex = raw.meta.allMonths.find(m => m.key === k);
          if (ex) ex.reported = true;
          else raw.meta.allMonths.push({ key:k, label:raw.months[k].label, days:raw.months[k].days, reported:true });
        }
      }
    });
    Object.keys(store.dataEdits || {}).forEach(recKey => {
      const p = recKey.split('|'); const mk = p[0], app = p[1];
      const ed = store.dataEdits[recKey];
      if (!raw.months[mk]) return;
      if (!raw.months[mk].apps) raw.months[mk].apps = {};
      raw.months[mk].apps[app] = Object.assign({}, ed, { profitPct: ed.revenue ? round2(ed.profit / ed.revenue * 100) : null, columnMissing:false });
      const mApps = Object.values(raw.months[mk].apps);
      raw.months[mk].totalRevenue = round2(sum(mApps.map(x => x.revenue || 0)));
      raw.months[mk].totalExpenses = round2(sum(mApps.map(x => x.expenses || 0)));
      raw.months[mk].netProfit = round2(raw.months[mk].totalRevenue - raw.months[mk].totalExpenses);
      raw.months[mk].profitPct = raw.months[mk].totalRevenue ? round2(raw.months[mk].netProfit / raw.months[mk].totalRevenue * 100) : null;
      raw.months[mk].totalHeadcount = sum(mApps.map(x => x.headcount || 0));
    });
  }
  return filterRawDataForUser(raw, AUTH.user);
}

function filterRawDataForUser(raw, user) {
  if (!user || !user.isScoped) return raw;
  const allowed = user.scope || [];
  const copy = JSON.parse(JSON.stringify(raw));
  copy.meta = copy.meta || {};
  copy.meta.scoped = true;
  copy.meta.apps = (copy.meta.apps || APPS).filter(a => allowed.includes(a));
  copy.meta.checks = null;
  let ytdRev = 0, ytdExp = 0;
  const latestFy = copy.meta.fy;
  Object.keys(copy.months || {}).forEach(k => {
    const m = copy.months[k];
    const nextApps = {};
    let sRev = 0, sExp = 0, sHc = 0;
    allowed.forEach(app => {
      if (m.apps && m.apps[app]) {
        nextApps[app] = m.apps[app];
        sRev += Number(m.apps[app].revenue) || 0;
        sExp += Number(m.apps[app].expenses) || 0;
        sHc += Number(m.apps[app].headcount) || 0;
      }
    });
    m.apps = nextApps;
    m.totalRevenue = round2(sRev);
    m.totalExpenses = round2(sExp);
    m.netProfit = round2(sRev - sExp);
    m.profitPct = m.totalRevenue ? round2(m.netProfit / m.totalRevenue * 100) : null;
    m.totalHeadcount = sHc;
    if (fyOf(k) === latestFy) { ytdRev += m.totalRevenue; ytdExp += m.totalExpenses; }
  });
  copy.ytd = { revenue:round2(ytdRev), expenses:round2(ytdExp), profit:round2(ytdRev - ytdExp), profitPct:ytdRev ? round2((ytdRev - ytdExp) / ytdRev * 100) : null };
  if (!allowed.includes('Nithra Ride')) copy.rideBaseline = [];
  copy.warnings = (copy.warnings || []).filter(w => allowed.some(a => String(w).includes(a)));
  return copy;
}

function demoAudit(store, userObj, action, page, target, oldVal, newVal, reason, status) {
  store.auditLog.unshift({
    ts: new Date().toISOString(),
    user: (userObj && userObj.name) || 'Anonymous',
    email: (userObj && userObj.email) || 'anonymous',
    role: (userObj && userObj.role) || 'None',
    action: action || '',
    page: page || '',
    target: target || '',
    oldVal: String(oldVal || '').slice(0, 800),
    newVal: String(newVal || '').slice(0, 800),
    reason: String(reason || ''),
    status: status || 'OK'
  });
  if (store.auditLog.length > 600) store.auditLog.length = 600;
}

function demoErr(status, message) {
  const err = new Error(message);
  err.status = status;
  err.noJsonp = true;
  return err;
}

function demoExecute(req) {
  const store = loadDemoStore();
  const action = String(req.action || '');
  const curEmail = AUTH.user ? AUTH.user.email : '';
  let u = store.users.find(x => x.email.toLowerCase() === curEmail.toLowerCase());
  if (action === 'demoLogin') {
    const targetEmail = String(req.email || '').trim().toLowerCase();
    const cand = store.users.find(x => x.email.toLowerCase() === targetEmail);
    if (!cand) {
      demoAudit(store, { name:targetEmail, email:targetEmail, role:'Unknown' }, 'FAILED_ACCESS', 'Auth', targetEmail, '', 'Email not on Users list', 'DENIED');
      saveDemoStore(store);
      throw demoErr(403, 'Access denied. Contact an admin.');
    }
    if (cand.status === 'Suspended') {
      demoAudit(store, cand, 'FAILED_ACCESS', 'Auth', targetEmail, '', 'Account suspended', 'DENIED');
      saveDemoStore(store);
      throw demoErr(403, 'Access denied. Your account is suspended — contact an admin.');
    }
    cand.status = 'Active';
    cand.lastLogin = new Date().toISOString();
    const r = store.roles.find(x => x.name === cand.role) || { perms: defaultPermsForRole(cand.role) };
    const scope = normalizeScopeList(cand.scope);
    const isScoped = !(scope.length === 1 && scope[0] === '*');
    demoAudit(store, cand, 'LOGIN', 'Auth', 'Demo mode', '', cand.role + ' (' + scope.join(',') + ')', 'Signed in (Demo)', 'OK');
    saveDemoStore(store);
    return {
      ok: true,
      user: { email:cand.email, name:cand.name, role:cand.role, perms:Object.assign({}, r.perms), scope, isScoped, sessionVersion:cand.sessionVersion || 1 },
      locks: store.locks,
      serverConfig: store.serverConfig
    };
  }
  if (!u || !AUTH.user) {
    demoAudit(store, { name:'Anonymous', email:'anonymous', role:'None' }, 'FAILED_ACCESS', action, '', '', 'Not signed in', 'DENIED');
    saveDemoStore(store);
    throw demoErr(401, 'Unauthorized: please sign in.');
  }
  if ((u.sessionVersion || 1) > (AUTH.user.sessionVersion || 1)) {
    demoAudit(store, u, 'FAILED_ACCESS', action, u.email, '', 'Session invalidated', 'DENIED');
    saveDemoStore(store);
    throw demoErr(401, 'Session reset by an admin. Please log in again.');
  }
  const roleDef = store.roles.find(r => r.name === u.role) || { perms: defaultPermsForRole(u.role) };
  const perms = roleDef.perms;
  const scope = normalizeScopeList(u.scope);
  const isScoped = !(scope.length === 1 && scope[0] === '*');
  const need = (perm, target) => {
    if (!perms[perm]) {
      demoAudit(store, u, 'UNAUTHORIZED', String(target || perm), '', '', 'Missing permission: ' + perm, 'DENIED');
      saveDemoStore(store);
      throw demoErr(403, 'Forbidden: requires "' + perm + '" permission.');
    }
  };
  const needAny = (list, target) => {
    if (!list.some(p => perms[p])) {
      demoAudit(store, u, 'UNAUTHORIZED', String(target || list.join('/')), '', '', 'Missing permission', 'DENIED');
      saveDemoStore(store);
      throw demoErr(403, 'Forbidden: insufficient permissions.');
    }
  };
  const checkScope = (app, target) => {
    if (isScoped && !scope.includes(app)) {
      demoAudit(store, u, 'UNAUTHORIZED_SCOPE', String(target || app), app, '', 'App outside assigned scope', 'DENIED');
      saveDemoStore(store);
      throw demoErr(403, 'Forbidden: "' + app + '" is outside your assigned app scope.');
    }
  };

  if (action === 'adminState') {
    const out = {
      ok: true,
      locks: store.locks,
      versions: store.versions,
      appMeta: store.appMeta,
      serverConfig: store.serverConfig,
      backups: store.backups
    };
    if (perms.manage_users) out.users = store.users;
    if (perms.manage_roles || perms.manage_users) out.roles = store.roles;
    if (perms.approve_changes || perms.add_data || perms.edit_data) {
      out.approvals = perms.approve_changes ? store.approvals : store.approvals.filter(a => a.submittedBy === u.email);
    }
    if (perms.delete_data || perms.edit_data) out.recycleBin = store.recycleBin;
    if (perms.view_audit) out.auditLog = store.auditLog;
    return out;
  }
  if (action === 'users') { need('manage_users', 'Users'); return { ok:true, users:store.users, roles:store.roles }; }
  if (action === 'roles') { need('manage_roles', 'Roles'); return { ok:true, roles:store.roles }; }
  if (action === 'audit') { need('view_audit', 'AuditLog'); return { ok:true, auditLog:store.auditLog }; }
  if (action === 'exportCheck') {
    need('export_data', 'Export');
    demoAudit(store, u, 'EXPORT', 'Export', String(req.target || 'table'), '', 'CSV/JSON export', 'Export', 'OK');
    saveDemoStore(store);
    return { ok:true };
  }
  if (action === 'saveEntry') {
    const mk = String(req.monthKey || ''), app = String(req.app || ''), reason = String(req.reason || '').trim();
    need(req.isNew ? 'add_data' : 'edit_data', 'Monthly Data Entry');
    checkScope(app, 'Monthly Data Entry');
    const monthsList = Object.keys(DS.data.months || {}).sort();
    const latest = monthsList[monthsList.length - 1] || '';
    const isLocked = !!store.locks[mk];
    const isPast = latest && mk < latest;
    if (isLocked && !perms.approve_changes && !perms.delete_data && !perms.manage_users) {
      demoAudit(store, u, 'BLOCKED_LOCKED_MONTH', 'Monthly Data Entry', mk + '/' + app, '', 'Attempted edit on locked month', 'DENIED');
      saveDemoStore(store);
      throw demoErr(403, 'Month ' + monthLabel(mk) + ' is locked. Only an Admin or Super Admin can edit or unlock it.');
    }
    if ((isLocked || isPast) && !reason) throw demoErr(400, 'Reason for change is required when editing a locked or past month.');

    const cleanMap = (obj, allowNeg, kind) => {
      const out = {};
      Object.keys(obj || {}).forEach(k => {
        const val = obj[k];
        if (val === '' || val == null) return;
        const n = Number(val);
        if (!isFinite(n)) throw demoErr(400, 'Invalid non-numeric value for "' + k + '".');
        if (kind === 'rev' && n < 0 && !allowNeg) throw demoErr(400, 'Negative revenue "' + k + '" requires Refund/Return flag.');
        if (kind === 'exp' && n < 0 && k !== 'Shared Overhead Allocation') throw demoErr(400, 'Expense "' + k + '" cannot be negative.');
        if (n !== 0) out[k] = round2(n);
      });
      return out;
    };
    const revLines = cleanMap(req.revLines, !!req.allowNegativeRevenue, 'rev');
    const expLines = cleanMap(req.expLines, false, 'exp');
    const headcount = Math.max(0, Math.round(Number(req.headcount) || 0));
    const revenue = round2(sum(Object.values(revLines)));
    const expenses = round2(sum(Object.values(expLines)));
    if (req.expectedRevTotal != null && Math.abs(revenue - Number(req.expectedRevTotal)) > 1) throw demoErr(400, 'Revenue line items do not match total.');
    if (req.expectedExpTotal != null && Math.abs(expenses - Number(req.expectedExpTotal)) > 1) throw demoErr(400, 'Expense line items do not match total.');

    const recKey = mk + '|' + app;
    const curVer = store.versions[recKey] || { version:1, updatedBy:'' };
    if (req.expectedVersion != null && Number(req.expectedVersion) !== curVer.version) {
      throw demoErr(409, 'This record was changed by ' + (curVer.updatedBy || 'another user') + ', reload to continue.');
    }
    const curM = DS.data.months[mk] && DS.data.months[mk].apps[app];
    const oldSnap = curM ? { revenue:curM.revenue, expenses:curM.expenses, profit:curM.profit, headcount:curM.headcount, revLines:curM.revLines, expLines:curM.expLines } : { revenue:0, expenses:0, profit:0, headcount:0, revLines:{}, expLines:{} };
    const newSnap = { revenue, expenses, profit:round2(revenue - expenses), headcount, revLines, expLines };

    if (store.serverConfig.approvalsRequired && !perms.approve_changes) {
      const id = 'APR-' + Date.now();
      store.approvals.unshift({
        id, createdAt:new Date().toISOString(), submittedBy:u.email, submittedName:u.name,
        monthKey:mk, app, action:'saveEntry', status:'Pending',
        oldJson:JSON.stringify(oldSnap), newJson:JSON.stringify(newSnap), reason:reason || 'Editor edit',
        reviewedBy:'', reviewedAt:'', comment:''
      });
      demoAudit(store, u, 'SUBMIT_APPROVAL', 'Monthly Data Entry', recKey, JSON.stringify({ revenue:oldSnap.revenue, expenses:oldSnap.expenses }), JSON.stringify({ revenue, expenses }), reason || 'Pending approval', 'PENDING');
      saveDemoStore(store);
      return { ok:true, pending:true, approvalId:id, message:'Submitted to Approvals queue.' };
    }

    store.dataEdits[recKey] = newSnap;
    const nextV = curVer.version + 1;
    store.versions[recKey] = { version:nextV, updatedBy:u.name, updatedAt:new Date().toISOString() };
    demoAudit(store, u, req.isNew ? 'ADD' : 'EDIT', 'Monthly Data Entry', recKey, JSON.stringify({ revenue:oldSnap.revenue, expenses:oldSnap.expenses }), JSON.stringify({ revenue, expenses }), reason || 'Updated entry', 'OK');
    saveDemoStore(store);
    return { ok:true, recordVersion:nextV, updatedBy:u.name };
  }
  if (action === 'createMonth') {
    need('add_data', 'Create Month');
    const tabName = String(req.tabName || '').trim();
    const info = xlMonthInfo(tabName);
    if (!info) throw demoErr(400, 'Tab name must match Mon-YY (e.g. Dec-26).');
    if (DS.data.months[info.key] || store.addedMonths[info.key]) throw demoErr(409, 'Month ' + info.label + ' already exists.');
    const src = req.copyFromKey && DS.data.months[req.copyFromKey] ? DS.data.months[req.copyFromKey] : null;
    const apps = {};
    (DS.data.meta.apps || APPS).forEach(a => {
      const sa = src && src.apps[a];
      apps[a] = sa ? { revenue:sa.revenue, expenses:sa.expenses, profit:sa.profit, profitPct:sa.profitPct, headcount:sa.headcount, revLines:Object.assign({}, sa.revLines), expLines:Object.assign({}, sa.expLines), columnMissing:!!sa.columnMissing } : { revenue:0, expenses:0, profit:0, profitPct:null, headcount:0, revLines:{}, expLines:{}, columnMissing:false };
    });
    const rev = round2(sum(Object.values(apps).map(x => x.revenue || 0)));
    const exp = round2(sum(Object.values(apps).map(x => x.expenses || 0)));
    store.addedMonths[info.key] = { label:info.label, sheet:info.label, days:info.days, totalRevenue:rev, totalExpenses:exp, netProfit:round2(rev - exp), profitPct:rev ? round2((rev - exp) / rev * 100) : null, totalHeadcount:sum(Object.values(apps).map(x => x.headcount || 0)), apps };
    demoAudit(store, u, 'CREATE_MONTH', 'Monthly Data Entry', info.key, '', info.label + (src ? ' (copied from ' + src.label + ')' : ''), req.reason || 'Added month', 'OK');
    saveDemoStore(store);
    return { ok:true, monthKey:info.key, label:info.label, updatedBy:u.name };
  }
  if (action === 'softDeleteEntry') {
    need('delete_data', 'Monthly Data Entry');
    const mk = String(req.monthKey || ''), app = String(req.app || '');
    checkScope(app, 'Recycle Bin');
    if (store.locks[mk] && !perms.manage_users && !perms.approve_changes) throw demoErr(403, 'Month is locked.');
    const curM = DS.data.months[mk] && DS.data.months[mk].apps[app];
    const snap = curM ? { revenue:curM.revenue, expenses:curM.expenses, profit:curM.profit, headcount:curM.headcount, revLines:curM.revLines, expLines:curM.expLines } : { revenue:0, expenses:0, profit:0, headcount:0, revLines:{}, expLines:{} };
    const now = Date.now();
    const id = 'RB-' + now;
    store.recycleBin.unshift({
      id, deletedAt:new Date(now).toISOString(), expiresAt:new Date(now + 30 * 86400000).toISOString(),
      deletedBy:u.email, deletedName:u.name, monthKey:mk, app, dataJson:JSON.stringify(snap),
      reason:String(req.reason || 'Soft deleted'), restoredAt:'', restoredBy:''
    });
    store.dataEdits[mk + '|' + app] = { revenue:0, expenses:0, profit:0, headcount:0, revLines:{}, expLines:{} };
    const curVer = store.versions[mk + '|' + app] || { version:1 };
    store.versions[mk + '|' + app] = { version:curVer.version + 1, updatedBy:u.name, updatedAt:new Date().toISOString() };
    demoAudit(store, u, 'DELETE', 'Monthly Data Entry', mk + '|' + app, JSON.stringify({ revenue:snap.revenue, expenses:snap.expenses }), 'Recycle Bin ' + id, req.reason || 'Soft deleted', 'OK');
    saveDemoStore(store);
    return { ok:true, recycleId:id, updatedBy:u.name };
  }
  if (action === 'restoreEntry') {
    needAny(['delete_data','edit_data'], 'Recycle Bin');
    const item = store.recycleBin.find(x => x.id === req.id);
    if (!item) throw demoErr(404, 'Recycle Bin item not found.');
    if (item.restoredAt) throw demoErr(400, 'Item already restored.');
    if (new Date(item.expiresAt).getTime() < Date.now()) throw demoErr(400, '30-day restore window expired.');
    checkScope(item.app, 'Recycle Bin');
    const snap = JSON.parse(item.dataJson || '{}');
    store.dataEdits[item.monthKey + '|' + item.app] = snap;
    item.restoredAt = new Date().toISOString();
    item.restoredBy = u.email;
    const curVer = store.versions[item.monthKey + '|' + item.app] || { version:1 };
    store.versions[item.monthKey + '|' + item.app] = { version:curVer.version + 1, updatedBy:u.name, updatedAt:new Date().toISOString() };
    demoAudit(store, u, 'RESTORE', 'Recycle Bin', item.monthKey + '|' + item.app, item.id, JSON.stringify({ revenue:snap.revenue, expenses:snap.expenses }), req.reason || 'Restored', 'OK');
    saveDemoStore(store);
    return { ok:true, updatedBy:u.name };
  }
  if (action === 'bulkImport') {
    need('add_data', 'Bulk Import');
    const entries = Array.isArray(req.entries) ? req.entries : [];
    if (!entries.length) throw demoErr(400, 'No valid entries supplied.');
    entries.forEach(en => {
      checkScope(en.app, 'Bulk Import');
      if (store.locks[en.monthKey] && !perms.approve_changes && !perms.manage_users) throw demoErr(403, 'Month ' + en.monthKey + ' is locked.');
      const rev = round2(sum(Object.values(en.revLines || {})));
      const exp = round2(sum(Object.values(en.expLines || {})));
      store.dataEdits[en.monthKey + '|' + en.app] = { revenue:rev, expenses:exp, profit:round2(rev - exp), headcount:en.headcount || 0, revLines:en.revLines || {}, expLines:en.expLines || {} };
      const cv = store.versions[en.monthKey + '|' + en.app] || { version:1 };
      store.versions[en.monthKey + '|' + en.app] = { version:cv.version + 1, updatedBy:u.name, updatedAt:new Date().toISOString() };
    });
    demoAudit(store, u, 'BULK_IMPORT', 'Bulk Import', entries.length + ' rows', '', entries.map(e => e.monthKey + '/' + e.app).slice(0, 10).join(', '), req.reason || 'Bulk upload', 'OK');
    saveDemoStore(store);
    return { ok:true, count:entries.length, updatedBy:u.name };
  }
  if (action === 'addLine' || action === 'renameLine') {
    need('edit_data', 'Line Management');
    const kind = req.kind === 'rev' ? 'revLines' : 'expLines';
    if (action === 'addLine') {
      const ln = String(req.lineName || '').trim();
      if (!ln) throw demoErr(400, 'Line name is required.');
      const targetList = req.kind === 'rev' ? REV_LINES : EXP_LINES;
      if (!targetList.includes(ln)) targetList.push(ln);
      demoAudit(store, u, 'ADD_LINE', 'Monthly Data Entry', req.monthKey || 'All', '', ln, req.reason || 'Added line', 'OK');
    } else {
      const oldN = String(req.oldName || '').trim(), newN = String(req.newName || '').trim();
      if (!oldN || !newN) throw demoErr(400, 'Old and new line names required.');
      const targetList = req.kind === 'rev' ? REV_LINES : EXP_LINES;
      const idx = targetList.indexOf(oldN);
      if (idx >= 0) targetList[idx] = newN; else targetList.push(newN);
      Object.keys(DS.data.months).forEach(mk => {
        if (req.monthKey && mk !== req.monthKey) return;
        Object.keys(DS.data.months[mk].apps).forEach(app => {
          const curA = DS.data.months[mk].apps[app];
          if (curA && curA[kind] && curA[kind][oldN] != null) {
            const copy = { revenue:curA.revenue, expenses:curA.expenses, profit:curA.profit, headcount:curA.headcount, revLines:Object.assign({}, curA.revLines), expLines:Object.assign({}, curA.expLines) };
            copy[kind][newN] = (copy[kind][newN] || 0) + copy[kind][oldN];
            delete copy[kind][oldN];
            store.dataEdits[mk + '|' + app] = copy;
          }
        });
      });
      demoAudit(store, u, 'RENAME_LINE', 'Monthly Data Entry', req.monthKey || 'All', oldN, newN, req.reason || 'Renamed line', 'OK');
    }
    saveDemoStore(store);
    return { ok:true, updatedBy:u.name };
  }
  if (action === 'addApp' || action === 'retireApp') {
    needAny(['manage_roles','manage_users','edit_data'], 'App Management');
    const appName = String(req.appName || '').trim();
    if (!appName) throw demoErr(400, 'App name is required.');
    if (action === 'addApp') {
      if (!APPS.includes(appName)) APPS.push(appName);
      if (!store.addedApps.includes(appName)) store.addedApps.push(appName);
      store.appMeta[appName] = { name:appName, retired:false, updatedAt:new Date().toISOString() };
      demoAudit(store, u, 'ADD_APP', 'Monthly Data Entry', appName, '', 'Active', req.reason || 'Added app', 'OK');
    } else {
      store.appMeta[appName] = { name:appName, retired:!!req.retired, updatedAt:new Date().toISOString() };
      demoAudit(store, u, req.retired ? 'RETIRE_APP' : 'REACTIVATE_APP', 'Monthly Data Entry', appName, '', req.retired ? 'Retired (history kept)' : 'Active', req.reason || 'App status changed', 'OK');
    }
    saveDemoStore(store);
    return { ok:true, appMeta:store.appMeta, updatedBy:u.name };
  }
  if (action === 'approveChange' || action === 'rejectChange') {
    need('approve_changes', 'Approvals');
    const ap = store.approvals.find(a => a.id === req.id);
    if (!ap) throw demoErr(404, 'Approval item not found.');
    if (ap.status !== 'Pending') throw demoErr(400, 'Already ' + ap.status);
    if (action === 'approveChange') {
      const snap = JSON.parse(ap.newJson || '{}');
      const recKey = ap.monthKey + '|' + ap.app;
      store.dataEdits[recKey] = snap;
      const cv = store.versions[recKey] || { version:1 };
      store.versions[recKey] = { version:cv.version + 1, updatedBy:u.name, updatedAt:new Date().toISOString() };
      ap.status = 'Approved'; ap.reviewedBy = u.email; ap.reviewedAt = new Date().toISOString(); ap.comment = req.comment || '';
      demoAudit(store, u, 'APPROVE', 'Approvals', recKey, ap.oldJson, ap.newJson, req.comment || 'Approved edit by ' + ap.submittedBy, 'OK');
    } else {
      ap.status = 'Rejected'; ap.reviewedBy = u.email; ap.reviewedAt = new Date().toISOString(); ap.comment = req.comment || 'Rejected';
      demoAudit(store, u, 'REJECT', 'Approvals', ap.monthKey + '|' + ap.app, ap.submittedBy, ap.comment, ap.comment, 'OK');
    }
    saveDemoStore(store);
    return { ok:true, approvals:store.approvals, updatedBy:u.name };
  }
  if (action === 'toggleLock') {
    needAny(['approve_changes','delete_data','manage_users','manage_roles'], 'Month Locks');
    const mk = String(req.monthKey || '');
    if (!mk) throw demoErr(400, 'Month key required.');
    if (req.locked) store.locks[mk] = { lockedBy:u.email, lockedAt:new Date().toISOString(), reason:String(req.reason || 'Month closed') };
    else delete store.locks[mk];
    demoAudit(store, u, req.locked ? 'LOCK_MONTH' : 'UNLOCK_MONTH', 'Month Locks', mk, '', req.locked ? 'Locked' : 'Unlocked', req.reason || '', 'OK');
    saveDemoStore(store);
    return { ok:true, locks:store.locks, updatedBy:u.name };
  }
  if (action === 'saveMappingConfig') {
    need('manage_mapping', 'Overheads & Mapping');
    Object.assign(store.serverConfig, {
      mapping: req.mapping != null ? req.mapping : store.serverConfig.mapping,
      allocate: req.allocate != null ? !!req.allocate : store.serverConfig.allocate,
      allocBasis: req.allocBasis || store.serverConfig.allocBasis,
      mergeDiya: req.mergeDiya != null ? !!req.mergeDiya : store.serverConfig.mergeDiya
    });
    demoAudit(store, u, 'SAVE_MAPPING', 'Overheads & Mapping', 'Defaults', '', JSON.stringify({ allocate:store.serverConfig.allocate, basis:store.serverConfig.allocBasis, mergeDiya:store.serverConfig.mergeDiya }), req.reason || 'Saved shared mapping defaults', 'OK');
    saveDemoStore(store);
    return { ok:true, serverConfig:store.serverConfig, updatedBy:u.name };
  }
  if (action === 'updateServerConfig') {
    need('change_settings', 'Admin Settings');
    if (req.approvalsRequired != null) store.serverConfig.approvalsRequired = !!req.approvalsRequired;
    if (req.inactivityMinutes != null) store.serverConfig.inactivityMinutes = clamp(Number(req.inactivityMinutes) || 30, 5, 480);
    if (req.googleClientId != null) store.serverConfig.googleClientId = String(req.googleClientId).trim();
    demoAudit(store, u, 'UPDATE_SETTINGS', 'Admin Settings', 'ServerConfig', '', JSON.stringify({ approvalsRequired:store.serverConfig.approvalsRequired, inactivityMinutes:store.serverConfig.inactivityMinutes }), req.reason || 'Updated admin settings', 'OK');
    saveDemoStore(store);
    return { ok:true, serverConfig:store.serverConfig, updatedBy:u.name };
  }
  if (action === 'inviteUser' || action === 'updateUser' || action === 'removeUser' || action === 'resetSession' || action === 'bulkUsers') {
    need('manage_users', 'Users');
    const isSuper = u.role === 'Super Admin' || !!perms.manage_roles;
    const activeSuper = store.users.filter(x => x.role === 'Super Admin' && x.status === 'Active');
    if (action === 'inviteUser') {
      const email = String(req.email || '').trim().toLowerCase();
      const name = String(req.name || '').trim() || email.split('@')[0];
      const role = String(req.role || 'Viewer');
      const sc = normalizeScopeList(req.scope);
      if (!email || !email.includes('@')) throw demoErr(400, 'Valid email required.');
      if ((role === 'Super Admin' || role === 'Admin') && !isSuper) throw demoErr(403, 'Only a Super Admin can invite an Admin or Super Admin.');
      if (store.users.some(x => x.email.toLowerCase() === email)) throw demoErr(409, 'Email already exists on the Users list.');
      store.users.push({ email, name, role, scope:sc, status:'Invited', lastLogin:'', createdBy:u.email, sessionVersion:1 });
      demoAudit(store, u, 'INVITE_USER', 'Users', email, '', role + ' [' + sc.join(',') + ']', req.reason || 'Invited user', 'OK');
      saveDemoStore(store);
      return { ok:true, users:store.users };
    }
    if (action === 'bulkUsers') {
      let n = 0;
      (req.emails || []).forEach(em => {
        const tgt = store.users.find(x => x.email.toLowerCase() === String(em).toLowerCase());
        if (!tgt) return;
        if ((tgt.role === 'Super Admin' || tgt.role === 'Admin') && !isSuper) return;
        if (tgt.role === 'Super Admin' && req.op === 'suspend' && activeSuper.length <= 1) return;
        tgt.status = req.op === 'suspend' ? 'Suspended' : 'Active'; n++;
      });
      demoAudit(store, u, 'BULK_USERS', 'Users', req.op, '', n + ' updated', req.reason || 'Bulk action', 'OK');
      saveDemoStore(store);
      return { ok:true, users:store.users };
    }
    const tgt = store.users.find(x => x.email.toLowerCase() === String(req.email || '').toLowerCase());
    if (!tgt) throw demoErr(404, 'User not found.');
    if ((tgt.role === 'Super Admin' || tgt.role === 'Admin') && !isSuper && tgt.email !== u.email) throw demoErr(403, 'Admins cannot modify other Admins or Super Admins.');
    if (action === 'removeUser') {
      if (tgt.role === 'Super Admin') {
        if (activeSuper.length <= 1) throw demoErr(400, 'Cannot remove the last active Super Admin.');
        if (tgt.email !== u.email) throw demoErr(403, 'A Super Admin cannot be removed by someone else.');
      }
      store.users = store.users.filter(x => x.email !== tgt.email);
      demoAudit(store, u, 'REMOVE_USER', 'Users', tgt.email, tgt.role, 'Removed', req.reason || 'Removed user', 'OK');
      saveDemoStore(store);
      return { ok:true, users:store.users };
    }
    if (action === 'resetSession') {
      tgt.sessionVersion = (tgt.sessionVersion || 1) + 1;
      demoAudit(store, u, 'RESET_SESSION', 'Users', tgt.email, '', 'sv=' + tgt.sessionVersion, 'Reset session', 'OK');
      saveDemoStore(store);
      return { ok:true, users:store.users };
    }
    const nextRole = req.role || tgt.role;
    const nextStatus = req.status || tgt.status;
    const nextScope = req.scope != null ? normalizeScopeList(req.scope) : tgt.scope;
    if ((nextRole === 'Super Admin' || nextRole === 'Admin') && !isSuper) throw demoErr(403, 'Only a Super Admin can assign Admin or Super Admin role.');
    if (tgt.role === 'Super Admin' && (nextRole !== 'Super Admin' || nextStatus === 'Suspended')) {
      if (activeSuper.length <= 1) throw demoErr(400, 'At least one Super Admin must always exist.');
      if (tgt.email !== u.email) throw demoErr(403, 'A Super Admin cannot be demoted or suspended by someone else.');
    }
    const oldDesc = tgt.role + ' / ' + tgt.status;
    tgt.name = req.name != null ? String(req.name) : tgt.name;
    tgt.role = nextRole; tgt.scope = nextScope; tgt.status = nextStatus;
    demoAudit(store, u, 'UPDATE_USER', 'Users', tgt.email, oldDesc, tgt.role + ' / ' + tgt.status, req.reason || 'Updated user', 'OK');
    saveDemoStore(store);
    return { ok:true, users:store.users };
  }
  if (action === 'saveRole' || action === 'deleteRole') {
    need('manage_roles', 'Roles');
    const name = String(req.name || '').trim();
    if (!name) throw demoErr(400, 'Role name required.');
    if (action === 'deleteRole') {
      if (['Super Admin','Admin','Editor','Viewer'].includes(name)) throw demoErr(400, 'Built-in roles cannot be deleted.');
      if (store.users.some(x => x.role === name)) throw demoErr(400, 'Reassign users before deleting this role.');
      store.roles = store.roles.filter(r => r.name !== name);
      demoAudit(store, u, 'DELETE_ROLE', 'Roles', name, '', 'Deleted', req.reason || '', 'OK');
      saveDemoStore(store);
      return { ok:true, roles:store.roles };
    }
    if (name === 'Super Admin') throw demoErr(400, 'Super Admin permissions are protected.');
    const existing = store.roles.find(r => r.name === name);
    const nextPerms = {}; ALL_PERMS.forEach(p => nextPerms[p.key] = !!(req.perms && req.perms[p.key]));
    if (existing) existing.perms = nextPerms; else store.roles.push({ name, builtIn:false, perms:nextPerms });
    demoAudit(store, u, 'SAVE_ROLE', 'Roles', name, '', JSON.stringify(nextPerms), req.reason || 'Updated permissions matrix', 'OK');
    saveDemoStore(store);
    return { ok:true, roles:store.roles };
  }
  if (action === 'createBackup') {
    needAny(['change_settings','manage_roles'], 'Backup');
    const b = { id:'BK-' + Date.now(), name:'Nithra P&L Backup ' + new Date().toISOString().slice(0, 16).replace('T',' '), createdAt:new Date().toISOString(), by:u.email };
    store.backups.unshift(b);
    demoAudit(store, u, 'BACKUP', 'Backup', b.name, '', 'Snapshot stored', 'Manual backup', 'OK');
    saveDemoStore(store);
    return { ok:true, backup:b };
  }
  if (action === 'logout') {
    demoAudit(store, u, 'LOGOUT', 'Auth', u.email, '', '', 'Manual logout', 'OK');
    saveDemoStore(store);
    return { ok:true };
  }
  throw demoErr(400, 'Unknown action: ' + action);
}

async function adminApi(req) {
  req = Object.assign({}, req || {});
  if (AUTH.mode === 'demo' || apiMode() === 'none') {
    return demoExecute(req);
  }
  const mode = apiMode();
  req.idToken = AUTH.idToken || '';
  req.sv = getSessionVersion();
  req.token = connection.token || '';
  if (mode === 'gas') {
    return unwrapResponse(await gasCall('apiRequest', [req], 30000));
  }
  const url = endpointUrl();
  if (!url) throw demoErr(400, 'No Apps Script web app URL is configured.');
  if (req.method === 'GET' || !req.method && ['me','adminState','audit','users','roles','approvals','exportCheck'].includes(req.action)) {
    const query = qs({ action:req.action, idToken:req.idToken, token:req.token, sv:req.sv, target:req.target || '' });
    return unwrapResponse(await fetchJson(url + '?' + query, 25000));
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 25000) : null;
  try {
    const res = await fetch(url, {
      method:'POST', cache:'no-store', redirect:'follow', credentials:'omit',
      headers:{ 'Content-Type':'text/plain;charset=utf-8' },
      body: JSON.stringify(req),
      signal: ctrl ? ctrl.signal : undefined
    });
    const txt = await res.text();
    let parsed;
    try { parsed = JSON.parse(txt); }
    catch (e) { const err = new Error('Unexpected response from web app'); err.noJsonp = true; throw err; }
    return unwrapResponse(parsed);
  } finally { if (timer) clearTimeout(timer); }
}

async function persistServerMapping(showToast) {
  try {
    await adminApi({ action:'saveMappingConfig', mapping:state.mapping, allocate:state.allocate, allocBasis:state.allocBasis, mergeDiya:state.mergeDiya });
    if (showToast) toast('Shared defaults saved', 'Allocation, Diya merge and mapping defaults updated for team.', 'ok');
  } catch (err) {
    if (showToast) toast('Save failed', err.message, 'bad');
  }
}

function reloadEffectiveSnapshot() {
  const base = DS.source === 'excel' || DS.source === 'live' ? DS.rawUnfiltered || DS.data : window.SNAPSHOT;
  DS.data = normalizeSnapshot(buildEffectiveSnapshot(base));
  bumpEngine();
  normalizeRangeToFy();
}

function applyServerDefaults(cfg) {
  if (!cfg) return;
  AUTH.serverConfig = Object.assign(AUTH.serverConfig, cfg);
  if (cfg.mapping && typeof cfg.mapping === 'object' && Object.keys(cfg.mapping).length && !Object.keys(state.mapping).length) {
    state.mapping = Object.assign({}, cfg.mapping);
    saveMapping();
  }
}

function syncAuthUI() {
  const chip = $('#userChip');
  const demoBanner = $('#demoBanner');
  if (AUTH.user) {
    if (chip) {
      chip.classList.remove('hidden');
      const parts = String(AUTH.user.name || AUTH.user.email).trim().split(/\s+/);
      const ini = ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
      $('#userAvatar').textContent = ini;
      $('#userName').textContent = AUTH.user.name || AUTH.user.email;
      const scText = AUTH.user.isScoped ? AUTH.user.scope.map(appShort).join(', ') : 'All apps';
      $('#userSub').textContent = AUTH.user.role + ' · ' + scText;
      chip.title = AUTH.user.email + ' (' + AUTH.user.role + ' · ' + scText + ')';
    }
    if (demoBanner) demoBanner.classList.toggle('hidden', AUTH.mode !== 'demo');
    if ($('#loginOverlay')) $('#loginOverlay').classList.add('hidden');
  } else {
    if (chip) chip.classList.add('hidden');
    if (demoBanner) demoBanner.classList.add('hidden');
  }
  if (typeof buildNavMenu === 'function') buildNavMenu();
}

function saveAuthSession() {
  try {
    if (!AUTH.user) { localStorage.removeItem(LS.session); return; }
    localStorage.setItem(LS.session, JSON.stringify({
      mode: AUTH.mode, email: AUTH.user.email, idToken: AUTH.idToken || '', sv: AUTH.user.sessionVersion || 1,
      inactivityMinutes: AUTH.serverConfig.inactivityMinutes || 30, lastActivity: Date.now()
    }));
  } catch (e) {}
}

function loginDemoUser(email) {
  try {
    const res = demoExecute({ action:'demoLogin', email });
    AUTH.mode = 'demo';
    AUTH.idToken = '';
    AUTH.user = res.user;
    AUTH.locks = res.locks || {};
    applyServerDefaults(res.serverConfig);
    AUTH.lastActivity = Date.now();
    saveAuthSession();
    DS.source = 'snapshot';
    DS.sourceLabel = 'Excel snapshot (Demo)';
    reloadEffectiveSnapshot();
    syncAuthUI();
    renderPage();
    toast('Signed in as ' + res.user.name, res.user.role + (res.user.isScoped ? ' · Scope: ' + res.user.scope.join(', ') : ' · All apps'), 'ok', 4000);
  } catch (err) {
    showLoginError(err.message);
  }
}

async function handleGoogleCredential(resp) {
  if (!resp || !resp.credential) return;
  AUTH.idToken = resp.credential;
  AUTH.mode = 'live';
  try {
    const res = await adminApi({ method:'GET', action:'me' });
    AUTH.user = res.user;
    AUTH.locks = res.locks || {};
    applyServerDefaults(res.serverConfig);
    AUTH.lastActivity = Date.now();
    saveAuthSession();
    syncAuthUI();
    await refreshNow(true);
    toast('Signed in with Google', res.user.email + ' (' + res.user.role + ')', 'ok', 4500);
  } catch (err) {
    AUTH.idToken = '';
    AUTH.user = null;
    showLoginError(err.message || 'Access denied. Contact an admin.');
  }
}

async function loginWithGas() {
  AUTH.mode = 'live';
  AUTH.idToken = '';
  try {
    const res = await adminApi({ method:'GET', action:'me' });
    AUTH.user = res.user;
    AUTH.locks = res.locks || {};
    applyServerDefaults(res.serverConfig);
    AUTH.lastActivity = Date.now();
    saveAuthSession();
    syncAuthUI();
    await refreshNow(true);
  } catch (err) {
    AUTH.user = null;
    showLoginError(err.message || 'Access denied. Contact an admin.');
  }
}

function logout(reason) {
  if (AUTH.user) {
    try { adminApi({ action:'logout' }).catch(() => {}); } catch (e) {}
  }
  AUTH.user = null;
  AUTH.idToken = '';
  saveAuthSession();
  syncAuthUI();
  openLoginOverlay(reason || '');
}

function showLoginError(msg) {
  const box = $('#loginError');
  if (!box) return;
  if (msg) { box.textContent = msg; box.classList.remove('hidden'); }
  else { box.textContent = ''; box.classList.add('hidden'); }
}

function renderDemoRoleButtons() {
  const grid = $('#demoRoleGrid');
  if (!grid) return;
  const store = loadDemoStore();
  grid.innerHTML = store.users.filter(u => u.status !== 'Suspended').map(u => {
    const sc = normalizeScopeList(u.scope);
    const scLabel = sc[0] === '*' ? 'All apps' : sc.map(appShort).join(', ');
    return '<button type="button" class="demo-role-btn" data-demo-login="' + esc(u.email) + '">' +
      '<strong>' + esc(u.role) + '</strong>' +
      '<span>' + esc(u.name) + ' · ' + esc(scLabel) + '</span>' +
    '</button>';
  }).join('');
  $$('[data-demo-login]').forEach(btn => btn.addEventListener('click', () => {
    showLoginError('');
    loginDemoUser(btn.getAttribute('data-demo-login'));
  }));
}

function openLoginOverlay(errMsg) {
  renderDemoRoleButtons();
  showLoginError(errMsg || '');
  const overlay = $('#loginOverlay');
  if (overlay) overlay.classList.remove('hidden');

  const isGas = gasAvailable();
  const hasUrl = !!endpointUrl();
  const clientId = AUTH.serverConfig.googleClientId || (loadDemoStore().serverConfig || {}).googleClientId || '';
  if ($('#gasSessionWrap')) $('#gasSessionWrap').classList.toggle('hidden', !isGas);
  if ($('#gsiConfigHint')) {
    if (isGas) $('#gsiConfigHint').textContent = 'Running inside Apps Script — click Continue above to verify your Google account.';
    else if (!hasUrl || !clientId) $('#gsiConfigHint').textContent = 'Google Sign-In requires a deployed Apps Script /exec URL and Google OAuth Client ID (configure in Settings / Admin Settings, or preview in Demo mode below).';
    else $('#gsiConfigHint').textContent = 'Sign in using your registered Nithra Google account.';
  }
  if (clientId && hasUrl && typeof google !== 'undefined' && google.accounts && google.accounts.id && $('#gsiBtnWrap')) {
    try {
      google.accounts.id.initialize({ client_id: clientId, callback: handleGoogleCredential });
      $('#gsiBtnWrap').innerHTML = '';
      google.accounts.id.renderButton($('#gsiBtnWrap'), { theme:'outline', size:'large', width: 280 });
    } catch (e) {}
  }
}

function resetInactivityClock() { AUTH.lastActivity = Date.now(); }
function startInactivityWatcher() {
  if (AUTH.idleTimer) clearInterval(AUTH.idleTimer);
  ['mousemove','keydown','click','scroll'].forEach(ev => window.addEventListener(ev, resetInactivityClock, { passive:true }));
  AUTH.idleTimer = setInterval(() => {
    if (!AUTH.user) return;
    const mins = Number(AUTH.serverConfig.inactivityMinutes) || 30;
    if ((Date.now() - AUTH.lastActivity) >= mins * 60000) {
      logout('Signed out due to ' + mins + ' minutes of inactivity.');
    }
  }, 15000);
}

function initAuth() {
  if ($('#logoutBtn')) $('#logoutBtn').addEventListener('click', () => logout(''));
  if ($('#demoSwitchBtn')) $('#demoSwitchBtn').addEventListener('click', () => openLoginOverlay(''));
  if ($('#gasLoginBtn')) $('#gasLoginBtn').addEventListener('click', loginWithGas);
  if ($('#adminModalClose')) $('#adminModalClose').addEventListener('click', closeAdminModal);
  startInactivityWatcher();

  // Attempt session restore
  try {
    const saved = JSON.parse(localStorage.getItem(LS.session) || 'null');
    if (saved && saved.email) {
      const mins = Number(saved.inactivityMinutes) || 30;
      const expired = saved.lastActivity && (Date.now() - saved.lastActivity) >= mins * 60000;
      if (!expired && saved.mode === 'demo') {
        const store = loadDemoStore();
        const u = store.users.find(x => x.email.toLowerCase() === saved.email.toLowerCase() && x.status === 'Active');
        if (u && (u.sessionVersion || 1) <= (saved.sv || 1)) {
          const r = store.roles.find(x => x.name === u.role) || { perms:defaultPermsForRole(u.role) };
          const scope = normalizeScopeList(u.scope);
          AUTH.mode = 'demo';
          AUTH.user = { email:u.email, name:u.name, role:u.role, perms:Object.assign({}, r.perms), scope, isScoped:!(scope.length === 1 && scope[0] === '*'), sessionVersion:u.sessionVersion || 1 };
          AUTH.locks = store.locks || {};
          applyServerDefaults(store.serverConfig);
          reloadEffectiveSnapshot();
          syncAuthUI();
          return;
        }
      } else if (!expired && saved.mode === 'live' && (saved.idToken || gasAvailable())) {
        AUTH.mode = 'live';
        AUTH.idToken = saved.idToken || '';
        // Will verify on initial check / loginWithGas
        loginWithGas();
        return;
      }
    }
  } catch (e) {}

  // No active session -> display Login overlay
  syncAuthUI();
  openLoginOverlay('');
}

function openAdminModal(title, bodyHTML, onMount) {
  $('#adminModalTitle').textContent = title;
  $('#adminModalBody').innerHTML = bodyHTML;
  $('#adminModal').classList.remove('hidden');
  if (typeof onMount === 'function') onMount();
}
function closeAdminModal() { $('#adminModal').classList.add('hidden'); }
function confirmModal(title, msg, dangerLabel) {
  return new Promise(resolve => {
    openAdminModal(title,
      '<p style="font-size:12.5px;color:var(--text2);line-height:1.55;margin-bottom:16px">' + esc(msg) + '</p>' +
      '<div class="toolbar" style="margin-bottom:0;justify-content:flex-end">' +
        '<button type="button" class="btn" id="cfmCancel">Cancel</button>' +
        '<button type="button" class="btn danger" id="cfmOk">' + esc(dangerLabel || 'Confirm') + '</button>' +
      '</div>',
      () => {
        $('#cfmCancel').addEventListener('click', () => { closeAdminModal(); resolve(false); });
        $('#cfmOk').addEventListener('click', () => { closeAdminModal(); resolve(true); });
      });
  });
}

Object.assign(window.__NITRA__, {
  AUTH, ALL_PERMS, loginDemoUser, logout, apiRequest: adminApi, openLoginOverlay
});

