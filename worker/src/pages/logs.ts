/* ── Página "Registro de Notificaciones" (recibe las opciones de usuario) ─────────────────────────────────────────────────────────
   Extraído de src/index.ts (archivo único de ~5.400 líneas) para poder
   leerlo y hacer diff de forma cómoda. HTML estático: sin dependencias
   del resto del Worker. Ver ROADMAP «Sacar el HTML a módulos». ── */
            export function buildLogsPageHtml(usersOpts: string): string {
                return `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Registro de Notificaciones — MeteoAlerta</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
:root{--bg:#0f172a;--card:#1e293b;--border:#334155;--accent:#38bdf8;--indigo:#818cf8;--green:#4ade80;--text:#e2e8f0;--muted:#94a3b8}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'Inter',system-ui,sans-serif;min-height:100vh;padding:28px 24px}
a.back{display:inline-flex;align-items:center;gap:6px;color:var(--muted);text-decoration:none;font-size:.85rem;margin-bottom:20px}
a.back:hover{color:var(--text)}
h1{font-size:1.7rem;font-weight:800;margin-bottom:4px}
.sub{color:var(--muted);font-size:.9rem;margin-bottom:28px}
.filters{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:24px;align-items:flex-end;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px}
.filters label{font-size:.75rem;color:var(--muted);display:flex;flex-direction:column;gap:5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
select,input[type=date]{background:#0f172a;border:1px solid var(--border);color:var(--text);padding:9px 12px;border-radius:8px;font-size:.87rem;min-width:160px}
btn{display:inline-block}
button{background:var(--accent);color:#0f172a;font-weight:700;border:none;padding:10px 22px;border-radius:8px;cursor:pointer;font-size:.88rem;align-self:flex-end}
button:hover{opacity:.82}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:14px;margin-bottom:22px}
.sc{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px;text-align:center}
.sc .n{font-size:2.3rem;font-weight:800;line-height:1}.sc .l{font-size:.73rem;color:var(--muted);margin-top:6px;text-transform:uppercase;letter-spacing:.07em}
.sc.e .n{color:var(--accent)}.sc.t .n{color:var(--indigo)}.sc.p .n{color:var(--green)}.sc.x .n{color:var(--text)}
.cc{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px;margin-bottom:22px}
.cc h2{font-size:.8rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:16px}
.bars{display:flex;align-items:flex-end;gap:20px;height:100px}
.bw{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end}
.bar{width:100%;border-radius:6px 6px 0 0;transition:height .5s cubic-bezier(.34,1.56,.64,1);min-height:4px}
.bar.e{background:var(--accent)}.bar.t{background:var(--indigo)}.bar.p{background:var(--green)}
.bv{font-size:.8rem;font-weight:700}.bl{font-size:.7rem;color:var(--muted)}
table{width:100%;border-collapse:collapse;background:var(--card);border-radius:14px;overflow:hidden;border:1px solid var(--border)}
th{background:#0f172a;color:var(--muted);font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;padding:12px 16px;text-align:left;font-weight:600}
td{padding:11px 16px;border-bottom:1px solid var(--border);font-size:.85rem;vertical-align:middle}
tr:last-child td{border-bottom:none}
tr:hover td{background:rgba(255,255,255,.025)}
.badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:.72rem;font-weight:700}
.badge.email{background:rgba(56,189,248,.15);color:var(--accent)}
.badge.telegram{background:rgba(129,140,248,.15);color:var(--indigo)}
.badge.push{background:rgba(74,222,128,.15);color:var(--green)}
.aid{font-family:monospace;font-size:.73rem;color:var(--muted)}
.empty,.spin{text-align:center;padding:60px;color:var(--muted)}
.foot{color:var(--muted);font-size:.75rem;margin-top:10px;text-align:right}
</style>
</head><body>
<a href="/" class="back">← Dashboard</a>
<h1>📋 Registro de Notificaciones</h1>
<p class="sub">Historial de emails, Telegram y push enviados por usuario y alerta</p>
<div class="filters">
  <label>Usuario<select id="fu"><option value="">Todos</option>${usersOpts}</select></label>
  <label>Canal<select id="ft"><option value="">Todos</option><option value="email">📧 Email</option><option value="telegram">💬 Telegram</option><option value="push">🔔 Push</option></select></label>
  <label>Desde<input type="date" id="ff"/></label>
  <label>Hasta<input type="date" id="ft2"/></label>
  <label>Límite<select id="fl"><option value="50">50</option><option value="100" selected>100</option><option value="250">250</option><option value="500">500</option></select></label>
  <button onclick="load()">🔍 Filtrar</button>
</div>
<div class="stats">
  <div class="sc e"><div class="n" id="se">—</div><div class="l">📧 Emails</div></div>
  <div class="sc t"><div class="n" id="st">—</div><div class="l">💬 Telegram</div></div>
  <div class="sc p"><div class="n" id="sp">—</div><div class="l">🔔 Push</div></div>
  <div class="sc x"><div class="n" id="sx">—</div><div class="l">✉️ Total</div></div>
</div>
<div class="cc">
  <h2>Distribución por canal</h2>
  <div class="bars">
    <div class="bw"><div class="bv" id="bve">0</div><div class="bar e" id="be" style="height:4px"></div><div class="bl">Email</div></div>
    <div class="bw"><div class="bv" id="bvt">0</div><div class="bar t" id="bt" style="height:4px"></div><div class="bl">Telegram</div></div>
    <div class="bw"><div class="bv" id="bvp">0</div><div class="bar p" id="bp" style="height:4px"></div><div class="bl">Push</div></div>
  </div>
</div>
<div id="tw"><div class="spin">⏳ Cargando...</div></div>
<script>
async function load(){
  const u=document.getElementById('fu').value,t=document.getElementById('ft').value,
        fr=document.getElementById('ff').value,to=document.getElementById('ft2').value,
        lm=document.getElementById('fl').value;
  document.getElementById('tw').innerHTML='<div class="spin">⏳ Cargando...</div>';
  const p=new URLSearchParams();
  if(u)p.set('user_id',u);if(t)p.set('type',t);
  if(fr)p.set('from',fr+'T00:00:00Z');if(to)p.set('to',to+'T23:59:59Z');if(lm)p.set('limit',lm);
  const json=await (await fetch('/api/notification-logs?'+p,{credentials:'include'})).json();
  if(!json.success){document.getElementById('tw').innerHTML='<div class="empty">Error: '+json.message+'</div>';return;}
  const{stats:s,logs}=json;
  document.getElementById('se').textContent=s.email;
  document.getElementById('st').textContent=s.telegram;
  document.getElementById('sp').textContent=s.push;
  document.getElementById('sx').textContent=s.total;
  const mx=Math.max(s.email,s.telegram,s.push,1);
  [['e',s.email],['t',s.telegram],['p',s.push]].forEach(([k,v])=>{
    document.getElementById('bv'+k).textContent=v;
    document.getElementById('b'+k).style.height=Math.max(4,Math.round(v/mx*96))+'px';
  });
  if(!logs||!logs.length){document.getElementById('tw').innerHTML='<div class="empty">📭 Sin registros</div>';return;}
  const ic={email:'📧',telegram:'💬',push:'🔔'};
  const rows=logs.map(r=>{
    const em=(r.users&&r.users.email)||r.recipient||'—',nm=(r.users&&r.users.name)||'';
    const dt=new Date(r.created_at).toLocaleString('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
    const aid=r.alert_id?'<span class="aid" title="'+r.alert_id+'">'+r.alert_id.substring(0,34)+(r.alert_id.length>34?'…':'')+'</span>':'<span style="color:var(--muted)">—</span>';
    return '<tr><td>'+dt+'</td><td><span class="badge '+r.type+'">'+(ic[r.type]||'')+' '+r.type+'</span></td><td><strong>'+em+'</strong>'+(nm?'<br><small style="color:var(--muted)">'+nm+'</small>':'')+'</td><td>'+aid+'</td></tr>';
  }).join('');
  document.getElementById('tw').innerHTML='<table><thead><tr><th>Fecha y hora</th><th>Canal</th><th>Usuario</th><th>ID Alerta</th></tr></thead><tbody>'+rows+'</tbody></table><p class="foot">'+logs.length+' registros mostrados</p>';
}
load();
</script>
</body></html>`;
}
