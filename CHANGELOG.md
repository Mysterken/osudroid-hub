# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.0] - 2026-12-24 (The "Medals" Update)

### Added

- **Medals (`/medals`):** players collect medals from their plays, ranks and tournament results. A profile card shows the earned ones as icons by category, with a "Show locked" toggle and details on hover, focus or tap, and `/medals?uid=…` lists every medal with what a player has earned and by when. Available in English and French.
- Medals are collected from pages viewed on the site (profiles, beatmap leaderboards and the global leaderboard), mostly without extra requests to osu!droid. A locked medal may simply not have been seen yet.
- Medal rules can look at the map played (hash, artist, title, mapper, difficulty), combine or exclude mods, count several maps over time and follow recent plays. On a large set the medal categories start folded, and secret medals without a hint share one card per category.
- Play count and ranked score medals show "Reached by" a date. The server reads play count dates itself, one page of scores per threshold; ranked score dates come from a player scan, checked against the profile.
- A medal can ask for a score in each of several groups of maps and shows how many are done. After a Deep Scan the server checks the claimed scores with osu!droid itself, slowly and in the background. This and the play count dating wait whenever pages are using osu!droid's request allowance.
- Locked play count, ranked score, PP and tournament count medals show how far a player is, from what the hub already knows. Secret medals never do.
- Large scan results are now shared in several parts instead of being refused, and the page says when sharing fails.
- **Deploying:** behind a reverse proxy, set `ADDRESS_HEADER=X-Forwarded-For` (`compose.prod.yml` does) so that the limits count each visitor, and lower `net.ipv4.tcp_wmem` as that file's `sysctls` does. Visitors behind Cloudflare are told apart without further configuration.
- A medal can carry a hint. A locked secret medal shows its hint and never its condition; once earned, the condition sits behind a "Reveal condition" control.
- **Bring your own medals:** each deployment supplies its medal file and icons, reloaded on change. See `examples/medals/README.md`. Earned medals are stored in `data/medals.db`.

### Fixed

- **Analytics:** quick sync now picks up improved scores on maps already played.
- **Analytics:** mods that osu!droid does not report are no longer shown as no-mod.
- **Leaderboard API:** page sizes above 50, which osu!droid refuses, are now rejected.

<br>

## [1.3.0] - 2026-12-09 (The "Tournaments" Update)

### Added

- **Tournaments Archive (`/tournaments` & `/tournaments/[slug]`):**
  - Unified SSR-rendered archive covering **19 osu!droid Discord Tournament editions (ODDT 1–19)** with automated Google Sheets importers (`pnpm run import:tournaments`), local override & enrichment support (`pnpm run enrich:tournaments`), in-memory catalog caching, and an empty double-elimination bracket skeleton for upcoming **ODDT 19**.
  - **Interactive SVG Tournament Bracket:** Visual Upper, Lower, and Grand Finals trees with automatic feeder-to-winner alignment (`alignBracketColumns`), `WBD` / `FF` / `DQ` tags, clickable match detail modals (map-by-map scores, picks/bans, player breakdowns, stream VOD links), and Google-style mobile round tabs with horizontal swipe snapping.
  - **All-Time Hall of Fame:** Cross-edition leaderboard sortable by Titles, Podiums, Appearances, and Best Rank with full breakdown tooltips.
  - **Full Archive Search & Sorting:** Search across tournament names, editions, players, teams, staff, and mappool maps with clickable deep-link pills (`#standings=`, `#staff=`, `#mappools`, `#match=`), plus filters by year, format, and sort order.
  - **Mappools, Qualifiers, Rules & Staff:** Collapsible round mappool accordions with direct pack downloads, individual & team qualifier scoreboards, tournament rules, split team avatars (`TeamAvatar`), and Tiebreaker background banners (`TournamentBanner`).
  - **Unofficial Tournaments Tab & Dev CLI:** Dedicated `Official (ODDT)` / `Unofficial` archive tabs backed by `data/tournaments/unofficial/*.json` (excluded from official Hall of Fame), with `pnpm run tournament:init` and `pnpm run tournament:validate` developer scripts.
- **Profile Badges & Tournament History:**
  - Horizontal tournament & staff profile banners (`ProfileBadges`) using final Tiebreaker backgrounds, accent stripes, and a `Show more` pill toggle.
  - Collapsible **Tournament History** accordion on user profiles with summary counts and direct deep-links to each tournament's standings or staff tab.
- **Shared Analytics & Faster Scanning:**
  - Shared SQLite analytics store (`data/analytics.db`) with global beatmap `#1` leader pruning and incremental delta sync so returning visitors load cached scans immediately and only fetch new plays.
- **Testing, CI/CD & Developer Experience:**
  - Added **Vitest** unit/route test suite (`59` tests) and **Playwright** E2E smoke & mobile viewport (`390×844`) test suite (`8` tests).
  - Added hardened GitHub Actions workflows (CI with production Docker build check, Security, Docker release publishing, Dependabot), `justfile` quality gates (`just check` / `just quick`), `knip`, `typos`, `git-cliff`, and portable Git hooks (`pre-commit`, `commit-msg`, `pre-push`).

### Changed

- **Stack Modernization:** Migrated from `yarn` to `pnpm`, replaced `axios` with a typed native `fetch` wrapper (`httpClient.ts`), and upgraded to **SvelteKit 3**, **Svelte 5** runes (`.svelte.ts` stores & `SvelteMap`/`SvelteSet`), **Vite 8**, **Paraglide JS 3**, **ApexCharts 8**, and **MDsveX 1** with zero security advisories.
- **osu!droid API v2.3.0 & Input Validation:** Upgraded avatar/banner endpoints and scraper caching, added `valibot` validation across all API routes, and added `/api/health`.
- **Consistent Squared Avatars:** Standardized squared avatars (`rounded-lg` / `rounded-md`) across global and beatmap leaderboards.

### Fixed

- **osu!droid PP Calculation & Progression Timeline:** Corrected `calculateTotalPP` and `getSimulatedPerformancePoints` to match osu!droid's exact top-100 weighted formula (no osu!standard Bonus PP), merged `order=pp&page=0` top-100 plays into the scanner timeline, decoupled the Playcount chart from `ppTimeline`, and added a Top 50 mod fallback when upstream `score-search` omits `mods`.
- **Dev/SSR Logging:** Fixed `pino-pretty` transport loading in Vite dev/SSR environments.

<br>

<details>
<summary><b>[1.2.0] - 2026-06-02</b></summary>

### Added

- **Analytical Dashboard:** Added a comprehensive, client-side analytical dashboard to user profiles. It provides deep insights including Highlights, Grade Spread, Accuracy Breakdown, a Progression Timeline (tracking playcount and performance), Top Mod Combinations, and Favorite Artists/Mappers.
- **First Places Section:** Introduced a dedicated section aggregating all global #1 scores held by a user, unlocked by running a deep profile scan.
- **Loading Skeletons:** Added `AnalyticsDashboardSkeleton` and `FirstPlacesSkeleton` to ensure layout stability and a seamless user experience while profile data is being fetched and processed.
- **Hash-based Leaderboards:** Added the ability to view beatmap leaderboards using only the beatmap's hash.

### Changed

- **Beatmap Modal Resilience:** The `BeatmapModal` now gracefully handles missing or unavailable beatmaps by displaying fallback metadata, showing placeholder images, and restricting the view to just play data when official osu! details aren't found.
- **Search Bar Enhancements:** Upgraded the global search bar to support beatmap hashes and robust parsing of osu! links. It now utilizes SvelteKit's client-side router (`goto`) for significantly faster navigation.
- **Metadata Parsing:** Improved `convertTitleToBeatmapMetadata` for much more robust and accurate song title parsing.
- **Total PP Estimation:** Made overall performance point calculations much more accurate by properly factoring in bonus PP.
- **UI & Codebase Refinements:** Centralized rank coloring utilities (e.g., `getColorFromRank`) for consistency, updated core dependencies (`svelte`, `eslint`, `vitest`), and introduced `apexcharts` & `d3-scale` for the new dashboard visualizations.

</details>

<br>

<details>
<summary><b>[1.1.0] - 2026-05-17</b></summary>

### Added

- **Beatmap Leaderboards:** Added a dedicated leaderboard page for individual beatmaps (`/leaderboard/beatmapsets/{beatmapsetId}/{beatmapId}`), accessible via the search bar or by clicking a user's play on their profile.
- **Beatmap Search:** Added a new "Beatmap" search mode to the global `SearchBar`. It smartly parses and resolves various formats including raw IDs, beatmapset IDs, shortened links, and full osu! URLs.
- **API Caching:** Implemented a simple in-memory caching system to reduce redundant calls to external APIs and improve overall load times.

### Changed

- **Beatmap Modal Overhaul:** Upgraded the `BeatmapModal` with tabbed navigation. It now defaults to a new "Play Stats" view, alongside the classic "Map Info" view. Audio preview handling and state cleanup on close have also been improved.
- **Generic Leaderboard Components:** Completely refactored the core leaderboard UI (`LeaderboardTable`, `LeaderboardFilters`, `LeaderboardRow`, `LeaderboardCard`, and `LeaderboardPagination`) to be generic. They now accept arbitrary row data and snippets, allowing them to be reused seamlessly across both Global and Beatmap leaderboards.

</details>

<details>
<summary><b>[1.0.0] - 2026-05-12 (The "Hub" Update)</b></summary>

Welcome to the 1.0.0 release! This update marks the milestone where the project transitions from a profile viewer into a larger platform. With new capabilities unlocked from the API, the scope has increased for further features.

### Added

- **Global Leaderboards:** Introduced a brand-new leaderboard page to see how players stack up against each other.
- **Leaderboard Filtering:** Added basic filtering options to the leaderboard, allowing users to sort rankings by **Type** (PP vs. Score) and by **Region/Country**.

### Changed

- **Project Rebrand:** Officially renamed the project from `osudroid-profile` to `osudroid-hub` to better reflect its expanding scope.
- **Documentation & Branding:** Updated all project documentation, readmes, and internal references to align with the new `osudroid-hub` identity.

</details>
