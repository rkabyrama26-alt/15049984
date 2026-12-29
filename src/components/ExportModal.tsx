import React, { useEffect, useRef, useState } from 'react';
import { X, Download, CheckCircle2, Loader2, ShieldCheck, AlertCircle } from 'lucide-react';
import type { ExportSettings, MediaAsset, ProjectState } from '../types/editor';
import { exportProjectToVideo, type ExportProgress } from '../engine/exporter';
import { getCanvasDimensions, getProjectDuration } from '../utils/timeline';

interface ExportModalProps {
  open: boolean;
  project: ProjectState;
  assets: MediaAsset[];
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, project, assets, onClose }) => {
  const [settings, setSettings] = useState<ExportSettings>({
    resolution: '1080p',
    fps: project.fps,
    quality: 'high',
    format: 'mp4',
  });
  const [status, setStatus] = useState<'idle' | 'exporting' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState<ExportProgress>({
    progress: 0,
    currentTime: 0,
    totalDuration: getProjectDuration(project),
    statusText: '',
  });
  const [errorMsg, setErrorMsg] = useState('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultExt, setResultExt] = useState<string>('webm');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatus('idle');
    setErrorMsg('');
    setProgress({
      progress: 0,
      currentTime: 0,
      totalDuration: getProjectDuration(project),
      statusText: '',
    });
  }, [open, project]);

  useEffect(() => {
    return () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      abortRef.current?.abort();
    };
  }, [resultUrl]);

  if (!open) return null;

  const baseShort = settings.resolution === '720p' ? 720 : settings.resolution === '2k' ? 1440 : 1080;
  const dims = getCanvasDimensions(project.aspectRatio, baseShort);

  const handleStartExport = async () => {
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('exporting');
    setErrorMsg('');

    try {
      const out = await exportProjectToVideo(
        project,
        assets,
        settings,
        (info) => setProgress(info),
        controller.signal
      );
      const url = URL.createObjectURL(out.blob);
      setResultUrl(url);
      setResultExt(out.ext);
      setStatus('done');
    } catch (err) {
      if (err instanceof Error && err.message === 'ABORTED') {
        setStatus('idle');
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'فشل تصدير الفيديو.');
      setStatus('error');
    }
  };

  const handleCancel = () => {
    if (status === 'exporting') {
      abortRef.current?.abort();
    } else {
      onClose();
    }
  };

  const safeFilename = `${project.name.replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'video'}.${resultExt}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md ios-glass-chrome border rounded-[28px] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/12 flex items-center justify-between">
          <div>
            <h2 id="export-modal-title" className="text-base font-bold text-white">
              تصدير الفيديو
            </h2>
            <p className="text-[11px] text-teal-200 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>جودة عالية بدون أي علامة مائية</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="إغلاق نافذة التصدير"
            className="w-8 h-8 ios-icon-tile hover:bg-white/20 text-white/85 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          {status === 'idle' && (
            <>
              <div className="space-y-2">
                <span className="text-white/85 font-semibold block">الدقة</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['720p', '1080p', '2k'] as const).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, resolution: res }))}
                      className={`py-2.5 rounded-2xl border font-mono tabular-nums font-semibold transition-all ${
                        settings.resolution === res
                          ? 'bg-teal-300/22 border-teal-200/70 text-white shadow-sm'
                          : 'ios-glass-card text-white/70 hover:text-white'
                      }`}
                    >
                      {res.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <span className="text-white/85 font-semibold block">معدل الإطارات</span>
                  <div className="grid grid-cols-2 gap-1 bg-black/25 border border-white/10 p-1 rounded-2xl">
                    {([30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, fps }))}
                        className={`py-1.5 rounded-xl font-mono tabular-nums ${
                          settings.fps === fps ? 'bg-white/20 text-white font-bold' : 'text-white/60'
                        }`}
                      >
                        {fps}fps
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-white/85 font-semibold block">الصيغة المفضلة</span>
                  <div className="grid grid-cols-2 gap-1 bg-black/25 border border-white/10 p-1 rounded-2xl">
                    {(['mp4', 'webm'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, format: fmt }))}
                        className={`py-1.5 rounded-xl font-mono uppercase ${
                          settings.format === fmt ? 'bg-white/20 text-white font-bold' : 'text-white/60'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-white/85 font-semibold block">معدل البت والجودة</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'standard', label: 'متوسطة' },
                      { id: 'high', label: 'عالية' },
                      { id: 'ultra', label: 'فائقة' },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, quality: q.id }))}
                      className={`py-2 rounded-2xl border font-medium transition-all ${
                        settings.quality === q.id
                          ? 'bg-teal-300/22 border-teal-200/70 text-white'
                          : 'ios-glass-card text-white/70'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-2xl ios-glass-card flex items-center justify-between text-[11px] text-white/75">
                <span>الأبعاد النهائية</span>
                <span dir="ltr" className="font-mono tabular-nums text-white font-semibold">
                  {dims.width} × {dims.height} · {getProjectDuration(project).toFixed(1)}s
                </span>
              </div>

              <button
                type="button"
                disabled={project.videoClips.length === 0}
                onClick={handleStartExport}
                className="w-full h-11 rounded-2xl ios-accent-btn disabled:opacity-40 text-sm font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>بدء التصدير بدون علامة مائية</span>
              </button>
            </>
          )}

          {status === 'exporting' && (
            <div className="py-6 space-y-4 text-center">
              <Loader2 className="w-10 h-10 text-teal-200 animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">{progress.statusText}</p>
                <p className="font-mono tabular-nums text-xs text-white/70">{progress.progress}%</p>
              </div>
              <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-sky-300 to-teal-300 transition-all duration-150"
                  style={{ width: `${progress.progress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={handleCancel}
                className="h-9 px-5 rounded-xl ios-glass-btn text-white font-medium"
              >
                إلغاء التصدير
              </button>
            </div>
          )}

          {status === 'done' && resultUrl && (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-center gap-2 text-emerald-300 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>تم تصدير الفيديو بنجاح!</span>
              </div>
              <video
                src={resultUrl}
                controls
                className="w-full max-h-[240px] rounded-2xl bg-black border border-white/15"
              />
              <a
                href={resultUrl}
                download={safeFilename}
                className="w-full h-11 rounded-2xl ios-accent-btn text-sm font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>تحميل الفيديو ({resultExt.toUpperCase()})</span>
              </a>
            </div>
          )}

          {status === 'error' && (
            <div className="py-4 space-y-4 text-center">
              <AlertCircle className="w-10 h-10 text-rose-300 mx-auto" />
              <p className="text-sm text-rose-100">{errorMsg}</p>
              <button
                type="button"
                onClick={() => setStatus('idle')}
                className="h-9 px-5 rounded-xl ios-glass-btn text-white font-medium"
              >
                المحاولة مجدداً
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
