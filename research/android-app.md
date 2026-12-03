# Earthdar on Google Play (Android app): research and plan

Status 2026-12-03: Play developer account verified; Bubblewrap project, upload key and store graphics built in `../earthdar-android/` (outside this repo); `assetlinks.json` (upload key) and `/privacy` deployed. Nothing uploaded to Play yet.
Status 2026-12-02: research only. No Play account, no keystore, nothing published. The site is already installable: `public/manifest.webmanifest`
(name Earthdar, theme #cfe9fb, icons 192/512/maskable 512, start `/radar`, display standalone) and `public/sw.js` (push only).

## The short answer

- **AdSense inside a Trusted Web Activity (TWA) is allowed.** AdSense's program policies list the supported "web content viewing frames" for apps;
  for Android they name **Chrome Custom Tabs and Trusted Web Activities** (the other option is the WebView API for Ads with the Google Mobile Ads SDK,
  which a TWA does not need). The page inside a TWA is held to the same content rules as in a browser. Source: AdSense Program policies,
  section "Technical requirements for web content viewing frames for apps" (support.google.com/adsense/answer/48182).
  A plain WebView app (not a TWA) would NOT qualify without the WebView API for Ads, so the app must be a TWA (Bubblewrap / PWABuilder), not a WebView wrapper.
- **Google Play's own rules still apply to those ads** (they count as part of the app: no disruptive ads, Families rules if ever targeted at children).
  In Play Console the app must be marked "Contains ads".
- **Amazon affiliate links are different.** The Amazon Associates Program Policies allow Special Links in client-side software / mobile apps only as
  "Approved Mobile Applications" (Amazon must accept the app first) and forbid rendering Amazon pages in WebViews. `public/js/gear.js` therefore hides the
  Gear strip when the page runs as an installed app (`display-mode: standalone` or an `android-app://` referrer). Keep it that way unless Amazon approves the app.
- **Play's spam policy** forbids apps whose primary purpose is a webview of someone else's site or driving affiliate traffic. Earthdar's TWA shows Joe's
  own site (proved by Digital Asset Links) and is a full map app, so it is fine; do not turn the app into an affiliate front.

## What Play requires (personal developer account)

| Item | What it is | Notes |
|---|---|---|
| Developer account | One-time USD 25 registration fee, identity verification | play.google.com/console |
| Closed test first | New personal accounts (created after Nov 13, 2023) must run a closed test with **at least 12 testers opted in for 14 days in a row** before they can apply for production | support.google.com/googleplay/android-developer/answer/14151465. An organization account (needs a D-U-N-S number) is not under this rule |
| Target API level | New apps must target **Android 16 (API 36)** from Aug 31, 2026 | support.google.com/googleplay/android-developer/answer/11926878; Bubblewrap's template sets this, update it before building |
| Privacy policy | A public URL, entered in Play Console and linked in the app | `/terms` has the Privacy section (no accounts, Web Analytics, AdSense, Alerts storage). A separate `/privacy` page would be clearer for reviewers |
| Data safety form | What the app collects and shares, including through ads | Declare: approximate location (Alerts, whole degrees, optional), app interactions / diagnostics (Cloudflare Web Analytics, cookieless), device or other IDs and ad data (AdSense, shared with Google for advertising), push token. Not collected: name, email, contacts, precise location (the Locate button stays on the device) |
| Content rating | IARC questionnaire | Weather maps: Everyone |
| Ads declaration | "Contains ads": Yes | Only if AdSense is on for the pages the app opens |
| Store listing | Name, short and full description, 512 px icon, 1024x500 feature graphic, at least 2 phone screenshots | Icons exist in `public/icons/`; screenshots can come from the Playwright runs |
| Digital Asset Links | `https://earthdar.com/.well-known/assetlinks.json` with the app's package name and the **SHA-256 of the Play App Signing key** | Without it the TWA falls back to a Custom Tab with a URL bar. Use the fingerprint shown in Play Console > Setup > App signing (not only the local upload key) |

## Steps (Joe, in order)

1. Decide the package name once (it can never change), e.g. `com.earthdar.app`.
2. Create the Play developer account (USD 25), verify identity.
3. On a computer with Node and a JDK: `npm i -g @bubblewrap/cli`, then `bubblewrap init --manifest=https://earthdar.com/manifest.webmanifest`
   (accept the name Earthdar, start URL `/radar`, theme #cfe9fb; Bubblewrap creates the upload keystore: keep it and its passwords safe, outside git).
4. Set the target SDK to 36 if the template is older, then `bubblewrap build` (gives an `.aab` for Play and a signed `.apk` for testing).
5. Play Console: create the app, turn on Play App Signing, upload the `.aab` to a **closed testing** track, fill in the store listing,
   content rating, Data safety (table above), privacy policy URL (`https://earthdar.com/terms`), "Contains ads".
6. Copy the **App signing key certificate SHA-256** from Play Console > Setup > App signing (and the upload key's, for local test builds) and send both
   to Claude: Claude adds `public/.well-known/assetlinks.json` (and an `_headers` rule so it is served as JSON) and deploys. Check with
   `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://earthdar.com&relation=delegate_permission/common.handle_all_urls`.
7. Invite at least 12 testers (a Google Group works), keep them opted in for 14 days, then apply for production access.
8. Release to production. Later updates: change the site as usual (the app shows the live site); a new `.aab` is needed only for the shell
   (icon, name, target SDK each year).

## Not done here on purpose

- No assetlinks.json yet (it needs the signing key fingerprint from step 6).
- No keystore, no account, no Bubblewrap project in the repo.
- Push alerts work in an installed Android PWA/TWA through Chrome; nothing extra is needed for them.

## Sources

- AdSense Program policies, web content viewing frames: https://support.google.com/adsense/answer/48182
- Google Play, Webviews and Affiliate Spam (Spam policy): https://support.google.com/googleplay/android-developer/answer/9899034
- Google Play, testing requirements for new personal accounts: https://support.google.com/googleplay/android-developer/answer/14151465
- Google Play, target API level: https://support.google.com/googleplay/android-developer/answer/11926878 and https://developer.android.com/google/play/requirements/target-sdk
- Trusted Web Activity quick start (Bubblewrap, Digital Asset Links): https://developer.chrome.com/docs/android/trusted-web-activity/quick-start
- Amazon Associates Program Policies (Approved Mobile Applications, no Amazon pages in WebViews): https://affiliate-program.amazon.com/help/operating/policies
- Amazon Associates Operating Agreement, section 5 disclosure (version Oct 15, 2025): https://affiliate-program.amazon.com/help/operating/agreement
