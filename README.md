# Idea Throne — Backend Automation

Automation backend for the **Idea Throne** nightly marketing lecture community
(9:30 PM IST). Built on **n8n**, timezone **Asia/Kolkata**. This repo holds the
n8n workflows, database schema, architecture docs, and generators so any
teammate can clone and continue on another machine.

> ⚠️ **No secrets live in this repo.** All tokens/keys are supplied at runtime
> via n8n **Credentials** and **environment variables** (names only are listed
> below). Never commit real values.

## Repo layout

```
db/          schema.sql              — Postgres/Supabase schema (members, sessions, attendance)
workflows/   wf1_registration.json   — Registration intake (WordPress → webhook → DB → WhatsApp)
             wf2_reminders.json      — Daily reminders (19:30 & 21:20 IST)
             wf3_recording.json      — Post-session (Zoom → YouTube unlisted → attendance → missed)
docs/        architecture.svg/.html  — Data-flow diagram (open .html for a Download-PNG button)
             backend_audit.md        — Backend audit notes
scripts/     build_workflows.js      — Regenerates the 3 workflow JSONs
             build_diagram.js        — Regenerates the architecture diagram
```

## Current status
- All 3 workflows are **built, validated, and deployed to n8n as INACTIVE**.
- n8n version at build time: **1.123.5** (node typeVersions pinned accordingly; Crypto node is v1).
- **Data layer decision pending:** Airtable (best mobile editing for the non-technical owner)
  vs Supabase/Postgres + NocoDB. See `docs/architecture.svg`.

## Credentials / environment variables to configure in n8n (values NOT in repo)
| Credential (n8n) | Used by |
|---|---|
| Postgres **or** Airtable (data store) | all workflows |
| Meta WhatsApp Cloud API (`httpHeaderAuth`: `Authorization: Bearer <token>`) | all WhatsApp sends |
| Zoom Server-to-Server OAuth (`oAuth2Api`) | wf3 participants |
| YouTube OAuth2 (`youTubeOAuth2Api`) | wf3 upload |

Environment variables: `WHATSAPP_PHONE_NUMBER_ID`, `ZOOM_WEBHOOK_SECRET_TOKEN`.

## How to use
1. **DB:** run `db/schema.sql` in Supabase/Postgres (or replicate as Airtable tables).
2. **Import workflows:** in n8n → *Workflows → Import from File* → each file in `workflows/`.
3. **Attach credentials** on the DB/HTTP/Zoom/YouTube nodes; set the env vars above.
4. Keep workflows **INACTIVE** until credentials + WhatsApp templates are ready, then activate.
5. **WhatsApp templates** (Meta, category *Utility*): `idea_throne_confirm`, `idea_throne_t2h`
   (`{{topic}}`), `idea_throne_t10` (`{{zoom_link}}`), `idea_throne_missed` (`{{youtube_link}}`).

## Regenerating artifacts
`scripts/*.js` were run with Node on the original machine and write to absolute paths —
edit the output paths at the bottom of each script before running elsewhere.

## Security / compliance notes
- Webhook endpoints should verify a shared secret/HMAC (WordPress→n8n, Zoom CRC already implemented).
- India **DPDP Act 2023**: consent + timestamp captured, opt-out supported, data minimized.
- Serve n8n over HTTPS in production (no `localhost`); least-privilege DB role; automated backups.
