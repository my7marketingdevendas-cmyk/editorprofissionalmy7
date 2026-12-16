import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";
import coreURL from "@ffmpeg/core?url";
import wasmURL from "@ffmpeg/core/wasm?url";
import overlayAsset from "../assets/pneu-elementos.mov.asset.json";
import matteAsset from "../assets/pneu-elementos-matte-v6.mp4.asset.json";
import musicAsset from "../assets/hard-rock-capcut.m4a.asset.json";
import pinAsset from "../assets/location-pin.png.asset.json";
import type { EditorVideo, VideoMetadata } from "./editor-types";
import { buildTimeline } from "./timeline";

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let progressHandler: ((progress: number) => void) | null = null;
let logLines: string[] = [];
let fileCounter = 0;

async function engine(): Promise<FFmpeg> {
  if (instance) return instance;
  if (loading) return loading;
  loading = (async () => {
    const ffmpeg = new FFmpeg();
    ffmpeg.on("progress", ({ progress }) => {
      if (progressHandler && Number.isFinite(progress)) progressHandler(Math.max(0, Math.min(1, progress)));
    });
    ffmpeg.on("log", ({ message }) => {
      logLines = [...logLines.slice(-39), message];
    });
    await ffmpeg.load({ coreURL, wasmURL });
    instance = ffmpeg;
    return ffmpeg;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

function binary(data: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (typeof data === "string") throw new Error("O motor retornou texto quando um arquivo binário era esperado.");
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

async function remove(ffmpeg: FFmpeg, names: string[]) {
  await Promise.all(names.map(async (name) => {
    try {
      await ffmpeg.deleteFile(name);
    } catch {
      // O arquivo pode não ter sido criado quando uma etapa falhou.
    }
  }));
}

async function probe(ffmpeg: FFmpeg, input: string): Promise<VideoMetadata> {
  logLines = [];
  // O FFprobe do core single-thread falha em alguns navegadores. A leitura de
  // zero quadros produz os mesmos metadados reais no log sem decodificar o vídeo.
  await ffmpeg.exec(["-i", input, "-frames:v", "0", "-f", "null", "-"]);
  const logs = logLines.join("\n");
  const durationMatch = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(logs);
  const videoLine = /Video:[^\n]+/.exec(logs)?.[0];
  const dimensions = videoLine ? /\b(\d{2,5})x(\d{2,5})\b/.exec(videoLine) : null;
  if (!durationMatch || !videoLine || !dimensions) {
    console.error("Metadados recebidos", logs);
    throw new Error("Não foi possível ler os metadados deste vídeo.");
  }
  const duration = Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3]);
  const sourceWidth = Number(dimensions[1]);
  const sourceHeight = Number(dimensions[2]);
  if (!Number.isFinite(duration) || sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("O arquivo não contém um vídeo válido.");
  }
  const fpsMatch = /\b([\d.]+)\s+fps\b/.exec(videoLine);
  const codecMatch = /Video:\s*([a-z0-9]+)/i.exec(videoLine);
  const rotation = Number(/rotate\s*:\s*(-?\d+)/.exec(logs)?.[1] ?? 0);
  const rotated = Math.abs(rotation) % 180 === 90;
  return {
    duration,
    width: rotated ? sourceHeight : sourceWidth,
    height: rotated ? sourceWidth : sourceHeight,
    frameRate: fpsMatch?.[1] ? Number(fpsMatch[1]) : 30,
    codec: codecMatch?.[1]?.toLowerCase() ?? "desconhecido",
  };
}

export interface AnalyzedMedia {
  metadata: VideoMetadata;
  thumbnail: Blob;
  audioData: Uint8Array;
  audioBlob: Blob;
  presenterSheet: Blob;
}

export async function analyzeMedia(file: File, onProgress: (progress: number) => void): Promise<AnalyzedMedia> {
  const ffmpeg = await engine();
  fileCounter += 1;
  const extension = file.name.split(".").pop()?.toLowerCase() === "mov" ? "mov" : "mp4";
  const input = `analysis-${fileCounter}.${extension}`;
  const thumbnail = `thumb-${fileCounter}.jpg`;
  const audio = `speech-${fileCounter}.wav`;
  const sheet = `presenter-${fileCounter}.jpg`;
  const names = [input, thumbnail, audio, sheet];
  try {
    onProgress(0.05);
    await ffmpeg.writeFile(input, await fetchFile(file));
    const metadata = await probe(ffmpeg, input);
    onProgress(0.2);
    let code = await ffmpeg.exec([
      "-ss", (metadata.duration * 0.35).toFixed(3), "-i", input,
      "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "3", thumbnail,
    ]);
    if (code !== 0) throw new Error("Não foi possível extrair um quadro para identificar o padrão.");
    code = await ffmpeg.exec([
      "-i", input, "-vf", `fps=${12 / metadata.duration},scale=180:-2,tile=4x3`,
      "-frames:v", "1", "-q:v", "4", sheet,
    ]);
    if (code !== 0) throw new Error("Não foi possível extrair os quadros do apresentador.");
    onProgress(0.45);
    code = await ffmpeg.exec([
      "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", audio,
    ]);
    if (code !== 0) throw new Error("Não foi possível extrair o áudio para detectar a fala.");
    onProgress(0.85);
    const thumbnailData = binary(await ffmpeg.readFile(thumbnail));
    const audioData = binary(await ffmpeg.readFile(audio));
    onProgress(1);
    return {
      metadata,
      thumbnail: new Blob([thumbnailData], { type: "image/jpeg" }),
      audioData,
      audioBlob: new Blob([audioData], { type: "audio/wav" }),
      presenterSheet: new Blob([binary(await ffmpeg.readFile(sheet))], { type: "image/jpeg" }),
    };
  } catch (error) {
    console.error("Detalhes do FFmpeg", logLines.join("\n"));
    throw error;
  } finally {
    await remove(ffmpeg, names);
  }
}

function seconds(value: number): string {
  return Math.max(0, value).toFixed(3);
}

async function locationPng(city: string, state: string, width: number, height: number): Promise<Uint8Array> {
  const response = await fetch(pinAsset.url);
  if (!response.ok) throw new Error("Não foi possível carregar o ícone original de localização.");
  const pin = await createImageBitmap(await response.blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível montar a indicação de localização.");
    const scale = width / 1080;
    const label = `${city.toLocaleUpperCase("pt-BR")} - ${state.toLocaleUpperCase("pt-BR")}`;
    context.font = `900 ${Math.round(32 * scale)}px Inter, sans-serif`;
    context.textBaseline = "alphabetic";
    const pinWidth = 78 * scale;
    const pinHeight = 124 * scale;
    const gap = 10 * scale;
    const textWidth = context.measureText(label).width;
    const startX = (width - pinWidth - gap - textWidth) / 2;
    const pinY = height * 0.805;
    context.shadowColor = "rgba(0,0,0,0.65)";
    context.shadowBlur = 5 * scale;
    context.drawImage(pin, startX, pinY, pinWidth, pinHeight);
    context.fillStyle = "white";
    context.fillText(label, startX + pinWidth + gap, pinY + 92 * scale);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Falha ao gerar a localização.")), "image/png");
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    pin.close();
  }
}

function outputName(original: string): string {
  const stem = original.replace(/\.[^.]+$/, "");
  return `${stem}_editado.mp4`;
}

export async function renderVideo(video: EditorVideo, onProgress: (progress: number) => void): Promise<{ blob: Blob; name: string }> {
  const events = buildTimeline(video);
  const metadata = video.metadata;
  if (!metadata) throw new Error("Os metadados do vídeo estão ausentes.");
  const ffmpeg = await engine();
  fileCounter += 1;
  const input = `render-${fileCounter}.mp4`;
  const output = `edited-${fileCounter}.mp4`;
  const overlay = "brand-overlay.mov";
  const matte = "brand-matte.mp4";
  const music = "brand-music.m4a";
  const location = "location.png";
  const names = [input, output, overlay, matte, music, location];
  progressHandler = onProgress;
  try {
    await ffmpeg.writeFile(input, await fetchFile(video.file));
    const isPneu = video.pattern === "pneu";
    const args = ["-i", input];
    if (isPneu) {
      await Promise.all([
        ffmpeg.writeFile(overlay, await fetchFile(overlayAsset.url)),
        ffmpeg.writeFile(matte, await fetchFile(matteAsset.url)),
        ffmpeg.writeFile(music, await fetchFile(musicAsset.url)),
      ]);
      args.push("-i", overlay, "-i", matte, "-i", music);
    } else if (video.location) {
      await ffmpeg.writeFile(location, await locationPng(
        video.location.city,
        video.location.state,
        metadata.width,
        metadata.height,
      ));
      args.push("-loop", "1", "-framerate", "30", "-i", location);
    }
    const duration = video.cutOut - video.cutIn;
    const filters = [`[0:v]trim=start=${seconds(video.cutIn)}:end=${seconds(video.cutOut)},setpts=PTS-STARTPTS,format=yuv420p[base]`];
    let current = "base";
    if (isPneu) {
      filters.push(`[1:v]split=${events.length}${events.map((_, index) => `[rgb${index}]`).join("")}`);
      filters.push(`[2:v]split=${events.length}${events.map((_, index) => `[alpha${index}]`).join("")}`);
      events.forEach((event, index) => {
        filters.push(`[rgb${index}]trim=start=${seconds(event.sourceStart)}:end=${seconds(event.sourceEnd)},setpts=PTS-STARTPTS,scale=${metadata.width}:${metadata.height},format=rgba[color${index}]`);
        filters.push(`[alpha${index}]trim=start=${seconds(event.sourceStart)}:end=${seconds(event.sourceEnd)},setpts=PTS-STARTPTS,scale=${metadata.width}:${metadata.height},format=gray[mask${index}]`);
        filters.push(`[color${index}][mask${index}]alphamerge,setpts=PTS-STARTPTS+${seconds(event.outputStart)}/TB[overlay${index}]`);
        filters.push(`[${current}][overlay${index}]overlay=0:0:eof_action=pass[video${index}]`);
        current = `video${index}`;
      });
      filters.push(`[0:a]atrim=start=${seconds(video.cutIn)}:end=${seconds(video.cutOut)},asetpts=PTS-STARTPTS,volume=1.45[voice]`);
      filters.push(`[3:a]atrim=start=4.145:duration=${seconds(duration)},asetpts=PTS-STARTPTS,volume=0.20[musicbed]`);
      filters.push("[voice][musicbed]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=false[aout]");
    } else {
      const event = events[0];
      if (!event) throw new Error("A localização não tem um trecho válido na linha do tempo.");
      filters.push(`[${current}][1:v]overlay=0:0:eof_action=pass:enable='between(t,${seconds(event.outputStart)},${seconds(event.outputEnd)})'[locationvideo]`);
      current = "locationvideo";
      filters.push(`[0:a]atrim=start=${seconds(video.cutIn)}:end=${seconds(video.cutOut)},asetpts=PTS-STARTPTS[aout]`);
    }
    args.push(
      "-filter_complex", filters.join(";"),
      "-map", `[${current}]`, "-map", "[aout]",
      "-t", seconds(duration), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output,
    );
    const code = await ffmpeg.exec(args);
    if (code !== 0) {
      console.error("Detalhes da renderização", logLines.join("\n"));
      throw new Error("O motor não conseguiu renderizar este vídeo. Revise os cortes e tente novamente.");
    }
    const data = binary(await ffmpeg.readFile(output));
    onProgress(1);
    return { blob: new Blob([data], { type: "video/mp4" }), name: outputName(video.name) };
  } finally {
    progressHandler = null;
    await remove(ffmpeg, names);
  }
}

export function disposeEngine() {
  if (instance) instance.terminate();
  instance = null;
  loading = null;
  progressHandler = null;
  logLines = [];
}
