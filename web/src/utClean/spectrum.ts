// Periodic Hann, constant padding, centered on the same 5 ms knots as LosslessSTFTFrontend.
// Mixed-radix FFT handles 640/960 as well as the fixed 1024-point enrollment transform.
function transform(n: number) {
  const cos = Float64Array.from({ length: n }, (_, k) => Math.cos(-2 * Math.PI * k / n));
  const sin = Float64Array.from({ length: n }, (_, k) => Math.sin(-2 * Math.PI * k / n));
  const x = new Float64Array(n), re = new Float64Array(n), im = new Float64Array(n);
  const tempR = new Float64Array(n), tempI = new Float64Array(n);

  function fft(start: number, step: number, offset: number, size: number) {
    if (size === 1) { re[offset] = x[start]; im[offset] = 0; return; }
    let radix = 2;
    while (size % radix) radix++;
    const part = size / radix;
    for (let r = 0; r < radix; r++) fft(start + r * step, step * radix, offset + part*r, part);
    for (let k = 0; k < size; k++) {
      let a = 0, b = 0;
      for (let j = 0; j < radix; j++) {
        const pos = offset + (k % part) + j * part, w = k * j * step % n;
        a += re[pos] * cos[w] - im[pos] * sin[w];
        b += im[pos] * cos[w] + re[pos] * sin[w];
      }
      tempR[k] = a; tempI[k] = b;
    }
    for (let k = 0; k < size; k++) { re[offset + k] = tempR[k]; im[offset + k] = tempI[k]; }
  }

  return (audio: Float32Array, center: number, dest: Float32Array, offset: number, power: boolean) => {
    for (let i = 0; i < n; i++) x[i] = (audio[center + i - n / 2] ?? 0) * (.5 - .5 * cos[i]);
    fft(0, 1, 0, n);
    for (let i = 0; i <= n / 2; i++) {
      if (power) dest[offset++] = re[i] ** 2 + im[i] ** 2;
      else { dest[offset++] = re[i]; dest[offset++] = im[i]; }
    }
  };
}

// Normalized autocorrelation with the previous voiced period held through silence.
function pitch(audio: Float32Array, center: number, rate: number, previous: number) {
  const step = rate / 8000, left = center - 200 * step;
  let best = 0, period = 0;
  for (let lag = Math.ceil(8000 / 550); lag <= 8000 / 45; lag++) {
    let aa = 0, ab = 0, bb = 0;
    for (let j = 0; j < 400 - lag; j++) {
      const a = audio[left + j*step] ?? 0, b = audio[left + (j + lag)*step] ?? 0;
      aa += a * a; bb += b * b; ab += a * b;
    }
    const score = ab / Math.sqrt(aa * bb + 1e-12) - .001 * lag;
    if (score > best) { best = score; period = lag; }
  }
  return best > .4 ? 8000 / period : previous;
}

export function spectra(audio: Float32Array, rate: number, n: number) {
  const hop = rate / 200, count = Math.ceil(audio.length / hop);
  const stft = new Float32Array(count * (n + 2)), power = new Float32Array(count * 513);
  const f0 = new Float32Array(count);
  const front = transform(n), mel = transform(1024);
  for (let t = 0; t < count; t++) {
    front(audio, t * hop, stft, t * (n + 2), false);
    mel(audio, t * hop, power, t * 513, true);
    f0[t] = pitch(audio, t * hop, rate, f0[t - 1] ?? 150);
  }
  return { stft, power, f0, samples: audio.length };
}
