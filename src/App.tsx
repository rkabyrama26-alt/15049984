import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Type,
  Captions,
  Sparkles,
  ArrowLeftRight,
  Music,
  Wand2,
  Move,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AspectRatio,
  AudioClip,
  EffectClip,
  EffectType,
  FilterPresetId,
  LogoClip,
  LogoMotionPreset,
  MediaAsset,
  ProjectState,
  RemovalInterval,
  SelectedItem,
  TextClip,
  ToolTab,
  TransitionType,
  VideoClip,
} from './types/editor';
import {
  BUILT_IN_AUDIO_LIBRARY,
  CAPTION_STYLES,
  DEMO_MEDIA_ASSETS,
  EFFECT_OPTIONS,
  LOGO_CORNERS,
  TEXT_TEMPLATES,
  createEmptyProject,
} from './data/presets';
import {
  applyRippleRemovalsToProject,
  getProjectDuration,
  makeId,
  mergeVideoClips,
  splitGenericClipAtTime,
  splitVideoClipAtTime,
} from './utils/timeline';
import { detectSilenceFromSamples } from './utils/silenceDetector';
import {
  TimelineAudioMixer,
  decodeAssetAudioBuffer,
  encodeAssetBlobToBase64,
  encodeAudioBufferToWavBase64,
  extractAssetWaveform,
  getOrCreateSynthBuffer,
} from './engine/audioEngine';
import { getMediaBlob, saveMediaBlob } from './engine/mediaDb';
import { TopBar } from './components/TopBar';
import { PreviewStage } from './components/PreviewStage';
import { InspectorPanel } from './components/InspectorPanel';
import { Timeline } from './components/Timeline';
import { ToolPanel } from './components/ToolPanel';
import { ExportModal } from './components/ExportModal';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AiDirectorModal, type AiDirectorPlan } from './components/AiDirectorModal';

const STORAGE_PROJECT_KEY = 'maqas_studio_project_v1';
const STORAGE_ASSETS_KEY = 'maqas_studio_assets_v1';

const TOOL_RAIL: { id: ToolTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'media', label: 'الوسائط', icon: FolderOpen },
  { id: 'logos', label: 'الشعار', icon: Move },
  { id: 'text', label: 'النصوص', icon: Type },
  { id: 'captions', label: 'الكابشن', icon: Captions },
  { id: 'effects', label: 'المؤثرات', icon: Sparkles },
  { id: 'transitions', label: 'الانتقالات', icon: ArrowLeftRight },
  { id: 'audio', label: 'الصوتيات', icon: Music },
  { id: 'ai', label: 'الذكاء', icon: Wand2 },
];

function loadInitialProject(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectState;
      // Ignore legacy fake demo project so app always starts clean & empty
      if (parsed && parsed.id === 'proj_demo_arabic_reel') {
        localStorage.removeItem(STORAGE_PROJECT_KEY);
        return createEmptyProject();
      }
      if (parsed && Array.isArray(parsed.videoClips)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt state
  }
  return createEmptyProject();
}

function shouldAutoStartEditor(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [screen, setScreen] = useState<'welcome' | 'editor'>(() =>
    shouldAutoStartEditor() ? 'editor' : 'welcome'
  );
  const [project, setProject] = useState<ProjectState>(loadInitialProject);
  const [assets, setAssets] = useState<MediaAsset[]>(DEMO_MEDIA_ASSETS);
  const [past, setPast] = useState<ProjectState[]>([]);
  const [future, setFuture] = useState<ProjectState[]>([]);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [zoom, setZoom] = useState(62);
  const [snapEnabled, setSnapEnabled] = useState(true);

  const [activeTab, setActiveTab] = useState<ToolTab>('media');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [selected, setSelected] = useState<SelectedItem>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [aiDirectorOpen, setAiDirectorOpen] = useState(false);

  // AI & Audio cleanup states
  const [removalIntervals, setRemovalIntervals] = useState<RemovalInterval[]>([]);
  const [silenceThresholdDb, setSilenceThresholdDb] = useState(-34);
  const [silenceMinDuration, setSilenceMinDuration] = useState(0.45);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStatusMessage, setAiStatusMessage] = useState<string | null>(null);
  const [selectedCaptionStyleId, setSelectedCaptionStyleId] = useState<string>('iphone-glass');

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const [isDragOver, setIsDragOver] = useState(false);
  const [timelineScrollKey, setTimelineScrollKey] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);

  const mixerRef = useRef<TimelineAudioMixer | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartPerfRef = useRef(0);
  const playStartTimeRef = useRef(0);
  const projectRef = useRef(project);
  projectRef.current = project;
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  const totalDuration = useMemo(() => getProjectDuration(project), [project]);

  // Restore saved user-uploaded assets from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = localStorage.getItem(STORAGE_ASSETS_KEY);
        if (!raw) return;
        const savedMeta = JSON.parse(raw) as MediaAsset[];
        const restored: MediaAsset[] = [];
        for (const meta of savedMeta) {
          const blob = await getMediaBlob(meta.id);
          if (blob) {
            const url = URL.createObjectURL(blob);
            restored.push({ ...meta, url, thumbnailUrl: meta.type === 'image' ? url : meta.thumbnailUrl });
          }
        }
        if (active && restored.length > 0) {
          setAssets([...DEMO_MEDIA_ASSETS, ...restored]);
        }
      } catch {
        // ignore restore errors
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist project metadata to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(project));
    } catch {
      // ignore quota errors
    }
  }, [project]);

  // Persist non-built-in asset metadata
  useEffect(() => {
    try {
      const userAssets = assets
        .filter((a) => !a.isBuiltIn && a.persistedInDb)
        .map(({ url: _u, ...rest }) => ({ ...rest, url: '' }));
      localStorage.setItem(STORAGE_ASSETS_KEY, JSON.stringify(userAssets));
    } catch {
      // ignore
    }
  }, [assets]);

  // Initialize Audio Mixer
  useEffect(() => {
    mixerRef.current = new TimelineAudioMixer();
    return () => {
      mixerRef.current?.dispose();
      previewAudioCtxRef.current?.close().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    mixerRef.current?.setMuted(muted);
  }, [muted]);

  const commitProject = useCallback((updater: (prev: ProjectState) => ProjectState) => {
    setProject((prev) => {
      const next = updater(prev);
      setPast((h) => [...h.slice(-29), prev]);
      setFuture([]);
      return next;
    });
  }, []);

  const pushHistorySnapshot = useCallback(() => {
    setPast((h) => [...h.slice(-29), projectRef.current]);
    setFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setPast((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [projectRef.current, ...f.slice(0, 29)]);
      setProject(previous);
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((h) => [...h.slice(-29), projectRef.current]);
      setProject(next);
      return f.slice(1);
    });
  }, []);

  // Live audio scheduling synced to PreviewStage's hardware-video master clock
  // (No 60fps setCurrentTime loop in App — eliminates full-app React re-render stutter!)
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      mixerRef.current?.stopAll();
      return;
    }

    const curr = projectRef.current;
    const hasClips =
      curr.videoClips.length > 0 ||
      curr.audioClips.length > 0 ||
      curr.textClips.length > 0 ||
      curr.effectClips.length > 0 ||
      (curr.logoClips?.length ?? 0) > 0;
    if (!hasClips) {
      setIsPlaying(false);
      return;
    }

    const dur = getProjectDuration(curr);
    const startAt = currentTime >= dur - 0.05 ? 0 : currentTime;
    playStartTimeRef.current = startAt;
    playStartPerfRef.current = performance.now();
    if (startAt !== currentTime) {
      setCurrentTime(0);
      setSeekVersion((v) => v + 1);
    }

    // Separate music/SFX tracks play via Web Audio; uploaded video audio plays natively on <video>!
    if (curr.audioClips.length > 0) {
      mixerRef.current?.scheduleFromTime(curr, assetsRef.current, startAt, undefined, {
        includeVideoAudio: false,
      });
    }

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      mixerRef.current?.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  const handleSeek = useCallback((time: number) => {
    const clamped = Math.max(0, Math.min(totalDuration, time));
    setCurrentTime(clamped);
    setSeekVersion((v) => v + 1);
    if (isPlaying && projectRef.current.audioClips.length > 0) {
      playStartTimeRef.current = clamped;
      playStartPerfRef.current = performance.now();
      mixerRef.current?.scheduleFromTime(projectRef.current, assetsRef.current, clamped, undefined, {
        includeVideoAudio: false,
      });
    }
  }, [isPlaying, totalDuration]);

  const handlePlaybackTime = useCallback((time: number) => {
    setCurrentTime(time);
  }, []);

  const handlePlaybackEnded = useCallback((endTime: number) => {
    setCurrentTime(endTime);
    setIsPlaying(false);
  }, []);

  // Split active or selected clip at playhead
  const handleSplit = useCallback(() => {
    commitProject((prev) => {
      if (selected) {
        if (selected.track === 'video') {
          return { ...prev, videoClips: splitVideoClipAtTime(prev.videoClips, selected.id, currentTime) };
        }
        if (selected.track === 'audio') {
          return { ...prev, audioClips: splitGenericClipAtTime(prev.audioClips, selected.id, currentTime, 'aclip') };
        }
        if (selected.track === 'text') {
          return { ...prev, textClips: splitGenericClipAtTime(prev.textClips, selected.id, currentTime, 'tclip') };
        }
        if (selected.track === 'effect') {
          return { ...prev, effectClips: splitGenericClipAtTime(prev.effectClips, selected.id, currentTime, 'eclip') };
        }
        if (selected.track === 'logo') {
          return { ...prev, logoClips: splitGenericClipAtTime(prev.logoClips ?? [], selected.id, currentTime, 'logo') };
        }
      }
      // If nothing selected, split whichever video clip sits under the playhead
      const under = prev.videoClips.find(
        (c) => currentTime > c.startTime + 0.2 && currentTime < c.startTime + c.duration - 0.2
      );
      if (!under) return prev;
      return { ...prev, videoClips: splitVideoClipAtTime(prev.videoClips, under.id, currentTime) };
    });
  }, [commitProject, currentTime, selected]);

  const handleMerge = useCallback(() => {
    if (!selected || selected.track !== 'video') return;
    commitProject((prev) => ({
      ...prev,
      videoClips: mergeVideoClips(prev.videoClips, selected.id),
    }));
  }, [commitProject, selected]);

  const handleDuplicate = useCallback(() => {
    if (!selected) return;
    commitProject((prev) => {
      if (selected.track === 'video') {
        const orig = prev.videoClips.find((c) => c.id === selected.id);
        if (!orig) return prev;
        const copy: VideoClip = {
          ...orig,
          id: makeId('vclip'),
          startTime: Number((orig.startTime + orig.duration).toFixed(3)),
        };
        return { ...prev, videoClips: [...prev.videoClips, copy] };
      }
      if (selected.track === 'audio') {
        const orig = prev.audioClips.find((c) => c.id === selected.id);
        if (!orig) return prev;
        const copy: AudioClip = {
          ...orig,
          id: makeId('aclip'),
          startTime: Number((orig.startTime + orig.duration).toFixed(3)),
        };
        return { ...prev, audioClips: [...prev.audioClips, copy] };
      }
      if (selected.track === 'text') {
        const orig = prev.textClips.find((c) => c.id === selected.id);
        if (!orig) return prev;
        const copy: TextClip = {
          ...orig,
          id: makeId('tclip'),
          startTime: Number((orig.startTime + orig.duration).toFixed(3)),
        };
        return { ...prev, textClips: [...prev.textClips, copy] };
      }
      if (selected.track === 'logo') {
        const orig = (prev.logoClips ?? []).find((c) => c.id === selected.id);
        if (!orig) return prev;
        const copy: LogoClip = {
          ...orig,
          id: makeId('logo'),
          startTime: Number((orig.startTime + orig.duration).toFixed(3)),
        };
        return { ...prev, logoClips: [...(prev.logoClips ?? []), copy] };
      }
      const orig = prev.effectClips.find((c) => c.id === selected.id);
      if (!orig) return prev;
      const copy: EffectClip = {
        ...orig,
        id: makeId('eclip'),
        startTime: Number((orig.startTime + orig.duration).toFixed(3)),
      };
      return { ...prev, effectClips: [...prev.effectClips, copy] };
    });
  }, [commitProject, selected]);

  const handleDelete = useCallback(() => {
    if (!selected) return;
    commitProject((prev) => {
      if (selected.track === 'video') return { ...prev, videoClips: prev.videoClips.filter((c) => c.id !== selected.id) };
      if (selected.track === 'audio') return { ...prev, audioClips: prev.audioClips.filter((c) => c.id !== selected.id) };
      if (selected.track === 'text') return { ...prev, textClips: prev.textClips.filter((c) => c.id !== selected.id) };
      if (selected.track === 'logo') return { ...prev, logoClips: (prev.logoClips ?? []).filter((c) => c.id !== selected.id) };
      return { ...prev, effectClips: prev.effectClips.filter((c) => c.id !== selected.id) };
    });
    setSelected(null);
  }, [commitProject, selected]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        handleSplit();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selected) {
          e.preventDefault();
          handleDelete();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDelete, handleRedo, handleSplit, handleUndo, selected]);

  // Add media asset to timeline
  const handleAddMediaToTimeline = useCallback(
    (asset: MediaAsset) => {
      commitProject((prev) => {
        if (asset.type === 'audio') {
          const clip: AudioClip = {
            id: makeId('aclip'),
            assetId: asset.id,
            name: asset.name,
            startTime: currentTime,
            duration: asset.duration,
            sourceStart: 0,
            volume: 0.9,
            muted: false,
            fadeIn: 0.15,
            fadeOut: 0.25,
          };
          setSelected({ track: 'audio', id: clip.id });
          return { ...prev, audioClips: [...prev.audioClips, clip] };
        }
        const isFirstVisual = prev.videoClips.length === 0;
        const lastEnd = prev.videoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
        const clip: VideoClip = {
          id: makeId('vclip'),
          assetId: asset.id,
          name: asset.name,
          mediaType: asset.type,
          startTime: Number(lastEnd.toFixed(3)),
          duration: asset.duration,
          sourceStart: 0,
          speed: 1,
          volume: 1,
          muted: false,
          opacity: 1,
          scale: 1,
          rotation: 0,
          fit: 'cover',
          filterPreset: 'none',
          adjustments: {
            brightness: 0,
            contrast: 0,
            saturation: 0,
            blur: 0,
            sepia: 0,
            vignette: 0,
          },
          transitionIn: prev.videoClips.length > 0 ? 'fade' : 'none',
          transitionDuration: 0.5,
          kenBurns: asset.type === 'image' ? 'zoomIn' : 'none',
        };
        setSelected({ track: 'video', id: clip.id });
        if (isFirstVisual) {
          setCurrentTime(0);
          setTimelineScrollKey((k) => k + 1);
        }
        return { ...prev, videoClips: [...prev.videoClips, clip] };
      });
    },
    [commitProject, currentTime]
  );

  // Upload real user files (video / image / audio) — non-blocking for instant preview
  const handleUploadFiles = useCallback(
    async (files: FileList) => {
      for (const file of Array.from(files)) {
        const mime = file.type;
        const isVideo = mime.startsWith('video/');
        const isImage = mime.startsWith('image/');
        const isAudio = mime.startsWith('audio/');
        if (!isVideo && !isImage && !isAudio) continue;

        const id = makeId('asset');
        const url = URL.createObjectURL(file);

        // Persist compact assets in IndexedDB after initial playback settles (prevents disk I/O freeze on real phone videos!)
        if (file.size <= 20 * 1024 * 1024) {
          window.setTimeout(() => {
            saveMediaBlob(id, file).catch(() => undefined);
          }, 2500);
        }

        let duration = 4;
        let width: number | undefined;
        let height: number | undefined;
        let thumbnailUrl: string | undefined = isImage ? url : undefined;

        if (isVideo) {
          const meta = await new Promise<{ dur: number; w: number; h: number; thumb?: string }>((resolve) => {
            let settled = false;
            const vid = document.createElement('video');
            vid.muted = true;
            vid.defaultMuted = true;
            vid.playsInline = true;
            vid.preload = 'metadata';
            vid.setAttribute('playsinline', '');

            const finish = (thumb?: string) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
              const w = vid.videoWidth || 1080;
              const h = vid.videoHeight || 1920;
              vid.removeAttribute('src');
              vid.load();
              resolve({ dur, w, h, thumb });
            };

            const captureThumb = (): string | undefined => {
              if (vid.videoWidth <= 0 || vid.videoHeight <= 0) return undefined;
              try {
                const c = document.createElement('canvas');
                c.width = 160;
                c.height = Math.max(1, Math.round((160 * vid.videoHeight) / vid.videoWidth));
                c.getContext('2d')?.drawImage(vid, 0, 0, c.width, c.height);
                return c.toDataURL('image/jpeg', 0.72);
              } catch {
                return undefined;
              }
            };

            const timer = window.setTimeout(() => {
              finish(captureThumb());
            }, 2200);

            vid.onloadeddata = () => {
              const firstThumb = captureThumb();
              if (firstThumb) {
                finish(firstThumb);
                return;
              }
              try {
                vid.currentTime = Math.min(0.1, (vid.duration || 1) * 0.05);
              } catch {
                finish(undefined);
              }
            };
            vid.onseeked = () => finish(captureThumb());
            vid.onerror = () => finish(undefined);
            vid.src = url;
            vid.load();
          });
          duration = Math.max(0.5, Number(meta.dur.toFixed(2)));
          width = meta.w;
          height = meta.h;
          thumbnailUrl = meta.thumb;
        } else if (isAudio) {
          duration = await new Promise<number>((resolve) => {
            let settled = false;
            const audio = document.createElement('audio');
            const timer = window.setTimeout(() => {
              if (!settled) {
                settled = true;
                resolve(5);
              }
            }, 2000);
            audio.onloadedmetadata = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              resolve(Math.max(0.5, Number((audio.duration || 5).toFixed(2))));
            };
            audio.onerror = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              resolve(5);
            };
            audio.src = url;
            audio.load();
          });
        }

        const newAsset: MediaAsset = {
          id,
          name: file.name.replace(/\.[^.]+$/, ''),
          type: isVideo ? 'video' : isImage ? 'image' : 'audio',
          url,
          duration,
          width,
          height,
          thumbnailUrl,
          persistedInDb: file.size <= 20 * 1024 * 1024,
        };

        // Add asset and clip IMMEDIATELY so the user sees frame 0 right away
        setAssets((prev) => [...prev, newAsset]);
        handleAddMediaToTimeline(newAsset);

        // Only eagerly decode waveform for audio files or compact videos (<12MB)
        // so large uploaded videos play instantly without blocking CPU/RAM decoding
        if (isAudio || (isVideo && file.size <= 12 * 1024 * 1024)) {
          window.setTimeout(() => {
            extractAssetWaveform(newAsset, 72)
              .then((wave) => {
                setAssets((prev) => prev.map((a) => (a.id === id ? { ...a, waveform: wave } : a)));
              })
              .catch(() => undefined);
          }, 350);
        }
      }
    },
    [handleAddMediaToTimeline]
  );

  // Built-in audio library handlers
  const handleAddBuiltInAudio = (item: (typeof BUILT_IN_AUDIO_LIBRARY)[number]) => {
    commitProject((prev) => {
      const clip: AudioClip = {
        id: makeId('aclip'),
        assetId: item.id,
        name: item.name,
        startTime: item.kind === 'whoosh' || item.kind === 'ding' ? currentTime : 0,
        duration: item.kind === 'whoosh' || item.kind === 'ding' ? item.duration : Math.min(item.duration, Math.max(4, totalDuration)),
        sourceStart: 0,
        volume: item.kind === 'whoosh' || item.kind === 'ding' ? 0.7 : 0.45,
        muted: false,
        fadeIn: item.kind === 'whoosh' || item.kind === 'ding' ? 0 : 0.5,
        fadeOut: item.kind === 'whoosh' || item.kind === 'ding' ? 0 : 1.0,
        isBuiltInSynth: true,
        synthKind: item.kind,
      };
      setSelected({ track: 'audio', id: clip.id });
      return { ...prev, audioClips: [...prev.audioClips, clip] };
    });
  };

  const handlePreviewBuiltInAudio = async (item: (typeof BUILT_IN_AUDIO_LIBRARY)[number]) => {
    if (!previewAudioCtxRef.current) {
      previewAudioCtxRef.current = new AudioContext();
    }
    const ctx = previewAudioCtxRef.current;
    if (ctx.state === 'suspended') await ctx.resume();
    const buf = await getOrCreateSynthBuffer(item.kind, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    src.connect(gain).connect(ctx.destination);
    src.start(0, 0, Math.min(2.6, buf.duration));
  };

  // In-browser Microphone Voiceover Recorder
  const handleStartVoiceRecording = async () => {
    setAiError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recordChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
        const blob = new Blob(recordChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const id = makeId('voice');
        const url = URL.createObjectURL(blob);
        await saveMediaBlob(id, blob);
        const dur = Math.max(0.8, recordingSeconds || 2);
        const asset: MediaAsset = {
          id,
          name: `تعليق صوتي ${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}`,
          type: 'audio',
          url,
          duration: dur,
          persistedInDb: true,
        };
        asset.waveform = await extractAssetWaveform(asset, 72);
        setAssets((prev) => [...prev, asset]);
        handleAddMediaToTimeline(asset);
        setRecordingSeconds(0);
        setAiStatusMessage('تم حفظ التسجيل الصوتي على الخط الزمني! اضغط "تفريغ صوت الفيديو إلى كابشن".');
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setAiError('تعذر الوصول إلى الميكروفون. تأكد من منح صلاحية التسجيل للمتصفح.');
    }
  };

  const handleStopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  // Helper: place overlays (text / templates / effects) at the start of the video (00:00)
  const getOverlayInsertStart = (_prev: ProjectState): number => 0;

  // Text & Captions actions — always start at the beginning of the video so they are immediately visible
  const handleAddCustomText = (text: string) => {
    commitProject((prev) => {
      const startAt = getOverlayInsertStart(prev);
      const vidDur = prev.videoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
      const dur = vidDur > 0 ? Math.min(3.5, Math.max(1.5, vidDur - startAt)) : 3.5;
      const clip: TextClip = {
        id: makeId('tclip'),
        isCaption: false,
        text,
        startTime: startAt,
        duration: Number(dur.toFixed(2)),
        x: 0.5,
        y: 0.28,
        fontSize: 56,
        fontFamily: 'Cairo',
        color: '#FFFFFF',
        highlightColor: '#00D1C7',
        backgroundColor: 'rgba(12,13,16,0.72)',
        strokeColor: '#000000',
        strokeWidth: 0,
        bold: true,
        animation: 'fadeSlide',
      };
      setSelected({ track: 'text', id: clip.id });
      setCurrentTime(startAt);
      if (startAt === 0) setTimelineScrollKey((k) => k + 1);
      return { ...prev, textClips: [...prev.textClips, clip] };
    });
  };

  const handleAddTextTemplate = (tpl: (typeof TEXT_TEMPLATES)[number]) => {
    commitProject((prev) => {
      const startAt = getOverlayInsertStart(prev);
      const vidDur = prev.videoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
      const dur = vidDur > 0 ? Math.min(3.5, Math.max(1.5, vidDur - startAt)) : 3.5;
      const clip: TextClip = {
        id: makeId('tclip'),
        isCaption: false,
        text: tpl.text,
        startTime: startAt,
        duration: Number(dur.toFixed(2)),
        x: 0.5,
        y: tpl.y,
        fontSize: tpl.fontSize,
        fontFamily: tpl.fontFamily,
        color: tpl.color,
        highlightColor: '#00D1C7',
        backgroundColor: tpl.backgroundColor,
        strokeColor: '#000000',
        strokeWidth: tpl.backgroundColor === 'transparent' ? 4 : 0,
        bold: true,
        animation: tpl.animation,
      };
      setSelected({ track: 'text', id: clip.id });
      setCurrentTime(startAt);
      if (startAt === 0) setTimelineScrollKey((k) => k + 1);
      return { ...prev, textClips: [...prev.textClips, clip] };
    });
  };

  const handleApplyCaptionStyleAll = (style: (typeof CAPTION_STYLES)[number]) => {
    setSelectedCaptionStyleId(style.id);
    const hasExistingCaptions = projectRef.current.textClips.some((c) => c.isCaption);
    if (hasExistingCaptions) {
      commitProject((prev) => ({
        ...prev,
        textClips: prev.textClips.map((clip) =>
          clip.isCaption
            ? {
                ...clip,
                animation: style.animation,
                fontFamily: style.fontFamily,
                color: style.color,
                highlightColor: style.highlightColor,
                backgroundColor: style.backgroundColor,
                strokeColor: style.strokeColor,
                strokeWidth: style.strokeWidth,
                fontSize: style.fontSize,
              }
            : clip
        ),
      }));
      setAiStatusMessage(`تم تطبيق نمط "${style.label}" على جميع الكابشن.`);
    } else {
      setAiStatusMessage(`تم اختيار نمط "${style.label}" للكابشن القادم.`);
    }
  };

  // Filters, Effects & Transitions
  const handleApplyFilter = (filterId: FilterPresetId) => {
    commitProject((prev) => {
      const targetId = selected?.track === 'video' ? selected.id : prev.videoClips[0]?.id;
      if (!targetId) return prev;
      return {
        ...prev,
        videoClips: prev.videoClips.map((c) => (c.id === targetId ? { ...c, filterPreset: filterId } : c)),
      };
    });
  };

  // Animated Logo Motion Tracks
  const handleUploadLogoFile = useCallback(
    (file: File) => {
      const id = makeId('logo_asset');
      const url = URL.createObjectURL(file);
      saveMediaBlob(id, file).catch(() => undefined);
      const asset: MediaAsset = {
        id,
        name: file.name.replace(/\.[^.]+$/, '') || 'شعار',
        type: 'image',
        url,
        duration: 5,
        thumbnailUrl: url,
        persistedInDb: true,
      };
      setAssets((prev) => [...prev, asset]);
      commitProject((prev) => {
        const vidDur = prev.videoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
        const dur = vidDur > 0 ? Math.min(8, Math.max(3, vidDur)) : 5;
        const clip: LogoClip = {
          id: makeId('logo'),
          name: asset.name,
          kind: 'image',
          assetId: asset.id,
          startTime: 0,
          duration: Number(dur.toFixed(2)),
          x: 0.80,
          y: 0.12,
          scale: 0.9,
          opacity: 0.96,
          motion: 'leftSweep',
          speed: 1,
          sheenEnabled: true,
          accentColor: '#5eead4',
          glassBackdrop: true,
        };
        setSelected({ track: 'logo', id: clip.id });
        setCurrentTime(0);
        setTimelineScrollKey((k) => k + 1);
        return { ...prev, logoClips: [...(prev.logoClips ?? []), clip] };
      });
    },
    [commitProject]
  );

  const handleAddLogoText = useCallback(
    (text: string, motion: LogoMotionPreset) => {
      commitProject((prev) => {
        const vidDur = prev.videoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
        const dur = vidDur > 0 ? Math.min(8, Math.max(3, vidDur)) : 5;
        const clip: LogoClip = {
          id: makeId('logo'),
          name: text,
          kind: 'text',
          text,
          startTime: 0,
          duration: Number(dur.toFixed(2)),
          x: 0.80,
          y: 0.12,
          scale: 0.95,
          opacity: 0.98,
          motion,
          speed: 1,
          sheenEnabled: true,
          accentColor: '#5eead4',
          glassBackdrop: true,
        };
        setSelected({ track: 'logo', id: clip.id });
        setCurrentTime(0);
        setTimelineScrollKey((k) => k + 1);
        return { ...prev, logoClips: [...(prev.logoClips ?? []), clip] };
      });
    },
    [commitProject]
  );

  const handleApplyLogoMotion = useCallback(
    (motion: LogoMotionPreset) => {
      commitProject((prev) => {
        const list = prev.logoClips ?? [];
        const targetId = selected?.track === 'logo' ? selected.id : list[0]?.id;
        if (!targetId) return prev;
        return {
          ...prev,
          logoClips: list.map((c) => (c.id === targetId ? { ...c, motion } : c)),
        };
      });
    },
    [commitProject, selected]
  );

  const handleApplyLogoCorner = useCallback(
    (x: number, y: number) => {
      commitProject((prev) => {
        const list = prev.logoClips ?? [];
        const targetId = selected?.track === 'logo' ? selected.id : list[0]?.id;
        if (!targetId) return prev;
        return {
          ...prev,
          logoClips: list.map((c) => (c.id === targetId ? { ...c, x, y } : c)),
        };
      });
    },
    [commitProject, selected]
  );

  const handleAddEffect = (effectType: EffectType, name: string) => {
    commitProject((prev) => {
      const startAt = getOverlayInsertStart(prev);
      const vidDur = prev.videoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
      const dur = vidDur > 0 ? Math.min(4, Math.max(1.5, vidDur - startAt)) : 3.5;
      const clip: EffectClip = {
        id: makeId('eclip'),
        effectType,
        name,
        startTime: startAt,
        duration: Number(dur.toFixed(2)),
        intensity: 0.65,
      };
      setSelected({ track: 'effect', id: clip.id });
      setCurrentTime(startAt);
      if (startAt === 0) setTimelineScrollKey((k) => k + 1);
      return { ...prev, effectClips: [...prev.effectClips, clip] };
    });
  };

  const handleApplyTransition = (transition: TransitionType, duration: number, applyAll: boolean) => {
    commitProject((prev) => {
      if (applyAll) {
        return {
          ...prev,
          videoClips: prev.videoClips.map((c, idx) =>
            idx === 0 ? c : { ...c, transitionIn: transition, transitionDuration: duration }
          ),
        };
      }
      const targetId = selected?.track === 'video' ? selected.id : prev.videoClips[1]?.id ?? prev.videoClips[0]?.id;
      if (!targetId) return prev;
      return {
        ...prev,
        videoClips: prev.videoClips.map((c) =>
          c.id === targetId ? { ...c, transitionIn: transition, transitionDuration: duration } : c
        ),
      };
    });
  };

  // AI Captions from REAL audio (uploaded video or voiceover recording)
  const findPrimarySpeechAsset = (): {
    asset: MediaAsset;
    startTime: number;
    sourceStart: number;
    duration: number;
  } | null => {
    if (selected?.track === 'audio') {
      const clip = project.audioClips.find((c) => c.id === selected.id);
      const asset = clip && assets.find((a) => a.id === clip.assetId && !a.isBuiltIn);
      if (clip && asset) {
        return {
          asset,
          startTime: clip.startTime,
          sourceStart: clip.sourceStart,
          duration: clip.duration,
        };
      }
    }
    if (selected?.track === 'video') {
      const clip = project.videoClips.find((c) => c.id === selected.id);
      const asset = clip && clip.mediaType === 'video' ? assets.find((a) => a.id === clip.assetId) : undefined;
      if (clip && asset) {
        return {
          asset,
          startTime: clip.startTime,
          sourceStart: clip.sourceStart,
          duration: clip.duration,
        };
      }
    }
    const userAudio = project.audioClips
      .map((c) => ({ clip: c, asset: assets.find((a) => a.id === c.assetId && !a.isBuiltIn) }))
      .find((x) => Boolean(x.asset));
    if (userAudio?.asset) {
      return {
        asset: userAudio.asset,
        startTime: userAudio.clip.startTime,
        sourceStart: userAudio.clip.sourceStart,
        duration: userAudio.clip.duration,
      };
    }

    const userVideo = project.videoClips
      .map((c) => ({ clip: c, asset: c.mediaType === 'video' ? assets.find((a) => a.id === c.assetId) : undefined }))
      .find((x) => Boolean(x.asset));
    if (userVideo?.asset) {
      return {
        asset: userVideo.asset,
        startTime: userVideo.clip.startTime,
        sourceStart: userVideo.clip.sourceStart,
        duration: userVideo.clip.duration,
      };
    }

    return null;
  };

  const applyGeneratedSegments = (
    segments: { text: string; start: number; end: number; words?: { word: string; start: number; end: number; isFiller?: boolean }[] }[],
    offsetStart: number
  ) => {
    const style = CAPTION_STYLES.find((s) => s.id === selectedCaptionStyleId) ?? CAPTION_STYLES[0];
    commitProject((prev) => {
      const newCaptions: TextClip[] = segments.map((seg) => ({
        id: makeId('cap'),
        isCaption: true,
        text: seg.text,
        startTime: Number((offsetStart + seg.start).toFixed(3)),
        duration: Number(Math.max(0.5, seg.end - seg.start).toFixed(3)),
        x: 0.5,
        y: 0.78,
        fontSize: style.fontSize,
        fontFamily: style.fontFamily,
        color: style.color,
        highlightColor: style.highlightColor,
        backgroundColor: style.backgroundColor,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        bold: true,
        animation: style.animation,
        words: seg.words,
      }));
      return {
        ...prev,
        textClips: [...prev.textClips.filter((c) => !c.isCaption), ...newCaptions],
      };
    });

    if (segments.length > 0) {
      const firstStart = Number((offsetStart + segments[0].start).toFixed(3));
      setCurrentTime(firstStart);
      if (firstStart <= 0.5) setTimelineScrollKey((k) => k + 1);
    }
  };

  const handleGenerateAiCaptionsFromAudio = async () => {
    setAiError(null);
    setAiStatusMessage(null);
    const target = findPrimarySpeechAsset();
    if (!target) {
      setAiError('ارفع فيديو يحتوي على صوت متحدث أو سجّل تعليقاً صوتياً بالمايك أولاً، أو استخدم توليد الكابشن من الوصف أدناه.');
      return;
    }

    setIsAiLoading(true);
    try {
      let encoded: { base64: string; mimeType: string; durationSec: number } | null = null;
      try {
        const audioBuf = await decodeAssetAudioBuffer(target.asset);
        if (audioBuf) {
          encoded = await encodeAudioBufferToWavBase64(audioBuf, 120, target.sourceStart, target.duration);
        }
      } catch {
        // Ignore decode errors and fall back to raw blob upload
      }

      if (!encoded) {
        encoded = await encodeAssetBlobToBase64(target.asset);
      }

      if (!encoded) {
        throw new Error('تعذر قراءة الصوت من الملف. تأكد أن الملف يحتوي على مسار صوتي وحجمه أقل من 14 ميجابايت، أو سجّل الصوت بالمايك.');
      }

      const res = await fetch('/api/ai/captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: encoded.base64,
          mimeType: encoded.mimeType,
          durationSec: encoded.durationSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الكابشن.');

      if (!Array.isArray(data.segments) || data.segments.length === 0) {
        throw new Error('لم يتم العثور على مقاطع كلام واضحة. تأكد من وضوح الصوت أو قرّب المايكروفون.');
      }

      applyGeneratedSegments(data.segments, target.startTime);
      setAiStatusMessage(`تم التعرف على الصوت وتوليد ${data.segments.length} مقطع كابشن بنجاح!`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الكابشن.');
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleGenerateAiCaptionsFromTopic = async (topic: string) => {
    setAiError(null);
    setAiStatusMessage(null);
    setIsAiLoading(true);
    try {
      const res = await fetch('/api/ai/captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicText: topic,
          durationSec: Math.max(4, totalDuration),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد سيناريو الكابشن.');
      applyGeneratedSegments(data.segments || [], 0);
      setAiStatusMessage(`تم إنشاء ${data.segments?.length ?? 0} مقطع كابشن عربي متزامن مع الخط الزمني!`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء الكابشن.');
    } finally {
      setIsAiLoading(false);
    }
  };

  // REAL Client-Side Silence Detection via RMS Energy Analysis
  const handleDetectSilence = async () => {
    setAiError(null);
    setAiStatusMessage(null);
    setIsAiLoading(true);
    try {
      const candidate =
        project.audioClips
          .map((c) => ({ startTime: c.startTime, duration: c.duration, asset: assets.find((a) => a.id === c.assetId) }))
          .find((x) => x.asset && !x.asset.isBuiltIn) ??
        project.videoClips
          .map((c) => ({ startTime: c.startTime, duration: c.duration, asset: c.mediaType === 'video' ? assets.find((a) => a.id === c.assetId) : undefined }))
          .find((x) => Boolean(x.asset)) ??
        (project.audioClips[0]
          ? {
              startTime: project.audioClips[0].startTime,
              duration: project.audioClips[0].duration,
              asset: assets.find((a) => a.id === project.audioClips[0].assetId),
            }
          : null);

      if (!candidate?.asset) {
        setAiError('لا يوجد مقطع صوتي أو فيديو على الخط الزمني لفحص لحظات الصمت.');
        return;
      }

      const buf = await decodeAssetAudioBuffer(candidate.asset);
      if (!buf) {
        setAiError('تعذر قراءة الموجة الصوتية للملف.');
        return;
      }

      const intervals = detectSilenceFromSamples(buf.getChannelData(0), {
        sampleRate: buf.sampleRate,
        thresholdDb: silenceThresholdDb,
        minDurationSec: silenceMinDuration,
        paddingSec: 0.08,
      });

      const mapped: RemovalInterval[] = intervals.map((i, idx) => ({
        id: makeId('sil'),
        start: Number((candidate.startTime + i.start).toFixed(2)),
        end: Number((candidate.startTime + i.end).toFixed(2)),
        kind: 'silence',
        label: `فترة صمت ${idx + 1}`,
        enabled: true,
      }));

      setRemovalIntervals((prev) => [...prev.filter((p) => p.kind !== 'silence'), ...mapped]);
      if (mapped.length === 0) {
        setAiStatusMessage('الصوت نظيف! لم يتم اكتشاف فترات صمت أطول من المدة المحددة.');
      } else {
        setAiStatusMessage(`تم اكتشاف ${mapped.length} فترة صمت جاهزة للحذف التلقائي.`);
      }
    } finally {
      setIsAiLoading(false);
    }
  };

  // REAL AI Filler-Word Detection via Gemini Helium
  const handleDetectFillersAi = async () => {
    setAiError(null);
    setAiStatusMessage(null);
    if (project.textClips.filter((c) => c.isCaption).length === 0) {
      setAiError('ولّد الكابشن أولاً من تبويب "الكابشن" ليحلل الذكاء الاصطناعي الكلمات الزائدة والحشو.');
      return;
    }

    setIsAiLoading(true);
    try {
      const res = await fetch('/api/ai/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captions: project.textClips.filter((c) => c.isCaption),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحليل الكلمات الزائدة.');

      const found: RemovalInterval[] = (data.removals || []).map(
        (r: { start: number; end: number; word: string; reason: string }) => ({
          id: makeId('fil'),
          start: Number(r.start.toFixed(2)),
          end: Number(r.end.toFixed(2)),
          kind: 'filler',
          label: `${r.word} (${r.reason})`,
          enabled: true,
        })
      );

      setRemovalIntervals((prev) => [...prev.filter((p) => p.kind !== 'filler'), ...found]);
      if (found.length === 0) {
        setAiStatusMessage(data.summary || 'النص ممتاز! لم يتم العثور على كلمات زائدة أو حشو.');
      } else {
        setAiStatusMessage(`اكتشف الذكاء الاصطناعي ${found.length} كلمة زائدة جاهزة للحذف.`);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحليل الكلمات الزائدة.');
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleApplyRippleRemovals = () => {
    if (removalIntervals.filter((r) => r.enabled).length === 0) return;
    commitProject((prev) => applyRippleRemovalsToProject(prev, removalIntervals).project);
    setRemovalIntervals([]);
    setCurrentTime(0);
    setAiStatusMessage('تم حذف الصمت والكلمات الزائدة ودمج المشاهد بسلاسة!');
  };

  // Drag-and-drop import on whole workspace
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleUploadFiles(e.dataTransfer.files);
    }
  };

  const handleClipMove = (track: 'video' | 'audio' | 'text' | 'effect' | 'logo', id: string, newStart: number) => {
    setProject((prev) => {
      if (track === 'video') return { ...prev, videoClips: prev.videoClips.map((c) => (c.id === id ? { ...c, startTime: newStart } : c)) };
      if (track === 'audio') return { ...prev, audioClips: prev.audioClips.map((c) => (c.id === id ? { ...c, startTime: newStart } : c)) };
      if (track === 'text') return { ...prev, textClips: prev.textClips.map((c) => (c.id === id ? { ...c, startTime: newStart } : c)) };
      if (track === 'logo') return { ...prev, logoClips: (prev.logoClips ?? []).map((c) => (c.id === id ? { ...c, startTime: newStart } : c)) };
      return { ...prev, effectClips: prev.effectClips.map((c) => (c.id === id ? { ...c, startTime: newStart } : c)) };
    });
  };

  const handleClipTrim = (
    track: 'video' | 'audio' | 'text' | 'effect' | 'logo',
    id: string,
    edge: 'left' | 'right',
    newStart: number,
    newDuration: number
  ) => {
    setProject((prev) => {
      const updateSource = <T extends { id: string; startTime: number; duration: number; sourceStart?: number; speed?: number }>(list: T[]) =>
        list.map((c) => {
          if (c.id !== id) return c;
          const deltaLeft = edge === 'left' ? newStart - c.startTime : 0;
          const nextSource =
            typeof c.sourceStart === 'number'
              ? Math.max(0, Number((c.sourceStart + deltaLeft * (c.speed ?? 1)).toFixed(3)))
              : undefined;
          return {
            ...c,
            startTime: newStart,
            duration: newDuration,
            ...(typeof nextSource === 'number' ? { sourceStart: nextSource } : {}),
          };
        });

      if (track === 'video') return { ...prev, videoClips: updateSource(prev.videoClips) };
      if (track === 'audio') return { ...prev, audioClips: updateSource(prev.audioClips) };
      if (track === 'text') return { ...prev, textClips: updateSource(prev.textClips) };
      if (track === 'logo') return { ...prev, logoClips: updateSource(prev.logoClips ?? []) };
      return { ...prev, effectClips: updateSource(prev.effectClips) };
    });
  };

  const sharedToolPanelProps = {
    activeTab,
    project,
    assets,
    selected,
    currentTime,
    removalIntervals,
    isAiLoading,
    aiError,
    aiStatusMessage,
    isRecording,
    recordingSeconds,
    selectedCaptionStyleId,
    silenceThresholdDb,
    silenceMinDuration,
    onSilenceThresholdChange: setSilenceThresholdDb,
    onSilenceMinDurationChange: setSilenceMinDuration,
    onUploadFiles: handleUploadFiles,
    onUploadLogoFile: handleUploadLogoFile,
    onAddLogoText: handleAddLogoText,
    onApplyLogoMotion: handleApplyLogoMotion,
    onApplyLogoCorner: handleApplyLogoCorner,
    onAddMediaToTimeline: handleAddMediaToTimeline,
    onAddTextTemplate: handleAddTextTemplate,
    onAddCustomText: handleAddCustomText,
    onApplyCaptionStyleAll: handleApplyCaptionStyleAll,
    onApplyFilter: handleApplyFilter,
    onAddEffect: handleAddEffect,
    onApplyTransition: handleApplyTransition,
    onAddBuiltInAudio: handleAddBuiltInAudio,
    onPreviewBuiltInAudio: handlePreviewBuiltInAudio,
    onStartVoiceRecording: handleStartVoiceRecording,
    onStopVoiceRecording: handleStopVoiceRecording,
    onGenerateAiCaptionsFromAudio: handleGenerateAiCaptionsFromAudio,
    onGenerateAiCaptionsFromTopic: handleGenerateAiCaptionsFromTopic,
    onDetectSilence: handleDetectSilence,
    onDetectFillersAi: handleDetectFillersAi,
    onToggleRemovalInterval: (id: string) =>
      setRemovalIntervals((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))),
    onApplyRippleRemovals: handleApplyRippleRemovals,
    onClearRemovals: () => setRemovalIntervals([]),
    onSeek: handleSeek,
  };

  const handleApplyAiDirectorPlan = useCallback(
    (plan: AiDirectorPlan) => {
      const cornerIdMap: Record<string, string> = {
        topRight: 'tr',
        topLeft: 'tl',
        center: 'center',
        bottomRight: 'br',
        bottomLeft: 'bl',
      };

      commitProject((prev) => {
        const nextAspect = plan.aspectRatio || prev.aspectRatio;
        const speed = Number.isFinite(plan.speed) && plan.speed > 0 ? plan.speed : 1;

        // Re-time sequential video clips when speed changes, while keeping sourceStart intact
        const nextVideoClips: VideoClip[] = prev.videoClips.map((clip, idx) => ({
          ...clip,
          filterPreset: plan.filterPreset,
          speed,
          transitionIn: idx === 0 && prev.videoClips.length > 1 ? clip.transitionIn : plan.transitionIn,
          transitionDuration: clip.transitionDuration || 0.5,
          adjustments: {
            ...clip.adjustments,
            brightness: plan.adjustments.brightness,
            contrast: plan.adjustments.contrast,
            saturation: plan.adjustments.saturation,
            vignette: plan.adjustments.vignette,
          },
        }));

        const vidDur = nextVideoClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
        const spanDur = Number(Math.max(5, vidDur).toFixed(2));

        // Replace effectClips cleanly with the AI-chosen harmonious effects
        const nextEffectClips: EffectClip[] = plan.effects.map((eff) => ({
          id: makeId('eclip'),
          effectType: eff.effectType,
          name: EFFECT_OPTIONS.find((e) => e.id === eff.effectType)?.label ?? eff.effectType,
          startTime: 0,
          duration: spanDur,
          intensity: eff.intensity,
        }));

        // Optional AI text overlay placed at 00:00
        let nextTextClips = [...prev.textClips];
        if (plan.textOverlay?.enabled && plan.textOverlay.text.trim()) {
          const tStyle = plan.textOverlay;
          const isGlassDark = tStyle.animation === 'iphoneGlass';
          const isGlassLight = tStyle.animation === 'iphoneGlassLight';
          const bg = isGlassDark
            ? 'rgba(18, 20, 26, 0.44)'
            : isGlassLight
            ? 'rgba(255, 255, 255, 0.22)'
            : tStyle.animation === 'newsBar'
            ? 'rgba(12, 13, 16, 0.86)'
            : tStyle.animation === 'karaoke'
            ? 'rgba(12, 13, 16, 0.72)'
            : 'transparent';
          const newText: TextClip = {
            id: makeId('tclip'),
            isCaption: false,
            text: tStyle.text.trim(),
            startTime: 0,
            duration: Number(Math.min(4.5, Math.max(2.5, vidDur > 0 ? vidDur : 4)).toFixed(2)),
            x: 0.5,
            y: tStyle.y,
            fontSize: tStyle.fontSize,
            fontFamily: tStyle.fontFamily,
            color: tStyle.color,
            highlightColor: '#00D1C7',
            backgroundColor: bg,
            strokeColor: isGlassDark || isGlassLight ? 'rgba(255,255,255,0.45)' : '#000000',
            strokeWidth: bg === 'transparent' ? 4 : 0,
            bold: true,
            animation: tStyle.animation,
          };
          nextTextClips = [...nextTextClips.filter((c) => c.isCaption), newText];
        }

        // Optional animated logo update (only create a new logo when user provided a real non-generic name!)
        let nextLogoClips = [...(prev.logoClips ?? [])];
        if (plan.logoMotion?.enabled) {
          const lPlan = plan.logoMotion;
          const mappedCornerId = cornerIdMap[lPlan.corner] ?? 'tr';
          const corner = LOGO_CORNERS.find((c) => c.id === mappedCornerId) ?? LOGO_CORNERS[0];
          const cleanedText = (lPlan.text || '').trim();
          const isGenericPlaceholder =
            !cleanedText || /^(logo|brand|شعار|الشعار|علامة|لوجو)$/i.test(cleanedText);
          if (nextLogoClips.length > 0) {
            nextLogoClips = nextLogoClips.map((logo) => ({
              ...logo,
              motion: lPlan.motion,
              scale: lPlan.scale,
              x: corner.x,
              y: corner.y,
              sheenEnabled: lPlan.sheenEnabled,
              glassBackdrop: lPlan.glassBackdrop,
            }));
          } else if (!isGenericPlaceholder) {
            const newLogo: LogoClip = {
              id: makeId('logo'),
              name: cleanedText,
              kind: 'text',
              text: cleanedText,
              startTime: 0,
              duration: spanDur,
              x: corner.x,
              y: corner.y,
              scale: lPlan.scale,
              opacity: 0.96,
              motion: lPlan.motion,
              speed: 1,
              sheenEnabled: lPlan.sheenEnabled,
              accentColor: '#5eead4',
              glassBackdrop: lPlan.glassBackdrop,
            };
            nextLogoClips = [newLogo];
          }
        }

        // Optional matching built-in music track (replaces prior AI built-in background music only)
        let nextAudioClips = [...prev.audioClips];
        if (plan.music?.enabled) {
          const musicItem = BUILT_IN_AUDIO_LIBRARY.find((m) => m.kind === plan.music?.kind);
          if (musicItem) {
            nextAudioClips = nextAudioClips.filter((a) => !(a.isBuiltInSynth && a.name.startsWith('ذكاء: ')));
            const newMusic: AudioClip = {
              id: makeId('aclip'),
              assetId: musicItem.id,
              name: `ذكاء: ${musicItem.name}`,
              startTime: 0,
              duration: Number(Math.min(musicItem.duration, spanDur).toFixed(2)),
              sourceStart: 0,
              volume: plan.music.volume,
              muted: false,
              fadeIn: 0.4,
              fadeOut: 0.9,
              isBuiltInSynth: true,
              synthKind: musicItem.kind,
            };
            nextAudioClips.push(newMusic);
          }
        }

        return {
          ...prev,
          aspectRatio: nextAspect,
          videoClips: nextVideoClips,
          effectClips: nextEffectClips,
          textClips: nextTextClips,
          logoClips: nextLogoClips,
          audioClips: nextAudioClips,
        };
      });

      setCurrentTime(0);
      setSeekVersion((v) => v + 1);
      setTimelineScrollKey((k) => k + 1);
      setAiStatusMessage(plan.summary);
    },
    [commitProject]
  );

  const savedClipCount =
    project.videoClips.length +
    project.audioClips.length +
    project.textClips.length +
    project.effectClips.length +
    (project.logoClips?.length ?? 0);

  const handleResetToEmptyProject = () => {
    const fresh = createEmptyProject();
    setPast([]);
    setFuture([]);
    setProject(fresh);
    setAssets(DEMO_MEDIA_ASSETS);
    setSelected(null);
    setRemovalIntervals([]);
    setCurrentTime(0);
    setIsPlaying(false);
    setAiError(null);
    setAiStatusMessage(null);
    try {
      localStorage.removeItem(STORAGE_ASSETS_KEY);
    } catch {
      // ignore
    }
  };

  if (screen === 'welcome') {
    return (
      <WelcomeScreen
        hasSavedProject={savedClipCount > 0}
        savedProjectName={project.name}
        savedClipCount={savedClipCount}
        onStartNew={() => {
          handleResetToEmptyProject();
          setActiveTab('media');
          setScreen('editor');
        }}
        onContinueSaved={() => {
          setScreen('editor');
        }}
        onImportFiles={(files) => {
          handleResetToEmptyProject();
          setActiveTab('media');
          setScreen('editor');
          handleUploadFiles(files);
        }}
      />
    );
  }

  return (
    <div
      className="h-dvh w-screen overflow-hidden flex flex-col ios-ambient-bg text-white"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      <TopBar
        projectName={project.name}
        onRename={(name) => commitProject((prev) => ({ ...prev, name }))}
        onGoHome={() => {
          setIsPlaying(false);
          setScreen('welcome');
        }}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onNewProject={handleResetToEmptyProject}
        onOpenAiDirector={() => {
          setIsPlaying(false);
          setAiDirectorOpen(true);
        }}
        onOpenExport={() => {
          setIsPlaying(false);
          setExportOpen(true);
        }}
      />

      {/* Main Middle Floating Liquid Glass Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden relative px-2 sm:px-3 py-2 gap-2">
        {/* Desktop Floating Glass Tool Rail with iOS Squircle Icons */}
        <nav
          aria-label="أدوات المونتاج"
          className="hidden md:flex w-[68px] shrink-0 rounded-[22px] ios-glass-chrome border flex-col items-center py-2.5 gap-1.5 overflow-y-auto"
        >
          {TOOL_RAIL.map((tool) => {
            const Icon = tool.icon;
            const active = activeTab === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTab(tool.id)}
                className="w-[56px] py-1 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all shrink-0 group"
              >
                <span
                  className={`w-9 h-9 flex items-center justify-center transition-all ${
                    active
                      ? 'ios-icon-tile-active text-white'
                      : 'ios-icon-tile text-white/70 group-hover:text-white group-hover:bg-white/20'
                  }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                </span>
                <span
                  className={`text-[9px] font-medium whitespace-nowrap ${
                    active ? 'text-teal-200' : 'text-white/65 group-hover:text-white'
                  }`}
                >
                  {tool.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Desktop Frosted Glass Contextual Tool Panel */}
        <aside className="hidden md:flex w-[294px] lg:w-[308px] shrink-0 rounded-[22px] ios-glass-chrome border flex-col min-h-0 overflow-hidden">
          <ToolPanel {...sharedToolPanelProps} />
        </aside>

        {/* Center Preview Canvas */}
        <PreviewStage
          project={project}
          assets={assets}
          currentTime={currentTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          muted={muted}
          seekVersion={seekVersion}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSeek={handleSeek}
          onPlaybackTime={handlePlaybackTime}
          onPlaybackEnded={handlePlaybackEnded}
          onToggleMute={() => setMuted((m) => !m)}
          onAspectRatioChange={(ratio: AspectRatio) =>
            commitProject((prev) => ({ ...prev, aspectRatio: ratio }))
          }
          onUploadFiles={handleUploadFiles}
        />

        {/* Desktop Left Frosted Glass Inspector Panel */}
        <InspectorPanel
          project={project}
          selected={selected}
          onUpdateVideo={(id, patch) =>
            commitProject((prev) => ({
              ...prev,
              videoClips: prev.videoClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
            }))
          }
          onUpdateAudio={(id, patch) =>
            commitProject((prev) => ({
              ...prev,
              audioClips: prev.audioClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
            }))
          }
          onUpdateText={(id, patch) =>
            commitProject((prev) => ({
              ...prev,
              textClips: prev.textClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
            }))
          }
          onUpdateEffect={(id, patch) =>
            commitProject((prev) => ({
              ...prev,
              effectClips: prev.effectClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
            }))
          }
          onUpdateLogo={(id, patch) =>
            commitProject((prev) => ({
              ...prev,
              logoClips: (prev.logoClips ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
            }))
          }
          onSplitSelected={handleSplit}
          onDuplicateSelected={handleDuplicate}
          onDeleteSelected={handleDelete}
        />

        {/* Drag & Drop File Overlay */}
        {isDragOver && (
          <div className="fixed inset-0 z-50 bg-teal-300/12 backdrop-blur-md border-2 border-dashed border-teal-200 flex items-center justify-center pointer-events-none">
            <div className="ios-glass-chrome border border-teal-200/60 px-8 py-5 rounded-[24px] text-center">
              <p className="text-base font-bold text-white">أفلت الفيديو أو الصورة أو الصوت هنا</p>
              <p className="text-xs text-white/70 mt-1">سيتم إضافته فوراً إلى الخط الزمني</p>
            </div>
          </div>
        )}
      </main>

      {/* Mobile/Tablet Inline Quick Resize & Properties Strip (never overlaps canvas or timeline!) */}
      {selected && (() => {
        const selLogo =
          selected.track === 'logo'
            ? (project.logoClips ?? []).find((c) => c.id === selected.id)
            : undefined;
        const selText =
          selected.track === 'text'
            ? project.textClips.find((c) => c.id === selected.id)
            : undefined;
        return (
          <div className="lg:hidden shrink-0 mx-2 mb-1.5 flex items-center justify-center">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full ios-glass-chrome border border-white/20 shadow-lg">
              {selLogo && (
                <>
                  <button
                    type="button"
                    aria-label="تصغير الشعار"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        logoClips: (prev.logoClips ?? []).map((c) =>
                          c.id === selLogo.id
                            ? { ...c, scale: Number(Math.max(0.25, c.scale - 0.1).toFixed(2)) }
                            : c
                        ),
                      }))
                    }
                    className="w-6 h-6 rounded-full ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    -
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-teal-200 px-0.5 min-w-[36px] text-center">
                    {Math.round(selLogo.scale * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="تكبير الشعار"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        logoClips: (prev.logoClips ?? []).map((c) =>
                          c.id === selLogo.id
                            ? { ...c, scale: Number(Math.min(2.4, c.scale + 0.1).toFixed(2)) }
                            : c
                        ),
                      }))
                    }
                    className="w-6 h-6 rounded-full ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    +
                  </button>
                  <div className="w-px h-3.5 bg-white/20 mx-0.5" />
                </>
              )}
              {selText && (
                <>
                  <button
                    type="button"
                    aria-label="تصغير الكتابة"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        textClips: prev.textClips.map((c) =>
                          c.id === selText.id ? { ...c, fontSize: Math.max(12, c.fontSize - 4) } : c
                        ),
                      }))
                    }
                    className="w-6 h-6 rounded-full ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    -
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-teal-200 px-0.5 min-w-[38px] text-center">
                    {selText.fontSize}px
                  </span>
                  <button
                    type="button"
                    aria-label="تكبير الكتابة"
                    onClick={() =>
                      commitProject((prev) => ({
                        ...prev,
                        textClips: prev.textClips.map((c) =>
                          c.id === selText.id ? { ...c, fontSize: Math.min(110, c.fontSize + 4) } : c
                        ),
                      }))
                    }
                    className="w-6 h-6 rounded-full ios-glass-btn text-white font-bold text-xs flex items-center justify-center"
                  >
                    +
                  </button>
                  <div className="w-px h-3.5 bg-white/20 mx-0.5" />
                </>
              )}
              <button
                type="button"
                onClick={() => setMobileInspectorOpen(true)}
                className="h-6 px-2.5 rounded-full ios-accent-btn text-[10.5px] font-bold flex items-center gap-1 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>خصائص</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Bottom Floating Liquid Glass Timeline */}
      <Timeline
        project={project}
        assets={assets}
        currentTime={currentTime}
        totalDuration={totalDuration}
        selected={selected}
        removalIntervals={removalIntervals}
        zoom={zoom}
        snapEnabled={snapEnabled}
        onZoomChange={setZoom}
        onToggleSnap={() => setSnapEnabled((s) => !s)}
        onSeek={handleSeek}
        onSelect={setSelected}
        onSplit={handleSplit}
        onMerge={handleMerge}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onOpenAiCleanup={() => {
          setActiveTab('ai');
          setMobileSheetOpen(true);
        }}
        onClipMove={handleClipMove}
        onClipTrim={handleClipTrim}
        onCommitHistory={pushHistorySnapshot}
        scrollResetTrigger={timelineScrollKey}
      />

      {/* Mobile Floating Glass Bottom Dock */}
      <nav
        aria-label="أدوات المونتاج للجوال"
        className="md:hidden h-[60px] shrink-0 mx-2 mb-1.5 rounded-[20px] ios-glass-chrome border flex items-center overflow-x-auto px-1 gap-0.5 safe-pb"
      >
        {TOOL_RAIL.map((tool) => {
          const Icon = tool.icon;
          const active = activeTab === tool.id && mobileSheetOpen;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                setActiveTab(tool.id);
                setMobileSheetOpen(true);
              }}
              className="flex-1 min-w-[44px] h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all shrink-0"
            >
              <span
                className={`w-7 h-7 flex items-center justify-center ${
                  active ? 'ios-icon-tile-active text-white' : 'text-white/75'
                }`}
              >
                <Icon className="w-[15px] h-[15px]" />
              </span>
              <span
                className={`text-[8.5px] font-medium whitespace-nowrap ${
                  active ? 'text-teal-200' : 'text-white/65'
                }`}
              >
                {tool.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Frosted Slide-Up Bottom Sheet */}
      {mobileSheetOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex flex-col justify-end bg-black/45 backdrop-blur-sm">
          <button
            type="button"
            aria-label="إغلاق اللوحة"
            className="flex-1 w-full"
            onClick={() => setMobileSheetOpen(false)}
          />
          <div className="ios-glass-chrome border-t border-white/20 rounded-t-[30px] h-[60dvh] flex flex-col overflow-hidden animate-sheet-up">
            <div className="pt-2.5 pb-1 flex items-center justify-between px-4 border-b border-white/10 shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/30 mx-auto" />
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="إغلاق الأداة"
                className="w-8 h-8 ios-icon-tile text-white/85 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <ToolPanel {...sharedToolPanelProps} />
            </div>
          </div>
        </div>
      )}

      {/* Mobile/Tablet Frosted Slide-Up Inspector Sheet */}
      {mobileInspectorOpen && selected && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/45 backdrop-blur-sm">
          <button
            type="button"
            aria-label="إغلاق الخصائص"
            className="flex-1 w-full"
            onClick={() => setMobileInspectorOpen(false)}
          />
          <div className="ios-glass-chrome border-t border-white/20 rounded-t-[30px] h-[58dvh] flex flex-col overflow-hidden animate-sheet-up">
            <div className="pt-2.5 pb-1 flex items-center justify-between px-4 border-b border-white/10 shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/30 mx-auto" />
              <button
                type="button"
                onClick={() => setMobileInspectorOpen(false)}
                aria-label="إغلاق لوحة الخصائص"
                className="w-8 h-8 ios-icon-tile text-white/85 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <InspectorPanel
                embedded
                project={project}
                selected={selected}
                onUpdateVideo={(id, patch) =>
                  commitProject((prev) => ({
                    ...prev,
                    videoClips: prev.videoClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
                  }))
                }
                onUpdateAudio={(id, patch) =>
                  commitProject((prev) => ({
                    ...prev,
                    audioClips: prev.audioClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
                  }))
                }
                onUpdateText={(id, patch) =>
                  commitProject((prev) => ({
                    ...prev,
                    textClips: prev.textClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
                  }))
                }
                onUpdateEffect={(id, patch) =>
                  commitProject((prev) => ({
                    ...prev,
                    effectClips: prev.effectClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
                  }))
                }
                onUpdateLogo={(id, patch) =>
                  commitProject((prev) => ({
                    ...prev,
                    logoClips: (prev.logoClips ?? []).map((c) =>
                      c.id === id ? { ...c, ...patch } : c
                    ),
                  }))
                }
                onSplitSelected={handleSplit}
                onDuplicateSelected={handleDuplicate}
                onDeleteSelected={() => {
                  handleDelete();
                  setMobileInspectorOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* AI Smart Edit Director Modal ("ذكاء تعديلات") */}
      <AiDirectorModal
        open={aiDirectorOpen}
        project={project}
        totalDuration={totalDuration}
        onClose={() => setAiDirectorOpen(false)}
        onApplyPlan={handleApplyAiDirectorPlan}
        onWatchResult={() => {
          setAiDirectorOpen(false);
          setCurrentTime(0);
          setSeekVersion((v) => v + 1);
          if (
            projectRef.current.videoClips.length > 0 ||
            projectRef.current.audioClips.length > 0 ||
            projectRef.current.textClips.length > 0 ||
            projectRef.current.effectClips.length > 0 ||
            (projectRef.current.logoClips?.length ?? 0) > 0
          ) {
            setIsPlaying(true);
          }
        }}
      />

      {/* High-Quality Watermark-Free Export Modal */}
      <ExportModal
        open={exportOpen}
        project={project}
        assets={assets}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}
