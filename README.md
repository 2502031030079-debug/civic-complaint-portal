# Civic Complaint & Grievance Portal (v3.1)

A web portal where citizens file civic complaints (potholes, garbage, power cuts and more).
Each complaint is routed by email to the right local department, with State and Central offices in CC.
Citizens can then track it, and officers update it from a password-protected desk.

## Features

| Area | What it does |
|---|---|
| **File Complaint** | A form with checks on every field. It has 11 departments and every state/UT with its districts. Smart triage suggests the department and priority. You can also dictate by voice, pin the place on a map or by GPS, and attach a photo by click or drag & drop (up to 5 MB). |
| **Track Status** | Look up a complaint by Reference ID, email or mobile number. Shows a 5-stage progress bar, an SLA countdown, the activity log, the officer in charge, and before/after photos. Has a printable receipt. Citizens can rate the fix or reopen the complaint once it is resolved. |
| **Civic Map** | A public map of complaints that hides names and contact details. You can filter by department and support an issue with "Me Too". |
| **Analytics** | Real numbers from the data: resolution rate, average time to resolve, SLA adherence, status breakdown, department volume and district performance. |
| **Officer Portal** | Password login. Shows summary counters and an SLA-overdue flag. You can search and filter, change status or priority, assign an officer, upload a proof photo and export to CSV. The citizen gets an email when the status changes. |

## Run it

```bash
npm install
npm start          # normal run (sends real emails if SMTP is configured)
npm run demo       # same, but with ALL email sending turned off
```

Open http://localhost:3000

## Settings (`.env`)

Copy `.env.example` to `.env` and fill it in.

| Key | Meaning |
|---|---|
| `EMAIL_ENABLED` | `false` stops all outgoing email. **Use this for demos.** The routing map contains real-looking government addresses. |
| `SMTP_*`, `DEFAULT_FROM_EMAIL` | Gmail SMTP settings (use a Google *App Password*) |
| `ADMIN_PASSWORD` | Password for the Officer Portal. If empty, a one-time password is printed in the console. |
| `TOKEN_SECRET` | A random secret used to sign officer logins |

## Project structure

```
server.js        Express server: API routes, email templates, login, validation
storage.js       JSON-file storage, analytics, keyword classifier
data-maps.json   Department email routing (local / state / central)
data/            complaints.json (the database)
uploads/         Photos uploaded by citizens and officers
public/          index.html + script.js (the whole front end)
```

## API summary

| Method | Route | Who |
|---|---|---|
| POST | `/api/submit-complaint` | Public (max 10 per 15 min per device) |
| GET | `/api/complaints/track/:idOrEmailOrPhone` | Public |
| POST | `/api/complaints/:id/feedback` | Public (only after the complaint is resolved) |
| POST | `/api/complaints/:id/upvote` | Public |
| GET | `/api/complaints/public` | Public (no personal data) |
| GET | `/api/analytics` | Public |
| POST | `/api/ai/classify` | Public |
| POST | `/api/admin/login` | Officer |
| GET | `/api/admin/complaints` | Officer (token) |
| GET | `/api/admin/export.csv` | Officer (token) |
| POST | `/api/admin/complaints/:id/update` | Officer (token) |
| GET | `/api/health` | Public |
