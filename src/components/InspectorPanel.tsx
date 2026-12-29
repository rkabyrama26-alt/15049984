import React from 'react';
import { Trash2, Scissors, Copy, RotateCcw } from 'lucide-react';
import type {
  AudioClip,
  CaptionAnimation,
  CaptionFont,
  EffectClip,
  LogoClip,
  LogoMotionPreset,
  ProjectState,
  SelectedItem,
  TextClip,
  TransitionType,
  VideoClip,
} from '../types/editor';
import { FILTER_PRESETS, LOGO_CORNERS, LOGO_MOTION_PRESETS, TRANSITION_OPTIONS } from '../data/presets';
import { formatTimecode } from '../utils/timeline';

interface InspectorPanelProps {
  project: ProjectState;
  selected: SelectedItem;
  onUpdateVideo: (id: string, patch: Partial<VideoClip>) => void;
  onUpdateAudio: (id: string, patch: Partial<AudioClip>) => void;
  onUpdateText: (id: string, patch: Partial<TextClip>) => void;
  onUpdateEffect: (id: string, patch: Partial<EffectClip>) => void;
  onUpdateLogo: (id: string, patch: Partial<LogoClip>) => void;
  onSplitSelected: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  embedded?: boolean;
}

const ANIMATIONS: { id: CaptionAnimation; label: string }[] = [
  { id: 'iphoneGlass', label: 'ايفون شفاف (داكن)' },
  { id: 'iphoneGlassLight', label: 'ايفون شفاف (ثلجي)' },
  { id: 'karaoke', label: 'كلمة مضيئة' },
  { id: 'bounce', label: 'ارتداد' },
  { id: 'typewriter', label: 'آلة كاتبة' },
  { id: 'fadeSlide', label: 'تلاشي ناعم' },
  { id: 'glow', label: 'توهج' },
  { id: 'newsBar', label: 'شريط إخباري' },
];

const FONTS: CaptionFont[] = ['Alexandria', 'Cairo', 'Lalezar', 'Tajawal', 'Amiri'];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selected,
  onUpdateVideo,
  onUpdateAudio,
  onUpdateText,
  onUpdateEffect,
  onUpdateLogo,
  onSplitSelected,
  onDuplicateSelected,
  onDeleteSelected,
  embedded = false,
}) => {
  if (!selected) {
    if (embedded) return null;
    return (
      <aside className="hidden lg:flex w-[260px] shrink-0 rounded-[22px] ios-glass-chrome border flex-col p-4">
        <h2 className="text-[13px] font-bold text-white mb-2">خصائص العنصر</h2>
        <p className="text-[11px] text-white/60 leading-relaxed mb-5">
          اختر أي فيديو أو شعار أو نص أو كابشن أو صوت أو مؤثر من الخط الزمني لتعديله بدقة.
        </p>

        <div className="space-y-2.5 border-t border-white/10 pt-4 text-xs text-white/75">
          <div className="flex items-center justify-between">
            <span>مقاطع الفيديو</span>
            <span className="font-mono tabular-nums text-white">{project.videoClips.length}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>مسارات الشعار</span>
            <span className="font-mono tabular-nums text-white">{project.logoClips?.length ?? 0}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>النصوص والكابشن</span>
            <span className="font-mono tabular-nums text-white">{project.textClips.length}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>المقاطع الصوتية</span>
            <span className="font-mono tabular-nums text-white">{project.audioClips.length}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>المؤثرات البصرية</span>
            <span className="font-mono tabular-nums text-white">{project.effectClips.length}</span>
          </div>
        </div>
      </aside>
    );
  }

  const videoClip = selected.track === 'video' ? project.videoClips.find((c) => c.id === selected.id) : null;
  const audioClip = selected.track === 'audio' ? project.audioClips.find((c) => c.id === selected.id) : null;
  const textClip = selected.track === 'text' ? project.textClips.find((c) => c.id === selected.id) : null;
  const effectClip = selected.track === 'effect' ? project.effectClips.find((c) => c.id === selected.id) : null;
  const logoClip = selected.track === 'logo' ? (project.logoClips ?? []).find((c) => c.id === selected.id) : null;

  const activeName =
    videoClip?.name ??
    audioClip?.name ??
    logoClip?.name ??
    (textClip ? (textClip.isCaption ? 'كابشن عربي' : 'طبقة نص') : effectClip?.name ?? '');
  const activeAny = videoClip ?? audioClip ?? logoClip ?? textClip ?? effectClip;

  const Wrapper = embedded ? 'div' : 'aside';
  const wrapperClass = embedded
    ? 'flex flex-col min-h-0 h-full overflow-hidden'
    : 'hidden lg:flex w-[260px] shrink-0 rounded-[22px] ios-glass-chrome border flex-col min-h-0 overflow-hidden';

  return (
    <Wrapper className={wrapperClass}>
      <div className="p-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-xs font-bold text-white truncate">{activeName}</h2>
          <p className="text-[10px] font-mono tabular-nums text-white/55">
            {formatTimecode(activeAny?.startTime ?? 0)} · {(activeAny?.duration ?? 0).toFixed(1)}ث
          </p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onSplitSelected}
            title="تقسيم عند المؤشر"
            aria-label="تقسيم عند المؤشر"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15"
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicateSelected}
            title="تكرار"
            aria-label="تكرار"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            title="حذف"
            aria-label="حذف"
            className="p-1.5 rounded-lg text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
        {/* LOGO MOTION INSPECTOR */}
        {logoClip && (
          <>
            {logoClip.kind === 'text' && (
              <div className="space-y-1.5">
                <label className="text-white/80 block">نص الشعار</label>
                <input
                  type="text"
                  value={logoClip.text ?? ''}
                  onChange={(e) =>
                    onUpdateLogo(logoClip.id, { text: e.target.value, name: e.target.value || 'شعار' })
                  }
                  className="w-full bg-white/8 border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white outline-none focus:border-teal-200"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <span className="text-white/80 block">مسار التحريك</span>
              <select
                value={logoClip.motion}
                onChange={(e) =>
                  onUpdateLogo(logoClip.id, { motion: e.target.value as LogoMotionPreset })
                }
                className="w-full bg-black/35 border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
              >
                {LOGO_MOTION_PRESETS.map((m) => (
                  <option key={m.id} value={m.id} className="bg-slate-900">
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="text-white/80 block">موضع الشعار</span>
              <div className="grid grid-cols-3 gap-1">
                {LOGO_CORNERS.map((corner) => (
                  <button
                    key={corner.id}
                    type="button"
                    onClick={() => onUpdateLogo(logoClip.id, { x: corner.x, y: corner.y })}
                    className={`py-1.5 rounded-xl text-[10px] font-medium border transition-colors ${
                      Math.abs(logoClip.x - corner.x) < 0.05 && Math.abs(logoClip.y - corner.y) < 0.05
                        ? 'bg-teal-300/25 border-teal-200/70 text-white'
                        : 'bg-white/6 border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    {corner.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-white/80">
                <span>الحجم</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="تصغير الشعار"
                    onClick={() =>
                      onUpdateLogo(logoClip.id, {
                        scale: Number(Math.max(0.12, logoClip.scale - 0.1).toFixed(2)),
                      })
                    }
                    className="w-6 h-6 rounded-lg ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    -
                  </button>
                  <span className="font-mono tabular-nums text-teal-200 w-9 text-center">
                    {Math.round(logoClip.scale * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="تكبير الشعار"
                    onClick={() =>
                      onUpdateLogo(logoClip.id, {
                        scale: Number(Math.min(2.4, logoClip.scale + 0.1).toFixed(2)),
                      })
                    }
                    className="w-6 h-6 rounded-lg ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0.25}
                max={2.4}
                step={0.05}
                value={logoClip.scale}
                onChange={(e) => onUpdateLogo(logoClip.id, { scale: Number(e.target.value) })}
                className="w-full"
              />
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: 'صغير جداً', v: 0.55 },
                  { label: 'صغير', v: 0.75 },
                  { label: 'وسط', v: 1.0 },
                  { label: 'كبير', v: 1.35 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdateLogo(logoClip.id, { scale: preset.v })}
                    className={`py-1 rounded-lg text-[9.5px] border transition-colors ${
                      Math.abs(logoClip.scale - preset.v) < 0.05
                        ? 'bg-teal-300/25 border-teal-200/70 text-white font-semibold'
                        : 'bg-white/6 border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-white/80">
                <span>الشفافية</span>
                <span className="font-mono tabular-nums">{Math.round(logoClip.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.01}
                value={logoClip.opacity}
                onChange={(e) => onUpdateLogo(logoClip.id, { opacity: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-white/80">
                <span>سرعة الحركة</span>
                <span className="font-mono tabular-nums text-teal-200">
                  {logoClip.speed.toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.5}
                step={0.1}
                value={logoClip.speed}
                onChange={(e) => onUpdateLogo(logoClip.id, { speed: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <label className="flex items-center justify-between text-white/85 cursor-pointer">
                <span>لمعان ضوئي متحرك</span>
                <input
                  type="checkbox"
                  checked={logoClip.sheenEnabled}
                  onChange={(e) => onUpdateLogo(logoClip.id, { sheenEnabled: e.target.checked })}
                  className="accent-teal-300"
                />
              </label>
              <label className="flex items-center justify-between text-white/85 cursor-pointer">
                <span>خلفية زجاجية شفافة</span>
                <input
                  type="checkbox"
                  checked={logoClip.glassBackdrop}
                  onChange={(e) => onUpdateLogo(logoClip.id, { glassBackdrop: e.target.checked })}
                  className="accent-teal-300"
                />
              </label>
              <label className="flex items-center justify-between text-white/85">
                <span>لون التوهج</span>
                <input
                  type="color"
                  value={logoClip.accentColor}
                  onChange={(e) => onUpdateLogo(logoClip.id, { accentColor: e.target.value })}
                  className="w-10 h-6 rounded-lg bg-transparent border border-white/20 cursor-pointer"
                />
              </label>
            </div>
          </>
        )}

        {videoClip && (
          <>
            <div className="space-y-2">
              <label className="flex items-center justify-between text-white/80">
                <span>السرعة</span>
                <span className="font-mono tabular-nums text-teal-200">{videoClip.speed.toFixed(2)}×</span>
              </label>
              <input
                type="range"
                min={0.5}
                max={2.5}
                step={0.05}
                value={videoClip.speed}
                onChange={(e) => onUpdateVideo(videoClip.id, { speed: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-between text-white/80">
                <span>التكبير</span>
                <span className="font-mono tabular-nums">{Math.round(videoClip.scale * 100)}%</span>
              </label>
              <input
                type="range"
                min={0.7}
                max={2.0}
                step={0.02}
                value={videoClip.scale}
                onChange={(e) => onUpdateVideo(videoClip.id, { scale: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-between text-white/80">
                <span>الدوران</span>
                <span className="font-mono tabular-nums">{videoClip.rotation}°</span>
              </label>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={videoClip.rotation}
                onChange={(e) => onUpdateVideo(videoClip.id, { rotation: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <span className="text-white/80 block">ملاءمة الإطار</span>
              <div className="grid grid-cols-2 gap-1 bg-black/25 border border-white/10 p-1 rounded-xl">
                {(['cover', 'contain'] as const).map((fit) => (
                  <button
                    key={fit}
                    type="button"
                    onClick={() => onUpdateVideo(videoClip.id, { fit })}
                    className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      videoClip.fit === fit ? 'bg-white/20 text-white' : 'text-white/60'
                    }`}
                  >
                    {fit === 'cover' ? 'ملء الشاشة' : 'إظهار كامل'}
                  </button>
                ))}
              </div>
            </div>

            {videoClip.mediaType === 'video' && (
              <div className="space-y-2 pt-2 border-t border-white/10">
                <label className="flex items-center justify-between text-white/80">
                  <span>صوت الفيديو</span>
                  <span className="font-mono tabular-nums">{Math.round(videoClip.volume * 100)}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={videoClip.volume}
                  onChange={(e) => onUpdateVideo(videoClip.id, { volume: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-white/10">
              <span className="text-white/80 block">الفلتر اللوني</span>
              <select
                value={videoClip.filterPreset}
                onChange={(e) =>
                  onUpdateVideo(videoClip.id, {
                    filterPreset: e.target.value as VideoClip['filterPreset'],
                  })
                }
                className="w-full bg-black/35 border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                {FILTER_PRESETS.map((f) => (
                  <option key={f.id} value={f.id} className="bg-slate-900">
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-white/80 font-medium">الإضاءة والألوان</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVideo(videoClip.id, {
                      adjustments: {
                        brightness: 0,
                        contrast: 0,
                        saturation: 0,
                        blur: 0,
                        sepia: 0,
                        vignette: 0,
                      },
                    })
                  }
                  className="text-[11px] text-teal-200 hover:underline flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  ضبط
                </button>
              </div>
              {(
                [
                  { key: 'brightness', label: 'السطوع', min: -40, max: 40 },
                  { key: 'contrast', label: 'التباين', min: -40, max: 40 },
                  { key: 'saturation', label: 'التشبع', min: -80, max: 80 },
                  { key: 'vignette', label: 'التعتيم الجانبي', min: 0, max: 100 },
                ] as const
              ).map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-white/65">
                    <span>{item.label}</span>
                    <span className="font-mono tabular-nums">{videoClip.adjustments[item.key]}</span>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    value={videoClip.adjustments[item.key]}
                    onChange={(e) =>
                      onUpdateVideo(videoClip.id, {
                        adjustments: {
                          ...videoClip.adjustments,
                          [item.key]: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <span className="text-white/80 block">الانتقال عند الدخول</span>
              <select
                value={videoClip.transitionIn}
                onChange={(e) =>
                  onUpdateVideo(videoClip.id, {
                    transitionIn: e.target.value as TransitionType,
                  })
                }
                className="w-full bg-black/35 border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                {TRANSITION_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id} className="bg-slate-900">
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {textClip && (
          <>
            <div className="space-y-1.5">
              <label htmlFor="inspector-text-content" className="text-white/80 block">
                محتوى النص
              </label>
              <textarea
                id="inspector-text-content"
                rows={3}
                value={textClip.text}
                onChange={(e) =>
                  onUpdateText(textClip.id, {
                    text: e.target.value,
                    words: undefined,
                  })
                }
                className="w-full bg-white/8 border border-white/15 rounded-xl p-2 text-xs text-white resize-none leading-relaxed outline-none focus:border-teal-200"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-white/80 block">نوع الخط</span>
              <select
                value={textClip.fontFamily}
                onChange={(e) =>
                  onUpdateText(textClip.id, { fontFamily: e.target.value as CaptionFont })
                }
                className="w-full bg-black/35 border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                {FONTS.map((font) => (
                  <option key={font} value={font} className="bg-slate-900">
                    {font}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="text-white/80 block">الحركة والتأثير</span>
              <select
                value={textClip.animation}
                onChange={(e) =>
                  onUpdateText(textClip.id, { animation: e.target.value as CaptionAnimation })
                }
                className="w-full bg-black/35 border border-white/15 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                {ANIMATIONS.map((a) => (
                  <option key={a.id} value={a.id} className="bg-slate-900">
                    {a.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-white/80">
                <span>حجم الكتابة</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="تصغير الكتابة"
                    onClick={() =>
                      onUpdateText(textClip.id, {
                        fontSize: Math.max(12, textClip.fontSize - 4),
                      })
                    }
                    className="w-6 h-6 rounded-lg ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    -
                  </button>
                  <span className="font-mono tabular-nums text-teal-200 w-10 text-center">
                    {textClip.fontSize}px
                  </span>
                  <button
                    type="button"
                    aria-label="تكبير الكتابة"
                    onClick={() =>
                      onUpdateText(textClip.id, {
                        fontSize: Math.min(110, textClip.fontSize + 4),
                      })
                    }
                    className="w-6 h-6 rounded-lg ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={12}
                max={110}
                step={1}
                value={textClip.fontSize}
                onChange={(e) => onUpdateText(textClip.id, { fontSize: Number(e.target.value) })}
                className="w-full"
              />
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: 'صغير جداً', v: 20 },
                  { label: 'صغير', v: 32 },
                  { label: 'وسط', v: 46 },
                  { label: 'كبير', v: 64 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdateText(textClip.id, { fontSize: preset.v })}
                    className={`py-1 rounded-lg text-[9.5px] border transition-colors ${
                      Math.abs(textClip.fontSize - preset.v) <= 2
                        ? 'bg-teal-300/25 border-teal-200/70 text-white font-semibold'
                        : 'bg-white/6 border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-white/80">
                <span>الموضع العمودي</span>
                <span className="font-mono tabular-nums">{Math.round(textClip.y * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.08}
                max={0.92}
                step={0.01}
                value={textClip.y}
                onChange={(e) => onUpdateText(textClip.id, { y: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-white/80">
                <span>الموضع الأفقي</span>
                <span className="font-mono tabular-nums">{Math.round(textClip.x * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.01}
                value={textClip.x}
                onChange={(e) => onUpdateText(textClip.id, { x: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
              <label className="space-y-1">
                <span className="text-[11px] text-white/65 block">لون النص</span>
                <input
                  type="color"
                  value={textClip.color}
                  onChange={(e) => onUpdateText(textClip.id, { color: e.target.value })}
                  className="w-full h-8 rounded-xl bg-black/25 border border-white/15 cursor-pointer"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-white/65 block">لون التمييز</span>
                <input
                  type="color"
                  value={textClip.highlightColor}
                  onChange={(e) => onUpdateText(textClip.id, { highlightColor: e.target.value })}
                  className="w-full h-8 rounded-xl bg-black/25 border border-white/15 cursor-pointer"
                />
              </label>
            </div>
          </>
        )}

        {audioClip && (
          <>
            <div className="space-y-2">
              <label className="flex justify-between text-white/80">
                <span>مستوى الصوت</span>
                <span className="font-mono tabular-nums text-teal-200">
                  {Math.round(audioClip.volume * 100)}%
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={audioClip.volume}
                onChange={(e) => onUpdateAudio(audioClip.id, { volume: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <label className="flex justify-between text-white/80">
                <span>تلاشي دخول</span>
                <span className="font-mono tabular-nums">{audioClip.fadeIn.toFixed(1)}ث</span>
              </label>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={audioClip.fadeIn}
                onChange={(e) => onUpdateAudio(audioClip.id, { fadeIn: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <label className="flex justify-between text-white/80">
                <span>تلاشي خروج</span>
                <span className="font-mono tabular-nums">{audioClip.fadeOut.toFixed(1)}ث</span>
              </label>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={audioClip.fadeOut}
                onChange={(e) => onUpdateAudio(audioClip.id, { fadeOut: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </>
        )}

        {effectClip && (
          <div className="space-y-2">
            <label className="flex justify-between text-white/80">
              <span>شدة المؤثر</span>
              <span className="font-mono tabular-nums text-teal-200">
                {Math.round(effectClip.intensity * 100)}%
              </span>
            </label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={effectClip.intensity}
              onChange={(e) => onUpdateEffect(effectClip.id, { intensity: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        )}
      </div>
    </Wrapper>
  );
};
