"""Checks for similar.py ("Streets like this"), on small hand-made streets and shopfronts only."""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import footfall as F  # noqa: E402
import similar as S  # noqa: E402


def street_samples(st, x0, y0, length, dx=1.0, dy=0.0, levels=(1.0, 1.0, 1.0), sides=(-8.0, 8.0)):
    """both pavements of a straight street, a sample every 10 m"""
    out = []
    nx, ny = -dy, dx
    for off in sides:
        for k in range(int(length // S.STEP_M)):
            t = (k + 0.5) * S.STEP_M
            out.append((st, x0 + dx * t + nx * off, y0 + dy * t + ny * off, S.STEP_M) + tuple(levels))
    return out


def shop(x, y, mix="r", street=-1, d="62", chain=False, brand=None, rent=None):
    return {"x": x, "y": y, "street": street, "mix": mix, "chain": chain, "brand": brand, "rent": rent, "d": d}


def shops_along(st, x0, y0, n, length, mix="r", **kw):
    return [shop(x0 + length * (k + 0.5) / n, y0 + 12, mix=mix, street=st, **kw) for k in range(n)]


def test_split_street_lengths_and_gaps():
    s = street_samples(0, 0, 0, 1000)
    xy = np.array([p[1:3] for p in s])
    w = np.array([p[3] for p in s])
    parts = S.split_street(xy, w)
    spans = sorted(float(np.ptp(xy[ix, 0])) for ix in parts)
    assert len(parts) == 4 and all(150 <= sp <= 300 for sp in spans)
    # a 200 m gap cuts a street in two even though each piece is short
    s = street_samples(0, 0, 0, 120) + street_samples(0, 320, 0, 120)
    xy = np.array([p[1:3] for p in s])
    parts = S.split_street(xy, np.ones(len(xy)))
    assert len(parts) == 2


def test_centre_line_runs_down_the_middle():
    s = street_samples(0, 0, 0, 250, dx=math.cos(0.5), dy=math.sin(0.5))
    xy = np.array([p[1:3] for p in s])
    line, span = S.centre_line(xy, np.ones(len(xy)))
    assert 2 <= len(line) <= S.LINE_PTS and 230 <= span <= 250
    # every point is within a metre of the axis through the street's middle
    d = np.abs(line[:, 0] * math.sin(0.5) - line[:, 1] * math.cos(0.5))
    assert d.max() < 1.0


def city():
    """four streets far apart: A and C are alike (busy, cha chaan tengs), B and D quiet with pharmacies"""
    samples, items = [], []
    spec = [(0, 0, (2.0, 2.4, 2.2), "cu:cct", 8), (1, 2000, (0.5, 0.4, 0.6), "ph", 6),
            (2, 4000, (2.1, 2.5, 2.3), "cu:cct", 8), (3, 6000, (0.55, 0.45, 0.6), "ph", 6),
            (4, 8000, (1.0, 1.0, 1.0), "r", 3)]  # too few shopfronts to keep
    for st, x0, lv, mix, n in spec:
        samples += street_samples(st, x0, 0, 200, levels=lv)
        items += shops_along(st, x0, 0, n, 200, mix=mix)
    names = [{"en": f"STREET {k}", "tc": f"街{k}"} for k in range(5)]
    return samples, names, items


def test_build_keeps_alike_streets_together():
    samples, names, items = city()
    doc, report = S.build(samples, names, items, [], lambda x, y: 0.7, [])
    assert report["stretches"] == 4 and len(doc["s"]) == 4
    assert doc["keys"] == S.KEYS and len(doc["s"][0][7]) == len(S.KEYS)
    assert doc["names"][0] == ["Street 0", "街0"]  # all-capital names are title-cased
    by_name = {doc["names"][r[0]][0]: i for i, r in enumerate(doc["s"])}
    a, b, c = by_name["Street 0"], by_name["Street 1"], by_name["Street 2"]
    first = doc["near"][a][0]
    assert first[0] == c
    alike = [doc["keys"][k] for k in first[1]]
    assert "cu:cct" in alike or any(k in alike for k in ("fl", "fe", "fw", "dens"))
    assert doc["near"][b][0][0] == by_name["Street 3"]
    # values as published: footfall x100, mix as counts
    row = doc["s"][a][7]
    assert row[S.KEYS.index("fe")] == 240 and row[S.KEYS.index("cu:cct")] == 8 and row[S.KEYS.index("r")] == 8
    assert row[S.KEYS.index("rent")] is None and row[S.KEYS.index("life")] == 70


def test_near_leaves_out_stretches_within_400_m_and_repeats_of_a_street():
    samples, items = [], []
    for st, x0 in ((0, 0), (1, 300), (2, 3000), (3, 6000)):
        samples += street_samples(st, x0, 0 if st != 1 else 200, 200)
        items += shops_along(st, x0, 0 if st != 1 else 200, 6, 200)
    # street 2 is long: two stretches of one street, both far from street 0
    samples += street_samples(2, 3300, 0, 300)
    items += shops_along(2, 3300, 0, 6, 300)
    names = [{"en": f"S{k}", "tc": ""} for k in range(4)]
    doc, _ = S.build(samples, names, items, [], lambda x, y: None, [])
    idx = {i: doc["names"][r[0]][0] for i, r in enumerate(doc["s"])}
    first = next(i for i, n in idx.items() if n == "S0")
    near = [idx[j] for j, _, _ in doc["near"][first]]
    assert "S1" not in near  # within 400 m
    assert near.count("S2") == 1  # one stretch per street


def test_explain_needs_a_real_presence_for_mix_words():
    k = S.KEYS.index("cu:cct")
    za = np.zeros(len(S.KEYS))
    zb = np.full(len(S.KEYS), 0.5)  # every other feature a little apart
    za[k], zb[k] = 1.0, 1.1
    va = {key: 0 for key in S.KEYS}
    vb = dict(va)
    va["cu:cct"], vb["cu:cct"] = 1, 1  # alike in share, but one each is not "many"
    alike, differ = S.explain(za, zb, va, vb)
    assert k not in alike and len(alike) <= 3 and differ == []
    va["cu:cct"], vb["cu:cct"] = 3, 4
    alike, _ = S.explain(za, zb, va, vb)
    assert k in alike
    # at most one footfall word
    groups = [S.GROUP[S.KEYS[j]] for j in alike]
    assert groups.count("foot") <= 1


def test_tile_samples_reads_named_ground_lines():
    lon, lat = 114.17, 22.31
    coords = [[lon, lat], [lon, lat + 0.0009]]  # about 100 m north
    base = {"conf": 1, "level": 1.5, "lunch": 1.2, "eve": 1.8, "weekend": 1.5, "lid": 0, "opp_lid": F.NO_LINE}
    lines = [dict(base, coords=coords, flags=0, sidx=7),
             dict(base, coords=[[lon + 0.001, lat], [lon + 0.001, lat + 0.0009]], flags=2, sidx=7, lid=256),
             dict(base, coords=[[lon + 0.002, lat], [lon + 0.002, lat + 0.0009]], flags=0, lid=512)]
    tiles = F.tile_lines(lines, 13)
    out = []
    for (tx, ty), tl in tiles.items():
        out += S.tile_samples(F.encode_tile(13, tx, ty, tl))
    assert out and all(s[0] == 7 for s in out)  # off the ground and unnamed lines are left out
    assert 95 <= sum(s[3] for s in out) <= 105
    assert all(abs(s[4] - 1.2) < 1e-9 and abs(s[5] - 1.8) < 1e-9 for s in out)


def test_build_is_deterministic():
    samples, names, items = city()
    one = json.dumps(S.build(samples, names, items, [], lambda x, y: 0.5, [])[0])
    two = json.dumps(S.build(list(reversed(samples)), names, items, [], lambda x, y: 0.5, [])[0])
    assert one == two
