import { useEffect, useRef, useState } from "react";
import type { Stream } from "../wasm/utClean.ts";
import { anatomyFrame, type TractFrame } from "./utCleanAnatomyAdapter.ts";
import { Player } from "./player.ts";

export function lengthSeconds(stream: Stream) {
  return (stream.samples ?? stream.drive.white.length / 10) * 2 / stream.physics.tick_hz;
}

// A new speaker needs a fresh engine. Start at a common CTRL/SPEC boundary so
// the engine's packet clock stays aligned when resuming after a live edit.
function fromTime(stream: Stream, seconds: number) {
  const { physics, drive } = stream;
  const hop = physics.tick_hz / 200, specHop = physics.tick_hz === 64000 ? 160 : 128;
  const step = physics.tick_hz === 64000 ? 1 : 4;
  const frame = Math.floor(seconds * 200 / step) * step;
  const ticks = frame * hop;
  return {
    offset: frame / 200,
    stream: {
      ...stream, samples: (stream.samples ?? drive.white.length / 10) - ticks / 2,
      drive: {
        ctrl: drive.ctrl.subarray(frame * 136),
        spec: drive.spec.subarray(ticks / specHop * 22),
        white: drive.white.subarray(ticks * 5),
      },
    },
  };
}

export function useTransport(report: (error: string) => void) {
  const player = useRef<Player | null>(null);
  const position = useRef(0);
  const [seconds, setSeconds] = useState(0);
  const [frame, setFrame] = useState<TractFrame>();
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => player.current?.close(), []);

  function stop() {
    player.current?.stop();
    setPlaying(false);
    setFrame(undefined);
    setSeconds(position.current = 0);
  }

  function pause() {
    player.current?.stop();
    setPlaying(false);
    setFrame(undefined);
  }

  function play(stream: Stream, start = position.current) {
    const take = fromTime(stream, start < lengthSeconds(stream) ? start : 0);
    const finish = (error?: string) => {
      stop();
      if (error) report(error);
    };
    setPlaying(true);
    player.current ??= new Player();
    player.current.play(take.stream, (telemetry, time) => {
      setFrame(anatomyFrame(take.stream, time * 200, telemetry));
      setSeconds(position.current = take.offset + time);
    }, finish).catch(error => finish(String(error)));
  }

  function seek(stream: Stream, time: number, resumeIfPlaying = true) {
    const clamped = Math.max(0, Math.min(lengthSeconds(stream), time));
    position.current = clamped;
    if (playing && resumeIfPlaying) play(stream, clamped);
    else {
      if (playing) pause();
      setSeconds(clamped);
    }
  }

  return { frame, seconds, playing, stop, pause, play, seek };
}
