import type { SpeechAnalysis, VideoPattern } from "./editor-types";
import type { TranscriptSegment } from "./location";

export interface PresenterEvidence {
  speaker: string;
  confidence: number;
  visualMatch: boolean;
  complete: boolean;
  pattern: VideoPattern | null;
  reason: string;
}

/** Never accept energy alone as evidence of speaker identity. */
export function presenterCuts(base: SpeechAnalysis, segments: TranscriptSegment[], evidence: PresenterEvidence) {
  const selected = segments.filter((segment) => segment.speaker === evidence.speaker && segment.text.trim());
  const valid = selected.length > 0 && selected.every((segment) =>
    Number.isFinite(segment.start) && Number.isFinite(segment.end)
    && segment.start >= 0 && segment.end > segment.start && segment.end <= base.duration);
  const safe = valid && evidence.visualMatch && evidence.complete && evidence.confidence >= 0.9 && Boolean(evidence.speaker);
  if (!safe) return { speech: base, reviewRequired: true, reason: evidence.reason || "Não foi possível identificar o apresentador e os limites de sua fala com segurança." };
  const speechStart = Math.min(...selected.map((segment) => segment.start));
  const speechEnd = Math.max(...selected.map((segment) => segment.end));
  return {
    speech: { ...base, speechStart, speechEnd, cutIn: Math.max(0, speechStart - 0.12), cutOut: Math.min(base.duration, speechEnd + 0.18), confidence: evidence.confidence },
    reviewRequired: false,
    reason: "Apresentador identificado; somente dois cortes externos, com proteção das palavras.",
  };
}
