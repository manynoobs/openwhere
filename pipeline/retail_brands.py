"""Current retail brands from published places only; no collectors or network needed.

    python3 pipeline/retail_brands.py

The source of each branch is the canonical feature's representative `src`.
Districts are conservative proximity inferences, not administrative boundaries.
See docs/chains-spec.md for the contract and inference limits.
"""
import collections
import json
import math
from pathlib import Path
import re
import unicodedata

DATA = Path(__file__).resolve().parents[1] / "web/public/data"
CATEGORIES = ("convenience", "supermarket", "household", "pharmacy")
CHINESE = {
    "7-Eleven": "七．十一便利店", "Circle K": "OK便利店", "Wellcome": "惠康",
    "Mannings": "萬寧", "PARKnSHOP": "百佳", "Watsons": "屈臣氏",
    "Best Mart 360": "優品360", "759 Store": "759阿信屋", "Kai Bo": "佳寶",
    "DS Groceries": "大生生活超市", "YATA": "一田", "AEON": "永旺",
    "Sa Sa": "莎莎", "Colourmix": "卡萊美", "Lung Fung": "龍豐",
    "Beijing Tong Ren Tang": "北京同仁堂", "Matsumoto Kiyoshi": "松本清",
    "Wai Yuen Tong": "位元堂", "Eu Yan Sang": "余仁生", "Choi Fung Hong": "彩豐行",
    "Bonjour": "卓悅", "Okashi Land": "零食物語", "Yue Hwa": "裕華國貨",
    "Citistore": "千色店", "Vanguard": "華潤萬家", "DCH Food Mart": "大昌食品",
    "Japan Home Centre": "日本城",
}


def slug(name):
    return re.sub(r"[^\w]+", "-", unicodedata.normalize("NFKC", name).casefold()).strip("-")


def metres(a, b):
    lon, lat = a
    x, y = b
    return math.hypot((lon - x) * math.cos(math.radians((lat + y) / 2)), lat - y) * 111320


class Districts:
    """All restaurant units within 100 m must agree, with enough local evidence."""
    def __init__(self, units, allowed):
        self.grid = collections.defaultdict(list)
        for f in units["features"]:
            d = f["properties"].get("d")
            if d in allowed:
                xy = f["geometry"]["coordinates"]
                self.grid[self.cell(xy)].append((xy, d))

    @staticmethod
    def cell(xy):
        return math.floor(xy[0] * 1000), math.floor(xy[1] * 1000)

    def match(self, xy):
        x, y = self.cell(xy)
        near = [(metres(xy, point), d)
                for i in range(x - 2, x + 3) for j in range(y - 2, y + 3)
                for point, d in self.grid.get((i, j), ()) if metres(xy, point) <= 100]
        if not near or len({d for _, d in near}) != 1:
            return None
        return near[0][1] if len(near) >= 2 or min(n for n, _ in near) <= 15 else None


def build(layers, index, units, facilities, areas):
    districts = Districts(units, {d["code"] for d in areas["districts"]})
    station_ids = {s["en"]: s["id"] for s in areas["stations"]}
    exits = sorted((f["geometry"]["coordinates"], f["properties"]["st"])
                   for f in facilities["features"]
                   if f["properties"].get("k") == "mtr" and f["properties"].get("st"))
    source_info = {s["key"]: s for c in index["categories"] if c["key"] in CATEGORIES
                   for s in c["sources"]}
    groups = collections.defaultdict(list)
    for category in CATEGORIES:
        for f in layers[category]["features"]:
            p = f["properties"]
            if p.get("b"):
                groups[p["b"]].append(f)
    brands = []
    used = set()
    for name, fs in sorted(groups.items()):
        sources = sorted({f["properties"]["src"] for f in fs})
        used.update(sources)
        branches = []
        for f in fs:
            p = f["properties"]
            xy = f["geometry"]["coordinates"]
            nearest = min(((metres(xy, point), name) for point, name in exits), default=None)
            station = station_ids.get(nearest[1]) if nearest and nearest[0] <= 800 else None
            branches.append({"en": p.get("en", ""), "tc": p.get("tc", ""),
                             "a": p.get("a", ""), "lon": xy[0], "lat": xy[1],
                             "d": districts.match(xy), "st": station})
        branches.sort(key=lambda b: (b["en"], b["tc"], b["a"], b["lon"], b["lat"]))
        # Only the explicit brand field supplies a name; branch addresses never do.
        en = name if re.search(r"[A-Za-z]", name) else ""
        tc = CHINESE.get(name, name if re.search(r"[\u3400-\u9fff]", name) else "")
        brands.append({"k": "retail:" + slug(name), "en": en, "tc": tc,
                       "now": len(branches), "sources": sources, "branches": branches})
    brands.sort(key=lambda b: (-b["now"], b["k"]))
    return {"sources": [source_info[key] for key in sorted(used)], "brands": brands}


def generate(data=DATA):
    data = Path(data)
    def read(path):
        return json.loads((data / path).read_text(encoding="utf-8"))
    result = build({c: read(f"places/{c}.geojson") for c in CATEGORIES},
                   read("places/index.json"), read("units.geojson"),
                   read("facilities.geojson"), read("areas.json"))
    target = data / "retail_brands.json"
    temp = target.with_suffix(".json.tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temp.replace(target)
    branches = [b for brand in result["brands"] for b in brand["branches"]]
    print(f"retail: {len(result['brands'])} brands, {len(branches)} branches; "
          f"district {sum(b['d'] is not None for b in branches)}, "
          f"station {sum(b['st'] is not None for b in branches)}")
    return result


if __name__ == "__main__":
    generate()
