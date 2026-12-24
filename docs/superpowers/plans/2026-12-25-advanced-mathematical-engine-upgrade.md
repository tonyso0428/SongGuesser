# 全站演算法、推歌引擎與數學模型全面升級計畫（Advanced Mathematical Engine Upgrade Plan）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 以嚴謹的應用數學模型（Beta 共軛分佈、威布爾生存恢復函數、次模多樣性點過程、心理計量相似度核函數 + Plackett-Luce 抽樣、香農資訊熵 + 試題反應理論 IRT 計分、貝氏先驗 + Sørensen-Dice 模糊檢索）全面升級現有的啟發式規則，在不增加任何伺服器成本、維持前端/Worker `< 3ms` 運算延遲的前提下，最大化推歌體感、選項迷惑度、計分公平性與搜尋體驗。

**Architecture:**
將全站五大核心演算法升級為統一、無狀態／輕狀態的同構純數學管線（`shared/`），單人模式與 Cloudflare Durable Objects 多人房間 100% 共用：
1. **難度與曲庫機率層（`shared/difficulty.ts` + `scripts/calibrate-breadth-depth.ts`）**：以有界區間 $[0,1]$ 上的標準共軛分佈 **Beta 分佈 $\operatorname{Beta}(\alpha, \beta)$** 取代截斷平移高斯，並加入**聯名合唱主唱歸戶（Collab Slot Sharing）**與**雙層階層式歌手→曲目機率分解**，徹底消除 300 首歌老牌歌手對 1～15 首歌歌手的抽樣壟斷。
2. **記憶遺忘與推歌編排層（`shared/cooldown.ts` + 新增 `shared/recommendation.ts`）**：以**絕對不應期 + 威布爾指數恢復曲線（Refractory Weibull Recovery）**修復目前「`agedOut` 歌曲必須等全庫 3,000+ 首全部播完才能重回池中」的斷層缺陷；並引入**次模邊際衰減抽樣（Submodular Diversity Penalty）**與**心流節奏插值排序（Flow-Paced Stratified Sequencing）**，杜絕單局撞歌手／撞年份／單一語系連莊。
3. **選項迷惑度、計分與檢索層（`shared/distractors.ts`、`shared/scoring.ts`、`shared/search.ts`）**：以**五維連續相似度高斯核 + Gumbel-Max（Plackett-Luce）溫度抽樣**消除「年代穿幫」與「知名度斷層刪去法」；以**香農資訊量 $\log_2(M)$ + IRT 題目內在難度 + 人類聽覺反應指數衰減**重構計分（同時修復結算稱號寫死日語的 Bug）；以**對數人氣先驗 + Bigram Sørensen-Dice 容錯檢索**升級手打歌名補全。

**Architecture Diagram:**

```mermaid
flowchart TD
    subgraph "1. 離線貝氏校準 (calibrate-breadth-depth.ts)"
        CAT["30,898 首四語曲庫"] --> COL["聯名神曲主唱歸戶<br/>(不佔用獨立巨星名額 K)"]
        COL --> THETA["計算內在難度指標 θ_s ∈ [0, 1]<br/>artistRank & songRank"]
    end

    subgraph "2. 機率密度與記憶恢復層"
        THETA --> BETA["有界共軛 Beta(α, β) 雙軸密度<br/>(J型集中 → 鐘形 → 均勻 → 反J長尾)"]
        HIST["CooldownState 單調播放紀錄"] --> WEIB["不應期 + 威布爾記憶恢復 R(Δ)<br/>R(Δ) = 1 - exp(-((Δ - τ_min)/λ)^2)"]
        BETA --> EFF["有效抽樣權重 W_eff(s) = P_2D(s) · R(Δ_s)"]
        WEIB --> EFF
    end

    subgraph "3. 次模多樣性推歌與心理計量干擾核"
        EFF --> SUBMOD["次模多樣性逐題抽取 (recommendation.ts)<br/>同歌手懲罰 γ^c · 年代核排斥 · 語系配額"]
        SUBMOD --> FLOW["心流節奏編排 (Flow Pacing)<br/>暖身開局 → 低差異度語系交錯 → 尾盤高潮"]
        FLOW --> KERN["五維混淆高斯核 + Plackett-Luce 選項抽樣<br/>(同語系 · 聲線相近 · 年代相近 σ=6yr · 知名度相近 · 歌手不重複)"]
    end

    subgraph "4. 資訊熵/IRT 計分與貝氏模糊檢索"
        KERN --> IRT["Shannon log2(M) × IRT 難度加成 × 聽覺反應指數衰減<br/>+ 多語系自適應結算段位稱號"]
        THETA --> SEARCH["對數人氣先驗 + Sørensen-Dice 拼寫容錯檢索"]
    end
```

**Tech Stack:** TypeScript 5.8 (Pure Isomorphic Math Modules in `shared/`), React 19, Vite 6, Vitest 3, Cloudflare Workers & Durable Objects.

**Spec:** Comprehensive mathematical & algorithmic audit requested in conversation `56b5eadd-bbf9-4e1d-8c7d-8212226070c1` (2026-12-25).

---

## 現有演算法全面審視：六大數學缺陷與升級對照總表

經過對 `shared/difficulty.ts`、`shared/cooldown.ts`、`shared/distractors.ts`、`shared/scoring.ts`、`shared/search.ts`、`src/lib/singlePlayer.ts` 與 `worker/roomLogic.ts` 的逐行審查，現有系統存在 **6 個關鍵數學缺陷**，皆可透過封閉解（Closed-Form）數學模型精確根治：

| 領域 | 現有實作與數學缺陷（痛點） | 升級後的高階數學模型 | 玩家實際體感提升 |
| :--- | :--- | :--- | :--- |
| **1. 冷卻防重複**<br/>`cooldown.ts` | **三段式硬階梯（`neverPlayed -> agedOut -> inCooldown`）存在嚴重死碼效應**：只要 `neverPlayed` 還有歌，系統**永遠不會抽 `agedOut`**！在 `普通`（3,262 首）玩過一次《晴天》或《Lemon》，該曲實際會被**永久封殺 325 局（3,250 題）**，而非預期的冷卻視窗，導致越玩越只剩邊緣歌！ | **絕對不應期 + 威布爾生存恢復函數（Refractory Weibull Hazard Recovery）**：<br/>$\Delta \le \tau_{\min}$ 時 $R(\Delta)=0$（硬性防短期重複）；$\Delta > \tau_{\min}$ 後依 $R(\Delta) = 1 - \exp\big(-((\Delta - \tau_{\min})/\lambda)^2\big)$ 平滑恢復權重並重新參與加權抽樣（未播曲享有 $\eta=1.15$ 新鮮度先驗）。 | 短期**絕對不重複**，但過了冷卻期後，經典神曲會按記憶遺忘曲線**自然回歸歌池**，連玩 30 局依然熱曲不斷、不會越玩越冷！ |
| **2. 雙軸難度分佈 & 歌手曲量偏差**<br/>`difficulty.ts` | 1. 截斷高斯在 $[0,1]$ 邊界處不對稱。<br/>2. 歌手曲數以 $(\sum w)^{0.7}$ 正規化，366 首歌的譚詠麟總權重仍是 1 首歌聯名神曲（如 `ROSÉ & Bruno Mars - APT.`）的 **$5.87\times$**。<br/>3. 聯名合唱字串佔用了獨立巨星闊度名額 $K$（例如 EN 前 15 名被 4 組雙人合唱佔走 4 席）。 | **1. $[0,1]$ 共軛 $\operatorname{Beta}(\alpha, \beta)$ 密度族**：單一公式平滑涵蓋 J 型尖峰（簡單）→ 右偏鐘形（普通）→ 中段拋物線（困難，自動壓低聽膩的第 1 名神曲）→ 反 J 長尾（地獄）。<br/>**2. 嚴格雙層階層式機率 $P(a,j) = P(a \mid B)\cdot P(j \mid a, D)$**（附小曲庫飽和上限）＋ **聯名主唱歸戶**（主唱解鎖即自動附帶聯名曲，不佔 $K$ 名額）。 | 簡單模式多出 4～5 位真正的獨唱天王天后；每位入選歌手不論發過 300 首還是 15 首歌，出場率完全由**真實知名度**決定！ |
| **3. 單局組卷多樣性與出題節奏**<br/>`distractors.ts` | 獨立 Efraimidis-Spirakis 無放回抽樣**缺乏集合間排斥力**：一局 10～25 題常出現「同一位巨星連出 3 首」或「連續 4 首都是 2023 年／同一語系」，且題目順序純隨機洗牌。 | **次模多樣性邊際衰減（Submodular Marginal Gain / DPP Repulsion）＋ 心流低差異度編排（Flow Pacing）**：<br/>每選入一題，同歌手剩餘曲權重乘上 $\gamma_{\text{artist}} = 0.15$、相近年份乘上高斯排斥核；組卷後以**暖身曲開局 → 語系最大間距交錯 → 尾盤高潮題**排序。 | 一局 10 題能橫跨不同年代與歌手、四語大亂鬥絕不單語連莊 4 題，開局第 1 題好上手、尾局有懸念！ |
| **4. 選擇題干擾項生成**<br/>`distractors.ts` | 五層布林分桶後在桶內**純隨機洗牌**：<br/>1. **年代穿幫**：1985 年老歌配 3 個 2024 年選項，一聽音質直接秒刪。<br/>2. **知名度穿幫**：冷門答案配 3 首國民神曲（或反之），不用聽歌就能靠刪去法猜中。<br/>3. 未強制選項間歌手不重複。 | **五維連續混淆核函數（Psychometric Confusion Kernel）＋ Plackett-Luce 溫度抽樣（$\tau=0.22$）**：<br/>綜合語系、聲線相似度矩陣、分類 Jaccard、**年代高斯核（$\sigma_y=6$ 年）**、**對數知名度距離核（$\sigma_\phi=0.6$）**與標題字元型態相似度，並強制選項歌手互異。 | 四個選項永遠「同年代、同聲線、同知名度量級、不同歌手」，**徹底封死不聽歌靠刪去法作弊**，且每次同首歌出現的干擾項組合仍具隨機變化！ |
| **5. 計分公式與結算稱號**<br/>`scoring.ts` | 1. 答對地獄冷門曲與答對簡單神曲基礎分完全相同。<br/>2. 6 選 1 / 9 選 1 倍率為拍腦袋常數；5000ms 速度獎勵有硬斷崖。<br/>3. 多人速度線性計分，0.8 秒神反應與 2.5 秒差距極小。<br/>4. **Bug：`getRankTitle` 全部寫死「日音／Oricon」**，玩粵語／華語／英文也顯示日音稱號！ | **香農資訊量 $\frac{\log_2 M}{\log_2 4}$ × IRT 題目內在難度加成 $(1 + 0.35\theta_s)$ × 聽覺反應時間指數衰減曲線**（扣除人類生理反應底限 $t_0=650\text{ms}$）：<br/>$B_{\text{speed}} = B_{\max}\exp(-2.4\max(0, t-t_0)/(T-t_0))$，並改為**多語系自適應段位稱號**。 | 高難度與多選項獲得符合資訊論的公平高分回報；多人搶答前 2 秒手速差距極具爆發力；粵／華／英／四語結算稱號完全貼合所選語系！ |
| **6. 搜尋補全與試聽片段落點**<br/>`search.ts`<br/>`singlePlayer.ts` | 1. 搜尋僅有 `100/80/60` 三檔分數、**無知名度排序、無拼寫容錯**：輸入 `love` 或 `夜` 前 8 筆常被冷門歌佔據；少打或打錯 1 個字母直接 0 結果。<br/>2. 試聽起點均勻分佈 `[2s, 16s]`，忽略 `16s–22s` 副歌精華且 `0.5s` 模式易抽到前奏換氣空白。 | **1. 長度正規化前綴 + Bigram Sørensen-Dice 容錯相似度 + 對數人氣貝氏先驗**。<br/>**2. Irwin-Hall $\operatorname{Beta}(2,2)$ 鐘形試聽落點抽樣**（自動依最大延長秒數動態防撞 29.5s 結尾）。 | 手打歌名輸入 1～2 字即優先置頂最紅神曲，拼錯 1 個英文字母／羅馬音仍能精準命中；`0.5s / 1s` 極限模式更穩定落在人聲／主旋律記憶點！ |

---

## 核心數學公式規格（供實作者直接轉譯為程式碼）

### 1. 有界區間 $[0,1]$ 共軛 Beta 難度密度與階層式權重 (`shared/difficulty.ts`)

對正規化難度參數 $u = L / 100 \in [0, 1]$（分別套用於闊度 $B$ 與深度 $D$），定義連續形狀參數映射 $(\alpha(u), \beta(u))$：
$$\alpha(u) = 1 + 3.2\,u^{1.8}, \qquad \beta(u) = 1 + 7.0\,(1 - u)^{1.6}$$
對正規化排名座標 $x \in [0, 1]$（為避免邊界 $0^0$ 或極端零值，夾限於 $\tilde{x} = \operatorname{clamp}(x, 0.005, 0.995)$），對數非正規化 Beta 核密度（除以眾數峰值使最大值恆為 $1.0$，數值絕對穩定不溢位）：
$$x_{\text{mode}} = \begin{cases} 0.005, & \alpha \le 1.005 \\ 0.995, & \beta \le 1.005 \\ \operatorname{clamp}\!\left(\frac{\alpha - 1}{\alpha + \beta - 2},\ 0.005,\ 0.995\right), & \text{otherwise} \end{cases}$$
$$g_{\text{Beta}}(x; u) = \exp\!\Big((\alpha - 1)\ln(\tilde{x} / x_{\text{mode}}) + (\beta - 1)\ln\big((1 - \tilde{x}) / (1 - x_{\text{mode}})\big)\Big) \in (0, 1]$$

- **各難度曲線形態驗算**：
  - $u = 0.15$（簡單）：$\alpha \approx 1.11, \beta \approx 6.40, x_{\text{mode}} \approx 0.02$ —— 陡峭集中於最中心巨星與第 1～2 首成名曲。
  - $u = 0.45$（普通）：$\alpha \approx 1.76, \beta \approx 3.70, x_{\text{mode}} \approx 0.22$ —— 右偏鐘形，高峰落在主流熱門區。
  - $u = 0.68$（困難）：$\alpha \approx 2.60, \beta \approx 2.13, x_{\text{mode}} \approx 0.58$ —— 峰值自然移向中深段進階區，自動降低前 3 名被聽爛神曲的重複率！
  - $u = 1.00$（地獄）：$\alpha = 4.20, \beta = 1.00, x_{\text{mode}} = 0.995$ —— 單調遞增反 J 曲線，全力聚焦冷門長尾！

- **階層式歌手→曲目機率分解（含小曲庫飽和保護）**：
  為使歌手總出場機率由闊度密度 $g_{\text{Beta}}(x_a; B/100)$ 主導，同時避免只有 1 首歌的歌手單曲權重過高導致每局必出，令歌手 $a$（解鎖 $L_a$ 首歌）的曲量阻尼分母為：
  $$Z_a = \frac{\sum_{j=1}^{L_a} g_{\text{Beta}}(y_{a,j}; D/100)}{\min\big(1,\ (L_a / 3)^{0.35}\big)}$$
  $$W_{\text{2D}}(a, j) = \max\!\left(10^{-4},\ g_{\text{Beta}}(x_a; B/100) \cdot \frac{g_{\text{Beta}}(y_{a,j}; D/100)}{Z_a}\right)$$
  - 當 $L_a \ge 3$ 時：該歌手所有解鎖歌曲的權重總和**嚴格等於 $g_{\text{Beta}}(x_a; B/100)$**！無論該歌手解鎖了 3 首歌還是 260 首歌，其歌手被抽中機率 **100% 不受專輯總曲數膨脹影響**！
  - 當 $L_a = 1$（一曲歌手）時：總權重自動溫和折減 $(1/3)^{0.35} \approx 0.68$，既不會被 300 首歌歌手淹沒，也不會因單曲集中度過高而場場出現。

- **內在難度指標 $\theta_s \in [0, 1]$（供 IRT 計分與檢索先驗共用）**：
  $$\theta_s = \operatorname{clamp}\!\left(0.55 \cdot \frac{\ln(1 + (\text{artistRank} - 1))}{\ln(1 + M_{\text{ref}})} + 0.45 \cdot \frac{\ln(1 + (\text{songRank} - 1))}{\ln(1 + N_{\text{ref}})},\ 0,\ 1\right)$$
  （其中參考尺度 $M_{\text{ref}} = 200, N_{\text{ref}} = 80$；國民巨星第 1 首神曲 $\theta_s = 0$，冷門歌手深水曲 $\theta_s \to 1$。）

---

### 2. 絕對不應期 + 威布爾記憶恢復曲線 (`shared/cooldown.ts`)

設目前會話／房間總播放序號為 $S = \text{state.seq}$，候選歌池大小為 $N = \text{eligible.length}$，特徵冷卻尺度 $W(N) = \min(800, \max(1, \lfloor 0.55 N \rfloor))$：
- **絕對不應期（Hard Refractory Floor）**：$\tau_{\min}(N) = \min\big(120,\ \max(1, \lfloor 0.22 N \rfloor)\big)$（當 $N \le 1$ 時 $\tau_{\min} = 0$）。
- **恢復尺度（Weibull Scale）**：$\lambda(N) = \max\big(1,\ 0.45\,W(N)\big)$。
- 對每首歌曲 $s$：
  - 若從未播放過（`lastPlayedSeq[s.id] === undefined`）：視為主動池，記憶係數 $R(s) = 1.15$（溫和新鮮度先驗，不會永久封殺已過冷卻的老歌）。
  - 若已播放過，距今間隔 $\Delta_s = S - \text{lastPlayedSeq}[s.\text{id}] + 1$：
    - 若 $\Delta_s \le \tau_{\min}(N)$：歸入 `inCooldown`（$R(s) = 0$，僅在主動池總曲數 $< \text{targetCount}$ 時按最久未播 LRU 順序補位）。
    - 若 $\Delta_s > \tau_{\min}(N)$：**直接併入主動加權抽樣池**，其有效抽樣權重乘上威布爾恢復因子：
      $$R(\Delta_s; N) = \max\!\left(0.02,\ 1 - \exp\!\left(-\left(\frac{\Delta_s - \tau_{\min}(N)}{\lambda(N)}\right)^2\right)\right)$$

---

### 3. 次模多樣性組卷與心流節奏排序 (`shared/recommendation.ts`)

給定主動候選池（各自帶有基礎權重 $w_0(s) = W_{\text{2D}}(s) \cdot R(s)$），抽取 $Q$ 題的流程：
1. **多語系與分類配額外層公平分配**：保留語系均分額度（例如四語混抽 10 題分配 `3, 3, 2, 2`），並在語系內對所選分類做加權輪轉或次模抽取。
2. **次模邊際效益遞減（Submodular Greedy Draw with Gumbel Perturbation）**：
   在每一輪抽取第 $k$ 首歌時，對候選曲 $s$ 計算即時邊際權重：
   $$w_k(s) = w_0(s) \cdot \gamma_{\text{artist}}^{c_{\text{artist}}(s)} \cdot \gamma_{\text{decade}}^{c_{\text{band}}(s)}$$
   - $c_{\text{artist}}(s)$：目前已選入本局的同歌手曲數；非指定歌手模式下 $\gamma_{\text{artist}} = 0.15$（同歌手選過 1 首後權重降至 $15\%$，選過 2 首降至 $2.25\%$；指定歌手模式下依所選歌手數改為 $0.65$ 以均勻輪替所選歌手）。
   - $c_{\text{band}}(s)$：目前已選入本局、發行年份相差 $\le 2$ 年的同語系曲數；$\gamma_{\text{decade}} = 0.72$，使整局自然鋪開不同年代。
   - 以加權輪盤（$P(s) \propto w_k(s)$，使用傳入之確定性 `rng`）無放回抽出下一首並更新計數，時間複雜度 $O(Q \cdot N)$（$Q \le 30, N \le 30898 \implies < 1.5\text{ms}$！）。
3. **心流節奏編排（Flow-Paced Stratified Sequencing）**：
   對抽出的 $Q$ 首歌（$Q \ge 4$ 時）：
   - **第 1 題（Warm-up Hook）**：從 $Q$ 首中挑選內在難度 $\theta_s$ 最低（最耳熟能詳）的前 3 首之一作為開場題，建立玩家信心。
   - **最後 1 題（Climax Finale）**：挑選 $\theta_s$ 最高的前 3 首之一壓軸。
   - **中間題目（Low-Discrepancy Language/Artist Interleaving）**：貪婪排列使相鄰兩題盡量**不同語系、不同歌手、不同聲線**，徹底消除「連續 4 題同語系」的割裂感。

---

### 4. 五維心理計量混淆核 + Plackett-Luce 干擾項抽樣 (`shared/distractors.ts`)

對正解歌曲 $s^*$ 與候選干擾曲 $c \ne s^*$（當 `smartDistractors === true` 時）：
1. **硬性合法過濾**：標題不可重複；在一般模式（非 `scopeType === 'artist' && artistDistractorMode === 'artist_only'`）下優先排除與正解同歌手及彼此同歌手的選項（若不重複歌手不足 $M-1$ 才允許同歌手補齊）。
2. **五維相似度評分 $S(s^*, c)$**：
   - **同語系強約束**：$\mathbb{I}[L_c = L_{s^*}] \times 10.0$（跨語系僅作極端小池保底）。
   - **聲線親和矩陣 $\text{Sim}_{\text{vocal}}(v_{s^*}, v_c) \in [0, 1]$**：完全同聲線 $= 1.0$；同性別個人 vs 樂團主唱（如 `male_solo` ↔ `band_male`、`female_solo` ↔ `band_female`）$= 0.55$；`vocaloid` ↔ `vtuber_utaite` $= 0.50$；其餘 $= 0$。權重 $\times 2.4$。
   - **曲風分類 Jaccard 相似度**：$\frac{|C_{s^*} \cap C_c|}{|C_{s^*} \cup C_c|} \times 1.8$。
   - **年代高斯接近核（防音質年代穿幫）**：$\exp\!\left(-\frac{(y_c - y_{s^*})^2}{2 \cdot 6^2}\right) \times 2.0$。
   - **對數知名度接近核（防刪去法作弊）**：令 $\theta \in [0, 1]$ 為內在難度，$\exp\!\left(-\frac{(\theta_c - \theta_{s^*})^2}{2 \cdot 0.18^2}\right) \times 1.8$。
   - **標題字元型態親和度**：同為純拉丁字母標題或同含漢字／假名 $+0.4$。
3. **Plackett-Luce（Gumbel-Max）溫度無放回抽樣**：
   對每個候選 $c$（僅需對同語系候選或前 200 名預篩候選計分以確保 $< 0.3\text{ms}$），利用確定性 `rng()` 產生 Gumbel 擾動：
   $$G_c = \frac{S(s^*, c)}{\tau} - \ln\big(-\ln(\operatorname{clamp}(U_c, 10^{-9}, 1 - 10^{-9}))\big), \quad \tau = 0.35$$
   依 $G_c$ 由大到小依序挑選不重複歌手的 $M - 1$ 個干擾項！既有極高迷惑度，又保證同一首歌下次出現時不會總是綁定一模一樣的 3 個陪跑選項。

---

### 5. 香農資訊熵 + IRT 難度 + 聽覺反應衰減計分 (`shared/scoring.ts`)

1. **單人模式 `calculateSingleScore`**：
   - **資訊熵作答倍率 $M_{\text{mode}}$**：
     - `typing`（開放式回憶）：$1.75$
     - `choice` / `work`（$k$ 選 1）：$\frac{\log_2(k)}{\log_2(4)}$（4 選 1 $= 1.00$、6 選 1 $\approx 1.292$、9 選 1 $\approx 1.585$）
   - **片段長度倍率 $M_{\text{clip}}$**：維持玩家熟悉的 `0.5s -> 2.0`、`1s -> 1.5`、`3s/5s -> 1.0`、`6s -> 0.6`、`12s -> 0.35`。
   - **IRT 題目內在難度加成 $M_{\text{irt}}(\theta_s)$**（選填參數 `songDifficultyIndex?: number`，未傳時預設 $0 \implies 1.0\times$ 向後相容舊測試！）：
     $$M_{\text{irt}}(\theta_s) = 1 + 0.35\,\operatorname{clamp}(\theta_s, 0, 1)$$
   - **聽覺反應指數速度獎勵 $B_{\text{speed}}$**（生理反應底限 $t_0 = 650\text{ms}$，特徵衰減視窗 $T_{\text{ref}} = 6000\text{ms}$）：
     $$B_{\text{speed}}(t) = \operatorname{round}\!\left(350 \cdot \exp\!\left(-\frac{\max(0, t - 650)}{2600}\right)\right)$$
     （`<= 650ms` 滿分 `350`；`2.0s` 得 `208`；`4.0s` 得 `96`；`8.0s` 得 `21` —— 平滑無 `5000ms` 斷崖！）
   - **連擊非線性獎勵 $B_{\text{combo}}$**：$\operatorname{round}\big(\min(600,\ 55 \cdot (c - 1)^{1.15})\big)$（$c > 1$ 時）。
2. **多人對戰 `calculateMultiplayerScore`**：
   - 保留基礎命中分 `500` + 首答搶答加成 `120`（或相容既有測試斷言區間），速度分升級為帶生理底限 $t_0 = 600\text{ms}$ 的凸指數混合曲線（確保前 3 秒極速搶答拉開刺激差距，且在 `t = limitMs` 時平滑歸零）。
3. **多語系自適應結算段位稱號 `getRankTitle(correct, total, languages?)`**：
   - 自動識別單一語系（`ja` 日音／`yue` 港樂／`zh` 華語／`en` 西洋）或多語混抽（全語系金曲），徹底修復粵語／華語／英文結算出現「日音神耳／Oricon」的問題。

---

### 6. 貝氏人氣先驗 + Sørensen-Dice 容錯搜尋 & Beta 試聽落點 (`shared/search.ts`, `singlePlayer.ts`, `roomLogic.ts`)

1. **搜尋排序與拼寫容錯 (`shared/search.ts`)**：
   - 在 `SearchIndexEntry` 預計算每首歌的正規化 Bigram 集合（僅對長度 $\ge 3$ 的主歌名／羅馬音字串）與人氣先驗分 $P_{\text{prior}}(s) = 10 \cdot (1 - \theta_s) \in [0, 10]$。
   - 總分公式：
     - 完全命中主歌名：`120 + P_prior`
     - 主歌名前綴命中：`92 + 12 * (|q| / |term|) + P_prior`（越精確越短的主歌名排越前，且周杰倫《夜曲》與 YOASOBI《夜に駆ける》永遠排在冷門同前綴曲之前！）
     - 主歌名子字串命中：`68 + 10 * (|q| / |term|) + P_prior`
     - 歌手／作品命中：`45..58 + P_prior`
     - **Bigram Sørensen-Dice 模糊容錯回退**：當查詢長度 $|q| \ge 4$ 且精確／子字串命中數 $< \text{limit}$ 時，對未命中項計算 $\operatorname{Dice}(B_q, B_t) = \frac{2|B_q \cap B_t|}{|B_q| + |B_t|}$；若 $\operatorname{Dice} \ge 0.62$，給予 `52 * Dice + P_prior` 補齊建議清單，輕鬆救回手打歌名時的單字拼寫誤差！
2. **Irwin-Hall $\operatorname{Beta}(2,2)$ 試聽片段起點抽樣 (`pickSmartStartOffset`)**：
   - 抽取 $u = \frac{\text{rng}() + \text{rng}()}{2} \sim \operatorname{Triangular}(0, 1, 0.5) \approx \operatorname{Beta}(2, 2)$（集中於精華中段、避開頭尾淡入淡出）：
   - 安全上界 $t_{\max} = \max(6,\ 28.5 - \max(\text{clipDurationSec}, 12))$（預留單人延長至 12 秒也不會撞到 30s 試聽結尾）：
     - `'chorus'`：$t \in [7.5,\ \min(16.5, t_{\max})]$
     - `'random'`：$t \in [3.5,\ \min(17.5, t_{\max})]$

---

## Global Constraints

- **UI 語言**：所有新增或調整之文案（含多語系結算段位稱號）一律使用**繁體中文（`zh-Hant`）**。
- **Windows PowerShell 5.1 執行規範**：必須使用 `npm.cmd` 與 `npx.cmd`；不可使用 `&&` 串接指令（改用 `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`）。
- **確定性可重現（Deterministic Seeded PRNG）**：所有抽樣函數（Beta 加權、威布爾冷卻、次模多樣性、Plackett-Luce 干擾項、Beta 試聽起點）**必須**全程使用傳入的 `rng: () => number`，嚴禁在核心抽題路徑混用全域 `Math.random()`，確保每日挑戰與種子測試 100% 可重現。
- **延遲預算**：單次開局組卷（30,898 首歌過濾 + 次模抽 30 題 + 每題生成選項）總耗時必須 `< 8ms`；手打歌名單次鍵入搜尋 `< 3ms`。
- **向後相容**：所有公開函數簽章對舊參數提供合理預設值，確保既有測試案例平滑過渡或僅隨明確升級之計分曲線同步更新斷言。

## Review Focus

1. **威布爾冷卻在極小歌池（如 $N = 5$ 首指定歌手、抽 5 題）下的無縫退化**：當主動池（未播 + 已恢復曲）數量 $< \text{targetCount}$ 時，必須無縫從 `inCooldown` 按最久未播（LRU）順序補齊至 `targetCount`，絕不可發生題數短少或無限迴圈。
2. **聯名合唱主唱歸戶不影響 `scopeType === 'artist'` 精確選歌手**：聯名歸戶僅在「分類模式（`scopeType === 'categories'`）計算闊度解鎖名額 $K$」時讓聯名神曲跟隨任一已解鎖主唱一併解鎖；在「指定歌手模式」下仍精確匹配玩家勾選的歌手（或包含該主唱之聯名曲，需有明確單元測試覆蓋）。
3. **Plackett-Luce 干擾項在「同歌手高難度模式（`artist_only`）」下不可套用「不同歌手排除」**：當 `scopeType === 'artist' && artistDistractorMode === 'artist_only'` 時，所有候選曲本來就是同一位（或少數幾位）歌手，此時必須關閉 `distinctArtist` 限制，僅要求 `song.id` 與歌名不重複。
4. **次模同歌手衰減在單一歌手／極少歌手池下不餓死**：次模懲罰 $\gamma_{\text{artist}}^c$ 是**軟性乘數（$> 0$）而非硬性刪除**，因此當池中只有 2 位歌手卻要抽 20 題時，仍能順利抽滿 20 題且兩位歌手各佔約 10 題！
5. **模糊搜尋在短字串（1～2 個中文字）下不可誤觸噪音**：Sørensen-Dice Bigram 模糊匹配**僅在正規化查詢長度 $\ge 4$（例如英文單詞、羅馬拼音或 4 字以上歌名）且精確／子字串結果不足 `limit` 時才啟動**，避免輸入 2 個中文字時混入無關歌曲。

---

## File Structure

| File | Action | Responsibility |
| :--- | :---: | :--- |
| [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts) | Modify | 在 `Song` 新增選填 `leadArtists?: string[]`（供聯名曲主唱歸戶使用）。 |
| [scripts/calibrate-breadth-depth.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/calibrate-breadth-depth.ts) | Modify | 識別聯名合唱曲並寫入 `leadArtists`；分離獨唱歌手排名與聯名曲歸戶，使 `easy (B=15)` 的 $K$ 個名額 100% 分配給真正的獨立巨星，聯名神曲隨主唱自動解鎖。 |
| [shared/difficulty.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/difficulty.ts) | Modify | 新增 `computeBetaDensity`、`computeSongIntrinsicDifficulty`（$\theta_s \in [0,1]$）、雙層階層式權重公式（含小曲庫飽和保護）與聯名曲隨主唱解鎖邏輯。 |
| [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts) | Modify | 實作 `computeRefractoryFloor`、`computeWeibullRecovery`，將已過絕對不應期的歌曲乘上威布爾恢復係數併回主動池，根治 `agedOut` 永久飢餓問題。 |
| [shared/recommendation.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/recommendation.ts) | Create | 新增次模多樣性組卷器 `pickSubmodularDiverseSongs`（同歌手指數衰減 + 年代排斥 + 多語系/分類配額）與心流節奏編排器 `sequenceRoundsForFlow`（暖身開局、語系交錯、壓軸收尾）及 `pickSmartStartOffset`（$\operatorname{Beta}(2,2)$ 試聽起點）。 |
| [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts) | Modify | 實作五維心理計量混淆核 `computeDistractorConfusionScore` 與 Plackett-Luce（Gumbel-Max）無放回溫度抽樣 `sampleSmartDistractors`（含不同歌手優先約束）。 |
| [shared/scoring.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/scoring.ts) | Modify | 升級香農資訊量選項倍率、IRT 題目內在難度加成、聽覺反應時間指數速度曲線，並修復 `getRankTitle` 支援四語系與多語混抽段位稱號。 |
| [shared/search.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/search.ts) | Modify | 加入對數人氣貝氏先驗、長度比前綴加權，以及 $|q| \ge 4$ 時的 Bigram Sørensen-Dice 拼寫容錯回退。 |
| [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts) & [src/components/SingleSummaryView.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/SingleSummaryView.tsx) | Modify | 串接 `sequenceRoundsForFlow`、`pickSmartStartOffset`、`sampleSmartDistractors`、`songDifficultyIndex` 計分加成與語系自適應 `getRankTitle`。 |
| [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts) | Modify | 多人房間同步串接次模多樣性組卷、心流排序、`pickSmartStartOffset`、五維混淆核干擾項與升級版搶答速度計分。 |
| `tests/shared/{difficulty,cooldown,recommendation,distractors,scoring,search}.test.ts` | Create / Modify | 為六大數學模型建立邊界、單調性、統計分佈與回歸單元測試。 |

---

### Task 1: 共軛 Beta 雙軸機率密度、內在難度指標 $\theta_s$ 與聯名主唱歸戶 (`shared/difficulty.ts` & `scripts/calibrate-breadth-depth.ts`)

**Files:**
- Modify: [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts)
- Modify: [shared/difficulty.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/difficulty.ts)
- Modify: [scripts/calibrate-breadth-depth.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/calibrate-breadth-depth.ts)
- Test: [tests/shared/difficulty.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/difficulty.test.ts)

**Interfaces:**
- Produces in `shared/types.ts`: `Song.leadArtists?: string[]`
- Produces in `shared/difficulty.ts`:
  - `computeBetaDensity(normPos: number, level: number): number`
  - `computeSongIntrinsicDifficulty(song: Song): number` (returns $\theta_s \in [0, 1]$)

- [ ] **Step 1: Write failing unit tests in `tests/shared/difficulty.test.ts`**

新增測試驗證：
1. `computeBetaDensity(x, level)`：在 `level = 15` 時單調偏好 $x \to 0$；在 `level = 68` 時中段 $x = 0.55$ 密度高於 $x = 0.01$ 與 $x = 0.99$（拋物鐘形）；在 `level = 100` 時單調遞增偏向長尾 $x \to 1$；所有輸出恆在 `(0, 1]` 無 `NaN/Infinity`。
2. **曲量膨脹不變性（Discography-Size Invariance）**：建立兩位同排名等級歌手（`Artist_Prolific` 擁有 100 首歌 vs `Artist_Compact` 擁有 5 首歌），在 `breadth = 50, depth = 80` 下，兩位歌手各自所有已解鎖歌曲的 `weightsById` 總和比值接近其闊度密度比（誤差 `< 15%`，而非 20 倍差距！）。
3. **聯名主唱歸戶（Collab Slot Sharing）**：當 `ROSÉ & Bruno Mars` 標記 `leadArtists: ['Bruno Mars']` 且 `Bruno Mars` 在前 $K$ 名已解鎖歌手內時，該聯名曲自動解鎖，且**不額外佔用**第 $K$ 位獨唱歌手（如 `Adele`）的闊度名額。
4. `computeSongIntrinsicDifficulty(song)`：`artistRank=1, songRank=1` 回傳 `0`；深水曲回傳接近 `1` 且嚴格單調遞增。

- [ ] **Step 2: Run Vitest to confirm RED**

Run: `npx.cmd vitest run tests/shared/difficulty.test.ts`
Expected: FAIL (`computeBetaDensity is not a function`).

- [ ] **Step 3: Implement Beta density, hierarchical normalization, collab slot sharing, and re-run calibration**

1. 在 [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts) `Song` 新增 `leadArtists?: string[];`。
2. 在 [shared/difficulty.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/difficulty.ts) 實作 `computeBetaDensity`、`computeSongIntrinsicDifficulty`、雙層階層式權重公式 $Z_a$，並在 `runCoreFilter` 中將擁有 `leadArtists`（且至少一位主唱在該語系中獨立存在）的純聯名單曲掛載於主唱解鎖條件下，不佔用獨立歌手計數 $M$ 與解鎖額度 $K$。
3. 更新 [scripts/calibrate-breadth-depth.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/calibrate-breadth-depth.ts) 為聯名曲寫入 `leadArtists` 並對獨唱歌手排定純淨 `1..M_solo` 的 `artistRank`，執行 `npx.cmd tsx scripts/calibrate-breadth-depth.ts` 更新四語 JSON 分片。

- [ ] **Step 4: Run Vitest to verify GREEN**

Run: `npx.cmd vitest run`
Expected: PASS.

---

### Task 2: 絕對不應期 + 威布爾生存恢復冷卻引擎 (`shared/cooldown.ts`)

**Files:**
- Modify: [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts)
- Test: [tests/shared/cooldown.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/cooldown.test.ts)

**Interfaces:**
- Produces in `shared/cooldown.ts`:
  - `computeRefractoryFloor(poolSize: number): number`
  - `computeWeibullRecovery(deltaSincePlayed: number, poolSize: number): number`

- [ ] **Step 1: Write failing unit tests in `tests/shared/cooldown.test.ts`**

新增測試驗證：
1. 在 $N = 100$ 首歌池中，剛播過（$\Delta \le \tau_{\min} = 22$）的歌曲恢復因子 `computeWeibullRecovery(delta, 100) === 0`（嚴格進入 `inCooldown`，絕不短期重複）。
2. **根治 `agedOut` 永久封殺測試**：在 $N = 100$ 首歌池中，當一首高權重神曲在 $\Delta = 85$ 題前播過（已超過冷卻尺度），即使池中仍有 25 首 `neverPlayed` 冷門曲，在連續模擬抽題中該已恢復神曲**能夠以正機率重新被抽中**（不再被 `neverPlayed` 100% 餓死！）。
3. 極小池退化測試：$N = 5$ 首全部剛播過卻要抽 `targetCount = 5` 題時，仍能透過 `inCooldown` LRU 完整回傳 5 首不重複歌曲。

- [ ] **Step 2: Run Vitest to confirm RED**

Run: `npx.cmd vitest run tests/shared/cooldown.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement Weibull refractory survival recovery in `shared/cooldown.ts`**

依本計畫第 2 節公式實作 `computeRefractoryFloor` 與 `computeWeibullRecovery`；在 `pickSongsWithCooldown` 與 `pickReplacementWithCooldown` 中，將 `neverPlayed`（乘上新鮮度先驗 `1.15`）與 `agedOut`（$\Delta > \tau_{\min}$，乘上 $R(\Delta; N)$）合併為統一的**主動恢復加權池（Active Weighted Pool）**，僅在主動池總曲數 `< targetCount` 時由 `inCooldown`（$\Delta \le \tau_{\min}$）按 LRU 最久未播順序補齊。

- [ ] **Step 4: Run Vitest to verify GREEN**

Run: `npx.cmd vitest run`
Expected: PASS.

---

### Task 3: 次模多樣性組卷、心流節奏編排與 $\operatorname{Beta}(2,2)$ 試聽落點 (`shared/recommendation.ts`)

**Files:**
- Create: [shared/recommendation.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/recommendation.ts)
- Modify: [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts)
- Test: [tests/shared/recommendation.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/recommendation.test.ts)

**Interfaces:**
- Produces in `shared/recommendation.ts`:
  - `pickSubmodularDiverseSongs(candidates: Song[], count: number, options: SubmodularDrawOptions): Song[]`
  - `sequenceRoundsForFlow(songs: Song[], rng: () => number): Song[]`
  - `pickSmartStartOffset(position: ClipPosition, clipDurationSec: number, rng: () => number, allowExtendTo12s?: boolean): number`

- [ ] **Step 1: Write failing unit tests in `tests/shared/recommendation.test.ts`**

測試斷言：
1. **防同歌手連莊**：給定 12 位歌手（其中 `Artist_1` 擁有 40 首高權重歌、其餘 11 位各 3 首），在一般分類模式下抽 10 題，100 次種子模擬中單局不重複歌手數平均 $\ge 8.5$ 位（遠優於獨立加權抽樣的同歌手洗版），且在只有 2 位歌手抽 10 題時仍能順利抽滿 10 題（各約 5 題）。
2. **心流節奏與語系交錯（`sequenceRoundsForFlow`）**：輸入 4 首日語 + 4 首粵語 + 4 首英文（含不同 $\theta_s$），排序後第 1 題必屬於最易上手前段（低 $\theta_s$），最後 1 題屬於高挑戰段（高 $\theta_s$），且全場**不存在連續 3 題同語系**。
3. **`pickSmartStartOffset` 邊界安全**：單人模式（可延長至 12s）抽出的 `startOffset` 恆滿足 `3.5 <= startOffset <= 16.5`（保證 `16.5 + 12 = 28.5s < 30s` 永不截斷），且平均值落在精華中段 `~10s–12s`。

- [ ] **Step 2: Run Vitest to confirm RED**

Run: `npx.cmd vitest run tests/shared/recommendation.test.ts`
Expected: FAIL (`Cannot find module '../../shared/recommendation'`).

- [ ] **Step 3: Implement `shared/recommendation.ts` and integrate into `pickSongsWithCooldown`**

實作 `pickSubmodularDiverseSongs`、`sequenceRoundsForFlow` 與 `pickSmartStartOffset`，並在 `shared/cooldown.ts` 的 `pickSongsWithCooldown` 主動池抽樣與最終排序中呼叫次模多樣性抽取與 `sequenceRoundsForFlow`。

- [ ] **Step 4: Run Vitest to verify GREEN**

Run: `npx.cmd vitest run`
Expected: PASS.

---

### Task 4: 五維心理計量混淆核與 Plackett-Luce 智慧干擾選項抽樣 (`shared/distractors.ts`)

**Files:**
- Modify: [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts)
- Modify: [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts)
- Modify: [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts)
- Create: [tests/shared/distractors.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/distractors.test.ts)

**Interfaces:**
- Produces in `shared/distractors.ts`:
  - `computeDistractorConfusionScore(answer: Song, candidate: Song): number`
  - `sampleSmartDistractors(answer: Song, pool: Song[], neededCount: number, smart: boolean, rng: () => number, options?: { allowSameArtist?: boolean }): Song[]`

- [ ] **Step 1: Write failing unit tests in `tests/shared/distractors.test.ts`**

測試斷言：
1. **防年代穿幫**：正解為 `1985 年粵語男歌手經典`，候選池同時有 10 首 `1983–1988 年粵語男歌手` 與 10 首 `2023–2025 年粵語男歌手`（同分類），抽出的 3 個干擾項平均年份與 1985 的差距 `< 7` 年。
2. **防知名度穿幫**：正解為冷門曲（`artistRank=150, songRank=40`），候選池混有國民神曲（`artistRank=1, songRank=1`）與同級冷門曲（`artistRank=140..165, songRank=30..50`），混淆核對同級冷門曲評分顯著高於國民神曲。
3. **選項歌手互異**：一般模式下生成的 4 個選項（正解 + 3 干擾項）包含 **4 位互不相同的歌手**；但在 `allowSameArtist: true`（`artist_only` 模式）下允許同歌手不同歌曲。

- [ ] **Step 2: Run Vitest to confirm RED**

Run: `npx.cmd vitest run tests/shared/distractors.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement 5D confusion kernel + Gumbel-Max sampler and wire into `generateChoices` / `buildChoices`**

在 [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts) 實作 `computeDistractorConfusionScore` 與 `sampleSmartDistractors`（對大歌池先以同語系快速篩選，若候選超過 240 首則以確定性步進抽樣 + 同聲線保底子集控制在 240 首內計分，確保單題耗時 `< 0.2ms`），並在 [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts) 與 [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts) 串接（同步將試聽起點切換為 `pickSmartStartOffset`）。

- [ ] **Step 4: Run Vitest to verify GREEN**

Run: `npx.cmd vitest run`
Expected: PASS.

---

### Task 5: 香農資訊量 $\log_2 M$ × IRT 難度 × 聽覺反應衰減計分與多語段位稱號 (`shared/scoring.ts`)

**Files:**
- Modify: [shared/scoring.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/scoring.ts)
- Modify: [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts)
- Modify: [src/components/SingleSummaryView.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/SingleSummaryView.tsx)
- Modify: [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts)
- Modify: [tests/shared/scoring.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/scoring.test.ts)

**Interfaces:**
- Modify `SingleScoreParams`: add optional `songDifficultyIndex?: number` ($\theta_s \in [0, 1]$).
- Modify `getRankTitle(correct: number, total: number, languages?: SongLanguage[]): { title: string; subtitle: string }`.

- [ ] **Step 1: Write failing unit tests in `tests/shared/scoring.test.ts`**

新增與更新測試斷言：
1. 香農資訊量倍率：`optionCount: 9` 基礎分高於 `6`，`6` 高於 `4`，`typing` 最高；且傳入 `songDifficultyIndex: 0.9`（地獄深水曲）得分顯著高於 `songDifficultyIndex: 0.0`（簡單神曲）。
2. 指數反應速度曲線無 `5000ms` 硬斷崖：`elapsedMs: 4900` 與 `elapsedMs: 5200` 皆有平滑遞減的正速度分，且 `1000ms` vs `2500ms` 的差距大於 `5000ms` vs `6500ms`。
3. 多語系段位稱號：`getRankTitle(10, 10, ['yue'])` 回傳粵語／港樂專屬稱號（不含「日音／Oricon」）；`getRankTitle(10, 10, ['ja', 'yue', 'zh', 'en'])` 回傳多語系歌神稱號；未傳 `languages` 時預設相容日音稱號。

- [ ] **Step 2: Run Vitest to confirm RED**

Run: `npx.cmd vitest run tests/shared/scoring.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement upgraded scoring formulas & multilingual rank titles**

更新 [shared/scoring.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/scoring.ts)、在 [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts) `submitSingleAnswer` 傳入 `songDifficultyIndex: computeSongIntrinsicDifficulty(round.song)`、在 [src/components/SingleSummaryView.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/SingleSummaryView.tsx) 傳入 `session.settings.languages` 至 `getRankTitle`，並檢查 `tests/worker/roomLogic.test.ts` 的分數斷言相容性。

- [ ] **Step 4: Run Vitest to verify GREEN**

Run: `npx.cmd vitest run`
Expected: PASS.

---

### Task 6: 貝氏人氣先驗 + Sørensen-Dice 容錯搜尋與全站整合基準驗證 (`shared/search.ts`)

**Files:**
- Modify: [shared/search.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/search.ts)
- Modify: [tests/shared/search.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/search.test.ts)

**Interfaces:**
- `buildSearchIndex(songs: Song[]): SearchIndexEntry[]` (signature unchanged; precomputes popularity prior & bigrams internally)
- `searchSongs(index: SearchIndexEntry[], query: string, limit?: number): Song[]` (signature unchanged)

- [ ] **Step 1: Write failing unit tests in `tests/shared/search.test.ts`**

新增測試斷言：
1. **人氣先驗置頂**：當索引中有 15 首以 `"Love"` 開頭的歌曲，其中 `Love Yourself` 具有 `artistRank: 5, songRank: 1` 而其餘為 `artistRank: 200, songRank: 40`（且排在陣列前面），搜尋 `"love"` 時 `Love Yourself` 必須排在第 1 名！
2. **Sørensen-Dice 單字拼寫容錯**：搜尋打錯字母的 `"yorunikaker"` 或 `"pretendr"` 或 `"shakeitof"` 時，仍能正確命中《夜に駆ける》、《Pretender》、《Shake It Off》。
3. **短中文查詢零噪音**：搜尋 2 字中文如 `"晴天"` 時不觸發模糊誤配，精確回傳《晴天》。

- [ ] **Step 2: Run Vitest to confirm RED**

Run: `npx.cmd vitest run tests/shared/search.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement popularity prior, length-ratio prefix scoring, and Sørensen-Dice fallback in `shared/search.ts`**

實作本計畫第 6 節之評分公式與 Bigram Dice 容錯回退（僅在 `q.length >= 4` 且精確／子字串匹配數 `< limit` 時掃描計算 Dice $\ge 0.62$）。

- [ ] **Step 4: Run full test suite, performance benchmark, and production build**

1. Run: `npm.cmd test`
   Expected: 全部測試檔（14 files, 80+ tests）100% PASS。
2. Run 30,898-song latency & statistical distribution benchmark:
   `npx.cmd tsx -e "import fs from 'node:fs'; import { buildBaseScopePool, filterAndWeightPool } from './shared/difficulty'; import { createCooldownState, pickSongsWithCooldown } from './shared/cooldown'; import { createSeededRng } from './shared/prng'; const all=['ja','yue','zh','en'].flatMap(l=>JSON.parse(fs.readFileSync('public/data/songs-'+l+'.json','utf8'))); const t0=performance.now(); const settings={languages:['ja','yue','zh','en'] as any,scopeType:'categories' as const,categories:['jpop','canto_ktv','mando_ktv','en_pop'] as any,artists:[],yearMin:1970,yearMax:2026,answerMode:'choice' as const,optionCount:4 as const,breadth:45,depth:38}; const base=buildBaseScopePool(all,settings); const flt=filterAndWeightPool(base,settings,all); const picked=pickSongsWithCooldown({eligible:flt.eligible,targetCount:20,scopeType:'categories',activeLangs:['ja','yue','zh','en'],categories:settings.categories,cooldownState:createCooldownState(),rng:createSeededRng('bench'),weightsById:flt.weightsById}); const dt=performance.now()-t0; console.log({totalCatalog:all.length,eligible:flt.eligible.length,picked:picked.length,uniqueArtists:new Set(picked.map(s=>s.artistJa)).size,elapsedMs:Number(dt.toFixed(2))});"`
   Expected: `picked: 20`, `uniqueArtists >= 17`, `elapsedMs < 15`.
3. Run: `npm.cmd run build`
   Expected: `tsc --noEmit` 與 `vite build` 皆以 exit code 0 完成。
