use tree::N;

// Packed FIX acoustic parameters in wire order. Native split and transfer slots are checked on input.
pub struct Fixed {
    pub dx: [R; N],
    pub area: [R; N],
    pub attached: [R; N],
    pub neck: [R; N],
    pub aperture: [R; N],
    pub mi: [R; N],
    pub wi: [R; N],
    pub kw: [R; N],
    pub mu: [R; N],
    pub skin: [R; N],
    pub th: [R; N],
    pub tl: [R; N],
    pub bands: [R; 72],
    pub gi: [R; 2],
    pub cv: [R; 2],
    pub elastic: [R; 2],
    pub k: R,
    pub duct: R,
    pub slit: R,
    pub baffle: R,
    pub ui: R,
    pub uw: R,
    pub uk: R,
    pub ah: R,
    pub al: R,
    pub va: R,
    pub vis: R,
    pub rex: R,
    pub la: R,
    pub hp: R,
    pub npole: R,
    pub shut: R,
    pub pole: R,
    pub vortex: R,
    pub diss: R,
}

impl Fixed {
    pub fn from_packed(words: &[R; FIX], zero_mid_notches: bool) -> Self {
        fn take<const K: usize>(a: &mut &[R]) -> [R; K] {
            let (head, tail) = a.split_at(K);
            *a = tail;
            head.try_into().unwrap()
        }
        let a = &mut &words[..];
        let dx = take(a);
        let area = take(a);
        *a = &a[N..]; // split
        let mut c = Self {
            dx,
            area,
            attached: take(a),
            neck: take(a),
            aperture: take(a),
            mi: take(a),
            wi: take(a),
            kw: take(a),
            mu: take(a),
            skin: take(a),
            th: take(a),
            tl: take(a),
            bands: take(a),
            gi: take(a),
            cv: take(a),
            elastic: take(a),
            k: take::<2>(a)[1], // transfer, k
            duct: take::<1>(a)[0],
            slit: take::<1>(a)[0],
            baffle: take::<1>(a)[0],
            ui: take::<1>(a)[0],
            uw: take::<1>(a)[0],
            uk: take::<1>(a)[0],
            ah: take::<1>(a)[0],
            al: take::<1>(a)[0],
            va: take::<1>(a)[0],
            vis: take::<1>(a)[0],
            rex: take::<1>(a)[0],
            la: take::<1>(a)[0],
            hp: take::<1>(a)[0],
            npole: take::<1>(a)[0],
            shut: take::<1>(a)[0],
            pole: take::<1>(a)[0],
            vortex: take::<1>(a)[0],
            diss: take::<1>(a)[0],
        };
        assert!(a.is_empty());
        if zero_mid_notches {
            // BODY.buccal controls both the port and the neighbor mask.
            c.attached[85] = 0.;
            c.aperture[85] = 0.;
            c.bands[..36].fill(0.); // mod0_b2_scale, leave b3 intact
        }
        c
    }
}
