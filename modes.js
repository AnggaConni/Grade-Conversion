/* Grade Conversion 2.0 — two-mode client workflow.
   Smart mode extracts document data with Gemini; all grade calculations run in Python/Pyodide.
   Manual mode requires no AI. User-authored fallback rules are explicitly marked unverified. */
(() => {
    "use strict";
    const COUNTRY_CONFIGS = ["AU","CN","DE","FR","GB","IN","JP","KR","MY","NL","SA","US"];
    let mode = null;
    let pyodide = null;
    let pyodidePromise = null;

    const el = id => document.getElementById(id);
    const note = message => { el("pythonStatus").textContent = message; };
    const warn = message => {
        el("manualWarning").textContent = message;
        el("manualWarning").classList.remove("hidden");
    };

    function chooseMode(nextMode, message = "") {
        mode = nextMode;
        el("manualWorkspace").classList.toggle("hidden", nextMode !== "manual");
        el("smartWorkspace").classList.toggle("hidden", nextMode !== "smart");
        el("aiKeyPanel").classList.toggle("hidden", nextMode !== "smart");
        el("activeModeNote").textContent = message || (nextMode === "smart"
            ? "Smart Document: AI membaca dokumen; Python menghitung konversi."
            : "Manual Mode: input nilai sendiri; tidak membutuhkan AI atau API key.");
    }

    el("chooseSmartMode").addEventListener("click", () => {
        chooseMode("smart");
        el("resultContent").classList.add("hidden");
        el("exportTools").classList.add("hidden");
    });
    el("chooseManualMode").addEventListener("click", () => {
        chooseMode("manual");
        el("resultContent").classList.add("hidden");
        el("exportTools").classList.add("hidden");
    });
    el("backToModeChoice").addEventListener("click", () => {
        mode = null;
        el("manualWorkspace").classList.add("hidden");
        el("smartWorkspace").classList.add("hidden");
        el("aiKeyPanel").classList.add("hidden");
        el("activeModeNote").textContent = "Silakan pilih Smart Document atau Manual Mode.";
    });

    el("manualMethod").addEventListener("change", () => {
        const method = el("manualMethod").value;
        el("manualFormulaFields").classList.toggle("hidden", method === "yaml");
        el("manualTableWrap").classList.toggle("hidden", method !== "table");
    });

    async function initPython() {
        if (pyodidePromise) return pyodidePromise;
        pyodidePromise = (async () => {
            note("Memuat Python runtime dan konfigurasi negara...");
            pyodide = await loadPyodide();
            await pyodide.loadPackage("pyyaml");

            const folder = "Paket%20Konversi%20Nilai/Konversi";
            const converterUrl = new URL("./" + folder + "/converter.py", location.href);
            const converterResponse = await fetch(converterUrl);
            if (!converterResponse.ok) throw new Error("File converter.py tidak dapat dimuat.");
            const converterSource = await converterResponse.text();

            pyodide.FS.mkdirTree("/home/pyodide/grade_engine/configs");
            pyodide.FS.writeFile("/home/pyodide/grade_engine/converter.py", converterSource);

            // Independent manual rule engine: UI edits never require editing converter.py.
            const manualEngineUrl = new URL("./" + folder + "/manual_engine.py", location.href);
            const manualEngineResponse = await fetch(manualEngineUrl);
            if (!manualEngineResponse.ok) throw new Error("File manual_engine.py tidak dapat dimuat.");
            pyodide.FS.writeFile("/home/pyodide/grade_engine/manual_engine.py", await manualEngineResponse.text());

            let loadedConfigs = 0;
            for (const country of COUNTRY_CONFIGS) {
                const configUrl = new URL("./" + folder + "/configs/" + country + ".yaml", location.href);
                const response = await fetch(configUrl);
                if (!response.ok) continue;
                pyodide.FS.writeFile(
                    "/home/pyodide/grade_engine/configs/" + country + ".yaml",
                    await response.text()
                );
                loadedConfigs++;
            }
            await pyodide.runPythonAsync(`
import sys
sys.path.insert(0, "/home/pyodide/grade_engine")
import converter as grade_conversion
grade_engine = grade_conversion.Konverter("/home/pyodide/grade_engine/configs")
`);
            await pyodide.runPythonAsync(`
import sys, json
sys.path.insert(0, "/home/pyodide/grade_engine")
import manual_engine
def _manual_convert_json(payload):
    p = json.loads(payload)
    return json.dumps(manual_engine.convert(p["value"], p["rule"]), ensure_ascii=False)
def _manual_preview_json(payload):
    p = json.loads(payload)
    return json.dumps(manual_engine.preview(p["rule"], p["samples"]), ensure_ascii=False)
`);
            window.gradeConversionAPI = {
                convertManual: async (value, rule) => {
                    await initPython();
                    pyodide.globals.set("manual_payload", JSON.stringify({value, rule}));
                    return JSON.parse(await pyodide.runPythonAsync("_manual_convert_json(manual_payload)"));
                },
                previewManual: async (rule, samples) => {
                    await initPython();
                    pyodide.globals.set("manual_payload", JSON.stringify({rule, samples}));
                    return JSON.parse(await pyodide.runPythonAsync("_manual_preview_json(manual_payload)"));
                }
            };
            note("Python siap. " + loadedConfigs + " konfigurasi negara berhasil dimuat; Manual Rule Engine siap.");
            return pyodide;
        })().catch(error => {
            pyodidePromise = null;
            note("Python gagal dimuat: " + error.message);
            throw error;
        });
        return pyodidePromise;
    }

    async function hasYaml(country, level) {
        const runtime = await initPython();
        runtime.globals.set("lookup_country", String(country || "").trim().toUpperCase());
        runtime.globals.set("lookup_level", String(level || "").trim().toUpperCase());
        return await runtime.runPythonAsync(
            "lookup_country in grade_engine.negara and lookup_level in grade_engine.negara[lookup_country].get('levels', {})"
        );
    }

    async function calculate(country, level, grade, manualSpec = null) {
        const runtime = await initPython();
        runtime.globals.set("grade_payload", JSON.stringify({
            country, level, grade, manual_spec: manualSpec
        }));
        const output = await runtime.runPythonAsync(`
import json
p = json.loads(grade_payload)
if p["manual_spec"] is None:
    converted = grade_engine.konversi(p["country"], p["level"], p["grade"])
else:
    converted = grade_engine.konversi_manual(p["country"], p["level"], p["grade"], p["manual_spec"])
json.dumps(converted, ensure_ascii=False)
`);
        return JSON.parse(output);
    }

    function manualRule() {
        const method = el("manualMethod").value;
        if (method === "yaml") return null;
        if (method === "table") {
            let table;
            try { table = JSON.parse(el("manualTable").value); }
            catch (_) { throw new Error("Tabel konversi harus berupa JSON yang valid."); }
            return { method, table, source: el("manualSource").value };
        }
        const scale = {
            min: Number(el("srcMin").value),
            max: Number(el("srcMax").value),
            direction: el("srcDirection").value
        };
        const target = {
            min: Number(el("targetMin").value),
            max: Number(el("targetMax").value)
        };
        if (method === "anchored") {
            scale.pass = Number(el("srcPass").value);
            target.pass = Number(el("targetPass").value);
        }
        return { method, scale, target, source: el("manualSource").value };
    }

    function manualRows() {
        return el("manualGrades").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, index) => {
            const split = line.indexOf("|");
            if (split < 1 || !line.slice(split + 1).trim())
                throw new Error("Baris " + (index + 1) + " harus berformat Mata Pelajaran|Nilai.");
            return { subject: line.slice(0, split).trim(), grade: line.slice(split + 1).trim() };
        });
    }

    function gradeLabel(value) {
        if (value === null || value === undefined || value === "") return "-";
        const n = Number(value);
        if (!Number.isFinite(n)) return "-";
        if (n >= 90) return "Sangat Baik";
        if (n >= 80) return "Baik";
        if (n >= 70) return "Cukup";
        if (n >= 60) return "Kurang";
        return "Perlu Evaluasi";
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[char]);
    }

    function showConverted(students) {
        const legacy = {
            hasil_konversi: students.map(student => ({
                informasi_siswa: {
                    nama: student.name || "-",
                    asal_sekolah: student.school || "-",
                    negara: student.country || "-",
                    sistem_nilai_asli: student.grading || "-"
                },
                tabel_konversi: student.subjects.map(row => ({
                    mata_pelajaran: row.subject,
                    nilai_asli: row.original,
                    nilai_konversi_100: row.result.nilai_konversi,
                    predikat: gradeLabel(row.result.nilai_konversi)
                }))
            }))
        };
        renderResults(legacy);
        const details = students.flatMap(student => student.subjects);
        const methodNotes = details.map((row, i) => {
            const r = row.result;
            return "<p class='text-xs text-slate-600 mb-1'>" +
                (i + 1) + ". " + escapeHTML(r.metode) + " · " + escapeHTML(r.rumus) +
                " · Status: " + escapeHTML(r.status_metodologi) +
                " · Sumber: " + escapeHTML(r.sumber || "Tidak dicantumkan") + "</p>";
        }).join("");
        el("exportableWrapper").insertAdjacentHTML("beforeend",
            "<div class='a4-page text-xs'><h3 class='font-bold text-sm mb-2'>Rincian Metodologi Perhitungan</h3>" +
            methodNotes + "<p class='mt-3 text-amber-700'>Hasil merupakan bantuan evaluasi dan memerlukan verifikasi pejabat/institusi berwenang.</p></div>");
        el("resultContent").classList.remove("hidden");
        el("exportTools").classList.remove("hidden");
        el("exportTools").style.display = "flex";
    }

    async function runManual() {
        const country = el("manualCountry").value.trim().toUpperCase() || "MANUAL";
        const level = el("manualLevel").value.trim().toUpperCase() || "MANUAL";
        const rows = manualRows();
        if (!rows.length) throw new Error("Masukkan setidaknya satu mata pelajaran dan nilai.");
        let spec = manualRule();

        if (!spec && !(await hasYaml(country, level))) {
            el("manualMethod").value = "proportional";
            el("manualMethod").dispatchEvent(new Event("change"));
            warn("YAML negara/jenjang tidak tersedia. Pilih rumus proporsional, pass-anchor, atau tabel manual. Nilai belum dihitung.");
            throw new Error("Konfigurasi YAML tidak tersedia. Lengkapi aturan manual terlebih dahulu.");
        }

        const subjects = [];
        for (const row of rows) {
            const result = await calculate(country, level, row.grade, spec);
            subjects.push({ subject: row.subject, original: row.grade, result });
        }
        showConverted([{
            name: "Input Manual", school: "-", country,
            grading: spec ? "Aturan manual pengguna" : "Konfigurasi YAML",
            subjects
        }]);
        showToast("Konversi selesai dihitung oleh Python.");
    }

    el("manualConvertBtn").addEventListener("click", async () => {
        const button = el("manualConvertBtn");
        button.disabled = true;
        try { await runManual(); }
        catch (error) { showToast(error.message, true); }
        finally { button.disabled = false; }
    });

    el("checkYamlBtn").addEventListener("click", async () => {
        try {
            const exists = await hasYaml(el("manualCountry").value, el("manualLevel").value);
            if (exists) {
                el("manualMethod").value = "yaml";
                el("manualMethod").dispatchEvent(new Event("change"));
                warn("YAML ditemukan. Konversi akan menggunakan metodologi negara/jenjang tersebut.");
            } else {
                el("manualMethod").value = "proportional";
                el("manualMethod").dispatchEvent(new Event("change"));
                warn("YAML tidak ditemukan. Tentukan rumus atau tabel konversi manual.");
            }
        } catch (error) { showToast(error.message, true); }
    });

    async function readDocumentWithAI() {
        const apiKey = el("apiKeyInput").value.trim();
        if (!apiKey) throw new Error("Masukkan Gemini API Key untuk Smart Document Mode.");
        const imageParts = state.files.map(file => ({
            inlineData: { data: file.dataUrl.split(",")[1], mimeType: file.type || "image/jpeg" }
        }));
        const prompt = `
Tugas Anda HANYA mengekstrak informasi yang benar-benar terlihat pada dokumen transkrip.
JANGAN menghitung atau mengonversi nilai, memberi predikat, menilai kelulusan, atau menyimpulkan kesetaraan.
Jangan menebak teks/angka yang kabur. Gunakan null dan needs_review=true bila tidak yakin.
Ekstrak identitas siswa/sekolah, kode negara ISO-2 bila jelas, jenjang, sistem dan rentang nilai bila tercetak,
serta mata pelajaran dan nilai ASLI persis seperti dokumen. Pertahankan nilai huruf sebagai string.
Untuk setiap nilai sertakan halaman, confidence 0..1, dan needs_review.
Kembalikan JSON valid saja:
{"students":[{"name":null,"school":null,"country_code":null,"education_level":null,
"grading_system":null,"source_scale":{"min":null,"max":null,"direction":null},
"subjects":[{"subject_original":"","grade_original":null,"page":1,"confidence":0.0,"needs_review":false}]}]}
`;
        const response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }, ...imageParts] }],
                    generationConfig: { responseMimeType: "application/json" }
                })
            }
        );
        if (!response.ok) {
            const body = await response.json();
            throw new Error(body.error?.message || "Gagal membaca dokumen dengan Gemini.");
        }
        const body = await response.json();
        const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error("AI tidak menghasilkan data ekstraksi.");
        const extracted = JSON.parse(text.replace(/```json/gi, "").replace(/```/g, "").trim());
        if (!Array.isArray(extracted.students) || !extracted.students.length)
            throw new Error("Tidak ditemukan data siswa pada dokumen.");
        return extracted.students;
    }

    async function runSmart() {
        if (!state.files.length) throw new Error("Unggah transkrip terlebih dahulu.");
        showLoading();
        try {
            const students = await readDocumentWithAI();
            await initPython();
            let yamlReady = true;
            for (const student of students) {
                if (!student.country_code || !student.education_level ||
                    !(await hasYaml(student.country_code, student.education_level))) {
                    yamlReady = false;
                    break;
                }
            }
            if (!yamlReady) {
                const first = students[0];
                el("manualCountry").value = first.country_code || "";
                el("manualLevel").value = first.education_level || "";
                el("manualMethod").value = "proportional";
                el("manualMethod").dispatchEvent(new Event("change"));
                if (first.source_scale) {
                    if (first.source_scale.min !== null && first.source_scale.min !== undefined)
                        el("srcMin").value = first.source_scale.min;
                    if (first.source_scale.max !== null && first.source_scale.max !== undefined)
                        el("srcMax").value = first.source_scale.max;
                    if (first.source_scale.direction === "desc" || first.source_scale.direction === "asc")
                        el("srcDirection").value = first.source_scale.direction;
                }
                el("manualGrades").value = students.flatMap(student =>
                    (student.subjects || []).map(row =>
                        (students.length > 1 ? (student.name || "Siswa") + " - " : "") +
                        (row.subject_original || "Mata pelajaran") + "|" +
                        (row.grade_original === null || row.grade_original === undefined ? "" : row.grade_original)
                    )
                ).join("\n");
                warn("YAML untuk negara/jenjang yang terdeteksi tidak tersedia. Sistem otomatis beralih ke Manual Mode. Periksa data hasil ekstraksi, lengkapi kode negara/jenjang, lalu pilih rumus atau tabel konversi. Tidak ada nilai yang dikonversi oleh AI.");
                hideLoading();
                chooseMode("manual", "Smart Document otomatis dialihkan ke Manual Mode karena konfigurasi YAML tidak tersedia.");
                showToast("Ekstraksi selesai; YAML tidak tersedia. Lanjutkan dengan aturan manual.", true);
                return;
            }

            const convertedStudents = [];
            for (const student of students) {
                const subjects = [];
                for (const row of (student.subjects || [])) {
                    if (row.grade_original === null || row.grade_original === undefined || row.needs_review) {
                        subjects.push({
                            subject: row.subject_original || "Belum terbaca",
                            original: row.grade_original ?? "Perlu verifikasi",
                            result: {
                                nilai_konversi: null, metode: "belum_dikonversi",
                                rumus: "Nilai asli perlu diverifikasi",
                                status_metodologi: "perlu_verifikasi", sumber: ""
                            }
                        });
                        continue;
                    }
                    const result = await calculate(student.country_code, student.education_level, row.grade_original);
                    subjects.push({ subject: row.subject_original || "-", original: row.grade_original, result });
                }
                convertedStudents.push({
                    name: student.name, school: student.school, country: student.country_code,
                    grading: student.grading_system, subjects
                });
            }
            hideLoading();
            showConverted(convertedStudents);
            showToast("AI selesai membaca dokumen; Python menghitung konversi.");
        } catch (error) {
            hideLoading();
            throw error;
        }
    }

    // Intercept the legacy handler so the old AI-as-calculator path cannot execute.
    el("processBtn").addEventListener("click", async event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (mode !== "smart") {
            showToast("Pilih Smart Document Mode terlebih dahulu.", true);
            return;
        }
        el("processBtn").disabled = true;
        try { await runSmart(); }
        catch (error) { showToast(error.message, true); }
        finally { el("processBtn").disabled = false; }
    }, true);
})();
