# Grade-Conversion

International Academic Grade Equivalency & Transcript Evaluation — prototype.

This repository contains:
- A browser-based document intake and report interface (`index.html`).
- A deterministic, YAML-driven Python conversion engine in
  [Paket Konversi Nilai/Konversi](Paket%20Konversi%20Nilai/Konversi/README.md).
- Country/education-level methodology configurations and unit tests.

## Development direction

The Python engine is the calculation authority. AI-assisted document processing
should only extract and normalize transcript data; it must not invent or calculate
equivalency scores. Web-to-engine integration is still pending, so results from
the current browser AI workflow must not be assumed to use the YAML formulas.

## Run the Python engine

```bash
cd "Paket Konversi Nilai/Konversi"
python -m pip install -r requirements.txt
python converter.py --country CN --level SD --value 85
python -m unittest discover -s tests -v
```

## Important

The included country mappings are a working reference, not blanket official
equivalency decisions. A mathematical mapping is not proof of academic
equivalence. Verify primary sources, institution-specific rules, education
levels, and the applicable year before using results in an administrative
decision. Human review is required.
