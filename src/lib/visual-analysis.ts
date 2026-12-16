import type { PatternGuess } from "./editor-types";

/**
 * Medição visual convencional: as plaquinhas ocupam uma área amarela muito
 * maior que os pequenos detalhes amarelos presentes nas gravações com pneu.
 * Resultados ambíguos ficam sem padrão e exigem uma confirmação rápida.
 */
export async function analyzeVideoPattern(thumbnail: Blob): Promise<PatternGuess> {
  const bitmap = await createImageBitmap(thumbnail);
  try {
    const width = 180;
    const height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Não foi possível analisar o quadro do vídeo.");
    context.drawImage(bitmap, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    let yellow = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const red = pixels[index] ?? 0;
      const green = pixels[index + 1] ?? 0;
      const blue = pixels[index + 2] ?? 0;
      if (red > 135 && green > 100 && blue < 125 && red > blue * 1.5 && green > blue * 1.25) {
        yellow += 1;
      }
    }
    const yellowRatio = yellow / (width * height);
    if (yellowRatio >= 0.035) {
      return {
        pattern: "plaquinha",
        confidence: Math.min(0.99, 0.65 + yellowRatio * 4),
        yellowRatio,
      };
    }
    if (yellowRatio <= 0.015) {
      return {
        pattern: "pneu",
        confidence: Math.min(0.97, 0.72 + (0.015 - yellowRatio) * 15),
        yellowRatio,
      };
    }
    return { pattern: null, confidence: 0.4, yellowRatio };
  } finally {
    bitmap.close();
  }
}
