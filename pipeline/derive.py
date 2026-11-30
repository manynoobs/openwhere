"""Derive the chain tools' data from the published app files.

    python3 pipeline/derive.py              # after export.py, facilities.py, heat.py, rents.py
    python3 pipeline/derive.py --report     # also print the top brands and their name variants

Reads only web/public/data/ (units.geojson, units/<id>.json, meta.json, facilities.geojson), so
it runs without the raw licence archive. Standard library only. Writes:

  brands.json   restaurant brands (a sign name listed at 3+ shopfronts since 2016)
  areas.json    Hong Kong, FEHD districts and MTR station areas compared
  feed.json     signs first listed / no longer listed, month by month, last 24 months
  units.geojson adds `b` (brand key) and `st` (station-area id) to each feature

The contracts are in docs/chains-spec.md ("Data contracts"). Running it twice gives identical
files.

Brands
------
A sign has an English and a Chinese name (either may be missing, and where only one exists the
licence list repeats it in both columns). Each name is reduced to a key: full-width folded,
accents and case dropped, the branch part removed ("(Mong Kok)", "- 新城市廣場店", "第二分店",
"Olympian City Branch"), legal suffixes ("Limited", "有限公司") and a few words that only say
what kind of place it is ("Restaurant", "餐廳") dropped from the end, then everything but
letters, digits and Chinese characters removed. Keys made only of generic words ("茶餐廳",
"Kitchen", "Cafe", "No record") are dropped.

Every sign links its English key to its Chinese key, and keys linked this way form one brand
(union-find), so "TamJai SamGor" and "譚仔三哥米線" join through the signs that carry both. An
explicit table (ALIASES) joins variants the rules cannot see, and SPLIT stops links that would
join different brands through one odd sign. A brand needs MIN_BRANCHES shopfronts ever.

Each sign history at a unit is cut into runs of signs of the same brand; a run is a branch,
with the months it was first and last listed. Runs of one brand at one unit less than a year
apart are one branch (licence renewals and replacements).
"""
import difflib
import json
import re
import statistics
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "public" / "data"
YEARS = list(range(2016, 2027))
MIN_BRANCHES = 3
STATION_RADIUS = 800  # metres
GONE3_MONTHS = 36  # mirrors heat.py HORIZON
GONE3_MIN = 20
PSF_MIN = 5
FEED_MONTHS = 24
SAME_BRANCH_GAP = 12  # months: runs of one brand at one unit this close are one branch

# ---------------------------------------------------------------- names

PLACEHOLDER = re.compile(
    r"^[\s(\[（]*(no\s*record(\s*found)?|沒有記錄|没有記錄|沒有紀錄|没有紀錄|無記錄|n/?a|nil|none|-+|—+|\.+)[\s)\]）]*$",
    re.I)

# words that only say what kind of place it is; a key made only of these is not a name
GENERIC_EN = {
    "restaurant", "restaurants", "rest", "cafe", "caf", "coffee", "coffeeshop", "kitchen", "bar", "pub",
    "food", "foods", "fastfood", "fast", "shop", "store", "house", "room", "corner", "garden", "palace",
    "the", "and", "of", "by", "co", "company", "ltd", "limited", "hk", "hongkong", "hong", "kong",
    "chinese", "japanese", "korean", "thai", "vietnamese", "western", "italian", "indian", "french",
    "seafood", "noodle", "noodles", "congee", "dessert", "desserts", "bakery", "bistro", "grill",
    "canteen", "eatery", "snack", "snacks", "tea", "teahouse", "dining", "cuisine", "deli",
    "bbq", "hotpot", "hot", "pot", "sushi", "ramen", "pizza", "burger", "steak", "steakhouse",
    "club", "lounge", "hotel", "catering", "court", "foodcourt", "station", "spot", "place",
    "new", "golden", "gold", "star", "lucky", "happy", "good", "best", "fresh", "taste", "tasty",
    "wine", "beer", "lounge", "karaoke", "party", "space", "dim", "sum", "dimsum", "cha", "chaan",
    "teng", "bing", "sutt", "sat", "chiu", "chow", "hakka", "shanghai", "taiwan", "taiwanese",
    "mexican", "spanish", "american", "asian", "fusion", "veggie", "vegetarian", "halal", "group",
    "international", "holdings", "enterprise", "enterprises", "development", "trading", "management",
    "services", "service", "branch", "outlet", "kiosk", "cart", "stall", "hall", "centre", "center",
    "plaza", "mall", "market", "a", "an", "&", "pastry", "juice", "milk", "tea", "bubble", "crepe",
    "table", "chachaanteng", "chachanteng", "chachannteng", "bingsutt", "bingsat", "dai", "pai", "dong",
}
GENERIC_ZH = [
    "有限公司", "公司", "集團", "國際", "餐廳", "餐厅", "茶餐廳", "茶餐厅", "冰室", "冰廳", "餐室", "小館", "酒家", "酒樓",
    "酒楼", "飯店", "食堂", "美食", "小食", "小廚", "廚房", "飯堂", "茶室", "茶樓", "咖啡", "咖啡室", "咖啡店", "咖啡廳",
    "麵家", "麵館", "麵店", "粉麵", "粥店", "粥品", "粥麵", "燒味", "燒臘", "快餐", "快餐店", "火鍋", "海鮮", "甜品",
    "糖水", "壽司", "拉麵", "日本料理", "料理", "居酒屋", "酒吧", "西餐", "西餐廳", "中菜", "中菜館", "潮州", "客家",
    "泰國", "泰式", "越南", "日式", "韓國", "韓式", "台灣", "台式", "上海", "四川", "川菜", "雲南", "米線", "車仔麵",
    "點心", "專門店", "分店", "總店", "店", "館", "屋", "坊", "軒", "閣", "記", "小", "新", "香港", "港式", "美味",
    "食店", "食坊", "美食坊", "茶居", "酒店", "會所", "俱樂部", "卡拉", "卡拉OK", "燒烤", "燒肉", "放題", "麵包", "餅店",
    "餅家", "外賣", "飲食", "食品", "大排檔", "熟食", "熟食中心", "排檔", "小炒", "私房菜", "素食", "齋", "牛腩",
    "雲吞", "魚蛋", "飲品", "茶飲", "珍珠奶茶", "奶茶", "果汁", "雪糕", "麵", "粥", "飯", "餐", "廳", "食",
    "花園", "茶座", "茶廳",
]
# "明記", "Nam Kee": a surname or word plus 記 / Kee names many unrelated shops
COMMON_KEE = re.compile(r"^(?:[㐀-鿿]記|[a-z]{2,6}kee)$")
GENERIC_ZH_SET = set(GENERIC_ZH)
_GENERIC_ZH_RE = re.compile("|".join(sorted(map(re.escape, GENERIC_ZH), key=len, reverse=True)))

# legal and kind-of-place words dropped from the end of a name when something distinctive is left
TAIL_EN = re.compile(
    r"(?:\s+|^)(?:(?:co\.?|company)\s*,?\s*)?(?:limited|ltd\.?)$|(?:\s+)(?:co\.?|company|group|"
    r"restaurants?|rest\.?|branch|shop|outlet|\(?hk\)?|hong kong|h\.k\.)$", re.I)
TAIL_ZH = re.compile(r"(?:有限公司|公司|集團|茶餐廳|茶餐厅|餐廳|餐厅|總店|專門店|快餐店)$")
# branch markers
BRANCH_ZH = re.compile(r"[\s\-–—]*(?:第?[\d一二三四五六七八九十百]+號?)?(?:分店|分行)$")
BRANCH_PART = re.compile(r"(?:店|分店|branch|shop|outlet|store)$", re.I)
CJK = re.compile(r"[㐀-鿿豈-﫿]")
BRACKETS = re.compile(r"[(\[（【「〔][^)\]）】」〕]*[)\]）】」〕]")

# Chinese names of MTR stations (facilities.geojson carries English only)
STATION_TC = {
    "Admiralty": "金鐘", "Airport": "機場", "AsiaWorld-Expo": "博覽館", "Austin": "柯士甸", "Causeway Bay": "銅鑼灣",
    "Central": "中環", "Chai Wan": "柴灣", "Che Kung Temple": "車公廟", "Cheung Sha Wan": "長沙灣", "Choi Hung": "彩虹",
    "City One": "第一城", "Diamond Hill": "鑽石山", "Disneyland Resort": "迪士尼", "East Tsim Sha Tsui": "尖東",
    "Exhibition Centre": "會展", "Fanling": "粉嶺", "Fo Tan": "火炭", "Fortress Hill": "炮台山", "HKU": "香港大學",
    "Hang Hau": "坑口", "Heng Fa Chuen": "杏花邨", "Heng On": "恆安", "Hin Keng": "顯徑", "Ho Man Tin": "何文田",
    "Hong Kong": "香港", "Hung Hom": "紅磡", "Jordan": "佐敦", "Kai Tak": "啟德", "Kam Sheung Road": "錦上路",
    "Kennedy Town": "堅尼地城", "Kowloon Bay": "九龍灣", "Kowloon Tong": "九龍塘", "Kowloon": "九龍", "Kwai Fong": "葵芳",
    "Kwai Hing": "葵興", "Kwun Tong": "觀塘", "LOHAS Park": "康城", "Lai Chi Kok": "荔枝角", "Lai King": "荔景",
    "Lam Tin": "藍田", "Lei Tung": "利東", "Lo Wu": "羅湖", "Lok Fu": "樂富", "Lok Ma Chau": "落馬洲", "Long Ping": "朗屏",
    "Ma On Shan": "馬鞍山", "Mei Foo": "美孚", "Mong Kok East": "旺角東", "Mong Kok": "旺角", "Nam Cheong": "南昌",
    "Ngau Tau Kok": "牛頭角", "North Point": "北角", "Ocean Park": "海洋公園", "Olympic": "奧運", "Po Lam": "寶琳",
    "Prince Edward": "太子", "Quarry Bay": "鰂魚涌", "Racecourse": "馬場", "Sai Wan Ho": "西灣河", "Sai Ying Pun": "西營盤",
    "Sha Tin Wai": "沙田圍", "Sha Tin": "沙田", "Sham Shui Po": "深水埗", "Shau Kei Wan": "筲箕灣", "Shek Kip Mei": "石硤尾",
    "Shek Mun": "石門", "Sheung Shui": "上水", "Sheung Wan": "上環", "Siu Hong": "兆康", "South Horizons": "海怡半島",
    "Sung Wong Toi": "宋皇臺", "Sunny Bay": "欣澳", "Tai Koo": "太古", "Tai Po Market": "大埔墟", "Tai Shui Hang": "大水坑",
    "Tai Wai": "大圍", "Tai Wo Hau": "大窩口", "Tai Wo": "太和", "Tin Hau": "天后", "Tin Shui Wai": "天水圍",
    "Tiu Keng Leng": "調景嶺", "To Kwa Wan": "土瓜灣", "Tseung Kwan O": "將軍澳", "Tsim Sha Tsui": "尖沙咀",
    "Tsing Yi": "青衣", "Tsuen Wan West": "荃灣西", "Tsuen Wan": "荃灣", "Tuen Mun": "屯門", "Tung Chung": "東涌",
    "University": "大學", "Wan Chai": "灣仔", "Whampoa": "黃埔", "Wong Chuk Hang": "黃竹坑", "Wong Tai Sin": "黃大仙",
    "Wu Kai Sha": "烏溪沙", "Yau Ma Tei": "油麻地", "Yau Tong": "油塘", "Yuen Long": "元朗",
}
DISTRICT_TC = {
    "18": "中西區", "12": "灣仔", "11": "東區", "15": "南區", "17": "離島", "61": "油尖", "62": "旺角", "63": "深水埗",
    "52": "九龍城", "53": "黃大仙", "51": "觀塘", "91": "葵青", "92": "荃灣", "93": "屯門", "94": "元朗", "96": "北區",
    "95": "大埔", "97": "沙田", "98": "西貢",
}
# other place names shops add to their sign ("Sushiro Wo Che", "壽司郎屯門華都店")
PLACES = [
    ("Aberdeen", "香港仔"), ("Ap Lei Chau", "鴨脷洲"), ("Stanley", "赤柱"), ("Repulse Bay", "淺水灣"),
    ("Discovery Bay", "愉景灣"), ("San Po Kong", "新蒲崗"), ("Kowloon City", "九龍城"), ("Kwai Chung", "葵涌"),
    ("Tai Po", "大埔"), ("Sai Kung", "西貢"), ("Tsing Yi", "青衣"), ("Tai Hang", "大坑"), ("Happy Valley", "跑馬地"),
    ("Mid-Levels", "半山"), ("Soho", "蘇豪"), ("Lan Kwai Fong", "蘭桂坊"), ("Shek Tong Tsui", "石塘咀"),
    ("Western District", "西環"), ("Kennedy Town", "西環"), ("Wo Che", "禾輋"), ("Lok Fu", "樂富"), ("Tsz Wan Shan", "慈雲山"),
    ("Ngau Chi Wan", "牛池灣"), ("Shun Lee", "順利"), ("Sau Mau Ping", "秀茂坪"), ("Tai Kok Tsui", "大角咀"),
    ("Cheung Chau", "長洲"), ("Ma Wan", "馬灣"), ("Tin Shui Wai", "天水圍"), ("Tai Wai", "大圍"), ("Sheung Shui", "上水"),
    ("TST", "尖沙咀"), ("TKO", "將軍澳"), ("MK", "旺角"), ("CWB", "銅鑼灣"), ("Shatin", "沙田"), ("Mongkok", "旺角"),
    ("Tsimshatsui", "尖沙咀"), ("Ma On Shan", "馬鞍山"), ("Kowloon", "九龍"), ("Hong Kong", "香港"), ("New Territories", "新界"),
    ("Lantau", "大嶼山"), ("Telford", "德福"), ("Amoy", "淘大"), ("Lohas", "日出康城"), ("Festival Walk", "又一城"),
    ("Langham Place", "朗豪坊"), ("Times Square", "時代廣場"), ("Harbour City", "海港城"), ("New Town Plaza", "新城市廣場"),
    ("Olympian City", "奧海城"), ("Citygate", "東薈城"), ("Cityplaza", "太古城中心"), ("apm", "創紀之城"),
    ("Moko", "MOKO"), ("Mikiki", "Mikiki"), ("K11", "K11"), ("iSquare", "國際廣場"), ("Metro City", "新都城"),
    ("Tuen Mun Town Plaza", "屯門市廣場"), ("Yoho Mall", "形點"), ("Maritime Square", "青衣城"), ("Elements", "圓方"),
]
# words that travel with a place in a sign: "Kai Tak Mall 2", "沙田新城市廣場3期店"
LOC_WORDS = {
    "mall", "plaza", "centre", "center", "city", "square", "phase", "shop", "store", "branch", "outlet", "arcade",
    "shopping", "road", "rd", "street", "st", "avenue", "ave", "building", "bldg", "tower", "house", "estate",
    "court", "garden", "gardens", "station", "terminus", "ifc", "level", "floor", "gf", "lg", "ug", "kiosk",
    "i", "ii", "iii", "iv", "one", "two", "east", "west", "north", "south", "the", "at", "in", "of",
}

# variants the rules cannot join: key -> key it belongs with
ALIASES = {
    "mx": "美心mx", "美心": "美心mx",  # Maxim's MX signs often read just "MX"
    "八方雲集鍋貼水餃": "八方雲集", "bafangdumplingdrinkplus": "八方雲集", "bafangyunjidumpling": "八方雲集",
    "bafangyunjidumping": "八方雲集", "bafongyunji": "bafangyunji",
}
# links between keys never to follow (one name shared by two businesses)
SPLIT = {frozenset(p) for p in [
    ("taihing", "大興茶樓"), ("taihing", "大興茶"), ("taihing", "大興荼"),  # Tai Hing is 太興
]}
# keys of one brand that are linked only by single signs between established groups
JOIN = {
    ("kfc", "肯德基家鄉雞"), ("kfc", "肯德基家鄉鷄"),
    ("watamijapanesecasual", "和民居食屋"), ("trustycongeeking", "靠得住粥麵小館"),
    ("thealchemistcafebistro", "牧羊少年咖啡館"), ("wheatfieldx", "wheatfieldxborschnoodles"),
}
# display names where the signs do not carry a usable one (key -> en, tc)
DISPLAY = {
    "美心mx": ("MX", "美心MX"),
    "譚仔雲南米線": ("TamJai Yunnan Mixian", "譚仔雲南米線"),
    "譚仔三哥米線": ("TamJai SamGor Mixian", "譚仔三哥米線"),
}
# keys that are never a brand even with 3+ shopfronts (common phrases, not one business)
NOT_BRAND = set()


def fold(s):
    """full-width to half-width, accents and case dropped, curly quotes straightened"""
    s = unicodedata.normalize("NFKC", s or "")
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))
    s = s.replace("’", "'").replace("‘", "'").replace("`", "'").replace("•", " ").replace("·", " ")
    return s.lower().strip()


def is_placeholder(s):
    s = (s or "").strip()
    if not s:
        return True
    f = fold(s)
    if PLACEHOLDER.match(f):
        return True
    return "no record" in f or "記錄" in s or "紀錄" in s


def strip_name(s):
    """The name without branch part, legal suffix or trailing kind-of-place word (folded)."""
    s = fold(s)
    # several signs on one licence ("A / B"): the first names the place
    s = re.split(r"\bt/a\b", s)[-1]  # "X LIMITED T/A CAFE Y": the trading name
    parts = [p for p in re.split(r"\s*[/／;]\s*", s) if p.strip() and not is_placeholder(p)]
    s = parts[0] if parts else s
    inner = " ".join(m.group(0)[1:-1] for m in BRACKETS.finditer(s))
    t = BRACKETS.sub(" ", s).strip()
    if not re.search(r"\w", t):
        t = inner
    t = re.sub(r"[(\[（【「〔)\]）】」〕]", " ", t)
    # "Name - Olympian City Shop", "名字 - 新城市廣場店", "名字-荃灣分店"
    m = re.match(r"^(.*?\S)\s*[-–—]\s*(.+)$", t)
    if m and BRANCH_PART.search(m.group(2).strip()) and len(m.group(1)) >= 2:
        t = m.group(1)
    t = BRANCH_ZH.sub("", t).strip()
    # "麵屋一京 旺角女人街店": a last word ending in 店 after a space
    m = re.match(r"^(.*\S)\s+(\S+店)$", t)
    if m and CJK.search(m.group(2)) and len(m.group(1)) >= 2:
        t = m.group(1)
    # "... Kowloon City Plaza Branch" / "shop no. 3"
    t = re.sub(r"\s+(?:shop|unit)\s*(?:no\.?)?\s*[\w-]*\d[\w-]*$", "", t)
    return strip_tails(t)


def strip_tails(t):
    for _ in range(3):
        before = t
        u = TAIL_EN.sub("", t).strip(" ,.-")
        if u and not is_generic(key_of(u)):
            t = u
        u = TAIL_ZH.sub("", t).strip()
        if u and not is_generic(key_of(u)):
            t = u
        if t == before:
            break
    return t


def _tokens(s):
    return re.findall(r"[0-9a-z]+", fold(s))


LEX_EN, LEX_TC = set(), set()


def add_places(pairs):
    """add (English, Chinese) place names to the lexicon used to cut places off signs"""
    for en, tc in pairs:
        toks = tuple(_tokens(en or ""))
        if toks and not (len(toks) == 1 and len(toks[0]) < 3):
            LEX_EN.add(toks)
        tc = key_of(fold(tc or ""))
        if len(tc) >= 2 and CJK.search(tc):
            LEX_TC.add(tc)


NO_PLACE_ZH = ("酒店", "飯店", "粥店", "麵店", "餅店", "茶店", "食店", "糖水店", "咖啡店", "快餐店", "專門店", "小店", "商店")


def _valid_rest(k):
    return bool(k) and not is_generic(k)


def is_place(t, ctx):
    """is t only a place: words of the address, place words and at least one known place"""
    addr_en, addr_tc = ctx
    k = key_of(t)
    if CJK.search(t):
        k = re.sub(r"(?:[\d一二三四五六七八九十]+[期號座]?)?(?:分店|店)?$", "", k)
        return len(k) >= 2 and (k in LEX_TC or k in addr_tc or any(k.endswith(x) for x in LEX_TC if len(x) >= 2))
    toks = _tokens(t)
    if not toks:
        return False
    i, hit = len(toks), False
    while i > 0:
        n = next((n for n in range(min(5, i), 0, -1) if tuple(toks[i - n:i]) in LEX_EN), 0)
        if n:
            i, hit = i - n, True
        elif toks[i - 1].isdigit() or toks[i - 1] in LOC_WORDS or toks[i - 1] in addr_en:
            i -= 1
        else:
            return False
    return hit


def strip_place(t, ctx):
    """Cut a place name off the end of a sign: "Sushiro Kai Tak Mall 2", "壽司郎沙田新城市廣場3期店".

    English: trailing words are dropped while they are numbers, place words ("Mall", "Road"),
    words of the shop's own address, or a known place (MTR station, district, mall); at least
    one known place must be among them. Chinese: only names ending in 店; trailing parts that are
    a known place or appear in the shop's own Chinese address are dropped. What is left must
    still be a distinctive name.
    """
    if not t or ctx is None:
        return t
    addr_en, addr_tc = ctx
    # "Green Tea - Yoho Mall", "綠茶 - 港島南岸": a place after a spaced dash
    m = re.match(r"^(.*\S)\s+[-–—]\s+(.+)$", t)
    if m and _valid_rest(key_of(m.group(1))) and is_place(m.group(2), ctx):
        return strip_place(m.group(1), ctx)
    if CJK.search(t):
        if not t.endswith("店") or t.endswith(NO_PLACE_ZH):
            return t
        s = key_of(t[:-1])
        best, matched = None, False
        while True:
            s2 = re.sub(r"(?:[\d一二三四五六七八九十]+[期號座]?|[a-z\d]+)$", "", s)
            if s2 != s and len(re.findall(CJK, s2)) >= 2:
                s = s2
            cut = 0
            for n in range(len(s) - 2, 1, -1):
                suf = s[-n:]
                if suf in LEX_TC or (CJK.search(suf) and suf in addr_tc):
                    cut = n
                    break
            if not cut:
                break
            s = s[:-cut]
            matched = True
            if len(re.findall(CJK, s)) >= 2 and _valid_rest(s):
                best = s
        return best if best else t
    toks = _tokens(t)
    i, matched, best = len(toks), False, None
    while i > 0:
        hit = 0
        for n in range(min(5, i - 1), 0, -1):
            if tuple(toks[i - n:i]) in LEX_EN:
                hit = n
                break
        if hit:
            i -= hit
            matched = True
        elif toks[i - 1].isdigit() or toks[i - 1] in LOC_WORDS or toks[i - 1] in addr_en:
            i -= 1
        else:
            break
        rest = toks[:i]
        if matched and rest and (len(rest) >= 2 or len(rest[0]) >= 5) and _valid_rest("".join(rest)):
            best = i
    return " ".join(toks[:best]) if best else t


def key_of(s):
    return re.sub(r"[^0-9a-z㐀-鿿豈-﫿]", "", s)


def is_generic(k):
    """True for keys that say only what kind of place it is ("茶餐廳", "kitchen", "cafe")."""
    if not k:
        return True
    if CJK.search(k):
        if len(k) < 2 or COMMON_KEE.match(k):
            return True
        rest = _GENERIC_ZH_RE.sub("", k)
        return not CJK.search(rest) and len(rest) < 3
    if k.isdigit():
        return True
    if len(k) < 3 or COMMON_KEE.match(k):
        return True
    return k in GENERIC_EN or _all_generic_en(k)


def _all_generic_en(k):
    """does the key split entirely into generic English words?"""
    n = len(k)
    ok = [True] + [False] * n
    for i in range(1, n + 1):
        for j in range(max(0, i - 14), i):
            if ok[j] and k[j:i] in GENERIC_EN:
                ok[i] = True
                break
    return ok[n]


add_places(list(STATION_TC.items()) + PLACES + [(None, v) for v in DISTRICT_TC.values()])


def unit_ctx(u):
    """what strip_place needs to know about a unit: its address words and Chinese address"""
    return frozenset(_tokens(u.get("address_en") or "")), key_of(fold(u.get("address_tc") or ""))


_KEYS = {}


def name_key(s, ctx=None):
    """Brand key of one name, or None when the name is a placeholder or generic."""
    ck = (s, ctx)
    if ck in _KEYS:
        return _KEYS[ck]
    _KEYS[ck] = k = _name_key(s, ctx)
    return k


def _name_key(s, ctx):
    if is_placeholder(s):
        return None
    k = key_of(strip_tails(strip_place(strip_name(s), ctx)))
    k = ALIASES.get(k, k)
    if is_generic(k):
        return None
    return k


# ---------------------------------------------------------------- months


def ym(d):
    return d[:7]


def mnum(m):
    return int(m[:4]) * 12 + int(m[5:7]) - 1


def mstr(n):
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


# ---------------------------------------------------------------- brands


def similar(a, b):
    """two keys that look like spellings of one name"""
    if a in b or b in a or (not CJK.search(a) and a[:4] == b[:4]):
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.6


class DSU:
    def __init__(self):
        self.p = {}

    def find(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[max(ra, rb)] = min(ra, rb)


def sign_keys(sign, ctx=None):
    """the keys of one sign span (English and Chinese names)"""
    ks = []
    for n in (sign.get("en"), sign.get("tc")):
        k = name_key(n, ctx)
        if k and k not in ks:
            ks.append(k)
    return ks


def group_keys(units, log=None):
    """Union-find over name keys linked by the signs that carry them. Returns key -> group id.

    A link seen at two or more units is followed. A link seen at only one unit is followed
    unless both sides already stand for two or more units of their own: one odd sign (a new
    name filed with the old Chinese name, say) must not join two established brands.
    """
    support = defaultdict(set)  # frozenset({a, b}) -> unit ids
    seen = defaultdict(set)  # key -> unit ids
    for u in units:
        ctx = unit_ctx(u)
        for h in u["sign_histories"]:
            for s in h["signs"]:
                ks = sign_keys(s, ctx)
                for k in ks:
                    seen[k].add(u["id"])
                if len(ks) == 2:
                    support[frozenset(ks)].add(u["id"])
    # a name linked to several unlike names in the other language is a common word shared by
    # unrelated shops ("Tai Hing" is both 太興 and 大興茶樓): keep only the links to names like
    # its best-supported partner
    partners = defaultdict(list)
    for pair, us in support.items():
        a, b = sorted(pair)
        partners[a].append((b, len(us)))
        partners[b].append((a, len(us)))
    dropped = set()
    for k in sorted(partners):
        for cjk in (True, False):
            ps = sorted((pn for pn in partners[k] if bool(CJK.search(pn[0])) == cjk), key=lambda pn: (-pn[1], pn[0]))
            if len(ps) < 2:
                continue
            top = ps[0][0]
            for p, n in ps[1:]:
                if not similar(top, p):
                    dropped.add(frozenset((k, p)))
    for pair in dropped:
        support.pop(pair, None)
    if log is not None:
        log.extend(("dropped", *sorted(p)) for p in sorted(dropped, key=sorted))
    dsu = DSU()
    for k in sorted(seen):
        dsu.find(k)
    for pair, us in sorted(support.items(), key=lambda kv: sorted(kv[0])):
        if len(us) >= 2 and pair not in SPLIT:
            dsu.union(*sorted(pair))
    # how many units each strong group stands for
    units_of = defaultdict(set)
    for k, us in seen.items():
        units_of[dsu.find(k)] |= us
    weak = []
    for pair, us in sorted(support.items(), key=lambda kv: sorted(kv[0])):
        if len(us) >= 2 or pair in SPLIT:
            continue
        a, b = sorted(pair)
        ga, gb = dsu.find(a), dsu.find(b)
        if ga == gb:
            continue
        if len(units_of[ga]) >= 2 and len(units_of[gb]) >= 2:
            weak.append((a, b, len(units_of[ga]), len(units_of[gb])))
            continue
        weak_join = units_of[ga] | units_of[gb]
        dsu.union(a, b)
        units_of[dsu.find(a)] = weak_join
    for a, b in sorted(JOIN):
        dsu.union(a, b)
    if log is not None:
        log.extend(weak)
    return {k: dsu.find(k) for k in dsu.p}


def sign_group(sign, groups, ctx=None):
    ks = sign_keys(sign, ctx)
    gs = [groups[k] for k in ks]
    if not gs:
        return None
    return gs[-1]  # a SPLIT pair: the Chinese name decides


def brand_runs(u, groups):
    """Cut each sign history of a unit into runs of one brand group: (group, first, last, hist index)."""
    runs = []
    ctx = unit_ctx(u)
    for hi, h in enumerate(u["sign_histories"]):
        cur = None
        for s in sorted(h["signs"], key=lambda s: (s["first_seen"], s["last_seen"])):
            g = sign_group(s, groups, ctx)
            if g is None:
                continue  # placeholders and generic names neither start nor end a run
            if cur and cur[0] == g:
                cur[1] = min(cur[1], s["first_seen"])
                cur[2] = max(cur[2], s["last_seen"])
            else:
                if cur:
                    runs.append(tuple(cur))
                cur = [g, s["first_seen"], s["last_seen"], hi]
        if cur:
            runs.append(tuple(cur))
    # one brand at one unit, runs less than a year apart: one branch
    runs.sort(key=lambda r: (r[0], r[1]))
    out = []
    for r in runs:
        if out and out[-1][0] == r[0] and mnum(ym(r[1])) - mnum(ym(out[-1][2])) <= SAME_BRANCH_GAP:
            p = out[-1]
            out[-1] = (p[0], min(p[1], r[1]), max(p[2], r[2]), p[3])
        else:
            out.append(r)
    return out


def sign_label(s):
    names = [n.strip() for n in (s.get("tc"), s.get("en")) if n and not is_placeholder(n)]
    return " · ".join(dict.fromkeys(names))


def clean_display(s):
    s = unicodedata.normalize("NFKC", s or "").strip()
    s = re.split(r"\s+/\s+", s)[0]
    t = re.sub(r"\s*[(（][^)）]*[)）]\s*", " ", s).strip()
    t = re.sub(r"\s+", " ", t or s)
    return t


def build_brands(units, log=None):
    """Brands with MIN_BRANCHES places or more: group -> {key, en, tc, branches: [(unit, first, last)]}"""
    groups = group_keys(units, log)
    branches = defaultdict(list)  # group -> [unit id, first, last, ...]
    names_en, names_tc, keys = defaultdict(Counter), defaultdict(Counter), defaultdict(Counter)
    unit_runs = {}
    points = {u["id"]: (round(u["lon"], 3), round(u["lat"], 3)) for u in units}
    for u in units:
        runs = brand_runs(u, groups)
        unit_runs[u["id"]] = runs
        for g, first, last, hi in runs:
            branches[g].append((u["id"], ym(first), ym(last)))
        ctx = unit_ctx(u)
        for h in u["sign_histories"]:
            for s in h["signs"]:
                g = sign_group(s, groups, ctx)
                if g is None:
                    continue
                for n in (s.get("en"), s.get("tc")):
                    if not n or is_placeholder(n):
                        continue
                    k = name_key(n, ctx)
                    if k and groups.get(k) != g:
                        continue  # the other name of a split sign
                    side = names_tc if CJK.search(n) else names_en
                    side[g][(clean_display(n), k)] += 1
                    if k:
                        keys[g][k] += 1
    brands = {}
    for g, bl in branches.items():
        # three shopfronts in one hotel or mall block are one place, not a chain
        if len({points[b[0]] for b in bl}) < MIN_BRANCHES:
            continue
        key = sorted(((k, n) for k, n in keys[g].items() if k), key=lambda kv: (-kv[1], kv[0]))[0][0] if keys[g] else g
        if key in NOT_BRAND or g in NOT_BRAND:
            continue
        en, tc = DISPLAY.get(key) or (pick_name(names_en[g]), pick_name(names_tc[g]))
        brands[g] = {"key": key, "en": en, "tc": tc, "branches": bl}
    return brands, unit_runs, groups


def trim_to_key(n, k):
    """the shortest start of name n (whole words, or characters for Chinese) whose key is k"""
    parts = re.findall(r"\S+\s*", n) if not CJK.search(n) else list(n)
    for i in range(1, len(parts) + 1):
        head = "".join(parts[:i]).strip(" -–·•")
        if key_of(strip_tails(strip_name(head))) == k:
            return head
    return n


def pick_name(c):
    """display name: the spelling most used among names with the commonest key, mixed case first"""
    if not c:
        return ""
    by_key = Counter()
    for (n, k), w in c.items():
        if k and bool(CJK.search(k)) == bool(CJK.search(n)):
            by_key[k] += w
    main = sorted(by_key.items(), key=lambda kv: (-kv[1], kv[0]))[0][0] if by_key else None
    pool = Counter()
    for (n, k), w in c.items():
        if k == main:
            pool[n] += w
    # names that are the brand name alone, without a place or branch; failing that, the
    # shortest start of each name that still gives the brand's key ("CHAGEE V City Shop")
    bare = Counter({n: w for n, w in pool.items() if key_of(strip_tails(strip_name(n))) == main})
    if not bare:
        for n, w in pool.items():
            bare[trim_to_key(n, main)] += w
    pool = bare or Counter({n: w for (n, k), w in c.items()})
    by_fold = Counter()
    for n, w in pool.items():
        by_fold[fold(n)] += w
    best_fold = sorted(by_fold.items(), key=lambda kv: (-kv[1], len(kv[0]), kv[0]))[0][0]
    variants = [(n, w) for n, w in pool.items() if fold(n) == best_fold]
    variants.sort(key=lambda nw: (nw[0].isupper(), -nw[1], nw[0]))
    return variants[0][0]


def brand_records(brands, units_by_id, props, first_m, latest_m, hold):
    """brands.json rows, sorted by branches listed now"""
    latest_n = mnum(latest_m)
    out = []
    for g, b in brands.items():
        rows, opened, gone, stays = [], [0] * len(YEARS), [0] * len(YEARS), []
        cus = Counter()
        for uid, first, last in sorted(b["branches"], key=lambda r: (r[0], r[1])):
            listed = last == latest_m
            to = None if listed else last
            nxt = "" if listed else current_sign(units_by_id[uid])
            rows.append([uid, first, to, nxt])
            if first != first_m:
                opened[int(first[:4]) - YEARS[0]] += 1
            if to and latest_n - mnum(to) >= hold:
                gone[int(to[:4]) - YEARS[0]] += 1
                if first != first_m:
                    stays.append(mnum(to) - mnum(first) + 1)
            if listed:
                cu = props[uid].get("cu") or ""
                if cu and cu != "unknown":
                    cus[cu] += 1
        now = sum(1 for r in rows if r[2] is None)
        out.append({
            "k": b["key"], "en": b["en"], "tc": b["tc"],
            "cu": sorted(cus.items(), key=lambda kv: (-kv[1], kv[0]))[0][0] if cus else "",
            "now": now, "ever": len(rows), "opened": opened, "gone": gone,
            "stay_median_months": median_int(stays),
            "branches": rows,
        })
    out.sort(key=lambda r: (-r["now"], -r["ever"], r["k"]))
    return out


def median_int(xs):
    if not xs:
        return None
    m = statistics.median(xs)
    return int(m) if m == int(m) else round(m, 1)


def current_sign(u):
    """the sign listed at the unit now, "" if none"""
    names = []
    for h in u["sign_histories"]:
        if h["listed_in_latest_snapshot"]:
            for s in sorted(h["signs"], key=lambda s: (s["last_seen"], s["first_seen"]), reverse=True):
                label = sign_label(s)
                if label:
                    names.append(label)
                    break
    return " | ".join(dict.fromkeys(names))


def last_sign_group(u, groups):
    """brand group of the unit's current or last sign, the one units.geojson `s` shows"""
    h = u["sign_histories"][-1] if u["sign_histories"] else None
    if not h:
        return None
    ctx = unit_ctx(u)
    for s in reversed(h["signs"]):
        if sign_label(s):
            return sign_group(s, groups, ctx)
    return None


# ---------------------------------------------------------------- areas


def hold_months(meta):
    """Months a sign must be missing before it counts as no longer listed.

    meta.renewal_lag counts licences that dropped off the list and came back, by how many
    months they were missing. Take the smallest wait after which fewer than 5% of such lapses
    would still be in progress, so a sign that has only lapsed is not reported as gone.
    """
    lag = meta.get("renewal_lag") or {}
    months, n = lag.get("months") or [], lag.get("n") or []
    total = sum(n)
    if not total:
        return 1
    for m in range(1, max(months) + 1):
        longer = sum(c for mm, c in zip(months, n) if mm > m)
        if longer / total < 0.05:
            return m
    return max(months)


def station_list(facilities):
    """MTR stations: exits grouped by station name, at the centroid of their exits"""
    exits = defaultdict(list)
    for f in facilities["features"]:
        p = f["properties"]
        if p.get("k") == "mtr" and p.get("st"):
            exits[p["st"]].append(f["geometry"]["coordinates"])
    out = []
    for i, name in enumerate(sorted(exits), start=1):
        pts = exits[name]
        out.append({"id": i, "en": name, "tc": STATION_TC.get(name, ""),
                    "lon": round(sum(p[0] for p in pts) / len(pts), 5),
                    "lat": round(sum(p[1] for p in pts) / len(pts), 5)})
    return out


EXIT_RE = re.compile(r"^(?P<st>.+?)\s+Exit(?:\s+\S+)?$")


def unit_station(p, by_name):
    """station of the unit's nearest MTR exit (units.geojson `mtrx`), within STATION_RADIUS"""
    m = EXIT_RE.match(p.get("mtrx") or "")
    if not m or p.get("mtr") is None or p["mtr"] > STATION_RADIUS:
        return None
    st = by_name.get(m.group("st"))
    return st["id"] if st else None


def area_stats(uids, ctx):
    units_by_id, props, brand_of_unit, first_m, latest_m, hold = (
        ctx["units"], ctx["props"], ctx["brand_now"], ctx["first_m"], ctx["latest_m"], ctx["hold"])
    latest_n = mnum(latest_m)
    cutoff = latest_n - GONE3_MONTHS
    opened, gone = [0] * len(YEARS), [0] * len(YEARS)
    cohort = gone3 = 0
    now = street = chain = 0
    cu, pr = Counter(), [0] * len(ctx["price_bands"])
    psf, top = [], Counter()
    for uid in uids:
        u, p = units_by_id[uid], props[uid]
        for h in u["sign_histories"]:
            first, last = ym(h["first_seen"]), ym(h["last_seen"])
            new = not h["listed_before_2016"] and first != first_m
            if new:
                opened[int(first[:4]) - YEARS[0]] += 1
            if not h["listed_in_latest_snapshot"] and latest_n - mnum(last) >= hold:
                gone[int(last[:4]) - YEARS[0]] += 1
            # mirrors heat.py: street-level signs whose start is known, three years on
            if u["street_level"] and new and mnum(first) <= cutoff:
                cohort += 1
                if not h["listed_in_latest_snapshot"] and mnum(last) - mnum(first) + 1 <= GONE3_MONTHS:
                    gone3 += 1
        rent = u.get("rent") or {}
        if rent.get("level") == "street" and rent.get("leases") and rent["leases"].get("psf") is not None:
            psf.append(rent["leases"]["psf"])
        if not u["listed_now"]:
            continue
        now += 1
        street += 1 if u["street_level"] else 0
        cu[p.get("cu") or "unknown"] += 1
        if 0 <= p.get("pr", -1) < len(pr):
            pr[p["pr"]] += 1
        for k in brand_of_unit.get(uid, ()):
            top[k] += 1
        if brand_of_unit.get(uid):
            chain += 1
    return {
        "now": now, "street": street, "opened": opened, "gone": gone,
        "gone3": round(gone3 / cohort, 3) if cohort >= GONE3_MIN else None,
        "cu": dict(sorted(cu.items(), key=lambda kv: (-kv[1], kv[0]))),
        "pr": pr,
        "psf": median_int(psf) if len(psf) >= PSF_MIN else None,
        "chain": chain,
        "top": [k for k, _ in sorted(top.items(), key=lambda kv: (-kv[1], kv[0]))[:8]],
    }


# ---------------------------------------------------------------- feed


def feed_events(units, first_m, latest_m, hold):
    latest_n = mnum(latest_m)
    months = [mstr(latest_n - i) for i in range(FEED_MONTHS)]
    index = {m: i for i, m in enumerate(months)}
    events = []
    for u in units:
        for h in u["sign_histories"]:
            signs = sorted(h["signs"], key=lambda s: (s["first_seen"], s["last_seen"]))
            labels = [sign_label(s) for s in signs]
            labels = [l for l in labels if l]
            first, last = ym(h["first_seen"]), ym(h["last_seen"])
            if not h["listed_before_2016"] and first != first_m and first in index:
                events.append([index[first], "n", u["id"], labels[0] if labels else ""])
            if not h["listed_in_latest_snapshot"] and latest_n - mnum(last) >= hold:
                off = ym(h["first_not_seen"]) if h.get("first_not_seen") else mstr(mnum(last) + 1)
                if off in index:
                    events.append([index[off], "g", u["id"], labels[-1] if labels else ""])
    events.sort(key=lambda e: (e[0], e[1], e[2], e[3]))
    return months, events


# ---------------------------------------------------------------- main


def load_units():
    gj = json.loads((DATA / "units.geojson").read_text())
    props = {f["properties"]["id"]: f["properties"] for f in gj["features"]}
    units = []
    for uid in sorted(props):
        units.append(json.loads((DATA / "units" / f"{uid}.json").read_text()))
    return gj, props, units


def write_json(path, obj):
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    if not path.exists() or path.read_text() != text:
        path.write_text(text)


def main(argv=()):
    meta = json.loads((DATA / "meta.json").read_text())
    facilities = json.loads((DATA / "facilities.geojson").read_text())
    add_places([(f["properties"].get("en"), f["properties"].get("tc"))
                for f in facilities["features"] if f["properties"].get("k") == "mall"])
    gj, props, units = load_units()
    units_by_id = {u["id"]: u for u in units}
    first_m, latest_m = ym(meta["first_file"]), ym(meta["latest_file"])
    hold = hold_months(meta)
    generated = meta.get("generated") or meta["latest_file"]
    log = []

    brands, unit_runs, groups = build_brands(units, log)
    rows = brand_records(brands, units_by_id, props, first_m, latest_m, hold)
    key_of_group = {g: b["key"] for g, b in brands.items()}
    write_json(DATA / "brands.json", {"generated": generated, "min_branches": MIN_BRANCHES,
                                      "hold_months": hold, "brands": rows})

    # brand branches listed now, per unit
    brand_now = defaultdict(list)
    for uid, runs in unit_runs.items():
        for g, first, last, _ in runs:
            if g in key_of_group and ym(last) == latest_m and key_of_group[g] not in brand_now[uid]:
                brand_now[uid].append(key_of_group[g])

    stations = station_list(facilities)
    by_name = {s["en"]: s for s in stations}
    station_of = {uid: unit_station(p, by_name) for uid, p in props.items()}
    ctx = {"units": units_by_id, "props": props, "brand_now": brand_now, "first_m": first_m,
           "latest_m": latest_m, "hold": hold, "price_bands": meta.get("price_bands") or []}
    names = meta["district_names"]
    by_d, by_st = defaultdict(list), defaultdict(list)
    for uid, p in props.items():
        by_d[p["d"]].append(uid)
        if station_of[uid]:
            by_st[station_of[uid]].append(uid)
    hk = {"en": "Hong Kong", "tc": "香港", **area_stats(sorted(props), ctx)}
    districts = [{"code": c, "en": n, "tc": DISTRICT_TC.get(c, ""), **area_stats(sorted(by_d[c]), ctx)}
                 for c, n in names.items()]
    st_rows = []
    for s in stations:
        uids = sorted(by_st.get(s["id"], []))
        if not uids:
            continue
        d = sorted(Counter(props[u]["d"] for u in uids).items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        st_rows.append({"id": s["id"], "en": s["en"], "tc": s["tc"], "lon": s["lon"], "lat": s["lat"], "d": d,
                        **area_stats(uids, ctx)})
    write_json(DATA / "areas.json", {"generated": generated, "hold_months": hold, "hk": hk,
                                     "districts": districts, "stations": st_rows})

    months, events = feed_events(units, first_m, latest_m, hold)
    write_json(DATA / "feed.json", {"generated": generated, "hold_months": hold, "months": months,
                                    "events": events})

    # units.geojson: brand key of the current or last sign, and station area
    for f in gj["features"]:
        p = f["properties"]
        p.pop("b", None)
        p.pop("st", None)
        g = last_sign_group(units_by_id[p["id"]], groups)
        if g in key_of_group:
            p["b"] = key_of_group[g]
        if station_of[p["id"]]:
            p["st"] = station_of[p["id"]]
    write_json(DATA / "units.geojson", gj)

    print(f"{len(rows)} brands ({sum(r['ever'] for r in rows)} branches since 2016, "
          f"{sum(r['now'] for r in rows)} listed now); {len(st_rows)} station areas; "
          f"{len(events)} feed events; hold {hold} months")
    print(f"Hong Kong gone3 {hk['gone3']} (street-level signs first listed by {mstr(mnum(latest_m) - GONE3_MONTHS)}); "
          f"map lifespan figure {round(1 - meta['heat']['district'], 3) if meta.get('heat') else 'n/a'}")
    if "--report" in argv:
        report(rows, log)


def report(rows, log):
    print(f"\n{'now':>4} {'ever':>4}  key | en | tc")
    for r in rows[:60]:
        print(f"{r['now']:>4} {r['ever']:>4}  {r['k']} | {r['en']} | {r['tc']}")
    weak = [w for w in log if w[0] != "dropped"]
    print(f"\n{len(weak)} single-sign links not followed (both sides 2+ units), largest:")
    for a, b, na, nb in sorted(weak, key=lambda w: (-min(w[2], w[3]), w[0], w[1]))[:25]:
        print(f"  {a} ({na}) <-> {b} ({nb})")
    print(f"{sum(1 for w in log if w[0] == 'dropped')} links dropped as a common name shared by unlike names")


if __name__ == "__main__":
    main(sys.argv[1:])
