/**
 * Nithra — App-wise Profit & Loss API + Admin RBAC Backend
 * ---------------------------------------------------------------------------
 * Reads & writes the Google Sheet safely with server-enforced Google ID-token
 * authentication, custom Role-Based Access Control (RBAC), per-user app scope,
 * month locks, optimistic record versioning, LockService concurrency control,
 * soft-delete Recycle Bin (30-day restore), Maker-Checker Approvals workflow,
 * append-only Audit Log, server-side mapping/overheads config, and chunked
 * ScriptCache versioning for fast live polling across viewers.
 *
 * Script Properties (Project Settings -> Script properties):
 *   SPREADSHEET_ID       Optional override; defaults to DEFAULT_SPREADSHEET_ID
 *   GOOGLE_CLIENT_ID     OAuth 2.0 Web Client ID for verifying Google ID tokens
 *   FIRST_SUPER_ADMIN    Optional bootstrap Super Admin email (e.g. you@company.com)
 *   DASHBOARD_TOKEN      Optional legacy shared read token (only if GOOGLE_CLIENT_ID unset)
 *   ALLOW_LEGACY_TOKEN   Set 'true' to allow legacy DASHBOARD_TOKEN reads without Google Sign-In
 *
 * First-time Admin setup:
 *   1. Run setupCheck() once from the Apps Script editor to create hidden admin
 *      tabs (Users, Roles, AuditLog, RecycleBin, Locks, Approvals, ServerConfig,
 *      RecordVersions) and seed the initial Super Admin row.
 *   2. Run installDailyBackupTrigger() once to enable daily automatic Drive backups.
 *   3. Deploy -> New deployment -> Web app (Execute as: Me).
 */

var DEFAULT_SPREADSHEET_ID = '1gV-69brgxLKkZq0f4TXgB-ZLXp53Xpju7T2xx6oih7o';
var CACHE_PREFIX = 'npl_v2_';
var CACHE_TTL = 21600; // 6 hours
var CACHE_CHUNK = 25000;

var ADMIN_TABS = {
  users: 'Users',
  roles: 'Roles',
  audit: 'AuditLog',
  recycle: 'RecycleBin',
  locks: 'Locks',
  approvals: 'Approvals',
  versions: 'RecordVersions',
  config: 'ServerConfig'
};

var PERM_KEYS = [
  'view_dashboard',
  'view_specific_only',
  'add_data',
  'edit_data',
  'delete_data',
  'approve_changes',
  'manage_mapping',
  'manage_users',
  'manage_roles',
  'export_data',
  'view_audit',
  'change_settings'
];

var APP_NAMES = [
  'Tamil Job', 'Tamil Matrimony', 'Nithra Tamil Calendar', 'Telugu Job', 'Homam',
  'Nithra People', 'Diya Store', 'Diya Store Retail', 'NCS', 'Nithra Ride',
  'Nithra Bhoomi', 'Other Revenue'
];

var REV_NAMES = [
  'Services Revenue', 'PDF Sales', 'Astrology', 'VDO-AI', 'Magic Bid', 'Appilovin',
  'Unity Ads', 'Google Ads Remove', 'Any Mind / Any Manager', 'Diya Retail',
  'Diya Online / COD', 'Book Sales'
];

var EXP_NAMES = [
  'Salary', 'Inter Team Salary', 'Incentive', 'Camp', 'FB Ads', 'Google Ads', 'Other Ads',
  'WhatsApp Ads', 'MSG-91', 'Promotion', 'Data Purchase', 'Depreciation', 'Google Cloud',
  'Rent', 'Franchise Commission', 'Staff Welfare', 'GST Filing', 'Pooja', 'Mobile Recharge',
  'Printing & Stationery', 'Travel', 'Mobile Repair', 'Mobile Accessories', 'Membership',
  'Staff Seminar', 'Staff Training', 'Flock', 'Adobe CC', 'Software License',
  'Application Development', 'SMS Charges', 'Office R/M', 'Office Exp', 'Function',
  'Electrical Repair', 'Computer Repair', 'Vehicle Fuel', 'Computer Accessories',
  'Payment Gateway', 'Internet Charges', 'Ennaxa Astrology', 'EB Charges',
  'Developer Salary', 'Consulting Fees', 'Commission Charges', 'Homam Iyer', 'Homam General',
  'AWS', 'Book Purchased', 'Freight', 'Postal', 'Vehicle Maintenance', 'Vehicle Insurance',
  'Ride Insurance', 'Purchase of Biometric', 'Diya Return', 'Purchase of Materials',
  'Staff Insurance', 'Staff Medical', 'Laptop Rent', 'Bank Charges', 'Bank Interest', 'Stock Interest'
];

var APP_NORM = {
  'tamil-job': 'Tamil Job', 'tamil job': 'Tamil Job',
  'tamil-matrimony': 'Tamil Matrimony', 'tamil matrimony': 'Tamil Matrimony',
  'nithra tamil calendar': 'Nithra Tamil Calendar', 'tamil calendar': 'Nithra Tamil Calendar',
  'telugu job': 'Telugu Job', 'homam': 'Homam', 'nithra people': 'Nithra People',
  'diya store': 'Diya Store', 'diya store retail': 'Diya Store Retail',
  'ncs': 'NCS', 'nithra ride': 'Nithra Ride', 'nithra bhoomi': 'Nithra Bhoomi',
  'other revenue': 'Other Revenue', 'others': 'Other Revenue'
};

var REV_MAP = {
  'services revenue': 'Services Revenue', 'pdf sales': 'PDF Sales', 'astrology': 'Astrology',
  'vdo ai': 'VDO-AI', 'magic bid': 'Magic Bid', 'appilovin': 'Appilovin',
  'unity ads': 'Unity Ads', 'google ads remove': 'Google Ads Remove',
  'any mind or any manager': 'Any Mind / Any Manager', 'any mind any manager': 'Any Mind / Any Manager',
  'diya stores retails': 'Diya Retail', 'diya stores online cod': 'Diya Online / COD',
  'book sales': 'Book Sales'
};

var EXP_MAP = {
  'team staff salary': 'Salary', 'developer salary nithra people': 'Developer Salary',
  'consulting fees': 'Consulting Fees', 'inter team staff salary': 'Inter Team Salary',
  'staff sales incentive': 'Incentive', 'camp expenses': 'Camp',
  'advertisement fb': 'FB Ads', 'advertisement google ad words': 'Google Ads',
  'advertisement others': 'Other Ads', 'advertisement whatsapp': 'WhatsApp Ads',
  'advertisement whatsapp facebook': 'WhatsApp Ads', 'advertisement msg 91': 'MSG-91',
  'promotion': 'Promotion', 'promotion voice': 'Promotion', 'promotion business activities': 'Promotion',
  'promotion data purchase': 'Data Purchase', 'deprecation laptop mobile': 'Depreciation',
  'google cloud': 'Google Cloud', 'office rent': 'Rent', 'franchise commission': 'Franchise Commission',
  'staffwelfare': 'Staff Welfare', 'gst filing charges': 'GST Filing', 'pooja exp': 'Pooja',
  'mobile recharge': 'Mobile Recharge', 'printing stationery': 'Printing & Stationery',
  'traveling exp': 'Travel', 'mobile repair maintenance': 'Mobile Repair',
  'mobile phone accessories': 'Mobile Accessories', 'membership subscription': 'Membership',
  'staff seminar exp': 'Staff Seminar', 'staff seminar expenses': 'Staff Seminar',
  'staff training exp yercaud': 'Staff Training', 'flock': 'Flock',
  'adobe creative cloud 195100 12': 'Adobe CC', 'software license': 'Software License',
  'application development': 'Application Development', 'sms charges': 'SMS Charges',
  'office r m': 'Office R/M', 'office exp': 'Office Exp', 'function exp': 'Function',
  'function expenses': 'Function', 'function expenses diwali sweets little': 'Function',
  'electrical repair maintenance': 'Electrical Repair', 'computer repair maintenance': 'Computer Repair',
  'computer r m': 'Computer Repair', 'vechile fuel exp': 'Vehicle Fuel',
  'computer accessories': 'Computer Accessories', 'payment gateway': 'Payment Gateway',
  'internet charges': 'Internet Charges', 'ennaxa astrology': 'Ennaxa Astrology',
  'eb charges': 'EB Charges', 'commission charges': 'Commission Charges',
  'homam iyer': 'Homam Iyer', 'homam general expenses': 'Homam General',
  'aws expenses': 'AWS', 'book purchased': 'Book Purchased', 'frieght charges': 'Freight',
  'postal charges': 'Postal', 'vechile maintenance': 'Vehicle Maintenance',
  'vechile insurance': 'Vehicle Insurance', 'vechile insurance tn34f3025 44805 12': 'Vehicle Insurance',
  'ride insurance': 'Ride Insurance', 'purchase of biometric': 'Purchase of Biometric',
  'diya return': 'Diya Return', 'book diya return': 'Diya Return',
  'purchase of materials': 'Purchase of Materials', 'staff insurance': 'Staff Insurance',
  'staff medical expenses': 'Staff Medical', 'bank charges': 'Bank Charges',
  'bank interest': 'Bank Interest', 'stock interest': 'Stock Interest', 'laptop rent exp': 'Laptop Rent'
};

var MONTH_INDEX = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
var MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var REFERENCE_CHECKS = { revenue: 275204440.52, expenses: 241163995.10, profit: 34040445.42, profitPct: 12.37 };
var REFERENCE_MONTHS = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

/* ==========================================================================
   HTTP & HtmlService entry points
   ========================================================================== */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.page === 'dashboard' || p.view === 'dashboard' || p.dashboard === '1') {
      return serveDashboard_();
    }
    var action = p.action || (p.check === '1' || p.check === 'true' ? 'check' : 'payload');
    var res = handleApiRequest_({
      method: 'GET',
      action: action,
      idToken: p.idToken || '',
      token: p.token || '',
      sessionVersion: Number(p.sv || 0),
      force: p.force === '1' || p.force === 'true',
      params: p
    });
    return output_(res, p);
  } catch (err) {
    return output_(errorObj_(err), p);
  }
}

function doPost(e) {
  var body = {};
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    body = JSON.parse(raw);
  } catch (err) {
    return output_({ ok: false, status: 400, error: 'Invalid JSON request body' }, {});
  }
  try {
    body.method = 'POST';
    var res = handleApiRequest_(body);
    return output_(res, {});
  } catch (err2) {
    return output_(errorObj_(err2), {});
  }
}

/** google.script.run endpoints when hosted by Apps Script HtmlService */
function getVersion(tokenOrIdToken) {
  try {
    var arg = typeof tokenOrIdToken === 'object' && tokenOrIdToken ? tokenOrIdToken : { idToken: tokenOrIdToken || '', token: tokenOrIdToken || '' };
    return handleApiRequest_({ method: 'GET', action: 'check', idToken: arg.idToken || '', token: arg.token || '', sessionVersion: Number(arg.sv || 0), isGas: true });
  } catch (err) { return errorObj_(err); }
}

function getData(tokenOrIdToken) {
  try {
    var arg = typeof tokenOrIdToken === 'object' && tokenOrIdToken ? tokenOrIdToken : { idToken: tokenOrIdToken || '', token: tokenOrIdToken || '' };
    return handleApiRequest_({ method: 'GET', action: 'payload', idToken: arg.idToken || '', token: arg.token || '', sessionVersion: Number(arg.sv || 0), isGas: true });
  } catch (err) { return errorObj_(err); }
}

function apiRequest(req) {
  try {
    req = req || {};
    req.isGas = true;
    return handleApiRequest_(req);
  } catch (err) {
    return errorObj_(err);
  }
}

function errorObj_(err) {
  var msg = String((err && err.message) || err || 'Server error');
  var status = (err && err.status) || (/Unauthorized|sign in/i.test(msg) ? 401 : /Forbidden|Access denied|permission|locked/i.test(msg) ? 403 : /conflict|changed by/i.test(msg) ? 409 : 400);
  return { ok: false, status: status, error: msg };
}

function httpError_(status, msg) {
  var err = new Error(msg);
  err.status = status;
  return err;
}

function serveDashboard_() {
  try {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('App-wise Profit & Loss — Nithra')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (e1) {
    try {
      return HtmlService.createHtmlOutputFromFile('Dashboard')
        .setTitle('App-wise Profit & Loss — Nithra')
        .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    } catch (e2) {
      return HtmlService.createHtmlOutput(
        '<!doctype html><html><head><meta charset="utf-8"><title>P&amp;L setup</title></head><body>' +
        '<h1>Dashboard file not found</h1><p>Add the generated HTML as <code>Index.html</code>.</p></body></html>'
      );
    }
  }
}

function output_(obj, p) {
  var json = JSON.stringify(obj);
  var cb = p && p.callback ? String(p.callback) : '';
  if (cb && /^[A-Za-z_$][0-9A-Za-z_$]*(\.[0-9A-Za-z_$]+)*$/.test(cb)) {
    return ContentService.createTextOutput(cb + '(' + json + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

/* ==========================================================================
   Unified Request Router (Server-Verified Auth + RBAC + Scope)
   ========================================================================== */

function handleApiRequest_(req) {
  var ss = SpreadsheetApp.openById(spreadsheetId_());
  ensureAdminTabs_(ss);
  var action = String(req.action || 'payload');
  var auth = authenticate_(ss, req, action);

  // READ ACTIONS
  if (action === 'me') {
    return {
      ok: true,
      user: publicUser_(auth),
      serverConfig: readServerConfig_(ss, !!(auth.perms.manage_mapping || auth.perms.change_settings)),
      locks: readLocksMap_(ss)
    };
  }
  if (action === 'check') {
    assertPerm_(ss, auth, 'view_dashboard', 'check');
    var v = apiVersion_(req);
    v.updatedBy = getLastModifiedBy_();
    v.locks = readLocksMap_(ss);
    v.serverConfig = readServerConfig_(ss, false);
    v.sessionVersion = auth.sessionVersion;
    return v;
  }
  if (action === 'payload') {
    assertPerm_(ss, auth, 'view_dashboard', 'payload');
    var payload = apiPayload_(!!req.force);
    var filtered = filterPayloadForUser_(payload.data, auth);
    return {
      ok: true,
      version: payload.version,
      lastUpdated: payload.lastUpdated,
      updatedBy: getLastModifiedBy_(),
      warnings: filtered.warnings,
      data: filtered.data,
      user: publicUser_(auth),
      locks: readLocksMap_(ss),
      serverConfig: readServerConfig_(ss, false)
    };
  }
  if (action === 'adminState') {
    // Return only the slices this user is permitted to inspect
    var cfg = readServerConfig_(ss, true);
    var resp = {
      ok: true,
      user: publicUser_(auth),
      serverConfig: cfg,
      locks: readLocksMap_(ss),
      versions: readRecordVersionsMap_(ss),
      appMeta: readAppMeta_(ss)
    };
    if (auth.perms.manage_users) resp.users = readUsers_(ss);
    if (auth.perms.manage_roles || auth.perms.manage_users) resp.roles = readRoles_(ss);
    if (auth.perms.approve_changes || auth.perms.add_data || auth.perms.edit_data) {
      var allApp = readApprovals_(ss);
      resp.approvals = auth.perms.approve_changes ? allApp : allApp.filter(function (x) { return String(x.submittedBy).toLowerCase() === auth.email; });
    }
    if (auth.perms.delete_data || auth.perms.edit_data) resp.recycleBin = readRecycleBin_(ss);
    if (auth.perms.view_audit) resp.auditLog = readAuditLog_(ss, 400);
    return resp;
  }
  if (action === 'audit') {
    assertPerm_(ss, auth, 'view_audit', 'audit');
    return { ok: true, auditLog: readAuditLog_(ss, Number((req.params && req.params.limit) || req.limit || 500)) };
  }
  if (action === 'users') {
    assertPerm_(ss, auth, 'manage_users', 'users');
    return { ok: true, users: readUsers_(ss), roles: readRoles_(ss) };
  }
  if (action === 'roles') {
    assertPerm_(ss, auth, 'manage_roles', 'roles');
    return { ok: true, roles: readRoles_(ss) };
  }
  if (action === 'approvals') {
    assertAnyPerm_(ss, auth, ['approve_changes', 'add_data', 'edit_data'], 'approvals');
    var apList = readApprovals_(ss);
    if (!auth.perms.approve_changes) {
      apList = apList.filter(function (a) { return String(a.submittedBy).toLowerCase() === auth.email; });
    }
    return { ok: true, approvals: apList };
  }
  if (action === 'exportCheck') {
    assertPerm_(ss, auth, 'export_data', 'exportCheck');
    appendAudit_(ss, auth, 'EXPORT', 'Export', String(req.target || 'table'), '', 'Authorized export', 'OK');
    return { ok: true };
  }

  // WRITE ACTIONS (LockService concurrency guard)
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw httpError_(409, 'Another edit is in progress. Please try again in a few seconds.');
  }
  try {
    if (action === 'saveEntry') return handleSaveEntry_(ss, auth, req);
    if (action === 'createMonth') return handleCreateMonth_(ss, auth, req);
    if (action === 'softDeleteEntry') return handleSoftDelete_(ss, auth, req);
    if (action === 'restoreEntry') return handleRestoreEntry_(ss, auth, req);
    if (action === 'bulkImport') return handleBulkImport_(ss, auth, req);
    if (action === 'addLine' || action === 'renameLine') return handleLineMgmt_(ss, auth, req);
    if (action === 'addApp' || action === 'retireApp') return handleAppMgmt_(ss, auth, req);
    if (action === 'approveChange' || action === 'rejectChange') return handleApprovalDecision_(ss, auth, req);
    if (action === 'toggleLock') return handleToggleLock_(ss, auth, req);
    if (action === 'saveMappingConfig') return handleSaveMappingConfig_(ss, auth, req);
    if (action === 'updateServerConfig') return handleUpdateServerConfig_(ss, auth, req);
    if (action === 'inviteUser' || action === 'updateUser' || action === 'removeUser' || action === 'resetSession' || action === 'bulkUsers') {
      return handleUserWrite_(ss, auth, req);
    }
    if (action === 'saveRole' || action === 'deleteRole') return handleRoleWrite_(ss, auth, req);
    if (action === 'createBackup') return handleCreateBackup_(ss, auth, req);
    if (action === 'logout') {
      appendAudit_(ss, auth, 'LOGOUT', 'Auth', auth.email, '', '', 'OK');
      return { ok: true };
    }
    throw httpError_(400, 'Unknown action: ' + action);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ==========================================================================
   Server-side Authentication (Google ID Token + Users Sheet Lookup)
   ========================================================================== */

function authenticate_(ss, req, action) {
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty('GOOGLE_CLIENT_ID') || readServerConfig_(ss, false).googleClientId || '';
  var legacyToken = props.getProperty('DASHBOARD_TOKEN') || '';
  var allowLegacy = props.getProperty('ALLOW_LEGACY_TOKEN') === 'true';

  var email = '';
  var tokenName = '';
  var authMethod = 'none';

  // 1) Apps Script HtmlService session
  if (req.isGas) {
    try {
      var activeEmail = Session.getActiveUser().getEmail();
      if (activeEmail) { email = String(activeEmail).trim().toLowerCase(); authMethod = 'gas_session'; }
    } catch (e) {}
  }

  // 2) Google ID Token verification
  if (!email && req.idToken) {
    var claims = verifyGoogleIdToken_(req.idToken, clientId);
    email = String(claims.email || '').trim().toLowerCase();
    tokenName = String(claims.name || '');
    authMethod = 'google_id_token';
  }

  // 3) Legacy read-only shared token (only if explicitly enabled & read-only GET)
  if (!email && req.method === 'GET' && legacyToken && (!clientId || allowLegacy) && req.token === legacyToken && (action === 'check' || action === 'payload')) {
    return {
      email: 'token-viewer@system',
      name: 'API Key Viewer',
      role: 'Viewer',
      perms: defaultRolePerms_('Viewer'),
      scope: ['*'],
      isScoped: false,
      status: 'Active',
      sessionVersion: 1,
      authMethod: 'legacy_token'
    };
  }

  if (!email) {
    appendAudit_(ss, { email: 'anonymous', name: 'Anonymous', role: 'None' }, 'FAILED_ACCESS', action, '', '', 'Missing authentication token', 'DENIED');
    throw httpError_(401, 'Unauthorized: please sign in with Google.');
  }

  var users = readUsers_(ss);
  var userRow = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email || '').trim().toLowerCase() === email) { userRow = users[i]; break; }
  }
  if (!userRow) {
    appendAudit_(ss, { email: email, name: tokenName || email, role: 'Unregistered' }, 'FAILED_ACCESS', action, email, '', 'Email not in Users list', 'DENIED');
    throw httpError_(403, 'Access denied. Contact an admin.');
  }
  if (String(userRow.status) === 'Suspended') {
    appendAudit_(ss, { email: email, name: userRow.name, role: userRow.role }, 'FAILED_ACCESS', action, email, '', 'Account suspended', 'DENIED');
    throw httpError_(403, 'Access denied. Your account is suspended — contact an admin.');
  }
  if (req.sessionVersion && Number(userRow.sessionVersion || 1) > Number(req.sessionVersion)) {
    appendAudit_(ss, { email: email, name: userRow.name, role: userRow.role }, 'FAILED_ACCESS', action, email, '', 'Session invalidated by admin reset', 'DENIED');
    throw httpError_(401, 'Session expired (reset by an admin). Please sign in again.');
  }

  // Activate invited users & update LastLogin at most once every 5 minutes
  var nowIso = new Date().toISOString();
  if (userRow.status === 'Invited' || !userRow.lastLogin || (Date.now() - new Date(userRow.lastLogin).getTime()) > 300000 || action === 'me') {
    touchUserLogin_(ss, userRow.rowIndex, tokenName && !userRow.name ? tokenName : userRow.name, nowIso);
    if (action === 'me') appendAudit_(ss, { email: email, name: userRow.name || tokenName, role: userRow.role }, 'LOGIN', 'Auth', authMethod, '', 'Signed in', 'OK');
  }

  var roles = readRoles_(ss);
  var roleObj = null;
  for (var r = 0; r < roles.length; r++) {
    if (roles[r].name === userRow.role) { roleObj = roles[r]; break; }
  }
  var perms = roleObj ? roleObj.perms : defaultRolePerms_(userRow.role);
  var scope = parseScope_(userRow.scope);
  var isScoped = !(scope.length === 1 && scope[0] === '*');

  return {
    email: email,
    name: userRow.name || tokenName || email,
    role: userRow.role,
    perms: perms,
    scope: scope,
    isScoped: isScoped,
    status: 'Active',
    sessionVersion: Number(userRow.sessionVersion || 1),
    authMethod: authMethod
  };
}

function verifyGoogleIdToken_(idToken, expectedClientId) {
  var hash = md5_(idToken);
  var cache = CacheService.getScriptCache();
  var cached = cache.get('npl_tok_' + hash);
  if (cached) {
    try {
      var obj = JSON.parse(cached);
      if (obj && obj.email && Number(obj.exp || 0) * 1000 > Date.now()) {
        if (expectedClientId && obj.aud !== expectedClientId) throw httpError_(401, 'Invalid Google Client ID audience.');
        return obj;
      }
    } catch (e) {}
  }
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw httpError_(401, 'Google Sign-In token is invalid or expired.');
  var claims = JSON.parse(res.getContentText() || '{}');
  if (String(claims.email_verified) !== 'true' || !claims.email) throw httpError_(401, 'Google email is not verified.');
  if (Number(claims.exp || 0) * 1000 <= Date.now()) throw httpError_(401, 'Google Sign-In session expired.');
  if (expectedClientId && claims.aud !== expectedClientId) throw httpError_(401, 'Token audience mismatch.');
  try { cache.put('npl_tok_' + hash, JSON.stringify({ email: claims.email, name: claims.name || '', aud: claims.aud, exp: claims.exp }), 300); } catch (e2) {}
  return claims;
}

function publicUser_(auth) {
  return {
    email: auth.email,
    name: auth.name,
    role: auth.role,
    perms: auth.perms,
    scope: auth.scope,
    isScoped: auth.isScoped,
    sessionVersion: auth.sessionVersion
  };
}

function assertPerm_(ss, auth, perm, target) {
  if (auth.perms && auth.perms[perm]) return true;
  appendAudit_(ss, auth, 'UNAUTHORIZED', String(target || perm), '', '', 'Missing permission: ' + perm, 'DENIED');
  throw httpError_(403, 'Forbidden: requires "' + perm + '" permission.');
}

function assertAnyPerm_(ss, auth, permList, target) {
  for (var i = 0; i < permList.length; i++) {
    if (auth.perms && auth.perms[permList[i]]) return true;
  }
  appendAudit_(ss, auth, 'UNAUTHORIZED', String(target || permList.join('/')), '', '', 'Missing permission', 'DENIED');
  throw httpError_(403, 'Forbidden: insufficient permissions.');
}

function assertAppInScope_(ss, auth, app, target) {
  if (!auth.isScoped) return true;
  if (auth.scope.indexOf(app) >= 0) return true;
  appendAudit_(ss, auth, 'UNAUTHORIZED_SCOPE', String(target || app), app, '', 'App outside assigned scope (' + auth.scope.join(', ') + ')', 'DENIED');
  throw httpError_(403, 'Forbidden: "' + app + '" is outside your assigned app scope.');
}

/* ==========================================================================
   Scope Filtering (Server enforces data isolation)
   ========================================================================== */

function filterPayloadForUser_(data, auth) {
  if (!auth || !auth.isScoped) return { data: data, warnings: data.warnings || [] };
  var allowed = auth.scope.slice();
  var copy = JSON.parse(JSON.stringify(data));
  copy.meta.apps = (copy.meta.apps || []).filter(function (a) { return allowed.indexOf(a) >= 0; });
  copy.meta.scoped = true;
  copy.meta.checks = null; // Hide company-wide reference totals from app-scoped users

  var ytdRev = 0, ytdExp = 0;
  var latestFy = copy.meta.fy;
  Object.keys(copy.months || {}).forEach(function (k) {
    var m = copy.months[k];
    var newApps = {};
    var sumRev = 0, sumExp = 0, sumHc = 0;
    allowed.forEach(function (app) {
      if (m.apps && m.apps[app]) {
        newApps[app] = m.apps[app];
        sumRev += Number(m.apps[app].revenue) || 0;
        sumExp += Number(m.apps[app].expenses) || 0;
        sumHc += Number(m.apps[app].headcount) || 0;
      }
    });
    m.apps = newApps;
    m.totalRevenue = round2_(sumRev);
    m.totalExpenses = round2_(sumExp);
    m.netProfit = round2_(sumRev - sumExp);
    m.profitPct = m.totalRevenue ? round2_(m.netProfit / m.totalRevenue * 100) : null;
    m.totalHeadcount = sumHc;
    if (fyOf_(k) === latestFy) { ytdRev += m.totalRevenue; ytdExp += m.totalExpenses; }
  });
  copy.ytd = {
    revenue: round2_(ytdRev),
    expenses: round2_(ytdExp),
    profit: round2_(ytdRev - ytdExp),
    profitPct: ytdRev ? round2_((ytdRev - ytdExp) / ytdRev * 100) : null
  };
  if (allowed.indexOf('Nithra Ride') < 0) copy.rideBaseline = [];
  var filteredWarnings = (copy.warnings || []).filter(function (w) {
    for (var i = 0; i < allowed.length; i++) {
      if (String(w).indexOf(allowed[i]) >= 0) return true;
    }
    return false;
  });
  copy.warnings = filteredWarnings;
  return { data: copy, warnings: filteredWarnings };
}

/* ==========================================================================
   Write Handlers (CRUD + Validation + Locks + Approvals + Audit)
   ========================================================================== */

function handleSaveEntry_(ss, auth, req) {
  var monthKey = String(req.monthKey || '').trim();
  var app = String(req.app || '').trim();
  var reason = String(req.reason || '').trim();
  var isNew = !!req.isNew;
  assertPerm_(ss, auth, isNew ? 'add_data' : 'edit_data', 'Monthly Data Entry');
  assertAppInScope_(ss, auth, app, 'Monthly Data Entry');

  var locks = readLocksMap_(ss);
  var months = Object.keys(parseWorkbook_().data.months || {}).sort();
  var latestMonth = months.length ? months[months.length - 1] : '';
  var isLocked = !!locks[monthKey];
  var isPast = latestMonth && monthKey < latestMonth;

  if (isLocked && !auth.perms.approve_changes && !auth.perms.delete_data && !auth.perms.manage_users) {
    appendAudit_(ss, auth, 'BLOCKED_LOCKED_MONTH', 'Monthly Data Entry', monthKey + '/' + app, '', 'Attempted edit on locked month', 'DENIED');
    throw httpError_(403, 'Month ' + monthKey + ' is locked. Only an Admin or Super Admin can edit or unlock it.');
  }
  if ((isLocked || isPast) && !reason) {
    throw httpError_(400, 'A reason for change is required when editing a locked or past month.');
  }

  var revLines = validateLineMap_(req.revLines, !!req.allowNegativeRevenue, 'revenue');
  var expLines = validateLineMap_(req.expLines, false, 'expense');
  var headcount = Math.max(0, Math.round(Number(req.headcount) || 0));
  var sumRev = round2_(sumObject_(revLines));
  var sumExp = round2_(sumObject_(expLines));
  if (req.expectedRevTotal != null && Math.abs(sumRev - Number(req.expectedRevTotal)) > 1) {
    throw httpError_(400, 'Revenue line items (' + sumRev + ') do not match supplied Total (' + req.expectedRevTotal + ').');
  }
  if (req.expectedExpTotal != null && Math.abs(sumExp - Number(req.expectedExpTotal)) > 1) {
    throw httpError_(400, 'Expense line items (' + sumExp + ') do not match supplied Total (' + req.expectedExpTotal + ').');
  }

  var recKey = monthKey + '|' + app;
  var curVer = getRecordVersion_(ss, recKey);
  if (req.expectedVersion != null && Number(req.expectedVersion) !== curVer.version) {
    throw httpError_(409, 'This record was changed by ' + (curVer.updatedBy || 'another user') + ', reload to continue.');
  }

  var oldSnap = currentMonthAppSnapshot_(ss, monthKey, app);
  var newSnap = { revenue: sumRev, expenses: sumExp, profit: round2_(sumRev - sumExp), headcount: headcount, revLines: revLines, expLines: expLines };

  var cfg = readServerConfig_(ss, false);
  if (cfg.approvalsRequired && !auth.perms.approve_changes) {
    var apId = 'APR-' + Date.now();
    appendApproval_(ss, {
      id: apId, createdAt: new Date().toISOString(), submittedBy: auth.email, submittedName: auth.name,
      monthKey: monthKey, app: app, action: 'saveEntry', status: 'Pending',
      oldJson: JSON.stringify(oldSnap), newJson: JSON.stringify(newSnap),
      reason: reason || 'Editor submission', reviewedBy: '', reviewedAt: '', comment: ''
    });
    appendAudit_(ss, auth, 'SUBMIT_APPROVAL', 'Monthly Data Entry', recKey, JSON.stringify({ revenue: oldSnap.revenue, expenses: oldSnap.expenses }), JSON.stringify({ revenue: newSnap.revenue, expenses: newSnap.expenses }), reason || 'Queued for approval', 'PENDING');
    return { ok: true, pending: true, approvalId: apId, message: 'Submitted for Admin approval.' };
  }

  writeMonthAppToSheet_(ss, monthKey, app, revLines, expLines, headcount);
  var nextVer = bumpRecordVersion_(ss, recKey, auth.name);
  appendAudit_(ss, auth, isNew ? 'ADD' : 'EDIT', 'Monthly Data Entry', recKey, JSON.stringify({ revenue: oldSnap.revenue, expenses: oldSnap.expenses }), JSON.stringify({ revenue: newSnap.revenue, expenses: newSnap.expenses }), reason, 'OK');
  return rebuildAndBroadcast_(auth.name, { recordVersion: nextVer, message: 'Saved ' + monthKey + ' · ' + app });
}

function handleCreateMonth_(ss, auth, req) {
  assertPerm_(ss, auth, 'add_data', 'Monthly Data Entry');
  var tabName = String(req.tabName || '').trim();
  var info = monthInfo_(tabName);
  if (!info) throw httpError_(400, 'Month tab name must match Mon-YY (for example Dec-26).');
  if (ss.getSheetByName(tabName) || ss.getSheetByName(info.label)) {
    throw httpError_(409, 'Month tab "' + tabName + '" already exists.');
  }
  var copyFromKey = String(req.copyFromKey || '').trim();
  var parsed = parseWorkbook_().data;
  var sourceMonth = copyFromKey && parsed.months[copyFromKey] ? parsed.months[copyFromKey] : null;
  var sheet = ss.insertSheet(info.label);
  var apps = APP_NAMES.slice();
  var revList = REV_NAMES.slice();
  var expList = EXP_NAMES.slice();

  var out = [];
  out.push(['Income - ' + info.label].concat(apps.map(function () { return ''; })).concat(['']));
  out.push(['Particulars'].concat(apps).concat(['Total']));
  revList.forEach(function (line) {
    var row = [line];
    var total = 0;
    apps.forEach(function (app) {
      var val = sourceMonth && sourceMonth.apps[app] ? (sourceMonth.apps[app].revLines[line] || 0) : 0;
      row.push(val || '');
      total += Number(val) || 0;
    });
    row.push(round2_(total));
    out.push(row);
  });
  var revTotRow = ['Total'];
  var gRev = 0;
  apps.forEach(function (app) {
    var v = sourceMonth && sourceMonth.apps[app] ? sourceMonth.apps[app].revenue : 0;
    revTotRow.push(round2_(v)); gRev += v;
  });
  revTotRow.push(round2_(gRev));
  out.push(revTotRow);
  out.push([]);

  out.push(['Expenses - ' + info.label].concat(apps.map(function () { return ''; })).concat(['']));
  out.push(['Particulars'].concat(apps).concat(['Total']));
  expList.forEach(function (line) {
    var row = [line];
    var total = 0;
    apps.forEach(function (app) {
      var val = sourceMonth && sourceMonth.apps[app] ? (sourceMonth.apps[app].expLines[line] || 0) : 0;
      row.push(val || '');
      total += Number(val) || 0;
    });
    row.push(round2_(total));
    out.push(row);
  });
  var expTotRow = ['Total'];
  var gExp = 0;
  apps.forEach(function (app) {
    var v = sourceMonth && sourceMonth.apps[app] ? sourceMonth.apps[app].expenses : 0;
    expTotRow.push(round2_(v)); gExp += v;
  });
  expTotRow.push(round2_(gExp));
  out.push(expTotRow);

  var pnlRow = ['Operational Profit / Loss'];
  apps.forEach(function (app) {
    var a = sourceMonth && sourceMonth.apps[app];
    pnlRow.push(a ? round2_(a.revenue - a.expenses) : 0);
  });
  pnlRow.push(round2_(gRev - gExp));
  out.push(pnlRow);

  var pctRow = ['Profit %'];
  apps.forEach(function (app) {
    var a = sourceMonth && sourceMonth.apps[app];
    pctRow.push(a && a.revenue ? round2_((a.revenue - a.expenses) / a.revenue * 100) : 0);
  });
  pctRow.push(gRev ? round2_((gRev - gExp) / gRev * 100) : 0);
  out.push(pctRow);

  var peRow = ['Per Employee Revenue'];
  apps.forEach(function () { peRow.push(''); });
  peRow.push('');
  out.push(peRow);

  sheet.getRange(1, 1, out.length, out[1].length).setValues(out);
  appendAudit_(ss, auth, 'CREATE_MONTH', 'Monthly Data Entry', info.key, '', 'Created tab ' + info.label + (copyFromKey ? ' copied from ' + copyFromKey : ''), String(req.reason || 'New month'), 'OK');
  return rebuildAndBroadcast_(auth.name, { monthKey: info.key, label: info.label });
}

function handleSoftDelete_(ss, auth, req) {
  assertPerm_(ss, auth, 'delete_data', 'Monthly Data Entry');
  var monthKey = String(req.monthKey || '').trim();
  var app = String(req.app || '').trim();
  var reason = String(req.reason || '').trim() || 'Soft deleted';
  assertAppInScope_(ss, auth, app, 'Recycle Bin');

  var locks = readLocksMap_(ss);
  if (locks[monthKey] && !auth.perms.manage_users && !auth.perms.approve_changes) {
    throw httpError_(403, 'Month ' + monthKey + ' is locked.');
  }
  var oldSnap = currentMonthAppSnapshot_(ss, monthKey, app);
  var now = Date.now();
  var exp = new Date(now + 30 * 86400000).toISOString();
  var rbId = 'RB-' + now;
  appendRecycle_(ss, {
    id: rbId, deletedAt: new Date(now).toISOString(), expiresAt: exp,
    deletedBy: auth.email, deletedName: auth.name,
    monthKey: monthKey, app: app,
    dataJson: JSON.stringify(oldSnap), reason: reason, restoredAt: '', restoredBy: ''
  });
  writeMonthAppToSheet_(ss, monthKey, app, {}, {}, 0);
  bumpRecordVersion_(ss, monthKey + '|' + app, auth.name);
  appendAudit_(ss, auth, 'DELETE', 'Monthly Data Entry', monthKey + '|' + app, JSON.stringify({ revenue: oldSnap.revenue, expenses: oldSnap.expenses }), 'Moved to Recycle Bin', reason, 'OK');
  return rebuildAndBroadcast_(auth.name, { recycleId: rbId, message: 'Moved ' + monthKey + ' · ' + app + ' to Recycle Bin.' });
}

function handleRestoreEntry_(ss, auth, req) {
  assertAnyPerm_(ss, auth, ['delete_data', 'edit_data'], 'Recycle Bin');
  var id = String(req.id || '').trim();
  var rows = readRecycleBin_(ss);
  var item = null;
  for (var i = 0; i < rows.length; i++) if (rows[i].id === id) { item = rows[i]; break; }
  if (!item) throw httpError_(404, 'Recycle Bin entry not found.');
  if (item.restoredAt) throw httpError_(400, 'This item was already restored.');
  if (new Date(item.expiresAt).getTime() < Date.now()) throw httpError_(400, 'Restore window (30 days) has expired.');
  assertAppInScope_(ss, auth, item.app, 'Recycle Bin');

  var snap = JSON.parse(item.dataJson || '{}');
  writeMonthAppToSheet_(ss, item.monthKey, item.app, snap.revLines || {}, snap.expLines || {}, snap.headcount || 0);
  markRecycleRestored_(ss, item.rowIndex, auth.email);
  bumpRecordVersion_(ss, item.monthKey + '|' + item.app, auth.name);
  appendAudit_(ss, auth, 'RESTORE', 'Recycle Bin', item.monthKey + '|' + item.app, 'Recycle Bin ' + id, JSON.stringify({ revenue: snap.revenue, expenses: snap.expenses }), String(req.reason || 'Restored from Recycle Bin'), 'OK');
  return rebuildAndBroadcast_(auth.name, { message: 'Restored ' + item.monthKey + ' · ' + item.app });
}

function handleBulkImport_(ss, auth, req) {
  assertPerm_(ss, auth, 'add_data', 'Bulk Import');
  var entries = Array.isArray(req.entries) ? req.entries : [];
  if (!entries.length) throw httpError_(400, 'No valid rows supplied for bulk import.');
  var reason = String(req.reason || 'Bulk import').trim();
  var locks = readLocksMap_(ss);

  for (var i = 0; i < entries.length; i++) {
    var en = entries[i];
    assertAppInScope_(ss, auth, en.app, 'Bulk Import');
    if (locks[en.monthKey] && !auth.perms.approve_changes && !auth.perms.manage_users) {
      throw httpError_(403, 'Month ' + en.monthKey + ' is locked.');
    }
    var revLines = validateLineMap_(en.revLines, !!en.allowNegativeRevenue, 'revenue');
    var expLines = validateLineMap_(en.expLines, false, 'expense');
    writeMonthAppToSheet_(ss, en.monthKey, en.app, revLines, expLines, Number(en.headcount) || 0);
    bumpRecordVersion_(ss, en.monthKey + '|' + en.app, auth.name);
  }
  appendAudit_(ss, auth, 'BULK_IMPORT', 'Bulk Import', entries.length + ' entries', '', entries.map(function (e) { return e.monthKey + '/' + e.app; }).slice(0, 12).join(', '), reason, 'OK');
  return rebuildAndBroadcast_(auth.name, { count: entries.length });
}

function handleLineMgmt_(ss, auth, req) {
  assertPerm_(ss, auth, 'edit_data', 'Line Management');
  var monthKey = String(req.monthKey || '').trim();
  var kind = req.kind === 'rev' ? 'rev' : 'exp';
  if (req.action === 'addLine') {
    var lineName = String(req.lineName || '').trim();
    if (!lineName) throw httpError_(400, 'Line name is required.');
    ensureLineRowInMonth_(ss, monthKey, kind, lineName);
    appendAudit_(ss, auth, 'ADD_LINE', 'Monthly Data Entry', monthKey, '', lineName, String(req.reason || 'Added line item'), 'OK');
  } else if (req.action === 'renameLine') {
    var oldName = String(req.oldName || '').trim();
    var newName = String(req.newName || '').trim();
    if (!oldName || !newName) throw httpError_(400, 'Both old and new line names are required.');
    renameLineInSheet_(ss, monthKey, kind, oldName, newName);
    appendAudit_(ss, auth, 'RENAME_LINE', 'Monthly Data Entry', monthKey, oldName, newName, String(req.reason || 'Renamed line item'), 'OK');
  }
  return rebuildAndBroadcast_(auth.name, {});
}

function handleAppMgmt_(ss, auth, req) {
  assertAnyPerm_(ss, auth, ['manage_roles', 'manage_users', 'edit_data'], 'App Management');
  var appName = String(req.appName || '').trim();
  if (!appName) throw httpError_(400, 'App name is required.');
  var meta = readAppMeta_(ss);
  if (req.action === 'addApp') {
    if (APP_NAMES.indexOf(appName) < 0) APP_NAMES.push(appName);
    APP_NORM[na_(appName)] = appName;
    meta[appName] = { name: appName, retired: false, updatedAt: new Date().toISOString() };
    writeAppMeta_(ss, meta);
    appendAudit_(ss, auth, 'ADD_APP', 'Admin Data', appName, '', 'Active', String(req.reason || 'Added app'), 'OK');
  } else {
    meta[appName] = { name: appName, retired: !!req.retired, updatedAt: new Date().toISOString() };
    writeAppMeta_(ss, meta);
    appendAudit_(ss, auth, req.retired ? 'RETIRE_APP' : 'REACTIVATE_APP', 'Admin Data', appName, '', req.retired ? 'Retired (history kept)' : 'Active', String(req.reason || 'Status updated'), 'OK');
  }
  return rebuildAndBroadcast_(auth.name, { appMeta: meta });
}

function handleApprovalDecision_(ss, auth, req) {
  assertPerm_(ss, auth, 'approve_changes', 'Approvals');
  var id = String(req.id || '').trim();
  var comment = String(req.comment || '').trim();
  var list = readApprovals_(ss);
  var item = null;
  for (var i = 0; i < list.length; i++) if (list[i].id === id) { item = list[i]; break; }
  if (!item) throw httpError_(404, 'Approval item not found.');
  if (item.status !== 'Pending') throw httpError_(400, 'Item is already ' + item.status + '.');

  if (req.action === 'approveChange') {
    var next = JSON.parse(item.newJson || '{}');
    writeMonthAppToSheet_(ss, item.monthKey, item.app, next.revLines || {}, next.expLines || {}, next.headcount || 0);
    bumpRecordVersion_(ss, item.monthKey + '|' + item.app, auth.name);
    updateApprovalRow_(ss, item.rowIndex, 'Approved', auth.email, comment);
    appendAudit_(ss, auth, 'APPROVE', 'Approvals', item.monthKey + '|' + item.app, item.oldJson, item.newJson, comment || 'Approved change by ' + item.submittedBy, 'OK');
    return rebuildAndBroadcast_(auth.name, { approvalId: id, status: 'Approved' });
  } else {
    updateApprovalRow_(ss, item.rowIndex, 'Rejected', auth.email, comment || 'Rejected');
    appendAudit_(ss, auth, 'REJECT', 'Approvals', item.monthKey + '|' + item.app, item.submittedBy, comment, comment || 'Rejected change', 'OK');
    return { ok: true, approvalId: id, status: 'Rejected' };
  }
}

function handleToggleLock_(ss, auth, req) {
  assertAnyPerm_(ss, auth, ['approve_changes', 'delete_data', 'manage_users', 'manage_roles'], 'Month Locks');
  var monthKey = String(req.monthKey || '').trim();
  var locked = !!req.locked;
  var reason = String(req.reason || (locked ? 'Closed month locked' : 'Unlocked for edits')).trim();
  if (!monthKey) throw httpError_(400, 'Month key required.');
  setMonthLock_(ss, monthKey, locked, auth.email, reason);
  appendAudit_(ss, auth, locked ? 'LOCK_MONTH' : 'UNLOCK_MONTH', 'Month Locks', monthKey, '', locked ? 'Locked' : 'Unlocked', reason, 'OK');
  return { ok: true, locks: readLocksMap_(ss), updatedBy: auth.name };
}

function handleSaveMappingConfig_(ss, auth, req) {
  assertPerm_(ss, auth, 'manage_mapping', 'Overheads & Mapping');
  var cfg = readServerConfig_(ss, true);
  if (req.mapping && typeof req.mapping === 'object') cfg.mapping = req.mapping;
  if (req.allocate != null) cfg.allocate = !!req.allocate;
  if (req.allocBasis) cfg.allocBasis = String(req.allocBasis);
  if (req.mergeDiya != null) cfg.mergeDiya = !!req.mergeDiya;
  cfg.updatedBy = auth.email;
  cfg.updatedAt = new Date().toISOString();
  writeServerConfig_(ss, cfg);
  appendAudit_(ss, auth, 'SAVE_MAPPING', 'Overheads & Mapping', 'Defaults', '', JSON.stringify({ allocate: cfg.allocate, allocBasis: cfg.allocBasis, mergeDiya: cfg.mergeDiya, mappingCount: Object.keys(cfg.mapping || {}).length }), String(req.reason || 'Saved shared mapping defaults'), 'OK');
  return { ok: true, serverConfig: cfg, updatedBy: auth.name };
}

function handleUpdateServerConfig_(ss, auth, req) {
  assertPerm_(ss, auth, 'change_settings', 'Admin Settings');
  var cfg = readServerConfig_(ss, true);
  if (req.approvalsRequired != null) cfg.approvalsRequired = !!req.approvalsRequired;
  if (req.inactivityMinutes != null) cfg.inactivityMinutes = Math.max(5, Math.min(480, Number(req.inactivityMinutes) || 30));
  if (req.googleClientId != null) cfg.googleClientId = String(req.googleClientId).trim();
  if (req.allocate != null) cfg.allocate = !!req.allocate;
  if (req.allocBasis) cfg.allocBasis = String(req.allocBasis);
  if (req.mergeDiya != null) cfg.mergeDiya = !!req.mergeDiya;
  cfg.updatedBy = auth.email;
  cfg.updatedAt = new Date().toISOString();
  writeServerConfig_(ss, cfg);
  appendAudit_(ss, auth, 'UPDATE_SETTINGS', 'Admin Settings', 'ServerConfig', '', JSON.stringify({ approvalsRequired: cfg.approvalsRequired, inactivityMinutes: cfg.inactivityMinutes }), String(req.reason || 'Updated system settings'), 'OK');
  return { ok: true, serverConfig: cfg, updatedBy: auth.name };
}

function handleUserWrite_(ss, auth, req) {
  assertPerm_(ss, auth, 'manage_users', 'Users');
  var users = readUsers_(ss);
  var activeSuperAdmins = users.filter(function (u) { return u.role === 'Super Admin' && u.status === 'Active'; });
  var isSuperAdmin = auth.role === 'Super Admin' || !!auth.perms.manage_roles;

  if (req.action === 'inviteUser') {
    var email = String(req.email || '').trim().toLowerCase();
    var name = String(req.name || '').trim() || email.split('@')[0];
    var role = String(req.role || 'Viewer').trim();
    var scope = parseScope_(req.scope);
    if (!email || email.indexOf('@') < 1) throw httpError_(400, 'Valid email is required.');
    if ((role === 'Super Admin' || role === 'Admin') && !isSuperAdmin) {
      throw httpError_(403, 'Only a Super Admin can invite an Admin or Super Admin.');
    }
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].email).toLowerCase() === email) throw httpError_(409, 'User with this email already exists.');
    }
    appendUserRow_(ss, { email: email, name: name, role: role, scope: scope.join(','), status: 'Invited', lastLogin: '', createdBy: auth.email, sessionVersion: 1 });
    appendAudit_(ss, auth, 'INVITE_USER', 'Users', email, '', role + ' [' + scope.join(',') + ']', String(req.reason || 'Invited user'), 'OK');
    return { ok: true, users: readUsers_(ss) };
  }

  if (req.action === 'bulkUsers') {
    var emails = Array.isArray(req.emails) ? req.emails : [];
    var op = String(req.op || '');
    var changed = 0;
    emails.forEach(function (em) {
      var target = users.filter(function (u) { return String(u.email).toLowerCase() === String(em).toLowerCase(); })[0];
      if (!target) return;
      if ((target.role === 'Super Admin' || target.role === 'Admin') && !isSuperAdmin) return;
      if (target.role === 'Super Admin' && op === 'suspend' && activeSuperAdmins.length <= 1) return;
      if (op === 'suspend') { updateUserRow_(ss, target.rowIndex, { status: 'Suspended' }); changed++; }
      else if (op === 'reactivate') { updateUserRow_(ss, target.rowIndex, { status: 'Active' }); changed++; }
    });
    appendAudit_(ss, auth, 'BULK_USERS', 'Users', op, '', changed + ' updated', String(req.reason || 'Bulk user action'), 'OK');
    return { ok: true, users: readUsers_(ss) };
  }

  var targetEmail = String(req.email || '').trim().toLowerCase();
  var target = null;
  for (var j = 0; j < users.length; j++) {
    if (String(users[j].email).toLowerCase() === targetEmail) { target = users[j]; break; }
  }
  if (!target) throw httpError_(404, 'User not found.');
  if ((target.role === 'Super Admin' || target.role === 'Admin') && !isSuperAdmin && targetEmail !== auth.email) {
    throw httpError_(403, 'Admins cannot modify other Admins or Super Admins.');
  }

  if (req.action === 'removeUser') {
    if (target.role === 'Super Admin') {
      if (activeSuperAdmins.length <= 1) throw httpError_(400, 'Cannot remove the last active Super Admin.');
      if (!isSuperAdmin || targetEmail !== auth.email) throw httpError_(403, 'A Super Admin cannot be removed by someone else.');
    }
    deleteUserRow_(ss, target.rowIndex);
    appendAudit_(ss, auth, 'REMOVE_USER', 'Users', targetEmail, target.role, 'Removed', String(req.reason || 'Removed user'), 'OK');
    return { ok: true, users: readUsers_(ss) };
  }

  if (req.action === 'resetSession') {
    var nextSv = Number(target.sessionVersion || 1) + 1;
    updateUserRow_(ss, target.rowIndex, { sessionVersion: nextSv });
    appendAudit_(ss, auth, 'RESET_SESSION', 'Users', targetEmail, String(target.sessionVersion || 1), String(nextSv), 'Session invalidated', 'OK');
    return { ok: true, users: readUsers_(ss) };
  }

  // updateUser
  var nextRole = req.role ? String(req.role) : target.role;
  var nextStatus = req.status ? String(req.status) : target.status;
  var nextScope = req.scope != null ? parseScope_(req.scope).join(',') : target.scope;
  var nextName = req.name != null ? String(req.name).trim() : target.name;
  if ((nextRole === 'Super Admin' || nextRole === 'Admin') && !isSuperAdmin) {
    throw httpError_(403, 'Only a Super Admin can promote a user to Admin or Super Admin.');
  }
  if (target.role === 'Super Admin' && (nextRole !== 'Super Admin' || nextStatus === 'Suspended')) {
    if (activeSuperAdmins.length <= 1) throw httpError_(400, 'At least one active Super Admin must always exist.');
    if (targetEmail !== auth.email) throw httpError_(403, 'A Super Admin cannot be demoted or suspended by someone else.');
  }
  updateUserRow_(ss, target.rowIndex, { name: nextName, role: nextRole, scope: nextScope, status: nextStatus });
  appendAudit_(ss, auth, 'UPDATE_USER', 'Users', targetEmail, target.role + ' / ' + target.status, nextRole + ' / ' + nextStatus, String(req.reason || 'Updated user'), 'OK');
  return { ok: true, users: readUsers_(ss) };
}

function handleRoleWrite_(ss, auth, req) {
  assertPerm_(ss, auth, 'manage_roles', 'Roles & Permissions');
  var name = String(req.name || '').trim();
  if (!name) throw httpError_(400, 'Role name is required.');
  if (req.action === 'deleteRole') {
    if (['Super Admin', 'Admin', 'Editor', 'Viewer'].indexOf(name) >= 0) throw httpError_(400, 'Built-in roles cannot be deleted.');
    var users = readUsers_(ss);
    if (users.some(function (u) { return u.role === name; })) throw httpError_(400, 'Reassign users with this role before deleting.');
    deleteRoleRow_(ss, name);
    appendAudit_(ss, auth, 'DELETE_ROLE', 'Roles', name, 'Existed', 'Deleted', String(req.reason || 'Deleted custom role'), 'OK');
    return { ok: true, roles: readRoles_(ss) };
  }
  if (name === 'Super Admin') throw httpError_(400, 'Super Admin permissions are locked to preserve full recovery access.');
  var perms = {};
  PERM_KEYS.forEach(function (k) { perms[k] = !!(req.perms && req.perms[k]); });
  upsertRoleRow_(ss, name, perms);
  appendAudit_(ss, auth, 'SAVE_ROLE', 'Roles', name, '', JSON.stringify(perms), String(req.reason || 'Updated role matrix'), 'OK');
  return { ok: true, roles: readRoles_(ss) };
}

function handleCreateBackup_(ss, auth, req) {
  assertAnyPerm_(ss, auth, ['change_settings', 'manage_roles'], 'Backup');
  var info = createBackup_();
  appendAudit_(ss, auth, 'BACKUP', 'Backup', info.name, '', info.url, 'Manual backup triggered', 'OK');
  return { ok: true, backup: info };
}

function createBackup_() {
  var id = spreadsheetId_();
  var file = DriveApp.getFileById(id);
  var folders = DriveApp.getFoldersByName('Nithra P&L Backups');
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Nithra P&L Backups');
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd HHmm');
  var copy = file.makeCopy(file.getName() + ' — Backup ' + stamp, folder);
  return { id: copy.getId(), name: copy.getName(), url: copy.getUrl(), createdAt: new Date().toISOString() };
}

function installDailyBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'createBackup_') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('createBackup_').timeBased().everyDays(1).atHour(2).create();
  return { ok: true, message: 'Daily automatic backup scheduled between 2 AM and 3 AM.' };
}

/* ==========================================================================
   Sheet Write Helpers (Always locate columns & rows by header name)
   ========================================================================== */

function validateLineMap_(obj, allowNeg, kind) {
  var out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw httpError_(400, 'Invalid ' + kind + ' lines object.');
  Object.keys(obj).forEach(function (k) {
    var v = obj[k];
    if (v === '' || v == null) return;
    var n = Number(v);
    if (!isFinite(n)) throw httpError_(400, 'Invalid non-numeric value for ' + k);
    if (kind === 'revenue' && n < 0 && !allowNeg) throw httpError_(400, 'Negative revenue "' + k + '" requires Refund/Return flag.');
    if (kind === 'expense' && n < 0 && k !== 'Shared Overhead Allocation') throw httpError_(400, 'Expense "' + k + '" cannot be negative.');
    if (n !== 0) out[String(k).trim()] = round2_(n);
  });
  return out;
}

function currentMonthAppSnapshot_(ss, monthKey, app) {
  var data = parseWorkbook_().data;
  var m = data.months[monthKey];
  if (!m || !m.apps[app]) return { revenue: 0, expenses: 0, profit: 0, headcount: 0, revLines: {}, expLines: {} };
  return m.apps[app];
}

function findMonthSheet_(ss, monthKey) {
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName();
    if (isAdminTab_(name)) continue;
    var info = monthInfo_(name);
    if (info && info.key === monthKey) return sheets[i];
  }
  return null;
}

function writeMonthAppToSheet_(ss, monthKey, appName, revLines, expLines, headcount) {
  var sheet = findMonthSheet_(ss, monthKey);
  if (!sheet) throw httpError_(404, 'Month tab for ' + monthKey + ' not found. Create the month first.');
  var range = sheet.getDataRange();
  var rows = range.getValues();
  var headers = findHeaderRows_(rows);
  if (headers.length < 2) throw httpError_(400, sheet.getName() + ' does not have valid Income & Expenses "Particulars" headers.');

  writeBlockAppValues_(sheet, headers[0], appName, revLines, 'rev');
  // Re-read after potential row/col insertions in Income block
  rows = sheet.getDataRange().getValues();
  headers = findHeaderRows_(rows);
  writeBlockAppValues_(sheet, headers[1], appName, expLines, 'exp');

  // Update Profit / Loss and Per Employee row if present
  rows = sheet.getDataRange().getValues();
  headers = findHeaderRows_(rows);
  var incH = headerMap_(rows, headers[0]);
  var colIdx = incH.colByApp[appName];
  if (colIdx != null) {
    var col = colIdx + 1;
    var sumRev = round2_(sumObject_(revLines));
    var sumExp = round2_(sumObject_(expLines));
    var profit = round2_(sumRev - sumExp);
    for (var i = 0; i < rows.length; i++) {
      var lbl = na_(rows[i][incH.col]) || na_(rows[i][0]);
      if (lbl.indexOf('operational profit') === 0) sheet.getRange(i + 1, col).setValue(profit);
      else if (lbl === 'profit' || lbl === 'profit %') sheet.getRange(i + 1, col).setValue(sumRev ? round2_(profit / sumRev * 100) : 0);
      else if (lbl.indexOf('per employee revenue') === 0) {
        if (headcount > 0) sheet.getRange(i + 1, col).setFormula('=' + sheet.getRange(incTotalRow_(rows, headers[0]) + 1, col).getA1Notation() + '/' + Math.round(headcount));
        else sheet.getRange(i + 1, col).setValue(0);
      }
    }
  }
}

function incTotalRow_(rows, header) {
  for (var i = header.row + 1; i < rows.length; i++) {
    if (na_((rows[i] || [])[header.col]) === 'total') return i;
  }
  return header.row + 1;
}

function writeBlockAppValues_(sheet, header, appName, newLineMap, kind) {
  var rows = sheet.getDataRange().getValues();
  var h = headerMap_(rows, header);
  var appCol = h.colByApp[appName];
  if (appCol == null) {
    var insertCol = h.total != null ? h.total + 1 : sheet.getLastColumn() + 1;
    sheet.insertColumnBefore(insertCol);
    sheet.getRange(header.row + 1, insertCol).setValue(appName);
    rows = sheet.getDataRange().getValues();
    h = headerMap_(rows, header);
    appCol = h.colByApp[appName];
  }
  var totalRow = -1;
  var existingRowByCanon = {};
  var map = kind === 'rev' ? REV_MAP : EXP_MAP;
  for (var i = header.row + 1; i < rows.length; i++) {
    var rawLbl = (rows[i] || [])[header.col];
    if (rawLbl == null || String(rawLbl).trim() === '') continue;
    var n = na_(rawLbl);
    if (n === 'total') { totalRow = i; break; }
    if (n.indexOf('operational profit') === 0) { totalRow = i; break; }
    var canon = map[n] || String(rawLbl).trim();
    if (existingRowByCanon[canon] == null) existingRowByCanon[canon] = i;
  }
  // Ensure any new line keys are inserted above Total
  var keys = Object.keys(newLineMap || {});
  for (var k = 0; k < keys.length; k++) {
    var ln = keys[k];
    if (existingRowByCanon[ln] == null && totalRow >= 0) {
      sheet.insertRowBefore(totalRow + 1);
      sheet.getRange(totalRow + 1, header.col + 1).setValue(ln);
      existingRowByCanon[ln] = totalRow;
      totalRow++;
    }
  }
  rows = sheet.getDataRange().getValues();
  h = headerMap_(rows, header);
  appCol = h.colByApp[appName];
  totalRow = -1;
  var col1 = appCol + 1;
  var appTotal = 0;

  for (var r = header.row + 1; r < rows.length; r++) {
    var rl = (rows[r] || [])[header.col];
    if (rl == null || String(rl).trim() === '') continue;
    var nn = na_(rl);
    if (nn === 'total') { totalRow = r; break; }
    if (nn.indexOf('operational profit') === 0) break;
    var cc = map[nn] || String(rl).trim();
    var val = Number((newLineMap || {})[cc]) || 0;
    sheet.getRange(r + 1, col1).setValue(val ? round2_(val) : '');
    appTotal += val;
    if (h.total != null) {
      var rowSum = 0;
      Object.keys(h.map).forEach(function (ci) {
        if (Number(ci) === appCol) rowSum += val;
        else rowSum += num_(rows[r][ci]);
      });
      sheet.getRange(r + 1, h.total + 1).setValue(round2_(rowSum));
    }
  }
  if (totalRow >= 0) {
    sheet.getRange(totalRow + 1, col1).setValue(round2_(appTotal));
    if (h.total != null) {
      rows = sheet.getDataRange().getValues();
      var grand = 0;
      Object.keys(h.map).forEach(function (ci) { grand += num_(rows[totalRow][ci]); });
      sheet.getRange(totalRow + 1, h.total + 1).setValue(round2_(grand));
    }
  }
}

function ensureLineRowInMonth_(ss, monthKey, kind, lineName) {
  var sheet = findMonthSheet_(ss, monthKey);
  if (!sheet) throw httpError_(404, 'Month tab not found.');
  var rows = sheet.getDataRange().getValues();
  var headers = findHeaderRows_(rows);
  var h = headers[kind === 'rev' ? 0 : 1];
  for (var i = h.row + 1; i < rows.length; i++) {
    var n = na_((rows[i] || [])[h.col]);
    if (n === na_(lineName)) return;
    if (n === 'total') {
      sheet.insertRowBefore(i + 1);
      sheet.getRange(i + 1, h.col + 1).setValue(lineName);
      return;
    }
  }
}

function renameLineInSheet_(ss, monthKey, kind, oldName, newName) {
  var sheet = findMonthSheet_(ss, monthKey);
  if (!sheet) throw httpError_(404, 'Month tab not found.');
  var rows = sheet.getDataRange().getValues();
  var headers = findHeaderRows_(rows);
  var h = headers[kind === 'rev' ? 0 : 1];
  for (var i = h.row + 1; i < rows.length; i++) {
    var raw = String((rows[i] || [])[h.col] || '').trim();
    if (raw === oldName || na_(raw) === na_(oldName)) {
      sheet.getRange(i + 1, h.col + 1).setValue(newName);
      return;
    }
    if (na_(raw) === 'total') break;
  }
  throw httpError_(404, 'Line item "' + oldName + '" not found in ' + monthKey);
}

/* ==========================================================================
   Hidden Admin Tabs Storage (Users, Roles, AuditLog, RecycleBin, Locks, Approvals, Config, Versions)
   ========================================================================== */

function isAdminTab_(name) {
  var n = String(name || '');
  return Object.keys(ADMIN_TABS).some(function (k) { return ADMIN_TABS[k] === n; });
}

function getOrCreateHiddenSheet_(ss, name, headers) {
  var s = ss.getSheetByName(name);
  var created = false;
  if (!s) {
    s = ss.insertSheet(name);
    created = true;
  }
  try { if (!s.isSheetHidden()) s.hideSheet(); } catch (e) {}
  if (created || s.getLastRow() === 0) {
    s.getRange(1, 1, 1, headers.length).setValues([headers]);
    s.setFrozenRows(1);
  }
  return s;
}

function ensureAdminTabs_(ss) {
  var uSheet = getOrCreateHiddenSheet_(ss, ADMIN_TABS.users, ['Email', 'Name', 'Role', 'AppScope', 'Status', 'LastLogin', 'CreatedBy', 'SessionVersion']);
  if (uSheet.getLastRow() < 2) {
    var seedEmail = PropertiesService.getScriptProperties().getProperty('FIRST_SUPER_ADMIN') || '';
    if (!seedEmail) { try { seedEmail = Session.getEffectiveUser().getEmail() || ''; } catch (e) {} }
    if (seedEmail) {
      uSheet.appendRow([seedEmail.toLowerCase(), seedEmail.split('@')[0], 'Super Admin', '*', 'Active', '', 'system', 1]);
    }
  }
  var rSheet = getOrCreateHiddenSheet_(ss, ADMIN_TABS.roles, ['RoleName', 'PermissionsJson']);
  if (rSheet.getLastRow() < 2) {
    ['Super Admin', 'Admin', 'Editor', 'Viewer'].forEach(function (role) {
      rSheet.appendRow([role, JSON.stringify(defaultRolePerms_(role))]);
    });
  }
  getOrCreateHiddenSheet_(ss, ADMIN_TABS.audit, ['Timestamp', 'UserName', 'Email', 'Role', 'Action', 'Page', 'Target', 'OldValue', 'NewValue', 'Reason', 'Status']);
  getOrCreateHiddenSheet_(ss, ADMIN_TABS.recycle, ['Id', 'DeletedAt', 'ExpiresAt', 'DeletedBy', 'DeletedName', 'MonthKey', 'App', 'DataJson', 'Reason', 'RestoredAt', 'RestoredBy']);
  getOrCreateHiddenSheet_(ss, ADMIN_TABS.locks, ['MonthKey', 'Locked', 'LockedBy', 'LockedAt', 'Reason']);
  getOrCreateHiddenSheet_(ss, ADMIN_TABS.approvals, ['Id', 'CreatedAt', 'SubmittedBy', 'SubmittedName', 'MonthKey', 'App', 'Action', 'Status', 'OldJson', 'NewJson', 'Reason', 'ReviewedBy', 'ReviewedAt', 'Comment']);
  getOrCreateHiddenSheet_(ss, ADMIN_TABS.versions, ['RecordKey', 'Version', 'UpdatedBy', 'UpdatedAt']);
  var cSheet = getOrCreateHiddenSheet_(ss, ADMIN_TABS.config, ['Key', 'ValueJson']);
  if (cSheet.getLastRow() < 2) {
    cSheet.appendRow(['main', JSON.stringify({ mapping: {}, allocate: false, allocBasis: 'revenue', mergeDiya: false, approvalsRequired: false, inactivityMinutes: 30, googleClientId: '' })]);
  }
}

function defaultRolePerms_(role) {
  var p = {};
  PERM_KEYS.forEach(function (k) { p[k] = false; });
  p.view_dashboard = true;
  if (role === 'Super Admin') {
    PERM_KEYS.forEach(function (k) { if (k !== 'view_specific_only') p[k] = true; });
  } else if (role === 'Admin') {
    ['add_data', 'edit_data', 'delete_data', 'approve_changes', 'manage_mapping', 'manage_users', 'export_data', 'view_audit'].forEach(function (k) { p[k] = true; });
  } else if (role === 'Editor') {
    ['view_specific_only', 'add_data', 'edit_data', 'export_data'].forEach(function (k) { p[k] = true; });
  } else if (role === 'Viewer') {
    ['export_data'].forEach(function (k) { p[k] = true; });
  }
  return p;
}

function parseScope_(raw) {
  if (Array.isArray(raw)) {
    var a = raw.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return a.length ? a : ['*'];
  }
  var s = String(raw || '*').trim();
  if (!s || s === '*' || s.toLowerCase() === 'all' || s.toLowerCase() === 'all apps') return ['*'];
  var out = s.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  return out.length ? out : ['*'];
}

function readUsers_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.users);
  if (!s || s.getLastRow() < 2) return [];
  var rows = s.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    out.push({
      rowIndex: i + 1,
      email: String(rows[i][0]).trim().toLowerCase(),
      name: String(rows[i][1] || ''),
      role: String(rows[i][2] || 'Viewer'),
      scope: String(rows[i][3] || '*'),
      status: String(rows[i][4] || 'Active'),
      lastLogin: String(rows[i][5] || ''),
      createdBy: String(rows[i][6] || ''),
      sessionVersion: Number(rows[i][7] || 1)
    });
  }
  return out;
}

function appendUserRow_(ss, u) {
  var s = ss.getSheetByName(ADMIN_TABS.users);
  s.appendRow([u.email, u.name, u.role, u.scope, u.status, u.lastLogin, u.createdBy, u.sessionVersion || 1]);
}

function touchUserLogin_(ss, rowIndex, name, iso) {
  var s = ss.getSheetByName(ADMIN_TABS.users);
  if (!s) return;
  if (name) s.getRange(rowIndex, 2).setValue(name);
  if (s.getRange(rowIndex, 5).getValue() === 'Invited') s.getRange(rowIndex, 5).setValue('Active');
  s.getRange(rowIndex, 6).setValue(iso);
}

function updateUserRow_(ss, rowIndex, patch) {
  var s = ss.getSheetByName(ADMIN_TABS.users);
  if (patch.name != null) s.getRange(rowIndex, 2).setValue(patch.name);
  if (patch.role != null) s.getRange(rowIndex, 3).setValue(patch.role);
  if (patch.scope != null) s.getRange(rowIndex, 4).setValue(patch.scope);
  if (patch.status != null) s.getRange(rowIndex, 5).setValue(patch.status);
  if (patch.sessionVersion != null) s.getRange(rowIndex, 8).setValue(patch.sessionVersion);
}

function deleteUserRow_(ss, rowIndex) {
  ss.getSheetByName(ADMIN_TABS.users).deleteRow(rowIndex);
}

function readRoles_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.roles);
  if (!s || s.getLastRow() < 2) return [];
  var rows = s.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    var perms = {};
    try { perms = JSON.parse(rows[i][1] || '{}'); } catch (e) { perms = defaultRolePerms_(rows[i][0]); }
    out.push({ rowIndex: i + 1, name: String(rows[i][0]), perms: perms, builtIn: ['Super Admin', 'Admin', 'Editor', 'Viewer'].indexOf(String(rows[i][0])) >= 0 });
  }
  return out;
}

function upsertRoleRow_(ss, name, perms) {
  var s = ss.getSheetByName(ADMIN_TABS.roles);
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === name) {
      s.getRange(i + 1, 2).setValue(JSON.stringify(perms));
      return;
    }
  }
  s.appendRow([name, JSON.stringify(perms)]);
}

function deleteRoleRow_(ss, name) {
  var s = ss.getSheetByName(ADMIN_TABS.roles);
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === name) { s.deleteRow(i + 1); return; }
  }
}

function appendAudit_(ss, auth, action, page, target, oldVal, newVal, reason, status) {
  try {
    var s = ss.getSheetByName(ADMIN_TABS.audit);
    if (!s) return;
    s.appendRow([
      new Date().toISOString(),
      (auth && auth.name) || '',
      (auth && auth.email) || '',
      (auth && auth.role) || '',
      action || '',
      page || '',
      target || '',
      String(oldVal || '').slice(0, 1200),
      String(newVal || '').slice(0, 1200),
      String(reason || ''),
      status || 'OK'
    ]);
  } catch (e) {}
}

function readAuditLog_(ss, limit) {
  var s = ss.getSheetByName(ADMIN_TABS.audit);
  if (!s || s.getLastRow() < 2) return [];
  var rows = s.getDataRange().getValues();
  var out = [];
  for (var i = rows.length - 1; i >= 1 && out.length < (limit || 400); i--) {
    out.push({
      ts: String(rows[i][0] || ''), user: String(rows[i][1] || ''), email: String(rows[i][2] || ''),
      role: String(rows[i][3] || ''), action: String(rows[i][4] || ''), page: String(rows[i][5] || ''),
      target: String(rows[i][6] || ''), oldVal: String(rows[i][7] || ''), newVal: String(rows[i][8] || ''),
      reason: String(rows[i][9] || ''), status: String(rows[i][10] || 'OK')
    });
  }
  return out;
}

function appendRecycle_(ss, rec) {
  ss.getSheetByName(ADMIN_TABS.recycle).appendRow([rec.id, rec.deletedAt, rec.expiresAt, rec.deletedBy, rec.deletedName, rec.monthKey, rec.app, rec.dataJson, rec.reason, rec.restoredAt, rec.restoredBy]);
}

function readRecycleBin_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.recycle);
  if (!s || s.getLastRow() < 2) return [];
  var rows = s.getDataRange().getValues();
  var out = [];
  for (var i = rows.length - 1; i >= 1; i--) {
    out.push({
      rowIndex: i + 1, id: String(rows[i][0] || ''), deletedAt: String(rows[i][1] || ''),
      expiresAt: String(rows[i][2] || ''), deletedBy: String(rows[i][3] || ''), deletedName: String(rows[i][4] || ''),
      monthKey: String(rows[i][5] || ''), app: String(rows[i][6] || ''), dataJson: String(rows[i][7] || '{}'),
      reason: String(rows[i][8] || ''), restoredAt: String(rows[i][9] || ''), restoredBy: String(rows[i][10] || '')
    });
  }
  return out;
}

function markRecycleRestored_(ss, rowIndex, byEmail) {
  var s = ss.getSheetByName(ADMIN_TABS.recycle);
  s.getRange(rowIndex, 10).setValue(new Date().toISOString());
  s.getRange(rowIndex, 11).setValue(byEmail);
}

function readLocksMap_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.locks);
  if (!s || s.getLastRow() < 2) return {};
  var rows = s.getDataRange().getValues();
  var out = {};
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || '');
    if (k && rows[i][1] === true) out[k] = { lockedBy: String(rows[i][2] || ''), lockedAt: String(rows[i][3] || ''), reason: String(rows[i][4] || '') };
  }
  return out;
}

function setMonthLock_(ss, monthKey, locked, by, reason) {
  var s = ss.getSheetByName(ADMIN_TABS.locks);
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === monthKey) {
      s.getRange(i + 1, 2, 1, 4).setValues([[!!locked, by, new Date().toISOString(), reason]]);
      return;
    }
  }
  s.appendRow([monthKey, !!locked, by, new Date().toISOString(), reason]);
}

function appendApproval_(ss, a) {
  ss.getSheetByName(ADMIN_TABS.approvals).appendRow([a.id, a.createdAt, a.submittedBy, a.submittedName, a.monthKey, a.app, a.action, a.status, a.oldJson, a.newJson, a.reason, a.reviewedBy, a.reviewedAt, a.comment]);
}

function readApprovals_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.approvals);
  if (!s || s.getLastRow() < 2) return [];
  var rows = s.getDataRange().getValues();
  var out = [];
  for (var i = rows.length - 1; i >= 1; i--) {
    out.push({
      rowIndex: i + 1, id: String(rows[i][0] || ''), createdAt: String(rows[i][1] || ''),
      submittedBy: String(rows[i][2] || ''), submittedName: String(rows[i][3] || ''),
      monthKey: String(rows[i][4] || ''), app: String(rows[i][5] || ''), action: String(rows[i][6] || ''),
      status: String(rows[i][7] || 'Pending'), oldJson: String(rows[i][8] || '{}'), newJson: String(rows[i][9] || '{}'),
      reason: String(rows[i][10] || ''), reviewedBy: String(rows[i][11] || ''), reviewedAt: String(rows[i][12] || ''), comment: String(rows[i][13] || '')
    });
  }
  return out;
}

function updateApprovalRow_(ss, rowIndex, status, by, comment) {
  var s = ss.getSheetByName(ADMIN_TABS.approvals);
  s.getRange(rowIndex, 8).setValue(status);
  s.getRange(rowIndex, 12).setValue(by);
  s.getRange(rowIndex, 13).setValue(new Date().toISOString());
  s.getRange(rowIndex, 14).setValue(comment || '');
}

function readRecordVersionsMap_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.versions);
  if (!s || s.getLastRow() < 2) return {};
  var rows = s.getDataRange().getValues();
  var out = {};
  for (var i = 1; i < rows.length; i++) {
    out[String(rows[i][0])] = { version: Number(rows[i][1] || 1), updatedBy: String(rows[i][2] || ''), updatedAt: String(rows[i][3] || '') };
  }
  return out;
}

function getRecordVersion_(ss, key) {
  var map = readRecordVersionsMap_(ss);
  return map[key] || { version: 1, updatedBy: '', updatedAt: '' };
}

function bumpRecordVersion_(ss, key, by) {
  var s = ss.getSheetByName(ADMIN_TABS.versions);
  var rows = s.getDataRange().getValues();
  var iso = new Date().toISOString();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === key) {
      var next = Number(rows[i][1] || 1) + 1;
      s.getRange(i + 1, 2, 1, 3).setValues([[next, by, iso]]);
      return next;
    }
  }
  s.appendRow([key, 2, by, iso]);
  return 2;
}

function readServerConfig_(ss, full) {
  var s = ss.getSheetByName(ADMIN_TABS.config);
  var base = { mapping: {}, allocate: false, allocBasis: 'revenue', mergeDiya: false, approvalsRequired: false, inactivityMinutes: 30, googleClientId: '' };
  if (!s || s.getLastRow() < 2) return base;
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === 'main') {
      try { Object.assign(base, JSON.parse(rows[i][1] || '{}')); } catch (e) {}
      break;
    }
  }
  if (!full) { delete base.updatedBy; }
  return base;
}

function writeServerConfig_(ss, cfg) {
  var s = ss.getSheetByName(ADMIN_TABS.config);
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === 'main') {
      s.getRange(i + 1, 2).setValue(JSON.stringify(cfg));
      return;
    }
  }
  s.appendRow(['main', JSON.stringify(cfg)]);
}

function readAppMeta_(ss) {
  var s = ss.getSheetByName(ADMIN_TABS.config);
  if (!s || s.getLastRow() < 2) return {};
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === 'appMeta') {
      try { return JSON.parse(rows[i][1] || '{}'); } catch (e) {}
    }
  }
  return {};
}

function writeAppMeta_(ss, meta) {
  var s = ss.getSheetByName(ADMIN_TABS.config);
  var rows = s.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === 'appMeta') { s.getRange(i + 1, 2).setValue(JSON.stringify(meta)); return; }
  }
  s.appendRow(['appMeta', JSON.stringify(meta)]);
}

function getLastModifiedBy_() {
  try { return CacheService.getScriptCache().get(CACHE_PREFIX + 'by') || ''; } catch (e) { return ''; }
}

function rebuildAndBroadcast_(updatedByName, extra) {
  clearCache();
  try { CacheService.getScriptCache().put(CACHE_PREFIX + 'by', String(updatedByName || ''), 300); } catch (e) {}
  var fresh = apiPayload_(true);
  var out = { ok: true, version: fresh.version, lastUpdated: fresh.lastUpdated, updatedBy: updatedByName };
  Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
  return out;
}

/* ==========================================================================
   Version + cache (existing chunked read cache)
   ========================================================================== */

function apiVersion_(p) {
  var info = currentVersion_();
  var cached = cacheGet_();
  return {
    ok: true,
    version: info.version,
    lastUpdated: info.lastUpdated,
    cached: !!(cached && cached.version === info.version),
    months: cached && cached.data ? Object.keys(cached.data.months || {}).length : null,
    warnings: cached && cached.warnings ? cached.warnings.length : null
  };
}

function apiPayload_(force) {
  var info = currentVersion_();
  var cached = cacheGet_();
  if (!force && cached && cached.version === info.version && cached.data) return cached;

  var parsed = parseWorkbook_();
  parsed.data.meta.version = info.version;
  parsed.data.meta.generatedAt = new Date().toISOString();
  parsed.data.meta.sourceFile = info.name || 'Google Sheet';
  var payload = {
    ok: true,
    version: info.version,
    lastUpdated: info.lastUpdated,
    warnings: parsed.warnings,
    data: parsed.data
  };
  cachePut_(payload);
  return payload;
}

function currentVersion_() {
  var id = spreadsheetId_();
  try {
    var file = DriveApp.getFileById(id);
    var updated = file.getLastUpdated();
    return { version: 'sheet-' + updated.getTime(), lastUpdated: updated.toISOString(), name: file.getName() };
  } catch (e) {
    try {
      var ss = SpreadsheetApp.openById(id);
      var sig = ss.getSheets().map(function (s) {
        return s.getName() + ':' + s.getLastRow() + ':' + s.getLastColumn();
      }).join('|');
      return { version: 'sheet-' + md5_(sig), lastUpdated: new Date().toISOString(), name: ss.getName() };
    } catch (e2) {
      return { version: 'sheet-unknown', lastUpdated: new Date().toISOString(), name: 'Google Sheet' };
    }
  }
}

function cacheGet_() {
  try {
    var cache = CacheService.getScriptCache();
    var n = Number(cache.get(CACHE_PREFIX + 'n') || 0);
    if (!n || n < 1 || n > 40) return null;
    var parts = [];
    for (var i = 0; i < n; i++) {
      var part = cache.get(CACHE_PREFIX + i);
      if (part == null) return null;
      parts.push(part);
    }
    var payload = JSON.parse(parts.join(''));
    if (!payload || !payload.data || !payload.data.months) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function cachePut_(payload) {
  try {
    var cache = CacheService.getScriptCache();
    var json = JSON.stringify(payload);
    var n = Math.ceil(json.length / CACHE_CHUNK);
    var map = {};
    for (var i = 0; i < n; i++) {
      map[CACHE_PREFIX + i] = json.substring(i * CACHE_CHUNK, (i + 1) * CACHE_CHUNK);
    }
    map[CACHE_PREFIX + 'n'] = String(n);
    cache.putAll(map, CACHE_TTL);
  } catch (e) {
    Logger.log('Cache write failed: ' + e);
  }
}

function clearCache() {
  var cache = CacheService.getScriptCache();
  var keys = [CACHE_PREFIX + 'n'];
  for (var i = 0; i < 40; i++) keys.push(CACHE_PREFIX + i);
  cache.removeAll(keys);
  return { ok: true, message: 'Cache cleared' };
}

/* ==========================================================================
   Workbook parser (Reads monthly tabs; ignores hidden admin tabs)
   ========================================================================== */

function parseWorkbook_() {
  var id = spreadsheetId_();
  var ss = SpreadsheetApp.openById(id);
  var warnings = [];
  var months = {};
  var monthMeta = [];
  var rideBaseline = [];
  var rideSheet = null;

  ss.getSheets().forEach(function (sheet) {
    var name = sheet.getName();
    if (isAdminTab_(name)) return;
    var info = monthInfo_(name);
    if (!info) {
      if (na_(name) === 'ride') rideSheet = sheet;
      return;
    }
    var range = sheet.getDataRange();
    var rows = range.getValues();
    var formulas = range.getFormulas();
    var headers = findHeaderRows_(rows);
    if (headers.length < 2) {
      warnings.push(name + ': could not find both Income and Expenses "Particulars" headers — skipped');
      return;
    }
    var incHeader = headerMap_(rows, headers[0]);
    var expHeader = headerMap_(rows, headers[1]);
    var inc = parseBlock_(rows, incHeader, 'rev', name, warnings);
    var exp = parseBlock_(rows, expHeader, 'exp', name, warnings);

    var hcInfo = headcount_(rows, formulas, incHeader, inc.lines, warnings);
    var apps = {};
    var sumRevenue = 0, sumExpenses = 0;

    APP_NAMES.forEach(function (app) {
      var present = incHeader.colByApp[app] != null;
      var revLines = inc.lines[app] || {};
      var expLines = exp.lines[app] || {};
      var revenue = round2_(sumObject_(revLines));
      var expenses = round2_(sumObject_(expLines));
      var profit = round2_(revenue - expenses);

      if (!present && app !== 'Other Revenue') {
        warnings.push(name + ': ' + app + ' column missing — treated as 0');
      }
      if (inc.totalRow >= 0 && present) {
        var sheetRevenue = num_(rows[inc.totalRow][incHeader.colByApp[app]]);
        if (Math.abs(revenue - sheetRevenue) > 1) {
          warnings.push(name + '/' + app + ': revenue lines ' + revenue.toFixed(2) + ' vs Total ' + sheetRevenue.toFixed(2));
        }
      }
      if (exp.totalRow >= 0 && expHeader.colByApp[app] != null) {
        var sheetExpense = num_(rows[exp.totalRow][expHeader.colByApp[app]]);
        if (Math.abs(expenses - sheetExpense) > 1) {
          warnings.push(name + '/' + app + ': expense lines ' + expenses.toFixed(2) + ' vs Total ' + sheetExpense.toFixed(2));
        }
      }
      if (revenue === 0 && expenses > 0 && app !== 'Other Revenue') {
        warnings.push(name + '/' + app + ': zero revenue with expenses');
      }

      sumRevenue += revenue;
      sumExpenses += expenses;
      apps[app] = {
        revenue: revenue,
        expenses: expenses,
        profit: profit,
        profitPct: revenue ? round2_(profit / revenue * 100) : null,
        headcount: hcInfo.hc[app] || 0,
        revLines: roundMap_(revLines),
        expLines: roundMap_(expLines),
        columnMissing: !present
      };
    });

    var totalRevenue = inc.total != null ? round2_(inc.total) : round2_(sumRevenue);
    var totalExpenses = exp.total != null ? round2_(exp.total) : round2_(sumExpenses);
    if (Math.abs(totalRevenue - sumRevenue) > 1) {
      warnings.push(name + ': Total revenue ' + totalRevenue.toFixed(2) + ' vs sum apps ' + round2_(sumRevenue).toFixed(2));
    }
    if (Math.abs(totalExpenses - sumExpenses) > 1) {
      warnings.push(name + ': Total expenses ' + totalExpenses.toFixed(2) + ' vs sum apps ' + round2_(sumExpenses).toFixed(2));
    }
    var profit = round2_(totalRevenue - totalExpenses);
    months[info.key] = {
      label: info.label,
      sheet: name,
      days: info.days,
      totalRevenue: totalRevenue,
      totalExpenses: totalExpenses,
      netProfit: profit,
      profitPct: totalRevenue ? round2_(profit / totalRevenue * 100) : null,
      totalHeadcount: hcInfo.total || sumObject_(hcInfo.hc),
      apps: apps
    };
    monthMeta.push({ key: info.key, label: info.label, sheet: name, days: info.days });
  });

  if (!monthMeta.length) {
    throw new Error('No month tabs were recognised. Expected tabs named like Apr-26, May-26, June-26 …');
  }
  monthMeta.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });

  if (rideSheet) {
    try {
      var rideRows = rideSheet.getDataRange().getValues();
      var labels = ['Jan-26', 'Feb-26', 'Mar-26'];
      for (var ci = 1; ci <= 3; ci++) {
        var rev = num_((rideRows[4] || [])[ci]);
        var exp = num_((rideRows[67] || [])[ci]);
        if (rev || exp) {
          rideBaseline.push({
            label: labels[ci - 1],
            revenue: rev,
            expenses: exp,
            profit: round2_(rev - exp),
            profitPct: rev ? round2_((rev - exp) / rev * 100) : null
          });
        }
      }
    } catch (e) {
      warnings.push('Ride baseline could not be read: ' + e);
    }
  }

  var keys = Object.keys(months).sort();
  var latestFy = fyOf_(keys[keys.length - 1]);
  var ytd = { revenue: 0, expenses: 0 };
  keys.forEach(function (k) {
    if (fyOf_(k) !== latestFy) return;
    ytd.revenue += months[k].totalRevenue;
    ytd.expenses += months[k].totalExpenses;
  });
  ytd.revenue = round2_(ytd.revenue);
  ytd.expenses = round2_(ytd.expenses);
  ytd.profit = round2_(ytd.revenue - ytd.expenses);
  ytd.profitPct = ytd.revenue ? round2_(ytd.profit / ytd.revenue * 100) : null;

  var allMap = {};
  monthMeta.forEach(function (m) {
    var fy = fyOf_(m.key);
    fyMonths_(fy).forEach(function (k) {
      if (!allMap[k]) {
        var p = k.split('-');
        var mm = Number(p[1]);
        var yy = Number(p[0]);
        allMap[k] = {
          key: k,
          label: MONTH_LABELS[mm - 1] + '-' + String(yy).slice(2),
          days: new Date(yy, mm, 0).getDate(),
          reported: false
        };
      }
    });
    allMap[m.key].reported = true;
  });
  var allMonths = Object.keys(allMap).sort().map(function (k) { return allMap[k]; });

  var hasReference = REFERENCE_MONTHS.every(function (k) { return !!months[k]; });
  var meta = {
    title: 'App-wise Profit & Loss Comparison',
    company: 'Nithra',
    fy: latestFy,
    currency: 'INR',
    version: 'pending',
    generatedAt: new Date().toISOString(),
    sourceFile: 'Google Sheet',
    apps: APP_NAMES.slice(),
    revLines: REV_NAMES.slice(),
    expLines: EXP_NAMES.slice(),
    months: monthMeta,
    allMonths: allMonths,
    checks: hasReference ? REFERENCE_CHECKS : null
  };

  var missingNcs = keys.filter(function (k) {
    var a = months[k].apps['NCS'];
    return a && a.columnMissing;
  });
  if (missingNcs.length) {
    warnings.unshift('NCS column is missing in ' + missingNcs.length + ' reported month(s): ' +
      missingNcs.map(function (k) { return months[k].label; }).join(', ') +
      '. Missing months are treated as 0 and flagged.');
  }
  if (months['2026-08']) {
    warnings.unshift('Aug-26: the "Diya Stores-Retails" row is mapped by column (Diya Store Retail), not by its label. Verify that this is the intended app.');
  }

  warnings = unique_(warnings);
  var data = {
    meta: meta,
    months: months,
    ytd: ytd,
    rideBaseline: rideBaseline,
    warnings: warnings
  };
  return { data: data, warnings: warnings };
}

function findHeaderRows_(rows) {
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i] || [];
    var limit = Math.min(row.length, 4);
    for (var c = 0; c < limit; c++) {
      if (na_(row[c]) === 'particulars') {
        out.push({ row: i, col: c });
        break;
      }
    }
  }
  return out;
}

function headerMap_(rows, header) {
  var row = rows[header.row] || [];
  var map = {};
  var colByApp = {};
  var total = null;
  for (var c = 0; c < row.length; c++) {
    var n = na_(row[c]);
    if (!n) continue;
    if (n === 'total') {
      total = c;
    } else if (APP_NORM[n]) {
      map[c] = APP_NORM[n];
      colByApp[APP_NORM[n]] = c;
    }
  }
  return { row: header.row, col: header.col, map: map, colByApp: colByApp, total: total, totalRow: -1 };
}

function parseBlock_(rows, header, kind, sheetName, warnings) {
  var lines = {};
  var total = null;
  var totalRow = -1;
  for (var i = header.row + 1; i < rows.length; i++) {
    var row = rows[i] || [];
    var raw = row[header.col];
    if (raw == null || String(raw).trim() === '') continue;
    var n = na_(raw);
    if (n === 'total') {
      totalRow = i;
      total = header.total != null ? num_(row[header.total]) : null;
      break;
    }
    if (n.indexOf('operational profit') === 0) break;
    var canon = kind === 'rev' ? REV_MAP[n] : EXP_MAP[n];
    if (!canon) {
      canon = String(raw).trim();
      if (warnings.length < 60) {
        warnings.push(sheetName + ': unmapped ' + (kind === 'rev' ? 'revenue' : 'expense') + ' line "' + canon + '"');
      }
    }
    Object.keys(header.map).forEach(function (c) {
      var app = header.map[c];
      var v = num_(row[c]);
      if (!v) return;
      if (!lines[app]) lines[app] = {};
      lines[app][canon] = round2_((lines[app][canon] || 0) + v);
    });
  }
  if (total == null) {
    total = round2_(Object.keys(lines).reduce(function (acc, app) {
      return acc + sumObject_(lines[app]);
    }, 0));
  }
  header.totalRow = totalRow;
  return { lines: lines, total: total, totalRow: totalRow };
}

function headcount_(rows, formulas, header, incLines, warnings) {
  var hc = {};
  var total = null;
  var labelCol = header && header.col != null ? header.col : 0;
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i] || [];
    var rowLabel = na_(row[labelCol]) || na_(row[0]);
    if (rowLabel.indexOf('per employee revenue') !== 0) continue;
    Object.keys(header.map).forEach(function (c) {
      var app = header.map[c];
      var formula = String((formulas[i] || [])[c] || '');
      var match = /\/\s*([0-9.]+)\s*$/.exec(formula);
      if (match) {
        hc[app] = Math.round(parseFloat(match[1]));
      } else {
        var per = num_(row[c]);
        var revenue = incLines[app] ? sumObject_(incLines[app]) : 0;
        if (per > 0 && revenue > 0) hc[app] = Math.round(revenue / per);
      }
    });
    if (header.total != null) {
      var totalFormula = String((formulas[i] || [])[header.total] || '');
      var totalMatch = /\/\s*([0-9.]+)\s*$/.exec(totalFormula);
      if (totalMatch) total = Math.round(parseFloat(totalMatch[1]));
    }
    break;
  }
  if (!total) total = sumObject_(hc);
  return { hc: hc, total: total };
}

/* ==========================================================================
   Helpers & Setup Utilities
   ========================================================================== */

function spreadsheetId_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return id || DEFAULT_SPREADSHEET_ID;
}

function na_(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function num_(value) {
  if (typeof value === 'number' && isFinite(value)) return value;
  if (value == null || value === '') return 0;
  var n = Number(String(value).replace(/[,\s₹]/g, ''));
  return isFinite(n) ? n : 0;
}

function round2_(value) { return Math.round((Number(value) || 0) * 100) / 100; }

function roundMap_(obj) {
  var out = {};
  Object.keys(obj || {}).forEach(function (k) {
    var v = round2_(obj[k]);
    if (v) out[k] = v;
  });
  return out;
}

function sumObject_(obj) {
  return Object.keys(obj || {}).reduce(function (acc, k) { return acc + (Number(obj[k]) || 0); }, 0);
}

function unique_(arr) {
  var seen = {};
  return arr.filter(function (x) {
    var key = String(x);
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function monthInfo_(name) {
  var m = /^([A-Za-z]+)[\s\-_\/]*(\d{2,4})$/.exec(String(name || '').trim());
  if (!m) return null;
  var mon = MONTH_INDEX[m[1].toLowerCase().slice(0, 3)];
  if (!mon) return null;
  var year = Number(m[2]);
  if (year < 100) year += 2000;
  if (year < 2000 || year > 2100) return null;
  return {
    key: year + '-' + ('0' + mon).slice(-2),
    label: MONTH_LABELS[mon - 1] + '-' + String(year).slice(2),
    days: new Date(year, mon, 0).getDate()
  };
}

function fyOf_(key) {
  var p = String(key).split('-');
  var y = Number(p[0]);
  var m = Number(p[1]);
  var start = m >= 4 ? y : y - 1;
  return 'FY ' + String(start).slice(2) + '-' + String(start + 1).slice(2);
}

function fyMonths_(fy) {
  var m = /^FY\s*(\d{2})-(\d{2})$/.exec(fy || '');
  if (!m) return [];
  var start = 2000 + Number(m[1]);
  var order = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  var out = [];
  for (var i = 0; i < order.length; i++) {
    var y = i < 9 ? start : start + 1;
    out.push(y + '-' + ('0' + order[i]).slice(-2));
  }
  return out;
}

function md5_(text) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(text), Utilities.Charset.UTF_8);
  return digest.map(function (b) {
    var v = b & 255;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function setupCheck() {
  var ss = SpreadsheetApp.openById(spreadsheetId_());
  ensureAdminTabs_(ss);
  var props = PropertiesService.getScriptProperties();
  var payload = apiPayload_(true);
  var result = {
    spreadsheetId: spreadsheetId_(),
    googleClientIdConfigured: !!(props.getProperty('GOOGLE_CLIENT_ID') || readServerConfig_(ss, false).googleClientId),
    usersCount: readUsers_(ss).length,
    rolesCount: readRoles_(ss).length,
    months: Object.keys(payload.data.months || {}),
    ytd: payload.data.ytd,
    warningsCount: payload.warnings.length
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
