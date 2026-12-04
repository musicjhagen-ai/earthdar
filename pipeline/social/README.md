# Earthdar bots (Bluesky and Mastodon)

`post.mjs` runs as the last step of `.github/workflows/events.yml` (hourly, after the events build and the Today on Earth digest). A platform is **on only when
its secrets exist**; with none the step does nothing. Posts are short factual sentences with the page address, a link card and one hashtag, under the name
Earthdar only (`profile.mjs`: no person, no place).

| File | Does |
| --- | --- |
| `collect.mjs` | reads the data of the event pages and the sky tables, returns what happened (candidates) |
| `texts.mjs` | the words of each kind of post (same helpers and places as the event pages) |
| `plan.mjs` | the rules: never twice, caps per hour and per day, too old, priorities |
| `bluesky.mjs`, `mastodon.mjs` | the two clients (link facet, tag facet, link card with picture / status, bot flag check, idempotency key) |
| `post.mjs` | the command: `--dry`, `--setup`, state in R2 `social/state.json` |
| `profile.mjs` | name, bios, profile fields of both accounts |

## What it posts

- Earthquakes M6.0 and up within 6 hours; M5.0 to 5.9 within 24 hours only when USGS rates it orange or red (PAGER) or 500 people reported feeling it.
- Tropical storms the bot has not seen (named), and each higher Saffir-Simpson category.
- Aurora alerts, from the aurora feature's state file when it exists (nothing when it does not): Kp 5 (G1) and up, once per level and UTC day.
- A meteor shower peak or an eclipse within the next 30 to 36 hours (the same tables as the static event pages).
- One daily digest after 14:00 UTC (the last 24 hours, `/today`); `SOCIAL_DIGEST: "0"` in the workflow turns it off.
- The first run ever is a baseline: the storms and categories that exist now are recorded without a post.

Caps per platform: 2 an hour, 8 a day (`SOCIAL_PER_HOUR`, `SOCIAL_PER_DAY`); a post over the cap waits for a later run until it is too old. Nothing is posted twice:
the state is saved with `pending` BEFORE a post; a refused post is tried again (3 times), a post whose result is not known is never repeated. A post whose
page does not answer 200 yet waits for the next run. Mastodon posts only from an account that has the bot flag.

## Try it, with nothing posted

```
node pipeline/events/build-events.mjs --only storms,quakes --out ev          # real data, no upload
node pipeline/digest/build-digest.mjs --dir ev --backfill 3
node pipeline/social/post.mjs --dry --dir ev --fresh [--digest --digest-hour 0] [--now 2026-11-30T05:00:00Z]
node tools/today.test.mjs                                                   # the tests, including both bots against mock servers
```

In GitHub: Actions > Event pages > Run workflow with "Bots: only print what would be posted" ticked.

## The other features' files (aurora, extremes)

`pipeline/digest/optional.mjs` reads them only when they exist (R2 key list, then `https://earthdar.com/data/<key>`; env `AURORA_KEY`, `EXTREMES_KEY` set one key):

- aurora: `aurora/state.json`, `aurora/alerts.json`, `aurora/latest.json`: `kp` (or `kpNow`, `kpMax`, `forecast.kp`), optional `g`, `state`, `url` (a path such as `/aurora`), `updated` (older than 12 hours = ignored)
- extremes: `extremes/latest.json`, `data/extremes/latest.json`: a list, or `items` / `extremes` / `records`, of `{ label, value, unit?, place, url? }`, or one entry per record (`hottest`, `coldest`, `windiest` ...)

When the other features are merged, check the real shape against `normalizeAurora` and `normalizeExtremes` there (tested in `tools/today.test.mjs`) and change the key list or the field names. Nothing else needs to change.

## Rules of the platforms (read 2026-12-03; they change, so read them again when something is refused)

Bluesky
- The AT Protocol bot guide (https://atproto.com/guides/bot-tutorial): a bot gets its own account, logs in with an app password, labels itself by a profile self-label with the value `bot`, "should respect the network's rate limits", may post on a schedule, and interacts with other users only when they tagged it (opt-in); other behavior may be flagged as spam. `--setup` sets the label.
- Community Guidelines (https://bsky.social/about/support/community-guidelines, last updated September 19, 2025): no spam or repeated disruptive posting (3.1.1), no manipulating engagement (3.1.3), no abusing the APIs or rate limits (4.3), no fake accounts that deceive about who you are (3.2.1). Bots are not named there. Automation that is open about being automated, posts rarely and never mentions or follows anyone is inside these.
- Write limits (https://docs.bsky.app/blog/rate-limits-pds-v3): 5,000 points an hour and 35,000 a day, a post costs 3 points (about 1,600 posts an hour): the 8 a day cap is far below. Logins are rate limited too: the bot logs in once per run, and only when it has something to post.
- A newer official "automated" label may exist (a third-party post says March 2026); not confirmed from Bluesky's own pages, check Settings when the account exists.

Mastodon
- The server's own rules apply (below). Mastodon itself: the bot setting only adds a bot icon, "a visual indication only" (https://docs.joinmastodon.org/user/profile/); `bot` is set through `PATCH /api/v1/accounts/update_credentials`, scope `write:accounts` (https://docs.joinmastodon.org/methods/accounts/).
- `POST /api/v1/statuses` needs `write:statuses`; an `Idempotency-Key` header stops duplicates for up to an hour (https://docs.joinmastodon.org/methods/statuses/). Rate limit: 300 requests per 5 minutes per account (https://docs.joinmastodon.org/api/rate-limits/).
- Link cards: the server builds them from the page's Open Graph tags, so a status needs only the address.

Which server (each server's own `/api/v2/instance`, read 2026-12-03)
- botsin.space, the old home of bots, is closed (shutdown announced October 29, 2024, then read-only).
- **mastodon.social: recommended.** Run by Mastodon itself, registration open without approval, 500 characters, its rules and terms (effective 2026-08-31) have no bot restriction, only "attribute content created by others" (the bot credits USGS, NOAA, NASA in the bio).
- mstdn.party: also open without approval, and its rules say only "You must specify whether your account is automated": a good second choice (a small server, so less certain to last).
- Closed to new accounts now: mas.to (rule: bot flag, honor #nobot, unlisted unless less than one post an hour: the bot's 8 a day cap is inside it on average), techhub.social (bot flag, silent mode for new bots), fosstodon.org (no automation without interacting). hachyderm.io allows verified bots with at most 5 automated posts a day. mstdn.social asks a fee from "AI agents": avoid.
- Changing server later: change the secret `MASTODON_INSTANCE`, make a new token.

## Bios (profile.mjs)

- Bluesky (256 characters): "Earthquakes, tropical storms, aurora and sky events as they happen, each with a live map. Automated account: posts only, no replies. Data from USGS, NOAA and NASA. earthdar.com"
- Mastodon (500): "Earthquakes, tropical storms, aurora and sky events as they happen, each with a live map and the facts. Automated account: posts only, no replies. Data from USGS, NOAA, NASA and the IMO. Free, no sign-up: https://earthdar.com"
- Fields (Mastodon): Website, Daily digest (`/today`), Feed (`/feeds/today.xml`), Data. Display name: Earthdar. Picture: `public/icons/icon-512.png`.

## Steps for the owner (anonymous accounts, no real name anywhere)

1. **An alias address.** Cloudflare dashboard > earthdar.com > Email > Email Routing > Routing rules > Custom addresses > Create address `social@earthdar.com`, destination your own inbox (already verified for Email Routing). The platforms and their admins see only the alias.
2. **Bluesky.** bsky.app > Create account > Bluesky Social > email `social@earthdar.com` > a password kept in your password manager > handle `earthdar` (so `@earthdar.bsky.social`). The birthday is not shown. Open the confirmation email (it arrives in your inbox through the alias) and confirm. Then Settings > Privacy and security > App passwords > Add app password > name `earthdar-bot`, leave "Allow access to your direct messages" OFF > copy the password (`xxxx-xxxx-xxxx-xxxx`). Optional later: use `@earthdar.com` as the handle (Settings > Change handle > I have my own domain > a DNS TXT record).
3. **Mastodon.** mastodon.social > Create account > username `earthdar`, email `social@earthdar.com`, a password > accept the rules > confirm the email. Then Preferences > Development > New application > name `Earthdar posts`, website `https://earthdar.com`, scopes `profile`, `write:statuses`, `write:accounts` (if the page offers only `read` and `write`, tick those) > Submit > open it > copy "Your access token".
4. **GitHub secrets.** The repository > Settings > Secrets and variables > Actions > New repository secret, four times: `BLUESKY_HANDLE` = `earthdar.bsky.social`, `BLUESKY_APP_PASSWORD` = the app password, `MASTODON_INSTANCE` = `mastodon.social`, `MASTODON_TOKEN` = the access token. (`CLOUDFLARE_API_TOKEN` is already there.)
5. **Deploy first** (the bots wait for a page to answer 200 before they link it), then Actions > **Event pages** > Run workflow: Today on Earth archive `14`, "Bots: only print" ticked. Open the run: the Social posts step lists what it would post.
6. Actions > **Social profile (Bluesky and Mastodon)** > Run workflow > both. It sets name, bio, picture and the bot marking (Bluesky label, Mastodon flag). Look at both profiles.
7. Done: from the next hourly run the bots post (the first run is the baseline). To stop one platform, delete its secrets; to stop the digest post set `SOCIAL_DIGEST: "0"` in `events.yml`.

The repository and the Actions logs are public: they show post texts and addresses, never a secret.
