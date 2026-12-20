/* ── Página "Códigos Postales" del panel ─────────────────────────────────────────────────────────
   Extraído de src/index.ts (archivo único de ~5.400 líneas) para poder
   leerlo y hacer diff de forma cómoda. HTML estático: sin dependencias
   del resto del Worker. Ver ROADMAP «Sacar el HTML a módulos». ── */
            export const postalCodesPageHtml = `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Códigos Postales — MeteoAlerta</title>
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
input[type=text], select{background:#0f172a;border:1px solid var(--border);color:var(--text);padding:9px 12px;border-radius:8px;font-size:.87rem;min-width:200px}
button{background:var(--accent);color:#0f172a;font-weight:700;border:none;padding:10px 22px;border-radius:8px;cursor:pointer;font-size:.88rem;align-self:flex-end}
button:hover{opacity:.82}
button.danger{background:var(--red);color:#fff}
button.secondary{background:#334155;color:#fff}
.sc{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:20px;text-align:center;margin-bottom:22px;display:inline-block;min-width:180px}
.sc .n{font-size:2.3rem;font-weight:800;line-height:1;color:var(--text)}.sc .l{font-size:.73rem;color:var(--muted);margin-top:6px;text-transform:uppercase;letter-spacing:.07em}
table{width:100%;border-collapse:collapse;background:var(--card);border-radius:14px;overflow:hidden;border:1px solid var(--border)}
th{background:#0f172a;color:var(--muted);font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;padding:12px 16px;text-align:left;font-weight:600}
td{padding:10px 16px;border-bottom:1px solid var(--border);font-size:.85rem;vertical-align:middle}
tr:last-child td{border-bottom:none}
tr:hover td{background:rgba(255,255,255,.025)}
.empty,.spin{text-align:center;padding:60px;color:var(--muted)}
.foot{color:var(--muted);font-size:.75rem;margin-top:10px;text-align:right}
.actions{display:flex;gap:8px}
.actions button{padding:6px 12px;font-size:.75rem}

/* Modal */
.modal-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.7);display:none;align-items:center;justify-content:center;z-index:99}
.modal{background:var(--card);padding:24px;border-radius:14px;width:90%;max-width:400px;border:1px solid var(--border)}
.modal h2{margin-bottom:20px;font-size:1.2rem}
.form-group{margin-bottom:16px}
.form-group label{display:block;margin-bottom:6px;font-size:.8rem;color:var(--muted)}
.form-group input, .form-group select{width:100%}
.modal-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:24px}
</style>
</head><body>
<a href="/" class="back">← Dashboard</a>
<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
    <h1>📍 Códigos Postales</h1>
    <button onclick="openModal()">+ Añadir Código Postal</button>
</div>
<p class="sub">Mapeo entre Códigos Postales, Zonas de AEMET y Provincias</p>

<div class="filters">
  <label>Buscar por CP, Zona o Provincia<input type="text" id="fs" placeholder="Ej: 28210 o Madrid" onkeyup="if(event.key==='Enter')load()"/></label>
  <button onclick="load()">🔍 Buscar</button>
</div>

<div class="sc">
    <div class="n" id="stot">—</div>
    <div class="l">Total Códigos Mapeados</div>
</div>

<div id="tw"><div class="spin">⏳ Cargando...</div></div>

<!-- Modal -->
<div class="modal-overlay" id="modal">
    <div class="modal">
        <h2 id="modal-title">Añadir Código Postal</h2>
        <input type="hidden" id="f-old-cp">
        <div class="form-group">
            <label>Código Postal (5 dígitos)</label>
            <input type="text" id="f-cp" placeholder="Ej: 28001">
        </div>
        <div class="form-group">
            <label>Zona AEMET</label>
            <select id="f-zone"><option value="">Selecciona o escribe...</option></select>
            <input type="text" id="f-zone-custom" placeholder="O escribe una nueva zona..." style="margin-top:8px;">
        </div>
        <div class="form-group">
            <label>Provincia</label>
            <select id="f-prov"><option value="">Selecciona o escribe...</option></select>
            <input type="text" id="f-prov-custom" placeholder="O escribe una nueva provincia..." style="margin-top:8px;">
        </div>
        <div class="modal-actions">
            <button class="secondary" onclick="closeModal()">Cancelar</button>
            <button onclick="saveMapping()">Guardar</button>
        </div>
    </div>
</div>

<script>
let allMappings = [];
let uniqueZones = [];
let uniqueProvinces = [];

function openModal(cp = '', zone = '', prov = '') {
    document.getElementById('modal').style.display = 'flex';
    document.getElementById('modal-title').innerText = cp ? 'Editar Código Postal' : 'Añadir Código Postal';
    document.getElementById('f-old-cp').value = cp;
    document.getElementById('f-cp').value = cp;
    
    // Set Zone dropdown or custom
    if (uniqueZones.includes(zone) || !zone) {
        document.getElementById('f-zone').value = zone;
        document.getElementById('f-zone-custom').value = '';
    } else {
        document.getElementById('f-zone').value = '';
        document.getElementById('f-zone-custom').value = zone;
    }

    // Set Prov dropdown or custom
    if (uniqueProvinces.includes(prov) || !prov) {
        document.getElementById('f-prov').value = prov;
        document.getElementById('f-prov-custom').value = '';
    } else {
        document.getElementById('f-prov').value = '';
        document.getElementById('f-prov-custom').value = prov;
    }
}

function closeModal() {
    document.getElementById('modal').style.display = 'none';
}

async function saveMapping() {
    const oldCp = document.getElementById('f-old-cp').value.trim();
    const cp = document.getElementById('f-cp').value.trim();
    const zoneDrop = document.getElementById('f-zone').value;
    const zoneCustom = document.getElementById('f-zone-custom').value.trim();
    const provDrop = document.getElementById('f-prov').value;
    const provCustom = document.getElementById('f-prov-custom').value.trim();

    const finalZone = zoneCustom || zoneDrop;
    const finalProv = provCustom || provDrop;

    if (!cp || !finalZone || !finalProv) return alert("Por favor rellena todos los campos");

    try {
        const resp = await fetch('/api/save-postal-code', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ postal_code: cp, aemet_zone_name: finalZone, province: finalProv, old_postal_code: oldCp })
        });
        const json = await resp.json();
        if (json.success) {
            closeModal();
            fetchData();
        } else {
            alert("Error: " + json.message);
        }
    } catch (e) {
        alert("Error de red");
    }
}

async function deleteMapping(cp) {
    if (!confirm("¿Seguro que quieres eliminar el código postal " + cp + "?")) return;
    try {
        const resp = await fetch('/api/delete-postal-code', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ postal_code: cp })
        });
        const json = await resp.json();
        if (json.success) {
            fetchData();
        } else {
            alert("Error: " + json.message);
        }
    } catch (e) {
        alert("Error de red");
    }
}

function renderTable(data) {
  if(!data||!data.length){document.getElementById('tw').innerHTML='<div class="empty">📭 No hay mapeos</div>';return;}
  // Show max 1000 items in browser to avoid lag
  const displayData = data.slice(0, 1000);
  const rows=displayData.map(r=>{
    return '<tr>'
      +'<td><strong>'+r.postal_code+'</strong></td>'
      +'<td>'+r.aemet_zone_name+'</td>'
      +'<td>'+r.province+'</td>'
      +'<td class="actions">'
      +'  <button class="secondary" onclick="openModal(\\''+r.postal_code+'\\', \\''+r.aemet_zone_name.replace(/'/g, "\\'")+'\\', \\''+r.province.replace(/'/g, "\\'")+'\\')">Editar</button>'
      +'  <button class="danger" onclick="deleteMapping(\\''+r.postal_code+'\\')">Borrar</button>'
      +'</td>'
      +'</tr>';
  }).join('');
  let warning = data.length > 1000 ? '<p class="foot" style="color:var(--orange)">⚠️ Mostrando sólo los primeros 1000 resultados. Usa el buscador para encontrar específicos.</p>' : '';
  document.getElementById('tw').innerHTML='<table><thead><tr><th>Código Postal</th><th>Zona AEMET</th><th>Provincia</th><th>Acciones</th></tr></thead><tbody>'+rows+'</tbody></table>'+warning+'<p class="foot">'+data.length+' registros totales encontrados</p>';
}

function populateDropdowns() {
    const zSel = document.getElementById('f-zone');
    zSel.innerHTML = '<option value="">Selecciona o escribe abajo...</option>' + uniqueZones.map(z => '<option value="'+z+'">'+z+'</option>').join('');
    
    const pSel = document.getElementById('f-prov');
    pSel.innerHTML = '<option value="">Selecciona o escribe abajo...</option>' + uniqueProvinces.map(p => '<option value="'+p+'">'+p+'</option>').join('');
}

async function fetchData(){
  document.getElementById('tw').innerHTML='<div class="spin">⏳ Cargando base de datos completa (esto puede tardar unos segundos)...</div>';
  
  allMappings = [];
  let page = 0;
  
  while (true) {
      const resp = await fetch('/api/postal-codes?page=' + page);
      const json = await resp.json();
      
      if (!json.success) {
          document.getElementById('tw').innerHTML='<div class="empty">Error: '+json.message+'</div>';
          return;
      }
      
      if (!json.mappings || json.mappings.length === 0) {
          break; // No more data
      }
      
      allMappings.push(...json.mappings);
      page++;
  }
  
  // Extract unique zones and provinces
  uniqueZones = [...new Set(allMappings.map(m => m.aemet_zone_name))].filter(Boolean).sort();
  uniqueProvinces = [...new Set(allMappings.map(m => m.province))].filter(Boolean).sort();
  
  document.getElementById('stot').textContent = allMappings.length;
  
  populateDropdowns();
  load();
}

function load(){
  const search=document.getElementById('fs').value.toLowerCase();
  const filtered = allMappings.filter(m => {
      if(!search) return true;
      return (m.postal_code && m.postal_code.toLowerCase().includes(search)) || 
             (m.aemet_zone_name && m.aemet_zone_name.toLowerCase().includes(search)) || 
             (m.province && m.province.toLowerCase().includes(search));
  });
  renderTable(filtered);
}
fetchData();
</script>
</body></html>`;
