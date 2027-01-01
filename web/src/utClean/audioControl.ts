/**
 * Lightweight zero-dependency audio lifecycle & master volume bridge for Route A (`utClean`).
 * Allows `store.ts` to stop active Route A playback/previews on tab switch and synchronize
 * top-bar master volume without eagerly importing `onnxruntime-web` or worklet bundles.
 */

type Stopper = () => void;
type VolumeListener = (volume: number) => void;

let currentVolume = 0.8;
const stoppers = new Set<Stopper>();
const volumeListeners = new Set<VolumeListener>();

export function getRouteAVolume(): number {
  return currentVolume;
}

export function setRouteAVolume(volume: number): void {
  currentVolume = Math.max(0, Math.min(1, volume));
  for (const fn of volumeListeners) fn(currentVolume);
}

export function onRouteAVolume(fn: VolumeListener): () => void {
  volumeListeners.add(fn);
  return () => {
    volumeListeners.delete(fn);
  };
}

export function registerRouteAStopper(fn: Stopper): () => void {
  stoppers.add(fn);
  return () => {
    stoppers.delete(fn);
  };
}

export function stopRouteAAudio(): void {
  for (const stop of Array.from(stoppers)) {
    try {
      stop();
    } catch {
      // ignore teardown errors
    }
  }
}
