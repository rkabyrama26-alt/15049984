import type {
  CaptionAnimation,
  CaptionFont,
  EffectType,
  FilterPresetId,
  LogoMotionPreset,
  MediaAsset,
  ProjectState,
  TransitionType,
} from '../types/editor';

export interface FilterPresetMeta {
  id: FilterPresetId;
  label: string;
  cssFilter: string;
  swatch: string;
}

export const FILTER_PRESETS: FilterPresetMeta[] = [
  { id: 'none', label: 'أصلي', cssFilter: 'none', swatch: 'linear-gradient(135deg,#334155,#64748b)' },
  { id: 'cinematic', label: 'سينمائي', cssFilter: 'contrast(1.09) saturate(0.95) brightness(1.01)', swatch: 'linear-gradient(135deg,#134e4a,#d97706)' },
  { id: 'warm', label: 'دافئ', cssFilter: 'sepia(0.14) saturate(1.12) contrast(1.04) brightness(1.03)', swatch: 'linear-gradient(135deg,#92400e,#fbbf24)' },
  { id: 'cool', label: 'بارد', cssFilter: 'hue-rotate(8deg) saturate(0.96) contrast(1.06) brightness(1.02)', swatch: 'linear-gradient(135deg,#0f172a,#38bdf8)' },
  { id: 'bw', label: 'أبيض وأسود', cssFilter: 'grayscale(1) contrast(1.16) brightness(1.02)', swatch: 'linear-gradient(135deg,#09090b,#e5e7eb)' },
  { id: 'vintage', label: 'فينتج', cssFilter: 'sepia(0.28) contrast(0.97) brightness(1.01) saturate(0.92)', swatch: 'linear-gradient(135deg,#451a03,#ca8a04)' },
  { id: 'vivid', label: 'حيوي', cssFilter: 'saturate(1.22) contrast(1.08) brightness(1.03)', swatch: 'linear-gradient(135deg,#059669,#fb7185)' },
  { id: 'moody', label: 'ليلي', cssFilter: 'brightness(0.94) contrast(1.18) saturate(0.84)', swatch: 'linear-gradient(135deg,#09090b,#4338ca)' },
];

export const TRANSITION_OPTIONS: { id: TransitionType; label: string; desc: string }[] = [
  { id: 'none', label: 'بدون', desc: 'قطع مباشر' },
  { id: 'fade', label: 'تلاشي', desc: 'مزج ناعم' },
  { id: 'slideLeft', label: 'انزلاق يسار', desc: 'حركة جانبية' },
  { id: 'slideRight', label: 'انزلاق يمين', desc: 'حركة عكسية' },
  { id: 'zoomIn', label: 'تكبير سينمائي', desc: 'اندفاع ناعم' },
  { id: 'wipe', label: 'مسح ضوئي', desc: 'كشف متدرج' },
  { id: 'flash', label: 'ومضة بيضاء', desc: 'إيقاع سريع' },
];

export const EFFECT_OPTIONS: { id: EffectType; label: string; desc: string; color: string; preview: string }[] = [
  { id: 'vignette', label: 'إطار سينمائي', desc: 'تعتيم الحواف للتركيز', color: '#334155', preview: 'radial-gradient(circle, rgba(148,163,184,0.35) 25%, #090a0d 95%)' },
  { id: 'lightLeak', label: 'تسرب ضوئي', desc: 'توهج ذهبي دافئ', color: '#d97706', preview: 'radial-gradient(circle at 20% 25%, rgba(251,146,60,0.9), rgba(217,119,6,0.35) 45%, #111318 85%)' },
  { id: 'dreamy', label: 'ضبابية حالمة', desc: 'إضاءة ناعمة سينمائية', color: '#ec4899', preview: 'linear-gradient(135deg, rgba(244,114,182,0.5), rgba(56,189,248,0.45), rgba(15,23,42,0.8))' },
  { id: 'letterbox', label: 'أشرطة سينمائية', desc: 'نسبة أفلام عريضة', color: '#18181b', preview: 'linear-gradient(180deg, #000 0%, #000 18%, #334155 19%, #475569 81%, #000 82%, #000 100%)' },
  { id: 'grain', label: 'حبيبات فيلم', desc: 'ملمس سينمائي 35mm', color: '#78716c', preview: 'repeating-radial-gradient(circle at 30% 40%, #a8a29e 0, #1c1917 2px, #292524 4px)' },
  { id: 'vhs', label: 'كلاسيكي VHS', desc: 'خطوط شريط قديم', color: '#0284c7', preview: 'repeating-linear-gradient(180deg, #0f172a 0px, #0f172a 3px, #0ea5e955 4px, #0f172a 6px)' },
  { id: 'glitch', label: 'تشويش رقمي', desc: 'نبضة إلكترونية سريعة', color: '#9333ea', preview: 'linear-gradient(90deg, #00d1c766 0%, #0f172a 32%, #f43f5e77 68%, #0f172a 100%)' },
  { id: 'pulse', label: 'نبضة إيقاع', desc: 'وميض حواف مع الصوت', color: '#0d9488', preview: 'radial-gradient(circle, #0f172a 48%, rgba(0,209,199,0.75) 100%)' },
];

export const CAPTION_STYLES: {
  id: string;
  label: string;
  animation: CaptionAnimation;
  fontFamily: CaptionFont;
  color: string;
  highlightColor: string;
  backgroundColor: string;
  strokeColor: string;
  strokeWidth: number;
  fontSize: number;
}[] = [
  {
    id: 'iphone-glass',
    label: 'ايفون شفاف (داكن)',
    animation: 'iphoneGlass',
    fontFamily: 'Alexandria',
    color: '#FFFFFF',
    highlightColor: '#FFFFFF',
    backgroundColor: 'rgba(18, 20, 26, 0.44)',
    strokeColor: 'rgba(255, 255, 255, 0.42)',
    strokeWidth: 0,
    fontSize: 48,
  },
  {
    id: 'iphone-glass-light',
    label: 'ايفون شفاف (ثلجي)',
    animation: 'iphoneGlassLight',
    fontFamily: 'Alexandria',
    color: '#FFFFFF',
    highlightColor: '#FFFFFF',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    strokeColor: 'rgba(255, 255, 255, 0.58)',
    strokeWidth: 0,
    fontSize: 48,
  },
  {
    id: 'viral-teal',
    label: 'كاب كات تركوازي',
    animation: 'karaoke',
    fontFamily: 'Cairo',
    color: '#FFFFFF',
    highlightColor: '#00D1C7',
    backgroundColor: 'rgba(12,13,16,0.78)',
    strokeColor: '#000000',
    strokeWidth: 4,
    fontSize: 54,
  },
  {
    id: 'gold-reel',
    label: 'ريلز ذهبي بارز',
    animation: 'bounce',
    fontFamily: 'Lalezar',
    color: '#FFFBEB',
    highlightColor: '#FACC15',
    backgroundColor: 'transparent',
    strokeColor: '#111827',
    strokeWidth: 8,
    fontSize: 64,
  },
  {
    id: 'clean-type',
    label: 'آلة كاتبة نظيفة',
    animation: 'typewriter',
    fontFamily: 'Alexandria',
    color: '#F8FAFC',
    highlightColor: '#00D1C7',
    backgroundColor: 'rgba(15,23,42,0.68)',
    strokeColor: '#000000',
    strokeWidth: 0,
    fontSize: 44,
  },
  {
    id: 'cinema-soft',
    label: 'ترجمة سينمائية',
    animation: 'fadeSlide',
    fontFamily: 'Tajawal',
    color: '#FDE68A',
    highlightColor: '#FFFFFF',
    backgroundColor: 'transparent',
    strokeColor: '#000000',
    strokeWidth: 5,
    fontSize: 48,
  },
  {
    id: 'glow-studio',
    label: 'توهج استوديو',
    animation: 'glow',
    fontFamily: 'Cairo',
    color: '#FFFFFF',
    highlightColor: '#38BDF8',
    backgroundColor: 'transparent',
    strokeColor: '#0C4A6E',
    strokeWidth: 4,
    fontSize: 56,
  },
  {
    id: 'broadcast',
    label: 'شريط إخباري',
    animation: 'newsBar',
    fontFamily: 'Alexandria',
    color: '#FFFFFF',
    highlightColor: '#EF4444',
    backgroundColor: 'rgba(12,13,16,0.9)',
    strokeColor: '#000000',
    strokeWidth: 0,
    fontSize: 42,
  },
];

export const TEXT_TEMPLATES: {
  label: string;
  text: string;
  fontFamily: CaptionFont;
  color: string;
  backgroundColor: string;
  fontSize: number;
  animation: CaptionAnimation;
  y: number;
}[] = [
  {
    label: 'ايفون شفاف أنيق',
    text: 'لحظات لا تُنسى',
    fontFamily: 'Alexandria',
    color: '#FFFFFF',
    backgroundColor: 'rgba(18, 20, 26, 0.44)',
    fontSize: 50,
    animation: 'iphoneGlass',
    y: 0.78,
  },
  {
    label: 'ايفون ثلجي شفاف',
    text: 'تفاصيل تصنع الفرق',
    fontFamily: 'Alexandria',
    color: '#FFFFFF',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    fontSize: 48,
    animation: 'iphoneGlassLight',
    y: 0.5,
  },
  {
    label: 'عنوان افتتاحي قوي',
    text: 'لحظات تصنع الفرق',
    fontFamily: 'Lalezar',
    color: '#FFFFFF',
    backgroundColor: 'transparent',
    fontSize: 72,
    animation: 'bounce',
    y: 0.25,
  },
  {
    label: 'شريط تعريفي',
    text: 'المخرج طارق المنصور',
    fontFamily: 'Alexandria',
    color: '#FFFFFF',
    backgroundColor: 'rgba(12,13,16,0.86)',
    fontSize: 40,
    animation: 'newsBar',
    y: 0.82,
  },
  {
    label: 'دعوة للمتابعة',
    text: 'تابعنا للمزيد من الأسرار',
    fontFamily: 'Cairo',
    color: '#071415',
    backgroundColor: '#00D1C7',
    fontSize: 44,
    animation: 'fadeSlide',
    y: 0.78,
  },
  {
    label: 'اقتباس سينمائي',
    text: 'البداية الحقيقية تبدأ الآن',
    fontFamily: 'Amiri',
    color: '#FEF3C7',
    backgroundColor: 'transparent',
    fontSize: 58,
    animation: 'glow',
    y: 0.5,
  },
];

export const BUILT_IN_AUDIO_LIBRARY: {
  id: string;
  name: string;
  kind: 'ambient' | 'beat' | 'lofi' | 'whoosh' | 'ding';
  duration: number;
  category: string;
}[] = [
  { id: 'synth_ambient', name: 'إيقاع هادئ للقصص', kind: 'ambient', duration: 16, category: 'خلفية' },
  { id: 'synth_beat', name: 'نبض عصري للريلز', kind: 'beat', duration: 16, category: 'خلفية' },
  { id: 'synth_lofi', name: 'موسيقى لو-فاي دافئة', kind: 'lofi', duration: 16, category: 'خلفية' },
  { id: 'synth_whoosh', name: 'انتقال هوائي سريع', kind: 'whoosh', duration: 0.9, category: 'مؤثر صوتي' },
  { id: 'synth_ding', name: 'نغمة تنبيه نقية', kind: 'ding', duration: 0.7, category: 'مؤثر صوتي' },
];

export const DEMO_MEDIA_ASSETS: MediaAsset[] = BUILT_IN_AUDIO_LIBRARY.map((a) => ({
  id: a.id,
  name: a.name,
  type: 'audio' as const,
  url: `synth://${a.kind}`,
  duration: a.duration,
  isBuiltIn: true,
  waveform: Array.from({ length: 64 }, (_, i) => {
    if (a.kind === 'whoosh') return Number((0.15 + Math.sin((i / 64) * Math.PI) * 0.85).toFixed(2));
    if (a.kind === 'ding') return Number((Math.exp(-i / 14) * 0.92 + 0.06).toFixed(2));
    const base = a.kind === 'beat' ? (i % 4 === 0 ? 0.9 : 0.45) : 0.55;
    return Number(Math.max(0.12, Math.min(0.95, base + Math.sin(i * 0.7) * 0.25)).toFixed(2));
  }),
}));

export const LOGO_MOTION_PRESETS: {
  id: LogoMotionPreset;
  label: string;
  desc: string;
  preview: string;
}[] = [
  {
    id: 'leftSweep',
    label: 'تمرير لليسار',
    desc: 'انزلاق سينمائي سلس',
    preview: 'linear-gradient(90deg, rgba(255,255,255,0.06) 0%, rgba(120,235,255,0.34) 55%, rgba(255,255,255,0.04) 100%)',
  },
  {
    id: 'rightSweep',
    label: 'تمرير لليمين',
    desc: 'انسياب جانبي معاكس',
    preview: 'linear-gradient(270deg, rgba(255,255,255,0.06) 0%, rgba(165,180,252,0.38) 55%, rgba(255,255,255,0.04) 100%)',
  },
  {
    id: 'lightSheen',
    label: 'لمعان ضوئي',
    desc: 'بريق مائل متكرر',
    preview: 'linear-gradient(125deg, rgba(255,255,255,0.05) 30%, rgba(255,255,255,0.52) 50%, rgba(255,255,255,0.05) 70%)',
  },
  {
    id: 'orbSpin',
    label: 'دوران محوري',
    desc: 'التفاف ثلاثي الأبعاد',
    preview: 'radial-gradient(circle, rgba(56,189,248,0.45) 0%, rgba(30,41,59,0.25) 72%)',
  },
  {
    id: 'pulseGlow',
    label: 'نبض مضيء',
    desc: 'توهج هادئ متناغم',
    preview: 'radial-gradient(circle, rgba(0,209,199,0.5) 0%, rgba(15,23,42,0.2) 70%)',
  },
  {
    id: 'floatBob',
    label: 'طفو انسيابي',
    desc: 'حركة عائمة ناعمة',
    preview: 'linear-gradient(180deg, rgba(196,181,253,0.32) 0%, rgba(255,255,255,0.06) 100%)',
  },
  {
    id: 'dropBounce',
    label: 'دخول ارتدادي',
    desc: 'هبوط مرن واحترافي',
    preview: 'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(56,189,248,0.18) 55%, rgba(0,0,0,0.08) 100%)',
  },
  {
    id: 'shutterReveal',
    label: 'كشف متدرج',
    desc: 'فتح وإغلاق ناعم',
    preview: 'linear-gradient(90deg, rgba(0,0,0,0.15) 12%, rgba(255,255,255,0.32) 50%, rgba(0,0,0,0.15) 88%)',
  },
];

export const LOGO_CORNERS: { id: string; label: string; x: number; y: number }[] = [
  { id: 'tr', label: 'أعلى يمين', x: 0.80, y: 0.12 },
  { id: 'tl', label: 'أعلى يسار', x: 0.20, y: 0.12 },
  { id: 'center', label: 'الوسط', x: 0.50, y: 0.50 },
  { id: 'br', label: 'أسفل يمين', x: 0.80, y: 0.86 },
  { id: 'bl', label: 'أسفل يسار', x: 0.20, y: 0.86 },
];

export function createEmptyProject(): ProjectState {
  return {
    id: `proj_${Date.now().toString(36)}`,
    name: 'مشروع جديد',
    aspectRatio: '9:16',
    fps: 30,
    backgroundColor: '#0A0B0F',
    videoClips: [],
    audioClips: [],
    textClips: [],
    effectClips: [],
    logoClips: [],
  };
}
