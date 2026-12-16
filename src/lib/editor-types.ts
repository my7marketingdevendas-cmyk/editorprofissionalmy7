export type VideoPattern = "pneu" | "plaquinha";

export type VideoStatus =
  | "queued"
  | "analyzing"
  | "ready"
  | "rendering"
  | "rendered"
  | "approved"
  | "error";

export interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
  frameRate: number;
  codec: string;
}

export interface SpeechAnalysis {
  /** Início detectado da fala, sem a margem de proteção do corte. */
  speechStart: number;
  /** Fim detectado da fala, sem a margem de proteção do corte. */
  speechEnd: number;
  cutIn: number;
  cutOut: number;
  confidence: number;
  frameDuration: number;
  duration: number;
  activity: boolean[];
}

export interface LocationInfo {
  city: string;
  state: string;
  start: number;
  end: number;
  transcript: string;
}

export interface PriceEntry {
  id: string;
  product: string;
  value: string;
  offsetMs: number;
}

export interface EditorVideo {
  id: string;
  file: File;
  name: string;
  size: number;
  status: VideoStatus;
  progress: number;
  thumbnailUrl?: string;
  metadata?: VideoMetadata;
  speech?: SpeechAnalysis;
  pattern: VideoPattern | null;
  patternConfidence: number;
  cutIn: number;
  cutOut: number;
  syncOffsetMs: number;
  prices: PriceEntry[];
  location?: LocationInfo | null;
  transcript?: string;
  transcriptionPending?: boolean;
  presenterReviewRequired?: boolean;
  presenterReason?: string;
  outputBlob?: Blob | undefined;
  outputUrl?: string | undefined;
  outputName?: string | undefined;
  approved: boolean;
  error?: string | undefined;
}

export interface OverlayEvent {
  kind: "title" | "price" | "cta" | "location";
  sourceStart: number;
  sourceEnd: number;
  outputStart: number;
  outputEnd: number;
  priceId?: string;
}

export interface PatternGuess {
  pattern: VideoPattern | null;
  confidence: number;
  yellowRatio: number;
}
