export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type MediaType = 'video' | 'image' | 'audio';

export type TransitionType = 'none' | 'fade' | 'slideLeft' | 'slideRight' | 'zoomIn' | 'wipe' | 'flash';

export type FilterPresetId = 'none' | 'cinematic' | 'warm' | 'cool' | 'bw' | 'vintage' | 'vivid' | 'moody';

export type EffectType =
  | 'none'
  | 'vignette'
  | 'grain'
  | 'lightLeak'
  | 'vhs'
  | 'glitch'
  | 'pulse'
  | 'dreamy'
  | 'letterbox';

export type CaptionAnimation =
  | 'iphoneGlass'
  | 'iphoneGlassLight'
  | 'karaoke'
  | 'bounce'
  | 'typewriter'
  | 'fadeSlide'
  | 'glow'
  | 'newsBar';

export type CaptionFont = 'Alexandria' | 'Cairo' | 'Lalezar' | 'Tajawal' | 'Amiri';

export interface MediaAsset {
  id: string;
  name: string;
  type: MediaType;
  url: string;
  duration: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
  waveform?: number[];
  isBuiltIn?: boolean;
  hasSpeechHint?: boolean;
  persistedInDb?: boolean;
}

export interface VideoAdjustments {
  brightness: number; // -50 to 50
  contrast: number; // -50 to 50
  saturation: number; // -100 to 100
  blur: number; // 0 to 15
  sepia: number; // 0 to 100
  vignette: number; // 0 to 100
}

export interface VideoClip {
  id: string;
  assetId: string;
  name: string;
  mediaType: 'video' | 'image';
  startTime: number; // position on timeline (seconds)
  duration: number; // visible duration on timeline (seconds)
  sourceStart: number; // trim offset in source media (seconds)
  speed: number; // 0.25 to 3
  volume: number; // 0 to 2
  muted: boolean;
  opacity: number; // 0 to 1
  scale: number; // 0.5 to 2.5
  rotation: number; // degrees
  fit: 'cover' | 'contain';
  filterPreset: FilterPresetId;
  adjustments: VideoAdjustments;
  transitionIn: TransitionType;
  transitionDuration: number; // seconds
  kenBurns?: 'zoomIn' | 'zoomOut' | 'panLeft' | 'panRight' | 'none';
}

export interface AudioClip {
  id: string;
  assetId: string;
  name: string;
  startTime: number;
  duration: number;
  sourceStart: number;
  volume: number; // 0 to 2
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  isBuiltInSynth?: boolean;
  synthKind?: 'ambient' | 'beat' | 'lofi' | 'whoosh' | 'ding';
}

export interface TextWordTiming {
  word: string;
  start: number; // relative to clip startTime
  end: number; // relative to clip startTime
  isFiller?: boolean;
}

export interface TextClip {
  id: string;
  isCaption: boolean;
  text: string;
  startTime: number;
  duration: number;
  x: number; // 0 to 1 normalized canvas center
  y: number; // 0 to 1 normalized canvas center
  fontSize: number; // px relative to 1080 width base
  fontFamily: CaptionFont;
  color: string;
  highlightColor: string;
  backgroundColor: string; // 'transparent' or rgba
  strokeColor: string;
  strokeWidth: number;
  bold: boolean;
  animation: CaptionAnimation;
  words?: TextWordTiming[];
}

export interface EffectClip {
  id: string;
  effectType: EffectType;
  name: string;
  startTime: number;
  duration: number;
  intensity: number; // 0.1 to 1
}

export type LogoMotionPreset =
  | 'leftSweep'
  | 'rightSweep'
  | 'lightSheen'
  | 'orbSpin'
  | 'pulseGlow'
  | 'floatBob'
  | 'dropBounce'
  | 'shutterReveal';

export interface LogoClip {
  id: string;
  name: string;
  kind: 'image' | 'text';
  assetId?: string; // when kind === 'image'
  text?: string; // when kind === 'text' (custom emblem wordmark)
  startTime: number;
  duration: number;
  x: number; // 0..1 normalized anchor center
  y: number; // 0..1 normalized anchor center
  scale: number; // 0.35..2.2
  opacity: number; // 0.1..1
  motion: LogoMotionPreset;
  speed: number; // 0.4..2.5 motion cycle speed
  sheenEnabled: boolean; // animated diagonal light gleam
  accentColor: string;
  glassBackdrop: boolean; // iPhone frosted capsule behind logo/emblem
}

export interface RemovalInterval {
  id: string;
  start: number; // timeline seconds
  end: number; // timeline seconds
  kind: 'silence' | 'filler';
  label: string;
  enabled: boolean;
}

export interface ProjectState {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  fps: 30 | 60;
  backgroundColor: string;
  videoClips: VideoClip[];
  audioClips: AudioClip[];
  textClips: TextClip[];
  effectClips: EffectClip[];
  logoClips?: LogoClip[];
}

export type SelectedItem =
  | { track: 'video'; id: string }
  | { track: 'audio'; id: string }
  | { track: 'text'; id: string }
  | { track: 'effect'; id: string }
  | { track: 'logo'; id: string }
  | null;

export type ToolTab = 'media' | 'logos' | 'text' | 'captions' | 'effects' | 'transitions' | 'audio' | 'ai';

export interface ExportSettings {
  resolution: '720p' | '1080p' | '2k';
  fps: 30 | 60;
  quality: 'standard' | 'high' | 'ultra';
  format: 'webm' | 'mp4';
}
