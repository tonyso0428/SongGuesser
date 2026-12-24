<div align="center">

<img src="public/favicon.svg" width="84" alt="SongGuesser icon" />

# SongGuesser · 音感日和

**多語金曲猜歌網站：30,898 首四語曲庫、雙維度常態分佈難度引擎與即時多人連線對戰。**

內建日語・粵語・華語・英文四大分片曲庫、正交「歌手闊度 × 曲目深度」高斯難度模型、
動態題池防重複冷卻演算法，以及基於 Cloudflare Durable Objects 的零成本線上對戰房間。

[![線上遊玩](https://img.shields.io/badge/線上遊玩-Cloudflare%20Workers-10b981?logo=cloudflare&logoColor=white)](https://jp-song-guesser.japansongguess.workers.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![曲庫規模](https://img.shields.io/badge/曲庫-30%2C898%20首-f59e0b)](public/data/catalog-index.json)
[![測試](https://img.shields.io/badge/Vitest-66%20項通過-10b981?logo=vitest&logoColor=white)](tests)

[快速開始](#快速開始) · [核心機制](#核心機制) · [架構分層](#架構分層) · [部署到 Cloudflare](#部署到-cloudflare-workers) · [文件索引](#文件索引) · [English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md)

</div>

---

**音感日和（SongGuesser）** 是一款採用 React 19、Vite 與 Cloudflare Workers + Durable Objects 打造的全繁體中文多語猜歌網站。所有音訊均串流自 Apple Music / iTunes 官方公開 30 秒試聽連結（完全不託管任何完整版權音檔），支援單人挑戰、每日全球同步挑戰，以及與好友即時搶答的多人連線房間。

- **30,898 首去重四語分片曲庫。** 依玩家勾選語系按需載入 JSON 分片：英文（`10,943` 首，1970+）、華語（`7,084` 首，1980+）、日語（`6,572` 首，1990+）、粵語（`6,299` 首，1975+）。支援多語系複選大亂鬥並自動平衡各語系與各分類出題權重。
- **「歌手闊度 × 曲目深度」雙維度常態分佈難度系統。** 將難度拆分為兩個獨立 `0–100` 指標：**歌手闊度（Breadth）** 控制解鎖前幾名最出名歌手並以高斯鐘形曲線集中於頂尖巨星（同時校正巨星曲數膨脹偏差）；**曲目深度（Depth）** 控制每位歌手從第 1 首成名曲到全專輯冷門 B-side 的解鎖深度。主畫面提供 **🌟 簡單 · 🎯 普通 · 🔥 困難（均衡／廣度專精／深度專精） · ⚡ 極限 · 💀 地獄** 五階快選，展開自訂抽屜則可拖曳 `0–100` 連續函數滑桿。
- **Cloudflare Durable Objects 即時多人對戰。** 一鍵建立 4 碼房號與邀請連結，支援最多 12 人同步聽歌搶答、速度計分與首答加成、作答鎖定至揭曉畫面統一公布對錯，以及中途加入自動觀戰。
- **偽隨機與動態題池冷卻防重複。** 單人（`localStorage`）與多人房間（Durable Object 持久化儲存）皆維護單調遞增已播紀錄，依當前篩選歌池大小自動縮放冷卻視窗 `min(800, floor(N * 0.65))`，切換主題、語系或歌手時絕不重置歷史冷卻池。
- **多元玩法與細節體驗。** 支援選擇題（4／6／9 選 1）、手打歌名（支援日文羅馬拼音與繁簡中文別名自動補全）、「猜動漫／劇名／電影」（含專屬 `workOnly` 配樂／OST）、`0.5 秒（×2 積分）`／`1 秒（×1.5 積分）` 極限前奏挑戰、多選指定歌手（純該歌手選項或全庫干擾）、智慧同語系／同聲線干擾選項，以及跨曲目記憶的全域音量控制與深淺黑膠主題切換。

---

## 快速開始

```bash
git clone https://github.com/tonyso0428/SongGuesser.git
cd SongGuesser
npm install
npm test              # 執行 12 個測試檔（66 項單元與整合測試）
npm run build         # 執行 tsc --noEmit && vite build
npm run dev           # 啟動本地 Vite + Cloudflare Worker 開發伺服器
```

> **Windows PowerShell 提示**：若系統執行原則封鎖 `.ps1` 指令碼，請改用 `npm.cmd` 與 `npx.cmd`。

## 核心機制

### 共享核心引擎（`shared/`）

| 模組 | 職責說明 |
| :--- | :--- |
| [`difficulty.ts`](shared/difficulty.ts) | 雙維度常態分佈核心純函數：計算歌手闊度閘門 $K(B, M)$、曲目深度閘門 $L(D, N_a)$、高斯鐘形權重與高難度長尾偏移、指定歌手模式闊度豁免、猜作品模式保底，以及極端 `(0, 0)` 設定下自動擴充干擾選項池。 |
| [`cooldown.ts`](shared/cooldown.ts) | 單調播放紀錄（上限 2,000 首）投影至當前題池，依 `未播過 → 已過冷卻 → 冷卻中 LRU` 三層防重複抽題，冷卻窗口隨題池動態縮放 `min(800, floor(N * 0.65))`。 |
| [`distractors.ts`](shared/distractors.ts) | Efraimidis-Spirakis 無放回加權抽樣（`weightedShuffleSongs`）、語系與分類雙層權重平衡，以及五階同語系・同聲線・同分類智慧干擾選項排序。 |
| [`scoring.ts`](shared/scoring.ts) | 單人連擊／延長扣分與多人搶答速度計分公式，支援 `0.5s`（×2.0）、`1s`（×1.5）、`3s`（×1.0）片段倍率。 |
| [`search.ts`](shared/search.ts) | 跨語系檢索索引，整合 `wanakana` 日文假名／羅馬拼音正規化與繁中歌手別名比對。 |

### 曲庫收錄與離線校準（`scripts/`）

| 腳本 | 職責說明 |
| :--- | :--- |
| [`harvest-popularity-all.ts`](scripts/harvest-popularity-all.ts) | 三源人氣補完管線：整合四語手選神曲庫（`scripts/seeds/megahits-*.ts`）、Apple Music 官方 RSS Top 100（`us/tw/hk/jp`）與 Storefront 歷史人氣查詢（`attribute=artistTerm`）。 |
| [`deep-sweep-superstars.ts`](scripts/deep-sweep-superstars.ts) | 對 122 位高人氣巨星進行全專輯掃描，並透過 [`catalog-utils.ts`](scripts/catalog-utils.ts) 執行四階段多版本／翻唱／`THE FIRST TAKE`／`(Mixed)` 去重清洗。 |
| [`calibrate-breadth-depth.ts`](scripts/calibrate-breadth-depth.ts) | 零網路離線校準腳本：計算語系內 `artistRank`、歌手內 `songRank`、聯名合唱神曲知名度繼承與向後相容 `difficulty (1\|2\|3)`，且完全保留既有 `song.id`。 |

## 架構分層

```text
public/data/                四語分片 JSON 曲庫（30,898 首）與 catalog-index.json
shared/                     前端與 Cloudflare Worker 共用的同構 TypeScript 核心
  types.ts                  Song、RoomSettings、SingleGameSettings 與 DifficultyPreset 型別
  difficulty.ts             雙維度闊度 × 深度高斯篩選、加權與干擾池放寬引擎
  cooldown.ts               動態題池防重複冷卻抽題
  distractors.ts            加權洗牌、多語／分類平衡與智慧干擾排序
  prng.ts / scoring.ts      種子偽隨機數產生器（每日／房間）與計分系統
  search.ts                 多語歌名／羅馬拼音／中文別名檢索索引
src/                        React 19 Vinyl Studio 黑膠工作室介面（深淺主題、內嵌 SVG 國旗）
  components/               HomeSetup、QuickPlayPresets、CustomRulesDrawer、MultiplayerLobby、遊戲畫面
  hooks/                    按語系延遲載入曲庫（useCatalog）與多人 WebSocket 連線（useMultiplayerRoom）
  lib/                      單人狀態機、試聽音訊控制器與 localStorage 持久化
worker/                     Cloudflare Worker + SQLite Durable Object 後端
  index.ts                  API 路由（/api/rooms、/api/preview）與靜態資源託管
  roomDO.ts                 WebSocket Durable Object，持久化保存房間冷卻歷史
  roomLogic.ts              多人房間權威狀態機（LOBBY -> LOADING -> PLAYING -> REVEAL -> FINISHED）
  preview.ts                依 itunesTrackId 自動刷新最新試聽網址與快取
scripts/                    可斷點續傳的曲庫腳本、作品 OST 稽核與離線雙軸校準
tests/                      Vitest 單元與整合測試套件（12 檔案、66 項測試）
```

## 部署到 Cloudflare Workers

本專案可直接免費部署至 Cloudflare Workers（靜態資源 + SQLite Durable Object `RoomDO`）：

1. 登入 Cloudflare 帳號：
   ```bash
   npx wrangler login
   ```
2. 建置並部署：
   ```bash
   npm run build
   npx wrangler deploy
   ```

部署設定位於 [`wrangler.jsonc`](wrangler.jsonc)，透過 `@cloudflare/vite-plugin` 自動打包前端與 Worker，無需額外資料庫或金鑰設定。

## 文件索引

- [闊度 × 深度雙維度常態分佈難度系統計畫](docs/superpowers/plans/2026-12-24-breadth-depth-difficulty-system.md)
- [四語神曲收錄與真實人氣重校準計畫](docs/superpowers/plans/2026-12-24-four-lang-megahits-and-popularity-overhaul.md)
- [偽隨機與動態冷卻池計畫](docs/superpowers/plans/2026-12-19-pseudo-random-dynamic-cooldown.md)
- [Vinyl Studio UI v3 設計規格](docs/superpowers/specs/2026-12-19-ui-redesign-design.md)

## 音源與免責聲明

- 所有歌曲中繼資料、專輯封面與 30 秒試聽音訊皆來自 Apple Music / iTunes 公開搜尋 API 並直接串流官方試聽 CDN，本倉庫不儲存或散佈任何完整版權音檔。
- 歌手與曲目知名度排名（`artistRank` / `songRank`）係結合公開串流榜單與人工精選清單計算之遊戲難度權重，僅供猜歌體驗平衡使用。
