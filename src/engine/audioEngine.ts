import type { AudioClip, MediaAsset, ProjectState } from '../types/editor';
import { extractWaveformPeaks } from '../utils/silenceDetector';

const synthBufferCache = new Map<string, AudioBuffer>();
const decodedBufferCache = new Map<string, AudioBuffer>();

/**
 * Generates real royalty-free musical loops & SFX using OfflineAudioContext.
 */
export async function getOrCreateSynthBuffer(
  kind: 'ambient' | 'beat' | 'lofi' | 'whoosh' | 'ding',
  ctxSampleRate: number = 44100
): Promise<AudioBuffer> {
  const key = `${kind}_${ctxSampleRate}`;
  const existing = synthBufferCache.get(key);
  if (existing) return existing;

  const duration = kind === 'whoosh' ? 0.9 : kind === 'ding' ? 0.75 : 16;
  const length = Math.ceil(duration * ctxSampleRate);
  const offline = new OfflineAudioContext(2, length, ctxSampleRate);

  if (kind === 'ambient') {
    const chords = [
      [220, 261.63, 329.63],
      [174.61, 220, 261.63],
      [196, 246.94, 293.66],
      [164.81, 196, 246.94],
    ];
    chords.forEach((chord, idx) => {
      const start = idx * 4;
      chord.forEach((freq) => {
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        const filter = offline.createBiquadFilter();
        osc.type = 'sine';
        osc.frequency.value = freq;
        filter.type = 'lowpass';
        filter.frequency.value = 680;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.06, start + 0.9);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 4.0);
        osc.connect(filter).connect(gain).connect(offline.destination);
        osc.start(start);
        osc.stop(start + 4.1);
      });
    });
  } else if (kind === 'lofi') {
    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 349.23],
      [196.0, 246.94, 293.66, 392.0],
    ];
    chords.forEach((chord, idx) => {
      const start = idx * 4;
      chord.forEach((freq) => {
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        const filter = offline.createBiquadFilter();
        osc.type = 'triangle';
        osc.frequency.value = freq * 0.5;
        filter.type = 'lowpass';
        filter.frequency.value = 540;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.055, start + 0.35);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 3.95);
        osc.connect(filter).connect(gain).connect(offline.destination);
        osc.start(start);
        osc.stop(start + 4.0);
      });
    });
    // Soft lofi beat ticks
    for (let t = 0; t < duration; t += 0.5) {
      const isKick = Math.round(t * 2) % 4 === 0;
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = isKick ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(isKick ? 115 : 320, t);
      osc.frequency.exponentialRampToValueAtTime(isKick ? 42 : 120, t + 0.12);
      gain.gain.setValueAtTime(isKick ? 0.12 : 0.02, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain).connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  } else if (kind === 'beat') {
    for (let step = 0; step < 32; step++) {
      const t = step * 0.5;
      const kick = offline.createOscillator();
      const kGain = offline.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(140, t);
      kick.frequency.exponentialRampToValueAtTime(45, t + 0.14);
      kGain.gain.setValueAtTime(step % 2 === 0 ? 0.19 : 0.08, t);
      kGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      kick.connect(kGain).connect(offline.destination);
      kick.start(t);
      kick.stop(t + 0.22);

      // Bass synth pluck
      const notes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
      const bass = offline.createOscillator();
      const bGain = offline.createGain();
      const bFilter = offline.createBiquadFilter();
      bass.type = 'sawtooth';
      bass.frequency.value = notes[step % notes.length];
      bFilter.type = 'lowpass';
      bFilter.frequency.value = 420;
      bGain.gain.setValueAtTime(0.055, t + 0.25);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      bass.connect(bFilter).connect(bGain).connect(offline.destination);
      bass.start(t + 0.25);
      bass.stop(t + 0.49);
    }
  } else if (kind === 'whoosh') {
    const noiseBuf = offline.createBuffer(1, length, ctxSampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = offline.createBufferSource();
    src.buffer = noiseBuf;
    const filter = offline.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, 0);
    filter.frequency.exponentialRampToValueAtTime(1900, duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(260, duration);
    filter.Q.value = 2.2;
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.001, 0);
    gain.gain.linearRampToValueAtTime(0.28, duration * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, duration);
    src.connect(filter).connect(gain).connect(offline.destination);
    src.start(0);
  } else if (kind === 'ding') {
    const freqs = [880, 1318.51];
    freqs.forEach((f, i) => {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(i === 0 ? 0.16 : 0.08, 0);
      gain.gain.exponentialRampToValueAtTime(0.0001, duration);
      osc.connect(gain).connect(offline.destination);
      osc.start(0);
      osc.stop(duration);
    });
  }

  const rendered = await offline.startRendering();
  synthBufferCache.set(key, rendered);
  return rendered;
}

/**
 * Decodes an asset URL or blob into an AudioBuffer (cached by assetId).
 */
export async function decodeAssetAudioBuffer(
  asset: MediaAsset,
  audioCtx?: BaseAudioContext
): Promise<AudioBuffer | null> {
  if (asset.url.startsWith('synth://')) {
    const kind = asset.url.replace('synth://', '') as 'ambient' | 'beat' | 'lofi' | 'whoosh' | 'ding';
    return getOrCreateSynthBuffer(kind, audioCtx?.sampleRate ?? 44100);
  }
  const cached = decodedBufferCache.get(asset.id);
  if (cached) return cached;

  try {
    const res = await fetch(asset.url);
    const arrayBuf = await res.arrayBuffer();
    const ctx = audioCtx ?? new AudioContext();
    const shouldClose = !audioCtx;
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    decodedBufferCache.set(asset.id, decoded);
    if (shouldClose && ctx instanceof AudioContext) {
      ctx.close().catch(() => undefined);
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function extractAssetWaveform(asset: MediaAsset, buckets: number = 84): Promise<number[]> {
  const buf = await decodeAssetAudioBuffer(asset);
  if (!buf) return Array.from({ length: buckets }, (_, i) => 0.25 + Math.sin(i * 0.4) * 0.15);
  return extractWaveformPeaks(buf.getChannelData(0), buckets);
}

/**
 * Encodes an AudioBuffer segment to compact peak-normalized 16kHz mono WAV Base64
 * so quiet phone recordings and Arabic dialects are recognized clearly.
 */
export async function encodeAudioBufferToWavBase64(
  buffer: AudioBuffer,
  maxSeconds: number = 120,
  clipStartSec: number = 0,
  clipDurationSec?: number
): Promise<{ base64: string; mimeType: string; durationSec: number }> {
  const targetRate = 16000;
  const safeStart = Math.max(0, Math.min(buffer.duration - 0.1, clipStartSec));
  const rawDur = clipDurationSec ? Math.min(clipDurationSec, buffer.duration - safeStart) : buffer.duration - safeStart;
  const clampedDur = Math.max(0.2, Math.min(rawDur, maxSeconds));
  const targetLength = Math.max(1, Math.floor(clampedDur * targetRate));
  const offline = new OfflineAudioContext(1, targetLength, targetRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0, safeStart, clampedDur);
  const monoBuf = await offline.startRendering();
  const rawSamples = monoBuf.getChannelData(0);

  // Peak normalize quiet speech (up to 4.5x boost) for much better ASR accuracy
  let maxAbs = 0;
  for (let i = 0; i < rawSamples.length; i++) {
    const v = Math.abs(rawSamples[i]);
    if (v > maxAbs) maxAbs = v;
  }
  const gain = maxAbs > 0.008 && maxAbs < 0.72 ? Math.min(4.5, 0.85 / maxAbs) : 1;

  const wavBuffer = new ArrayBuffer(44 + rawSamples.length * 2);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + rawSamples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, rawSamples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < rawSamples.length; i++) {
    const s = Math.max(-1, Math.min(1, rawSamples[i] * gain));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(wavBuffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }

  return {
    base64: btoa(binary),
    mimeType: 'audio/wav',
    durationSec: clampedDur,
  };
}

/**
 * Fallback encoder when Web Audio decodeAudioData fails on mobile/MP4/MOV codecs.
 */
export async function encodeAssetBlobToBase64(
  asset: MediaAsset,
  maxBytes: number = 14 * 1024 * 1024
): Promise<{ base64: string; mimeType: string; durationSec: number } | null> {
  try {
    const res = await fetch(asset.url);
    const blob = await res.blob();
    if (!blob || blob.size === 0 || blob.size > maxBytes) return null;
    const arr = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < arr.length; i += chunk) {
      binary += String.fromCharCode(...arr.subarray(i, i + chunk));
    }
    const cleanMime = (blob.type || (asset.type === 'video' ? 'video/mp4' : 'audio/webm')).split(';')[0].trim();
    return {
      base64: btoa(binary),
      mimeType: cleanMime,
      durationSec: Math.max(0.5, asset.duration || 5),
    };
  } catch {
    return null;
  }
}

/**
 * Live audio scheduler for accurate multi-track preview playback & export mixing.
 */
export class TimelineAudioMixer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private muted: boolean = false;
  private scheduleGen: number = 0;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  stopAll() {
    this.scheduleGen += 1;
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
  }

  async scheduleFromTime(
    project: ProjectState,
    assets: MediaAsset[],
    startTimelineSec: number,
    destination?: AudioNode,
    options?: { includeVideoAudio?: boolean }
  ): Promise<void> {
    const includeVideoAudio = options?.includeVideoAudio !== false;
    this.stopAll();
    const myGen = this.scheduleGen;
    const ctx = this.ensureContext();
    const targetNode = destination ?? this.masterGain!;
    const assetMap = new Map(assets.map((a) => [a.id, a]));
    const scheduleStartedAt = ctx.currentTime;

    const scheduleAudioClip = async (clip: AudioClip) => {
      if (clip.muted || clip.volume <= 0.001) return;
      const clipEnd = clip.startTime + clip.duration;
      if (clipEnd <= startTimelineSec) return;

      let buffer: AudioBuffer | null = null;
      if (clip.isBuiltInSynth && clip.synthKind) {
        buffer = await getOrCreateSynthBuffer(clip.synthKind, ctx.sampleRate);
      } else {
        const asset = assetMap.get(clip.assetId);
        if (asset) buffer = await decodeAssetAudioBuffer(asset, ctx);
      }
      if (!buffer || myGen !== this.scheduleGen) return;

      const decodeLag = Math.max(0, ctx.currentTime - scheduleStartedAt);
      const effectiveStart = startTimelineSec + decodeLag;
      if (clipEnd <= effectiveStart) return;
      const now = ctx.currentTime + 0.02;

      const offsetInTimeline = Math.max(0, effectiveStart - clip.startTime);
      const when = now + Math.max(0, clip.startTime - effectiveStart);
      const playDuration = Math.max(0.05, clip.duration - offsetInTimeline);
      const sourceOffset = (clip.sourceStart + offsetInTimeline) % Math.max(0.1, buffer.duration);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (buffer.duration < clip.duration + clip.sourceStart) {
        src.loop = true;
      }

      const gain = ctx.createGain();
      const baseVol = Math.max(0.0001, Math.min(2, clip.volume));
      gain.gain.setValueAtTime(baseVol, when);

      if (clip.fadeIn > 0 && offsetInTimeline < clip.fadeIn) {
        gain.gain.setValueAtTime(0.0001, when);
        gain.gain.linearRampToValueAtTime(baseVol, when + (clip.fadeIn - offsetInTimeline));
      }
      if (clip.fadeOut > 0 && playDuration > 0.08) {
        const fadeStart = Math.max(when, when + playDuration - clip.fadeOut);
        gain.gain.setValueAtTime(baseVol, fadeStart);
        gain.gain.linearRampToValueAtTime(0.0001, when + playDuration);
      }

      src.connect(gain).connect(targetNode);
      src.start(when, sourceOffset, playDuration);
      this.activeSources.push(src);
    };

    const promises: Promise<void>[] = project.audioClips.map(scheduleAudioClip);

    // Also mix original audio from uploaded video clips (used during export; live preview plays native <video> audio)
    if (includeVideoAudio) {
      for (const vClip of project.videoClips) {
      if (vClip.mediaType !== 'video' || vClip.muted || vClip.volume <= 0.001) continue;
      const clipEnd = vClip.startTime + vClip.duration;
      if (clipEnd <= startTimelineSec) continue;
      const asset = assetMap.get(vClip.assetId);
      if (!asset) continue;
      promises.push(
        (async () => {
          const buffer = await decodeAssetAudioBuffer(asset, ctx);
          if (!buffer || myGen !== this.scheduleGen) return;

          const decodeLag = Math.max(0, ctx.currentTime - scheduleStartedAt);
          const effectiveStart = startTimelineSec + decodeLag;
          if (clipEnd <= effectiveStart) return;
          const now = ctx.currentTime + 0.02;

          const offsetInTimeline = Math.max(0, effectiveStart - vClip.startTime);
          const when = now + Math.max(0, vClip.startTime - effectiveStart);
          const playDuration = Math.max(0.05, vClip.duration - offsetInTimeline);
          const srcOffset = Math.max(0, vClip.sourceStart + offsetInTimeline * vClip.speed);
          if (srcOffset >= buffer.duration) return;

          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.playbackRate.value = vClip.speed;
          const gain = ctx.createGain();
          gain.gain.value = Math.min(2, vClip.volume);
          src.connect(gain).connect(targetNode);
          src.start(when, srcOffset, playDuration);
          this.activeSources.push(src);
        })()
      );
      }
    }

    await Promise.all(promises);
  }

  dispose() {
    this.stopAll();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export async function createAudioBlobFromSynth(
  kind: 'ambient' | 'beat' | 'lofi' | 'whoosh' | 'ding'
): Promise<AudioBuffer> {
  return getOrCreateSynthBuffer(kind, 44100);
}
