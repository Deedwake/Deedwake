use deedwake_core::{Core, Entity, Proposal, RecordId, SnapshotLimits};

const DRIVER: Entity = Entity(1);
const WITNESS: Entity = Entity(2);
const QUARTERMASTER: Entity = Entity(3);
const MERCHANT: Entity = Entity(4);
const MARA: Entity = Entity(5);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Town {
    rationing: bool,
    completed_surcharges: u32,
    goods_arrived: bool,
}

fn knows(core: &Core, actor: Entity, record: RecordId) -> bool {
    core.perspective(actor)
        .records()
        .iter()
        .any(|known| known.id == record)
}

fn change(
    core: &mut Core,
    actor: Entity,
    cause: RecordId,
    request: &str,
    effect: impl FnOnce(),
) -> RecordId {
    let action = core
        .evaluate(actor, |view| {
            view.records()
                .iter()
                .any(|known| known.id == cause)
                .then(|| Proposal {
                    request: request.into(),
                    causes: vec![cause],
                    rule: "Settlement policy uses received evidence".into(),
                })
        })
        .expect("valid proposal")
        .expect("actor received evidence");
    core.accept(action).unwrap();
    effect();
    core.confirm(action, request.into()).unwrap()
}

fn play(fast: bool, restore: bool) -> (Town, Vec<String>) {
    let mut core = Core::new(64);
    let mut town = Town::default();
    let mut lines = Vec::new();

    let stop = core.observe(
        DRIVER,
        "Convoy stopped; dark coat visible, identity uncertain".into(),
    );
    let report = core
        .account(DRIVER, stop, "Grain convoy stopped; cause unclear".into())
        .unwrap();
    core.schedule(DRIVER, QUARTERMASTER, report, 3).unwrap();

    core.advance_to(1).unwrap();
    let release = core.observe(WITNESS, "Convoy released with its grain intact".into());
    let correction = core
        .account(
            WITNESS,
            release,
            "Grain is on the way, not yet delivered".into(),
        )
        .unwrap();
    core.schedule(WITNESS, QUARTERMASTER, correction, if fast { 2 } else { 5 })
        .unwrap();
    core.schedule(WITNESS, MARA, correction, if fast { 3 } else { 6 })
        .unwrap();

    core.advance_to(3).unwrap();
    let ration = if !knows(&core, QUARTERMASTER, correction) {
        let decision = change(
            &mut core,
            QUARTERMASTER,
            report,
            "Rationing ordered",
            || {
                town.rationing = true;
            },
        );
        core.schedule(QUARTERMASTER, MERCHANT, decision, 4).unwrap();
        core.schedule(QUARTERMASTER, MARA, decision, 5).unwrap();
        lines.push("3: Quartermaster orders rationing from the driver's account.".into());
        Some(decision)
    } else {
        lines.push("3: Quartermaster has both accounts and does not order rationing.".into());
        None
    };

    if restore {
        let limits = SnapshotLimits::default();
        // Host state stays separate; loading Core must not execute queued work.
        let checkpoint = (core.snapshot(&limits).unwrap(), town);
        let at_checkpoint = core.trace().clone();
        core = Core::from_snapshot(checkpoint.0, &limits).unwrap();
        town = checkpoint.1;
        assert_eq!(core.time(), 3);
        assert_eq!(core.trace(), &at_checkpoint);
    }

    core.advance_to(4).unwrap();
    if let Some(decision) = ration {
        assert!(!knows(&core, MERCHANT, report));
        change(
            &mut core,
            MERCHANT,
            decision,
            "One surcharge sale completed",
            || {
                town.completed_surcharges += 1;
            },
        );
        lines.push(
            "4: Merchant acts on the rationing order, not the unseen driver's account.".into(),
        );
    }

    core.advance_to(5).unwrap();
    assert!(knows(&core, QUARTERMASTER, report));
    assert!(knows(&core, QUARTERMASTER, correction));
    assert!(!knows(&core, QUARTERMASTER, stop));
    assert!(!knows(&core, QUARTERMASTER, release));
    if town.rationing {
        change(
            &mut core,
            QUARTERMASTER,
            correction,
            "Rationing cancelled",
            || {
                town.rationing = false;
            },
        );
        lines.push("5: Correction cancels the order, but the surcharge sale stands.".into());
    }
    assert!(!town.goods_arrived);
    lines.push(format!(
        "5: Mara {}know the grain is on the way.",
        if knows(&core, MARA, correction) {
            "does "
        } else {
            "does not "
        }
    ));

    core.advance_to(6).unwrap();
    assert!(knows(&core, MARA, correction));
    assert!(!knows(&core, MARA, release));
    lines.push("6: Mara knows the grain is on the way; it has not arrived.".into());

    core.advance_to(8).unwrap();
    let arrival = core.observe(QUARTERMASTER, "Grain received at the storehouse".into());
    change(
        &mut core,
        QUARTERMASTER,
        arrival,
        "Grain enters stock",
        || {
            town.goods_arrived = true;
        },
    );
    lines.push(format!(
        "8: Grain enters stock. Completed surcharge sales: {}.",
        town.completed_surcharges
    ));
    (town, lines)
}

fn main() {
    let fast = match std::env::args().skip(1).collect::<Vec<_>>().as_slice() {
        [] => false,
        [option] if option == "--fast-correction" => true,
        _ => {
            eprintln!("usage: cargo run --example settlement -- [--fast-correction]");
            std::process::exit(2);
        }
    };
    let (_, timeline) = play(fast, true);
    for event in timeline {
        println!("{event}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timely_correction_prevents_rationing_but_cannot_deliver_grain() {
        let (fast, timeline) = play(true, true);
        assert_eq!(fast.completed_surcharges, 0);
        assert!(!fast.rationing);
        assert!(fast.goods_arrived);
        assert!(
            timeline
                .iter()
                .any(|line| line.starts_with("8: Grain enters stock."))
        );
        assert!(
            timeline
                .iter()
                .any(|line| line.starts_with("5: Mara does know"))
        );
    }

    #[test]
    fn late_correction_preserves_completed_effect_and_checkpoint_continuation() {
        for fast in [false, true] {
            assert_eq!(play(fast, true), play(fast, false));
        }
        let (late, timeline) = play(false, true);
        assert_eq!(late.completed_surcharges, 1);
        assert!(!late.rationing);
        assert!(late.goods_arrived);
        assert!(
            timeline
                .iter()
                .any(|line| line.starts_with("5: Mara does not know"))
        );
    }
}
