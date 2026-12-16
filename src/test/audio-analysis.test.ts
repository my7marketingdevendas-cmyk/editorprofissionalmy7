import { describe, expect, it } from "vitest";
import { analyzeSpeechWav } from "../lib/audio-analysis";

function wave(duration: number, voiced: Array<readonly [number, number, number?]>): Uint8Array {
  const sampleRate = 16000;
  const count = Math.floor(duration * sampleRate);
  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
  };
  text(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index += 1) {
    const time = index / sampleRate;
    const segment = voiced.find(([start, end]) => time >= start && time < end);
    const amplitude = segment ? (segment[2] ?? 0.35) : 0.0005;
    const sample = Math.round(Math.sin(index * 0.07) * amplitude * 32767);
    view.setInt16(44 + index * 2, sample, true);
  }
  return bytes;
}

describe("Detecção de atividade vocal", () => {
  it("define somente os dois cortes externos e preserva a pausa natural", () => {
    const result = analyzeSpeechWav(wave(3, [[0.3, 0.9], [1.4, 2.2]]));
    expect(result.speechStart).toBeCloseTo(0.3, 1);
    expect(result.speechEnd).toBeCloseTo(2.2, 1);
    expect(result.cutIn).toBeLessThan(0.3);
    expect(result.cutOut).toBeGreaterThan(2.2);
    expect(result.activity[55]).toBe(false);
    expect(result.activity[25]).toBe(true);
    expect(result.activity[80]).toBe(true);
  });

  it("não inventa cortes quando não existe fala suficiente", () => {
    expect(() => analyzeSpeechWav(wave(2, []))).toThrow("Não encontrei fala suficiente");
  });

  it("ignora terceiros falando baixo ao fundo antes e depois do apresentador", () => {
    const result = analyzeSpeechWav(wave(8, [[0.4, 1.4, 0.02], [3, 4.2], [4.6, 6], [7, 7.6, 0.02]]));
    expect(result.speechStart).toBeCloseTo(3, 1);
    expect(result.speechEnd).toBeCloseTo(6, 1);
    expect(result.cutIn).toBeGreaterThan(2.7);
    expect(result.cutOut).toBeLessThan(6.5);
  });

  it("ignora um som curto e isolado longe da fala principal", () => {
    const result = analyzeSpeechWav(wave(7, [[0.3, 0.55], [3, 4], [4.4, 5.5]]));
    expect(result.speechStart).toBeCloseTo(3, 1);
    expect(result.speechEnd).toBeCloseTo(5.5, 1);
  });

  it("não corta a pausa natural entre duas falas do apresentador", () => {
    const result = analyzeSpeechWav(wave(8, [[1, 2], [3.2, 4.5], [5.5, 6.5]]));
    expect(result.speechStart).toBeCloseTo(1, 1);
    expect(result.speechEnd).toBeCloseTo(6.5, 1);
  });
});
