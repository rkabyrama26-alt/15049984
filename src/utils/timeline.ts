import type {
  AspectRatio,
  ProjectState,
  RemovalInterval,
  TextClip,
  TextWordTiming,
  VideoClip,
} from '../types/editor';

export const MIN_CLIP_DURATION = 0.2;

export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  baseShortSide: number = 720
): { width: number; height: number } {
  switch (aspectRatio) {
    case '9:16':
      return { width: baseShortSide, height: Math.round((baseShortSide * 16) / 9) };
    case '16:9':
      return { width: Math.round((baseShortSide * 16) / 9), height: baseShortSide };
    case '1:1':
      return { width: baseShortSide, height: baseShortSide };
    case '4:5':
      return { width: baseShortSide, height: Math.round((baseShortSide * 5) / 4) };
  }
}

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalTenths = Math.floor(safe * 10);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}.${tenths}`;
  }
  return `${mm}:${ss}.${tenths}`;
}

export function getProjectDuration(project: ProjectState): number {
  let maxEnd = 0;
  for (const c of project.videoClips) maxEnd = Math.max(maxEnd, c.startTime + c.duration);
  for (const c of project.audioClips) maxEnd = Math.max(maxEnd, c.startTime + c.duration);
  for (const c of project.textClips) maxEnd = Math.max(maxEnd, c.startTime + c.duration);
  for (const c of project.effectClips) maxEnd = Math.max(maxEnd, c.startTime + c.duration);
  for (const c of project.logoClips ?? []) maxEnd = Math.max(maxEnd, c.startTime + c.duration);
  return Math.max(0.5, Number(maxEnd.toFixed(3)));
}

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export function splitVideoClipAtTime(
  clips: VideoClip[],
  clipId: string,
  cutTime: number
): VideoClip[] {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return clips;
  const clip = clips[idx];
  const localCut = cutTime - clip.startTime;
  if (localCut <= MIN_CLIP_DURATION || clip.duration - localCut <= MIN_CLIP_DURATION) {
    return clips;
  }

  const first: VideoClip = {
    ...clip,
    duration: Number(localCut.toFixed(3)),
  };

  const second: VideoClip = {
    ...clip,
    id: makeId('vclip'),
    startTime: Number((clip.startTime + localCut).toFixed(3)),
    duration: Number((clip.duration - localCut).toFixed(3)),
    sourceStart: Number((clip.sourceStart + localCut * clip.speed).toFixed(3)),
    transitionIn: 'none',
  };

  const next = [...clips];
  next.splice(idx, 1, first, second);
  return next;
}

export function splitGenericClipAtTime<
  T extends { id: string; startTime: number; duration: number; sourceStart?: number }
>(clips: T[], clipId: string, cutTime: number, prefix: string): T[] {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return clips;
  const clip = clips[idx];
  const localCut = cutTime - clip.startTime;
  if (localCut <= MIN_CLIP_DURATION || clip.duration - localCut <= MIN_CLIP_DURATION) {
    return clips;
  }

  const first: T = {
    ...clip,
    duration: Number(localCut.toFixed(3)),
  };

  const second: T = {
    ...clip,
    id: makeId(prefix),
    startTime: Number((clip.startTime + localCut).toFixed(3)),
    duration: Number((clip.duration - localCut).toFixed(3)),
    ...(typeof clip.sourceStart === 'number'
      ? { sourceStart: Number((clip.sourceStart + localCut).toFixed(3)) }
      : {}),
  };

  const next = [...clips];
  next.splice(idx, 1, first, second);
  return next;
}

export function mergeVideoClips(clips: VideoClip[], firstClipId: string): VideoClip[] {
  const sorted = [...clips].sort((a, b) => a.startTime - b.startTime);
  const idx = sorted.findIndex((c) => c.id === firstClipId);
  if (idx === -1 || idx >= sorted.length - 1) return clips;

  const first = sorted[idx];
  const second = sorted[idx + 1];
  if (first.assetId !== second.assetId) return clips;

  const merged: VideoClip = {
    ...first,
    duration: Number((first.duration + second.duration).toFixed(3)),
  };

  const next = [...sorted];
  next.splice(idx, 2, merged);
  return next;
}

export function repackVideoClips(clips: VideoClip[]): VideoClip[] {
  const sorted = [...clips].sort((a, b) => a.startTime - b.startTime);
  let cursor = 0;
  return sorted.map((clip) => {
    const updated = { ...clip, startTime: Number(cursor.toFixed(3)) };
    cursor += clip.duration;
    return updated;
  });
}

export function normalizeIntervals(intervals: { start: number; end: number }[]): { start: number; end: number }[] {
  const valid = intervals
    .filter((i) => Number.isFinite(i.start) && Number.isFinite(i.end) && i.end - i.start > 0.04)
    .map((i) => ({ start: Math.max(0, i.start), end: i.end }))
    .sort((a, b) => a.start - b.start);

  if (valid.length === 0) return [];
  const merged: { start: number; end: number }[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.start <= prev.end + 0.02) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Slices a clip around removed intervals and shifts remaining segments left (ripple edit).
 */
export function rippleRemoveFromSegments<
  T extends { id: string; startTime: number; duration: number; sourceStart?: number; speed?: number }
>(
  clips: T[],
  rawIntervals: { start: number; end: number }[],
  idPrefix: string
): T[] {
  const removals = normalizeIntervals(rawIntervals);
  if (removals.length === 0) return clips;

  const shiftAmountBefore = (time: number): number => {
    let total = 0;
    for (const r of removals) {
      if (r.end <= time) total += r.end - r.start;
      else if (r.start < time) total += time - r.start;
    }
    return total;
  };

  const result: T[] = [];

  for (const clip of clips) {
    const clipStart = clip.startTime;
    const clipEnd = clip.startTime + clip.duration;
    let cursor = clipStart;
    const keptRanges: { start: number; end: number }[] = [];

    for (const r of removals) {
      if (r.end <= cursor) continue;
      if (r.start >= clipEnd) break;
      if (r.start > cursor) {
        keptRanges.push({ start: cursor, end: Math.min(r.start, clipEnd) });
      }
      cursor = Math.max(cursor, r.end);
    }
    if (cursor < clipEnd) {
      keptRanges.push({ start: cursor, end: clipEnd });
    }

    keptRanges.forEach((seg, segIdx) => {
      const segDur = seg.end - seg.start;
      if (segDur < 0.06) return;
      const offsetInClip = seg.start - clipStart;
      const speed = typeof clip.speed === 'number' ? clip.speed : 1;
      const shiftedStart = seg.start - shiftAmountBefore(seg.start);

      result.push({
        ...clip,
        id: segIdx === 0 ? clip.id : makeId(idPrefix),
        startTime: Number(Math.max(0, shiftedStart).toFixed(3)),
        duration: Number(segDur.toFixed(3)),
        ...(typeof clip.sourceStart === 'number'
          ? { sourceStart: Number((clip.sourceStart + offsetInClip * speed).toFixed(3)) }
          : {}),
      });
    });
  }

  return result.sort((a, b) => a.startTime - b.startTime);
}

export function applyRippleRemovalsToProject(
  project: ProjectState,
  intervals: RemovalInterval[]
): { project: ProjectState; removedSeconds: number } {
  const active = normalizeIntervals(intervals.filter((i) => i.enabled));
  if (active.length === 0) {
    return { project, removedSeconds: 0 };
  }

  const removedSeconds = Number(
    active.reduce((sum, i) => sum + (i.end - i.start), 0).toFixed(2)
  );

  const nextVideo = rippleRemoveFromSegments(project.videoClips, active, 'vclip');
  const nextAudio = rippleRemoveFromSegments(project.audioClips, active, 'aclip');
  const nextEffects = rippleRemoveFromSegments(project.effectClips, active, 'eclip');

  // Shift text/caption clips and drop word timings inside removed regions
  const nextText: TextClip[] = [];
  for (const tClip of project.textClips) {
    const start = tClip.startTime;
    const end = tClip.startTime + tClip.duration;
    let keptSegments: { start: number; end: number }[] = [];
    let cursor = start;
    for (const r of active) {
      if (r.end <= cursor) continue;
      if (r.start >= end) break;
      if (r.start > cursor) keptSegments.push({ start: cursor, end: r.start });
      cursor = Math.max(cursor, r.end);
    }
    if (cursor < end) keptSegments.push({ start: cursor, end });
    keptSegments = keptSegments.filter((s) => s.end - s.start > 0.08);
    if (keptSegments.length === 0) continue;

    const shiftBefore = (time: number) =>
      active.reduce((acc, r) => {
        if (r.end <= time) return acc + (r.end - r.start);
        if (r.start < time) return acc + (time - r.start);
        return acc;
      }, 0);

    const newStart = keptSegments[0].start - shiftBefore(keptSegments[0].start);
    const totalKeptDur = keptSegments.reduce((acc, s) => acc + (s.end - s.start), 0);

    let nextWords: TextWordTiming[] | undefined;
    if (tClip.words && tClip.words.length > 0) {
      const remapped: TextWordTiming[] = [];
      for (const w of tClip.words) {
        const wAbsStart = start + w.start;
        const wAbsEnd = start + w.end;
        const fullyRemoved = active.some((r) => r.start <= wAbsStart && r.end >= wAbsEnd);
        if (fullyRemoved) continue;
        const rs = Math.max(0, wAbsStart - shiftBefore(wAbsStart) - newStart);
        const re = Math.max(rs + 0.05, wAbsEnd - shiftBefore(wAbsEnd) - newStart);
        remapped.push({ ...w, start: Number(rs.toFixed(3)), end: Number(re.toFixed(3)) });
      }
      nextWords = remapped;
    }

    const updatedText =
      tClip.isCaption && nextWords && nextWords.length > 0
        ? nextWords.map((w) => w.word).join(' ')
        : tClip.text;

    nextText.push({
      ...tClip,
      text: updatedText,
      startTime: Number(Math.max(0, newStart).toFixed(3)),
      duration: Number(totalKeptDur.toFixed(3)),
      words: nextWords,
    });
  }

  const nextLogos = rippleRemoveFromSegments(project.logoClips ?? [], active, 'logo');

  return {
    project: {
      ...project,
      videoClips: nextVideo,
      audioClips: nextAudio,
      textClips: nextText,
      effectClips: nextEffects,
      logoClips: nextLogos,
    },
    removedSeconds,
  };
}

/**
 * Generates evenly spaced Arabic word timings inside a text clip if none exist.
 */
export function buildWordTimings(text: string, duration: number): TextWordTiming[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const step = duration / words.length;
  return words.map((word, idx) => ({
    word,
    start: Number((idx * step).toFixed(3)),
    end: Number(((idx + 1) * step).toFixed(3)),
  }));
}

export function getActiveWordIndex(clip: TextClip, currentTime: number): number {
  const localTime = currentTime - clip.startTime;
  const words = clip.words && clip.words.length > 0 ? clip.words : buildWordTimings(clip.text, clip.duration);
  if (words.length === 0) return -1;
  for (let i = 0; i < words.length; i++) {
    if (localTime >= words[i].start && localTime <= words[i].end) {
      return i;
    }
  }
  return localTime > words[words.length - 1].end ? words.length - 1 : 0;
}

export function snapTimeToEdges(
  candidate: number,
  snapPoints: number[],
  thresholdSec: number = 0.14
): number {
  let closest = candidate;
  let minDiff = thresholdSec;
  for (const pt of snapPoints) {
    const diff = Math.abs(pt - candidate);
    if (diff < minDiff) {
      minDiff = diff;
      closest = pt;
    }
  }
  return Number(Math.max(0, closest).toFixed(3));
}
