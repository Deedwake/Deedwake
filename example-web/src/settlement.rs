//! Additive settlement capability; the existing convoy ABI and modes are separate.
use crate::settlement_scene::Settlement;
use std::cell::RefCell;

struct Bridge {
    scene: Settlement,
    output: [Vec<u8>; 3],
}
impl Bridge {
    fn new() -> Self {
        let mut bridge = Self {
            scene: Settlement::new(),
            output: std::array::from_fn(|_| Vec::new()),
        };
        bridge.refresh();
        bridge
    }
    fn refresh(&mut self) {
        self.output =
            std::array::from_fn(|field| self.scene.output(field as u32).unwrap().into_bytes());
    }
}
thread_local! { static BRIDGE: RefCell<Bridge> = RefCell::new(Bridge::new()); }

#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_version() -> u32 {
    1
}
#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_init() -> u32 {
    BRIDGE.with(|bridge| *bridge.borrow_mut() = Bridge::new());
    0
}
#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_act(action: u32) -> u32 {
    BRIDGE.with(|bridge| {
        let mut bridge = bridge.borrow_mut();
        let result = bridge.scene.act(action);
        if result == 0 {
            bridge.refresh();
        }
        result
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_time() -> u32 {
    BRIDGE.with(|bridge| bridge.borrow().scene.time())
}
#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_enabled(action: u32) -> u32 {
    BRIDGE.with(|bridge| u32::from(bridge.borrow().scene.enabled(action)))
}
#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_len(field: u32) -> u32 {
    BRIDGE.with(|bridge| {
        bridge
            .borrow()
            .output
            .get(field as usize)
            .map_or(u32::MAX, |text| text.len() as u32)
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dw_settlement_byte(field: u32, index: u32) -> u32 {
    BRIDGE.with(|bridge| {
        bridge
            .borrow()
            .output
            .get(field as usize)
            .and_then(|text| text.get(index as usize))
            .map_or(256, |byte| u32::from(*byte))
    })
}
