import { createServerFn } from "@tanstack/react-start";
import { GatewayError, transcribeAudioStream } from "@lovable.dev/ai-gateway";
import { locationFromTranscript, type TranscriptSegment } from "./location";

export const transcribeLocation = createServerFn({ method: "POST" })
  .inputValidator((data) => {
    if (!(data instanceof FormData)) throw new Error("Envie o áudio extraído do vídeo.");
    const audio = data.get("audio");
    if (!(audio instanceof File) || audio.size < 1000) throw new Error("O áudio está vazio ou incompleto.");
    if (audio.size > 12 * 1024 * 1024) throw new Error("O áudio excede o limite de 12 MB para transcrição.");
    return { audio };
  })
  .handler(async ({ data }) => {
    try {
      const stream = await transcribeAudioStream({
        model: "openai/gpt-transcribe",
        file: data.audio,
        language: "pt",
        response_format: "json",
        prompt: "Comercial de pneus em português do Brasil. Transcreva literalmente, com atenção especial a cidades e estados.",
      });
      let transcript = "";
      const segments: TranscriptSegment[] = [];
      for await (const event of stream) {
        if ("error" in event) {
          const detail = event.error;
          const message = typeof detail === "object" && detail !== null && "message" in detail && typeof detail.message === "string"
            ? detail.message
            : "O serviço de transcrição retornou um erro.";
          throw new Error(message);
        }
        if (event.type === "transcript.text.delta") transcript += event.delta;
        if (event.type === "transcript.text.done" && !transcript) transcript = event.text;
        if (event.type === "transcript.text.segment") {
          segments.push({ start: event.start, end: event.end, text: event.text });
        }
      }
      if (!transcript.trim()) return { location: null, transcript: "", error: "A transcrição não encontrou fala no áudio." };
      return { location: locationFromTranscript(transcript, segments), transcript, error: null };
    } catch (error) {
      if (error instanceof GatewayError) {
        console.error("Falha na transcrição", { code: error.code, ids: error.ids, httpStatus: error.httpStatus });
      } else console.error("Falha inesperada na transcrição", error);
      return {
        location: null,
        transcript: "",
        error: "Não foi possível transcrever agora. Confirme cidade e estado manualmente antes de editar.",
      };
    }
  });
