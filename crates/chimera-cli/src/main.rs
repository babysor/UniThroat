//! `chimera`: offline renders to WAV, speech diagnostics and table calibration over the CHIMERA
//! engine. Ports of the TypeScript tools (`tools/render-*.ts`, `speech-diagnostics.ts`,
//! `calibrate-*.ts`) with their arguments, defaults and printed summaries. Spectrograms of the
//! WAVs: `bun tools/spectrogram.ts in.wav out.png [title] [maxFreq] [windowMs]`.

mod calibrate;
mod compare;
mod diagnose;
mod js;
mod render;
mod wav;

use chimera::anatomy::human::{BODY_CHILD, BODY_FEMALE, BODY_MALE, BodyMix, HumanBody};
use chimera::phonetics::syllables::Lang;
use std::process::ExitCode;

const USAGE: &str = "\
usage: chimera <command> [args] [--float]

  render speech  <out> [\"ipa / ipa\"] [male|female|child]
  render text    <out> [\"English text.\"] [male|female|child] [--phones] [--profile file.json|preset:name]
                 [--conformer [path]] [--semantic [path]] [--no-cavity] [--emotion neutral|happy|angry|sad|surprise]
                 [--emotion-intensity 0.0..1.5]
  render texts   <jobs.json> <outdir> [--phones] [--jobs n] [--profile file.json|preset:name]
  render daemon  [--jobs n]  (stdin JSON protocol: persistent G2P + cached speech plans)
  render turkish <out> [\"Türkçe metin.\"] [male|female|child]
  render finnish <out> [\"Suomenkielinen teksti.\"] [male|female|child]
  render song    [outdir] [male|female|child]
  render notes   <in.json> <out> [male|female|child] [--artic tracks.json] [--tele voice.tele]
                 (melody file; midi <= 0 is a rest; \"lang\": \"tr\" or \"fi\" reads Latin-script lyrics as Turkish or Finnish;
                 --artic also writes the articulators at 100 Hz)
  render beatbox [outdir] [preset name | pattern] [male|female|child] [bpm] [bars]
  render creature [creatureId] [outdir]
  render creature-call <species> <call-id|melody:name> <out> [--gain 1.0] [--tail 0.4] [--bpm 100] [--key-shift 0] [--bio-cavity [path]]
  render vowels  [male|female|child] [out]
  list creatures [--json]
  syllables      \"lyrics\" [en|tr|fi]  (what the language front ends read: one JSON syllable per sung
                 note; tr/fi read Latin script as Turkish or Finnish)
  diagnose       [outdir]
  compare csd    [csd-dir] [outdir] [--songs a|b|all|en001a,…] [--body female] [--jobs n]
                 [--against earlier/score.json]  (score.json: distance to the singer, and the verdict)
  calibrate vowels     [male|female|child|all] [--missing] [--out file]
                       (--missing: fit only vowels the table lacks; existing entries stay untouched)
  calibrate consonants [--out file]
  calibrate speaker    <profile.json> <targets.json> [--body male|female|child] [--reg 0.004] [--out file]

Output names are stems (<out>.wav). --float writes 32-bit float WAVs instead of 16-bit PCM.
Calibration writes the tables the engine embeds, in crates/chimera/src/phonetics/.";

/// The output rate of every render.
pub const FS: f64 = 48000.0;

fn has_data_marker(dir: &std::path::Path) -> bool {
    dir.join("web").join("public").join("data").join("cmudict.txt.gz").is_file()
}

fn find_root_from(start: &std::path::Path) -> Option<std::path::PathBuf> {
    for ancestor in start.ancestors() {
        if has_data_marker(ancestor) {
            return Some(ancestor.to_path_buf());
        }
    }
    None
}

fn resolve_repo_root_with(
    env_root: Option<&std::ffi::OsStr>,
    exe_path: Option<&std::path::Path>,
    cwd: Option<&std::path::Path>,
    manifest_dir: &std::path::Path,
) -> std::path::PathBuf {
    if let Some(raw) = env_root.filter(|v| !v.is_empty()) {
        return std::path::PathBuf::from(raw);
    }
    if let Some(exe) = exe_path {
        let start = exe.parent().unwrap_or(exe);
        if let Some(found) = find_root_from(start) {
            return found;
        }
    }
    if let Some(dir) = cwd {
        if let Some(found) = find_root_from(dir) {
            return found;
        }
    }
    manifest_dir.join("..").join("..")
}

fn repo_root() -> &'static std::path::Path {
    static ROOT: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();
    ROOT.get_or_init(|| {
        let env_root = std::env::var_os("CHIMERA_ROOT");
        let exe = std::env::current_exe().ok();
        let cwd = std::env::current_dir().ok();
        resolve_repo_root_with(
            env_root.as_deref(),
            exe.as_deref(),
            cwd.as_deref(),
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")),
        )
    })
}

/// The repository root (data files and the generated tables are found from here).
///
/// Resolution order (cached once per process):
/// 1. `CHIMERA_ROOT` environment variable
/// 2. Ancestors of the running executable containing `web/public/data/cmudict.txt.gz`
/// 3. Current working directory and its ancestors containing `web/public/data/cmudict.txt.gz`
/// 4. Compile-time `CARGO_MANIFEST_DIR/../..` fallback
pub fn repo_path(rel: &str) -> String {
    let mut p = repo_root().to_path_buf();
    for part in rel.split('/') {
        if !part.is_empty() {
            p.push(part);
        }
    }
    p.to_string_lossy().into_owned()
}

/// Options shared by every command.
pub struct Ctx {
    /// write 32-bit float WAVs
    pub float: bool,
}

impl Ctx {
    pub fn write_wav(&self, path: &str, x: &[f32]) -> Result<(), String> {
        wav::write(path, x, FS as u32, self.float).map_err(|e| format!("{path}: {e}"))
    }
}

/// The body for a name (`male`, `female`, `child`).
pub fn body(name: &str) -> Result<HumanBody, String> {
    match name {
        "male" => Ok(BODY_MALE),
        "female" => Ok(BODY_FEMALE),
        "child" => Ok(BODY_CHILD),
        _ => Err(format!("unknown body {name:?}; have male, female, child")),
    }
}

/// The app's body mix for a body preset (female 0..1, child 0..1), as `src/ui/body.ts` PRESETS.
pub fn body_mix(name: &str) -> Result<BodyMix, String> {
    match name {
        "male" => Ok(BodyMix::new(0.0, 0.0)),
        "female" => Ok(BodyMix::new(1.0, 0.0)),
        "child" => Ok(BodyMix::new(0.0, 1.0)),
        _ => Err(format!("unknown body {name:?}; have male, female, child")),
    }
}

/// `<out>.wav` for an output stem (a trailing `.wav` is accepted too).
pub fn wav_name(stem: &str) -> String {
    format!("{}.wav", stem.strip_suffix(".wav").unwrap_or(stem))
}

pub fn peak(x: &[f32]) -> f64 {
    x.iter()
        .fold(0.0f64, |p, &v| chimera::math::js_max(p, (v as f64).abs()))
}

/// Positional argument `i`, or a default.
pub fn arg<'a>(a: &'a [String], i: usize, default: &'a str) -> &'a str {
    a.get(i).map(String::as_str).unwrap_or(default)
}

fn run(args: Vec<String>) -> Result<(), String> {
    let float = args.iter().any(|a| a == "--float");
    let args: Vec<String> = args.into_iter().filter(|a| a != "--float").collect();
    let ctx = Ctx { float };
    let cmd: Vec<&str> = args.iter().take(2).map(String::as_str).collect();
    match cmd.as_slice() {
        ["render", kind, ..] => {
            let rest = &args[2..];
            match *kind {
                "speech" => render::speech(&ctx, rest),
                "text" => render::text(&ctx, rest),
                "texts" => render::texts(&ctx, rest),
                "daemon" => render::daemon(&ctx, rest),
                "turkish" => render::turkish(&ctx, rest),
                "finnish" => render::finnish(&ctx, rest),
                "song" => render::song(&ctx, rest),
                "notes" => render::notes(&ctx, rest),
                "beatbox" => render::beatbox(&ctx, rest),
                "creature" => render::creature(&ctx, rest),
                "creature-call" => render::creature_call(&ctx, rest),
                "vowels" => render::vowels(&ctx, rest),
                _ => Err(format!("unknown render kind {kind:?}\n\n{USAGE}")),
            }
        }
        ["list", "creatures", ..] => render::list_creatures(&args[2..]),
        ["compare", "csd", ..] => compare::csd(&ctx, &args[2..]),
        ["diagnose", ..] => diagnose::run(&ctx, &args[1..]),
        ["syllables", text] => {
            let lang = match args.get(2).map(String::as_str) {
                None | Some("en") => Lang::En,
                Some("tr") => Lang::Tr,
                Some("fi") => Lang::Fi,
                Some(l) => return Err(format!("no front end for {l}: en, tr or fi")),
            };
            render::sung_lyrics(text, lang).and_then(|s| serde_json::to_string(&s).map_err(|e| e.to_string())).map(|j| println!("{j}"))
        }
        ["calibrate", "vowels", ..] => calibrate::vowels(&args[2..]),
        ["calibrate", "consonants", ..] => calibrate::consonants(&args[2..]),
        ["calibrate", "speaker", ..] => calibrate::speaker(&args[2..]),
        ["--version" | "-V", ..] => {
            println!("chimera {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        ["help" | "--help" | "-h", ..] => {
            println!("{USAGE}");
            Ok(())
        }
        _ => Err(USAGE.to_string()),
    }
}

fn main() -> ExitCode {
    match run(std::env::args().skip(1).collect()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsStr;

    fn mk_fake_repo(base: &std::path::Path) -> std::path::PathBuf {
        let data = base.join("web").join("public").join("data");
        std::fs::create_dir_all(&data).unwrap();
        std::fs::write(data.join("cmudict.txt.gz"), b"stub").unwrap();
        base.to_path_buf()
    }

    #[test]
    fn resolves_env_exe_cwd_and_spaces() {
        let tmp = std::env::temp_dir().join(format!(
            "chimera root test {}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&tmp);
        let repo = mk_fake_repo(&tmp.join("UniThroat"));
        let bin = repo.join("target").join("release").join("chimera");
        std::fs::create_dir_all(bin.parent().unwrap()).unwrap();
        let unrelated = tmp.join("other dir");
        std::fs::create_dir_all(&unrelated).unwrap();

        // 1. Explicit CHIMERA_ROOT takes precedence.
        let r_env = resolve_repo_root_with(
            Some(OsStr::new(&repo)),
            Some(&unrelated.join("chimera")),
            Some(&unrelated),
            std::path::Path::new("/nonexistent/crates/chimera-cli"),
        );
        assert_eq!(r_env, repo);

        // 2. Relocated exe inside repo finds root even from unrelated cwd (ComfyUI case).
        let r_exe = resolve_repo_root_with(
            None,
            Some(&bin),
            Some(&unrelated),
            std::path::Path::new("/nonexistent/crates/chimera-cli"),
        );
        assert_eq!(r_exe, repo);

        // 3. Relocated exe outside repo finds root via cwd ancestors.
        let sub = repo.join("examples");
        std::fs::create_dir_all(&sub).unwrap();
        let r_cwd = resolve_repo_root_with(
            None,
            Some(&unrelated.join("chimera")),
            Some(&sub),
            std::path::Path::new("/nonexistent/crates/chimera-cli"),
        );
        assert_eq!(r_cwd, repo);

        // 4. Fallback to compile-time manifest dir when no marker found.
        let r_fb = resolve_repo_root_with(
            None,
            Some(&unrelated.join("chimera")),
            Some(&unrelated),
            std::path::Path::new("/build/crates/chimera-cli"),
        );
        assert_eq!(r_fb, std::path::Path::new("/build/crates/chimera-cli/../.."));

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
