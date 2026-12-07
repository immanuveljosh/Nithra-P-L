/* ==========================================================================
   Nithra — App-wise Profit & Loss Dashboard
   Self-contained front-end. Data snapshot + optional Google Apps Script live API.
   ========================================================================== */
(function () {
'use strict';

/* --------------------------------------------------------------------------
   0. Constants
   -------------------------------------------------------------------------- */
const APPS = [
  'Tamil Job','Tamil Matrimony','Nithra Tamil Calendar','Telugu Job','Homam',
  'Nithra People','Diya Store','Diya Store Retail','NCS','Nithra Ride',
  'Nithra Bhoomi','Other Revenue'
];
const OPERATING_APPS = APPS.filter(a => a !== 'Other Revenue');
const OTHER = 'Other Revenue';
const REV_LINES = [
  'Services Revenue','PDF Sales','Astrology','VDO-AI','Magic Bid','Appilovin',
  'Unity Ads','Google Ads Remove','Any Mind / Any Manager','Diya Retail',
  'Diya Online / COD','Book Sales'
];
const EXP_LINES = [
  'Salary','Inter Team Salary','Incentive','Camp','FB Ads','Google Ads','Other Ads',
  'WhatsApp Ads','MSG-91','Promotion','Data Purchase','Depreciation','Google Cloud',
  'Rent','Franchise Commission','Staff Welfare','GST Filing','Pooja','Mobile Recharge',
  'Printing & Stationery','Travel','Mobile Repair','Mobile Accessories','Membership',
  'Staff Seminar','Staff Training','Flock','Adobe CC','Software License',
  'Application Development','SMS Charges','Office R/M','Office Exp','Function',
  'Electrical Repair','Computer Repair','Vehicle Fuel','Computer Accessories',
  'Payment Gateway','Internet Charges','Ennaxa Astrology','EB Charges',
  'Developer Salary','Consulting Fees','Commission Charges','Homam Iyer','Homam General',
  'AWS','Book Purchased','Freight','Postal','Vehicle Maintenance','Vehicle Insurance',
  'Ride Insurance','Purchase of Biometric','Diya Return','Purchase of Materials',
  'Staff Insurance','Staff Medical','Laptop Rent','Bank Charges','Bank Interest','Stock Interest'
];
const APP_COLORS = {
  'Tamil Job':'#2563eb', 'Tamil Matrimony':'#db2777', 'Nithra Tamil Calendar':'#7c3aed',
  'Telugu Job':'#0891b2', 'Homam':'#ea580c', 'Nithra People':'#16a34a',
  'Diya Store':'#ca8a04', 'Diya Store Retail':'#a16207', 'NCS':'#64748b',
  'Nithra Ride':'#dc2626', 'Nithra Bhoomi':'#0d9488', 'Other Revenue':'#94a3b8',
  'Shared Overheads':'#94a3b8'
};
const GROUP_COLORS = {
  'Salary':'#2563eb','Ads':'#db2777','Camp':'#ea580c','Software/Cloud':'#0891b2',
  'Office':'#7c3aed','Other':'#94a3b8'
};
const SHORT = {
  'Tamil Job':'Tamil Job','Tamil Matrimony':'Matrimony','Nithra Tamil Calendar':'Tamil Cal.',
  'Telugu Job':'Telugu Job','Homam':'Homam','Nithra People':'Nithra People',
  'Diya Store':'Diya Store','Diya Store Retail':'Diya Retail','NCS':'NCS',
  'Nithra Ride':'Nithra Ride','Nithra Bhoomi':'Bhoomi','Other Revenue':'Shared OH'
};
const EXP_GROUP_MAP = (() => {
  const g = {
    'Salary':['Salary','Inter Team Salary','Incentive','Developer Salary','Consulting Fees','Staff Welfare','Staff Seminar','Staff Training','Staff Medical'],
    'Ads':['FB Ads','Google Ads','Other Ads','WhatsApp Ads','MSG-91','Promotion','Data Purchase'],
    'Camp':['Camp'],
    'Software/Cloud':['AWS','Google Cloud','Software License','Adobe CC','Application Development','Flock','Membership','SMS Charges','Payment Gateway','Internet Charges','Laptop Rent'],
    'Office':['Rent','Office Exp','Office R/M','EB Charges','Electrical Repair','Computer Repair','Computer Accessories','Printing & Stationery','Mobile Recharge','Mobile Repair','Mobile Accessories','Travel','Vehicle Fuel','Vehicle Maintenance','Vehicle Insurance','Ride Insurance','Pooja','GST Filing','Bank Charges','Function']
  };
  const out = {};
  Object.keys(g).forEach(k => g[k].forEach(l => out[l] = k));
  return out;
})();
const GROUPS = ['Salary','Ads','Camp','Software/Cloud','Office','Other'];
const PAGE_DEFS = [
  { id:'overview', name:'Overview', icon:'grid', group:'Analyse' },
  { id:'compare', name:'App Comparison', icon:'compare', group:'Analyse' },
  { id:'apps', name:'App Details', icon:'apps', group:'Analyse' },
  { id:'trends', name:'Monthly / Weekly Trends', icon:'trend', group:'Analyse' },
  { id:'yoy', name:'Year-over-Year', icon:'compare', group:'Analyse' },
  { id:'revenue', name:'Revenue', icon:'revenue', group:'Breakdown' },
  { id:'expenses', name:'Expenses', icon:'expenses', group:'Breakdown' },
  { id:'pnl', name:'Profit & Loss', icon:'pnl', group:'Breakdown' },
  { id:'overheads', name:'Overheads & Mapping', icon:'overhead', group:'Configure' },
  { id:'quality', name:'Data Quality', icon:'quality', group:'Configure' },
  { id:'settings', name:'Settings', icon:'settings', group:'Configure' },
  { id:'admin-data', name:'Monthly Data Entry', icon:'table', group:'Admin', reqPerms:['add_data','edit_data','delete_data'] },
  { id:'admin-approvals', name:'Approvals', icon:'check', group:'Admin', reqPerms:['approve_changes','add_data','edit_data'] },
  { id:'admin-users', name:'Users', icon:'users', group:'Admin', reqPerms:['manage_users'] },
  { id:'admin-roles', name:'Roles & Permissions', icon:'lock', group:'Admin', reqPerms:['manage_roles'] },
  { id:'admin-audit', name:'Audit Log', icon:'audit', group:'Admin', reqPerms:['view_audit'] },
  { id:'admin-settings', name:'Admin Settings', icon:'shield', group:'Admin', reqPerms:['change_settings','manage_mapping','manage_roles','approve_changes'] }
];
const PAGE_TITLES = {
  overview:'Overview', compare:'App Comparison', apps:'App Details',
  trends:'Monthly / Weekly Trends', yoy:'Year-over-Year',
  revenue:'Revenue', expenses:'Expenses',
  pnl:'Profit & Loss', overheads:'Overheads & Mapping', quality:'Data Quality',
  settings:'Settings',
  'admin-data':'Monthly Data Entry & Import',
  'admin-approvals':'Pending Approvals',
  'admin-users':'User Management',
  'admin-roles':'Roles & Permissions',
  'admin-audit':'Audit Log',
  'admin-settings':'Admin & Server Settings',
  'no-permission':'No Permission'
};
const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const LS = {
  state:'nitra_pl_state_v2', mapping:'nitra_pl_mapping_v2', lastGood:'nitra_pl_lastgood_v2',
  connection:'nitra_pl_connection_v2', theme:'nitra_theme', page:'nitra_pl_page_v2',
  session:'nitra_pl_session_v2', demoRbac:'nitra_pl_demo_rbac_v2'
};

/* --------------------------------------------------------------------------
   1. Icons & tiny helpers
   -------------------------------------------------------------------------- */
const ICON_PATHS = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  compare:'<path d="M6 20V10M12 20V4M18 20v-6"/><path d="M3 20h18"/>',
  apps:'<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
  trend:'<path d="M3 17l6-6 4 4 8-9"/><path d="M21 6h-5M21 6v5"/>',
  revenue:'<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  expenses:'<path d="M3 7h18M3 12h18M3 17h10"/><path d="M17 15l3 3-3 3"/>',
  pnl:'<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-8"/>',
  overhead:'<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 12l9 5 9-5"/><path d="M3 16l9 5 9-5"/>',
  quality:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  refresh:'<path d="M20 11a8 8 0 1 0-2.3 6.7"/><path d="M20 4v7h-7"/>',
  printer:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  moon:'<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  chevron:'<path d="M6 9l6 6 6-6"/>',
  layers:'<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  filter:'<path d="M3 5h18l-7 8v6l-4 2v-8L3 5z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  download:'<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  arrowUp:'<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrowDown:'<path d="M12 5v14M19 12l-7 7-7-7"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  spark:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4a2 2 0 0 0 0 4h1M17 6h3a2 2 0 0 1 0 4h-1"/>',
  alert:'<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  check:'<path d="M20 6L9 17l-5-5"/>',
  upload:'<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M5 20h14"/>',
  link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
  lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  external:'<path d="M14 3h7v7M21 3l-9 9"/><path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
  table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11M15 9v11"/>',
  wallet:'<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7H5"/><path d="M16 14h.01"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M17 5.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  percent:'<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  chart:'<path d="M3 3v18h18"/><path d="M7 14l3-4 4 3 5-7"/>',
  shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  audit:'<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>'
};
function icon(name, cls) {
  return '<svg class="' + (cls || '') + '" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>';
}
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const sum = arr => arr.reduce((a, b) => a + (Number(b) || 0), 0);
const uniq = arr => Array.from(new Set(arr));
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
function debounce(fn, ms) { let t; return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); }; }
function monthKeyToDate(key) { const p = key.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, 1); }
function fyOf(key) {
  const p = key.split('-'); const y = Number(p[0]); const m = Number(p[1]);
  const start = m >= 4 ? y : y - 1;
  return 'FY ' + String(start).slice(2) + '-' + String(start + 1).slice(2);
}
function fyMonths(fy) {
  const m = /^FY\s*(\d{2})-(\d{2})$/.exec(fy || '');
  if (!m) return [];
  const start = 2000 + Number(m[1]);
  return [4,5,6,7,8,9,10,11,12,1,2,3].map((mm, i) => {
    const y = i < 9 ? start : start + 1;
    return y + '-' + String(mm).padStart(2, '0');
  });
}
function quarterOf(key) { const m = Number(key.split('-')[1]); return 'Q' + (Math.floor((m - 4 + 12) % 12 / 3) + 1); }
function quarterMonths(fy, q) {
  const idx = { Q1:0, Q2:3, Q3:6, Q4:9 }[q];
  return fyMonths(fy).slice(idx, idx + 3);
}
function fmtGroup(line) { return EXP_GROUP_MAP[line] || 'Other'; }

/* --------------------------------------------------------------------------
   2. Number formatting
   -------------------------------------------------------------------------- */
const NF = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const NF0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
function num(n, digits) {
  if (n == null || !isFinite(n)) return '—';
  if (typeof digits === 'number') return new Intl.NumberFormat('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  return NF.format(n);
}
function money(n, mode) {
  if (n == null || !isFinite(n)) return '—';
  mode = mode || state.num;
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (mode === 'lakh') return sign + 'Rs. ' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(a / 1e5) + ' L';
  if (mode === 'crore') return sign + 'Rs. ' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(a / 1e7) + ' Cr';
  return sign + 'Rs. ' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(a);
}
function moneyAxis(n) {
  if (n == null || !isFinite(n)) return '—';
  const sign = n < 0 ? '-' : ''; const a = Math.abs(n);
  if (a >= 1e7) return sign + (a / 1e7).toFixed(a >= 1e8 ? 0 : 1) + ' Cr';
  if (a >= 1e5) return sign + (a / 1e5).toFixed(a >= 1e6 ? 0 : 1) + ' L';
  if (a >= 1e3) return sign + (a / 1e3).toFixed(0) + ' K';
  return sign + String(Math.round(a));
}
function pct(n, digits) {
  if (n == null || !isFinite(n)) return '—';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits == null ? 1 : digits, minimumFractionDigits: 0 }).format(n) + '%';
}
function signedPct(n, digits) {
  if (n == null || !isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits == null ? 1 : digits }).format(n) + '%';
}
function signedPP(n) {
  if (n == null || !isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + NF.format(n) + ' pp';
}
function ratio(n) { return n == null || !isFinite(n) ? '—' : NF.format(n) + '×'; }
function hc(n) { return n == null || !isFinite(n) ? '—' : NF0.format(Math.round(n)); }
function metricValue(v, metric) {
  if (v == null || !isFinite(v)) return '—';
  if (metric === 'profitPct') return pct(v);
  if (metric === 'headcount') return hc(v);
  if (metric === 'perEmployee') return money(v);
  return money(v);
}
function metricLabel(metric) {
  return { revenue:'Revenue', expenses:'Expenses', profit:'Profit/Loss', profitPct:'Profit %', perEmployee:'Per Employee (Revenue)', headcount:'Headcount' }[metric] || metric;
}
function metricShort(metric) {
  return { revenue:'Revenue', expenses:'Expenses', profit:'Profit', profitPct:'Profit %', perEmployee:'Per employee', headcount:'Headcount' }[metric] || metric;
}
function changeInfo(cur, prev, invert, isPct) {
  if (cur == null || prev == null || !isFinite(cur) || !isFinite(prev)) return null;
  if (isPct) {
    const d = cur - prev;
    return { text:signedPP(d), cls:d === 0 ? 'neutral' : (invert ? (d <= 0 ? 'up' : 'down') : (d >= 0 ? 'up' : 'down')), dir:d === 0 ? 'flat' : (d > 0 ? 'up' : 'down'), abs:d, favorable:invert ? d <= 0 : d >= 0 };
  }
  const base = Math.abs(prev);
  if (base < 1e-9) return null;
  const ch = (cur - prev) / base * 100;
  const favorable = invert ? ch <= 0 : ch >= 0;
  return { text:signedPct(ch), cls:ch === 0 ? 'neutral' : (favorable ? 'up' : 'down'), dir:ch === 0 ? 'flat' : (ch > 0 ? 'up' : 'down'), abs:cur - prev, pct:ch, favorable };
}
function deltaHTML(info, suffix) {
  if (!info) return '<span class="kpi-change neutral">vs prior period —</span>';
  const arrow = info.dir === 'up' ? '▲' : info.dir === 'down' ? '▼' : '■';
  const label = info.dir === 'flat' ? info.text : String(info.text).replace(/^[-+\u2212]/, '');
  return '<span class="kpi-change ' + info.cls + '"><span class="arr">' + arrow + '</span>' + esc(label) + (suffix ? ' ' + esc(suffix) : '') + '</span>';
}

/* --------------------------------------------------------------------------
   3. State & persistence
   -------------------------------------------------------------------------- */
const savedState = (() => { try { return JSON.parse(localStorage.getItem(LS.state) || '{}') || {}; } catch (e) { return {}; } })();
const state = {
  page: savedState.page || 'overview',
  fy: savedState.fy || 'FY 26-27',
  period: savedState.period || 'yearly',
  from: savedState.from || '',
  to: savedState.to || '',
  quarter: savedState.quarter || 'Q1',
  metric: savedState.metric || 'profit',
  apps: Array.isArray(savedState.apps) && savedState.apps.length ? savedState.apps : ['Tamil Job','Tamil Matrimony'],
  comparePrev: savedState.comparePrev !== false,
  yoyMode: savedState.yoyMode || (savedState.comparePrev === false ? 'off' : 'yoy'),
  yoyScope: savedState.yoyScope || 'month',
  yoyMonth: savedState.yoyMonth || '',
  compareFrom: savedState.compareFrom || '',
  compareTo: savedState.compareTo || '',
  yoyAllApps: !!savedState.yoyAllApps,
  mergeDiya: !!savedState.mergeDiya,
  allocate: !!savedState.allocate,
  allocBasis: savedState.allocBasis || 'revenue',
  num: savedState.num || 'exact',
  theme: document.documentElement.getAttribute('data-theme') || 'light',
  search: {},
  sort: {},
  detailApp: savedState.detailApp || 'Tamil Job',
  rideBaseline: !!savedState.rideBaseline,
  comboScale: savedState.comboScale || 'auto',
  trendMetric: savedState.trendMetric || '',
  chartMetric: savedState.chartMetric || '',
  compareYears: !!savedState.compareYears,
  lastPeriods: null
};
try {
  const m = JSON.parse(localStorage.getItem(LS.mapping) || '{}');
  state.mapping = m && typeof m === 'object' ? m : {};
} catch (e) { state.mapping = {}; }
if (savedState.yoyMode) state.comparePrev = savedState.yoyMode !== 'off';
state.apps = uniq(state.apps.filter(a =>
  APPS.includes(a) && a !== OTHER && !(state.mergeDiya && a === 'Diya Store Retail')
));
if (state.apps.length < 2) state.apps = ['Tamil Job', 'Tamil Matrimony'];
if (state.apps.length > 4) state.apps = state.apps.slice(0, 4);

function saveState() {
  try {
    const out = {
      page:state.page, fy:state.fy, period:state.period, from:state.from, to:state.to,
      quarter:state.quarter, metric:state.metric, apps:state.apps, comparePrev:state.comparePrev,
      yoyMode:state.yoyMode, yoyScope:state.yoyScope, yoyMonth:state.yoyMonth,
      compareFrom:state.compareFrom, compareTo:state.compareTo, yoyAllApps:state.yoyAllApps,
      mergeDiya:state.mergeDiya, allocate:state.allocate, allocBasis:state.allocBasis,
      num:state.num, detailApp:state.detailApp, rideBaseline:state.rideBaseline,
      comboScale:state.comboScale, trendMetric:state.trendMetric, chartMetric:state.chartMetric,
      compareYears:state.compareYears
    };
    localStorage.setItem(LS.state, JSON.stringify(out));
    localStorage.setItem(LS.page, state.page);
  } catch (e) {}
}
function saveMapping() {
  try { localStorage.setItem(LS.mapping, JSON.stringify(state.mapping)); } catch (e) {}
}

/* --------------------------------------------------------------------------
   4. Data store
   -------------------------------------------------------------------------- */
const DS = {
  data: null,
  source: 'snapshot',
  sourceLabel: 'Excel snapshot',
  status: 'snapshot',
  version: '',
  lastUpdated: '',
  online: false,
  timer: null,
  generation: 0,
  failures: 0,
  nextAttempt: 0,
  lastCheckAt: 0,
  quality: { unknownApps:[], unknownLines:[], sheets:[] }
};
const connection = (() => {
  try { return Object.assign({ mode:'auto', url:'', token:'', interval:15 }, JSON.parse(localStorage.getItem(LS.connection) || '{}')); }
  catch (e) { return { mode:'auto', url:'', token:'', interval:15 }; }
})();
const SPREADSHEET_ID = '1gV-69brgxLKkZq0f4TXgB-ZLXp53Xpju7T2xx6oih7o';
const SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/' + SPREADSHEET_ID + '/edit';

function normalizeSnapshot(raw) {
  if (!raw) throw new Error('No data');
  if (raw.data && raw.data.months) raw = raw.data;
  const meta = Object.assign({}, raw.meta || {});
  const isScoped = !!meta.scoped;
  meta.apps = (meta.apps || APPS).map(a => typeof a === 'string' ? a : (a.name || a.app)).filter(Boolean);
  if (!isScoped) APPS.forEach(a => { if (!meta.apps.includes(a)) meta.apps.push(a); });
  meta.revLines = meta.revLines || REV_LINES;
  meta.expLines = meta.expLines || EXP_LINES;
  meta.months = (meta.months || Object.keys(raw.months || {}).map(k => ({ key:k, label:k, days:30 }))).slice().sort((a, b) => a.key.localeCompare(b.key));
  meta.allMonths = meta.allMonths || meta.months;
  const targetApps = isScoped ? meta.apps : APPS;
  const months = {};
  Object.keys(raw.months || {}).forEach(key => {
    const m = raw.months[key];
    const apps = {};
    targetApps.forEach(name => {
      const a = (m.apps && m.apps[name]) || {};
      const revLines = Object.assign({}, a.revLines || {});
      const expLines = Object.assign({}, a.expLines || {});
      const revenue = a.revenue != null ? Number(a.revenue) : round2(sum(Object.values(revLines)));
      const expenses = a.expenses != null ? Number(a.expenses) : round2(sum(Object.values(expLines)));
      const profit = a.profit != null ? Number(a.profit) : round2(revenue - expenses);
      const headcount = Number(a.headcount) || 0;
      apps[name] = {
        revenue, expenses, profit,
        profitPct: a.profitPct != null ? a.profitPct : (revenue ? profit / revenue * 100 : null),
        headcount, revLines, expLines,
        columnMissing: !!a.columnMissing
      };
    });
    months[key] = {
      label: m.label || key, sheet: m.sheet || key, days: m.days || 30,
      totalRevenue: m.totalRevenue != null ? Number(m.totalRevenue) : round2(sum(targetApps.map(a => apps[a].revenue))),
      totalExpenses: m.totalExpenses != null ? Number(m.totalExpenses) : round2(sum(targetApps.map(a => apps[a].expenses))),
      netProfit: m.netProfit != null ? Number(m.netProfit) : round2((m.totalRevenue || 0) - (m.totalExpenses || 0)),
      profitPct: m.profitPct != null ? m.profitPct : null,
      totalHeadcount: Number(m.totalHeadcount) || sum(targetApps.map(a => apps[a].headcount)),
      apps
    };
  });
  meta.version = meta.version || raw.version || 'snapshot';
  const derivedUnknownLines = (raw.warnings || []).filter(w => /unmapped (revenue|expense) line/i.test(w));
  return {
    meta, months,
    ytd: raw.ytd || null,
    rideBaseline: raw.rideBaseline || [],
    warnings: raw.warnings || [],
    weekly: raw.weekly || null,
    quality: raw.quality || { unknownApps:[], unknownLines:derivedUnknownLines, sheets:(meta.months || []).map(m => m.sheet || m.label) }
  };
}
function appColor(app) { return APP_COLORS[app] || '#64748b'; }
function appShort(app) { return SHORT[app] || app; }
function isOperating(app) { return app !== OTHER; }
function hasPerm(perm) {
  const a = window.__AUTH__;
  if (!a || !a.user || !a.user.perms) return false;
  return !!a.user.perms[perm];
}
function hasAnyPerm(list) { return (list || []).some(hasPerm); }
function isAppAllowed(app) {
  const a = window.__AUTH__;
  if (!a || !a.user) return false;
  if (!a.user.isScoped) return true;
  return (a.user.scope || []).includes(app);
}
function canAccessPage(pageId) {
  const a = window.__AUTH__;
  if (!a || !a.user) return false;
  const def = PAGE_DEFS.find(p => p.id === pageId);
  if (!def) return pageId === 'no-permission';
  if (!def.reqPerms) return hasPerm('view_dashboard');
  return hasAnyPerm(def.reqPerms);
}
function visibleApps() {
  return (DS.data.meta.apps || APPS).filter(a => !(state.mergeDiya && a === 'Diya Store Retail') && isAppAllowed(a));
}
function reportedMonths() {
  return DS.data.meta.months.map(m => m.key).slice().sort();
}
function allMonthObjects() {
  const map = {};
  (DS.data.meta.allMonths || DS.data.meta.months).forEach(m => map[m.key] = m);
  (DS.data.meta.months || []).forEach(m => map[m.key] = Object.assign({}, map[m.key], m));
  return map;
}
function monthLabel(key) {
  if (!key) return '';
  const m = DS.data.meta.months.find(x => x.key === key);
  if (m) return m.label;
  const a = (DS.data.meta.allMonths || []).find(x => x.key === key);
  if (a) return a.label;
  const p = String(key).split('-');
  const mm = Number(p[1]), yy = Number(p[0]);
  if (mm >= 1 && mm <= 12 && yy) return MONTH_NAMES[mm - 1] + '-' + String(yy).slice(2);
  return key;
}
function monthDays(key) {
  const m = DS.data.meta.months.find(x => x.key === key) || (DS.data.meta.allMonths || []).find(x => x.key === key);
  return m ? m.days : new Date(Number(key.split('-')[0]), Number(key.split('-')[1]), 0).getDate();
}

/* --------------------------------------------------------------------------
   5. Calculation engine
   -------------------------------------------------------------------------- */
let engineVersion = 0;
const monthCache = new Map();
function bumpEngine() { engineVersion++; monthCache.clear(); }

function processedMonth(key) {
  const ck = key + '|' + (state.mergeDiya ? 1 : 0) + '|' + (state.allocate ? 1 : 0) + '|' + state.allocBasis + '|' + engineVersion;
  if (monthCache.has(ck)) return monthCache.get(ck);
  const raw = DS.data.months[key];
  if (!raw) return null;
  const apps = {};
  const revTouched = {};
  const expTouched = {};
  const baseApps = visibleApps().concat(APPS.includes(OTHER) ? [OTHER] : []);
  if (state.mergeDiya && !baseApps.includes('Diya Store Retail')) baseApps.push('Diya Store Retail');
  uniq(baseApps).forEach(name => {
    const a = raw.apps[name];
    if (!a) {
      apps[name] = { revenue:0, expenses:0, profit:0, profitPct:null, headcount:0, revLines:{}, expLines:{}, columnMissing:true };
      return;
    }
    const rl = Object.assign({}, a.revLines || {});
    const el = Object.assign({}, a.expLines || {});
    if (Object.keys(rl).length) revTouched[name] = true;
    if (Object.keys(el).length) expTouched[name] = true;
    apps[name] = {
      revenue:Number(a.revenue) || 0, expenses:Number(a.expenses) || 0,
      profit:Number(a.profit) || 0, profitPct:a.profitPct,
      headcount:Number(a.headcount) || 0,
      revLines:rl,
      expLines:el,
      columnMissing:!!a.columnMissing
    };
  });
  // Merge Diya Store + Diya Store Retail
  if (state.mergeDiya) {
    const a = apps['Diya Store'], b = apps['Diya Store Retail'];
    if (a && b && (!b.columnMissing || b.revenue || b.expenses || b.headcount)) {
      a.headcount += b.headcount;
      a.columnMissing = a.columnMissing && b.columnMissing;
      Object.keys(b.revLines).forEach(k => { a.revLines[k] = round2((a.revLines[k] || 0) + b.revLines[k]); revTouched['Diya Store'] = true; });
      Object.keys(b.expLines).forEach(k => { a.expLines[k] = round2((a.expLines[k] || 0) + b.expLines[k]); expTouched['Diya Store'] = true; });
      if (!Object.keys(b.revLines).length && b.revenue && !revTouched['Diya Store']) a.revenue = round2(a.revenue + b.revenue);
      if (!Object.keys(b.expLines).length && b.expenses && !expTouched['Diya Store']) a.expenses = round2(a.expenses + b.expenses);
    }
    delete apps['Diya Store Retail'];
  }
  // Reassign Other Revenue lines (mapping)
  const other = apps[OTHER];
  if (other) {
    Object.keys(state.mapping || {}).forEach(line => {
      const target = state.mapping[line];
      if (!target || target === OTHER || !apps[target]) return;
      const v = other.revLines[line];
      if (v == null) return;
      apps[target].revLines[line] = round2((apps[target].revLines[line] || 0) + v);
      revTouched[target] = true;
      revTouched[OTHER] = true;
      delete other.revLines[line];
    });
  }
  // Recompute from lines to keep mapping/merge exact (allow 0 when all lines are reassigned away)
  Object.keys(apps).forEach(name => {
    const a = apps[name];
    const fromRev = round2(sum(Object.values(a.revLines)));
    const fromExp = round2(sum(Object.values(a.expLines)));
    if (revTouched[name] || Object.keys(a.revLines).length) a.revenue = fromRev;
    if (expTouched[name] || Object.keys(a.expLines).length) a.expenses = fromExp;
    a.profit = round2(a.revenue - a.expenses);
    a.profitPct = a.revenue ? a.profit / a.revenue * 100 : null;
  });
  // Company totals before allocation (unchanged by merge/mapping)
  const company = {
    revenue:Number(raw.totalRevenue) || round2(sum(APPS.map(x => (raw.apps[x] ? raw.apps[x].revenue : 0)))),
    expenses:Number(raw.totalExpenses) || round2(sum(APPS.map(x => (raw.apps[x] ? raw.apps[x].expenses : 0)))),
    headcount:Number(raw.totalHeadcount) || sum(APPS.map(x => (raw.apps[x] ? raw.apps[x].headcount : 0)))
  };
  company.profit = round2(company.revenue - company.expenses);
  company.profitPct = company.revenue ? company.profit / company.revenue * 100 : null;
  // Allocate net shared overhead across active (non-missing) operating apps
  let allocations = null;
  if (state.allocate && other) {
    const net = round2(other.revenue - other.expenses);
    let ops = Object.keys(apps).filter(a => a !== OTHER && !apps[a].columnMissing);
    if (!ops.length) ops = Object.keys(apps).filter(a => a !== OTHER);
    let weights = {};
    if (state.allocBasis === 'equal') ops.forEach(a => weights[a] = 1);
    else if (state.allocBasis === 'headcount') ops.forEach(a => weights[a] = apps[a].headcount || 0);
    else ops.forEach(a => weights[a] = apps[a].revenue || 0);
    let totalW = sum(Object.values(weights));
    if (totalW <= 0) { ops.forEach(a => weights[a] = 1); totalW = ops.length || 1; }
    allocations = {};
    ops.forEach(a => {
      const share = weights[a] / totalW;
      const alloc = round2(-net * share);
      allocations[a] = { share, amount:alloc };
      apps[a].expLines['Shared Overhead Allocation'] = round2((apps[a].expLines['Shared Overhead Allocation'] || 0) + alloc);
      apps[a].expenses = round2(apps[a].expenses + alloc);
      apps[a].profit = round2(apps[a].revenue - apps[a].expenses);
      apps[a].profitPct = apps[a].revenue ? apps[a].profit / apps[a].revenue * 100 : null;
    });
  }
  const result = { company, apps, allocations, raw };
  monthCache.set(ck, result);
  return result;
}

function buildPeriods() {
  const fy = state.fy;
  const all = allMonthObjects();
  const reported = reportedMonths().filter(k => !fy || fyOf(k) === fy);
  let months = [];
  if (state.period === 'yearly') months = reported;
  else if (state.period === 'quarterly') months = quarterMonths(fy, state.quarter).filter(k => reported.includes(k));
  else if (state.period === 'weekly') months = rangeMonths().filter(k => reported.includes(k));
  else months = rangeMonths().filter(k => reported.includes(k));
  const periods = [];
  if (state.period === 'weekly') {
    months.forEach(k => {
      const d = monthDays(k); const w5 = d > 28; const totalWeeks = w5 ? 5 : 4;
      for (let w = 1; w <= totalWeeks; w++) {
        const weight = w <= 4 ? 7 / d : (d - 28) / d;
        periods.push({ key:k + '-W' + w, label:'W' + w + ' ' + monthLabel(k), short:'W' + w, month:k, weight, week:w, months:[k] });
      }
    });
  } else {
    months.forEach(k => periods.push({ key:k, label:monthLabel(k), short:monthLabel(k), month:k, weight:1, months:[k] }));
  }
  let label;
  if (state.period === 'yearly') label = (fy || 'FY') + ' · YTD';
  else if (state.period === 'quarterly') label = fy + ' · ' + state.quarter;
  else if (state.period === 'weekly') label = (months.length ? monthLabel(months[0]) + ' – ' + monthLabel(months[months.length - 1]) : 'No months') + ' · weekly estimate';
  else label = months.length ? (months.length === 1 ? monthLabel(months[0]) : monthLabel(months[0]) + ' – ' + monthLabel(months[months.length - 1])) : 'No months';
  return { type:state.period, months, periods, label, weekly:state.period === 'weekly', fy };
}
function rangeMonths() {
  const all = allMonthObjects();
  let keys = Object.keys(all).sort();
  let from = state.from, to = state.to;
  if (!keys.includes(from)) from = keys[0];
  if (!keys.includes(to)) to = keys[keys.length - 1];
  if (from > to) { const t = from; from = to; to = t; }
  return keys.filter(k => k >= from && k <= to);
}

function aggregatePeriods(periods) {
  const appNames = visibleApps();
  if (!appNames.includes(OTHER)) appNames.push(OTHER);
  const apps = {};
  appNames.forEach(a => { apps[a] = { revenue:0, expenses:0, profit:0, headcountSum:0, hcMonths:new Set(), revLines:{}, expLines:{}, columnMissing:true, reported:0 }; });
  const uniqueMonths = uniq(periods.map(p => p.month));
  const company = { revenue:0, expenses:0, profit:0, headcountSum:0, hcMonths:new Set(), reported:0 };
  periods.forEach(p => {
    const pm = processedMonth(p.month);
    if (!pm) return;
    const w = p.weight == null ? 1 : p.weight;
    for (const name of appNames) {
      const a = pm.apps[name];
      if (!a) continue;
      const app = apps[name];
      if (!a.columnMissing) { app.columnMissing = false; app.reported++; }
      if (a.columnMissing) continue;
      app.revenue += (a.revenue || 0) * w;
      app.expenses += (a.expenses || 0) * w;
      if (a.headcount) { app.headcountSum += a.headcount; app.hcMonths.add(p.month); }
      Object.keys(a.revLines).forEach(k => app.revLines[k] = (app.revLines[k] || 0) + a.revLines[k] * w);
      Object.keys(a.expLines).forEach(k => app.expLines[k] = (app.expLines[k] || 0) + a.expLines[k] * w);
    }
    company.revenue += (pm.company.revenue || 0) * w;
    company.expenses += (pm.company.expenses || 0) * w;
    if (pm.company.headcount) { company.headcountSum += pm.company.headcount; company.hcMonths.add(p.month); }
  });
  Object.keys(apps).forEach(name => {
    const a = apps[name];
    a.revenue = round2(a.revenue); a.expenses = round2(a.expenses);
    a.profit = round2(a.revenue - a.expenses);
    a.profitPct = a.revenue ? a.profit / a.revenue * 100 : null;
    a.headcount = a.hcMonths.size ? a.headcountSum / a.hcMonths.size : 0;
    a.perEmployee = {
      revenue:a.headcount ? a.revenue / a.headcount : null,
      expenses:a.headcount ? a.expenses / a.headcount : null,
      profit:a.headcount ? a.profit / a.headcount : null
    };
    a.revLines = mapRound(a.revLines); a.expLines = mapRound(a.expLines);
    a.hasData = !a.columnMissing || !!a.revenue || !!a.expenses;
  });
  company.revenue = round2(company.revenue); company.expenses = round2(company.expenses);
  company.profit = round2(company.revenue - company.expenses);
  company.profitPct = company.revenue ? company.profit / company.revenue * 100 : null;
  company.headcount = company.hcMonths.size ? company.headcountSum / company.hcMonths.size : 0;
  company.perEmployee = {
    revenue:company.headcount ? company.revenue / company.headcount : null,
    expenses:company.headcount ? company.expenses / company.headcount : null,
    profit:company.headcount ? company.profit / company.headcount : null
  };
  company.reported = uniqueMonths.filter(k => DS.data.months[k]).length;
  return { apps, company, months:uniqueMonths, periods };
}
function mapRound(obj) { const o = {}; Object.keys(obj).forEach(k => o[k] = round2(obj[k])); return o; }

function appMetric(appData, metric) {
  if (!appData) return null;
  if (metric === 'perEmployee') return appData.perEmployee ? appData.perEmployee.revenue : null;
  if (metric === 'headcount') return appData.headcount;
  return appData[metric];
}
function companyMetric(company, metric) {
  if (metric === 'perEmployee') return company.perEmployee ? company.perEmployee.revenue : null;
  if (metric === 'headcount') return company.headcount;
  return company[metric];
}

function previousAggregate(periodMeta, currentAgg) {
  if (!state.comparePrev) return null;
  if (state.period === 'yearly') return null;
  const allReported = reportedMonths();
  if (!periodMeta.months.length) return null;
  const idx = allReported.indexOf(periodMeta.months[0]);
  if (idx <= 0) return null;
  if (state.period === 'weekly') {
    const n = periodMeta.periods.length;
    const months = allReported.slice(0, idx);
    const weeks = [];
    months.forEach(k => {
      const d = monthDays(k); const w5 = d > 28;
      for (let w = 1; w <= (w5 ? 5 : 4); w++) weeks.push({ month:k, weight:w <= 4 ? 7 / d : (d - 28) / d, key:k + '-W' + w, label:'W' + w + ' ' + monthLabel(k) });
    });
    if (weeks.length < n) return null;
    const prev = weeks.slice(weeks.length - n);
    return { agg:aggregatePeriods(prev), periods:prev, label:prev[0].label + ' – ' + prev[prev.length - 1].label };
  }
  const n = periodMeta.months.length;
  if (idx < n) return null;
  const keys = allReported.slice(idx - n, idx);
  const periods = keys.map(k => ({ key:k, label:monthLabel(k), month:k, weight:1, months:[k] }));
  return { agg:aggregatePeriods(periods), periods, label:keys.length ? monthLabel(keys[0]) + ' – ' + monthLabel(keys[keys.length - 1]) : '' };
}

/* --------------------------------------------------------------------------
   5b. Year-over-year helpers
   -------------------------------------------------------------------------- */
const YOY_MODES = ['off', 'yoy', 'prev', 'custom'];
function shiftMonthKey(key, deltaYears) {
  const p = String(key || '').split('-');
  const y = Number(p[0]), m = Number(p[1]);
  if (!y || !m) return key;
  const d = new Date(y + (deltaYears || 0), m - 1, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function shiftCalendarMonths(key, deltaMonths) {
  const p = String(key || '').split('-');
  const y = Number(p[0]), m = Number(p[1]);
  if (!y || !m) return key;
  const d = new Date(y, m - 1 + (deltaMonths || 0), 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function shiftFy(fy, delta) {
  const m = /^FY\s*(\d{2})-(\d{2})$/.exec(fy || '');
  if (!m) return fy;
  const start = 2000 + Number(m[1]) + (delta || 0);
  return 'FY ' + String(start).slice(2) + '-' + String(start + 1).slice(2);
}
function calendarMonthRange(from, to) {
  if (!from || !to) return [];
  let a = String(from), b = String(to);
  if (a > b) { const t = a; a = b; b = t; }
  const out = [];
  let cur = a;
  for (let guard = 0; guard < 120; guard++) {
    out.push(cur);
    if (cur >= b) break;
    const p = cur.split('-');
    const d = new Date(Number(p[0]), Number(p[1]), 1);
    cur = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  return out;
}
function yoyScopeMonths() {
  const fyKeys = fyMonths(state.fy);
  const reported = reportedMonths().filter(k => fyOf(k) === state.fy);
  if (state.yoyScope === 'ytd') {
    if (!reported.length) return [];
    const last = reported[reported.length - 1];
    return fyKeys.filter(k => k <= last);
  }
  if (state.yoyScope === 'range') {
    let from = state.from, to = state.to;
    if (!fyKeys.includes(from)) from = fyKeys[0];
    if (!fyKeys.includes(to)) to = reported[reported.length - 1] || fyKeys[fyKeys.length - 1];
    if (from > to) { const t = from; from = to; to = t; }
    return fyKeys.filter(k => k >= from && k <= to);
  }
  let key = state.yoyMonth;
  if (!fyKeys.includes(key)) key = reported[reported.length - 1] || fyKeys[fyKeys.length - 1];
  return key ? [key] : [];
}
function previousPeriodKeys(keys) {
  if (!keys.length) return [];
  const n = keys.length;
  return keys.map(k => shiftCalendarMonths(k, -n));
}
function yoyPeriods(keys) {
  return (keys || []).map(k => ({ key:k, label:monthLabel(k), short:monthLabel(k), month:k, weight:1, months:[k], reported:!!DS.data.months[k] }));
}
function yoyAggregate(keys) {
  return aggregatePeriods(yoyPeriods(keys));
}
function ensureYoyState() {
  if (!YOY_MODES.includes(state.yoyMode)) state.yoyMode = 'yoy';
  if (!['month','range','ytd'].includes(state.yoyScope)) state.yoyScope = 'month';
  const fyKeys = fyMonths(state.fy);
  const reported = reportedMonths().filter(k => fyOf(k) === state.fy);
  const pool = fyKeys.filter(k => !!DS.data.months[k] || !!allMonthObjects()[k]);
  if (!fyKeys.includes(state.yoyMonth)) {
    state.yoyMonth = reported[reported.length - 1] || pool[pool.length - 1] || state.to || fyKeys[fyKeys.length - 1] || '';
  }
  const anchorFrom = state.yoyMonth || state.from || fyKeys[0] || '';
  const anchorTo = state.to || state.yoyMonth || fyKeys[fyKeys.length - 1] || '';
  if (!state.compareFrom || !state.compareTo) {
    state.compareFrom = shiftMonthKey(anchorFrom, -1);
    state.compareTo = shiftMonthKey(anchorTo, -1);
  }
}
function buildYoy() {
  ensureYoyState();
  const mode = state.yoyMode;
  let currentKeys = [];
  let priorKeys = [];
  if (mode === 'custom') {
    currentKeys = calendarMonthRange(state.from, state.to);
    priorKeys = calendarMonthRange(state.compareFrom, state.compareTo);
  } else {
    currentKeys = yoyScopeMonths();
    if (mode === 'yoy') priorKeys = currentKeys.map(k => shiftMonthKey(k, -1));
    else if (mode === 'prev') priorKeys = previousPeriodKeys(currentKeys);
  }
  const currentMissing = currentKeys.filter(k => !DS.data.months[k]);
  const priorMissing = priorKeys.filter(k => !DS.data.months[k]);
  const currentAgg = yoyAggregate(currentKeys);
  const priorAgg = yoyAggregate(priorKeys);
  const priorAvailable = priorKeys.length > 0 && priorMissing.length === 0 && priorAgg.company.reported > 0;
  const currentAvailable = currentKeys.length > 0 && currentAgg.company.reported > 0;
  const visible = visibleApps().filter(a => a !== OTHER);
  const selected = state.apps.filter(a => visible.includes(a));
  const appList = (state.yoyAllApps ? visible : (selected.length ? selected : visible.slice(0, 2))).slice();
  const curLabel = currentKeys.length ? (currentKeys.length === 1 ? monthLabel(currentKeys[0]) : monthLabel(currentKeys[0]) + ' – ' + monthLabel(currentKeys[currentKeys.length - 1])) : 'No period';
  const priorLabel = priorKeys.length ? (priorKeys.length === 1 ? monthLabel(priorKeys[0]) : monthLabel(priorKeys[0]) + ' – ' + monthLabel(priorKeys[priorKeys.length - 1])) : 'No comparison';
  return {
    mode, scope:state.yoyScope, currentKeys, priorKeys, currentMissing, priorMissing,
    currentAgg, priorAgg, priorAvailable, currentAvailable, appList,
    curLabel, priorLabel,
    appsLabel: state.yoyAllApps ? 'All apps' : (appList.length === 1 ? appList[0] : appList.length + ' selected apps'),
    priorMissingLabel: priorMissing.length
      ? (priorMissing.length === 1 ? 'No data for ' + monthLabel(priorMissing[0]) : 'No prior-year data for ' + priorMissing.length + ' months')
      : '',
    currentMissingLabel: currentMissing.length
      ? (currentMissing.length === 1 ? 'No data for ' + monthLabel(currentMissing[0]) : 'No data for ' + currentMissing.length + ' months')
      : ''
  };
}
function yoyAppVal(appData, metric) {
  if (!appData || !appData.reported) return null;
  return appMetric(appData, metric);
}
function yoyCompanyVal(company, metric) {
  if (!company) return null;
  return companyMetric(company, metric);
}
function yoyLineTotals(agg, kind) {
  const out = {};
  const apps = Object.keys(agg.apps || {});
  apps.forEach(name => {
    const lines = (agg.apps[name] && agg.apps[name][kind === 'rev' ? 'revLines' : 'expLines']) || {};
    Object.keys(lines).forEach(line => out[line] = round2((out[line] || 0) + lines[line]));
  });
  return out;
}
function yoyGroupTotals(agg, apps) {
  const out = {};
  GROUPS.forEach(g => out[g] = 0);
  const names = apps || Object.keys(agg.apps || {});
  names.forEach(name => {
    const a = agg.apps[name];
    if (!a || !a.reported) return;
    Object.keys(a.expLines || {}).forEach(line => {
      const g = fmtGroup(line);
      out[g] = round2((out[g] || 0) + a.expLines[line]);
    });
  });
  return out;
}
function yoyTotalsFor(agg, apps, allMode) {
  if (allMode) {
    const c = agg.company;
    return { revenue:c.revenue, expenses:c.expenses, profit:c.profit, profitPct:c.profitPct, headcount:c.headcount };
  }
  const list = (apps || []).filter(a => agg.apps[a]);
  const revenue = round2(sum(list.map(a => agg.apps[a].revenue || 0)));
  const expenses = round2(sum(list.map(a => agg.apps[a].expenses || 0)));
  const profit = round2(revenue - expenses);
  const headcount = round2(sum(list.map(a => agg.apps[a].headcount || 0)));
  return { revenue, expenses, profit, profitPct:revenue ? profit / revenue * 100 : null, headcount };
}
function yoySubtractTotals(full, part) {
  const revenue = round2(full.revenue - (part.revenue || 0));
  const expenses = round2(full.expenses - (part.expenses || 0));
  const profit = round2(revenue - expenses);
  return {
    revenue, expenses, profit,
    profitPct: revenue ? profit / revenue * 100 : null,
    headcount: Math.max(0, round2((full.headcount || 0) - (part.headcount || 0)))
  };
}

function yoyDiff(cur, prior, isPct) {
  if (cur == null || prior == null || !isFinite(cur) || !isFinite(prior)) return { ready:false, abs:null, pct:null, pp:null };
  if (isPct) return { ready:true, abs:cur - prior, pp:cur - prior, pct:null };
  const abs = cur - prior;
  const pctVal = Math.abs(prior) < 1e-9 ? null : (cur - prior) / Math.abs(prior) * 100;
  return { ready:true, abs, pct:pctVal, pp:null };
}
function yoyDeltaHTML(info, invert, suffix, unit) {
  if (!info || !info.ready) return '<span class="kpi-change neutral">No comparable data</span>';
  const abs = info.abs;
  const favorable = invert ? abs <= 0 : abs >= 0;
  const cls = abs === 0 ? 'neutral' : (favorable ? 'up' : 'down');
  const arrow = abs === 0 ? '■' : (abs > 0 ? '▲' : '▼');
  let txt;
  if (info.pp != null) txt = Math.abs(info.pp).toFixed(1) + ' pp';
  else {
    txt = unit === 'headcount' ? hc(Math.abs(abs)) : money(Math.abs(abs));
    if (info.pct != null) txt += ' · ' + Math.abs(info.pct).toFixed(1) + '%';
  }
  return '<span class="kpi-change ' + cls + '"><span class="arr">' + arrow + '</span>' + esc(txt) + (suffix ? ' ' + esc(suffix) : '') + '</span>';
}


function timelinePeriods(periodMeta) {
  if (state.period === 'yearly') {
    const all = allMonthObjects();
    const keys = fyMonths(state.fy);
    return keys.map(k => ({ key:k, label:(all[k] ? all[k].label : monthLabel(k)), month:k, weight:1, reported:!!DS.data.months[k] }));
  }
  return periodMeta.periods;
}
function seriesFor(periodMeta, app, metric) {
  const out = [];
  periodMeta.periods.forEach(p => {
    const pm = processedMonth(p.month);
    if (!pm) { out.push(null); return; }
    const a = pm.apps[app];
    if (!a || a.columnMissing) { out.push(null); return; }
    if (metric === 'perEmployee') out.push(a.headcount ? a.revenue / a.headcount : null);
    else if (metric === 'headcount') out.push(a.headcount);
    else out.push(a[metric]);
  });
  return out;
}
function companySeries(periodMeta, metric) {
  return periodMeta.periods.map(p => {
    const pm = processedMonth(p.month);
    if (!pm) return null;
    if (metric === 'perEmployee') return pm.company.headcount ? pm.company.revenue / pm.company.headcount : null;
    if (metric === 'headcount') return pm.company.headcount;
    return pm.company[metric];
  });
}
function appMonthly(app, metric) {
  return reportedMonths().filter(k => fyOf(k) === state.fy).map(k => {
    const pm = processedMonth(k);
    const a = pm && pm.apps[app];
    if (!a || a.columnMissing) return { key:k, label:monthLabel(k), value:null };
    let v;
    if (metric === 'perEmployee') v = a.headcount ? a.revenue / a.headcount : null;
    else if (metric === 'headcount') v = a.headcount;
    else v = a[metric];
    return { key:k, label:monthLabel(k), value:v };
  });
}
function topApps(agg, n, metric) {
  const list = visibleApps().filter(a => a !== OTHER).map(a => ({ app:a, v:appMetric(agg.apps[a], metric || 'profit'), data:agg.apps[a] })).filter(x => x.v != null);
  list.sort((x, y) => (y.v || 0) - (x.v || 0));
  return list.slice(0, n || list.length);
}
function bestWorst(agg) {
  const list = visibleApps().filter(a => a !== OTHER && agg.apps[a] && agg.apps[a].hasData);
  if (!list.length) return { best:null, worst:null };
  const sorted = list.slice().sort((a, b) => (agg.apps[b].profit || 0) - (agg.apps[a].profit || 0));
  return { best:sorted[0], worst:sorted[sorted.length - 1] };
}

/* --------------------------------------------------------------------------
   6. Sparkline / CSV / clipboard / toast
   -------------------------------------------------------------------------- */
function sparkline(values, color, w, h) {
  w = w || 78; h = h || 22;
  const vals = values.map(v => v == null || !isFinite(v) ? null : Number(v));
  const real = vals.filter(v => v != null);
  if (real.length < 2) return '<svg class="mini-spark" width="' + w + '" height="' + h + '" aria-hidden="true"></svg>';
  const min = Math.min.apply(null, real), max = Math.max.apply(null, real);
  const range = max - min || 1;
  const step = w / (vals.length - 1);
  let d = '', started = false;
  vals.forEach((v, i) => {
    if (v == null) { started = false; return; }
    const x = i * step, y = h - 2 - ((v - min) / range) * (h - 4);
    d += (started ? ' L' : ' M') + x.toFixed(1) + ' ' + y.toFixed(1); started = true;
  });
  const last = (() => { for (let i = vals.length - 1; i >= 0; i--) if (vals[i] != null) return i; return -1; })();
  const lx = last * step, ly = h - 2 - ((vals[last] - min) / range) * (h - 4);
  return '<svg class="mini-spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
    '<path d="' + d.trim() + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>' +
    (last >= 0 ? '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="1.9" fill="' + color + '"/>' : '') +
    '</svg>';
}
function toast(title, msg, type, ms) {
  const host = $('#toasts');
  if (!host) return;
  const t = document.createElement('div');
  t.className = 'toast ' + (type || '');
  t.innerHTML = '<span class="ico">' + icon(type === 'bad' ? 'alert' : type === 'warn' ? 'alert' : type === 'ok' ? 'check' : 'info') + '</span><div><strong>' + esc(title) + '</strong>' + (msg ? esc(msg) : '') + '</div><button type="button" aria-label="Dismiss">×</button>';
  t.querySelector('button').addEventListener('click', () => t.remove());
  host.appendChild(t);
  setTimeout(() => { if (t.parentNode) t.classList.add('out'); }, ms || 6000);
  setTimeout(() => { if (t.parentNode) t.remove(); }, (ms || 6000) + 300);
}
function downloadFile(name, text, type) {
  try {
    const blob = new Blob([text], { type:type || 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('Download started', name, 'ok', 3000);
  } catch (e) { toast('Download blocked', 'Copy the table instead.', 'warn'); }
}
function copyText(text, label) {
  const done = () => toast('Copied', label || 'Table copied to clipboard.', 'ok', 2500);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallback());
  } else fallback();
  function fallback() {
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done();
    } catch (e) { toast('Copy failed', 'Select the table manually.', 'bad'); }
  }
}
function tableToGrid(table) {
  const grid = [];
  Array.from(table.querySelectorAll('tr')).forEach((tr, r) => {
    grid[r] = grid[r] || [];
    let c = 0;
    Array.from(tr.querySelectorAll('th,td')).forEach(cell => {
      if (cell.classList.contains('no-export')) return;
      while (grid[r][c] !== undefined) c++;
      const v = cell.innerText.replace(/[↕▲▼]/g, '').replace(/\s+/g, ' ').trim();
      const rs = Math.max(1, cell.rowSpan || 1);
      const cs = Math.max(1, cell.colSpan || 1);
      for (let i = 0; i < rs; i++) {
        const row = grid[r + i] = grid[r + i] || [];
        for (let j = 0; j < cs; j++) row[c + j] = v;
      }
      c += cs;
    });
  });
  return grid.filter(row => row && row.length).map(row => {
    const cells = [];
    for (let i = 0; i < row.length; i++) cells.push(row[i] === undefined ? '' : row[i]);
    return cells;
  });
}
function tableToCSV(table) {
  return tableToGrid(table).map(cells => cells.map(v => {
    let text = String(v);
    if (/^".*"$/.test(text)) text = text.slice(1, -1);
    return '"' + text.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
}
function exportTable(id, filename) {
  if (!hasPerm('export_data')) { toast('Permission denied', 'Export requires Export data permission.', 'bad'); return; }
  const table = document.getElementById(id);
  if (!table) return;
  downloadFile(filename || (id + '.csv'), '\ufeff' + tableToCSV(table));
}
function copyTable(id) {
  if (!hasPerm('export_data')) { toast('Permission denied', 'Copy requires Export data permission.', 'bad'); return; }
  const table = document.getElementById(id);
  if (!table) return;
  const tsv = tableToGrid(table).map(cells => cells.map(v => String(v).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n');
  copyText(tsv, 'Table copied as tab-separated text.');
}
function periodLabel() {
  const p = state.lastPeriods;
  return p ? p.label : '';
}
function exportName(base) {
  return (base || 'nitra') + ' ' + (state.fy || '') + ' ' + (periodLabel() || '').replace(/[^\w\-–]+/g, '_') + '.csv';
}

/* expose for debugging (does not expose secrets) */
window.__NITRA__ = { state, DS, connection, SPREADSHEET_ID };
