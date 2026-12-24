"""產生 js/routes.js：用 OSRM（OpenStreetMap 路網）取路線，用 AWS Terrain Tiles 取高度。

只在新增或修改路線時才需要跑：python3 tools/routes.py（需要 numpy、pillow）
"""
import io, json, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

STEP, LEAD, TAIL = 10, 200, 700   # 取樣間距、起點前與終點後多留的公尺數
# length 要是 1200（檢查站間距）的倍數。decks：橋，(起點, 終點) 之間不看地形、直接連過去，第三個值是中央拱起多少；flat：市區，這個範圍內的地面壓平
PLACES = [
    dict(id='north', group='台灣', name='台北北海岸', road='台 2 線・白沙灣往石門', src='tw', length=6000,
         via=[(121.5230, 25.2830), (121.6340, 25.2300)], skip=1000),
    dict(id='taipei', group='台灣', name='台北信義路', road='中正紀念堂往台北 101', src='tw', length=4800,
         via=[(121.5190, 25.0372), (121.5700, 25.0329)], flat=1500),
    dict(id='northeast', group='台灣', name='東北角海岸', road='台 2 線・繞過三貂角', src='tw', length=6000,
         via=[(121.9500, 25.0180), (121.9250, 24.9680)], skip=4000),
    dict(id='kenting', group='台灣', name='墾丁', road='台 26 線・墾丁往鵝鑾鼻', src='tw', length=6000,
         via=[(120.7980, 21.9445), (120.8480, 21.9080)], skip=300),
    dict(id='us101', group='舊金山灣區', name='101 公路', road='舊金山機場往 Burlingame', src='us', length=7200,
         via=[(-122.3930, 37.6400), (-122.2500, 37.5150)], skip=600),
    dict(id='i280', group='舊金山灣區', name='280 公路', road='水晶泉水庫旁', src='us', length=7200,
         via=[(-122.4080, 37.5850), (-122.2560, 37.4330)], skip=1500, decks=[(5400, 6300, 0)]),
    dict(id='goldengate', group='舊金山灣區', name='金門大橋', road='101 公路・舊金山往 Marin', src='us', length=4800,
         via=[(-122.4480, 37.8005), (-122.5080, 37.8720)], skip=1500,
         decks=[(1250, 4250, 8)], towers=[(37.8141, -122.4778), (37.8254, -122.4792)]),
    dict(id='hwy1', group='舊金山灣區', name='加州一號公路', road='Montara 往 El Granada', src='us', length=6000,
         via=[(-122.5150, 37.5480), (-122.4430, 37.4700)], skip=250),
]
R = 6378137.0
def merc(lon, lat): return R * math.radians(lon), R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'route-builder'}), timeout=40) as r: return r.read()
        except Exception as e: err = e
    raise err

Z, tiles = 14, {}
def dem_tile(k):
    a = np.asarray(Image.open(io.BytesIO(get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png'))).convert('RGB')).astype(float)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def dem(pts):
    size = 2 * math.pi * R / 2 ** Z
    g = [((x + math.pi * R) / size, (math.pi * R - y) / size) for x, y in pts]
    need = {(int(a), int(b)) for a, b in g} - tiles.keys()
    with ThreadPoolExecutor(8) as ex:
        for k, v in zip(need, ex.map(dem_tile, need)): tiles[k] = v
    return np.array([tiles[int(a), int(b)][int((b % 1) * 256), int((a % 1) * 256)] for a, b in g])

def smooth(v, sigma):
    n = int(sigma * 3) + 1; k = np.exp(-0.5 * (np.arange(-n, n + 1) / sigma) ** 2); k /= k.sum()
    pad = np.concatenate([2 * v[0] - v[n:0:-1], v, 2 * v[-1] - v[-2:-n - 2:-1]])   # 兩端對稱延伸，不會縮短
    return np.convolve(pad, k, 'valid')
def resample(x, y, step):
    d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))]); s = np.arange(0, d[-1], step)
    return np.interp(s, d, x), np.interp(s, d, y)

out = []
for p in PLACES:
    path = ';'.join(f'{a},{b}' for a, b in p['via'])
    r = json.loads(get(f'https://router.project-osrm.org/route/v1/driving/{path}?overview=full&geometries=geojson&steps=true&continue_straight=true'))['routes'][0]
    names = [f"{s['name']}|{s.get('ref','')}:{s['distance']:.0f}" for l in r['legs'] for s in l['steps'] if s['distance'] > 150]
    lon0, lat0 = r['geometry']['coordinates'][0]; ox, oy = merc(lon0, lat0); k = math.cos(math.radians(lat0))
    pts = np.array([merc(*c) for c in r['geometry']['coordinates']])
    x, y = (pts[:, 0] - ox) * k, (pts[:, 1] - oy) * k
    x, y = resample(x, y, 2); x, y = smooth(x, 9), smooth(y, 9)     # 把折線修圓
    x, y = resample(x, y, STEP)
    start = p.get('skip', 0) // STEP; count = (LEAD + p['length'] + TAIL) // STEP + 1
    total = len(x) * STEP; x, y = x[start:start + count], y[start:start + count]
    raw = np.maximum(dem(list(zip(x / k + ox, y / k + oy))), 1.5)
    h = raw.copy(); info = {}
    if 'flat' in p: raw[:] = h[:] = smooth(np.array([np.percentile(raw[max(0, i - 60):i + 60], 15) for i in range(len(h))]), 40); info['flat'] = p['flat']  # 市區高度圖含大樓，取地面
    for a, b, arch in p.get('decks', []):
        a, b = (a + LEAD) // STEP, (b + LEAD) // STEP; t = np.linspace(0, 1, b - a + 1); raw[a:b + 1] = h[a:b + 1] = raw[a] + (raw[b] - raw[a]) * t + arch * np.sin(np.pi * t)
    # 樹、天橋、隧道上方的山會讓高度突起：先取附近低值，再修平
    w = 6; pad = np.pad(h, w, 'edge'); low = np.array([np.percentile(pad[i:i + 2 * w + 1], 30) for i in range(len(h))])
    h = smooth(low, 7)
    # 坡度上限 8%（往低的那側修）
    for rng in (range(1, len(h)), range(len(h) - 2, -1, -1)):
        prev = -1 if rng.step > 0 else 1
        for i in rng: h[i] = min(h[i], h[i + prev] + 0.08 * STEP)
    h = smooth(h, 4)
    if 'decks' in p: info['decks'] = [d[:2] for d in p['decks']]
    if 'towers' in p:
        near = lambda q: int(np.argmin(np.hypot(x - (q[0] - ox) * k, y - (q[1] - oy) * k))) * STEP - LEAD
        info['towers'] = [near(merc(lon, lat)) for lat, lon in p['towers']]
    head = np.unwrap(np.arctan2(np.diff(x), np.diff(y))); curve = np.abs(np.diff(head)) / STEP
    ll=lambda i:(round(math.degrees(2*math.atan(math.exp((y[i]/k+oy)/R))-math.pi/2),4),round(math.degrees((x[i]/k+ox)/R),4))
    tight=[(int(i)*STEP-LEAD,round(1/c)) for i,c in enumerate(curve) if c>1/70][:6]
    print('  raw', raw[::25].round().astype(int).tolist(), '\n  h  ', h[::25].round().astype(int).tolist())
    print(p['id'],ll(LEAD//STEP),ll((LEAD+p['length'])//STEP),'tight',tight, f"route {total:.0f} m need {count * STEP}", 'h', h.min().round(1), h.max().round(1), 'minR', round(1 / smooth(curve, 1).max()),
          'grade', round(np.abs(np.diff(h)).max() / STEP, 3), 'cut', round((raw - h).max(), 1), 'fill', round((h - raw).max(), 1), info, names, 'end', len(x) == count, flush=True)
    flat = np.round(np.stack([x, y, h], 1) * 10).astype(int)
    delta = np.concatenate([flat[:1], np.diff(flat, axis=0)]).ravel().tolist()
    out.append({**{a: p[a] for a in ('id', 'group', 'name', 'road', 'src', 'length')}, 'origin': [round(lon0, 6), round(lat0, 6)], **info, 'path': delta})

with open('js/routes.js', 'w') as f:
    f.write('// 由 tools/routes.py 產生，請不要手改。路線 © OpenStreetMap contributors（ODbL），高度取自 AWS Terrain Tiles。\n'
            f'// path：每 {STEP} 公尺一點的 [東, 北, 高]，單位 0.1 公尺，存相鄰差值；第一點在起跑線後方 {LEAD} 公尺。\n'
            f'export const STEP = {STEP}, LEAD = {LEAD};\nexport const PLACES = [\n')
    for o in out: f.write('  ' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + ',\n')
    f.write('];\n')
