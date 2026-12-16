import type { EditorVideo } from "./editor-types";

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadBatch(videos: EditorVideo[]) {
  const completed = videos.filter((video) => video.outputBlob && video.outputName);
  if (completed.length === 0) throw new Error("Nenhum vídeo editado está pronto para download.");
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const video of completed) {
    if (video.outputBlob && video.outputName) zip.file(video.outputName, video.outputBlob);
  }
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
  const date = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `MY7_lote_${date}.zip`);
}
