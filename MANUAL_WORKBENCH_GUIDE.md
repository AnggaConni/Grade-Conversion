# Manual Conversion Workbench

Manual Mode is a guided, extensible conversion workbench. The interface is in `manual-workbench.js`; the calculation engine is isolated in `Paket Konversi Nilai/Konversi/manual_engine.py`. The existing country engine in `converter.py` remains separate.

## Rule types

- `linear`: map a numeric source range to a target range; supports ascending and descending scales.
- `anchored`: piecewise-linear interpolation between user-supplied anchor pairs.
- `multipoint` and `piecewise`: interpolation through two or more points, segment by segment.
- `table`: exact categorical or numeric lookup (e.g. A → 95).
- `interval`: inclusive numeric intervals mapped to target values; overlapping matches are rejected.
- `formula`: custom mathematical expression using the safe parser.
- `weighted`: weighted average of explicitly supplied components.

## Custom formula

Available variables: `A` or `x` (input), `min`, `max`, `pass`, `target_min`, `target_max`, constants `pi`, `e`.

Operators: `+`, `-`, `*`, `/`, `**` (or `^`), `%`.

Functions: `abs`, `min`, `max`, `round`, `sqrt`, `log` (base 10), `ln`, `exp`, `floor`, `ceil`.

Arbitrary Python, imports, attribute access, loops, and code execution are not supported.

Example:
```
75 + (A - pass) / (max - pass) * 25
```

## Workflow

1. Choose a rule type and fill in its parameters.
2. Add source/reference information and output precision.
3. Preview sample values, including boundary values.
4. Check the formula and any validation errors.
5. Enter subject/value rows and run batch conversion.
6. Save the rule in this browser or export/import it as JSON.

## Verification status

Rules authored in Manual Mode are labelled `manual_tidak_terverifikasi`. A source note is metadata, not proof of official recognition. Verify the source and methodology independently before relying on results.

## Separation of concerns

- Change the workbench layout and tutorial in `manual-workbench.js` without editing Python.
- Change conversion mathematics in `manual_engine.py` without rebuilding the UI.
- `modes.js` is the bridge that loads the Python modules into Pyodide and exposes a small API to the workbench.
- `index.html` only loads the scripts and provides the app shell.
