# Pet Records

Pink one-glance dashboard for the pets: **vaccine / deworm renewals**, **medical history**
and **vet expenses**. Reads the Google Sheet directly — no editing here, edit the sheet.

- Sheet: `Vet Record` tab (`13s3Vc3y6WVp9-6krtCtCNq7EcFEjV2sBK78Nm0qfeOc`)
- Live site: https://daniellecrizaldo781.github.io/Pet-Records/

## How it works

```
Google Sheet "Vet Record"  ->  sync_sheets.py  ->  data.js   ->  index.html (static page)
                                             \->  pets.ics  ->  phone / Google calendar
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

## Alerts — subscribe once, it stays current

The scheduled tasks publish a **calendar feed**:

```
https://petrecords.daniellecrizaldo.com/pets.ics
```

`sync_sheets.py` rewrites it on every run (every 15 min), so the feed always holds the
current due dates — renewals plus vet follow-ups, each with a **7-days-before** and a
**day-of** alarm. Subscribe to it once instead of importing events by hand:

- **iPhone / iPad**: Settings → Apps → Calendar → Accounts → Add Account → Other →
  Add Subscribed Calendar → paste the URL → Next → leave **Remove Alarms OFF** → Save.
- **Google Calendar**: desktop web → *Other calendars* → **+** → **From URL** → paste → Add.
  (The Google Calendar app has no URL-subscribe button; add it on the web and it shows up
  in the app on every device.)

Subscribed calendars refresh a few times a day, not instantly — iOS on open/background
fetch, Google every few hours. A web page can never push a notification while it is
closed, so this feed is the closest thing to a real reminder. On top of that, anything
overdue or due within 30 days is shown in red/amber the moment the page opens, and the
**📅** buttons still exist for one-off imports.

## Local run

```bash
python sync_sheets.py       # rebuild data.js from the sheet
python -m http.server 8123  # then open http://localhost:8123
```
