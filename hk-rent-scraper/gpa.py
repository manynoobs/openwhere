"""Rents for shops in government buildings, from the Government Property Agency's tender awards.

    python gpa.py listings  # -> out/listings_gpa.csv (current tenders)
    python gpa.py          # -> out/gpa_awards.csv

The listings/tenders command reads the public GPA Property Portal notices API used
by the tenancy tender page, keeps only currently invited shops and saves a dated
JSON snapshot without officers' contact details. Dates use Hong Kong time. Rent is
left empty because it is subject to tender. The default command still reads awards.

The agency lets shops, car parks and sites for vending machines and cash machines in
government buildings by tender, and publishes each award since 2021 as open data: the
premises, the tenant, the term and the monthly rent. One request reads the whole list, kept
as published in data/gpa/.

`kind` is `shop`, `car park`, `vending machine` or `ATM`, read from the description of the
premises. `food` marks a shop let to a restaurant, caterer or food retailer. The list does
not say what a shop may be used for, so this is judged from the tenant's name: a food word
in it, or one of the food operators in FOOD_TENANTS.

`rent` is HK$ a month, exclusive of rates. Where `turnover_pct` is filled, `rent` is the
minimum and the tenant pays that share of gross takings when it comes to more.

The data is from DATA.GOV.HK and may be kept and republished, crediting the Government
Property Agency.

Standard library only; Python 3.9 or newer.
"""
import csv
import gzip
import html
import json
import urllib.parse
import urllib.robotparser
import io
import random
import re
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "gpa"
OUT = ROOT / "out"
URL = "https://www.gpa.gov.hk/doc/psi/ds/psi-cm-aclndp-cs.csv"

COLS = ["ref", "kind", "food", "premises", "premises_tc", "district", "tenant", "tenant_tc",
        "start", "years", "renewal_years", "rent", "turnover_pct", "lat", "lon"]
KINDS = {"car park": "car park", "vending machine": "vending machine", "teller machine": "ATM"}
FOOD_WORDS = re.compile(r"restaurant|catering|food|餐|飲食|食品", re.I)
# tenants whose name does not say so: 7-Eleven and Wellcome, a supermarket chain, a Japanese
# food shop, and the restaurant at 121 Peak Road
FOOD_TENANTS = ("Dairy Farm", "China Resources Vanguard", "Hyakunousha", "Modern China International")
YEARS = {"one": 1, "two": 2, "three": 3, "five": 5}
TERM = re.compile(r"(\w+) years? commencing (?:from|on) (?:the )?(\d+)(?:\w\w day of)? (\w+ \d{4})")
RENEWAL = re.compile(r"further term of (\w+) years")
RENT = re.compile(r"HK\$([\d,]+(?:\.\d+)?)")
SHARE = re.compile(r"or (\d+)% of the Gross")


def fetch():
    for attempt in range(5):
        try:
            req = urllib.request.Request(URL, headers={"User-Agent": "hk-rent-scraper/0.1"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504):
                raise SystemExit(f"HTTP {e.code} from {URL}")
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            pass
        time.sleep(5 * 2 ** attempt + random.random())
    raise SystemExit(f"no answer after 5 tries: {URL}")


def row(r):
    premises, tenant = r["en_property_address"], r["en_name_of_tenant"]
    kind = next((k for words, k in KINDS.items() if words in premises.lower()), "shop")
    years, day, month = TERM.search(r["en_tenancy_term"]).groups()
    renewal = RENEWAL.search(r["en_tenancy_term"])
    share = SHARE.search(r["en_amount"])
    food = kind == "shop" and (FOOD_WORDS.search(tenant + r["tc_name_of_tenant"])
                               or any(name in tenant for name in FOOD_TENANTS))
    return {
        "ref": r["tender_quotation_reference_number"], "kind": kind, "food": 1 if food else "",
        "premises": premises, "premises_tc": r["tc_property_address"], "district": r["en_district"],
        "tenant": tenant, "tenant_tc": r["tc_name_of_tenant"],
        "start": datetime.strptime(f"{day} {month}", "%d %B %Y").date().isoformat(),
        "years": YEARS[years.lower()],
        "renewal_years": YEARS[renewal.group(1)] if renewal else "",
        "rent": round(float(RENT.search(r["en_amount"]).group(1).replace(",", ""))),
        "turnover_pct": share.group(1) if share else "",
        "lat": float(r["latitude_lands"]), "lon": float(r["longitude_lands"]),
    }


PORTAL = "https://www.gpaproperty.gov.hk"

LISTING_COLS = "source id url collected published building_tc building_en address_tc address_en street_tc street_en street_no district floor_class floor_text unit_text size_sqft size_basis rent rent_per_sqft rent_inclusive lat lon suited_to frontage_ft".split()
AGENT = "hk-rent-scraper/0.1"


class PublicClient:
    """Only browser-visible public resources, respecting robots and one request/second."""
    def __init__(self):
        self.robots = {}
        self.last = 0

    def request(self, url):
        for attempt in range(4):
            time.sleep(max(0, 1 - (time.monotonic() - self.last)))
            self.last = time.monotonic()
            try:
                req = urllib.request.Request(url, headers={"User-Agent": AGENT})
                with urllib.request.urlopen(req, timeout=60) as response:
                    body = response.read()
                if any(word in body.lower() for word in
                       (b"captcha", b"access denied", b"verify you are human", b"sign in to continue")):
                    raise SystemExit(f"Stopped: access wall at {url}")
                return body
            except urllib.error.HTTPError as error:
                if error.code not in (429, 500, 502, 503, 504):
                    raise
                time.sleep(5 * 2 ** attempt)
        raise SystemExit(f"Stopped: repeated 429/5xx at {url}")

    def get(self, url):
        parts = urllib.parse.urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        if origin not in self.robots:
            parser = urllib.robotparser.RobotFileParser()
            try:
                body = self.request(origin + "/robots.txt")
                parser.parse(body.decode("utf-8", errors="replace").splitlines())
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise SystemExit(f"Stopped: robots.txt HTTP {error.code} at {origin}")
                parser.parse([])
            self.robots[origin] = parser
        if not self.robots[origin].can_fetch(AGENT, url):
            raise SystemExit(f"Stopped: robots.txt disallows {url}")
        try:
            return self.request(url)
        except urllib.error.HTTPError as error:
            raise SystemExit(f"Stopped: HTTP {error.code} at {url}")


def plain(value):
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", value or "")).split())


def save_listings(rows, notices, today):
    rows = sorted(rows, key=lambda r: r["id"])
    RAW.mkdir(parents=True, exist_ok=True)
    snapshot = {"collected": today.isoformat(), "listings": rows, "notices": notices}
    with gzip.open(RAW / f"{today:%Y%m%d}.json.gz", "wt", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    OUT.mkdir(exist_ok=True)
    path = OUT / "listings_gpa.csv"
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=LISTING_COLS, restval="")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} current shop/stall tenders -> {path}")


def notice_date(value):
    return datetime.strptime(value, "%b %d, %Y, %I:%M:%S %p")


def tender_rows(notices, today):
    rows = []
    now = datetime.now(timezone(timedelta(hours=8))).replace(tzinfo=None)
    for tender in notices:
        if tender["saleOrRent"] != "R" or notice_date(tender["expiryDate"]) <= now:
            continue
        if notice_date(tender["startDate"]).date() > today:
            continue
        subject = plain(tender["enSubject"])
        if not re.search(r"\bshop\b", subject, re.I):
            continue
        address = re.sub(r"^.*?Government Property at\s+", "", subject, flags=re.I)
        address_tc = re.sub(r"^招標承投", "", plain(tender["tcSubject"]))
        address_tc = re.sub(r"的政府物業租用權$", "", address_tc)
        details = plain(tender.get("enDesc"))
        area = re.search(r"([\d,.]+)\s+square metres", details, re.I)
        unit = re.search(r"Shop No\.\s*([\w-]+)", address, re.I)
        floor = re.search(r"(?:on the )?((?:Ground|First|Second|Third|[0-9]+(?:st|nd|rd|th)) Floor)", address, re.I)
        use = re.split(r"\bTerm:", details)[0]
        use = re.sub(r"^.*?User:\s*", "", use)
        rows.append({
            "source": "gpa", "id": str(tender["noticesId"]),
            "url": PORTAL + "/en/tender-quotation-notices/tender/non_domestic-details.html?id=" + str(tender["noticesId"]),
            "collected": today.isoformat(), "published": notice_date(tender["startDate"]).date().isoformat(),
            "address_en": address, "address_tc": address_tc,
            "building_en": re.sub(r"^.*?Floor (?:of )?", "", address, flags=re.I).split(", New Territories")[0],
            "floor_class": "upstairs" if floor and floor.group(1).lower() != "ground floor" else "other",
            "floor_text": floor.group(1) if floor else "",
            "unit_text": unit.group(0) if unit else "",
            "size_sqft": round(float(area.group(1).replace(",", "")) * 10.764, 2) if area else "",
            "suited_to": use,
        })
    return rows


def listings():
    today = datetime.now(timezone(timedelta(hours=8))).date()
    client = PublicClient()
    client.get("https://www.gpa.gov.hk/en/tender-quotation-notices/tender-notices.html")
    client.get(PORTAL + "/en/tender-quotation-notices/tender/tenancy-of-government-properties.html")
    notices = json.loads(client.get(PORTAL + "/api/notices?mapType=1&mapType=3&type=1"))
    # The response also supplies officers' contacts and submission instructions. Retain
    # only the public property fields needed for tenders, never contact information.
    keep = ("noticesId", "moduleId", "saleOrRent", "refNo", "startDate", "expiryDate",
            "enSubject", "tcSubject", "enDesc", "tcDesc")
    notices = [{k: t.get(k) for k in keep} for t in notices]
    rows = tender_rows(notices, today)
    save_listings(rows, notices, today)
    print(f"{len(notices)} tenancy invitations checked; non-shop/expired invitations excluded; rent is subject to tender")


def main():
    raw = fetch()
    RAW.mkdir(parents=True, exist_ok=True)
    (RAW / URL.rsplit("/", 1)[1]).write_bytes(raw)

    rows = sorted((row(r) for r in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""))),
                  key=lambda r: (r["start"], r["ref"]))
    OUT.mkdir(exist_ok=True)
    with open(OUT / "gpa_awards.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=COLS)
        w.writeheader()
        w.writerows(rows)
    for kind, n in Counter(r["kind"] for r in rows).most_common():
        print(f"{n:6}  {kind}")
    print(f"{sum(1 for r in rows if r['food']):6}  of the shops are food businesses")
    print(f"{len(rows)} awards, {rows[0]['start']} to {rows[-1]['start']} -> {OUT / 'gpa_awards.csv'}")


if __name__ == "__main__":
    sys.exit(listings() if len(sys.argv) > 1 and sys.argv[1] in ("listings", "tenders") else main())
