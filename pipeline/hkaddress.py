"""Read Hong Kong written addresses well enough to tell whether two name one premises.

Used by hk-catering-scraper/fehd.py (to give FEHD permits a position) and by
pipeline/places.py (so a permit at a premises already on the map adds no second marker).

    parse("SHOP NO. 18, G/F, KIN FAI BUILDING, 69 FUNG CHEUNG ROAD, YUEN LONG", "新界元朗鳳翔路 69 號 建輝大廈地下18號舖位")

gives the building keys (street and number, Chinese street and number, building or
estate name), the shop identifiers and the floors. Two addresses are in the same
building when they share a building key; they are the same premises when, in addition,
they share a shop identifier (or neither names a shop and they name the same floor).

Python 3.9 standard library only.
"""
import re

ABBREV = [
    (r"\bBLDGS?\b\.?", "BUILDING"), (r"\bST\b\.?", "STREET"), (r"\bRD\b\.?", "ROAD"), (r"\bCTR\b\.?", "CENTRE"),
    (r"\bCENTER\b", "CENTRE"), (r"\bEST\b\.?", "ESTATE"), (r"\bMANS\b\.?", "MANSION"), (r"\bGDNS?\b\.?", "GARDEN"),
    (r"\bGARDENS\b", "GARDEN"), (r"\bAVE\b\.?", "AVENUE"), (r"\bHSE\b\.?", "HOUSE"), (r"\bCOML\b\.?", "COMMERCIAL"),
    (r"\bIND\b\.?", "INDUSTRIAL"), (r"\bBLK\b\.?", "BLOCK"), (r"\bCT\b\.?", "COURT"), (r"\bSQ\b\.?", "SQUARE"),
    (r"\bTER\b\.?", "TERRACE"), (r"\bMANSIONS\b", "MANSION"), (r"\bSHOPPING CENTRE\b", "SHOPPING CENTRE"),
]
FLOOR_WORDS = [
    (r"\bLOWER\s+GROUND\s+FLOOR\b|\bL\.?\s*G\.?\s*/\s*F\b\.?", " LGF "),
    (r"\bUPPER\s+GROUND\s+FLOOR\b|\bU\.?\s*G\.?\s*/\s*F\b\.?", " UGF "),
    (r"\bGROUND\s+FLOOR\b|\bG\s*/\s*F\b\.?|\bG/F\.?", " GF "),
    (r"\bMEZZANINE\s+FLOOR\b|\bM\s*/\s*F\b\.?", " MF "),
    (r"\bCOCKLOFT\b|\bC\s*/\s*L\b\.?", " CL "),
    (r"\bBASEMENT\b(?:\s+(\d))?|\bB(\d?)\s*/\s*F\b\.?", r" B\1\2F "),
    (r"\b(\d+)(?:ST|ND|RD|TH)?\s*/\s*F\b\.?", r" \1F "),
    (r"\b(\d+)(?:ST|ND|RD|TH)\s+FLOOR\b", r" \1F "),
    (r"\bFIRST\s+FLOOR\b", " 1F "), (r"\bSECOND\s+FLOOR\b", " 2F "), (r"\bTHIRD\s+FLOOR\b", " 3F "),
    (r"\bFOURTH\s+FLOOR\b", " 4F "), (r"\bFIFTH\s+FLOOR\b", " 5F "), (r"\bROOF\b|\bR\s*/\s*F\b\.?", " RF "),
    (r"\bLEVEL\s+(\d+)\b", r" \1F "),
]
FLOOR_TOKEN = re.compile(r"^(?:LGF|UGF|GF|MF|CL|RF|B\d?F|\d+F)$")
STREET_WORDS = ("STREET", "ROAD", "AVENUE", "LANE", "TERRACE", "PATH", "DRIVE", "CIRCUIT", "CRESCENT", "PLACE",
                "WAY", "HIGHWAY", "BOULEVARD", "RISE", "PROMENADE", "PRAYA", "BAZAAR", "INTERCHANGE")
STREET_RE = re.compile(r"\b(?:%s)\b" % "|".join(STREET_WORDS))
BUILDING_WORDS = ("BUILDING", "MANSION", "HOUSE", "CENTRE", "PLAZA", "COURT", "ESTATE", "GARDEN", "ARCADE", "MALL",
                  "TOWER", "SQUARE", "MARKET", "COMPLEX", "VILLA", "TERMINAL", "STATION", "HALL", "LAU", "CITY",
                  "PARK", "HEIGHTS", "PAVILION", "CHAMBERS", "HOSPITAL", "SCHOOL", "COLLEGE", "UNIVERSITY", "PIER",
                  "TERRACE", "LANDMARK", "PLACE", "GALLERIA", "WALK", "SHOPPING", "COMMERCIAL", "INDUSTRIAL")
BUILDING_RE = re.compile(r"\b(?:%s)\b" % "|".join(BUILDING_WORDS))
SHOP_RE = re.compile(r"\b(?:SHOPS?|UNITS?|STALLS?|KIOSKS?|ROOMS?|RMS?|FLATS?|WORKSHOPS?|SPACE|SITE|CUBICLES?|"
                     r"PREMISES|LICENCE AREA|LOTS?)\b|^\s*NOS?\b\.?\s*[A-Z]?\d")
# words that can sit in a shop part without being an identifier
SHOP_NOISE = re.compile(r"\b(?:SHOPS?|UNITS?|STALLS?|KIOSKS?|ROOMS?|RMS?|FLATS?|WORKSHOPS?|SPACE|SITE|CUBICLES?|"
                        r"PREMISES|LICENCE|AREA|NOS?|NUMBERS?|NUMBER|PORTION|PART|PT|PTN|OF|ON|THE|AND|IN|AT|"
                        r"WHOLE|ENTIRE|FLOOR|LEVEL|LOTS?|TO|ALSO|KNOWN|AS)\b\.?")
PLACE_NAMES = {  # locality segments that are not building names
    "HONG KONG", "KOWLOON", "NEW TERRITORIES", "NT", "N T", "KLN", "HK", "LANTAU ISLAND", "LANTAU",
}
CJK = "㐀-鿿豈-﫿"
TC_STREET = re.compile(r"([%s]{1,6}?(?:大道[東西中南北]?|街|道|路|里|徑|巷|坊|圍|臺|台|廣場|園|圃|涌))"
                       r"(?:第?)(\d+[A-Z]?(?:\s*[-－至及和、,]\s*\d+[A-Z]?)*)號" % CJK)
TC_NAME_SUFFIX = re.compile(r"([%s]{2,8}?(?:大廈|大樓|中心|廣場|商場|花園|邨|苑|樓|閣|樓宇|大厦|城|坊|居|軒|台|臺|灣|園))" % CJK)


def _norm(text):
    t = (text or "").upper().replace("，", ",").replace("．", ".").replace("　", " ").replace("’", "'")
    t = re.sub(r"[\(（\[][^\)）\]]*[\)）\]]", " ", t)      # brackets: "(PORTION)", "(ALSO KNOWN AS ...)"
    for pat, rep in FLOOR_WORDS:
        t = re.sub(pat, rep, t)
    for pat, rep in ABBREV:
        t = re.sub(pat, rep, t)
    t = re.sub(r"\bNOS?\s*\.\s*", "NO ", t)
    t = re.sub(r"[^A-Z0-9,'&/\- ]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def _expand(numbers):
    """'57-87' -> 57..87; '286 AND 288' -> 286, 288; '1A-1F' -> 1A, 1F. Strings, at most 40 per range."""
    out = set()
    toks = re.findall(r"\d+[A-Z]?|-|TO|至", numbers)
    prev = None
    rng = False
    for t in toks:
        if t in ("-", "TO", "至"):
            rng = prev is not None
            continue
        if rng and prev and prev.isdigit() and t.isdigit() and 0 < int(t) - int(prev) <= 40:
            out.update(str(n) for n in range(int(prev), int(t) + 1))
        out.add(t)
        prev, rng = t, False
    return out


def _shop_ids(seg):
    s = SHOP_NOISE.sub(" ", seg)
    s = re.sub(r"\b(?:LGF|UGF|GF|MF|CL|RF|B\d?F|\d+F)\b", " ", s)
    ids = set()
    for a, b in re.findall(r"\b([A-Z]{0,3}\d+[A-Z]?)\s*-\s*([A-Z]{0,3}\d+[A-Z]?)\b", s):
        pa, na = re.match(r"([A-Z]*)(\d+)", a).groups()
        pb, nb = re.match(r"([A-Z]*)(\d+)", b).groups()
        if pa == pb and 0 < int(nb) - int(na) <= 40 and a[-1].isdigit() and b[-1].isdigit():
            ids.update("%s%d" % (pa, n) for n in range(int(na), int(nb) + 1))
    ids.update(re.findall(r"\b[A-Z]{0,3}\d+[A-Z]?\b|\b[A-Z]\b", s))
    return {i.lstrip("0") or "0" for i in ids}


SHOP_WORD = re.compile(SHOP_RE.pattern.split("|^")[0])
NUMBERS = re.compile(r"(?:NO )?[\dA-Z]{0,4}\d[\dA-Z]*(?:\s*(?:-|&|AND|TO)\s*[\dA-Z]*\d[\dA-Z]*)*")


def segments(en):
    """The comma parts of an English address, each tagged 'floor', 'shop', 'numbers'
    (house numbers waiting for their street), 'street' (with its numbers), 'name' or 'other'."""
    out = []
    for seg in _norm(en).split(","):
        seg = seg.strip(" -&")
        if not seg:
            continue
        toks = seg.split()
        floors = [t for t in toks if FLOOR_TOKEN.match(t)]
        rest = " ".join(t for t in toks if not FLOOR_TOKEN.match(t)).strip(" -&")
        prev = out[-1][0] if out else ""
        if not rest:
            out.append(("floor", seg, floors))
        elif NUMBERS.fullmatch(rest) and not SHOP_WORD.search(rest):
            # "SHOP A2, A3 & A4": more shops; "1A-1F, 1, 3, SHIU CHE KWUN STREET": numbers before a street
            out.append(("shop" if prev == "shop" else "numbers", rest, floors))
        else:
            m = re.match(r"^(?:NO )?(\d+[A-Z]?(?:\s*(?:-|&|AND|TO)\s*\d+[A-Z]?)*)\s+(.+)$", rest)
            if m and STREET_RE.search(m.group(2)) and not SHOP_WORD.search(m.group(2)):
                out.append(("street", rest, floors))
            elif SHOP_RE.search(rest):
                out.append(("shop", rest, floors))
            elif STREET_RE.search(rest) and not BUILDING_RE.search(rest):
                out.append(("street", rest, floors))
            elif BUILDING_RE.search(rest) and rest not in PLACE_NAMES:
                out.append(("name", rest, floors))
            else:
                out.append(("other", rest, floors))
    # "G19, Ground Floor, One Sky Mall": a leading unit code before a floor
    # identifies the shop. A street number before a street still belongs to it.
    if (len(out) >= 2 and out[0][0] == "numbers" and out[1][0] == "floor"
            and re.fullmatch(r"[A-Z]{1,3}\d+[A-Z]?", out[0][1])):
        out[0] = ("shop", out[0][1], out[0][2])
    return out


def parse(en, tc=""):
    """Building keys, shop identifiers and floors of one written address (English and/or Chinese)."""
    keys, shops, floors, streets, names = set(), set(), set(), set(), set()
    pending = set()
    for kind, text, fl in segments(en):
        floors.update(fl)
        if kind == "numbers":
            pending |= _expand(text)
            continue
        if kind == "street":
            m = re.match(r"^(?:NO )?(\d+[A-Z]?(?:\s*(?:-|&|AND|TO)\s*\d+[A-Z]?)*)\s+(.+)$", text)
            street, nums = (m.group(2).strip(), _expand(m.group(1))) if m else (text, set())
            streets.add(street)
            for n in nums | pending:
                keys.add("s:%s:%s" % (street, n))
        elif kind == "shop":
            shops |= _shop_ids(text)
        elif kind == "name":
            name = re.sub(r"[^A-Z0-9]", "", text)
            if len(name) >= 8:
                names.add(name)
                keys.add("n:" + name)
        pending = set()
    t = re.sub(r"\s+", "", (tc or "").upper())
    t = re.sub(r"[（\(][^）\)]*[）\)]", "", t)
    for street, nums in TC_STREET.findall(t):
        for n in _expand(nums):
            keys.add("t:%s:%s" % (street[-3:], n))
    return {"keys": keys, "shops": shops, "floors": floors, "streets": streets, "names": names}


def relation(a, b):
    """'premises' when two parsed addresses name one shop, 'building' when only the
    building is shared, '' otherwise."""
    if not (a["keys"] & b["keys"]):
        return ""
    floors_ok = not a["floors"] or not b["floors"] or bool(a["floors"] & b["floors"])
    if a["shops"] and b["shops"]:
        return "premises" if (a["shops"] & b["shops"]) and floors_ok else "building"
    if not a["shops"] and not b["shops"] and a["floors"] and a["floors"] == b["floors"]:
        return "premises"
    return "building"


def text_key(text):
    return re.sub(r"[\s,.，。、]", "", (text or "").upper())


def same_text(a, b):
    """Same written address once spaces and punctuation are ignored."""
    key = text_key(a)
    return bool(key) and key == text_key(b)


def query_text(en):
    """The address without shop and floor parts, for an address lookup service."""
    return ", ".join(text for kind, text, _ in segments(en) if kind not in ("shop", "floor"))
