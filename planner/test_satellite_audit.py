import unittest

import numpy as np
from satellite_audit import compare, detect
from shapely import STRtree
from shapely.geometry import LineString


class ImageTriage(unittest.TestCase):
    def test_partial_or_empty_coverage(self):
        tile = np.zeros((3, 512, 512), dtype=np.uint8)
        tile[:, :260] = 80
        self.assertEqual(detect(tile)["status"], "piksel tidak memadai")

    def test_uniform_background_and_short_patch(self):
        tile = np.full((3, 512, 512), 90, dtype=np.uint8)
        tile[:, 250:268, 246:266] = 140
        self.assertEqual(detect(tile)["status"], "tanpa sinyal kuat")

    def test_linear_signal_and_displaced_controls(self):
        tile = np.full((3, 512, 512), 70, dtype=np.uint8)
        tile[:, 254:259, 178:351] = np.array([156, 127, 95])[:, None, None]
        result = detect(tile)
        self.assertEqual(result["status"], "kandidat visual")
        clip = {"crs": "EPSG:4326", "affine": [1 / 109500, 0, 120, 0, -1 / 111195, -9]}
        x, y = 120 * 109500, -9 * 111195 - 256
        tree = STRtree([LineString([(x + 170, y), (x + 360, y)])])
        compare(result, clip, tree)
        self.assertEqual(result["rbi"], 21)
        self.assertEqual(result["controls"], [0, 0])


if __name__ == "__main__":
    unittest.main()
