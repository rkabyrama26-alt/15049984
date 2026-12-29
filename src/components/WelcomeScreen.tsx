import React, { useRef } from 'react';
import { Plus, Upload, ArrowLeft, Scissors, Captions, ShieldCheck, Sparkles } from 'lucide-react';

interface WelcomeScreenProps {
  hasSavedProject: boolean;
  savedProjectName: string;
  savedClipCount: number;
  onStartNew: () => void;
  onContinueSaved: () => void;
  onImportFiles: (files: FileList) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  hasSavedProject,
  savedProjectName,
  savedClipCount,
  onStartNew,
  onContinueSaved,
  onImportFiles,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
      dir="rtl"
      className="min-h-dvh w-screen ios-ambient-bg text-white flex flex-col justify-between overflow-x-hidden relative"
    >
      {/* Top minimal frosted action bar (no logo, no title) */}
      <header className="h-[64px] px-5 sm:px-10 flex items-center justify-end max-w-6xl w-full mx-auto relative z-10">
        <button
          type="button"
          onClick={hasSavedProject ? onContinueSaved : onStartNew}
          className="h-9 px-4 rounded-2xl ios-glass-btn text-xs font-semibold text-white/95 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <span>{hasSavedProject ? 'الدخول للمحرر' : 'دخول مباشر'}</span>
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
      </header>

      {/* Main frosted iPhone Glass welcome stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 max-w-2xl w-full mx-auto text-center relative z-10">
        <div className="w-full rounded-[32px] ios-glass-chrome border p-6 sm:p-10 space-y-6 animate-welcome-up">
          <div className="space-y-3">
            <h1
              className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.24]"
              style={{ textWrap: 'balance' }}
            >
              حرّر فيديوهاتك بسرعة وبساطة
            </h1>

            <p className="text-[13px] sm:text-[15px] text-white/70 max-w-lg mx-auto leading-relaxed">
              مساحة عمل زجاجية خفيفة تبدأ فارغة لتضيف ملفاتك بنفسك: قص، دمج، تحريك الشعار، نصوص، مؤثرات وكابشن عربي تلقائي بدون علامة مائية.
            </p>
          </div>

          {/* Hidden native file picker */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="video/*,image/*,audio/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onImportFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />

          {/* Primary Glass Action Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-12 px-7 rounded-2xl ios-accent-btn text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>استيراد فيديو أو صورة</span>
            </button>

            <button
              type="button"
              onClick={onStartNew}
              className="h-12 px-7 rounded-2xl ios-glass-btn text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-teal-200" />
              <span>مشروع فارغ جديد</span>
            </button>
          </div>

          {hasSavedProject && (
            <button
              type="button"
              onClick={onContinueSaved}
              className="mx-auto text-xs text-white/75 hover:text-teal-200 transition-colors flex items-center gap-2 pt-1"
            >
              <span>متابعة مشروعك السابق:</span>
              <span className="font-semibold text-white">{savedProjectName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{savedClipCount}</span>
              <span>عناصر</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* 4 iOS Glass Squircle Feature Tiles */}
        <div
          className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 w-full animate-welcome-up"
          style={{ animationDelay: '90ms' }}
        >
          {[
            { icon: Scissors, title: 'مونتاج سلس', desc: 'تشغيل ناعم بدون تقطيع' },
            { icon: Sparkles, title: 'تحريك الشعار', desc: 'مسارات انسيابية ولمعان' },
            { icon: Captions, title: 'كابشن تلقائي', desc: 'تعرف دقيق على الصوت' },
            { icon: ShieldCheck, title: 'تصدير نقي', desc: 'دقة عالية بلا علامة' },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="p-3.5 rounded-[22px] ios-glass-card text-right flex flex-col gap-2"
              >
                <span className="w-9 h-9 ios-icon-tile flex items-center justify-center text-teal-200">
                  <Icon className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-white">{feat.title}</p>
                  <p className="text-[10px] text-white/60 leading-relaxed mt-0.5">{feat.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="py-4 px-5 text-center text-[11px] text-white/45 relative z-10">
        ملفاتك تُعالج داخل جهازك مباشرة بسرعة وخصوصية.
      </footer>
    </div>
  );
};
