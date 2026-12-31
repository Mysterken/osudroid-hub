# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Home page:** shows the tournament being played, or the latest one with its final standings, along with the top players and the results of earlier tournaments.
- **Tournament qualifiers:** can be sorted by total, by a whole mod or by one map, on every screen. The three best scores of each map are marked in gold, silver and bronze, and on a phone each player opens to show all their maps.
- **Medals page:** an icon view that fits on a few screens, next to the list. Choose an icon to read what it is for. The view is part of the address.
- **Changelog page:** a list of versions to jump to. On a phone, each version opens on request.
- **Tournament standings:** while an official event is running, its list is titled "Current Standings" and starts with the players or teams still in, then those knocked out, furthest round first, then those out in the qualifiers and the forfeits. Each one shows where they went out, worked out from the matches until the sheet gives a placement. Finished events, medals, the Hall of Fame and profiles are unchanged.
- **Score ranking tournaments:** an event decided by score, without matches, has its own `ranking` format, with a ranking tab and the size of the whole field even when only its top is known. Every ranked player sees the event and their place in their profile's tournament history, and the ranking shows country flags and, where the event had them, grades.
- **Tournament brackets:** in ODDT 19, the winner of a finished match now shows in the next match, and the loser in its lower bracket match, without waiting for the sheet to list them. A player the sheet lists is never replaced.
- **Tournament data:** miss counts can be imported from the referee bot's messages, match room histories and the scores osu!droid still holds, and match rooms keep them for 1v1 matches too. An S or SS rank now counts as a match map played without a miss. Qualifiers lobbies do not count towards maps played without a miss.

### Changed

- **Top bar:** the same on every page, with the search and labelled links to the leaderboard, tournaments and medals. The page you are on is underlined.
- **Leaderboard:** the first three players stand above the table, and you can jump straight to any page.
- **Beatmap page:** the scores are one table under the beatmap's artwork, on phones too.
- **Tournament list:** new cards with the winners, the dates and the artwork, which is darker behind the text. The filters open on request on a phone, and the Hall of Fame opens from the same page.
- **Tournament page:** a new header with the links and the rules. The top three stand out at the start of the standings, which can be sorted by placement, name, country or seed.
- **Tournament standings:** on tablets and desktops they are one table, best first, with each place written once beside those who share it. The place stays in view while a long group scrolls by.
- **Tournament matches:** the bracket shows the winners and the losers rounds one at a time, and a phone moves through it round by round. The match list is grouped by round, and starts with the round being played while an event is running.
- **Tournament maps:** one round at a time, by mod, on the map's artwork. The search looks through every round.
- **Player not found and error pages:** a short message and nothing else.
- **Profile page:** rebuilt around a player card with the profile cover, avatar, country, ranks, performance, accuracy, plays, total score, first places (once a scan has found them), join and last login dates and tournament badges. On a wide screen it stays beside the page while you scroll, when it fits.
- **Profile tabs:** Scores, Analytics, Medals and Tournaments. The tab is part of the address, so it can be shared and the back button returns to the previous one. Medals shows when the site has medals, Tournaments when the player has a tournament history.
- **Scores:** switches between Top plays, Recent plays and First places.
- **Top plays:** new cards on the beatmap artwork with score, grade, mods, accuracy and pp, five at first with more on request.
- **Recent plays and first places:** new rows with artwork and grade. Recent plays are grouped by month and show a play's pp when osu!droid gives it; it is never estimated.

### Fixed

- **Match details:** a match time that already names UTC no longer shows it twice.
- **Tournament qualifiers:** when an event seeds each region or tier separately, sorting by seed keeps each group together. A linked account is no longer given to a second entry of the same qualifiers.
- **Tournament data:** the ODDT 4 and 11 first rounds, the ODDT 12 low seed qualifiers and the ODDT 10 tryouts can be imported from their sheets, and download links are no longer read as mappool maps.
- **Tournament data:** an edition's override file can say who a name is in that edition only (`players`, by name, with `uid`, `username` and an optional `countryCode`). It wins over the shared player list, and holds through a new import and a forced match refresh.
- **Tournament mappools:** Free Mod maps of ODDT 11 to 14 showed values such as AR 910, because the sheet lists each value without mods and with HardRock. They now show the one without mods. Importing a BPM range keeps the beatmap's main BPM instead of the lowest one, and the summary rows under the ODDT 11 qualifiers are no longer read as players.
- **Tournament data:** importing ODDT 14 again keeps its qualifiers as team results. Its sheet has no individual results, and the teams were read as players with their members' names in the team name.
- **Match details:** the map shown for each slot is now always from the pool the match used. Finals could show quarterfinal maps, and lower bracket rounds could show maps of another round; a match whose pool is not known now shows the slot alone.
- **Tournament mappools:** on phones, round names are no longer cut off by the pack download button, which now moves to its own line when both do not fit.
- **Profiles:** the First Place Ranks section, and Recent Plays on phones, no longer show the `RV6` replay version marker among a score's mods.
- **Medals:** a first place listed by a player's shared scan now counts without anyone opening the map's page. The server reads that leaderboard itself, in the background, when the player's medals are viewed or a scan is shared.

<br>

## [1.4.0] - 2026-12-25 (The "Medals" Update)

### Added

- **Medals (`/medals`):**
  - Players collect medals from their plays, ranks and tournament results. A profile card shows the earned ones as icons by category, with a "Show locked" toggle and details on hover, focus or tap, and `/medals?uid=…` lists every medal with what a player has earned and by when. Available in English and French.
  - Medals are collected from pages viewed on the site (profiles, beatmap leaderboards and the global leaderboard), mostly without extra requests to osu!droid. A locked medal may simply not have been seen yet.
  - Medal rules can look at the map played (hash, artist, title, mapper, difficulty), combine or exclude mods, count several maps over time and follow recent plays. On a large set the medal categories start folded, and secret medals without a hint share one card per category.
  - Play count and ranked score medals show "Reached by" a date. The server reads play count dates itself, one page of scores per threshold; ranked score dates come from a player scan, checked against the profile.
  - A medal can ask for a score in each of several groups of maps and shows how many are done. After a Deep Scan the server checks the claimed scores with osu!droid itself, slowly and in the background. This and the play count dating wait whenever pages are using osu!droid's request allowance.
  - Locked play count, ranked score, PP and tournament count medals show how far a player is, from what the hub already knows. Secret medals never do.
  - A medal can ask for a player to be still active some years after registering, dated from the earliest play or login known.
  - A medal can carry a hint. A locked secret medal shows its hint and never its condition; once earned, the condition sits behind a "Reveal condition" control.
  - **Bring your own medals:** each deployment supplies its medal file and icons, reloaded on change. See `examples/medals/README.md`. Earned medals are stored in `data/medals.db`.
- **Tournaments:**
  - **Tournament links:** tabs, views and match popups have their own address, so they can be shared and the back button closes them. A match link can be copied from the popup and shows its own preview image.
  - **Tournament pages:** map search and scrolling to a searched map in mappools and qualifiers, per-map player stats in match details, team flags for several countries, and players found under their other names.
- **Analytics & Profiles:**
  - Large scan results are now shared in several parts instead of being refused, and the page says when sharing fails.
  - **Deep Scan:** can be limited to ranked maps, and going from a quick scan to a deep one repeats less work.
  - **Profiles:** simulated PP is computed from the top 100 plays, and recent plays show their mods.
- **Languages & Discoverability:**
  - **French:** the whole site is translated, with a language switcher, `/fr` addresses that search engines can find, and numbers and dates written the French way.
  - **Link previews and search engines:** every page has a title, description, canonical address and preview image, with a sitemap and `robots.txt`.
- **Self-hosting:**
  - **Operators:** the production compose file now serves the app only through Caddy (no published port), loads `.env`, compresses responses and caps memory at 512 MB. Images use Node 26 and pnpm 12.

### Changed

- Dates are shown in a readable form, and the tournament bracket is rendered once for every screen size.
- Dependencies were updated, and the HTML parser replaced to clear published security advisories.
- Sharing and loading shared scans is limited per visitor and in total.
- **Deploying 1.4.0:** back up the data volume first. Keep the `ADDRESS_HEADER`, `XFF_DEPTH` and `sysctls` entries of `compose.prod.yml` (set the equivalents in other setups). To use medals, copy `data/medals/` to the data volume. See `examples/medals/README.md`.

### Fixed

- **Layout:** the footer stays at the bottom of short pages, and the home and error pages no longer scroll when their content fits.
- **Search fields:** they look like one control, without a second border.
- **Keyboard focus:** every control has the same visible outline, and match list rows can be reached and opened from the keyboard.
- **Accessibility:** search fields are labelled and each page has one main landmark.
- **Tournaments:** unknown tournaments answer 404, ODDT 4 and ODDT 19 results are corrected, and duplicate players no longer break a page.
- **Analytics:** First Places no longer crashes on some mod data, and a scan retries when osu!droid fails for a moment.
- **Analytics:** quick sync now picks up improved scores on maps already played.
- **Analytics:** mods that osu!droid does not report are no longer shown as no-mod.
- **Analytics:** Top Mod Combinations counts each mod set once, whatever order osu!droid sends it in, and `RV6` replay markers are no longer counted as mods. Saved scans are regrouped without a rescan.
- **Analytics:** an improved score is no longer counted twice in that breakdown.
- **Analytics:** a breakdown that covers only part of a player's history now says so and points to Full Rescan.
- **Leaderboard API:** page sizes above 50, which osu!droid refuses, are now rejected.

<br>

<details>
<summary><b>[1.3.0] - 2026-12-09 (The "Tournaments" Update)</b></summary>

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

</details>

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

<br>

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
