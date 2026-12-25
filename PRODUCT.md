# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

(Android first; the same Expo app also ships a web build. iOS is not planned yet.)

## Users

Friends in India who travel or go out together and split costs: a group of 2 to 20 people on a
trip, an outing or a shared flat. They log expenses on their phones during the trip (often
offline, in a hurry, one hand), and look back afterwards to settle up and to see what the trip
really cost them.

## Product Purpose

Split the bill, and see where the money went. Everyone in a group sees every group expense in
full, each person sees what the trip really cost them (their shares plus their personal
spends, by category), and the app proposes the fewest transfers to settle up. Success: nobody
argues about who owes what, and people can answer "what did Nainital cost me?" in seconds.

## Positioning

Built against the gaps in UPI group-split features: incoming requests show only your share,
not the bill; expenses you were not part of are hidden; there is no per-person view of real
spend. SplitOuting shows every expense's full amount and your share (zero when you were not in it),
and treats "what did this trip cost me" as the main screen, not an afterthought.

## Operating Context

- Expenses are added mid-trip, often with poor signal: everything works offline and syncs later.
- Adding an expense is one page: category tiles (most used first, guessed from the name),
  amount, who paid, who shares it, with each person's part shown big.
- A friend who isn't paying can be covered: others take their share, whole or by category.
- Money moves outside the app, in the person's own UPI app; SplitOuting records that it happened.
- Friends join through invite links and can claim a placeholder name already used on expenses.
- Whoever started a trip runs it: they can remove people or delete it. Anyone can leave.
- Home is a memory list first: a timeline of trips by year, each unfolding to who came, the
  biggest spend and who owes whom. Amounts are hidden each time the app opens, until the eye
  button shows them.

## Capabilities and Constraints

- Currency: INR only in v1; money is integer paise everywhere.
- Sign-in: Google only, plus invite links to join a group.
- Personal expenses are visible only to their owner.
- Standalone product: nothing shared with any other app (code, branding, server, data).
- Undecided: iOS, a UPI "Pay" button (needs members' UPI ids), capturing UPI notifications
  (later, Android only), setting trip dates by hand.

## Brand Commitments

- Name: SplitOuting, wordmark with "Outing" in the brand teal.
- Light theme by default, with a saved Light / Dark / System switch.
- Plain, friendly copy in the person's own words ("What the trip really cost you", "You get back
  Rs 650"); meaning never carried by colour alone.

## Evidence on Hand

- Running example used across docs and tests: the Nainital trip (Vaibhav, Vimal, Ansh, Singh),
  `fixtures/ledger-cases.json`.
- No testimonials, user counts or press exist; do not invent any.

## Product Principles

1. Transparency first: every group expense shows its full amount and your share.
2. Your real spend is the headline number, but money is never forced on a memory screen.
3. Offline is normal: a tap never waits on the network.
4. Settle with the fewest transfers, and say it in words.
5. Ask only for what is needed (minimum data, India DPDP Act 2023).

## Accessibility & Inclusion

Touch targets at least 44 pt, WCAG AA contrast in both themes (tested), text labels for every
icon button, no colour-only meaning. Indian number formatting (Rs 1,23,456).
