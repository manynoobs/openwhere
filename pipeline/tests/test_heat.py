"""Checks for heat.py's two inputs: histories.py's data/histories.jsonl and the published unit files.

    cd pipeline && python -m unittest discover tests

export.py writes web/public/data/units/<id>.json from histories.jsonl and extend.py updates those
files, so after extend.py the unit files are the only up-to-date input. Building the tiles from
either must give the same images, readout grid and meta.json. Runs on small hand-made units in a
temporary folder. Needs duckdb (heat.py takes the district list from export.py); skipped without it.

On the real data this was also checked once by hand (not repeatable here, since the old files are
not kept): the unit files of commit 6f78dde4 (1 Nov 2026) rebuilt all 54 tile images pixel for
pixel, grid.json and meta.json byte for byte as committed there.
"""
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    import heat  # noqa: E402
except ImportError as e:  # duckdb missing
    heat = None
    MISSING = str(e)


def make_units(n=300, seed=7):
    rnd = random.Random(seed)
    units = []
    for i in range(1, n + 1):
        hs = []
        for _ in range(rnd.randint(1, 3)):
            y0, m0 = rnd.randint(2016, 2024), rnd.randint(1, 12)
            span = rnd.randint(1, 100)
            y1, m1 = y0 + (m0 - 1 + span) // 12, (m0 - 1 + span) % 12 + 1
            listed = (y1, m1) >= (2026, 11)
            if listed:
                y1, m1 = 2026, 11
            hs.append({"first_seen": f"{y0}-{m0:02d}-01", "last_seen": f"{y1}-{m1:02d}-01",
                       "listed_before_2016": rnd.random() < 0.2, "listed_in_latest_snapshot": listed})
        units.append({"id": i, "dist": rnd.choice(["61", "62", "63", "99"]),
                      "lat": None if rnd.random() < 0.05 else 22.30 + rnd.random() * 0.02,
                      "lon": 114.16 + rnd.random() * 0.02, "street_level": rnd.random() < 0.85,
                      "sign_histories": hs})
    return units


@unittest.skipIf(heat is None, "heat.py needs the pipeline requirements" if heat is None else "")
class Inputs(unittest.TestCase):
    def test_units_and_histories_give_the_same_tiles(self):
        units = make_units()
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            (t / "units").mkdir()
            with open(t / "histories.jsonl", "w") as f:
                for u in units:
                    f.write(json.dumps(u) + "\n")
                    json.dump(u, open(t / "units" / f"{u['id']}.json", "w"))
            for d in ("a", "b"):
                (t / d).mkdir()
                json.dump({"latest_file": "2026-11-30"}, open(t / d / "meta.json", "w"))
            heat.build(heat.histories_records(t / "histories.jsonl"), t / "a")
            heat.build(heat.unit_records(t / "units"), t / "b")
            a, b = sorted((t / "a" / "heat").iterdir()), sorted((t / "b" / "heat").iterdir())
            self.assertGreater(len(a), 1)  # at least one image and grid.json
            self.assertEqual([p.name for p in a], [p.name for p in b])
            for p, q in zip(a, b):
                self.assertEqual(p.read_bytes(), q.read_bytes(), p.name)
            self.assertEqual((t / "a" / "meta.json").read_bytes(), (t / "b" / "meta.json").read_bytes())

    def test_unit_files_are_read_in_id_order(self):
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            for i in (10, 2, 1):
                json.dump({"id": i}, open(t / f"{i}.json", "w"))
            self.assertEqual([r["id"] for r in heat.unit_records(t)], [1, 2, 10])


if __name__ == "__main__":
    unittest.main()
