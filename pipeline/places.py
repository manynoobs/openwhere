#!/usr/bin/env python3
"""Build the map's "places" layers: shops and surroundings other than restaurants.

Reads the scraper outputs already on disk (nothing is downloaded) and writes
web/public/data/places/<category>.geojson plus places/index.json, as set out in
docs/chains-spec.md ("places/<category>.geojson").

    python3 pipeline/places.py

Python 3.9 standard library only. Running it twice gives the same files.
"""
import collections
import csv
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hkaddress  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLACES_DIR = os.path.join(ROOT, "hk-places-scraper", "out")
CATERING_DIR = os.path.join(ROOT, "hk-catering-scraper", "out")
UNITS_DIR = os.path.join(ROOT, "web", "public", "data", "units")
OUT_DIR = os.path.join(ROOT, "web", "public", "data", "places")

# file -> command that produces it
INPUTS = {
    "fehd": (os.path.join(CATERING_DIR, "fehd_latest.csv"),
             "cd hk-catering-scraper && python3 fehd.py latest && python3 fehd.py positions"),
    "osm": (os.path.join(PLACES_DIR, "osm_places.csv"), "cd hk-places-scraper && python3 osm.py"),
    "igeocom": (os.path.join(PLACES_DIR, "igeocom_places.csv"), "cd hk-places-scraper && python3 igeocom.py"),
    "drugoffice": (os.path.join(PLACES_DIR, "drugoffice.csv"), "cd hk-places-scraper && python3 drugoffice.py"),
}
CSDI_LISTS = ["hotels_guesthouses", "schools", "public_markets", "hawker_licences", "cinemas",
              "karaoke", "clubs", "trade_licences", "fitness_rooms", "sports_centres",
              "ha_shopping_centres"]
for _name in CSDI_LISTS:
    INPUTS["csdi_" + _name] = (os.path.join(PLACES_DIR, "csdi_%s.csv" % _name),
                               "cd hk-places-scraper && python3 csdi.py %s" % _name)

DEDUP_METRES = 40

# --------------------------------------------------------------------------- names

EMPTY_NAMES = {"NORECORD", "NORECORDFOUND", "沒有記錄", "沒有紀錄", "没有紀錄", "没有记录", "NA", "NIL", "NONE",
               "NOTPROVIDED"}
KEEP_UPPER = {
    "MTR", "LR", "HK", "HKSAR", "KLN", "NT", "AEON", "YATA", "DCH", "JHC", "HKBN", "YMCA", "YWCA",
    "ESF", "CCC", "SKH", "HKU", "CUHK", "HKUST", "HKMU", "VTC", "IVE", "HKCC", "SPACE", "TWGHS",
    "II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII", "UK", "USA", "PLK", "BOCHK", "HSBC",
    "IFC", "APM", "MCP", "KCR", "KMB", "CLP", "PCCW", "SOGO", "IKEA", "UNY", "DFS", "TST", "LCSD",
    "FEHD", "HA", "BBI", "QB", "PTI", "G/F", "M/F", "LG/F", "UG/F", "R/F", "B/F", "1/F", "UR/F",
}
SMALL_WORDS = {"of", "and", "the", "at", "by", "for", "in", "on", "to", "de", "du", "la"}
# Brand spellings that a plain title-casing would break.
SPELLINGS = [
    (re.compile(r"\b7\s*-\s*eleven\b|\b7-11\b(?!\d)", re.I), "7-Eleven"),
    (re.compile(r"\bpark\s*'?\s*n\s*'?\s*shop\b", re.I), "PARKnSHOP"),
    (re.compile(r"\baeon\b", re.I), "AEON"),
    (re.compile(r"\byata\b", re.I), "YATA"),
    (re.compile(r"\bmtr\b", re.I), "MTR"),
    (re.compile(r"\bcity\s*'\s*super\b", re.I), "City'super"),
    (re.compile(r"\b3hree\s*sixty\b", re.I), "3hreeSixty"),
    (re.compile(r"\bcircle k\b", re.I), "Circle K"),
    (re.compile(r"\bsa sa\b", re.I), "Sa Sa"),
    (re.compile(r"\bmcdonald'?s\b", re.I), "McDonald's"),
]
CJK = re.compile(r"[㐀-鿿豈-﫿]")
LATIN = re.compile(r"[A-Za-z]")


def _title_word(word, first):
    """Title-case one shouting word, keeping acronyms and tokens with digits."""
    core = word.strip("()[],.;:\"")
    if not core:
        return word
    if core.upper() in KEEP_UPPER or re.search(r"\d", core) or "/" in core:
        return word
    lower = word.lower()
    if not first and core.lower() in SMALL_WORDS:
        return lower
    out = []
    cap_next = True
    for ch in lower:
        if ch.isalpha():
            out.append(ch.upper() if cap_next else ch)
            cap_next = False
        else:
            out.append(ch)
            # capitalise after hyphen, slash, bracket or full stop (initials), not after apostrophe
            cap_next = ch in "-(/.[&"
    return "".join(out)


def is_shouting(text):
    letters = [c for c in text if c.isascii() and c.isalpha()]
    return len(letters) >= 2 and not any(c.islower() for c in letters)


def clean_name(text):
    """Tidy a name or address for display: blank placeholders, title-case ALL CAPS, fix brands."""
    if not text:
        return ""
    text = re.sub(r"\s+", " ", text.replace("　", " ")).strip(" ,;")
    if re.sub(r"[\W_]", "", text).upper() in EMPTY_NAMES:
        return ""
    if text.upper() in ("N.A.", "N.A", "N/A", "-"):
        return ""
    if is_shouting(text):
        words = text.split(" ")
        text = " ".join(_title_word(w, i == 0) for i, w in enumerate(words))
    for pattern, spelling in SPELLINGS:
        text = pattern.sub(spelling, text)
    return text


def norm_key(text):
    """Key for comparing names: upper case, no brackets, punctuation, spaces or company words."""
    if not text:
        return ""
    t = text.upper()
    t = re.sub(r"[\(（﹝\[].*?[\)）﹞\]]", " ", t)
    t = re.sub(r"\b(COMPANY|CO|LIMITED|LTD|INC|CORPORATION|THE)\b\.?", " ", t)
    t = re.sub(r"[^0-9A-Z㐀-鿿]", "", t)
    return "" if t in EMPTY_NAMES else t


def split_names(en, tc):
    """Put a Chinese-only English field into tc and drop a tc that only repeats en."""
    en, tc = clean_name(en), clean_name(tc)
    if en and CJK.search(en) and not LATIN.search(en):
        if not tc:
            tc = en
        if norm_key(en) == norm_key(tc):
            en = ""
    if tc and not CJK.search(tc):
        if not en:
            en = tc
        if norm_key(en) == norm_key(tc):
            tc = ""
    return en, tc


# --------------------------------------------------------------------------- brands

# (display name, group, patterns). Group says where a branch belongs when it turns up
# in a mixed list such as the Drug Office register or FEHD food licences. Order matters:
# a more specific banner comes before the chain whose name it contains.
BRANDS = [
    # convenience
    ("7-Eleven", "convenience", [r"\b7\s*[-.]?\s*eleven\b", r"\bseven\s*-?\s*eleven\b", r"(?<!\d)7\s*-\s*11(?!\d)",
                                 r"七\s*[.．]?\s*十\s*[.．]?\s*一"]),
    ("Circle K", "convenience", [r"\bcircle\s*k\b", r"ok\s*便利店"]),
    ("VanGO", "convenience", [r"\bvango\b"]),
    ("Shell Select", "convenience", [r"\bshell select\b"]),
    ("Tiger Mart", "convenience", [r"\btiger\s*mart\b"]),
    ("Star Mart", "convenience", [r"\bstar\s*mart\b"]),
    # supermarkets and grocery chains
    ("Fusion", "supermarket", [r"^fusion\b", r"\bfusion by park"]),
    ("Taste", "supermarket", [r"^taste\b(?!\s+(of|from)\b)"]),
    ("International", "supermarket", [r"^international by park", r"^international$"]),
    ("Great Food Hall", "supermarket", [r"\bgreat food hall\b"]),
    ("PARKnSHOP", "supermarket", [r"\bpark\s*'?\s*n\s*'?\s*shop\b", r"百佳"]),
    ("Wellcome", "supermarket", [r"\bwellcome\b", r"惠康"]),
    ("Living Plaza by AEON", "variety", [r"\bliving plaza\b"]),
    ("Mono Mono", "variety", [r"\bmono mono\b"]),
    ("AEON", "supermarket", [r"\baeon\b", r"永旺"]),
    ("YATA", "supermarket", [r"\byata\b", r"一田"]),
    ("DCH Food Mart", "supermarket", [r"\bdch food\b", r"大昌食品"]),
    ("Kai Bo", "supermarket", [r"\bkai bo\b", r"佳寶食品", r"佳宝食品"]),
    ("U Select", "supermarket", [r"\bu\s*select\b", r"U購"]),
    ("Market Place", "supermarket", [r"\bmarket place\b", r"\bjasons\b"]),
    ("City'super", "supermarket", [r"\bcity\s*'?\s*super\b"]),
    ("3hreeSixty", "supermarket", [r"\b3hree\s*sixty\b"]),
    ("Marks & Spencer", "supermarket", [r"\bmarks\s*(&|and)\s*spencer\b"]),
    ("Don Don Donki", "supermarket", [r"\bdon\s*don\s*donki\b", r"驚安"]),
    ("Vanguard", "supermarket", [r"\bvanguard\b", r"華潤萬家"]),
    ("DS Groceries", "supermarket", [r"\bds groceries\b", r"大生生活超市"]),
    ("Oliver's The Delicatessen", "supermarket", [r"\boliver'?s,?\s+the\s+deli"]),
    ("759 Store", "snack", [r"(?<![\d.])759(?!\d)", r"阿信屋"]),
    ("Best Mart 360", "snack", [r"\bbest\s*mart\s*360", r"優品\s*360"]),
    ("Okashi Land", "snack", [r"\bokashi land\b", r"零食物語"]),
    # health and beauty
    ("Mannings", "pharmacy", [r"\bmannings?\b", r"萬寧"]),
    ("Watsons", "pharmacy", [r"\bwatson'?s\b(?!\s*water)", r"屈臣氏"]),
    ("Sa Sa", "pharmacy", [r"\bsa\s*sa\b", r"莎莎"]),
    ("Bonjour", "pharmacy", [r"\bbonjour\b", r"卓悅"]),
    ("Colourmix", "pharmacy", [r"\bcolou?rmix\b", r"卡萊美"]),
    ("Lung Fung", "pharmacy", [r"\blung fung\b", r"龍豐"]),
    ("Beijing Tong Ren Tang", "pharmacy", [r"\btong ren tang\b", r"同仁堂"]),
    ("Matsumoto Kiyoshi", "pharmacy", [r"\bmatsukiyo\b", r"\bmatsumoto kiyoshi\b", r"松本清"]),
    ("Eu Yan Sang", "pharmacy", [r"\beu yan sang\b", r"余仁生"]),
    ("Wai Yuen Tong", "pharmacy", [r"\bwai yuen tong\b", r"位元堂"]),
    ("Choi Fung Hong", "pharmacy", [r"\bchoi fung\b", r"彩豐行"]),
    ("The Body Shop", "pharmacy", [r"\bbody shop\b"]),
    ("Yue Hwa", "variety", [r"\byue hwa\b", r"裕華國貨"]),
    ("Japan Home Centre", "variety", [r"\bjhc\b", r"\bjapan home cent", r"真好城"]),
    ("Daiso", "variety", [r"\bdaiso\b"]),
    ("Log-On", "variety", [r"\blog-on\b"]),
    ("Citistore", "variety", [r"\bcitistore\b", r"千色"]),
    # gyms
    ("24/7 Fitness", "gym", [r"\b24/7 fitness\b"]),
    ("Pure Fitness", "gym", [r"\bpure fitness\b"]),
    ("Anytime Fitness", "gym", [r"\banytime fitness\b"]),
    ("Snap Fitness", "gym", [r"\bsnap fitness\b"]),
    ("Fitness First", "gym", [r"\bfitness first\b"]),
    ("Physical", "gym", [r"^physical\b"]),
    # food shops
    ("Saint Honore", "food", [r"\bsaint honou?re\b", r"聖安娜"]),
    ("Maxim's Cakes", "food", [r"\bmaxim'?s cakes?\b", r"美心西餅"]),
    ("Hung Fook Tong", "food", [r"\bhung fook tong\b", r"鴻福堂"]),
    ("Kee Wah", "food", [r"\bkee wah\b", r"奇華"]),
    ("Arome", "food", [r"\barome\b", r"東海堂"]),
    ("Hana-Musubi", "food", [r"\bhana-?musubi\b", r"華御結"]),
    ("Sushi Take-Out", "food", [r"\bsushi take-?out\b", r"爭鮮外帶"]),
    ("Tong Kee Bao Dim", "food", [r"\btong kee bao\b", r"唐記包點"]),
    ("A-1 Bakery", "food", [r"\ba-?1 bakery\b"]),
    ("Chateraise", "food", [r"\bch[aâ]teraise\b"]),
    ("Mammy Pancake", "food", [r"\bmammy pancake\b", r"媽咪雞蛋仔"]),
    ("Ten Ren's Tea", "food", [r"\bten ren\b", r"天仁茗茶"]),
    ("Godiva", "food", [r"\bgodiva\b"]),
]
_BRAND_RES = [(name, group, [re.compile(p, re.I) for p in pats]) for name, group, pats in BRANDS]
BRAND_GROUP = {name: group for name, group, _ in BRANDS}


def match_brand(*fields):
    """Return (display name, group) of the first chain whose pattern matches any field."""
    texts = [f.strip() for f in fields if f and f.strip()]
    for name, group, regs in _BRAND_RES:
        for t in texts:
            if any(r.search(t) for r in regs):
                return name, group
    return "", ""


# Names too generic to make a brand when several places share them.
GENERIC_KEYS = {norm_key(x) for x in [
    "Supermarket", "Bakery", "Convenience Store", "Food Factory", "Salon", "Hair Salon", "Gym",
    "Fitness Room", "Fitness Centre", "Pharmacy", "Dispensary", "Siu Mei & Lo Mei Shop",
    "Fresh Provision Shop", "Beauty Salon", "Massage", "Foot Massage", "Canteen", "Medicine Shop",
    "Cake Shop", "Frozen Confection", "Barber", "Hair", "Beauty", "Store", "Shop", "Snack Shop",
    "Fruit Shop", "Meat Shop", "Seafood", "Food Shop", "Restaurant", "Kitchen", "Cafe", "Meat", "Sushi",
    "Vegetables", "Hot Food", "Garden", "Delicatessen", "Fresh Meat", "Frozen Meat", "Fish", "Pork", "Beef",
]} | {"", "燒味", "麵包", "餅店", "超級市場", "便利店", "凍肉", "海鮮", "生果", "水果"}


def infer_brands(features, min_count=5):
    """Give a brand to places sharing a normalised name 5+ times. Returns {brand: count}."""
    groups = collections.defaultdict(list)
    for f in features:
        if f["b"]:
            continue
        key = norm_key(_strip_branch(f["en"])) or norm_key(_strip_branch(f["tc"]))
        if key and key not in GENERIC_KEYS and len(key) >= 2:
            groups[key].append(f)
    added = {}
    for key, fs in groups.items():
        if len(fs) < min_count:
            continue
        names = collections.Counter(_strip_branch(f["en"]) or _strip_branch(f["tc"]) for f in fs)
        display = sorted(names.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        for f in fs:
            f["b"] = display
        added[display] = len(fs)
    return added


def _strip_branch(name):
    """Drop a trailing branch part: "Wellcome (Tai Po)", "Broadway - Mongkok"."""
    if not name:
        return ""
    n = re.sub(r"\s*[\(（﹝\[].*$", "", name)
    n = re.sub(r"\s+[-–－]\s+.*$", "", n)
    return n.strip() or name.strip()


# --------------------------------------------------------------------------- geometry

def metres(lat1, lon1, lat2, lon2):
    dy = (lat2 - lat1) * 111320.0
    dx = (lon2 - lon1) * 111320.0 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(dx, dy)


def in_hk(lat, lon):
    return 22.13 <= lat <= 22.58 and 113.82 <= lon <= 114.45


ADDRESS_WORDS = [
    (r"\bBLDG\b", "BUILDING"), (r"\bST\b", "STREET"), (r"\bRD\b", "ROAD"), (r"\bCTR\b", "CENTRE"),
    (r"\bCENTER\b", "CENTRE"), (r"\bEST\b", "ESTATE"), (r"\bMANS\b", "MANSION"), (r"\bGDN\b", "GARDEN"),
    (r"\bCT\b", "COURT"), (r"\bAVE\b", "AVENUE"), (r"\bHSE\b", "HOUSE"), (r"\bCOML\b", "COMMERCIAL"),
    (r"\bG/F\b|\bGROUND FLOOR\b", "GF"), (r"\bPTN\b", "PORTION"),
]
ADDRESS_STOP = {"SHOP", "SHOPS", "NO", "NOS", "FLOOR", "LEVEL", "ON", "OF", "THE", "AND", "AT", "PORTION",
                "HK", "HONG", "KONG", "KOWLOON", "KLN", "NT", "N", "T", "NEW", "TERRITORIES", "UNIT", "FLAT",
                "ROOM", "IN", "A", "B", "F", "S", "STORE", "PHASE", "BLOCK", "TOWER", "ALSO", "KNOWN", "AS"}


def address_tokens(text):
    t = (text or "").upper()
    for pat, rep in ADDRESS_WORDS:
        t = re.sub(pat, rep, t)
    toks = set(re.findall(r"[A-Z]+|\d+", t)) - ADDRESS_STOP
    return toks


def address_match(a, b):
    """Two written addresses of one shop: most words and numbers of the shorter one recur."""
    ta, tb = address_tokens(a), address_tokens(b)
    if not ta or not tb:
        return 0.0
    common = ta & tb
    if len(common) < 3:
        return 0.0
    return len(common) / min(len(ta), len(tb))


def _parsed_address(p):
    if "_parsed" not in p:
        p["_parsed"] = hkaddress.parse(*(p.get("_addr") or (p.get("a", ""), "")))
    return p["_parsed"]


GENERIC_BUILDINGS = {"CARPARKBUILDING", "COMMERCIALCOMPLEX", "COMMERCIALCENTRE", "SHOPPINGCENTRE",
                     "SHOPPINGARCADE", "SHOPPINGMALL", "COMMERCIALBUILDING", "MARKETBUILDING",
                     "MUNICIPALSERVICESBUILDING", "KOWLOONCITY"}


def _premises_keys(p):
    keys = _parsed_address(p)["keys"]
    address = hkaddress.text_key(p.get("a"))
    return keys | {"full:" + address} if address else keys


def _same_premises(a, b):
    if hkaddress.same_text(a.get("a"), b.get("a")):
        return True
    x, y = _parsed_address(a), _parsed_address(b)
    if hkaddress.relation(x, y) != "premises":
        return False
    # A mall name and shop number can recur in different phases on different
    # streets. Where both rows give a street and number, those must agree.
    for prefix in ("s:", "t:"):
        left = {k for k in x["keys"] if k.startswith(prefix)}
        right = {k for k in y["keys"] if k.startswith(prefix)}
        if left and right:
            return bool(left & right)
    # Without a street number, both sides must name the same building.
    # Sharing only "Carpark Building" among different estates is insufficient.
    return bool(x["names"] and y["names"] and
                (x["names"] <= y["names"] or y["names"] <= x["names"]) and
                ((x["names"] & y["names"]) - GENERIC_BUILDINGS))


def _address_conflict(a, b):
    """A locator pin near another written building, unit or floor is not a match."""
    if not (a["src"] in LOCATOR_SOURCES or b["src"] in LOCATOR_SOURCES):
        return False
    x, y = _parsed_address(a), _parsed_address(b)
    return bool((x["keys"] and y["keys"] and not x["keys"] & y["keys"]) or
                (x["shops"] and y["shops"] and not x["shops"] & y["shops"]) or
                (x["floors"] and y["floors"] and not x["floors"] & y["floors"]))


def dedupe(items, radius=DEDUP_METRES, addr_radius=1500, addr_min=0.6):
    """Merge rows that describe one shop. Sources are taken in the order they first appear.

    Same written premises take priority at any distance; otherwise matching brand or
    name rows may join within `radius`, or `addr_radius` with similar addresses,
    unless their written buildings, units or floors conflict. Each place takes one
    row per source, except repeated same-brand rows naming the same premises.
    Distinct branches in one list stay separate. The first row's position and
    address are kept; a blank en/tc/a/b is filled from the rows merged in. `_addrs` keeps
    every merged row's (address, lat, lon), for fehd.py permits (reference_points).
    """
    cell = max(radius, addr_radius) / 111320.0
    grid = collections.defaultdict(list)
    premises = collections.defaultdict(set)
    kept = []
    order = []
    by_src = collections.defaultdict(list)
    for it in items:
        if it["src"] not in by_src:
            order.append(it["src"])
        by_src[it["src"]].append(it)
    for src in order:
        batch = by_src[src]
        pairs = []
        for i, it in enumerate(batch):
            key = norm_key(it["en"]) or norm_key(it["tc"])
            gx, gy = int(it["lon"] / cell), int(it["lat"] / cell)
            candidates = set()
            if it["b"]:
                for addr_key in _premises_keys(it):
                    candidates.update(premises.get((it["b"], addr_key), ()))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    candidates.update(grid.get((gx + dx, gy + dy), ()))
            for j in sorted(candidates):
                k = kept[j]
                if not ((it["b"] and it["b"] == k["b"]) or (key and key in k["_keys"])):
                    continue
                d = metres(it["lat"], it["lon"], k["lat"], k["lon"])
                if _same_premises(it, k):
                    pairs.append((-1, i, j))
                elif _address_conflict(it, k):
                    continue
                elif d <= radius:
                    pairs.append((d / max(radius, 1), i, j))
                elif d <= addr_radius:
                    sim = address_match(it["a"], k["a"])
                    if sim >= addr_min:
                        pairs.append((1 + (1 - sim) + d / addr_radius, i, j))
        pairs.sort()
        used_i, used_j = set(), set()
        for _score, i, j in pairs:
            if i in used_i or j in used_j:
                continue
            used_i.add(i)
            used_j.add(j)
            it, k = batch[i], kept[j]
            k["_srcs"].add(src)
            k["_pos"].setdefault(src, _pos_of(it))
            k["_addrs"].append((it["a"], it["lat"], it["lon"]))
            key = norm_key(it["en"]) or norm_key(it["tc"])
            if key:
                k["_keys"].add(key)
            for f in ("en", "tc", "a", "b"):
                if not k.get(f) and it.get(f):
                    k[f] = it[f]
        for i, it in enumerate(batch):
            if i in used_i:
                continue
            # Repeated rows of one chain at the same written unit are one branch,
            # even when they occur in the same source list.
            duplicate = None
            if it["b"]:
                candidates = set()
                for addr_key in _premises_keys(it):
                    candidates.update(premises.get((it["b"], addr_key), ()))
                duplicate = next((j for j in sorted(candidates)
                                  if src in kept[j]["_srcs"] and _same_premises(it, kept[j])), None)
            if duplicate is not None:
                existing = kept[duplicate]
                existing["_addrs"].append((it["a"], it["lat"], it["lon"]))
                if src in LOCATOR_SOURCES:
                    old, new = existing["_pos"][src], _pos_of(it)
                    # When two listings identify one premises, the address-derived
                    # position decides a large disagreement with the chain's pin.
                    if metres(old[1], old[2], new[1], new[2]) > 300:
                        if old[0] != new[0]:
                            existing["_pos"][src] = max(old, new)
                    else:
                        existing["_pos"][src] = min(old, new)
                continue
            new = dict(it)
            key = norm_key(it["en"]) or norm_key(it["tc"])
            new["_srcs"] = {src}
            new["_pos"] = {src: _pos_of(it)}
            new["_addrs"] = [(it["a"], it["lat"], it["lon"])]
            new["_keys"] = {key} if key else set()
            kept.append(new)
            grid[(int(it["lon"] / cell), int(it["lat"] / cell))].append(len(kept) - 1)
            if it["b"]:
                for addr_key in _premises_keys(it):
                    premises[(it["b"], addr_key)].add(len(kept) - 1)
    return kept


def merge_loose(kept, radius=150):
    """Second pass for chains: two places of the same brand within `radius` metres whose
    rows come from different sources (and none in common) are one shop that the
    sources placed far apart. Closest pairs first; each place merges at most once."""
    cell = radius / 111320.0
    grid = collections.defaultdict(list)
    for i, k in enumerate(kept):
        if k["b"]:
            grid[(int(k["lon"] / cell), int(k["lat"] / cell))].append(i)
    pairs = []
    for i, k in enumerate(kept):
        if not k["b"]:
            continue
        gx, gy = int(k["lon"] / cell), int(k["lat"] / cell)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((gx + dx, gy + dy), ()):
                    if j <= i or kept[j]["b"] != k["b"] or kept[j]["_srcs"] & k["_srcs"]:
                        continue
                    if _address_conflict(k, kept[j]):
                        continue
                    d = metres(k["lat"], k["lon"], kept[j]["lat"], kept[j]["lon"])
                    if d <= radius:
                        pairs.append((d, i, j))
    pairs.sort()
    gone = set()
    for _d, i, j in pairs:
        if i in gone or j in gone or kept[i]["_srcs"] & kept[j]["_srcs"]:
            continue
        # A chain's list supplies the branch identity and written address.
        if kept[i]["src"] in LOCATOR_SOURCES or kept[j]["src"] in LOCATOR_SOURCES:
            a, b = (i, j) if kept[i]["src"] in LOCATOR_SOURCES else (j, i)
        else:
            a, b = (i, j) if _rank(kept[i]) <= _rank(kept[j]) else (j, i)
        kept[a]["_srcs"] |= kept[b]["_srcs"]
        for src, pos in kept[b].get("_pos", {}).items():
            kept[a].setdefault("_pos", {}).setdefault(src, pos)
        kept[a].setdefault("_addrs", []).extend(kept[b].get("_addrs", ()))
        for f in ("en", "tc", "a"):
            if not kept[a].get(f) and kept[b].get(f):
                kept[a][f] = kept[b][f]
        gone.add(b)
    return [k for n, k in enumerate(kept) if n not in gone]


SOURCE_RANK = {"igeocom": 0, "drugoffice": 1, "fehd": 2, "fehd_permit": 2, "osm": 3}


def _rank(k):
    return SOURCE_RANK.get(k["src"], 9)


def register_only(kept, registers=("igeocom", "drugoffice"), min_rows=20, skip=()):
    """For a chain the government registers list in full (min_rows+ places carry a
    register row), drop places seen only in OpenStreetMap or only through a food
    licence: they are stale map entries or second licences of a listed shop.
    Brands in `skip` (those with a store locator list, see apply_locators) are left alone.
    Returns (kept, dropped counts by brand)."""
    covered = collections.Counter(k["b"] for k in kept if k["b"] and k["_srcs"] & set(registers))
    out, dropped = [], collections.Counter()
    for k in kept:
        if k["b"] and k["b"] not in skip and covered[k["b"]] >= min_rows and not k["_srcs"] & set(registers):
            dropped[k["b"]] += 1
            continue
        out.append(k)
    return out, dropped


# --------------------------------------------------------------------------- store locators

# Each chain's own store list (hk-places-scraper/locators.py): chain -> source key on the map.
LOCATORS = collections.OrderedDict([
    ("seven_eleven", "loc_7eleven"), ("circle_k", "loc_circle_k"), ("wellcome", "loc_wellcome"),
    ("market_place", "loc_market_place"), ("best_mart_360", "loc_best_mart"), ("store_759", "loc_759"),
    ("aeon", "loc_aeon"), ("yata", "loc_yata"), ("ds_groceries", "loc_ds"), ("kai_bo", "loc_kai_bo"),
])
LOCATOR_SOURCES = set(LOCATORS.values())
# banner written in a locator file -> brand on the map; a banner not here (a chain's bakery or
# cafe counter) is not a shop of the kind the map shows and is left out
LOCATOR_BRANDS = {
    "7-Eleven": "7-Eleven", "Circle K": "Circle K", "Wellcome": "Wellcome", "Market Place": "Market Place",
    "3hreeSixty": "3hreeSixty", "Oliver's": "Oliver's The Delicatessen", "Best Mart 360": "Best Mart 360",
    "759 Store": "759 Store", "AEON": "AEON", "Daiso": "Daiso", "Living Plaza by AEON": "Living Plaza by AEON",
    "Mono Mono": "Mono Mono", "YATA": "YATA", "DS Groceries": "DS Groceries", "Kai Bo": "Kai Bo",
}
# the brand as its Chinese shop signs write it, to name a branch the list gives only a place name for
BRAND_TC = {
    "Circle K": "OK便利店", "Wellcome": "惠康", "Best Mart 360": "優品360", "759 Store": "759阿信屋",
    "YATA": "一田", "DS Groceries": "大生生活超市", "Kai Bo": "佳寶", "Living Plaza by AEON": "Living PLAZA",
}
# brand group -> (category, kind) of a locator branch
GROUP_PLACE = {"convenience": ("convenience", "convenience"), "supermarket": ("supermarket", "supermarket"),
               "snack": ("supermarket", "snack"), "variety": ("household", "household")}
# how good a source's position is, best first; a locator's own position ranks after the
# government registers, an address it was placed by after a licence's published position
POS_RANK = {"igeocom": 0, "drugoffice": 1, "locator": 2, "fehd": 3, "locator_placed": 4, "fehd_permit": 5, "osm": 6}


def _pos_of(it):
    return (it.get("_prank", POS_RANK.get(it["src"], 9)), it["lat"], it["lon"])


def _branch_name(name, brand, sign):
    """A branch name the list gives as a place only ("Belcher's Street") gets the brand in front."""
    name = " ".join((name or "").split())
    if not name:
        return sign
    if norm_key(sign) and norm_key(sign) in norm_key(name) or norm_key(brand) in norm_key(name):
        return name
    return "%s %s" % (sign, name)


def locator_rows(rows, src):
    """Locator file rows -> (places with a position, branches without one), by category."""
    placed, unplaced = [], []
    for r in rows:
        brand = LOCATOR_BRANDS.get(r["banner"])
        if not brand:
            continue
        cat, kind = GROUP_PLACE[BRAND_GROUP[brand]]
        en = _branch_name(r["name_en"], brand, brand)
        tc = _branch_name(r["name_tc"], brand, BRAND_TC.get(brand, brand))
        p = {"c": cat, "k": kind, "en": "", "tc": "", "b": brand, "a": clean_name(r["address_en"] or r["address_tc"]),
             "src": src, "lat": None, "lon": None, "_addr": (r["address_en"], r["address_tc"]),
             "_prank": POS_RANK["locator" if r["placed_by"] == "locator" else "locator_placed"]}
        p["en"], p["tc"] = split_names(en, tc)
        lat, lon = fnum(r["lat"]), fnum(r["lon"])
        if lat is not None and lon is not None and in_hk(lat, lon):
            p["lat"], p["lon"] = lat, lon
            placed.append(p)
        else:
            unplaced.append(p)
    return placed, unplaced


def place_by_brand(unplaced, pool, spread=150):
    """Give a locator branch with no position the position of a row of the same brand at the
    same premises (hkaddress: same building and shop number, or same floor where neither names
    a shop): a licence, register entry or mapped shop of that chain there is the same branch.
    Rows of several sources at the premises must agree within `spread` metres; the best-ranked
    position is taken. Returns the branches placed."""
    by_brand = collections.defaultdict(list)
    for p in pool:
        if p.get("b") and p.get("lat") is not None:
            by_brand[p["b"]].append(p)
    for p in pool:
        if "_parsed" not in p and p.get("b"):
            p["_parsed"] = hkaddress.parse(*(p.get("_addr") or (p.get("a", ""), "")))
    out = []
    for u in unplaced:
        parsed = hkaddress.parse(*u["_addr"])
        if not parsed["keys"]:
            continue
        hits = [p for p in by_brand.get(u["b"], ()) if hkaddress.relation(parsed, p["_parsed"]) == "premises"]
        if not hits or any(metres(hits[0]["lat"], hits[0]["lon"], h["lat"], h["lon"]) > spread for h in hits):
            continue
        best = min(hits, key=_pos_of)
        u["lat"], u["lon"], u["_prank"] = best["lat"], best["lon"], POS_RANK["locator_placed"]
        out.append(u)
    return out


def apply_locators(kept, loc_brands):
    """The store list decides a listed chain's branches. After dedupe and merge_loose, a place
    of a brand in `loc_brands` stays when it holds that chain's locator row and takes the best
    position among the rows merged into it (POS_RANK); a place of such a brand without a locator
    row is a branch the chain no longer lists (or a second licence of a listed one) and is
    dropped. Returns (kept, Counter of dropped places by brand)."""
    out, stale = [], collections.Counter()
    for k in kept:
        if k["b"] in loc_brands:
            if not k["_srcs"] & LOCATOR_SOURCES:
                stale[k["b"]] += 1
                continue
            best = min(k.get("_pos", {}).values() or [(9, k["lat"], k["lon"])])
            # A licence normally ranks below the chain's own pin. A large
            # disagreement backed by the same written unit is address evidence,
            # rather than a nearby shop whose position should replace the pin.
            if best[0] == POS_RANK["locator"]:
                independent = [pos for src, pos in k.get("_pos", {}).items()
                               if src in ("igeocom", "drugoffice", "fehd")
                               and metres(best[1], best[2], pos[1], pos[2]) > 300
                               and any((lat, lon) == pos[1:] and _same_premises(k, {"a": addr})
                                       for addr, lat, lon in k.get("_addrs", ()))]
                if independent:
                    best = min(independent)
            k["lat"], k["lon"] = best[1], best[2]
            loc = [s for s in k["_srcs"] if s in LOCATOR_SOURCES]
            k["src"] = sorted(loc)[0]
        out.append(k)
    return out, stale


def building_anchors(units, least=3, spread=150):
    """Building keys (hkaddress `n:` name and `s:` street-number keys) of restaurant licences
    on the map -> (lat, lon) of the building, where at least `least` licences name it and all
    lie within `spread` metres of their median. Licence positions come from the written address,
    so a building many of them agree on is good evidence of where that building is."""
    seen = collections.defaultdict(list)
    for f in units:
        lon, lat = f["geometry"]["coordinates"][:2]
        props = f.get("properties", {})
        for key in hkaddress.parse(props.get("en", ""), props.get("tc", ""))["keys"]:
            seen[key].append((lat, lon))
    out = {}
    for key, pts in seen.items():
        if len(pts) < least:
            continue
        mid = (sorted(p[0] for p in pts)[len(pts) // 2], sorted(p[1] for p in pts)[len(pts) // 2])
        if all(metres(mid[0], mid[1], p[0], p[1]) <= spread for p in pts):
            out[key] = mid
    return out


def pin_to_buildings(places, anchors, far=300, near=1000, spread=150):
    """A chain's own pin, backed by no other source, between `far` and `near` metres from the building its written address
    names (building_anchors) is moved to that building. Every anchored key of the address must
    agree within `spread` metres, or the pin is left alone. Beyond `near` the pin stays and is
    only reported: building names and street numbers repeat across Hong Kong (Castle Peak Road
    runs from Sham Shui Po to Yuen Long) and some licences are themselves placed in the wrong
    district, so a long move needs a person to check it. Returns (moved, held) where held is
    a list of (place, metres, (lat, lon))."""
    moved, held = [], []
    for p in places:
        if p.get("src") not in LOCATOR_SOURCES or not p.get("a"):
            continue
        if not (p.get("_srcs") or {p["src"]}) <= LOCATOR_SOURCES:
            continue  # a licence or register row merged into the place backs its position
        hits = [anchors[k] for k in sorted(hkaddress.parse(p["a"], "")["keys"]) if k in anchors]
        if not hits or any(metres(hits[0][0], hits[0][1], h[0], h[1]) > spread for h in hits):
            continue
        lat, lon = hits[0]
        d = metres(p["lat"], p["lon"], lat, lon)
        if far < d <= near:
            p["lat"], p["lon"] = lat, lon
            moved.append(p)
        elif d > near:
            held.append((p, round(d), (lat, lon)))
    return moved, held


def finish(items, registers, loc_brands):
    """dedupe, merge_loose, the locator rule for listed chains and register_only for the rest.
    Locator rows must come first in `items`, so every listed branch anchors one place."""
    kept = merge_loose(dedupe(keep(items)))
    kept, stale = apply_locators(kept, loc_brands)
    kept, dropped = register_only(kept, registers, skip=loc_brands)
    return kept, dropped, stale


# --------------------------------------------------------------------------- reading

def read_csv(key, places_dir=None):
    """One scraper output of INPUTS; `places_dir` reads hk-places-scraper's files from another folder."""
    path = INPUTS[key][0]
    if places_dir and os.path.dirname(path) == PLACES_DIR:
        path = os.path.join(places_dir, os.path.basename(path))
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def read_locators(places_dir=None):
    """Each chain's store list that hk-places-scraper/locators.py has written; a chain without
    one keeps its branches from the registers as before."""
    out = collections.OrderedDict()
    for chain in LOCATORS:
        path = os.path.join(places_dir or PLACES_DIR, "locator_%s.csv" % chain)
        if os.path.exists(path):
            with open(path, encoding="utf-8-sig", newline="") as fh:
                out[chain] = list(csv.DictReader(fh))
    return out


def read_units():
    """Restaurant shopfronts already on the map (web/public/data/units.geojson), or [] when absent."""
    path = os.path.join(os.path.dirname(UNITS_DIR), "units.geojson")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)["features"]


def check_inputs():
    missing = [(p, cmd) for p, cmd in INPUTS.values() if not os.path.exists(p)]
    if missing:
        lines = ["places.py: scraper output missing; produce it first (from %s):" % ROOT]
        for p, cmd in missing:
            lines.append("  %s\n      %s" % (os.path.relpath(p, ROOT), cmd))
        sys.exit("\n".join(lines))


def fnum(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def place(cat, kind, en, tc, lat, lon, src, b="", a=""):
    lat, lon = fnum(lat), fnum(lon)
    if lat is None or lon is None or not in_hk(lat, lon):
        return None
    en, tc = split_names(en, tc)
    return {"c": cat, "k": kind, "en": en, "tc": tc, "b": b, "a": clean_name(a),
            "src": src, "lat": lat, "lon": lon}


def keep(rows):
    return [r for r in rows if r is not None]


# --------------------------------------------------------------------------- food licences

FOOD_KINDS = [  # (key, label, licence/permit type codes)
    ("bakery", "Bakery", {"FB"}),
    ("siu_mei", "Siu mei and lo mei", {"FS"}),
    ("fresh_provision", "Fresh provision shop", {"FP"}),
    ("frozen_confection", "Frozen confection", {"FG", "IG"}),
    ("food_factory", "Food factory (takeaway and food production)", {"FF"}),
    ("canteen", "Factory canteen", {"FE"}),
    ("herbal_tea", "Chinese herbal tea shop", {"IT"}),
    ("seafood", "Sushi, sashimi, oysters and seafood", {"XS", "XO", "XF", "IS"}),
    ("cut_fruit", "Cut fruit", {"XC"}),
    ("drinks", "Drinks and juice (non-bottled drinks)", {"IB"}),
    ("vending", "Food vending machine", {"IC"}),
    ("other", "Cold store, milk and other food permits", {"FC", "FM", "XM", "XL", "IP"}),
]
# A premises takes the first kind its documents give: a licence names the shop before any
# permit does; among permits-only premises the permit that says most about the shop wins
# (a herbal tea shop that also sells ice cream is a herbal tea shop).
LICENCE_ORDER = ["bakery", "siu_mei", "fresh_provision", "frozen_confection", "food_factory", "canteen", "other"]
PERMIT_ORDER = ["herbal_tea", "seafood", "cut_fruit", "drinks", "frozen_confection", "other", "vending"]
_KIND_CODES = {k: cs for k, _l, cs in FOOD_KINDS}
LICENCE_CODES = {"FB", "FS", "FP", "FG", "FF", "FE", "FC", "FM"}
PERMIT_CODES = set().union(*_KIND_CODES.values()) - LICENCE_CODES
# Vending-machine permits (about 900, mostly in schools, hospitals and offices, most with no
# name) are not shopfronts: a premises holding only those is left off the map.
HIDDEN_KINDS = {"vending"}


def food_kind(codes):
    codes = set(codes)
    if codes & LICENCE_CODES:
        order, codes = LICENCE_ORDER, codes & LICENCE_CODES
    else:
        order = PERMIT_ORDER
    for key in order:
        if codes & _KIND_CODES[key]:
            return key
    return "other"


def permit_only(p):
    return bool(p.get("_codes")) and not set(p["_codes"]) & LICENCE_CODES


def build_fehd(fehd_rows):
    """Collapse non-restaurant, non-liquor FEHD licences to one row per premises.

    Rows at the same written address with the same name (an add-on permit, or a
    second licence for the same shop) become one; the kind follows the main licence.
    """
    groups = collections.OrderedDict()
    for r in fehd_rows:
        if r["source"] not in ("food", "permit") or not r["lat"]:
            continue
        en, tc = split_names(r["name_en"], r["name_tc"])
        b, _ = match_brand(r["name_en"], r["name_tc"])
        key = (norm_key(r["address_en"]) or norm_key(r["address_tc"]), b or norm_key(en) or norm_key(tc))
        groups.setdefault(key, []).append(r)
    out = []
    for rows in groups.values():
        rows.sort(key=lambda r: (r["source"] != "food", r["licence_no"]))
        main = rows[0]
        codes = {r["type_code"] for r in rows}
        b, group = match_brand(main["name_en"], main["name_tc"])
        addr = re.sub(r",\s*(HONG KONG|KOWLOON|NEW TERRITORIES|N\.?T\.?)\.?\s*$", "", main["address_en"].strip(), flags=re.I)
        p = place("food_shop", food_kind(codes), main["name_en"], main["name_tc"], main["lat"], main["lon"],
                  "fehd", b, addr or main["address_tc"])
        if p:
            p["_group"] = group
            p["_codes"] = sorted(codes)
            p["_permits"] = sum(1 for r in rows if r["source"] == "permit")
            p["_addr"] = (main["address_en"], main["address_tc"])
            out.append(p)
    return _merge_fehd_near(out, 40)


def _merge_fehd_near(items, radius):
    """One shop often holds several licences written with slightly different addresses
    ("SHOP 1, G/F" and "G/F, SHOP 1"): rows with the same brand or name within
    `radius` metres become one, keeping the main licence's kind."""
    cell = radius / 111320.0
    grid = collections.defaultdict(list)
    out = []
    for it in items:
        key = it["b"] or norm_key(it["en"]) or norm_key(it["tc"])
        if not key:
            out.append(it)
            continue
        gx, gy = int(it["lon"] / cell), int(it["lat"] / cell)
        found = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for k in grid.get((gx + dx, gy + dy), ()):
                    if k["_mkey"] == key and metres(it["lat"], it["lon"], k["lat"], k["lon"]) <= radius:
                        found = k
        if found is None:
            it["_mkey"] = key
            out.append(it)
            grid[(gx, gy)].append(it)
        else:
            found["_codes"] = sorted(set(found["_codes"]) | set(it["_codes"]))
            found["_permits"] = found.get("_permits", 0) + it.get("_permits", 0)
            found["k"] = food_kind(found["_codes"])
    return out


def ref_points(items, what):
    """Places a permit can be an add-on to, as comparison points (see absorb_permits)."""
    out = []
    for p in items:
        addr = p.get("_addr") or (p.get("a", ""), "")
        out.append({"lat": p["lat"], "lon": p["lon"], "b": p.get("b", ""), "what": what, "addr": addr,
                    "names": {norm_key(p.get("en")), norm_key(p.get("tc")),
                              norm_key(_strip_branch(p.get("en"))), norm_key(_strip_branch(p.get("tc")))} - {""}})
    return out


def unit_refs(units):
    """Restaurant shopfronts (units.geojson features) as comparison points."""
    out = []
    for f in units:
        pr = f["properties"]
        lon, lat = f["geometry"]["coordinates"][:2]
        names = set()
        for n in (pr.get("s") or "").split(" · "):
            names |= {norm_key(n), norm_key(_strip_branch(n))}
        out.append({"lat": lat, "lon": lon, "b": "", "what": "restaurant", "addr": (pr.get("en", ""), pr.get("tc", "")),
                    "names": names - {""}})
    return out


# Permits are often held in the name of the company behind a chain rather than the shop's
# sign: such a permit is an add-on to a branch of any of these brands.
COMPANY_BRANDS = {
    "DAIRYFARM": {"7-Eleven", "Wellcome", "Market Place", "Mannings", "3hreeSixty"},
}


def absorb_permits(items, refs, radius=DEDUP_METRES):
    """Drop permit-only premises that are an add-on to a premises already on the map.

    A shop holding only permits (a frozen confection permit, a milk permit, a sushi
    permit ...) is the same premises as a restaurant, food shop, convenience store,
    supermarket or pharmacy within `radius` metres that has the same brand or name, or
    whose written address names the same building and shop. Such a permit adds no
    marker. Returns (kept, Counter of absorbed permit rows by what absorbed them)."""
    cell = radius / 111320.0
    grid = collections.defaultdict(list)
    for r in refs:
        grid[(int(r["lon"] / cell), int(r["lat"] / cell))].append(r)
    kept, absorbed = [], collections.Counter()
    for p in items:
        if not permit_only(p):
            kept.append(p)
            continue
        names = {norm_key(p["en"]), norm_key(p["tc"]), norm_key(_strip_branch(p["en"])),
                 norm_key(_strip_branch(p["tc"]))} - {""}
        brands = {p["b"]} - {""}
        for n in names:
            brands |= COMPANY_BRANDS.get(n, set())
        addr = p.get("_addr") or (p.get("a", ""), "")
        parsed = None
        hit = None
        gx, gy = int(p["lon"] / cell), int(p["lat"] / cell)
        near = sorted(((metres(p["lat"], p["lon"], r["lat"], r["lon"]), n, r)
                       for dx in (-1, 0, 1) for dy in (-1, 0, 1)
                       for n, r in enumerate(grid.get((gx + dx, gy + dy), ()))), key=lambda t: (t[0], t[1]))
        for d, _n, r in near:
            if d > radius:
                break
            if r["b"] in brands or names & r["names"]:
                hit = r
                break
            if any(hkaddress.same_text(a, b) for a, b in zip(addr, r["addr"]) if a and b):
                hit = r
                break
            if parsed is None:
                parsed = hkaddress.parse(*addr)
            if "parsed" not in r:
                r["parsed"] = hkaddress.parse(*r["addr"])
            if hkaddress.relation(parsed, r["parsed"]) == "premises":
                hit = r
                break
        if hit:
            absorbed[hit["what"]] += p.get("_permits", 0)
        else:
            kept.append(p)
    return kept, absorbed


# --------------------------------------------------------------------------- categories

def osm_place(r, cat, kind):
    b, _ = match_brand(r["brand"], r["name_en"], r["name"], r["name_zh"])
    en = r["name_en"] or (r["name"] if not CJK.search(r["name"] or "") else "")
    tc = r["name_zh"] or (r["name"] if CJK.search(r["name"] or "") else "")
    street = " ".join(x for x in (r["house_number"], r["street"]) if x) if r["street"] else ""
    addr = ", ".join(x for x in (r["building"], street) if x)
    return place(cat, kind, en, tc, r["lat"], r["lon"], "osm", b, addr)


def ig_place(r, cat, kind):
    b, _ = match_brand(r["name_en"], r["name_zh"])
    return place(cat, kind, r["name_en"], r["name_zh"], r["lat"], r["lon"], "igeocom", b,
                 r["address_en"] or r["address_zh"])


RETAIL_GROUPS = ("convenience", "supermarket", "snack")


def build_retail(data, fehd):
    """The convenience, supermarket, household and pharmacy layers from the store lists, the
    registers, OpenStreetMap and `fehd` (build_fehd premises; those of a retail chain join their
    branches). Returns (cats, notes, the FEHD premises rerouted here)."""
    cats = {}
    notes = collections.OrderedDict()
    rerouted = [p for p in fehd if p["_group"] in RETAIL_GROUPS]
    osm = data["osm"]
    ig = data["igeocom"]
    drug = []
    for r in data["drugoffice"]:
        en = re.sub(r"\s+O/B\s+.*$", "", r["name_en"])
        b, group = match_brand(en, r["name_tc"])
        kind = "pharmacy" if r["licence_type"].startswith("Authorized") else "medicine_shop"
        p = place("pharmacy", kind, en, r["name_tc"], r["lat"], r["lon"], "drugoffice", b, r["address_en"])
        if p:
            p["_group"] = group
            drug.append(p)

    # ---- store locators: each chain's own list, first in every category so that its branches anchor
    loc = collections.defaultdict(list)
    loc_unplaced = []
    loc_rows = collections.Counter()
    for chain, rows in data.get("locators", {}).items():
        placed, unplaced = locator_rows(rows, LOCATORS[chain])
        for p in placed + unplaced:
            loc_rows[p["b"]] += 1
        for p in placed:
            loc[p["c"]].append(p)
        loc_unplaced += unplaced
    loc_brands = set(loc_rows)

    # ---- convenience
    conv = []
    conv += [ig_place(r, "convenience", "convenience") for r in ig if r["type"] == "CVS"]
    conv += [dict(p, c="convenience", k="convenience") for p in drug if p["_group"] == "convenience"]
    # a permit is an add-on to a shop: give permit-only rows their own source key while merging, so
    # a store's permit can join the place its food licence or register row already made
    rerouted = [dict(p, src="fehd_permit") if permit_only(p) else p for p in rerouted]
    conv += [dict(p, c="convenience", k="convenience") for p in rerouted if p["_group"] == "convenience"]
    osm_conv = []
    for r in osm:
        if r["kind"] != "shop=convenience":
            continue
        p = osm_place(r, "convenience", "convenience")
        if not p:
            continue
        g = BRAND_GROUP.get(p["b"], "")
        if g in ("", "convenience"):
            osm_conv.append(p)
    conv += osm_conv

    # ---- supermarket (and the snack and grocery chains)
    sm = []
    sm += [ig_place(r, "supermarket", "supermarket") for r in ig if r["type"] == "SMK"]
    sm += [dict(p, c="supermarket") for p in drug if p["_group"] in ("supermarket", "snack")]
    sm += [dict(p, c="supermarket") for p in rerouted if p["_group"] in ("supermarket", "snack")]
    for r in osm:
        if r["kind"] in ("shop=supermarket", "shop=convenience", "shop=variety_store", "shop=confectionery"):
            p = osm_place(r, "supermarket", "supermarket")
            if not p:
                continue
            g = BRAND_GROUP.get(p["b"], "")
            if r["kind"] == "shop=supermarket" and g in ("", "supermarket", "snack") and not NOT_SUPERMARKET.search(
                    " ".join((r["name"], r["brand"], r["name_en"]))):
                sm.append(p)
            elif r["kind"] != "shop=supermarket" and g == "snack":
                sm.append(p)
    sm = keep(sm)
    for p in sm:
        p["k"] = "snack" if BRAND_GROUP.get(p["b"]) == "snack" else "supermarket"

    # ---- household goods and variety chains (Japan Home Centre, Daiso, Living Plaza ...): their
    # medicine licences used to put them among pharmacies
    hh = [dict(p, c="household", k="household") for p in drug if p["_group"] == "variety"]
    for r in osm:
        p = osm_place(r, "household", "household")
        if p and BRAND_GROUP.get(p["b"], "") == "variety":
            hh.append(p)

    # ---- pharmacy, medicine shops, health and beauty retail
    ph = [p for p in drug if p["_group"] not in ("convenience", "supermarket", "snack", "variety")]
    for r in osm:
        if r["category"] != "Pharmacy and health/beauty retail":
            continue
        kind = "chinese_medicine" if r["kind"] == "shop=herbalist" else "health_beauty"
        p = osm_place(r, "pharmacy", kind)
        if p and BRAND_GROUP.get(p["b"], "") not in ("convenience", "supermarket", "snack", "variety"):
            ph.append(p)

    # a locator branch without a position takes that of its chain's row at the same premises
    pool = keep(conv) + sm + hh + ph
    for p in place_by_brand(loc_unplaced, pool):
        loc[p["c"]].append(p)
    notes["locators"] = {"rows": loc_rows, "placed_by_brand": collections.Counter(
        p["b"] for p in loc_unplaced if p["lat"] is not None), "unplaced": collections.Counter(
        p["b"] for p in loc_unplaced if p["lat"] is None)}

    stale = collections.Counter()
    cats["convenience"], notes["dropped_convenience"], s1 = finish(loc["convenience"] + conv, ("igeocom", "drugoffice"),
                                                                   loc_brands)
    # A place seen only through FEHD permits stays off the map for a chain the registers list
    # (PARKnSHOP, Fusion, Taste ...): of 25 such Wellcome places, Wellcome's own list holds none
    # (they are second permits of listed branches, placed apart from them), so permits are not
    # counted as a register here.
    cats["supermarket"], notes["dropped_supermarket"], s2 = finish(loc["supermarket"] + sm,
                                                                   SUPERMARKET_REGISTERS, loc_brands)
    cats["household"], notes["dropped_household"], s3 = finish(loc["household"] + hh, ("drugoffice",), loc_brands)
    cats["pharmacy"], notes["dropped_pharmacy"], s4 = finish(ph, ("drugoffice",), loc_brands)
    for c in (s1, s2, s3, s4):
        stale.update(c)
    notes["locators"]["stale"] = stale
    anchors = building_anchors(data.get("units") or [])
    moved, held = [], []
    for key in ("convenience", "supermarket", "household", "pharmacy"):
        m, h = pin_to_buildings(cats[key], anchors)
        moved += m
        held += h
    notes["locators"]["pinned_to_building"] = collections.Counter(p["b"] for p in moved)
    notes["locators"]["held_far"] = sorted(held, key=lambda h: (h[0]["b"], h[0]["a"]))
    return cats, notes, rerouted


def build_malls(ig, ha_rows):
    mall = [ig_place(r, "mall", "mall") for r in ig if r["type"] == "MAL"]
    mall += [ig_place(r, "mall", "department_store") for r in ig if r["type"] == "ROI"]
    mall = keep(mall)
    for p in mall:
        p["b"] = ""
    ha = keep(place("mall", "ha_mall", r["estate_name_en"], r["estate_name_tc"], r["lat"], r["lon"], "ha_malls")
              for r in ha_rows)
    out = dedupe(mall + ha, radius=250)
    for p in out:
        if "ha_malls" in p["_srcs"]:
            p["k"] = "ha_mall"
    return out


# the scraper outputs reference_layers reads (with the store lists and FEHD's licences)
REFERENCE_INPUTS = ("osm", "igeocom", "drugoffice", "csdi_ha_shopping_centres", "csdi_public_markets")


def reference_layers(data):
    """The place layers a FEHD permit may be placed against (hk-catering-scraper/fehd.py permits),
    built the way build() builds them but from everything except the permits: the store lists,
    the registers, OpenStreetMap, FEHD's licences with their published positions, iGeoCom, the
    Housing Authority's shopping centres and FEHD's public markets. Nothing here reads the
    published place layers or any permit position, so the permit step does not depend on its own
    earlier output. `data` holds REFERENCE_INPUTS, "locators" and "fehd" (fehd_latest.csv rows;
    permit rows are left out here). Returns {category: [place]} for convenience, supermarket,
    pharmacy, household, mall and market; positions rounded as the published layers round them."""
    licences = build_fehd([r for r in data["fehd"] if r["source"] != "permit"])
    cats, _notes, _rerouted = build_retail(data, licences)
    cats["lodging"] = keep(ig_place(r, "lodging", "lodging") for r in data["igeocom"] if r["type"] in ("HTL", "YHL", "GHS"))
    cats["mall"] = build_malls(data["igeocom"], data["csdi_ha_shopping_centres"])
    cats["market"], _hawkers = build_markets(data["csdi_public_markets"], data["igeocom"], [])
    for c in ("convenience", "supermarket", "household", "pharmacy"):
        infer_brands(cats[c])
    for items in cats.values():
        for p in items:
            p["lat"], p["lon"] = round(p["lat"], 5), round(p["lon"], 5)
    return cats


def build(data):
    notes = collections.OrderedDict()
    fehd = build_fehd(data["fehd"])

    # ---- food_shop: FEHD food licences and permits, minus supermarket and convenience branches
    food = [p for p in fehd if p["_group"] not in RETAIL_GROUPS]
    notes["food_shop_rerouted"] = len(fehd) - len(food)
    cats, retail_notes, rerouted = build_retail(data, fehd)
    notes.update(retail_notes)
    osm = data["osm"]
    ig = data["igeocom"]

    # ---- food_shop, second pass: a premises holding only permits that is already on the map as a
    # restaurant, a licensed food shop, a convenience store, a supermarket or a pharmacy adds no marker
    refs = unit_refs(data.get("units", []))
    refs += ref_points([p for p in food if not permit_only(p)], "food_shop")
    for c in ("convenience", "supermarket", "pharmacy", "household"):
        refs += ref_points(cats[c], c)
    food, absorbed = absorb_permits(food, refs)
    hidden = [p for p in food if p["k"] in HIDDEN_KINDS]
    cats["food_shop"] = [p for p in food if p["k"] not in HIDDEN_KINDS]
    permit_rows = sum(p.get("_permits", 0) for p in fehd)
    with_licence = sum(p.get("_permits", 0) for p in fehd if not permit_only(p))
    rerouted_po = [p for p in rerouted if permit_only(p)]
    new_retail = collections.Counter()
    for c in ("convenience", "supermarket"):
        for k in cats[c]:
            if k["_srcs"] == {"fehd_permit"}:
                new_retail[c] += k.get("_permits", 0)
    new_food = [p for p in cats["food_shop"] if permit_only(p)]
    notes["permits"] = {
        "placed": permit_rows,
        "with_food_licence": with_licence,
        "absorbed": dict(absorbed),
        "retail_brand_absorbed": sum(p.get("_permits", 0) for p in rerouted_po) - sum(new_retail.values()),
        "retail_brand_new": dict(new_retail),
        "vending_hidden": sum(p.get("_permits", 0) for p in hidden),
        "vending_hidden_places": len(hidden),
        "new_food_markers": len(new_food),
        "new_food_permits": sum(p.get("_permits", 0) for p in new_food),
        "new_food_kinds": dict(collections.Counter(p["k"] for p in new_food)),
    }

    # ---- beauty (OSM only)
    bk = {"shop=hairdresser": "hair", "shop=beauty": "beauty_salon", "shop=massage": "massage"}
    cats["beauty"] = keep(osm_place(r, "beauty", bk[r["kind"]]) for r in osm if r["kind"] in bk)

    # ---- gym: OSM fitness centres, LCSD fitness rooms and sports centres
    gym = keep(osm_place(r, "gym", "gym") for r in osm if r["kind"] == "leisure=fitness_centre")
    rooms = data["csdi_fitness_rooms"]
    room_names = {norm_key(r["NameEN"]) for r in rooms}
    gym += keep(place("gym", "public_fitness", r["NameEN"], r["NameTC"], r["lat"], r["lon"], "lcsd_fitness", "",
                      r["AddressEN"]) for r in rooms)
    gym += keep(place("gym", "sports_centre", r["NameEN"], r["NameTC"], r["lat"], r["lon"], "lcsd_sports", "",
                      r["AddressEN"]) for r in data["csdi_sports_centres"] if norm_key(r["NameEN"]) not in room_names)
    cats["gym"] = gym

    # ---- hotel
    cats["hotel"] = build_hotels(data["csdi_hotels_guesthouses"], ig)

    # ---- school
    cats["school"] = build_schools(data["csdi_schools"], ig)

    # ---- mall
    cats["mall"] = build_malls(ig, data["csdi_ha_shopping_centres"])

    # ---- market
    cats["market"], notes["hawker_pitches"] = build_markets(data["csdi_public_markets"], ig, data["csdi_hawker_licences"])

    # ---- entertainment
    cats["entertainment"] = build_entertainment(data, ig)

    # ---- transit
    cats["transit"] = build_transit(ig)

    # brands inferred from shared names, retail categories only
    inferred = {}
    for c in ("food_shop", "convenience", "supermarket", "household", "pharmacy", "beauty", "gym"):
        for b, n in infer_brands(cats[c]).items():
            inferred["%s: %s" % (c, b)] = n
    notes["inferred_brands"] = inferred
    for items in cats.values():
        for p in items:
            if p["src"] == "fehd_permit":
                p["src"] = "fehd"
    return cats, notes


SUPERMARKET_REGISTERS = ("igeocom", "drugoffice", "fehd")
NOT_SUPERMARKET = re.compile(r"hkbn|香港寬頻|pricerite|實惠|amway|安利", re.I)


def build_hotels(rows, ig):
    acc = collections.defaultdict(list)
    for r in ig:
        if r["type"] in ("HTL", "GHS"):
            for k in (norm_key(r["name_en"]), norm_key(r["name_zh"])):
                if k:
                    acc[k].append(r)
    items = []
    for r in rows:
        kind = ""
        for k in (norm_key(r["NAME_EN"]), norm_key(r["NAME_TC"])):
            for g in acc.get(k, ()):
                if metres(float(r["lat"]), float(r["lon"]), float(g["lat"]), float(g["lon"])) < 300:
                    kind = "hotel" if g["type"] == "HTL" else "guesthouse"
                    break
            if kind:
                break
        if not kind:
            n = (r["NAME_EN"] + " " + r["NAME_TC"]).upper()
            if re.search(r"GUEST\s*HOUSE|HOSTEL|\bINN\b|旅館|賓館|旅舍|民宿|公寓", n):
                kind = "guesthouse"
            elif re.search(r"HOTEL|酒店", n):
                kind = "hotel"
            else:
                kind = "guesthouse"
        p = place("hotel", kind, r["NAME_EN"], r["NAME_TC"], r["lat"], r["lon"], "csdi_hotels", "", r["ADDRESS_EN"])
        if p:
            items.append(p)
    # one hotel licensed floor by floor is one place: same name within 60 m
    return _collapse_same_name(items, 60)


def _collapse_same_name(items, radius):
    out = []
    grid = collections.defaultdict(list)
    cell = radius / 111320.0
    for it in items:
        key = norm_key(it["en"]) or norm_key(it["tc"])
        gx, gy = int(it["lon"] / cell), int(it["lat"] / cell)
        found = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for k in grid.get((gx + dx, gy + dy), ()):
                    if k["_key"] == key and metres(it["lat"], it["lon"], k["lat"], k["lon"]) <= radius:
                        found = k
        if found is None:
            new = dict(it, _key=key)
            out.append(new)
            grid[(gx, gy)].append(new)
    return out


SCHOOL_KINDS = {"KINDERGARTEN": "kindergarten", "PRIMARY": "primary", "SECONDARY": "secondary",
                "POST-SECONDARY": "post_secondary", "OTHERS": "other"}


def build_schools(rows, ig):
    groups = collections.OrderedDict()
    for r in rows:
        level = SCHOOL_KINDS.get(r["SchoolLevelEng"], "other")
        key = (level, norm_key(r["SchoolAddressEng"]) or norm_key(r["SchoolAddressChi"]))
        groups.setdefault(key, []).append(r)
    items = []
    for (level, _), rs in groups.items():
        # sessions (AM, PM, whole day, evening) of one school: keep the plainest name
        r = sorted(rs, key=lambda x: (len(x["SchoolNameEng"]), x["SchoolNameEng"]))[0]
        p = place("school", level, r["SchoolNameEng"], r["SchoolNameChi"], r["lat"], r["lon"], "csdi_schools", "",
                  r["SchoolAddressEng"] or r["SchoolAddressChi"])
        if p:
            items.append(p)
    # universities, colleges and vocational institutes are thin in the EDB list
    post = keep(place("school", "post_secondary", r["name_en"], r["name_zh"], r["lat"], r["lon"], "igeocom", "",
                      r["address_en"] or r["address_zh"]) for r in ig if r["type"] in ("TEI", "VTI"))
    edb_post = [p for p in items if p["k"] == "post_secondary"]
    rest = [p for p in items if p["k"] != "post_secondary"]
    merged = dedupe(edb_post + post, radius=300)
    return rest + merged


def build_markets(rows, ig, hawkers):
    items = []
    for r in rows:
        kind = "cooked_food" if "COOKED FOOD" in r["NAME_EN"].upper() else "public_market"
        p = place("market", kind, r["NAME_EN"], r["NAME_TC"], r["lat"], r["lon"], "csdi_markets", "", r["ADDRESS_EN"])
        if p:
            items.append(p)
    kinds = {"MKT": "other_market", "CFS": "cooked_food", "WMT": "wholesale", "BAZ": "bazaar"}
    extra = keep(place("market", kinds[r["type"]], r["name_en"], r["name_zh"], r["lat"], r["lon"], "igeocom", "",
                       r["address_en"] or r["address_zh"]) for r in ig if r["type"] in kinds)
    # an iGeoCom market near a listed public market of the same kind is the same market
    out = list(items)
    for p in extra:
        if any(q["k"] in (p["k"], "public_market", "cooked_food") and
               metres(p["lat"], p["lon"], q["lat"], q["lon"]) < 120 for q in items):
            continue
        out.append(p)
    # hawker pitches: 4,625 single points would bury the markets, so one point per street
    by_street = collections.defaultdict(list)
    for r in hawkers:
        lat, lon = fnum(r["lat"]), fnum(r["lon"])
        if lat is None:
            continue
        by_street[(r["SEARCH02_EN"], r["SEARCH04_EN"])].append(r)
    groups = []
    for (_district, _street), rs in sorted(by_street.items()):
        for cluster in _clusters(rs, 250):
            if len(cluster) < 5:
                continue
            groups.append(cluster)
    for cl in groups:
        lat = sorted(float(r["lat"]) for r in cl)[len(cl) // 2]
        lon = sorted(float(r["lon"]) for r in cl)[len(cl) // 2]
        street_en = clean_name(cl[0]["SEARCH04_EN"])
        street_tc = cl[0]["SEARCH04_TC"]
        classes = collections.Counter(r["SEARCH03_EN"] for r in cl)
        food = classes.get("COOKED FOOD OR LIGHT REFRESHMENT", 0)
        a = "%d fixed hawker pitches%s" % (len(cl), ", %d selling cooked food" % food if food else "")
        p = place("market", "hawker", "%s hawker pitches" % street_en, "%s小販攤位" % street_tc if street_tc else "",
                  lat, lon, "csdi_hawkers", "", a)
        if p:
            p["a"] = a
            out.append(p)
    return out, {"pitches": len(hawkers), "groups": len(groups),
                 "pitches_in_groups": sum(len(c) for c in groups)}


def _clusters(rows, radius):
    """Single-link clusters of rows within `radius` metres."""
    rows = list(rows)
    seen = [False] * len(rows)
    out = []
    for i in range(len(rows)):
        if seen[i]:
            continue
        seen[i] = True
        stack, cl = [i], []
        while stack:
            j = stack.pop()
            cl.append(rows[j])
            for k in range(len(rows)):
                if not seen[k] and metres(float(rows[j]["lat"]), float(rows[j]["lon"]),
                                          float(rows[k]["lat"]), float(rows[k]["lon"])) <= radius:
                    seen[k] = True
                    stack.append(k)
        out.append(cl)
    return out


def build_entertainment(data, ig):
    out = []
    cinemas = []
    for r in data["csdi_cinemas"]:
        bits = []
        if r["No_Screen"].strip().isdigit():
            bits.append("%s screen%s" % (r["No_Screen"].strip(), "" if r["No_Screen"].strip() == "1" else "s"))
        if r["No_Seat"].strip().isdigit():
            bits.append("%s seats" % r["No_Seat"].strip())
        p = place("entertainment", "cinema", r["Name_EN"], r["Name_TC"], r["lat"], r["lon"], "csdi_cinemas", "",
                  r["Address_EN"])
        if p:
            if bits:
                p["a"] = "%s · %s" % (", ".join(bits), p["a"]) if p["a"] else ", ".join(bits)
            cinemas.append(p)
    out += cinemas
    trade_kinds = {"PE": "public_entertainment", "PC": "theatre", "KE": "karaoke", "TC": "bathhouse"}
    karaoke = keep(place("entertainment", "karaoke", r["NAME_EN"], r["NAME_TC"], r["lat"], r["lon"], "csdi_karaoke",
                         "", r["ADDRESS_EN"]) for r in data["csdi_karaoke"])
    trade = []
    for r in data["csdi_trade_licences"]:
        k = trade_kinds.get(r["NSEARCH02_EN"])
        if not k:
            continue
        p = place("entertainment", k, r["NSEARCH03_EN"], r["NSEARCH03_TC"], r["lat"], r["lon"], "fehd_trade", "",
                  r["ADDRESS_EN"])
        if not p:
            continue
        if k == "theatre" and any(metres(p["lat"], p["lon"], c["lat"], c["lon"]) < 150 for c in cinemas):
            continue  # the cinema list already has it, with screens and seats
        if k == "bathhouse" and not (p["en"] or p["tc"]):
            p["en"], p["tc"] = "Bathhouse", "浴室"
        trade.append(p)
    out += dedupe(karaoke + [p for p in trade if p["k"] == "karaoke"], radius=40)
    out += [p for p in trade if p["k"] != "karaoke"]
    out += keep(place("entertainment", "club", r["NAME_EN"], r["NAME_TC"], r["lat"], r["lon"], "csdi_clubs", "",
                      r["ADDRESS_EN"]) for r in data["csdi_clubs"])
    out += keep(place("entertainment", "performing_arts", r["name_en"], r["name_zh"], r["lat"], r["lon"], "igeocom",
                      "", r["address_en"] or r["address_zh"]) for r in ig if r["type"] == "PFM")
    return out


TRANSIT_KINDS = {"RSN": "station", "HSN": "station", "MTA": "exit", "HSA": "exit", "LRA": "light_rail",
                 "PTA": "station", "BUS": "bus", "MIN": "minibus", "FER": "ferry", "FET": "ferry"}


def transit_name(name):
    n = re.sub(r"^Mass Transit Railway\s+", "MTR ", name or "")
    n = re.sub(r"\s*-\s*([A-Z]\d?)\s+(Exit|Access)$", r" Exit \1", n)
    n = re.sub(r"^LR\s*-\s*", "Light Rail ", n)
    return n


def build_transit(ig):
    out = []
    for r in ig:
        k = TRANSIT_KINDS.get(r["type"])
        if not k:
            continue
        en = transit_name(r["name_en"])
        tc = re.sub(r"^香港鐵路", "港鐵", r["name_zh"] or "")
        tc = re.sub(r"^輕鐵－", "輕鐵", tc)
        a = r["address_en"] if k in ("bus", "minibus") and norm_key(r["address_en"]) != norm_key(r["name_en"]) else ""
        p = place("transit", k, en, tc, r["lat"], r["lon"], "igeocom", "", a)
        if p:
            out.append(p)
    return out


# --------------------------------------------------------------------------- liquor

def liquor_unit_ids(fehd_rows):
    """Unit ids whose restaurant licence shares premises with a liquor licence in force.

    A liquor licence is tied to a restaurant licence only when both have the same
    published position and the same name (Chinese or English); the restaurant licence
    is then looked up in web/public/data/units/<id>.json. Returns None when the unit
    files are not there.
    """
    if not os.path.isdir(UNITS_DIR):
        return None
    lic_to_unit = {}
    for fn in os.listdir(UNITS_DIR):
        if not fn.endswith(".json"):
            continue
        try:
            with open(os.path.join(UNITS_DIR, fn), encoding="utf-8") as fh:
                u = json.load(fh)
        except (OSError, ValueError):
            continue
        uid = int(fn[:-5]) if fn[:-5].isdigit() else None
        if uid is None:
            continue
        for sh in u.get("sign_histories", []):
            for lic in sh.get("licences", []):
                lic_to_unit[lic.get("licno")] = uid
    rest = collections.defaultdict(list)
    for r in fehd_rows:
        if r["source"] == "restaurant" and r["lat"]:
            rest[(r["lat"], r["lon"])].append(r)
    liquor = [r for r in fehd_rows if r["source"] == "liquor"]
    ids = set()
    tied = 0
    for r in liquor:
        names = {norm_key(r["name_en"]), norm_key(r["name_tc"])} - {""}
        for x in rest.get((r["lat"], r["lon"]), ()) if r["lat"] else ():
            if names & ({norm_key(x["name_en"]), norm_key(x["name_tc"])} - {""}) and x["licence_no"] in lic_to_unit:
                ids.add(lic_to_unit[x["licence_no"]])
                tied += 1
                break
    return {"liquor_licences": len(liquor), "tied": tied, "ids": sorted(ids)}


# --------------------------------------------------------------------------- output

CATEGORIES = [  # key, label, kinds (key, label)
    ("food_shop", "Food shops", [(k, l) for k, l, _ in FOOD_KINDS]),
    ("convenience", "Convenience stores", [("convenience", "Convenience store")]),
    ("supermarket", "Supermarkets", [("supermarket", "Supermarket"), ("snack", "Snack and grocery chain")]),
    ("pharmacy", "Pharmacies and health and beauty",
     [("pharmacy", "Pharmacy"), ("medicine_shop", "Medicine shop"), ("health_beauty", "Health and beauty shop"),
      ("chinese_medicine", "Chinese medicine shop")]),
    ("household", "Household and variety stores", [("household", "Household goods and variety store")]),
    ("beauty", "Hair and beauty", [("hair", "Hair salon"), ("beauty_salon", "Beauty salon"), ("massage", "Massage")]),
    ("gym", "Gyms", [("gym", "Gym"), ("public_fitness", "Public fitness room"), ("sports_centre", "Sports centre")]),
    ("hotel", "Hotels", [("hotel", "Hotel"), ("guesthouse", "Guesthouse")]),
    ("school", "Schools", [("kindergarten", "Kindergarten"), ("primary", "Primary school"),
                           ("secondary", "Secondary school"), ("post_secondary", "Post-secondary"),
                           ("other", "Tutoring and other private school")]),
    ("mall", "Malls", [("mall", "Shopping centre"), ("department_store", "Department store"),
                       ("ha_mall", "Housing Authority shopping centre")]),
    ("market", "Markets", [("public_market", "Public market"), ("cooked_food", "Cooked food centre"),
                           ("other_market", "Other market"), ("wholesale", "Wholesale market"),
                           ("bazaar", "Bazaar"), ("hawker", "Hawker pitches (by street)")]),
    ("entertainment", "Entertainment",
     [("cinema", "Cinema"), ("theatre", "Theatre or other cinema"), ("karaoke", "Karaoke"),
      ("public_entertainment", "Amusement and entertainment venue"), ("club", "Licensed club"),
      ("bathhouse", "Bathhouse"), ("performing_arts", "Performing arts venue")]),
    ("transit", "Transport", [("station", "Railway station"), ("exit", "Station exit"),
                              ("light_rail", "Light rail stop"), ("bus", "Bus terminus"),
                              ("minibus", "Green minibus terminus"), ("ferry", "Ferry pier")]),
]

PARTIAL = {
    "beauty": "No government list of hair and beauty salons exists; these are the ones mapped on "
              "OpenStreetMap, which is far from complete.",
    "gym": "No government list of private gyms exists; private gyms here are the ones mapped on "
           "OpenStreetMap, which is far from complete.",
    "pharmacy": None,
}

SOURCE_NAMES = {
    "fehd": "FEHD food licences and permits",
    "fehd_trade": "FEHD trade licences",
    "osm": "OpenStreetMap",
    "igeocom": "Lands Department iGeoCom",
    "drugoffice": "Drug Office register of medicine sellers",
    "csdi_hotels": "Home Affairs Department licensed hotels and guesthouses",
    "csdi_schools": "Education Bureau registered schools",
    "csdi_markets": "FEHD public markets",
    "csdi_hawkers": "FEHD hawker licences",
    "csdi_cinemas": "Cinemas list (Culture, Sports and Tourism Bureau)",
    "csdi_karaoke": "Home Affairs Department karaoke establishments",
    "csdi_clubs": "Home Affairs Department licensed clubs",
    "lcsd_fitness": "LCSD fitness rooms",
    "lcsd_sports": "LCSD sports centres",
    "ha_malls": "Housing Authority shopping centres",
    "loc_7eleven": "7-Eleven store list (7-eleven.com.hk)",
    "loc_circle_k": "Circle K store list (circlek.hk)",
    "loc_wellcome": "Wellcome store list (wellcome.com.hk)",
    "loc_market_place": "Market Place store list (marketplacehk.com)",
    "loc_best_mart": "Best Mart 360 store list (bestmart360.com)",
    "loc_759": "759 Store store list (759store.com)",
    "loc_aeon": "AEON store list (aeonstores.com.hk)",
    "loc_yata": "YATA store list (yata.hk)",
    "loc_ds": "DS Groceries store list (dsgroceries.com)",
    "loc_kai_bo": "Kai Bo store list (kaibo.com.hk)",
}


def source_dates(data):
    """Date each source was published (where the file says) or collected."""
    def col(rows, name):
        vals = sorted({r.get(name, "") for r in rows} - {""})
        return vals[-1] if vals else ""
    d = {
        "fehd": col(data["fehd"], "list_date"),
        "osm": col(data["osm"], "collected"),
        "igeocom": col(data["igeocom"], "data_date"),
        "drugoffice": col(data["drugoffice"], "list_date"),
    }
    csdi = {"fehd_trade": "trade_licences", "csdi_hotels": "hotels_guesthouses", "csdi_schools": "schools",
            "csdi_markets": "public_markets", "csdi_hawkers": "hawker_licences", "csdi_cinemas": "cinemas",
            "csdi_karaoke": "karaoke", "csdi_clubs": "clubs", "lcsd_fitness": "fitness_rooms",
            "lcsd_sports": "sports_centres", "ha_malls": "ha_shopping_centres"}
    for key, name in csdi.items():
        d[key] = col(data["csdi_" + name], "collected")
    for chain, rows in data.get("locators", {}).items():
        d[LOCATORS[chain]] = col(rows, "collected")
    return d


def feature(p):
    props = {"c": p["c"], "k": p["k"], "en": p["en"], "tc": p["tc"]}
    if p.get("b"):
        props["b"] = p["b"]
    if p.get("a"):
        props["a"] = p["a"]
    props["src"] = p["src"]
    return {"type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(p["lon"], 5), round(p["lat"], 5)]},
            "properties": props}


def write_json(path, obj):
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)
    return len(text.encode("utf-8"))


def main():
    check_inputs()
    data = {k: read_csv(k) for k in INPUTS}
    data["units"] = read_units()
    data["locators"] = read_locators()
    missing = [c for c in LOCATORS if c not in data["locators"]]
    if missing:
        print("places.py: no store list for %s (cd hk-places-scraper && python3 locators.py); their branches "
              "come from the registers" % ", ".join(missing))
    cats, notes = build(data)
    dates = source_dates(data)
    os.makedirs(OUT_DIR, exist_ok=True)

    index = []
    report = []
    for key, label, kinds in CATEGORIES:
        items = cats[key]
        for p in items:
            if p["c"] != key:
                p["c"] = key
        items.sort(key=lambda p: (p["k"], p["en"], p["tc"], round(p["lon"], 5), round(p["lat"], 5), p["src"]))
        counts = collections.Counter(p["k"] for p in items)
        unknown = set(counts) - {k for k, _ in kinds}
        if unknown:
            sys.exit("places.py: category %s has kinds without a label: %s" % (key, sorted(unknown)))
        fc = {"type": "FeatureCollection", "features": [feature(p) for p in items]}
        size = write_json(os.path.join(OUT_DIR, key + ".geojson"), fc)
        # every source with a row in a place counts (a chain's branch shows its store list as its source
        # and may take its position from a register)
        srcs = sorted({"fehd" if s == "fehd_permit" else s for p in items for s in p.get("_srcs") or {p["src"]}})
        entry = {"key": key, "label": label,
                 "kinds": [{"key": k, "label": l, "n": counts[k]} for k, l in kinds if counts[k]],
                 "n": len(items),
                 "sources": [{"key": s, "name": SOURCE_NAMES[s], "date": dates.get(s, "")} for s in srcs]}
        if PARTIAL.get(key):
            entry["partial"] = PARTIAL[key]
        index.append(entry)
        report.append((key, len(items), dict(counts), size))
    write_json(os.path.join(OUT_DIR, "index.json"), {"categories": index})

    # Keep the retail tools' current network in step with the canonical layers.
    from retail_brands import generate as generate_retail_brands
    generate_retail_brands()

    liquor = liquor_unit_ids(data["fehd"])
    liquor_path = os.path.join(OUT_DIR, "liquor_ids.json")
    if liquor and liquor["ids"]:
        write_json(liquor_path, {"generated": dates["fehd"], "source": "fehd", **liquor})
    elif os.path.exists(liquor_path):
        os.remove(liquor_path)

    # ---- report
    print("places written to %s" % os.path.relpath(OUT_DIR, ROOT))
    for key, n, counts, size in report:
        print("  %-14s %6d  %7.0f KB  %s" % (key, n, size / 1024, ", ".join("%s %d" % kv for kv in sorted(counts.items()))))
    brands = collections.Counter()
    for c in ("food_shop", "convenience", "supermarket", "household", "pharmacy", "beauty", "gym"):
        for p in cats[c]:
            if p.get("b"):
                brands[p["b"]] += 1
    print("top brands:")
    for b, n in brands.most_common(40):
        print("  %5d  %s" % (n, b))
    lc = notes["locators"]
    if lc["rows"]:
        print("store lists: brand, branches listed, on the map, placed from a register row at the same premises, "
              "not placed, places of the brand no longer listed (dropped)")
        for b, n in sorted(lc["rows"].items(), key=lambda kv: -kv[1]):
            print("  %-26s %5d %5d %4d %4d %4d" % (b, n, brands[b], lc["placed_by_brand"][b], lc["unplaced"][b],
                                                  lc["stale"][b]))
        pinned = lc.get("pinned_to_building") or {}
        print("store-list pins moved to the building their address names (over 300 m off): %d (%s)"
              % (sum(pinned.values()), ", ".join("%s %d" % kv for kv in pinned.most_common())))
        held = lc.get("held_far") or []
        print("store-list pins over 1 km from the building their address names, left for a person to check: %d"
              % len(held))
        for p, d, (lat, lon) in held:
            print("  %-22s %6d m  pin %.5f,%.5f  building %.5f,%.5f  %s"
                  % (p["b"], d, p["lat"], p["lon"], lat, lon, p["a"][:70]))
    for c in ("convenience", "supermarket", "household", "pharmacy"):
        d = notes["dropped_" + c]
        print("%s: dropped %d places seen only in OSM or a food licence, of chains the registers list: %s"
              % (c, sum(d.values()), ", ".join("%s %d" % kv for kv in d.most_common(8))))
    print("food licences moved to convenience/supermarket: %d" % notes["food_shop_rerouted"])
    pm = notes["permits"]
    print("permits with a position: %d; at a premises with a food licence: %d; absorbed by an existing place "
          "within %d m: %s; branded convenience/supermarket permits merged or dropped: %d, new markers there: %s; "
          "vending-machine-only premises not shown: %d (%d permits); new food shop markers: %d (%d permits) %s"
          % (pm["placed"], pm["with_food_licence"], DEDUP_METRES, pm["absorbed"], pm["retail_brand_absorbed"],
             pm["retail_brand_new"], pm["vending_hidden_places"], pm["vending_hidden"], pm["new_food_markers"],
             pm["new_food_permits"], pm["new_food_kinds"]))
    hp = notes["hawker_pitches"]
    print("hawker pitches: %d, shown as %d street groups covering %d pitches"
          % (hp["pitches"], hp["groups"], hp["pitches_in_groups"]))
    if liquor:
        print("liquor licences tied to units: %d of %d (%d units)" % (liquor["tied"], liquor["liquor_licences"],
                                                                    len(liquor["ids"])))


if __name__ == "__main__":
    main()
