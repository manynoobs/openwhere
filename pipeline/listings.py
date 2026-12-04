"""Merge advertised shops offline after footfall.py. Outputs compact, deterministic JSON."""
import bisect
import csv
import gzip
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

import hkaddress

ROOT = Path(__file__).resolve().parents[1]
NAMES = {'centaline': 'Centaline', 'midland': 'Midland', 'ricacorp': 'Ricacorp',
         'hkp': 'Hong Kong Property', '28hse': '28Hse', 'squarefoot': 'Squarefoot',
         'spacious': 'Spacious', 'link': 'Link REIT', 'ha': 'Housing Authority',
         'gpa': 'Government Property Agency'}


def num(value):
    try:
        n = float(value)
        return n if math.isfinite(n) and n > 0 else None
    except (ValueError, TypeError):
        return None


def distance(a, b):
    return 6371000 * math.hypot(math.radians(a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2)),
                               math.radians(a[1] - b[1]))


def normalize(row, source, collected=''):
    r = dict(row)
    if source == 'centaline' and 'propertyNameEn' in r:
        p, a, m = r.get('priceInfo') or {}, r.get('areaInfo') or {}, r.get('mapInfo') or {}
        r = dict(id=r['id'], adv_no=r.get('advNo'), name_en=r.get('propertyNameEn'),
                 name_tc=r.get('propertyNameCn'), street=r.get('address'), floor=r.get('floor'),
                 size_sqft=r.get('size'), rent=p.get('rental'), rent_per_sqft=p.get('avgRental'),
                 lat=m.get('lat'), lon=m.get('lng'), zone=a.get('zoneEn'), district=a.get('districtNameEn'),
                 rent_inclusive=r.get('rentalInclu'), suited_to='|'.join(r.get('display') or []))
    if source == 'centaline':
        floor = r.get('floor')
        r.update(building_en=r.get('name_en'), building_tc=r.get('name_tc'), street_en=r.get('street'),
                 floor_class=('street' if floor in ('Shop', 'Ground Floor', 'Ground Shop') else
                              'upstairs' if floor in ('Low Floor', 'Middle Floor', 'High Floor', 'Upstairs Shop') else
                              'mall' if floor == 'Shopping Mall' else 'basement' if floor == 'Basement' else 'other'))
        slug = re.sub(r'[^a-z0-9]+', '-', '-'.join(str(r.get(k) or '') for k in ('zone', 'district', 'name_en')).lower()).strip('-')
        r['url'] = r.get('url') or f"https://oir.centanet.com/en/lease/retail/{slug}/detail/{r['id']}/"
        # Centaline numbers units within each department: two listings of one unit share these
        no = r.get('property_no') or r.get('ibsPropertyNo')
        r['unit_key'] = f"{r.get('dept') or r.get('ibsDept') or ''}|{no}" if no else ''
    r = {k: ('' if v is None else v) for k, v in r.items()}
    r.update(source=source, id=str(r.get('id', '')), collected=r.get('collected') or collected)
    return r


def address_keys(r):
    en = ', '.join(str(r.get(k) or '') for k in ('address_en', 'building_en'))
    tc = ' '.join(str(r.get(k) or '') for k in ('address_tc', 'building_tc'))
    if r.get('street_en'):
        en += ', ' + str(r.get('street_no') or '') + ' ' + r['street_en']
    if r.get('street_tc'):
        tc += ' ' + r['street_tc'] + str(r.get('street_no') or '') + ('號' if r.get('street_no') else '')
    parsed = hkaddress.parse(en, tc)
    streets = set(parsed['streets'])
    streets.update(m[0] for m in hkaddress.TC_STREET.findall(re.sub(r'\s+', '', tc)))
    if r.get('street_tc'):
        streets.add(re.sub(r'\s+', '', r['street_tc']))
    buildings = set(parsed['names'])
    buildings.update(hkaddress.TC_NAME_SUFFIX.findall(re.sub(r'\s+', '', tc)))
    buildings.update(hkaddress.text_key(r.get(k)) for k in ('building_tc', 'building_en') if r.get(k))
    return {k for k in parsed['keys'] if k.startswith(('s:', 't:'))}, buildings, streets


class Places:
    def __init__(self, features, detail_dir=None):
        self.units = []
        self.address = defaultdict(list)
        self.building = defaultdict(list)
        self.street = defaultdict(list)
        for f in sorted(features, key=lambda f: f['properties']['id']):
            p = f['properties']
            detail = {}
            path = detail_dir / f"{p['id']}.json" if detail_dir else None
            if path and path.exists():
                detail = json.loads(path.read_text())
            keys, buildings, streets = address_keys(dict(address_en=p.get('en') or detail.get('address_en', ''),
                                                        address_tc=p.get('tc') or detail.get('address_tc', '')))
            u = dict(id=p['id'], at=tuple(f['geometry']['coordinates']), d=str(p.get('d') or detail.get('dist', '')),
                     sl=p.get('sl', detail.get('street_level', False)), streets=streets)
            self.units.append(u)
            for index, values in ((self.address, keys), (self.building, buildings), (self.street, streets)):
                for value in sorted(values):
                    index[value].append(u)

        self.by_lat = sorted(self.units, key=lambda u: (u['at'][1], u['id']))
        self.lats = [u['at'][1] for u in self.by_lat]

    def nearest(self, at):
        pos = bisect.bisect_left(self.lats, at[1])
        best, best_distance = None, float('inf')
        for indices in (range(pos, len(self.by_lat)), range(pos - 1, -1, -1)):
            for i in indices:
                u = self.by_lat[i]
                if abs(u['at'][1] - at[1]) * math.pi / 180 * 6371000 > best_distance:
                    break
                d = distance(at, u['at'])
                if best is None or (d, u['id']) < (best_distance, best['id']):
                    best, best_distance = u, d
        return best

    def place(self, r):
        keys, buildings, streets = address_keys(r)
        lon, lat = num(r.get('lon')), num(r.get('lat'))
        at, method = ((lon, lat), 'source') if lon and lat else (None, None)
        if at is None:
            for index, values, by in ((self.address, keys, 'address'), (self.building, buildings, 'building'),
                                      (self.street, streets, 'street')):
                candidates = {u['id']: u for key in sorted(values) for u in index.get(key, [])}
                if candidates:
                    us = list(candidates.values())
                    at = (statistics.median(u['at'][0] for u in us), statistics.median(u['at'][1] for u in us))
                    method = by
                    break
        if at is None or not self.units:
            return None
        nearest = self.nearest(at)
        snap = None
        if r.get('floor_class') == 'street':
            candidates = {u['id']: u for s in streets for u in self.street.get(s, [])
                          if u['sl'] and distance(at, u['at']) <= 25}
            if candidates:
                snap = min(candidates.values(), key=lambda u: (distance(at, u['at']), u['id']))
        return dict(r, at=snap['at'] if snap else at, unit=snap['id'] if snap else None,
                    d=(snap or nearest)['d'], placed_by=method)


def identity(r):
    return r['source'], r['id']


def duplicate(a, b):
    if a.get('floor_class', '') != b.get('floor_class', ''):
        return False
    # one source lists each unit once unless it says otherwise: within a source, only the same unit merges
    if a['source'] == b['source']:
        return bool(a.get('unit_key')) and a.get('unit_key') == b.get('unit_key')
    if not (a['unit'] is not None and a['unit'] == b['unit']) and distance(a['at'], b['at']) > 15:
        return False
    for key, tolerance in (('size_sqft', .08), ('rent', .10)):
        x, y = num(a.get(key)), num(b.get(key))
        if not x or not y or abs(x - y) / min(x, y) > tolerance:
            return False
    return True


def merge(rows, first_seen):
    groups, cells, units = [], defaultdict(set), defaultdict(set)
    for r in sorted(rows, key=identity):
        # At Hong Kong latitudes a 0.0002-degree cell is wider than 15 metres.
        cx, cy = (math.floor(v / .0002) for v in r['at'])
        candidates = set(units.get(r['unit'], ())) if r['unit'] is not None else set()
        for x in range(cx - 1, cx + 2):
            for y in range(cy - 1, cy + 2):
                candidates.update(cells.get((x, y), ()))
        index = next((i for i in sorted(candidates) if all(duplicate(r, x) for x in groups[i])), None)
        if index is None:
            index = len(groups)
            groups.append([])
        groups[index].append(r)
        cells[cx, cy].add(index)
        if r['unit'] is not None:
            units[r['unit']].add(index)
    items = []
    for g in groups:
        r = g[0]
        sqft, rent = num(r.get('size_sqft')), num(r.get('rent'))
        leases = [x for x in g if x.get('last_let')]
        last = max(leases, key=lambda x: (x['last_let'], identity(x))) if leases else None
        items.append(dict(id=':'.join(identity(r)), lat=round(r['at'][1], 6), lon=round(r['at'][0], 6),
                          unit=r['unit'], d=r['d'], floor=r.get('floor_class') or 'other', sqft=sqft, rent=rent,
                          psf=num(r.get('rent_per_sqft')) or (round(rent / sqft, 2) if rent and sqft else None),
                          incl=any(str(x.get('rent_inclusive')).lower() in ('1', 'true') for x in g),
                          since=min(first_seen.get(identity(x), x['collected']) for x in g),
                          addr={lang: next((x.get('address_' + lang) or x.get('building_' + lang) or
                                            x.get('street_' + lang) for x in g if x.get('address_' + lang) or
                                            x.get('building_' + lang) or x.get('street_' + lang)), '') for lang in ('tc', 'en')},
                          suits=sorted({s.strip() for x in g for s in str(x.get('suited_to') or '').split('|') if s.strip()}),
                          links=[dict(src=s, url=u) for s, u in sorted({(x['source'], x.get('url', '')) for x in g})],
                          last=dict(let=last['last_let'], rent=num(last.get('last_rent')),
                                    sqft=num(last.get('last_area_sqft'))) if last else None))
    return items


def area_summary(items, collected):
    result = {}
    cutoff = (date.fromisoformat(collected) - timedelta(days=30)).isoformat()
    for d in sorted({x['d'] for x in items}):
        rows = [x for x in items if x['d'] == d and x['floor'] == 'street']
        values = {key: [x[key] for x in rows if x[key] is not None] for key in ('psf', 'sqft')}
        result[d] = dict(count=len(rows), new=sum(cutoff <= x['since'] <= collected for x in rows),
                         **{key: round(statistics.median(v), 2) if len(v) >= 5 else None for key, v in values.items()})
    return result


def read_snapshots(raw):
    snapshots = defaultdict(dict)
    paths = sorted(set(raw.glob('*/*.json.gz')) | set((raw / 'centaline' / 'listings').glob('*retail.json.gz')) |
                   set((raw / 'raw' / 'listings').glob('*retail.json.gz')))
    for path in paths:
        source = 'centaline' if path.parent.name == 'listings' else path.parent.name
        if source not in NAMES:
            continue
        match = re.search(r'(\d{4})-?(\d{2})-?(\d{2})', path.name)
        if not match:
            continue
        day = '-'.join(match.groups())
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            payload = json.load(f)
        if isinstance(payload, dict):
            # Failed/blocked attempts are not empty successful market snapshots.
            if payload.get('status') in ('blocked', 'error', 'failed'):
                continue
            payload = payload.get('items', payload.get('listings', payload.get('rows', [])))
        snapshots[source][day] = [normalize(r, source, day) for r in payload if isinstance(r, dict) and r.get('id')]
    return snapshots


def history(snapshots, places, collected):
    first_seen, events, active = {}, defaultdict(Counter), {}
    gone_records = {}
    for source, runs in sorted(snapshots.items()):
        previous = {}
        for day, rows in sorted(runs.items()):
            current = {identity(r): r for r in rows}
            for key, r in current.items():
                first_seen.setdefault(key, day)
                if key not in previous:
                    events[day]['new', key] += 1
                gone_records.pop(key, None)
            for key, r in previous.items():
                if key not in current:
                    events[day]['gone', key] += 1
                    gone_records[key] = (day, r)
            active.setdefault(day, {})[source] = current
            previous = current
    if not active:
        return first_seen, dict(areas={}, gone=[])
    # Replay snapshots at weekly intervals, carrying each source's last observation forward.
    start = date.fromisoformat(min(active))
    start -= timedelta(days=start.weekday())
    end = date.fromisoformat(collected)
    state, result = {}, defaultdict(list)
    placed_cache = {}
    def placed(r):
        key = json.dumps(r, sort_keys=True)
        if key not in placed_cache:
            placed_cache[key] = places.place(r)
        return placed_cache[key]
    day_rows = {key: r for runs in snapshots.values() for rows in runs.values() for r in rows for key in [identity(r)]}
    cursor = start
    while cursor <= end:
        last = min(cursor + timedelta(days=6), end).isoformat()
        new, gone = Counter(), Counter()
        for day in sorted(d for d in active if cursor.isoformat() <= d <= last):
            state.update(active[day])
            for (kind, key), count in events[day].items():
                p = placed(day_rows[key])
                if p:
                    (new if kind == 'new' else gone)[p['d']] += count
        rows = [p for current in state.values() for r in current.values() if (p := placed(r))]
        listed = Counter(x['d'] for x in merge(rows, first_seen))
        for d in sorted(set(listed) | set(new) | set(gone) | set(result)):
            result[d].append(dict(week=cursor.isoformat(), listed=listed[d], new=new[d], gone=gone[d]))
        cursor += timedelta(days=7)
    cutoff = (end - timedelta(days=90)).isoformat()
    gone = [dict(id=':'.join(key), d=p['d'], since=first_seen[key], gone=day)
            for key, (day, r) in sorted(gone_records.items()) if day >= cutoff and (p := placed(r))]
    return first_seen, dict(areas=dict(sorted(result.items())), gone=gone)


def build(root=ROOT, write=True):
    data = root / 'web/public/data'
    scraper = root / 'hk-rent-scraper'
    places = Places(json.loads((data / 'units.geojson').read_text())['features'], data / 'units')
    snapshots = read_snapshots(scraper / 'data')
    rows = []
    paths = sorted((scraper / 'out').glob('listings_*.csv'))
    centaline = scraper / 'out/centaline_listings.csv'
    if centaline.exists():
        paths.append(centaline)
    for path in paths:
        source = 'centaline' if path == centaline else path.stem.removeprefix('listings_')
        with path.open(encoding='utf-8-sig', newline='') as f:
            rows.extend(normalize(r, source) for r in csv.DictReader(f))
    # A source whose snapshot holds no readable rows for its CSV's run date (a raw shape the merge does not
    # parse) uses the CSV itself as that day's snapshot, so the snapshot never empties a source.
    by_source = defaultdict(list)
    for r in rows:
        by_source[r['source']].append(r)
    for source, source_rows in by_source.items():
        days = {r['collected'] for r in source_rows if r['collected']}
        if len(days) == 1 and not snapshots.get(source, {}).get(day := days.pop()):
            snapshots[source][day] = source_rows
        for day in [d for d, runs in snapshots.get(source, {}).items() if not runs]:
            del snapshots[source][day]
    snapshots = {s: runs for s, runs in snapshots.items() if runs}
    collected = max([r['collected'] for r in rows if r['collected']] +
                    [day for runs in snapshots.values() for day in runs], default=date.today().isoformat())
    # The latest successful snapshot determines membership; CSV enriches matching rows.
    csv_by_id = {identity(r): r for r in rows}
    for source, runs in sorted(snapshots.items()):
        latest = max(runs)
        rows = [r for r in rows if r['source'] != source]
        rows.extend({**r, **csv_by_id.get(identity(r), {}), 'collected': latest} for r in runs[latest])
    first_seen, hist = history(snapshots, places, collected)
    counts = Counter(r['source'] for r in rows)
    placed = [p for r in rows if (p := places.place(r))]
    items = merge(placed, first_seen)
    outputs = {'listings.json': dict(collected=collected, sources=[dict(id=s, name=NAMES.get(s, s), count=n)
                       for s, n in sorted(counts.items())], items=items),
               'areas.json': area_summary(items, collected), 'history.json': hist}
    encoded = {name: json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')) for name, value in outputs.items()}
    if sum(len(value.encode()) for value in encoded.values()) >= 6_000_000:
        raise ValueError('listings output exceeds 6 MB')
    if write:
        out = data / 'listings'
        out.mkdir(parents=True, exist_ok=True)
        for name, value in encoded.items():
            (out / name).write_text(value, encoding='utf-8')
    print('listings:', dict(sorted(counts.items())), 'placed:', dict(sorted(Counter(p['placed_by'] for p in placed).items())),
          'snapped:', sum(p['unit'] is not None for p in placed), 'duplicates:', len(placed) - len(items),
          'dropped:', len(rows) - len(placed), 'bytes:', sum(len(v.encode()) for v in encoded.values()))
    return outputs


if __name__ == '__main__':
    build()
