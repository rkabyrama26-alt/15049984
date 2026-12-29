import React, { useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Ratio,
  Upload,
} from 'lucide-react';
import type { AspectRatio, MediaAsset, ProjectState, VideoClip } from '../types/editor';
import { formatTimecode, getCanvasDimensions } from '../utils/timeline';
import { MediaElementCache, buildFilterString, renderFrameToCanvas } from '../engine/renderer';

interface PreviewStageProps {
  project: ProjectState;
  assets: MediaAsset[];
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  muted: boolean;
  seekVersion?: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onPlaybackTime?: (time: number) => void;
  onPlaybackEnded?: (endTime: number) => void;
  onToggleMute: () => void;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  onUploadFiles: (files: FileList) => void;
}

const RATIOS: { id: AspectRatio; label: string }[] = [
  { id: '9:16', label: '9:16' },
  { id: '16:9', label: '16:9' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
];

function findActiveVideoClip(clips: VideoClip[], time: number): VideoClip | null {
  if (clips.length === 0) return null;
  let best: VideoClip | null = null;
  for (const c of clips) {
    if (time >= c.startTime && time < c.startTime + c.duration) {
      if (!best || c.startTime > best.startTime) best = c;
    }
  }
  if (best) return best;
  // Hold the last clip when sitting at exact end while paused
  const last = [...clips].sort((a, b) => a.startTime - b.startTime)[clips.length - 1];
  if (last && time >= last.startTime && time <= last.startTime + last.duration + 0.08) {
    return last;
  }
  return null;
}

function dispatchLiveTime(t: number) {
  window.dispatchEvent(new CustomEvent('editor-live-time', { detail: t }));
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  project,
  assets,
  currentTime,
  totalDuration,
  isPlaying,
  muted,
  seekVersion = 0,
  onTogglePlay,
  onSeek,
  onPlaybackTime,
  onPlaybackEnded,
  onToggleMute,
  onAspectRatioChange,
  onUploadFiles,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const hwVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const cacheRef = useRef<MediaElementCache | null>(null);

  const liveTimeRef = useRef(currentTime);
  const lastOverlayDrawPerfRef = useRef(0);
  const overlayDirtyEmptyRef = useRef(true);
  const lastSeekVersionRef = useRef(seekVersion);
  const currentAssetUrlRef = useRef<string>('');
  const pendingSeekTargetRef = useRef<number | null>(null);
  const wallAnchorPerfRef = useRef<number>(0);
  const wallAnchorTimeRef = useRef<number>(0);
  const lastVideoClipIdRef = useRef<string | null>(null);
  const lastActiveSignatureRef = useRef<string>('');
  const timecodeNowRef = useRef<HTMLSpanElement | null>(null);

  const stateRef = useRef({
    project,
    assets,
    currentTime,
    totalDuration,
    isPlaying,
    muted,
    onPlaybackTime,
    onPlaybackEnded,
  });

  stateRef.current = {
    project,
    assets,
    currentTime,
    totalDuration,
    isPlaying,
    muted,
    onPlaybackTime,
    onPlaybackEnded,
  };

  // Helper to get active hardware video clip & asset
  const resolveHwVideo = (time: number) => {
    const { project: p, assets: a } = stateRef.current;
    const clip = findActiveVideoClip(p.videoClips, time);
    if (!clip || clip.mediaType !== 'video') return null;
    const asset = a.find((item) => item.id === clip.assetId);
    if (!asset || !asset.url) return null;
    return { clip, asset };
  };

  const getActiveSignature = (p: ProjectState, t: number): string => {
    const vClip = findActiveVideoClip(p.videoClips, t);
    const effIds = p.effectClips
      .filter((e) => t >= e.startTime && t < e.startTime + e.duration)
      .map((e) => e.id)
      .join(',');
    return `${vClip?.id ?? 'none'}|${effIds}`;
  };

  const hasActiveCanvasOverlayAt = (p: ProjectState, t: number): boolean => {
    for (const tc of p.textClips) {
      if (t >= tc.startTime && t < tc.startTime + tc.duration) return true;
    }
    const logos = p.logoClips;
    if (logos) {
      for (const lc of logos) {
        if (t >= lc.startTime && t < lc.startTime + lc.duration) return true;
      }
    }
    return false;
  };

  const handleHwLoadedMetadata = () => {
    const vid = hwVideoRef.current;
    const pending = pendingSeekTargetRef.current;
    if (!vid || pending === null) return;
    pendingSeekTargetRef.current = null;
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : pending + 1;
    const clamped = Math.max(0, Math.min(dur - 0.02, pending));
    if (Math.abs(vid.currentTime - clamped) > 0.05) {
      try {
        vid.currentTime = clamped;
      } catch {
        // ignore seek before ready
      }
    }
  };

  const syncHwVideoElement = (
    time: number,
    playing: boolean,
    forceSeek: boolean
  ): boolean => {
    const vid = hwVideoRef.current;
    if (!vid) return false;
    const resolved = resolveHwVideo(time);
    if (!resolved) {
      if (!vid.paused) vid.pause();
      lastVideoClipIdRef.current = null;
      return false;
    }

    const { clip, asset } = resolved;
    const { muted: globalMuted } = stateRef.current;
    const switchedAsset = currentAssetUrlRef.current !== asset.url;
    const switchedClip = lastVideoClipIdRef.current !== clip.id;

    if (switchedAsset) {
      currentAssetUrlRef.current = asset.url;
      if (/^https?:\/\//i.test(asset.url)) {
        vid.crossOrigin = 'anonymous';
      } else {
        vid.removeAttribute('crossorigin');
      }
      vid.src = asset.url;
      vid.load();
    }
    lastVideoClipIdRef.current = clip.id;

    const safeSpeed = Math.max(0.25, Math.min(3, clip.speed || 1));
    if (Math.abs(vid.playbackRate - safeSpeed) > 0.01) {
      vid.playbackRate = safeSpeed;
    }
    const targetMuted = globalMuted || clip.muted || clip.volume <= 0.001;
    vid.muted = targetMuted;
    vid.volume = targetMuted ? 0 : Math.max(0, Math.min(1, clip.volume));

    const localTime = Math.max(0, Math.min(clip.duration, time - clip.startTime));
    const sourceTarget = Math.max(0, clip.sourceStart + localTime * safeSpeed);
    const hasDuration = Number.isFinite(vid.duration) && vid.duration > 0;
    const clampedTarget = hasDuration ? Math.min(vid.duration - 0.02, sourceTarget) : sourceTarget;

    if (forceSeek || switchedAsset || switchedClip || !playing) {
      // Generous tolerance when starting/playing avoids flushing the hardware decoder buffer right after play()
      const tolerance = playing ? 0.35 : 0.04;
      if (vid.readyState >= 1) {
        if (!vid.seeking && Math.abs(vid.currentTime - clampedTarget) > tolerance) {
          try {
            vid.currentTime = clampedTarget;
          } catch {
            pendingSeekTargetRef.current = clampedTarget;
          }
        }
      } else {
        pendingSeekTargetRef.current = clampedTarget;
      }
    }

    if (playing) {
      if (vid.paused) {
        vid.play().catch(() => {
          vid.muted = true;
          vid.play().catch(() => undefined);
        });
      }
    } else if (!vid.paused) {
      vid.pause();
    }

    return true;
  };

  const drawOverlayCanvas = (time: number, skipBaseVideo: boolean, playing: boolean) => {
    const canvas = canvasRef.current;
    const cache = cacheRef.current;
    if (!canvas || !cache) return;
    if (!ctxRef.current) {
      ctxRef.current = canvas.getContext('2d', { alpha: true });
    }
    const ctx = ctxRef.current;
    if (!ctx) return;
    const { project: p, assets: a } = stateRef.current;
    renderFrameToCanvas(ctx, p, a, cache, time, canvas.width, canvas.height, playing, {
      skipBaseVideo,
      skipEffects: skipBaseVideo,
    });
  };

  // Init lightweight image/logo cache
  useEffect(() => {
    cacheRef.current = new MediaElementCache(() => {
      if (!stateRef.current.isPlaying) {
        const hasHw = Boolean(resolveHwVideo(liveTimeRef.current));
        drawOverlayCanvas(liveTimeRef.current, hasHw, false);
      }
    });
    document.fonts?.ready.then(() => {
      if (!stateRef.current.isPlaying) {
        const hasHw = Boolean(resolveHwVideo(liveTimeRef.current));
        drawOverlayCanvas(liveTimeRef.current, hasHw, false);
      }
    });
    return () => {
      hwVideoRef.current?.pause();
      cacheRef.current?.dispose();
      cacheRef.current = null;
      ctxRef.current = null;
    };
  }, []);

  // Preload only images & logos into the canvas cache (video goes directly to hwVideoRef!)
  useEffect(() => {
    const cache = cacheRef.current;
    if (!cache) return;
    for (const asset of assets) {
      if (asset.type === 'image') {
        cache.preloadVideo(asset);
      }
    }
  }, [assets]);

  // Sync paused / seek / edit states immediately
  useEffect(() => {
    // 540px short side for live overlay canvas cuts pixel work by 44% while staying razor-sharp
    // (Final export always renders at full 720p / 1080p / 2K!)
    const dims = getCanvasDimensions(project.aspectRatio, 540);
    if (canvasRef.current) {
      if (canvasRef.current.width !== dims.width || canvasRef.current.height !== dims.height) {
        canvasRef.current.width = dims.width;
        canvasRef.current.height = dims.height;
      }
    }

    const explicitSeek = seekVersion !== lastSeekVersionRef.current;
    if (explicitSeek) {
      lastSeekVersionRef.current = seekVersion;
      liveTimeRef.current = currentTime;
      wallAnchorTimeRef.current = currentTime;
      wallAnchorPerfRef.current = performance.now();
      dispatchLiveTime(currentTime);
    }

    if (!isPlaying) {
      liveTimeRef.current = currentTime;
      const hasHw = syncHwVideoElement(currentTime, false, true);
      drawOverlayCanvas(currentTime, hasHw, false);
      dispatchLiveTime(currentTime);
    } else if (explicitSeek) {
      const hasHw = syncHwVideoElement(currentTime, true, true);
      drawOverlayCanvas(currentTime, hasHw, true);
    } else {
      // Update muted/volume/speed live if user toggles them while playing
      const vid = hwVideoRef.current;
      const resolved = resolveHwVideo(liveTimeRef.current);
      if (vid && resolved) {
        const targetMuted = muted || resolved.clip.muted || resolved.clip.volume <= 0.001;
        vid.muted = targetMuted;
        vid.volume = targetMuted ? 0 : Math.max(0, Math.min(1, resolved.clip.volume));
        vid.playbackRate = Math.max(0.25, Math.min(3, resolved.clip.speed || 1));
      }
    }
  }, [project, assets, currentTime, isPlaying, muted, seekVersion]);

  // Ultra-smooth hardware-video-mastered playback loop (ZERO React re-render storm!)
  useEffect(() => {
    if (!isPlaying) {
      hwVideoRef.current?.pause();
      cacheRef.current?.setPlayingState(false);
      return;
    }

    const { totalDuration: dur, project: p } = stateRef.current;
    const startAt = stateRef.current.currentTime >= dur - 0.05 ? 0 : stateRef.current.currentTime;
    liveTimeRef.current = startAt;
    wallAnchorTimeRef.current = startAt;
    wallAnchorPerfRef.current = performance.now();
    lastOverlayDrawPerfRef.current = 0;
    lastActiveSignatureRef.current = getActiveSignature(p, startAt);

    cacheRef.current?.setPlayingState(true);
    const startHasHw = syncHwVideoElement(startAt, true, false);
    if (hasActiveCanvasOverlayAt(p, startAt) || !startHasHw) {
      drawOverlayCanvas(startAt, startHasHw, true);
      overlayDirtyEmptyRef.current = false;
    } else if (!overlayDirtyEmptyRef.current && canvasRef.current && ctxRef.current) {
      ctxRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      overlayDirtyEmptyRef.current = true;
    }

    let rafId = 0;
    const loop = () => {
      const {
        project: currProject,
        totalDuration: maxDur,
        onPlaybackTime: reportTime,
        onPlaybackEnded: reportEnded,
      } = stateRef.current;

      const vid = hwVideoRef.current;
      const active = resolveHwVideo(liveTimeRef.current);
      let nextTime = liveTimeRef.current;

      if (active && vid) {
        if (vid.ended) {
          const clipEnd = active.clip.startTime + active.clip.duration;
          if (clipEnd >= maxDur - 0.04) {
            liveTimeRef.current = maxDur;
            if (timecodeNowRef.current) timecodeNowRef.current.textContent = formatTimecode(maxDur);
            dispatchLiveTime(maxDur);
            drawOverlayCanvas(maxDur, true, false);
            reportEnded?.(maxDur);
            return;
          }
          nextTime = clipEnd + 0.01;
          wallAnchorTimeRef.current = nextTime;
          wallAnchorPerfRef.current = performance.now();
          syncHwVideoElement(nextTime, true, true);
          reportTime?.(nextTime);
        } else if (!vid.paused && !vid.seeking && vid.readyState >= 2) {
          // True hardware decoder master clock — zero seek thrashing, zero drift!
          const speed = Math.max(0.25, Math.min(3, active.clip.speed || 1));
          const vidTimelineTime = active.clip.startTime + (vid.currentTime - active.clip.sourceStart) / speed;
          nextTime = Math.max(
            active.clip.startTime,
            Math.min(active.clip.startTime + active.clip.duration, vidTimelineTime)
          );
          wallAnchorTimeRef.current = nextTime;
          wallAnchorPerfRef.current = performance.now();

          if (vid.currentTime >= active.clip.sourceStart + active.clip.duration * speed - 0.03) {
            const clipEnd = active.clip.startTime + active.clip.duration;
            if (clipEnd >= maxDur - 0.04) {
              liveTimeRef.current = maxDur;
              if (timecodeNowRef.current) timecodeNowRef.current.textContent = formatTimecode(maxDur);
              dispatchLiveTime(maxDur);
              drawOverlayCanvas(maxDur, true, false);
              reportEnded?.(maxDur);
              return;
            }
            nextTime = clipEnd + 0.01;
            wallAnchorTimeRef.current = nextTime;
            wallAnchorPerfRef.current = performance.now();
            syncHwVideoElement(nextTime, true, true);
            reportTime?.(nextTime);
          }
        }
        // If vid.seeking or buffering (readyState < 2), hold cleanly until next ready frame (NO deadlock seeking!)
      } else {
        // Wall-clock fallback only for pure image / text / logo timelines
        const elapsed = (performance.now() - wallAnchorPerfRef.current) / 1000;
        nextTime = wallAnchorTimeRef.current + elapsed;
        if (vid && !vid.paused) vid.pause();
      }

      if (nextTime >= maxDur) {
        liveTimeRef.current = maxDur;
        if (timecodeNowRef.current) timecodeNowRef.current.textContent = formatTimecode(maxDur);
        dispatchLiveTime(maxDur);
        const endHw = resolveHwVideo(maxDur);
        drawOverlayCanvas(maxDur, Boolean(endHw), false);
        reportEnded?.(maxDur);
        return;
      }

      liveTimeRef.current = nextTime;

      // Update playhead needle (60fps GPU transform) + DOM timecode text node directly (ZERO React re-render!)
      dispatchLiveTime(nextTime);
      if (timecodeNowRef.current) {
        const formatted = formatTimecode(nextTime);
        if (timecodeNowRef.current.textContent !== formatted) {
          timecodeNowRef.current.textContent = formatted;
        }
      }

      // Only trigger a React state sync when the active video clip or GPU effect set actually transitions!
      const sig = getActiveSignature(currProject, nextTime);
      if (sig !== lastActiveSignatureRef.current) {
        lastActiveSignatureRef.current = sig;
        reportTime?.(nextTime);
      }

      // Only redraw overlay canvas when text/logo overlays ACTUALLY intersect nextTime, throttled to ~24fps
      const nowHw = Boolean(resolveHwVideo(nextTime));
      const overlayActive = hasActiveCanvasOverlayAt(currProject, nextTime);
      const nowPerf = performance.now();
      if (!nowHw || overlayActive) {
        if (nowPerf - lastOverlayDrawPerfRef.current >= 42) {
          lastOverlayDrawPerfRef.current = nowPerf;
          drawOverlayCanvas(nextTime, nowHw, true);
          overlayDirtyEmptyRef.current = false;
        }
      } else if (!overlayDirtyEmptyRef.current && canvasRef.current && ctxRef.current) {
        ctxRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        overlayDirtyEmptyRef.current = true;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      cacheRef.current?.setPlayingState(false);
      // Sync exact stop frame to React state once on pause
      stateRef.current.onPlaybackTime?.(liveTimeRef.current);
    };
  }, [isPlaying]);

  const handleUserTogglePlay = () => {
    // Unlock native hardware video playback & audio directly inside the user tap gesture (without flush-seeking!)
    if (!isPlaying && hwVideoRef.current) {
      const targetTime = currentTime >= totalDuration - 0.05 ? 0 : currentTime;
      const resolved = resolveHwVideo(targetTime);
      if (resolved) {
        const vid = hwVideoRef.current;
        if (currentAssetUrlRef.current !== resolved.asset.url) {
          currentAssetUrlRef.current = resolved.asset.url;
          vid.src = resolved.asset.url;
          vid.load();
        }
        const targetMuted = muted || resolved.clip.muted || resolved.clip.volume <= 0.001;
        vid.muted = targetMuted;
        vid.volume = targetMuted ? 0 : Math.max(0, Math.min(1, resolved.clip.volume));
        if (vid.paused) {
          vid.play().catch(() => {
            vid.muted = true;
            vid.play().catch(() => undefined);
          });
        }
      }
    }
    onTogglePlay();
  };

  const handleFullscreen = () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      stageRef.current.requestFullscreen?.().catch(() => undefined);
    }
  };

  const dims = getCanvasDimensions(project.aspectRatio, 540);
  const isEmpty =
    project.videoClips.length === 0 &&
    project.textClips.length === 0 &&
    (project.logoClips?.length ?? 0) === 0;

  const activeClip = findActiveVideoClip(project.videoClips, currentTime);
  const showHwVideo = Boolean(activeClip && activeClip.mediaType === 'video');
  const hwFilter = activeClip && showHwVideo ? buildFilterString(activeClip) : 'none';
  const hwTransform =
    activeClip && showHwVideo
      ? `scale(${activeClip.scale}) rotate(${activeClip.rotation}deg) translateZ(0)`
      : 'translateZ(0)';
  const hwVignette = activeClip && showHwVideo ? activeClip.adjustments.vignette : 0;
  const activeGpuEffects = showHwVideo
    ? project.effectClips.filter(
        (eff) => currentTime >= eff.startTime && currentTime < eff.startTime + eff.duration
      )
    : [];

  return (
    <section
      ref={stageRef}
      aria-label="منطقة معاينة الفيديو"
      className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden gap-2"
    >
      <input
        ref={uploadRef}
        type="file"
        multiple
        accept="video/*,image/*,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Hardware-isolated GPU video frame so decoding never repaints frosted UI panels */}
      <div className="flex-1 min-h-0 flex items-center justify-center px-2 pt-1 overflow-hidden">
        <div
          className="relative max-w-full max-h-full flex items-center justify-center rounded-[22px] overflow-hidden bg-black shadow-2xl shadow-black/60 border border-white/15 ring-1 ring-white/5"
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
            contain: 'layout paint',
            isolation: 'isolate',
            transform: 'translateZ(0)',
          }}
        >
          {/* Direct GPU-accelerated native video layer (zero canvas copy, zero stutter!) */}
          <video
            ref={hwVideoRef}
            playsInline
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={handleHwLoadedMetadata}
            onClick={isEmpty ? undefined : handleUserTogglePlay}
            className={`absolute inset-0 w-full h-full ${
              activeClip?.fit === 'contain' ? 'object-contain' : 'object-cover'
            } ${showHwVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'} ${
              isEmpty ? '' : 'cursor-pointer'
            }`}
            style={{
              filter: hwFilter !== 'none' ? hwFilter : undefined,
              opacity: showHwVideo ? activeClip!.opacity : 0,
              transform: hwTransform,
              backfaceVisibility: 'hidden',
            }}
          />

          {/* Hardware radial vignette overlay */}
          {showHwVideo && hwVignette > 0 && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: `radial-gradient(circle, rgba(0,0,0,0) 48%, rgba(0,0,0,${(
                  (hwVignette / 100) *
                  0.48
                ).toFixed(3)}) 100%)`,
              }}
            />
          )}

          {/* Pure GPU-composited visual effect layers (subtle cinema-grade, ZERO Canvas 2D cost!) */}
          {activeGpuEffects.map((eff) => {
            const intensity = Math.max(0.1, Math.min(1, eff.intensity));
            if (eff.effectType === 'vignette') {
              return (
                <div
                  key={eff.id}
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 46%, rgba(4,6,12,${(0.52 * intensity).toFixed(2)}) 100%)`,
                  }}
                />
              );
            }
            if (eff.effectType === 'lightLeak') {
              return (
                <div
                  key={eff.id}
                  className="absolute inset-[-10%] pointer-events-none fx-light-leak"
                  style={{
                    background: `radial-gradient(ellipse at 14% 12%, rgba(255,228,181,${(0.28 * intensity).toFixed(2)}) 0%, rgba(245,179,98,${(0.12 * intensity).toFixed(2)}) 34%, rgba(0,0,0,0) 68%), radial-gradient(ellipse at 86% 88%, rgba(94,234,212,${(0.12 * intensity).toFixed(2)}) 0%, rgba(0,0,0,0) 58%)`,
                  }}
                />
              );
            }
            if (eff.effectType === 'dreamy') {
              return (
                <div
                  key={eff.id}
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: `radial-gradient(ellipse at 25% 20%, rgba(255,244,230,${(0.18 * intensity).toFixed(2)}) 0%, transparent 56%), radial-gradient(ellipse at 80% 80%, rgba(165,243,252,${(0.14 * intensity).toFixed(2)}) 0%, transparent 54%)`,
                  }}
                />
              );
            }
            if (eff.effectType === 'letterbox') {
              const pct = (5 + intensity * 4.5).toFixed(2);
              return (
                <React.Fragment key={eff.id}>
                  <div className="absolute top-0 inset-x-0 bg-[#040507] pointer-events-none" style={{ height: `${pct}%` }} />
                  <div className="absolute bottom-0 inset-x-0 bg-[#040507] pointer-events-none" style={{ height: `${pct}%` }} />
                </React.Fragment>
              );
            }
            if (eff.effectType === 'grain') {
              return (
                <div
                  key={eff.id}
                  className="absolute inset-[-6%] pointer-events-none fx-grain"
                  style={{ opacity: Number((0.18 * intensity).toFixed(2)) }}
                />
              );
            }
            if (eff.effectType === 'vhs') {
              return (
                <div key={eff.id} className="absolute inset-0 pointer-events-none overflow-hidden">
                  <div className="absolute inset-0 fx-vhs-scanlines" style={{ opacity: intensity }} />
                  <div
                    className="absolute inset-x-0 h-[3px] fx-vhs-bar"
                    style={{ background: `rgba(0, 209, 199, ${(0.36 * intensity).toFixed(2)})` }}
                  />
                </div>
              );
            }
            if (eff.effectType === 'glitch') {
              return (
                <div key={eff.id} className="absolute inset-0 pointer-events-none overflow-hidden fx-glitch-strip">
                  <div
                    className="absolute inset-x-[2%] top-[30%] h-[7%]"
                    style={{ background: `rgba(0,255,240,${(0.22 * intensity).toFixed(2)})` }}
                  />
                  <div
                    className="absolute inset-x-0 top-[62%] h-[5%]"
                    style={{ background: `rgba(255,40,90,${(0.22 * intensity).toFixed(2)})` }}
                  />
                </div>
              );
            }
            if (eff.effectType === 'pulse') {
              return (
                <div
                  key={eff.id}
                  className="absolute inset-0 pointer-events-none fx-pulse-border rounded-[22px]"
                  style={{
                    boxShadow: `inset 0 0 0 5px rgba(94, 234, 212, ${(0.36 * intensity).toFixed(2)})`,
                  }}
                />
              );
            }
            return null;
          })}

          {/* Lightweight transparent overlay canvas for Arabic text, captions & logos */}
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            width={dims.width}
            height={dims.height}
            onClick={isEmpty ? undefined : handleUserTogglePlay}
            className={`relative z-10 w-full h-full object-contain block ${
              showHwVideo ? 'pointer-events-none' : isEmpty ? '' : 'cursor-pointer'
            }`}
          />

          {isEmpty && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-5 bg-black/30">
              <button
                type="button"
                onClick={() => uploadRef.current?.click()}
                className="group flex flex-col items-center gap-3 p-5 rounded-[24px] ios-glass-card border border-dashed border-white/25 hover:border-teal-300/70 transition-all max-w-[230px] w-full"
              >
                <span className="w-12 h-12 ios-icon-tile-active text-white flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </span>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-white">أضف فيديو أو صورة</p>
                  <p className="text-[10px] text-white/65 leading-relaxed">
                    اضغط للرفع من جهازك أو اسحب الملف إلى هنا
                  </p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Floating frosted glass transport & aspect ratio bar */}
      <div className="h-[46px] shrink-0 mx-1 sm:mx-2 mb-0.5 px-2.5 sm:px-4 rounded-[18px] ios-glass-chrome border flex items-center justify-between gap-2">
        {/* Aspect Ratio Selector */}
        <div className="flex items-center gap-1 min-w-0">
          <Ratio className="w-3.5 h-3.5 text-white/55 hidden sm:block shrink-0 ml-1" />
          <div className="flex items-center bg-black/25 border border-white/10 rounded-xl p-0.5">
            {RATIOS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onAspectRatioChange(r.id)}
                className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-mono tabular-nums rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  project.aspectRatio === r.id
                    ? 'bg-white/18 text-teal-200 font-semibold shadow-sm'
                    : 'text-white/60 hover:text-white'
                }`}
                aria-label={`نسبة العرض ${r.label}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Center Playback Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="الانتقال إلى البداية"
            className="h-8 w-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/12 transition-colors"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleUserTogglePlay}
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            className="h-9 w-9 rounded-full ios-accent-btn flex items-center justify-center"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current mr-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => onSeek(totalDuration)}
            aria-label="الانتقال إلى النهاية"
            className="h-8 w-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/12 transition-colors"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <div
            dir="ltr"
            data-testid="timecode-display"
            className="hidden sm:flex items-center gap-1 font-mono tabular-nums text-[12px] text-white/90 pr-1"
          >
            <span ref={timecodeNowRef} className="text-teal-200 font-semibold">{formatTimecode(currentTime)}</span>
            <span className="text-white/35">/</span>
            <span className="text-white/60">
              {formatTimecode(
                project.videoClips.length === 0 &&
                  project.audioClips.length === 0 &&
                  project.textClips.length === 0 &&
                  project.effectClips.length === 0 &&
                  (project.logoClips?.length ?? 0) === 0
                  ? 0
                  : totalDuration
              )}
            </span>
          </div>
        </div>

        {/* Right utilities */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="h-8 w-8 rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/12 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="ملء الشاشة"
            className="hidden sm:flex h-8 w-8 rounded-xl items-center justify-center text-white/80 hover:text-white hover:bg-white/12 transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
