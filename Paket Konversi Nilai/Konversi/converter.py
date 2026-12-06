#!/usr/bin/env python3
"""Deterministic grade conversion engine.

AI/document parsers should provide structured source grades; this module alone
calculates equivalencies. Country methodologies remain configuration-driven.
"""
from __future__ import annotations

import argparse
import csv
import glob
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
import math
import os
import sys
from typing import Any

try:
    import yaml
except ImportError:
    sys.exit("PyYAML belum terpasang. Jalankan: pip install pyyaml")


class ConversionError(ValueError):
    """Raised when a grade or country methodology cannot be converted safely."""


class Konverter:
    def __init__(self, config_dir: str = "configs"):
        self.config_dir = config_dir
        self.negara: dict[str, dict[str, Any]] = {}
        self._muat()

    def _muat(self) -> None:
        paths = sorted(glob.glob(os.path.join(self.config_dir, "*.yaml")))
        # An empty configuration directory is valid: Manual Mode can still
        # calculate using a user-supplied table or formula.
        if not paths:
            return
        for path in paths:
            try:
                with open(path, encoding="utf-8") as f:
                    cfg = yaml.safe_load(f) or {}
            except yaml.YAMLError as exc:
                raise ConversionError(f"YAML tidak valid pada {path}: {exc}") from None
            if not isinstance(cfg, dict):
                raise ConversionError(f"Isi konfigurasi harus berupa objek YAML pada {path}")
            code = cfg.get("country")
            if not code or code in self.negara:
                raise ConversionError(f"Kode negara kosong atau duplikat pada {path}")
            if not isinstance(cfg.get("levels"), dict):
                raise ConversionError(f"Konfigurasi levels tidak valid pada {path}")
            self.negara[code] = cfg

    def _level(self, code: str, level: str) -> dict[str, Any]:
        if code not in self.negara:
            raise ConversionError(f"Negara {code} tidak ditemukan.")
        levels = self.negara[code]["levels"]
        if level not in levels:
            raise ConversionError(f"Jenjang {level} tidak tersedia untuk {code}.")
        return self._resolve_level(levels, level, set())

    def _resolve_level(self, levels: dict, level: str, seen: set[str]) -> dict:
        if level in seen:
            raise ConversionError(f"Siklus pewarisan konfigurasi terdeteksi pada {level}")
        if not isinstance(levels[level], dict):
            raise ConversionError(f"Konfigurasi jenjang {level} harus berupa objek.")
        spec = dict(levels[level])
        parent = spec.pop("extends", None)
        if not parent:
            return spec
        if parent not in levels:
            raise ConversionError(f"Konfigurasi induk {parent} tidak ditemukan")
        base = self._resolve_level(levels, parent, seen | {level})
        base.update(spec)
        return base

    @staticmethod
    def _number(value: Any, label: str) -> float:
        if isinstance(value, bool):
            raise ConversionError(f"{label} harus berupa angka.")
        try:
            number = float(value)
        except (TypeError, ValueError):
            raise ConversionError(f"{label} harus berupa angka.") from None
        if not math.isfinite(number):
            raise ConversionError(f"{label} harus berupa angka finite.")
        return number

    def konversi(self, code: str, level: str, nilai: Any) -> dict[str, Any]:
        spec = self._level(code, level)
        method = spec.get("method")
        scale = spec.get("scale") or {}
        status = spec.get("status", "estimasi")
        source = spec.get("source", "")
        original = nilai

        if method == "band":
            bands = spec.get("bands") or {}
            key = self._cocok_band(nilai, bands)
            if key is None:
                raise ConversionError(f"Nilai '{nilai}' tidak cocok dengan band {list(bands)}")
            result = self._number(bands[key], "Nilai hasil band")
            key_text = str(key).strip().upper()
            fail = {str(x).strip().upper() for x in spec.get("fail_bands", [])}
            pass_bands = {str(x).strip().upper() for x in spec.get("pass_bands", [])}
            passed = False if key_text in fail else True if key_text in pass_bands else None
            return self._out(code, level, original, result, method, status, source,
                             f"Band {key} -> {result}", passed, spec)

        value = self._number(nilai, "Nilai asli")
        minimum = self._number(scale.get("min"), "Skala minimum")
        maximum = self._number(scale.get("max"), "Skala maksimum")
        if maximum <= minimum:
            raise ConversionError("Skala maksimum harus lebih besar dari minimum.")
        if value < minimum or value > maximum:
            raise ConversionError(f"Nilai {value:g} di luar rentang {minimum:g}–{maximum:g}.")

        direction = scale.get("direction", "asc")
        if direction not in ("asc", "desc"):
            raise ConversionError("Arah skala harus asc atau desc.")
        passed: bool | None = None
        if "pass" in scale:
            threshold = self._number(scale["pass"], "Ambang kelulusan")
            passed = value >= threshold if direction == "asc" else value <= threshold

        if method == "anchored":
            source_pass = self._number(scale.get("pass"), "Batas lulus sumber")
            target = spec["target"]
            target_pass = self._number(target["pass"], "Batas lulus target")
            target_max = self._number(target["max"], "Nilai maksimum target")
            if not minimum <= source_pass < maximum:
                raise ConversionError("Batas lulus sumber harus berada dalam rentang sumber dan di bawah maksimum.")
            if target_max <= target_pass:
                raise ConversionError("Nilai maksimum target harus lebih tinggi dari batas lulus target.")
            if direction == "asc":
                denominator = maximum - source_pass
                if denominator <= 0:
                    raise ConversionError("Batas lulus harus lebih rendah dari maksimum.")
                result = target_pass + (value - source_pass) / denominator * (target_max - target_pass)
                formula = f"T = {target_pass:g} + (A-{source_pass:g})/({maximum:g}-{source_pass:g})*({target_max:g}-{target_pass:g})"
            else:
                denominator = source_pass - minimum
                if denominator <= 0:
                    raise ConversionError("Batas lulus harus lebih tinggi dari minimum pada skala descending.")
                result = target_pass + (source_pass - value) / denominator * (target_max - target_pass)
                formula = f"T = {target_pass:g} + ({source_pass:g}-A)/({source_pass:g}-{minimum:g})*({target_max:g}-{target_pass:g})"

        elif method == "proportional":
            target = spec["target"]
            target_min = self._number(target["min"], "Target minimum")
            target_max = self._number(target["max"], "Target maksimum")
            if target_max <= target_min:
                raise ConversionError("Target maksimum harus lebih besar dari target minimum.")
            result = target_min + (value - minimum) / (maximum - minimum) * (target_max - target_min)
            formula = f"T = {target_min:g} + (A-{minimum:g})/({maximum:g}-{minimum:g})*({target_max:g}-{target_min:g})"

        elif method == "german_to":
            target = spec["target"]
            target_max = self._number(target["max"], "Target maksimum")
            target_pass = self._number(target["pass"], "Target batas lulus")
            source_pass = self._number(scale.get("pass"), "Batas lulus sumber")
            if target_max <= target_pass:
                raise ConversionError("Target maksimum harus lebih tinggi dari target batas lulus.")
            if direction != "desc" or not minimum < source_pass <= maximum:
                raise ConversionError("german_to memerlukan skala descending dan batas lulus di atas minimum.")
            result = target_max - (value - minimum) / (source_pass - minimum) * (target_max - target_pass)
            formula = f"T = {target_max:g} - (A-{minimum:g})/({source_pass:g}-{minimum:g})*({target_max:g}-{target_pass:g})"

        elif method == "bavarian":
            source_pass = self._number(scale.get("pass"), "Batas lulus sumber")
            if direction != "asc" or not minimum <= source_pass < maximum:
                raise ConversionError("bavarian memerlukan skala ascending dengan batas lulus di dalam rentang dan di bawah maksimum.")
            result = 1 + 3 * (maximum - value) / (maximum - source_pass)
            formula = f"German = 1 + 3*({maximum:g}-A)/({maximum:g}-{source_pass:g})"
            return self._out(code, level, original, result, method, status, source,
                             formula, value >= source_pass, spec, "skala Jerman 1-4")
        else:
            raise ConversionError(f"Metode tidak dikenal: {method}")

        return self._out(code, level, original, result, method, status, source,
                         formula, passed, spec)

    def konversi_manual(self, code: str, level: str, nilai: Any,
                        spec: dict[str, Any]) -> dict[str, Any]:
        """Convert with a user-defined table or formula when YAML is unavailable.

        Supported methods: table, proportional, anchored.
        User-defined methods are always labelled as unverified/manual.
        """
        if not isinstance(spec, dict):
            raise ConversionError("Spesifikasi konversi manual tidak valid.")
        method = str(spec.get("method", "")).lower()
        source = str(spec.get("source") or "Aturan manual dari pengguna")
        raw_precision = spec.get("precision", 2)
        try:
            if isinstance(raw_precision, bool): raise ValueError
            precision = int(raw_precision)
            if not isinstance(raw_precision, int) and str(raw_precision).strip() not in (str(precision), f"{precision}.0"):
                raise ValueError
        except (TypeError, ValueError, OverflowError):
            raise ConversionError("Presisi harus berupa bilangan bulat 0–6.") from None
        if precision < 0 or precision > 6:
            raise ConversionError("Presisi harus antara 0 dan 6.")
        original = nilai

        if method == "table":
            table = spec.get("table")
            if not isinstance(table, dict) or not table:
                raise ConversionError("Tabel konversi manual belum diisi.")
            key = self._cocok_band(nilai, table)
            if key is None:
                raise ConversionError(f"Nilai '{nilai}' tidak ditemukan pada tabel manual.")
            result = self._number(table[key], "Nilai hasil tabel")
            formula = f"Tabel manual: {key} -> {result}"
            passed = None

        elif method in ("proportional", "anchored"):
            scale = spec.get("scale") or {}
            target = spec.get("target") or {}
            minimum = self._number(scale.get("min"), "Skala sumber minimum")
            maximum = self._number(scale.get("max"), "Skala sumber maksimum")
            value = self._number(nilai, "Nilai asli")
            if maximum <= minimum or value < minimum or value > maximum:
                raise ConversionError("Nilai asli harus berada dalam rentang sumber yang valid.")
            target_min = self._number(target.get("min", 0), "Target minimum")
            target_max = self._number(target.get("max", 100), "Target maksimum")
            if target_max <= target_min:
                raise ConversionError("Target maksimum harus lebih besar dari target minimum.")

            if method == "proportional":
                ratio = (value - minimum) / (maximum - minimum)
                if scale.get("direction", "asc") == "desc":
                    ratio = 1 - ratio
                result = target_min + ratio * (target_max - target_min)
                direction_note = "1-" if scale.get("direction", "asc") == "desc" else ""
                formula = f"T = {target_min:g} + {direction_note}(A-{minimum:g})/({maximum:g}-{minimum:g})*({target_max:g}-{target_min:g})"
                passed = None
            else:
                source_pass = self._number(scale.get("pass"), "Batas lulus sumber")
                target_pass = self._number(target.get("pass"), "Batas lulus target")
                direction = scale.get("direction", "asc")
                if not minimum <= source_pass < maximum:
                    raise ConversionError("Batas lulus sumber harus berada dalam rentang sumber dan di bawah maksimum.")
                if not target_min <= target_pass < target_max:
                    raise ConversionError("Batas lulus target harus berada dalam rentang target dan di bawah maksimum.")
                if direction == "asc":
                    denominator = maximum - source_pass
                    if denominator <= 0:
                        raise ConversionError("Batas lulus sumber harus di bawah maksimum.")
                    result = target_pass + (value - source_pass) / denominator * (target_max - target_pass)
                    passed = value >= source_pass
                    formula = f"T = {target_pass:g} + (A-{source_pass:g})/({maximum:g}-{source_pass:g})*({target_max:g}-{target_pass:g})"
                elif direction == "desc":
                    denominator = source_pass - minimum
                    if denominator <= 0:
                        raise ConversionError("Batas lulus sumber harus di atas minimum.")
                    result = target_pass + (source_pass - value) / denominator * (target_max - target_pass)
                    passed = value <= source_pass
                    formula = f"T = {target_pass:g} + ({source_pass:g}-A)/({source_pass:g}-{minimum:g})*({target_max:g}-{target_pass:g})"
                else:
                    raise ConversionError("Arah skala harus asc atau desc.")
        else:
            raise ConversionError("Metode manual harus table, proportional, atau anchored.")

        manual_spec = {"precision": precision, "version": "manual-user-defined"}
        return self._out(code or "MANUAL", level or "MANUAL", original, result,
                         f"manual_{method}", "manual_tidak_terverifikasi",
                         source, formula, passed, manual_spec)

    def _out(self, code, level, original, result, method, status, source,
             formula, passed, spec, unit="skala 0-100"):
        precision = int(spec.get("precision", 2))
        try:
            rounded = float(Decimal(str(result)).quantize(
                Decimal(1).scaleb(-precision), rounding=ROUND_HALF_UP
            ))
        except (InvalidOperation, ValueError):
            raise ConversionError("Hasil tidak dapat dibulatkan pada presisi yang diminta.") from None
        return {
            "negara": code,
            "jenjang": level,
            "nilai_asli": original,
            "nilai_konversi": rounded,
            "predikat": self._predikat(rounded, spec),
            "satuan": unit,
            "lulus": passed,
            "status_kelulusan": "lulus" if passed is True else "tidak_lulus" if passed is False else "tidak_ditetapkan",
            "metode": method,
            "status_metodologi": status,
            "sumber": source,
            "rumus": formula,
            "versi_metodologi": spec.get("version", "1.0"),
        }

    @staticmethod
    def _predikat(value: Any, spec: dict) -> str | None:
        """Return a label only when the YAML explicitly defines target thresholds."""
        if value is None:
            return None
        target = spec.get("target") or {}
        thresholds = target.get("predicates") or spec.get("predicates")
        if not isinstance(thresholds, dict) or not thresholds:
            return None
        parsed = []
        for label, threshold in thresholds.items():
            try:
                parsed.append((float(threshold), str(label)))
            except (TypeError, ValueError):
                raise ConversionError(f"Ambang predikat {label} harus berupa angka.") from None
        if any(not math.isfinite(v) for v, _ in parsed):
            raise ConversionError("Ambang predikat harus berupa angka finite.")
        parsed.sort(reverse=True)
        for threshold, label in parsed:
            if float(value) >= threshold:
                return label
        return parsed[-1][1] if parsed else None

    @staticmethod
    def _cocok_band(value: Any, bands: dict) -> Any:
        if value in bands:
            return value
        text = str(value).strip().upper()
        for key in bands:
            if str(key).strip().upper() == text:
                return key
        try:
            numeric = float(value)
            if numeric.is_integer():
                normalized = str(int(numeric))
                for key in bands:
                    if str(key).strip() == normalized:
                        return key
        except (TypeError, ValueError):
            pass
        return None


def main():
    parser = argparse.ArgumentParser(description="Konversi Nilai Akademik Antarnegara")
    parser.add_argument("--country")
    parser.add_argument("--level")
    parser.add_argument("--value")
    parser.add_argument("--config", default=os.path.join(os.path.dirname(__file__), "configs"))
    parser.add_argument("--batch")
    parser.add_argument("--out")
    args = parser.parse_args()
    try:
        converter = Konverter(args.config)
        if args.batch:
            rows = []
            with open(args.batch, newline="", encoding="utf-8-sig") as f:
                for line, row in enumerate(csv.DictReader(f), start=2):
                    try:
                        value = row.get("nilai", "")
                        try: value = float(value)
                        except (ValueError, TypeError): pass
                        result = converter.konversi(row.get("negara", ""), row.get("jenjang", ""), value)
                        result["baris_input"] = line
                    except Exception as exc:
                        result = {"baris_input": line, "negara": row.get("negara", ""),
                                  "jenjang": row.get("jenjang", ""), "nilai_asli": row.get("nilai", ""),
                                  "error": str(exc), "status_metodologi": "gagal"}
                    rows.append(result)
            fields = ["baris_input", "negara", "jenjang", "nilai_asli", "nilai_konversi",
                      "satuan", "predikat", "lulus", "status_kelulusan", "metode",
                      "status_metodologi", "sumber", "rumus", "versi_metodologi", "error"]
            output = args.out or "hasil.csv"
            with open(output, "w", newline="", encoding="utf-8-sig") as f:
                writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
                writer.writeheader()
                writer.writerows(rows)
            errors = sum(1 for row in rows if row.get("error"))
            print(f"Selesai: {len(rows)} baris, {errors} error -> {output}")
            return 1 if errors else 0

        if not (args.country and args.level and args.value is not None):
            parser.error("Gunakan --country, --level, dan --value; atau --batch.")
        value = args.value
        try: value = float(value)
        except ValueError: pass
        result = converter.konversi(args.country, args.level, value)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
