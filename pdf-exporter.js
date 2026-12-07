/* Dedicated PDF export engine. Isolated from Word and clipboard exporters. */
(() => {
    "use strict";
    const A4_WIDTH_PX = 794;
    const A4_HEIGHT_PX = 1122;
    const PAGE_PAD_V_PX = 68;
    const PAGE_PAD_H_PX = 72;

    function notify(message, isError = false) {
        if (typeof window.showToast === "function") window.showToast(message, isError);
    }

    function setExportButtonsBusy(isBusy, activeKind = null, labelText = null) {
        document.querySelectorAll('[data-export-btn]').forEach(btn => {
            btn.disabled = isBusy;
            const labelEl = btn.querySelector("[data-btn-label]");
            if (!labelEl) return;
            if (isBusy && btn.getAttribute("data-export-btn") === activeKind && labelText) {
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
                const cleaned = rawName.replace(/[^a-zA-Z0-9\\s_-]/g, "").trim().replace(/\\s+/g, "_").slice(0, 32);
                if (cleaned && cleaned !== "-") slug = cleaned;
            } else if (pages.length > 1) slug = `Batch_${pages.length}_Halaman`;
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
    // 2. EXPORT TO PDF (Native browser print pipeline)
    // =========================================================
    window.exportPDF = async function exportPDF() {
        const wrapper = document.getElementById("exportableWrapper");
        const pages = wrapper?.querySelectorAll(".a4-page");
        if (!wrapper || !pages?.length) {
            notify("Tidak ada dokumen yang dapat diekspor.", true);
            return;
        }

        // Open synchronously from the button click so popup blockers do not suppress it.
        const printWindow = window.open("", "_blank");
        if (!printWindow) {
            notify("Popup diblokir browser. Izinkan popup untuk aplikasi ini, lalu coba ekspor PDF lagi.", true);
            return;
        }

        setExportButtonsBusy(true, "pdf", "Menyiapkan PDF...");
        notify("Menyiapkan halaman PDF...");
        const measureStage = document.createElement("div");
        measureStage.setAttribute("style",
            `position:fixed;left:0;top:0;width:${A4_WIDTH_PX}px;background:#ffffff;opacity:0.01;pointer-events:none;z-index:-9999;overflow:visible;`
        );
        document.body.appendChild(measureStage);

        try {
            if (document.fonts?.ready) await document.fonts.ready;
            await Promise.all(Array.from(wrapper.querySelectorAll("img")).map(img => {
                if (img.complete && img.naturalWidth > 0) return Promise.resolve();
                if (typeof img.decode === "function") return img.decode().catch(() => {});
                return new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
            }));

            const allSheets = [];
            for (const page of Array.from(pages)) {
                allSheets.push(...paginateSinglePageNode(page, measureStage));
            }
            stampPageNumbers(allSheets);

            const baseHref = window.location.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
            const pageHtml = allSheets.map(sheet => sheet.outerHTML).join("");
            const printStyles = `
                @page { size: A4 portrait; margin: 0; }
                html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
                body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .a4-export-sheet {
                    width: 210mm !important; height: 297mm !important;
                    min-height: 297mm !important; max-height: 297mm !important;
                    margin: 0 !important; padding: 18mm 19mm !important;
                    box-sizing: border-box !important; overflow: hidden !important;
                    box-shadow: none !important; border: 0 !important;
                    border-radius: 0 !important; break-after: page;
                    page-break-after: always;
                }
                .a4-export-sheet:last-child { break-after: auto; page-break-after: auto; }
                table { border-collapse: collapse; }
                img { max-width: 100%; }
                * { animation: none !important; transform: none !important; }
            `;
            printWindow.document.open();
            printWindow.document.write(
                "<!doctype html><html lang='id'><head><meta charset='utf-8'>" +
                "<base href=\"" + baseHref + "\">" +
                "<title>" + buildExportFilename("pdf") + "</title>" +
                "<style>" + printStyles + "</style></head><body>" +
                pageHtml + "</body></html>"
            );
            printWindow.document.close();

            await new Promise(resolve => {
                const waitForAssets = async () => {
                    try {
                        if (printWindow.document.fonts?.ready) await printWindow.document.fonts.ready;
                        await Promise.all(Array.from(printWindow.document.images).map(img => {
                            if (img.complete) return Promise.resolve();
                            return new Promise(done => { img.onload = done; img.onerror = done; });
                        }));
                    } catch (_) {}
                    resolve();
                };
                if (printWindow.document.readyState === "complete") waitForAssets();
                else printWindow.addEventListener("load", waitForAssets, { once: true });
            });

            printWindow.focus();
            printWindow.print();
            notify("Halaman PDF siap. Pada dialog cetak, pilih Save as PDF / Simpan sebagai PDF.");
        } catch (error) {
            console.error("PDF export error:", error);
            printWindow.close();
            notify("Ekspor PDF gagal: " + (error?.message || "Silakan coba kembali."), true);
        } finally {
            if (measureStage.parentNode) measureStage.parentNode.removeChild(measureStage);
            setExportButtonsBusy(false);
        }
    };


})();
