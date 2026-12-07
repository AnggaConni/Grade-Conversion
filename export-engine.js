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
    // 1. SMART A4 PAGINATION FOR HIGH-PRECISION PDF RENDERING
    // =========================================================
    function applyCleanSheetStyle(sheet, fixedHeight = false) {
        sheet.classList.remove("fade-up", "page-break");
        sheet.style.cssText = [
            `width:${A4_WIDTH_PX}px`,
            fixedHeight ? `height:${A4_HEIGHT_PX}px` : "height:auto",
            fixedHeight ? `min-height:${A4_HEIGHT_PX}px` : "min-height:0",
            `padding:${PAGE_PAD_V_PX}px ${PAGE_PAD_H_PX}px`,
            "box-sizing:border-box",
            "margin:0",
            "background:#ffffff",
            "color:#000000",
            "box-shadow:none",
            "border:none",
            "border-radius:0",
            "position:relative",
            "display:flex",
            "flex-direction:column",
            "animation:none",
            "transform:none",
            "overflow:hidden"
        ].join(";");
    }

    function createSheetShell(fontFamily) {
        const div = document.createElement("div");
        div.className = "a4-export-sheet";
        applyCleanSheetStyle(div, false);
        div.style.fontFamily = fontFamily || "'Times New Roman', Times, serif";
        return div;
    }

    function paginateSinglePageNode(sourcePage, stage) {
        const computedFont = window.getComputedStyle(sourcePage).fontFamily || "'Times New Roman', Times, serif";
        const probe = sourcePage.cloneNode(true);
        applyCleanSheetStyle(probe, false);
        probe.style.fontFamily = computedFont;
        stage.appendChild(probe);

        // Fits on a single A4 sheet without splitting
        if (probe.scrollHeight <= A4_HEIGHT_PX + 2) {
            applyCleanSheetStyle(probe, true);
            probe.style.fontFamily = computedFont;
            stage.removeChild(probe);
            return [probe];
        }

        // Check if there is a primary data table with <thead> and <tbody> to paginate cleanly by row
        const children = Array.from(probe.children);
        const tableIdx = children.findIndex(
            child => child.tagName === "TABLE" && child.querySelector("thead") && child.querySelector("tbody")
        );

        if (tableIdx === -1) {
            // Fallback for custom blocks without a structured table: keep natural height for band slicing
            stage.removeChild(probe);
            return [probe];
        }

        const footerCandidate = children[children.length - 1];
        const hasFooter = footerCandidate && (
            footerCandidate.hasAttribute("data-doc-footer") ||
            (footerCandidate.getAttribute("style") || "").includes("margin-top: auto") ||
            (footerCandidate.getAttribute("style") || "").includes("margin-top:auto")
        );

        const beforeNodes = children.slice(0, tableIdx);
        const dataTable = children[tableIdx];
        const afterEndIdx = hasFooter ? children.length - 1 : children.length;
        const afterNodes = children.slice(tableIdx + 1, afterEndIdx);
        const footerTemplate = hasFooter ? footerCandidate.cloneNode(true) : null;

        const theadTemplate = dataTable.querySelector("thead").cloneNode(true);
        const allRows = Array.from(dataTable.querySelectorAll("tbody > tr"));
        const tableStyle = dataTable.getAttribute("style") || "width:100%;border-collapse:collapse;font-size:11pt;margin-bottom:16px;";
        const tableBorder = dataTable.getAttribute("border") || "1";

        stage.removeChild(probe);

        const sheets = [];

        function makeTableClone() {
            const tbl = document.createElement("table");
            tbl.setAttribute("style", tableStyle);
            tbl.setAttribute("border", tableBorder);
            tbl.appendChild(theadTemplate.cloneNode(true));
            const tb = document.createElement("tbody");
            tbl.appendChild(tb);
            return { tbl, tb };
        }

        function startSheet(isContinuation) {
            const sheet = createSheetShell(computedFont);
            if (isContinuation) {
                const contHeader = document.createElement("div");
                contHeader.setAttribute(
                    "style",
                    "border-bottom:1.5px solid #334155;padding-bottom:6px;margin-bottom:14px;font-size:9.5pt;color:#334155;display:flex;justify-content:space-between;"
                );
                contHeader.innerHTML = "<span><b>Lanjutan Laporan Konversi Nilai Akademik</b></span><span>Tabel Lanjutan</span>";
                sheet.appendChild(contHeader);
            } else {
                beforeNodes.forEach(n => sheet.appendChild(n.cloneNode(true)));
            }
            const { tbl, tb } = makeTableClone();
            sheet.appendChild(tbl);
            if (footerTemplate) {
                sheet.appendChild(footerTemplate.cloneNode(true));
            }
            stage.appendChild(sheet);
            return { sheet, tbl, tb };
        }

        let current = startSheet(false);

        for (const row of allRows) {
            const rowClone = row.cloneNode(true);
            current.tb.appendChild(rowClone);

            if (current.sheet.scrollHeight > A4_HEIGHT_PX && current.tb.children.length > 1) {
                current.tb.removeChild(rowClone);
                applyCleanSheetStyle(current.sheet, true);
                current.sheet.style.fontFamily = computedFont;
                stage.removeChild(current.sheet);
                sheets.push(current.sheet);

                current = startSheet(true);
                current.tb.appendChild(rowClone);
            }
        }

        // Append post-table sections (evaluation narrative + signature block)
        if (afterNodes.length > 0) {
            const footerInCurrent = hasFooter ? current.sheet.lastElementChild : null;
            const insertedClones = afterNodes.map(n => {
                const c = n.cloneNode(true);
                if (footerInCurrent) {
                    current.sheet.insertBefore(c, footerInCurrent);
                } else {
                    current.sheet.appendChild(c);
                }
                return c;
            });

            if (current.sheet.scrollHeight > A4_HEIGHT_PX) {
                // Move post-table blocks to a clean continuation sheet so signatures never get cut
                insertedClones.forEach(c => current.sheet.removeChild(c));
                applyCleanSheetStyle(current.sheet, true);
                current.sheet.style.fontFamily = computedFont;
                stage.removeChild(current.sheet);
                sheets.push(current.sheet);

                const finalSheet = createSheetShell(computedFont);
                const contHeader = document.createElement("div");
                contHeader.setAttribute(
                    "style",
                    "border-bottom:1.5px solid #334155;padding-bottom:6px;margin-bottom:18px;font-size:9.5pt;color:#334155;"
                );
                contHeader.innerHTML = "<b>Lanjutan Laporan Konversi Nilai Akademik — Evaluasi &amp; Pengesahan</b>";
                finalSheet.appendChild(contHeader);
                afterNodes.forEach(n => finalSheet.appendChild(n.cloneNode(true)));
                if (footerTemplate) finalSheet.appendChild(footerTemplate.cloneNode(true));
                applyCleanSheetStyle(finalSheet, true);
                finalSheet.style.fontFamily = computedFont;
                sheets.push(finalSheet);
                current = null;
            }
        }

        if (current) {
            applyCleanSheetStyle(current.sheet, true);
            current.sheet.style.fontFamily = computedFont;
            stage.removeChild(current.sheet);
            sheets.push(current.sheet);
        }

        return sheets;
    }

    function stampPageNumbers(sheets) {
        const total = sheets.length;
        sheets.forEach((sheet, idx) => {
            const badge = document.createElement("div");
            badge.setAttribute(
                "style",
                `position:absolute;bottom:22px;right:${PAGE_PAD_H_PX}px;font-size:8pt;color:#64748b;font-family:Arial,sans-serif;`
            );
            badge.textContent = `Halaman ${idx + 1} dari ${total}`;
            sheet.appendChild(badge);
        });
    }

    // =========================================================
    // 2. EXPORT TO PDF (Per-Sheet High-DPI Rendering)
    // =========================================================
    window.exportPDF = async function exportPDF() {
        const wrapper = document.getElementById("exportableWrapper");
        const pages = wrapper?.querySelectorAll(".a4-page");

        if (!wrapper || !pages?.length) {
            notify("Tidak ada dokumen yang dapat diekspor.", true);
            return;
        }

        if (typeof window.html2pdf !== "function") {
            notify("Library PDF belum termuat. Periksa koneksi internet Anda.", true);
            return;
        }

        setExportButtonsBusy(true, "pdf", "Menyiapkan PDF...");
        notify("Menyiapkan dokumen PDF resolusi tinggi...");

        const measureStage = document.createElement("div");
        measureStage.setAttribute(
            "style",
            `position:fixed;left:0;top:0;width:${A4_WIDTH_PX}px;background:#ffffff;opacity:0.01;pointer-events:none;z-index:-9999;overflow:visible;`
        );
        document.body.appendChild(measureStage);

        try {
            if (document.fonts && document.fonts.ready) {
                await document.fonts.ready;
            }

            // Build paginated exact-A4 sheets
            const allSheets = [];
            for (const page of Array.from(pages)) {
                const sheets = paginateSinglePageNode(page, measureStage);
                allSheets.push(...sheets);
            }
            stampPageNumbers(allSheets);

            const baseOptions = {
                margin: 0,
                image: { type: "jpeg", quality: 0.98 },
                html2canvas: {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: "#ffffff",
                    logging: false,
                    scrollX: 0,
                    scrollY: 0,
                    windowWidth: A4_WIDTH_PX
                },
                jsPDF: {
                    unit: "mm",
                    format: "a4",
                    orientation: "portrait",
                    compress: true
                }
            };

            // Initialize clean jsPDF instance
            const seed = document.createElement("div");
            seed.style.cssText = "width:8px;height:8px;background:#ffffff;";
            const pdf = await window.html2pdf().set(baseOptions).from(seed).toPdf().get("pdf");
            while (pdf.internal.getNumberOfPages() > 1) {
                pdf.deletePage(pdf.internal.getNumberOfPages());
            }

            if (typeof pdf.setProperties === "function") {
                pdf.setProperties({
                    title: "Laporan Konversi Nilai Akademik",
                    subject: "Grade Conversion Report",
                    creator: "Grade Conversion 2.0"
                });
            }

            let pdfPageCount = 0;

            for (let i = 0; i < allSheets.length; i++) {
                if (allSheets.length > 1) {
                    setExportButtonsBusy(true, "pdf", `PDF (${i + 1}/${allSheets.length})...`);
                }
                const sheet = allSheets[i];
                const canvas = await window.html2pdf()
                    .set(baseOptions)
                    .from(sheet)
                    .toContainer()
                    .toCanvas()
                    .get("canvas");

                // Normal 1-sheet exact A4 capture
                if (canvas.height <= canvas.width * 1.45) {
                    if (pdfPageCount > 0) pdf.addPage("a4", "portrait");
                    const imgData = canvas.toDataURL("image/jpeg", 0.98);
                    pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
                    pdfPageCount++;
                } else {
                    // Safety fallback if an unstructured page is taller than 1 A4 sheet: slice into A4 bands
                    const sliceHeightPx = Math.floor((canvas.width * 267) / 210); // 267mm printable band (15mm top/bottom margin)
                    let offsetY = 0;
                    while (offsetY < canvas.height) {
                        const bandH = Math.min(sliceHeightPx, canvas.height - offsetY);
                        const bandCanvas = document.createElement("canvas");
                        bandCanvas.width = canvas.width;
                        bandCanvas.height = bandH;
                        const ctx = bandCanvas.getContext("2d");
                        ctx.fillStyle = "#ffffff";
                        ctx.fillRect(0, 0, bandCanvas.width, bandCanvas.height);
                        ctx.drawImage(canvas, 0, offsetY, canvas.width, bandH, 0, 0, canvas.width, bandH);
                        const bandMmH = (bandH * 210) / canvas.width;
                        if (pdfPageCount > 0) pdf.addPage("a4", "portrait");
                        pdf.addImage(bandCanvas.toDataURL("image/jpeg", 0.98), "JPEG", 0, 15, 210, bandMmH);
                        bandCanvas.width = 1;
                        bandCanvas.height = 1;
                        pdfPageCount++;
                        offsetY += bandH;
                    }
                }

                // Release canvas backing memory immediately
                canvas.width = 1;
                canvas.height = 1;
            }

            const filename = buildExportFilename("pdf");
            pdf.save(filename);
            notify(`PDF berhasil diunduh (${pdfPageCount} halaman)!`);
        } catch (error) {
            console.error("PDF export error:", error);
            notify("Ekspor PDF gagal: " + (error?.message || "Silakan coba kembali."), true);
        } finally {
            if (measureStage.parentNode) {
                measureStage.parentNode.removeChild(measureStage);
            }
            setExportButtonsBusy(false);
        }
    };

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
