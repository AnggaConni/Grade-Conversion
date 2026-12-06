/* Manual Conversion Workbench — presentation and interaction layer.
   Calculation is delegated to manual_engine.py through Pyodide. */
(() => {
  "use strict";
  const workspace = document.getElementById("manualWorkspace");
  if (!workspace) return;
  const el = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const legacyIds = ["manualMethod","manualFormulaFields","manualGrades","manualConvertBtn","checkYamlBtn"];
  legacyIds.forEach(id => { const n=el(id); if(n) n.closest("label,div")?.classList.add("hidden"); });
  const legacyGrid = el("manualCountry")?.closest(".grid");
  if (legacyGrid) legacyGrid.classList.add("hidden");
  const root = document.createElement("div");
  root.id = "manualWorkbench";
  root.className = "mt-4 space-y-4";
  const warning = el("manualWarning");
  if (warning) warning.insertAdjacentElement("afterend", root);
  else workspace.appendChild(root);

  root.innerHTML = `
    <div class="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div><p class="font-bold text-indigo-950">Manual Conversion Workbench</p>
        <p class="text-sm text-indigo-800">Susun aturan sendiri, uji dengan sampel, lalu konversi. Tidak dibatasi daftar metode tetap.</p></div>
        <button id="mwTutorialToggle" class="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold">📘 Tutorial</button>
      </div>
      <p class="mt-2 text-xs text-indigo-800">Kalkulasi dijalankan oleh Python melalui Pyodide. Aturan manual berstatus belum terverifikasi sampai Anda memeriksa sumbernya.</p>
    </div>
    <div id="mwTutorial" class="hidden rounded-xl border bg-white p-4 space-y-3 text-sm">
      <h3 class="font-bold text-base">Tutorial Manual Conversion</h3>
      <details open><summary class="cursor-pointer font-semibold">1. Pilih jenis aturan</summary><p class="mt-2 text-slate-600">Linear untuk dua rentang angka; anchored/multi-point untuk beberapa titik acuan; table untuk huruf/kategori; interval untuk rentang; custom formula untuk rumus matematika; weighted untuk gabungan komponen.</p></details>
      <details><summary class="cursor-pointer font-semibold">2. Isi skala sumber dan target</summary><p class="mt-2 text-slate-600">Masukkan batas minimum dan maksimum. Pilih arah skala: ascending jika angka besar lebih baik, descending jika angka kecil lebih baik.</p></details>
      <details><summary class="cursor-pointer font-semibold">3. Gunakan titik acuan atau tabel</summary><p class="mt-2 text-slate-600">Setiap pasangan titik menghubungkan nilai sumber dengan nilai target. Untuk kategori seperti A/B/C, gunakan tabel. Untuk rentang angka dengan hasil tetap, gunakan interval.</p></details>
      <details><summary class="cursor-pointer font-semibold">4. Tulis rumus khusus</summary><p class="mt-2 text-slate-600">Variabel: A (nilai input), min, max, pass, target_min, target_max. Operator: + − * / ** %. Fungsi: abs, min, max, round, sqrt, log, ln, exp, floor, ceil. Contoh: 75 + (A - pass) / (max - pass) * 25. Tidak mendukung kode Python bebas.</p></details>
      <details><summary class="cursor-pointer font-semibold">5. Preview dan validasi</summary><p class="mt-2 text-slate-600">Uji beberapa nilai termasuk batas minimum, batas maksimum, nilai lulus, dan nilai di luar rentang. Periksa hasil serta rumus sebelum menjalankan konversi batch.</p></details>
      <details><summary class="cursor-pointer font-semibold">6. Sumber dan status</summary><p class="mt-2 text-slate-600">Catat tautan/dokumen sumber dan status verifikasi. Hasil manual diberi label manual_tidak_terverifikasi; aplikasi tidak menyatakannya sebagai standar resmi.</p></details>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
      <label class="text-sm font-semibold">Negara / kode (opsional)<input id="mwCountry" class="mt-1 w-full rounded-lg border p-2" placeholder="DE / CN / CUSTOM"></label>
      <label class="text-sm font-semibold">Jenjang (opsional)<input id="mwLevel" class="mt-1 w-full rounded-lg border p-2" placeholder="SMA / PT"></label>
      <label class="text-sm font-semibold">Jenis metodologi<select id="mwKind" class="mt-1 w-full rounded-lg border p-2">
        <option value="linear">Linear / proportional</option><option value="anchored">Anchored (dua atau lebih titik)</option>
        <option value="multipoint">Multi-point interpolation</option><option value="piecewise">Piecewise (per segmen)</option>
        <option value="table">Direct mapping / lookup table</option><option value="interval">Interval / range mapping</option>
        <option value="formula">Custom mathematical formula</option><option value="weighted">Weighted components</option>
      </select></label>
    </div>
    <div class="rounded-xl border bg-white p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-bold">Rule Builder</h3><span class="text-xs text-slate-500">Parameter berubah sesuai jenis aturan</span></div>
      <div id="mwRuleFields"></div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label class="text-sm font-semibold">Presisi desimal<input id="mwPrecision" type="number" min="0" max="8" value="2" class="mt-1 w-full rounded-lg border p-2"></label>
        <label class="text-sm font-semibold md:col-span-2">Sumber / referensi metodologi<input id="mwSource" class="mt-1 w-full rounded-lg border p-2" placeholder="URL, dokumen, regulasi, atau catatan sumber"></label>
      </div>
      <div class="flex flex-wrap gap-2">
        <button id="mwPreview" class="rounded-lg border px-4 py-2 font-semibold">Preview sampel</button>
        <button id="mwSave" class="rounded-lg border px-4 py-2 font-semibold">Simpan aturan di browser</button>
        <button id="mwDownload" class="rounded-lg border px-4 py-2 font-semibold">Ekspor aturan JSON</button>
        <label class="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Impor aturan JSON<input id="mwImport" type="file" accept=".json,application/json" class="hidden"></label>
      </div>
      <p id="mwStatus" class="text-xs text-slate-600" aria-live="polite">Isi aturan, lalu jalankan preview untuk memeriksa hasil.</p>
    </div>
    <div class="rounded-xl border bg-white p-4 space-y-3">
      <h3 class="font-bold">Conversion Playground</h3>
      <label class="block text-sm font-semibold">Nilai uji, pisahkan dengan koma<input id="mwSamples" value="0, 60, 75, 85, 100" class="mt-1 w-full rounded-lg border p-2"></label>
      <div id="mwPreviewResults" class="overflow-x-auto text-sm text-slate-600">Hasil preview akan tampil di sini.</div>
    </div>
    <div class="rounded-xl border bg-white p-4 space-y-3">
      <h3 class="font-bold">Batch Conversion</h3>
      <label class="block text-sm font-semibold">Daftar nilai (Mata Pelajaran|Nilai), satu baris per data<textarea id="mwBatch" rows="5" placeholder="Mathematics|85&#10;Science|90&#10;History|A" class="mt-1 w-full rounded-lg border p-3 font-mono text-sm"></textarea></label>
      <button id="mwConvert" class="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white">Hitung batch dengan Python</button>
      <div id="mwBatchResults" class="overflow-x-auto"></div>
    </div>`;

  const field = (label,id,value,type="number") => `<label class="text-sm font-semibold">${label}<input id="${id}" type="${type}" value="${value}" class="mt-1 w-full rounded-lg border p-2"></label>`;
  const textarea = (label,id,value,rows=5) => `<label class="block text-sm font-semibold">${label}<textarea id="${id}" rows="${rows}" class="mt-1 w-full rounded-lg border p-2 font-mono text-xs">${esc(value)}</textarea></label>`;
  const fields = el("mwRuleFields");
  function renderFields() {
    const kind=el("mwKind").value;
    if(kind==="linear") fields.innerHTML=`<div class="grid grid-cols-2 md:grid-cols-5 gap-3">${field("Sumber minimum","mwSMin","0")}${field("Sumber maksimum","mwSMax","100")}${field("Target minimum","mwTMin","0")}${field("Target maksimum","mwTMax","100")}<label class="text-sm font-semibold">Arah<select id="mwDirection" class="mt-1 w-full rounded-lg border p-2"><option value="asc">Ascending</option><option value="desc">Descending</option></select></label></div>`;
    else if(kind==="anchored"||kind==="multipoint"||kind==="piecewise") fields.innerHTML=textarea("Titik acuan JSON — setiap titik berisi source dan target","mwPoints",'[\n  {"source": 0, "target": 40},\n  {"source": 60, "target": 70},\n  {"source": 80, "target": 85},\n  {"source": 100, "target": 100}\n]',7)+`<label class="flex items-center gap-2 text-sm"><input id="mwExtrapolate" type="checkbox"> Izinkan extrapolation di luar titik pertama/terakhir</label>`;
    else if(kind==="table") fields.innerHTML=textarea("Tabel nilai sumber → target (JSON)","mwTable",'{"A": 95, "B": 85, "C": 75, "D": 65, "F": 50}',5);
    else if(kind==="interval") fields.innerHTML=textarea("Interval JSON — batas inklusif min/max dan nilai target","mwIntervals",'[\n  {"min": 0, "max": 59, "target": 50},\n  {"min": 60, "max": 79, "target": 70},\n  {"min": 80, "max": 100, "target": 90}\n]',7);
    else if(kind==="formula") fields.innerHTML=`<div class="grid grid-cols-2 gap-3">${field("Sumber minimum","mwSMin","0")}${field("Sumber maksimum","mwSMax","100")}${field("Target minimum","mwTMin","0")}${field("Target maksimum","mwTMax","100")}</div>${field("Rumus T =","mwFormula","75 + (A - pass) / (max - pass) * 25","text")}<p class="text-xs text-slate-500">Variabel: A, min, max, pass, target_min, target_max. Gunakan * untuk perkalian dan ** untuk pangkat.</p>${field("Batas lulus (pass)","mwPass","60")}`;
    else if(kind==="weighted") fields.innerHTML=textarea("Komponen JSON — value dan weight","mwComponents",'[\n  {"value": 80, "weight": 40},\n  {"value": 90, "weight": 60}\n]',7);
  }
  el("mwKind").addEventListener("change",renderFields); renderFields();
  el("mwTutorialToggle").addEventListener("click",()=>el("mwTutorial").classList.toggle("hidden"));
  function readRule() {
    const kind=el("mwKind").value, rule={kind,precision:Number(el("mwPrecision").value),source:el("mwSource").value.trim()};
    if(!Number.isInteger(rule.precision)||rule.precision<0||rule.precision>8) throw new Error("Presisi harus bilangan bulat 0–8.");
    if(kind==="linear") rule.source_scale={min:Number(el("mwSMin").value),max:Number(el("mwSMax").value),direction:el("mwDirection").value},rule.target_scale={min:Number(el("mwTMin").value),max:Number(el("mwTMax").value)};
    if(kind==="formula") {rule.source_scale={min:Number(el("mwSMin").value),max:Number(el("mwSMax").value),pass:Number(el("mwPass").value)};rule.target_scale={min:Number(el("mwTMin").value),max:Number(el("mwTMax").value)};rule.formula=el("mwFormula").value.trim();}
    if(["anchored","multipoint","piecewise"].includes(kind)){rule.anchors=kind==="anchored"?JSON.parse(el("mwPoints").value):undefined;rule.points=kind!=="anchored"?JSON.parse(el("mwPoints").value):undefined;rule.allow_outside=el("mwExtrapolate").checked;}
    if(kind==="table") rule.table=JSON.parse(el("mwTable").value);
    if(kind==="interval") rule.intervals=JSON.parse(el("mwIntervals").value);
    if(kind==="weighted") rule.components=JSON.parse(el("mwComponents").value);
    return rule;
  }
  function samples(){return el("mwSamples").value.split(",").map(x=>x.trim()).filter(Boolean).map(x=>{const n=Number(x);return x!==""&&Number.isFinite(n)?n:x;});}
  function table(headers,rows){return `<table class="min-w-full border-collapse text-sm"><thead><tr>${headers.map(h=>`<th class="border bg-slate-50 p-2 text-left">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td class="border p-2">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
  async function preview(){const rule=readRule();if(!window.gradeConversionAPI)throw new Error("Python runtime belum siap.");const out=await window.gradeConversionAPI.previewManual(rule,samples());el("mwPreviewResults").innerHTML=table(["Nilai asal","Hasil","Status"],out.map(x=>[x.nilai_asli,x.nilai_konversi??"—",x.error||"OK"]));el("mwStatus").textContent="Preview selesai. Periksa batas, titik acuan, dan hasil sebelum batch conversion.";}
  el("mwPreview").addEventListener("click",async()=>{try{await preview();}catch(e){el("mwStatus").textContent=e.message;}});
  el("mwSave").addEventListener("click",()=>{try{const rule=readRule();localStorage.setItem("grade-conversion-manual-rule",JSON.stringify(rule));el("mwStatus").textContent="Aturan tersimpan di browser ini.";}catch(e){el("mwStatus").textContent=e.message;}});
  el("mwDownload").addEventListener("click",()=>{try{const blob=new Blob([JSON.stringify(readRule(),null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="manual-conversion-rule.json";a.click();URL.revokeObjectURL(a.href);}catch(e){el("mwStatus").textContent=e.message;}});
  el("mwImport").addEventListener("change",async ev=>{try{const f=ev.target.files[0];if(!f)return;const rule=JSON.parse(await f.text());el("mwKind").value=rule.kind;renderFields();if(rule.source)el("mwSource").value=rule.source;if(rule.precision!==undefined)el("mwPrecision").value=rule.precision;const set=(id,v)=>{if(el(id)&&v!==undefined)el(id).value=v;};if(rule.source_scale){set("mwSMin",rule.source_scale.min);set("mwSMax",rule.source_scale.max);set("mwDirection",rule.source_scale.direction);set("mwPass",rule.source_scale.pass);}if(rule.target_scale){set("mwTMin",rule.target_scale.min);set("mwTMax",rule.target_scale.max);}if(rule.formula)set("mwFormula",rule.formula);if(rule.anchors||rule.points)set("mwPoints",JSON.stringify(rule.anchors||rule.points,null,2));if(rule.table)set("mwTable",JSON.stringify(rule.table,null,2));if(rule.intervals)set("mwIntervals",JSON.stringify(rule.intervals,null,2));if(rule.components)set("mwComponents",JSON.stringify(rule.components,null,2));el("mwStatus").textContent="Aturan berhasil dimuat. Jalankan preview untuk validasi.";}catch(e){el("mwStatus").textContent="Gagal impor: "+e.message;}});
  el("mwConvert").addEventListener("click",async()=>{const btn=el("mwConvert");btn.disabled=true;try{const rule=readRule(),lines=el("mwBatch").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(!lines.length)throw new Error("Masukkan minimal satu baris nilai.");const rows=[];for(let i=0;i<lines.length;i++){const p=lines[i].indexOf("|");if(p<1)throw new Error("Baris "+(i+1)+" harus Mata Pelajaran|Nilai.");const subject=lines[i].slice(0,p).trim(),raw=lines[i].slice(p+1).trim(),n=Number(raw),value=Number.isFinite(n)&&raw!==""?n:raw;try{const result=await window.gradeConversionAPI.convertManual(value,rule);rows.push([subject,raw,result.nilai_konversi,result.metode,result.status_metodologi]);}catch(e){rows.push([subject,raw,"ERROR",e.message,"gagal"]);}}el("mwBatchResults").innerHTML=table(["Mata pelajaran","Asal","Konversi","Metode","Status"],rows);el("mwStatus").textContent="Batch selesai. Aturan manual tetap berstatus belum terverifikasi.";}catch(e){el("mwStatus").textContent=e.message;}finally{btn.disabled=false;}});
})();