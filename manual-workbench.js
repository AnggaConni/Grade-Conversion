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
        <button type="button" id="mwTutorialToggle" class="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold">📘 Tutorial</button>
      </div>
      <p class="mt-2 text-xs text-indigo-800">Kalkulasi dijalankan oleh Python melalui Pyodide. Aturan manual berstatus belum terverifikasi sampai Anda memeriksa sumbernya.</p>
    </div>
    <div id="mwTutorial" class="hidden rounded-xl border bg-white p-4 space-y-3 text-sm">
      <h3 class="font-bold text-base">Tutorial Manual Conversion</h3>
      <details open><summary class="cursor-pointer font-semibold">1. Pilih jenis aturan</summary><p class="mt-2 text-slate-600">Linear untuk dua rentang angka; anchored/multi-point untuk beberapa titik acuan; table untuk huruf/kategori; interval untuk rentang; custom formula untuk rumus matematika; weighted untuk gabungan komponen.</p></details>
      <details><summary class="cursor-pointer font-semibold">2. Isi skala sumber dan target</summary><p class="mt-2 text-slate-600">Sumber minimum/maksimum adalah rentang nilai asal. Target minimum/maksimum adalah rentang hasil yang dituju. Contoh: nilai asal 0–100 diubah menjadi skala target 1–4. Ascending berarti nilai asal makin tinggi menghasilkan target makin tinggi; descending berarti nilai asal makin tinggi menghasilkan target makin rendah.</p></details>
      <details><summary class="cursor-pointer font-semibold">3. Gunakan titik acuan atau tabel</summary><p class="mt-2 text-slate-600">Setiap pasangan titik menghubungkan nilai sumber dengan nilai target. Untuk kategori seperti A/B/C, gunakan tabel. Untuk rentang angka dengan hasil tetap, gunakan interval.</p></details>
      <details><summary class="cursor-pointer font-semibold">4. Tulis rumus khusus</summary><p class="mt-2 text-slate-600">Variabel: A (nilai input), min, max, pass, target_min, target_max. Operator: + − * / ** %. Fungsi: abs, min, max, round, sqrt, log, ln, exp, floor, ceil. Contoh: 75 + (A - pass) / (max - pass) * 25. Tidak mendukung kode Python bebas.</p></details>
      <details><summary class="cursor-pointer font-semibold">5. Preview dan validasi</summary><p class="mt-2 text-slate-600">Uji beberapa nilai termasuk batas minimum, batas maksimum, nilai lulus, dan nilai di luar rentang. Periksa hasil serta rumus sebelum menjalankan konversi batch.</p></details>
      <details><summary class="cursor-pointer font-semibold">6. Weighted Aggregate dan Subject-level Weighted</summary><p class="mt-2 text-slate-600">Weighted Aggregate menggabungkan komponen menjadi satu hasil. Subject-level Weighted menghitung hasil terpisah untuk setiap mata pelajaran. Nama mata pelajaran pada Batch Conversion harus cocok dengan nama di JSON. Pisahkan objek JSON dengan koma dan jangan menambahkan koma setelah objek terakhir.</p></details><details><summary class="cursor-pointer font-semibold">7. Sumber dan status</summary><p class="mt-2 text-slate-600">Catat tautan/dokumen sumber dan status verifikasi. Hasil manual diberi label manual_tidak_terverifikasi; aplikasi tidak menyatakannya sebagai standar resmi.</p></details>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
      <label class="text-sm font-semibold">Negara / kode (opsional) <span title="Kode negara atau nama sistem penilaian asal. Contoh: DE untuk Jerman, CN untuk Tiongkok, atau CUSTOM untuk aturan sendiri." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><input id="mwCountry" class="mt-1 w-full rounded-lg border p-2" placeholder="DE / CN / CUSTOM"></label>
      <label class="text-sm font-semibold">Jenjang (opsional) <span title="Tingkat pendidikan, misalnya SD, SMP, SMA, atau Perguruan Tinggi (PT)." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><input id="mwLevel" class="mt-1 w-full rounded-lg border p-2" placeholder="SMA / PT"></label>
      <label class="text-sm font-semibold">Jenis metodologi <span title="Pilih cara konversi: Linear untuk pemetaan rentang, Anchored/Multi-point untuk titik acuan, Table untuk kategori, Interval untuk rentang tetap, Formula untuk rumus khusus, Weighted untuk nilai berbobot." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><select id="mwKind" class="mt-1 w-full rounded-lg border p-2">
        <option value="linear">Linear / proportional</option><option value="anchored">Anchored (dua atau lebih titik)</option>
        <option value="multipoint">Multi-point interpolation</option><option value="piecewise">Piecewise (per segmen)</option>
        <option value="table">Direct mapping / lookup table</option><option value="interval">Interval / range mapping</option>
        <option value="formula">Custom mathematical formula</option><option value="weighted">Weighted Aggregate — gabungan komponen</option><option value="subject_weighted">Subject-level Weighted — per mata pelajaran</option>
      </select></label>
    </div>
    <div class="rounded-xl border bg-white p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-bold">Rule Builder</h3><span class="text-xs text-slate-500">Parameter berubah sesuai jenis aturan</span></div>
      <div id="mwRuleFields"></div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label class="text-sm font-semibold">Presisi desimal <span title="Jumlah angka di belakang koma pada hasil. Contoh: 2 berarti 85.67; 0 berarti 86." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><input id="mwPrecision" type="number" min="0" max="8" value="2" class="mt-1 w-full rounded-lg border p-2"></label>
        <label class="text-sm font-semibold md:col-span-2">Sumber / referensi metodologi <span title="URL, dokumen, regulasi, atau asal rumus agar hasil dapat ditelusuri." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><input id="mwSource" class="mt-1 w-full rounded-lg border p-2" placeholder="URL, dokumen, regulasi, atau catatan sumber"></label>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" id="mwPreview" class="rounded-lg border px-4 py-2 font-semibold hover:bg-slate-50">Preview sampel</button>
        <button type="button" id="mwSave" class="rounded-lg border px-4 py-2 font-semibold hover:bg-slate-50">Simpan aturan di browser</button>
        <button type="button" id="mwLoadSaved" class="rounded-lg border px-4 py-2 font-semibold hover:bg-slate-50">Muat dari browser</button>
        <button type="button" id="mwDownload" class="rounded-lg border px-4 py-2 font-semibold hover:bg-slate-50">Ekspor aturan JSON</button>
        <label class="rounded-lg border px-4 py-2 font-semibold cursor-pointer hover:bg-slate-50">Impor aturan JSON<input id="mwImport" type="file" accept=".json,application/json" class="hidden"></label>
      </div>
      <p id="mwStatus" class="text-xs text-slate-600" aria-live="polite">Isi aturan, lalu jalankan preview untuk memeriksa hasil.</p>
    </div>
    <style>
      @keyframes mwPlaygroundGlow {
        0%, 100% { box-shadow: 0 0 0 1px rgba(245,158,11,.16), 0 4px 14px rgba(245,158,11,.08); }
        50% { box-shadow: 0 0 0 2px rgba(245,158,11,.28), 0 6px 22px rgba(245,158,11,.18); }
      }
      .mw-playground-glow { animation: mwPlaygroundGlow 3s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .mw-playground-glow { animation: none; } }
    </style>
    <div class="mw-playground-glow rounded-xl border-2 border-amber-300 bg-amber-50/80 p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1">
          <i class="ph ph-flask text-amber-600 text-lg"></i>
          <h3 class="font-bold text-amber-950">Laboratorium Uji Coba Konversi</h3>
          <span title="Gunakan area ini untuk mencoba beberapa nilai sebelum memproses data peserta didik. Playground membaca aturan yang sedang aktif di Rule Builder dan memakai Python Manual Rule Engine yang sama dengan Batch Conversion. Hasil akan diperbarui otomatis saat nilai atau aturan berubah." aria-label="Bantuan laboratorium uji coba konversi" class="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-amber-400 bg-white text-[10px] font-bold text-amber-700">?</span>
        </div>
        <span class="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">Uji coba sebelum batch</span>
      </div>
      <p class="text-sm leading-relaxed text-amber-950">Coba beberapa nilai untuk memastikan aturan konversi bekerja sesuai harapan. Periksa hasilnya terlebih dahulu. Jika sudah sesuai, masukkan daftar nilai peserta didik pada bagian <b>Batch Conversion</b>, lalu klik <b>Hitung batch dengan Python</b>.</p>
      <label class="block text-sm font-semibold text-amber-950">Nilai contoh (pisahkan dengan koma) <span title="Masukkan nilai-nilai contoh yang ingin diuji, misalnya 0, 60, 75, 85, 100. Setiap nilai dihitung otomatis menggunakan aturan aktif di Rule Builder. Ini hanya simulasi, bukan data peserta didik." aria-label="Bantuan nilai contoh" class="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-amber-400 bg-white text-[10px] font-bold text-amber-700">?</span><input id="mwSamples" value="0, 60, 75, 85, 100" class="mt-1 w-full rounded-lg border border-amber-300 bg-white p-2 text-slate-800 focus:border-amber-500 focus:ring-2 focus:ring-amber-200"></label>
      <div class="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-100/80 p-3 text-xs leading-relaxed text-amber-900" role="note">
        <i class="ph ph-warning-circle mt-0.5 text-base"></i>
        <p><b>Perhatian:</b> hasil ini merupakan simulasi untuk menguji aturan, bukan hasil evaluasi akademik resmi. Pastikan titik acuan, batas nilai, metode, dan sumber referensi sudah benar sebelum menjalankan batch.</p>
      </div>
      <div id="mwPreviewResults" class="overflow-x-auto rounded-lg border border-amber-200 bg-white text-sm text-slate-700" aria-live="polite">Menyiapkan hasil uji coba...</div>
    </div>
    <div class="rounded-xl border bg-white p-4 space-y-3">
      <h3 class="font-bold">Batch Conversion</h3>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label class="text-sm font-semibold">Nama peserta didik <span title="Nama ini dicantumkan pada laporan PDF/Word." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><input id="mwStudentName" class="mt-1 w-full rounded-lg border p-2" placeholder="Nama lengkap"></label>
        <label class="text-sm font-semibold">Sekolah / institusi asal (opsional) <span title="Nama sekolah atau universitas asal; akan ditampilkan pada laporan." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><input id="mwSchool" class="mt-1 w-full rounded-lg border p-2" placeholder="Nama sekolah / universitas"></label>
      </div>
      <label class="block text-sm font-semibold">Daftar nilai (Mata Pelajaran|Nilai), satu baris per data <span title="Satu mata pelajaran per baris, pisahkan nama dan nilai dengan tanda |. Contoh: Mathematics|85." class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-[10px] text-slate-500">?</span><textarea id="mwBatch" rows="5" placeholder="Mathematics|85&#10;Science|90&#10;History|A" class="mt-1 w-full rounded-lg border p-3 font-mono text-sm"></textarea></label>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <button type="button" id="mwConvert" class="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 font-semibold text-white disabled:opacity-60">Hitung batch dengan Python</button>
        <div id="mwExportActions" class="hidden items-center flex-wrap gap-2">
          <span class="text-xs font-semibold text-slate-500 mr-1">Ekspor Laporan:</span>
          <button type="button" data-export-btn="copy" onclick="copyDocument()" class="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors text-xs font-semibold shadow-sm disabled:opacity-60 disabled:cursor-not-allowed" title="Salin laporan ke Clipboard">
            <i class="ph ph-copy text-base"></i> <span data-btn-label>Salin</span>
          </button>
          <button type="button" data-export-btn="word" onclick="exportWord()" class="bg-[#2b579a] hover:bg-[#1e3f72] text-white px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-colors text-xs font-semibold shadow-sm disabled:opacity-60 disabled:cursor-not-allowed" title="Unduh laporan Microsoft Word (.doc)">
            <i class="ph ph-file-doc text-base"></i> <span data-btn-label>Word (.doc)</span>
          </button>
          <button type="button" data-export-btn="pdf" onclick="exportPDF()" class="bg-[#d93025] hover:bg-[#b3261d] text-white px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-colors text-xs font-semibold shadow-sm disabled:opacity-60 disabled:cursor-not-allowed" title="Unduh laporan PDF ukuran A4">
            <i class="ph ph-file-pdf text-base"></i> <span data-btn-label>PDF</span>
          </button>
          <button type="button" id="mwScrollPreview" class="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg flex items-center gap-1 text-xs font-semibold transition-colors" title="Lihat pratinjau halaman A4">
            <i class="ph ph-eye text-base"></i> Preview A4
          </button>
        </div>
      </div>
      <div id="mwBatchResults" class="overflow-x-auto"></div>
    </div>`;

  const tip = message => `<span title="${esc(message)}" aria-label="Bantuan: ${esc(message)}" class="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-500 align-middle">?</span>`;
  const field = (label,id,value,type="number",help="") => `<label class="text-sm font-semibold">${label}${help?tip(help):""}<input id="${id}" type="${type}" value="${value}" class="mt-1 w-full rounded-lg border p-2"></label>`;
  const textarea = (label,id,value,rows=5,help="") => `<label class="block text-sm font-semibold">${label}${help?tip(help):""}<textarea id="${id}" rows="${rows}" class="mt-1 w-full rounded-lg border p-2 font-mono text-xs">${esc(value)}</textarea></label>`;
  const jsonGuide = (title,description,example="") => `<div class="mb-2 rounded-lg border border-sky-100 bg-sky-50 p-3 text-xs leading-relaxed text-sky-950"><b>${title}</b><p class="mt-1">${description}</p><ul class="mt-2 list-disc space-y-1 pl-4"><li>Satu data/objek ditulis di dalam kurung kurawal <code>{ }</code>.</li><li>Gunakan koma <code>,</code> untuk memisahkan objek atau pasangan data.</li><li>Jangan menambahkan koma setelah objek/data terakhir.</li><li>Nama kolom dan teks memakai tanda kutip; angka tidak memakai tanda kutip.</li></ul>${example?`<p class="mt-2"><b>Contoh:</b> ${example}</p>`:""}</div>`;
  const fields = el("mwRuleFields");
  function renderFields() {
    const kind=el("mwKind").value;
    if(kind==="linear") fields.innerHTML=`<div class="mb-3 grid gap-2 md:grid-cols-2"><div class="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-950"><b>1. Nilai asal</b><p class="mt-1">Angka yang tertulis di rapor/transkrip dan ingin Anda ubah. Contoh: 0 sampai 100.</p></div><div class="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-950"><b>2. Nilai hasil</b><p class="mt-1">Skala baru yang ingin dipakai setelah dikonversi. Contoh: 1 sampai 4.</p></div></div><div class="mb-3 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700"><b>Contoh cara membaca:</b> jika nilai asal 0–100 ingin diubah ke skala 1–4, isi dua kolom Nilai asal dengan 0 dan 100, lalu dua kolom Nilai hasil dengan 1 dan 4. Artinya angka 0 dari rapor menjadi 1, sedangkan angka 100 menjadi 4 (jika memilih Ascending).</div><div class="grid grid-cols-2 md:grid-cols-5 gap-3">${field("Nilai asal minimum","mwSMin","0","number","Batas paling rendah pada skala yang tertulis di dokumen asal. Contoh: 0 jika rapor memakai skala 0–100.")}${field("Nilai asal maksimum","mwSMax","100","number","Batas paling tinggi pada skala yang tertulis di dokumen asal. Contoh: 100 jika rapor memakai skala 0–100.")}${field("Nilai hasil minimum","mwTMin","0","number","Batas paling rendah pada skala baru yang Anda inginkan. Contoh: 1 jika skala hasil adalah 1–4.")}${field("Nilai hasil maksimum","mwTMax","100","number","Batas paling tinggi pada skala baru yang Anda inginkan. Contoh: 4 jika skala hasil adalah 1–4.")}<label class="text-sm font-semibold">Arah perubahan${tip("Ascending (searah): nilai asal yang lebih tinggi menghasilkan nilai hasil yang lebih tinggi. Descending (terbalik): nilai asal yang lebih tinggi justru menghasilkan nilai hasil lebih rendah. Pilih sesuai arti skala nilai yang sebenarnya.")}<select id="mwDirection" class="mt-1 w-full rounded-lg border p-2"><option value="asc">Ascending — searah</option><option value="desc">Descending — terbalik</option></select></label></div>`;
    else if(kind==="anchored") fields.innerHTML=`<div class="mb-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-950"><b>Gunakan tepat 2 titik.</b> Titik pertama menentukan pasangan nilai awal; titik kedua menentukan pasangan nilai akhir. Aplikasi menarik satu garis lurus di antara keduanya.</div>${jsonGuide("Cara mengisi titik acuan","Ubah angka setelah source (nilai asal) dan target (nilai tujuan). Untuk menambah titik, salin satu objek lengkap dan pisahkan antarobjek dengan koma.")}${textarea("Dua titik patokan (JSON)","mwPoints",'[\n  {"source": 0, "target": 40},\n  {"source": 100, "target": 100}\n]',5,"Harus tepat dua pasangan source dan target. Contoh: 0 menjadi 40, lalu 100 menjadi 100.")}<label class="flex items-center gap-2 text-sm"><input id="mwExtrapolate" type="checkbox"> Izinkan perhitungan di luar dua titik</label>`;
    else if(kind==="multipoint") fields.innerHTML=`<div class="mb-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-950"><b>Gunakan minimal 3 titik.</b> Setiap titik tambahan dapat mengubah kemiringan garis. Nilai di antara dua titik dihitung berdasarkan pasangan titik terdekat.</div>${jsonGuide("Cara menambah titik","Satu objek berisi satu pasangan source dan target. Untuk menambah titik, salin satu objek lengkap dan beri koma di antara objek.")}${textarea("Daftar titik acuan (minimal 3 titik)","mwPoints",'[\n  {"source": 0, "target": 40},\n  {"source": 60, "target": 70},\n  {"source": 80, "target": 85},\n  {"source": 100, "target": 100}\n]',7,"Tambahkan minimal tiga pasangan source dan target. Urutan titik akan diurutkan berdasarkan source.")}<label class="flex items-center gap-2 text-sm"><input id="mwExtrapolate" type="checkbox"> Izinkan perhitungan di luar titik pertama/terakhir</label>`;
    else if(kind==="piecewise") fields.innerHTML=`<div class="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950"><b>Aturan per segmen.</b> Pecah skala asal menjadi beberapa rentang. Setiap rentang dapat memakai metode Linear (hasil bergerak bertahap) atau Tetap (semua nilai dalam rentang menghasilkan angka yang sama).</div>${jsonGuide("Cara menambah segmen","Satu objek mewakili satu rentang. Salin objek untuk menambah rentang baru. Pastikan batas rentang berurutan dan tidak tumpang tindih.")}${textarea("Daftar aturan segmen (JSON)","mwSegments",'[\n  {"source_min": 0, "source_max": 59, "target_min": 0, "target_max": 59, "method": "linear"},\n  {"source_min": 60, "source_max": 79, "target_min": 60, "target_max": 79, "method": "linear"},\n  {"source_min": 80, "source_max": 100, "target_value": 100, "method": "constant"}\n]',9,"Setiap segmen memiliki source_min dan source_max. Untuk method linear, isi target_min dan target_max. Untuk method constant, isi target_value.")}`;
    else if(kind==="table") fields.innerHTML=`${jsonGuide("Cara menambah pasangan nilai","Setiap pasangan berisi satu kunci nilai asal dan satu nilai tujuan. Tambahkan koma setelah pasangan sebelumnya, lalu tulis pasangan berikutnya.")}${textarea("Tabel nilai sumber → target (JSON)","mwTable",'{"A": 95, "B": 85, "C": 75, "D": 65, "F": 50}',5);
    else if(kind==="interval") fields.innerHTML=`${jsonGuide("Cara menambah rentang nilai","Satu objek mewakili satu rentang: min adalah batas bawah, max batas atas, target adalah hasil tetap. Gunakan koma di antara objek.")}${textarea("Interval JSON — batas inklusif min/max dan nilai target","mwIntervals",'[\n  {"min": 0, "max": 59, "target": 50},\n  {"min": 60, "max": 79, "target": 70},\n  {"min": 80, "max": 100, "target": 90}\n]',7);
    else if(kind==="formula") fields.innerHTML=`<div class="grid grid-cols-2 gap-3">${field("Sumber minimum","mwSMin","0")}${field("Sumber maksimum","mwSMax","100")}${field("Target minimum","mwTMin","0")}${field("Target maksimum","mwTMax","100")}</div>${field("Rumus T =","mwFormula","75 + (A - pass) / (max - pass) * 25","text")}<p class="text-xs text-slate-500">Variabel: A, min, max, pass, target_min, target_max. Gunakan * untuk perkalian dan ** untuk pangkat.</p>${field("Batas lulus (pass)","mwPass","60")}`;
    else if(kind==="weighted") fields.innerHTML=`<div class="mb-3 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-950"><b>Weighted Aggregate — satu hasil gabungan.</b> Gunakan mode ini untuk menggabungkan beberapa komponen menjadi satu nilai akhir. Contoh: tugas 80 berbobot 40 dan ujian 90 berbobot 60 menghasilkan 86.</div>${jsonGuide("Cara menambah komponen","Setiap objek adalah satu komponen penilaian. Isi value dengan nilai komponen dan weight dengan bobotnya. Bobot tidak wajib berjumlah 100 karena sistem menormalisasi total bobot.")}${textarea("Komponen penilaian (JSON)","mwComponents",'[\n  {"name": "Tugas", "value": 80, "weight": 40},\n  {"name": "Ujian", "value": 90, "weight": 60}\n]',7)}`;
    else if(kind==="subject_weighted") fields.innerHTML=`<div class="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950"><b>Subject-level Weighted — hasil terpisah untuk setiap mata pelajaran.</b> Setiap mata pelajaran memiliki komponen dan bobot sendiri. Nama mata pelajaran pada Batch Conversion harus sama dengan nama pada JSON.</div>${jsonGuide("Cara menambah mata pelajaran","Tambahkan objek baru di dalam daftar subjects untuk setiap mata pelajaran. Di dalam components, tambahkan satu objek untuk setiap komponen. Pisahkan objek dengan koma dan jangan menambahkan koma setelah objek terakhir. Nilai dan bobot ditulis sebagai angka tanpa tanda kutip.")}${textarea("Data setiap mata pelajaran (JSON)","mwSubjectComponents",'{\n  "subjects": [\n    {\n      "name": "Mathematics",\n      "components": [\n        {"name": "Assignment", "value": 80, "weight": 20},\n        {"name": "Examination", "value": 90, "weight": 50},\n        {"name": "Project", "value": 70, "weight": 30}\n      ]\n    },\n    {\n      "name": "English",\n      "components": [\n        {"name": "Assignment", "value": 90, "weight": 20},\n        {"name": "Examination", "value": 80, "weight": 50},\n        {"name": "Project", "value": 85, "weight": 30}\n      ]\n    }\n  ]\n}',16)}<p class="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><b>Catatan Batch:</b> masukkan satu baris untuk setiap mata pelajaran. Nama sebelum tanda | harus cocok dengan name pada JSON. Nilai komponen dan bobot diambil dari JSON; angka setelah tanda | pada daftar batch tidak digunakan untuk menghitung hasil.</p>`;
  }
  el("mwKind").addEventListener("change",renderFields); renderFields();
  el("mwTutorialToggle").addEventListener("click",()=>el("mwTutorial").classList.toggle("hidden"));
  function readRule() {
    const kind=el("mwKind").value, rule={kind,precision:Number(el("mwPrecision").value),source:el("mwSource").value.trim()};
    if(!Number.isInteger(rule.precision)||rule.precision<0||rule.precision>8) throw new Error("Presisi harus bilangan bulat 0–8.");
    if(kind==="linear") rule.source_scale={min:Number(el("mwSMin").value),max:Number(el("mwSMax").value),direction:el("mwDirection").value},rule.target_scale={min:Number(el("mwTMin").value),max:Number(el("mwTMax").value)};
    if(kind==="formula") {rule.source_scale={min:Number(el("mwSMin").value),max:Number(el("mwSMax").value),pass:Number(el("mwPass").value)};rule.target_scale={min:Number(el("mwTMin").value),max:Number(el("mwTMax").value)};rule.formula=el("mwFormula").value.trim();}
    if(kind==="anchored"){rule.anchors=JSON.parse(el("mwPoints").value);rule.allow_outside=el("mwExtrapolate").checked;}
    if(kind==="multipoint"){rule.points=JSON.parse(el("mwPoints").value);rule.allow_outside=el("mwExtrapolate").checked;}
    if(kind==="piecewise")rule.segments=JSON.parse(el("mwSegments").value);
    if(kind==="table") rule.table=JSON.parse(el("mwTable").value);
    if(kind==="interval") rule.intervals=JSON.parse(el("mwIntervals").value);
    if(kind==="weighted") rule.components=JSON.parse(el("mwComponents").value);
    if(kind==="subject_weighted") {const data=JSON.parse(el("mwSubjectComponents").value);rule.subjects=data.subjects;}
    return rule;
  }
  function applyRuleToForm(rule) {
    if (!rule || typeof rule !== "object" || !rule.kind) throw new Error("Format aturan tidak valid.");
    el("mwKind").value = rule.kind;
    renderFields();
    const set = (id, v) => { if (el(id) && v !== undefined && v !== null) el(id).value = v; };
    set("mwSource", rule.source ?? "");
    if (rule.precision !== undefined) set("mwPrecision", rule.precision);
    if (rule.source_scale) {
      set("mwSMin", rule.source_scale.min);
      set("mwSMax", rule.source_scale.max);
      set("mwDirection", rule.source_scale.direction);
      set("mwPass", rule.source_scale.pass);
    }
    if (rule.target_scale) {
      set("mwTMin", rule.target_scale.min);
      set("mwTMax", rule.target_scale.max);
    }
    if (rule.formula !== undefined) set("mwFormula", rule.formula);
    if (rule.anchors || rule.points) set("mwPoints", JSON.stringify(rule.anchors || rule.points, null, 2));
    if (el("mwExtrapolate") && typeof rule.allow_outside === "boolean") el("mwExtrapolate").checked = rule.allow_outside;
    if (rule.segments) set("mwSegments", JSON.stringify(rule.segments, null, 2));
    if (rule.table) set("mwTable", JSON.stringify(rule.table, null, 2));
    if (rule.intervals) set("mwIntervals", JSON.stringify(rule.intervals, null, 2));
    if (rule.components) set("mwComponents", JSON.stringify(rule.components, null, 2));
    if (rule.subjects) set("mwSubjectComponents", JSON.stringify({subjects:rule.subjects}, null, 2));
  }

  try {
    const savedRaw = localStorage.getItem("grade-conversion-manual-rule");
    if (savedRaw) applyRuleToForm(JSON.parse(savedRaw));
  } catch (_) {}

  function samples(){return el("mwSamples").value.split(",").map(x=>x.trim()).filter(Boolean).map(x=>{const n=Number(x);return x!==""&&Number.isFinite(n)?n:x;});}
  function cleanPythonError(error){
    const raw=String(error?.message||error||"Kesalahan perhitungan.");
    const manualMatch=raw.match(/ManualRuleError:\s*([^\r\n]+)/);
    if(manualMatch)return manualMatch[1].trim();
    const valueMatch=raw.match(/(?:ValueError|TypeError|ZeroDivisionError):\s*([^\r\n]+)/);
    if(valueMatch)return valueMatch[1].trim();
    return raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(-1)[0]||"Kesalahan perhitungan.";
  }
  function describeConversionError(error,rule){
    const message=cleanPythonError(error);
    const isRange=/di luar rentang|luar rentang|out of range|outside (?:the )?range/i.test(message);
    if(isRange){
      if(rule&&(rule.kind==="anchored"||rule.kind==="multipoint")){
        const points=rule.kind==="anchored"?rule.anchors:rule.points;
        const values=(points||[]).map(p=>Number(p.source)).filter(Number.isFinite);
        if(values.length>=2){
          const min=Math.min(...values),max=Math.max(...values);
          return {category:"out_of_range",status:"Out of Range",detail:"Nilai harus berada di antara "+min+" dan "+max+". Aktifkan extrapolation jika ingin menghitung di luar rentang tersebut."};
        }
      }
      return {category:"out_of_range",status:"Out of Range",detail:"Nilai berada di luar rentang yang diizinkan. Periksa batas aturan atau aktifkan extrapolation jika tersedia."};
    }
    return {category:"calculation_error",status:"Calculation Error",detail:message};
  }
  function table(headers,rows){return `<table class="min-w-full border-collapse text-sm"><thead><tr>${headers.map(h=>`<th class="border bg-slate-50 p-2 text-left">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td class="border p-2">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
  let playgroundTimer=null,playgroundRequest=0,playgroundQueue=Promise.resolve();
  async function preview(){
    const rule=readRule();
    if(!window.gradeConversionAPI)throw new Error("API Python tidak tersedia.");
    const values=samples();
    if(rule.kind!=="subject_weighted"&&!values.length){
      el("mwPreviewResults").textContent="Masukkan minimal satu nilai untuk melihat hasil.";
      return;
    }
    const requestId=++playgroundRequest;
    el("mwPreviewResults").textContent="Menghitung preview dengan Python...";
    playgroundQueue=playgroundQueue.then(async()=>{
      if(requestId!==playgroundRequest)return;
      if(rule.kind==="subject_weighted"){
        const subjects=rule.subjects||[];
        if(!subjects.length)throw new Error("Tambahkan minimal satu mata pelajaran pada JSON.");
        const out=[];
        for(const subject of subjects){
          try{
            const weightedRule={...rule,kind:"weighted",components:subject.components||[]};
            const result=await window.gradeConversionAPI.convertManual(0,weightedRule);
            out.push({subject:subject.name,result:result.nilai_konversi,status:"Berhasil — belum terverifikasi",detail:"Dihitung dari komponen dan bobot mata pelajaran ini."});
          }catch(error){
            const issue=describeConversionError(error,{kind:"weighted"});
            out.push({subject:subject.name,result:"—",status:issue.status,detail:issue.detail});
          }
        }
        if(requestId!==playgroundRequest)return;
        el("mwPreviewResults").innerHTML=table(["Mata pelajaran","Hasil tertimbang","Status","Keterangan"],out.map(x=>[x.subject||"(nama belum diisi)",x.result,x.status,x.detail]));
      }else{
        const out=await window.gradeConversionAPI.previewManual(rule,values);
        if(requestId!==playgroundRequest)return;
        el("mwPreviewResults").innerHTML=table(["Nilai asal","Hasil konversi","Status","Keterangan"],out.map(x=>{
          const issue=x.error?describeConversionError(x.error,rule):null;
          const status=issue?.status||"Berhasil — belum terverifikasi";
          return [x.nilai_asli,x.nilai_konversi??"—",status,issue?.detail||"Aturan manual belum diverifikasi secara independen."];
        }));
      }
      el("mwStatus").textContent="Playground diperbarui menggunakan Python Manual Rule Engine.";
    }).catch(error=>{
      if(requestId===playgroundRequest){
        el("mwPreviewResults").textContent="Preview belum dapat dihitung: "+cleanPythonError(error);
        el("mwStatus").textContent="Periksa aturan dan parameter di Rule Builder.";
      }
    });
    await playgroundQueue;
  }
  function schedulePlaygroundPreview(){
    clearTimeout(playgroundTimer);
    playgroundTimer=setTimeout(()=>{preview().catch(error=>{el("mwPreviewResults").textContent="Preview belum dapat dihitung: "+cleanPythonError(error);});},350);
  }
  el("mwSamples").addEventListener("input",schedulePlaygroundPreview);
  el("mwRuleFields").addEventListener("input",schedulePlaygroundPreview);
  el("mwRuleFields").addEventListener("change",schedulePlaygroundPreview);
  el("mwKind").addEventListener("change",schedulePlaygroundPreview);
  el("mwPrecision").addEventListener("input",schedulePlaygroundPreview);
  el("mwPreview").addEventListener("click",async()=>{
    const btn=el("mwPreview");btn.disabled=true;
    try{clearTimeout(playgroundTimer);await preview();}
    catch(e){el("mwPreviewResults").textContent="Preview belum dapat dihitung: "+cleanPythonError(e);el("mwStatus").textContent="Periksa aturan dan parameter di Rule Builder.";}
    finally{btn.disabled=false;}
  });
  schedulePlaygroundPreview();
  el("mwSave").addEventListener("click",()=>{try{const rule=readRule();localStorage.setItem("grade-conversion-manual-rule",JSON.stringify(rule));el("mwStatus").textContent="Aturan tersimpan di browser ini.";}catch(e){el("mwStatus").textContent=e.message;}});
  el("mwLoadSaved").addEventListener("click",()=>{try{const saved=localStorage.getItem("grade-conversion-manual-rule");if(!saved)throw new Error("Belum ada aturan yang disimpan di browser ini.");applyRuleToForm(JSON.parse(saved));el("mwStatus").textContent="Aturan dari browser berhasil dimuat. Jalankan preview untuk validasi.";}catch(e){el("mwStatus").textContent=e.message;}});
  el("mwDownload").addEventListener("click",()=>{try{const blob=new Blob([JSON.stringify(readRule(),null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="manual-conversion-rule.json";a.click();URL.revokeObjectURL(a.href);}catch(e){el("mwStatus").textContent=e.message;}});
  el("mwImport").addEventListener("change",async ev=>{try{const f=ev.target.files[0];if(!f)return;const rule=JSON.parse(await f.text());applyRuleToForm(rule);el("mwStatus").textContent="Aturan berhasil dimuat. Jalankan preview untuk validasi.";}catch(e){el("mwStatus").textContent="Gagal impor: "+e.message;}finally{ev.target.value="";}});
  el("mwScrollPreview")?.addEventListener("click",()=>{el("previewPanel")?.scrollIntoView({behavior:"smooth",block:"start"});});
  el("mwConvert").addEventListener("click",async()=>{const btn=el("mwConvert");btn.disabled=true;try{
    const rule=readRule(),lines=el("mwBatch").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(!lines.length)throw new Error("Masukkan minimal satu baris nilai.");
    if(!window.gradeConversionAPI)throw new Error("API Python tidak tersedia.");
    el("mwStatus").textContent="Menghitung konversi batch dengan Python...";
    const rows=[],reportRows=[];
    for(let i=0;i<lines.length;i++){
      const p=lines[i].indexOf("|");if(p<1||!lines[i].slice(p+1).trim())throw new Error("Baris "+(i+1)+" harus berformat Mata Pelajaran|Nilai.");
      const subject=lines[i].slice(0,p).trim(),raw=lines[i].slice(p+1).trim(),n=Number(raw),value=Number.isFinite(n)&&raw!==""?n:raw;
      try{
        let result;
        if(rule.kind==="subject_weighted"){
          const config=(rule.subjects||[]).find(x=>String(x.name||"").trim().toLowerCase()===subject.toLowerCase());
          if(!config)throw new Error("Konfigurasi Subject-level Weighted untuk mata pelajaran '"+subject+"' tidak ditemukan.");
          result=await window.gradeConversionAPI.convertManual(0,{...rule,kind:"weighted",components:config.components||[]});
          result.metode="manual_subject_weighted";
          result.rumus="Weighted components: "+subject;
        }else{
          result=await window.gradeConversionAPI.convertManual(value,rule);
        }
        rows.push([subject,raw,result.nilai_konversi,result.metode,result.status_metodologi,"—"]);
        reportRows.push({subject,raw,converted:result.nilai_konversi,formula:result.rumus||result.metode,status:result.status_metodologi});
      }catch(e){
        const issue=describeConversionError(e,rule);
        rows.push([subject,raw,"ERROR","—",issue.status,issue.detail]);
        reportRows.push({subject,raw,converted:"ERROR",formula:"—",status:issue.status,detail:issue.detail});
      }
    }
    el("mwBatchResults").innerHTML=table(["Mata pelajaran","Asal","Konversi","Metode","Status","Keterangan"],rows);
    const name=el("mwStudentName").value.trim()||"Tidak dicantumkan",school=el("mwSchool").value.trim()||"Tidak dicantumkan",country=el("mwCountry").value.trim()||"Tidak dicantumkan",level=el("mwLevel").value.trim()||"Tidak dicantumkan";
    const now=new Date(),docYear=now.getFullYear(),docId=Math.floor(1000+Math.random()*9000);
    const date=now.toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric"});
    const report=el("exportableWrapper"),statsBar=el("statsBar");
    const okCount=reportRows.filter(r=>r.status!=="gagal"&&r.status!=="Out of Range"&&r.status!=="Calculation Error").length;
    const errCount=reportRows.length-okCount;
    const outOfRangeCount=reportRows.filter(r=>r.status==="Out of Range").length;
    const calculationErrorCount=reportRows.filter(r=>r.status==="Calculation Error").length;
    if(statsBar){
      const numericVals=reportRows.map(r=>Number(r.converted)).filter(v=>Number.isFinite(v));
      const avg=numericVals.length?Number((numericVals.reduce((a,b)=>a+b,0)/numericVals.length).toFixed(2)):"-";
      const cards=[
        {grad:"linear-gradient(135deg,#3b82f6,#2563eb)",icon:"ph-books",val:reportRows.length,label:"Mata Pelajaran"},
        {grad:"linear-gradient(135deg,#10b981,#059669)",icon:"ph-check-circle",val:`${okCount}/${reportRows.length}`,label:"Berhasil Dihitung"},
        {grad:"linear-gradient(135deg,#06b6d4,#0891b2)",icon:"ph-gauge",val:avg,label:"Rata-rata Hasil"},
        {grad:"linear-gradient(135deg,#8b5cf6,#6366f1)",icon:"ph-sliders-horizontal",val:rule.kind,label:"Metodologi Manual"}
      ];
      statsBar.innerHTML=cards.map((c,i)=>`<div class="stat-card fade-up" style="background:${c.grad};animation-delay:${i*0.07}s"><i class="ph ${c.icon} bg-ico"></i><div class="relative z-10"><p class="text-2xl font-extrabold leading-none truncate">${esc(c.val)}</p><p class="text-[11px] font-medium opacity-90 mt-1">${esc(c.label)}</p></div></div>`).join("");
    }
    if(report){
      report.innerHTML="";
      const body=reportRows.map((r,i)=>"<tr>" +
        "<td style='border:1px solid #000;padding:6px;text-align:center'>"+(i+1)+"</td>" +
        "<td style='border:1px solid #000;padding:6px'>"+esc(r.subject)+"</td>" +
        "<td style='border:1px solid #000;padding:6px;text-align:center'>"+esc(r.raw)+"</td>" +
        "<td style='border:1px solid #000;padding:6px;text-align:center;font-weight:bold'>"+esc(r.converted)+"</td>" +
        "<td style='border:1px solid #000;padding:6px;font-size:9.5pt'>"+esc(r.status==="manual_tidak_terverifikasi"?"Berhasil — belum terverifikasi":r.status)+"</td>" +
        "<td style='border:1px solid #000;padding:6px;font-size:9pt'>"+esc(r.detail||"—")+"</td>" +
      "</tr>").join("");
      const narrative=`Sebanyak ${okCount} dari ${reportRows.length} mata pelajaran berhasil dihitung menggunakan Python Manual Rule Engine dengan metodologi '${rule.kind}' (presisi ${rule.precision} desimal). Sumber rujukan: ${rule.source||"Tidak dicantumkan"}.` + (errCount>0?` Terdapat ${errCount} baris yang belum berhasil dikonversi: ${outOfRangeCount} di luar rentang dan ${calculationErrorCount} kesalahan perhitungan. Periksa baris tersebut sebelum digunakan.`:"") + " Seluruh aturan manual berstatus belum terverifikasi secara independen (manual_tidak_terverifikasi).";
      const pageHtml=`<div data-manual-report class="a4-page relative fade-up">
        <div data-word-header style="border-bottom: 3px solid black; padding-bottom: 12px; margin-bottom: 24px; display: flex; align-items: center; justify-content: center; text-align: center; gap: 20px;">
          <div style="width:70px;height:70px;flex:0 0 70px;display:flex;align-items:center;justify-content:center;"><img src="./Kementerian%20Pendidikan%20Logo.svg" alt="Logo Kementerian Pendidikan" style="display:block;width:70px;height:70px;object-fit:contain;"></div>
          <div>
            <h2 style="font-size: 16pt; font-weight: bold; margin: 0; text-transform: uppercase; line-height: 1.2;">Laporan Konversi Nilai Akademik</h2>
            <h3 style="font-size: 14pt; font-weight: bold; margin: 0; text-transform: uppercase; line-height: 1.2;">Republik Indonesia</h3>
            <p style="font-size: 10pt; margin: 4px 0 0 0;">Laporan hasil perhitungan akademik</p>
            <p style="font-size: 10pt; margin: 0;">Laman: Alat bantu personal — bukan dokumen resmi pemerintah</p>
          </div>
          <div style="width:70px;flex:0 0 70px;"></div>
        </div>
        <div style="text-align:center;margin-bottom:24px;">
          <h1 style="font-size:14pt;font-weight:bold;text-decoration:underline;margin:0;text-transform:uppercase;">Laporan Konversi Nilai Akademik</h1>
          <p style="font-size:11pt;margin:4px 0 0 0;">ID Laporan: GC-${docId}-${docYear}</p>
        </div>
        <div style="font-size:11pt;margin-bottom:16px;text-align:justify;line-height:1.5;">
          <p style="margin:0;">Berdasarkan data yang dimasukkan pengguna dan perhitungan deterministik menggunakan Python Manual Rule Engine, laporan ini merangkum hasil konversi berdasarkan aturan metodologi manual yang dipilih:</p>
        </div>
        <table style="width:100%;font-size:11pt;margin-bottom:24px;border:none;">
          <tr><td style="width:30%;padding:4px 0;font-weight:bold;">Nama Peserta Didik</td><td style="width:2%;padding:4px 0;">:</td><td data-student-name style="width:68%;padding:4px 0;">${esc(name)}</td></tr>
          <tr><td style="padding:4px 0;font-weight:bold;">Sekolah Asal</td><td style="padding:4px 0;">:</td><td style="padding:4px 0;">${esc(school)}</td></tr>
          <tr><td style="padding:4px 0;font-weight:bold;">Negara / Sistem Asal</td><td style="padding:4px 0;">:</td><td style="padding:4px 0;">${esc(country)}</td></tr>
          <tr><td style="padding:4px 0;font-weight:bold;">Jenjang Pendidikan</td><td style="padding:4px 0;">:</td><td style="padding:4px 0;">${esc(level)}</td></tr>
          <tr><td style="padding:4px 0;font-weight:bold;">Metodologi &amp; Presisi</td><td style="padding:4px 0;">:</td><td style="padding:4px 0;">manual_${esc(rule.kind)} (${esc(rule.precision)} desimal)</td></tr>
          <tr><td style="padding:4px 0;font-weight:bold;">Sumber Metodologi</td><td style="padding:4px 0;">:</td><td style="padding:4px 0;">${esc(rule.source||"Tidak dicantumkan")}</td></tr>
        </table>
        <div style="font-size:11pt;margin-bottom:8px;font-weight:bold;">Tabel Hasil Konversi Nilai:</div>
        <table style="width:100%;border-collapse:collapse;font-size:10.5pt;margin-bottom:24px;" border="1">
          <thead>
            <tr style="background-color:#f1f5f9;">
              <th style="border:1px solid #000;padding:8px;width:5%;text-align:center;">No</th>
              <th style="border:1px solid #000;padding:8px;width:39%;text-align:left;">Mata Pelajaran (Subjek)</th>
              <th style="border:1px solid #000;padding:8px;width:15%;text-align:center;">Nilai Asli</th>
              <th style="border:1px solid #000;padding:8px;width:16%;text-align:center;">Konversi</th>
              <th style="border:1px solid #000;padding:8px;width:25%;text-align:left;">Status / Keterangan</th>
            </tr>
          </thead>
          <tbody>${reportRows.map((r,i)=>{
            const status=r.status==="manual_tidak_terverifikasi"?"Berhasil — belum terverifikasi":r.status;
            const detail=r.detail?'<br><span style="font-size:9pt;">'+esc(r.detail)+'</span>':"";
            return "<tr>"+
              "<td style='border:1px solid #000;padding:6px;text-align:center'>"+(i+1)+"</td>"+
              "<td style='border:1px solid #000;padding:6px'>"+esc(r.subject)+"</td>"+
              "<td style='border:1px solid #000;padding:6px;text-align:center'>"+esc(r.raw)+"</td>"+
              "<td style='border:1px solid #000;padding:6px;text-align:center;font-weight:bold'>"+esc(r.converted)+"</td>"+
              "<td style='border:1px solid #000;padding:6px;font-size:9.5pt'>"+esc(status)+detail+"</td>"+
            "</tr>";
          }).join("")}</tbody>
        </table>
        <div style="font-size:11pt;margin-bottom:8px;font-weight:bold;">Catatan Evaluasi Akademik:</div>
        <div style="font-size:11pt;text-align:justify;line-height:1.6;margin-bottom:32px;padding:12px;border:1px solid #ccc;background-color:#fafafa;">
          ${esc(narrative)}
        </div>
        <div data-word-signature style="display:flex;justify-content:flex-end;font-size:11pt;margin-bottom:24px;">
          <div style="text-align:center;width:250px;">
            <p style="margin:0 0 4px 0;">Jakarta, ${esc(date)}</p>
            <p style="margin:0 0 70px 0;">Pengguna / Pemeriksa,</p>
            <p style="margin:0;font-weight:bold;text-decoration:underline;">( ......................................... )</p>
            <p style="margin:4px 0 0 0;">Catatan: verifikasi sumber dan metodologi.</p>
          </div>
        </div>
        <div data-doc-footer style="margin-top:auto;padding-top:12px;border-top:1px solid #e2e8f0;font-size:8pt;color:#64748b;font-family:sans-serif;">
          *Laporan ini dibuat oleh alat bantu konversi nilai personal, bukan dokumen resmi atau keputusan penyetaraan pemerintah.<br>
          Aturan manual belum terverifikasi secara independen. Wajib dilakukan verifikasi akhir terhadap sumber metodologi dan transkrip asli.
        </div>
      </div>`;
      report.insertAdjacentHTML("beforeend",pageHtml);
      if(typeof window.showPreviewResults==="function"){window.showPreviewResults();}
      else{
        el("emptyState")?.classList.add("hidden");
        el("resultContent")?.classList.remove("hidden");
        el("exportTools")?.classList.remove("hidden");
        el("exportTools")?.classList.add("flex");
        el("mwExportActions")?.classList.remove("hidden");
        el("mwExportActions")?.classList.add("flex");
      }
      if(typeof window.showToast==="function")window.showToast("Batch selesai! Laporan siap diekspor ke Word (.doc) atau PDF.");
    }
    el("mwStatus").textContent="Batch selesai: "+okCount+" berhasil, "+outOfRangeCount+" di luar rentang, "+calculationErrorCount+" kesalahan perhitungan. Gunakan tombol Word (.doc) atau PDF untuk mengekspor.";
  }catch(e){el("mwStatus").textContent=e.message;}finally{btn.disabled=false;}});
})();