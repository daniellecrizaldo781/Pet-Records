#!/usr/bin/env python3
"""
Build data.js for the Pet Records dashboard from the link-shared Google Sheet.

Source tab: "Vet Record"
  - ANTI RABIES RECORD block  -> per pet, N x (Date | Remarks | Cost)
  - DEWORM RECORD block       -> per pet, N x (Date | Remarks | Cost)
  - MEDICAL RECORDS block     -> per pet, N x (Condition | Remarks | Cost | Date | Follow Up)
Source tab: "Tyla Vet" -> payment ledger (optional, shown on the medical detail).

No credentials needed: the sheet is link-shared, so the plain export URL works.
Run:  python sync_sheets.py
Out:  data.js
"""
import datetime
import io
import json
import re
import sys
import urllib.request

try:
    import openpyxl
except ImportError:  # pragma: no cover
    sys.exit("openpyxl is required:  pip install openpyxl")

SHEET_ID = "13s3Vc3y6WVp9-6krtCtCNq7EcFEjV2sBK78Nm0qfeOc"
XLSX_URL = "https://docs.google.com/spreadsheets/d/%s/export?format=xlsx" % SHEET_ID
VET_TAB = "Vet Record"
LEDGER_TAB = "Tyla Vet"
OUT_FILE = "data.js"

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}
DATE_RE = re.compile(r"(\d{1,2})\s*[-\s/]\s*([A-Za-z]{3,9})\s*[-\s/,]\s*(\d{4}|\d{2})")
ISO_RE = re.compile(r"(\d{4})-(\d{1,2})-(\d{1,2})")


def fetch_xlsx():
    req = urllib.request.Request(XLSX_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
    if not raw.startswith(b"PK"):
        sys.exit(
            "The sheet download was not an .xlsx (got %d bytes starting %r).\n"
            "Fix: Share -> General access -> 'Anyone with the link' -> Viewer."
            % (len(raw), raw[:40])
        )
    return raw


def to_iso(v):
    """Return YYYY-MM-DD for a date cell (datetime, '06-Jan-2027', '9-Dec-2026 to ...'), else None."""
    if v is None:
        return None
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    s = str(v).strip()
    if not s:
        return None
    m = ISO_RE.search(s)
    if m:
        try:
            return "%04d-%02d-%02d" % (int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    m = DATE_RE.search(s)
    if m:
        mon = MONTHS.get(m.group(2)[:3].lower())
        if mon:
            y = int(m.group(3))
            if y < 100:
                y += 2000
            return "%04d-%02d-%02d" % (y, mon, int(m.group(1)))
    return None


def num(v):
    """Money/number cell -> float, else None. Handles 'P21,795.00', '₱1,200', 0."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip()
    if not s:
        return None
    s = re.sub(r"[^0-9.\-]", "", s.replace(",", ""))
    if s in ("", "-", ".", "-."):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def text(v):
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%d-%b-%Y")
    return str(v).strip()


def grid(ws):
    rows = []
    for r in range(1, ws.max_row + 1):
        rows.append([ws.cell(r, c).value for c in range(1, ws.max_column + 1)])
    return rows


def parse_vet_tab(ws):
    rows = grid(ws)
    ncols = len(rows[0]) if rows else 0

    blocks = []          # [{kind, header:{}, pets:[...]}]
    cur = None
    layout = None        # for the current block: list of column groups
    kind = None

    for i, row in enumerate(rows):
        first = text(row[0]) if row else ""
        low = first.lower()

        if "anti rabies" in low or "anti-rabies" in low or "antirabies" in low:
            kind, layout, cur = "rabies", None, {"kind": "rabies", "title": first, "pets": []}
            blocks.append(cur)
            continue
        if "deworm" in low:
            kind, layout, cur = "deworm", None, {"kind": "deworm", "title": first, "pets": []}
            blocks.append(cur)
            continue
        if "medical record" in low and first:
            kind, layout, cur = "medical", None, {"kind": "medical", "title": first, "pets": []}
            blocks.append(cur)
            continue
        if not first or "total cost" in low:
            continue
        if cur is None:
            continue

        if low == "pet name":
            # vaccine blocks: header row carries Date/Remarks/Cost triples
            if kind in ("rabies", "deworm"):
                groups = []
                for c in range(1, ncols):
                    if text(row[c]).lower() == "date":
                        groups.append({"date": c, "remarks": c + 1, "cost": c + 2})
                layout = groups
            else:
                # medical block: the row AFTER "Pet Name" carries the sub-labels
                nxt = rows[i + 1] if i + 1 < len(rows) else []
                groups = []
                for c in range(1, len(nxt)):
                    if text(nxt[c]).lower() == "condition":
                        groups.append({
                            "cond": c, "remarks": c + 1, "cost": c + 2,
                            "date": c + 3, "follow": c + 4,
                        })
                layout = groups
            continue

        if not layout:
            continue

        pet = {"name": first}

        if kind in ("rabies", "deworm"):
            events = []
            for g in layout:
                raw_date = row[g["date"]] if g["date"] < len(row) else None
                remarks = text(row[g["remarks"]]) if g["remarks"] < len(row) else ""
                cost = num(row[g["cost"]]) if g["cost"] < len(row) else None
                iso = to_iso(raw_date)
                raw_txt = text(raw_date)
                if iso or remarks or cost:
                    events.append({
                        "date": iso,
                        "dateText": raw_txt,
                        "remarks": remarks,
                        "cost": cost,
                    })
            pet["events"] = events
            # "TBA" in a Date cell is a real state: the pet has no renewal date yet
            pet["undated"] = not any(e["date"] for e in events)
        else:
            recs = []
            for g in layout:
                get = lambda k: row[g[k]] if g[k] < len(row) else None
                cond = text(get("cond"))
                remarks = text(get("remarks"))
                cost = num(get("cost"))
                raw_date = get("date")
                date_txt = text(raw_date)
                iso = to_iso(raw_date)
                follow = to_iso(get("follow"))
                follow_txt = text(get("follow"))
                if cond or remarks or cost or date_txt:
                    recs.append({
                        "condition": cond,
                        "remarks": remarks,
                        "cost": cost,
                        "date": iso,
                        "dateText": date_txt,
                        "followUp": follow,
                        "followUpText": follow_txt,
                    })
            pet["records"] = recs

        cur["pets"].append(pet)

    # drop empty pet rows in the medical block only (a vaccine row with "TBA" is real)
    for b in blocks:
        if b["kind"] == "medical":
            b["pets"] = [p for p in b["pets"] if p.get("records")]

    return blocks


def parse_ledger(ws):
    """Tyla Vet tab -> rows of the payment ledger + total paid."""
    rows = grid(ws)
    out, total_paid = [], None
    for row in rows[1:]:
        a = text(row[0]) if row else ""
        if not a:
            continue
        if "total amount paid" in a.lower():
            for v in row:
                n = num(v)
                if n:
                    total_paid = n
            continue
        out.append({
            "remarks": a,
            "date": to_iso(row[1]) if len(row) > 1 else None,
            "dateText": text(row[1]) if len(row) > 1 else "",
            "balance": num(row[3]) if len(row) > 3 else None,
            "paid": num(row[4]) if len(row) > 4 else None,
            "remaining": num(row[5]) if len(row) > 5 else None,
            "paidOn": to_iso(row[6]) if len(row) > 6 else None,
        })
    pet = LEDGER_TAB.replace("Vet", "").strip()
    return {"rows": out, "totalPaid": total_paid, "pet": pet}


WEIGHT_RE = re.compile(
    r"(?i)(?:weight|wt\.?|timbang)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(kgs?|kilos?|kilograms?|g|grams?|gr)\b")
WEIGHT_KG_ONLY = re.compile(r"(?i)\b(\d+(?:[.,]\d+)?)\s*(kgs?|kilos?|kilograms?)\b")

# vaccine renewal intervals, in months (baked into data.js so the page + feed agree)
INTERVALS = {"rabies": 12, "deworm": 6}


def weight_kg(match_value, unit):
    v = float(str(match_value).replace(",", "."))
    return v / 1000.0 if unit.lower().startswith("g") else v


def parse_weights(events):
    """Pull 'Weight: 300g' style notes out of the Remarks cells."""
    out = []
    for e in events:
        if not e.get("date") or not e.get("remarks"):
            continue
        txt = e["remarks"]
        m = WEIGHT_RE.search(txt)
        if not m:
            # a bare '3.2 kg' is safe to read; a bare '300g' could be a dose -> ignore
            m = WEIGHT_KG_ONLY.search(txt)
        if not m:
            continue
        out.append({
            "date": e["date"],
            "kg": round(weight_kg(m.group(1), m.group(2)), 3),
            "text": m.group(0).strip(),
        })
    out.sort(key=lambda x: x["date"])
    return out


def ph_now():
    """Sync stamp in Philippine time (the Actions runner is UTC)."""
    try:
        from zoneinfo import ZoneInfo
        return datetime.datetime.now(ZoneInfo("Asia/Manila")).strftime("%d %b %Y, %I:%M %p")
    except Exception:
        return datetime.datetime.utcnow().strftime("%d %b %Y, %I:%M %p UTC")


# ---------------------------------------------------------------- calendar feed
ICS_FILE = "pets.ics"


def _today():
    return datetime.date.today()


def _days_until(iso):
    y, m, d = (int(x) for x in iso.split("-"))
    return (datetime.date(y, m, d) - _today()).days


def _add_months(iso, months):
    import calendar
    y, m, d = (int(x) for x in iso.split("-"))
    m += months
    y += (m - 1) // 12
    m = (m - 1) % 12 + 1
    return "%04d-%02d-%02d" % (y, m, min(d, calendar.monthrange(y, m)[1]))


def _next_day(iso):
    y, m, d = (int(x) for x in iso.split("-"))
    return (datetime.date(y, m, d) + datetime.timedelta(days=1)).strftime("%Y-%m-%d")


def _ics_esc(s):
    return (str(s or "").replace("\\", "\\\\").replace(";", "\\;")
            .replace(",", "\\,").replace("\n", "\\n"))


def next_due(events, months=12):
    """Same rule as the dashboard: a future date IS the renewal date; a past date
    was the shot, so the next renewal is 12 months later."""
    dated = [e for e in events if e.get("date")]
    if not dated:
        return None
    due = max(dated, key=lambda e: e["date"])["date"]
    if _days_until(due) < 0:
        due = _add_months(due, months)
    return due


def build_ics(payload):
    """Subscribable calendar feed: due renewals + vet follow-ups, each with a
    7-days-before and a day-of alarm."""
    items = []
    for p in payload["pets"]:
        slug = "".join(ch for ch in p["name"].lower() if ch.isalnum()) or "pet"
        for kind, label in (("rabies", "Anti-Rabies"), ("deworm", "Deworm")):
            due = next_due(p[kind]["events"], INTERVALS.get(kind, 12))
            if due:
                items.append({
                    "uid": "%s-%s@petrecords" % (slug, kind),
                    "due": due,
                    "title": "%s - %s renewal" % (p["name"], label),
                    "desc": "%s renewal for %s (from the Pet Records sheet)." % (label, p["name"]),
                })
        for i, m in enumerate(p["medical"]):
            if not m.get("followUp"):
                continue
            items.append({
                "uid": "%s-followup%d@petrecords" % (slug, i),
                "due": m["followUp"],
                "title": "%s - vet follow-up" % p["name"],
                "desc": (m.get("condition") or "Follow-up"),
            })

    items.sort(key=lambda x: (x["due"], x["title"]))
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Pet Records//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Pet Records - vaccines",
        "NAME:Pet Records - vaccines",
        "X-WR-TIMEZONE:Asia/Manila",
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
    ]
    for it in items:
        d = it["due"].replace("-", "")
        lines += [
            "BEGIN:VEVENT",
            "UID:" + it["uid"],
            "DTSTAMP:%sT000000Z" % d,
            "DTSTART;VALUE=DATE:" + d,
            "DTEND;VALUE=DATE:" + _next_day(it["due"]).replace("-", ""),
            "SUMMARY:" + _ics_esc(it["title"]),
            "DESCRIPTION:" + _ics_esc(it["desc"]),
            "TRANSP:TRANSPARENT",
            "BEGIN:VALARM", "TRIGGER:-P7D", "ACTION:DISPLAY",
            "DESCRIPTION:" + _ics_esc(it["title"] + " - 1 week to go"), "END:VALARM",
            "BEGIN:VALARM", "TRIGGER:-PT9H", "ACTION:DISPLAY",
            "DESCRIPTION:" + _ics_esc(it["title"] + " - today"), "END:VALARM",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n", len(items)


def build():
    raw = fetch_xlsx()
    wb = openpyxl.load_workbook(io.BytesIO(raw), data_only=True)

    if VET_TAB not in wb.sheetnames:
        sys.exit("Tab %r not found. Tabs present: %s" % (VET_TAB, wb.sheetnames))

    blocks = parse_vet_tab(wb[VET_TAB])
    ledger = None
    for name in wb.sheetnames:
        if name.strip().lower() == LEDGER_TAB.strip().lower():
            ledger = parse_ledger(wb[name])

    by_kind = {b["kind"]: b for b in blocks}
    for k in ("rabies", "deworm", "medical"):
        if k not in by_kind:
            sys.exit("Block %r not found in the %r tab - has it been renamed?" % (k, VET_TAB))

    # union of pet names, in sheet order
    pets = []
    seen = set()
    for b in blocks:
        for p in b["pets"]:
            n = p["name"]
            if n not in seen:
                seen.add(n)
                pets.append({
                    "name": n,
                    "rabies": {"events": []},
                    "deworm": {"events": []},
                    "medical": [],
                })
    index = {p["name"]: p for p in pets}
    for b in blocks:
        for p in b["pets"]:
            tgt = index[p["name"]]
            if b["kind"] == "medical":
                tgt["medical"] = p.get("records", [])
            else:
                tgt[b["kind"]] = {"events": p.get("events", []), "undated": p.get("undated", False)}

    for pet in pets:
        pet["weights"] = parse_weights(pet["rabies"]["events"] + pet["deworm"]["events"])

    # ---- sanity gate: never publish an empty dashboard ----
    n_events = sum(len(p["rabies"]["events"]) + len(p["deworm"]["events"]) for p in pets)
    n_med = sum(len(p["medical"]) for p in pets)
    if not pets:
        sys.exit("GUARD: parsed 0 pets - refusing to write data.js")
    if n_events == 0 and n_med == 0:
        sys.exit("GUARD: parsed 0 vaccine/medical rows - refusing to write data.js")

    payload = {
        "generated": ph_now(),
        "sheetId": SHEET_ID,
        "tab": VET_TAB,
        "blocks": [{"kind": b["kind"], "title": b["title"]} for b in blocks],
        "pets": pets,
        "intervals": INTERVALS,
        "ledger": ledger,
    }
    return payload, (len(pets), n_events, n_med)


def main():
    payload, counts = build()
    js = "window.PET_DATA = %s;\n" % json.dumps(payload, ensure_ascii=False, indent=1)
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        f.write(js)
    ics, n_ics = build_ics(payload)
    with open(ICS_FILE, "w", encoding="utf-8", newline="") as f:
        f.write(ics)
    print("wrote %s  (pets=%d, vaccine events=%d, medical records=%d)" % ((OUT_FILE,) + counts))
    print("wrote %s  (%d calendar events)" % (ICS_FILE, n_ics))
    for p in payload["pets"]:
        r = p["rabies"]["events"]
        d = p["deworm"]["events"]
        print("  %-9s rabies=%-1d %-12s deworm=%-1d %-12s medical=%d" % (
            p["name"],
            len(r), (r[-1]["dateText"] if r else "-"),
            len(d), (d[-1]["dateText"] if d else "-"),
            len(p["medical"]),
        ))
    if payload["ledger"]:
        print("  ledger rows=%d totalPaid=%s" % (
            len(payload["ledger"]["rows"]), payload["ledger"]["totalPaid"]))


if __name__ == "__main__":
    main()
