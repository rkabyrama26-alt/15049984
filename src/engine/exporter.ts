import type { ExportSettings, MediaAsset, ProjectState } from '../types/editor';
import { getCanvasDimensions, getProjectDuration } from '../utils/timeline';
import { MediaElementCache, renderFrameToCanvas } from './renderer';
import { TimelineAudioMixer } from './audioEngine';

export interface ExportProgress {
  progress: number; // 0..100
  currentTime: number;
  totalDuration: number;
  statusText: string;
}

function pickSupportedMime(preferredFormat: 'webm' | 'mp4'): { mimeType: string; ext: string } {
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const order = preferredFormat === 'mp4' ? [...mp4Candidates, ...webmCandidates] : [...webmCandidates, ...mp4Candidates];

  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  for (const mime of order) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return { mimeType: mime, ext: mime.includes('mp4') ? 'mp4' : 'webm' };
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export async function exportProjectToVideo(
  project: ProjectState,
  assets: MediaAsset[],
  settings: ExportSettings,
  onProgress: (info: ExportProgress) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; ext: string; mimeType: string }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('متصفحك لا يدعم تسجيل الفيديو المباشر (MediaRecorder). يرجى استخدام Chrome أو Edge أو Safari الحديث.');
  }

  const baseShortSide = settings.resolution === '720p' ? 720 : settings.resolution === '2k' ? 1440 : 1080;
  const { width, height } = getCanvasDimensions(project.aspectRatio, baseShortSide);
  const totalDuration = getProjectDuration(project);
  const fps = settings.fps;
  const bitrate =
    settings.quality === 'ultra'
      ? settings.resolution === '2k' ? 14_000_000 : 10_000_000
      : settings.quality === 'high'
        ? 6_500_000
        : 3_500_000;

  // Ensure fonts are loaded before recording Arabic captions
  await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة محرك الرسم للتصدير.');

  const cache = new MediaElementCache();
  // Preload image assets so frame 0 is crisp
  const imagePromises = assets
    .filter((a) => a.type === 'image')
    .map(
      (a) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          if (/^https?:\/\//i.test(a.url)) {
            img.crossOrigin = 'anonymous';
          }
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = a.url;
          cache.getImage(a);
        })
    );
  await Promise.all(imagePromises);

  const mixer = new TimelineAudioMixer();
  const audioCtx = mixer.ensureContext();
  const dest = audioCtx.createMediaStreamDestination();

  const canvasStream = canvas.captureStream(fps);
  const combinedTracks = [
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ];
  const combinedStream = new MediaStream(combinedTracks);

  const { mimeType, ext } = pickSupportedMime(settings.format);
  const recorder = new MediaRecorder(combinedStream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: bitrate,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  // Render first frame before starting recorder
  renderFrameToCanvas(ctx, project, assets, cache, 0, width, height, true);

  return new Promise<{ blob: Blob; ext: string; mimeType: string }>((resolve, reject) => {
    let rafId = 0;
    let finished = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      mixer.dispose();
      cache.dispose();
      combinedTracks.forEach((t) => t.stop());
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') recorder.stop();
      cleanup();
      reject(new Error('ABORTED'));
    };

    signal.addEventListener('abort', handleAbort, { once: true });

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('حدث خطأ أثناء ترميز الفيديو.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', handleAbort);
      cleanup();
      const outMime = mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: outMime });
      onProgress({
        progress: 100,
        currentTime: totalDuration,
        totalDuration,
        statusText: 'اكتمل التصدير بنجاح بدون علامة مائية!',
      });
      resolve({ blob, ext, mimeType: outMime });
    };

    onProgress({
      progress: 1,
      currentTime: 0,
      totalDuration,
      statusText: 'جارٍ تجهيز الصوت والمشاهد...',
    });

    mixer
      .scheduleFromTime(project, assets, 0, dest)
      .then(() => {
        if (signal.aborted) return;
        recorder.start(250);
        const startPerf = performance.now();

        const tick = () => {
          if (finished || signal.aborted) return;
          const elapsed = (performance.now() - startPerf) / 1000;
          if (elapsed >= totalDuration) {
            renderFrameToCanvas(ctx, project, assets, cache, totalDuration - 0.02, width, height, false);
            onProgress({
              progress: 99,
              currentTime: totalDuration,
              totalDuration,
              statusText: 'جارٍ حفظ ملف الفيديو النهائي...',
            });
            setTimeout(() => {
              if (recorder.state !== 'inactive') recorder.stop();
            }, 120);
            return;
          }

          renderFrameToCanvas(ctx, project, assets, cache, elapsed, width, height, true);
          onProgress({
            progress: Math.min(98, Math.round((elapsed / totalDuration) * 100)),
            currentTime: elapsed,
            totalDuration,
            statusText: `جارٍ التصيير بجودة ${settings.resolution} بدون علامة مائية...`,
          });

          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      })
      .catch((err) => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(err);
      });
  });
}
