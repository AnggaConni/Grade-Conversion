/* Grade Conversion 2.0 — Document Export Engine (PDF, Word .doc, Clipboard)
   Externalized from convert.html so dev servers (VS Code Live Server, BrowserSync, etc.)
   never inject reload scripts into HTML tag strings inside inline <script> blocks. */
(() => {
    "use strict";

    const A4_WIDTH_PX = 794;   // 210mm at 96 DPI
    const A4_HEIGHT_PX = 1122; // 297mm at 96 DPI
    const PAGE_PAD_V_PX = 68;  // ~18mm top/bottom padding
    const PAGE_PAD_H_PX = 72;  // ~19mm left/right padding

    function notify(message, isError = false) {
        if (typeof window.showToast === "function") {
            window.showToast(message, isError);
        }
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, ch => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[ch]);
    }

    function setExportButtonsBusy(isBusy, activeKind = null, labelText = null) {
        const buttons = document.querySelectorAll('[data-export-btn]');
        buttons.forEach(btn => {
            btn.disabled = isBusy;
            const kind = btn.getAttribute("data-export-btn");
            const labelEl = btn.querySelector("[data-btn-label]");
            if (!labelEl) return;
            if (isBusy && kind === activeKind && labelText) {
                if (!btn.dataset.originalLabel) btn.dataset.originalLabel = labelEl.textContent;
                labelEl.textContent = labelText;
            } else if (!isBusy && btn.dataset.originalLabel) {
                labelEl.textContent = btn.dataset.originalLabel;
                delete btn.dataset.originalLabel;
            }
        });
    }

    function buildExportFilename(ext) {
        const datePart = new Date().toISOString().slice(0, 10);
        const wrapper = document.getElementById("exportableWrapper");
        let slug = "Laporan";
        if (wrapper) {
            const pages = wrapper.querySelectorAll(".a4-page");
            const nameCell = wrapper.querySelector("[data-student-name]");
            const rawName = nameCell ? nameCell.textContent.trim() : "";
            if (pages.length === 1 || (rawName && rawName !== "-" && rawName !== "Tidak dicantumkan")) {
                const cleaned = rawName
                    .replace(/[^a-zA-Z0-9\s_-]/g, "")
                    .trim()
                    .replace(/\s+/g, "_")
                    .slice(0, 32);
                if (cleaned && cleaned !== "-") {
                    slug = cleaned;
                }
            } else if (pages.length > 1) {
                slug = `Batch_${pages.length}_Halaman`;
            }
        }
        return `Laporan_Konversi_Nilai_${slug}_${datePart}.${ext}`;
    }

    // =========================================================
    // 3. EXPORT TO WORD (.DOC) — Print-Layout MSO A4 Engine
    // =========================================================
    function convertPageForWord(sourcePage) {
        const clone = sourcePage.cloneNode(true);

        // 1. Convert flex report header [data-word-header] into a Word-compatible 3-column table
        clone.querySelectorAll("[data-word-header]").forEach(headerEl => {
            const parts = Array.from(headerEl.children);
            const badgeText = escapeHTML(parts[0]?.textContent?.trim() || "GC");
            const centerHtml = parts[1]?.innerHTML || headerEl.innerHTML;
            const tbl = document.createElement("table");
            tbl.setAttribute("width", "100%");
            tbl.setAttribute("cellpadding", "0");
            tbl.setAttribute("cellspacing", "0");
            tbl.setAttribute(
                "style",
                "width:100%;border-collapse:collapse;border:none;border-bottom:2.5pt solid #000000;margin-bottom:16pt;"
            );
            tbl.innerHTML = `<tr>
                <td width="14%" valign="middle" align="center" style="border:none;padding:0 0 10pt 0;">
                    <table cellpadding="0" cellspacing="0" style="border:2pt solid #1e293b;border-collapse:collapse;width:48pt;height:48pt;">
                        <tr><td align="center" valign="middle" style="border:none;font-size:18pt;font-weight:bold;font-family:'Times New Roman',serif;color:#0f172a;">${badgeText}</td></tr>
                    </table>
                </td>
                <td width="72%" valign="middle" align="center" style="border:none;padding:0 8pt 10pt 8pt;text-align:center;">
                    ${centerHtml}
                </td>
                <td width="14%" style="border:none;padding:0 0 10pt 0;">&nbsp;</td>
            </tr>`;
            headerEl.replaceWith(tbl);
        });

        // 2. Convert right-aligned flex signature [data-word-signature] into a 2-column Word table
        clone.querySelectorAll("[data-word-signature]").forEach(sigWrap => {
            const inner = sigWrap.firstElementChild ? sigWrap.firstElementChild.innerHTML : sigWrap.innerHTML;
            const tbl = document.createElement("table");
            tbl.setAttribute("width", "100%");
            tbl.setAttribute("cellpadding", "0");
            tbl.setAttribute("cellspacing", "0");
            tbl.setAttribute("style", "width:100%;border-collapse:collapse;border:none;margin-top:14pt;margin-bottom:16pt;");
            tbl.innerHTML = `<tr>
                <td width="52%" style="border:none;">&nbsp;</td>
                <td width="48%" align="center" valign="top" style="border:none;text-align:center;font-size:11pt;">
                    ${inner}
                </td>
            </tr>`;
            sigWrap.replaceWith(tbl);
        });

        // 3. Normalize data tables for crisp Word rendering & repeating headers
        clone.querySelectorAll("table").forEach(tbl => {
            const hasThead = Boolean(tbl.querySelector("thead"));
            if (hasThead) {
                tbl.style.width = "100%";
                tbl.style.borderCollapse = "collapse";
                tbl.querySelectorAll("th, td").forEach(cell => {
                    if (!cell.style.border) {
                        cell.style.border = "1pt solid #000000";
                    }
                    cell.style.msoBorderAlt = "solid windowtext .5pt";
                });
            }
        });

        // 4. Normalize footer spacing for Word flow (Word ignores margin-top: auto)
        clone.querySelectorAll("[data-doc-footer]").forEach(footer => {
            footer.style.marginTop = "20pt";
            footer.style.paddingTop = "8pt";
            footer.style.borderTop = "1pt solid #cbd5e1";
        });

        const pageFont = sourcePage.style.fontFamily || "'Times New Roman', Times, serif";
        return `<div style="font-family:${escapeHTML(pageFont)};color:#000000;width:100%;">${clone.innerHTML}</div>`;
    }

    window.exportWord = function exportWord() {
        const wrapper = document.getElementById("exportableWrapper");
        const pages = wrapper?.querySelectorAll(".a4-page");

        if (!wrapper || !pages?.length) {
            notify("Tidak ada dokumen yang dapat diekspor.", true);
            return;
        }

        setExportButtonsBusy(true, "word", "Menyiapkan Word...");

        try {
            const pageBreakMso = '<br clear="all" style="mso-special-character:line-break;page-break-before:always" />';
            const sectionsHtml = Array.from(pages)
                .map(page => convertPageForWord(page))
                .join(pageBreakMso);

            // Build HTML/MSO tags via concatenation so no dev-server injector can ever match raw closing tags
            const openHtml = "<ht" + "ml xmlns:o='urn:schemas-microsoft-com:office:office' " +
                "xmlns:w='urn:schemas-microsoft-com:office:word' " +
                "xmlns='http://www.w3.org/TR/REC-html40'>";
            const openHead = "<he" + "ad><meta charset='utf-8'><title>Laporan Konversi Nilai Akademik<" + "/title>";
            const msoXml = [
                "<!--[if gte mso 9]><xml>",
                "<w:WordDocument>",
                "<w:View>Print</w:View>",
                "<w:Zoom>100</w:Zoom>",
                "<w:DoNotOptimizeForBrowser/>",
                "</w:WordDocument>",
                "</xml><![endif]-->"
            ].join("");
            const wordStyles = [
                "<st" + "yle>",
                "@page WordSection1 { size: 21cm 29.7cm; margin: 2cm 2cm 2cm 2cm; mso-page-orientation: portrait; }",
                "div.WordSection1 { page: WordSection1; }",
                "body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; margin: 0; padding: 0; }",
                "table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }",
                "thead { display: table-header-group; }",
                "tr { page-break-inside: avoid; }",
                "p { margin: 0 0 4pt 0; line-height: 1.4; }",
                "<" + "/style>"
            ].join("\n");
            const closeHeadOpenBody = "<" + "/head><bo" + "dy><div class='WordSection1'>";
            const closeBodyHtml = "<" + "/div><" + "/body><" + "/html>";

            const sourceHTML = openHtml + openHead + msoXml + wordStyles + closeHeadOpenBody + sectionsHtml + closeBodyHtml;

            const blob = new Blob(["\ufeff", sourceHTML], {
                type: "application/msword;charset=utf-8"
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = buildExportFilename("doc");
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(url), 1500);

            notify("Dokumen Word (.doc) berhasil diunduh!");
        } catch (error) {
            console.error("Word export error:", error);
            notify("Gagal mengekspor dokumen Word.", true);
        } finally {
            setExportButtonsBusy(false);
        }
    };

    // =========================================================
    // 4. COPY FORMATTED REPORT TO CLIPBOARD
    // =========================================================
    window.copyDocument = async function copyDocument() {
        const docElement = document.getElementById("exportableWrapper");
        if (!docElement || !docElement.children.length) {
            notify("Tidak ada dokumen untuk disalin.", true);
            return;
        }

        try {
            if (navigator.clipboard && window.ClipboardItem) {
                const htmlBlob = new Blob([docElement.innerHTML], { type: "text/html" });
                const textBlob = new Blob([docElement.innerText], { type: "text/plain" });
                await navigator.clipboard.write([
                    new ClipboardItem({
                        "text/html": htmlBlob,
                        "text/plain": textBlob
                    })
                ]);
                notify("Laporan berhasil disalin! Silakan Paste (Ctrl+V) di Word, Google Docs, atau Email.");
                return;
            }
        } catch (_) {
            // Fallback to selection copy below
        }

        const range = document.createRange();
        range.selectNode(docElement);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        try {
            document.execCommand("copy");
            selection.removeAllRanges();
            notify("Laporan berhasil disalin! Silakan Paste (Ctrl+V) di Word atau Email.");
        } catch (_) {
            notify("Gagal menyalin dokumen.", true);
        }
    };
})();
