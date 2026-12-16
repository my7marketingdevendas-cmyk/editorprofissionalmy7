import type { LocationInfo } from "./editor-types";

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

const STATES: Record<string, string> = {
  acre: "AC", alagoas: "AL", amapá: "AP", amazonas: "AM", bahia: "BA",
  ceará: "CE", "distrito federal": "DF", "espírito santo": "ES", goiás: "GO",
  maranhão: "MA", "mato grosso": "MT", "mato grosso do sul": "MS", "minas gerais": "MG",
  pará: "PA", paraíba: "PB", paraná: "PR", pernambuco: "PE", piauí: "PI",
  "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS",
  rondônia: "RO", roraima: "RR", "santa catarina": "SC", "são paulo": "SP",
  sergipe: "SE", tocantins: "TO",
};

const UF_NAMES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará",
  DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso",
  MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
  PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina",
  SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

const CAPITALS = [
  "Rio Branco", "Maceió", "Macapá", "Manaus", "Salvador", "Fortaleza", "Brasília",
  "Vitória", "Goiânia", "São Luís", "Cuiabá", "Campo Grande", "Belo Horizonte", "Belém",
  "João Pessoa", "Curitiba", "Recife", "Teresina", "Rio de Janeiro", "Natal", "Porto Alegre",
  "Porto Velho", "Boa Vista", "Florianópolis", "São Paulo", "Aracaju", "Palmas",
];

function cleanCity(value: string): string {
  return value
    .replace(/^(?:em|de|da|do|na|no|aqui|loja|cidade|estamos|estou|é)\s+/i, "")
    .replace(/[\s,.;:!?-]+$/g, "")
    .trim();
}

function cityBeforeState(text: string, stateIndex: number): string {
  const before = text.slice(0, stateIndex).trim();
  for (const capital of CAPITALS) {
    const match = before.toLocaleLowerCase("pt-BR").lastIndexOf(capital.toLocaleLowerCase("pt-BR"));
    if (match >= 0 && match + capital.length <= before.length) return capital;
  }
  const cleaned = before.replace(/(?:,|\s-\s|\b(?:em|de|da|do|na|no|e|loja|cidade)\b)\s*$/i, "").trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const stop = new Set(["em", "de", "da", "do", "na", "no", "e", "loja", "cidade", "aqui", "estamos", "estou", "é", "para", "pessoal", "com"]);
  const selected: string[] = [];
  for (let index = words.length - 1; index >= 0 && selected.length < 3; index -= 1) {
    const word = words[index] ?? "";
    if (stop.has(word.toLocaleLowerCase("pt-BR"))) break;
    selected.unshift(word);
  }
  return cleanCity(selected.join(" "));
}

function findInSegment(segment: TranscriptSegment, transcript: string): LocationInfo | null {
  const text = segment.text;
  for (const [name, uf] of Object.entries(STATES).sort(([a], [b]) => b.length - a.length)) {
    const match = new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, "iu").exec(text);
    if (match) {
      const city = cityBeforeState(text, match.index);
      if (city) return { city, state: uf, start: segment.start, end: segment.end, transcript };
    }
  }
  const ufMatch = /\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/.exec(text);
  if (ufMatch?.[1]) {
    const uf = ufMatch[1].toUpperCase();
    const city = cityBeforeState(text, ufMatch.index);
    if (city) return { city, state: uf, start: segment.start, end: segment.end, transcript };
    const stateName = UF_NAMES[uf];
    if (stateName) {
      const stateMatch = new RegExp(`\\b${stateName}\\b`, "i").exec(text);
      if (stateMatch) {
        const recovered = cityBeforeState(text, stateMatch.index);
        if (recovered) return { city: recovered, state: uf, start: segment.start, end: segment.end, transcript };
      }
    }
  }
  return null;
}

export function locationFromTranscript(text: string, segments: TranscriptSegment[]): LocationInfo | null {
  // Text-only transcription can identify the place, but cannot supply timing.
  // A zero-length interval deliberately requires manual timing confirmation.
  if (segments.length === 0) return findInSegment({ start: 0, end: 0, text }, text);
  for (const segment of segments) {
    const result = findInSegment(segment, text);
    if (result) return result;
  }
  if (segments.length > 1) {
    const first = segments[0];
    const last = segments.at(-1);
    if (first && last) return findInSegment({ start: first.start, end: last.end, text }, text);
  }
  return null;
}
