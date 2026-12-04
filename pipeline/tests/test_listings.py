"""Offline fixtures for advertised shop placement and snapshot history."""
import gzip
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import listings as L


def feature(i=1, x=114.17, en='G/F, TEST BUILDING, 20 TEST STREET', tc='測試街20號測試大廈'):
    return dict(geometry=dict(coordinates=[x, 22.3]), properties=dict(id=i, en=en, tc=tc, d='61', sl=1))


def row(id='a', **kwargs):
    return dict(source='link', id=id, collected='2026-12-03', floor_class='street',
                size_sqft='100', rent='10000', street_en='TEST STREET', **kwargs)


def test_placement_and_same_street_snap():
    places = L.Places([feature(), feature(2, 114.17005, '20 OTHER STREET', '另一街20號')])
    p = places.place(row(lat=22.3, lon=114.17005))
    assert p['placed_by'] == 'source' and p['unit'] == 1 and p['d'] == '61'
    assert places.place(row(street_no='20'))['placed_by'] == 'address'
    assert places.place(row(building_en='TEST BUILDING'))['placed_by'] == 'building'
    assert places.place(row())['placed_by'] == 'street'
    assert places.place(dict(source='link', id='unknown')) is None
    p = places.place({**row(lat=22.3, lon=114.17), 'floor_class': 'upstairs'})
    assert p['unit'] is None
    p = places.place({**row(lat=22.3, lon=114.17), 'street_en': 'UNKNOWN STREET'})
    assert p['unit'] is None


def test_duplicates_and_unknown_values():
    places = L.Places([feature()])
    a = places.place(row(lat=22.3, lon=114.17))
    b = {**a, 'source': 'ha', 'id': 'b', 'size_sqft': 108, 'rent': 11000, 'url': 'https://example.org/b'}
    merged = L.merge([a, b], {('link', 'a'): '2026-11-01'})
    assert len(merged) == 1 and len(merged[0]['links']) == 2
    assert merged[0]['since'] == '2026-11-01'
    assert L.merge([b, a], {}) == L.merge([a, b], {})
    for change in ({'size_sqft': 109}, {'rent': 11001}, {'floor_class': 'upstairs'}, {'rent': ''}):
        assert len(L.merge([a, {**b, **change}], {})) == 2


def test_one_source_merges_only_the_same_unit():
    places = L.Places([feature()])
    a = places.place(row(lat=22.3, lon=114.17))
    b = {**a, 'id': 'b', 'url': 'https://example.org/b'}
    assert len(L.merge([a, b], {})) == 2
    a, b = {**a, 'unit_key': 'Retail|7'}, {**b, 'unit_key': 'Retail|7'}
    assert len(L.merge([a, b], {})) == 1


def test_snapshots_first_seen_gone_and_reappearance(tmp_path):
    places = L.Places([feature()])
    snapshots = {'link': {'2026-08-01': [row('old')], '2026-08-02': [],
                          '2026-11-25': [row('a'), row('b')], '2026-12-03': [row('a')]}}
    first, history = L.history(snapshots, places, '2026-12-03')
    assert first['link', 'a'] == '2026-11-25'
    assert [x['id'] for x in history['gone']] == ['link:b']
    assert history['areas']['61'][-1]['gone'] == 1
    assert history['areas']['61'][-1]['listed'] == 1
    snapshots['link']['2026-12-04'] = [row('a'), row('b')]
    assert L.history(snapshots, places, '2026-12-04')[1]['gone'] == []
    path = tmp_path / 'link/20261203.json.gz'
    path.parent.mkdir()
    with gzip.open(path, 'wt') as f:
        json.dump({'items': [row()]}, f)
    assert L.read_snapshots(tmp_path)['link']['2026-12-03'][0]['id'] == 'a'


def test_medians_require_five_known_street_values():
    items = [dict(d='61', floor='street', psf=10+i, sqft=100+i, since='2026-12-01') for i in range(5)]
    assert L.area_summary(items[:4], '2026-12-03')['61']['psf'] is None
    result = L.area_summary(items, '2026-12-03')['61']
    assert result == dict(count=5, psf=12, sqft=102, new=5)
    items[-1]['psf'] = None
    assert L.area_summary(items, '2026-12-03')['61']['psf'] is None
    items[-1]['floor'] = 'mall'
    assert L.area_summary(items, '2026-12-03')['61']['sqft'] is None


def test_centaline_adaptation_and_last_lease():
    row = L.normalize(dict(id='abc', name_en='Shop Name', zone='Kowloon', district='Sham Shui Po',
                           floor='Ground Floor', lat=22.3, lon=114.17, collected='2026-12-03',
                           last_let='2025-01-01', last_rent='5000', last_area_sqft='200'), 'centaline')
    assert row['floor_class'] == 'street'
    assert row['url'] == 'https://oir.centanet.com/en/lease/retail/kowloon-sham-shui-po-shop-name/detail/abc/'
    p = L.Places([feature()]).place(row)
    assert L.merge([p], {})[0]['last'] == dict(let='2025-01-01', rent=5000, sqft=200)


def test_spatial_candidates_match_exhaustive_search():
    import random
    rng = random.Random(7)
    features = [feature(i, 114.17 + rng.uniform(-.01, .01)) for i in range(100)]
    for f in features:
        f['geometry']['coordinates'][1] += rng.uniform(-.01, .01)
    places = L.Places(features)
    rows = []
    for i in range(100):
        at = (114.17 + rng.uniform(-.001, .001), 22.3 + rng.uniform(-.001, .001))
        assert places.nearest(at) == min(places.units, key=lambda u: (L.distance(at, u['at']), u['id']))
        rows.append({**row(str(i)), 'at': at, 'unit': i % 8 if i % 3 == 0 else None, 'd': '61',
                     'url': str(i)})
    groups = []
    for r in sorted(rows, key=L.identity):
        g = next((g for g in groups if all(L.duplicate(r, x) for x in g)), None)
        if g is None:
            groups.append([r])
        else:
            g.append(r)
    assert [sorted(x['url'] for x in g) for g in groups] == [sorted(x['url'] for x in item['links'])
                                                            for item in L.merge(rows, {})]
