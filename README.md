# 壓車 Bike Live

用 iPad 前鏡頭玩的第一人稱重機遊戲，沿著海岸公路一路騎。坐在 iPad 前面，身體往哪邊倒，車就往哪邊壓。

**直接玩：** <https://timemap26-sudo.github.io/bike_live/>（請用 Safari 開啟，並允許使用相機）

## 在哪裡騎

選單可以選地點。除了原本的「海岸公路」遊戲場景，還有**真實衛星圖**：衛星影像貼在真實地形上，沿著真實道路騎到終點。

| 地區 | 路線 |
| --- | --- |
| 台灣 | 台北北海岸、台北信義路、東北角海岸、墾丁、日月潭、合歡山武嶺、台東三仙台、澎湖跨海大橋 |
| 舊金山灣區 | 101 公路、280 公路、金門大橋、加州一號公路 |
| 美國西部 | 大蘇爾、拉斯維加斯大道、紀念碑谷、大峽谷 |
| 世界名景 | 日本富士山、巴黎香榭麗舍、瑞士少女峰山谷、義大利阿瑪菲海岸、澳洲大洋路、南非查普曼峰 |

- 每條 2.4 到 7.2 公里，沿路有景點名牌。騎到終點或時間歸零就結束，**先放下雙手再舉高**就能再騎一次（架在桌上的兩種鏡頭玩法都可以）。
- 右上角可以切換「空拍視角」和「騎士視角」。
- 需要網路。影像是平面照片貼在地形上，所以只有金門大橋、台北 101、艾菲爾鐵塔、凱旋門和拉斯維加斯的幾座地標是立體的。

## 玩法

- **闖關**：計時、閃車、拚高分。
- **兜風**：不計時、不會撞車，會自動跟車和過彎，騎到終點為止。手放下也會以約 60 km/h 慢慢騎，抬手加速；經過景點會報名字。

選單的「路上有其他車」可以關掉，兩種玩法都適用；闖關仍會有施工圍欄和三角錐，最高分另外記錄。

兩種玩法在真實路線上遇到髮夾彎都會自動減速。

## 怎麼操作

**抬手油門（預設）**

| 動作 | 效果 |
| --- | --- |
| 身體左右側彎 | 轉彎，彎多少就轉多少（標準靈敏度約 25 度到底） |
| 雙手向兩側抬高 | 加速，抬越高車速越快：垂下約 40 km/h，平舉約 120 km/h，斜舉過肩約 187 km/h |
| 按螢幕上的「跳」 | 跳過施工圍欄，也可以直接繞開 |

這個模式的車速只看手的高度，不會消耗氮氣。

**前趴衝刺**

| 動作 | 效果 |
| --- | --- |
| 身體左右倒，或轉動手上的「把手」 | 轉彎、閃車 |
| 往前趴 | 衝刺，會消耗氮氣 |
| 往後坐 | 煞車 |
| 雙手抬過肩膀 | 跳過施工圍欄 |

- 每 1.2 公里有一個檢查站，通過會加時間並進入下一段海岸：斷崖公路、白浪沙灘、夕陽漁港、月光海岸。
- 貼著車子超過去有加分，連續貼車會累積連擊。珍珠奶茶可以補氮氣。
- 撞車會掉速度，並少 3 秒。時間歸零就結束。

### 擺設

- **架在桌上（建議）**：iPad 橫放立好，人坐在約一個手臂遠，頭和兩邊肩膀都要入鏡。用抬手油門時再退後一點，讓抬起的手肘也在畫面裡。
- **雙手拿著**：把 iPad 當成把手左右轉，跳躍按螢幕上的按鈕。請先鎖定螢幕旋轉。
- 如果有開「人物置中」（Center Stage），請在控制中心關掉，不然鏡頭會自己追著人跑，動作會變得不明顯。
- 想要全螢幕：Safari 的分享選單 →「加入主畫面」。
- 沒有鏡頭也能玩：選單裡的「改用手指玩」，或用鍵盤方向鍵加空白鍵。

## 隱私

影像只在裝置上辨識，不會錄影、不會存檔，也不會上傳。所有程式與模型都放在這個 repo。

選真實衛星圖時，會向下列圖資網站下載地圖圖磚（對方會看到 IP 與圖磚編號，和一般線上地圖一樣）；頁面的 CSP 禁止連到其他網站。

## 開發

沒有建置步驟，都是原生 ES modules。

```bash
npm start
```

開啟 <http://localhost:8080>。相機只能在 `localhost` 或 https 使用，所以要在 iPad 上測試請用部署後的網址。

```bash
npm test
```

| 檔案 | 內容 |
| --- | --- |
| `js/control.js` | 身體關鍵點 → 轉向、油門、衝刺、煞車、跳躍（手感門檻都在這裡） |
| `js/game.js` | 規則、物理、車流 |
| `js/earth.js` | 真實衛星圖：影像圖磚、地形、路面、橋 |
| `js/route.js`、`routes.js` | 真實路線；資料由 `tools/routes.py` 產生，要加路線就改那裡 |
| `js/sights.js` | 景點名牌的名稱與座標 |
| `js/pose.js` | 相機與 MediaPipe |
| `js/world.js`、`scenery.js`、`models.js`、`build.js` | three.js 畫面、街景、車輛模型 |
| `js/audio.js` | 即時合成的音效 |
| `js/main.js` | 流程、HUD、輸入 |

`fonts/lubrifont-coast.woff2` 與 `lubrifont-sights.woff2`（景點用字，範圍列在 CSS 的 `unicode-range`）只包含介面用到的字。介面或招牌加了新的字，要重新產生子集，否則新字會改用系統字型。

## 圖資來源

- 台灣影像：[內政部國土測繪中心](https://maps.nlsc.gov.tw/) 正射影像，抓不到時改用 Esri
- 美國與其他國家影像：[Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9)（Esri, Maxar, Earthstar Geographics），美國路線抓不到時改用 USGS The National Map
- 地形：[Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)（Mapzen；SRTM、NED、ETOPO1 等）
- 路線：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL），由 OSRM 規劃

## 第三方授權

- [three.js](https://threejs.org) 0.188.0，MIT
- [MediaPipe Tasks Vision](https://developers.google.com/mediapipe) 0.10.21 與 Pose Landmarker Lite，Apache-2.0
- [WDXL Lubrifont TC](https://fonts.google.com/specimen/WDXL+Lubrifont+TC)，SIL Open Font License 1.1
