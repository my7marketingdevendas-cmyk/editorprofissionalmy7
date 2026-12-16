import type { EditorVideo, OverlayEvent, PriceEntry, SpeechAnalysis } from "./editor-types";
import {
  REFERENCE_SPEECH_END,
  REFERENCE_SPEECH_RUNS,
  REFERENCE_SPEECH_START,
} from "./reference-speech";

const STEP = 0.05;
const REFERENCE_DURATION = REFERENCE_SPEECH_END - REFERENCE_SPEECH_START;

interface SourceEvent {
  kind: "title" | "price" | "cta";
  sourceStart: number;
  sourceEnd: number;
  /** Instante da fala no bruto de referência que ancora este elemento. */
  voiceAnchor: number;
}

const TITLE: SourceEvent = { kind: "title", sourceStart: 1.8, sourceEnd: 3.567, voiceAnchor: 2.86 };
const CTA: SourceEvent = { kind: "cta", sourceStart: 16.367, sourceEnd: 20.833, voiceAnchor: 18.38 };
const PRICE_EVENTS = [
  { kind: "price" as const, sourceStart: 4.867, sourceEnd: 6.8, voiceAnchor: 5.92, aro: 13, cents: 22900 },
  { kind: "price" as const, sourceStart: 7.733, sourceEnd: 9.467, voiceAnchor: 8.7, aro: 14, cents: 24900 },
  { kind: "price" as const, sourceStart: 9.8, sourceEnd: 12.267, voiceAnchor: 10.78, aro: 15, cents: 26900 },
  { kind: "price" as const, sourceStart: 12.633, sourceEnd: 15.033, voiceAnchor: 13.58, aro: 16, cents: 30900 },
];

function referenceActivity(): boolean[] {
  const count = Math.ceil(REFERENCE_DURATION / STEP);
  const frames = new Array<boolean>(count).fill(false);
  for (const [start, end] of REFERENCE_SPEECH_RUNS) {
    const first = Math.max(0, Math.floor((start - REFERENCE_SPEECH_START) / STEP));
    const last = Math.min(count - 1, Math.ceil((end - REFERENCE_SPEECH_START) / STEP));
    for (let index = first; index <= last; index += 1) frames[index] = true;
  }
  return frames;
}

function targetActivity(speech: SpeechAnalysis): boolean[] {
  const count = Math.max(1, Math.ceil((speech.speechEnd - speech.speechStart) / STEP));
  const frames = new Array<boolean>(count).fill(false);
  for (let index = 0; index < count; index += 1) {
    const start = speech.speechStart + index * STEP;
    const end = start + STEP;
    const first = Math.max(0, Math.floor(start / speech.frameDuration));
    const last = Math.min(speech.activity.length - 1, Math.ceil(end / speech.frameDuration));
    for (let frame = first; frame < last; frame += 1) {
      if (speech.activity[frame]) {
        frames[index] = true;
        break;
      }
    }
  }
  return frames;
}

/**
 * Alinhamento temporal dinâmico (DTW) entre a atividade vocal da referência e
 * do novo vídeo. Assim, falas mais lentas não recebem apenas tempos fixos.
 */
function voiceWarp(reference: boolean[], target: boolean[]): number[] {
  const rows = reference.length;
  const columns = target.length;
  if (rows === 0 || columns === 0) return reference.map((_, index) => index * STEP);
  const stride = columns + 1;
  const costs = new Float64Array((rows + 1) * stride).fill(Number.POSITIVE_INFINITY);
  costs[0] = 0;
  for (let row = 1; row <= rows; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const current = row * stride + column;
      const diagonal = costs[current - stride - 1] ?? Number.POSITIVE_INFINITY;
      const vertical = (costs[current - stride] ?? Number.POSITIVE_INFINITY) + 0.12;
      const horizontal = (costs[current - 1] ?? Number.POSITIVE_INFINITY) + 0.12;
      const speechCost = reference[row - 1] === target[column - 1] ? 0 : 1;
      costs[current] = speechCost + Math.min(diagonal, vertical, horizontal);
    }
  }
  const mapping = new Array<number>(rows).fill(0);
  const sums = new Float64Array(rows);
  const counts = new Uint32Array(rows);
  let row = rows;
  let column = columns;
  while (row > 0 && column > 0) {
    sums[row - 1] = (sums[row - 1] ?? 0) + column - 1;
    counts[row - 1] = (counts[row - 1] ?? 0) + 1;
    const current = row * stride + column;
    const diagonal = costs[current - stride - 1] ?? Number.POSITIVE_INFINITY;
    const vertical = costs[current - stride] ?? Number.POSITIVE_INFINITY;
    const horizontal = costs[current - 1] ?? Number.POSITIVE_INFINITY;
    if (diagonal <= vertical && diagonal <= horizontal) {
      row -= 1;
      column -= 1;
    } else if (vertical <= horizontal) row -= 1;
    else column -= 1;
  }
  let previous = 0;
  for (let index = 0; index < rows; index += 1) {
    const count = counts[index] ?? 0;
    const value = count > 0 ? (sums[index] ?? 0) / count : previous;
    mapping[index] = value;
    previous = value;
  }
  return mapping;
}

function mappedVoiceTime(source: SourceEvent, mapping: number[], speech: SpeechAnalysis): number {
  const relative = source.voiceAnchor - REFERENCE_SPEECH_START;
  const frame = Math.max(0, Math.min(mapping.length - 1, Math.round(relative / STEP)));
  return speech.speechStart + (mapping[frame] ?? 0) * STEP;
}

function priceCents(value: string): number {
  const normalized = value.trim().replace(/r\$\s?/gi, "").replace(/\s/g, "");
  const number = Number.parseFloat(normalized.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(number) ? Math.round(number * 100) : -1;
}

function priceAro(product: string): number | null {
  const explicit = product.match(/aro\s*(\d{2})/i) ?? product.match(/\br\s*(\d{2})\b/i);
  if (explicit?.[1]) return Number.parseInt(explicit[1], 10);
  const matches = [...product.matchAll(/\b(\d{2})\b/g)];
  const last = matches.at(-1)?.[1];
  return last ? Number.parseInt(last, 10) : null;
}

function eventForPrice(price: PriceEntry) {
  const cents = priceCents(price.value);
  const aro = priceAro(price.product);
  return PRICE_EVENTS.find((event) => event.cents === cents && (aro === null || event.aro === aro));
}

function clampEvent(event: OverlayEvent, duration: number): OverlayEvent {
  const outputStart = Math.max(0, Math.min(duration - 0.05, event.outputStart));
  const originalDuration = event.sourceEnd - event.sourceStart;
  return {
    ...event,
    outputStart,
    outputEnd: Math.min(duration, outputStart + originalDuration),
  };
}

export function buildTimeline(video: EditorVideo): OverlayEvent[] {
  const { speech, metadata } = video;
  if (!speech || !metadata) throw new Error("Analise o vídeo antes de montar a linha do tempo.");
  if (!video.pattern) throw new Error("Confirme se o vídeo é com pneu ou somente com plaquinha.");
  if (video.cutOut <= video.cutIn + 0.1) throw new Error("O corte final precisa ser maior que o inicial.");
  const duration = video.cutOut - video.cutIn;
  if (video.pattern === "plaquinha") {
    if (!video.location?.city.trim() || !video.location.state.trim()) {
      throw new Error("Confirme a cidade e o estado falados antes de editar a plaquinha.");
    }
    const outputStart = Math.max(0, video.location.start - video.cutIn + video.syncOffsetMs / 1000);
    const outputEnd = Math.min(duration, video.location.end - video.cutIn + video.syncOffsetMs / 1000);
    if (!Number.isFinite(outputStart) || !Number.isFinite(outputEnd) || outputEnd <= outputStart) {
      throw new Error("Confirme a entrada e a saída da localização dentro dos cortes do vídeo.");
    }
    return [{
      kind: "location",
      sourceStart: 0,
      sourceEnd: duration,
      outputStart,
      outputEnd,
    }];
  }
  const mapping = voiceWarp(referenceActivity(), targetActivity(speech));
  const globalOffset = video.syncOffsetMs / 1000;
  const events: OverlayEvent[] = [TITLE, CTA].map((source) => {
    const outputStart = mappedVoiceTime(source, mapping, speech) - video.cutIn
      + source.sourceStart - (source.voiceAnchor - REFERENCE_SPEECH_START) + globalOffset;
    return clampEvent({
      kind: source.kind,
      sourceStart: source.sourceStart,
      sourceEnd: source.sourceEnd,
      outputStart,
      outputEnd: outputStart + source.sourceEnd - source.sourceStart,
    }, duration);
  });
  for (const price of video.prices) {
    if (!price.product.trim() && !price.value.trim()) continue;
    const source = eventForPrice(price);
    if (!source) {
      throw new Error(`O elemento original recebido não contém “${price.product || "produto"} ${price.value || "sem valor"}”. Envie a fonte original para criar novos preços com fidelidade.`);
    }
    const outputStart = mappedVoiceTime(source, mapping, speech) - video.cutIn
      + source.sourceStart - (source.voiceAnchor - REFERENCE_SPEECH_START)
      + globalOffset + price.offsetMs / 1000;
    events.push(clampEvent({
      kind: "price",
      sourceStart: source.sourceStart,
      sourceEnd: source.sourceEnd,
      outputStart,
      outputEnd: outputStart + source.sourceEnd - source.sourceStart,
      priceId: price.id,
    }, duration));
  }
  return events.sort((a, b) => a.outputStart - b.outputStart);
}
