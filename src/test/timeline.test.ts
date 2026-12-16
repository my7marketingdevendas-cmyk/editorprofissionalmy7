import { describe, expect, it } from "vitest";
import { buildTimeline } from "../lib/timeline";
import { REFERENCE_SPEECH_END, REFERENCE_SPEECH_RUNS, REFERENCE_SPEECH_START } from "../lib/reference-speech";
import type { EditorVideo, SpeechAnalysis } from "../lib/editor-types";

function shiftedSpeech(shift: number): SpeechAnalysis {
  const frameDuration = 0.02;
  const speechStart = REFERENCE_SPEECH_START + shift;
  const speechEnd = REFERENCE_SPEECH_END + shift;
  const duration = speechEnd + 0.5;
  const activity = new Array<boolean>(Math.ceil(duration / frameDuration)).fill(false);
  for (const [start, end] of REFERENCE_SPEECH_RUNS) {
    const first = Math.floor((start + shift) / frameDuration);
    const last = Math.min(activity.length - 1, Math.ceil((end + shift) / frameDuration));
    for (let index = first; index < last; index += 1) activity[index] = true;
  }
  return {
    speechStart, speechEnd, cutIn: Math.max(0, speechStart - 0.12), cutOut: speechEnd + 0.18,
    confidence: 0.9, frameDuration, duration, activity,
  };
}

function videoWithSpeech(speech: SpeechAnalysis): EditorVideo {
  return {
    id: "teste", file: new File(["video"], "teste.mov"), name: "teste.mov", size: 100,
    status: "ready", progress: 0, pattern: "pneu", patternConfidence: 0.9,
    cutIn: speech.cutIn, cutOut: speech.cutOut, syncOffsetMs: 0, prices: [], approved: false,
    speech,
    metadata: { duration: speech.duration, width: 1080, height: 1920, frameRate: 30, codec: "hevc" },
  };
}

describe("Linha do tempo sincronizada", () => {
  it("mostra a localização somente no trecho falado, descontando o corte e aplicando o ajuste", () => {
    const video = videoWithSpeech(shiftedSpeech(0));
    video.pattern = "plaquinha";
    video.cutIn = 1;
    video.syncOffsetMs = 200;
    video.location = { city: "Fortaleza", state: "CE", start: 2.4, end: 4.1, transcript: "Fortaleza, Ceará" };
    const event = buildTimeline(video)[0];
    expect(event?.kind).toBe("location");
    expect(event?.outputStart).toBeCloseTo(1.6, 6);
    expect(event?.outputEnd).toBeCloseTo(3.3, 6);
  });

  it("recusa a localização sem estado confirmado", () => {
    const video = videoWithSpeech(shiftedSpeech(0));
    video.pattern = "plaquinha";
    video.location = { city: "Londrina", state: "", start: 1, end: 2, transcript: "Alô, Londrina!" };
    expect(() => buildTimeline(video)).toThrow("cidade e o estado");
  });

  it("recusa localização fora do intervalo exportado", () => {
    const video = videoWithSpeech(shiftedSpeech(0));
    video.pattern = "plaquinha";
    video.location = { city: "Fortaleza", state: "CE", start: 100, end: 101, transcript: "Fortaleza, Ceará" };
    expect(() => buildTimeline(video)).toThrow("entrada e a saída");
  });
  it("desloca os elementos quando a mesma fala começa mais tarde", () => {
    const baseVideo = videoWithSpeech(shiftedSpeech(0));
    const shiftedVideo = videoWithSpeech(shiftedSpeech(2));
    shiftedVideo.cutIn = baseVideo.cutIn;
    shiftedVideo.cutOut = baseVideo.cutOut + 2;
    const base = buildTimeline(baseVideo);
    const shifted = buildTimeline(shiftedVideo);
    expect(base[0]?.kind).toBe("title");
    expect((shifted[0]?.outputStart ?? 0) - (base[0]?.outputStart ?? 0)).toBeCloseTo(2, 1);
  });

  it("não insere preços quando os campos estão vazios", () => {
    const events = buildTimeline(videoWithSpeech(shiftedSpeech(0)));
    expect(events.map((event) => event.kind)).toEqual(["title", "cta"]);
  });

  it("recusa um preço que não existe no elemento original", () => {
    const video = videoWithSpeech(shiftedSpeech(0));
    video.prices = [{ id: "novo", product: "Aro 17", value: "399,00", offsetMs: 0 }];
    expect(() => buildTimeline(video)).toThrow("fonte original");
  });
});
