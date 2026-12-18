# Integrated settlement reference

Run the deterministic example with the pinned Rust toolchain from the repository root:

```sh
cargo run --locked --offline --example settlement
cargo run --locked --offline --example settlement -- --fast-correction
cargo test --locked --offline --example settlement
```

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

The example creates and restores an in-memory Core snapshot at hour 3, with
its small typed host state preserved separately. The tests compare restored
and uninterrupted runs, including the two routes. This is a native reference,
not a new browser scenario, disk checkpoint format, outside-engine
integration, or evidence of human playtest results. The existing
[configured convoy](native-convoy-restoration.md) covers native file
persistence; [browser examples](reference-package.md) retain their behaviors.
