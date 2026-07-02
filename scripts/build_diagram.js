// Generates idea_throne_architecture.svg — the WordPress -> Bit Integrations -> n8n -> Supabase -> WhatsApp data flow.
const fs = require('fs');
const W = 1800, H = 980;
const FONT = "Segoe UI, Roboto, Helvetica, Arial, sans-serif";
const s = [];
const esc = t => String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function box(x,y,w,h,fill,stroke,title,lines,opt={}){
  const rx = opt.rx ?? 12;
  s.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`);
  const cx = x + w/2;
  let ty = y + 26;
  s.push(`<text x="${cx}" y="${ty}" font-family="${FONT}" font-size="${opt.ts||15}" font-weight="700" fill="${opt.tc||'#0B1F3A'}" text-anchor="middle">${esc(title)}</text>`);
  ty += (opt.gap1||20);
  (lines||[]).forEach(ln=>{
    s.push(`<text x="${cx}" y="${ty}" font-family="${FONT}" font-size="${opt.ls||11.8}" fill="${opt.lc||'#475569'}" text-anchor="middle">${esc(ln)}</text>`);
    ty += (opt.lg||16);
  });
}
function card(x,y,w,h,fill,stroke,title,bullets){
  s.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`);
  s.push(`<text x="${x+16}" y="${y+28}" font-family="${FONT}" font-size="15" font-weight="700" fill="#0B1F3A">${esc(title)}</text>`);
  let ty=y+52;
  bullets.forEach(b=>{ s.push(`<text x="${x+16}" y="${ty}" font-family="${FONT}" font-size="12" fill="#334155">${esc('• '+b)}</text>`); ty+=20; });
}
function zone(x,y,w,h,label){
  s.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#ffffff" stroke="#CBD5E1" stroke-width="1.5" stroke-dasharray="6 5"/>`);
  s.push(`<text x="${x+16}" y="${y+22}" font-family="${FONT}" font-size="13" font-weight="700" fill="#64748B">${esc(label)}</text>`);
}
function arrow(x1,y1,x2,y2,opt={}){
  const col=opt.color||'#334155'; const dash=opt.dashed?'stroke-dasharray="6 5"':'';
  s.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${opt.w||2.2}" ${dash} marker-end="url(#arw)"/>`);
  if(opt.label){ const mx=(x1+x2)/2+(opt.lx||0), my=(y1+y2)/2+(opt.ly||-6);
    s.push(`<text x="${mx}" y="${my}" font-family="${FONT}" font-size="11" font-weight="600" fill="${opt.lcol||'#0f172a'}" text-anchor="middle">${esc(opt.label)}</text>`); }
}
function path(d,opt={}){ const col=opt.color||'#334155';
  s.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="${opt.w||2.2}" ${opt.dashed?'stroke-dasharray="6 5"':''} marker-end="url(#arw)"/>`);
  if(opt.label) s.push(`<text x="${opt.lxp}" y="${opt.lyp}" font-family="${FONT}" font-size="11" font-weight="600" fill="#0f172a" text-anchor="middle">${esc(opt.label)}</text>`);
}

// ---- header ----
s.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#F6F7F9"/>`);
s.push(`<text x="40" y="46" font-family="${FONT}" font-size="27" font-weight="800" fill="#0B1F3A">Idea Throne — Registration Data Flow</text>`);
s.push(`<text x="40" y="74" font-family="${FONT}" font-size="14" fill="#475569">WordPress form → Bit Integrations → n8n (WF1) → Supabase Postgres → WhatsApp confirm · timezone Asia/Kolkata · downstream WF2/WF3 already built</text>`);

// ---- main pipeline (y band ~120-300) ----
const midY = 186;
box(40,120,150,132,'#EEF2F7','#64748B','👤 Member',['Opens site,','fills registration','form in browser'],{tc:'#0B1F3A'});
box(225,120,215,132,'#E8F0FE','#1A73E8','WordPress Site',['Registration form','(CF7 / WPForms block)','consent ✓ · Turnstile','captcha (anti-spam)']);
box(475,120,220,132,'#FFF4E5','#F59E0B','Bit Integrations',['Trigger: form submit','Map: full_name, mobile,','consent → JSON','Action: Outgoing Webhook']);
box(730,120,155,132,'#EEF2F4','#475569','HTTPS / TLS Edge',['Cloudflare Tunnel','(demo) OR domain +','reverse proxy (prod)','port 5678 not public']);
box(920,120,445,182,'#FFF0ED','#EA4B71','n8n — WF1 (Registration intake)',
  ['①  Webhook  — verify shared secret header',
   '②  Validate & Normalize  (+91, consent==true)',
   '③  Upsert member  (idempotent on mobile)',
   '④  Respond 200 JSON  → back to form',
   '⑤  Send WhatsApp confirm  (retry ×3 + error log)'],
  {ls:12,lg:19,gap1:26,tc:'#B4234C'});
box(1420,120,340,132,'#E7F7EE','#16A34A','Supabase — Postgres (source of truth)',
  ['members · sessions · attendance','ACID · UNIQUE(mobile) idempotency','RLS · SSL · least-privilege · backups'],{tc:'#15803D'});

// main arrows
arrow(190,midY,225,midY);
arrow(440,midY,475,midY,{label:'submit'});
arrow(695,midY,730,midY,{label:'POST+secret',ly:-8});
arrow(885,midY,920,midY,{label:'webhook',ly:-8});
arrow(1365,211,1420,200,{label:'SQL upsert',ly:-8});
arrow(1365,211,1420,200,{label:'(parameterized $1..$n)',ly:8});

// return 200 (dashed, routed above)
path(`M1000,120 L1000,96 L585,96 L585,120`,{dashed:true,color:'#94A3B8',label:'HTTP 200 OK (fast ack)',lxp:792,lyp:90});

// ---- WhatsApp confirm branch (y ~360-470) ----
box(920,360,210,100,'#E8FBEE','#25D366','Meta WhatsApp Cloud API',['Graph API /messages','httpHeaderAuth credential','$env phone_number_id']);
box(1180,360,185,100,'#E8FBEE','#128C4B',"Member's WhatsApp",['Receives','idea_throne_confirm ✅','(utility template)']);
arrow(1010,302,1010,360,{label:'⑤ template',lx:-30,ly:0});
arrow(1130,410,1180,410);

// ---- Daksh visibility (right, y ~360-480) ----
box(1420,360,340,110,'#F3EEFE','#7C3AED','Daksh (non-technical) — data visibility',
  ['Supabase Table Editor (read-only login)','— OR — one-way sync → Google Sheet (15 min)','No raw DB access needed']);
arrow(1560,252,1560,360,{label:'read-only',lx:44,ly:0});

// ---- downstream zone (y 500-690) ----
zone(40,500,1720,196,'Downstream automations — already BUILT, currently INACTIVE (activate after demo)');
box(70,540,215,120,'#FFF7ED','#EA580C','⏰ Schedule (Asia/Kolkata)',['19:30 IST → T-2h','21:20 IST → T-10m']);
box(315,540,235,120,'#FFF0ED','#EA4B71','n8n WF2 — Daily reminders',["Reads today's session","+ active members","(not opted-out)"]);
box(580,540,205,120,'#E8FBEE','#25D366','WhatsApp',['idea_throne_t2h {{topic}}','idea_throne_t10 {{zoom_link}}']);
arrow(285,600,315,600); arrow(550,600,580,600);
box(880,540,220,120,'#EFF6FF','#2563EB','🎥 Zoom recording.completed',['Webhook + CRC (HMAC)','download_token → MP4']);
box(1130,540,225,120,'#FFF0ED','#EA4B71','n8n WF3 — Post-session',['MP4 → YouTube (unlisted)','participants → attendance','find paid no-shows']);
box(1385,540,345,120,'#E8FBEE','#25D366','WhatsApp + Supabase',['idea_throne_missed {{youtube_link}}','writes youtube_link + attendance']);
arrow(1100,600,1130,600); arrow(1355,600,1385,600);

// ---- governance band (y 720-940) ----
const gy=720, gh=210, cw=410, gapx=20; let gx=40;
card(gx,gy,cw,gh,'#FEF2F2','#DC2626','🔒 Security',[
  'HTTPS/TLS end-to-end (no localhost in prod)',
  'Webhook shared-secret / HMAC verification',
  'Captcha + rate limiting on the form',
  'Secrets in n8n credentials/$env (never hard-coded)',
  'Supabase RLS + SSL + least-privilege role']);
gx+=cw+gapx;
card(gx,gy,cw,gh,'#EFF6FF','#2563EB','📋 Compliance — India DPDP Act 2023',[
  'Explicit consent + consent_ts stored',
  'Privacy notice + purpose stated on form',
  'Right to withdraw → opt-out (WhatsApp STOP)',
  'Data minimization (only name + mobile)',
  'Fewer sub-processors = smaller DPDP surface']);
gx+=cw+gapx;
card(gx,gy,cw,gh,'#F0FDF4','#16A34A','📈 Scalability',[
  'ACID Postgres, NOT Sheets (no dropped rows)',
  'Idempotent upserts (safe retries)',
  'n8n queue mode (Redis) for high volume',
  'Retries w/ backoff on all HTTP/DB calls',
  'Stateless webhook ingestion']);
gx+=cw+gapx;
card(gx,gy,cw,gh,'#FEFCE8','#CA8A04','✅ IT Assurance',[
  'Dedicated error branches + logging per step',
  'Idempotency guards (dedupe on mobile / session)',
  'Automated DB backups + point-in-time recovery',
  'Execution history + monitoring/alerting',
  'Audit trail: who/what/when persisted']);

// ---- defs + wrap ----
const svg =
`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <marker id="arw" markerWidth="11" markerHeight="11" refX="8" refY="3" orient="auto"><path d="M0,0 L9,3 L0,6 Z" fill="#334155"/></marker>
</defs>
${s.join('\n')}
</svg>`;
const out = "d:/Projects/Buteforce/Daksh - Colab/Daksh Colab/idea_throne_architecture.svg";
fs.writeFileSync(out, svg);

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Idea Throne — Architecture</title>
<style>body{margin:0;background:#F6F7F9;font-family:${FONT}}.bar{padding:12px 18px;background:#0B1F3A;color:#fff;display:flex;gap:14px;align-items:center;position:sticky;top:0}
button{background:#EA4B71;color:#fff;border:0;padding:9px 16px;border-radius:8px;font-weight:700;cursor:pointer;font-size:14px}button:hover{background:#d43d62}
.wrap{padding:18px;overflow:auto}.wrap svg{max-width:100%;height:auto;box-shadow:0 6px 24px rgba(2,20,40,.12);border-radius:12px;background:#F6F7F9}small{opacity:.8}</style></head>
<body><div class="bar"><strong>Idea Throne — Registration Data Flow</strong><button onclick="dl()">⬇ Download PNG (2×)</button><small id="s">open in browser · right-click SVG to save too</small></div>
<div class="wrap" id="host">${svg}</div>
<script>
function dl(){var svgEl=document.querySelector('#host svg');var xml=new XMLSerializer().serializeToString(svgEl);
var blob=new Blob([xml],{type:'image/svg+xml;charset=utf-8'});var url=URL.createObjectURL(blob);var img=new Image();
img.onload=function(){var sc=2,c=document.createElement('canvas');c.width=svgEl.width.baseVal.value*sc;c.height=svgEl.height.baseVal.value*sc;
var ctx=c.getContext('2d');ctx.setTransform(sc,0,0,sc,0,0);ctx.fillStyle='#F6F7F9';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0);URL.revokeObjectURL(url);
c.toBlob(function(b){var a=document.createElement('a');a.download='idea_throne_architecture.png';a.href=URL.createObjectURL(b);a.click();});};img.src=url;}
</script></body></html>`;
const outHtml = "d:/Projects/Buteforce/Daksh - Colab/Daksh Colab/idea_throne_architecture.html";
fs.writeFileSync(outHtml, html);
console.log('elements:', s.length, '| svg bytes:', svg.length, '| ->', out, '\n->', outHtml);
