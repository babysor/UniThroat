//! Exercise the browser's raw BODY entry point and both packet clocks directly.
use rust_ut_clean::wasm_abi::*;
use std::alloc::{GlobalAlloc, Layout, System};
use std::mem::MaybeUninit;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Count;
static ALLOCATED: AtomicUsize = AtomicUsize::new(0);
unsafe impl GlobalAlloc for Count {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        ALLOCATED.fetch_add(layout.size(), Ordering::Relaxed);
        System.alloc(layout)
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout)
    }
}
#[global_allocator]
static ALLOCATOR: Count = Count;

#[test]
fn browser_streaming_no_heap() {
    let abi: serde_json::Value = serde_json::from_str(include_str!("fixtures/abi.json")).unwrap();
    let planes = include_bytes!("fixtures/planes.bin");
    let read = |key: &str| &planes[abi["planes"][key]["byte_offset"].as_u64().unwrap() as usize..];
    let glot: [f32; 25] = std::array::from_fn(|i| f32::from_le_bytes(read("GLOT").as_chunks().0[i]));
    let prop: [f64; 9] = std::array::from_fn(|i| f64::from_le_bytes(read("PROP").as_chunks().0[i]));
    let ctrl: [f32; 136] = std::array::from_fn(|i| f32::from_le_bytes(read("CTRL").as_chunks().0[i]));
    let k = glot[22];
    let body = [17.012*k, 0.5, k, 2016.,1191.,0.8,1.,0.035,0.22,0.98,0.66,61.,1.75,
                0.8,1.05,1.035,0.055,0.055,0.35,0.1,0.063,0.045,654.,0.77,10434.,0.5,
                4.5e-5,2674.,6e-5,657.,1.5,2324.,0.79,0.79,0.61,0.5,0.,0.,0.74,
                2.5,1.25,2078.,1.5,0.86,0.9,0.75,24.5,0.4,0.4];
    for (bit, hop) in [(TICK_64K, 320), (0, 480)] {
        let mut engine = MaybeUninit::<Engine>::uninit();
        let ptr = engine.as_mut_ptr();
        let mut pcm = [0.; 128];
        let mut frame = [0.; TELEMETRY];
        let flags = 1 | bit | CONSISTENT_AREA_KINETIC_LOSS;
        let before = ALLOCATED.load(Ordering::Relaxed);
        unsafe {
            assert_eq!(ut_clean_init_with_motion_pole(ptr, &body, &glot, &prop, flags, 0., 1, 0.), 0);
            for i in 0..40 {
                let mut packet = [0.; 1754];
                let rows = (i * 256usize % hop + 256).div_ceil(hop) + 1;
                for row in packet[..136*rows].chunks_exact_mut(136) {
                    row.copy_from_slice(&ctrl);
                }
                assert_eq!(ut_clean_render_block(ptr, packet.as_ptr(), pcm.as_mut_ptr(), pcm.len(), &mut frame), 0);
                assert!(pcm.iter().all(|x| x.is_finite()));
            }
        }
        assert_eq!(ALLOCATED.load(Ordering::Relaxed) - before, 0);
        assert_eq!((frame[38], frame[39]), (k, 0.5));
    }
}
