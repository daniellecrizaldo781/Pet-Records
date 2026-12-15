# Pet Records

Pink one-glance dashboard for the pets: **vaccine / deworm renewals**, **medical history**
and **vet expenses**. Reads the Google Sheet directly — no editing here, edit the sheet.

- Sheet: `Vet Record` tab (`13s3Vc3y6WVp9-6krtCtCNq7EcFEjV2sBK78Nm0qfeOc`)
- Live site: https://daniellecrizaldo781.github.io/Pet-Records/

## How it works

```
Google Sheet "Vet Record"  ->  sync_sheets.py  ->  data.js  ->  index.html (static page)
                                 ^
                                 GitHub Action every 15 min (.github/workflows/sync.yml)
```

`data.js` is generated. Never edit it by hand — the next sync overwrites it.

## Pages

| Page | Shows |
|---|---|
| **Overview** | Overdue / due-in-30-days / coming-in-90-days / no-date counters, the alert banner, every pet as a card (tap = detail), vet spend snapshot |
- **Vaccines** | Two tabs — **Anti-Rabies** and **Deworm** — each with its own overdue / due-in-30 / coming-up / no-date counters, a soonest-first table and its own "add these dates to calendar" button |
| **Medical** | Every MEDICAL RECORDS entry: condition, remarks, treatment dates, follow-up countdown, cost. Tyla's payment ledger opens underneath |
| **Vet Expenses** | Total / this year / this month / average per pet, spend by category and by pet, every cost entry, CSV download |

## What "due" means

The dashboard uses **one rule** so it is right whether the sheet date is a past shot or a
future renewal:

- If the date on the sheet is **still ahead** of today → that date *is* the renewal date.
- If the date is **already past** → it was the shot, so the next renewal is **12 months later**.

Status: `Overdue` (red) · `Due ≤30 days` (amber) · `Coming ≤90 days` (lavender) ·
`Scheduled` · `No date yet` (row says TBA).

Counters are **per pet × vaccine** (15 pets × 2 vaccines = 30 rows).

## Adding records in the sheet

- **Vaccine / deworm**: type the next date in the next empty `Date` column of that pet's row
  (and a `Cost` if you paid). Each column triple is one event. Add more triple columns
  whenever you like — the parser picks up any number of them.
- **Medical**: fill a `Condition | Remarks | Cost | Date | Follow Up` group in the
  MEDICAL RECORDS block. A `Follow Up` date inside 30 days raises an alert.
- **Expenses**: every non-zero `Cost` cell (vaccines + medical) becomes an expense entry.

## Alerts

A web page cannot push a notification while it is closed, so the reliable alert is the
calendar: press **📅 Add these to my calendar** (or "Add all due dates") and import the
`.ics` into your phone — every event carries a **7-days-before** and a **day-of** alarm.
On top of that, anything overdue or due within 30 days is shown in red/amber the moment the
page opens.

## Local run

```bash
python sync_sheets.py       # rebuild data.js from the sheet
python -m http.server 8123  # then open http://localhost:8123
```
