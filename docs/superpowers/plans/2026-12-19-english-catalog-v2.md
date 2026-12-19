# English Catalog Expansion (v2 — `🇺🇸/🌍 英文` Shard) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a curated, high-recognition English song shard (`public/data/songs-en.json`, target **3,200–4,000** iconic tracks across **150+ artists** and **~250 essential global anthems**, 1970–2026) and wire `'en'` seamlessly into the multi-language game engine, UI, typing search, and movie/TV OST mode.

**Architecture:** Extend `SongLanguage` to `'ja' | 'yue' | 'zh' | 'en'` with 6 dedicated English categories (`en_classic`, `en_pop`, `en_rock`, `en_rnb_hiphop`, `en_edm`, `en_ost`). Build `songs-en.json` using a **Dual-Layer Curated Pipeline** (Layer 1: curated essential global anthems & one-hit wonders; Layer 2: tiered superstar roster sorted by iTunes US popularity with strict remaster/live/remix deduplication and artist-name verification so misattributions cannot occur).

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Dual-Layer English Curation Pipeline"
        S1["scripts/seeds/english-anthems.ts<br/>~250 Must-Have Global Anthems &amp; One-Hit Wonders"] --> B["scripts/build-english.ts<br/>Polite iTunes US Fetch + Disk Cache + Strict Guards"]
        S2["scripts/seeds/english-artists.ts<br/>~155 Tiered Artists (S/A/B caps, 1970-2026)"] --> B
        B --> D["Strict Filter &amp; Dedup<br/>Strip Remaster/TV/Live/Remix + Artist Verify"]
        D --> JSON["public/data/songs-en.json<br/>3,200-4,000 High-Recognition Tracks"]
    end

    subgraph "Index & App Integration"
        JSON --> IDX["scripts/build-catalog-index.ts<br/>public/data/catalog-index.json"]
        IDX --> UI["HomeSetup / MultiplayerLobby / useCatalog<br/>🌍 英文 Shard Lazy-Load + 6 Categories"]
        JSON --> ENG["shared/distractors.ts &amp; shared/cooldown.ts<br/>Balanced Multi-Lang + Dynamic Cooldown"]
    end
```

**Tech Stack:** TypeScript, Node (`tsx`), iTunes US Search/Lookup API (30s public previews + resumable disk cache), Vitest, React 19, Vite, Cloudflare Workers + Durable Objects.

**Spec:** User request in conversation (`56b5eadd-bbf9-4e1d-8c7d-8212226070c1`):
- Add English songs as a new version update.
- Because the English catalog is massive, **curate the most famous, widely recognized songs** rather than dumping obscure album deep cuts, while still collecting a large, rich database (~3,200–4,000 songs).

## Global Constraints

- UI copy strictly in Traditional Chinese (`zh-Hant`).
- Never host copyrighted full audio; strictly use iTunes public 30s preview URLs.
- Polite iTunes API pacing (`1650ms` delay + exponential backoff + resumable disk cache in `scripts/.cache/english-itunes-cache.json`).
- Strict artist-name verification on every iTunes lookup (prevents artist ID collision like the earlier `Mr.` / `陳奕迅` incident).
- Strict `(artist + exact normalized title)` rules for all `workTitleZh` movie/TV OST mappings (no loose `.includes()`).
- On Windows PowerShell 5.1, run commands via `npm.cmd` and `npx.cmd`.

## Review Focus

1. **No remaster / deluxe / Taylor's Version duplicates**: Songs like *"Bohemian Rhapsody"* and *"Bohemian Rhapsody - Remastered 2011"* must normalize to the same canonical key and never appear twice.
2. **No artist misattribution**: Every fetched artist lookup must verify that the returned iTunes `artistName` matches the seed's expected artist patterns; mismatched tracks are rejected.
3. **Zero obscure filler / noise**: Reject `Live`, `Remix`, `Acoustic`, `Karaoke`, `Sped Up`, `Slowed`, `Instrumental`, `Demo`, `Commentary`, `Acapella`, `8-Bit`, `Lullaby`, `Cover`.
4. **Same-language distractor & multi-language balance**: Selecting `🌍 英文` + `🇯🇵 日語` must balance question quotas evenly and keep English round choices strictly English (same `vocalType` preferred).
5. **Traditional Chinese alias search in typing mode**: Typing either `"Taylor Swift"` or `"泰勒絲"`, `"Bruno Mars"` or `"火星人"`, `"Coldplay"` or `"酷玩"` must surface the artist's songs in autocomplete.

---

## Curation Strategy (How We Keep 3,200–4,000 Songs High-Recognition)

### 1. Six English Categories (`CATEGORIES_BY_LANGUAGE.en`)

| Category Key | Traditional Chinese Label | Scope & Representative Artists |
| :--- | :--- | :--- |
| `en_classic` | 70–90s 西洋經典 | Queen, Michael Jackson, ABBA, Eagles, Elton John, Whitney Houston, Madonna, Mariah Carey, Celine Dion, George Michael, Backstreet Boys, Westlife, Britney Spears, Spice Girls, Bon Jovi, Bee Gees, Stevie Wonder, Billy Joel, Phil Collins, Roxette |
| `en_pop` | 千禧＆當代流行 | Taylor Swift, Bruno Mars, Ed Sheeran, Adele, Justin Bieber, Rihanna, Lady Gaga, Katy Perry, The Weeknd, Ariana Grande, Billie Eilish, Dua Lipa, Olivia Rodrigo, Sabrina Carpenter, Charlie Puth, Shawn Mendes, Miley Cyrus, Sia, Harry Styles, Sam Smith, Troye Sivan, Lauv, Keshi, Benson Boone, Chappell Roan |
| `en_rock` | 搖滾 / 樂團 / 另類 | Coldplay, Linkin Park, Imagine Dragons, OneRepublic, Maroon 5, Green Day, Oasis, Nirvana, Guns N' Roses, AC/DC, Red Hot Chili Peppers, Radiohead, Muse, Arctic Monkeys, The Killers, Fall Out Boy, Panic! At The Disco, Twenty One Pilots, My Chemical Romance, Avril Lavigne, Paramore, The 1975, Cigarettes After Sex |
| `en_rnb_hiphop` | R&B / 嘻哈 / 饒舌 | Eminem, Drake, Kendrick Lamar, Kanye West, Post Malone, SZA, Frank Ocean, Beyoncé, Usher, Alicia Keys, Ne-Yo, Chris Brown, Travis Scott, Doja Cat, Nicki Minaj, Cardi B, Jay-Z, 50 Cent, Dr. Dre, Snoop Dogg, Black Eyed Peas, Flo Rida, Pitbull, Khalid, Daniel Caesar |
| `en_edm` | 電音 / 舞曲 / 夜店金曲 | Avicii, Calvin Harris, David Guetta, Alan Walker, Marshmello, The Chainsmokers, Kygo, Zedd, Martin Garrix, Daft Punk, Skrillex, Clean Bandit, Major Lazer, Swedish House Mafia, Tiësto, Alesso, Disclosure, Martin Solveig, LMFAO |
| `en_ost` | 好萊塢電影・影集・迪士尼 OST | Verified movie/TV/Disney/game themes: *Titanic*, *Frozen*, *La La Land*, *The Greatest Showman*, *Fast & Furious*, *A Star Is Born*, *Spider-Man: Into the Spider-Verse*, *Barbie*, *Top Gun*, *James Bond (Skyfall / No Time to Die)*, *Twilight*, *50 Shades*, *Arcane*, *The Lion King*, *Aladdin*, *Beauty and the Beast*, *Moana*, *Encanto*, *Mamma Mia!* |

### 2. Tiered Per-Artist Track Caps (Anti-Deep-Cut Control)

- **S-Tier Global Icons (~35 artists, cap 28–35 tracks each ≈ 1,050 songs)**: Michael Jackson, Queen, Taylor Swift, Bruno Mars, Rihanna, Lady Gaga, Justin Bieber, Ed Sheeran, Adele, The Weeknd, Coldplay, Maroon 5, Linkin Park, Eminem, Drake, Beyoncé, Katy Perry, Ariana Grande, Billie Eilish, Mariah Carey, Whitney Houston, Madonna, Post Malone, Imagine Dragons, OneRepublic, Dua Lipa, Avril Lavigne, Britney Spears, Backstreet Boys, Westlife, Linkin Park, Calvin Harris, Avicii, David Guetta, The Chainsmokers.
- **A-Tier Major Stars & Bands (~65 artists, cap 18–24 tracks each ≈ 1,350 songs)**: Elton John, ABBA, Eagles, Celine Dion, Oasis, Nirvana, Bon Jovi, Guns N' Roses, Green Day, Red Hot Chili Peppers, Arctic Monkeys, Muse, Radiohead, Fall Out Boy, Paramore, Twenty One Pilots, Shawn Mendes, Charlie Puth, Miley Cyrus, Sia, Harry Styles, Olivia Rodrigo, Sabrina Carpenter, Sam Smith, SZA, Kendrick Lamar, Kanye West, Usher, Alicia Keys, Ne-Yo, Chris Brown, Travis Scott, Doja Cat, Alan Walker, Marshmello, Zedd, Kygo, Daft Punk, Clean Bandit, etc.
- **B-Tier Signature Hitmakers (~55 artists, cap 10–15 tracks each ≈ 700 songs)**: The Killers, Keane, Snow Patrol, Hoobastank, Simple Plan, Sum 41, Blink-182, Foo Fighters, Weezer, The Neighbourhood, Cigarettes After Sex, LANY, Lauv, Keshi, Troye Sivan, Conan Gray, Tate McRae, Gracie Abrams, Benson Boone, Teddy Swims, Hozier, Lewis Capaldi, James Arthur, Passenger, Lukas Graham, Vance Joy, Gotye, Foster the People, Bastille, Fun., Macklemore, Wiz Khalifa, Akon, Flo Rida, Pitbull, Kesha, Carly Rae Jepsen, Owl City, Jason Mraz, John Mayer, Norah Jones, etc.
- **Layer 1 Essential Global Anthems & One-Hit Wonders (~250 curated tracks)**: Explicitly queried by `(artist + title)` so timeless mega-hits from artists outside the 155 roster (e.g., *a-ha - Take On Me*, *Rick Astley - Never Gonna Give You Up*, *Toto - Africa*, *Cyndi Lauper - Girls Just Want to Have Fun*, *a-ha*, *4 Non Blondes - What's Up?*, *Natalie Imbruglia - Torn*, *Vanessa Carlton - A Thousand Miles*, *Daniel Powter - Bad Day*, *Gnarls Barkley - Crazy*, *MAGIC! - Rude*, *Omi - Cheerleader*, *Mark Ronson - Uptown Funk*, *Pharrell Williams - Happy*, *Luis Fonsi - Despacito (Remix)*, *ROSÉ & Bruno Mars - APT.*) are **100% guaranteed** to be in the database with `difficulty: 1`!

---

## File Structure

| File | Responsibility |
| :--- | :--- |
| `shared/types.ts` *(Modify)* | Extend `SongLanguage` with `'en'`, add `LANGUAGE_LABELS.en = '🌍 英文'`, `LANGUAGE_YEAR_FLOOR.en = 1970`, 6 `en_*` categories in `SongCategory`, `CATEGORY_LABELS`, and `CATEGORIES_BY_LANGUAGE.en`. |
| `src/App.tsx` *(Modify)* | Add `CATEGORIES_BY_LANGUAGE.en` to `DEFAULT_SETTINGS` (and update default `yearMin: 1970` when `'en'` is selected, or keep default languages `['ja', 'yue', 'zh', 'en']`). |
| `scripts/catalog-utils.ts` *(Modify)* | Enhance `cleanTrackTitle` / `normalizeTrackKey` / `isExcludedVersion` to cleanly strip English remaster/deluxe/edition suffixes (`- Remastered 2011`, `(2009 Remaster)`, `(Taylor's Version)`, `(Radio Edit)`, `(Single Version)`) and reject English noise (`Sped Up`, `Slowed`, `Lullaby`, `8-Bit`, `Commentary`, `Acapella`). |
| `scripts/seeds/english-artists.ts` *(Create)* | Curated roster of ~155 tiered English artists (1970–2026) with `artistJa` (canonical English display), `artistZh` (Traditional Chinese common name for search/display, e.g., `泰勒絲`), `artistRomaji`, `searchTerms`, `expectedArtistPatterns`, `vocalType`, `primaryCategories`, `maxTracks`. |
| `scripts/seeds/english-anthems.ts` *(Create)* | Curated list of ~250 iconic global anthems, one-hit wonders, and Hollywood/Disney OST tracks with strict `(artist, title, workTitleZh?, workType?)` metadata. |
| `scripts/build-english.ts` *(Create)* | Resumable, rate-limit-safe iTunes US builder with strict artist-name verification, remaster deduplication, non-English rejection, OST work tagging, and summary stats → outputs `public/data/songs-en.json`. |
| `scripts/build-catalog-index.ts` *(Modify)* | Include `songs-en.json` shard in `public/data/catalog-index.json`. |
| `tests/scripts/catalog-utils.test.ts` *(Modify)* | Unit tests for English remaster/Taylor's Version normalization & noise filtering. |
| `tests/client/singlePlayer.test.ts` *(Modify)* | Unit test verifying `'en'` language filtering, multi-language balance (`ja` + `en`), same-language distractors, and Traditional Chinese alias search (`泰勒絲` → Taylor Swift). |

---

### Task 1: Schema & Multi-Language Types for `'en'` (`shared/types.ts`, `src/App.tsx`, `scripts/build-catalog-index.ts`)

**Files:**
- Modify: [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts)
- Modify: [src/App.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/App.tsx)
- Modify: [scripts/build-catalog-index.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/build-catalog-index.ts)
- Test: [tests/client/singlePlayer.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/client/singlePlayer.test.ts)

- [ ] **Step 1: Write failing test in `tests/client/singlePlayer.test.ts`**
  Add test verifying `'en'` shard filtering (`yearMin: 1970`), `ja` + `en` balanced multi-language draw, same-language English distractors, and `searchSongs` matching `'泰勒絲'` to `artistZh: '泰勒絲'`.
- [ ] **Step 2: Run test to verify failure**
  Run: `npm.cmd test -- tests/client/singlePlayer.test.ts`
- [ ] **Step 3: Update `shared/types.ts`, `src/App.tsx`, and `scripts/build-catalog-index.ts`**
  Add `'en'` to `SongLanguage`, `ALL_LANGUAGES`, `LANGUAGE_LABELS` (`'🌍 英文'`), `LANGUAGE_YEAR_FLOOR` (`1970`), and the 6 `en_*` categories; wire `songs-en.json` in `build-catalog-index.ts`.
- [ ] **Step 4: Run tests and verify PASS**
  Run: `npm.cmd test`
- [ ] **Step 5: Commit**
  `git commit -m "feat(types): add English language shard and 6 English categories"`

---

### Task 2: English Normalization & Noise-Filtering Guards (`scripts/catalog-utils.ts`)

**Files:**
- Modify: [scripts/catalog-utils.ts](file:///c:/Users/12067/Documents/SongGuesser/scripts/catalog-utils.ts)
- Test: [tests/scripts/catalog-utils.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/scripts/catalog-utils.test.ts)

- [ ] **Step 1: Write failing tests in `tests/scripts/catalog-utils.test.ts`**
  Verify:
  - `normalizeTrackKey('Bohemian Rhapsody - Remastered 2011', 'Queen') === normalizeTrackKey('Bohemian Rhapsody', 'Queen')`
  - `normalizeTrackKey("Love Story (Taylor's Version)", 'Taylor Swift') === normalizeTrackKey('Love Story', 'Taylor Swift')`
  - `isExcludedVersion` rejects `Sped Up`, `Slowed + Reverb`, `Acoustic Version`, `Live at Wembley`, `Karaoke`, `Lullaby`, `Commentary`, `Club Remix`.
- [ ] **Step 2: Run test to verify failure**
  Run: `npm.cmd test -- tests/scripts/catalog-utils.test.ts`
- [ ] **Step 3: Implement English title cleaning & noise guards in `scripts/catalog-utils.ts`**
- [ ] **Step 4: Run test to verify PASS**
  Run: `npm.cmd test -- tests/scripts/catalog-utils.test.ts`
- [ ] **Step 5: Commit**
  `git commit -m "feat(scripts): add English remaster dedup and noise filtering"`

---

### Task 3: Curated English Seeds & Resumable Builder (`scripts/seeds/english-*.ts`, `scripts/build-english.ts`)

**Files:**
- Create: `scripts/seeds/english-artists.ts` (~155 tiered artists across 1970–2026 with `artistZh` Chinese aliases & strict `expectedArtistPatterns`)
- Create: `scripts/seeds/english-anthems.ts` (~250 must-have global anthems, one-hit wonders, and Hollywood/Disney OST tracks)
- Create: `scripts/build-english.ts` (dual-layer resumable iTunes US fetcher + strict artist/language/dedup verification)

- [ ] **Step 1: Author `scripts/seeds/english-artists.ts` and `scripts/seeds/english-anthems.ts`**
- [ ] **Step 2: Author `scripts/build-english.ts`**
  - Layer 1 runs first so all ~250 curated mega-hits get `difficulty: 1` and exact `workTitleZh` OST tags.
  - Layer 2 fetches each artist's top US iTunes tracks (sorted by popularity), enforces `expectedArtistPatterns` match on `artistName`, applies `cleanTrackTitle` / `normalizeTrackKey` dedup & noise rejection, caps per tier (`S/A/B`).
  - Persists cache to `scripts/.cache/english-itunes-cache.json` every 4 queries so interruptions resume seamlessly.
- [ ] **Step 3: Run `npx.cmd tsx scripts/build-english.ts` (outside sandbox for iTunes US network access)**
  Expected: ~3,200–4,000 curated English tracks written to `public/data/songs-en.json` with 0 artist misattributions.
- [ ] **Step 4: Run automated cross-check audit + rebuild `catalog-index.json`**
  - Verify every `itunesTrackId` in `songs-en.json` matches its assigned `artistJa` against iTunes cache `artistName`.
  - Run `npx.cmd tsx scripts/build-catalog-index.ts`.
- [ ] **Step 5: Run full test suite & production build, then commit**
  Run: `npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }`
  `git commit -m "feat(catalog): add curated English song shard (3,200+ songs)"`
