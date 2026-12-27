//! Bounded settlement host shared by the native reference and browser fixture.
use deedwake_core::{Core, Entity, Proposal, RecordId};

const DRIVER: Entity = Entity(1);
const WITNESS: Entity = Entity(2);
const QUARTERMASTER: Entity = Entity(3);
const MERCHANT: Entity = Entity(4);
const MARA: Entity = Entity(5);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Town {
    pub(crate) rationing: bool,
    pub(crate) completed_surcharges: u32,
    pub(crate) goods_arrived: bool,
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

pub struct Settlement {
    pub(crate) core: Core,
    pub(crate) town: Town,
    pub(crate) timeline: Vec<String>,
    report: RecordId,
    correction: RecordId,
    ration: Option<RecordId>,
    accepted_explanation: Option<RecordId>,
    declined_discussion: Option<RecordId>,
    compensation: Option<RecordId>,
    player_credit: u8,
    collected_credit: u8,
    sent: bool,
    dialogue: String,
    journal: Vec<String>,
}

impl Default for Settlement {
    fn default() -> Self {
        Self::new()
    }
}

impl Settlement {
    pub fn new() -> Self {
        let mut core = Core::new(64);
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
        Self {
            core,
            town: Town::default(),
            timeline: Vec::new(),
            report,
            correction,
            ration: None,
            accepted_explanation: None,
            declined_discussion: None,
            compensation: None,
            player_credit: 1,
            collected_credit: 0,
            sent: false,
            dialogue: "Hour 1. The convoy has resumed with its grain intact. A driver's earlier report is still traveling. Choose how to send the witness's correction, then visit the settlement as time passes. News of grain is not grain in stock. You hold one restitution credit; Mara is the town collector.".into(),
            journal: Vec::new(),
        }
    }

    pub fn time(&self) -> u32 {
        self.core.time() as u32
    }

    pub fn enabled(&self, action: u32) -> bool {
        match action {
            0 | 3..=5 => true,
            1 | 2 => !self.sent,
            6 | 7 => self.sent && self.time() < 8,
            8 => self.accepted_explanation.is_none(),
            9 => self.declined_discussion.is_none() && self.accepted_explanation.is_none(),
            10 => self.compensation.is_none() && self.player_credit == 1,
            _ => false,
        }
    }

    pub fn act(&mut self, action: u32) -> u32 {
        if matches!(action, 6 | 7) && self.time() == 8 {
            return 2;
        }
        if !self.enabled(action) {
            return 1;
        }
        match action {
            0 => *self = Self::new(),
            1 | 2 => {
                let fast = action == 2;
                self.core
                    .schedule(WITNESS, QUARTERMASTER, self.correction, if fast { 2 } else { 5 })
                    .unwrap();
                self.core
                    .schedule(WITNESS, MARA, self.correction, if fast { 3 } else { 6 })
                    .unwrap();
                self.sent = true;
                self.learn(if fast {
                    "You sent the fast correction: quartermaster at hour 2, Mara at hour 3. The grain travels separately."
                } else {
                    "You sent the routine correction: quartermaster at hour 5, Mara at hour 6. The grain travels separately."
                }.into());
            }
            3 => {
                let evidence = if knows(&self.core, QUARTERMASTER, self.correction) {
                    if self.ration.is_some() {
                        "The witness's correction reached me at hour 5. I cancelled rationing, but completed transactions stand."
                    } else if knows(&self.core, QUARTERMASTER, self.report) {
                        "The witness's correction reached me at hour 2, before the driver's report at hour 3. I did not order rationing."
                    } else {
                        "The witness's correction says the grain is on the way. No other account has reached me. I have not ordered rationing."
                    }
                } else if knows(&self.core, QUARTERMASTER, self.report) {
                    "The driver reported the convoy stopped; the cause was unclear. I ordered rationing at hour 3. No correction has reached me."
                } else {
                    "No account of the convoy has reached me yet. I have no reason to order rationing."
                };
                let stock = if self.town.goods_arrived {
                    "Grain was received at hour 8 and entered stock."
                } else {
                    "No grain has been received at the storehouse. A message cannot add to stock."
                };
                self.learn(format!("Quartermaster: {evidence} {stock}"));
            }
            4 => self.learn(if self.town.completed_surcharges == 1 {
                "Merchant: I received the rationing order at hour 4 and completed one surcharge sale. That sale remains in my ledger; a later correction cannot undo it. I did not receive the driver's original account."
            } else {
                "Merchant: No rationing order has reached me. I have completed no surcharge sale."
            }.into()),
            5 => {
                let message = if self.accepted_explanation.is_some() {
                    "I accepted your explanation after receiving the witness's correction. That account says the grain is on the way. I have no storehouse delivery notice."
                } else if knows(&self.core, MARA, self.correction) {
                    "The witness's correction says the grain is on the way, not yet delivered. I have no storehouse delivery notice."
                } else if self.ration.is_some_and(|order| knows(&self.core, MARA, order)) {
                    "I received a rationing order. No correction has reached me; I do not know that the convoy resumed."
                } else {
                    "No convoy message has reached me. I do not know whether the grain is on its way."
                };
                let earlier = if self.declined_discussion.is_some() {
                    "You declined to discuss this earlier. "
                } else {
                    ""
                };
                let payment = if self.compensation.is_some() {
                    " I received your one restitution credit as town collector. Your balance is 0; collected balance is 1."
                } else {
                    ""
                };
                self.learn(format!("Mara: {earlier}{message}{payment}"));
            }
            6 => self.advance(),
            7 => {
                while self.time() < 8 {
                    self.advance();
                }
            }
            8 => {
                if knows(&self.core, MARA, self.correction) {
                    self.accepted_explanation = Some(change(
                        &mut self.core,
                        MARA,
                        self.correction,
                        "Mara accepted the explanation that the convoy resumed",
                        || {},
                    ));
                    self.learn("Mara: The witness's correction supports your explanation that the convoy resumed. I accept your explanation. I still have no storehouse delivery notice.".into());
                } else {
                    self.learn("Mara: I hear your explanation, but I have not received the witness's correction. I cannot accept it on your word alone.".into());
                }
            }
            9 => {
                self.declined_discussion = Some(self.core.observe(
                    MARA,
                    "Player declined to discuss the convoy's release".into(),
                ));
                self.learn("You declined to discuss the convoy's release with Mara for now. You can return with an explanation later.".into());
            }
            10 => {
                if knows(&self.core, MARA, self.correction) {
                    self.compensation = Some(change(
                        &mut self.core,
                        MARA,
                        self.correction,
                        "Mara received one restitution credit as town collector",
                        || {
                            self.player_credit -= 1;
                            self.collected_credit += 1;
                        },
                    ));
                    self.learn("Mara: I received your one restitution credit as town collector. Your balance is 0; collected balance is 1. This payment does not accept your explanation or reverse any completed transaction. I still have no storehouse delivery notice.".into());
                } else {
                    self.learn("Mara: I cannot accept compensation before my witness correction arrives. No payment was made. You still hold one restitution credit.".into());
                }
            }
            _ => unreachable!(),
        }
        0
    }

    fn learn(&mut self, text: String) {
        // Fixed encounters deduplicate repeat reading; visits create no Core work.
        if !self.journal.contains(&text) {
            self.journal.push(text.clone());
        }
        self.dialogue = text;
    }

    fn advance(&mut self) {
        let hour = self.time() + 1;
        self.core.advance_to(u64::from(hour)).unwrap();
        if hour == 3 {
            if !knows(&self.core, QUARTERMASTER, self.correction) {
                let decision = change(
                    &mut self.core,
                    QUARTERMASTER,
                    self.report,
                    "Rationing ordered",
                    || {
                        self.town.rationing = true;
                    },
                );
                self.core
                    .schedule(QUARTERMASTER, MERCHANT, decision, 4)
                    .unwrap();
                self.core
                    .schedule(QUARTERMASTER, MARA, decision, 5)
                    .unwrap();
                self.ration = Some(decision);
                self.timeline
                    .push("3: Quartermaster orders rationing from the driver's account.".into());
            } else {
                self.timeline.push(
                    "3: Quartermaster has both accounts and does not order rationing.".into(),
                );
            }
        }
        if hour == 4
            && let Some(decision) = self.ration
        {
            assert!(!knows(&self.core, MERCHANT, self.report));
            change(
                &mut self.core,
                MERCHANT,
                decision,
                "One surcharge sale completed",
                || {
                    self.town.completed_surcharges += 1;
                },
            );
            self.timeline.push(
                "4: Merchant acts on the rationing order, not the unseen driver's account.".into(),
            );
        }
        if hour == 5 {
            if self.town.rationing {
                change(
                    &mut self.core,
                    QUARTERMASTER,
                    self.correction,
                    "Rationing cancelled",
                    || {
                        self.town.rationing = false;
                    },
                );
                self.timeline
                    .push("5: Correction cancels the order, but the surcharge sale stands.".into());
            }
            self.timeline.push(format!(
                "5: Mara {}know the grain is on the way.",
                if knows(&self.core, MARA, self.correction) {
                    "does "
                } else {
                    "does not "
                }
            ));
        }
        if hour == 6 {
            self.timeline
                .push("6: Mara knows the grain is on the way; it has not arrived.".into());
        }
        if hour == 8 {
            let arrival = self
                .core
                .observe(QUARTERMASTER, "Grain received at the storehouse".into());
            change(
                &mut self.core,
                QUARTERMASTER,
                arrival,
                "Grain enters stock",
                || {
                    self.town.goods_arrived = true;
                },
            );
            self.timeline.push(format!(
                "8: Grain enters stock. Completed surcharge sales: {}.",
                self.town.completed_surcharges
            ));
        }
    }

    pub fn output(&self, field: u32) -> Option<String> {
        match field {
            0 => Some(self.dialogue.clone()),
            1 => Some(self.journal.join("\n")),
            2 => Some(format!(
                "Dropped trace entries: {}\n{:#?}",
                self.core.dropped_trace(),
                self.core.trace()
            )),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn player_encounters_reveal_received_evidence_not_remote_arrivals() {
        let mut scene = Settlement::new();
        let stop = scene.core.perspective(DRIVER).records()[0].id;
        let release = scene.core.perspective(WITNESS).records()[0].id;
        assert_eq!(scene.act(1), 0);
        for _ in 0..2 {
            scene.act(6);
        }
        scene.act(3);
        let before = (scene.output(0), scene.output(1));
        scene.act(6);
        assert_eq!((scene.output(0), scene.output(1)), before);
        assert_eq!(scene.town.completed_surcharges, 1);
        scene.act(4);
        assert!(scene.output(0).unwrap().contains("one surcharge sale"));
        scene.act(6);
        scene.act(3);
        assert!(scene.output(0).unwrap().contains("cancelled rationing"));
        scene.act(5);
        assert!(
            scene
                .output(0)
                .unwrap()
                .contains("No correction has reached me")
        );
        assert!(!scene.town.goods_arrived);
        assert!(knows(&scene.core, QUARTERMASTER, scene.report));
        assert!(knows(&scene.core, QUARTERMASTER, scene.correction));
        for recipient in [QUARTERMASTER, MERCHANT, MARA] {
            assert!(!knows(&scene.core, recipient, stop));
            assert!(!knows(&scene.core, recipient, release));
        }
        assert!(!knows(&scene.core, MERCHANT, scene.report));
        assert!(!knows(&scene.core, MERCHANT, scene.correction));
        assert!(!knows(&scene.core, MARA, scene.correction));
        for _ in 0..3 {
            scene.act(6);
        }
        scene.act(3);
        assert!(scene.output(0).unwrap().contains("entered stock"));
        assert_eq!(scene.town.completed_surcharges, 1);
        scene.act(5);
        assert!(knows(&scene.core, MARA, scene.correction));
        assert!(
            scene
                .output(0)
                .unwrap()
                .contains("no storehouse delivery notice")
        );
    }

    #[test]
    fn commands_are_bounded_reading_is_inert_and_reset_reopens_route_choice() {
        let mut scene = Settlement::new();
        let initial = (scene.output(0), scene.output(1), scene.output(2));
        for invalid in [6, 7, u32::MAX] {
            assert_eq!(scene.act(invalid), 1);
        }
        assert_eq!((scene.output(0), scene.output(1), scene.output(2)), initial);
        assert_eq!(scene.act(2), 0);
        for _ in 1..8 {
            assert_eq!(scene.act(6), 0);
        }
        let before = scene.output(2);
        for _ in 0..1000 {
            scene.act(3);
            scene.act(4);
            scene.act(5);
        }
        assert_eq!(scene.output(2), before);
        assert_eq!(scene.journal.len(), 4);
        assert_eq!(scene.act(1), 1);
        assert_eq!(scene.act(2), 1);
        assert_eq!(scene.act(6), 2);
        assert_eq!(scene.time(), 8);
        assert_eq!(scene.act(0), 0);
        assert_eq!((scene.output(0), scene.output(1), scene.output(2)), initial);
        assert_eq!(scene.time(), 1);
    }

    #[test]
    fn waiting_until_hour_eight_preserves_each_intermediate_effect_and_known_history() {
        for route in [1, 2] {
            for start in 1..8 {
                let mut hourly = Settlement::new();
                let mut waiting = Settlement::new();
                for scene in [&mut hourly, &mut waiting] {
                    assert_eq!(scene.act(route), 0);
                    for _ in 1..start {
                        assert_eq!(scene.act(6), 0);
                    }
                    for visit in [3, 4, 5] {
                        assert_eq!(scene.act(visit), 0);
                    }
                }
                let learned = (waiting.output(0), waiting.output(1));
                while hourly.time() < 8 {
                    assert_eq!(hourly.act(6), 0);
                }
                assert_eq!(waiting.act(7), 0);
                assert_eq!(waiting.time(), 8);
                assert_eq!((waiting.output(0), waiting.output(1)), learned);
                assert_eq!(waiting.output(2), hourly.output(2));
                assert_eq!(waiting.timeline, hourly.timeline);
                assert_eq!(waiting.town, hourly.town);
                assert_eq!(waiting.town.completed_surcharges, u32::from(route == 1));
                assert!(waiting.town.goods_arrived);
                assert!(!waiting.town.rationing);
                assert!(!waiting.enabled(7));
                let before = waiting.output(2);
                assert_eq!(waiting.act(7), 2);
                assert_eq!(waiting.output(2), before);
            }
        }
    }

    #[test]
    fn mara_accepts_an_explanation_once_only_after_her_own_correction_arrives() {
        for (route, arrival) in [(1, 6), (2, 3)] {
            let mut scene = Settlement::new();
            assert_eq!(scene.act(route), 0);
            assert_eq!(scene.act(8), 0);
            assert!(
                scene
                    .output(0)
                    .unwrap()
                    .contains("cannot accept it on your word alone")
            );
            let refused = scene.output(1).unwrap();
            let before = scene.output(2);
            for _ in 0..10 {
                assert_eq!(scene.act(8), 0);
            }
            assert_eq!(scene.output(1).unwrap(), refused);
            assert_eq!(scene.output(2), before);
            while scene.time() < arrival - 1 {
                assert_eq!(scene.act(6), 0);
            }
            assert!(scene.enabled(8));
            assert_eq!(scene.act(8), 0);
            assert!(scene.accepted_explanation.is_none());
            let known = (scene.output(0), scene.output(1));
            assert_eq!(scene.act(6), 0);
            assert_eq!((scene.output(0), scene.output(1)), known);
            assert!(
                scene.enabled(8),
                "receipt does not expose acknowledgement remotely"
            );
            assert!(scene.accepted_explanation.is_none());
            assert_eq!(scene.act(8), 0);
            assert!(!scene.enabled(8));
            let record_id = scene.accepted_explanation.unwrap();
            let record = scene.core.record(record_id).unwrap();
            assert_eq!(record.source, MARA);
            assert_eq!(record.time, u64::from(arrival));
            let deedwake_core::Content::ConfirmedOutcome { action, .. } = &record.content else {
                panic!("acceptance must be a confirmed outcome");
            };
            let action = scene.core.action(*action).unwrap();
            assert_eq!(action.actor, MARA);
            assert_eq!(action.proposal.causes, vec![scene.correction]);
            assert_eq!(action.status, deedwake_core::Status::Confirmed(record_id));
            assert!(!scene.town.goods_arrived);
            assert_eq!(scene.town.completed_surcharges, u32::from(route == 1));
            let before = (scene.output(0), scene.output(1), scene.output(2));
            assert_eq!(scene.act(8), 1);
            assert_eq!((scene.output(0), scene.output(1), scene.output(2)), before);
            assert_eq!(scene.act(7), 0);
            assert_eq!(scene.act(5), 0);
            assert!(
                scene
                    .output(0)
                    .unwrap()
                    .contains("I accepted your explanation")
            );
            assert!(
                scene
                    .output(0)
                    .unwrap()
                    .contains("no storehouse delivery notice")
            );
            assert!(scene.output(1).unwrap().contains(&refused));
            assert_eq!(scene.act(0), 0);
            assert!(scene.accepted_explanation.is_none());
            assert!(scene.enabled(8));
        }
    }

    #[test]
    fn only_an_explicit_decline_becomes_maras_memory_and_later_acceptance_keeps_it() {
        for route in [1, 2] {
            let mut scene = Settlement::new();
            assert!(scene.declined_discussion.is_none());
            assert_eq!(scene.act(route), 0);
            let town = scene.town;
            assert_eq!(scene.act(9), 0);
            assert_eq!(scene.time(), 1);
            assert_eq!(scene.town, town);
            let refusal = scene.declined_discussion.unwrap();
            let record = scene.core.record(refusal).unwrap();
            assert_eq!(record.source, MARA);
            assert_eq!(record.time, 1);
            assert!(
                matches!(&record.content, deedwake_core::Content::Observation(text) if text == "Player declined to discuss the convoy's release")
            );
            assert!(knows(&scene.core, MARA, refusal));
            for other in [QUARTERMASTER, MERCHANT, WITNESS, DRIVER] {
                assert!(!knows(&scene.core, other, refusal));
            }
            assert!(!scene.enabled(9));
            assert!(scene.enabled(8));
            let before = (scene.output(0), scene.output(1), scene.output(2));
            assert_eq!(scene.act(9), 1);
            assert_eq!((scene.output(0), scene.output(1), scene.output(2)), before);
            assert_eq!(scene.act(8), 0);
            assert!(scene.accepted_explanation.is_none());
            assert_eq!(scene.act(7), 0);
            assert_eq!(scene.act(5), 0);
            assert!(
                scene
                    .output(0)
                    .unwrap()
                    .contains("You declined to discuss this earlier")
            );
            assert!(scene.enabled(8));
            assert_eq!(scene.act(8), 0);
            let accepted = scene.accepted_explanation.unwrap();
            assert!(knows(&scene.core, MARA, refusal));
            let perspective = scene.core.perspective(MARA);
            let position = |id| {
                perspective
                    .records()
                    .iter()
                    .position(|record| record.id == id)
                    .unwrap()
            };
            assert!(position(refusal) < position(accepted));
            assert_eq!(scene.act(5), 0);
            let recall = scene.output(0).unwrap();
            assert!(recall.contains("You declined to discuss this earlier"));
            assert!(recall.contains("I accepted your explanation"));
            assert!(recall.contains("no storehouse delivery notice"));
            assert_eq!(scene.town.completed_surcharges, u32::from(route == 1));
            assert_eq!(scene.act(0), 0);
            assert!(scene.declined_discussion.is_none());
            assert!(scene.enabled(9));
        }
        let mut unselected = Settlement::new();
        for action in [2, 7, 8] {
            assert_eq!(unselected.act(action), 0);
        }
        assert!(unselected.declined_discussion.is_none());
        let before = (
            unselected.output(0),
            unselected.output(1),
            unselected.output(2),
        );
        assert_eq!(unselected.act(9), 1);
        assert_eq!(
            (
                unselected.output(0),
                unselected.output(1),
                unselected.output(2)
            ),
            before
        );
        assert_eq!(unselected.act(5), 0);
        assert!(
            !unselected
                .output(0)
                .unwrap()
                .contains("declined to discuss")
        );
        assert!(!unselected.core.perspective(MARA).records().iter().any(|record| matches!(&record.content, deedwake_core::Content::Observation(text) if text == "Player declined to discuss the convoy's release")));
    }
    #[test]
    fn compensation_transfers_once_from_current_funds_and_received_evidence() {
        for route in [1, 2] {
            let mut scene = Settlement::new();
            assert_eq!((scene.player_credit, scene.collected_credit), (1, 0));
            let trace = scene.output(2);
            assert_eq!(scene.act(10), 0);
            assert_eq!(scene.output(2), trace);
            assert!(scene.compensation.is_none());
            assert_eq!(scene.act(route), 0);
            while scene.time() < if route == 1 { 5 } else { 2 } {
                scene.act(6);
            }
            // The quartermaster's receipt cannot authorize Mara's payment.
            assert_eq!(scene.act(10), 0);
            assert!(scene.compensation.is_none());
            scene.act(6);
            let at = scene.time();
            assert!(scene.enabled(10));
            scene.player_credit = 0;
            let before = (scene.output(0), scene.output(1), scene.output(2));
            assert_eq!(scene.act(10), 1);
            assert_eq!((scene.output(0), scene.output(1), scene.output(2)), before);
            assert!(scene.compensation.is_none());
            assert_eq!(scene.collected_credit, 0);
            scene.player_credit = 1;
            scene.act(9);
            assert_eq!(scene.act(10), 0);
            assert_eq!(scene.time(), at);
            assert_eq!((scene.player_credit, scene.collected_credit), (0, 1));
            assert!(scene.accepted_explanation.is_none());
            let receipt = scene.compensation.unwrap();
            let view = scene.core.perspective(MARA);
            let record = view.records().iter().find(|r| r.id == receipt).unwrap();
            assert_eq!(record.source, MARA);
            assert_eq!(record.time, u64::from(at));
            let deedwake_core::Content::ConfirmedOutcome { action, .. } = &record.content else {
                panic!("payment must be a confirmed outcome");
            };
            let action = scene.core.action(*action).unwrap();
            assert_eq!(action.actor, MARA);
            assert_eq!(action.proposal.causes, vec![scene.correction]);
            assert_eq!(action.status, deedwake_core::Status::Confirmed(receipt));
            for other in [DRIVER, WITNESS, QUARTERMASTER, MERCHANT] {
                assert!(!knows(&scene.core, other, receipt));
            }
            scene.player_credit = 1; // Even replenished funds cannot pay twice.
            let before = (scene.output(0), scene.output(1), scene.output(2));
            assert_eq!(scene.act(10), 1);
            assert_eq!((scene.output(0), scene.output(1), scene.output(2)), before);
            scene.player_credit = 0;
            let limits = deedwake_core::SnapshotLimits::default();
            scene.core =
                Core::from_snapshot(scene.core.snapshot(&limits).unwrap(), &limits).unwrap();
            assert_eq!((scene.player_credit, scene.collected_credit), (0, 1));
            scene.act(8);
            scene.act(5);
            let recall = scene.output(0).unwrap();
            assert!(recall.contains("declined to discuss this earlier"));
            assert!(recall.contains("accepted your explanation"));
            assert!(recall.contains("received your one restitution credit"));
            assert!(recall.contains("no storehouse delivery notice"));
            scene.act(7);
            assert_eq!(scene.town.completed_surcharges, u32::from(route == 1));
            assert!(scene.town.goods_arrived);
            scene.act(0);
            assert_eq!((scene.player_credit, scene.collected_credit), (1, 0));
            assert!(scene.compensation.is_none());
            assert!(scene.enabled(10));
        }
    }
}
