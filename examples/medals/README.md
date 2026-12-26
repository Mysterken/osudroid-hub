# Medals

The medal system is public; the medal set is not. Each deployment supplies its own file, so anyone
can write their own medals. This folder holds a small made-up set used by the tests.

## Setting it up

```bash
mkdir -p data/medals
cp -r examples/medals/medals.json examples/medals/icons data/medals/
```

| Path                      | What it is                                                                  |
| ------------------------- | --------------------------------------------------------------------------- |
| `data/medals/medals.json` | Categories, medals and their rules (`MEDALS_FILE` overrides)                |
| `data/medals/icons/*.svg` | Icons named by the file                                                     |
| `data/medals.db`          | Who earned what (`MEDALS_DB` overrides). Back this up: it cannot be rebuilt |

`data/` is ignored by git. The file is reloaded when it changes; no restart is needed. If an edit
is invalid, the server logs why and keeps the last good set. Without a file, medals are off.

## Format

The full schema is in `src/lib/models/medal.ts`. Every `name` and `description` has `en` and `fr`.
`id` values are what the database stores: never reuse one for a different medal. Changing a rule
does not take away medals already earned. `"secret": true` hides a medal until it is earned.

A medal may also have a `hint` (`en` and `fr`):

- On a normal medal, a locked one shows the hint with the `description` behind a "Reveal condition"
  control; once earned, the description is shown.
- On a secret medal, a locked one shows name, icon and hint. Its `description` is never sent to the
  browser. Once earned, the description sits behind the "Reveal condition" control.

Icon file names are sent to the browser, so give the icon of a secret medal a name that says
nothing about it.

A rule is a list of conditions that must all hold. Each has a `metric`, an `op` and a `value`.
Unknown data never satisfies a condition.

| `op`       | Holds when                                                                |
| ---------- | ------------------------------------------------------------------------- |
| `>=`, `<=` | the number is at least, or at most, `value`                               |
| `==`       | equal to `value` (text is case-sensitive)                                 |
| `in`       | one of the listed values                                                  |
| `includes` | a list holds all of `value`; text contains it, ignoring case              |
| `any`      | a list holds at least one of `value`                                      |
| `excludes` | a list holds none of `value`                                              |
| `only`     | a list holds exactly `value` (for `mods`, replay-version markers ignored) |

| `type`       | Checked against                          | Metrics                                                                                                                                                          |
| ------------ | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `player`     | a player's totals                        | `playcount`, `rankedScore`, `pp`, `globalRank`, `countryRank`, `accuracy` (0-100), `accountAgeDays`, `daysSinceLogin`                                            |
| `score`      | one score that must meet every condition | `combo`, `score`, `pp`, `accuracy` (0-100), `miss`, `perfect` (300s), `good` (100s), `bad` (50s), `grade`, `mods`, `speed`, `mapRank`, `monthDay` (`MM-DD`, UTC) |
| `tenure`     | `"years": 3`                             | any play or last login that long after registering; dated from the earliest known                                                                                |
| `tournament` | the official tournament files            | `editions`, `wins`, `podiums`, `bestPlacement`, `staffed`, `qualifiers`, `matchScores`, `flawlessMatchScores`                                                    |

`matchScores` counts every score on a match map, `flawlessMatchScores` those without a miss outside
qualifiers lobbies.

Score metrics about the map, read from its MD5 and its "Artist - Title (Mapper) [Difficulty]" name:
`map` (MD5), `artist`, `title`, `mapper`, `difficulty`, `name` ("Artist - Title"). Also `rate` (the speed once DT, NC, HT and
custom speed are all counted), `minute` (of
the hour, UTC), `accuracyTail` (93.45% gives 345) and `comboShort`, the combo missing from the
highest one, which needs `"maxCombo": { "<md5>": 1234 }` beside the conditions.

For example, a full combo of one made-up map:

```json
{
	"type": "score",
	"all": [
		{ "metric": "map", "op": "in", "value": ["0123456789abcdef0123456789abcdef"] },
		{ "metric": "miss", "op": "==", "value": 0 },
		{ "metric": "comboShort", "op": "<=", "value": 0 }
	],
	"maxCombo": { "0123456789abcdef0123456789abcdef": 1234 }
}
```

Rules over several scores:

| `type`     | Fields                                 | Awarded for                                                            |
| ---------- | -------------------------------------- | ---------------------------------------------------------------------- |
| `collect`  | `all`, `count`, `equal` (`accuracy`)   | qualifying scores on `count` different maps, remembered between visits |
| `sets`     | `sets`: lists of map MD5s              | a score on at least one map of every list, remembered between visits   |
| `sequence` | `steps`: a list of condition lists     | one score per step, in date order, within one response                 |
| `streak`   | `count`, `same` (`artist` or `mapper`) | consecutive recent plays on different songs                            |
| `gap`      | `days`, `minPlaycount`                 | a recent play following a break of that length                         |

Checks a single condition cannot express are built in: `"type": "builtin"` with a `check` and, for
some, `params`. `src/lib/models/medal.ts` lists them.

## Where the data comes from

Medals are read from what the site already fetches: profiles, beatmap leaderboards and the main
leaderboard. It asks upstream for nothing extra, so a medal can be missing until a page showing
the qualifying play has been viewed. Mods are only known for a profile's plays and a beatmap's top 50.

## "Reached by" dates

A `player` medal with a single `playcount` or `rankedScore` `>=` condition is dated after it is
earned:

- **Play count:** the server reads one `score-search` page in date order per player and threshold,
  once, at most 5 such requests a minute. The date comes from that response.
- **Ranked score:** needs the whole history, so it comes from the history a visitor's scan uploads.
  The server refuses a scan which dates fewer than 95% of the profile's play count, or holds more
  maps or score than the profile allows, ignores dates before registration or in the future, and only
  ever moves a date earlier. Scanned dates rest on what the visitor's browser sends, so treat them
  as untrusted. They are kept apart in the `medal_scan_dates` table of `medals.db`, so they can be
  undone:
  `DELETE FROM medal_scan_dates WHERE uid = 123;` (or without `WHERE`, for every player).
- The same scan dates a play count medal only when the server's own request failed.
- **`sets` medals:** besides the plays the hub happens to see, a Deep Scan upload is used as a hint.
  The server reads the pages of the player's history which should hold the claimed scores, and
  counts only what osu!droid returns. It does this in the background: one request every 12 seconds
  for the whole server, at most one per claimed set, and it gives up after 3 in a row which find
  nothing. It also waits while the server has made 10 or more requests to osu!droid in the last
  minute, or osu!droid says few remain. The queue is in memory, so a restart drops it; the next scan
  queues it again.

Both dates are upper bounds: an improved score carries the date of the improvement. A medal whose
threshold the history never adds up to keeps "First seen".

## Progress on locked medals

A medal which is not secret, with one `>=` condition on `playcount`, `rankedScore`, `pp` or a
tournament count above 1, shows how far a player is. Totals are the last ones seen in a profile or
leaderboard response; no request is made for them.

## In production

The image does not contain `data/`: copy the medal files onto the volume, with no restart needed.
`compose.prod.yml` mounts it at `/app/data`.

```bash
chmod -R a+rX data/medals   # the server runs as the `node` user
docker cp data/medals osudroid_hub_prod:/app/data/
docker exec osudroid_hub_prod ls -lR /app/data/medals
```

Run the same commands after changing the set.

Who earned what lives in `/app/data/medals.db` and cannot be rebuilt. It runs in WAL mode, so recent
awards may be only in `medals.db-wal`: copying `medals.db` alone loses them. Take a consistent copy
while the server runs, then fetch it:

```bash
docker exec osudroid_hub_prod node -e "new (require('node:sqlite').DatabaseSync)('/app/data/medals.db').exec(\"VACUUM INTO '/app/data/medals-backup.db'\")"
docker cp osudroid_hub_prod:/app/data/medals-backup.db ./medals-backup.db
docker exec osudroid_hub_prod rm /app/data/medals-backup.db
```

With the container stopped, copying `medals.db`, `medals.db-wal` and `medals.db-shm` together works
too.
