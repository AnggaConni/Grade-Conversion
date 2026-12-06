import os
import tempfile
import unittest

from converter import Konverter


# configs/ is a sibling of tests/, not a child of it.
CONFIG_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "configs")
)


class GradeConversionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = Konverter(CONFIG_DIR)

    def test_china_anchored_formula(self):
        result = self.engine.konversi("CN", "SD", 85)
        self.assertEqual(result["nilai_konversi"], 90.62)
        self.assertTrue(result["lulus"])
        self.assertEqual(result["status_metodologi"], "estimasi")

    def test_anchored_rejects_out_of_range_value(self):
        with self.assertRaises(ValueError):
            self.engine.konversi("CN", "SD", 110)

    def test_german_university_pass_anchor(self):
        result = self.engine.konversi("DE", "PT", 4)
        self.assertEqual(result["nilai_konversi"], 75.0)
        self.assertTrue(result["lulus"])

    def test_german_university_failing_grade(self):
        result = self.engine.konversi("DE", "PT", 5)
        self.assertEqual(result["nilai_konversi"], 66.67)
        self.assertFalse(result["lulus"])

    def test_korean_rank_does_not_claim_pass_status(self):
        result = self.engine.konversi("KR", "SMP", "9")
        self.assertEqual(result["nilai_konversi"], 66)
        self.assertIsNone(result["lulus"])
        self.assertEqual(result["status_kelulusan"], "tidak_ditetapkan")

    def test_empty_yaml_directory_allows_manual_mode(self):
        with tempfile.TemporaryDirectory() as empty_dir:
            engine = Konverter(empty_dir)
            result = engine.konversi_manual(
                "XX", "SMA", 85,
                {
                    "method": "proportional",
                    "scale": {"min": 0, "max": 100},
                    "target": {"min": 0, "max": 100}
                }
            )
            self.assertEqual(result["nilai_konversi"], 85)
            self.assertEqual(result["status_metodologi"], "manual_tidak_terverifikasi")

    def test_manual_table_conversion(self):
        result = self.engine.konversi_manual(
            "XX", "SMA", "A",
            {"method": "table", "table": {"A": 95, "B": 85, "C": 75}}
        )
        self.assertEqual(result["nilai_konversi"], 95)
        self.assertEqual(result["metode"], "manual_table")

    def test_manual_anchored_conversion(self):
        result = self.engine.konversi_manual(
            "XX", "SMA", 85,
            {
                "method": "anchored",
                "scale": {"min": 0, "max": 100, "pass": 60, "direction": "asc"},
                "target": {"min": 0, "max": 100, "pass": 75}
            }
        )
        self.assertEqual(result["nilai_konversi"], 90.62)
        self.assertTrue(result["lulus"])

    def test_manual_proportional_descending_scale(self):
        result = self.engine.konversi_manual(
            "XX", "SMA", 1,
            {
                "method": "proportional",
                "scale": {"min": 1, "max": 5, "direction": "desc"},
                "target": {"min": 0, "max": 100}
            }
        )
        self.assertEqual(result["nilai_konversi"], 100)

    def test_manual_conversion_rejects_out_of_range(self):
        with self.assertRaises(ValueError):
            self.engine.konversi_manual(
                "XX", "SMA", 120,
                {
                    "method": "proportional",
                    "scale": {"min": 0, "max": 100},
                    "target": {"min": 0, "max": 100}
                }
            )

    def test_unknown_band_is_rejected(self):
        with self.assertRaises(ValueError):
            self.engine.konversi("GB", "SMA", "Z")

    def test_unknown_country_is_rejected(self):
        with self.assertRaises(ValueError):
            self.engine.konversi("XX", "SMA", 80)


if __name__ == "__main__":
    unittest.main()
