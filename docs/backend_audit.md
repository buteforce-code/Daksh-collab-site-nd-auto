# Idea Throne — "Everything After the Website": Deep Backend Audit & Recommended Build

**Prepared for:** Dhyan (Buteforce) · **Project:** Idea Throne community automation · **Target:** live before July 1
**Scope:** every system that runs *after* a visitor submits the register form — DB, WhatsApp, reminders, Zoom, recordings, attendance, payments, compliance, cost at scale.

---

## 0. The one recommended stack (no options — this is the plan)

| Layer | Pick | Why |
|---|---|---|
| Capture form | Sharad's WordPress page → **webhook** | His lane; you only consume the POST |
| Database | **Supabase** (Postgres, free) | Free, SQL, scales to 200 trivially |
| Automation engine | **n8n self-hosted** (₹450/mo VPS) | Cheapest, best cron + webhooks, unlimited runs |
| WhatsApp | **Meta Cloud API direct** (or AiSensy free tier) | No BSP markup; utility templates are cheap |
| Daily input (topic + Zoom link) | **1 Google Form / Sheet row** Daksh fills | Keeps "real-time, no syllabus" without you doing it nightly |
| Video | **Zoom Pro** (cloud recording + reports) | Daksh already uses Zoom |
| Recording archive | **Zoom → YouTube unlisted** (auto) | Free storage + the link you send |
| Payments / tiers | **Razorpay Subscriptions** | 7-day trial + ₹1,999/2,999/3,999 recurring |

**All-in running cost: ~₹1,500–2,500/mo at launch** (Zoom Pro is the biggest single line; messaging is pennies). HubSpot would be ₹7–8 lakh/yr — this is ~2–3% of that.

**The critical path is NOT the code — it's Meta Business Verification + template approval. Start that today.**

---

## 1. The flow (what happens after submit)

```
[WordPress form: name + mobile + consent ✔]
        │ webhook (POST)
        ▼
[n8n] → insert into Supabase `members` → fire WhatsApp "confirmation" template
        │
        ├── daily 19:30 IST cron → read today's `sessions` row → send "T-2h + topic" to all active members
        ├── daily 21:20 IST cron → send "T-10min + Zoom link"
        │
[Zoom session runs] → recording.completed webhook
        ▼
[n8n] → download recording → upload to YouTube (unlisted) → save link to `sessions`
        ▼
pull Zoom attendance report → find PAID members who did NOT attend
        ▼
send "sorry you missed it + recording link" template to those paid no-shows
```

---

## 2. Component audit

### A. WhatsApp messaging — the heart (and the bottleneck)

**Two ways in:**
- **Meta Cloud API (direct):** no middleman markup. You pay Meta per message only. Best cost; slightly more setup (you host the integration in n8n). **Recommended.**
- **BSP (AiSensy / Wati / Interakt):** easier dashboards. **AiSensy** charges *no markup* on Meta rates and has a ₹0 "Free Forever" tier; **Wati** pay-as-you-go ₹999/500 credits; **Interakt** adds ~12–15% markup. Use AiSensy if you want a UI; otherwise go direct.

**Template categories (this matters for cost AND speed):**
- **Utility** templates = operational (confirmations, appointment/event reminders). **Approve in <6 hrs, <5% rejection.** Your confirmation + both reminders + "missed session" all qualify as utility. Per-message ≈ **₹0.12–0.15.**
- **Marketing** templates = promos. Approve in 12–24 hrs, **15–20% rejection**, must include opt-out. Avoid for the core flow.

**🔴 The gating items (as of Jan 2026, required before ANY template sends):**
1. **Meta Business Verification** — can take **1–5 business days**. This is the long pole.
2. **A public privacy-policy URL** on the Idea Throne domain.
3. WhatsApp Business number (a number not already on a personal WhatsApp).

> **Action today:** start Business Verification, publish a 1-page privacy policy, and submit the 4 utility templates. Everything else can be built in parallel while Meta reviews.

### B. Automation engine — n8n vs Make vs Zapier

| | n8n self-host | Make | Zapier |
|---|---|---|---|
| Cost (this scale) | **~₹450/mo VPS, unlimited runs** | Free 1,000 ops then ~$9/mo | $20–30+/mo, priced per task |
| Cron/scheduling | **Best** (full cron + timezone) | Good | Basic (hourly/daily) |
| Webhooks / custom API | **Best** (HTTP node to anything) | Good | OK |
| Learning curve | Steep (fine for you) | Moderate | Easiest |

**Pick n8n self-hosted.** One execution = one full workflow regardless of steps, so even at 200 members it stays ~₹450/mo. (If you don't want to run a server before July 1, start on **Make free** and migrate — the logic ports over.)

### C. Database — Supabase

Free tier = 500 MB Postgres, plenty for thousands of members. **Watch-out:** free projects pause after ~7 days of *inactivity* — your daily cron keeps it awake, so not an issue; upgrade to Pro ($25/mo) only if you outgrow it.

Schema:
- `members`: id, full_name, mobile, consent_ts, paid_status (trial/active/expired/free), tier, joined_at, opt_out
- `sessions`: id, date, topic, zoom_link, youtube_link, status
- `attendance`: session_id, member_id, attended (bool)

### D. Capture form (hand-off to Sharad)

Give Sharad exactly this so his page and your backend meet cleanly:
- Fields: **Full Name**, **Mobile (+91 validation)**, **consent checkbox** ("I agree to receive session updates on WhatsApp").
- On submit: **POST JSON** to your n8n webhook URL `{ name, mobile, consent }`, then redirect to a "You're in 🎉" thank-you page.
- Any WordPress form plugin with webhooks works (Fluent Forms / WPForms / Forminator).

### E. Scheduling + the daily real-time input

He has "no syllabus," so each evening's **topic + Zoom link** change. Don't let that become your manual job:
- Give Daksh a **single Google Form (or a pinned Sheet row)**: "Today's topic" + "Today's Zoom link."
- n8n reads that row at 19:30 and 21:20 IST and merges it into the templates.
- Times are IST cron; double-check the VPS timezone.

### F. Zoom

- **Zoom Pro (~$13/mo / ~₹1,100)** is required for **cloud recording** and **participant reports**. (He already buys Zoom — just confirm it's Pro+.)
- Use **registration** or just track via the post-meeting **participants report API**.
- `recording.completed` webhook triggers the archive step.

### G. Zoom recording → YouTube unlisted (auto)

Three proven routes:
1. **Open-source `Zoom2Youtube`** (Python/Docker) — downloads new Zoom videos, uploads to YouTube **unlisted**, posts the link. Closest to plug-and-play.
2. **n8n direct:** `recording.completed` → download via Zoom API → YouTube Data API upload (privacyStatus = `unlisted`) → write link to `sessions`.
3. Zapier (needs a Google Drive hop, since YouTube can't pull Zoom's download link directly).
- **YouTube Data API quota:** 10,000 units/day, an upload = 1,600 → **~6 uploads/day**. One session/day is well within free quota — no extension needed.

### H. Attendance & the "missed session" message

- After each session, pull the **Zoom participants report** → mark `attendance`.
- Cross-reference: **paid** members where `attended = false` → send the "sorry you missed it + unlisted link" utility template.
- Free-trial users can be included or excluded per Daksh's rule (he said *paid* users get the recording).

### I. Payments / membership tiers

- **Razorpay Subscriptions** supports a **custom 7-day free trial** (future start date), tiered plans (**₹1,999 / ₹2,999 / ₹3,999**), and **UPI Autopay** for recurring.
- Fees: ~2% gateway + 0.99% subscription + 18% GST (≈ 3.5% all-in per charge). No fixed monthly.
- Razorpay webhook → set `paid_status`/`tier` in Supabase → that flag drives who gets recordings + (later) 1:1 mentoring access.

### J. Compliance (do it right, cheaply)

- **DPDP Act:** substantive obligations enforce from **May 13, 2027** — so no fire drill, but build it in now: a **clear consent checkbox** at signup, a plain-language **privacy policy**, purpose limitation (session updates only), an **opt-out** path, and delete-on-request. Penalties are severe (up to ₹250 cr) and there's **no small-business exemption**, so clean habits now = zero risk later.
- **Meta opt-in:** the consent checkbox + privacy URL also satisfy WhatsApp's opt-in rule. Keep reminders **utility**, not marketing, and you stay in the cheap, fast, low-rejection lane.

---

## 3. Cost at scale (₹/month)

| Item | 10 members | 50 | 200 |
|---|---|---|---|
| WhatsApp (utility msgs) | ~₹30 | ~₹150 | ~₹600–900 |
| Supabase | ₹0 | ₹0 | ₹0 (or $25 Pro if needed) |
| n8n VPS | ~₹450 | ~₹450 | ~₹450 |
| Zoom Pro | ~₹1,100 | ~₹1,100 | ~₹1,100 |
| YouTube API | ₹0 | ₹0 | ₹0 |
| **Tools total** | **~₹1,600** | **~₹1,700** | **~₹2,200** |
| Razorpay | per-charge ~3.5% | — | — |

(If Daksh already pays for Zoom, subtract ₹1,100 → tools ~₹500–1,100/mo, matching the quote you gave.)

---

## 4. Critical path to July 1 (what blocks what)

1. **TODAY — unblock Meta:** Business Verification (1–5 days) + privacy-policy page + WhatsApp number + submit 4 utility templates. *Nothing sends until this clears — it's the long pole.*
2. **TODAY — resolve your lapsed cloud subscription** (needed to host n8n + integrations).
3. **Day 1–2 (parallel):** Supabase schema, n8n webhook + confirmation flow, daily-input Sheet/Form, Sharad's form spec.
4. **Day 2–3:** the two reminder crons + Zoom recording→YouTube + attendance/missed flow.
5. **Day 3–4:** Razorpay trial+tiers (can soft-launch with the free-trial week even if paid tiers land a few days later).
6. **Day 4:** end-to-end dry run with a dummy registrant; hand Sharad the final webhook URL.

> If Business Verification is slow, you can still **launch July 1** by using the **free 7-day trial week** (no payments needed yet) and a **temporary fallback** (e.g., send Day-1 reminders manually or via a personal WhatsApp link) while templates clear. Tell Daksh this contingency up front.

---

## 5. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Meta verification/template delay | Start today; have manual fallback for week 1 |
| Daksh's nightly topic/link input | One Google Form — make it idiot-proof |
| Zoom not on Pro tier | Confirm today; cloud recording + reports need it |
| Free-tier Supabase pause | Daily cron keeps it active |
| Scope creep ("just add…") | One-line written scope; new asks = new line |
| DPDP later | Consent + privacy + opt-out from day one |

---

## 6. Sources
- WhatsApp API India / templates / opt-in: messagecentral.com, ojiva.ai, Meta for Developers
- n8n vs Make vs Zapier: doit.software, massivegrid.com
- Zoom→YouTube: github.com/Welltory/Zoom2Youtube, Zapier
- YouTube API quota: developers.google.com/youtube, getphyllo.com
- Razorpay Subscriptions: razorpay.com/subscriptions
- DPDP Act: leegality.com, complyzero.com, innovatrixinfotech.com
