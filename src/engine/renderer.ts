import type {
  EffectClip,
  LogoClip,
  MediaAsset,
  ProjectState,
  TextClip,
  VideoClip,
} from '../types/editor';
import { FILTER_PRESETS } from '../data/presets';
import { buildWordTimings, getActiveWordIndex } from '../utils/timeline';

export class MediaElementCache {
  private images = new Map<string, HTMLImageElement>();
  private videos = new Map<string, HTMLVideoElement>();
  private pendingSeeks = new Map<string, number>();
  private onReady?: () => void;
  private suppressReadyCallbacks = false;

  constructor(onReady?: () => void) {
    this.onReady = onReady;
  }

  setPlayingState(playing: boolean) {
    this.suppressReadyCallbacks = playing;
  }

  private notifyReady() {
    if (!this.suppressReadyCallbacks) {
      this.onReady?.();
    }
  }

  private getImageByKey(key: string, url: string): HTMLImageElement | null {
    const existing = this.images.get(key);
    if (existing) {
      if (existing.dataset.srcUrl === url) {
        return existing.complete && existing.naturalWidth > 0 ? existing : null;
      }
      this.images.delete(key);
    }

    const img = new Image();
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
    }
    img.dataset.srcUrl = url;
    img.onload = () => {
      this.notifyReady();
    };
    img.src = url;
    this.images.set(key, img);
    return null;
  }

  getImage(asset: MediaAsset): HTMLImageElement | null {
    return this.getImageByKey(asset.id, asset.url);
  }

  getThumbnail(asset: MediaAsset): HTMLImageElement | null {
    if (!asset.thumbnailUrl) return null;
    return this.getImageByKey(`thumb_${asset.id}`, asset.thumbnailUrl);
  }

  getVideo(asset: MediaAsset): HTMLVideoElement {
    const existing = this.videos.get(asset.id);
    if (existing && existing.dataset.srcUrl === asset.url) {
      return existing;
    }
    if (existing) {
      existing.pause();
      existing.removeAttribute('src');
      existing.load();
      this.videos.delete(asset.id);
    }

    const vid = document.createElement('video');
    // Never set crossOrigin on blob:/data: URLs (causes load/decode issues in WebKit/Chrome)
    if (/^https?:\/\//i.test(asset.url)) {
      vid.crossOrigin = 'anonymous';
    }
    vid.dataset.srcUrl = asset.url;
    vid.muted = true; // audio handled cleanly by TimelineAudioMixer
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');

    const applyPendingSeek = () => {
      const pending = this.pendingSeeks.get(asset.id);
      if (typeof pending === 'number' && vid.readyState >= 1) {
        this.pendingSeeks.delete(asset.id);
        const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : pending + 1;
        const clamped = Math.max(0, Math.min(dur - 0.01, pending));
        if (Math.abs(vid.currentTime - clamped) > 0.02) {
          try {
            vid.currentTime = clamped;
          } catch {
            // ignore
          }
        }
      }
    };

    vid.onloadedmetadata = () => {
      applyPendingSeek();
      // Force browsers to decode and present frame 0 immediately without user scrubbing
      if (vid.readyState < 2 && vid.paused && vid.currentTime === 0 && !vid.seeking) {
        const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 1;
        try {
          vid.currentTime = Math.min(0.001, dur * 0.01);
        } catch {
          // ignore
        }
      }
      this.notifyReady();
    };
    vid.onloadeddata = () => {
      applyPendingSeek();
      this.notifyReady();
    };
    vid.oncanplay = () => {
      this.notifyReady();
    };
    vid.onseeked = () => {
      applyPendingSeek();
      this.notifyReady();
    };
    vid.src = asset.url;
    vid.load();
    this.videos.set(asset.id, vid);
    return vid;
  }

  preloadVideo(asset: MediaAsset) {
    if (asset.type === 'video' && asset.url) {
      this.getVideo(asset);
    } else if (asset.type === 'image' && asset.url) {
      this.getImage(asset);
    }
  }

  unlockVideos(activeAssetId?: string) {
    for (const [id, vid] of this.videos.entries()) {
      if (activeAssetId && id !== activeAssetId) {
        if (!vid.paused) vid.pause();
        continue;
      }
      vid.muted = true;
      if (vid.paused) {
        vid.play().catch(() => undefined);
      }
    }
  }

  pauseInactiveExcept(activeIds: Set<string>) {
    for (const [id, vid] of this.videos.entries()) {
      if (!activeIds.has(id) && !vid.paused) {
        vid.pause();
      }
    }
  }

  syncVideoTime(asset: MediaAsset, targetTime: number, isPlaying: boolean, speed: number): HTMLVideoElement {
    const vid = this.getVideo(asset);
    const hasDuration = Number.isFinite(vid.duration) && vid.duration > 0;
    const clamped = Math.max(0, hasDuration ? Math.min(vid.duration - 0.01, targetTime) : targetTime);
    const safeSpeed = Math.max(0.25, Math.min(3, speed));
    if (Math.abs(vid.playbackRate - safeSpeed) > 0.01) {
      vid.playbackRate = safeSpeed;
    }

    if (vid.readyState < 1) {
      this.pendingSeeks.set(asset.id, clamped);
    } else if (!vid.seeking) {
      const drift = Math.abs(vid.currentTime - clamped);
      // Generous threshold during playback so hardware decoding stays buttery-smooth with zero seek stutter
      const threshold = isPlaying ? 1.2 : 0.04;
      if (drift > threshold) {
        try {
          vid.currentTime = clamped;
        } catch {
          this.pendingSeeks.set(asset.id, clamped);
        }
      }
    }

    if (isPlaying) {
      if (vid.paused && vid.readyState >= 1) {
        vid.play().catch(() => undefined);
      }
    } else if (!vid.paused) {
      vid.pause();
    }
    return vid;
  }

  pauseAll() {
    for (const vid of this.videos.values()) {
      if (!vid.paused) vid.pause();
    }
  }

  dispose() {
    this.pauseAll();
    for (const vid of this.videos.values()) {
      vid.removeAttribute('src');
      vid.load();
    }
    this.videos.clear();
    this.images.clear();
    this.pendingSeeks.clear();
  }
}

export function buildFilterString(clip: VideoClip): string {
  const preset = FILTER_PRESETS.find((p) => p.id === clip.filterPreset);
  const parts: string[] = [];
  if (preset && preset.cssFilter !== 'none') parts.push(preset.cssFilter);
  const adj = clip.adjustments;
  if (adj.brightness !== 0) parts.push(`brightness(${(1 + adj.brightness / 100).toFixed(2)})`);
  if (adj.contrast !== 0) parts.push(`contrast(${(1 + adj.contrast / 100).toFixed(2)})`);
  if (adj.saturation !== 0) parts.push(`saturate(${(1 + adj.saturation / 100).toFixed(2)})`);
  if (adj.blur > 0) parts.push(`blur(${adj.blur}px)`);
  if (adj.sepia > 0) parts.push(`sepia(${(adj.sepia / 100).toFixed(2)})`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function drawMediaFit(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  fit: 'cover' | 'contain'
) {
  if (srcW <= 0 || srcH <= 0) return;
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  let drawW = dstW;
  let drawH = dstH;

  if (fit === 'cover') {
    if (srcRatio > dstRatio) {
      drawH = dstH;
      drawW = dstH * srcRatio;
    } else {
      drawW = dstW;
      drawH = dstW / srcRatio;
    }
  } else {
    if (srcRatio > dstRatio) {
      drawW = dstW;
      drawH = dstW / srcRatio;
    } else {
      drawH = dstH;
      drawW = dstH * srcRatio;
    }
  }

  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
}

function drawSingleVideoClip(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  asset: MediaAsset,
  cache: MediaElementCache,
  width: number,
  height: number,
  localTime: number,
  isPlaying: boolean,
  transitionProgress: number // 0..1 (1 means fully entered)
) {
  let source: CanvasImageSource | null = null;
  let srcW = 0;
  let srcH = 0;

  if (clip.mediaType === 'image') {
    const img = cache.getImage(asset);
    if (!img) {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#141923');
      grad.addColorStop(1, '#0c0d10');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      return;
    }
    source = img;
    srcW = img.naturalWidth;
    srcH = img.naturalHeight;
  } else {
    const vid = cache.syncVideoTime(asset, clip.sourceStart + localTime * clip.speed, isPlaying, clip.speed);
    if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
      source = vid;
      srcW = vid.videoWidth;
      srcH = vid.videoHeight;
    } else {
      // Show cached thumbnail immediately while the video element decodes frame 0
      const thumb = cache.getThumbnail(asset);
      if (!thumb) return;
      source = thumb;
      srcW = thumb.naturalWidth;
      srcH = thumb.naturalHeight;
    }
  }

  // Smooth easing for transition
  const ease = 1 - Math.pow(1 - Math.max(0, Math.min(1, transitionProgress)), 3);

  // Subtle Ken Burns motion for images
  let kbScale = 1;
  let kbX = 0;
  let kbY = 0;
  if (clip.mediaType === 'image' && clip.kenBurns && clip.kenBurns !== 'none') {
    const p = Math.max(0, Math.min(1, localTime / Math.max(0.1, clip.duration)));
    if (clip.kenBurns === 'zoomIn') kbScale = 1 + p * 0.08;
    else if (clip.kenBurns === 'zoomOut') kbScale = 1.09 - p * 0.08;
    else if (clip.kenBurns === 'panRight') {
      kbScale = 1.08;
      kbX = (-0.03 + p * 0.06) * width;
    } else if (clip.kenBurns === 'panLeft') {
      kbScale = 1.08;
      kbX = (0.03 - p * 0.06) * width;
    }
  }

  ctx.save();

  // Transition transforms
  let tx = width / 2 + kbX;
  let ty = height / 2 + kbY;
  let scale = clip.scale * kbScale;
  let alpha = clip.opacity;
  let flashOverlay = 0;

  if (clip.transitionIn !== 'none' && transitionProgress < 1) {
    switch (clip.transitionIn) {
      case 'fade':
        alpha *= ease;
        break;
      case 'slideLeft':
        tx += (1 - ease) * width;
        break;
      case 'slideRight':
        tx -= (1 - ease) * width;
        break;
      case 'zoomIn':
        scale *= 1.38 - ease * 0.38;
        alpha *= ease;
        break;
      case 'wipe':
        ctx.beginPath();
        ctx.rect(0, 0, width * ease, height);
        ctx.clip();
        break;
      case 'flash':
        flashOverlay = (1 - ease) * 0.9;
        break;
    }
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const filterStr = buildFilterString(clip);
  if (filterStr !== 'none') {
    ctx.filter = filterStr;
  }
  ctx.translate(tx, ty);
  ctx.rotate((clip.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);

  drawMediaFit(ctx, source, srcW, srcH, width, height, clip.fit);
  ctx.restore();

  // Per-clip vignette adjustment
  if (clip.adjustments.vignette > 0) {
    const vStrength = (clip.adjustments.vignette / 100) * 0.65;
    const rad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.32,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    rad.addColorStop(0, 'rgba(0,0,0,0)');
    rad.addColorStop(1, `rgba(0,0,0,${vStrength.toFixed(3)})`);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);
  }

  if (flashOverlay > 0.01) {
    ctx.fillStyle = `rgba(255,255,255,${flashOverlay.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawEffectOverlay(
  ctx: CanvasRenderingContext2D,
  effect: EffectClip,
  width: number,
  height: number,
  currentTime: number
) {
  const intensity = Math.max(0.1, Math.min(1, effect.intensity));
  ctx.save();

  switch (effect.effectType) {
    case 'vignette': {
      const rad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.25,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.72
      );
      rad.addColorStop(0, 'rgba(0,0,0,0)');
      rad.addColorStop(1, `rgba(0,0,0,${(0.75 * intensity).toFixed(2)})`);
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'lightLeak': {
      const shift = Math.sin(currentTime * 1.4) * width * 0.14;
      const grad = ctx.createRadialGradient(
        width * 0.15 + shift,
        height * 0.2,
        width * 0.05,
        width * 0.25 + shift,
        height * 0.25,
        width * 0.9
      );
      grad.addColorStop(0, `rgba(251,146,60,${(0.45 * intensity).toFixed(2)})`);
      grad.addColorStop(0.5, `rgba(234,88,12,${(0.18 * intensity).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'grain': {
      // Cached tiny noise pattern (100x faster than 160 sin/fillRect calls per frame!)
      const pat = getCachedGrainPattern(ctx);
      if (pat) {
        const ox = Math.floor((currentTime * 37) % 96);
        const oy = Math.floor((currentTime * 53) % 96);
        ctx.save();
        ctx.globalAlpha = 0.14 * intensity;
        ctx.translate(-ox, -oy);
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, width + 96, height + 96);
        ctx.restore();
      }
      break;
    }
    case 'vhs': {
      const scanPat = getCachedVhsPattern(ctx);
      if (scanPat) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, intensity);
        ctx.fillStyle = scanPat;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      ctx.strokeStyle = `rgba(0,209,199,${(0.26 * intensity).toFixed(2)})`;
      ctx.lineWidth = 3;
      const barY = ((currentTime * 110) % (height + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(0, barY);
      ctx.lineTo(width, barY);
      ctx.stroke();
      break;
    }
    case 'glitch': {
      const trigger = Math.sin(currentTime * 14) > 0.72;
      if (trigger) {
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(0,255,240,${(0.18 * intensity).toFixed(2)})`;
        ctx.fillRect(width * 0.02, height * 0.3, width * 0.96, height * 0.08);
        ctx.fillStyle = `rgba(255,40,90,${(0.18 * intensity).toFixed(2)})`;
        ctx.fillRect(0, height * 0.62, width * 0.95, height * 0.05);
      }
      break;
    }
    case 'pulse': {
      const beat = Math.max(0, Math.sin(currentTime * Math.PI * 2));
      ctx.strokeStyle = `rgba(0,209,199,${(beat * 0.28 * intensity).toFixed(2)})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, width - 20, height - 20);
      break;
    }
    case 'dreamy': {
      // Soft atmospheric pastel glow layered like CapCut Dreamy Glow
      ctx.globalCompositeOperation = 'screen';
      const glowA = ctx.createRadialGradient(
        width * 0.3,
        height * 0.28,
        width * 0.04,
        width * 0.35,
        height * 0.32,
        width * 0.72
      );
      glowA.addColorStop(0, `rgba(255,190,235,${(0.32 * intensity).toFixed(2)})`);
      glowA.addColorStop(0.55, `rgba(180,210,255,${(0.14 * intensity).toFixed(2)})`);
      glowA.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowA;
      ctx.fillRect(0, 0, width, height);

      const glowB = ctx.createRadialGradient(
        width * 0.75,
        height * 0.72,
        width * 0.02,
        width * 0.7,
        height * 0.68,
        width * 0.65
      );
      glowB.addColorStop(0, `rgba(155,245,240,${(0.24 * intensity).toFixed(2)})`);
      glowB.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowB;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'letterbox': {
      const barH = Math.round(height * (0.06 + intensity * 0.065));
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, width, barH);
      ctx.fillRect(0, height - barH, width, barH);
      break;
    }
  }

  ctx.restore();
}

// Reusable scratch canvas for frosted glass sampling (eliminates per-frame GC pauses for smooth 60fps)
let sharedFrostCanvas: HTMLCanvasElement | null = null;
function getSharedFrostCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || w < 4 || h < 4) return null;
  if (!sharedFrostCanvas) {
    sharedFrostCanvas = document.createElement('canvas');
  }
  if (sharedFrostCanvas.width !== w || sharedFrostCanvas.height !== h) {
    sharedFrostCanvas.width = w;
    sharedFrostCanvas.height = h;
  }
  return sharedFrostCanvas;
}

// Cached noise & scanline patterns so grain/VHS effects render in a single fillRect call
let cachedGrainCanvas: HTMLCanvasElement | null = null;
function getCachedGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!cachedGrainCanvas) {
    cachedGrainCanvas = document.createElement('canvas');
    cachedGrainCanvas.width = 96;
    cachedGrainCanvas.height = 96;
    const g = cachedGrainCanvas.getContext('2d');
    if (g) {
      g.fillStyle = '#FFFFFF';
      for (let i = 0; i < 240; i++) {
        const rx = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
        const ry = ((Math.sin(i * 78.233 + 1.7) * 24634.6345) % 1 + 1) % 1;
        g.fillRect(rx * 96, ry * 96, 1.5, 1.5);
      }
    }
  }
  return ctx.createPattern(cachedGrainCanvas, 'repeat');
}

let cachedVhsCanvas: HTMLCanvasElement | null = null;
function getCachedVhsPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!cachedVhsCanvas) {
    cachedVhsCanvas = document.createElement('canvas');
    cachedVhsCanvas.width = 2;
    cachedVhsCanvas.height = 6;
    const g = cachedVhsCanvas.getContext('2d');
    if (g) {
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(0, 0, 2, 2);
    }
  }
  return ctx.createPattern(cachedVhsCanvas, 'repeat');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawLogoOverlay(
  ctx: CanvasRenderingContext2D,
  clip: LogoClip,
  asset: MediaAsset | undefined,
  cache: MediaElementCache,
  width: number,
  height: number,
  currentTime: number,
  isPlaying: boolean
) {
  const localTime = Math.max(0, currentTime - clip.startTime);
  const duration = Math.max(0.2, clip.duration);
  const scaleFactor = width / 1080;
  const spd = Math.max(0.4, Math.min(2.5, clip.speed || 1));
  const phase = (localTime * spd) % 3.6; // smooth repeating cycle in seconds
  const enterEase = isPlaying ? 1 - Math.pow(1 - Math.min(1, localTime / 0.45), 3) : 1;

  // Measure draw box first
  let imgSource: HTMLImageElement | null = null;
  let drawW = 190 * scaleFactor * clip.scale;
  let drawH = 190 * scaleFactor * clip.scale;
  let labelText = '';
  let fontSize = Math.max(11, Math.round(52 * scaleFactor * clip.scale));

  if (clip.kind === 'image' && asset) {
    imgSource = cache.getImage(asset);
    if (!imgSource) return;
    const natRatio = imgSource.naturalWidth / Math.max(1, imgSource.naturalHeight);
    const maxDim = 210 * scaleFactor * clip.scale;
    if (natRatio >= 1) {
      drawW = maxDim;
      drawH = maxDim / natRatio;
    } else {
      drawH = maxDim;
      drawW = maxDim * natRatio;
    }
  } else {
    labelText = (clip.text || clip.name || 'شعار').trim();
    ctx.save();
    ctx.font = `800 ${fontSize}px "Alexandria", "Cairo", sans-serif`;
    const mW = ctx.measureText(labelText).width;
    ctx.restore();
    drawW = mW + 46 * scaleFactor * clip.scale;
    drawH = fontSize * 1.65;
  }

  // Compute smooth broadcast-grade ident motion transform
  let cx = clip.x * width;
  let cy = clip.y * height;
  let sx = 1;
  let sy = 1;
  let rot = 0;
  let alpha = clip.opacity * enterEase;
  let sheenPos = -1; // -1 = hidden, 0..1 = sweeping across box
  let revealRatio = 1;
  let glowStrength = 0;

  if (clip.motion === 'leftSweep') {
    const t = Math.min(1, localTime / Math.max(0.4, 2.2 / spd));
    const sweep = 1 - Math.pow(1 - t, 3);
    const glide = isPlaying ? (sweep - 0.5) : 0;
    if (isPlaying) {
      cx = width * 0.5 + (0.5 - sweep) * (width * 0.55) + Math.sin(localTime * spd * 1.2) * 14 * scaleFactor;
      if (duration > 1.2 && localTime > duration - 0.5) {
        const exitP = (localTime - (duration - 0.5)) / 0.5;
        cx -= exitP * exitP * width * 0.65;
        alpha *= 1 - exitP;
      }
      void glide;
    }
    sheenPos = (phase / 3.6);
  } else if (clip.motion === 'rightSweep') {
    const t = Math.min(1, localTime / Math.max(0.4, 2.2 / spd));
    const sweep = 1 - Math.pow(1 - t, 3);
    if (isPlaying) {
      cx = width * 0.5 - (0.5 - sweep) * (width * 0.55) - Math.sin(localTime * spd * 1.2) * 14 * scaleFactor;
      if (duration > 1.2 && localTime > duration - 0.5) {
        const exitP = (localTime - (duration - 0.5)) / 0.5;
        cx += exitP * exitP * width * 0.65;
        alpha *= 1 - exitP;
      }
    }
    sheenPos = (phase / 3.6);
  } else if (clip.motion === 'lightSheen') {
    sheenPos = isPlaying ? Math.min(1.3, (phase / 2.2)) : 0.48;
  } else if (clip.motion === 'orbSpin') {
    const angle = isPlaying ? localTime * spd * Math.PI * 0.85 : 0.25;
    const cosA = Math.cos(angle);
    sx = Math.max(0.14, Math.abs(cosA));
    sheenPos = isPlaying ? Math.abs(Math.sin(angle)) : 0.5;
    glowStrength = 0.35;
  } else if (clip.motion === 'pulseGlow') {
    const wave = isPlaying ? Math.sin(localTime * spd * Math.PI * 1.6) * 0.5 + 0.5 : 0.7;
    const sc = 0.96 + wave * 0.09;
    sx = sc;
    sy = sc;
    glowStrength = 0.3 + wave * 0.55;
  } else if (clip.motion === 'floatBob') {
    if (isPlaying) {
      cy += Math.sin(localTime * spd * Math.PI * 1.1) * 16 * scaleFactor;
      rot = Math.sin(localTime * spd * Math.PI * 0.75) * 0.04;
    }
    sheenPos = (phase / 3.6);
  } else if (clip.motion === 'dropBounce') {
    if (isPlaying) {
      const t = Math.min(1, localTime * spd / 0.85);
      // Elastic ease-out
      const c4 = (2 * Math.PI) / 3;
      const bounce = t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 9 - 0.75) * c4) + 1;
      cy -= (1 - bounce) * 140 * scaleFactor;
      sx = 0.88 + bounce * 0.12;
      sy = 0.88 + bounce * 0.12;
    }
  } else if (clip.motion === 'shutterReveal') {
    if (isPlaying) {
      const enterP = Math.min(1, localTime * spd / 0.7);
      const exitP = duration > 1.2 && localTime > duration - 0.55
        ? Math.max(0, (duration - localTime) / 0.55)
        : 1;
      revealRatio = Math.max(0.05, (1 - Math.pow(1 - enterP, 3)) * exitP);
    } else {
      revealRatio = 1;
    }
    sheenPos = isPlaying ? Math.min(1.2, phase / 2.4) : 0.45;
  }

  const padX = clip.glassBackdrop ? 22 * scaleFactor * clip.scale : 8 * scaleFactor;
  const padY = clip.glassBackdrop ? 14 * scaleFactor * clip.scale : 6 * scaleFactor;
  const boxW = drawW + (clip.kind === 'image' ? padX * 2 : 0);
  const boxH = drawH + (clip.kind === 'image' ? padY * 2 : 0);
  const boxX = -boxW / 2;
  const boxY = -boxH / 2;
  const radius = Math.min(24 * scaleFactor * clip.scale, boxH * 0.42);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(sx, sy);

  if (revealRatio < 0.999) {
    ctx.beginPath();
    ctx.rect(-boxW * 0.55 * revealRatio, -boxH, boxW * 1.1 * revealRatio, boxH * 2);
    ctx.clip();
  }

  if (!isPlaying && glowStrength > 0.01) {
    ctx.shadowColor = clip.accentColor || '#5eead4';
    ctx.shadowBlur = Math.min(24, (14 + glowStrength * 18) * scaleFactor);
  }

  // Optional iPhone frosted glass capsule behind the logo/emblem
  if (clip.glassBackdrop) {
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.fillStyle = 'rgba(18, 22, 34, 0.46)';
    ctx.fill();
    const rimGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    rimGrad.addColorStop(0, 'rgba(255,255,255,0.48)');
    rimGrad.addColorStop(1, 'rgba(255,255,255,0.12)');
    ctx.lineWidth = Math.max(1.2, 1.8 * scaleFactor);
    ctx.strokeStyle = rimGrad;
    ctx.stroke();

    // Soft top glint
    ctx.save();
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.clip();
    const topGlow = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.55);
    topGlow.addColorStop(0, 'rgba(255,255,255,0.22)');
    topGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(boxX, boxY, boxW, boxH * 0.55);
    ctx.restore();
  }

  // Reset shadow before drawing logo content cleanly
  ctx.shadowBlur = 0;

  if (imgSource) {
    ctx.drawImage(imgSource, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `800 ${fontSize}px "Alexandria", "Cairo", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    if (!isPlaying) {
      ctx.shadowColor = 'rgba(0,0,0,0.42)';
      ctx.shadowBlur = Math.min(10, 10 * scaleFactor);
      ctx.shadowOffsetY = 2 * scaleFactor;
    }
    ctx.fillText(labelText, 0, 2 * scaleFactor);
    ctx.shadowBlur = 0;
  }

  // Specular diagonal light sheen sweeping smoothly across the logo capsule
  if (clip.sheenEnabled && sheenPos >= 0 && sheenPos <= 1.25) {
    ctx.save();
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.clip();
    const bandX = boxX - boxW * 0.45 + sheenPos * (boxW * 1.9);
    const bandW = boxW * 0.34;
    const sheenGrad = ctx.createLinearGradient(bandX, boxY, bandX + bandW, boxY + boxH * 0.6);
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
    sheenGrad.addColorStop(0.5, 'rgba(255,255,255,0.52)');
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(bandX - bandW, boxY - 10, bandW * 3, boxH + 20);
    ctx.restore();
  }

  ctx.restore();
}

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TextClip,
  width: number,
  height: number,
  currentTime: number,
  isPlaying: boolean,
  skipFrostReadback: boolean = false
) {
  const localTime = Math.max(0, currentTime - clip.startTime);
  const duration = Math.max(0.1, clip.duration);
  const progress = Math.max(0, Math.min(1, localTime / duration));
  const rawEnter = Math.max(0, Math.min(1, localTime / 0.28));
  const rawExit = Math.max(0, Math.min(1, (duration - localTime) / 0.22));
  // Keep text immediately visible when paused/scrubbing at start frame (00:00.0)
  const enterProgress = isPlaying ? rawEnter : Math.max(1, rawEnter);
  const exitProgress = isPlaying ? rawExit : Math.max(1, rawExit);
  const scaleFactor = width / 1080;
  const fontSize = Math.max(8, Math.round(clip.fontSize * scaleFactor));
  const weight = clip.bold ? '800' : '600';

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = `${weight} ${fontSize}px "${clip.fontFamily}", "Cairo", sans-serif`;

  let baseX = clip.x * width;
  let baseY = clip.y * height;
  let alpha = isPlaying
    ? Math.min(1, (0.3 + enterProgress * 0.7) * Math.max(0.2, exitProgress) * 1.1)
    : 1;
  let extraScale = 1;

  if (clip.animation === 'fadeSlide') {
    const ease = 1 - Math.pow(1 - enterProgress, 3);
    baseY += (1 - ease) * (28 * scaleFactor);
  } else if (clip.animation === 'bounce') {
    const bounce = enterProgress < 1
      ? 0.75 + Math.sin(enterProgress * Math.PI * 0.72) * 0.35
      : 1;
    extraScale = bounce;
  } else if (clip.animation === 'iphoneGlass' || clip.animation === 'iphoneGlassLight') {
    const ease = 1 - Math.pow(1 - enterProgress, 3);
    baseY += (1 - ease) * (16 * scaleFactor);
    extraScale = 0.96 + ease * 0.04;
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(baseX, baseY);
  ctx.scale(extraScale, extraScale);

  // Translucent iPhone Glass Capsule mode (iOS frosted glass aesthetic)
  if (clip.animation === 'iphoneGlass' || clip.animation === 'iphoneGlassLight') {
    const isLight = clip.animation === 'iphoneGlassLight';
    const maxLineWidth = width * 0.82;
    const lineHeight = fontSize * 1.48;
    const padX = 32 * scaleFactor;
    const padY = 18 * scaleFactor;

    const words = clip.isCaption
      ? (clip.words && clip.words.length > 0 ? clip.words : buildWordTimings(clip.text, clip.duration))
      : clip.text.split(/\s+/).filter(Boolean).map((w) => ({ word: w, start: 0, end: clip.duration }));
    const activeIdx = clip.isCaption ? getActiveWordIndex(clip, currentTime) : -1;

    const lines: { word: string; idx: number }[][] = [];
    let currLine: { word: string; idx: number }[] = [];
    let currW = 0;

    words.forEach((w, idx) => {
      const ww = ctx.measureText(w.word + ' ').width;
      if (currLine.length > 0 && currW + ww > maxLineWidth) {
        lines.push(currLine);
        currLine = [{ word: w.word, idx }];
        currW = ww;
      } else {
        currLine.push({ word: w.word, idx });
        currW += ww;
      }
    });
    if (currLine.length > 0) lines.push(currLine);

    if (lines.length > 0) {
      let maxActualW = 0;
      lines.forEach((ln) => {
        const textStr = ln.map((i) => i.word).join(' ');
        maxActualW = Math.max(maxActualW, ctx.measureText(textStr).width);
      });

      const totalH = lines.length * lineHeight;
      const boxX = -maxActualW / 2 - padX;
      const boxY = -totalH / 2 - padY;
      const boxW = maxActualW + padX * 2;
      const boxH = totalH + padY * 2;
      const radius = Math.min(28 * scaleFactor, boxH * 0.42);

      // Sample clean video pixels at 1/6th resolution for silky, zero-stutter frosted blur (~36x faster)
      let frostPatch: HTMLCanvasElement | null = null;
      if (!skipFrostReadback) {
        const dstX = Math.max(0, Math.floor(baseX + boxX));
        const dstY = Math.max(0, Math.floor(baseY + boxY));
        const dstW = Math.min(width - dstX, Math.ceil(boxW));
        const dstH = Math.min(height - dstY, Math.ceil(boxH));
        try {
          if (dstW > 8 && dstH > 8 && typeof ctx.canvas !== 'undefined' && ctx.canvas.width > 0) {
            const smallW = Math.max(16, Math.round(dstW / 6));
            const smallH = Math.max(8, Math.round(dstH / 6));
            const scratch = getSharedFrostCanvas(smallW, smallH);
            const pCtx = scratch?.getContext('2d');
            if (scratch && pCtx) {
              pCtx.clearRect(0, 0, smallW, smallH);
              pCtx.imageSmoothingEnabled = true;
              pCtx.filter = `blur(2px) saturate(1.35) brightness(${isLight ? '1.14' : '0.92'})`;
              pCtx.drawImage(ctx.canvas, dstX, dstY, dstW, dstH, 0, 0, smallW, smallH);
              pCtx.filter = 'none';
              frostPatch = scratch;
            }
          }
        } catch {
          frostPatch = null;
        }
      }

      // Ambient glass drop shadow (skipped during active playback for max FPS)
      ctx.save();
      if (!isPlaying) {
        ctx.shadowColor = isLight ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.42)';
        ctx.shadowBlur = 18 * scaleFactor;
        ctx.shadowOffsetY = 8 * scaleFactor;
      }
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
      ctx.fillStyle = isLight ? 'rgba(255,255,255,0.26)' : 'rgba(14,18,28,0.52)';
      ctx.fill();
      ctx.restore();

      // Draw blurred frosted video patch inside the rounded glass capsule
      if (frostPatch) {
        ctx.save();
        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
        ctx.clip();
        ctx.drawImage(frostPatch, boxX, boxY, boxW, boxH);
        ctx.fillStyle = isLight ? 'rgba(255,255,255,0.22)' : 'rgba(16,18,26,0.38)';
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.restore();
      }

      // Subtle inner frosted diagonal sheen (specular glass reflection)
      ctx.save();
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
      ctx.clip();
      const sheen = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
      if (isLight) {
        sheen.addColorStop(0, 'rgba(255,255,255,0.42)');
        sheen.addColorStop(0.45, 'rgba(255,255,255,0.12)');
        sheen.addColorStop(1, 'rgba(255,255,255,0.03)');
      } else {
        sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
        sheen.addColorStop(0.42, 'rgba(255,255,255,0.05)');
        sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
      }
      ctx.fillStyle = sheen;
      ctx.fillRect(boxX, boxY, boxW, boxH);

      // Crisp top glass glint line
      const glint = ctx.createLinearGradient(boxX + 16 * scaleFactor, boxY, boxX + boxW - 16 * scaleFactor, boxY);
      glint.addColorStop(0, 'rgba(255,255,255,0)');
      glint.addColorStop(0.5, isLight ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.52)');
      glint.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glint;
      ctx.fillRect(boxX, boxY, boxW, 2 * scaleFactor);
      ctx.restore();

      // Fine glass rim border
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
      ctx.lineWidth = Math.max(1.2, 1.8 * scaleFactor);
      ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.34)';
      ctx.stroke();

      // Render crisp Arabic words right-to-left with subtle active glass highlight
      lines.forEach((ln, lIdx) => {
        const yPos = -totalH / 2 + lineHeight * (lIdx + 0.5);
        const lineStr = ln.map((i) => i.word).join(' ');
        const lineW = ctx.measureText(lineStr).width;
        const spaceW = ctx.measureText(' ').width;
        let cursorX = lineW / 2;

        ln.forEach((item) => {
          const ww = ctx.measureText(item.word).width;
          const wordCenterX = cursorX - ww / 2;
          const isActive = clip.isCaption && item.idx === activeIdx;

          if (isActive) {
            ctx.save();
            drawRoundedRect(
              ctx,
              wordCenterX - ww / 2 - 10 * scaleFactor,
              yPos - fontSize * 0.66,
              ww + 20 * scaleFactor,
              fontSize * 1.32,
              14 * scaleFactor
            );
            ctx.fillStyle = isLight ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.22)';
            ctx.fill();
            ctx.lineWidth = Math.max(0.8, 1.1 * scaleFactor);
            ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.36)';
            ctx.stroke();
            ctx.restore();
          }

          ctx.save();
          if (!isPlaying) {
            ctx.shadowColor = isLight ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.52)';
            ctx.shadowBlur = 8 * scaleFactor;
            ctx.shadowOffsetY = 2 * scaleFactor;
          }
          ctx.fillStyle = clip.color || '#FFFFFF';
          ctx.fillText(item.word, wordCenterX, yPos + 1 * scaleFactor);
          ctx.restore();

          cursorX -= ww + spaceW;
        });
      });
    }

    ctx.restore();
    return;
  }

  // News lower-third bar mode
  if (clip.animation === 'newsBar') {
    const barW = Math.min(width * 0.88, ctx.measureText(clip.text).width + 72 * scaleFactor);
    const barH = fontSize * 1.7;
    ctx.fillStyle = clip.backgroundColor !== 'transparent' ? clip.backgroundColor : 'rgba(12,13,16,0.9)';
    drawRoundedRect(ctx, -barW / 2, -barH / 2, barW, barH, 12 * scaleFactor);
    ctx.fill();
    // Right accent strip (RTL broadcast style)
    ctx.fillStyle = clip.highlightColor;
    ctx.fillRect(barW / 2 - 12 * scaleFactor, -barH / 2, 12 * scaleFactor, barH);
    ctx.fillStyle = clip.color;
    ctx.fillText(clip.text, -6 * scaleFactor, 2 * scaleFactor);
    ctx.restore();
    return;
  }

  // Karaoke word-by-word highlight mode for Arabic captions
  if (clip.isCaption && clip.animation === 'karaoke') {
    const words = clip.words && clip.words.length > 0 ? clip.words : buildWordTimings(clip.text, clip.duration);
    const activeIdx = getActiveWordIndex(clip, currentTime);

    // Group words into max 4 words per line cleanly for mobile vertical readability
    const lines: { word: string; idx: number }[][] = [];
    const maxLineWidth = width * 0.84;
    let currLine: { word: string; idx: number }[] = [];
    let currW = 0;

    words.forEach((w, idx) => {
      const ww = ctx.measureText(w.word + ' ').width;
      if (currLine.length > 0 && currW + ww > maxLineWidth) {
        lines.push(currLine);
        currLine = [{ word: w.word, idx }];
        currW = ww;
      } else {
        currLine.push({ word: w.word, idx });
        currW += ww;
      }
    });
    if (currLine.length > 0) lines.push(currLine);

    const lineHeight = fontSize * 1.48;
    const totalH = lines.length * lineHeight;
    const padX = 28 * scaleFactor;
    const padY = 18 * scaleFactor;

    let maxActualW = 0;
    lines.forEach((ln) => {
      const textStr = ln.map((i) => i.word).join(' ');
      maxActualW = Math.max(maxActualW, ctx.measureText(textStr).width);
    });

    if (clip.backgroundColor !== 'transparent') {
      ctx.fillStyle = clip.backgroundColor;
      drawRoundedRect(
        ctx,
        -maxActualW / 2 - padX,
        -totalH / 2 - padY,
        maxActualW + padX * 2,
        totalH + padY * 2,
        20 * scaleFactor
      );
      ctx.fill();
    }

    lines.forEach((ln, lIdx) => {
      const yPos = -totalH / 2 + lineHeight * (lIdx + 0.5);
      const lineStr = ln.map((i) => i.word).join(' ');
      const lineW = ctx.measureText(lineStr).width;
      const spaceW = ctx.measureText(' ').width;
      // Draw words right-to-left (Arabic reading order!)
      let cursorX = lineW / 2;

      ln.forEach((item) => {
        const ww = ctx.measureText(item.word).width;
        const wordCenterX = cursorX - ww / 2;
        const isActive = item.idx === activeIdx;

        if (isActive) {
          ctx.save();
          ctx.fillStyle = clip.highlightColor;
          drawRoundedRect(
            ctx,
            wordCenterX - ww / 2 - 12 * scaleFactor,
            yPos - fontSize * 0.7,
            ww + 24 * scaleFactor,
            fontSize * 1.4,
            12 * scaleFactor
          );
          ctx.fill();
          ctx.fillStyle = '#071415';
          ctx.fillText(item.word, wordCenterX, yPos + 2 * scaleFactor);
          ctx.restore();
        } else {
          if (clip.strokeWidth > 0) {
            ctx.lineWidth = clip.strokeWidth * scaleFactor * 1.4;
            ctx.strokeStyle = clip.strokeColor;
            ctx.lineJoin = 'round';
            ctx.strokeText(item.word, wordCenterX, yPos + 2 * scaleFactor);
          }
          ctx.fillStyle = clip.color;
          ctx.fillText(item.word, wordCenterX, yPos + 2 * scaleFactor);
        }

        cursorX -= ww + spaceW;
      });
    });

    ctx.restore();
    return;
  }

  // Standard / Typewriter / Glow / Bounce modes (supports wrapping for long Arabic text)
  let displayText = clip.text;
  if (clip.animation === 'typewriter') {
    const visibleRatio = Math.min(1, progress * 1.45);
    const words = clip.text.split(/\s+/);
    const count = Math.max(1, Math.ceil(words.length * visibleRatio));
    displayText = words.slice(0, count).join(' ');
  }

  const maxLineWidth = width * 0.84;
  const tokens = displayText.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const tok of tokens) {
    const test = line ? `${line} ${tok}` : tok;
    if (line && ctx.measureText(test).width > maxLineWidth) {
      lines.push(line);
      line = tok;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  const lineHeight = fontSize * 1.38;
  const totalH = lines.length * lineHeight;
  let maxW = 0;
  for (const l of lines) maxW = Math.max(maxW, ctx.measureText(l).width);

  if (clip.backgroundColor !== 'transparent' && lines.length > 0) {
    const padX = 28 * scaleFactor;
    const padY = 16 * scaleFactor;
    ctx.fillStyle = clip.backgroundColor;
    drawRoundedRect(
      ctx,
      -maxW / 2 - padX,
      -totalH / 2 - padY,
      maxW + padX * 2,
      totalH + padY * 2,
      18 * scaleFactor
    );
    ctx.fill();
  }

  if (clip.animation === 'glow') {
    ctx.shadowColor = clip.highlightColor;
    ctx.shadowBlur = 22 * scaleFactor;
  }

  lines.forEach((l, i) => {
    const yPos = -totalH / 2 + lineHeight * (i + 0.5);
    if (clip.strokeWidth > 0) {
      ctx.lineWidth = clip.strokeWidth * scaleFactor * 1.5;
      ctx.strokeStyle = clip.strokeColor;
      ctx.lineJoin = 'round';
      ctx.strokeText(l, 0, yPos);
    }
    ctx.fillStyle = clip.animation === 'bounce' && clip.isCaption ? clip.highlightColor : clip.color;
    ctx.fillText(l, 0, yPos);
  });

  ctx.restore();
}

export function renderFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  project: ProjectState,
  assets: MediaAsset[],
  cache: MediaElementCache,
  currentTime: number,
  width: number,
  height: number,
  isPlaying: boolean,
  options?: { skipBaseVideo?: boolean; skipEffects?: boolean }
) {
  const skipBaseVideo = Boolean(options?.skipBaseVideo);
  const skipEffects = Boolean(options?.skipEffects);
  cache.setPlayingState(isPlaying);
  ctx.save();
  if (skipBaseVideo) {
    // Transparent overlay pass directly above the hardware-accelerated <video> layer
    ctx.clearRect(0, 0, width, height);
  } else {
    ctx.fillStyle = project.backgroundColor || '#0C0D10';
    ctx.fillRect(0, 0, width, height);
  }

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const activeVideoIds = new Set<string>();

  if (!skipBaseVideo) {
    const sortedVideo = [...project.videoClips].sort((a, b) => a.startTime - b.startTime);

    const activeIdx = sortedVideo.findIndex(
      (c) => currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );

    if (activeIdx !== -1) {
      const activeClip = sortedVideo[activeIdx];
      const localTime = currentTime - activeClip.startTime;
      const trDur = Math.min(activeClip.transitionDuration, activeClip.duration * 0.5);
      const inTransition = activeClip.transitionIn !== 'none' && localTime < trDur;

      // Draw outgoing clip beneath during transition
      if (inTransition && activeIdx > 0) {
        const prevClip = sortedVideo[activeIdx - 1];
        const prevAsset = assetMap.get(prevClip.assetId);
        if (prevAsset) {
          activeVideoIds.add(prevAsset.id);
          drawSingleVideoClip(
            ctx,
            prevClip,
            prevAsset,
            cache,
            width,
            height,
            prevClip.duration - 0.05,
            false,
            1
          );
        }
      }

      const activeAsset = assetMap.get(activeClip.assetId);
      if (activeAsset) {
        activeVideoIds.add(activeAsset.id);
        const trProgress = inTransition ? localTime / Math.max(0.05, trDur) : 1;
        drawSingleVideoClip(ctx, activeClip, activeAsset, cache, width, height, localTime, isPlaying, trProgress);
      }
    // Hold last valid video frame when playhead sits at the exact end
    } else if (sortedVideo.length > 0 && currentTime >= sortedVideo[sortedVideo.length - 1].startTime) {
      const last = sortedVideo[sortedVideo.length - 1];
      const asset = assetMap.get(last.assetId);
      if (asset && currentTime <= last.startTime + last.duration + 0.05) {
        activeVideoIds.add(asset.id);
        drawSingleVideoClip(ctx, last, asset, cache, width, height, Math.max(0, last.duration - 0.08), false, 1);
      }
    }
  }

  cache.pauseInactiveExcept(activeVideoIds);

  // Draw active visual effect overlays (skipped during live preview when GPU CSS layers render them!)
  if (!skipEffects) {
    for (const eff of project.effectClips) {
      if (currentTime >= eff.startTime && currentTime < eff.startTime + eff.duration) {
        drawEffectOverlay(ctx, eff, width, height, currentTime);
      }
    }
  }

  // Draw animated logo motion overlays
  for (const logoClip of project.logoClips ?? []) {
    const end = logoClip.startTime + logoClip.duration;
    if (currentTime >= logoClip.startTime && (currentTime < end || (!isPlaying && Math.abs(currentTime - end) <= 0.05))) {
      const logoAsset = logoClip.assetId ? assetMap.get(logoClip.assetId) : undefined;
      drawLogoOverlay(ctx, logoClip, logoAsset, cache, width, height, Math.min(currentTime, end - 0.01), isPlaying);
    }
  }

  // Draw active Arabic text & caption overlays (strictly NO watermark)
  for (const textClip of project.textClips) {
    const end = textClip.startTime + textClip.duration;
    if (currentTime >= textClip.startTime && (currentTime < end || (!isPlaying && Math.abs(currentTime - end) <= 0.05))) {
      drawTextOverlay(ctx, textClip, width, height, Math.min(currentTime, end - 0.01), isPlaying, skipBaseVideo);
    }
  }

  ctx.restore();
}
