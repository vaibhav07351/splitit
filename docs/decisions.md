# Decision log

One entry per real trade-off: the choice, why, and the alternatives we did not take.

| Date | Decision | Why | Alternatives |
|---|---|---|---|
| 2026-12-22 | Concept "Trip Report" home (what the trip cost you, by category), plus a full expense list, a one-line quick add, and later UPI payment capture | The product's point is understanding spending, not just settling bills | Ledger-first list (familiar, hides the insight); group chat feed; auto-capture-first (Android only, big permission) |
| 2026-12-22 | Expo + TypeScript app, Go + PostgreSQL API | Proven stack, offline-first friendly, cheap to host | Firebase (no server, but lock-in and weaker server-side validation); phone-only (no shared group view) |
| 2026-12-22 | Standalone product: no code, domain, branding or infrastructure shared with any other app | Owner's requirement | Sharing a server or domain with another app |
| 2026-12-22 | Google Sign-In + invite links; placeholder members claimable on join | No SMS cost; friends without the app can still be part of a trip | Phone OTP (per-SMS cost, provider needed); names only (no shared view) |
| 2026-12-22 | Offline-first writes with client-made ids, `version` checks and a change feed | Trips go where there is no signal; retries must never duplicate | Online-only v1 |
| 2026-12-22 | Money as integer paise, remainder paise to the payer first | No rounding drift; totals always add up exactly | Decimal strings; floats |
| 2026-12-22 | Settle plan by largest debtor to largest creditor | Simple, at most n-1 transfers, usually minimal | Exact minimum (NP-hard in general, not worth it for groups this size) |
| 2026-12-22 | Local store in AsyncStorage (one key per group and collection), not SQLite | Proven pattern with known size limits; works the same on web | expo-sqlite (better for very large data; web support less proven) |
| 2026-12-22 | Go toolchain pinned to 1.27.5 in `go.mod` | govulncheck found 19 stdlib advisories in 1.27.0 | Wait for the machine's Go to be upgraded |
| 2026-12-22 | npm audit gate at `critical` until Expo SDK 58 | Remaining highs are build tooling or a self-only deep-link DoS (security.md section 5) | Overrides forcing major versions into Expo's tooling (breaks builds) |
| 2026-12-22 | v1 add-expense form offers Equal and Exact amounts; Percent and Shares are supported by the server and the shared maths, not yet in the form | Covers the trip's real bills with a simpler form | All four in the form now |
| 2026-12-22 | Conflicts park the change: "Keep mine" re-sends it on top of the new version, "Keep theirs" drops it | Nothing is lost silently and the person decides | Last write wins (silent loss); automatic merge (unclear for money) |
| 2026-12-22 | Payments are recorded by hand ("I've paid this"); no UPI deep link until members can save a UPI id | No payment data or UPI ids collected in v1 | Collect UPI ids now |
| 2026-12-24 | Add expense is category first on one page; the one-line quick add is gone | Owner's pick of four sketches: the category is visible and tappable, each person's part is big, nothing scrolls | Quick-add line (unclear how a category is chosen); amount-first keypad |
| 2026-12-24 | Covering a friend is a rule on the trip, turned into transfers from the bills each time | Shares stay honest, later bills follow by themselves, nothing to redo when a bill changes | Rewriting shares (hides what the friend used); recorded payments (stale after every new bill) |
| 2026-12-24 | Category order and guesses are learned on the phone from the person's own trips | No new data on the server, works offline | Server-side profile |
| 2026-12-24 | Home is a timeline: trips down a line by date, the newest unfolded, tapping one unfolds it | Owner's pick of four sketches | Big card for the latest trip; picture cards; money first |
| 2026-12-25 | Whoever started a trip runs it: only they remove people or delete it. If they leave, the earliest to join takes over | No roles screen, and a trip is never stuck without someone who can manage it | Anyone can remove anyone (one angry friend wipes the trip); roles people assign |
| 2026-12-25 | Invites are https links on the API's own address, opened by the app through Android App Links | Tappable in WhatsApp, and useful without the app installed | `splitouting://` links (plain text in chats, dead without the app); a link service (paid, sees every invite) |
| 2026-12-25 | First release without backups, patch signing or the Expo SDK 58 upgrade | Owner wants it on Play now; signing needs a paid plan; an SDK jump right before release is the bigger risk | Hold the release for all three |
| 2026-12-26 | Renamed from SplitIt to SplitOuting everywhere before the first store upload: app ID, Expo project, server, database, docs | An existing payments company owns the name Splitit, and an app ID can never change once it is on Play | Keep SplitIt (trademark complaint could take the app down); RoamEven; SplitRoam |
