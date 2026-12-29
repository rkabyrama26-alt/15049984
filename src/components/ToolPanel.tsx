import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  Plus,
  Mic,
  Square,
  Sparkles,
  Loader2,
  Play,
  Volume2,
  Check,
  Wand2,
  Scissors,
  AlertCircle,
  Film,
  AudioLines,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Zap,
  Blend,
  PanelLeftOpen,
  RotateCw,
  Sun,
  Waves,
  ArrowDownToLine,
  Move,
} from 'lucide-react';
import type {
  AudioClip,
  EffectType,
  FilterPresetId,
  LogoMotionPreset,
  MediaAsset,
  ProjectState,
  RemovalInterval,
  SelectedItem,
  TextClip,
  ToolTab,
  TransitionType,
} from '../types/editor';
import {
  BUILT_IN_AUDIO_LIBRARY,
  CAPTION_STYLES,
  EFFECT_OPTIONS,
  FILTER_PRESETS,
  LOGO_CORNERS,
  LOGO_MOTION_PRESETS,
  TEXT_TEMPLATES,
  TRANSITION_OPTIONS,
} from '../data/presets';
import { formatTimecode } from '../utils/timeline';

interface ToolPanelProps {
  activeTab: ToolTab;
  project: ProjectState;
  assets: MediaAsset[];
  selected: SelectedItem;
  currentTime: number;
  removalIntervals: RemovalInterval[];
  isAiLoading: boolean;
  aiError: string | null;
  aiStatusMessage: string | null;
  isRecording: boolean;
  recordingSeconds: number;
  selectedCaptionStyleId?: string;
  silenceThresholdDb: number;
  silenceMinDuration: number;
  onSilenceThresholdChange: (val: number) => void;
  onSilenceMinDurationChange: (val: number) => void;
  onUploadFiles: (files: FileList) => void;
  onUploadLogoFile: (file: File) => void;
  onAddLogoText: (text: string, motion: LogoMotionPreset) => void;
  onApplyLogoMotion: (motion: LogoMotionPreset) => void;
  onApplyLogoCorner: (x: number, y: number) => void;
  onAddMediaToTimeline: (asset: MediaAsset) => void;
  onAddTextTemplate: (tpl: (typeof TEXT_TEMPLATES)[number]) => void;
  onAddCustomText: (text: string) => void;
  onApplyCaptionStyleAll: (style: (typeof CAPTION_STYLES)[number]) => void;
  onApplyFilter: (filterId: FilterPresetId) => void;
  onAddEffect: (effectType: EffectType, name: string) => void;
  onApplyTransition: (transition: TransitionType, duration: number, applyAll: boolean) => void;
  onAddBuiltInAudio: (item: (typeof BUILT_IN_AUDIO_LIBRARY)[number]) => void;
  onPreviewBuiltInAudio: (item: (typeof BUILT_IN_AUDIO_LIBRARY)[number]) => void;
  onStartVoiceRecording: () => void;
  onStopVoiceRecording: () => void;
  onGenerateAiCaptionsFromAudio: () => void;
  onGenerateAiCaptionsFromTopic: (topic: string) => void;
  onDetectSilence: () => void;
  onDetectFillersAi: () => void;
  onToggleRemovalInterval: (id: string) => void;
  onApplyRippleRemovals: () => void;
  onClearRemovals: () => void;
  onSeek: (time: number) => void;
}

const TRANSITION_VISUALS: Record<
  TransitionType,
  { bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  none: { bg: 'linear-gradient(135deg, rgba(255,255,255,0.08), rgba(15,23,42,0.5))', icon: Film },
  fade: { bg: 'linear-gradient(135deg, rgba(56,189,248,0.28), rgba(15,23,42,0.55), rgba(45,212,191,0.34))', icon: Blend },
  slideLeft: { bg: 'linear-gradient(90deg, rgba(15,23,42,0.45) 0%, rgba(94,234,212,0.6) 100%)', icon: ArrowLeft },
  slideRight: { bg: 'linear-gradient(90deg, rgba(94,234,212,0.6) 0%, rgba(15,23,42,0.45) 100%)', icon: ArrowRight },
  zoomIn: { bg: 'radial-gradient(circle, rgba(94,234,212,0.45) 0%, rgba(15,23,42,0.48) 74%)', icon: Maximize2 },
  wipe: { bg: 'linear-gradient(90deg, rgba(94,234,212,0.48) 50%, rgba(255,255,255,0.06) 50%)', icon: PanelLeftOpen },
  flash: { bg: 'linear-gradient(135deg, rgba(30,41,59,0.5) 0%, rgba(255,255,255,0.65) 50%, rgba(30,41,59,0.5) 100%)', icon: Zap },
};

const LOGO_MOTION_ICONS: Record<LogoMotionPreset, React.ComponentType<{ className?: string }>> = {
  leftSweep: ArrowLeft,
  rightSweep: ArrowRight,
  lightSheen: Sun,
  orbSpin: RotateCw,
  pulseGlow: Zap,
  floatBob: Waves,
  dropBounce: ArrowDownToLine,
  shutterReveal: PanelLeftOpen,
};

export const ToolPanel: React.FC<ToolPanelProps> = ({
  activeTab,
  project,
  assets,
  selected,
  removalIntervals,
  isAiLoading,
  aiError,
  aiStatusMessage,
  isRecording,
  recordingSeconds,
  selectedCaptionStyleId = 'iphone-glass',
  silenceThresholdDb,
  silenceMinDuration,
  onSilenceThresholdChange,
  onSilenceMinDurationChange,
  onUploadFiles,
  onUploadLogoFile,
  onAddLogoText,
  onApplyLogoMotion,
  onApplyLogoCorner,
  onAddMediaToTimeline,
  onAddTextTemplate,
  onAddCustomText,
  onApplyCaptionStyleAll,
  onApplyFilter,
  onAddEffect,
  onApplyTransition,
  onAddBuiltInAudio,
  onPreviewBuiltInAudio,
  onStartVoiceRecording,
  onStopVoiceRecording,
  onGenerateAiCaptionsFromAudio,
  onGenerateAiCaptionsFromTopic,
  onDetectSilence,
  onDetectFillersAi,
  onToggleRemovalInterval,
  onApplyRippleRemovals,
  onClearRemovals,
  onSeek,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const [customTextDraft, setCustomTextDraft] = useState('');
  const [logoTextDraft, setLogoTextDraft] = useState('');
  const [activeLogoMotion, setActiveLogoMotion] = useState<LogoMotionPreset>('leftSweep');
  const [captionTopicDraft, setCaptionTopicDraft] = useState('');
  const [transitionDur, setTransitionDur] = useState(0.55);
  const [effectsSubTab, setEffectsSubTab] = useState<'effects' | 'filters'>('effects');
  const [audioSubTab, setAudioSubTab] = useState<'music' | 'sfx' | 'record'>('music');

  const selectedVideoClip =
    selected?.track === 'video'
      ? project.videoClips.find((c) => c.id === selected.id)
      : project.videoClips[0];

  const selectedLogoClip =
    selected?.track === 'logo'
      ? (project.logoClips ?? []).find((c) => c.id === selected.id)
      : (project.logoClips ?? [])[0];

  const visualAssets = assets.filter((a) => a.type === 'video' || a.type === 'image');
  const uploadedAudioAssets = assets.filter((a) => a.type === 'audio' && !a.isBuiltIn);
  const enabledRemovalCount = removalIntervals.filter((r) => r.enabled).length;
  const totalSavedSec = removalIntervals
    .filter((r) => r.enabled)
    .reduce((acc, r) => acc + (r.end - r.start), 0);

  const detectedSpeechSource = useMemo(() => {
    if (selected?.track === 'audio') {
      const clip = project.audioClips.find((c) => c.id === selected.id);
      const asset = clip && assets.find((a) => a.id === clip.assetId && !a.isBuiltIn);
      if (asset) return { name: asset.name, type: 'audio' as const };
    }
    if (selected?.track === 'video') {
      const clip = project.videoClips.find((c) => c.id === selected.id);
      const asset = clip && clip.mediaType === 'video' ? assets.find((a) => a.id === clip.assetId) : undefined;
      if (asset) return { name: asset.name, type: 'video' as const };
    }
    const firstUserAudio = project.audioClips
      .map((c) => assets.find((a) => a.id === c.assetId && !a.isBuiltIn))
      .find(Boolean);
    if (firstUserAudio) return { name: firstUserAudio.name, type: 'audio' as const };

    const firstUserVideo = project.videoClips
      .map((c) => (c.mediaType === 'video' ? assets.find((a) => a.id === c.assetId) : undefined))
      .find(Boolean);
    if (firstUserVideo) return { name: firstUserVideo.name, type: 'video' as const };

    return null;
  }, [assets, project.audioClips, project.videoClips, selected]);

  // Fixed: built-in music category is 'خلفية' in presets.ts
  const musicLibrary = BUILT_IN_AUDIO_LIBRARY.filter((i) => i.category === 'خلفية');
  const sfxLibrary = BUILT_IN_AUDIO_LIBRARY.filter((i) => i.category !== 'خلفية');

  return (
    <div className="flex flex-col h-full min-h-0 text-xs">
      {/* MEDIA TAB */}
      {activeTab === 'media' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-white">الوسائط</h2>
            <span className="text-[10px] font-mono tabular-nums text-white/55">
              {visualAssets.length} ملف
            </span>
          </div>

          <input
            ref={fileInputRef}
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

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-4 px-3 rounded-[20px] ios-glass-card border border-dashed border-white/25 hover:border-teal-200/70 transition-all flex flex-col items-center gap-2 text-center"
          >
            <span className="w-10 h-10 ios-icon-tile-active text-white flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </span>
            <span className="font-semibold text-white">استيراد فيديو أو صورة أو صوت</span>
            <span className="text-[10px] text-white/55">MP4 · WebM · MOV · JPG · PNG · MP3</span>
          </button>

          {visualAssets.length === 0 ? (
            <div className="rounded-[18px] ios-glass-card p-4 text-center space-y-1">
              <p className="text-xs font-medium text-white/85">المكتبة فارغة</p>
              <p className="text-[11px] text-white/55 leading-relaxed">
                ارفع ملفاتك أو اسحبها إلى الاستوديو لتُضاف فوراً إلى الخط الزمني.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {visualAssets.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => onAddMediaToTimeline(asset)}
                  className="group relative rounded-2xl overflow-hidden border border-white/15 hover:border-teal-200 text-right transition-colors aspect-[4/5] bg-black/30"
                >
                  {asset.thumbnailUrl ? (
                    <img
                      src={asset.thumbnailUrl}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                  <div className="absolute top-1.5 left-1.5 w-6 h-6 rounded-lg bg-black/45 backdrop-blur-md border border-white/25 group-hover:bg-teal-300 text-white group-hover:text-slate-950 flex items-center justify-center transition-colors">
                    <Plus className="w-3.5 h-3.5" />
                  </div>
                  <div className="absolute inset-x-1.5 bottom-1.5">
                    <p className="text-[10px] font-semibold text-white truncate">{asset.name}</p>
                    <p className="text-[9px] font-mono tabular-nums text-white/75">
                      {asset.duration.toFixed(1)}s
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ANIMATED LOGO MOTION PATHS TAB */}
      {activeTab === 'logos' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-white">مسارات تحريك الشعار</h2>
            <span className="text-[10px] font-mono tabular-nums text-teal-200">
              {(project.logoClips ?? []).length}
            </span>
          </div>

          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadLogoFile(file);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="w-full h-11 rounded-2xl ios-accent-btn font-bold flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" />
            <span>رفع شعار متحرك (PNG / SVG)</span>
          </button>

          {/* Quick frosted badge/wordmark creator */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!logoTextDraft.trim()) return;
              onAddLogoText(logoTextDraft.trim(), activeLogoMotion);
              setLogoTextDraft('');
            }}
            className="p-2.5 rounded-2xl ios-glass-card space-y-2"
          >
            <label htmlFor="logo-text-input" className="text-[11px] font-medium text-white/80 block">
              أو أضف اسماً / رمزاً متحركاً
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="logo-text-input"
                type="text"
                value={logoTextDraft}
                onChange={(e) => setLogoTextDraft(e.target.value)}
                placeholder="مثال: اسم حسابك أو رمزك"
                className="flex-1 min-w-0 bg-white/8 border border-white/15 focus:border-teal-200 outline-none rounded-xl px-2.5 py-1.5 text-xs text-white placeholder:text-white/40"
              />
              <button
                type="submit"
                className="h-8 px-3 rounded-xl ios-glass-btn text-white font-semibold shrink-0"
              >
                إضافة
              </button>
            </div>
          </form>

          {/* 8 Smooth Motion Paths Grid */}
          <div className="space-y-2 pt-1 border-t border-white/10">
            <h3 className="text-[11px] font-semibold text-white/75">اختر مسار الحركة</h3>
            <div className="grid grid-cols-2 gap-2">
              {LOGO_MOTION_PRESETS.map((preset) => {
                const Icon = LOGO_MOTION_ICONS[preset.id];
                const isActive = (selectedLogoClip?.motion ?? activeLogoMotion) === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setActiveLogoMotion(preset.id);
                      onApplyLogoMotion(preset.id);
                    }}
                    className={`rounded-2xl overflow-hidden border text-right transition-all ${
                      isActive
                        ? 'border-teal-200 ring-1 ring-teal-200/40 bg-teal-300/12'
                        : 'border-white/12 hover:border-white/28 bg-white/[0.04]'
                    }`}
                  >
                    <div
                      className="h-[52px] w-full flex items-center justify-center relative overflow-hidden animate-sheen-preview"
                      style={{ background: preset.preview }}
                    >
                      <span className="w-8 h-8 rounded-xl bg-black/25 backdrop-blur-md border border-white/30 flex items-center justify-center text-white">
                        <Icon className="w-4 h-4" />
                      </span>
                      {isActive && (
                        <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-teal-200 text-slate-950 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-bold text-white truncate">{preset.label}</p>
                      <p className="text-[9px] text-white/55 truncate">{preset.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Corner Anchor Positions */}
          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <h3 className="text-[11px] font-semibold text-white/75 flex items-center gap-1">
              <Move className="w-3 h-3 text-teal-200" />
              <span>موضع الشعار السريع</span>
            </h3>
            <div className="grid grid-cols-3 gap-1.5">
              {LOGO_CORNERS.map((corner) => (
                <button
                  key={corner.id}
                  type="button"
                  onClick={() => onApplyLogoCorner(corner.x, corner.y)}
                  className="py-1.5 rounded-xl ios-glass-btn text-[10px] font-medium text-white/90"
                >
                  {corner.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TEXT TAB */}
      {activeTab === 'text' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <h2 className="text-[13px] font-bold text-white">النصوص والقوالب</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customTextDraft.trim()) return;
              onAddCustomText(customTextDraft.trim());
              setCustomTextDraft('');
            }}
            className="space-y-2"
          >
            <input
              type="text"
              value={customTextDraft}
              onChange={(e) => setCustomTextDraft(e.target.value)}
              placeholder="اكتب النص العربي هنا..."
              aria-label="نص جديد"
              className="w-full bg-white/8 border border-white/15 focus:border-teal-200 outline-none rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/45"
            />
            <button
              type="submit"
              className="w-full h-9 rounded-xl ios-accent-btn font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة نص</span>
            </button>
          </form>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <h3 className="text-[11px] font-semibold text-white/75">قوالب جاهزة</h3>
            <div className="grid grid-cols-1 gap-2">
              {TEXT_TEMPLATES.map((tpl) => {
                const isGlassDark = tpl.animation === 'iphoneGlass';
                const isGlassLight = tpl.animation === 'iphoneGlassLight';
                return (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => onAddTextTemplate(tpl)}
                    className="group w-full p-2.5 rounded-2xl ios-glass-card text-right flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-white/60 mb-1.5">{tpl.label}</p>
                      <span
                        className={`inline-block max-w-full truncate px-2.5 py-1 text-xs font-bold ${
                          isGlassDark
                            ? 'rounded-xl bg-black/38 backdrop-blur-md border border-white/25 text-white'
                            : isGlassLight
                              ? 'rounded-xl bg-white/22 backdrop-blur-md border border-white/50 text-white'
                              : 'text-white'
                        }`}
                        style={{ fontFamily: `"${tpl.fontFamily}", sans-serif` }}
                      >
                        {tpl.text}
                      </span>
                    </div>
                    <span className="w-7 h-7 ios-icon-tile text-teal-200 flex items-center justify-center shrink-0">
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* AI ARABIC CAPTIONS TAB */}
      {activeTab === 'captions' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-white">الكابشن التلقائي</h2>
            {detectedSpeechSource && (
              <span className="text-[10px] text-teal-200 truncate max-w-[140px]">
                {detectedSpeechSource.type === 'audio' ? 'صوت:' : 'فيديو:'} {detectedSpeechSource.name}
              </span>
            )}
          </div>

          <div className="space-y-2 p-2.5 rounded-2xl ios-glass-card">
            <button
              type="button"
              disabled={isAiLoading}
              onClick={onGenerateAiCaptionsFromAudio}
              className="w-full h-10 rounded-xl ios-accent-btn disabled:opacity-50 font-bold flex items-center justify-center gap-2"
            >
              {isAiLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <AudioLines className="w-4 h-4" />
              )}
              <span>{isAiLoading ? 'جاري التعرف على الصوت...' : 'تفريغ صوت الفيديو إلى كابشن'}</span>
            </button>

            <button
              type="button"
              onClick={isRecording ? onStopVoiceRecording : onStartVoiceRecording}
              className={`w-full h-8 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                isRecording
                  ? 'bg-rose-500/25 border-rose-300 text-rose-100'
                  : 'ios-glass-btn text-white/90'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>إيقاف التسجيل ({recordingSeconds}ث)</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 text-teal-200" />
                  <span>تسجيل تعليق صوتي بالمايك</span>
                </>
              )}
            </button>

            {!detectedSpeechSource && (
              <p className="text-[10px] text-white/55 text-center pt-0.5">
                أضف فيديو بصوت متحدث أو سجّل بالمايك ليتم التفريغ تلقائياً.
              </p>
            )}
          </div>

          {aiError && (
            <div className="p-2.5 rounded-xl bg-rose-500/18 border border-rose-300/35 text-rose-100 text-[11px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <span className="leading-relaxed">{aiError}</span>
            </div>
          )}

          {aiStatusMessage && (
            <div className="p-2.5 rounded-xl bg-teal-300/15 border border-teal-200/35 text-teal-50 text-[11px] flex items-start gap-2">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-teal-200" />
              <span>{aiStatusMessage}</span>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-white/10">
            <h3 className="text-[11px] font-semibold text-white/75">أنماط الكابشن</h3>
            <div className="grid grid-cols-2 gap-2">
              {CAPTION_STYLES.map((style) => {
                const isSelected = selectedCaptionStyleId === style.id;
                const isGlassDark = style.animation === 'iphoneGlass';
                const isGlassLight = style.animation === 'iphoneGlassLight';
                const isGlass = isGlassDark || isGlassLight;

                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => onApplyCaptionStyleAll(style)}
                    className={`rounded-2xl overflow-hidden border transition-all text-center flex flex-col ${
                      isSelected
                        ? 'border-teal-200 ring-1 ring-teal-200/45 bg-teal-300/10'
                        : 'border-white/12 hover:border-white/25 bg-white/[0.04]'
                    }`}
                  >
                    <div
                      className="h-[58px] w-full flex items-center justify-center px-2 relative overflow-hidden"
                      style={
                        isGlass
                          ? {
                              background: isGlassLight
                                ? 'linear-gradient(135deg, rgba(125,211,252,0.45) 0%, rgba(196,181,253,0.42) 55%, rgba(45,212,191,0.32) 100%)'
                                : 'linear-gradient(135deg, rgba(30,41,59,0.75) 0%, rgba(14,116,144,0.55) 52%, rgba(88,28,135,0.48) 100%)',
                            }
                          : { background: 'rgba(0,0,0,0.35)' }
                      }
                    >
                      {isGlass ? (
                        <span
                          className={`px-2.5 py-1 rounded-xl text-[12px] font-bold backdrop-blur-md shadow-lg border whitespace-nowrap ${
                            isGlassLight
                              ? 'bg-white/25 border-white/55 text-white'
                              : 'bg-black/38 border-white/30 text-white'
                          }`}
                          style={{ fontFamily: `"${style.fontFamily}", sans-serif` }}
                        >
                          هلا{' '}
                          <span className={`px-1 rounded-md ${isGlassLight ? 'bg-white/35' : 'bg-white/20'}`}>
                            بالزين
                          </span>
                        </span>
                      ) : (
                        <span
                          className="px-1.5 py-0.5 rounded text-[12px] font-bold whitespace-nowrap"
                          style={{
                            fontFamily: `"${style.fontFamily}", sans-serif`,
                            color: style.color,
                            backgroundColor:
                              style.backgroundColor === 'transparent' ? 'transparent' : style.backgroundColor,
                          }}
                        >
                          كلمة{' '}
                          <span
                            className="px-1 rounded"
                            style={{ backgroundColor: style.highlightColor, color: '#071415' }}
                          >
                            مميزة
                          </span>
                        </span>
                      )}
                      {isSelected && (
                        <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-teal-200 text-slate-950 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="px-2 py-1.5 text-[10px] font-medium text-white/85 truncate">
                      {style.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!captionTopicDraft.trim()) return;
              onGenerateAiCaptionsFromTopic(captionTopicDraft.trim());
            }}
            className="space-y-2 pt-2 border-t border-white/10"
          >
            <label htmlFor="ai-caption-topic" className="text-[11px] font-semibold text-white/75 block">
              أو اكتب فكرة لتوليد كابشن تلقائي
            </label>
            <textarea
              id="ai-caption-topic"
              rows={2}
              value={captionTopicDraft}
              onChange={(e) => setCaptionTopicDraft(e.target.value)}
              placeholder="مثال: 3 نصائح لتصوير فيديو احترافي"
              className="w-full bg-white/8 border border-white/15 focus:border-teal-200 outline-none rounded-xl p-2 text-xs text-white placeholder:text-white/40 resize-none"
            />
            <button
              type="submit"
              disabled={isAiLoading || !captionTopicDraft.trim()}
              className="w-full h-8 rounded-xl ios-glass-btn disabled:opacity-45 text-white font-semibold flex items-center justify-center gap-1.5 text-[11px]"
            >
              {isAiLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-teal-200" />
              )}
              <span>إنشاء كابشن من الوصف</span>
            </button>
          </form>
        </div>
      )}

      {/* EFFECTS & FILTERS TAB */}
      {activeTab === 'effects' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 pb-2 border-b border-white/10 shrink-0">
            <div className="grid grid-cols-2 gap-1 bg-black/25 border border-white/10 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setEffectsSubTab('effects')}
                className={`h-7 rounded-xl text-[11px] font-semibold transition-colors ${
                  effectsSubTab === 'effects' ? 'bg-white/20 text-teal-200' : 'text-white/60 hover:text-white'
                }`}
              >
                مؤثرات الفيديو
              </button>
              <button
                type="button"
                onClick={() => setEffectsSubTab('filters')}
                className={`h-7 rounded-xl text-[11px] font-semibold transition-colors ${
                  effectsSubTab === 'filters' ? 'bg-white/20 text-teal-200' : 'text-white/60 hover:text-white'
                }`}
              >
                الفلاتر اللونية
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5">
            {effectsSubTab === 'effects' ? (
              <div className="grid grid-cols-2 gap-2">
                {EFFECT_OPTIONS.map((eff) => (
                  <button
                    key={eff.id}
                    type="button"
                    onClick={() => onAddEffect(eff.id, eff.label)}
                    className="group rounded-2xl overflow-hidden border border-white/12 hover:border-teal-200 bg-white/[0.04] transition-colors text-right flex flex-col"
                  >
                    <div
                      className="h-[60px] w-full relative overflow-hidden"
                      style={{ background: eff.preview }}
                    >
                      <span
                        className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-full border border-white/50"
                        style={{ backgroundColor: eff.color }}
                      />
                      <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-lg bg-black/45 backdrop-blur-md group-hover:bg-teal-300 text-white group-hover:text-slate-950 flex items-center justify-center transition-colors">
                        <Plus className="w-3 h-3" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-semibold text-white truncate">{eff.label}</p>
                      <p className="text-[9px] text-white/55 truncate">{eff.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {FILTER_PRESETS.map((preset) => {
                  const active = selectedVideoClip?.filterPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onApplyFilter(preset.id)}
                      className={`rounded-2xl overflow-hidden border transition-colors text-right ${
                        active ? 'border-teal-200 ring-1 ring-teal-200/40' : 'border-white/12 hover:border-white/25'
                      }`}
                    >
                      <div className="h-[58px] w-full relative" style={{ background: preset.swatch }}>
                        {active && (
                          <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-teal-200 text-slate-950 flex items-center justify-center">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 bg-white/[0.05]">
                        <span className="text-[11px] font-medium text-white truncate block">
                          {preset.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TRANSITIONS TAB */}
      {activeTab === 'transitions' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <h2 className="text-[13px] font-bold text-white">الانتقالات</h2>

          <div className="space-y-1.5 ios-glass-card rounded-2xl p-2.5">
            <div className="flex justify-between text-[11px] text-white/80">
              <span>مدة الانتقال</span>
              <span className="font-mono tabular-nums text-teal-200">{transitionDur.toFixed(2)}ث</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.4}
              step={0.05}
              value={transitionDur}
              onChange={(e) => setTransitionDur(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {TRANSITION_OPTIONS.map((tr) => {
              const active = selectedVideoClip?.transitionIn === tr.id;
              const visual = TRANSITION_VISUALS[tr.id];
              const Icon = visual.icon;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onApplyTransition(tr.id, transitionDur, false)}
                  className={`rounded-2xl overflow-hidden border text-right transition-colors ${
                    active
                      ? 'border-teal-200 ring-1 ring-teal-200/40 bg-teal-300/12'
                      : 'border-white/12 hover:border-white/28 bg-white/[0.04]'
                  }`}
                >
                  <div
                    className="h-[52px] w-full flex items-center justify-center relative"
                    style={{ background: visual.bg }}
                  >
                    <Icon className="w-5 h-5 text-white drop-shadow" />
                    {active && (
                      <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-teal-200 text-slate-950 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="text-[11px] font-bold text-white truncate">{tr.label}</p>
                    <p className="text-[9px] text-white/55 truncate">{tr.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              onApplyTransition(
                selectedVideoClip?.transitionIn && selectedVideoClip.transitionIn !== 'none'
                  ? selectedVideoClip.transitionIn
                  : 'fade',
                transitionDur,
                true
              )
            }
            className="w-full h-9 rounded-xl ios-glass-btn text-white font-semibold"
          >
            تطبيق على جميع المشاهد
          </button>
        </div>
      )}

      {/* AUDIO TAB */}
      {activeTab === 'audio' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 pb-2 border-b border-white/10 shrink-0 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-bold text-white">الصوتيات</h2>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="h-7 px-2.5 rounded-xl ios-glass-btn text-teal-200 text-[10px] font-semibold flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>رفع صوت</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-black/25 border border-white/10 p-1 rounded-2xl">
              {(
                [
                  { id: 'music', label: 'الموسيقى' },
                  { id: 'sfx', label: 'مؤثرات' },
                  { id: 'record', label: 'التسجيل' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAudioSubTab(tab.id)}
                  className={`h-7 rounded-xl text-[11px] font-semibold transition-colors ${
                    audioSubTab === tab.id ? 'bg-white/20 text-teal-200' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            {uploadedAudioAssets.length > 0 && audioSubTab !== 'record' && (
              <div className="space-y-1.5 pb-2 border-b border-white/10">
                <h3 className="text-[10px] font-semibold text-white/65">ملفاتك الصوتية</h3>
                {uploadedAudioAssets.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onAddMediaToTimeline(a)}
                    className="w-full p-2.5 rounded-xl ios-glass-card flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Volume2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span className="truncate text-white text-[11px]">{a.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[10px] text-white/55 shrink-0">
                      {a.duration.toFixed(1)}s
                    </span>
                  </button>
                ))}
              </div>
            )}

            {audioSubTab === 'music' && (
              <div className="space-y-1.5">
                {musicLibrary.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-2xl ios-glass-card flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onPreviewBuiltInAudio(item)}
                        aria-label={`معاينة ${item.name}`}
                        className="w-8 h-8 ios-icon-tile text-white hover:bg-teal-300 hover:text-slate-950 flex items-center justify-center shrink-0 transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current mr-0.5" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-white truncate">{item.name}</p>
                        <p className="text-[10px] text-white/55">{item.duration}ث</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddBuiltInAudio(item)}
                      className="h-7 px-2.5 rounded-xl bg-teal-300/20 hover:bg-teal-300 text-teal-100 hover:text-slate-950 text-[10px] font-bold transition-colors shrink-0"
                    >
                      إضافة
                    </button>
                  </div>
                ))}
              </div>
            )}

            {audioSubTab === 'sfx' && (
              <div className="space-y-1.5">
                {sfxLibrary.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-2xl ios-glass-card flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onPreviewBuiltInAudio(item)}
                        aria-label={`معاينة ${item.name}`}
                        className="w-8 h-8 ios-icon-tile text-white hover:bg-teal-300 hover:text-slate-950 flex items-center justify-center shrink-0 transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current mr-0.5" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-white truncate">{item.name}</p>
                        <p className="text-[10px] text-white/55">
                          {item.category} · {item.duration}ث
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddBuiltInAudio(item)}
                      className="h-7 px-2.5 rounded-xl bg-teal-300/20 hover:bg-teal-300 text-teal-100 hover:text-slate-950 text-[10px] font-bold transition-colors shrink-0"
                    >
                      إضافة
                    </button>
                  </div>
                ))}
              </div>
            )}

            {audioSubTab === 'record' && (
              <div className="p-4 rounded-2xl ios-glass-card text-center space-y-3">
                <div
                  className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center transition-colors border ${
                    isRecording
                      ? 'bg-rose-500/25 border-rose-300 text-rose-200 animate-pulse'
                      : 'bg-teal-300/18 border-teal-200/40 text-teal-200'
                  }`}
                >
                  <Mic className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-white">
                    {isRecording ? `جاري التسجيل... ${recordingSeconds}ث` : 'تعليق صوتي مباشر'}
                  </p>
                  <p className="text-[10px] text-white/60 leading-relaxed">
                    سجّل صوتك مباشرة ليُضاف على الخط الزمني وتحوّله إلى كابشن عربي.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={isRecording ? onStopVoiceRecording : onStartVoiceRecording}
                  className={`w-full h-10 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors ${
                    isRecording
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'ios-accent-btn'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>إيقاف وحفظ</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>بدء التسجيل</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI CLEANUP TAB */}
      {activeTab === 'ai' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <div>
            <h2 className="text-[13px] font-bold text-white mb-0.5">حذف الصمت والكلمات الزائدة</h2>
            <p className="text-[11px] text-white/60 leading-relaxed">
              تنظيف ذكي للوقفات الصامتة وكلمات الحشو مثل (يعني، آه، أم).
            </p>
          </div>

          <div className="p-3 rounded-2xl ios-glass-card space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-white/80">
                <span>حساسية الصمت</span>
                <span dir="ltr" className="font-mono tabular-nums text-teal-200">
                  {silenceThresholdDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={-18}
                step={1}
                value={silenceThresholdDb}
                onChange={(e) => onSilenceThresholdChange(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-white/80">
                <span>أقل مدة للسكوت</span>
                <span className="font-mono tabular-nums text-teal-200">
                  {silenceMinDuration.toFixed(2)} ث
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.5}
                step={0.05}
                value={silenceMinDuration}
                onChange={(e) => onSilenceMinDurationChange(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <button
              type="button"
              disabled={isAiLoading}
              onClick={onDetectSilence}
              className="w-full h-9 rounded-xl ios-accent-btn disabled:opacity-50 font-bold flex items-center justify-center gap-1.5"
            >
              <Scissors className="w-4 h-4" />
              <span>اكتشاف لحظات الصمت</span>
            </button>

            <button
              type="button"
              disabled={isAiLoading}
              onClick={onDetectFillersAi}
              className="w-full h-9 rounded-xl ios-glass-btn disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5"
            >
              {isAiLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-200" />
              ) : (
                <Wand2 className="w-4 h-4 text-teal-200" />
              )}
              <span>اكتشاف الكلمات الزائدة بالذكاء</span>
            </button>
          </div>

          {aiError && (
            <div className="p-2.5 rounded-xl bg-rose-500/18 border border-rose-300/35 text-rose-100 text-[11px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <span>{aiError}</span>
            </div>
          )}

          {aiStatusMessage && (
            <div className="p-2.5 rounded-xl bg-teal-300/15 border border-teal-200/35 text-teal-50 text-[11px] flex items-start gap-2">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-teal-200" />
              <span>{aiStatusMessage}</span>
            </div>
          )}

          {removalIntervals.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-white">
                  المقاطع المقترح حذفها ({enabledRemovalCount})
                </h3>
                <button
                  type="button"
                  onClick={onClearRemovals}
                  className="text-[10px] text-white/60 hover:text-white"
                >
                  إلغاء الكل
                </button>
              </div>

              <div className="max-h-[180px] overflow-y-auto space-y-1.5 pl-1">
                {removalIntervals.map((item) => (
                  <div
                    key={item.id}
                    className="p-2 rounded-xl ios-glass-card flex items-center justify-between gap-2"
                  >
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={() => onToggleRemovalInterval(item.id)}
                        className="accent-teal-300"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-white truncate">{item.label}</p>
                        <p className="text-[10px] font-mono tabular-nums text-white/60" dir="ltr">
                          {formatTimecode(item.start)} → {formatTimecode(item.end)}
                        </p>
                      </div>
                    </label>
                    <button
                      type="button"
                      onClick={() => onSeek(item.start)}
                      className="text-[10px] text-teal-200 hover:underline shrink-0"
                    >
                      معاينة
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={enabledRemovalCount === 0}
                onClick={onApplyRippleRemovals}
                className="w-full h-10 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white font-bold transition-colors"
              >
                حذف ودمج تلقائي (توفير {totalSavedSec.toFixed(1)}ث)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export type { TextClip, AudioClip };
