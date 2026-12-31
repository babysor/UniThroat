import { describe, expect, test } from "bun:test";
import {
  MAX_TRIM_SEC,
  MIN_TRIM_SEC,
  clampTrimBounds,
  computeWaveformPeaks,
  isVideoFile,
  slicePcmRange,
  suggestTrimWindow,
} from "../src/ui/mediaClipTrim.ts";

describe("mediaClipTrim utilities", () => {
  test("detects video files by MIME type or extension", () => {
    expect(isVideoFile({ type: "video/mp4", name: "clip" })).toBe(true);
    expect(isVideoFile({ type: "", name: "my_cat.MOV" })).toBe(true);
    expect(isVideoFile({ type: "application/octet-stream", name: "cat.webm" })).toBe(true);
    expect(isVideoFile({ type: "audio/wav", name: "meow.wav" })).toBe(false);
    expect(isVideoFile({ type: "audio/mpeg", name: "bark.mp3" })).toBe(false);
  });

  test("computeWaveformPeaks normalizes peak amplitude to 1.0", () => {
    const sr = 16000;
    const pcm = new Float32Array(sr * 2);
    for (let i = sr; i < sr + 1600; i++) pcm[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
    const peaks = computeWaveformPeaks(pcm, 40);
    expect(peaks.length).toBe(40);
    expect(Math.max(...peaks)).toBeCloseTo(1, 2);
    expect(peaks[0]).toBe(0);
    expect(peaks[20]).toBeGreaterThan(0.8);
  });

  test("suggestTrimWindow locates an isolated meow burst inside a 9s silent clip", () => {
    const sr = 16000;
    const pcm = new Float32Array(sr * 9);
    // Low ambient noise everywhere
    for (let i = 0; i < pcm.length; i++) pcm[i] = ((i % 13) - 6) * 0.001;
    // Clear cat meow at 4.7s .. 5.45s
    for (let i = Math.floor(4.7 * sr); i < Math.floor(5.45 * sr); i++) {
      pcm[i] += 0.65 * Math.sin((2 * Math.PI * 560 * i) / sr);
    }
    const win = suggestTrimWindow(pcm, sr, "cat");
    expect(win.startSec).toBeGreaterThanOrEqual(4.3);
    expect(win.startSec).toBeLessThanOrEqual(4.75);
    expect(win.endSec).toBeGreaterThanOrEqual(5.4);
    expect(win.endSec).toBeLessThanOrEqual(5.8);
  });

  test("suggestTrimWindow for cat prefers brighter meow over louder low human voice", () => {
    const sr = 24000;
    const pcm = new Float32Array(sr * 9);
    // Louder low human "嗯？" at 3.9s .. 4.3s (190 Hz)
    for (let i = Math.floor(3.9 * sr); i < Math.floor(4.3 * sr); i++) {
      pcm[i] = 0.75 * Math.sin((2 * Math.PI * 190 * i) / sr);
    }
    // Softer bright cat meow at 4.75s .. 5.45s (540 Hz + 1620 Hz harmonics)
    for (let i = Math.floor(4.75 * sr); i < Math.floor(5.45 * sr); i++) {
      pcm[i] =
        0.18 * Math.sin((2 * Math.PI * 540 * i) / sr) +
        0.22 * Math.sin((2 * Math.PI * 1620 * i) / sr);
    }
    const win = suggestTrimWindow(pcm, sr, "cat");
    expect(win.startSec).toBeGreaterThanOrEqual(4.5);
    expect(win.endSec).toBeLessThanOrEqual(5.75);
  });

  test("clampTrimBounds enforces minimum and maximum selection span", () => {
    const tooSmall = clampTrimBounds(2.0, 2.05, 10.0, "end");
    expect(tooSmall.endSec - tooSmall.startSec).toBeGreaterThanOrEqual(MIN_TRIM_SEC - 1e-3);

    const tooWide = clampTrimBounds(1.0, 9.5, 10.0, "end");
    expect(tooWide.endSec - tooWide.startSec).toBeLessThanOrEqual(MAX_TRIM_SEC + 1e-3);

    const moved = clampTrimBounds(9.2, 10.2, 10.0, "move");
    expect(moved.endSec).toBeLessThanOrEqual(10.0);
    expect(moved.endSec - moved.startSec).toBeCloseTo(1.0, 2);
  });

  test("slicePcmRange returns requested duration with smooth zeroed edges", () => {
    const sr = 24000;
    const pcm = new Float32Array(sr * 4).fill(0.8);
    const sliced = slicePcmRange(pcm, sr, 1.0, 2.0);
    expect(sliced.length).toBe(sr);
    expect(Math.abs(sliced[0])).toBeLessThan(0.01);
    expect(Math.abs(sliced[sliced.length - 1])).toBeLessThan(0.01);
    expect(sliced[Math.floor(sr * 0.5)]).toBeCloseTo(0.8, 4);
  });
});
