import type { SpeechAnalysis } from "./editor-types";

const FRAME_SECONDS = 0.02;
const SAMPLE_RATE = 16000;
const FRAME_SAMPLES = SAMPLE_RATE * FRAME_SECONDS;
const CUT_PREROLL = 0.12;
const CUT_POSTROLL = 0.18;

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * fraction)));
  return sorted[index] ?? 0;
}

interface Run {
  start: number;
  end: number;
}

function runsFromActivity(activity: boolean[]): Run[] {
  const runs: Run[] = [];
  let start: number | null = null;
  activity.forEach((active, index) => {
    if (active && start === null) start = index;
    if (!active && start !== null) {
      runs.push({ start, end: index });
      start = null;
    }
  });
  if (start !== null) runs.push({ start, end: activity.length });
  return runs;
}

function pcmFromWave(data: Uint8Array): Int16Array {
  if (data.length < 44) throw new Error("O áudio extraído está vazio ou incompleto.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 12;
  let dataOffset = -1;
  let dataSize = 0;
  while (offset + 8 <= data.length) {
    const chunk = String.fromCharCode(
      data[offset] ?? 0,
      data[offset + 1] ?? 0,
      data[offset + 2] ?? 0,
      data[offset + 3] ?? 0,
    );
    const size = view.getUint32(offset + 4, true);
    if (chunk === "data") {
      dataOffset = offset + 8;
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataOffset < 0 || dataOffset + dataSize > data.length) {
    throw new Error("Não foi possível ler as amostras de áudio do vídeo.");
  }
  const samples = new Int16Array(Math.floor(dataSize / 2));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = view.getInt16(dataOffset + index * 2, true);
  }
  return samples;
}

export function analyzeSpeechWav(data: Uint8Array): SpeechAnalysis {
  const samples = pcmFromWave(data);
  if (samples.length < FRAME_SAMPLES * 6) {
    throw new Error("O vídeo é curto demais para detectar a fala com segurança.");
  }
  const frameCount = Math.floor(samples.length / FRAME_SAMPLES);
  const levels = new Array<number>(frameCount);
  for (let frame = 0; frame < frameCount; frame += 1) {
    let sumSquares = 0;
    const start = frame * FRAME_SAMPLES;
    for (let index = 0; index < FRAME_SAMPLES; index += 1) {
      const sample = (samples[start + index] ?? 0) / 32768;
      sumSquares += sample * sample;
    }
    const rms = Math.sqrt(sumSquares / FRAME_SAMPLES + 1e-12);
    levels[frame] = 20 * Math.log10(rms);
  }
  const noise = percentile(levels, 0.2);
  const peak = percentile(levels, 0.95);
  const threshold = Math.max(noise + 8, noise + (peak - noise) * 0.28);
  const activity = levels.map((level) => level > threshold);
  const rawRuns = runsFromActivity(activity);
  const merged: Run[] = [];
  for (const run of rawRuns) {
    const previous = merged.at(-1);
    if (previous && run.start - previous.end <= 10) previous.end = run.end;
    else merged.push({ ...run });
  }
  const sustained = merged.filter((run) => run.end - run.start >= 6);
  const first = sustained[0];
  const last = sustained.at(-1);
  if (!first || !last) {
    throw new Error("Não encontrei fala suficiente. Ajuste os dois cortes manualmente.");
  }
  const duration = samples.length / SAMPLE_RATE;
  const speechStart = first.start * FRAME_SECONDS;
  const speechEnd = last.end * FRAME_SECONDS;
  const dynamicRange = Math.max(0, peak - noise);
  const confidence = Math.max(0.35, Math.min(0.99, 0.45 + dynamicRange / 45));
  return {
    speechStart,
    speechEnd,
    cutIn: Math.max(0, speechStart - CUT_PREROLL),
    cutOut: Math.min(duration, speechEnd + CUT_POSTROLL),
    confidence,
    frameDuration: FRAME_SECONDS,
    duration,
    activity,
  };
}
