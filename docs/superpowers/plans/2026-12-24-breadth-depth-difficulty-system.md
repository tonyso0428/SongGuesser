# 闊度 × 深度（Breadth × Depth）雙維度常態分佈難度系統 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 將現有粗糙的三段式 `difficulty (1|2|3)` 升級為正交的 **「歌手闊度 Breadth (0–100) × 曲目深度 Depth (0–100)」雙維度常態分佈難度引擎**，徹底解決目前「簡單模式混入冷門歌手與 2026 週榜新歌」的問題，同時提供非進階玩家的 **5 階直覺難度（簡單／普通／困難［含廣度・深度雙流派］／極限／地獄）** 與進階自訂抽屜內的 **0–100 連續函數滑桿**。

**Architecture:**
1. **離線雙軸排序校準（零外部網路請求）**：新增 `scripts/calibrate-breadth-depth.ts`，結合手選神曲庫（`megahits-{en,zh,yue,ja}.ts`、`english-anthems.ts`）、歌手種子梯隊與本地 `.cache/*.json` 的 Apple Storefront 歷史人氣序列，為四語共 30,898 首歌寫入精確的語系內歌手知名度排名 `artistRank (1..M)` 與歌手內曲目知名度排名 `songRank (1..N_a)`，並重校準向後相容的 `difficulty: 1 | 2 | 3`。
2. **共享雙維度常態分佈數學引擎（`shared/difficulty.ts`）**：單人與多人（Cloudflare Durable Object `RoomEngine`）共用同一套純函數——以凸冪函數決定各語系當前範圍內解鎖的歌手數 $K(B, M)$ 與每位歌手解鎖的代表作數 $L(D, N_a)$，再以高斯鐘形曲線（Half-Normal / Shifted Gaussian）計算抽樣權重，並對歌手總曲數做冪次正規化，避免 300 首歌的老牌歌手淹沒 15 首歌的歌手。
3. **雙層式 UI 體驗**：主畫面與多人大廳提供清爽的 **5 等級快速切換（🌟 簡單 · 🎯 普通 · 🔥 困難［可一鍵切換均衡／廣度專精／深度專精］ · ⚡ 極限 · 💀 地獄）**；展開 `⚙️ 自訂題庫與難度` 抽屜則可獨立拖曳或輸入 `0–100` 的闊度與深度數值並即時預覽解鎖歌手數與曲數。

**Architecture Diagram:**

```mermaid
flowchart TD
    subgraph "1. Offline Calibration (scripts/calibrate-breadth-depth.ts)"
        S1["Curated Mega-Hits & Anthems<br/>(megahits-*.ts / english-anthems.ts)"] --> AR["Per-Language Artist Fame Rank<br/>artistRank: 1 .. M_lang"]
        S2["Artist Seeds & Superstar Tiers<br/>(S / A / B Tier + Collab Inheritance)"] --> AR
        S3["Local .cache Storefront Popularity<br/>(attribute=artistTerm + 2026 RSS Damper)"] --> SR["Within-Artist Song Fame Rank<br/>songRank: 1 .. N_artist"]
        S1 --> SR
        AR --> JSON["public/data/songs-{ja,yue,zh,en}.json<br/>(artistRank, songRank, recalibrated difficulty)"]
        SR --> JSON
    end

    subgraph "2. Runtime 2D Gaussian Engine (shared/difficulty.ts)"
        JSON --> BASE["buildBaseScopePool()<br/>(語系 + 分類/指定歌手 + 年代 + 作答模式)"]
        UI1["快速 5 階難度<br/>簡單 / 普通 / 困難(均衡·廣度·深度) / 極限 / 地獄"] --> CFG["resolveDifficulty()<br/>breadth B ∈ [0,100], depth D ∈ [0,100]"]
        UI2["進階自訂抽屜<br/>闊度 B (0–100) × 深度 D (0–100)"] --> CFG
        BASE --> FLT["filterAndWeightPool(base, B, D)<br/>1. 闊度閘門: K(B, M) = round(1 + (M-1)·(B/100)^1.35)<br/>2. 深度閘門: L(D, N) = round(1 + (N-1)·(D/100)^2.0)<br/>3. 雙軸高斯權重 + 歌手曲數膨脹校正"]
        CFG --> FLT
    end

    subgraph "3. Consumers (100% Unified)"
        FLT --> SP["單人模式 (src/lib/singlePlayer.ts)<br/>+ Cooldown 防重複抽題"]
        FLT --> MP["多人房間 (worker/roomLogic.ts)<br/>+ RoomDO Cooldown"]
        FLT --> PREVIEW["即時題池統計 (HomeSetup / Lobby / Drawer)<br/>顯示已解鎖歌手數 & 符合曲數"]
    end
```

**Tech Stack:** TypeScript, React 19, Vite, Vitest, Cloudflare Workers & Durable Objects, Node (`tsx`).

**Spec:** User requirements from conversation `56b5eadd-bbf9-4e1d-8c7d-8212226070c1` (2026-12-24).

---

## 現況問題根因診斷（已對現有 30,898 首曲庫實測驗證）

透過掃描目前 `public/data/songs-{ja,yue,zh,en}.json` 的真實分佈，定位出造成「簡單模式闊度過高、出現冷門歌手與陌生新歌」的四大根因：

1. **現有簡單模式解鎖了近 100% 歌手（闊度失控）**：
   - 先前 `harvest-popularity-all.ts` 對每位歌手設定 `tier1Cap >= 1`，導致日語 **194/195 位歌手（99.5%）**、粵語 **113/113 位（100%）**、華語 **141/141 位（100%）**、英文 **410/410 位（100%）** 全部都有歌進入 `difficulty = 1`！其中包括大量僅有 1 首歌的 2026 Apple Music RSS 週榜新人（如 `A2O & A2O LITE`、`Kvi Baba`、`MADEINBEN10` 等）。
2. **巨星內部 `difficulty = 1` 上限過深且被 2026 新歌插隊（深度失控）**：
   - 先前巨星 `tier1Cap = 11`，且將所有帶 `workTitleZh` 的動漫歌與 2026 RSS 週榜前 50 名無條件鎖入 `difficulty = 1`，導致巨星剛發行的 2026 單曲排在破億播放代表作前面。
3. **巨星總曲數膨脹造成抽樣偏差**：
   - 全專輯掃描後，譚詠麟（366 首）、李克勤（341 首）、Mr.Children（276 首）、Taylor Swift（262 首）的曲數是一般歌手的 20～50 倍；若直接對「單曲」均勻或固定倍率抽樣，曲庫大的歌手會嚴重擠壓其他同級歌手。
4. **單一維度無法區分「廣度型困難」與「深度型困難」**：
   - 「認識 300 位不同歌手的主打歌（高闊度 × 低深度）」與「能聽出 Vaundy／ZUTOMAYO／周杰倫專輯第 50 首冷門歌（低闊度 × 高深度）」是截然不同的兩種挑戰，舊版 `easy / normal / hard / all` 無法表達。

---

## 核心數學模型與五階預設座標（真實曲庫模擬數據）

### 1. 雙維度參數定義：`breadth` $B \in [0, 100]$、`depth` $D \in [0, 100]$

- **歌手闊度閘門 $K(B, M)$**（在當前所選語系與分類／年代範圍內的 $M$ 位候選歌手中，依 `artistRank` 由最出名往後解鎖前 $K$ 位）：
  $$K(B, M) = \min\Big(M,\ \max\big(1,\ \operatorname{round}\big(1 + (M - 1) \cdot (B / 100)^{1.35}\big)\big)\Big)$$
  - 當 $B = 0$：$K = 1$（僅解鎖該語系最出名的 **第 1 名巨星**）。
  - 當 $B = 100$：$K = M$（解鎖 100% 全部歌手）。
- **曲目深度閘門 $L(D, N_a)$**（對已解鎖歌手 $a$ 在當前範圍內的 $N_a$ 首歌，依 `songRank` 由最出名代表作往後解鎖前 $L$ 首）：
  $$L(D, N_a) = \min\Big(N_a,\ \max\big(1,\ \operatorname{round}\big(1 + (N_a - 1) \cdot (D / 100)^{2.0}\big)\big)\Big)$$
  - 當 $D = 0$：$L = 1$（每位歌手僅取 **第 1 首最出名成名曲**）。
  - 當 $D = 15$（簡單預設）：77 首歌的巨星（如 Vaundy、YOASOBI）僅取前 **2～3 首**國民神曲；200 首歌的天王（如周杰倫、Taylor Swift）僅取前 **5～6 首**最家喻戶曉神曲；一般歌手僅取 **1 首**。
  - 當 $D = 100$：$L = N_a$（解鎖全專輯所有 B-side 冷門曲）。
- **常態分佈（Gaussian Bell Curve）抽樣權重與曲數校正**：
  令歌手在該語系範圍內的正規化知名度位置為 $x_a = \frac{\text{scopeArtistIdx}}{\max(1, M - 1)} \in [0, 1]$（$0$ 為鐘形曲線最中心的頂尖巨星），歌曲在該歌手內的正規化深度位置為 $y_{a,j} = \frac{\text{scopeSongIdx}}{\max(1, N_a - 1)} \in [0, 1]$：
  $$w_{\text{breadth}}(x_a, B) = \exp\left(-\frac{(x_a - \mu_B(B))^2}{2\,\sigma_B(B)^2}\right), \quad \sigma_B(B) = 0.04 + 0.55\left(\frac{B}{100}\right)^{1.3}, \quad \mu_B(B) = \begin{cases}0, & B \le 75 \\ 0.65\frac{B-75}{25}, & B > 75\end{cases}$$
  $$w_{\text{depth}}(y_{a,j}, D) = \exp\left(-\frac{(y_{a,j} - \mu_D(D))^2}{2\,\sigma_D(D)^2}\right), \quad \sigma_D(D) = 0.05 + 0.50\left(\frac{D}{100}\right)^{1.4}, \quad \mu_D(D) = \begin{cases}0, & D \le 70 \\ 0.70\frac{D-70}{30}, & D > 70\end{cases}$$
  最終單曲抽樣權重（除以歌手解鎖曲目權重和的 $0.7$ 次方，消除 300 首歌老牌歌手的曲量壟斷）：
  $$W(a, j) = \max\left(10^{-4},\ w_{\text{breadth}}(x_a, B) \cdot \frac{w_{\text{depth}}(y_{a,j}, D)}{\left(\sum_{k=1}^{L_a} w_{\text{depth}}(y_{a,k}, D)\right)^{0.7}}\right)$$
  - **低／中難度（$B \le 75, D \le 70$）**：峰值 $\mu = 0$ 鎖定在常態分佈正中央（最知名巨星與最知名代表作），越往邊緣機率呈高斯衰減。
  - **極限／地獄難度（$B > 75, D > 70$）**：高斯中心 $\mu$ 平滑往深水長尾區偏移（$B=100 \implies \mu_B=0.65$，$D=100 \implies \mu_D=0.70$），讓冷門歌手與深水區專輯曲成為主角，真正配得上「極限／地獄」體感！

### 2. 五大標準難度 ＋ 困難雙流派對照表（全曲庫實測曲數）

| 難度代碼 | UI 顯示名稱 | 闊度 $B$ | 深度 $D$ | 四語合計解鎖 | 🇯🇵 日語 | 🇭🇰 粵語 | 🇹🇼 華語 | 🇬🇧 英文 | 設計定位 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `'easy'` | **🌟 簡單** | `15` | `15` | **~71 位 / ~291 首** | 16 位 / 59 首 | 10 位 / 53 首 | 12 位 / 57 首 | 33 位 / 122 首 | **純國民神曲**：僅頂尖巨星前 1～5 首成名曲，0 冷門歌手 |
| `'normal'` *(預設)* | **🎯 普通** | `45` | `38` | **~295 位 / ~3,262 首** | 67 位 / 737 首 | 39 位 / 610 首 | 49 位 / 631 首 | 140 位 / 1,284 首 | **主流黃金區**：知名歌手主打歌、KTV 必點與一曲成名經典 |
| `'hard'` | **🔥 困難（均衡）** | `68` | `62` | **~512 位 / ~10,985 首** | 116 位 / 2,442 首 | 68 位 / 2,069 首 | 84 位 / 2,352 首 | 244 位 / 4,122 首 | **資深樂迷區**：次主流樂團／唱見＋熱門歌手非主打好歌 |
| `'hard_breadth'` | **🌐 困難（廣度專精）** | `85` | `20` | **~690 位 / ~1,880 首** | 157 位 / 413 首 | 91 位 / 319 首 | 113 位 / 375 首 | 329 位 / 773 首 | **高闊度 × 低深度**：近 700 位歌手，但只考各自最紅代表作 |
| `'hard_depth'` | **💿 困難（深度專精）** | `20` | `85` | **~102 位 / ~8,985 首** | 23 位 / 1,607 首 | 14 位 / 1,965 首 | 17 位 / 1,959 首 | 48 位 / 3,454 首 | **低闊度 × 高深度**：只考頂尖巨星，但深入全專輯冷門 B-side |
| `'extreme'` | **⚡ 極限** | `88` | `85` | **~723 位 / ~21,923 首** | 164 位 / 4,749 首 | 95 位 / 4,276 首 | 119 位 / 4,958 首 | 345 位 / 7,940 首 | **曲海深水區**：高斯峰值外移，大量考驗獨立歌手與深水專輯曲 |
| `'hell'` | **💀 地獄** | `100` | `100` | **859 位 / 30,776 首** | 195 位 / 6,540 首 | 113 位 / 6,283 首 | 141 位 / 7,044 首 | 410 位 / 10,909 首 | **100% 全解鎖＋長尾反轉加權**：冷門歌手與最深專輯曲高機率出題 |
| `'custom'` | **🎛️ 自訂 (0–100)** | `0–100` | `0–100` | 依函數動態計算 | 動態 | 動態 | 動態 | 動態 | 自訂抽屜內自由拖曳／輸入任意 `(B, D)` 組合 |

---

## Global Constraints

- **UI 語言**：所有介面文案、提示、按鈕與錯誤訊息一律使用**繁體中文（`zh-Hant`）**。
- **Windows PowerShell 5.1 執行規範**：
  - 呼叫 npm / npx 時**必須**使用 `npm.cmd` 與 `npx.cmd`（不可直接寫 `npm` 或 `npx`，否則會被 `.ps1` ExecutionPolicy 阻擋）。
  - PowerShell 5.1 **不支援 `&&` 串接指令**；請分開執行或使用 `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`。
- **零外部 API 依賴**：離線校準腳本 `scripts/calibrate-breadth-depth.ts` 僅讀取本地 `public/data/*.json`、`scripts/seeds/*.ts` 與 `scripts/.cache/*.json`，不發送任何網路請求，可在標準沙盒內數秒完成。
- **向後相容性**：保留 `Song.difficulty: 1 | 2 | 3` 與 `SingleGameSettings.difficultyFilter?: DifficultyFilter` 舊欄位支援（當 `breadth` / `depth` 未提供時由 `resolveDifficulty()` 自動映射），確保現有 11 個測試檔、56 個測試案例零破壞通過。
- **效能紅線**：前端在 `HomeSetup`、`MultiplayerLobby` 與 `CustomRulesDrawer` 拖曳 `0–100` 滑桿時，必須將 `baseScopePool`（語系／分類／年代／模式）與 `(breadth, depth)` 切分為兩層 `useMemo`，確保 30,898 首歌篩選延遲 `< 3ms`、無卡頓。

## Review Focus

1. **極端低數值（`B = 0, D = 0`）下的干擾選項池（Distractor Pool）飢餓防護**：當玩家在自訂抽屜將滑桿拉到 `B = 0, D = 0` 時，出題池 `eligible` 可能只有 1 位歌手的 1 首歌（`eligible.length === 1`）。此時必須允許開局（`targetCount = 1`），且當 `eligible.length < Math.max(optionCount * 2, 12)` 時，自動將 `distractorPool` 漸進放寬至 `filterByBreadthDepth(baseScopePool, Math.max(B, 25), Math.max(D, 25))`（若仍不足則退回 `baseScopePool`），確保四選一／六選一／九選一永遠有足夠且同等級的干擾選項，同時在一般簡單模式（`eligible` 有 50+ 首神曲）保持「四個選項全是知名神曲、不會一眼靠刪去法猜中」。
2. **合唱／聯名神曲（Collaboration Inheritance）不被誤判為冷門 1 曲歌手**：如 `ROSÉ & Bruno Mars - APT.`、`Lady Gaga & Bruno Mars - Die With A Smile`、`DAOKO × 米津玄師 - 打上花火`、`陳奕迅 & 王菲 - 因為愛情`，其 `artistJa` 字串在曲庫中只有 1 首歌；離線校準時若該曲屬於手選神曲且歌手字串包含已知巨星，其 `artistRank` 必須繼承主唱巨星排名（`leadArtistRank + 1`），不可落入第 350 名冷門區。
3. **指定歌手模式（`scopeType === 'artist'`）豁免闊度過濾**：當玩家手動指定歌手（例如單選排名第 120 名的獨立樂團）時，若套用 `B = 15` 闊度過濾會導致 0 首歌可玩；因此在 `scopeType === 'artist'` 下**固定保留玩家所選的全部歌手（豁免闊度閘門）**，僅對所選歌手套用 `曲目深度 D (0–100)`，並在抽屜 UI 清楚標示。
4. **猜動漫／劇名／電影模式（`answerMode === 'work'`）獨立保底**：`work` 模式下粵語僅 34 首（28 部作品）、華語僅 78 首（67 部作品），且許多配樂作曲家（如澤野弘之、久石讓、Hans Zimmer、陳光榮）不屬於流行歌手排名；在 `answerMode === 'work'` 下應依作品曲目知名度排序並保底每語系至少解鎖 **8 部不同作品**（或該語系全部可用作品），確保在 `B = 0, D = 0` 下仍能湊齊至少 4～6 個不重複作品選項。
5. **單一子分類或復古年代（如只選 `Vocaloid` 或只選 `1990–1998`）的範圍內相對排序**：闊度閘門 $K(B, M)$ 必須針對**「已通過語系＋分類＋年代過濾後的範圍內候選歌手集合（共 $M$ 位）」**依全域 `artistRank` 重新相對排序後取前 $K$ 位，避免只勾選 `Vocaloid` 或 `90 年代` 時因前 15 名全域巨星不在該子分類而變成 0 首歌。

---

## File Structure

| File | Action | Responsibility |
| :--- | :---: | :--- |
| [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts) | Modify | 在 `Song` 新增選填 `artistRank?: number`、`songRank?: number`；新增 `DifficultyPreset` 型別，並在 `SingleGameSettings` 與 `RoomSettings` 新增選填 `difficultyPreset`、`breadth`、`depth` 欄位。 |
| [shared/difficulty.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/difficulty.ts) | Create | 雙維度難度核心純函數模組：`DIFFICULTY_PRESETS`、`resolveDifficulty`、`computeUnlockedArtistCount`、`computeUnlockedSongCount`、`buildBaseScopePool`、`filterAndWeightPool`（含雙軸高斯權重、`artist` 模式闊度豁免、`work` 模式保底、極小池 `distractorPool` 自動放寬）。 |
| [scripts/calibrate-breadth-depth.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/calibrate-breadth-depth.ts) | Create | 離線校準腳本：讀取四語曲庫、手選神曲庫、歌手種子表與 `.cache/*.json` 人氣排名，計算並寫入每首歌的 `artistRank`、`songRank` 與重校準後的 `difficulty: 1 \| 2 \| 3`。 |
| [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts) | Modify | 讓 `weightedShuffleSongs`、`pickBalancedSongs`、`pickBalancedMultiLanguageSongs` 支援傳入 `weightsById?: ReadonlyMap<string, number>`，以雙軸高斯權重取代舊版固定三段權重。 |
| [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts) | Modify | 在 `PickSongsWithCooldownParams` 與 `pickReplacementWithCooldown` 透傳 `weightsById?: ReadonlyMap<string, number>` 至 `pickBalancedMultiLanguageSongs` / `weightedShuffleSongs`。 |
| [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts) | Modify | `filterSongsForSettings` 與 `createSingleSession` 改用 `shared/difficulty.ts` 的 `buildBaseScopePool` + `filterAndWeightPool`；支援 `eligible.length >= 1`（當 `distractorPool` 足夠時）與每日挑戰固定均衡難度（`B=50, D=45`）。 |
| [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts) | Modify | `RoomEngine` 預設設定加入 `difficultyPreset: 'normal', breadth: 45, depth: 38`；`updateSettings` 同步正規化難度欄位；`startGame` 改用 `buildBaseScopePool` + `filterAndWeightPool` 並將 `weightsById` 傳入 `pickSongsWithCooldown`。 |
| [src/App.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/App.tsx) | Modify | `DEFAULT_SETTINGS` 加入 `difficultyPreset: 'normal', breadth: 45, depth: 38`。 |
| [src/components/HomeSetup.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/HomeSetup.tsx) | Modify | 主卡片改為 **5 階難度切換列（簡單／普通／困難／極限／地獄 + 自訂徽章）**，點選「困難」時展開「均衡／廣度專精／深度專精」三流派膠囊，並以雙層 `useMemo` 即時顯示已解鎖歌手數與符合曲數。 |
| [src/components/MultiplayerLobby.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/MultiplayerLobby.tsx) | Modify | 與 `HomeSetup` 同步升級為 5 階難度切換列＋困難三流派膠囊＋雙層 `useMemo` 即時統計。 |
| [src/components/CustomRulesDrawer.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/CustomRulesDrawer.tsx) | Modify | 新增 **「🎚️ 雙維度難度函數（歌手闊度 0–100 × 曲目深度 0–100）」** 區塊（雙滑桿＋精確數值顯示＋7 組快捷座標膠囊＋指定歌手模式闊度鎖定提示＋摺疊摘要膠囊顯示當前難度）。 |
| [tests/shared/difficulty.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/difficulty.test.ts) | Create | 完整單元測試：驗證 $K(B,M)$ 與 $L(D,N)$ 邊界（`0` 與 `100`）、高斯權重尖峰與長尾偏移、`B=0, D=0` 下 `distractorPool` 自動放寬、`artist` 模式豁免闊度、`work` 模式保底、以及舊版 `difficultyFilter` 相容映射。 |
| [tests/client/singlePlayer.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/client/singlePlayer.test.ts) & [tests/worker/roomLogic.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/worker/roomLogic.test.ts) | Modify | 補充單人與多人房間在 `easy (15/15)`、`hard_breadth (85/20)`、`hard_depth (20/85)` 與極端自訂 `(0/0)` 下的開局與選項生成測試。 |

---

### Task 1: 擴充型別與建立雙維度常態分佈核心模組 (`shared/types.ts` & `shared/difficulty.ts`)

**Files:**
- Modify: [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts)
- Create: [shared/difficulty.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/difficulty.ts)
- Test: [tests/shared/difficulty.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/difficulty.test.ts)

**Interfaces:**
- Produces in `shared/types.ts`:
  - `Song.artistRank?: number` (1-based within language; smaller = more famous)
  - `Song.songRank?: number` (1-based within artist; smaller = more famous)
  - `DifficultyPreset = 'easy' | 'normal' | 'hard' | 'hard_breadth' | 'hard_depth' | 'extreme' | 'hell' | 'custom'`
  - Optional fields on `SingleGameSettings` & `RoomSettings`: `difficultyPreset?: DifficultyPreset; breadth?: number; depth?: number;`
- Produces in `shared/difficulty.ts`:
  - `DIFFICULTY_PRESETS`, `MAIN_DIFFICULTY_ORDER`, `HARD_VARIANT_ORDER`
  - `ResolvedDifficulty = { preset: DifficultyPreset; breadth: number; depth: number }`
  - `resolveDifficulty(input: { difficultyPreset?: DifficultyPreset; breadth?: number; depth?: number; difficultyFilter?: DifficultyFilter }): ResolvedDifficulty`
  - `computeUnlockedArtistCount(totalArtists: number, breadth: number): number`
  - `computeUnlockedSongCount(artistTrackCount: number, depth: number): number`
  - `buildBaseScopePool(songs: Song[], settings: ScopeFilterSettings): Song[]`
  - `filterAndWeightPool(baseScopeSongs: Song[], settings: ScopeFilterSettings & DifficultyInput, allCatalogSongs?: Song[]): FilteredPoolResult`

- [ ] **Step 1: Write failing unit tests in `tests/shared/difficulty.test.ts`**

建立 `tests/shared/difficulty.test.ts`，涵蓋以下測試案例與斷言：
```ts
import { describe, expect, it } from 'vitest';
import type { Song } from '../../shared/types';
import {
  buildBaseScopePool,
  computeUnlockedArtistCount,
  computeUnlockedSongCount,
  DIFFICULTY_PRESETS,
  filterAndWeightPool,
  resolveDifficulty,
} from '../../shared/difficulty';

function makeMockCatalog(): Song[] {
  const songs: Song[] = [];
  // 20 Japanese artists (artistRank 1..20), each with 15 songs (songRank 1..15)
  for (let a = 1; a <= 20; a++) {
    for (let s = 1; s <= 15; s++) {
      songs.push({
        id: `ja-a${a}-s${s}`,
        itunesTrackId: a * 1000 + s,
        language: 'ja',
        titleJa: `Song_${a}_${s}`,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: `Artist_${a}`,
        artistZh: null,
        artistRomaji: '',
        year: 2020,
        categories: a % 2 === 0 ? ['vocaloid'] : ['jpop'],
        vocalType: 'female_solo',
        workTitleZh: s === 1 && a <= 10 ? `Work_${a}` : null,
        workTitleJa: null,
        workType: s === 1 && a <= 10 ? 'anime' : null,
        previewUrl: 'https://example.com/p.m4a',
        artworkUrl: 'https://example.com/a.jpg',
        appleMusicUrl: 'https://music.apple.com',
        difficulty: a <= 3 && s <= 2 ? 1 : a <= 10 && s <= 6 ? 2 : 3,
        artistRank: a,
        songRank: s,
      });
    }
  }
  return songs;
}

describe('shared/difficulty', () => {
  it('computes monotonic boundary-accurate artist & song counts for 0..100', () => {
    expect(computeUnlockedArtistCount(200, 0)).toBe(1);
    expect(computeUnlockedArtistCount(200, 15)).toBe(17);
    expect(computeUnlockedArtistCount(200, 100)).toBe(200);

    expect(computeUnlockedSongCount(80, 0)).toBe(1);
    expect(computeUnlockedSongCount(80, 15)).toBe(3);
    expect(computeUnlockedSongCount(80, 100)).toBe(80);
  });

  it('resolves legacy difficultyFilter when breadth/depth are omitted and auto-matches preset coordinates', () => {
    expect(resolveDifficulty({ difficultyFilter: 'easy' })).toEqual({
      preset: 'easy',
      breadth: DIFFICULTY_PRESETS.easy.breadth,
      depth: DIFFICULTY_PRESETS.easy.depth,
    });
    expect(resolveDifficulty({ breadth: 85, depth: 20 })).toEqual({
      preset: 'hard_breadth',
      breadth: 85,
      depth: 20,
    });
    expect(resolveDifficulty({ breadth: 33, depth: 77 })).toEqual({
      preset: 'custom',
      breadth: 33,
      depth: 77,
    });
  });

  it('unlocks only top famous artists and top songs at low breadth/depth, and widens distractorPool at B=0, D=0', () => {
    const catalog = makeMockCatalog();
    const settings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['jpop' as const, 'vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    expect(res.unlockedArtistCount).toBe(1);
    expect(res.eligible.map((s) => s.id)).toEqual(['ja-a1-s1']);
    expect(res.distractorPool.length).toBeGreaterThanOrEqual(8);
  });

  it('ranks relative to active category subset (e.g. vocaloid-only still unlocks top vocaloid artists)', () => {
    const catalog = makeMockCatalog(); // even artists 2,4,...,20 are vocaloid
    const settings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    expect(res.eligible.map((s) => s.id)).toEqual(['ja-a2-s1']);
  });

  it('bypasses breadth filter in artist mode while still applying depth filter', () => {
    const catalog = makeMockCatalog();
    const settings = {
      languages: ['ja' as const],
      scopeType: 'artist' as const,
      categories: ['jpop' as const],
      artists: ['Artist_19'], // low global fame artist manually picked
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
      breadth: 5,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    expect(res.eligible.map((s) => s.id)).toEqual(['ja-a19-s1']);
  });

  it('shifts Gaussian weights from top hits at Easy toward deep cuts at Hell', () => {
    const catalog = makeMockCatalog();
    const baseSettings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['jpop' as const, 'vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
    };
    const base = buildBaseScopePool(catalog, baseSettings);

    const normalRes = filterAndWeightPool(base, { ...baseSettings, breadth: 50, depth: 50 }, catalog);
    expect(normalRes.weightsById.get('ja-a1-s1')!).toBeGreaterThan(
      normalRes.weightsById.get('ja-a8-s4')!
    );

    const hellRes = filterAndWeightPool(base, { ...baseSettings, breadth: 100, depth: 100 }, catalog);
    // At Hell (100/100), shifted Gaussian center (mu_B=0.65, mu_D=0.70) gives deep artist/song higher weight than #1 mega-hit
    expect(hellRes.weightsById.get('ja-a14-s11')!).toBeGreaterThan(
      hellRes.weightsById.get('ja-a1-s1')!
    );
  });

  it('preserves at least 8 distinct works (when available) in work answerMode even at B=0, D=0', () => {
    const catalog = makeMockCatalog(); // has 10 works (Work_1 .. Work_10)
    const settings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['jpop' as const, 'vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'work' as const,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    const works = new Set(res.eligible.map((s) => s.workTitleZh).filter(Boolean));
    expect(works.size).toBeGreaterThanOrEqual(8);
  });
});
```

- [ ] **Step 2: Run Vitest to confirm `tests/shared/difficulty.test.ts` fails**

Run: `npx.cmd vitest run tests/shared/difficulty.test.ts`
Expected: FAIL (`Cannot find module '../../shared/difficulty'`).

- [ ] **Step 3: Update `shared/types.ts` and implement `shared/difficulty.ts`**

1. 在 [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts)：
   - `Song` 介面新增選填欄位：`artistRank?: number;`、`songRank?: number;`。
   - 新增 `export type DifficultyPreset = 'easy' | 'normal' | 'hard' | 'hard_breadth' | 'hard_depth' | 'extreme' | 'hell' | 'custom';`。
   - 在 `SingleGameSettings` 與 `RoomSettings` 新增選填欄位：
     ```ts
     difficultyPreset?: DifficultyPreset;
     breadth?: number;
     depth?: number;
     ```
2. 建立 [shared/difficulty.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/difficulty.ts)：
   - 定義 `DIFFICULTY_PRESETS`（座標固定為：`easy: 15/15`、`normal: 45/38`、`hard: 68/62`、`hard_breadth: 85/20`、`hard_depth: 20/85`、`extreme: 88/85`、`hell: 100/100`）、`MAIN_DIFFICULTY_ORDER = ['easy', 'normal', 'hard', 'extreme', 'hell']`、`HARD_VARIANT_ORDER = ['hard', 'hard_breadth', 'hard_depth']`。
   - `resolveDifficulty(input)`：
     - 若有數值 `breadth` 或 `depth`，將兩者 `Math.round` 並夾在 `[0, 100]`（未給的一側預設取對應 preset 或 `normal`）；若 `(breadth, depth)` 恰好等於某個 preset 座標，回傳該 preset 名稱（除非呼叫端明確指定且座標不符則為 `'custom'`）。
     - 若 `breadth` 與 `depth` 皆未提供：若 `difficultyPreset && difficultyPreset !== 'custom'` 則取該 preset；否則相容舊版 `difficultyFilter`（`'easy' -> easy`、`'normal' -> normal`、`'hard' -> hard`、`'all' -> hell`；全未提供則預設 `'normal'` `45/38`）。
   - `buildBaseScopePool(songs, settings)`：統一處理 `languages`（預設 `['ja']`）、`LANGUAGE_YEAR_FLOOR`、`yearMin..yearMax`、`answerMode === 'work' ? Boolean(s.workTitleZh) : !s.workOnly`、以及 `scopeType === 'artist'` vs `categories` 過濾（**不**套用難度過濾）。
   - `filterAndWeightPool(baseScopeSongs, settings, allCatalogSongs)`：
     - 若 `settings.answerMode === 'work'`：依語系分組，在每語系內將作品歌曲按 `(song.difficulty, song.artistRank ?? 9999, song.songRank ?? 9999, song.id)` 排序；令綜合開啟率 $c = ((B + D) / 200)^{1.4}$，確保每語系至少保留 **8 部不同 `workTitleZh`**（或該語系全部作品），並賦予高斯權重。
     - 若 `settings.scopeType === 'artist'`：**豁免闊度過濾**（所有已選歌手皆解鎖，`w_breadth = 1`），對每位歌手的曲目依 `(song.songRank ?? 9999, song.difficulty, song.id)` 排序後取前 `computeUnlockedSongCount(N_a, D)` 首並計算深度高斯權重。若 `artistDistractorMode === 'normal'` 且提供 `allCatalogSongs`，`distractorPool` 取同語系同年代之全曲庫（與現有行為一致）。
     - 一般分類模式（`scopeType === 'categories'`）：**依各啟用語系獨立執行**：
       1. 將該語系在 `baseScopeSongs` 中的歌手依 `min(song.artistRank ?? 9999)`（fallback: `-count`, `artistJa`）排序，共 $M$ 位。
       2. 取前 $K = \text{computeUnlockedArtistCount}(M, B)$ 位歌手。
       3. 對每位解鎖歌手 $i \in [0, K-1]$，將其範圍內歌曲依 `(song.songRank ?? 9999, song.difficulty, song.id)` 排序（共 $N_a$ 首），取前 $L_a = \text{computeUnlockedSongCount}(N_a, D)$ 首。
       4. 依本計畫「核心數學模型」公式計算 $w_{\text{breadth}}(x_a, B)$、$w_{\text{depth}}(y_{a,j}, D)$ 與曲數校正權重 $W(a, j)$ 存入 `weightsById`。
     - **極小池 `distractorPool` 自動放寬**：在非 `artist + normal` 模式下，預設 `distractorPool = eligible`；若 `eligible.length < Math.max((settings.optionCount ?? 4) * 2, 12)` 且 `baseScopeSongs.length > eligible.length`，自動用 `Math.max(B, 25)` 與 `Math.max(D, 25)` 計算擴充候選池，若仍 `< (settings.optionCount ?? 4)` 則退回 `baseScopeSongs`。

- [ ] **Step 4: Run Vitest to verify `tests/shared/difficulty.test.ts` and full test suite pass**

Run: `npx.cmd vitest run`
Expected: PASS (all existing 56 tests + new `difficulty.test.ts` tests green).

---

### Task 2: 離線校準四語曲庫之 `artistRank` 與 `songRank` (`scripts/calibrate-breadth-depth.ts`)

**Files:**
- Create: [scripts/calibrate-breadth-depth.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/calibrate-breadth-depth.ts)
- Modify (via script output): `public/data/songs-ja.json`, `public/data/songs-yue.json`, `public/data/songs-zh.json`, `public/data/songs-en.json`

**Interfaces:**
- Consumes: `Song` from `shared/types.ts`; curated seeds `MEGAHITS_{EN,ZH,YUE,JA}`, `ENGLISH_ANTHEMS`, `ENGLISH_ARTISTS`, `MANDOPOP_ARTISTS`, `CANTOPOP_ARTISTS`, `ARTIST_SEEDS`; local cache files in `scripts/.cache/`.
- Produces: Updated `public/data/songs-{ja,yue,zh,en}.json` where every `Song` has deterministic integer `artistRank >= 1`, `songRank >= 1`, and recalibrated `difficulty: 1 | 2 | 3`.

- [ ] **Step 1: Implement `scripts/calibrate-breadth-depth.ts` (100% local/offline, zero network calls)**

實作校準演算法如下：
1. **載入本地人氣訊號**：
   - **手選神曲表（Curated Mega-Hits）**：讀取 `MEGAHITS_EN` (+ `ENGLISH_ANTHEMS`)、`MEGAHITS_ZH`、`MEGAHITS_YUE`、`MEGAHITS_JA`，利用 `normalizeTrackKey(title, artistJa)` 與 `extractBaseSongTitle(title)` 建立：
     - 每位歌手的手選神曲集合與順序索引 `megaHitOrderByArtistAndBaseTitle`（`0, 1, 2, ...`）
     - 每位歌手擁有的手選神曲總數 $H_a$。
   - **歌手種子表（Artist Seeds）**：讀取 `ARTIST_SEEDS` (`ja`)、`CANTOPOP_ARTISTS` (`yue`)、`MANDOPOP_ARTISTS` (`zh`)、`ENGLISH_ARTISTS` (`en`) 以及 `deep-sweep-superstars.ts` 內的四大巨星名單（或依曲庫曲數 `>= 55` 判定深掃巨星），記錄每位種子歌手的種子順位索引 `seedIndex` 與 `maxTracks`。
   - **本地 Storefront 人氣快取（`.cache/*.json`）**：掃描 `popularity-harvest-cache.json`（優先讀取 `artistpop:<lang>:*` 鍵，因其為 `attribute=artistTerm` 全時期歷史人氣排序！）與各語系 `*-itunes-cache.json`（排除 `rsslookup:*` 鍵以免週榜新歌覆蓋歷史人氣），建立 `Map<itunesTrackId, number>` 的最佳歷史人氣名次 `storefrontRank`（`0` 為最熱門）。
2. **計算每位歌手的 `artistRank (1..M_lang)`**：
   - 對同語系所有非 `workOnly` 歌曲依 `artistJa` 分組（曲數 $N_a$）。
   - 對每位非聯名歌手計算知名度分數：
     - `megaHitScore = Math.min(H_a, 12) * 110`
     - `seedScore = isSeeded ? Math.max(40, 220 - seedIndex * 0.8) : 0`
     - `catalogScore = Math.min(120, Math.round(Math.log1p(N_a) * 24))`
     - `unseededOneTrack2026Penalty = (!isSeeded && H_a === 0 && N_a <= 2 && allSongsYear2025Plus) ? -350 : 0`
     - `fameScore = megaHitScore + seedScore + catalogScore + unseededOneTrack2026Penalty`
   - **聯名／合唱神曲繼承（Collaboration Inheritance）**：若 `artistJa` 含 `&`、`×`、`feat.`、`,`、` x ` 且不在種子表內，但該歌手擁有手選神曲（$H_a \ge 1$，如 `ROSÉ & Bruno Mars`、`Lady Gaga & Bruno Mars`、`DAOKO × 米津玄師`、`陳奕迅 & 王菲`），拆解子歌手名稱匹配同語系已知歌手的最高 `fameScore_lead`，令其 `fameScore = fameScore_lead - 5`（緊隨主唱巨星之後，不會掉到第 350 名）。
   - 依 `fameScore` 由高至低排序（同分依 $H_a$ 降序、$N_a$ 降序、`artistJa` 字典序），賦予 `1, 2, ..., M_lang` 的 `artistRank`（`workOnly` 專屬配樂歌手排在最後或賦予 `M_lang + 1`）。
3. **計算歌手內部每首歌的 `songRank (1..N_a)`**：
   - 對每位歌手的歌曲依下列優先序嚴格排序：
     1. 是否命中手選神曲表（命中者依種子順序 `0, 1, 2...` 排最前）。
     2. Storefront 歷史人氣名次 `storefrontRank`（對未命中手選神曲且 `year >= 2026` 的新歌加上 `+40` 名次阻尼，避免剛上架新單曲擠掉經典代表作）。
     3. 是否附帶知名影視動漫作品 `Boolean(song.workTitleZh)`（作為同級加分，不再無條件跳至第 1 名）。
     4. 既有 `song.difficulty`（升序）與發行年份、標題穩定排序。
   - 依排序結果賦予 `songRank = 1, 2, ..., N_a`。
4. **同步重校準向後相容欄位 `song.difficulty (1 | 2 | 3)`**：
   - `workOnly` 維持 `1`。
   - `difficulty = 1`：僅限前段知名歌手（`artistRank <= computeUnlockedArtistCount(M_lang, 22)` 或命中手選神曲表 $H_a \ge 1$ 且 `songRank === 1`）且 `songRank <= computeUnlockedSongCount(N_a, 18)`（或命中手選神曲表）。
   - `difficulty = 2`：`artistRank <= computeUnlockedArtistCount(M_lang, 60)` 且 `songRank <= computeUnlockedSongCount(N_a, 45)`。
   - 其餘皆為 `difficulty = 3`。
5. 寫回四個 `public/data/songs-{ja,yue,zh,en}.json`（保留原 `song.id` 不變，以免破壞玩家本地或房間內既有 `CooldownState` 的 `lastPlayedSeq` ID 紀錄！），並在終端列印各語系 Top 15 歌手與各預設難度曲數驗證摘要。

- [ ] **Step 2: Run `calibrate-breadth-depth.ts` and inspect verification summary**

Run: `npx.cmd tsx scripts/calibrate-breadth-depth.ts`
Expected:
- 4 個語系分片成功更新，**零** `song.id` 變更。
- `ja` Top 10 歌手包含 `YOASOBI`、`米津玄師`、`Official髭男dism`、`Mrs. GREEN APPLE`、`宇多田ヒカル`、`Ado`、`Vaundy`、`RADWIMPS` 等巨星；`A2O & A2O LITE` / `Kvi Baba` 等 2026 單曲新人排在末尾（`artistRank > 160`）。
- `zh` Top 10 包含 `周杰倫`、`林俊傑`、`陳奕迅`、`五月天`、`G.E.M. 鄧紫棋`、`蔡依林`、`張惠妹` 等；`yue` Top 10 包含 `陳奕迅`、`Beyond`、`張學友`、`張國榮`、`張敬軒`、`容祖兒` 等；`en` Top 10 包含 `Taylor Swift`、`Bruno Mars`、`Ed Sheeran`、`Adele`、`Rihanna`、`Maroon 5`、`Justin Bieber`、`Lady Gaga` 等。
- `easy (15/15)` 四語合計約 `250–360` 首純國民神曲，0 首冷門新人曲。

- [ ] **Step 3: Run existing mega-hit quality gate & unit tests**

Run: `npx.cmd vitest run`
Expected: PASS.

---

### Task 3: 串接加權抽樣、防重複冷卻與單人／多人遊戲引擎 (`shared/distractors.ts`, `shared/cooldown.ts`, `src/lib/singlePlayer.ts`, `worker/roomLogic.ts`)

**Files:**
- Modify: [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts)
- Modify: [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts)
- Modify: [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts)
- Modify: [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts)
- Modify: [src/App.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/App.tsx)
- Test: [tests/client/singlePlayer.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/client/singlePlayer.test.ts), [tests/worker/roomLogic.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/worker/roomLogic.test.ts)

**Interfaces:**
- Consumes: `buildBaseScopePool`, `filterAndWeightPool`, `resolveDifficulty` from `shared/difficulty.ts`.
- Produces:
  - `weightedShuffleSongs(songs: Song[], rng: () => number, weightsById?: ReadonlyMap<string, number>): Song[]`
  - `pickBalancedSongs(eligible, selectedCategories, count, rng, weightsById?)`
  - `pickBalancedMultiLanguageSongs(eligible, selectedLanguages, selectedCategories, count, rng, weightsById?)`
  - `PickSongsWithCooldownParams.weightsById?: ReadonlyMap<string, number>`

- [ ] **Step 1: Write failing engine integration tests in `tests/client/singlePlayer.test.ts` and `tests/worker/roomLogic.test.ts`**

新增測試案例驗證：
1. `createSingleSession` 在 `breadth: 0, depth: 0`（僅 1 首 `eligible` 題目，但全庫有 20+ 首同語系歌）時能成功建立 1 題四選一遊戲，且該題 `choices` 長度仍為 `4`（含正確答案與 3 個不重複干擾選項）。
2. `createSingleSession` 在 `difficultyPreset: 'hard_depth', breadth: 20, depth: 85` 與 `difficultyPreset: 'hard_breadth', breadth: 85, depth: 20` 下產生截然不同的歌手廣度與曲目深度集合。
3. `RoomEngine.updateSettings` 支援更新 `{ difficultyPreset, breadth, depth }`，且 `RoomEngine.startGame` 在 `breadth: 0, depth: 0` 下同樣能成功開局並產生完整 4 個選項。

- [ ] **Step 2: Run Vitest on `singlePlayer.test.ts` and `roomLogic.test.ts` to confirm failure**

Run: `npx.cmd vitest run tests/client/singlePlayer.test.ts tests/worker/roomLogic.test.ts`
Expected: FAIL (`breadth: 0, depth: 0` ignored or blocked by `minEligible`).

- [ ] **Step 3: Wire `weightsById` and `filterAndWeightPool` across `distractors.ts`, `cooldown.ts`, `singlePlayer.ts`, `roomLogic.ts`, and `App.tsx`**

1. [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts)：
   - `weightedShuffleSongs(songs, rng, weightsById)`：取 `const w = Math.max(1e-4, weightsById?.get(song.id) ?? getSongPopularityWeight(song));`。
   - `pickBalancedSongs` 與 `pickBalancedMultiLanguageSongs` 新增最後一個選填參數 `weightsById?: ReadonlyMap<string, number>` 並往下傳遞。
2. [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts)：
   - `PickSongsWithCooldownParams` 與 `pickReplacementWithCooldown` 新增選填 `weightsById?: ReadonlyMap<string, number>` 並傳入 `pickBalancedMultiLanguageSongs` / `weightedShuffleSongs`。
3. [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts)：
   - `filterSongsForSettings(songs, settings)` 改為呼叫 `filterAndWeightPool(buildBaseScopePool(songs, settings), settings, songs).eligible`。
   - `createSingleSession`：
     - `mode === 'daily'`：使用固定均衡難度 `{ breadth: 50, depth: 45 }` 過濾當日候選池，確保每日挑戰題目兼具知名度與新鮮感，且全球玩家依 `dateKey` 抽到完全相同的題目。
     - `mode === 'classic'`：呼叫 `const base = buildBaseScopePool(allSongs, settings); const filtered = filterAndWeightPool(base, settings, allSongs);`，取 `eligible = filtered.eligible`、`distractorPool = filtered.distractorPool`。
     - 開局門檻檢查：`eligible.length < 1` 時報錯；選擇題模式下檢查 `distractorPool.length < Math.min(4, settings.optionCount)`（而非檢查 `eligible.length < optionCount`），使得極低滑桿（如 `B=0, D=0` 僅 1～2 首出題池）也能流暢開局並擁有 4 個合理選項！
     - 將 `weightsById: filtered.weightsById` 傳入 `pickSongsWithCooldown`（以及道具換歌 `usePowerUp` 的 `pickReplacementWithCooldown`）。
4. [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts) 與 [src/App.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/App.tsx)：
   - `DEFAULT_SETTINGS` 與 `RoomEngine.settings` 預設設定為 `difficultyPreset: 'normal', breadth: 45, depth: 38`（移除或同步 `difficultyFilter`）。
   - `RoomEngine.updateSettings`：當 patch 包含 `difficultyPreset`、`breadth`、`depth` 或 `difficultyFilter` 時，透過 `resolveDifficulty` 正規化寫入 `this.settings`。
   - `RoomEngine.startGame`：改用 `buildBaseScopePool` + `filterAndWeightPool`，開局門檻與單人一致（`eligible.length >= 1` 且 `distractorPool` 足夠即允許開局），並將 `weightsById` 傳入 `pickSongsWithCooldown`。

- [ ] **Step 4: Run full Vitest suite to verify all tests pass**

Run: `npx.cmd vitest run`
Expected: PASS (all tests green).

---

### Task 4: 升級主頁、多人大廳與自訂抽屜之雙層難度 UI (`HomeSetup.tsx`, `MultiplayerLobby.tsx`, `CustomRulesDrawer.tsx`, `theme.css`)

**Files:**
- Modify: [src/components/HomeSetup.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/HomeSetup.tsx)
- Modify: [src/components/MultiplayerLobby.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/MultiplayerLobby.tsx)
- Modify: [src/components/CustomRulesDrawer.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/CustomRulesDrawer.tsx)
- Modify: [src/styles/theme.css](file:///c:/Users/12067/Documents/SongGuesser/src/styles/theme.css)

**Interfaces:**
- Consumes: `DIFFICULTY_PRESETS`, `MAIN_DIFFICULTY_ORDER`, `HARD_VARIANT_ORDER`, `resolveDifficulty`, `buildBaseScopePool`, `filterAndWeightPool` from `shared/difficulty.ts`.
- Produces:
  - 主畫面與多人大廳的 **5 階難度切換列 + 困難雙流派子選單 + 即時解鎖歌手／曲數統計**。
  - `CustomRulesDrawer` 內的 **雙滑桿 `0–100` 函數控制器（歌手闊度 × 曲目深度）**。

- [ ] **Step 1: Update `SharedRuleValues` and add 2D Breadth × Depth controls in `src/components/CustomRulesDrawer.tsx`**

1. 在 `SharedRuleValues` 加入 `difficultyPreset?: DifficultyPreset; breadth?: number; depth?: number;`，並接收 `unlockedArtistCount: number` 與 `totalScopeArtistCount: number` props，讓抽屜標題列與內部都能零延遲顯示統計而不重複計算。
2. 摺疊摘要列（`summary-pills`）新增一枚難度膠囊：
   - 若為預設等級：顯示如 `🎯 普通`、`🌐 廣度困難`、`💿 深度困難`、`💀 地獄`。
   - 若為 `'custom'`：顯示 `🎛️ 自訂 闊${B}·深${D}`。
3. 在抽屜展開內容中新增 **「🎚️ 雙維度難度函數（常態分佈模型）」** 區塊：
   - 頂部快捷座標列（7 顆小膠囊按鈕：`🌟 簡單 15/15`、`🎯 普通 45/38`、`🔥 困難均衡 68/62`、`🌐 困難廣度 85/20`、`💿 困難深度 20/85`、`⚡ 極限 88/85`、`💀 地獄 100/100`）。
   - **維度一：歌手闊度（Breadth `0 – 100`）**
     - 標題右側即時徽章：
       - 若 `settings.scopeType === 'artist'`：顯示 `已鎖定指定歌手（豁免闊度）` 並將滑桿設為 `disabled`。
       - 若為一般分類模式：顯示 `闊度 ${resolved.breadth} / 100 · 解鎖 ${unlockedArtistCount} / ${totalScopeArtistCount} 位知名歌手`。
     - 控制元件：`<input type="range" min={0} max={100} step={1} />` 搭配右側精確數值輸入框 `<input type="number" min={0} max={100} />`；變更時呼叫 `onPatch(resolveDifficulty({ breadth: nextB, depth: resolved.depth }))`（注意：**不要**清空使用者在主畫面選的主題語系，僅更新難度欄位）。
     - 輔助說明小字：`0 = 僅最出名第 1 名巨星（常態分佈極度集中） → 100 = 解鎖全部歌手`
   - **維度二：曲目深度（Depth `0 – 100`）**
     - 標題右側即時徽章：`深度 ${resolved.depth} / 100 · 符合 ${eligibleCount.toLocaleString()} 首歌`。
     - 控制元件：`<input type="range" min={0} max={100} step={1} />` 搭配右側精確數值輸入框 `<input type="number" min={0} max={100} />`；變更時呼叫 `onPatch(resolveDifficulty({ breadth: resolved.breadth, depth: nextD }))`。
     - 輔助說明小字：`0 = 每位歌手僅 1 首最紅成名曲 → 100 = 解鎖全專輯冷門 B-side`

- [ ] **Step 2: Upgrade difficulty selector & two-stage `useMemo` in `HomeSetup.tsx` and `MultiplayerLobby.tsx`**

1. **雙層 `useMemo` 零延遲計算**（在 `HomeSetup.tsx` 與 `MultiplayerLobby.tsx` 同步套用）：
   - 第一層 `baseScopeSongs = useMemo(() => buildBaseScopePool(songs, activeSettings), [...scopeDepsWithoutDifficulty])`（拖曳 `0–100` 滑桿時**完全不會重跑**第一層！）。
   - 第二層 `poolStats = useMemo(() => filterAndWeightPool(baseScopeSongs, activeSettings), [baseScopeSongs, activeSettings.difficultyPreset, activeSettings.breadth, activeSettings.depth, activeSettings.difficultyFilter, activeSettings.optionCount])`。
   - `canStartClassic` 與多人大廳「開始對戰」按鈕條件同步改為檢查 `poolStats.eligible.length >= 1` 且（選擇題時）`poolStats.distractorPool.length >= 4`（`work` 模式檢查 `distinctWorksInDistractorPool >= 4`）。
2. **主卡片 5 階難度切換列**：
   - 顯示五顆主按鈕：`🌟 簡單`、`🎯 普通`、`🔥 困難`、`⚡ 極限`、`💀 地獄`（當 `resolved.preset` 為 `'hard' | 'hard_breadth' | 'hard_depth'` 時，`🔥 困難` 主按鈕保持高亮 `active`；當 `resolved.preset === 'custom'` 時，在右側顯示一枚高亮的 `🎛️ 自訂 (${B}/${D})` 狀態標籤，提醒玩家目前套用自訂函數座標）。
   - **困難三流派子選單**：當目前處於 `'hard' | 'hard_breadth' | 'hard_depth'` 時，在難度列正下方平滑顯示一列輕量流派切換膠囊：
     - `⚖️ 均衡困難（闊68 · 深62）`
     - `🌐 廣度困難：多歌手代表作（闊85 · 深20）`
     - `💿 深度困難：巨星全專輯冷門曲（闊20 · 深85）`
   - 底部即時摘要小字：顯示 `常態分佈題池：已解鎖 ${poolStats.unlockedArtistCount} / ${poolStats.totalScopeArtistCount} 位歌手 · 共 ${eligibleCount.toLocaleString()} 首歌（進階自訂可調 0–100 闊度與深度）`。
3. 在 [src/styles/theme.css](file:///c:/Users/12067/Documents/SongGuesser/src/styles/theme.css) 補齊雙維度滑桿列（`.difficulty-slider-grid`、`.num-badge-input`、`.hard-subvariant-row`）在深色與淺色主題下的響應式排版樣式（手機版自動單欄堆疊、桌面版雙欄並排）。

- [ ] **Step 3: Typecheck and build verification**

Run: `npm.cmd run build`
Expected: `tsc --noEmit` 與 `vite build` 皆以 exit code 0 通過，無任何 TypeScript 型別錯誤或未使用變數警告。

---

### Task 5: 完整測試、曲庫分佈抽樣稽核與部署前驗證

**Files:**
- Modify: [tests/smoke.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/smoke.test.ts) (optional assertion check on calibrated shard fields)

- [ ] **Step 1: Run full automated test suite**

Run: `npm.cmd test`
Expected: 全部測試檔（12 files, 60+ tests）100% PASS。

- [ ] **Step 2: Run empirical sanity audit on calibrated production shards (`public/data/songs-*.json`)**

執行一段唯讀 Node 驗證指令，確認真實四語曲庫在 `easy (15/15)`、`normal (45/38)`、`hard_breadth (85/20)`、`hard_depth (20/85)`、`extreme (88/85)`、`hell (100/100)` 下的表現：

Run: `node -e "const fs=require('fs'); for(const l of ['ja','yue','zh','en']){ const s=JSON.parse(fs.readFileSync('public/data/songs-'+l+'.json','utf8')).filter(x=>!x.workOnly); const missing=s.filter(x=>!x.artistRank||!x.songRank).length; const rank1=s.filter(x=>x.artistRank<=5&&x.songRank<=2).map(x=>x.artistJa+':'+x.titleJa); console.log(l, 'missingRanks='+missing, 'sampleTop:', rank1.slice(0,8)); }"`
Expected:
- 四語 `missingRanks=0`。
- `sampleTop` 100% 為各語系最頂尖巨星的最出名神曲（如 `YOASOBI:夜に駆ける`、`米津玄師:Lemon`、`陳奕迅:浮誇/十年`、`周杰倫:晴天`、`Taylor Swift:Shake It Off/Love Story` 等）。

- [ ] **Step 3: Build production bundle (and deploy only if requested by user)**

Run: `npm.cmd run build`
Expected: Exit code 0，`dist/client` 與 `dist/jp_song_guesser` 產出正常。
（若使用者要求同步上線，再以 `npx.cmd wrangler deploy` 部署至 `https://jp-song-guesser.japansongguess.workers.dev`，並提交 git commit。）
