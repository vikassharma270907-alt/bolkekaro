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
