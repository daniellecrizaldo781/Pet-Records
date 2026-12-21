/* app-ui.js — rendering, navigation, pet detail lightbox */
'use strict';

function loadPaid() {
  try { return JSON.parse(localStorage.getItem('petOtherPaid') || '{}') || {}; }
  catch (e) { return {}; }
}

var UI = { page: 'overview', vacKind: 'rabies', vacFilter: 'all', search: '',
           expCat: (localStorage.getItem('petExpView') || 'All'),
           otherPaid: loadPaid(), statFilter: null };

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function setPage(p) {
  UI.page = p;
  var i, s = document.querySelectorAll('.page');
  for (i = 0; i < s.length; i++) s[i].hidden = (s[i].id !== 'page' + cap(p));
  var b = document.querySelectorAll('.nav-btn');
  for (i = 0; i < b.length; i++) b[i].classList.toggle('active', b[i].getAttribute('data-page') === p);
  render();
  window.scrollTo(0, 0);
}

function gotoVacFilter(f) {
  UI.vacFilter = (UI.vacFilter === f && UI.page === 'vaccines') ? 'all' : f;
  setPage('vaccines');
}

/* ================= OVERVIEW ================= */
function renderStats() {
  var c = countStatus(), box = document.getElementById('astrip');
  if (!box) return;
  var cards = [
    { k: 'bad', n: c.overdue, l: 'Overdue renewals', f: 'overdue' },
    { k: 'warn', n: c.soon, l: 'Due in 30 days', f: 'soon' },
    { k: 'lav', n: c.upcoming, l: 'Coming up (90 days)', f: 'upcoming' },
    { k: 'ok', n: c.nodate, l: 'No date yet', f: 'nodate' }
  ];
  box.innerHTML = cards.map(function (x) {
    var on = UI.statFilter === x.f;
    return '<button class="astat ' + x.k + (on ? ' on' : '') + '" type="button" ' +
      'aria-pressed="' + on + '" title="' + (on ? 'Tap again to show every pet' : 'Tap to show only these pets') +
      '" data-stat="' + x.f + '"><span class="n">' + x.n + '</span><span class="l">' + x.l + '</span></button>';
  }).join('');
}

function statMatch(p, f) {
  if (!f) return true;
  function hit(i) {
    if (f === 'upcoming') return i.status === 'upcoming' || i.status === 'ok';
    return i.status === f;
  }
  return hit(vacInfo(p, 'rabies')) || hit(vacInfo(p, 'deworm'));
}

var STAT_LABEL = { overdue: 'Overdue renewals', soon: 'Due in 30 days',
                   upcoming: 'Coming up (90 days)', nodate: 'No date yet' };

/* how many renewal rows are in a band (a pet can be in two) */
function statCount(f) {
  return allVacRows().filter(function (r) {
    if (f === 'upcoming') return r.info.status === 'upcoming' || r.info.status === 'ok';
    return r.info.status === f;
  }).length;
}

function renderPets() {
  var grid = document.getElementById('ovPets');
  var q = UI.search.trim().toLowerCase();
  var list = PETS.filter(function (p) {
    return (!q || p.name.toLowerCase().indexOf(q) >= 0) && statMatch(p, UI.statFilter);
  });
  var countEl = document.getElementById('ovCount');
  var txt = PETS.length + ' pets \u00b7 ' + list.length + ' shown';
  if (UI.statFilter) {
    var n = statCount(UI.statFilter);
    countEl.innerHTML = esc(txt) + ' <button class="tag lav" type="button" data-clearstat="1" ' +
      'style="cursor:pointer;margin-left:6px" title="Tap to clear the filter">' +
      esc(STAT_LABEL[UI.statFilter] || '') + ' \u00b7 ' + n + ' renewal' + (n === 1 ? '' : 's') +
      ' \u2715</button>';
  } else {
    countEl.textContent = txt;
  }
  document.getElementById('ovStamp').textContent = GENERATED ? 'sheet synced ' + GENERATED : '';

  if (!list.length) {
    grid.innerHTML = '<div class="empty">No pet matches \u201c' + esc(UI.search) + '\u201d' +
      (UI.statFilter ? ' in this filter.' : '.') + '</div>';
    return;
  }
  var exp = {};
  allExpenses().forEach(function (x) { exp[x.pet] = (exp[x.pet] || 0) + x.amount; });

  var h = '';
  list.forEach(function (p) {
    var r = vacInfo(p, 'rabies'), d = vacInfo(p, 'deworm');
    var ws = weightSummary(p);
    h += '<button class="petcard" type="button" data-pet="' + esc(p.name) + '">' +
      '<span class="cname"><span class="avatar">' + esc(p.name.slice(0, 1).toUpperCase()) + '</span>' +
      '<h3>' + esc(p.name) + '</h3></span>' +
      '<span class="pmeta">' + petMetaLine(p) + '</span>' +
      '<span class="cl"><span class="k">Rabies</span>' +
        (r.due ? (r.source === 'interval' ? '\u2248 ' : '') + fmtDate(r.due) : '\u2014') + statusTag(r) + '</span>' +
      '<span class="cl"><span class="k">Deworm</span>' +
        (d.due ? (d.source === 'interval' ? '\u2248 ' : '') + fmtDate(d.due) : '\u2014') + statusTag(d) + '</span>' +
      '<span class="cfoot"><span>\uD83E\uDE7A ' + (p.medical || []).length + ' medical</span>' +
        (ws ? '<span>\u2696 ' + fmtKg(ws.last.kg) + '</span>' : '') +
        '<span>\uD83D\uDCB8 ' + money0(exp[p.name] || 0) + '</span></span>' +
      '</button>';
  });
  grid.innerHTML = h;
}

function renderOverviewExp() {
  var t = expTotals(), box = document.getElementById('ovExp');
  if (!box) return;
  if (!t.list.length) {
    box.innerHTML = '<div class="muted">No cost has been entered in the sheet yet — ' +
      'fill a “Cost” cell in the Vet Record tab and it shows up here.</div>';
    return;
  }
  var max = t.byCat.length ? t.byCat[0].v : 1;
  var h = '<div class="bars">' + t.byCat.map(function (c) {
    return '<div class="bar-row"><span>' + esc(c.k) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="width:' +
      Math.max(4, Math.round(c.v / max * 100)) + '%"></span></span>' +
      '<span class="bar-val">' + money0(c.v) + '</span></div>';
  }).join('') + '</div>' +
    '<div class="legend">Total vet spend ' + money(t.total) + ' · this year ' + money0(t.thisYear) +
    ' · ' + t.list.length + ' entries</div>';
  box.innerHTML = h;
}

/* ================= VACCINES (one tab per vaccine type) ================= */
function kindRows(kind) {
  return allVacRows().filter(function (r) { return r.kind === kind; });
}
function kindLabel(kind) { return kind === 'deworm' ? 'Deworm' : 'Anti-Rabies'; }

function renderVacTabs() {
  var tabs = [{ k: 'rabies' }, { k: 'deworm' }];
  document.getElementById('vacTabs').innerHTML = tabs.map(function (t) {
    return '<button class="chip' + (UI.vacKind === t.k ? ' active' : '') + '" type="button" ' +
      'data-vkind="' + t.k + '">' + kindLabel(t.k) + ' <span class="c">' + kindRows(t.k).length +
      '</span></button>';
  }).join('');
  document.getElementById('vacTitle').textContent = kindLabel(UI.vacKind) + ' schedule';
}

function renderVacStats() {
  var rows = kindRows(UI.vacKind);
  var c = { overdue: 0, soon: 0, upcoming: 0, ok: 0, nodate: 0 };
  rows.forEach(function (r) { c[r.info.status] = (c[r.info.status] || 0) + 1; });
  var cards = [
    { k: 'bad', n: c.overdue, l: 'Overdue', f: 'overdue' },
    { k: 'warn', n: c.soon, l: 'Due in 30 days', f: 'soon' },
    { k: 'lav', n: c.upcoming + c.ok, l: 'Coming up', f: 'upcoming' },
    { k: 'ok', n: c.nodate, l: 'No date yet', f: 'nodate' }
  ];
  document.getElementById('vacStats').innerHTML = cards.map(function (x) {
    return '<button class="astat ' + x.k + (UI.vacFilter === x.f ? ' on' : '') + '" type="button" ' +
      'data-vac="' + x.f + '"><span class="n">' + x.n + '</span><span class="l">' + x.l +
      '</span></button>';
  }).join('');
}

function vacRowHtml(r) {
  var i = r.info;
  var auto = (i.source === 'interval' && i.due)
    ? ' <span class="muted" title="no future date on the sheet, so the interval was added">+ '
      + i.months + ' mo</span>' : '';
  return '<tr><td class="nowrap"><b>' + esc(r.pet) + '</b></td>' +
    '<td class="nowrap">' + (i.given ? fmtDate(i.given) : '\u2014') + '</td>' +
    '<td class="nowrap">' + (i.due ? (i.source === 'interval' ? '\u2248 ' : '') + fmtDate(i.due) : '\u2014') + auto + '</td>' +
    '<td>' + statusTag(i) +
      (i.stale ? ' <span class="tag grey" title="newest date on the sheet is over a year old">check the sheet</span>' : '') +
      '</td>' +
    '<td class="muted">' + richHtml(i.lastNote && i.lastNote.remarksRich,
      (i.lastNote && i.lastNote.remarks) || '\u2014') + '</td>' +
    '<td class="n">' + (i.last && i.last.cost ? money(i.last.cost) : '\u2014') + '</td></tr>';
}

function vacTableHtml(rows) {
  return '<table class="vtable"><thead><tr><th>Pet</th><th>Given</th><th>Next due</th>' +
    '<th>Status</th><th>Remarks</th><th class="n">Cost</th></tr></thead><tbody>' +
    rows.map(vacRowHtml).join('') + '</tbody></table>';
}

function renderVacTable() {
  var rows = kindRows(UI.vacKind);
  if (UI.vacFilter !== 'all') {
    rows = rows.filter(function (r) {
      if (UI.vacFilter === 'upcoming') return r.info.status === 'upcoming' || r.info.status === 'ok';
      return r.info.status === UI.vacFilter;
    });
  }
  rows = sortByDue(rows);
  var el = document.getElementById('vacTable');

  if (!rows.length) { el.innerHTML = '<div class="muted">Nothing in this filter.</div>'; return; }

  var dated = rows.filter(function (r) { return r.info.status !== 'nodate'; });
  var undated = rows.filter(function (r) { return r.info.status === 'nodate'; });

  var h = dated.length ? vacTableHtml(dated)
    : '<div class="muted">Every pet in this filter has no date on the sheet yet.</div>';

  if (undated.length) {
    h += '<details class="nodatewrap"' + (UI.vacFilter === 'nodate' ? ' open' : '') + '>' +
      '<summary>' + undated.length + ' pet' + (undated.length === 1 ? '' : 's') +
      ' with no date on the sheet <span class="muted">\u2014 tap to open</span></summary>' +
      vacTableHtml(undated) + '</details>';
  }
  el.innerHTML = h;
}

/* ================= MEDICAL ================= */
function splitMeds(s) {
  return String(s || '')
    .replace(/\s+and\s+/gi, ',')       /* "and Thrombocare" -> "Thrombocare" */
    .replace(/\s*&\s*/g, ',')
    .split(/[,;]+/)
    .map(function (x) { return x.replace(/^[\s,.\-\u2022]+|[\s.]+$/g, '').trim(); })
    .filter(function (x) { return x && !/^(and|of|the)$/i.test(x); });
}

/* the sheet is free text: everything after the word Medication is a medication,
   on that line and on any line that follows it */
function medParts(m) {
  var lines = String(m.remarks || '').split(/\n+/).map(function (s) { return s.trim(); })
    .filter(function (s) { return s; });
  var out = { fields: [], text: [], meds: [] };
  var inMeds = false;
  lines.forEach(function (l) {
    var mm = l.match(/^([^:]{2,30}):\s*(.+)$/);
    if (mm) {
      if (/^medication/i.test(mm[1].trim())) { inMeds = true; out.meds.push(mm[2]); return; }
      inMeds = false;
      out.fields.push({ k: mm[1].trim(), v: mm[2].trim() });
      return;
    }
    var bare = l.match(/^medications?\b[\s:\-\u2013]*(.*)$/i);
    if (bare) { inMeds = true; if (bare[1]) out.meds.push(bare[1]); return; }
    if (inMeds) out.meds.push(l);
    else out.text.push(l);
  });
  out.meds = splitMeds(out.meds.join(','));
  return out;
}

function medRecHtml(m) {
  var d = m.followUp ? daysUntil(m.followUp) : null;
  var hot = d !== null && d <= 7;
  var parts = medParts(m);
  var meds = [], side = [], body = [];

  meds = parts.meds;
  parts.fields.forEach(function (f) {
    var k = f.k.toLowerCase();
    if (k.indexOf('weight') === 0) {
      side.push({ k: 'Weight', v: f.v });
    } else {
      body.push(f);
    }
  });

  var h = '<div class="mrec' + (hot ? ' hot' : '') + '">' +
    '<div class="m-top"><b>' + richHtml(m.conditionRich, m.condition || 'Medical record') + '</b>' +
    (m.followUp ? statusTag({ status: d < 0 ? 'overdue' : (d <= 30 ? 'soon' : 'ok'), days: d }) : '') +
    '</div><div class="m-cols"><div class="m-left">';

  body.forEach(function (f) {
    h += '<p><span class="mk">' + esc(f.k) + '</span>' + esc(f.v) + '</p>';
  });
  parts.text.forEach(function (t) { h += '<p>' + esc(t) + '</p>'; });
  if (meds.length) {
    h += '<div class="m-meds"><span class="mk">Medication</span>' +
      meds.map(function (x) { return '<span class="mchip">' + esc(x) + '</span>'; }).join('') + '</div>';
  }

  h += '</div><aside class="m-side">';
  side.forEach(function (f) {
    h += '<div class="mrow"><span>' + esc(f.k) + '</span><b>' + esc(f.v) + '</b></div>';
  });
  h += '<div class="mrow"><span>Treated</span><b>' +
    esc(m.dateText || (m.date ? fmtDate(m.date) : '\u2014')) + '</b></div>';
  if (m.followUp) {
    h += '<div class="mrow"><span>Follow-up</span><b>' + fmtDate(m.followUp) +
      ' <i>' + relDays(d) + '</i></b></div>';
  }
  if (m.cost) h += '<div class="mrow"><span>Cost</span><b>' + money(m.cost) + '</b></div>';
  h += '</aside></div>';
  return h;
}

function renderMedical() {
  var el = document.getElementById('medList');
  var pets = [], recs = [];
  PETS.forEach(function (p) {
    if (!(p.medical || []).length) return;
    pets.push(p);
    (p.medical || []).forEach(function (m) { recs.push({ pet: p.name, m: m }); });
  });
  document.getElementById('medCount').textContent =
    recs.length + ' record' + (recs.length === 1 ? '' : 's') + ' \u00b7 ' +
    pets.length + ' pet' + (pets.length === 1 ? '' : 's');

  if (!recs.length) {
    el.innerHTML = '<div class="muted">No medical record in the sheet yet. ' +
      'Fill the MEDICAL RECORDS block (Condition / Remarks / Cost / Date / Follow Up) and it appears here.</div>';
    return;
  }

  var h = '';
  pets.forEach(function (p) {
    var list = p.medical.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    var spend = list.reduce(function (s, m) { return s + (Number(m.cost) || 0); }, 0);
    var open = list.filter(function (m) { return m.followUp && daysUntil(m.followUp) <= 30; }).length;

    h += '<div class="medpet">' +
      '<div class="medpet-head">' +
        '<span class="avatar">' + esc(p.name.slice(0, 1).toUpperCase()) + '</span>' +
        '<div class="medpet-id"><h4>' + esc(p.name) + '</h4>' +
          '<div class="mmeta">' + petMetaLine(p) + '</div></div>' +
        '<div class="mstat">' +
          '<b>' + list.length + '</b> record' + (list.length === 1 ? '' : 's') +
          (spend ? ' \u00b7 <b>' + money0(spend) + '</b>' : '') +
          (open ? ' <span class="tag warn">' + open + ' follow-up due</span>' : '') +
        '</div>' +
      '</div>';

    list.forEach(function (m) {
      h += medRecHtml(m);
      if (LEDGER && LEDGER.pet && LEDGER.pet.toLowerCase() === p.name.toLowerCase()) {
        h += ledgerHtml(p.name);
      }
      h += '</div>';
    });
    h += '</div>';
  });
  el.innerHTML = h;
}

function ledgerHtml(pet) {
  var L = LEDGER;
  var h = '<details class="ledger"><summary>💳 ' + esc(pet) + ' payment ledger (' +
    (L.totalPaid ? money0(L.totalPaid) + ' paid' : 'from the ' + esc(L.pet) + ' Vet tab') + ')</summary>' +
    '<div class="tscroll" style="margin-top:8px"><table><thead><tr><th>Remarks</th><th>Date</th>' +
    '<th class="n">Charge</th><th class="n">Paid</th><th class="n">Balance</th><th>Paid on</th></tr></thead><tbody>';
  L.rows.forEach(function (r) {
    h += '<tr><td>' + esc(r.remarks) + '</td><td class="nowrap">' + esc(r.dateText || '—') + '</td>' +
      '<td class="n">' + (r.balance !== null ? money0(r.balance) : '—') + '</td>' +
      '<td class="n">' + (r.paid ? money0(r.paid) : '—') + '</td>' +
      '<td class="n">' + (r.remaining !== null ? money0(r.remaining) : '—') + '</td>' +
      '<td class="nowrap">' + (r.paidOn ? fmtDate(r.paidOn) : '—') + '</td></tr>';
  });
  if (L.totalPaid) {
    h += '<tr class="totalrow"><td colspan="3">Total amount paid</td><td class="n">' +
      money0(L.totalPaid) + '</td><td colspan="2"></td></tr>';
  }
  return h + '</tbody></table></div></details>';
}

/* ================= EXPENSES ================= */
function renderExpChips() {
  var el = document.getElementById('expChips');
  if (!el) return;
  var all = allExpenses();
  var counts = { All: all.length, Vaccine: 0, Deworm: 0, Medical: 0 };
  all.forEach(function (x) { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  var otherN = otherCats().length;   /* categories, matching the table rows */
  var tabs = [{ k: 'All', l: '\uD83E\uDE7A Vet expenses' },
              { k: 'Other', l: '\uD83D\uDED2 Supplies' }];
  counts.Other = otherN;
  el.innerHTML = tabs.map(function (t) {
    return '<button class="chip' + (UI.expCat === t.k ? ' active' : '') + '" type="button" ' +
      'data-expcat="' + t.k + '">' + t.l + ' <span class="c">' + (counts[t.k] || 0) + '</span></button>';
  }).join('');
}

function renderForecast() {
  var el = document.getElementById('expForecast');
  var card = document.getElementById('expForecastCard');
  if (!el) return;
  if (UI.expCat === 'Medical' || UI.expCat === 'Other') {
    if (card) card.hidden = true;
    return;
  }
  if (card) card.hidden = (UI.expCat === 'Other');
  var f = forecast(UI.expCat);
  var note = document.getElementById('expForecastNote');
  el.innerHTML = '<table><thead><tr><th>Window</th><th class="n">Renewals due</th>' +
    '<th class="n">Estimated cost</th></tr></thead><tbody>' +
    '<tr><td>Next 30 days</td><td class="n">' + f.n30 + '</td><td class="n">' + money(f.d30) + '</td></tr>' +
    '<tr><td>Next 90 days</td><td class="n">' + f.n90 + '</td><td class="n">' + money(f.d90) + '</td></tr>' +
    '<tr class="totalrow"><td>Next 12 months</td><td class="n">' + f.n365 +
    '</td><td class="n">' + money(f.d365) + '</td></tr></tbody></table>';
  if (note) {
    note.textContent = f.noCost
      ? 'Estimated from the last cost paid for that pet + vaccine. ' + f.noCost +
        ' renewal(s) have no cost of their own yet, so they use the average for that vaccine.'
      : 'Estimated from the last cost paid for that pet + vaccine.';
  }
}

function monthLabel(ym) {
  var p = String(ym).split('-');
  return MONS[+p[1] - 1] + ' ' + p[0];
}

function renderOther() {
  var s = otherSummary();

  var el = document.getElementById('expOtherCats');
  if (!el) return;
  if (!s.cats.length) {
    el.innerHTML = '<div class="muted">No rows in the Supplies Expenses block of the sheet yet.</div>';
  } else {
    var h = '<table class="pretty"><thead><tr><th>Category / item</th><th class="n">Packs</th>' +
      '<th>Last purchase</th><th class="n">Days since</th><th class="n">Lasts</th>' +
      '<th>Next expected</th><th>Paid with</th><th class="n">Cost</th></tr></thead><tbody>';
    var packsTot = 0;
    s.cats.forEach(function (c) {
      var nb = (c.buys || []).length;
      var rb = Math.max(0, nb - 1);
      packsTot += nb;
      h += '<tr class="tgroup"><td colspan="8"><b>' + esc(c.name) + '</b>' +
        ' <span class="muted">\u00b7 ' + nb + ' pack' + (nb === 1 ? '' : 's') + ' \u00b7 ' +
        money0(c.spend) + '</span>' +
        (rb ? ' <span class="tag lav">' + rb + ' re-buy</span>' : '') + '</td></tr>';
      (c.byItem || []).forEach(function (it) {
        h += '<tr><td class="ind">' + esc(it.item) + '</td>' +
          '<td class="n">' + it.packs + '</td>' +
          '<td class="nowrap">' + (it.last ? fmtDate(it.last) : '\u2014') + '</td>' +
          '<td class="n">' + (it.daysSince === null ? '\u2014' : it.daysSince + ' d') + '</td>' +
          '<td class="n">' + (it.gap ? Math.round(it.gap) + ' d' : '<span class="muted">\u2014</span>') + '</td>' +
          '<td class="nowrap">' + (it.nextExpected ? '~' + fmtDate(it.nextExpected) : '<span class="muted">\u2014</span>') + '</td>' +
          '<td class="nowrap muted">' + esc(it.pays.join(' / ') || '\u2014') + '</td>' +
          '<td class="n">' + money0(it.cost) + '</td></tr>';
      });
    });
    h += '<tr class="totalrow"><td>All supplies</td><td class="n">' + packsTot +
      '</td><td colspan="5"></td><td class="n">' + money0(s.spend) + '</td></tr></tbody></table>';
    el.innerHTML = h;
  }

  var sel = document.getElementById('expOtherSpend');
  var curMonth = isoToday().slice(0, 7);
  if (!s.payMonths.length) {
    sel.innerHTML = '<div class="muted">No dated purchase in the sheet yet.</div>';
  } else {
    var sh = '<table class="pretty"><thead><tr><th>Month</th>' +
      '<th class="n col-sav">\uD83C\uDFE6 Maribank Savings</th>' +
      '<th class="n">\uD83D\uDCB3 Maribank CC</th><th class="n">\uD83D\uDECD Spay Later</th>' +
      '<th class="n">Total</th></tr></thead><tbody>';
    var tS = 0, tC = 0, tP = 0, nTot = 0;
    s.payMonths.forEach(function (r) {
      var isNow = r.month === curMonth;
      tS += r.savings; tC += r.cc; tP += r.spay;
      sh += '<tr><td class="nowrap"><b>' + monthLabel(r.month) + '</b>' +
        (isNow ? ' <span class="tag warn">this month</span>' : '') + '</td>' +
        '<td class="n col-sav">' + (r.savings ? money(r.savings) : '\u2014') + '</td>' +
        '<td class="n">' + (r.cc ? money(r.cc) : '\u2014') + '</td>' +
        '<td class="n">' + (r.spay ? money(r.spay) : '\u2014') + '</td>' +
        '<td class="n"><b>' + money(r.total) + '</b></td></tr>';
    });
    sh += '<tr class="totalrow"><td>Total</td>' +
      '<td class="n col-sav">' + money(tS) + '</td><td class="n">' + money(tC) + '</td>' +
      '<td class="n">' + money(tP) + '</td><td class="n">' + money(tS + tC + tP) + '</td></tr></tbody></table>';
    sel.innerHTML = sh;
  }
  document.getElementById('expOtherSpendNote').textContent =
    'Maribank Savings is money actually taken out of the account that month; Maribank CC and Spay Later are ' +
    'the payments due that month. Savings this month (' + monthLabel(curMonth) + '): ' + money(s.thisMonth) +
    ' \u00b7 average ' + money(s.avgMonth) + '/month across ' + s.spendMonths.length +
    ' month' + (s.spendMonths.length === 1 ? '' : 's') + '.';

  var mel = document.getElementById('expOtherMonths');
  if (!s.months.length) {
    mel.innerHTML = '<div class="muted">Nothing to pay \u2014 no Maribank CC or Spay Later due dates yet.</div>';
  } else {
    var m = '<table class="pretty"><thead><tr><th>Month</th><th class="n">\uD83D\uDCB3 Maribank CC</th>' +
      '<th class="n">\uD83D\uDECD Spay Later</th><th class="n">Total to pay</th>' +
      '<th>Status</th></tr></thead><tbody>';
    var tc = 0, ts = 0;
    s.months.forEach(function (r) {
      var paid = !!UI.otherPaid[r.month];
      tc += r.CC; ts += r.Spay;
      m += '<tr class="' + (paid ? 'paidrow' : '') + '">' +
        '<td class="nowrap"><b>' + monthLabel(r.month) + '</b>' +
          (paid ? '<span class="tag ok" style="margin-left:7px">\u2713 paid</span>' : '') + '</td>' +
        '<td class="n">' + (r.CC ? money(r.CC) : '\u2014') + '</td>' +
        '<td class="n">' + (r.Spay ? money(r.Spay) : '\u2014') + '</td>' +
        '<td class="n"><b>' + money(r.CC + r.Spay) + '</b></td>' +
        '<td class="nowrap"><button class="btn sm" type="button" data-paidmonth="' + r.month + '">' +
          (paid ? 'Undo' : 'Mark paid') + '</button></td></tr>';
    });
    m += '<tr class="totalrow"><td>Total</td><td class="n">' + money(tc) + '</td>' +
      '<td class="n">' + money(ts) + '</td><td class="n">' + money(tc + ts) + '</td><td></td></tr></tbody></table>';
    mel.innerHTML = m;
  }
  document.getElementById('expOtherPayNote').textContent =
    'Only Maribank CC and Spay Later are listed here \u2014 savings charges are already paid out of the account. ' +
    'Per-payment figures come from the \u201cTotal Amount Paid/To be Paid\u201d column (Cost \u00f7 Payment Term if blank). ' +
    '\u201cMark paid\u201d greys the month out and is remembered on this device.';
}

function renderOtherPacks() {
  /* packs per month, split by description, each with its own cost */
  var el = document.getElementById('expOtherPacks');
  if (!el) return;
  var s = otherSummary();
  var note = document.getElementById('expOtherPacksNote');

  var months = {}, order = [];
  s.cats.forEach(function (c) {
    (c.buys || []).forEach(function (b) {
      if (!b.date) return;
      var mk = b.date.slice(0, 7);
      if (!months[mk]) { months[mk] = { month: mk, packs: 0, cost: 0, items: {}, order: [] }; order.push(mk); }
      var M = months[mk];
      var key = (b.item || c.name) + '|' + c.name;
      if (!M.items[key]) { M.items[key] = { item: b.item || c.name, cat: c.name, packs: 0, cost: 0 }; M.order.push(key); }
      M.items[key].packs += 1;
      M.items[key].cost += Number(b.cost) || 0;
      M.packs += 1;
      M.cost += Number(b.cost) || 0;
    });
  });

  if (!order.length) {
    el.innerHTML = '<div class="muted">No dated supply purchase in the sheet yet.</div>';
    if (note) note.textContent = '';
    return;
  }

  order.sort();
  var h = '<table class="pretty"><thead><tr><th>Month</th><th>Description</th><th>Category</th>' +
    '<th class="n">Packs</th><th class="n">Cost</th></tr></thead><tbody>';
  var tP = 0, tC = 0;
  order.forEach(function (mk) {
    var M = months[mk];
    var isNow = mk === isoToday().slice(0, 7);
    tP += M.packs; tC += M.cost;
    h += '<tr class="tgroup"><td colspan="5"><b>' + monthLabel(mk) + '</b>' +
      (isNow ? ' <span class="tag warn">this month</span>' : '') +
      ' <span class="muted">\u00b7 ' + M.packs + ' pack' + (M.packs === 1 ? '' : 's') +
      ' \u00b7 ' + money0(M.cost) + '</span></td></tr>';
    M.order.forEach(function (k) {
      var it = M.items[k];
      h += '<tr><td></td>' +
        '<td><b>' + esc(it.item) + '</b></td>' +
        '<td class="muted">' + esc(it.cat) + '</td>' +
        '<td class="n">' + it.packs + '</td>' +
        '<td class="n">' + money0(it.cost) + '</td></tr>';
    });
  });
  h += '<tr class="totalrow"><td>All supplies</td><td colspan="2"></td><td class="n">' + tP +
    '</td><td class="n">' + money0(tC) + '</td></tr></tbody></table>';
  el.innerHTML = h;

  if (note) {
    note.textContent = 'One pack = one purchase row in the sheet (an installment plan counts once). ' +
      'The month is the Repurchase Date you typed; each description carries its own count and cost.';
  }
}

function renderExpenses() {
  /* the category chips are gone from this page: show every section */
  if (!document.getElementById('expChips')) UI.expCat = 'All';
  renderExpChips();
  var isOther = UI.expCat === 'Other';
  ['expForecastCard', 'expCatCard', 'expPetCard', 'expEntryCard'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.hidden = isOther;
  });
  var oc = document.getElementById('expOtherCard');
  if (oc) oc.hidden = !isOther;
  if (!oc || !oc.hidden) { renderOther(); renderOtherPacks(); }

  var t = expTotals(expList(UI.expCat));
  var catLabel = (UI.expCat === 'All' || isOther) ? '' : UI.expCat + ' ';
  var os = otherSummary();
  var stats = isOther ? [
    { k: 'lav', n: money0(os.spend), l: 'Total purchase cost' },
    { k: 'ok', n: money0(os.savings), l: 'Maribank Savings used' },
    { k: 'warn', n: money0(os.ccMonth), l: 'Maribank CC / month' },
    { k: 'bad', n: money0(os.spayMonth), l: 'Spay Later / month' }
  ] : [
    { k: 'lav', n: money0(t.total), l: catLabel + 'spend' },
    { k: 'ok', n: money0(t.thisYear), l: 'This year (' + isoToday().slice(0, 4) + ')' },
    { k: 'warn', n: money0(t.thisMonth), l: 'This month' },
    { k: 'bad', n: money0(t.avgPerPet), l: 'Avg per pet' }
  ];
  var statsEl = document.getElementById('expStats');
  if (statsEl) statsEl.innerHTML = stats.map(function (s) {
    return '<div class="astat ' + s.k + '" style="cursor:default"><span class="n">' + s.n +
      '</span><span class="l">' + s.l + '</span></div>';
  }).join('');

  var ALL_CATS = [{ k: 'Vaccine', cls: 'v', emoji: '\uD83D\uDC89' },
                  { k: 'Deworm', cls: 'w', emoji: '\uD83E\uDDF1' },
                  { k: 'Medical', cls: 'm', emoji: '\uD83E\uDE7A' }];
  var CATS = UI.expCat === 'All' ? ALL_CATS : ALL_CATS.filter(function (c) { return c.k === UI.expCat; });
  var byCat = {};
  t.list.forEach(function (x) {
    var c = byCat[x.cat] || (byCat[x.cat] = { v: 0, n: 0 });
    c.v += x.amount; c.n += 1;
  });

  /* ---- per-category cards (All view only) ---- */
  var catCard = document.getElementById('expCatCard');
  if (catCard) catCard.hidden = (UI.expCat !== 'All');
  var catsEl = document.getElementById('expCats');
  if (catsEl) {
    catsEl.innerHTML = CATS.map(function (c) {
      var d = byCat[c.k] || { v: 0, n: 0 };
      return '<div class="astat catcard ' + c.cls + '">' +
        '<span class="l">' + c.emoji + ' ' + c.k + '</span>' +
        '<span class="n">' + money0(d.v) + '</span>' +
        '<span class="sub">' + d.n + ' entr' + (d.n === 1 ? 'y' : 'ies') + '</span></div>';
    }).join('');
  }

  /* ---- bars ---- */
  var barsEl = document.getElementById('expBars');
  var max = Math.max(1, Math.max.apply(null, CATS.map(function (c) {
    return (byCat[c.k] || { v: 0 }).v;
  })));
  barsEl.innerHTML = CATS.map(function (c) {
    var d = byCat[c.k] || { v: 0, n: 0 };
    return '<div class="bar-row"><span>' + esc(c.k) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="width:' +
      Math.max(3, Math.round(d.v / max * 100)) + '%"></span></span>' +
      '<span class="bar-val">' + money0(d.v) + '</span></div>';
  }).join('');

  /* ---- pets x category pivot with a totals row ---- */
  var petTitle = document.getElementById('expPetTitle');
  if (petTitle) petTitle.textContent = '\uD83D\uDC3E Spend by Pet' + (UI.expCat === 'All' ? '' : ' \u2014 ' + UI.expCat);
  var entryTitle = document.getElementById('expEntryTitle');
  if (entryTitle) entryTitle.textContent = '\uD83D\uDCCB ' + (UI.expCat === 'All' ? 'All Vet Expense Entries' : UI.expCat + ' Entries');
  var petEl = document.getElementById('expByPet');
  if (!t.list.length) {
    petEl.innerHTML = '<div class="muted">No ' + (UI.expCat === 'All' ? '' : UI.expCat + ' ') +
      'cost has been entered in the sheet yet' +
      (UI.expCat === 'All' ? '.' : ' — add a Cost cell in that column and it lands here.') + '</div>';
  } else {
    var per = {}, keys = [];
    t.list.forEach(function (x) {
      if (!per[x.pet]) { per[x.pet] = { n: 0, total: 0 }; keys.push(x.pet); }
      per[x.pet][x.cat] = (per[x.pet][x.cat] || 0) + x.amount;
      per[x.pet].n += 1;
      per[x.pet].total += x.amount;
    });
    keys.sort(function (a, b) { return per[b].total - per[a].total; });

    var ph = '<table class="pretty"><thead><tr><th>Pet</th>' +
      CATS.map(function (c) { return '<th class="n">' + c.emoji + ' ' + c.k + '</th>'; }).join('') +
      '<th class="n">Entries</th><th class="n">Total</th></tr></thead><tbody>';
    var tot = { Vaccine: 0, Deworm: 0, Medical: 0, n: 0, total: 0 };
    keys.forEach(function (k) {
      var r = per[k];
      ph += '<tr><td class="nowrap"><b>' + esc(k) + '</b></td>';
      CATS.forEach(function (c) {
        var v = r[c.k] || 0;
        tot[c.k] += v;
        ph += '<td class="n' + (v ? '' : ' zero') + '">' + (v ? money(v) : '\u2014') + '</td>';
      });
      tot.n += r.n; tot.total += r.total;
      ph += '<td class="n">' + r.n + '</td><td class="n"><b>' + money(r.total) + '</b></td></tr>';
    });
    ph += '<tr class="totalrow"><td>' + (UI.expCat === 'All' ? 'All pets' : 'All pets \u2014 ' + UI.expCat) + '</td>' +
      CATS.map(function (c) { return '<td class="n">' + money(tot[c.k]) + '</td>'; }).join('') +
      '<td class="n">' + tot.n + '</td><td class="n">' + money(tot.total) + '</td></tr>' +
      '</tbody></table>';
    petEl.innerHTML = ph;
  }

  /* ---- every entry ---- */
  var tblEl = document.getElementById('expTable');
  if (!t.list.length) {
    tblEl.innerHTML = '<div class="muted">No expense entries yet.</div>';
    return;
  }
  var cls = { Vaccine: 'v', Deworm: 'w', Medical: 'm' };
  var h = '<table class="pretty"><thead><tr><th>Date</th><th>Pet</th><th>Category</th>' +
    '<th>Description</th><th class="n">Amount</th></tr></thead><tbody>';
  t.list.forEach(function (x) {
    h += '<tr><td class="nowrap">' + esc(x.date ? fmtDate(x.date) : x.dateText) + '</td>' +
      '<td class="nowrap"><b>' + esc(x.pet) + '</b></td>' +
      '<td class="nowrap"><span class="tag cat ' + (cls[x.cat] || '') + '">' + esc(x.cat) + '</span></td>' +
      '<td class="muted">' + esc(x.desc) + '</td>' +
      '<td class="n">' + money(x.amount) + '</td></tr>';
  });
  h += '<tr class="totalrow"><td colspan="4">Total (' + t.list.length + ' entries' +
    (UI.expCat === 'All' ? '' : ' \u00b7 ' + UI.expCat) + ')</td>' +
    '<td class="n">' + money(t.total) + '</td></tr></tbody></table>';
  tblEl.innerHTML = h;
}

/* ================= PET DETAIL (lightbox) ================= */
function openPet(name) {
  var p = null;
  PETS.forEach(function (x) { if (x.name === name) p = x; });
  if (!p) return;
  UI.currentPet = name;
  var lb = document.getElementById('lb');
  document.getElementById('lbTitle').textContent = p.name;

  var h = petHeroHtml(p);

  h += weightCardHtml(p);

  VAC_TYPES.forEach(function (t) {
    var evs = (p[t.key] && p[t.key].events) || [];
    h += '<div class="card"><div class="cardhead"><h3>' + esc(t.label) + ' shots on record</h3></div>';
    if (!evs.length) {
      h += '<div class="muted">No entry yet in the sheet (row shows “TBA”).</div>';
    } else {
      h += '<div class="tscroll"><table><thead><tr><th>Date</th><th>Remarks</th><th class="n">Cost</th>' +
        '</tr></thead><tbody>';
      evs.forEach(function (e) {
        h += '<tr><td class="nowrap">' + esc(e.dateText || fmtDate(e.date)) + '</td>' +
          '<td class="muted">' + richHtml(e.remarksRich, e.remarks || '—') + '</td>' +
          '<td class="n">' + (e.cost ? money(e.cost) : '—') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '</div>';
  });

  h += '<div class="card"><div class="cardhead"><h3>Medical history</h3></div>';
  if (!(p.medical || []).length) {
    h += '<div class="muted">No medical record for ' + esc(p.name) + ' yet.</div>';
  } else {
    p.medical.forEach(function (m) {
      var d = m.followUp ? daysUntil(m.followUp) : null;
      h += '<div class="mrec"><div class="m-top"><b>' +
        richHtml(m.conditionRich, m.condition || 'Medical record') + '</b>' +
        (m.followUp ? statusTag({ status: d < 0 ? 'overdue' : (d <= 30 ? 'soon' : 'ok'), days: d }) : '') + '</div>' +
        (m.remarks ? '<p>' + richHtml(m.remarksRich, m.remarks) + '</p>' : '') +
        '<div class="m-meta"><span>🗓 ' + esc(m.dateText || '—') + '</span>' +
        (m.followUp ? '<span>🔁 ' + fmtDate(m.followUp) + '</span>' : '') +
        (m.cost ? '<span>💸 ' + money(m.cost) + '</span>' : '') + '</div></div>';
    });
    if (LEDGER && LEDGER.pet && LEDGER.pet.toLowerCase() === p.name.toLowerCase()) {
      h += ledgerHtml(p.name);
    }
  }
  h += '</div>';

  var mine = allExpenses().filter(function (x) { return x.pet === p.name; });
  var tot = mine.reduce(function (s, x) { return s + x.amount; }, 0);
  h += '<div class="card"><div class="cardhead"><h3>Vet spending</h3>' +
    '<span class="muted">' + mine.length + ' entries · ' + money(tot) + '</span></div>';
  if (!mine.length) h += '<div class="muted">No cost recorded for ' + esc(p.name) + '.</div>';
  else {
    h += '<div class="tscroll"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th>' +
      '<th class="n">Amount</th></tr></thead><tbody>';
    mine.forEach(function (x) {
      h += '<tr><td class="nowrap">' + esc(x.date ? fmtDate(x.date) : x.dateText) + '</td>' +
        '<td class="nowrap">' + esc(x.cat) + '</td><td class="muted">' + esc(x.desc) + '</td>' +
        '<td class="n">' + money(x.amount) + '</td></tr>';
    });
    h += '<tr class="totalrow"><td colspan="3">Total</td><td class="n">' + money(tot) + '</td></tr>' +
      '</tbody></table></div>';
  }
  h += '</div>';

  document.getElementById('lbBody').innerHTML = h;
  lb.classList.add('show');
  document.body.style.overflow = 'hidden';
}

function petHeroHtml(p) {
  var r = vacInfo(p, 'rabies'), w = vacInfo(p, 'deworm'), ws = weightSummary(p);
  var spend = allExpenses().filter(function (x) { return x.pet === p.name; })
    .reduce(function (s, x) { return s + x.amount; }, 0);
  var tag = function (info, icon, label) {
    var cls = info.status === 'overdue' ? 'bad' : info.status === 'soon' ? 'warn'
            : info.status === 'nodate' ? 'grey' : 'lav';
    return '<span class="tag ' + cls + '">' + icon + ' ' + label + ': ' +
      (info.due ? (info.source === 'interval' ? '\u2248 ' : '') + shortDate(info.due) + ' (' + relDays(info.days) + ')' : 'no date yet') + '</span>';
  };
  return '<div class="pcard-hero">' +
    '<div class="big-avatar">' + esc(p.name.slice(0, 1).toUpperCase()) + '</div>' +
    '<div class="hid">' +
      '<h2>' + esc(p.name) + '</h2>' +
      '<div class="hmeta">' + petMetaLine(p) + '</div>' +
      '<div class="htags">' + tag(r, '\uD83D\uDC89', 'Anti-Rabies') + tag(w, '\uD83E\uDDF1', 'Deworm') + '</div>' +
    '</div>' +
    '<div class="hstats">' +
      (ws ? '<div><span>Weight</span><b>' + fmtKg(ws.last.kg) + '</b></div>' : '') +
      '<div><span>Medical</span><b>' + (p.medical || []).length + '</b></div>' +
      '<div><span>Vet spend</span><b>' + money0(spend) + '</b></div>' +
    '</div>' +
  '</div>';
}

function weightSpark(pts) {
  var W = 320, H = 92, pad = 12;
  var vals = pts.map(function (p) { return p.kg; });
  var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
  if (max === min) max = min + 0.001;
  var n = pts.length;
  var X = function (i) { return pad + (W - 2 * pad) * (n === 1 ? 0.5 : i / (n - 1)); };
  var Y = function (v) { return H - pad - (H - 2 * pad) * ((v - min) / (max - min)); };
  var path = '', dots = '';
  pts.forEach(function (p, i) {
    path += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.kg).toFixed(1) + ' ';
    dots += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p.kg).toFixed(1) +
            '" r="3.2" fill="#E8578E"/>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="weight trend">' +
    '<path d="' + path.trim() + '" fill="none" stroke="#B99BDD" stroke-width="2.5" ' +
    'stroke-linecap="round" stroke-linejoin="round"/>' + dots +
    '<text x="' + pad + '" y="' + (H - 2) + '" font-size="9.5" fill="#6B4A5E">' + fmtKg(min) + '</text>' +
    '<text x="' + (W - pad) + '" y="' + (H - 2) + '" font-size="9.5" fill="#6B4A5E" text-anchor="end">' +
    fmtKg(max) + '</text></svg>';
}

function weightCardHtml(p) {
  var w = petWeights(p), s = weightSummary(p);
  if (!s) return '';
  var delta = '';
  if (s.delta !== null) {
    var flat = Math.abs(s.delta) < 0.001;
    delta = '<span class="' + (flat ? '' : (s.delta > 0 ? 'up' : 'down')) + '">' +
      (flat ? '↔ no change' : (s.delta > 0 ? '▲ +' : '▼ −') + fmtKg(Math.abs(s.delta))) +
      '</span>';
  }
  return '<div class="card"><div class="cardhead"><h3>Weight</h3>' +
    '<span class="muted">read from the Remarks notes in the sheet</span></div>' +
    '<div class="wstat"><b>' + fmtKg(s.last.kg) + '</b>' +
    '<span>on ' + fmtDate(s.last.date) + '</span>' + delta +
    '<span>' + w.length + ' reading' + (w.length === 1 ? '' : 's') + '</span></div>' +
    (w.length >= 2
      ? '<div class="wplot">' + weightSpark(w) + '</div>'
      : '<div class="legend">Write “Weight: 3.2kg” in a Remarks cell on the sheet and each new entry ' +
        'adds a point to the trend.</div>') +
    '</div>';
}

function printPet() {
  var name = UI.currentPet, pet = null;
  PETS.forEach(function (p) { if (p.name === name) pet = p; });
  if (!pet) return;
  document.getElementById('printDoc').innerHTML = printDocHtml(pet);
  document.body.classList.add('printing');
  var done = function () {
    document.body.classList.remove('printing');
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.__printDocReady = pet.name;
  setTimeout(function () { window.print(); }, 80);
}

function vacBlockHtml(p, kind, label) {
  var i = vacInfo(p, kind);
  return '<div class="astat" style="cursor:default;border-top-color:' +
    (i.status === 'overdue' ? 'var(--bad)' : i.status === 'soon' ? 'var(--warn)' : 'var(--rose)') + '">' +
    '<span class="n" style="font-size:16px">' + esc(label) + '</span>' +
    '<span class="l" style="text-transform:none;letter-spacing:0">' +
    (i.due ? (i.source === 'interval' ? '\u2248 ' : '') + fmtDate(i.due) + ' \u00b7 ' + relDays(i.days) : 'no date set') + '</span>' +
    '<span style="margin-top:4px">' + statusTag(i) + '</span></div>';
}

function closeLb() {
  document.getElementById('lb').classList.remove('show');
  document.body.style.overflow = '';
}

/* ================= render + events ================= */
function render() {
  renderStats();
  renderPets();
  renderOverviewExp();
  renderVacTabs();
  renderVacStats();
  renderVacTable();
  renderMedical();
  renderExpenses();
  renderForecast();
}

document.addEventListener('click', function (e) {
  var t = e.target;
  var nav = t.closest ? t.closest('[data-page]') : null;
  if (nav && nav.classList.contains('nav-btn')) { setPage(nav.getAttribute('data-page')); return; }

  var pm = t.closest ? t.closest('[data-paidmonth]') : null;
  if (pm) {
    var mk = pm.getAttribute('data-paidmonth');
    if (UI.otherPaid[mk]) delete UI.otherPaid[mk];
    else UI.otherPaid[mk] = true;
    try { localStorage.setItem('petOtherPaid', JSON.stringify(UI.otherPaid)); } catch (e) {}
    renderOther();
    renderOtherPacks();
    return;
  }

  var ec = t.closest ? t.closest('[data-expcat]') : null;
  if (ec) {
    UI.expCat = ec.getAttribute('data-expcat');
    try { localStorage.setItem('petExpView', UI.expCat); } catch (e) {}
    render();
    return;
  }

  var vk = t.closest ? t.closest('[data-vkind]') : null;
  if (vk) { UI.vacKind = vk.getAttribute('data-vkind'); UI.vacFilter = 'all'; render(); return; }

  var st = t.closest ? t.closest('[data-stat]') : null;
  if (st) {
    var f = st.getAttribute('data-stat');
    UI.statFilter = (UI.statFilter === f) ? null : f;
    renderStats(); renderPets();
    return;
  }

  var cs = t.closest ? t.closest('[data-clearstat]') : null;
  if (cs) { UI.statFilter = null; renderStats(); renderPets(); return; }

  var vac = t.closest ? t.closest('[data-vac]') : null;
  if (vac) { gotoVacFilter(vac.getAttribute('data-vac')); return; }

  var pet = t.closest ? t.closest('[data-pet]') : null;
  if (pet) { openPet(pet.getAttribute('data-pet')); return; }

  var got = t.closest ? t.closest('[data-goto]') : null;
  if (got) { e.preventDefault(); setPage(got.getAttribute('data-goto')); return; }

  var ics = t.closest ? t.closest('[data-ics]') : null;
  if (ics) {
    var sc = ics.getAttribute('data-ics');
    if (sc === 'kind') downloadICSKind(UI.vacKind); else downloadICS(sc);
    return;
  }

  if (t.id === 'lbPrint') { printPet(); return; }
  if (t.id === 'lbClose' || t.id === 'lb') { closeLb(); }
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeLb();
});

(function boot() {
  var s = document.getElementById('search');
  if (s) s.addEventListener('input', function () { UI.search = this.value; renderPets(); });
  render();

  /* installable + offline (https only, so local dev stays uncached) */
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline is a bonus */ });
    });
  }
})();
