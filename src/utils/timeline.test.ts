import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTimecode,
  splitVideoClipAtTime,
  mergeVideoClips,
  applyRippleRemovalsToProject,
  getActiveWordIndex,
  snapTimeToEdges,
} from './timeline';
import { detectSilenceFromSamples, extractWaveformPeaks } from './silenceDetector';
import type { ProjectState, VideoClip } from '../types/editor';

const baseAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  blur: 0,
  sepia: 0,
  vignette: 0,
};

function makeClip(overrides: Partial<VideoClip> = {}): VideoClip {
  return {
    id: 'c1',
    assetId: 'a1',
    name: 'Scene 1',
    mediaType: 'video',
    startTime: 0,
    duration: 10,
    sourceStart: 0,
    speed: 1,
    volume: 1,
    muted: false,
    opacity: 1,
    scale: 1,
    rotation: 0,
    fit: 'cover',
    filterPreset: 'none',
    adjustments: baseAdjustments,
    transitionIn: 'none',
    transitionDuration: 0.5,
    ...overrides,
  };
}

test('formatTimecode handles seconds, minutes, and hours', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(12.45), '00:12.4');
  assert.equal(formatTimecode(75.2), '01:15.2');
  assert.equal(formatTimecode(3661.9), '01:01:01.9');
  assert.equal(formatTimecode(-4), '00:00.0');
});

test('splitVideoClipAtTime divides clip and updates sourceStart with speed', () => {
  const clips = [makeClip({ id: 'c1', startTime: 2, duration: 8, sourceStart: 1, speed: 1.5 })];
  const split = splitVideoClipAtTime(clips, 'c1', 5);
  assert.equal(split.length, 2);
  assert.equal(split[0].duration, 3);
  assert.equal(split[0].sourceStart, 1);
  assert.equal(split[1].startTime, 5);
  assert.equal(split[1].duration, 5);
  assert.equal(split[1].sourceStart, 5.5);
});

test('splitVideoClipAtTime ignores cuts too close to edges', () => {
  const clips = [makeClip({ id: 'c1', startTime: 0, duration: 4 })];
  assert.equal(splitVideoClipAtTime(clips, 'c1', 0.1).length, 1);
  assert.equal(splitVideoClipAtTime(clips, 'c1', 3.9).length, 1);
});

test('mergeVideoClips combines adjacent clips of the same asset', () => {
  const clips = [
    makeClip({ id: 'c1', assetId: 'a1', startTime: 0, duration: 3 }),
    makeClip({ id: 'c2', assetId: 'a1', startTime: 3, duration: 4 }),
  ];
  const merged = mergeVideoClips(clips, 'c1');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].duration, 7);
});

test('applyRippleRemovalsToProject removes silence gap and shifts captions', () => {
  const project: ProjectState = {
    id: 'p1',
    name: 'Test',
    aspectRatio: '9:16',
    fps: 30,
    backgroundColor: '#000',
    videoClips: [makeClip({ id: 'v1', startTime: 0, duration: 10 })],
    audioClips: [],
    effectClips: [],
    textClips: [
      {
        id: 't1',
        isCaption: true,
        text: 'مرحبا يعني بكم',
        startTime: 1,
        duration: 6,
        x: 0.5,
        y: 0.8,
        fontSize: 48,
        fontFamily: 'Cairo',
        color: '#fff',
        highlightColor: '#00D1C7',
        backgroundColor: 'transparent',
        strokeColor: '#000',
        strokeWidth: 4,
        bold: true,
        animation: 'karaoke',
        words: [
          { word: 'مرحبا', start: 0, end: 1.5 },
          { word: 'يعني', start: 2, end: 3.5, isFiller: true },
          { word: 'بكم', start: 4, end: 5.5 },
        ],
      },
    ],
  };

  const { project: updated, removedSeconds } = applyRippleRemovalsToProject(project, [
    { id: 'r1', start: 3, end: 4.5, kind: 'silence', label: 'صمت', enabled: true },
  ]);

  assert.equal(removedSeconds, 1.5);
  assert.equal(updated.videoClips.length, 2);
  assert.equal(updated.videoClips[0].duration, 3);
  assert.equal(updated.videoClips[1].startTime, 3);
  assert.equal(updated.videoClips[1].duration, 5.5);
  assert.equal(updated.textClips.length, 1);
  assert.equal(updated.textClips[0].duration, 4.5);
  // Word 'يعني' inside [3, 4.5] is removed
  assert.equal(updated.textClips[0].words?.length, 2);
  assert.equal(updated.textClips[0].text, 'مرحبا بكم');
});

test('detectSilenceFromSamples detects silent middle gap accurately', () => {
  const sr = 1000;
  const samples = new Float32Array(5000); // 5 seconds
  // 0..1.5s loud tone
  for (let i = 0; i < 1500; i++) samples[i] = 0.5 * Math.sin(i * 0.1);
  // 1.5..3.5s silence (2s gap)
  // 3.5..5.0s loud tone
  for (let i = 3500; i < 5000; i++) samples[i] = 0.5 * Math.sin(i * 0.1);

  const detected = detectSilenceFromSamples(samples, {
    sampleRate: sr,
    thresholdDb: -30,
    minDurationSec: 0.4,
    paddingSec: 0.1,
    windowMs: 50,
  });

  assert.equal(detected.length, 1);
  assert.ok(detected[0].start >= 1.5 && detected[0].start <= 1.7);
  assert.ok(detected[0].end >= 3.3 && detected[0].end <= 3.5);
});

test('extractWaveformPeaks returns normalized values', () => {
  const samples = new Float32Array([0, 0.5, 1, 0.25, 0.75, 0]);
  const peaks = extractWaveformPeaks(samples, 3);
  assert.equal(peaks.length, 3);
  assert.equal(Math.max(...peaks), 1);
});

test('getActiveWordIndex tracks active Arabic word over time', () => {
  const clip = {
    id: 't1',
    isCaption: true,
    text: 'ابدأ رحلتك اليوم',
    startTime: 2,
    duration: 3,
    x: 0.5,
    y: 0.8,
    fontSize: 48,
    fontFamily: 'Cairo' as const,
    color: '#fff',
    highlightColor: '#00D1C7',
    backgroundColor: 'transparent',
    strokeColor: '#000',
    strokeWidth: 3,
    bold: true,
    animation: 'karaoke' as const,
  };
  assert.equal(getActiveWordIndex(clip, 2.2), 0);
  assert.equal(getActiveWordIndex(clip, 3.5), 1);
  assert.equal(getActiveWordIndex(clip, 4.7), 2);
});

test('snapTimeToEdges snaps within threshold', () => {
  assert.equal(snapTimeToEdges(2.94, [0, 3, 6], 0.15), 3);
  assert.equal(snapTimeToEdges(2.5, [0, 3, 6], 0.15), 2.5);
});
