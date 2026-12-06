"""Safe, extensible manual grade-conversion rule engine.

This module is intentionally separate from converter.py. UI changes do not require
changes to this calculation engine. User formulas are parsed with a strict AST
allow-list; eval/exec and arbitrary Python are never used.
"""
from __future__ import annotations
import ast
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import math
import re
from typing import Any

class ManualRuleError(ValueError):
    pass

_ALLOWED_BIN = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.Mod)
_ALLOWED_UNARY = (ast.UAdd, ast.USub)
_ALLOWED_FUNCS = {
    "abs": abs, "min": min, "max": max, "round": round,
    "sqrt": math.sqrt, "log": math.log10, "ln": math.log,
    "exp": math.exp, "floor": math.floor, "ceil": math.ceil,
}
_ALLOWED_CONST = {"pi": math.pi, "e": math.e}

def _number(v: Any, label: str) -> float:
    if isinstance(v, bool):
        raise ManualRuleError(f"{label} harus berupa angka.")
    try: n = float(v)
    except (TypeError, ValueError): raise ManualRuleError(f"{label} harus berupa angka.") from None
    if not math.isfinite(n): raise ManualRuleError(f"{label} harus finite.")
    return n

def _expr(node: ast.AST, vars: dict[str, float]) -> float:
    if isinstance(node, ast.Expression): return _expr(node.body, vars)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)): return float(node.value)
    if isinstance(node, ast.Name):
        if node.id in vars: return vars[node.id]
        if node.id in _ALLOWED_CONST: return _ALLOWED_CONST[node.id]
        raise ManualRuleError(f"Variabel tidak dikenal: {node.id}")
    if isinstance(node, ast.BinOp) and isinstance(node.op, _ALLOWED_BIN):
        a, b = _expr(node.left, vars), _expr(node.right, vars)
        if isinstance(node.op, ast.Add): out = a+b
        elif isinstance(node.op, ast.Sub): out = a-b
        elif isinstance(node.op, ast.Mult): out = a*b
        elif isinstance(node.op, ast.Div):
            if b == 0: raise ManualRuleError("Pembagian dengan nol.")
            out = a/b
        elif isinstance(node.op, ast.Pow):
            if abs(b) > 12: raise ManualRuleError("Pangkat terlalu besar (maksimum absolut 12).")
            try: out = a**b
            except (OverflowError, ValueError, ZeroDivisionError):
                raise ManualRuleError("Operasi pangkat menghasilkan nilai yang tidak valid atau terlalu besar.") from None
            if isinstance(out, complex):
                raise ManualRuleError("Hasil pangkat tidak boleh berupa bilangan kompleks.")
        else:
            if b == 0: raise ManualRuleError("Modulo dengan nol.")
            out = a%b
        if not math.isfinite(out): raise ManualRuleError("Rumus menghasilkan nilai tidak finite.")
        return out
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, _ALLOWED_UNARY):
        v = _expr(node.operand, vars)
        return v if isinstance(node.op, ast.UAdd) else -v
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _ALLOWED_FUNCS and not node.keywords:
        args = [_expr(a, vars) for a in node.args]
        try: out = _ALLOWED_FUNCS[node.func.id](*args)
        except Exception as e: raise ManualRuleError(f"Fungsi {node.func.id}: {e}") from None
        if not math.isfinite(float(out)): raise ManualRuleError("Fungsi menghasilkan nilai tidak finite.")
        return float(out)
    raise ManualRuleError("Ekspresi tidak diizinkan. Gunakan angka, A, min, max, pass, target_min, target_max, operator + - * / ** %, dan fungsi matematika yang tersedia.")

def evaluate_formula(formula: str, variables: dict[str, float]) -> float:
    if not isinstance(formula, str) or len(formula) > 300:
        raise ManualRuleError("Rumus kosong atau terlalu panjang (maksimum 300 karakter).")
    try:
        # "pass" is a supported user-facing variable name, but a Python keyword.
        safe_formula = re.sub(r"\bpass\b", "pass_mark", formula.replace("^", "**"))
        tree = ast.parse(safe_formula, mode="eval")
    except SyntaxError:
        raise ManualRuleError("Sintaks rumus tidak valid.") from None
    if sum(1 for _ in ast.walk(tree)) > 80:
        raise ManualRuleError("Rumus terlalu kompleks.")
    return _expr(tree, variables)

def _interpolate(x: float, points: list[tuple[float,float]], extrapolate: bool=False) -> float:
    pts = sorted(points)
    if len(pts) < 2: raise ManualRuleError("Minimal dua titik acuan diperlukan.")
    if len({p[0] for p in pts}) != len(pts): raise ManualRuleError("Nilai sumber pada titik acuan tidak boleh duplikat.")
    if not extrapolate and (x < pts[0][0] or x > pts[-1][0]):
        raise ManualRuleError("Nilai berada di luar rentang titik acuan.")
    for (x1,y1),(x2,y2) in zip(pts,pts[1:]):
        if x1 <= x <= x2:
            return y1 + (x-x1)/(x2-x1)*(y2-y1)
    (x1,y1),(x2,y2) = (pts[0],pts[1]) if x < pts[0][0] else (pts[-2],pts[-1])
    return y1 + (x-x1)/(x2-x1)*(y2-y1)

def convert(value: Any, rule: dict) -> dict:
    if not isinstance(rule, dict): raise ManualRuleError("Aturan konversi tidak valid.")
    kind = str(rule.get("kind", "linear"))
    a = None if kind == "table" else _number(value, "Nilai asal")
    source = str(rule.get("source") or "Aturan manual pengguna")
    raw_precision = rule.get("precision", 2)
    try:
        if isinstance(raw_precision, bool): raise ValueError
        precision = int(raw_precision)
        if str(raw_precision).strip() not in (str(precision), f"{precision}.0") and not isinstance(raw_precision, int):
            raise ValueError
    except (TypeError, ValueError, OverflowError):
        raise ManualRuleError("Presisi harus berupa bilangan bulat 0–8.") from None
    if not 0 <= precision <= 8: raise ManualRuleError("Presisi harus 0–8 desimal.")
    variables = {"A":a, "x":a}
    if kind == "table":
        table = rule.get("table") or {}
        if not isinstance(table, dict) or not table:
            raise ManualRuleError("Tabel konversi belum diisi atau formatnya tidak valid.")
        key = str(value).strip()
        if key not in table:
            try:
                numeric_value = float(value)
                if math.isfinite(numeric_value) and numeric_value.is_integer():
                    key = str(int(numeric_value))
            except (TypeError, ValueError, OverflowError):
                pass
        if key not in table: raise ManualRuleError(f"Nilai '{value}' tidak ditemukan di tabel.")
        result = _number(table[key], "Nilai target")
        formula = f"Tabel: {key} → {result}"
    elif kind == "linear":
        s = rule.get("source_scale") or {}; t = rule.get("target_scale") or {}
        smin = _number(s.get("min"), "Nilai asal minimum"); smax = _number(s.get("max"), "Nilai asal maksimum")
        tmin = _number(t.get("min",0), "Nilai hasil minimum"); tmax = _number(t.get("max",100), "Nilai hasil maksimum")
        if smax <= smin or tmax <= tmin: raise ManualRuleError("Batas maksimum harus lebih besar dari minimum.")
        if not rule.get("allow_outside",False) and not smin <= a <= smax:
            raise ManualRuleError(f"Nilai harus berada di antara {smin:g} dan {smax:g}.")
        ratio = (a-smin)/(smax-smin)
        if s.get("direction","asc") == "desc": ratio = 1-ratio
        result = tmin + ratio*(tmax-tmin)
        formula = "Pemetaan linear dari rentang nilai asal ke rentang nilai hasil"
    elif kind == "anchored":
        anchors = rule.get("anchors") or []
        if len(anchors) != 2: raise ManualRuleError("Anchored harus menggunakan tepat dua titik patokan.")
        pts = [(_number(p.get("source"),"Nilai asal pada titik"),_number(p.get("target"),"Nilai hasil pada titik")) for p in anchors]
        result = _interpolate(a,pts,rule.get("allow_outside",False))
        formula = "Satu garis lurus yang menghubungkan dua titik patokan"
    elif kind == "multipoint":
        points = rule.get("points") or []
        if len(points) < 3: raise ManualRuleError("Multi-point memerlukan minimal tiga titik patokan. Untuk dua titik, pilih Anchored.")
        pts = [(_number(p.get("source"),"Nilai asal pada titik"),_number(p.get("target"),"Nilai hasil pada titik")) for p in points]
        result = _interpolate(a,pts,rule.get("allow_outside",False))
        formula = "Interpolasi linear di antara tiga atau lebih titik patokan"
    elif kind == "piecewise":
        segments = rule.get("segments") or []
        if not segments: raise ManualRuleError("Tambahkan minimal satu aturan segmen.")
        parsed = []
        for segment in segments:
            lo = _number(segment.get("source_min"),"Nilai asal minimum segmen")
            hi = _number(segment.get("source_max"),"Nilai asal maksimum segmen")
            if hi <= lo: raise ManualRuleError("Batas maksimum setiap segmen harus lebih besar dari minimum.")
            method = str(segment.get("method","linear")).lower()
            if method == "linear":
                ylo = _number(segment.get("target_min"),"Nilai hasil minimum segmen")
                yhi = _number(segment.get("target_max"),"Nilai hasil maksimum segmen")
                payload = (lo,hi,method,ylo,yhi)
            elif method == "constant":
                target_value = _number(segment.get("target_value"),"Nilai hasil tetap segmen")
                payload = (lo,hi,method,target_value,target_value)
            else:
                raise ManualRuleError("Metode segmen hanya boleh 'linear' atau 'constant'.")
            parsed.append(payload)
        parsed.sort(key=lambda item:item[0])
        for previous,current in zip(parsed,parsed[1:]):
            if current[0] <= previous[1]:
                raise ManualRuleError("Rentang segmen bertumpang tindih. Pisahkan batasnya agar satu nilai hanya masuk satu segmen.")
        matches = [segment for segment in parsed if segment[0] <= a <= segment[1]]
        if not matches: raise ManualRuleError("Nilai tidak masuk ke segmen mana pun. Periksa batas nilai asal setiap segmen.")
        lo,hi,method,ylo,yhi = matches[0]
        result = ylo if method == "constant" else ylo + (a-lo)/(hi-lo)*(yhi-ylo)
        formula = f"Segmen {lo:g}–{hi:g}: " + ("nilai hasil tetap" if method == "constant" else "pemetaan linear")
    elif kind == "formula":
        s = rule.get("source_scale") or {}; t = rule.get("target_scale") or {}
        smin = _number(s.get("min"), "Nilai asal minimum"); smax = _number(s.get("max"), "Nilai asal maksimum")
        tmin = _number(t.get("min",0), "Nilai hasil minimum"); tmax = _number(t.get("max",100), "Nilai hasil maksimum")
        if smax <= smin: raise ManualRuleError("Nilai asal maksimum harus lebih besar dari minimum.")
        if not rule.get("allow_outside",False) and not smin <= a <= smax:
            raise ManualRuleError(f"Nilai harus berada di antara {smin:g} dan {smax:g}.")
        variables.update({"min":smin,"max":smax,"target_min":tmin,"target_max":tmax,
                          "pass_mark":_number(s.get("pass",smin),"Batas lulus")})
        result = evaluate_formula(rule.get("formula",""),variables)
        formula = "Rumus khusus: " + rule["formula"]
    elif kind == "interval":
        matched = None
        for band in rule.get("intervals",[]):
            lo = _number(band.get("min"),"Batas bawah"); hi = _number(band.get("max"),"Batas atas")
            if lo <= a <= hi:
                if matched is not None: raise ManualRuleError("Interval bertumpang tindih.")
                matched = band
        if matched is None: raise ManualRuleError("Nilai tidak masuk interval mana pun.")
        result = _number(matched.get("target"),"Nilai target")
        formula = f"Interval {matched['min']}–{matched['max']}"
    elif kind == "weighted":
        components = rule.get("components",[])
        if not components: raise ManualRuleError("Komponen berbobot belum diisi.")
        total = 0.0; weight_sum = 0.0
        for c in components:
            w = _number(c.get("weight"),"Bobot")
            v = _number(c.get("value"),"Nilai komponen")
            if w < 0: raise ManualRuleError("Bobot tidak boleh negatif.")
            total += v*w; weight_sum += w
        if weight_sum <= 0: raise ManualRuleError("Total bobot harus lebih dari nol.")
        result = total/weight_sum
        formula = "Rata-rata tertimbang"
    else:
        raise ManualRuleError(f"Jenis aturan belum didukung: {kind}")
    if isinstance(result, bool) or not isinstance(result, (int, float)) or not math.isfinite(result):
        raise ManualRuleError("Hasil harus berupa angka riil yang finite.")
    try:
        rounded = float(Decimal(str(result)).quantize(
            Decimal(1).scaleb(-precision), rounding=ROUND_HALF_UP
        ))
    except (InvalidOperation, ValueError, OverflowError):
        raise ManualRuleError("Hasil tidak dapat dibulatkan pada presisi yang diminta.") from None
    return {"nilai_asli":value,"nilai_konversi":rounded,"metode":"manual_"+kind,
            "rumus":formula,"status_metodologi":"manual_tidak_terverifikasi","sumber":source,
            "precision":precision,"rule_kind":kind}

def preview(rule: dict, samples: list) -> list:
    results=[]
    for value in samples:
        try: results.append(convert(value,rule))
        except Exception as e: results.append({"nilai_asli":value,"error":str(e)})
    return results
