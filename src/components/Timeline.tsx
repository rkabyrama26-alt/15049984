import React, { useEffect, useRef, useState } from 'react';
import {
  Scissors,
  Trash2,
  Copy,
  Magnet,
  Merge,
  ZoomIn,
  ZoomOut,
  Wand2,
  Film,
  Type,
  Captions,
  Music,
  Sparkles,
  Move,
} from 'lucide-react';
import type {
  MediaAsset,
  ProjectState,
  RemovalInterval,
  SelectedItem,
} from '../types/editor';
import { formatTimecode, snapTimeToEdges } from '../utils/timeline';

interface TimelineProps {
  project: ProjectState;
  assets: MediaAsset[];
  currentTime: number;
  totalDuration: number;
  selected: SelectedItem;
  removalIntervals: RemovalInterval[];
  zoom: number;
  snapEnabled: boolean;
  onZoomChange: (zoom: number) => void;
  onToggleSnap: () => void;
  onSeek: (time: number) => void;
  onSelect: (item: SelectedItem) => void;
  onSplit: () => void;
  onMerge: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onOpenAiCleanup: () => void;
  onClipMove: (
    track: 'video' | 'audio' | 'text' | 'effect' | 'logo',
    id: string,
    newStart: number
  ) => void;
  onClipTrim: (
    track: 'video' | 'audio' | 'text' | 'effect' | 'logo',
    id: string,
    edge: 'left' | 'right',
    newStart: number,
    newDuration: number
  ) => void;
  onCommitHistory: () => void;
  scrollResetTrigger?: number;
}

type DragState = {
  mode: 'move' | 'trim-left' | 'trim-right';
  track: 'video' | 'audio' | 'text' | 'effect' | 'logo';
  id: string;
  originClientX: number;
  origStart: number;
  origDuration: number;
};

export const Timeline: React.FC<TimelineProps> = ({
  project,
  assets,
  currentTime,
  totalDuration,
  selected,
  removalIntervals,
  zoom,
  snapEnabled,
  onZoomChange,
  onToggleSnap,
  onSeek,
  onSelect,
  onSplit,
  onMerge,
  onDuplicate,
  onDelete,
  onOpenAiCleanup,
  onClipMove,
  onClipTrim,
  onCommitHistory,
  scrollResetTrigger = 0,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [isScrubbing, setIsScrubbing] = useState(false);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    if (scrollResetTrigger > 0 && scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
    }
  }, [scrollResetTrigger]);

  // Smooth 60fps playhead needle updates directly on the compositor thread
  useEffect(() => {
    const onLiveTime = (e: Event) => {
      const el = playheadRef.current;
      if (!el) return;
      const t = Number((e as CustomEvent<number>).detail);
      if (Number.isFinite(t)) {
        el.style.transform = `translate3d(${(t * zoomRef.current).toFixed(2)}px, 0, 0)`;
      }
    };
    window.addEventListener('editor-live-time', onLiveTime);
    return () => window.removeEventListener('editor-live-time', onLiveTime);
  }, []);

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const logoClips = project.logoClips ?? [];
  const displayDuration = Math.max(totalDuration + 4, 18);
  const contentWidth = Math.max(600, displayDuration * zoom);

  const snapPoints: number[] = [0, currentTime];
  project.videoClips.forEach((c) => snapPoints.push(c.startTime, c.startTime + c.duration));
  project.textClips.forEach((c) => snapPoints.push(c.startTime, c.startTime + c.duration));
  project.audioClips.forEach((c) => snapPoints.push(c.startTime, c.startTime + c.duration));
  logoClips.forEach((c) => snapPoints.push(c.startTime, c.startTime + c.duration));

  const getTimeFromClientX = (clientX: number): number => {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, Math.min(displayDuration, Number((x / zoom).toFixed(3))));
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    onSeek(getTimeFromClientX(e.clientX));
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    onSeek(getTimeFromClientX(e.clientX));
  };

  const handleRulerPointerUp = () => {
    setIsScrubbing(false);
  };

  const startClipDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'trim-left' | 'trim-right',
    track: 'video' | 'audio' | 'text' | 'effect' | 'logo',
    id: string,
    startTime: number,
    duration: number
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelect({ track, id });
    dragRef.current = {
      mode,
      track,
      id,
      originClientX: e.clientX,
      origStart: startTime,
      origDuration: duration,
    };
  };

  const handleClipPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaSec = (e.clientX - drag.originClientX) / zoom;

    if (drag.mode === 'move') {
      let target = Math.max(0, drag.origStart + deltaSec);
      if (snapEnabled) target = snapTimeToEdges(target, snapPoints, 0.14);
      onClipMove(drag.track, drag.id, Number(target.toFixed(3)));
    } else if (drag.mode === 'trim-left') {
      const maxStart = drag.origStart + drag.origDuration - 0.25;
      let newStart = Math.max(0, Math.min(maxStart, drag.origStart + deltaSec));
      if (snapEnabled) newStart = snapTimeToEdges(newStart, snapPoints, 0.12);
      const newDur = Math.max(0.25, drag.origDuration - (newStart - drag.origStart));
      onClipTrim(drag.track, drag.id, 'left', Number(newStart.toFixed(3)), Number(newDur.toFixed(3)));
    } else if (drag.mode === 'trim-right') {
      let newEnd = Math.max(drag.origStart + 0.25, drag.origStart + drag.origDuration + deltaSec);
      if (snapEnabled) newEnd = snapTimeToEdges(newEnd, snapPoints, 0.12);
      const newDur = Math.max(0.25, newEnd - drag.origStart);
      onClipTrim(drag.track, drag.id, 'right', drag.origStart, Number(newDur.toFixed(3)));
    }
  };

  const endClipDrag = () => {
    if (dragRef.current) {
      dragRef.current = null;
      onCommitHistory();
    }
  };

  const canMergeSelected = (() => {
    if (!selected || selected.track !== 'video') return false;
    const sorted = [...project.videoClips].sort((a, b) => a.startTime - b.startTime);
    const idx = sorted.findIndex((c) => c.id === selected.id);
    return idx !== -1 && idx < sorted.length - 1 && sorted[idx].assetId === sorted[idx + 1].assetId;
  })();

  const tickStep = zoom >= 90 ? 1 : zoom >= 45 ? 2 : 5;
  const ticks: number[] = [];
  for (let t = 0; t <= Math.ceil(displayDuration); t += tickStep) ticks.push(t);

  const isSelected = (track: string, id: string) =>
    selected?.track === track && selected?.id === id;

  return (
    <section
      aria-label="الخط الزمني"
      className="h-[224px] sm:h-[268px] shrink-0 px-2 sm:px-3 pb-1.5 sm:pb-2 select-none"
    >
      <div className="w-full h-full rounded-[20px] ios-glass-chrome border overflow-hidden flex flex-col">
        {/* Timeline Action Bar */}
        <div className="h-[38px] shrink-0 px-2.5 sm:px-3.5 border-b border-white/10 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onSplit}
              title="تقسيم عند المؤشر (S)"
              className="h-7 px-2.5 rounded-xl ios-glass-btn text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Scissors className="w-3.5 h-3.5 text-teal-200" />
              <span>تقسيم</span>
            </button>

            <button
              type="button"
              onClick={onMerge}
              disabled={!canMergeSelected}
              title="دمج المقطع مع التالي"
              className="h-7 px-2 rounded-xl ios-glass-btn disabled:opacity-35 disabled:pointer-events-none text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Merge className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">دمج</span>
            </button>

            <button
              type="button"
              onClick={onDuplicate}
              disabled={!selected}
              title="تكرار العنصر"
              aria-label="تكرار العنصر المحدد"
              className="h-7 w-7 rounded-xl ios-glass-btn disabled:opacity-35 disabled:pointer-events-none text-white/90 flex items-center justify-center"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onDelete}
              disabled={!selected}
              title="حذف العنصر (Delete)"
              aria-label="حذف العنصر المحدد"
              className="h-7 w-7 rounded-xl ios-glass-btn hover:bg-rose-500/25 disabled:opacity-35 disabled:pointer-events-none text-rose-300 flex items-center justify-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-white/15 mx-1" aria-hidden="true" />

            <button
              type="button"
              onClick={onOpenAiCleanup}
              className="h-7 px-2.5 rounded-xl bg-teal-300/18 hover:bg-teal-300/28 border border-teal-200/35 text-teal-100 text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">حذف الصمت والزوائد</span>
              <span className="sm:hidden">ذكاء</span>
            </button>
          </div>

          {/* Right Timeline Controls: Snap + Zoom */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSnap}
              title="محاذاة مغناطيسية للحواف"
              aria-label="محاذاة مغناطيسية"
              className={`h-7 w-7 rounded-xl border flex items-center justify-center transition-colors ${
                snapEnabled
                  ? 'bg-teal-300/22 border-teal-200/50 text-teal-200'
                  : 'bg-white/8 border-white/12 text-white/55'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onZoomChange(Math.max(25, zoom - 15))}
              aria-label="تصغير الخط الزمني"
              className="h-7 w-7 rounded-xl ios-glass-btn text-white/85 flex items-center justify-center"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={25}
              max={160}
              value={zoom}
              aria-label="تكبير الخط الزمني"
              onChange={(e) => onZoomChange(Number(e.target.value))}
              className="w-16 sm:w-20 hidden sm:block"
            />
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(160, zoom + 15))}
              aria-label="تكبير الخط الزمني"
              className="h-7 w-7 rounded-xl ios-glass-btn text-white/85 flex items-center justify-center"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Track Headers + Scrollable LTR Time Canvas */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-[42px] sm:w-[92px] shrink-0 bg-white/[0.04] border-l border-white/10 flex flex-col pt-[24px] text-[10px] sm:text-[11px] text-white/70">
            <div className="h-[24px] sm:h-[26px] flex items-center justify-center sm:justify-start sm:px-2.5 gap-1.5 border-b border-white/[0.06]">
              <Move className="w-3 h-3 text-cyan-200 shrink-0" />
              <span className="hidden sm:inline truncate">الشعار</span>
            </div>
            <div className="h-[24px] sm:h-[26px] flex items-center justify-center sm:justify-start sm:px-2.5 gap-1.5 border-b border-white/[0.06]">
              <Sparkles className="w-3 h-3 text-violet-300 shrink-0" />
              <span className="hidden sm:inline truncate">المؤثرات</span>
            </div>
            <div className="h-[24px] sm:h-[28px] flex items-center justify-center sm:justify-start sm:px-2.5 gap-1.5 border-b border-white/[0.06]">
              <Type className="w-3 h-3 text-sky-300 shrink-0" />
              <span className="hidden sm:inline truncate">النصوص</span>
            </div>
            <div className="h-[24px] sm:h-[28px] flex items-center justify-center sm:justify-start sm:px-2.5 gap-1.5 border-b border-white/[0.06]">
              <Captions className="w-3 h-3 text-amber-200 shrink-0" />
              <span className="hidden sm:inline truncate">الكابشن</span>
            </div>
            <div className="h-[40px] sm:h-[52px] flex items-center justify-center sm:justify-start sm:px-2.5 gap-1.5 border-b border-white/[0.06]">
              <Film className="w-3 h-3 text-teal-200 shrink-0" />
              <span className="hidden sm:inline truncate">الفيديو</span>
            </div>
            <div className="h-[28px] sm:h-[36px] flex items-center justify-center sm:justify-start sm:px-2.5 gap-1.5">
              <Music className="w-3 h-3 text-emerald-300 shrink-0" />
              <span className="hidden sm:inline truncate">الصوت</span>
            </div>
          </div>

          <div
            ref={scrollRef}
            dir="ltr"
            className="flex-1 overflow-x-auto overflow-y-hidden relative bg-black/20"
            onClick={() => onSelect(null)}
          >
            <div style={{ width: `${contentWidth}px` }} className="relative h-full">
              {/* Time Ruler */}
              <div
                onPointerDown={handleRulerPointerDown}
                onPointerMove={handleRulerPointerMove}
                onPointerUp={handleRulerPointerUp}
                className="h-[24px] border-b border-white/10 bg-white/[0.05] relative cursor-ew-resize touch-none"
              >
                {ticks.map((sec) => (
                  <div
                    key={sec}
                    style={{ left: `${sec * zoom}px` }}
                    className={`absolute top-0 bottom-0 border-l border-white/15 text-[10px] font-mono tabular-nums text-white/55 flex items-center pointer-events-none ${
                      sec === 0 ? 'pl-1.5 border-l-0' : 'pl-1'
                    }`}
                  >
                    {formatTimecode(sec).slice(0, 5)}
                  </div>
                ))}
              </div>

              {/* Animated Logos Track */}
              <div className="h-[24px] sm:h-[26px] relative border-b border-white/[0.06]">
                {logoClips.map((clip) => (
                  <div
                    key={clip.id}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ track: 'logo', id: clip.id });
                    }}
                    onPointerDown={(e) =>
                      startClipDrag(e, 'move', 'logo', clip.id, clip.startTime, clip.duration)
                    }
                    onPointerMove={handleClipPointerMove}
                    onPointerUp={endClipDrag}
                    style={{
                      left: `${clip.startTime * zoom}px`,
                      width: `${Math.max(26, clip.duration * zoom)}px`,
                    }}
                    className={`absolute top-0.5 bottom-0.5 rounded-lg px-2 flex items-center justify-start text-[10px] font-medium truncate cursor-grab active:cursor-grabbing touch-none border ${
                      isSelected('logo', clip.id)
                        ? 'bg-cyan-300/32 border-teal-200 text-white'
                        : 'bg-cyan-400/20 border-cyan-200/40 text-cyan-50'
                    }`}
                  >
                    <div
                      onPointerDown={(e) =>
                        startClipDrag(e, 'trim-left', 'logo', clip.id, clip.startTime, clip.duration)
                      }
                      className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-l-lg"
                    />
                    <span className="truncate pointer-events-none" dir="rtl">
                      {clip.name}
                    </span>
                    <div
                      onPointerDown={(e) =>
                        startClipDrag(e, 'trim-right', 'logo', clip.id, clip.startTime, clip.duration)
                      }
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-r-lg"
                    />
                  </div>
                ))}
              </div>

              {/* Effects Track */}
              <div className="h-[24px] sm:h-[26px] relative border-b border-white/[0.06]">
                {project.effectClips.map((clip) => (
                  <div
                    key={clip.id}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ track: 'effect', id: clip.id });
                    }}
                    onPointerDown={(e) =>
                      startClipDrag(e, 'move', 'effect', clip.id, clip.startTime, clip.duration)
                    }
                    onPointerMove={handleClipPointerMove}
                    onPointerUp={endClipDrag}
                    style={{
                      left: `${clip.startTime * zoom}px`,
                      width: `${Math.max(24, clip.duration * zoom)}px`,
                    }}
                    className={`absolute top-0.5 bottom-0.5 rounded-lg px-2 flex items-center justify-start text-[10px] font-medium truncate cursor-grab active:cursor-grabbing touch-none border ${
                      isSelected('effect', clip.id)
                        ? 'bg-violet-400/35 border-teal-200 text-white'
                        : 'bg-violet-400/20 border-violet-300/35 text-violet-100'
                    }`}
                  >
                    <div
                      onPointerDown={(e) =>
                        startClipDrag(e, 'trim-left', 'effect', clip.id, clip.startTime, clip.duration)
                      }
                      className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-l-lg"
                    />
                    <span className="truncate pointer-events-none" dir="rtl">
                      {clip.name}
                    </span>
                    <div
                      onPointerDown={(e) =>
                        startClipDrag(e, 'trim-right', 'effect', clip.id, clip.startTime, clip.duration)
                      }
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-r-lg"
                    />
                  </div>
                ))}
              </div>

              {/* Text Overlays Track */}
              <div className="h-[24px] sm:h-[28px] relative border-b border-white/[0.06]">
                {project.textClips
                  .filter((c) => !c.isCaption)
                  .map((clip) => (
                    <div
                      key={clip.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ track: 'text', id: clip.id });
                      }}
                      onPointerDown={(e) =>
                        startClipDrag(e, 'move', 'text', clip.id, clip.startTime, clip.duration)
                      }
                      onPointerMove={handleClipPointerMove}
                      onPointerUp={endClipDrag}
                      style={{
                        left: `${clip.startTime * zoom}px`,
                        width: `${Math.max(26, clip.duration * zoom)}px`,
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded-lg px-2.5 flex items-center justify-start text-[10px] font-medium truncate cursor-grab active:cursor-grabbing touch-none border ${
                        isSelected('text', clip.id)
                          ? 'bg-sky-300/35 border-teal-200 text-white'
                          : 'bg-sky-400/20 border-sky-300/35 text-sky-50'
                      }`}
                    >
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-left', 'text', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-l-lg"
                      />
                      <span className="truncate pointer-events-none" dir="rtl">
                        {clip.text}
                      </span>
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-right', 'text', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-r-lg"
                      />
                    </div>
                  ))}
              </div>

              {/* Captions Track */}
              <div className="h-[24px] sm:h-[28px] relative border-b border-white/[0.06]">
                {project.textClips
                  .filter((c) => c.isCaption)
                  .map((clip) => (
                    <div
                      key={clip.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ track: 'text', id: clip.id });
                      }}
                      onPointerDown={(e) =>
                        startClipDrag(e, 'move', 'text', clip.id, clip.startTime, clip.duration)
                      }
                      onPointerMove={handleClipPointerMove}
                      onPointerUp={endClipDrag}
                      style={{
                        left: `${clip.startTime * zoom}px`,
                        width: `${Math.max(26, clip.duration * zoom)}px`,
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded-lg px-2.5 flex items-center justify-start text-[10px] font-medium truncate cursor-grab active:cursor-grabbing touch-none border ${
                        isSelected('text', clip.id)
                          ? 'bg-amber-300/35 border-teal-200 text-white'
                          : 'bg-amber-300/20 border-amber-200/40 text-amber-50'
                      }`}
                    >
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-left', 'text', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-l-lg"
                      />
                      <span className="truncate pointer-events-none" dir="rtl">
                        {clip.text}
                      </span>
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-right', 'text', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80 rounded-r-lg"
                      />
                    </div>
                  ))}
              </div>

              {/* Video Main Track */}
              <div
                data-testid="video-track"
                className="h-[40px] sm:h-[52px] relative border-b border-white/[0.06]"
              >
                {project.videoClips.length === 0 && (
                  <div
                    dir="rtl"
                    className="absolute inset-y-1 left-3 right-3 border border-dashed border-white/18 rounded-xl flex items-center justify-start px-3.5 text-[11px] text-white/45 pointer-events-none"
                  >
                    أضف فيديو أو صورة من قائمة الوسائط للبدء
                  </div>
                )}
                {project.videoClips.map((clip) => {
                  const asset = assetMap.get(clip.assetId);
                  const thumb = asset?.thumbnailUrl;
                  return (
                    <div
                      key={clip.id}
                      role="button"
                      tabIndex={0}
                      data-testid="video-clip"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ track: 'video', id: clip.id });
                      }}
                      onPointerDown={(e) =>
                        startClipDrag(e, 'move', 'video', clip.id, clip.startTime, clip.duration)
                      }
                      onPointerMove={handleClipPointerMove}
                      onPointerUp={endClipDrag}
                      style={{
                        left: `${clip.startTime * zoom}px`,
                        width: `${Math.max(30, clip.duration * zoom)}px`,
                      }}
                      className={`absolute top-1 bottom-1 rounded-xl overflow-hidden cursor-grab active:cursor-grabbing touch-none border-2 transition-colors ${
                        isSelected('video', clip.id)
                          ? 'border-teal-200 shadow-md shadow-teal-300/25 z-10'
                          : 'border-white/25'
                      }`}
                    >
                      <div
                        className="absolute inset-0 bg-slate-900 bg-repeat-x bg-center opacity-85"
                        style={
                          thumb
                            ? {
                                backgroundImage: `url("${thumb}")`,
                                backgroundSize: 'auto 100%',
                              }
                            : undefined
                        }
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                      <div
                        dir="rtl"
                        className="absolute inset-x-2 bottom-0.5 flex items-center justify-between text-[10px] font-medium text-white pointer-events-none gap-2"
                      >
                        <span className="truncate">{clip.name}</span>
                        <span className="font-mono tabular-nums text-white/80 shrink-0">
                          {clip.duration.toFixed(1)}s
                        </span>
                      </div>
                      {clip.transitionIn !== 'none' && (
                        <div
                          title="انتقال مفعل"
                          className="absolute left-2 top-1 w-2 h-2 rotate-45 bg-teal-200 border border-slate-900 pointer-events-none"
                        />
                      )}
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-left', 'video', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute left-0 top-0 bottom-0 w-2.5 bg-white/15 hover:bg-teal-200 cursor-col-resize transition-colors"
                      />
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-right', 'video', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute right-0 top-0 bottom-0 w-2.5 bg-white/15 hover:bg-teal-200 cursor-col-resize transition-colors"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Audio Track */}
              <div className="h-[28px] sm:h-[36px] relative">
                {project.audioClips.map((clip) => {
                  const asset = assetMap.get(clip.assetId);
                  const wave = asset?.waveform ?? Array(32).fill(0.45);
                  return (
                    <div
                      key={clip.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ track: 'audio', id: clip.id });
                      }}
                      onPointerDown={(e) =>
                        startClipDrag(e, 'move', 'audio', clip.id, clip.startTime, clip.duration)
                      }
                      onPointerMove={handleClipPointerMove}
                      onPointerUp={endClipDrag}
                      style={{
                        left: `${clip.startTime * zoom}px`,
                        width: `${Math.max(26, clip.duration * zoom)}px`,
                      }}
                      className={`absolute top-1 bottom-1 rounded-lg overflow-hidden cursor-grab active:cursor-grabbing touch-none border flex items-center ${
                        isSelected('audio', clip.id)
                          ? 'bg-emerald-400/32 border-teal-200'
                          : 'bg-emerald-500/20 border-emerald-300/35'
                      }`}
                    >
                      <div className="absolute inset-0 flex items-center justify-between px-1 gap-[2px] opacity-60 pointer-events-none">
                        {wave.map((peak, i) => (
                          <div
                            key={i}
                            style={{ height: `${Math.max(12, Math.round(peak * 82))}%` }}
                            className="flex-1 bg-emerald-300 rounded-full min-w-[1px]"
                          />
                        ))}
                      </div>
                      <span
                        dir="rtl"
                        className="relative z-10 ml-2 px-1.5 py-0.5 rounded bg-black/50 text-[10px] font-medium text-emerald-50 truncate pointer-events-none"
                      >
                        {clip.name}
                      </span>
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-left', 'audio', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80"
                      />
                      <div
                        onPointerDown={(e) =>
                          startClipDrag(e, 'trim-right', 'audio', clip.id, clip.startTime, clip.duration)
                        }
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-teal-200/80"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Silence / Filler Removal Bands */}
              {removalIntervals
                .filter((r) => r.enabled)
                .map((r) => (
                  <div
                    key={r.id}
                    style={{
                      left: `${r.start * zoom}px`,
                      width: `${Math.max(4, (r.end - r.start) * zoom)}px`,
                    }}
                    title={r.label}
                    className="absolute top-[24px] bottom-0 bg-rose-400/24 border-x border-rose-300/70 pointer-events-none z-20"
                  />
                ))}

              {/* Playhead Needle (GPU-composited translate3d for zero-stutter 60fps glide) */}
              <div
                ref={playheadRef}
                style={{
                  left: 0,
                  transform: `translate3d(${(currentTime * zoom).toFixed(2)}px, 0, 0)`,
                  willChange: 'transform',
                }}
                className="absolute top-0 bottom-0 w-[2px] bg-teal-200 pointer-events-none z-30 shadow-[0_0_8px_rgba(94,234,212,0.85)]"
              >
                <div className="w-3 h-3 -ml-[5px] bg-white rounded-b-md shadow" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
