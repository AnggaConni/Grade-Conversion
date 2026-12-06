import importlib.util
import unittest
from pathlib import Path

p = Path(__file__).parents[1] / "manual_engine.py"
spec = importlib.util.spec_from_file_location("manual_engine", p)
manual = importlib.util.module_from_spec(spec)
spec.loader.exec_module(manual)

class ManualEngineTests(unittest.TestCase):
    def test_manual_engine_uses_half_up_rounding(self):
        rule = {"kind":"linear","source_scale":{"min":0,"max":1},"target_scale":{"min":0,"max":2.345},"precision":2}
        self.assertEqual(manual.convert(1, rule)["nilai_konversi"], 2.35)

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

    def test_anchored_interpolation_uses_exactly_two_points(self):
        rule={"kind":"anchored","anchors":[{"source":0,"target":40},{"source":100,"target":100}]}
        self.assertEqual(manual.convert(50,rule)["nilai_konversi"],70)

    def test_anchored_rejects_more_than_two_points(self):
        rule={"kind":"anchored","anchors":[{"source":0,"target":40},{"source":50,"target":70},{"source":100,"target":100}]}
        with self.assertRaises(manual.ManualRuleError):
            manual.convert(50,rule)

    def test_multipoint_interpolation_requires_three_points(self):
        rule={"kind":"multipoint","points":[{"source":0,"target":40},{"source":60,"target":70},{"source":80,"target":85},{"source":100,"target":100}]}
        self.assertEqual(manual.convert(70,rule)["nilai_konversi"],77.5)

    def test_multipoint_rejects_only_two_points(self):
        rule={"kind":"multipoint","points":[{"source":0,"target":40},{"source":100,"target":100}]}
        with self.assertRaises(manual.ManualRuleError):
            manual.convert(50,rule)

    def test_piecewise_linear_and_constant_segments(self):
        rule={"kind":"piecewise","segments":[
            {"source_min":0,"source_max":59,"target_min":0,"target_max":59,"method":"linear"},
            {"source_min":60,"source_max":79,"target_min":60,"target_max":79,"method":"linear"},
            {"source_min":80,"source_max":100,"target_value":100,"method":"constant"}
        ]}
        self.assertEqual(manual.convert(70,rule)["nilai_konversi"],70)
        self.assertEqual(manual.convert(90,rule)["nilai_konversi"],100)

    def test_piecewise_rejects_overlapping_segments(self):
        rule={"kind":"piecewise","segments":[
            {"source_min":0,"source_max":60,"target_min":0,"target_max":60,"method":"linear"},
            {"source_min":60,"source_max":100,"target_min":60,"target_max":100,"method":"linear"}
        ]}
        with self.assertRaises(manual.ManualRuleError):
            manual.convert(60,rule)

    def test_table_unknown_text_returns_rule_error(self):
        with self.assertRaises(manual.ManualRuleError):
            manual.convert("Z", {"kind":"table","table":{"A":95,"B":85}})

    def test_table_numeric_input_matches_integer_key(self):
        self.assertEqual(manual.convert(85.0, {"kind":"table","table":{"85":90}})["nilai_konversi"],90)

    def test_formula_rejects_complex_power(self):
        with self.assertRaises(manual.ManualRuleError):
            manual.evaluate_formula("(-1) ** 0.5", {"A":1})

    def test_formula_rejects_overflowing_power(self):
        with self.assertRaises(manual.ManualRuleError):
            manual.evaluate_formula("1e308 ** 12", {"A":1})

    def test_precision_must_be_integer(self):
        with self.assertRaises(manual.ManualRuleError):
            manual.convert(50, {"kind":"linear","source_scale":{"min":0,"max":100},"target_scale":{"min":0,"max":100},"precision":2.5})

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
