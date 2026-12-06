# Grade-Conversion

International Academic Grade Equivalency & Transcript Evaluation — prototype.

## Two operating modes

1. **Smart Document:** Gemini Vision reads transcript images/PDF pages and extracts source data only. It must not calculate equivalencies. The extracted grades are sent to the Python engine.
2. **Manual Mode:** users enter subjects and original grades themselves. It requires no AI key. Python uses a country/level YAML configuration when available; otherwise users can define a proportional formula, pass-anchor formula, or grade lookup table.

If Smart Document detects a country/education level without a matching YAML configuration, the application automatically switches to Manual Mode, carries over extracted grades, and displays a warning. The user must review the extraction and define/confirm a conversion rule before calculation.

## Architecture

- `index.html`: browser interface and transcript upload.
- `modes.js`: mode selection, extraction orchestration, and Python runtime integration.
- Pyodide runs the same Python conversion engine in the browser; YAML files are loaded from `Paket Konversi Nilai/Konversi/configs`.
- `Paket Konversi Nilai/Konversi/converter.py`: deterministic calculation authority.
- `configs/`: country/education-level methodology.
- `tests/`: automated Python unit tests.

AI is used only in Smart Document Mode for visual document understanding. Manual Mode works without Gemini. In both modes, Python performs all conversion calculations.

## Run and test the Python engine locally

```bash
cd "Paket Konversi Nilai/Konversi"
python -m pip install -r requirements.txt
python converter.py --country CN --level SD --value 85
python -m unittest discover -s tests -v
```

## Privacy and API-key note

Smart Document sends uploaded document images to Google Gemini for extraction. Do not upload documents unless authorized to process them. The Gemini key is entered in the browser and is not persisted by the application, but a client-side key can still be inspected by the browser user. A public production deployment should move Gemini calls behind a protected backend/proxy with authentication, rate limits, and appropriate data-retention controls. Manual Mode does not send documents to Gemini.

## Methodology disclaimer

Country mappings are working references, not blanket official equivalency decisions. A mathematical mapping is not proof of academic equivalence. Verify primary sources, institution-specific rules, education levels, and the applicable academic year before administrative use. User-defined manual rules are always labelled `manual_tidak_terverifikasi`. Human review is required.
