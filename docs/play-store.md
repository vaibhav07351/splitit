# Play Store kit

Everything to paste into Google Play Console for SplitOuting, in the order it asks. The pictures are in
`docs/store/`. Keep the data answers in step with `/privacy` and `security.md` section 7.

- Package: `com.vaibhav07351.splitouting`
- Privacy policy: `https://<SPLITOUTING_DOMAIN>/privacy`
- Account deletion: `https://<SPLITOUTING_DOMAIN>/delete-account`
- `<SPLITOUTING_DOMAIN>` is the API address in `frontend/eas.json` (`EXPO_PUBLIC_API_URL`)

## The road to Production

Google's rule for personal accounts made after 13 November 2023: the Production track stays locked
until a closed test has had **at least 12 testers opted in for 14 days in a row**.

1. Create the app and finish the setup tasks below.
2. Closed testing: upload the build, add at least 12 testers (aim for 15, some drop out).
3. Each tester opens the opt-in link, taps "Become a tester", installs from Play, stays opted in.
4. After 14 days: Dashboard > Apply for production, and answer the questions about the test.
5. Google reviews it (usually 7 days or less), then the build can go to Production.

New builds during the 14 days are fine. The count is about testers staying opted in.

## 1. Create app

| Field | Answer |
|---|---|
| App name | SplitOuting: Trip Expenses |
| Default language | English (India) |
| App or game | App |
| Free or paid | Free |

## 2. Store listing

**Short description** (80 max)

```
Split trip expenses with friends and see what the trip really cost you.
```

**Full description**

```
Back from a trip and nobody knows who owes what? SplitOuting keeps every expense in one place and works it out.

SEE WHAT IT REALLY COST YOU
Your share of the group's bills plus what you bought for yourself, split by category: stay, travel, food, adventure and more.

NOTHING HIDDEN
Everyone on the trip sees every shared expense in full: the whole bill, who paid, who was in it and each person's part.

ADD AN EXPENSE IN SECONDS
Tap a category, type the amount, pick who shares it. Split equally or by exact amounts. Things you bought for yourself stay visible only to you.

SETTLE UP WITH FEWER PAYMENTS
SplitOuting suggests a short list of payments that clears the whole trip. Pay in any app you like, then mark it as paid.

COVER A FRIEND
Paying for someone? Take over their share, all of it or only some categories.

WORKS WITHOUT SIGNAL
Add expenses in the hills or on the train. They sync when you are back online.

YOUR TRIPS, YEAR BY YEAR
A timeline of where you went, with whom, and what it cost. Amounts stay hidden until you tap to show them.

INVITE WITH A LINK
Share one link. Friends open it, pick their name and see the trip. Friends who don't use the app can still be part of the split.

SplitOuting does not move money and never asks for bank details. No ads.
Amounts are in Indian rupees.
```

| Field | Answer |
|---|---|
| App icon | `store/icon-512.png` |
| Feature graphic | `store/feature-1024x500.png` |
| Phone screenshots, in this order | `store/1-report.png`, `2-home.png`, `3-settle.png`, `4-expenses.png`, `5-dark.png`, `6-add.png` |
| Category | Travel & Local |
| Contact email | the owner's public contact email (same as on the privacy page) |

The people and trips in the pictures are made up. AI asset question: "Don't label assets" (real screens of
the app, icon and banner drawn in code).

## 3. App content

| Section | Answer |
|---|---|
| Privacy policy | the link above |
| Ads | No ads |
| Sign in details (was "App access") | Restricted, "Any Google account": "Sign in with any Google account. No invite is needed: tap New trip to start." Add a spare Google account if Google asks for one |
| Content rating | Category: All Other App Types. No violence, sexual content, gambling or drugs. People can exchange content: Yes (trip and expense names), only with people they invited: Yes. Everything else: No |
| Target audience | 18 and over |
| News, health, government app | No |
| Financial features | SplitOuting lends, holds and moves no money. Tick "My app doesn't provide any financial features", unless the list has one for expense tracking |
| Advertising ID | No, the app does not use it |

### Data safety

- Collects or shares data: **Yes, collects**. Shares with third parties: **No** (Google sign-in, Oracle
  and Expo only run parts of the service).
- Encrypted in transit: **Yes**. Account creation: **OAuth (Google)**. Deletion link: the link above.

| Data type | Why | Required |
|---|---|---|
| Name | App functionality, account management | Yes |
| Email address | Account management | Yes |
| User IDs | Account management | Yes |
| Photos (the profile picture link from Google) | Account management | Yes |
| Other financial info (expenses and payments people type in) | App functionality | Yes |
| Other user-generated content (trip names, friends' names, notes) | App functionality | Yes |
| Device or other IDs (a random install number used to deliver app updates) | App functionality | Yes |

None is processed only in passing, and none is used for ads or analytics. If crash reporting
(`EXPO_PUBLIC_SENTRY_DSN`) is switched on, add Crash logs and Diagnostics here and on `/privacy`.

## 4. Sign-in from the Play version

Google Play signs the app again with its own keys, so Google sign-in and invite links fail there until
those keys are registered. Done for this app on 26 December 2026.

Play uses **three** keys (its "quantum-ready" signing), and each needs its own entry:

| Play Console name | Phones that see it |
|---|---|
| App signing key, classical | Newer Android versions |
| App signing key, post-quantum | Android 17 and up |
| Previous app signing key | Older Android versions |

If the keys ever change:

1. Play Console > Protected with Play > Manage Play app signing > **Copy all certificate fingerprints**,
   once for SHA-1 and once for SHA-256.
2. Google Cloud > Google Auth Platform > Clients > Create client > Android, **once per SHA-1**, with the
   package name above. Google says a new client can take from 5 minutes to a few hours to work.
3. Server `deploy/.env`: `GOOGLE_ANDROID_CLIENT_IDS` needs every client id and `ANDROID_CERT_SHA256` every
   SHA-256, plus the upload key (comma separated). Then `sudo docker compose up -d api`.
4. Check `/.well-known/assetlinks.json` lists them all.

The sign-in screen (Google Auth Platform > Audience) is published, so any Google account can sign in. Its
home page and privacy links (Branding) still point to the old Google Sites pages: change them once the app
has its own web address.

## 5. Build and release

```powershell
cd "d:\Project Apps\splitouting\frontend"
npx eas build -p android --profile production
```

Release name: `1.0.0`. Countries: all of them, plus "Rest of World" (owner's choice).

```
<en-IN>
First release of SplitOuting.
- Split trip expenses equally or by exact amounts
- See what the trip really cost you, by category
- Settle up with fewer payments
- Invite friends with a link and manage who is on the trip
- Works offline and syncs later
Sign in with Google to start.
</en-IN>
```

## 6. Message for testers

```
I made an app for splitting trip expenses and need 12 testers for 2 weeks before Google lets me publish it.
1. Send me the Gmail address you use on your phone's Play Store.
2. Open this link on that phone and tap "Become a tester": <opt-in link>
3. Install SplitOuting from the Play Store link on that page.
Please keep it installed and don't leave the test for 14 days. Tell me anything that is confusing or broken.
```

Write down what testers say and what you changed because of it. Google asks for both when you apply
for production.
