import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
  'audio/opus',
  'video/webm',
  'video/mp4',
  'video/quicktime',
]);

// Shared Gemini client for text & structured reasoning
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client required for gemini-3.5-transcribe
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

interface CaptionWordOut {
  word: string;
  start: number;
  end: number;
  isFiller: boolean;
}

interface CaptionSegmentOut {
  text: string;
  start: number;
  end: number;
  words: CaptionWordOut[];
}

function getArabicApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'تعذر الوصول إلى خدمة الذكاء الاصطناعي. يرجى التحقق من مفتاح API في لوحة الإعدادات (Settings > Secrets).',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'تم الوصول إلى حد الاستخدام المؤقت لخدمة الذكاء الاصطناعي. يرجى المحاولة بعد قليل.',
    };
  }
  return {
    status: 500,
    message: 'حدث خطأ أثناء معالجة طلب الذكاء الاصطناعي. حاول مرة أخرى.',
  };
}

function sanitizeJsonText(text: string | undefined): string {
  if (!text) return '';
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function normalizeSegments(rawSegments: unknown, durationSec: number): CaptionSegmentOut[] {
  if (!Array.isArray(rawSegments)) return [];
  const clean: CaptionSegmentOut[] = [];
  for (const item of rawSegments) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim() : '';
    if (!text) continue;
    const start = Math.max(0, Math.min(durationSec - 0.1, Number(obj.start) || 0));
    const endRaw = Number(obj.end) || start + 2;
    const end = Math.max(start + 0.3, Math.min(durationSec, endRaw));
    const segDur = end - start;

    let words: CaptionWordOut[] = [];
    if (Array.isArray(obj.words) && obj.words.length > 0) {
      words = obj.words
        .map((w) => {
          if (!w || typeof w !== 'object') return null;
          const wo = w as Record<string, unknown>;
          const wordText = typeof wo.word === 'string' ? wo.word.trim() : '';
          if (!wordText) return null;
          const ws = Math.max(0, Math.min(segDur, Number(wo.start) || 0));
          const we = Math.max(ws + 0.08, Math.min(segDur, Number(wo.end) || ws + 0.3));
          return {
            word: wordText,
            start: Number(ws.toFixed(3)),
            end: Number(we.toFixed(3)),
            isFiller: Boolean(wo.isFiller),
          };
        })
        .filter((x): x is CaptionWordOut => x !== null);
    }

    if (words.length === 0) {
      const tokens = text.split(/\s+/).filter(Boolean);
      const step = segDur / Math.max(1, tokens.length);
      words = tokens.map((word, idx) => ({
        word,
        start: Number((idx * step).toFixed(3)),
        end: Number(((idx + 1) * step).toFixed(3)),
        isFiller: false,
      }));
    }

    clean.push({
      text,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      words,
    });
  }
  return clean.sort((a, b) => a.start - b.start);
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Auto Arabic Captions (real speech transcription OR smart script generation)
  app.post('/api/ai/captions', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'خدمة الذكاء الاصطناعي غير مهيأة حالياً. يرجى ضبط GEMINI_API_KEY في لوحة الإعدادات.',
      });
      return;
    }

    try {
      const body = req.body as Record<string, unknown>;
      const durationSecRaw = Number(body?.durationSec);
      const durationSec = Number.isFinite(durationSecRaw) && durationSecRaw > 0
        ? Math.min(600, durationSecRaw)
        : 16;

      const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const mimeTypeRaw = typeof body?.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : 'audio/wav';
      const topicText = typeof body?.topicText === 'string' ? body.topicText.trim() : '';

      let transcript = '';

      if (audioBase64) {
        // Strip codec suffixes like "audio/webm;codecs=opus" -> "audio/webm"
        const normalizedMime = mimeTypeRaw.split(';')[0].trim();
        const safeMime = ALLOWED_AUDIO_MIMES.has(normalizedMime) ? normalizedMime : 'audio/wav';
        const transcribePrompt =
          'فرّغ كل الكلام المنطوق في هذا المقطع بدقة تامة باللغة العربية (بما فيها اللهجات العراقية، الخليجية، المصرية، الشامية، المغربية، أو الفصحى) أو الإنجليزية إن وُجدت، حتى لو كان الصوت منخفضاً أو مع موسيقى خلفية. حافظ على جميع الكلمات بما فيها كلمات الحشو مثل يعني وآه وأم. أعد النص المنطوق فقط دون أي شروحات. إذا لم يوجد أي كلام منطوق واضح أعد الكلمة NO_SPEECH فقط.';

        // Step 1: Primary accurate transcription via gemini-3.5-transcribe (v1beta)
        if (!safeMime.startsWith('video/')) {
          try {
            const transcribeInteraction = await audioAi.interactions.create({
              model: 'gemini-3.5-transcribe',
              input: [
                {
                  type: 'audio',
                  data: audioBase64,
                  mime_type: safeMime,
                },
                {
                  type: 'text',
                  text: transcribePrompt,
                },
              ],
              store: false,
            });
            transcript = (transcribeInteraction.output_text ?? '').trim();
          } catch (transcribeErr) {
            console.warn('Primary transcribe fallback triggered:', transcribeErr instanceof Error ? transcribeErr.message : transcribeErr);
          }
        }

        const isNoSpeechMarker = (txt: string) => {
          const clean = txt.trim();
          if (!clean) return true;
          if (/^NO_SPEECH\.?$/i.test(clean)) return true;
          if (/^لا يوجد (?:أي )?كلام/.test(clean)) return true;
          if (/^(?:المقطع|الفيديو) صامت/.test(clean)) return true;
          return false;
        };

        if (isNoSpeechMarker(transcript)) transcript = '';

        // Step 2: Multimodal fallback via gemini-helium (handles dialects, background music, and raw video containers)
        if (!transcript) {
          const mediaBlockType = safeMime.startsWith('video/') ? 'video' : 'audio';
          const fallbackInteraction = await ai.interactions.create({
            model: 'gemini-helium',
            input: [
              {
                type: mediaBlockType,
                data: audioBase64,
                mime_type: safeMime,
              },
              {
                type: 'text',
                text: transcribePrompt,
              },
            ],
            generation_config: { thinking_level: 'low' },
            store: false,
          });
          transcript = (fallbackInteraction.output_text ?? '').trim();
          if (isNoSpeechMarker(transcript)) transcript = '';
        }

        if (!transcript) {
          res.status(422).json({
            error: 'لم يتم اكتشاف كلام واضح في هذا المقطع الصوتي. تأكد أن المقطع يحتوي على صوت متحدث واضح وحاول مجدداً.',
          });
          return;
        }
      } else if (!topicText) {
        res.status(400).json({
          error: 'يرجى توفير مقطع صوتي أو كتابة موضوع الفيديو لتوليد الكابشن العربي.',
        });
        return;
      }

      // Step 2: Segment into punchy timed animated caption chunks + mark filler words
      const prompt = audioBase64
        ? `حوّل النص المفرّغ التالي إلى مقاطع كابشن فيديو قصيرة واحترافية (من 3 إلى 6 كلمات لكل مقطع) موزعة بدقة على مدة ${durationSec.toFixed(1)} ثانية. حدد الكلمات الزائدة والحشو (مثل: يعني، آه، أم، همم، طيب، إيه، um، uh، like) بوضع isFiller: true. أعد JSON فقط بالبنية المطلوبة.\n\nالنص المفرّغ:\n${transcript}`
        : `أنت كاتب محتوى ريلز وتيك توك عربي محترف. أنشئ مقاطع كابشن عربية قصيرة وجذابة ومتتابعة (3 إلى 6 كلمات لكل مقطع) موزعة بدقة على مدة ${durationSec.toFixed(1)} ثانية حول هذا الموضوع:\n"${topicText.slice(0, 600)}"\n\nأعد JSON فقط بالبنية المطلوبة.`;

      const segInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'أعد فقط كائن JSON مطابق للمخطط المطلوب دون أي مقدمات. يجب أن تكون أوقات الكلمات نسبية لبداية كل مقطع (start/end داخل المقطع).',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              segments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string' },
                    start: { type: 'number' },
                    end: { type: 'number' },
                    words: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          word: { type: 'string' },
                          start: { type: 'number' },
                          end: { type: 'number' },
                          isFiller: { type: 'boolean' },
                        },
                        required: ['word', 'start', 'end'],
                      },
                    },
                  },
                  required: ['text', 'start', 'end', 'words'],
                },
              },
            },
            required: ['segments'],
          },
        },
      });

      const parsed = JSON.parse(sanitizeJsonText(segInteraction.output_text) || '{"segments":[]}');
      const segments = normalizeSegments(parsed?.segments, durationSec);

      res.json({
        transcript: transcript || segments.map((s) => s.text).join(' '),
        segments,
        source: audioBase64 ? 'audio_transcription' : 'script_generation',
      });
    } catch (err) {
      console.error('AI captions error:', err);
      const mapped = getArabicApiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // AI Filler Word & Repetition Detection
  app.post('/api/ai/cleanup', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'خدمة الذكاء الاصطناعي غير مهيأة حالياً. يرجى ضبط GEMINI_API_KEY في لوحة الإعدادات.',
      });
      return;
    }

    try {
      const body = req.body as Record<string, unknown>;
      const captionsRaw = Array.isArray(body?.captions) ? body.captions : [];
      if (captionsRaw.length === 0) {
        res.status(400).json({ error: 'أضف كابشن أو فرّغ الصوت أولاً حتى يتمكن الذكاء الاصطناعي من تحليل الكلمات الزائدة.' });
        return;
      }

      const compact = captionsRaw.slice(0, 120).map((c) => {
        const obj = (c ?? {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? ''),
          startTime: Number(obj.startTime) || 0,
          duration: Number(obj.duration) || 1,
          text: String(obj.text ?? '').slice(0, 300),
          words: Array.isArray(obj.words) ? obj.words.slice(0, 40) : [],
        };
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `حلل مقاطع الكابشن التالية واكتشف جميع الكلمات الزائدة والحشو والتأتأة والتكرار غير المفيد (مثل: يعني، آه، أم، همم، طيب، إيه، مثلاً الزائدة، التكرار المباشر لكلمة مرتين، um، uh، like). لكل حالة يرجى إرجاع التوقيت المطلق على خط الزمن (start و end بالثواني) والسبب القصير بالعربية.\n\nالبيانات:\n${JSON.stringify(compact)}`,
        system_instruction:
          'أعد فقط JSON مطابق للمخطط المطلوب. إذا لم توجد كلمات زائدة أعد مصفوفة فارغة.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              removals: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    start: { type: 'number' },
                    end: { type: 'number' },
                    word: { type: 'string' },
                    reason: { type: 'string' },
                  },
                  required: ['start', 'end', 'word', 'reason'],
                },
              },
            },
            required: ['summary', 'removals'],
          },
        },
      });

      const parsed = JSON.parse(sanitizeJsonText(interaction.output_text) || '{"summary":"","removals":[]}');
      const removals = Array.isArray(parsed?.removals)
        ? parsed.removals
            .map((r: Record<string, unknown>) => ({
              start: Math.max(0, Number(r.start) || 0),
              end: Math.max(0, Number(r.end) || 0),
              word: typeof r.word === 'string' ? r.word.trim().slice(0, 60) : '',
              reason: typeof r.reason === 'string' ? r.reason.trim().slice(0, 120) : 'كلمة زائدة',
            }))
            .filter((r: { start: number; end: number }) => r.end > r.start + 0.05)
        : [];

      res.json({
        summary: typeof parsed?.summary === 'string' ? parsed.summary : '',
        removals,
      });
    } catch (err) {
      console.error('AI cleanup error:', err);
      const mapped = getArabicApiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // AI Smart Edit Director ("ذكاء تعديلات"): turns user's Arabic editing request into a full real editing plan
  app.post('/api/ai/director', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'خدمة الذكاء الاصطناعي غير مهيأة حالياً. يرجى ضبط GEMINI_API_KEY في لوحة الإعدادات.',
      });
      return;
    }

    try {
      const body = req.body as Record<string, unknown>;
      const userPrompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 800) : '';
      if (!userPrompt) {
        res.status(400).json({ error: 'اكتب كيف تريد مونتاج الفيديو أولاً.' });
        return;
      }

      const durationSecRaw = Number(body?.durationSec);
      const durationSec = Number.isFinite(durationSecRaw) && durationSecRaw > 0 ? Math.min(600, durationSecRaw) : 10;
      const currentAspect = typeof body?.aspectRatio === 'string' ? body.aspectRatio : '9:16';
      const videoClipCount = Math.max(0, Math.min(100, Number(body?.videoClipCount) || 0));
      const hasLogo = Boolean(body?.hasLogo);
      const hasText = Boolean(body?.hasText);

      const wantsLetterbox = /أشرطة|اشرطة|خطوط سوداء|letterbox|شريطين/i.test(userPrompt);
      const wantsRetro = /vhs|قديم|كلاسيك قديم|شريط قديم|تشويش|glitch|غليتش|جليتش/i.test(userPrompt);
      const wantsLogo = hasLogo || /شعار|لوجو|logo|علامة/i.test(userPrompt);

      const directorPrompt = `أنت مخرج إبداعي ومصحح ألوان سينمائي محترف (تعمل على مستوى إعلانات فاخرة وفيديوهات صنّاع المحتوى الكبار).
طلب المستخدم:
"${userPrompt}"

معلومات المشروع الحالية:
- المدة: ${durationSec.toFixed(1)} ثانية
- نسبة العرض: ${currentAspect}
- عدد المقاطع: ${videoClipCount}
- يوجد شعار حالياً: ${hasLogo ? 'نعم' : 'لا'}
- يوجد نص حالياً: ${hasText ? 'نعم' : 'لا'}

قواعد التصميم الاحترافي الصارمة (مهم جداً!):
1. **البساطة الفخمة**: لا تكدّس المؤثرات فوق بعضها أبداً! اختر **مؤثر واحد فقط ناعم وراقٍ** (أو صفر مؤثرات إذا كان اللون وحده أجمل) بشدة بين 0.25 و 0.45 فقط.
2. **ممنوع الأشرطة السوداء (letterbox)** على الفيديوهات العمودية (9:16 أو 4:5) إلا إذا طلبها المستخدم حرفياً.
3. **ممنوع vhs أو glitch** إلا إذا طلبها المستخدم حرفياً.
4. **الألوان والتصحيح اللوني**: حافظ على إضاءة طبيعية وبشرة نظيفة جذابة:
   - brightness بين -8 و 12 فقط
   - contrast بين 4 و 18 فقط
   - saturation بين -22 و 22 فقط (أو -100 فقط لو طلب أبيض وأسود)
   - vignette بين 0 و 25 فقط (لطيف جداً، ليس نفقاً أسود!)
5. **الانتقال**: اختر انتقالاً ناعماً وراقياً (fade أو zoomIn أو slideLeft أو flash للريلز السريع فقط).
6. **النص**: فقط إذا كان مناسباً لطلب المستخدم، ضع عنواناً عربياً **فصيحاً راقياً من كلمتين إلى 4 كلمات كحد أقصى** (مثل: "جمال التفاصيل" أو "بداية فصل جديد" أو "إيقاع لا يتوقف").
   - استخدم أنماطاً عصرية نظيفة: iphoneGlass أو iphoneGlassLight أو fadeSlide أو glow
   - الخط: Alexandria أو Cairo أو Amiri (للأسلوب الفاخر/الوثائقي)
   - الحجم: متناسق وأنيق (34 إلى 44)
   - الموضع: y = 0.78 أو y = 0.20 (لا تغطّ منتصف الوجه أو المشهد أبداً!)
7. **الشعار**:
   - إذا لم يوجد شعار حالياً ولم يكتب المستخدم اسم علامته التجارية، اجعل logoMotion.enabled = false **ولا تكتب كلمة LOGO أبداً**!
   - فقط فعّله إذا طلب تحريك شعار أو يوجد شعار مسبقاً.
8. **الموسيقى**: موسيقى خلفية هادئة متناسقة (volume بين 0.18 و 0.28).

القيم المسموحة فقط:
- filterPreset: none | cinematic | warm | cool | bw | vintage | vivid | moody
- transitionIn: none | fade | slideLeft | slideRight | zoomIn | wipe | flash
- effects[].effectType: vignette | lightLeak | dreamy | letterbox | grain | vhs | glitch | pulse
- aspectRatio: 9:16 | 16:9 | 1:1 | 4:5 (لا تغيّر النسبة الحالية إلا لو طلب ذلك)
- textOverlay.animation: iphoneGlass | iphoneGlassLight | fadeSlide | glow | bounce | typewriter | karaoke | newsBar
- textOverlay.fontFamily: Alexandria | Cairo | Amiri | Tajawal | Lalezar
- logoMotion.motion: leftSweep | rightSweep | lightSheen | orbSpin | pulseGlow | floatBob | dropBounce | shutterReveal
- music.kind: ambient | beat | lofi

لا تستخدم كلمة تلفزيون أبداً. أعد JSON مطابقاً للمخطط فقط.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: directorPrompt,
        system_instruction: 'أنت مخرج إبداعي محترف للألوان والمونتاج الفاخر. أعد فقط كائن JSON مطابق للمخطط دون أي كلام خارجه.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              aspectRatio: { type: 'string' },
              filterPreset: { type: 'string' },
              speed: { type: 'number' },
              transitionIn: { type: 'string' },
              adjustments: {
                type: 'object',
                properties: {
                  brightness: { type: 'number' },
                  contrast: { type: 'number' },
                  saturation: { type: 'number' },
                  vignette: { type: 'number' },
                },
                required: ['brightness', 'contrast', 'saturation', 'vignette'],
              },
              effects: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    effectType: { type: 'string' },
                    intensity: { type: 'number' },
                  },
                  required: ['effectType', 'intensity'],
                },
              },
              textOverlay: {
                type: 'object',
                properties: {
                  enabled: { type: 'boolean' },
                  text: { type: 'string' },
                  animation: { type: 'string' },
                  fontFamily: { type: 'string' },
                  fontSize: { type: 'number' },
                  color: { type: 'string' },
                  y: { type: 'number' },
                },
                required: ['enabled'],
              },
              logoMotion: {
                type: 'object',
                properties: {
                  enabled: { type: 'boolean' },
                  text: { type: 'string' },
                  motion: { type: 'string' },
                  scale: { type: 'number' },
                  corner: { type: 'string' },
                  sheenEnabled: { type: 'boolean' },
                  glassBackdrop: { type: 'boolean' },
                },
                required: ['enabled'],
              },
              music: {
                type: 'object',
                properties: {
                  enabled: { type: 'boolean' },
                  kind: { type: 'string' },
                  volume: { type: 'number' },
                },
                required: ['enabled'],
              },
            },
            required: ['summary', 'filterPreset', 'speed', 'transitionIn', 'adjustments', 'effects'],
          },
        },
      });

      const raw = JSON.parse(sanitizeJsonText(interaction.output_text) || '{}') as Record<string, unknown>;

      const validFilters = new Set(['none', 'cinematic', 'warm', 'cool', 'bw', 'vintage', 'vivid', 'moody']);
      const validTransitions = new Set(['none', 'fade', 'slideLeft', 'slideRight', 'zoomIn', 'wipe', 'flash']);
      const validEffects = new Set(['vignette', 'lightLeak', 'dreamy', 'letterbox', 'grain', 'vhs', 'glitch', 'pulse']);
      const validAspects = new Set(['9:16', '16:9', '1:1', '4:5']);
      const validAnimations = new Set(['iphoneGlass', 'iphoneGlassLight', 'karaoke', 'bounce', 'typewriter', 'fadeSlide', 'glow', 'newsBar']);
      const validFonts = new Set(['Alexandria', 'Cairo', 'Lalezar', 'Tajawal', 'Amiri']);
      const validMotions = new Set(['leftSweep', 'rightSweep', 'lightSheen', 'orbSpin', 'pulseGlow', 'floatBob', 'dropBounce', 'shutterReveal']);
      const validCorners = new Set(['topRight', 'topLeft', 'center', 'bottomRight', 'bottomLeft']);
      const validMusic = new Set(['ambient', 'beat', 'lofi']);

      const clamp = (v: unknown, min: number, max: number, fallback: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
      };

      const rawAdj = (raw.adjustments ?? {}) as Record<string, unknown>;
      const rawEffects = Array.isArray(raw.effects) ? raw.effects : [];
      const nextAspect = validAspects.has(String(raw.aspectRatio)) ? String(raw.aspectRatio) : currentAspect;
      const isVertical = nextAspect === '9:16' || nextAspect === '4:5';

      // Keep effects restrained and cohesive: never slap letterbox on vertical reels or retro glitches unless requested!
      const effects = rawEffects
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          const eff = String(obj.effectType ?? '');
          if (!validEffects.has(eff)) return null;
          if (eff === 'letterbox' && isVertical && !wantsLetterbox) return null;
          if ((eff === 'vhs' || eff === 'glitch') && !wantsRetro) return null;
          return {
            effectType: eff,
            intensity: Number(clamp(obj.intensity, 0.2, 0.48, 0.34).toFixed(2)),
          };
        })
        .filter((x): x is { effectType: string; intensity: number } => x !== null)
        .slice(0, wantsLetterbox || wantsRetro ? 2 : 1);

      const rawText = (raw.textOverlay ?? {}) as Record<string, unknown>;
      const textOverlay =
        rawText.enabled && typeof rawText.text === 'string' && rawText.text.trim()
          ? {
              enabled: true,
              text: rawText.text.trim().slice(0, 48),
              animation: validAnimations.has(String(rawText.animation)) ? String(rawText.animation) : 'iphoneGlass',
              fontFamily: validFonts.has(String(rawText.fontFamily)) ? String(rawText.fontFamily) : 'Alexandria',
              fontSize: Math.round(clamp(rawText.fontSize, 26, 48, 38)),
              color: typeof rawText.color === 'string' && /^#[0-9a-f]{6}$/i.test(rawText.color) ? rawText.color : '#FFFFFF',
              y: Number(clamp(rawText.y, 0.16, 0.84, 0.78).toFixed(2)),
            }
          : null;

      const rawLogo = (raw.logoMotion ?? {}) as Record<string, unknown>;
      const rawLogoText = typeof rawLogo.text === 'string' ? rawLogo.text.trim().slice(0, 28) : '';
      const isGenericLogoName = !rawLogoText || /^(logo|brand|شعار|الشعار|علامة|لوجو)$/i.test(rawLogoText);
      const logoMotion =
        rawLogo.enabled && wantsLogo && (hasLogo || !isGenericLogoName)
          ? {
              enabled: true,
              text: isGenericLogoName ? '' : rawLogoText,
              motion: validMotions.has(String(rawLogo.motion)) ? String(rawLogo.motion) : 'leftSweep',
              scale: Number(clamp(rawLogo.scale, 0.45, 1.15, 0.72).toFixed(2)),
              corner: validCorners.has(String(rawLogo.corner)) ? String(rawLogo.corner) : 'topRight',
              sheenEnabled: rawLogo.sheenEnabled !== false,
              glassBackdrop: rawLogo.glassBackdrop !== false,
            }
          : null;

      const rawMusic = (raw.music ?? {}) as Record<string, unknown>;
      const music =
        rawMusic.enabled && validMusic.has(String(rawMusic.kind))
          ? {
              enabled: true,
              kind: String(rawMusic.kind),
              volume: Number(clamp(rawMusic.volume, 0.16, 0.3, 0.22).toFixed(2)),
            }
          : null;

      const chosenFilter = validFilters.has(String(raw.filterPreset)) ? String(raw.filterPreset) : 'cinematic';

      res.json({
        plan: {
          summary: typeof raw.summary === 'string' && raw.summary.trim()
            ? raw.summary.trim().slice(0, 240)
            : 'تم تصميم وتعديل الفيديو بأسلوب احترافي متناسق.',
          aspectRatio: nextAspect,
          filterPreset: chosenFilter,
          speed: Number(clamp(raw.speed, 0.75, 1.5, 1).toFixed(2)),
          transitionIn: validTransitions.has(String(raw.transitionIn)) ? String(raw.transitionIn) : 'fade',
          adjustments: {
            brightness: Math.round(clamp(rawAdj.brightness, -10, 14, 2)),
            contrast: Math.round(clamp(rawAdj.contrast, -6, 20, 8)),
            saturation: chosenFilter === 'bw' ? -100 : Math.round(clamp(rawAdj.saturation, -24, 24, 4)),
            vignette: Math.round(clamp(rawAdj.vignette, 0, 28, 12)),
          },
          effects,
          textOverlay,
          logoMotion,
          music,
        },
      });
    } catch (err) {
      console.error('AI director error:', err);
      const mapped = getArabicApiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Maqas Video Studio listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
