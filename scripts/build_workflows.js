// Builder for the 3 "Idea Throne" n8n workflows.
// Emits wf1.json, wf2.json, wf3.json (POST-ready bodies for /api/v1/workflows).
const fs = require('fs');
const path = require('path');
const OUT = __dirname;

const settings = { executionOrder: 'v1', timezone: 'Asia/Kolkata' };
const WA_URL = "=https://graph.facebook.com/v21.0/{{ $env.WHATSAPP_PHONE_NUMBER_ID }}/messages";

// ---- helpers -------------------------------------------------------------
function http(name, id, pos, jsonBodyExpr, opts = {}) {
  return {
    id, name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.4, position: pos,
    parameters: {
      method: 'POST', url: WA_URL,
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: jsonBodyExpr,
      options: { response: { response: { neverError: false } } }
    },
    retryOnFail: true, maxTries: 3, waitBetweenTries: 2000, onError: 'continueErrorOutput',
    notes: opts.notes || 'Meta WhatsApp Cloud API send. Auth via httpHeaderAuth credential (Authorization: Bearer <token>). phone_number_id from $env. Retries 3x; failures routed to error output.'
  };
}
function code(name, id, pos, mode, js, notes) {
  return { id, name, type: 'n8n-nodes-base.code', typeVersion: 2, position: pos,
    parameters: { mode, jsCode: js }, notes: notes || '' };
}
function pg(name, id, pos, query, replacementExpr, notes) {
  const p = { operation: 'executeQuery', query, options: {} };
  if (replacementExpr) p.options.queryReplacement = replacementExpr;
  return { id, name, type: 'n8n-nodes-base.postgres', typeVersion: 2.6, position: pos,
    parameters: p, retryOnFail: true, maxTries: 3, waitBetweenTries: 2000,
    notes: notes || 'Supabase Postgres. Parameterized via $1..$n (queryReplacement array) — no string concatenation.' };
}
function ifBool(name, id, pos, leftExpr, notes) {
  return { id, name, type: 'n8n-nodes-base.if', typeVersion: 2.3, position: pos,
    parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
      combinator: 'and', conditions: [ { id: id + '-c', leftValue: leftExpr, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } } ] }, options: {} },
    notes: notes || '' };
}
function respond(name, id, pos, bodyExpr, codeNum, notes) {
  return { id, name, type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.5, position: pos,
    parameters: { respondWith: 'json', responseBody: bodyExpr, options: { responseCode: codeNum } }, notes: notes || '' };
}
function sticky(id, pos, w, h, content) {
  return { id, name: id, type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: pos,
    parameters: { content, height: h, width: w, color: 4 } };
}
function conn(map) { return map; }

// =========================================================================
// WF1 — Registration intake
// =========================================================================
const wf1Nodes = [
  { id: 'wh1', name: 'Webhook – WP Registration', type: 'n8n-nodes-base.webhook', typeVersion: 2.1,
    position: [0, 320], webhookId: 'idea-throne-register', onError: 'continueRegularOutput',
    parameters: { httpMethod: 'POST', path: 'idea-throne-register', responseMode: 'responseNode', options: {} },
    notes: 'POST endpoint for the WordPress registration form. Body: { full_name, mobile, consent }.' },

  code('Validate & Normalize', 'val1', [220, 320], 'runOnceForEachItem',
`const b = $json.body ?? $json;
const name = (b.full_name ?? '').toString().trim();
let raw = (b.mobile ?? '').toString().trim();
const consent = b.consent === true || b.consent === 'true' || b.consent === 1 || b.consent === '1';
let d = raw.replace(/[^0-9+]/g, '');
if (d.startsWith('+91')) {}
else if (d.startsWith('91') && d.length === 12) d = '+' + d;
else if (d.startsWith('0') && d.length === 11) d = '+91' + d.slice(1);
else if (/^[0-9]{10}$/.test(d)) d = '+91' + d;
const validMobile = /^\\+91[6-9][0-9]{9}$/.test(d);
const reasons = [];
if (!name) reasons.push('full_name required');
if (!validMobile) reasons.push('valid +91 mobile required');
if (!consent) reasons.push('consent must be true');
return { full_name: name, mobile: d, mobile_wa: d.replace('+', ''), consent,
  consent_ts: new Date().toISOString(), valid: reasons.length === 0, reason: reasons.join('; ') };`,
    'Normalizes mobile to +91XXXXXXXXXX, validates consent===true. Sets valid + reason.'),

  ifBool('Valid?', 'if1', [440, 320], '={{ $json.valid }}', 'TRUE -> upsert + confirm. FALSE -> 400.'),

  pg('Upsert member', 'pg1', [660, 220],
`INSERT INTO public.members (full_name, mobile, consent_ts, paid_status, joined_at, opt_out)
VALUES ($1, $2, $3, 'trial', now(), false)
ON CONFLICT (mobile) DO UPDATE SET full_name = EXCLUDED.full_name, consent_ts = EXCLUDED.consent_ts
RETURNING id, full_name, mobile, paid_status;`,
    '={{ [ $json.full_name, $json.mobile, $json.consent_ts ] }}',
    'Idempotent upsert on mobile. paid_status defaults to trial. Returns member id.'),

  respond('Respond 200 OK', 'res1', [880, 220],
    '={{ { "status": "ok", "member_id": $json.id, "mobile": $json.mobile, "paid_status": $json.paid_status } }}', 200,
    'Returns 200 to the WordPress form immediately after DB write (before WhatsApp send).'),

  http('WA – Confirm', 'wa1', [1100, 220],
    "={{ JSON.stringify({ messaging_product: 'whatsapp', to: $json.mobile.replace('+',''), type: 'template', template: { name: 'idea_throne_confirm', language: { code: 'en' } } }) }}",
    { notes: 'Sends idea_throne_confirm template. Fire-and-log: a failure here does not affect the 200 already returned to the form.' }),

  code('Log confirm failure', 'log1', [1320, 360], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF1] WhatsApp confirm failed:', JSON.stringify($json));
return $json;`, 'Error branch — surfaces WhatsApp failures in the execution log.'),

  respond('Respond 400 Invalid', 'res1b', [660, 460],
    '={{ { "status": "error", "reason": $json.reason } }}', 400,
    'Validation failed -> 400 with reason.'),

  sticky('WF1_note', [-40, 60], 520, 220,
'## IdeaThrone – Registration intake\nWordPress form -> validate (+91, consent) -> upsert member (trial) -> WhatsApp confirm -> 200.\n\n**Credentials needed:** Supabase Postgres, Meta WhatsApp Cloud API (httpHeaderAuth).\n**Env:** WHATSAPP_PHONE_NUMBER_ID.\n\nIdempotent on members.mobile. Keep INACTIVE until tested.')
];
const wf1Conns = conn({
  'Webhook – WP Registration': { main: [[ { node: 'Validate & Normalize', type: 'main', index: 0 } ]] },
  'Validate & Normalize': { main: [[ { node: 'Valid?', type: 'main', index: 0 } ]] },
  'Valid?': { main: [
    [ { node: 'Upsert member', type: 'main', index: 0 } ],
    [ { node: 'Respond 400 Invalid', type: 'main', index: 0 } ]
  ] },
  'Upsert member': { main: [[ { node: 'Respond 200 OK', type: 'main', index: 0 } ]] },
  'Respond 200 OK': { main: [[ { node: 'WA – Confirm', type: 'main', index: 0 } ]] },
  'WA – Confirm': { main: [
    [],
    [ { node: 'Log confirm failure', type: 'main', index: 0 } ]
  ] }
});

// =========================================================================
// WF2 — Daily reminders (two schedule triggers, two branches)
// =========================================================================
const sessionSQL =
`SELECT s.id, s.topic, s.zoom_link, s.status
FROM (SELECT 1) AS d
LEFT JOIN public.sessions s
  ON s.date = (now() AT TIME ZONE 'Asia/Kolkata')::date
 AND s.status IN ('scheduled','live')
ORDER BY s.id DESC
LIMIT 1;`;
const membersSQL =
`SELECT id, full_name, mobile, replace(mobile,'+','') AS mobile_wa
FROM public.members
WHERE opt_out = false AND paid_status <> 'expired';`;

function reminderBranch(prefix, y, cron, sessionNodeName, templateName, paramExpr, label) {
  const sched = { id: prefix + '-sch', name: prefix + ' Schedule', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.3,
    position: [0, y], parameters: { rule: { interval: [ { field: 'cronExpression', expression: cron } ] } },
    notes: label + ' (cron in Asia/Kolkata per workflow timezone).' };
  const getSession = pg(sessionNodeName, prefix + '-sess', [240, y], sessionSQL, null,
    'Always returns exactly 1 row (LEFT JOIN). id is NULL when no session is scheduled today.');
  const hasSession = ifBool(prefix + ' Has session?', prefix + '-if', [480, y], '={{ $json.id !== null && $json.id !== undefined }}',
    'TRUE -> send. FALSE -> log + stop.');
  const getMembers = pg(prefix + ' Get members', prefix + '-mem', [720, y - 20], membersSQL, null,
    'Active members, not opted out, not expired.');
  const build = code(prefix + ' Build payload', prefix + '-bld', [960, y - 20], 'runOnceForEachItem',
`const sess = $('${sessionNodeName}').first().json;
const to = $json.mobile_wa;
const payload = { messaging_product: 'whatsapp', to, type: 'template',
  template: { name: '${templateName}', language: { code: 'en' },
    components: [ { type: 'body', parameters: [ { type: 'text', text: ${paramExpr} } ] } ] } };
return { to, payload };`, 'Builds one WhatsApp template payload per member, injecting ' + label + ' variable.');
  const send = http(prefix + ' WA send', prefix + '-wa', [1200, y - 20],
    '={{ JSON.stringify($json.payload) }}', { notes: 'Sends ' + templateName + ' to each member. Retries 3x; failures -> error output.' });
  const sendFail = code(prefix + ' Log send fail', prefix + '-lf', [1420, y + 40], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF2] ${templateName} send failed:', JSON.stringify($json));
return $json;`, 'Error branch for failed sends.');
  const noSession = code(prefix + ' Log no session', prefix + '-ns', [720, y + 120], 'runOnceForAllItems',
`console.log('[IdeaThrone][WF2] No session scheduled today — ${label} skipped.');
return [];`, 'No session today -> log and stop (no messages sent).');
  const nodes = [sched, getSession, hasSession, getMembers, build, send, sendFail, noSession];
  const conns = {
    [prefix + ' Schedule']: { main: [[ { node: sessionNodeName, type: 'main', index: 0 } ]] },
    [sessionNodeName]: { main: [[ { node: prefix + ' Has session?', type: 'main', index: 0 } ]] },
    [prefix + ' Has session?']: { main: [
      [ { node: prefix + ' Get members', type: 'main', index: 0 } ],
      [ { node: prefix + ' Log no session', type: 'main', index: 0 } ]
    ] },
    [prefix + ' Get members']: { main: [[ { node: prefix + ' Build payload', type: 'main', index: 0 } ]] },
    [prefix + ' Build payload']: { main: [[ { node: prefix + ' WA send', type: 'main', index: 0 } ]] },
    [prefix + ' WA send']: { main: [ [], [ { node: prefix + ' Log send fail', type: 'main', index: 0 } ] ] }
  };
  return { nodes, conns };
}

const b1 = reminderBranch('T-2h', 240, '30 19 * * *', 'Get session (T-2h)', 'idea_throne_t2h',
  "sess.topic", 'T-2h reminder 19:30 IST — topic');
const b2 = reminderBranch('T-10m', 640, '20 21 * * *', 'Get session (T-10m)', 'idea_throne_t10',
  "sess.zoom_link", 'T-10m reminder 21:20 IST — zoom_link');

const wf2Nodes = [...b1.nodes, ...b2.nodes,
  sticky('WF2_note', [-40, -40], 560, 220,
'## IdeaThrone – Daily reminders\n19:30 IST -> idea_throne_t2h ({{topic}}). 21:20 IST -> idea_throne_t10 ({{zoom_link}}).\nReads the session for today (Asia/Kolkata), sends to active, non-opted-out members.\nNo session today -> logs and does nothing.\n\n**Creds:** Supabase Postgres, Meta WhatsApp Cloud API. **Env:** WHATSAPP_PHONE_NUMBER_ID.')
];
const wf2Conns = { ...b1.conns, ...b2.conns };

// =========================================================================
// WF3 — Post-session recording
// =========================================================================
const wf3Nodes = [
  { id: 'wh3', name: 'Zoom Webhook', type: 'n8n-nodes-base.webhook', typeVersion: 2.1,
    position: [0, 360], webhookId: 'idea-throne-zoom-recording', onError: 'continueRegularOutput',
    parameters: { httpMethod: 'POST', path: 'idea-throne-zoom-recording', responseMode: 'responseNode', options: {} },
    notes: 'Zoom event endpoint. Handles endpoint.url_validation (CRC) and recording.completed.' },

  ifBool('Is URL validation?', 'if3a', [220, 360],
    "={{ $json.body.event === 'endpoint.url_validation' }}", 'TRUE -> CRC handshake. FALSE -> process recording.'),

  { id: 'crc', name: 'CRC HMAC', type: 'n8n-nodes-base.crypto', typeVersion: 1, position: [440, 200],
    parameters: { action: 'hmac', type: 'SHA256', value: '={{ $json.body.payload.plainToken }}',
      dataPropertyName: 'encryptedToken', encoding: 'hex', secret: '={{ $env.ZOOM_WEBHOOK_SECRET_TOKEN }}' },
    notes: 'HMAC-SHA256(plainToken, ZOOM_WEBHOOK_SECRET_TOKEN) hex for Zoom CRC validation.' },

  respond('Respond CRC', 'res3crc', [660, 200],
    '={{ { "plainToken": $(\'Zoom Webhook\').item.json.body.payload.plainToken, "encryptedToken": $json.encryptedToken } }}', 200,
    'Returns plainToken + encryptedToken to validate the Zoom endpoint.'),

  respond('Ack 200', 'res3ack', [440, 460],
    '={{ { "status": "received" } }}', 200, 'Immediate 200 so Zoom does not retry while we process.'),

  code('Parse recording', 'parse3', [660, 460], 'runOnceForEachItem',
`const body = $('Zoom Webhook').item.json.body;
const obj = (body.payload && body.payload.object) || {};
const all = obj.recording_files || [];
const mp4 = all.filter(f => f.file_type === 'MP4').sort((a,b)=> (b.file_size||0)-(a.file_size||0));
const file = mp4[0] || all[0] || {};
return { meeting_uuid: obj.uuid, meeting_id: obj.id, topic: obj.topic || 'Idea Throne',
  start_time: obj.start_time, download_url: file.download_url || '',
  download_token: body.download_token || '', file_type: file.file_type || '' };`,
    'Extracts meeting + best MP4 file + Zoom download_token from the event.'),

  pg('Find session', 'sess3', [880, 460],
`SELECT s.id, s.topic, s.youtube_link
FROM (SELECT 1) AS d
LEFT JOIN public.sessions s
  ON s.date = ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
ORDER BY s.id DESC
LIMIT 1;`,
    '={{ [ $json.start_time ] }}',
    'Maps the Zoom meeting to a session row by IST date. Always returns 1 row.'),

  code('Eval session', 'eval3', [1100, 460], 'runOnceForEachItem',
`const id = $json.id;
const link = $json.youtube_link;
return { session_id: id, already_uploaded: !!link,
  should_process: (id !== null && id !== undefined) && !link };`,
    'should_process = session exists AND no youtube_link yet (idempotency guard).'),

  ifBool('Should process?', 'if3b', [1320, 460], '={{ $json.should_process }}',
    'TRUE -> download/upload/attendance. FALSE -> skip.'),

  code('Log skip', 'logskip3', [1320, 640], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF3] Skipping — no matching session or already uploaded:', JSON.stringify($json));
return $json;`, 'No session match or recording already processed.'),

  { id: 'dl3', name: 'Download recording', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.4, position: [1540, 460],
    parameters: { method: 'GET', url: "={{ $('Parse recording').item.json.download_url }}",
      sendHeaders: true, specifyHeaders: 'keypair',
      headerParameters: { parameters: [ { name: 'Authorization', value: "=Bearer {{ $('Parse recording').item.json.download_token }}" } ] },
      options: { response: { response: { responseFormat: 'file', outputPropertyName: 'data' } } } },
    retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, onError: 'continueErrorOutput',
    notes: 'Downloads the MP4 as binary using the Zoom download_token. Output binary field: data.' },

  { id: 'yt3', name: 'YouTube Upload (unlisted)', type: 'n8n-nodes-base.youTube', typeVersion: 1, position: [1760, 460],
    parameters: { resource: 'video', operation: 'upload',
      title: "=Idea Throne – {{ $('Parse recording').item.json.topic }} – {{ ($('Parse recording').item.json.start_time || '').slice(0,10) }}",
      categoryId: '27', binaryProperty: 'data',
      options: { privacyStatus: 'unlisted', description: "=Idea Throne nightly lecture. Topic: {{ $('Parse recording').item.json.topic }}" } },
    retryOnFail: true, maxTries: 2, waitBetweenTries: 5000, onError: 'continueErrorOutput',
    notes: 'Uploads recording to YouTube as UNLISTED (Education category). Needs youTubeOAuth2Api credential.' },

  code('Build youtube link', 'ytlink3', [1980, 460], 'runOnceForEachItem',
`const id = $json.id || ($json.snippet && $json.resourceId && $json.resourceId.videoId);
return { video_id: id, youtube_link: id ? ('https://youtu.be/' + id) : '' };`,
    'Derives canonical youtu.be link from the uploaded video id.'),

  pg('Save youtube_link', 'savelink3', [2200, 460],
`UPDATE public.sessions SET youtube_link = $1, status = 'done' WHERE id = $2
RETURNING id, youtube_link;`,
    "={{ [ $('Build youtube link').item.json.youtube_link, $('Eval session').item.json.session_id ] }}",
    'Persists the unlisted link and marks the session done.'),

  { id: 'parts3', name: 'Zoom participants', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.4, position: [2420, 460],
    parameters: { method: 'GET',
      url: "=https://api.zoom.us/v2/report/meetings/{{ encodeURIComponent(encodeURIComponent($('Parse recording').item.json.meeting_uuid)) }}/participants?page_size=300",
      authentication: 'genericCredentialType', genericAuthType: 'oAuth2Api',
      options: { response: { response: { neverError: false } } } },
    retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, onError: 'continueErrorOutput',
    notes: 'Zoom report API. UUID double-encoded per Zoom spec. Needs Zoom S2S OAuth (oAuth2Api) credential.' },

  code('Compute attendance set', 'att3', [2640, 460], 'runOnceForEachItem',
`const parts = $json.participants || [];
const names = parts.map(p => (p.name||'').trim().toLowerCase()).filter(Boolean);
return { attended_names: Array.from(new Set(names)),
  session_id: $('Eval session').item.json.session_id,
  youtube_link: $('Build youtube link').item.json.youtube_link };`,
    'Builds the set of attendee names from the Zoom report.'),

  pg('Get paid members', 'paid3', [2860, 460],
`SELECT id, full_name, replace(mobile,'+','') AS mobile_wa
FROM public.members
WHERE paid_status = 'active' AND opt_out = false;`, null,
    'Paid (active) members who could have attended.'),

  code('Find no-shows', 'noshow3', [3080, 460], 'runOnceForAllItems',
`const att = $('Compute attendance set').first().json;
const names = new Set(att.attended_names || []);
const members = $input.all().map(i => i.json);
return members.map(m => ({ json: {
  session_id: att.session_id, member_id: m.id, full_name: m.full_name,
  mobile_wa: m.mobile_wa, youtube_link: att.youtube_link,
  attended: names.has((m.full_name||'').trim().toLowerCase()) } }));`,
    'Marks each paid member attended/absent by matching name against the Zoom attendee set.'),

  pg('Upsert attendance', 'upatt3', [3300, 360],
`INSERT INTO public.attendance (session_id, member_id, attended)
VALUES ($1, $2, $3)
ON CONFLICT (session_id, member_id) DO UPDATE SET attended = EXCLUDED.attended;`,
    '={{ [ $json.session_id, $json.member_id, $json.attended ] }}',
    'Idempotent attendance write for every paid member (attended true/false).'),

  ifBool('Did NOT attend?', 'if3c', [3300, 560], '={{ $json.attended === false }}',
    'TRUE -> paid no-show -> send recording.'),

  http('WA – Missed', 'wamiss3', [3520, 560],
    "={{ JSON.stringify({ messaging_product: 'whatsapp', to: $json.mobile_wa, type: 'template', template: { name: 'idea_throne_missed', language: { code: 'en' }, components: [ { type: 'body', parameters: [ { type: 'text', text: $json.youtube_link } ] } ] } }) }}",
    { notes: 'Sends idea_throne_missed with {{youtube_link}} to paid members who did not attend.' }),

  code('Log missed fail', 'logmiss3', [3740, 620], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF3] idea_throne_missed send failed:', JSON.stringify($json));
return $json;`, 'Error branch for missed-recording sends.'),

  code('Log download fail', 'logdl3', [1540, 660], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF3] recording download failed:', JSON.stringify($json));
return $json;`, 'Error branch — Zoom download failed.'),

  code('Log upload fail', 'logup3', [1760, 660], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF3] YouTube upload failed:', JSON.stringify($json));
return $json;`, 'Error branch — YouTube upload failed.'),

  code('Log participants fail', 'logpart3', [2420, 660], 'runOnceForEachItem',
`console.log('[IdeaThrone][WF3] Zoom participants fetch failed:', JSON.stringify($json));
return $json;`, 'Error branch — participants fetch failed.'),

  sticky('WF3_note', [-40, 60], 560, 240,
'## IdeaThrone – Post-session recording\nZoom recording.completed -> download MP4 -> upload UNLISTED to YouTube -> save link -> attendance -> WhatsApp idea_throne_missed to paid no-shows.\nHandles Zoom CRC (endpoint.url_validation). Idempotent: skips if youtube_link already set.\n\n**Creds:** Supabase Postgres, Zoom S2S OAuth (oAuth2Api), YouTube OAuth2, Meta WhatsApp.\n**Env:** ZOOM_WEBHOOK_SECRET_TOKEN, WHATSAPP_PHONE_NUMBER_ID.')
];

const wf3Conns = {
  'Zoom Webhook': { main: [[ { node: 'Is URL validation?', type: 'main', index: 0 } ]] },
  'Is URL validation?': { main: [
    [ { node: 'CRC HMAC', type: 'main', index: 0 } ],
    [ { node: 'Ack 200', type: 'main', index: 0 } ]
  ] },
  'CRC HMAC': { main: [[ { node: 'Respond CRC', type: 'main', index: 0 } ]] },
  'Ack 200': { main: [[ { node: 'Parse recording', type: 'main', index: 0 } ]] },
  'Parse recording': { main: [[ { node: 'Find session', type: 'main', index: 0 } ]] },
  'Find session': { main: [[ { node: 'Eval session', type: 'main', index: 0 } ]] },
  'Eval session': { main: [[ { node: 'Should process?', type: 'main', index: 0 } ]] },
  'Should process?': { main: [
    [ { node: 'Download recording', type: 'main', index: 0 } ],
    [ { node: 'Log skip', type: 'main', index: 0 } ]
  ] },
  'Download recording': { main: [
    [ { node: 'YouTube Upload (unlisted)', type: 'main', index: 0 } ],
    [ { node: 'Log download fail', type: 'main', index: 0 } ]
  ] },
  'YouTube Upload (unlisted)': { main: [
    [ { node: 'Build youtube link', type: 'main', index: 0 } ],
    [ { node: 'Log upload fail', type: 'main', index: 0 } ]
  ] },
  'Build youtube link': { main: [[ { node: 'Save youtube_link', type: 'main', index: 0 } ]] },
  'Save youtube_link': { main: [[ { node: 'Zoom participants', type: 'main', index: 0 } ]] },
  'Zoom participants': { main: [
    [ { node: 'Compute attendance set', type: 'main', index: 0 } ],
    [ { node: 'Log participants fail', type: 'main', index: 0 } ]
  ] },
  'Compute attendance set': { main: [[ { node: 'Get paid members', type: 'main', index: 0 } ]] },
  'Get paid members': { main: [[ { node: 'Find no-shows', type: 'main', index: 0 } ]] },
  'Find no-shows': { main: [[
    { node: 'Upsert attendance', type: 'main', index: 0 },
    { node: 'Did NOT attend?', type: 'main', index: 0 }
  ]] },
  'Did NOT attend?': { main: [
    [ { node: 'WA – Missed', type: 'main', index: 0 } ],
    []
  ] },
  'WA – Missed': { main: [ [], [ { node: 'Log missed fail', type: 'main', index: 0 } ] ] }
};

// ---- write ---------------------------------------------------------------
const wf1 = { name: 'IdeaThrone – Registration intake', nodes: wf1Nodes, connections: wf1Conns, settings };
const wf2 = { name: 'IdeaThrone – Daily reminders', nodes: wf2Nodes, connections: wf2Conns, settings };
const wf3 = { name: 'IdeaThrone – Post-session recording', nodes: wf3Nodes, connections: wf3Conns, settings };

fs.writeFileSync(path.join(OUT, 'wf1.json'), JSON.stringify(wf1, null, 2));
fs.writeFileSync(path.join(OUT, 'wf2.json'), JSON.stringify(wf2, null, 2));
fs.writeFileSync(path.join(OUT, 'wf3.json'), JSON.stringify(wf3, null, 2));
console.log('WF1 nodes:', wf1Nodes.length, '| WF2 nodes:', wf2Nodes.length, '| WF3 nodes:', wf3Nodes.length);
console.log('Wrote wf1.json, wf2.json, wf3.json to', OUT);
