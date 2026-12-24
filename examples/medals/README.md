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

A rule is a list of conditions that must all hold. Each has a `metric`, an `op` (`>=`, `<=`, `==`,
`in`, `includes`) and a `value`. Unknown data never satisfies a condition.

| `type`       | Checked against                          | Metrics                                                                                                               |
| ------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `player`     | a player's totals                        | `playcount`, `rankedScore`, `pp`, `globalRank`, `countryRank`, `accuracy` (0-100), `accountAgeDays`, `daysSinceLogin` |
| `score`      | one score that must meet every condition | `combo`, `score`, `pp`, `accuracy` (0-100), `miss`, `grade`, `mods`, `speed`, `mapRank`, `monthDay` (`MM-DD`, UTC)    |
| `tournament` | the official tournament files            | `editions`, `wins`, `podiums`, `bestPlacement`, `staffed`, `qualifiers`, `matchScores`, `flawlessMatchScores`         |

Checks a single condition cannot express are built in: `"type": "builtin"` with a `check` and, for
some, `params`. `src/lib/models/medal.ts` lists them.

## Where the data comes from

Medals are read from what the site already fetches: profiles, beatmap leaderboards and the main
leaderboard. It asks upstream for nothing extra, so a medal can be missing until a page showing
the qualifying play has been viewed. Mods are only known for a profile's plays and a beatmap's top 50.
