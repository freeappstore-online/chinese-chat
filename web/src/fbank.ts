// The speech features SenseVoice was trained on: Kaldi's 80-bin log-mel filter bank, then seven
// frames stacked every six. Input is 16 kHz mono at 16-bit scale.
const WINDOW = 400; // 25 ms
const HOP = 160; // 10 ms
const FFT = 512;
const BINS = 80;
const STACK = 7;
const STRIDE = 6;
export const FEATURES = BINS * STACK;

const hamming = Float64Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);

/** For each bin, its triangular weights over the spectrum. */
const filters = (() => {
  const low = mel(20);
  const step = (mel(8000) - low) / (BINS + 1);
  return Array.from({ length: BINS }, (_, bin) => {
    const left = low + bin * step;
    const weights: [number, number][] = [];
    for (let k = 0; k < FFT / 2; k++) {
      const m = mel((k * 16000) / FFT);
      const weight = Math.min((m - left) / step, (left + 2 * step - m) / step);
      if (weight > 0) weights.push([k, weight]);
    }
    return weights;
  });
})();

/** In-place radix-2 Fourier transform. */
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
  }
  for (let size = 2; size <= FFT; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / size);
      const s = Math.sin((-2 * Math.PI * k) / size);
      for (let a = k; a < FFT; a += size) {
        const b = a + half;
        const x = re[b]! * c - im[b]! * s;
        const y = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - x; im[b] = im[a]! - y;
        re[a] = re[a]! + x; im[a] = im[a]! + y;
      }
    }
  }
}

/** Returns stacked frames, one after another (`FEATURES` values each); empty when too short. */
export function features(samples: Float32Array): Float32Array {
  const frames = Math.floor((samples.length - WINDOW) / HOP) + 1;
  const stacked = Math.floor((frames - STACK) / STRIDE) + 1;
  if (stacked < 1) return new Float32Array(0);
  const logMel = new Float32Array(frames * BINS);
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  for (let f = 0; f < frames; f++) {
    re.fill(0); im.fill(0);
    let mean = 0;
    for (let i = 0; i < WINDOW; i++) mean += samples[f * HOP + i]! / WINDOW;
    for (let i = WINDOW - 1; i >= 0; i--) {
      const now = samples[f * HOP + i]! - mean;
      const before = samples[f * HOP + Math.max(0, i - 1)]! - mean;
      re[i] = (now - 0.97 * before) * hamming[i]!;
    }
    fft(re, im);
    for (let b = 0; b < BINS; b++) {
      let energy = 0;
      for (const [k, weight] of filters[b]!) energy += weight * (re[k]! ** 2 + im[k]! ** 2);
      logMel[f * BINS + b] = Math.log(Math.max(energy, 1.1920929e-7));
    }
  }
  const out = new Float32Array(stacked * FEATURES);
  for (let s = 0; s < stacked; s++) out.set(logMel.subarray(s * STRIDE * BINS, (s * STRIDE + STACK) * BINS), s * FEATURES);
  return out;
}
