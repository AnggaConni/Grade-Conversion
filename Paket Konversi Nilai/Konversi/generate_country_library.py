"""Generate the landing-page country library from country YAML files."""
from __future__ import annotations
import json
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parent
CONFIG_DIR = ROOT / "configs"
OUTPUT = ROOT.parent.parent / "data" / "country-library.json"
ALLOWED = {"draft", "pending_approval", "verified", "rejected", "archived"}

def resolve_level(levels, name, stack=()):
    if name in stack:
        raise ValueError(f"YAML inheritance cycle: {' -> '.join((*stack, name))}")
    if name not in levels:
        raise ValueError(f"Unknown inherited level: {name}")
    item = levels[name] or {}
    parent = item.get("extends")
    if not parent:
        return item
    return {**resolve_level(levels, parent, (*stack, name)), **{k:v for k,v in item.items() if k != "extends"}}

def generate():
    countries = []
    errors = []
    for path in sorted(CONFIG_DIR.glob("*.yaml")):
        try:
            raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
            code = str(raw.get("country") or path.stem).upper()
            name = raw.get("name")
            metadata = raw.get("metadata") or {}
            status = metadata.get("status")
            if not name: raise ValueError("missing country name")
            if status not in ALLOWED: raise ValueError(f"metadata.status must be one of {sorted(ALLOWED)}")
            if not metadata.get("prepared_by"): raise ValueError("metadata.prepared_by is required")
            if not metadata.get("sources"): raise ValueError("metadata.sources must contain at least one source")
            if status == "verified" and not metadata.get("verified_by"):
                raise ValueError("verified status requires metadata.verified_by")
            if status != "verified" and metadata.get("verified_by"):
                raise ValueError("verified_by must be empty unless status is verified")
            levels = raw.get("levels") or {}
            resolved = {level: resolve_level(levels, level) for level in levels}
            methods = sorted({str(v.get("method")) for v in resolved.values() if v.get("method")})
            sources = metadata.get("sources") or []
            source_text = "; ".join(str(x.get("name") if isinstance(x,dict) else x) for x in sources)
            countries.append({
                "code": code, "name": name, "levels": list(resolved),
                "methods": methods, "method": ", ".join(methods),
                "status": status, "status_label": {
                    "draft":"Draft", "pending_approval":"Draft · belum disetujui",
                    "verified":"Terverifikasi", "rejected":"Ditolak", "archived":"Diarsipkan"
                }[status],
                "prepared_by": metadata.get("prepared_by"),
                "verified_by": metadata.get("verified_by"),
                "verification_date": metadata.get("verification_date"),
                "version": metadata.get("version"),
                "methodology_name": metadata.get("methodology_name"),
                "source": source_text,
                "description": metadata.get("notes") or f"{len(resolved)} jenjang/konfigurasi tersedia."
            })
        except Exception as exc:
            errors.append(f"{path.name}: {exc}")
    if errors:
        raise SystemExit("Country library validation failed:\n- " + "\n- ".join(errors))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    data = {"count":len(countries),"countries":countries,
            "status_legend":{"draft":"Masih disusun","pending_approval":"Menunggu persetujuan","verified":"Telah diverifikasi","rejected":"Tidak disetujui","archived":"Tidak lagi digunakan"}}
    OUTPUT.write_text(json.dumps(data,ensure_ascii=False,indent=2,default=str)+"\n",encoding="utf-8")
    print(f"Generated {OUTPUT} with {len(countries)} countries.")

if __name__ == "__main__":
    generate()
