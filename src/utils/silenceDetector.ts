export interface SilenceDetectionOptions {
  sampleRate: number;
  thresholdDb?: number; // e.g. -34 dB
  minDurationSec?: number; // e.g. 0.45 s
  paddingSec?: number; // safety margin kept around speech, e.g. 0.08 s
  windowMs?: number; // analysis window, e.g. 30 ms
}

export interface DetectedInterval {
  start: number;
  end: number;
}

/**
 * Pure RMS energy-based silence detection in dBFS.
 * Returns timeline-relative intervals [start, end] that are silent.
 */
export function detectSilenceFromSamples(
  samples: Float32Array,
  options: SilenceDetectionOptions
): DetectedInterval[] {
  const {
    sampleRate,
    thresholdDb = -34,
    minDurationSec = 0.45,
    paddingSec = 0.08,
    windowMs = 30,
  } = options;

  if (samples.length === 0 || sampleRate <= 0) return [];

  const windowSize = Math.max(1, Math.floor((sampleRate * windowMs) / 1000));
  const thresholdAmp = Math.pow(10, thresholdDb / 20);
  const intervals: DetectedInterval[] = [];

  let silenceStart: number | null = null;

  for (let offset = 0; offset < samples.length; offset += windowSize) {
    const endIdx = Math.min(samples.length, offset + windowSize);
    let sumSq = 0;
    for (let i = offset; i < endIdx; i++) {
      sumSq += samples[i] * samples[i];
    }
    const rms = Math.sqrt(sumSq / (endIdx - offset));
    const currentSec = offset / sampleRate;

    if (rms < thresholdAmp) {
      if (silenceStart === null) {
        silenceStart = currentSec;
      }
    } else if (silenceStart !== null) {
      const rawDur = currentSec - silenceStart;
      if (rawDur >= minDurationSec) {
        const paddedStart = silenceStart + paddingSec;
        const paddedEnd = currentSec - paddingSec;
        if (paddedEnd - paddedStart >= 0.12) {
          intervals.push({
            start: Number(paddedStart.toFixed(3)),
            end: Number(paddedEnd.toFixed(3)),
          });
        }
      }
      silenceStart = null;
    }
  }

  if (silenceStart !== null) {
    const totalSec = samples.length / sampleRate;
    const rawDur = totalSec - silenceStart;
    if (rawDur >= minDurationSec) {
      const paddedStart = silenceStart + paddingSec;
      const paddedEnd = totalSec;
      if (paddedEnd - paddedStart >= 0.12) {
        intervals.push({
          start: Number(paddedStart.toFixed(3)),
          end: Number(paddedEnd.toFixed(3)),
        });
      }
    }
  }

  return intervals;
}

/**
 * Extracts normalized waveform peaks (0..1) for timeline display.
 */
export function extractWaveformPeaks(samples: Float32Array, buckets: number = 80): number[] {
  if (samples.length === 0 || buckets <= 0) return Array(buckets).fill(0.1);
  const blockSize = Math.max(1, Math.floor(samples.length / buckets));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < buckets; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number(Math.max(0.06, p / maxPeak).toFixed(3)));
}

/**
 * Matches Arabic filler phrases in a word-timed list without calling the API
 * as an instant client-side helper alongside Gemini AI deep filler analysis.
 */
export const ARABIC_FILLER_SET = new Set([
  'يعني',
  'آه',
  'اه',
  'أه',
  'ام',
  'أم',
  'امم',
  'اممم',
  'همم',
  'هممم',
  'إيه',
  'ايه',
  'طيب',
  'زي',
  'كذا',
  'um',
  'uh',
  'er',
  'ah',
  'hmm',
]);

export function normalizeArabicToken(token: string): string {
  return token
    .replace(/[،,.!؟?;:"'()[\]{}…]/g, '')
    .replace(/[\u064B-\u0652]/g, '') // strip harakat
    .trim()
    .toLowerCase();
}
