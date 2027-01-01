import page from "./room.html?raw";
import css from "./night.css?inline";
import wasm from "../wasm/chimera.wasm?url";
import { render, fit, alternatives, describe, example, rate, type Clip } from "./voice.ts";

type PetLang = "en" | "zh" | "ja";

interface PetCopy {
  htmlLang: string;
  docTitle: string;
  phaseInit: string;
  titleInit: string;
  storyInitHtml: string;
  unsure: string;
  listenInit: string;
  mine: string;
  shareIssue: string;
  shareStar: string;
  footnote: string;
  singing: string;
  phaseMelody: (i: number) => string;
  phaseRefDemo: string;
  phaseRefMine: string;
  titleVoice: (letter: string) => string;
  titleRef: string;
  storyMelody: string;
  storyRef: string;
  phaseDoneDemo: string;
  phaseDoneMine: (used: number) => string;
  titleChoose: string;
  storyChoose: string;
  listenAgain: string;
  preparing: string;
  phaseLocal: string;
  phaseDemo: string;
  storyRehearsing: string;
  phaseError: string;
  titleError: string;
  listenDemo: string;
  listenRetry: string;
  phaseRevealDemo: string;
  phaseRevealMine: string;
  titleReveal: (letter: string) => string;
  revealHit: string;
  revealUnsure: string;
  revealMiss: (letter: string) => string;
  revealCaveat: string;
  listenShuffle: string;
  errLoad: string;
  errTooLarge: string;
  errTooMany: string;
  errNoSignal: string;
  errNoMatch: string;
  errDecode: string;
}

const COPY: Record<PetLang, PetCopy> = {
  en: {
    htmlLang: "en",
    docTitle: "Would you recognize your cat? · UniThroat",
    phaseInit: "CAT LISTENING TEST　/　01",
    titleInit: "Would you recognize it?",
    storyInitHtml: "One meow at the door and you know it’s yours.<br>What if it sings a tune it’s never heard?",
    unsure: "Can’t tell",
    listenInit: "▶　Listen & guess",
    mine: "Try my own cat　↗",
    shareIssue: "Share this blind test on #1046 ↗",
    shareStar: "★ Star on GitHub",
    footnote: "Demo meow is physically synthesized. Pick 1–5 short clips of your own cat; audio never leaves your device.",
    singing: "Singing…",
    phaseMelody: (i) => `SAME MELODY　/　${i} OF 3`,
    phaseRefDemo: "SYNTHETIC DEMO　/　REFERENCE",
    phaseRefMine: "YOUR CLIP　/　REFERENCE",
    titleVoice: (letter) => `Voice ${letter}`,
    titleRef: "Remember this meow.",
    storyMelody: "Out of A, B, and C, which one sounds most like that cat?",
    storyRef: "You’ll hear three voices sing the same melody, then pick one.",
    phaseDoneDemo: "SYNTHETIC DEMO　/　YOUR PICK",
    phaseDoneMine: (used) => `YOUR CLIPS　/　${used} USED`,
    titleChoose: "Which voice was it?",
    storyChoose: "Which one sounded most like that cat? Go with your first instinct.",
    listenAgain: "▶　Listen again",
    preparing: "Preparing…",
    phaseLocal: "ON-DEVICE ONLY",
    phaseDemo: "SYNTHETIC DEMO",
    storyRehearsing: "Rehearsing the same melody with three physical cat throats.",
    phaseError: "CAT LISTENING TEST",
    titleError: "Try another clip.",
    listenDemo: "▶　Try synthetic demo",
    listenRetry: "▶　Replay",
    phaseRevealDemo: "SYNTHETIC DEMO　/　REVEAL",
    phaseRevealMine: "YOUR CLIPS　/　REVEAL",
    titleReveal: (letter) => `The fitted voice was ${letter}.`,
    revealHit: "You nailed it. ",
    revealUnsure: "“Can’t tell” is a useful result too. ",
    revealMiss: (letter) => `You picked ${letter}. `,
    revealCaveat: "This round only compares the fitted profile against two timbre variants—it does not prove individual cat recognition.",
    listenShuffle: "▶　Shuffle & try again",
    errLoad: "Could not load the cat voice engine. Please try again.",
    errTooLarge: "Please pick clips smaller than 12 MB.",
    errTooMany: "You can select up to 5 clips at once.",
    errNoSignal: "Couldn’t hear a clear meow. Try a clean clip of a single cat without speech or background music.",
    errNoMatch: "Could not fit a stable cat voice from that clip. Please try another recording.",
    errDecode: "Could not read that audio file. Please try a short WAV or MP3 clip.",
  },
  zh: {
    htmlLang: "zh-CN",
    docTitle: "你听得出是它吗？ · UniThroat",
    phaseInit: "猫声盲听实验　/　01",
    titleInit: "你听得出是它吗？",
    storyInitHtml: "平时它在门口叫一声，你就知道是它。<br>换成一首它从没唱过的歌呢？",
    unsure: "听不出",
    listenInit: "▶　听一声，再猜猜",
    mine: "换我家的猫　↗",
    shareIssue: "分享这轮盲听结果到 #1046 ↗",
    shareStar: "★ 给项目点个 Star",
    footnote: "示例猫声由物理模型合成。可选 1–5 段自家猫的短叫声，录音只在本机处理。",
    singing: "正在唱…",
    phaseMelody: (i) => `同一段旋律　/　${i} OF 3`,
    phaseRefDemo: "合成示例　/　先听一声",
    phaseRefMine: "你的录音　/　先听一声",
    titleVoice: (letter) => `第 ${letter} 声`,
    titleRef: "记住这一声。",
    storyMelody: "A、B、C 里，哪一声最像刚才那只猫？",
    storyRef: "接下来听三遍同一段旋律，最后再选。",
    phaseDoneDemo: "合成示例　/　听完了",
    phaseDoneMine: (used) => `你的录音　/　采用 ${used} 段`,
    titleChoose: "你选哪一声？",
    storyChoose: "哪一声最像刚才那只猫？凭第一感觉选就好。",
    listenAgain: "▶　再听一遍",
    preparing: "正在准备…",
    phaseLocal: "只在本机处理",
    phaseDemo: "合成示例",
    storyRehearsing: "正在给三副猫嗓子排练同一段旋律。",
    phaseError: "猫声盲听实验",
    titleError: "再听听看。",
    listenDemo: "▶　听合成示例",
    listenRetry: "▶　重新听",
    phaseRevealDemo: "合成示例　/　揭晓",
    phaseRevealMine: "你的录音　/　揭晓",
    titleReveal: (letter) => `拟合的是 ${letter} 声。`,
    revealHit: "你选中了。",
    revealUnsure: "听不出来也很有用。",
    revealMiss: (letter) => `你选的是 ${letter} 声。`,
    revealCaveat: "这轮只比较模型拟合和两种音色变化，还不能证明能认出某一只猫。",
    listenShuffle: "▶　打乱顺序再听",
    errLoad: "猫声引擎没能加载，请重试。",
    errTooLarge: "请选小于 12 MB 的短录音。",
    errTooMany: "一次最多选 5 段录音。",
    errNoSignal: "没听清。换一段单只猫的叫声试试，尽量避开说话声和音乐。",
    errNoMatch: "这次没能匹配到稳定的猫声，请再试一段。",
    errDecode: "无法读取声音，请换一段短的 WAV 或 MP3 录音试试。",
  },
  ja: {
    htmlLang: "ja",
    docTitle: "うちの猫だとわかる？ · UniThroat",
    phaseInit: "猫声ブラインド実験　/　01",
    titleInit: "うちの猫だとわかる？",
    storyInitHtml: "玄関でひと鳴きすれば、すぐにわかるはず。<br>では、聞いたことのない歌を歌ったら？",
    unsure: "わからない",
    listenInit: "▶　聴いて当ててみる",
    mine: "うちの猫で試す　↗",
    shareIssue: "この結果を #1046 で共有 ↗",
    shareStar: "★ GitHub で Star",
    footnote: "デモの鳴き声は物理モデル合成です。1〜5 本の短い録音を選べます。音声は端末内だけで処理されます。",
    singing: "歌唱中…",
    phaseMelody: (i) => `同じメロディ　/　${i} OF 3`,
    phaseRefDemo: "合成デモ　/　まず元の声",
    phaseRefMine: "あなたの録音　/　まず元の声",
    titleVoice: (letter) => `${letter} の声`,
    titleRef: "この声を覚えて。",
    storyMelody: "A・B・C のうち、さっきの猫に一番近い声は？",
    storyRef: "同じメロディを 3 つの声で聴き比べてから選びます。",
    phaseDoneDemo: "合成デモ　/　選択",
    phaseDoneMine: (used) => `あなたの録音　/　${used} 本を使用`,
    titleChoose: "どの声を選ぶ？",
    storyChoose: "さっきの猫に一番近かった声は？直感で選んでみてください。",
    listenAgain: "▶　もう一度聴く",
    preparing: "準備中…",
    phaseLocal: "端末内だけで処理",
    phaseDemo: "合成デモ",
    storyRehearsing: "3 つの物理的な猫の声道で同じメロディを準備しています。",
    phaseError: "猫声ブラインド実験",
    titleError: "もう一度試してみよう。",
    listenDemo: "▶　合成デモを聴く",
    listenRetry: "▶　聴き直す",
    phaseRevealDemo: "合成デモ　/　答え合わせ",
    phaseRevealMine: "あなたの録音　/　答え合わせ",
    titleReveal: (letter) => `フィットした声は ${letter} でした。`,
    revealHit: "正解です。",
    revealUnsure: "「わからない」も大切な結果です。",
    revealMiss: (letter) => `あなたが選んだのは ${letter} でした。`,
    revealCaveat: "この実験はフィット結果と 2 つの音色変異を比較するもので、個体識別を証明するものではありません。",
    listenShuffle: "▶　シャッフルしてもう一度",
    errLoad: "猫声エンジンを読み込めませんでした。もう一度お試しください。",
    errTooLarge: "12 MB 未満の短い録音を選んでください。",
    errTooMany: "一度に選べる録音は最大 5 本までです。",
    errNoSignal: "鳴き声をはっきり聴き取れませんでした。人の声や音楽が少ない猫単体の録音を試してください。",
    errNoMatch: "安定した猫の声にフィットできませんでした。別の録音をお試しください。",
    errDecode: "音声を読み込めませんでした。短い WAV または MP3 をお試しください。",
  },
};

function detectLang(): PetLang {
  const params = new URLSearchParams(window.location.search);
  const q = params.get("lang")?.toLowerCase();
  if (q === "en" || q === "zh" || q === "ja") return q;
  try {
    const saved = window.localStorage.getItem("ut_lang") || window.localStorage.getItem("ut_pet_lang");
    if (saved === "en" || saved === "zh" || saved === "ja") return saved;
  } catch { /* ignore storage restrictions */ }
  const nav = (navigator.language || "en").toLowerCase();
  if (nav.startsWith("zh")) return "zh";
  if (nav.startsWith("ja")) return "ja";
  return "en";
}

let lang: PetLang = detectLang();
const t = () => COPY[lang];

document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#0e2025");
const sheet = document.createElement("style");
sheet.textContent = css;
document.head.append(sheet);
document.querySelector("#root")!.innerHTML = page;

const el = (s: string) => document.querySelector<HTMLElement>(s)!;
const phase = el("#phase"), title = el("h1"), story = el("#story");
const listen = el("#listen") as HTMLButtonElement;
const mine = el("#mine") as HTMLButtonElement;
const choices = el("#choices");
const unsureBtn = el("#unsure") as HTMLButtonElement;
const shareExp = document.querySelector<HTMLElement>("#share-exp");
const shareIssue = document.querySelector<HTMLElement>("#share-issue");
const shareStar = document.querySelector<HTMLElement>("#share-star");
const footnote = el("#footnote");
const input = el("input") as HTMLInputElement;
const room = el(".room");
const langButtons = [...document.querySelectorAll<HTMLButtonElement>(".lang-switch button")];
const letters = ["A", "B", "C"];

let audio: AudioContext;
let modulePromise: Promise<WebAssembly.Module> | undefined;
let round: { sounds: AudioBuffer[]; answer: number; demo: boolean; used: number } | undefined;
let token = 0;
let frame = 0;
let active: AudioBufferSourceNode[] = [];
let revealed = false;
let lastPick = -1;

type ViewState = "init" | "choosing" | "revealed";
let viewState: ViewState = "init";

function applyCopy() {
  const c = t();
  document.title = c.docTitle;
  document.documentElement.lang = c.htmlLang;
  unsureBtn.textContent = c.unsure;
  mine.textContent = c.mine;
  if (shareIssue) shareIssue.textContent = c.shareIssue;
  if (shareStar) shareStar.textContent = c.shareStar;
  footnote.textContent = c.footnote;
  langButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));

  if (listen.disabled) return;
  if (viewState === "init") {
    phase.textContent = c.phaseInit;
    title.textContent = c.titleInit;
    story.innerHTML = c.storyInitHtml;
    listen.textContent = c.listenInit;
  } else if (viewState === "choosing" && round) {
    phase.textContent = round.demo ? c.phaseDoneDemo : c.phaseDoneMine(round.used);
    title.textContent = c.titleChoose;
    story.textContent = c.storyChoose;
    listen.textContent = c.listenAgain;
  } else if (viewState === "revealed" && round) {
    const right = letters[round.answer];
    phase.textContent = round.demo ? c.phaseRevealDemo : c.phaseRevealMine;
    title.textContent = c.titleReveal(right);
    story.textContent =
      (lastPick === round.answer
        ? c.revealHit
        : lastPick === 3
          ? c.revealUnsure
          : c.revealMiss(letters[lastPick] ?? "?")) + c.revealCaveat;
    listen.textContent = c.listenShuffle;
  }
}

langButtons.forEach((btn) => {
  btn.onclick = () => {
    const next = btn.dataset.lang as PetLang | undefined;
    if (!next || next === lang) return;
    lang = next;
    try {
      window.localStorage.setItem("ut_lang", lang);
      window.localStorage.setItem("ut_pet_lang", lang);
    } catch { /* ignore */ }
    applyCopy();
  };
});
applyCopy();

function loadModel() {
  return modulePromise ??= fetch(wasm).then(r => {
    if (!r.ok) throw new Error("ERR_LOAD");
    return r.arrayBuffer();
  }).then(bytes => WebAssembly.compile(bytes)).catch(err => {
    modulePromise = undefined;
    throw err;
  });
}

function sound({ pcm, sampleRate }: Clip) {
  const buffer = audio.createBuffer(1, pcm.length, sampleRate);
  buffer.getChannelData(0).set(pcm);
  return buffer;
}

function stop() {
  token++;
  cancelAnimationFrame(frame);
  for (const src of active) { src.onended = null; src.stop(); }
  active = [];
  room.classList.remove("voiced");
  listen.disabled = mine.disabled = false;
}

// Keep at most ten seconds per file and replay only a short reference centered near its loudest call.
async function decode(file: File): Promise<Clip> {
  if (file.size > 12_000_000) throw new Error("ERR_TOO_LARGE");
  const buffer = await audio.decodeAudioData(await file.arrayBuffer());
  const sr = buffer.sampleRate;
  const pcm = new Float32Array(Math.min(10 * sr, buffer.length));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < pcm.length; i++) pcm[i] += data[i] / buffer.numberOfChannels;
  }
  return { pcm, sampleRate: sr };
}

function reference(clip: Clip): Clip {
  const { pcm, sampleRate } = clip;
  const size = Math.min(pcm.length, Math.round(1.55 * sampleRate));
  let energy = 0, best = 0, start = 0;
  for (let i = 0; i < pcm.length; i++) {
    energy += pcm[i] ** 2;
    if (i >= size) energy -= pcm[i - size] ** 2;
    if (energy > best) { best = energy; start = Math.max(0, i + 1 - size); }
  }
  const part = pcm.slice(start, start + size);
  const gain = Math.min(8, .115 / Math.sqrt(best / size));
  for (let i = 0; i < size; i++) part[i] = .9 * Math.tanh(gain * part[i]) * Math.min(1, i / 260, (size - i) / 260);
  return { pcm: part, sampleRate };
}

function mixOrder() {
  const order = [0, 1, 2];
  for (let i = 2; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [order[k], order[i]] = [order[i], order[k]];
  }
  return order;
}

function perform() {
  const r = round!;
  const id = token;
  listen.disabled = true;
  choices.hidden = true;
  listen.textContent = t().singing;
  const times: number[] = [];
  let start = audio.currentTime + .055;
  for (const buffer of r.sounds) {
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.connect(audio.destination);
    src.start(start);
    times.push(start);
    start += buffer.duration + .34;
    active.push(src);
  }
  let last = -1;
  function draw() {
    if (token !== id) return;
    const now = audio.currentTime;
    let i = 0;
    while (i + 1 < times.length && times[i + 1] <= now) i++;
    if (i !== last) {
      const c = t();
      phase.textContent = i ? c.phaseMelody(i) : r.demo ? c.phaseRefDemo : c.phaseRefMine;
      title.textContent = i ? c.titleVoice(letters[i - 1]) : c.titleRef;
      story.textContent = i ? c.storyMelody : c.storyRef;
      last = i;
    }
    const buffer = r.sounds[i];
    const samples = buffer.getChannelData(0);
    const p = Math.max(0, Math.floor((now - times[i]) * buffer.sampleRate));
    let energy = 0;
    for (let k = 0; k < 500; k += 4) energy += (samples[p + k] ?? 0) ** 2;
    room.classList.toggle("voiced", energy > .01);
    room.style.setProperty("--jaw", String(Math.min(1.12, .08 + Math.sqrt(energy) * .51)));
    frame = requestAnimationFrame(draw);
  }
  active.at(-1)!.onended = () => {
    if (id !== token) return;
    stop();
    viewState = "choosing";
    const c = t();
    phase.textContent = r.demo ? c.phaseDoneDemo : c.phaseDoneMine(r.used);
    title.textContent = c.titleChoose;
    story.textContent = c.storyChoose;
    choices.hidden = false;
    listen.textContent = c.listenAgain;
  };
  draw();
}

function localizedError(err: unknown): string {
  const c = t();
  const code = err instanceof Error ? err.message : "";
  if (code === "ERR_LOAD") return c.errLoad;
  if (code === "ERR_TOO_LARGE") return c.errTooLarge;
  if (code === "ERR_TOO_MANY") return c.errTooMany;
  if (code === "FIT_NO_SIGNAL") return c.errNoSignal;
  if (code === "FIT_NO_MATCH") return c.errNoMatch;
  return c.errDecode;
}

async function start(files?: File[]) {
  stop();
  const id = token;
  const newRound = !!files || !round || revealed;
  revealed = false;
  choices.hidden = true;
  if (shareExp) shareExp.hidden = true;
  listen.disabled = mine.disabled = true;
  listen.textContent = t().preparing;
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (newRound) {
      const engine = await loadModel();
      if (id !== token) return;
      if (files && files.length > 5) throw new Error("ERR_TOO_MANY");
      if (files || !round) {
        round = undefined;
        const clips: Clip[] = [];
        if (files) {
          for (const file of files) {
            const c = await decode(file);
            if (describe(c)) clips.push(c);
          }
        } else {
          clips.push({ pcm: render(engine, example, [[0, .88]]), sampleRate: rate });
        }
        if (id !== token) return;
        phase.textContent = files ? t().phaseLocal : t().phaseDemo;
        story.textContent = t().storyRehearsing;
        await new Promise(resolve => setTimeout(resolve, 20));
        if (id !== token) return;
        const { profile, used } = fit(engine, clips);
        const singers = [profile, ...alternatives(profile)];
        const order = mixOrder();
        const voices = order.map(i => sound({ pcm: render(engine, singers[i]), sampleRate: rate }));
        round = { demo: !files, used, sounds: [sound(reference(clips[0])), ...voices], answer: order.indexOf(0) };
      } else {
        const prior = round;
        const order = mixOrder();
        round = { ...prior, sounds: [prior.sounds[0], ...order.map(i => prior.sounds[i + 1])], answer: order.indexOf(prior.answer) };
      }
    }
    if (id === token) perform();
  } catch (err) {
    if (id !== token) return;
    stop();
    viewState = "init";
    const c = t();
    phase.textContent = c.phaseError;
    story.textContent = localizedError(err);
    title.textContent = c.titleError;
    listen.textContent = c.listenDemo;
    round = undefined;
  }
}

[...choices.querySelectorAll("button")].forEach((button, i) => button.onclick = () => {
  if (!round || choices.hidden) return;
  revealed = true;
  lastPick = i;
  viewState = "revealed";
  const right = letters[round.answer];
  const c = t();
  phase.textContent = round.demo ? c.phaseRevealDemo : c.phaseRevealMine;
  title.textContent = c.titleReveal(right);
  story.textContent =
    (i === round.answer ? c.revealHit : i === 3 ? c.revealUnsure : c.revealMiss(letters[i])) +
    c.revealCaveat;
  choices.hidden = true;
  if (shareExp) shareExp.hidden = false;
  listen.textContent = c.listenShuffle;
});

listen.onclick = () => void start();
mine.onclick = () => input.click();
input.onchange = () => {
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (files.length) void start(files);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && listen.disabled) { stop(); listen.textContent = t().listenRetry; }
});
void loadModel().catch(() => {});
