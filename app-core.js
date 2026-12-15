/* app-core.js — data access, date maths, due/renewal logic, money, ICS + CSV export */
'use strict';

var PETS = (window.PET_DATA && window.PET_DATA.pets) || [];
var LEDGER = (window.PET_DATA && window.PET_DATA.ledger) || null;
var GENERATED = (window.PET_DATA && window.PET_DATA.generated) || '';
var SHEET_ID = (window.PET_DATA && window.PET_DATA.sheetId) || '';

var VAC_TYPES = [
  { key: 'rabies', label: 'Anti-Rabies' },
  { key: 'deworm', label: 'Deworm' }
];

/* ---------------- date helpers (local, never Date.parse on Y-M-D) ---------------- */
function isoToday() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function parseISO(s) {
  var a = String(s || '').split('-');
  if (a.length !== 3) return null;
  var d = new Date(+a[0], +a[1] - 1, +a[2]);
  return isNaN(d.getTime()) ? null : d;
}
function addMonths(iso, m) {
  var a = String(iso).split('-');
  var d = new Date(+a[0], +a[1] - 1, +a[2]);
  var day = d.getDate();
  d.setMonth(d.getMonth() + m);
  if (d.getDate() < day) d.setDate(0); /* clamp 31 Jan -> 28/29 Feb */
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function daysUntil(iso) {
  var t = parseISO(isoToday()), x = parseISO(iso);
  if (!x) return null;
  return Math.round((x - t) / 86400000);
}
var MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(iso) {
  var d = parseISO(iso);
  if (!d) return '—';
  return MONS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
}
function shortDate(iso) {
  var d = parseISO(iso);
  if (!d) return '—';
  return MONS[d.getMonth()] + ' ' + d.getDate();
}
function relDays(d) {
  if (d === null || d === undefined) return '';
  if (d === 0) return 'today';
  if (d > 0) return 'in ' + d + ' day' + (d === 1 ? '' : 's');
  return Math.abs(d) + ' day' + (Math.abs(d) === 1 ? '' : 's') + ' ago';
}
function money(n) {
  var v = Number(n || 0);
  return '\u20B1' + v.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function money0(n) {
  var v = Number(n || 0);
  return '\u20B1' + v.toLocaleString('en-PH', { maximumFractionDigits: 0 });
}
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ---------------- due / renewal logic ----------------
   The sheet Date is the renewal date while it is still ahead of today.
   If a date is already in the past it was the shot date, so the next
   renewal is 12 months later. One rule, correct either way.            */
var RENEWAL_MONTHS = 12;

function vacInfo(pet, kind) {
  var evs = (pet && pet[kind] && pet[kind].events) || [];
  var dated = evs.filter(function (e) { return e.date; })
                 .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  if (!dated.length) {
    return { status: 'nodate', due: null, days: null, events: evs, last: null, rolled: false };
  }
  var last = dated[dated.length - 1];
  var due = last.date;
  var d = daysUntil(due);
  var rolled = false;
  if (d < 0) { due = addMonths(last.date, RENEWAL_MONTHS); d = daysUntil(due); rolled = true; }
  var status;
  if (d < 0) status = 'overdue';
  else if (d <= 30) status = 'soon';
  else if (d <= 90) status = 'upcoming';
  else status = 'ok';
  return { status: status, due: due, days: d, events: evs, last: last, rolled: rolled };
}

var STATUS_META = {
  overdue:  { tag: 'bad',  label: 'Overdue' },
  soon:     { tag: 'warn', label: 'Due soon' },
  upcoming: { tag: 'lav',  label: 'Coming up' },
  ok:       { tag: 'ok',   label: 'Scheduled' },
  nodate:   { tag: 'grey', label: 'No date set' }
};

function statusTag(info) {
  var m = STATUS_META[info.status] || STATUS_META.nodate;
  var txt = m.label;
  if (info.status === 'soon') txt = 'Due ' + relDays(info.days);
  if (info.status === 'overdue') txt = 'Overdue ' + Math.abs(info.days) + 'd';
  return '<span class="tag ' + m.tag + '">' + esc(txt) + '</span>';
}

/* one row per pet x vaccine */
function allVacRows() {
  var rows = [];
  PETS.forEach(function (p) {
    VAC_TYPES.forEach(function (t) {
      var info = vacInfo(p, t.key);
      rows.push({ pet: p.name, kind: t.key, label: t.label, info: info });
    });
  });
  return rows;
}

function sortByDue(rows) {
  return rows.slice().sort(function (a, b) {
    var aN = a.info.status === 'nodate', bN = b.info.status === 'nodate';
    if (aN && bN) return a.pet.localeCompare(b.pet);
    if (aN) return 1;
    if (bN) return -1;
    var x = a.info.days, y = b.info.days;
    if (x !== y) return x - y;
    return a.pet.localeCompare(b.pet);
  });
}

/* ---------------- alerts ---------------- */
function alertItems() {
  var out = [];
  allVacRows().forEach(function (r) {
    if (r.info.status === 'overdue' || r.info.status === 'soon') {
      out.push({
        kind: 'vaccine', pet: r.pet, label: r.label, due: r.info.due,
        days: r.info.days, status: r.info.status
      });
    }
  });
  PETS.forEach(function (p) {
    (p.medical || []).forEach(function (m) {
      if (!m.followUp) return;
      var d = daysUntil(m.followUp);
      if (d <= 30) {
        out.push({
          kind: 'followup', pet: p.name, label: 'Follow-up: ' + (m.condition || 'check-up'),
          due: m.followUp, days: d, status: d < 0 ? 'overdue' : 'soon'
        });
      }
    });
  });
  return out.sort(function (a, b) { return a.days - b.days; });
}

function countStatus() {
  var c = { overdue: 0, soon: 0, upcoming: 0, nodate: 0, ok: 0 };
  allVacRows().forEach(function (r) { c[r.info.status] = (c[r.info.status] || 0) + 1; });
  return c;
}

/* ---------------- expenses ---------------- */
function allExpenses() {
  var out = [];
  PETS.forEach(function (p) {
    VAC_TYPES.forEach(function (t) {
      ((p[t.key] && p[t.key].events) || []).forEach(function (e) {
        var amt = Number(e.cost);
        if (!isFinite(amt) || amt === 0) return;
        out.push({
          pet: p.name, cat: t.label,
          desc: e.remarks || t.label,
          date: e.date || '', dateText: e.dateText || '—', amount: amt
        });
      });
    });
    (p.medical || []).forEach(function (m) {
      var amt = Number(m.cost);
      if (!isFinite(amt) || amt === 0) return;
      out.push({
        pet: p.name, cat: 'Medical',
        desc: m.condition || 'Medical treatment',
        date: m.date || '', dateText: m.dateText || '—', amount: amt
      });
    });
  });
  return out.sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
}

function sumBy(list, keyFn) {
  var m = {}, order = [];
  list.forEach(function (x) {
    var k = keyFn(x);
    if (!(k in m)) { m[k] = 0; order.push(k); }
    m[k] += x.amount;
  });
  return order.map(function (k) { return { k: k, v: m[k] }; });
}

function expTotals() {
  var list = allExpenses();
  var total = list.reduce(function (s, x) { return s + x.amount; }, 0);
  var yr = isoToday().slice(0, 4), mo = isoToday().slice(0, 7);
  var thisYear = 0, thisMonth = 0;
  list.forEach(function (x) {
    if (!x.date) return;
    if (x.date.slice(0, 4) === yr) thisYear += x.amount;
    if (x.date.slice(0, 7) === mo) thisMonth += x.amount;
  });
  var withSpend = sumBy(list, function (x) { return x.pet; }).length;
  return {
    list: list, total: total, thisYear: thisYear, thisMonth: thisMonth,
    avgPerPet: withSpend ? total / withSpend : 0,
    byPet: sumBy(list, function (x) { return x.pet; }).sort(function (a, b) { return b.v - a.v; }),
    byCat: sumBy(list, function (x) { return x.cat; }).sort(function (a, b) { return b.v - a.v; }),
    byMonth: sumBy(list, function (x) { return x.date ? x.date.slice(0, 7) : 'undated'; })
  };
}

/* ---------------- calendar (.ics) ----------------
   A web page cannot push a notification while it is closed. Putting the
   due dates into her phone calendar is the reliable alert.            */
function icsEsc(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
function icsStamp() {
  var d = new Date();
  return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + 'T' +
         pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
}
function nextDay(iso) {
  var d = parseISO(iso);
  if (!d) return iso;
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function downloadICSKind(kind) {
  var label = kind === 'rabies' ? 'Anti-Rabies' : 'Deworm';
  var items = [];
  PETS.forEach(function (p) {
    var i = vacInfo(p, kind);
    if (!i.due) return;
    items.push({
      due: i.due,
      title: p.name + ' — ' + label + ' renewal',
      desc: label + ' renewal for ' + p.name + '. (From the Pet Records sheet.)'
    });
  });
  writeICS(items);
}

function writeICS(items) {
  if (!items.length) { alert('Nothing to add — no dated items yet.'); return; }
  var lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pet Records//EN',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'
  ];
  items.forEach(function (it, i) {
    var d = it.due.replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push('UID:pet' + i + '-' + d + '@petrecords');
    lines.push('DTSTAMP:' + icsStamp());
    lines.push('DTSTART;VALUE=DATE:' + d);
    lines.push('DTEND;VALUE=DATE:' + nextDay(it.due).replace(/-/g, ''));
    lines.push('SUMMARY:' + icsEsc(it.title));
    lines.push('DESCRIPTION:' + icsEsc(it.desc));
    lines.push('BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY',
               'DESCRIPTION:' + icsEsc(it.title + ' — 1 week to go'), 'END:VALARM');
    lines.push('BEGIN:VALARM', 'TRIGGER:-PT9H', 'ACTION:DISPLAY',
               'DESCRIPTION:' + icsEsc(it.title + ' — today'), 'END:VALARM');
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  saveFile('pet-records-reminders.ics', lines.join('\r\n'), 'text/calendar');
}

function downloadICS(scope) {
  var items = [];
  if (scope === 'all') {
    allVacRows().forEach(function (r) {
      if (!r.info.due) return;
      items.push({
        due: r.info.due,
        title: r.pet + ' — ' + r.label + ' renewal',
        desc: 'Vaccine/deworm renewal for ' + r.pet + '. (From the Pet Records sheet.)'
      });
    });
    PETS.forEach(function (p) {
      (p.medical || []).forEach(function (m) {
        if (!m.followUp) return;
        items.push({
          due: m.followUp,
          title: p.name + ' — vet follow-up',
          desc: (m.condition || 'Follow-up') + (m.remarks ? '\n' + m.remarks : '')
        });
      });
    });
  } else {
    alertItems().forEach(function (a) {
      items.push({
        due: a.due,
        title: a.pet + ' — ' + a.label + (a.kind === 'vaccine' ? ' renewal' : ''),
        desc: 'From the Pet Records sheet.'
      });
    });
  }
  if (!items.length) { alert('Nothing to add — no dated items yet.'); return; }

  var lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pet Records//EN',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'
  ];
  items.forEach(function (it, i) {
    var d = it.due.replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push('UID:pet' + i + '-' + d + '@petrecords');
    lines.push('DTSTAMP:' + icsStamp());
    lines.push('DTSTART;VALUE=DATE:' + d);
    lines.push('DTEND;VALUE=DATE:' + nextDay(it.due).replace(/-/g, ''));
    lines.push('SUMMARY:' + icsEsc(it.title));
    lines.push('DESCRIPTION:' + icsEsc(it.desc));
    lines.push('BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY',
               'DESCRIPTION:' + icsEsc(it.title + ' — 1 week to go'), 'END:VALARM');
    lines.push('BEGIN:VALARM', 'TRIGGER:-PT9H', 'ACTION:DISPLAY',
               'DESCRIPTION:' + icsEsc(it.title + ' — today'), 'END:VALARM');
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  saveFile('pet-records-reminders.ics', lines.join('\r\n'), 'text/calendar');
}

function exportCSV() {
  var rows = [['Pet', 'Category', 'Description', 'Date', 'Amount (PHP)']];
  allExpenses().forEach(function (x) {
    rows.push([x.pet, x.cat, x.desc, x.date || x.dateText, x.amount.toFixed(2)]);
  });
  var csv = rows.map(function (r) {
    return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
  }).join('\r\n');
  saveFile('pet-vet-expenses.csv', csv, 'text/csv');
}

function saveFile(name, content, mime) {
  var blob = new Blob([content], { type: mime + ';charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 800);
}
