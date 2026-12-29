export type SarvamTranslateCode =
  | "hi-IN"
  | "en-IN"
  | "mr-IN"
  | "ta-IN"
  | "bn-IN"
  | "te-IN"
  | "gu-IN"
  | "kn-IN"
  | "ml-IN"
  | "pa-IN"
  | "od-IN";
export type SupportedLangCode = "en-HI" | SarvamTranslateCode;

export interface LanguageOption {
  code: SupportedLangCode;
  label: string;
  shortTag: string;
}

export interface PrismRoute {
  label: string;
  pct: number;
}

export interface LocalizedAction {
  step: string;
  why: string;
  draft: string;
  nudge: string;
}

export interface ActionPayload {
  id: string;
  source: "live" | "sample" | "cache";
  title: string;
  langTag: string;
  input: string;
  transcript: string;
  keyterms: string[];
  shouldDoNowPct: number;
  blockerType: string;
  prismRoutes: PrismRoute[];
  frictionBefore: number;
  frictionAfter: number;
  prismSummary: string;
  routeBadge: string;
  draftLabel: string;
  translations: Partial<Record<SupportedLangCode, LocalizedAction>> & {
    "en-HI": LocalizedAction;
  };
  audioBase64?: string;
  detectedLang?: string;
}

export interface TranscribeResponse {
  source: "live" | "cache";
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
  requestId?: string;
}

export interface SpeakResponse {
  source: "live" | "cache";
  audioBase64: string;
  mimeType: string;
  model: string;
  speaker: string;
}

export interface TranslateResponse {
  source: "live" | "cache";
  translatedStep: string;
  translatedWhy: string;
  translatedDraft: string;
  translatedNudge: string;
  targetLanguageCode: SarvamTranslateCode;
}

export interface DictateCorrectionItem {
  heard: string;
  wrote: string;
  source?: string;
}

export interface DictateResponse {
  source: "live";
  model: string;
  transcript: string;
  text: string;
  languageCode: string | null;
  corrections: DictateCorrectionItem[];
  degraded: string | null;
  requestId?: string;
}

export interface SimilarPatternMatch {
  id: string;
  title: string;
  starter: string;
  similarityPct: number;
}

export interface SimilarResponse {
  source: "live" | "sample" | "cache";
  model: string;
  topMatch: SimilarPatternMatch;
  matches: SimilarPatternMatch[];
}

export interface DocParseResponse {
  source: "live";
  model: string;
  jobId: string;
  pollToken?: string;
  status: "pending" | "running" | "completed" | "partially_completed" | "failed" | "rejected";
  extractedText?: string;
  pageCount?: number;
  message?: string;
}

export interface WinRecord {
  id: string;
  cardKey: string;
  excuseTitle: string;
  microStep: string;
  languageCode: string;
  source: "live" | "sample" | "cache";
  dayKey: string;
  completedAt: string;
}

export interface PresetRecord {
  id: string;
  title: string;
  excuseText: string;
  draftNote?: string;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  picture?: string | null;
}

export interface ShrinkResponse {
  source: "live" | "sample" | "cache";
  smallerStep: string;
  why: string;
  seconds: number;
}
