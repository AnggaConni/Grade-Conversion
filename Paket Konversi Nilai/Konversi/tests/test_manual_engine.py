import importlib.util
import unittest
from pathlib import Path

p = Path(__file__).parents[1] / "manual_engine.py"
spec = importlib.util.spec_from_file_location("manual_engine", p)
manual = importlib.util.module_from_spec(spec)
spec.loader.exec_module(manual)

class ManualEngineTests(unittest.TestCase):
    def test_linear_ascending(self):
        r = manual.convert(85, {"kind":"linear","source_scale":{"min":0,"max":100},"target_scale":{"min":0,"max":100}})
        self.assertEqual(r["nilai_konversi"], 85)

    def test_linear_descending(self):
        r = manual.convert(1, {"kind":"linear","source_scale":{"min":1,"max":6,"direction":"desc"},"target_scale":{"min":0,"max":100}})
        self.assertEqual(r["nilai_konversi"], 100)

    def test_custom_formula(self):
        r = manual.convert(85, {"kind":"formula","source_scale":{"min":0,"max":100,"pass":60},"target_scale":{"min":0,"max":100},"formula":"75 + (A - pass) / (max - pass) * 25"})
        self.assertEqual(r["nilai_konversi"], 90.63)

    def test_formula_rejects_python_execution(self):
        with self.assertRaises(manual.ManualRuleError):
            manual.evaluate_formula("__import__('os').system('x')", {"A":1})

    def test_anchored_interpolation(self):
        rule={"kind":"anchored","anchors":[{"source":0,"target":40},{"source":60,"target":70},{"source":100,"target":100}]}
        self.assertEqual(manual.convert(30,rule)["nilai_konversi"],55)

    def test_multipoint_interpolation(self):
        rule={"kind":"multipoint","points":[{"source":0,"target":40},{"source":60,"target":70},{"source":80,"target":85},{"source":100,"target":100}]}
        self.assertEqual(manual.convert(70,rule)["nilai_konversi"],77.5)

    def test_table_supports_letter_grades(self):
        self.assertEqual(manual.convert("A",{"kind":"table","table":{"A":95}})["nilai_konversi"],95)

    def test_interval_mapping(self):
        rule={"kind":"interval","intervals":[{"min":0,"max":59,"target":50},{"min":60,"max":100,"target":80}]}
        self.assertEqual(manual.convert(75,rule)["nilai_konversi"],80)

    def test_reject_outside_range(self):
        rule={"kind":"linear","source_scale":{"min":0,"max":100},"target_scale":{"min":0,"max":100}}
        with self.assertRaises(manual.ManualRuleError):
            manual.convert(101,rule)

if __name__ == "__main__":
    unittest.main()
