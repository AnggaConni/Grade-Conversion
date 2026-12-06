import importlib.util
from pathlib import Path
import pytest
p=Path(__file__).parents[1]/"manual_engine.py"
spec=importlib.util.spec_from_file_location("manual_engine",p)
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

def test_linear_ascending():
    r=m.convert(85,{"kind":"linear","source_scale":{"min":0,"max":100},"target_scale":{"min":0,"max":100}})
    assert r["nilai_konversi"]==85

def test_linear_descending():
    r=m.convert(1,{"kind":"linear","source_scale":{"min":1,"max":6,"direction":"desc"},"target_scale":{"min":0,"max":100}})
    assert r["nilai_konversi"]==100

def test_custom_formula():
    r=m.convert(85,{"kind":"formula","source_scale":{"min":0,"max":100,"pass":60},"target_scale":{"min":0,"max":100},"formula":"75 + (A - pass) / (max - pass) * 25"})
    assert r["nilai_konversi"]==90.63

def test_formula_rejects_python_execution():
    with pytest.raises(m.ManualRuleError): m.evaluate_formula("__import__('os').system('x')",{"A":1})

def test_multipoint_interpolation():
    rule={"kind":"multipoint","points":[{"source":0,"target":40},{"source":60,"target":70},{"source":80,"target":85},{"source":100,"target":100}]}
    assert m.convert(70,rule)["nilai_konversi"]==77.5

def test_table():
    assert m.convert("A",{"kind":"table","table":{"A":95}})["nilai_konversi"]==95

def test_interval():
    rule={"kind":"interval","intervals":[{"min":0,"max":59,"target":50},{"min":60,"max":100,"target":80}]}
    assert m.convert(75,rule)["nilai_konversi"]==80

def test_reject_outside_range():
    rule={"kind":"linear","source_scale":{"min":0,"max":100},"target_scale":{"min":0,"max":100}}
    with pytest.raises(m.ManualRuleError): m.convert(101,rule)
