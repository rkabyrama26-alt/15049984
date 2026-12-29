import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Play, CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import type {
  AspectRatio,
  CaptionAnimation,
  CaptionFont,
  EffectType,
  FilterPresetId,
  LogoMotionPreset,
  ProjectState,
  TransitionType,
} from '../types/editor';
import { EFFECT_OPTIONS, FILTER_PRESETS, LOGO_MOTION_PRESETS, TRANSITION_OPTIONS } from '../data/presets';

export interface AiDirectorPlan {
  summary: string;
  aspectRatio: AspectRatio;
  filterPreset: FilterPresetId;
  speed: number;
  transitionIn: TransitionType;
  adjustments: {
    brightness: number;
    contrast: number;
    saturation: number;
    vignette: number;
  };
  effects: {
    effectType: EffectType;
    intensity: number;
  }[];
  textOverlay: {
    enabled: boolean;
    text: string;
    animation: CaptionAnimation;
    fontFamily: CaptionFont;
    fontSize: number;
    color: string;
    y: number;
  } | null;
  logoMotion: {
    enabled: boolean;
    text: string;
    motion: LogoMotionPreset;
    scale: number;
    corner: 'topRight' | 'topLeft' | 'center' | 'bottomRight' | 'bottomLeft';
    sheenEnabled: boolean;
    glassBackdrop: boolean;
  } | null;
  music: {
    enabled: boolean;
    kind: 'ambient' | 'beat' | 'lofi';
    volume: number;
  } | null;
}

interface AiDirectorModalProps {
  open: boolean;
  project: ProjectState;
  totalDuration: number;
  onClose: () => void;
  onApplyPlan: (plan: AiDirectorPlan) => void;
  onWatchResult: () => void;
}

const QUICK_PROMPTS: { label: string; desc: string; swatch: string; prompt: string }[] = [
  {
    label: 'سينمائي راقي',
    desc: 'تباين نظيف وتوهج ناعم',
    swatch: 'linear-gradient(135deg, #0f3d3e 0%, #c8965c 100%)',
    prompt: 'تصميم سينمائي راقٍ وبسيط مع تصحيح ألوان متوازن وتباين لطيف وإضاءة ناعمة وعنوان أنيق من 3 كلمات بنمط ايفون شفاف في الأسفل بدون أشرطة سوداء',
  },
  {
    label: 'محتوى فاخر',
    desc: 'نقاء عالٍ وإحساس هادئ',
    swatch: 'linear-gradient(135deg, #1e293b 0%, #e7d5be 100%)',
    prompt: 'مونتاج فاخر وهادئ ونظيف بإضاءة مشرقة ناعمة وانتقال تلاشي سلس وعنوان عربي بسيط وراقٍ بنمط ايفون ثلجي شفاف وموسيقى هادئة جداً',
  },
  {
    label: 'ريلز إبداعي',
    desc: 'ألوان حية وإيقاع سريع',
    swatch: 'linear-gradient(135deg, #0d9488 0%, #f43f5e 100%)',
    prompt: 'ريلز عصري إبداعي بألوان حيوية نظيفة وسرعة خفيفة 1.1x وانتقال ديناميكي وعنوان قصير جذاب بنمط ايفون شفاف وموسيقى نبض عصري',
  },
  {
    label: 'وثائقي هادئ',
    desc: 'لمسة فيلم دافئة وأنيقة',
    swatch: 'linear-gradient(135deg, #1c1917 0%, #a8a29e 100%)',
    prompt: 'أسلوب وثائقي راقٍ ودافئ مع ملمس فيلم ناعم جداً وتباين سينمائي متوازن وعنوان بسيط بخط أميري وموسيقى لو-فاي دافئة',
  },
];

function getStageLabel(progress: number): string {
  if (progress >= 100) return 'اكتمل المونتاج 100%';
  if (progress >= 77) return 'ضبط النص والشعار والصوت...';
  if (progress >= 53) return 'إضافة المؤثرات والانتقالات...';
  if (progress >= 25) return 'تطبيق الفلاتر والألوان...';
  return 'تحليل طلبك...';
}

const MUSIC_LABELS: Record<'ambient' | 'beat' | 'lofi', string> = {
  ambient: 'إيقاع هادئ',
  beat: 'نبض عصري',
  lofi: 'لو-فاي دافئة',
};

export const AiDirectorModal: React.FC<AiDirectorModalProps> = ({
  open,
  project,
  totalDuration,
  onClose,
  onApplyPlan,
  onWatchResult,
}) => {
  const [prompt, setPrompt] = useState('');
  const [phase, setPhase] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedPlan, setAppliedPlan] = useState<AiDirectorPlan | null>(null);

  const timerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearInterval(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      clearTimers();
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }
    if (phase === 'done' || phase === 'error') {
      setPhase('idle');
      setProgress(0);
      setErrorMsg(null);
      setAppliedPlan(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      clearTimers();
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const handleClose = () => {
    clearTimers();
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
    setProgress(0);
    setErrorMsg(null);
    onClose();
  };

  const handleRunDirector = async (overridePrompt?: string) => {
    const finalPrompt = (overridePrompt ?? prompt).trim();
    if (!finalPrompt) {
      setErrorMsg('اكتب كيف تريد مونتاج الفيديو أو اختر أحد الأنماط الجاهزة.');
      setPhase('error');
      return;
    }
    if (overridePrompt) {
      setPrompt(overridePrompt);
    }

    clearTimers();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMsg(null);
    setAppliedPlan(null);
    setPhase('running');
    setProgress(4);

    // Smooth visual progress while Gemini computes the real editing plan
    timerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 91) return prev;
        const step = prev < 30 ? 4.2 : prev < 60 ? 2.6 : 1.1;
        return Math.min(91, Number((prev + step).toFixed(1)));
      });
    }, 110);

    try {
      const res = await fetch('/api/ai/director', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: finalPrompt,
          durationSec: Math.max(4, totalDuration),
          aspectRatio: project.aspectRatio,
          videoClipCount: project.videoClips.length,
          hasLogo: (project.logoClips?.length ?? 0) > 0,
          hasText: project.textClips.length > 0,
        }),
      });

      const data = (await res.json()) as { plan?: AiDirectorPlan; error?: string };
      if (!res.ok || !data.plan) {
        throw new Error(data.error || 'تعذر تنفيذ التعديلات الآن. حاول مرة أخرى.');
      }

      const plan = data.plan;
      clearTimers();

      // Finish smoothly to 100% and apply the real edits atomically at completion
      await new Promise<void>((resolve) => {
        finishTimerRef.current = window.setInterval(() => {
          setProgress((prev) => {
            const next = Math.min(100, prev + 4.5);
            if (next >= 100) {
              if (finishTimerRef.current !== null) {
                window.clearInterval(finishTimerRef.current);
                finishTimerRef.current = null;
              }
              resolve();
            }
            return Math.round(next);
          });
        }, 32);
      });

      if (controller.signal.aborted) return;

      onApplyPlan(plan);
      setAppliedPlan(plan);
      setProgress(100);
      setPhase('done');
    } catch (err) {
      clearTimers();
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء تنفيذ التعديلات بالذكاء.');
      setPhase('error');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const roundedProgress = Math.min(100, Math.max(0, Math.round(progress)));
  const filterLabel = appliedPlan
    ? FILTER_PRESETS.find((f) => f.id === appliedPlan.filterPreset)?.label ?? appliedPlan.filterPreset
    : '';
  const transitionLabel = appliedPlan
    ? TRANSITION_OPTIONS.find((t) => t.id === appliedPlan.transitionIn)?.label ?? appliedPlan.transitionIn
    : '';
  const logoMotionLabel = appliedPlan?.logoMotion
    ? LOGO_MOTION_PRESETS.find((m) => m.id === appliedPlan.logoMotion?.motion)?.label ?? ''
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="ذكاء تعديلات"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative w-full max-w-[490px] rounded-[28px] ios-glass-chrome border border-white/25 shadow-[0_32px_80px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Soft specular top highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-teal-300/18 via-cyan-300/6 to-transparent"
        />

        {/* Header */}
        <div className="relative flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 ios-icon-tile-active text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold text-white tracking-tight truncate">
                ذكاء تعديلات
              </h2>
              <p className="text-[11px] text-white/65 leading-snug">
                اوصف فكرتك وسينفذها الذكاء فوراً على الفيديو
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق ذكاء تعديلات"
            className="w-8 h-8 ios-icon-tile text-white/80 hover:text-white hover:bg-white/20 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="relative p-5 space-y-4">
          {phase === 'idle' || phase === 'error' ? (
            <>
              <div className="space-y-2">
                <label htmlFor="ai-director-prompt" className="block text-xs font-bold text-white/85">
                  كيف تريد مونتاج الفيديو؟
                </label>
                <textarea
                  id="ai-director-prompt"
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    if (phase === 'error') {
                      setPhase('idle');
                      setErrorMsg(null);
                    }
                  }}
                  rows={3}
                  placeholder="اوصف كيف تريد مونتاج الفيديو... مثال: أريده سينمائي فخم بإضاءة دافئة وشعار يتمرر لليسار وموسيقى هادئة"
                  className="w-full rounded-[18px] bg-white/8 border border-white/20 focus:border-teal-300/70 focus:bg-white/12 px-3.5 py-2.5 text-[13px] leading-relaxed text-white placeholder:text-white/40 outline-none resize-none transition-colors"
                />
              </div>

              {/* Curated Pro Design Look Cards */}
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold text-white/60">
                  أو اختر قالباً احترافياً بضغطة واحدة
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {QUICK_PROMPTS.map((chip) => {
                    const isActive = prompt === chip.prompt;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => setPrompt(chip.prompt)}
                        className={`text-right p-2.5 rounded-[16px] border transition-all flex items-center gap-2.5 ${
                          isActive
                            ? 'bg-teal-300/18 border-teal-200/60 shadow-[0_0_16px_rgba(94,234,212,0.18)]'
                            : 'ios-glass-card border-white/15 hover:border-teal-200/40'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-8 h-8 rounded-[11px] shrink-0 border border-white/25 shadow-inner"
                          style={{ background: chip.swatch }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12px] font-bold text-white leading-tight truncate">
                            {chip.label}
                          </span>
                          <span className="block text-[10px] text-white/60 leading-tight mt-0.5 truncate">
                            {chip.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {phase === 'error' && errorMsg && (
                <div className="flex items-start gap-2 rounded-[16px] bg-rose-500/18 border border-rose-300/35 px-3 py-2.5 text-xs text-rose-100">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => handleRunDirector()}
                className="w-full h-11 rounded-[16px] ios-accent-btn text-[13.5px] font-extrabold flex items-center justify-center gap-2 shadow-[0_12px_32px_rgba(45,212,191,0.32)] transition-transform active:scale-[0.985]"
              >
                <Sparkles className="w-4 h-4" />
                <span>نفّذ التعديلات بالذكاء</span>
              </button>

              {project.videoClips.length === 0 && (
                <p className="text-[11px] text-center text-white/55">
                  يمكنك تطبيق الأسلوب الآن وسيظهر مباشرةً عند إضافة الفيديو.
                </p>
              )}
            </>
          ) : phase === 'running' ? (
            <div className="py-5 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-extrabold text-white truncate">
                    {getStageLabel(roundedProgress)}
                  </p>
                  <p className="text-[11px] text-white/60 truncate">
                    {prompt}
                  </p>
                </div>
                <span className="text-2xl font-black font-mono tabular-nums text-teal-200 shrink-0">
                  {roundedProgress}%
                </span>
              </div>

              {/* Frosted Glass Progress Bar 0% → 100% */}
              <div className="h-3.5 w-full rounded-full bg-white/10 border border-white/15 p-0.5 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-teal-300 via-cyan-300 to-sky-400 shadow-[0_0_20px_rgba(94,234,212,0.65)] transition-all duration-150 ease-out"
                  style={{ width: `${roundedProgress}%` }}
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-[10px] text-center">
                {[
                  { label: 'التحليل', threshold: 10 },
                  { label: 'الألوان', threshold: 35 },
                  { label: 'المؤثرات', threshold: 62 },
                  { label: 'اللمسة', threshold: 85 },
                ].map((stage) => {
                  const active = roundedProgress >= stage.threshold;
                  return (
                    <div
                      key={stage.label}
                      className={`py-1.5 rounded-xl border transition-all ${
                        active
                          ? 'bg-teal-300/20 border-teal-200/45 text-teal-100 font-bold'
                          : 'bg-white/5 border-white/10 text-white/45'
                      }`}
                    >
                      {stage.label}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-2 space-y-4">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-[16px] bg-teal-300/25 border border-teal-200/50 text-teal-200 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-extrabold text-white">اكتمل المونتاج 100%</p>
                  </div>
                  <p className="text-xs text-white/75 leading-relaxed mt-0.5">
                    {appliedPlan?.summary}
                  </p>
                </div>
              </div>

              {/* Progress bar locked at 100% with active filter swatch */}
              <div className="h-2.5 w-full rounded-full bg-white/10 border border-white/15 p-0.5 overflow-hidden">
                <div
                  className="h-full rounded-full shadow-[0_0_16px_rgba(94,234,212,0.55)]"
                  style={{
                    width: '100%',
                    background:
                      FILTER_PRESETS.find((f) => f.id === appliedPlan?.filterPreset)?.swatch ??
                      'linear-gradient(270deg, #5eead4, #38bdf8)',
                  }}
                />
              </div>

              {/* Applied summary chips */}
              {appliedPlan && (
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-white/90">
                    فلتر: {filterLabel}
                  </span>
                  {appliedPlan.transitionIn !== 'none' && (
                    <span className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-white/90">
                      انتقال: {transitionLabel}
                    </span>
                  )}
                  {appliedPlan.speed !== 1 && (
                    <span className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-white/90">
                      سرعة: {appliedPlan.speed}x
                    </span>
                  )}
                  {appliedPlan.effects.map((eff, i) => {
                    const label = EFFECT_OPTIONS.find((e) => e.id === eff.effectType)?.label ?? eff.effectType;
                    return (
                      <span
                        key={`${eff.effectType}_${i}`}
                        className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-white/90"
                      >
                        مؤثر: {label}
                      </span>
                    );
                  })}
                  {appliedPlan.textOverlay?.enabled && (
                    <span className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-teal-100">
                      نص مضاف
                    </span>
                  )}
                  {appliedPlan.logoMotion?.enabled && (
                    <span className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-teal-100">
                      شعار: {logoMotionLabel}
                    </span>
                  )}
                  {appliedPlan.music?.enabled && (
                    <span className="px-2.5 py-1 rounded-xl ios-glass-card border border-white/15 text-[11px] font-bold text-sky-100">
                      موسيقى: {MUSIC_LABELS[appliedPlan.music.kind]}
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onWatchResult}
                  className="flex-1 h-11 rounded-[16px] ios-accent-btn text-[13.5px] font-extrabold flex items-center justify-center gap-2 shadow-[0_12px_28px_rgba(45,212,191,0.3)]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>مشاهدة النتيجة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhase('idle');
                    setProgress(0);
                    setAppliedPlan(null);
                  }}
                  aria-label="تعديل جديد"
                  title="تعديل جديد"
                  className="h-11 px-3.5 rounded-[16px] ios-glass-btn text-xs font-bold text-white/85 hover:text-white flex items-center gap-1.5 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>طلب آخر</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
