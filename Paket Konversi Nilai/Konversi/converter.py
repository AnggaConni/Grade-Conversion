#!/usr/bin/env python3
"""Mesin Konversi Nilai Akademik Antarnegara.
Membaca konfigurasi YAML per negara dan menjalankan konversi otomatis.
Contoh: python converter.py --country CN --level SD --value 85
"""
import argparse, csv, glob, json, os, sys
try:
    import yaml
except ImportError:
    sys.exit("PyYAML belum terpasang. Jalankan: pip install pyyaml")

class Konverter:
    def __init__(self, config_dir="configs"):
        self.config_dir = config_dir
        self.negara = {}
        self._muat()

    def _muat(self):
        for path in glob.glob(os.path.join(self.config_dir, "*.yaml")):
            with open(path, encoding="utf-8") as f:
                cfg = yaml.safe_load(f)
            self.negara[cfg["country"]] = cfg

    def _level(self, code, level):
        if code not in self.negara:
            raise KeyError(f"Negara {code} tidak ditemukan.")
        levels = self.negara[code]["levels"]
        if level not in levels:
            raise KeyError(f"Jenjang {level} tidak tersedia untuk {code}.")
        spec = levels[level]
        if "extends" in spec:
            base = dict(levels[spec["extends"]])
            base.update({k: v for k, v in spec.items() if k != "extends"})
            return base
        return spec

    def konversi(self, code, level, nilai):
        spec = self._level(code, level)
        metode = spec["method"]; skala = spec["scale"]
        status = spec.get("status", "estimasi"); sumber = spec.get("source", "")

        if metode == "anchored":
            s_max, s_pass = skala["max"], skala["pass"]
            t = spec["target"]
            hasil = t["pass"] + (nilai - s_pass) / (s_max - s_pass) * (t["max"] - t["pass"])
            rumus = f"T = {t['pass']} + (A-{s_pass})/({s_max}-{s_pass})*({t['max']}-{t['pass']})"
        elif metode == "proportional":
            s_min, s_max = skala["min"], skala["max"]; t = spec["target"]
            hasil = t["min"] + (nilai - s_min) / (s_max - s_min) * (t["max"] - t["min"])
            rumus = f"T = ({nilai}-{s_min})/({s_max}-{s_min})*({t['max']}-{t['min']})+{t['min']}"
        elif metode == "bavarian":
            nmax, nmin = skala["max"], skala["pass"]
            hasil = 1 + 3 * (nmax - nilai) / (nmax - nmin)
            rumus = f"German = 1 + 3*({nmax}-{nilai})/({nmax}-{nmin})"
            return self._out(code, level, nilai, hasil, "skala Jerman 1-4", hasil <= 4.0, metode, status, sumber, rumus)
        elif metode == "german_to":
            t = spec["target"]
            hasil = t["max"] - (nilai - 1) / 3 * (t["max"] - t["pass"])
            rumus = f"T = {t['max']} - (German-1)/3*({t['max']}-{t['pass']})"
        elif metode == "band":
            bands = spec.get("bands", {}); kunci = self._cocok_band(nilai, bands)
            if kunci is None:
                return {"negara": code, "jenjang": level, "nilai_asli": nilai, "nilai_konversi": None,
                        "lulus": False, "metode": metode, "status": status, "sumber": sumber,
                        "catatan": "Nilai di luar band yang dikenal."}
            hasil = bands[kunci]; fail = set(spec.get("fail_bands", ["U", "F"]))
            return self._out(code, level, nilai, hasil, "skala 0-100", str(kunci).upper() not in fail,
                             metode, status, sumber, f"Band {kunci} -> {hasil}")
        else:
            raise ValueError(f"Metode tidak dikenal: {metode}")

        lulus = nilai >= skala["pass"] if skala.get("direction") == "asc" else nilai <= skala["pass"]
        return self._out(code, level, nilai, hasil, "skala 0-100", lulus, metode, status, sumber, rumus)

    @staticmethod
    def _out(code, level, nilai, hasil, satuan, lulus, metode, status, sumber, rumus):
        return {"negara": code, "jenjang": level, "nilai_asli": nilai,
                "nilai_konversi": round(hasil, 2), "satuan": satuan, "lulus": lulus,
                "metode": metode, "status": status, "sumber": sumber, "rumus": rumus}

    @staticmethod
    def _cocok_band(nilai, bands):
        if nilai in bands: return nilai
        try:
            if str(int(nilai)) in bands: return str(int(nilai))
        except (ValueError, TypeError):
            pass
        if isinstance(nilai, str):
            for k in bands:
                if str(k).strip().upper() == nilai.strip().upper(): return k
        return None

def _predikat(n):
    if n is None: return "-"
    if n >= 90: return "A"
    if n >= 80: return "B"
    if n >= 70: return "C"
    if n >= 60: return "D"
    return "E"

def main():
    ap = argparse.ArgumentParser(description="Konversi Nilai Akademik Antarnegara")
    ap.add_argument("--country"); ap.add_argument("--level"); ap.add_argument("--value")
    ap.add_argument("--config", default="configs"); ap.add_argument("--batch"); ap.add_argument("--out")
    args = ap.parse_args(); k = Konverter(args.config)
    if args.batch:
        rows = []
        with open(args.batch, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                v = r["nilai"]
                try: v = float(v)
                except (ValueError, TypeError): pass
                h = k.konversi(r["negara"], r["jenjang"], v)
                h["predikat"] = _predikat(h.get("nilai_konversi")); rows.append(h)
        fields = ["negara","jenjang","nilai_asli","nilai_konversi","predikat","lulus","metode","status","sumber","rumus"]
        with open(args.out or "hasil.csv","w",newline="",encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore"); w.writeheader(); w.writerows(rows)
        print(f"Selesai. {len(rows)} baris -> {args.out or 'hasil.csv'}"); return
    if not (args.country and args.level and args.value):
        ap.print_help(); return
    v = args.value
    try: v = float(v)
    except ValueError: pass
    h = k.konversi(args.country, args.level, v); h["predikat"] = _predikat(h.get("nilai_konversi"))
    print(json.dumps(h, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
