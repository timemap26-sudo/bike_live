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
    dict(id='sunmoon', group='台灣', name='日月潭', road='環湖公路', src='tw', length=6000, round=13,
         via=[(120.9120, 23.8680), (120.9310, 23.8500), (120.9090, 23.8480)], skip=1500),
    dict(id='wuling', group='台灣', name='合歡山武嶺', road='台 14 甲線・公路最高點', src='tw', length=6000, round=17, wide=1, grade=0.12,
         via=[(121.2350, 24.1130), (121.3080, 24.1800)], skip=1700),
    dict(id='sanxiantai', group='台灣', name='台東三仙台', road='台 11 線・東海岸', src='tw', length=6000, round=13,
         via=[(121.3850, 23.1000), (121.4100, 23.2000)], skip=1200),
    dict(id='penghu', group='台灣', name='澎湖跨海大橋', road='203 縣道・白沙往西嶼', src='tw', length=6000,
         via=[(119.5750, 23.6630), (119.5050, 23.6050)]),
    dict(id='bigsur', group='美國西部', name='大蘇爾', road='加州一號公路・比克斯比大橋', src='us', length=7200,
         via=[(-121.9140, 36.4180), (-121.8850, 36.2900)], decks=[(4380, 4740, 0), (5480, 5760, 0)]),
    dict(id='vegas', group='美國西部', name='拉斯維加斯大道', road='歡迎看板往 The STRAT', src='us', length=6000, flat=2500,
         via=[(-115.1724, 36.0860), (-115.1724, 36.1045), (-115.1726, 36.1110), (-115.1673, 36.1287), (-115.1560, 36.1465)], bearing='15,60'),
    dict(id='monument', group='美國西部', name='紀念碑谷', road='US 163・阿甘公路', src='us', length=7200, wide=1,
         via=[(-109.9750, 37.1150), (-110.2000, 36.9700)], skip=2200),
    dict(id='canyon', group='美國西部', name='大峽谷', road='南緣沙漠景觀路', src='us', length=7200, round=13, wide=1,
         via=[(-112.0850, 36.0400), (-111.8300, 36.0400)], skip=700),
    dict(id='fuji', group='世界名景', name='日本富士山', road='富士昴線・河口湖上山', src='world', length=6000, wide=1,
         via=[(138.7560, 35.4800), (138.7200, 35.4100)], skip=2500),
    dict(id='paris', group='世界名景', name='巴黎香榭麗舍', road='協和廣場往凱旋門', src='world', length=2400, flat=2500,
         via=[(2.3230, 48.8652), (2.2700, 48.8830)]),
    dict(id='swiss', group='世界名景', name='瑞士少女峰山谷', road='盧達本納往施特歇爾貝格', src='world', length=4800, round=13, wide=1,
         via=[(7.9080, 46.6050), (7.9010, 46.5500)], skip=700),
    dict(id='amalfi', group='世界名景', name='義大利阿瑪菲海岸', road='SS163・波西塔諾往普萊亞諾', src='world', length=6000, round=17,
         via=[(14.4750, 40.6320), (14.5750, 40.6270)], grade=0.1, skip=500),
    dict(id='ocean', group='世界名景', name='澳洲大洋路', road='十二門徒岩往坎貝爾港', src='world', length=7200,
         via=[(143.1500, -38.6850), (142.9900, -38.6190)]),
    dict(id='capetown', group='世界名景', name='南非查普曼峰', road='豪特灣往諾德胡克', src='world', length=6000, round=13, wide=1,
         via=[(18.3570, -34.0450), (18.3750, -34.1150)], grade=0.12, skip=500),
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
import sys
only = sys.argv[1:]   # 除錯用：只看指定路線，不寫檔
for p in PLACES:
    if only and p['id'] not in only: continue
    path = ';'.join(f'{a},{b}' for a, b in p['via'])
    r = json.loads(get(f'https://router.project-osrm.org/route/v1/driving/{path}?overview=full&geometries=geojson&steps=true&continue_straight=true' + (f"&bearings={';'.join([p['bearing']] * len(p['via']))}" if 'bearing' in p else '')))['routes'][0]
    names = [f"{s['name']}|{s.get('ref','')}:{s['distance']:.0f}" for l in r['legs'] for s in l['steps'] if s['distance'] > 150]
    lon0, lat0 = r['geometry']['coordinates'][0]; ox, oy = merc(lon0, lat0); k = math.cos(math.radians(lat0))
    pts = np.array([merc(*c) for c in r['geometry']['coordinates']])
    x, y = (pts[:, 0] - ox) * k, (pts[:, 1] - oy) * k
    x, y = resample(x, y, 2); w = p.get('round', 9); x, y = smooth(x, w), smooth(y, w)     # 把折線修圓；round 越大，髮夾彎修得越緩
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
        for i in rng: h[i] = min(h[i], h[i + prev] + p.get('grade', 0.08) * STEP)
    h = smooth(h, 4)
    if 'decks' in p: info['decks'] = [d[:2] for d in p['decks']]
    if 'wide' in p: info['wide'] = 1
    if 'towers' in p:
        near = lambda q: int(np.argmin(np.hypot(x - (q[0] - ox) * k, y - (q[1] - oy) * k))) * STEP - LEAD
        info['towers'] = [near(merc(lon, lat)) for lat, lon in p['towers']]
    head = np.unwrap(np.arctan2(np.diff(x), np.diff(y))); curve = np.abs(np.diff(head)) / STEP
    ll=lambda i:(round(math.degrees(2*math.atan(math.exp((y[i]/k+oy)/R))-math.pi/2),4),round(math.degrees((x[i]/k+ox)/R),4))
    tight=[(int(i)*STEP-LEAD,round(1/c)) for i,c in enumerate(curve) if c>1/70][:6]
    if only: print('  每 40 公尺', [(i * STEP - LEAD, round(raw[i])) for i in range(0, len(raw), 4)])
    print('  raw', raw[::25].round().astype(int).tolist(), '\n  h  ', h[::25].round().astype(int).tolist())
    print(p['id'],ll(LEAD//STEP),ll((LEAD+p['length'])//STEP),'tight',tight, f"route {total:.0f} m need {count * STEP}", 'h', h.min().round(1), h.max().round(1), 'minR', round(1 / smooth(curve, 1).max()),
          'grade', round(np.abs(np.diff(h)).max() / STEP, 3), 'cut', round((raw - h).max(), 1), 'fill', round((h - raw).max(), 1), info, names, 'end', len(x) == count, flush=True)
    flat = np.round(np.stack([x, y, h], 1) * 10).astype(int)
    delta = np.concatenate([flat[:1], np.diff(flat, axis=0)]).ravel().tolist()
    out.append({**{a: p[a] for a in ('id', 'group', 'name', 'road', 'src', 'length')}, 'origin': [round(lon0, 6), round(lat0, 6)], **info, 'path': delta})

if not only:
    with open('js/routes.js', 'w') as f:
        f.write('// 由 tools/routes.py 產生，請不要手改。路線 © OpenStreetMap contributors（ODbL），高度取自 AWS Terrain Tiles。\n'
                f'// path：每 {STEP} 公尺一點的 [東, 北, 高]，單位 0.1 公尺，存相鄰差值；第一點在起跑線後方 {LEAD} 公尺。\n'
                f'export const STEP = {STEP}, LEAD = {LEAD};\nexport const PLACES = [\n')
        for o in out: f.write('  ' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + ',\n')
        f.write('];\n')
