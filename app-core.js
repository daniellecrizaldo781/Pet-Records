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

/* renewal interval per vaccine type, in months — baked in by sync_sheets.py so the
   page and the calendar feed can never disagree (rabies 12, deworm 6) */
var INTERVALS = (window.PET_DATA && window.PET_DATA.intervals) || { rabies: 12, deworm: 6 };
function intervalMonths(kind) {
  var m = INTERVALS[kind];
  return (typeof m === 'number' && m > 0) ? m : 12;
}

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
/* ---- formatted cell text (bold/italic runs from the sheet) ---- */
function richHtml(runs, fallback) {
  if (!runs || !runs.length) return esc(fallback || '').replace(/\n/g, '<br>');
  var out = '';
  runs.forEach(function (r) {
    var t = String(r[0] === null || r[0] === undefined ? '' : r[0]);
    var html = esc(t).replace(/\n/g, '<br>');
    if (!html) return;
    if (r[1]) html = '<b>' + html + '</b>';
    if (r[2]) html = '<i>' + html + '</i>';
    out += html;
  });
  return out;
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

function vacInfo(pet, kind) {
  var blk = (pet && pet[kind]) || {};
  var evs = blk.events || [];
  var months = intervalMonths(kind);
  var given = blk.given || null;
  var due = blk.nextDue || null;
  var source = blk.source || 'none';
  var dated = evs.filter(function (e) { return e.date; })
                 .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  var last = dated.length ? dated[dated.length - 1] : null;
  var noted = dated.filter(function (e) { return e.remarks; });
  var lastNote = noted.length ? noted[noted.length - 1] : null;
  var d = due ? daysUntil(due) : null;
  var status = 'nodate';
  if (due) {
    if (d < 0) status = 'overdue';
    else if (d <= 30) status = 'soon';
    else if (d <= 90) status = 'upcoming';
    else status = 'ok';
  }
  /* the newest date on the sheet is over a year old -> probably never updated */
  var stale = last ? daysUntil(last.date) < -395 : false;
  return { status: status, due: due, days: d, given: given, source: source,
           events: evs, last: last, lastNote: lastNote, months: months, stale: stale };
}

/* ---------------- age / sex from the Birthday + Gender columns ---------------- */
function ageText(iso) {
  var b = parseISO(iso);
  if (!b) return '';
  var t = parseISO(isoToday());
  var months = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
  if (t.getDate() < b.getDate()) months--;
  if (months < 0) return 'not born yet';
  if (months === 0) return 'newborn';
  if (months < 24) return months + ' mo';
  var y = Math.floor(months / 12), m = months % 12;
  return y + ' yr' + (m ? ' ' + m + ' mo' : '');
}

function sexIcon(g) {
  var s = String(g || '').trim().toLowerCase();
  if (!s) return '';
  if (s.charAt(0) === 'm') return '\u2642';
  if (s.charAt(0) === 'f') return '\u2640';
  return '';
}

function petMetaLine(p) {
  var bits = [];
  var sx = sexIcon(p.gender);
  if (sx) bits.push(sx + ' ' + esc(p.gender));
  else if (p.gender) bits.push(esc(p.gender));
  var age = ageText(p.birthday);
  if (age) bits.push(age);
  if (p.birthdayText || p.birthday) bits.push('born ' + (p.birthday ? fmtDate(p.birthday) : esc(p.birthdayText)));
  return bits.join(' \u00b7 ');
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
  /* a date this dashboard worked out itself (last dose + interval) must never
     look like something written on the sheet */
  var est = info.source === 'interval' && info.due;
  if (info.status === 'soon') {
    txt = 'Due ' + relDays(info.days);
    if (info.days <= 7) m = { tag: 'hot', label: 'Due soon' };  /* one week = orange */
  }
  if (info.status === 'overdue') {
    txt = 'Overdue ' + Math.abs(info.days) + 'd';
  } else if (est && info.status === 'ok') {
    m = { tag: 'est', label: 'Estimated' };
    txt = 'Estimated';
  }
  if (est) txt = '\u2248 ' + txt;
  var tip = est ? ' title="Not on your sheet \u2014 worked out from the last dose + the usual interval"' : '';
  return '<span class="tag ' + m.tag + '"' + tip + '>' + esc(txt) + '</span>';
}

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
        days: r.info.days, status: r.info.status, stale: r.info.stale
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
          pet: p.name, cat: (t.key === 'rabies' ? 'Vaccine' : 'Deworm'),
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

/* ---------------- "Other Pet Expenses" (food, litter, NexGard, ...) ------------- */
function otherCats() {
  var raw = (window.PET_DATA && window.PET_DATA.otherExpenses) || { categories: [] };
  return raw.categories || [];
}

function payKind(pay) {
  var s = String(pay || '').toLowerCase();
  if (s.indexOf('savings') >= 0) return 'Savings';
  if (s.indexOf('spay') >= 0) return 'Spay';
  if (s.indexOf('cc') >= 0 || s.indexOf('credit') >= 0) return 'CC';
  return 'Other';
}

/* the amount of ONE payment for a purchase.
   Her sheet's "Total Amount Paid/To be Paid" column already holds the per-payment
   figure (NexGard: 1,743.67 x 3 = 5,231), so trust it; fall back to Cost / Term. */
function monthlyOf(p) {
  var per = Number(p.total);
  if (isFinite(per) && per > 0) return per;
  var cost = Number(p.cost) || 0;
  var term = Number(p.term);
  if (isFinite(term) && term >= 1) return cost / term;
  return cost;
}

function daysBetween(a, b) {
  var x = parseISO(a), y = parseISO(b);
  if (!x || !y) return null;
  return Math.round((y - x) / 86400000);
}

function addDays(iso, n) {
  var d = parseISO(iso);
  if (!d) return null;
  d.setDate(d.getDate() + Math.round(n));
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function otherSummary() {
  var out = { savings: 0, savingsN: 0, ccMonth: 0, ccN: 0, spayMonth: 0, spayN: 0,
              spend: 0, months: [], cats: [], spendMonths: [], thisMonth: 0, avgMonth: 0,
              payMonths: [] };
  var spendMap = {}, payMap = {};
  function bucket(m) {
    if (!payMap[m]) payMap[m] = { month: m, savings: 0, cc: 0, spay: 0, purchases: 0 };
    return payMap[m];
  }
  otherCats().forEach(function (c) {
    var dates = [], spend = 0, pays = [], upcoming = [], seen = {}, buys = [];
    c.purchases.forEach(function (p) {
      var k = payKind(p.pay);
      var cost = Number(p.cost) || 0;
      if (p.date) dates.push(p.date);
      pays.push(k);
      /* an installment plan repeats the same purchase once per payment row
         (same date + same cost) -> count the money and the monthly amount once */
      var key = String(p.date || '') + '|' + String(cost);
      if (!seen[key]) {
        seen[key] = true;
        spend += cost;
        out.spend += cost;
        buys.push({ date: p.date || null, cost: cost, pay: k, term: p.term || 1,
                    item: p.item || '', cat: c.name });
        /* spend-by-month counts real money out of the savings account only:
           Maribank CC and Spay Later are scheduled payments, listed separately */
        if (p.date && k === 'Savings') {
          var mm = p.date.slice(0, 7);
          if (!spendMap[mm]) spendMap[mm] = { month: mm, n: 0, spent: 0 };
          spendMap[mm].n += 1;
          spendMap[mm].spent += cost;
          bucket(mm).savings += cost;
          bucket(mm).purchases += 1;
        }
        if (k === 'Savings') { out.savings += cost; out.savingsN++; }
        if (k === 'CC') { out.ccMonth += monthlyOf(p); out.ccN++; }
        if (k === 'Spay') { out.spayMonth += monthlyOf(p); out.spayN++; }
      }
      /* every row IS a scheduled payment */
      if (p.due && (k === 'CC' || k === 'Spay')) {
        upcoming.push({ due: p.due, kind: k, amount: monthlyOf(p), yearFixed: p.yearFixed });
        var dm = p.due.slice(0, 7);
        if (k === 'CC') bucket(dm).cc += monthlyOf(p); else bucket(dm).spay += monthlyOf(p);
        bucket(dm).purchases += 1;
      }
    });
    dates = dates.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();

    var gap = null;
    if (dates.length >= 2) {
      var totalGap = 0;
      for (var i = 1; i < dates.length; i++) totalGap += daysBetween(dates[i - 1], dates[i]);
      gap = totalGap / (dates.length - 1);
    }
    var last = dates.length ? dates[dates.length - 1] : null;
    var daysSince = last ? Math.abs(daysUntil(last)) : null;
    out.cats.push({
      name: c.name,
      last: last,
      daysSince: daysSince,
      gap: gap,
      nextExpected: (last && gap) ? addDays(last, gap) : null,
      spend: spend,
      buys: buys,
      items: buys.map(function (b) { return b.item; })
                 .filter(function (v, i, a) { return v && a.indexOf(v) === i; }),
      byItem: byItem(c.name, buys),
      pays: pays.filter(function (v, i, a) { return a.indexOf(v) === i; }),
      upcoming: upcoming
    });
  });

  var map = {};
  out.cats.forEach(function (c) {
    c.upcoming.forEach(function (u) {
      var m = u.due.slice(0, 7);
      if (!map[m]) map[m] = { month: m, CC: 0, Spay: 0, n: 0 };
      map[m][u.kind] += u.amount;
      map[m].n++;
    });
  });
  out.months = Object.keys(map).sort().map(function (k) { return map[k]; });
  out.spendMonths = Object.keys(spendMap).sort().map(function (k) { return spendMap[k]; });
  var cur = isoToday().slice(0, 7);
  out.thisMonth = spendMap[cur] ? spendMap[cur].spent : 0;
  out.payMonths = Object.keys(payMap).sort().map(function (k) {
    var r = payMap[k];
    r.total = r.savings + r.cc + r.spay;
    return r;
  });
  out.savingsMonths = out.spendMonths.reduce(function (s, r) { return s + r.spent; }, 0);
  out.avgMonth = out.spendMonths.length ? out.savingsMonths / out.spendMonths.length : 0;
  return out;
}

/* category filter used by the Vet Expenses selector */
var EXP_CATS = ['Vaccine', 'Deworm', 'Medical'];

/* one row per description inside a category: its own packs, dates and cost */
function byItem(catName, buys) {
  var map = {}, order = [];
  buys.forEach(function (b) {
    var key = b.item || catName;
    if (!map[key]) { map[key] = { item: key, packs: 0, cost: 0, dates: [], pays: [] }; order.push(key); }
    var it = map[key];
    it.packs += 1;
    it.cost += Number(b.cost) || 0;
    if (b.date) it.dates.push(b.date);
    if (it.pays.indexOf(b.pay) < 0) it.pays.push(b.pay);
  });
  return order.map(function (k) {
    var it = map[k];
    var ds = it.dates.slice().sort();
    var last = ds.length ? ds[ds.length - 1] : null;
    var gap = null;
    if (ds.length >= 2) {
      var tg = 0;
      for (var i = 1; i < ds.length; i++) tg += daysBetween(ds[i - 1], ds[i]);
      gap = tg / (ds.length - 1);
    }
    return {
      item: it.item, packs: it.packs, cost: it.cost, last: last,
      daysSince: last ? Math.abs(daysUntil(last)) : null,
      gap: gap,
      nextExpected: (last && gap) ? addDays(last, gap) : null,
      pays: it.pays
    };
  });
}

function expList(cat) {
  var list = allExpenses();
  if (!cat || cat === 'All') return list;
  return list.filter(function (x) { return x.cat === cat; });
}

function expTotals(list) {
  list = list || allExpenses();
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

/* ---------------- weight notes (parsed from the Remarks cells) ---------------- */
function petWeights(p) { return (p && p.weights) || []; }

function fmtKg(kg) {
  if (kg === null || kg === undefined || !isFinite(kg)) return '\u2014';
  return kg < 1 ? Math.round(kg * 1000) + ' g' : (Math.round(kg * 100) / 100) + ' kg';
}

function weightSummary(p) {
  var w = petWeights(p);
  if (!w.length) return null;
  var last = w[w.length - 1];
  var prev = w.length > 1 ? w[w.length - 2] : null;
  return {
    last: last, prev: prev, count: w.length,
    delta: prev ? (last.kg - prev.kg) : null
  };
}

/* ---------------- cost forecast (estimated from the last recorded cost) ------- */
function kindAvgCost(kind) {
  var vals = [];
  PETS.forEach(function (p) {
    ((p[kind] && p[kind].events) || []).forEach(function (e) {
      if (e.cost) vals.push(Number(e.cost));
    });
  });
  if (!vals.length) return 0;
  return vals.reduce(function (s, v) { return s + v; }, 0) / vals.length;
}

function lastCostFor(petName, kind) {
  var pet = null;
  PETS.forEach(function (p) { if (p.name === petName) pet = p; });
  if (!pet) return null;
  var evs = ((pet[kind] && pet[kind].events) || []).filter(function (e) { return e.cost; });
  if (!evs.length) return null;
  evs = evs.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  return Number(evs[evs.length - 1].cost);
}

function forecast(cat) {
  var out = { d30: 0, d90: 0, d365: 0, n30: 0, n90: 0, n365: 0, noCost: 0 };
  var kind = cat === 'Vaccine' ? 'rabies' : cat === 'Deworm' ? 'deworm' : null;
  allVacRows().forEach(function (r) {
    if (kind && r.kind !== kind) return;
    if (!r.info.due || r.info.days === null) return;
    var d = r.info.days;
    if (d < 0 || d > 365) return;
    var est = lastCostFor(r.pet, r.kind);
    if (est === null) { est = kindAvgCost(r.kind); out.noCost++; }
    if (d <= 30) { out.d30 += est; out.n30++; }
    if (d <= 90) { out.d90 += est; out.n90++; }
    out.d365 += est; out.n365++;
  });
  return out;
}

/* ---------------- printable "bring to the vet" sheet ---------------- */
function printDocHtml(pet) {
  var rows = VAC_TYPES.map(function (t) {
    var i = vacInfo(pet, t.key);
    return '<tr><td>' + esc(t.label) + '</td>' +
      '<td>' + (i.last ? esc(i.last.dateText || fmtDate(i.last.date)) : '\u2014') + '</td>' +
      '<td>' + (i.due ? fmtDate(i.due) : 'no date set') + '</td>' +
      '<td>every ' + i.months + ' months</td></tr>';
  }).join('');

  var med = (pet.medical || []).length
    ? pet.medical.map(function (m) {
        return '<tr><td>' + esc(m.dateText || (m.date ? fmtDate(m.date) : '\u2014')) + '</td>' +
          '<td>' + richHtml(m.conditionRich, m.condition || '\u2014') + '</td>' +
          '<td>' + richHtml(m.remarksRich, m.remarks || '\u2014') + '</td>' +
          '<td>' + (m.followUp ? fmtDate(m.followUp) : '\u2014') + '</td>' +
          '<td>' + (m.cost ? money(m.cost) : '\u2014') + '</td></tr>';
      }).join('')
    : '<tr><td colspan="5">No medical record on file.</td></tr>';

  var w = weightSummary(pet);
  var spend = allExpenses().filter(function (x) { return x.pet === pet.name; })
    .reduce(function (s, x) { return s + x.amount; }, 0);

  var rg = vacInfo(pet, 'rabies'), dw = vacInfo(pet, 'deworm');
  var chip = function (info, icon, label) {
    return '<span class="pdoc-chip">' + icon + ' ' + esc(label) + ': ' +
      (info.due ? fmtDate(info.due) : 'no date yet') + '</span>';
  };
  return '<div class="pdoc-hero">' +
      '<div class="pdoc-avatar">' + esc(pet.name.slice(0, 1).toUpperCase()) + '</div>' +
      '<div class="pdoc-id"><h1>' + esc(pet.name) + '</h1>' +
        (petMetaLine(pet) ? '<p class="pdoc-sub">' + petMetaLine(pet) + '</p>' : '') +
        '<p class="pdoc-chips">' + chip(rg, '\uD83D\uDC89', 'Anti-Rabies') +
          chip(dw, '\uD83E\uDDF1', 'Deworm') + '</p>' +
        '<p class="pdoc-sub">Pet records summary \u00b7 printed ' + fmtDate(isoToday()) + '</p></div>' +
      (w ? '<div class="pdoc-wt"><span>Latest weight</span><b>' + fmtKg(w.last.kg) + '</b>' +
        '<i>' + fmtDate(w.last.date) + '</i></div>' : '') +
    '</div>' +
    '<h2>Vaccines &amp; deworming</h2>' +
    '<table class="pdoc-tbl"><thead><tr><th>Vaccine</th><th>Date on sheet</th>' +
    '<th>Next due</th><th>Interval</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<h2>Medical history</h2>' +
    '<table class="pdoc-tbl"><thead><tr><th>Date</th><th>Condition</th><th>Remarks</th>' +
    '<th>Follow-up</th><th class="n">Cost</th></tr></thead><tbody>' + med + '</tbody></table>' +
    '<h2>Notes for the vet</h2>' +
    '<div class="pdoc-lines"></div>' +
    '<p class="pdoc-foot">Vet spend on record: ' + money(spend) +
    ' \u00b7 Source: Pet Records sheet, synced ' + esc(GENERATED || 'n/a') + '</p>';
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
