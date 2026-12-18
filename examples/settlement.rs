#[path = "settlement/scene.rs"]
#[allow(dead_code)] // The native timeline does not use the browser text projection.
mod scene;
use deedwake_core::{Core, SnapshotLimits};
use scene::{Settlement, Town};

fn play(fast: bool, restore: bool) -> (Town, Vec<String>) {
    let mut scene = Settlement::new();
    assert_eq!(scene.act(if fast { 2 } else { 1 }), 0);
    for _ in 1..3 {
        assert_eq!(scene.act(6), 0);
    }
    if restore {
        let limits = SnapshotLimits::default();
        // Typed host state stays in the scene; loading Core executes no queued work.
        let checkpoint = scene.core.snapshot(&limits).unwrap();
        let at_checkpoint = scene.core.trace().clone();
        scene.core = Core::from_snapshot(checkpoint, &limits).unwrap();
        assert_eq!(scene.time(), 3);
        assert_eq!(scene.core.trace(), &at_checkpoint);
    }
    for _ in 3..8 {
        assert_eq!(scene.act(6), 0);
    }
    (scene.town, scene.timeline)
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
