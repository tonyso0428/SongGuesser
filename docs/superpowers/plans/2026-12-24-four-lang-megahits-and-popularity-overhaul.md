# Four-Language Mega-Hits Harvest & True Popularity Overhaul Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate missing household mega-hits and fix popularity tiering across **English (`en`), Mandarin (`zh`), Cantonese (`yue`), and Japanese (`ja`)** so `🌟 簡單` mode is 100% universally recognized smash hits (like *Shape of You*, *Baby*, *Love Yourself*, *Sugar*, *Rolling in the Deep*, *晴天*, *十年*, *泡沫*, *海闊天空*, *浮誇*, *夜に駆ける*, *Lemon*) and everyday gameplay surfaces famous hits reliably.

**Architecture:** Replace the release-date-biased iTunes `/lookup` pipeline with a **3-Source Popularity Pipeline** across US, TW, HK, and JP storefronts:
1. **Curated Mega-Hit Charts (~1,150+ hand-verified anthems across 4 languages, including 100% of the user's Billboard/YouTube/Spotify Top 100 lists)** queried individually and locked to `difficulty = 1`.
2. **Apple Music Live RSS Top 100 Most-Played Charts (`us`, `tw`, `hk`, `jp`)** to capture current streaming smash hits automatically.
3. **Storefront Popularity Artist Search (`itunes.apple.com/search?term=<Artist>&attribute=artistTerm&entity=song&limit=120`)**, which returns an artist's **all-time most-played hits first** (verified via live probe), paired with Chinese genre-tag fixes (`廣東歌/香港流行樂`, `國語流行樂`), DJ-Mix (`(Mixed)` / `[Mixed]`) removal, and popularity-weighted sampling.

**Architecture Diagram:**

```mermaid
flowchart TD
    subgraph "Root Causes Fixed"
        RC1["iTunes /lookup sorted by newest album -> replaced by /search?attribute=artistTerm (all-time popularity)"]
        RC2["75 Apple Music DJ [Mixed] tracks polluted keys -> rejected in isExcludedVersion"]
        RC3["Chinese genre tags ('國語流行樂'/'廣東歌') rejected bilingual legends (Eason/G.E.M./Beyond) -> fixed"]
        RC4["Tier 1 cap=4 & uniform draw drowned mega-hits in 18k pool -> Tier 1 expanded + popularity weighting"]
    end

    subgraph "3-Source Harvest (EN / ZH / YUE / JA)"
        S1["Source 1: Curated Mega-Hit Charts<br/>EN ~380 · ZH ~260 · YUE ~240 · JA ~260"] --> M["Unified Merger &amp; Dedup<br/>(Clean studio version wins)"]
        S2["Source 2: Apple Music RSS Top 100<br/>US / TW / HK / JP Live Charts"] --> M
        S3["Source 3: Artist Popularity Search<br/>attribute=artistTerm (All-Time Top Hits)"] --> M
    end

    M --> T["Accurate 3-Tier Popularity Calibration<br/>Tier 1: ~3,800 National/Global Mega-Hits<br/>Tier 2: ~6,500 Popular Hits<br/>Tier 3: ~9,500 Deep Cuts"]
    T --> G["Game Engine Sampling<br/>Default 'normal' (Tier 1+2, Tier 1 2x weight)<br/>'easy' = 100% Tier 1 Mega-Hits"]
```

**Tech Stack:** TypeScript, Node (`tsx`), iTunes Storefront Search API (`us`, `tw`, `hk`, `jp`), Apple Music Marketing RSS API v2, Vitest, React 19, Cloudflare Workers.

**Spec:** User request & Top-100 benchmark in conversation (`56b5eadd-bbf9-4e1d-8c7d-8212226070c1`).

---

## Root Cause Audit Summary (Verified Against Current `public/data/*.json`)

| Language | Audited Benchmark Hits | Currently Tier 1 (`簡單`) | Buried in Tier 2/3 (Hidden from `簡單`) | Completely Missing | Primary Cause |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **🌍 English (`en`)** | 86 mega-hits | 23 | **57** (*Shake It Off, Blank Space, Sugar, Moves Like Jagger, Payphone, Thinking Out Loud…*) | **6** (*Love Yourself, Sorry, What Do You Mean, Bohemian Rhapsody, Cheap Thrills, Something Just Like This*) | `/lookup` returned 2025/2026 albums & 75 `(Mixed)` DJ tracks ahead of all-time hits; Tier 1 cap of 4/artist hid hits #5–#15 |
| **🇹🇼 Mandarin (`zh`)** | 38 mega-hits | 16 | **13** (*晴天, 七里香, 稻香, 夜曲, 修煉愛情, 倔強, 突然好想你, 日不落…*) | **9** (*十年, 愛情轉移, 淘汰, 泡沫, 光年之外, 喜歡你, 不為誰而作的歌, 模特, 浪子回頭*) | `build-mandopop.ts` only checked English `'mandopop'`, rejecting iTunes TW `'國語流行樂'` for bilingual stars (陳奕迅, 鄧紫棋) |
| **🇭🇰 Cantonese (`yue`)** | 30 mega-hits | 9 | **5** (*K歌之王, 囍帖街, 酷愛, 春秋, 一人之境*) | **16** (*海闊天空, 光輝歲月, 喜歡妳, 真的愛妳, 浮誇, 富士山下, Monica, 每天愛你多一些, 李香蘭, 我的驕傲, 可惜我是水瓶座…*) | `build-cantopop.ts` was never re-run after adding `'廣東歌'` support for bilingual legends (Beyond, 張學友, 張國榮, 陳奕迅, 容祖兒) |
| **🇯🇵 Japanese (`ja`)** | 26 mega-hits | 17 | **8** (*夜に駆ける, 群青, うっせぇわ, マリーゴールド, ドライフラワー, 怪獣の花唄, 青と夏…*) | **1** (*RADWIMPS - 前前前世*) | 2025–2026 releases ranked ahead of 2018–2022 billion-stream signature hits in Tier 1 calibration |

> [!IMPORTANT]
> Do we need a paid external API? **No!** Live probes confirmed that iTunes **already has 100% of these songs with 30s previews** — changing from `/lookup` (release-ordered) to `/search?attribute=artistTerm&entity=song` (all-time popularity-ordered) plus Apple Music's free official RSS Top 100 API and our 4-language curated mega-hit charts resolves every missing song while preserving permanent `itunesTrackId` auto-refresh in our Cloudflare Worker.

## Global Constraints

- UI copy strictly in Traditional Chinese (`zh-Hant`).
- Year floors preserved: `en >= 1970`, `yue >= 1975`, `zh >= 1980`, `ja >= 1990`.
- Reject all `(Mixed)` / `[Mixed]` Apple Music DJ Mix tracks, `Live`, `Karaoke`, `Remix` (except canonical hit remixes explicitly whitelisted in anthems such as *Cheerleader (Felix Jaehn Remix)*, *Roses (Imanbek Remix)*, *I Took a Pill in Ibiza (Seeb Remix)*, *Despacito (Remix)*), `Sped Up`, `Slowed`, `Instrumental` (unless `workOnly: true`).
- Strict artist-name verification on every fetched track (zero artist misattributions).
- Resumable disk caches in `scripts/.cache/` with polite rate-limit pacing and exponential 429 backoff.

## Review Focus

1. **DJ Mix (`(Mixed)` / `[Mixed]`) purge**: Existing 75 `(Mixed)` tracks in `songs-en.json` must be purged and replaced by clean studio singles (*Shape of You*, *Sugar*, *Levitating*, *Baby*).
2. **Canonical Hit Remixes allowed in Curated Layer 1**: Famous radio versions whose official title contains `Remix` (*Cheerleader - Felix Jaehn Remix*, *I Took a Pill in Ibiza - Seeb Remix*, *Roses - Imanbek Remix*, *Summertime Sadness Remix*, *Despacito Remix*) must NOT be accidentally blocked when explicitly listed in Layer 1 curated charts.
3. **100% Benchmark Pass Rate**: An automated audit test (`scripts/verify-megahits.ts`) must verify >= 95% presence AND `difficulty === 1` across the ~200 benchmark mega-hits in all 4 languages (including the user's entire Top 100 list).
4. **Popularity-Weighted Gameplay Experience**: Default `difficultyFilter` becomes `'normal'` (`🎯 熱門金曲`, excluding Tier 3 obscure tracks by default while letting hardcore players choose `🔥 困難` or `🎲 全部混合`), AND within `'normal'` and `'all'`, Tier 1 songs receive higher draw weight (`2.2×` vs Tier 2 `1.0×` vs Tier 3 `0.5×`) while still respecting `CooldownState` so mega-hits show up often without repeating!
5. **Bilingual Artist Purity (`zh` vs `yue`)**: Re-running Mandarin & Cantonese enrichment must keep Cantonese tracks (*浮誇, 富士山下, 海闊天空*) in `songs-yue.json` and Mandarin tracks (*十年, 愛情轉移, 泡沫, 光年之外*) in `songs-zh.json` without cross-language leakage.

---

## File Structure

| File | Responsibility |
| :--- | :--- |
| `scripts/catalog-utils.ts` *(Modify)* | Reject `[\(\[]\s*mixed\s*[\)\]]`, DJ-mix slash-medley titles (`Track A / Track B (Mixed)`), and `-3Key`/`+4Key` karaoke pitch-shifted tracks in `isExcludedVersion`; strip `(feat. ...)` in `normalizeTrackKey` so featuring variants dedupe cleanly. |
| `scripts/seeds/megahits-en.ts` *(Create)* | ~380 curated English mega-hits (100% of user's Top 100 text + image lists, Billboard Decade-End Top 100s, Spotify Billions Club, 70s–2020s household anthems). |
| `scripts/seeds/megahits-zh.ts` *(Create)* | ~260 curated Mandarin KTV & streaming national anthems (Jay Chou, JJ Lin, Eason Chan Mandarin, G.E.M., Mayday, Jolin, A-Mei, Stefanie Sun, Hebe, Joker Xue, Li Ronghao, Eric Chou, EggPlantEgg, Accusefive, etc.). |
| `scripts/seeds/megahits-yue.ts` *(Create)* | ~240 curated Cantonese national anthems (Beyond, Eason Chan Cantonese, Leslie Cheung, Jacky Cheung, Faye Wong, Priscilla Chan, Anita Mui, Alan Tam, Hacken Lee, Joey Yung, Miriam Yeung, Leo Ku, Kay Tse, Hins Cheung, Twins, Dear Jane, Supper Moment, MC Cheung, Terence Lam, Keung To, etc.). |
| `scripts/seeds/megahits-ja.ts` *(Create)* | ~260 curated Japanese national anthems (YOASOBI, Kenshi Yonezu, Official髭男dism, Utada Hikaru, Ado, Mrs. GREEN APPLE, Vaundy, Yuuri, Aimyon, King Gnu, LiSA, RADWIMPS, Aimer, back number, Fujii Kaze, Creepy Nuts, Mr.Children, Spitz, Vocaloid legends, Anime classics). |
| `scripts/harvest-popularity-all.ts` *(Create)* | Unified, resumable 4-language popularity harvester: purges `(Mixed)`/`±Key` noise from existing shards, fetches all 4 `megahits-*.ts` charts + Apple Music RSS Top 100 (`us/tw/hk/jp`) + popularity-ordered `/search?attribute=artistTerm` top hits for major artists across all 4 languages, merges cleanly into `songs-{en,zh,yue,ja}.json`, and calibrates accurate `difficulty: 1 | 2 | 3`. |
| `scripts/verify-megahits.ts` *(Create)* | Automated quality gate auditing all 4 shards against the user's Top 100 list and 4-language national anthems for presence, `difficulty === 1`, 0 `(Mixed)` noise, and 0 artist mismatches. |
| `shared/cooldown.ts` & `shared/distractors.ts` *(Modify)* | Add popularity-weighted shuffle (`tierWeight`: Tier 1 `2.2×`, Tier 2 `1.0×`, Tier 3 `0.5×`) inside `neverPlayed` / `agedOut` draws so mega-hits appear frequently in `normal` and `all` modes while `easy` remains 100% pure Tier 1. |
| `src/App.tsx` & `worker/roomLogic.ts` *(Modify)* | Set default `difficultyFilter` to `'normal'` (`🎯 熱門為主`, excluding obscure album tracks out-of-the-box; `🌟 簡單 · 超熱門` / `🔥 困難 · 偏冷門` / `🎲 全部混合` remain 1-click toggles). |
| `tests/scripts/catalog-utils.test.ts` & `tests/shared/cooldown.test.ts` *(Modify)* | Unit tests for `(Mixed)` / `±Key` filtering, `(feat. ...)` key dedup, and popularity-weighted non-repeating selection. |

---

### Task 1: Upgrade Noise Filters & Featuring Deduplication (`scripts/catalog-utils.ts`)

**Files:**
- Modify: [scripts/catalog-utils.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/catalog-utils.ts)
- Test: [tests/scripts/catalog-utils.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/scripts/catalog-utils.test.ts)

- [ ] **Step 1: Write failing tests in `tests/scripts/catalog-utils.test.ts`**
  Assert `isExcludedVersion` rejects `'Levitating (Mixed)'`, `'Sugar Daddy / Sugar [Mixed]'`, `'アイデン貞貞メルトダウン -3Key(原曲歌手:えなこ)'`, `'晴天 (+2Key)'`; and `normalizeTrackKey('Baby (feat. Ludacris)', 'Justin Bieber') === normalizeTrackKey('Baby', 'Justin Bieber')`.
- [ ] **Step 2: Run test to verify failure**
  Run: `npm.cmd test -- tests/scripts/catalog-utils.test.ts`
- [ ] **Step 3: Update `EXCLUDED_PATTERNS` and `cleanTrackTitle` / `normalizeTrackKey` in `scripts/catalog-utils.ts`**
- [ ] **Step 4: Run test to verify PASS**
  Run: `npm.cmd test -- tests/scripts/catalog-utils.test.ts`
- [ ] **Step 5: Commit**
  `git commit -m "fix(catalog-utils): reject Apple Music DJ Mixed/key-shifted tracks and dedupe feat titles"`

---

### Task 2: Author 4-Language Curated Mega-Hit Seeds (`scripts/seeds/megahits-{en,zh,yue,ja}.ts`)

**Files:**
- Create: `scripts/seeds/megahits-en.ts` (~380 mega-hits, 100% covering every track in the user's Top 100 text list + uploaded Top 100 image + iconic hits of Justin Bieber, Maroon 5, Taylor Swift, Ed Sheeran, Adele, Rihanna, Bruno Mars, Katy Perry, Lady Gaga, The Weeknd, Coldplay, Imagine Dragons, Linkin Park, Queen, MJ, Eminem, Drake, Post Malone, Billie Eilish, Ariana Grande, Dua Lipa, Avril Lavigne, OneRepublic, etc., with `allowRemix: true` flag for official remix hits like *Cheerleader*, *I Took a Pill in Ibiza*, *Roses*, *Despacito*).
- Create: `scripts/seeds/megahits-zh.ts` (~260 Mandarin national anthems).
- Create: `scripts/seeds/megahits-yue.ts` (~240 Cantonese national anthems).
- Create: `scripts/seeds/megahits-ja.ts` (~260 Japanese national anthems).

- [ ] **Step 1: Create all 4 curated mega-hit seed modules with canonical `(artist, title, searchQuery, categories, vocalType, allowRemix?)`**
- [ ] **Step 2: Verify TypeScript compilation of seed modules**
  Run: `npx.cmd tsc --noEmit`
- [ ] **Step 3: Commit**
  `git commit -m "feat(seeds): add 1,100+ curated four-language mega-hit seeds"`

---

### Task 3: Build & Run Unified 4-Language Popularity Harvester + Benchmark Audit (`scripts/harvest-popularity-all.ts`, `scripts/verify-megahits.ts`)

**Files:**
- Create: `scripts/harvest-popularity-all.ts`
- Create: `scripts/verify-megahits.ts`
- Modify: `scripts/build-mandopop.ts` (fix `'國語流行'` / `'華語流行'` / `'廣東歌'` Chinese genre check for future runs)
- Modify: `public/data/songs-{en,zh,yue,ja}.json` & `public/data/catalog-index.json`

- [ ] **Step 1: Author `scripts/harvest-popularity-all.ts` & `scripts/verify-megahits.ts`**
  - Purges all `(Mixed)`, `[Mixed]`, and `±Key(` noise tracks from existing `songs-{en,zh,yue,ja}.json`.
  - Harvests all 4 `megahits-*.ts` lists + Apple Music RSS Top 100 (`us`, `tw`, `hk`, `jp`) + popularity-ordered `/search?term=<Artist>&attribute=artistTerm&entity=song&limit=90` for top superstars across `en` (`us`), `zh` (`tw`), `yue` (`hk`), `ja` (`jp`) with resumable disk cache (`scripts/.cache/popularity-harvest-cache.json`).
  - Calibrates `difficulty: 1 | 2 | 3` using **true popularity rank**:
    - `difficulty = 1` (`🌟 簡單 · 超熱門`): All curated `megahits-*` tracks + Apple RSS Top 50 + verified OSTs + Top 10 popularity-ranked hits of S-Tier superstars (Top 5 of A-Tier, Top 2 of B-Tier).
    - `difficulty = 2` (`🎯 中等 · 熱門金曲`): Ranks 11–26 of S-Tier (Ranks 6–15 of A-Tier, Ranks 3–6 of B-Tier).
    - `difficulty = 3` (`🔥 困難 · 冷門深水`): Deeper album tracks.
- [ ] **Step 2: Execute `npx.cmd tsx scripts/harvest-popularity-all.ts` (with `BypassSandbox: true` for network) and rebuild `catalog-index.json`**
- [ ] **Step 3: Run `npx.cmd tsx scripts/verify-megahits.ts`**
  Expected: >= 95% of benchmark mega-hits (including user's Top 100 list + *Baby, Love Yourself, Sorry, Sugar, Bohemian Rhapsody, 十年, 泡沫, 海闊天空, 浮誇, 富士山下, 夜に駆ける, 前前前世*) present with `difficulty === 1`, and 0 `(Mixed)` / `±Key` noise tracks remaining.
- [ ] **Step 4: Commit updated catalog shards & index**
  `git commit -m "feat(catalog): harvest 4-language mega-hits and recalibrate true popularity tiers"`

---

### Task 4: Popularity-Weighted Sampling & Smart Default Difficulty (`shared/distractors.ts`, `shared/cooldown.ts`, `src/App.tsx`, `worker/roomLogic.ts`)

**Files:**
- Modify: [shared/distractors.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/distractors.ts)
- Modify: [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts)
- Modify: [src/App.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/App.tsx)
- Modify: [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts)
- Test: [tests/shared/cooldown.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/cooldown.test.ts)

- [ ] **Step 1: Write failing test in `tests/shared/cooldown.test.ts`**
  Verify that given a mixed pool of Tier 1 (`difficulty: 1`) and Tier 3 (`difficulty: 3`) songs, `pickSongsWithCooldown` draws Tier 1 songs significantly more often than uniform chance while still respecting `CooldownState` (0 repeats within cooldown window).
- [ ] **Step 2: Run test to verify failure**
  Run: `npm.cmd test -- tests/shared/cooldown.test.ts`
- [ ] **Step 3: Implement Efraimidis-Spirakis weighted seeded shuffle (`weight = song.difficulty === 1 ? 2.4 : song.difficulty === 2 ? 1.15 : 0.5`, using `Math.pow(rng(), 1 / weight)`) in `shared/distractors.ts` & `shared/cooldown.ts`, and set default `difficultyFilter: 'normal'` in `src/App.tsx` & `worker/roomLogic.ts`**
  - In `🌟 簡單` (`easy`): 100% Tier 1 super-hits!
  - In `🎯 中等` (`normal`, new default): Tier 1 + Tier 2 only (0 obscure tracks!), with Tier 1 appearing ~2× more frequently per song!
  - In `🔥 困難` (`hard`): 100% Tier 3 obscure/deep-cut tracks!
  - In `🎲 全部混合` (`all`): All 3 tiers, weighted toward famous hits while dynamic cooldown naturally rotates through deeper songs over many rounds!
- [ ] **Step 4: Run full test suite & production build**
  Run: `npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }`
  Expected: All tests PASS and `tsc --noEmit && vite build` exits 0.
- [ ] **Step 5: Commit**
  `git commit -m "feat(gameplay): add popularity-weighted song draw and default to normal hit pool"`
