import { z } from "zod";
import type { LocationInfo } from "./editor-types";
import { locationFromTranscript, type TranscriptSegment } from "./location";

const municipalitySchema = z.object({
  nome: z.string(),
  microrregiao: z.object({ mesorregiao: z.object({ UF: z.object({ sigla: z.string().regex(/^[A-Z]{2}$/) }) }) }),
});
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export async function resolveMunicipality(text: string, segments: TranscriptSegment[]): Promise<LocationInfo | null> {
  const spoken = locationFromTranscript(text, segments);
  const greeting = /(?:al[oô]|aten[çc][aã]o|cidade de|aqui (?:em|[ée]))[\s,!:-]+([\p{L}][\p{L}\s'-]*?)(?=[,!.?;:]|$)/iu.exec(text)?.[1]?.trim();
  const city = spoken?.city || greeting;
  if (!city || city.length > 80) return spoken;
  const slug = normalize(city).replace(/\s+/g, "-");
  const response = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${encodeURIComponent(slug)}`);
  if (!response.ok) throw new Error("A consulta oficial da cidade não está disponível.");
  const payload: unknown = await response.json();
  const rows = Array.isArray(payload) ? payload : [payload];
  const matches = rows.map((row: unknown) => municipalitySchema.safeParse(row))
    .filter((row) => row.success).map((row) => row.data)
    .filter((row) => row && normalize(row.nome) === normalize(city))
    .filter((row) => !spoken?.state || row?.microrregiao.mesorregiao.UF.sigla === spoken.state);
  const unique = matches.length === 1 ? matches[0] : null;
  const segment = segments.find((entry) => normalize(entry.text).includes(normalize(city)));
  return {
    city: unique?.nome ?? city,
    state: unique?.microrregiao.mesorregiao.UF.sigla ?? "",
    start: segment?.start ?? spoken?.start ?? 0,
    end: segment?.end ?? spoken?.end ?? 0,
    transcript: text,
  };
}
