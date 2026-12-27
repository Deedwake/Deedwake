# Integrated settlement reference

Run the deterministic example with the pinned Rust toolchain from the repository root:

```sh
cargo run --locked --offline --example settlement
cargo run --locked --offline --example settlement -- --fast-correction
cargo test --locked --offline --example settlement
```

## Play in the browser

Build with `npm ci --ignore-scripts` and `npm run build`, then serve `dist/`
with `npm run preview` and open `/settlement.html`. The ordinary home page
also links to the settlement. This uses the actual Rust simulation compiled
into `convoy.wasm`; no JavaScript simulation or additional dependency is used.

Play begins at fictional hour 1, just after the witness saw the convoy released.
Choose one correction route before advancing time. Routine correction reaches
the quartermaster at hour 5 and Mara at hour 6; fast correction reaches them at
hours 2 and 3. Visits and choosing the route take no fictional time. Advance
one hour at a time, up to hour 8, and visit each recipient to learn what reached
them. Restart reopens the route choice and clears the local session.

After choosing a route, **Advance fictional time · wait until hour 8** skips the
remaining clock steps. The host still processes every intervening arrival and
decision in order: routine correction cannot erase the hour-4 surcharge sale,
and grain enters stock only at hour 8. Waiting does not add remote outcomes to
your journal; visit each person afterward to learn what happened. The choice
is disabled at hour 8 and is replayed by the existing checkpoint controls.

The quartermaster distinguishes received news from grain in the storehouse.
The merchant speaks about the order and completed sale in their own ledger.
Mara knows only her own received messages, so even after the storehouse receives
grain she cannot claim to have received a delivery notice. Advancing time does
not update the player's encounter or journal remotely. Earlier encounters
remain historical entries; repeat reading of unchanged text adds no duplicate.

### Explain the release to Mara

**Explain the release · ask Mara to accept it** is an explicit return choice.
Mara hears the explanation but will not accept it on the player's word alone:
her own witness correction must have arrived (hour 6 routine, hour 3 fast).
Her received evidence does not automatically accept the explanation or change
the button; asking her is a conversation, and takes no fictional time.

Once supported, Mara confirms her acceptance once. The choice then disables,
later visits recall that outcome, and checkpoints replay it alongside any
earlier refusal or merchant sale. Acceptance does not repair trust, pay
compensation, reverse a completed sale, or give Mara a storehouse delivery
notice. This is the roadmap's bounded explanation choice, not a complete
relationship system. Restart clears the acknowledgement.

Alternatively, **Decline discussion · can return later** records the player's
actual refusal to discuss the release in Mara's own memory. It takes no time,
adds no hostility or trust penalty, and leaves the explanation choice available.
Later visits recall the refusal alongside what Mara actually knows. If she later
accepts an explanation, both events remain history. Repeating the decline is
disabled, and declining after an already accepted explanation is unavailable.
An unselected refusal creates no memory or inferred insult. Checkpoints preserve
the selected refusal and later acceptance; Restart clears both.

### Offer one-credit compensation

You begin with one fixture restitution credit; Mara is the town's authorized
collector. **Offer compensation · 1 restitution credit, once** takes no fictional
time. Mara accepts only after receiving her own witness correction (hour 6 routine,
hour 3 fast). An early offer is unpaid dialogue: it consumes nothing and creates
no payment record. Execution rechecks current funds, evidence and unpaid status.
Successful payment transfers the credit once: player balance 0, collected balance 1.
Later visits recall the actual receipt; repeated payment is disabled and inert.

Payment and explanation are independent choices. Earlier refusal, accepted
explanation and completed sale remain history. Payment neither accepts an
explanation nor changes discussion-choice availability, reverses the sale, changes
grain, repairs trust or informs other residents. This fixture credit has no trading
or general inventory system. Checkpoints replay balances and the receipt alongside
prior events; Restart restores the initial credit and clears the payment.

For diagnosis, `/settlement-developer.html` runs the same fixture with the
existing separate read-only developer panel, including causal records and
dropped-trace count. It exposes information outside the player's perspective
and has no checkpoint controls. Use the ordinary page for playtests; the
ordinary page never reads the developer trace.

Use **Save · download checkpoint**, then select the downloaded file and activate
**Load file · replace session** on the same settlement page and exact build.
This reuses the existing bounded schema-1 successful-input replay, with a distinct
`settlement` condition; it is not a Core snapshot. It preserves the selected route,
pending effects, encountered history and completed sale. Files from other scenes,
other Wasm builds, or unsuccessful command sequences are rejected before replacing
the current session. The existing 64 KiB and 4,096-command bounds and Web Crypto
requirement apply. Rebuilding Wasm changes artifact identity, including for older
convoy pages; retain the original build when resuming an older checkpoint.

## Reference timeline

The following is developer information across perspectives, for a correction
sent at hour 1. It is not a global knowledge panel given to the player.

A driver reports a stopped grain convoy without identifying who stopped it.
A different witness sends a correction after the convoy resumes. The two
accounts coexist: the correction neither overwrites the first report nor
gives either recipient access to the underlying observations.

| Fictional hour | Routine correction | Fast correction |
| --- | --- | --- |
| 3 | Quartermaster orders rationing from the driver's report. | Correction is already known; no order. |
| 4 | Merchant receives the order and completes one surcharge sale. | No order or surcharge. |
| 5 | Correction cancels rationing, but the sale stands. Mara has not received the correction. | Mara already knows the grain is on the way. |
| 6 | Mara has received the correction. The grain is still in transit. | Same. |
| 8 | Grain enters stock after material arrival, with one sale completed. | Grain enters stock, with no surcharge sales. |

The report travels from driver to quartermaster, then its effect reaches the
merchant and Mara via the rationing order. The independent correction from
the witness reaches the quartermaster and Mara on different schedules. Core
tracks each recipient's own records; the host controls orders, completed
sales, and stock. The narrated timeline is a developer explanation across
perspectives, not knowledge given to a character.

The native example creates and restores an in-memory Core snapshot at hour 3,
with its typed host state preserved separately. It shares the settlement host
with the browser. Tests compare restored and uninterrupted runs for both routes,
and browser checkpoint tests replay pending and completed sessions. The existing
[configured convoy](native-convoy-restoration.md) covers native file persistence.
No new disk snapshot format, outside-engine integration or human playtest result
is supplied by this scenario. Spoken output, native picker UX and real participant
understanding remain separate acceptance checks.

## Browser walkthrough

1. Start fresh. Choose routine correction, advance to hour 3, and visit the
   quartermaster. Record the rationing refusal and absence of delivered grain.
2. Save here. Advance to hour 4 and visit the merchant: one surcharge sale stands.
   Advance to hour 5: the quartermaster knows the correction but Mara does not.
3. Advance to hour 6 and visit Mara. She knows grain is coming; a storehouse visit
   still finds no grain. At hour 8, the storehouse has stock and the sale remains.
4. Load the hour-3 checkpoint and continue again. Confirm the same encounters,
   history and sale. Also save, restart and reload the completed session.
5. Restart and choose fast correction. At hour 3 there is no rationing order;
   the merchant completes no surcharge sale. Grain still arrives only at hour 8.
6. From a pending session on either route, wait until hour 8 in one choice.
   Compare encounters and history with hourly advancement. Save and reload the
   completed session; the wait must not be repeated or create a second sale.
7. Ask Mara to accept the explanation before her correction arrives. She declines;
   keep that encounter in the journal. At hour 5 on the routine route, the
   quartermaster's correction still does not let Mara accept it. At hour 6
   (hour 3 fast), ask again: she accepts once and recalls it on a later visit.
   Save/reload both the pending request history and accepted session. The earlier
   refusal and sale remain, acceptance cannot be repeated, and Mara still has no
   storehouse delivery notice. Check keyboard focus and actual speech separately.
8. Decline discussion before explaining. Return to Mara: she recalls that actual
   choice, but still has only her received news. Save/reload, then explain after
   her correction arrives. She should retain both the earlier declined discussion
   and later acceptance, without altering the sale or stock. Restart and accept
   an explanation without declining: Mara must not remember an unchosen refusal.

9. Offer compensation before Mara's correction: no payment occurs. On each route,
   wait for her own correction and pay once; player balance becomes 0 and collected
   balance 1 without advancing time. Return to hear her receipt, then explain
   separately. Repeat with explanation before payment and with prior declined
   discussion. Save/reload pending and paid sessions; earlier history and the sale
   remain. Restart restores the credit and Mara must not recall an unchosen payment.

Record build, OS/browser, input method, focus, errors and actual speech when
observed. Automated Wasm tests and HTTP loading do not establish browser focus,
spoken output, native download/upload UX or human understanding.
