/* ── Página "Alertas Activas" del panel ─────────────────────────────────────────────────────────
   Extraído de src/index.ts (archivo único de ~5.400 líneas) para poder
   leerlo y hacer diff de forma cómoda. HTML estático: sin dependencias
   del resto del Worker. Ver ROADMAP «Sacar el HTML a módulos». ── */
            export const alertsPageHtml = `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Alertas Activas — MeteoAlerta</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
:root{--bg:#0f172a;--card:#1e293b;--border:#334155;--red:#f87171;--orange:#fb923c;--yellow:#facc15;--green:#4ade80;--text:#e2e8f0;--muted:#94a3b8;--accent:#38bdf8}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'Inter',system-ui,sans-serif;min-height:100vh;padding:28px 24px}
a.back{display:inline-flex;align-items:center;gap:6px;color:var(--muted);text-decoration:none;font-size:.85rem;margin-bottom:20px}
a.back:hover{color:var(--text)}
h1{font-size:1.7rem;font-weight:800;margin-bottom:4px}
.sub{color:var(--muted);font-size:.9rem;margin-bottom:28px}
.filters{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:24px;align-items:flex-end;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px}
.filters label{font-size:.75rem;color:var(--muted);display:flex;flex-direction:column;gap:5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
select,input[type=date],input[type=text]{background:#0f172a;border:1px solid var(--border);color:var(--text);padding:9px 12px;border-radius:8px;font-size:.87rem;min-width:160px}
button{background:var(--accent);color:#0f172a;font-weight:700;border:none;padding:10px 22px;border-radius:8px;cursor:pointer;font-size:.88rem;align-self:flex-end}
button:hover{opacity:.82}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:14px;margin-bottom:22px}
.sc{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px;text-align:center}
.sc .n{font-size:2.3rem;font-weight:800;line-height:1}.sc .l{font-size:.73rem;color:var(--muted);margin-top:6px;text-transform:uppercase;letter-spacing:.07em}
.sc.ex .n{color:var(--red)}.sc.sv .n{color:var(--orange)}.sc.mo .n{color:var(--yellow)}.sc.mi .n{color:var(--green)}.sc.to .n{color:var(--text)}
.cc{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px;margin-bottom:22px}
.cc h2{font-size:.8rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:16px}
.bars{display:flex;align-items:flex-end;gap:20px;height:100px}
.bw{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end}
.bar{width:100%;border-radius:6px 6px 0 0;transition:height .5s cubic-bezier(.34,1.56,.64,1);min-height:4px}
.bar.ex{background:var(--red)}.bar.sv{background:var(--orange)}.bar.mo{background:var(--yellow)}.bar.mi{background:var(--green)}
.bv{font-size:.8rem;font-weight:700}.bl{font-size:.7rem;color:var(--muted)}
table{width:100%;border-collapse:collapse;background:var(--card);border-radius:14px;overflow:hidden;border:1px solid var(--border)}
th{background:#0f172a;color:var(--muted);font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;padding:12px 16px;text-align:left;font-weight:600}
td{padding:11px 16px;border-bottom:1px solid var(--border);font-size:.85rem;vertical-align:middle}
tr:last-child td{border-bottom:none}
tr:hover td{background:rgba(255,255,255,.025)}
.badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:.72rem;font-weight:700;white-space:nowrap}
.badge.Extreme{background:rgba(248,113,113,.18);color:var(--red)}
.badge.Severe{background:rgba(251,146,60,.18);color:var(--orange)}
.badge.Moderate{background:rgba(250,204,21,.18);color:var(--yellow)}
.badge.Minor{background:rgba(74,222,128,.18);color:var(--green)}
.area{font-size:.78rem;color:var(--muted)}
.desc{font-size:.78rem;color:var(--muted);max-width:320px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.expire{font-size:.75rem;color:var(--muted)}
.expire.soon{color:var(--orange)}
.empty,.spin{text-align:center;padding:60px;color:var(--muted)}
.foot{color:var(--muted);font-size:.75rem;margin-top:10px;text-align:right}
.toggle-row{cursor:pointer}
.detail-row td{background:#141f35;padding:16px;font-size:.82rem;line-height:1.6;color:var(--muted)}
.detail-row td strong{color:var(--text)}
</style>
</head><body>
<a href="/" class="back">← Dashboard</a>
<h1>🌩️ Alertas en Base de Datos</h1>
<p class="sub">Alertas activas de AEMET almacenadas en Supabase</p>
<div class="filters">
  <label>Severidad<select id="fs"><option value="">Todas</option><option value="Extreme">🔴 Extreme (Rojo)</option><option value="Severe">🟠 Severe (Naranja)</option><option value="Moderate">🟡 Moderate (Amarillo)</option><option value="Minor">🟢 Minor (Verde)</option></select></label>
  <label>Zona<input type="text" id="fa" placeholder="Ej: Madrid" style="min-width:180px"/></label>
  <label>Evento<input type="text" id="fe" placeholder="Ej: tormentas" style="min-width:180px"/></label>
  <label>Solo activas<select id="fac"><option value="true">Sí (no expiradas)</option><option value="false">Todas</option></select></label>
  <label>Límite<select id="fl"><option value="50">50</option><option value="100" selected>100</option><option value="250">250</option><option value="500">500</option></select></label>
  <button onclick="load()">🔍 Filtrar</button>
</div>
<div class="stats">
  <div class="sc ex"><div class="n" id="sex">—</div><div class="l">🔴 Extreme</div></div>
  <div class="sc sv"><div class="n" id="ssv">—</div><div class="l">🟠 Severe</div></div>
  <div class="sc mo"><div class="n" id="smo">—</div><div class="l">🟡 Moderate</div></div>
  <div class="sc mi"><div class="n" id="smi">—</div><div class="l">🟢 Minor</div></div>
  <div class="sc to"><div class="n" id="sto">—</div><div class="l">✉️ Total</div></div>
</div>
<div class="cc">
  <h2>Distribución por severidad</h2>
  <div class="bars">
    <div class="bw"><div class="bv" id="bvex">0</div><div class="bar ex" id="bex" style="height:4px"></div><div class="bl">Extreme</div></div>
    <div class="bw"><div class="bv" id="bvsv">0</div><div class="bar sv" id="bsv" style="height:4px"></div><div class="bl">Severe</div></div>
    <div class="bw"><div class="bv" id="bvmo">0</div><div class="bar mo" id="bmo" style="height:4px"></div><div class="bl">Moderate</div></div>
    <div class="bw"><div class="bv" id="bvmi">0</div><div class="bar mi" id="bmi" style="height:4px"></div><div class="bl">Minor</div></div>
  </div>
</div>
<div id="tw"><div class="spin">⏳ Cargando...</div></div>
<script>
const sv2emoji={Extreme:'🔴',Severe:'🟠',Moderate:'🟡',Minor:'🟢'};
function fmtDate(d){return d?new Date(d).toLocaleString('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—'}
function isSoon(d){return d && (new Date(d)-Date.now()) < 3*60*60*1000}
async function load(){
  const sv=document.getElementById('fs').value,
        ar=document.getElementById('fa').value,
        ev=document.getElementById('fe').value,
        ac=document.getElementById('fac').value,
        lm=document.getElementById('fl').value;
  document.getElementById('tw').innerHTML='<div class="spin">⏳ Cargando...</div>';
  const p=new URLSearchParams();
  if(sv)p.set('severity',sv);if(ar)p.set('area',ar);if(ev)p.set('event',ev);
  p.set('active',ac);p.set('limit',lm);
  const json=await (await fetch('/api/weather-alerts?'+p,{credentials:'include'})).json();
  if(!json.success){document.getElementById('tw').innerHTML='<div class="empty">Error: '+json.message+'</div>';return;}
  const{stats:s,alerts}=json;
  document.getElementById('sex').textContent=s.extreme;
  document.getElementById('ssv').textContent=s.severe;
  document.getElementById('smo').textContent=s.moderate;
  document.getElementById('smi').textContent=s.minor;
  document.getElementById('sto').textContent=s.total;
  const mx=Math.max(s.extreme,s.severe,s.moderate,s.minor,1);
  [['ex',s.extreme],['sv',s.severe],['mo',s.moderate],['mi',s.minor]].forEach(([k,v])=>{
    document.getElementById('bv'+k).textContent=v;
    document.getElementById('b'+k).style.height=Math.max(4,Math.round(v/mx*96))+'px';
  });
  if(!alerts||!alerts.length){document.getElementById('tw').innerHTML='<div class="empty">📭 Sin alertas con ese filtro</div>';return;}
  const rows=alerts.map((r,i)=>{
    const sn=isSoon(r.expires);
    const mainRow='<tr class="toggle-row" onclick="toggleDetail('+i+')">'
      +'<td>'+fmtDate(r.created_at)+'</td>'
      +'<td><span class="badge '+r.severity+'">'+(sv2emoji[r.severity]||'')+'&nbsp;'+r.severity+'</span></td>'
      +'<td><strong>'+r.event+'</strong><br><span class="area">'+r.area_desc+'</span></td>'
      +'<td class="desc" title="'+(r.headline||'')+'">'+(r.headline||'—')+'</td>'
      +'<td><span class="expire'+(sn?' soon':'')+'">'+fmtDate(r.expires)+(sn?' ⏳':'')+'</span></td>'
      +'<td style="color:var(--muted);font-size:.8rem">▼</td>'
      +'</tr>';
    const detailRow='<tr class="detail-row" id="det'+i+'" style="display:none"><td colspan="6">'
      +'<strong>Descripción:</strong> '+(r.description||'—')+'<br><br>'
      +'<strong>Instrucción:</strong> '+(r.instruction||'—')+'<br><br>'
      +'<strong>Efectivo:</strong> '+fmtDate(r.effective)+'&nbsp;&nbsp;&nbsp;'
      +'<strong>ID AEMET:</strong> <span style="font-family:monospace;font-size:.75rem;color:var(--muted)">'+(r.aemet_id||r.id)+'</span>'
      +'</td></tr>';
    return mainRow+detailRow;
  }).join('');
  document.getElementById('tw').innerHTML='<table><thead><tr><th>Recibida</th><th>Severidad</th><th>Evento / Zona</th><th>Titular</th><th>Expira</th><th></th></tr></thead><tbody>'+rows+'</tbody></table><p class="foot">'+alerts.length+' alertas mostradas · Pulsa una fila para ver detalles</p>';
}
function toggleDetail(i){
  const el=document.getElementById('det'+i);
  if(el)el.style.display=el.style.display==='none'?'':'none';
}
load();
</script>
</body></html>`;
