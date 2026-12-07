/* Grade Conversion 2.0 — two-mode client workflow.
   Smart mode extracts document data with Gemini; all grade calculations run in Python/Pyodide.
   Manual mode requires no AI. User-authored fallback rules are explicitly marked unverified. */
(() => {
    "use strict";
    const COUNTRY_CONFIGS = ["AU","CN","DE","FR","GB","IN","JP","KR","MY","NL","SA","US"];

    // Country-specific aliases map extracted school-level labels to YAML level IDs.
    // Keep this deliberately conservative: unknown labels are never guessed.
    const EDUCATION_LEVEL_ALIASES = {
        DE: {
            "gymnasiale oberstufe": "SMA",
            "gymnasiale oberstufe g8": "SMA",
            "gymnasiale oberstufe g9": "SMA",
            "abitur": "SMA",
            "sekundarstufe ii": "SMA",
            "hochschule": "PT",
            "universitat": "PT",
            "universitat studium": "PT"
        }
    };

    function normalizeLevelLabel(value) {
        return String(value || "")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLocaleLowerCase()
            .replace(/\([^)]*\)/g, " $& ")
            .replace(/[()]/g, " ")
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim()
            .replace(/\s+/g, " ");
    }

    function normalizeEducationLevel(country, level) {
        const code = String(country || "").trim().toUpperCase();
        const original = String(level || "").trim();
        if (!original) return "";
        const normalized = normalizeLevelLabel(original);
        const aliases = EDUCATION_LEVEL_ALIASES[code] || {};
        return aliases[normalized] || original.toUpperCase();
    }
    let mode = null;
    let pyodide = null;
    let pyodidePromise = null;

    // Developer Inspector data stays in memory only. Never store API keys or uploaded files.
    const developerTrace = {
        rawGeminiResponse: null,
        parsedJson: null,
        normalizedJson: null,
        conversionInputs: [],
        conversionResults: [],
        errors: []
    };
    const traceJson = value => JSON.stringify(value, null, 2);
    function setTrace(name, value) {
        developerTrace[name] = value;
        renderDeveloperInspector();
    }
    function renderDeveloperInspector() {
        const selector = el("developerTraceStage");
        const output = el("developerTraceOutput");
        if (!selector || !output) return;
        const stages = {
            rawGeminiResponse: developerTrace.rawGeminiResponse,
            parsedJson: developerTrace.parsedJson,
            normalizedJson: developerTrace.normalizedJson,
            conversionInputs: developerTrace.conversionInputs,
            conversionResults: developerTrace.conversionResults,
            errors: developerTrace.errors
        };
        const value = stages[selector.value];
        output.textContent = value === null || value === undefined ||
            (Array.isArray(value) && value.length === 0)
            ? "Belum ada data pada tahap ini. Jalankan Smart Document terlebih dahulu."
            : traceJson(value);
    }
    function recordTraceError(stage, error, details = {}) {
        developerTrace.errors.push({
            stage,
            message: error?.message || String(error),
            name: error?.name || "Error",
            details,
            timestamp: new Date().toISOString()
        });
        renderDeveloperInspector();
    }
    function initDeveloperInspector() {
        const button = el("developerInspectorBtn");
        const modal = el("developerInspectorModal");
        const close = el("developerInspectorClose");
        const selector = el("developerTraceStage");
        const copy = el("developerTraceCopy");
        if (!button || !modal || !selector) return;
        button.addEventListener("click", () => {
            modal.classList.remove("hidden");
            modal.classList.add("flex");
            renderDeveloperInspector();
        });
        close?.addEventListener("click", () => {
            modal.classList.add("hidden");
            modal.classList.remove("flex");
        });
        modal.addEventListener("click", event => {
            if (event.target === modal) {
                modal.classList.add("hidden");
                modal.classList.remove("flex");
            }
        });
        selector.addEventListener("change", renderDeveloperInspector);
        copy?.addEventListener("click", async () => {
            const output = el("developerTraceOutput");
            if (!output) return;
            try {
                await navigator.clipboard.writeText(output.textContent || "");
                showToast("Data debugging berhasil disalin.");
            } catch (_) {
                showToast("Clipboard tidak tersedia. Pilih dan salin teks secara manual.", true);
            }
        });
    }

    const el = id => document.getElementById(id);
    const note = message => {
        const statusEl = el("pythonStatus");
        if (statusEl) statusEl.textContent = message;
    };
    const warn = message => {
        const w = el("manualWarning");
        if (!w) return;
        w.textContent = message;
        w.classList.remove("hidden");
    };
    const clearWarn = () => {
        const w = el("manualWarning");
        if (!w) return;
        w.textContent = "";
        w.classList.add("hidden");
    };

    function updateModeButtons(nextMode) {
        const smartBtn = el("chooseSmartMode");
        const manualBtn = el("chooseManualMode");
        if (smartBtn) {
            smartBtn.classList.toggle("ring-2", nextMode === "smart");
            smartBtn.classList.toggle("ring-violet-500", nextMode === "smart");
            smartBtn.classList.toggle("bg-violet-100", nextMode === "smart");
        }
        if (manualBtn) {
            manualBtn.classList.toggle("ring-2", nextMode === "manual");
            manualBtn.classList.toggle("ring-blue-500", nextMode === "manual");
            manualBtn.classList.toggle("bg-blue-100", nextMode === "manual");
        }
    }

    function chooseMode(nextMode, message = "", options = {}) {
        mode = nextMode;
        if (!options.preserveWarning) clearWarn();
        el("manualWorkspace")?.classList.toggle("hidden", nextMode !== "manual");
        el("smartWorkspace")?.classList.toggle("hidden", nextMode !== "smart");
        el("aiKeyPanel")?.classList.toggle("hidden", nextMode !== "smart");
        el("previewPanel")?.classList.toggle("hidden", !nextMode);
        updateModeButtons(nextMode);
        el("activeModeNote").textContent = message || (nextMode === "smart"
            ? "Smart Document aktif: AI membaca transkrip; Python menghitung seluruh konversi."
            : "Manual Mode aktif: susun aturan sendiri dan uji dengan Python (tidak membutuhkan API Key).");
        if (nextMode) {
            initPython().catch(() => {});
        }
    }

    el("chooseSmartMode").addEventListener("click", () => {
        chooseMode("smart");
        window.resetPreviewState?.();
    });
    el("chooseManualMode").addEventListener("click", () => {
        chooseMode("manual");
        window.resetPreviewState?.();
    });
    el("backToModeChoice").addEventListener("click", () => {
        mode = null;
        clearWarn();
        el("manualWorkspace")?.classList.add("hidden");
        el("smartWorkspace")?.classList.add("hidden");
        el("aiKeyPanel")?.classList.add("hidden");
        el("previewPanel")?.classList.add("hidden");
        updateModeButtons(null);
        window.resetPreviewState?.();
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
            if (typeof loadPyodide !== "function") {
                throw new Error("Pyodide tidak dapat dimuat. Periksa koneksi internet Anda.");
            }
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
            note("Python siap. " + loadedConfigs + " konfigurasi negara berhasil dimuat; Manual Rule Engine siap.");
            return pyodide;
        })().catch(error => {
            pyodidePromise = null;
            note("Python gagal dimuat: " + error.message);
            throw error;
        });
        return pyodidePromise;
    }

    // Expose API immediately so Manual Workbench can lazily initialize Pyodide on first call.
    window.gradeConversionAPI = {
        init: () => initPython(),
        hasYaml: (country, level) => hasYaml(country, level),
        convertYaml: (country, level, value) => calculate(country, level, value, null),
        convertManual: async (value, rule) => {
            const runtime = await initPython();
            runtime.globals.set("manual_payload", JSON.stringify({ value, rule }));
            return JSON.parse(await runtime.runPythonAsync("_manual_convert_json(manual_payload)"));
        },
        previewManual: async (rule, samples) => {
            const runtime = await initPython();
            runtime.globals.set("manual_payload", JSON.stringify({ rule, samples }));
            return JSON.parse(await runtime.runPythonAsync("_manual_preview_json(manual_payload)"));
        }
    };

    async function hasYaml(country, level) {
        const runtime = await initPython();
        runtime.globals.set("lookup_country", String(country || "").trim().toUpperCase());
        runtime.globals.set("lookup_level", normalizeEducationLevel(country, level));
        return await runtime.runPythonAsync(
            "lookup_country in grade_engine.negara and lookup_level in grade_engine.negara[lookup_country].get('levels', {})"
        );
    }

    function normalizeGradeForPython(grade) {
        if (typeof grade !== "string") return grade;
        const trimmed = grade.trim();

        // German-style decimal comma: convert only unambiguous numeric values
        // such as "2,5" to 2.5. Keep letter grades and all other strings intact.
        if (/^[+-]?\d+,\d+$/.test(trimmed)) {
            return Number(trimmed.replace(",", "."));
        }
        return grade;
    }

    async function calculate(country, level, grade, manualSpec = null) {
        const runtime = await initPython();
        const gradeForPython = normalizeGradeForPython(grade);
        runtime.globals.set("grade_payload", JSON.stringify({
            country: String(country || "").trim().toUpperCase(),
            level: normalizeEducationLevel(country, level),
            grade: gradeForPython,
            manual_spec: manualSpec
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

    function gradeLabel(value, unit = "skala 0-100") {
        if (value === null || value === undefined || value === "") return "-";
        if (unit && unit !== "skala 0-100") return "-";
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

    function buildStudentNarrative(student) {
        const total = student.subjects.length;
        const convertedRows = student.subjects.filter(
            r => r.result && r.result.nilai_konversi !== null && r.result.nilai_konversi !== undefined
        );
        const reviewCount = total - convertedRows.length;
        const methods = [...new Set(convertedRows.map(r => r.result.metode).filter(Boolean))];
        const statuses = [...new Set(convertedRows.map(r => r.result.status_metodologi).filter(Boolean))];
        const sources = [...new Set(convertedRows.map(r => r.result.sumber).filter(Boolean))];

        const parts = [
            `Sebanyak ${convertedRows.length} dari ${total} mata pelajaran berhasil dihitung secara deterministik menggunakan Python` +
            (methods.length ? ` (metode: ${methods.join(", ")})` : "") + "."
        ];
        if (statuses.length) {
            parts.push(`Status metodologi: ${statuses.join(", ")}.`);
        }
        if (sources.length) {
            parts.push(`Sumber rujukan: ${sources.join("; ")}.`);
        }
        if (reviewCount > 0) {
            parts.push(`Terdapat ${reviewCount} mata pelajaran yang memerlukan pemeriksaan manual karena nilai asli belum terbaca jelas atau berada di luar aturan standar.`);
        }
        parts.push("Hasil ini merupakan alat bantu evaluasi akademik dan wajib diverifikasi terhadap dokumen asli.");
        return parts.join(" ");
    }

    function showConverted(students) {
        const legacy = {
            hasil_konversi: students.map(student => {
                const units = [...new Set(student.subjects.map(r => r.result?.satuan).filter(Boolean))];
                const targetUnit = units.length === 1
                    ? (units[0] === "skala 0-100" ? "Standar 0-100" : units[0])
                    : "Standar 0-100";
                return {
                    informasi_siswa: {
                        nama: student.name || "-",
                        asal_sekolah: student.school || "-",
                        negara: student.country || "-",
                        sistem_nilai_asli: student.grading || "Tidak tercantum pada dokumen sumber",
                        satuan_target: targetUnit
                    },
                    narasi_laporan: buildStudentNarrative(student),
                    tabel_konversi: student.subjects.map(row => ({
                        mata_pelajaran: row.subject,
                        nilai_asli: row.original,
                        nilai_konversi_100: row.result.nilai_konversi ?? "Perlu verifikasi",
                        predikat: row.result.predikat || (
                            row.result.status_metodologi === "perlu_verifikasi"
                                ? "Perlu Verifikasi"
                                : gradeLabel(row.result.nilai_konversi, row.result.satuan)
                        )
                    }))
                };
            })
        };
        renderResults(legacy);

        const wrapper = el("exportableWrapper");
        const lastStudentPage = wrapper?.querySelector(".a4-page:last-of-type");
        if (lastStudentPage) lastStudentPage.classList.add("page-break");

        const details = students.flatMap(student =>
            student.subjects.map(row => ({ studentName: student.name, ...row }))
        );
        const methodRows = details.map((row, i) => {
            const r = row.result;
            const prefix = students.length > 1 && row.studentName ? escapeHTML(row.studentName) + " — " : "";
            return `<tr>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${i + 1}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${prefix}${escapeHTML(row.subject)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHTML(r.metode)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; font-family: monospace; font-size: 9pt;">${escapeHTML(r.rumus)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHTML(r.status_metodologi)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHTML(r.sumber || "Tidak dicantumkan")}</td>
            </tr>`;
        }).join("");

        wrapper.insertAdjacentHTML("beforeend",
            `<br clear="all" style="mso-special-character:line-break;page-break-before:always" class="page-break-word" />
            <div class="a4-page fade-up" style="font-size: 10pt;">
                <div style="border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 16px;">
                    <h3 style="font-size: 13pt; font-weight: bold; margin: 0;">Lampiran: Rincian Metodologi Perhitungan</h3>
                    <p style="font-size: 9.5pt; color: #475569; margin: 4px 0 0 0;">Jejak audit rumus, status verifikasi konfigurasi, dan sumber rujukan setiap mata pelajaran</p>
                </div>
                <table style="width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-bottom: 18px;" border="1">
                    <thead>
                        <tr style="background-color: #f1f5f9;">
                            <th style="border: 1px solid #cbd5e1; padding: 6px; width: 5%; text-align: center;">No</th>
                            <th style="border: 1px solid #cbd5e1; padding: 6px; width: 25%; text-align: left;">Mata Pelajaran</th>
                            <th style="border: 1px solid #cbd5e1; padding: 6px; width: 14%; text-align: center;">Metode</th>
                            <th style="border: 1px solid #cbd5e1; padding: 6px; width: 26%; text-align: left;">Rumus / Pemetaan</th>
                            <th style="border: 1px solid #cbd5e1; padding: 6px; width: 14%; text-align: center;">Status</th>
                            <th style="border: 1px solid #cbd5e1; padding: 6px; width: 16%; text-align: left;">Sumber</th>
                        </tr>
                    </thead>
                    <tbody>${methodRows}</tbody>
                </table>
                <div data-doc-footer style="margin-top: auto; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 8.5pt; color: #92400e; font-family: sans-serif;">
                    Catatan: Hasil merupakan bantuan evaluasi akademik dan memerlukan verifikasi pejabat atau institusi berwenang terhadap transkrip asli.
                </div>
            </div>`
        );
        window.showPreviewResults?.();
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
Ekstrak identitas siswa/sekolah, kode negara ISO-2 bila jelas, jenjang, nama sistem penilaian dan rentang nilai bila tercetak,
serta mata pelajaran dan nilai ASLI persis seperti dokumen. Isi grading_system hanya jika nama sistem benar-benar tertulis atau jelas pada dokumen; jangan menebak dari negara. Jika nama sistem tidak ada, gunakan null dan isi source_scale hanya jika batas skala terlihat. Pertahankan nilai huruf sebagai string.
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
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error?.message || `Gagal membaca dokumen dengan Gemini (HTTP ${response.status}).`);
        }
        const body = await response.json();
        const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error("AI tidak menghasilkan data ekstraksi.");
        setTrace("rawGeminiResponse", text);
        let extracted;
        try {
            extracted = JSON.parse(text.replace(/```json/gi, "").replace(/```/g, "").trim());
            setTrace("parsedJson", extracted);
        } catch (parseError) {
            recordTraceError("Gemini JSON parsing", parseError);
            throw new Error("Respons ekstraksi AI bukan format JSON yang valid. Silakan coba kembali.");
        }
        if (!Array.isArray(extracted.students) || !extracted.students.length)
            throw new Error("Tidak ditemukan data siswa pada dokumen.");
        return extracted.students;
    }

    function populateManualFallback(students) {
        const first = students[0] || {};
        const batchText = students.flatMap(student =>
            (student.subjects || []).map(row =>
                (students.length > 1 ? (student.name || "Siswa") + " - " : "") +
                (row.subject_original || "Mata pelajaran") + "|" +
                (row.grade_original === null || row.grade_original === undefined ? "" : row.grade_original)
            )
        ).join("\n");

        // Legacy fallback inputs
        if (el("manualCountry")) el("manualCountry").value = first.country_code || "";
        if (el("manualLevel")) el("manualLevel").value =
            normalizeEducationLevel(first.country_code, first.education_level);
        if (el("manualMethod")) {
            el("manualMethod").value = "proportional";
            el("manualMethod").dispatchEvent(new Event("change"));
        }
        if (first.source_scale) {
            if (first.source_scale.min !== null && first.source_scale.min !== undefined && el("srcMin"))
                el("srcMin").value = first.source_scale.min;
            if (first.source_scale.max !== null && first.source_scale.max !== undefined && el("srcMax"))
                el("srcMax").value = first.source_scale.max;
            if ((first.source_scale.direction === "desc" || first.source_scale.direction === "asc") && el("srcDirection"))
                el("srcDirection").value = first.source_scale.direction;
        }
        if (el("manualGrades")) el("manualGrades").value = batchText;

        // Active Manual Workbench inputs (manual-workbench.js)
        if (el("mwCountry")) el("mwCountry").value = first.country_code || "";
        if (el("mwLevel")) el("mwLevel").value =
            normalizeEducationLevel(first.country_code, first.education_level);
        if (el("mwStudentName")) el("mwStudentName").value = first.name || "";
        if (el("mwSchool")) el("mwSchool").value = first.school || "";
        if (el("mwBatch")) el("mwBatch").value = batchText;

        const hasLetterGrade = students.some(st =>
            (st.subjects || []).some(r =>
                r.grade_original !== null &&
                r.grade_original !== undefined &&
                String(r.grade_original).trim() !== "" &&
                !Number.isFinite(Number(r.grade_original))
            )
        );
        if (el("mwKind")) {
            el("mwKind").value = hasLetterGrade ? "table" : "linear";
            el("mwKind").dispatchEvent(new Event("change"));
        }
        if (!hasLetterGrade && first.source_scale) {
            if (first.source_scale.min !== null && first.source_scale.min !== undefined && el("mwSMin"))
                el("mwSMin").value = first.source_scale.min;
            if (first.source_scale.max !== null && first.source_scale.max !== undefined && el("mwSMax"))
                el("mwSMax").value = first.source_scale.max;
            if ((first.source_scale.direction === "desc" || first.source_scale.direction === "asc") && el("mwDirection"))
                el("mwDirection").value = first.source_scale.direction;
        }
    }

    async function runSmart() {
        if (!state.files.length) throw new Error("Unggah transkrip terlebih dahulu.");
        showLoading();
        developerTrace.rawGeminiResponse = null;
        developerTrace.parsedJson = null;
        developerTrace.normalizedJson = null;
        developerTrace.conversionInputs = [];
        developerTrace.conversionResults = [];
        developerTrace.errors = [];
        renderDeveloperInspector();
        try {
            const students = await readDocumentWithAI();
            // Preserve the OCR label for traceability, but use a country-specific
            // canonical YAML level for lookup and deterministic conversion.
            students.forEach(student => {
                student.education_level_detected = student.education_level || null;
                student.education_level = normalizeEducationLevel(
                    student.country_code,
                    student.education_level
                );
            });
            setTrace("normalizedJson", students);
            await initPython();
            let yamlReady = true;
            for (const student of students) {
                const available = Boolean(
                    student.country_code &&
                    student.education_level &&
                    await hasYaml(student.country_code, student.education_level)
                );
                student.yaml_lookup = {
                    country: student.country_code || null,
                    level: student.education_level || null,
                    available
                };
                if (!available) {
                    yamlReady = false;
                }
            }
            setTrace("normalizedJson", students);
            if (!yamlReady) {
                populateManualFallback(students);
                warn("YAML untuk negara/jenjang yang terdeteksi tidak tersedia. Sistem otomatis beralih ke Manual Mode dan menyalin data hasil ekstraksi. Periksa data, tentukan aturan konversi, uji preview, lalu jalankan batch. Tidak ada nilai yang dikonversi oleh AI.");
                hideLoading();
                chooseMode(
                    "manual",
                    "Smart Document otomatis dialihkan ke Manual Mode karena konfigurasi YAML negara/jenjang belum tersedia.",
                    { preserveWarning: true }
                );
                showToast("Ekstraksi selesai; YAML tidak tersedia. Lanjutkan di Manual Mode.", true);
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
                    const conversionInput = {
                        country: student.country_code,
                        level: student.education_level,
                        subject: row.subject_original || "-",
                        grade_original: row.grade_original,
                        grade_original_type: typeof row.grade_original
                    };
                    developerTrace.conversionInputs.push(conversionInput);
                    renderDeveloperInspector();
                    try {
                        const result = await calculate(student.country_code, student.education_level, row.grade_original);
                        developerTrace.conversionResults.push({
                            ...conversionInput,
                            result
                        });
                        renderDeveloperInspector();
                        subjects.push({ subject: row.subject_original || "-", original: row.grade_original, result });
                    } catch (convErr) {
                        recordTraceError("Python conversion", convErr, conversionInput);
                        developerTrace.conversionResults.push({
                            ...conversionInput,
                            error: convErr.message || String(convErr)
                        });
                        renderDeveloperInspector();
                        subjects.push({
                            subject: row.subject_original || "-",
                            original: row.grade_original,
                            result: {
                                nilai_konversi: null,
                                metode: "perlu_verifikasi",
                                rumus: convErr.message || "Tidak dapat dikonversi dengan aturan standar",
                                status_metodologi: "perlu_verifikasi",
                                sumber: ""
                            }
                        });
                    }
                }
                const sourceScale = student.source_scale || {};
                const scaleLabel = sourceScale.min !== null && sourceScale.min !== undefined &&
                    sourceScale.max !== null && sourceScale.max !== undefined
                    ? `Skala ${sourceScale.min}–${sourceScale.max}`
                    : "";
                convertedStudents.push({
                    name: student.name, school: student.school, country: student.country_code,
                    grading: student.grading_system || scaleLabel || "Tidak tercantum pada dokumen sumber",
                    subjects
                });
            }
            if (typeof finishLoading === "function") {
                await finishLoading();
            } else {
                hideLoading();
            }
            showConverted(convertedStudents);
            showToast("AI selesai membaca dokumen; Python berhasil menghitung konversi.");
        } catch (error) {
            recordTraceError("Smart Document", error);
            hideLoading();
            window.resetPreviewState?.();
            throw error;
        }
    }

    initDeveloperInspector();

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
