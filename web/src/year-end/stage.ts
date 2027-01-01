import style from "./style.css?inline";
import art from "./band.svg?raw";
import page from "./markup.html?raw";
import { bar, downbeat, mixRate, songs, type Mix } from "./songs.ts";

document.title = "2026 牛马年会 · UniThroat";
document.documentElement.lang = "zh-CN";
document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#8a141c");
const sheet = document.createElement("style");
sheet.textContent = style;
document.head.append(sheet);
const root = document.querySelector<HTMLElement>("#root")!;
root.innerHTML = page;
const get = (selector: string) => root.querySelector<HTMLElement>(selector)!;
get("#art").innerHTML = art;
const stage = get(".gala");
const sing = get(".sing");
const buttonText = get(".sing span");
const now = get(".now");
const last = get(".last");
const badge = get("#status");
const reader = get(".reader");
const confetti = get(".confetti");

const tracks: Record<string, () => Promise<{ default: Mix }>> = {
  horse: () => import("virtual:year-end/horse"),
  savings: () => import("virtual:year-end/savings"),
  company: () => import("virtual:year-end/company"),
  raise: () => import("virtual:year-end/raise"),
  midnight: () => import("virtual:year-end/midnight"),
};
const reactions: Record<string, string> = {
  horse: "钱在我背上！", savings: "余额 −10,000", company: "续费 × 8", raise: "工龄 +1", midnight: "对方正在输入…",
};
const decodeTable = Float32Array.from({length: 256}, (_, b) =>
  Math.sign(b - 128) * Math.expm1(Math.abs(b - 128) * Math.log(256) / 127) / 255);

function decode(audio: AudioContext, data: string) {
  const bytes = atob(data);
  const buffer = audio.createBuffer(1, bytes.length, mixRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < bytes.length; i++) samples[i] = decodeTable[bytes.charCodeAt(i)];
  return buffer;
}

interface Take {
  lead: AudioBufferSourceNode;
  choir: AudioBufferSourceNode;
  harmony: GainNode;
  start: number;
  samples: Float32Array;
}

let context: AudioContext | undefined;
let playing: Take | undefined;
let frame = 0;
let generation = 0;
let loading = false;
let held = false;
let current = Math.max(0, songs.findIndex(s => s.id === new URLSearchParams(location.search).get("hit")));
let line = -1;

function paper() {
  const colors = ["#ffb12a", "#fef9cb", "#ff6552", "#fceb54"];
  const bits = Array.from({ length: 45 }, (_, i) => {
    const bit = document.createElement("i");
    bit.style.setProperty("--at", Math.random() * 100 + "%");
    bit.style.setProperty("--delay", Math.random() * .7 + "s");
    bit.style.setProperty("--duration", 1.5 + Math.random() * 1.9 + "s");
    bit.style.setProperty("--x", Math.random() * 240 - 120 + "px");
    bit.style.setProperty("--paper", colors[i % colors.length]);
    return bit;
  });
  confetti.replaceChildren(...bits);
}

function caption(index: number, beat: number) {
  const song = songs[current];
  const phrase = song.lines[index];
  if (line !== index) {
    line = index;
    last.textContent = song.lines[index - 1]?.text ?? "";
    reader.textContent = phrase.text;
    now.replaceChildren(...[...phrase.text].map(ch => {
      const span = document.createElement("span");
      span.textContent = ch;
      return span;
    }));
    if (index === 2) {
      get(".pop").textContent = reactions[song.id];
      stage.classList.add("finale");
      paper();
    }
  }
  let end = 0;
  phrase.beats.forEach((duration, j) => {
    const start = end;
    end += duration;
    const state = beat >= end ? "done" : beat >= start ? "hot" : "";
    if (now.children[j].className !== state) now.children[j].className = state;
  });
}

function animate() {
  if (!playing || !context) return;
  const t = context.currentTime - playing.start;
  const beat = (t - downbeat + .055) * songs[current].bpm / 60;
  const index = Math.min(2, Math.max(0, Math.floor(beat / 4)));
  caption(index, beat - 4 * index);
  const pos = Math.max(0, Math.floor(t * mixRate));
  let power = 0;
  for (let j = pos; j < pos + 480; j += 4) power += (playing.samples[j] ?? 0) ** 2;
  stage.style.setProperty("--open", String(.29 + Math.min(1, Math.sqrt(power / 120) * 3.7)));
  frame = requestAnimationFrame(animate);
}

function join(on: boolean) {
  if (!playing || !context || held === on) return;
  held = on;
  const t = context.currentTime;
  const gain = playing.harmony.gain;
  const reveal = playing.start + downbeat + 2 * bar(songs[current]) - .1;
  gain.cancelScheduledValues(t);
  gain.setTargetAtTime(on ? .94 : t < reveal ? 0 : .45, t, .016);
  if (!on && t < reveal) gain.setTargetAtTime(.45, reveal, .025);
  stage.classList.toggle("choir", on);
  buttonText.textContent = on ? "全公司都在唱！" : "按住，让全公司合唱";
}

function stop() {
  generation++;
  loading = false;
  held = false;
  cancelAnimationFrame(frame);
  if (playing) {
    playing.lead.onended = null;
    playing.lead.stop();
    playing.choir.stop();
    playing = undefined;
  }
  stage.classList.remove("live", "choir", "finale");
  stage.style.removeProperty("--open");
  confetti.replaceChildren();
  badge.textContent = "年终特别场";
  buttonText.textContent = "再唱一遍";
}

async function play(index: number) {
  stop();
  current = index;
  const song = songs[current];
  const token = generation;
  loading = true;
  line = -1;
  stage.style.setProperty("--beat", 60 / song.bpm + "s");
  caption(0, -1);
  buttonText.textContent = "乐队就位中…";
  try {
    // Unlock audio within the user gesture, before waiting for any lazy chunk.
    const audio = context ??= new AudioContext();
    const [, {default: mix}] = await Promise.all([audio.resume(), tracks[song.id]()]);
    if (token !== generation) return;
    const lead = audio.createBufferSource();
    const choir = audio.createBufferSource();
    lead.buffer = decode(audio, mix.solo);
    choir.buffer = decode(audio, mix.chorus);
    const harmony = audio.createGain();
    const bus = audio.createGain();
    bus.gain.value = .74;
    bus.connect(audio.destination);
    lead.connect(bus);
    choir.connect(harmony).connect(bus);
    const start = audio.currentTime + .014;
    harmony.gain.value = 0;
    harmony.gain.setTargetAtTime(.45, start + downbeat + 2 * bar(song) - .1, .025);
    playing = { lead, choir, harmony, start, samples: lead.buffer.getChannelData(0) };
    lead.onended = () => {
      if (token !== generation) return;
      stop();
      last.textContent = song.lines.slice(0, 2).map(p => p.text).join("，");
      now.textContent = song.lines[2].text + "！";
      reader.textContent = song.result;
      badge.textContent = "一曲唱罢";
    };
    lead.start(start);
    choir.start(start);
    loading = false;
    stage.classList.add("live");
    buttonText.textContent = "按住，让全公司合唱";
    badge.textContent = "正在演出";
    animate();
    // Only prefetch one track on a real visit. Never block the current performance.
    void tracks[songs[(index + 1) % songs.length].id]().catch(() => {});
  } catch {
    if (token !== generation) return;
    stop();
    buttonText.textContent = "点此重试";
    badge.textContent = "开唱失败";
    reader.textContent = "音频未能播放，请重试";
  }
}

for (const target of [sing, get(".act")]) {
  // Releasing a held note after the song finishes must not start another take.
  let heldDuringPlay = false;
  target.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    heldDuringPlay = !!playing;
    if (!playing) return;
    target.setPointerCapture(e.pointerId);
    join(true);
  });
  target.addEventListener("pointerup", () => join(false));
  target.addEventListener("lostpointercapture", () => join(false));
  target.addEventListener("pointercancel", () => join(false));
  target.addEventListener("click", e => {
    if (!playing && !loading && (!heldDuringPlay || e.detail === 0)) void play(current);
    heldDuringPlay = false;
  });
  target.addEventListener("contextmenu", e => e.preventDefault());
}
sing.addEventListener("keydown", e => {
  if (e.key !== " " && e.key !== "Enter") return;
  e.preventDefault();
  if (e.repeat) return;
  if (playing) join(true);
  else if (!loading) void play(current);
});
sing.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") join(false); });
sing.addEventListener("blur", () => join(false));
window.addEventListener("blur", () => join(false));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && (loading || playing)) {
    stop();
    now.textContent = songs[current].lines[0].text + "…";
    last.textContent = "";
  }
});
get(".next").addEventListener("click", () => void play((current + 1) % songs.length));
now.textContent = songs[current].lines[0].text + "…";
void tracks[songs[current].id]().catch(() => {});
