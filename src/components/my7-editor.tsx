import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertCircle,
  Check,
  CheckCheck,
  ChevronRight,
  CircleCheck,
  Clapperboard,
  Download,
  FileVideo,
  FolderArchive,
  LoaderCircle,
  MapPin,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import logoAsset from "../assets/my7-logo.png.asset.json";
import { analyzeSpeechWav } from "../lib/audio-analysis";
import { analyzeVideoPattern } from "../lib/visual-analysis";
import { transcribeLocation } from "../lib/location.functions";
import { downloadBatch, downloadBlob } from "../lib/downloads";
import { buildTimeline } from "../lib/timeline";
import type {
  EditorVideo,
  LocationInfo,
  OverlayEvent,
  PriceEntry,
  VideoPattern,
  VideoStatus,
} from "../lib/editor-types";

type EditorVideoPatch = Partial<Omit<EditorVideo, "outputBlob" | "outputUrl" | "outputName" | "error">> & {
  outputBlob?: Blob | undefined;
  outputUrl?: string | undefined;
  outputName?: string | undefined;
  error?: string | undefined;
};

const MAX_FILES = 10;
const STEPS = ["Importar", "Analisar", "Preços", "Editar", "Revisar", "Exportar"];

function id() {
  return crypto.randomUUID();
}

function formatTime(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(2)} s`;
}

function formatSize(value: number) {
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function statusLabel(status: VideoStatus) {
  const labels: Record<VideoStatus, string> = {
    queued: "Na fila",
    analyzing: "Analisando",
    ready: "Pronto para editar",
    rendering: "Editando",
    rendered: "Pronto para revisar",
    approved: "Aprovado",
    error: "Precisa de atenção",
  };
  return labels[status];
}

function StatusBadge({ status }: { status: VideoStatus }) {
  return (
    <span className={`status-badge status-${status}`}>
      {status === "analyzing" || status === "rendering" ? <LoaderCircle className="size-3 animate-spin" /> : null}
      {status === "approved" ? <Check className="size-3" /> : null}
      {statusLabel(status)}
    </span>
  );
}

function eventLabel(event: OverlayEvent) {
  if (event.kind === "title") return "PNEU NOVO";
  if (event.kind === "price") return "Preço";
  if (event.kind === "cta") return "Clique aqui";
  return "Localização";
}

function Timeline({ video }: { video: EditorVideo }) {
  const result = useMemo(() => {
    try {
      return { events: buildTimeline(video), error: null };
    } catch (error) {
      return { events: [], error: error instanceof Error ? error.message : "Não foi possível montar a linha do tempo." };
    }
  }, [video]);
  const duration = Math.max(0.1, video.cutOut - video.cutIn);
  return (
    <div className="timeline-block">
      <div className="section-heading compact">
        <div>
          <span className="eyebrow">LINHA DO TEMPO</span>
          <h3>Sincronizada pela atividade vocal</h3>
        </div>
        <span className="mono muted-text">{duration.toFixed(2)} s</span>
      </div>
      {result.error ? (
        <p className="inline-warning"><AlertCircle className="size-4" />{result.error}</p>
      ) : (
        <>
          <div className="timeline-track" aria-label="Eventos da edição">
            {result.events.map((event, index) => (
              <div
                key={`${event.kind}-${event.priceId ?? index}`}
                className={`timeline-event event-${event.kind}`}
                style={{
                  left: `${(event.outputStart / duration) * 100}%`,
                  width: `${Math.max(1.5, ((event.outputEnd - event.outputStart) / duration) * 100)}%`,
                }}
                title={`${eventLabel(event)}: ${event.outputStart.toFixed(3)} s`}
              />
            ))}
          </div>
          <div className="timeline-events-list">
            {result.events.map((event, index) => (
              <span key={`${event.kind}-label-${event.priceId ?? index}`}>
                <i className={`event-dot event-${event.kind}`} />
                {eventLabel(event)} <b>{event.outputStart.toFixed(3)} s</b>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

interface InspectorProps {
  video: EditorVideo;
  busy: boolean;
  onChange: (patch: EditorVideoPatch, invalidate?: boolean) => void;
  onRender: () => void;
  onApprove: () => void;
  onDownload: () => void;
}

function VideoInspector({ video, busy, onChange, onRender, onApprove, onDownload }: InspectorProps) {
  const canRender = !busy && !video.transcriptionPending && video.pattern !== null
    && (video.pattern !== "plaquinha" || Boolean(video.location?.city.trim() && video.location.state.trim()));
  const updatePrice = (priceId: string, patch: Partial<PriceEntry>) => {
    onChange({ prices: video.prices.map((price) => price.id === priceId ? { ...price, ...patch } : price) }, true);
  };
  const updateLocation = (patch: Partial<LocationInfo>) => {
    const current: LocationInfo = video.location ?? {
      city: "", state: "", start: video.speech?.speechStart ?? 0,
      end: video.speech?.speechEnd ?? 0, transcript: video.transcript ?? "",
    };
    onChange({ location: { ...current, ...patch } }, true);
  };
  return (
    <section className="inspector" aria-label={`Ajustes de ${video.name}`}>
      <div className="preview-panel">
        {video.outputUrl ? (
          <video key={video.outputUrl} src={video.outputUrl} controls playsInline preload="metadata" aria-label={`Prévia editada de ${video.name}`} />
        ) : video.thumbnailUrl ? (
          <img src={video.thumbnailUrl} alt={`Quadro real de ${video.name}`} />
        ) : (
          <div className="preview-loading"><LoaderCircle className="size-7 animate-spin" /><span>Extraindo o primeiro quadro</span></div>
        )}
        <div className="preview-topline">
          <StatusBadge status={video.status} />
          {video.outputUrl ? <span className="preview-real"><CircleCheck className="size-3.5" /> MP4 final</span> : null}
        </div>
        {(video.status === "analyzing" || video.status === "rendering") && (
          <div className="preview-progress">
          <LoaderCircle className="size-5 animate-spin" />
            <span>{video.status === "analyzing" ? "Medindo fala e identificando o padrão" : "Renderizando o MP4 final"}</span>
            <b>{Math.round(video.progress * 100)}%</b>
          </div>
        )}
      </div>

      <div className="inspector-content">
        <div className="file-heading">
          <div className="min-w-0">
            <h2 title={video.name}>{video.name}</h2>
            <p>{formatSize(video.size)} · {video.metadata ? `${video.metadata.width}×${video.metadata.height} · ${video.metadata.frameRate.toFixed(2)} fps` : "Lendo metadados"}</p>
          </div>
          {video.metadata ? <span className="codec-tag">{video.metadata.codec.toUpperCase()}</span> : null}
        </div>

        {video.error ? <div className="error-banner"><AlertCircle className="size-5 shrink-0" /><p>{video.error}</p></div> : null}

        <div className="control-section">
          <div className="section-heading">
            <div><span className="eyebrow">PADRÃO IDENTIFICADO</span><h3>O que aparece no comercial?</h3></div>
            {video.patternConfidence > 0 && video.pattern ? <span className="confidence">{Math.round(video.patternConfidence * 100)}% de confiança</span> : null}
          </div>
          <div className="pattern-options">
            <button type="button" className={video.pattern === "pneu" ? "pattern-button selected" : "pattern-button"} onClick={() => onChange({ pattern: "pneu" }, true)}>
              <FileVideo className="size-4" /> Pneu na mão {video.pattern === "pneu" ? <Check className="ml-auto size-4" /> : null}
            </button>
            <button type="button" className={video.pattern === "plaquinha" ? "pattern-button selected" : "pattern-button"} onClick={() => onChange({ pattern: "plaquinha" }, true)}>
              <FileVideo className="size-4" /> Só plaquinha {video.pattern === "plaquinha" ? <Check className="ml-auto size-4" /> : null}
            </button>
          </div>
        </div>

        <div className="control-section">
          <div className="section-heading">
            <div><span className="eyebrow">CORTES AUTOMÁTICOS</span><h3>Somente início e fim da fala</h3></div>
            <Scissors className="size-5 text-primary" />
          </div>
          <div className="field-grid two-columns">
            <label className="field-label">Início da fala (s)
              <input type="number" min="0" max={video.metadata?.duration ?? 0} step="0.033" value={video.cutIn} onChange={(event) => onChange({ cutIn: Number(event.target.value) }, true)} />
            </label>
            <label className="field-label">Fim da fala (s)
              <input type="number" min="0" max={video.metadata?.duration ?? 0} step="0.033" value={video.cutOut} onChange={(event) => onChange({ cutOut: Number(event.target.value) }, true)} />
            </label>
          </div>
          <p className="helper-text">As pausas naturais, a voz e os movimentos permanecem intactos.</p>
        </div>

        {video.pattern === "plaquinha" ? (
          <div className="control-section">
            <div className="section-heading">
              <div><span className="eyebrow">LOCALIZAÇÃO FALADA</span><h3>Cidade e estado</h3></div>
              {video.transcriptionPending ? <LoaderCircle className="size-5 animate-spin text-primary" /> : <MapPin className="size-5 text-primary" />}
            </div>
            <div className="field-grid location-grid">
              <label className="field-label">Cidade
                <input type="text" value={video.location?.city ?? ""} onChange={(event) => updateLocation({ city: event.target.value })} aria-label="Cidade" />
              </label>
              <label className="field-label">UF
                <input type="text" maxLength={2} value={video.location?.state ?? ""} onChange={(event) => updateLocation({ state: event.target.value.toUpperCase() })} aria-label="UF" />
              </label>
            </div>
            {video.transcriptionPending ? <p className="helper-text">Transcrevendo a fala para encontrar a localização…</p> : null}
            <div className="field-grid two-columns">
              <label className="field-label">Entrada da localização (s)
                <input type="number" min="0" step="0.033" value={video.location?.start ?? video.speech?.speechStart ?? 0} onChange={(event) => updateLocation({ start: Number(event.target.value) })} />
              </label>
              <label className="field-label">Saída da localização (s)
                <input type="number" min="0" step="0.033" value={video.location?.end ?? video.speech?.speechEnd ?? 0} onChange={(event) => updateLocation({ end: Number(event.target.value) })} />
              </label>
            </div>
            <p className="helper-text">Tempos no vídeo original. Sem marcações da transcrição, confirme o trecho em que a cidade é falada.</p>
            {video.transcript || video.location?.transcript ? <details className="transcript"><summary>Ver transcrição</summary><p>{video.transcript || video.location?.transcript}</p></details> : null}
          </div>
        ) : (
          <div className="control-section">
            <div className="section-heading">
              <div><span className="eyebrow">PREÇOS · OPCIONAL</span><h3>Ofertas deste comercial</h3></div>
              <button type="button" className="icon-button small" onClick={() => onChange({ prices: [...video.prices, { id: id(), product: "", value: "", offsetMs: 0 }] }, true)} aria-label="Adicionar preço"><Plus className="size-4" /></button>
            </div>
            {video.prices.length === 0 ? <p className="empty-prices">Nenhum preço digital será inserido. A edição continua normalmente.</p> : null}
            <div className="price-list">
              {video.prices.map((price, index) => (
                <div className="price-row" key={price.id}>
                  <span className="price-index">{String(index + 1).padStart(2, "0")}</span>
                  <label><span className="sr-only">Produto ou aro do preço {index + 1}</span><input type="text" value={price.product} onChange={(event) => updatePrice(price.id, { product: event.target.value })} placeholder="Produto ou aro" /></label>
                  <label><span className="sr-only">Valor do preço {index + 1}</span><input type="text" inputMode="decimal" value={price.value} onChange={(event) => updatePrice(price.id, { value: event.target.value })} placeholder="R$ 0,00" /></label>
                  <label className="offset-field"><span className="sr-only">Ajuste do preço em milissegundos</span><input type="number" step="10" value={price.offsetMs} onChange={(event) => updatePrice(price.id, { offsetMs: Number(event.target.value) })} title="Ajuste em milissegundos" /><small>ms</small></label>
                  <button type="button" className="icon-button small danger-icon" onClick={() => onChange({ prices: video.prices.filter((entry) => entry.id !== price.id) }, true)} aria-label={`Remover preço ${index + 1}`}><Trash2 className="size-4" /></button>
                </div>
              ))}
            </div>
            {video.prices.length > 0 ? <p className="helper-text">Novos valores fora da referência exigem a fonte original; o MY7 não usa uma fonte substituta.</p> : null}
          </div>
        )}

        <div className="control-section sync-section">
          <label className="field-label">Ajuste geral da sincronia
            <span className="sync-input"><input type="number" min="-2000" max="2000" step="10" value={video.syncOffsetMs} onChange={(event) => onChange({ syncOffsetMs: Number(event.target.value) }, true)} /><small>milissegundos</small></span>
          </label>
        </div>

        <Timeline video={video} />

        <div className="inspector-actions">
          <button type="button" className="button primary-button" disabled={!canRender} onClick={onRender}>
            {video.status === "rendering" ? <LoaderCircle className="size-4 animate-spin" /> : video.outputUrl ? <RotateCcw className="size-4" /> : <Clapperboard className="size-4" />}
            {video.outputUrl ? "Refazer edição" : video.status === "error" ? "Tentar novamente" : "Editar este vídeo"}
          </button>
          {video.outputBlob && video.outputName ? (
            <>
              <button type="button" className={video.approved ? "button approved-button" : "button secondary-button"} onClick={onApprove}><CheckCheck className="size-4" />{video.approved ? "Aprovado" : "Aprovar edição"}</button>
              <button type="button" className="button secondary-button" onClick={onDownload}><Download className="size-4" />Baixar MP4</button>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function My7Editor() {
  const [videos, setVideos] = useState<EditorVideo[]>([]);
  const videosRef = useRef<EditorVideo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const transcribe = useServerFn(transcribeLocation);
  const transcription = useMutation({ mutationFn: transcribe });

  const updateVideo = (videoId: string, patch: EditorVideoPatch) => {
    setVideos((current) => {
      const next = current.map((video) => video.id === videoId ? { ...video, ...patch } : video);
      videosRef.current = next;
      return next;
    });
  };

  const revokeOutput = (video: EditorVideo) => {
    if (video.outputUrl) URL.revokeObjectURL(video.outputUrl);
  };

  const invalidateOutput = (videoId: string, patch: EditorVideoPatch) => {
    const current = videosRef.current.find((video) => video.id === videoId);
    if (current) revokeOutput(current);
    updateVideo(videoId, {
      ...patch,
      outputBlob: undefined,
      outputUrl: undefined,
      outputName: undefined,
      approved: false,
      status: current?.status === "analyzing" ? "analyzing" : "ready",
      error: undefined,
    });
  };

  const analyzeOne = async (item: EditorVideo) => {
    updateVideo(item.id, { status: "analyzing", progress: 0, error: undefined });
    try {
      const { analyzeMedia } = await import("../lib/ffmpeg-engine");
      const media = await analyzeMedia(item.file, (progress) => updateVideo(item.id, { progress: progress * 0.8 }));
      const speech = analyzeSpeechWav(media.audioData);
      const guess = await analyzeVideoPattern(media.thumbnail);
      const thumbnailUrl = URL.createObjectURL(media.thumbnail);
      updateVideo(item.id, {
        metadata: media.metadata,
        speech,
        cutIn: speech.cutIn,
        cutOut: speech.cutOut,
        pattern: guess.pattern,
        patternConfidence: guess.confidence,
        thumbnailUrl,
        status: "ready",
        progress: 1,
        location: null,
        transcript: "",
      });
      if (guess.pattern === "plaquinha") {
        updateVideo(item.id, { transcriptionPending: true });
        const form = new FormData();
        form.append("audio", media.audioBlob, `${item.id}.wav`);
        const result = await transcription.mutateAsync({ data: form });
        updateVideo(item.id, {
          location: result.location,
          transcript: result.transcript,
          transcriptionPending: false,
          error: result.error ?? undefined,
        });
        if (!result.location && !result.error) {
          updateVideo(item.id, { error: "Cidade e estado não foram identificados com segurança. Confirme os dois campos." });
        }
      }
    } catch (error) {
      updateVideo(item.id, {
        status: "error",
        transcriptionPending: false,
        error: error instanceof Error ? error.message : "Não foi possível analisar este vídeo.",
      });
    }
  };

  const importFiles = async (files: File[]) => {
    const accepted = files.filter((file) => /\.(mp4|mov)$/i.test(file.name));
    if (accepted.length !== files.length) toast.error("Somente arquivos MP4 e MOV são aceitos.");
    const remaining = MAX_FILES - videosRef.current.length;
    if (remaining <= 0) {
      toast.error("Este lote já tem 10 vídeos.");
      return;
    }
    if (accepted.length > remaining) toast.error(`Foram mantidos apenas os primeiros ${remaining} vídeos do lote.`);
    const items = accepted.slice(0, remaining).map<EditorVideo>((file) => ({
      id: id(), file, name: file.name, size: file.size, status: "queued", progress: 0,
      pattern: null, patternConfidence: 0, cutIn: 0, cutOut: 0, syncOffsetMs: 0,
      prices: [], approved: false, location: null,
    }));
    if (items.length === 0) return;
    const next = [...videosRef.current, ...items];
    videosRef.current = next;
    setVideos(next);
    if (!selectedId) setSelectedId(items[0]?.id ?? null);
    setBusy(true);
    for (const item of items) await analyzeOne(item);
    const { disposeEngine } = await import("../lib/ffmpeg-engine");
    disposeEngine();
    setBusy(false);
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void importFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void importFiles(Array.from(event.dataTransfer.files));
  };

  const renderOne = async (videoId: string, standalone = true) => {
    const current = videosRef.current.find((video) => video.id === videoId);
    if (!current || current.transcriptionPending) return;
    if (standalone) setBusy(true);
    try {
      buildTimeline(current);
      revokeOutput(current);
      updateVideo(videoId, {
        status: "rendering", progress: 0, error: undefined, approved: false,
        outputBlob: undefined, outputUrl: undefined, outputName: undefined,
      });
      const { renderVideo } = await import("../lib/ffmpeg-engine");
      const latest = videosRef.current.find((video) => video.id === videoId);
      if (!latest) return;
      const result = await renderVideo(latest, (progress) => updateVideo(videoId, { progress }));
      updateVideo(videoId, {
        outputBlob: result.blob,
        outputUrl: URL.createObjectURL(result.blob),
        outputName: result.name,
        status: "rendered",
        progress: 1,
      });
      toast.success(`${current.name} está pronto para revisão.`);
    } catch (error) {
      updateVideo(videoId, {
        status: "error", progress: 0,
        error: error instanceof Error ? error.message : "Não foi possível editar este vídeo.",
      });
    } finally {
      if (standalone) {
        const { disposeEngine } = await import("../lib/ffmpeg-engine");
        disposeEngine();
        setBusy(false);
      }
    }
  };

  const processOne = async (item: EditorVideo) => {
    if (item.metadata && item.speech) {
      await renderOne(item.id);
      return;
    }
    setBusy(true);
    await analyzeOne(item);
    const { disposeEngine } = await import("../lib/ffmpeg-engine");
    disposeEngine();
    setBusy(false);
  };

  const renderBatch = async () => {
    if (busy) return;
    setBusy(true);
    const pending = videosRef.current.filter((video) => video.status === "ready" || video.status === "error" || video.status === "rendered");
    for (const video of pending) {
      const latest = videosRef.current.find((entry) => entry.id === video.id);
      if (latest && (!latest.metadata || !latest.speech)) await analyzeOne(latest);
      const analyzed = videosRef.current.find((entry) => entry.id === video.id);
      if (analyzed?.metadata && analyzed.speech) await renderOne(video.id, false);
    }
    const { disposeEngine } = await import("../lib/ffmpeg-engine");
    disposeEngine();
    setBusy(false);
  };

  const clearBatch = () => {
    for (const video of videosRef.current) {
      if (video.thumbnailUrl) URL.revokeObjectURL(video.thumbnailUrl);
      revokeOutput(video);
    }
    videosRef.current = [];
    setVideos([]);
    setSelectedId(null);
    void import("../lib/ffmpeg-engine").then(({ disposeEngine }) => disposeEngine());
  };

  useEffect(() => () => {
    for (const video of videosRef.current) {
      if (video.thumbnailUrl) URL.revokeObjectURL(video.thumbnailUrl);
      if (video.outputUrl) URL.revokeObjectURL(video.outputUrl);
    }
  }, []);

  const selected = videos.find((video) => video.id === selectedId) ?? videos[0];
  const completed = videos.filter((video) => video.outputBlob).length;
  const approved = videos.filter((video) => video.approved).length;
  const pendingRender = videos.some((video) => video.status === "ready" || video.status === "error" || video.status === "rendered");
  const overall = videos.length === 0 ? 0 : videos.reduce((sum, video) => sum + video.progress, 0) / videos.length;
  const activeStep = videos.length === 0 ? 0 : completed > 0 ? (approved > 0 ? 5 : 4) : busy ? 3 : videos.every((video) => video.status === "ready") ? 2 : 1;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-lockup">
          <img src={logoAsset.url} alt="My7 Assessoria" />
          <div><strong>MY7 <span>EDITOR</span></strong><small>Comerciais em piloto automático</small></div>
        </div>
        <div className="header-actions">
          <span className="local-badge"><ShieldCheck className="size-4" /> Seus vídeos ficam no dispositivo</span>
          {videos.length > 0 ? <button type="button" className="button ghost-button" onClick={clearBatch}><X className="size-4" />Novo lote</button> : null}
        </div>
      </header>

      <main className="workspace">
        <nav className="workflow-steps" aria-label="Etapas da edição">
          {STEPS.map((step, index) => (
            <div key={step} className={index === activeStep ? "workflow-step active" : index < activeStep ? "workflow-step complete" : "workflow-step"}>
              <span>{index < activeStep ? <Check className="size-3.5" /> : String(index + 1).padStart(2, "0")}</span>
              <b>{step}</b>
              {index < STEPS.length - 1 ? <ChevronRight className="step-chevron size-4" /> : null}
            </div>
          ))}
        </nav>

        {videos.length === 0 ? (
          <div className="empty-workspace">
            <section className="import-hero">
              <span className="hero-kicker"><i /> EDIÇÃO AUTOMÁTICA MY7</span>
              <h1>Seus comerciais prontos.<br /><span>Sem edição repetitiva.</span></h1>
              <p>Importe os vídeos brutos. O MY7 encontra a fala, aplica o padrão correto e prepara o MP4 para você revisar.</p>
              <div
                className={dragging ? "dropzone dragging" : "dropzone"}
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <div className="upload-icon"><Upload className="size-7" /></div>
                <h2>Arraste até 10 vídeos aqui</h2>
                <p>MP4 ou MOV · processamento sequencial</p>
                <button type="button" className="button primary-button" onClick={() => inputRef.current?.click()}><Plus className="size-4" />Selecionar vídeos</button>
                <small>A análise real começa automaticamente após a importação.</small>
              </div>
            </section>
            <aside className="import-notes">
              <span className="eyebrow">SEU TRABALHO MANUAL</span>
              <h2>Só o essencial.</h2>
              {[
                ["01", "Importar os brutos", "Até dez vídeos por lote."],
                ["02", "Colocar preços, se precisar", "Campos vazios não inserem ofertas."],
                ["03", "Conferir e exportar", "Baixe cada MP4 ou o lote em ZIP."],
              ].map(([number, title, text]) => (
                <div className="note-row" key={number}><span>{number}</span><div><b>{title}</b><p>{text}</p></div></div>
              ))}
              <div className="quality-note"><Scissors className="size-5" /><p><b>Nenhum corte intermediário.</b><br />Pausas, voz e movimentos são preservados.</p></div>
            </aside>
          </div>
        ) : (
          <>
            <section className="batch-toolbar">
              <div>
                <span className="eyebrow">LOTE ATUAL</span>
                <h1>{videos.length} {videos.length === 1 ? "vídeo" : "vídeos"} <span>· {completed} editados</span></h1>
              </div>
              <div className="batch-actions">
                <button type="button" className="button secondary-button" disabled={videos.length >= MAX_FILES || busy} onClick={() => inputRef.current?.click()}><Plus className="size-4" />Adicionar vídeos</button>
                <button type="button" className="button secondary-button" disabled={completed === 0} onClick={() => void downloadBatch(videos).catch((error) => toast.error(error.message))}><FolderArchive className="size-4" />Baixar ZIP</button>
                <button type="button" className="button primary-button" disabled={!pendingRender || busy} onClick={() => void renderBatch()}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Clapperboard className="size-4" />}Editar lote</button>
              </div>
            </section>
            {busy ? <div className="batch-progress"><div><span>Progresso geral do lote</span><b>{Math.round(overall * 100)}%</b></div><div className="progress-track"><i style={{ width: `${overall * 100}%` }} /></div></div> : null}
            <div className="editor-grid">
              <aside className="video-queue" aria-label="Fila de vídeos">
                <div className="queue-heading"><span>FILA DE PROCESSAMENTO</span><b>{completed}/{videos.length}</b></div>
                <div className="queue-list">
                  {videos.map((video, index) => (
                    <button type="button" key={video.id} className={selected?.id === video.id ? "queue-item selected" : "queue-item"} onClick={() => setSelectedId(video.id)}>
                      <div className="queue-thumbnail">
                        {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" /> : <FileVideo className="size-5" />}
                        <span>{String(index + 1).padStart(2, "0")}</span>
                      </div>
                      <div className="queue-info">
                        <strong title={video.name}>{video.name}</strong>
                        <small>{formatTime(video.metadata?.duration)} · {video.pattern === "pneu" ? "Pneu" : video.pattern === "plaquinha" ? "Plaquinha" : "Confirmar padrão"}</small>
                        <StatusBadge status={video.status} />
                        {(video.status === "analyzing" || video.status === "rendering") ? <div className="queue-progress"><i style={{ width: `${video.progress * 100}%` }} /></div> : null}
                      </div>
                      <ChevronRight className="size-4 shrink-0" />
                    </button>
                  ))}
                </div>
                <div className="queue-footer"><ShieldCheck className="size-4" /><span>Um vídeo por vez. A memória é liberada após cada renderização.</span></div>
              </aside>
              {selected ? (
                <VideoInspector
                  video={selected}
                  busy={busy}
                  onChange={(patch, invalidate) => invalidate ? invalidateOutput(selected.id, patch) : updateVideo(selected.id, patch)}
                  onRender={() => void processOne(selected)}
                  onApprove={() => {
                    updateVideo(selected.id, { approved: !selected.approved, status: selected.approved ? "rendered" : "approved" });
                  }}
                  onDownload={() => selected.outputBlob && selected.outputName ? downloadBlob(selected.outputBlob, selected.outputName) : undefined}
                />
              ) : null}
            </div>
          </>
        )}
        <input ref={inputRef} className="sr-only" type="file" accept=".mp4,.mov,video/mp4,video/quicktime" multiple onChange={onFileChange} aria-label="Selecionar vídeos MP4 ou MOV" />
      </main>
      <footer className="app-footer"><span>MY7 ASSESSORIA</span><p>Duas decisões automáticas. Nenhum corte a mais.</p><span>H.264 · AAC · MP4</span></footer>
    </div>
  );
}
