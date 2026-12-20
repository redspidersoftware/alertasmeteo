/* ── Página "Usuarios" del panel ─────────────────────────────────────────────────────────
   Extraído de src/index.ts (archivo único de ~5.400 líneas) para poder
   leerlo y hacer diff de forma cómoda. HTML estático: sin dependencias
   del resto del Worker. Ver ROADMAP «Sacar el HTML a módulos». ── */
            export const usersPageHtml = `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Usuarios — MeteoAlerta</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
:root{--bg:#0f172a;--card:#1e293b;--border:#334155;--red:#f87171;--orange:#fb923c;--yellow:#facc15;--green:#4ade80;--text:#e2e8f0;--muted:#94a3b8;--accent:#38bdf8;--primary:#2563eb}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'Inter',system-ui,sans-serif;min-height:100vh;padding:28px 24px}
a.back{display:inline-flex;align-items:center;gap:6px;color:var(--muted);text-decoration:none;font-size:.85rem;margin-bottom:20px}
a.back:hover{color:var(--text)}
h1{font-size:1.7rem;font-weight:800;margin-bottom:4px}
.sub{color:var(--muted);font-size:.9rem;margin-bottom:28px}
.filters{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:24px;align-items:flex-end;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px}
.filters label{font-size:.75rem;color:var(--muted);display:flex;flex-direction:column;gap:5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
input[type=text]{background:#0f172a;border:1px solid var(--border);color:var(--text);padding:9px 12px;border-radius:8px;font-size:.87rem;min-width:200px}
button{background:var(--accent);color:#0f172a;font-weight:700;border:none;padding:10px 22px;border-radius:8px;cursor:pointer;font-size:.88rem;align-self:flex-end}
button:hover{opacity:.82}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:22px}
.sc{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px;text-align:center}
.sc .n{font-size:2.3rem;font-weight:800;line-height:1}.sc .l{font-size:.73rem;color:var(--muted);margin-top:6px;text-transform:uppercase;letter-spacing:.07em}
.sc.tot .n{color:var(--text)}.sc.em .n{color:var(--accent)}.sc.tg .n{color:var(--primary)}.sc.dy .n{color:var(--orange)}
table{width:100%;border-collapse:collapse;background:var(--card);border-radius:14px;overflow:hidden;border:1px solid var(--border)}
th{background:#0f172a;color:var(--muted);font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;padding:12px 16px;text-align:left;font-weight:600}
td{padding:14px 16px;border-bottom:1px solid var(--border);font-size:.85rem;vertical-align:middle}
tr:last-child td{border-bottom:none}
tr:hover td{background:rgba(255,255,255,.025)}
.badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:.72rem;font-weight:700;white-space:nowrap}
.badge.yes{background:rgba(74,222,128,.18);color:var(--green)}
.badge.no{background:rgba(148,163,184,.18);color:var(--muted)}
.empty,.spin{text-align:center;padding:60px;color:var(--muted)}
.foot{color:var(--muted);font-size:.75rem;margin-top:10px;text-align:right}

/* Switch Styles */
.switch { position: relative; display: inline-block; width: 40px; height: 20px; }
.switch input { opacity: 0; width: 0; height: 0; }
.slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: #334155; transition: .4s; border-radius: 34px; }
.slider:before { position: absolute; content: ""; height: 14px; width: 14px; left: 3px; bottom: 3px; background-color: white; transition: .4s; border-radius: 50%; }
input:checked + .slider { background-color: var(--accent); }
input:focus + .slider { box-shadow: 0 0 1px var(--accent); }
input:checked + .slider:before { transform: translateX(20px); }
</style>
</head><body>
<a href="/" class="back">← Dashboard</a>
<h1>👥 Registro de Usuarios</h1>
<p class="sub">Usuarios registrados y estado de sus suscripciones</p>
<div class="filters">
  <label>Buscar por email o zona<input type="text" id="fs" placeholder="Ej: Madrid o juan@..." onkeyup="if(event.key==='Enter')load()"/></label>
  <button onclick="load()">🔍 Buscar</button>
</div>
<div class="stats">
  <div class="sc tot"><div class="n" id="stot">—</div><div class="l">Total Usuarios</div></div>
  <div class="sc dy"><div class="n" id="sdy">—</div><div class="l">Suscritos Prev. Diaria</div></div>
  <div class="sc tg"><div class="n" id="stg">—</div><div class="l">Cuentas Telegram</div></div>
</div>
<div id="tw"><div class="spin">⏳ Cargando...</div></div>
<script>
let allUsers = [];
async function toggleUserSubscription(input) {
    const email = input.getAttribute('data-email');
    const daily_forecast = input.checked;
    input.disabled = true;
    try {
        const resp = await fetch('/api/update-user-subscription', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email, daily_forecast: daily_forecast })
        });
        const data = await resp.json();
        if (!data.success) {
            alert('Error: ' + data.message);
            input.checked = !daily_forecast;
        }
    } catch (err) {
        alert('Error de red al actualizar suscripción');
        input.checked = !daily_forecast;
    }
    input.disabled = false;
}

function renderTable(users) {
  if(!users||!users.length){document.getElementById('tw').innerHTML='<div class="empty">📭 No hay usuarios</div>';return;}
  const rows=users.map(r=>{
    const dt=new Date(r.created_at).toLocaleString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric'});
    const tgBadge = r.telegram_chat_id ? '<span class="badge yes">Vinculado</span>' : '<span class="badge no">No</span>';
    const pc = r.postal_code || '-';
    
    return '<tr>'
      +'<td><strong>'+(r.email||'-')+'</strong><br><small style="color:var(--muted)">'+(r.name||'')+'</small></td>'
      +'<td>'+pc+'</td>'
      +'<td>'+tgBadge+'</td>'
      +'<td style="text-align: center;">'
      +'  <label class="switch">'
      +'    <input type="checkbox" '+(r.daily_forecast?'checked':'')+' data-email="'+r.email+'" onchange="toggleUserSubscription(this)">'
      +'    <span class="slider"></span>'
      +'  </label>'
      +'</td>'
      +'<td>'+dt+'</td>'
      +'</tr>';
  }).join('');
  document.getElementById('tw').innerHTML='<table><thead><tr><th>Usuario</th><th>Zona (CP)</th><th>Telegram</th><th style="text-align:center">Previsión Diaria</th><th>Registro</th></tr></thead><tbody>'+rows+'</tbody></table><p class="foot">'+users.length+' usuarios mostrados</p>';
}

async function fetchUsers(){
  document.getElementById('tw').innerHTML='<div class="spin">⏳ Cargando...</div>';
  const json=await (await fetch('/api/users-extended',{credentials:'include'})).json();
  if(!json.success){document.getElementById('tw').innerHTML='<div class="empty">Error: '+json.message+'</div>';return;}
  allUsers = json.users;
  const s = json.stats;
  document.getElementById('stot').textContent=s.total;
  document.getElementById('sdy').textContent=s.daily;
  document.getElementById('stg').textContent=s.telegram;
  load();
}

function load(){
  const search=document.getElementById('fs').value.toLowerCase();
  const filtered = allUsers.filter(u => {
      if(!search) return true;
      return (u.email && u.email.toLowerCase().includes(search)) || 
             (u.name && u.name.toLowerCase().includes(search)) || 
             (u.postal_code && u.postal_code.toLowerCase().includes(search));
  });
  renderTable(filtered);
}
fetchUsers();
</script>
</body></html>`;
