/* ─────────────────────────────────────────────────────────────────────────────
   Non-Generative Fitted Character TF-IDF Name Retrieval Model.
   Fitted deterministically from the 517-structure RDKit-validated C3 + PubChem
   corpus (1,653 aliases). Never hallucinates structures: abstains cleanly on
   unknown/gibberish queries and returns explicit source links for review.
   ───────────────────────────────────────────────────────────────────────────── */

import rawCorpus from '../../data/retrieval-corpus.json';

export interface CorpusEntry {
  name: string;
  smiles: string;
  aliases: string[];
  source: string;
  sourceUrl: string;
  cid?: number;
}

export interface RetrievalCandidate {
  name: string;
  smiles: string;
  source: string;
  sourceUrl: string;
  cid?: number;
  score: number;
  matchedAlias: string;
}

export interface RetrievalResult {
  query: string;
  decision: 'exact' | 'suggestions' | 'abstain';
  candidates: RetrievalCandidate[];
  explanation: string;
  modelVersion: string;
}

export interface RetrievalModel {
  version: string;
  algorithm: string;
  threshold: number;
  idf: Record<string, number>;
  entries: CorpusEntry[];
  documents: { entry: number; alias: string; vector: [string, number][] }[];
}

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function grams(value: string): Map<string, number> {
  const text = `^${normalizeName(value)}$`;
  const counts = new Map<string, number>();
  for (const n of [2, 3, 4]) {
    for (let i = 0; i <= text.length - n; i++) {
      const gram = text.slice(i, i + n);
      counts.set(gram, (counts.get(gram) || 0) + 1);
    }
  }
  return counts;
}

function vectorize(value: string, idf: Record<string, number>): [string, number][] {
  const vector: [string, number][] = [...grams(value)]
    .filter(([gram]) => Object.prototype.hasOwnProperty.call(idf, gram))
    .map(([gram, count]) => [gram, (1 + Math.log(count)) * idf[gram]]);
  const norm = Math.hypot(...vector.map(([, weight]) => weight)) || 1;
  return vector.map(([gram, weight]) => [gram, weight / norm]);
}

export function fitRetrievalModel(entries: CorpusEntry[], version = 'c3-name-retrieval/2.2.0'): RetrievalModel {
  const docs = entries.flatMap((entry, i) =>
    [...new Set(entry.aliases.map(normalizeName))]
      .filter(Boolean)
      .map(alias => ({ entry: i, alias })),
  );
  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const gram of grams(doc.alias).keys()) {
      df.set(gram, (df.get(gram) || 0) + 1);
    }
  }
  const idf = Object.fromEntries(
    [...df].map(([gram, count]) => [gram, Math.log((1 + docs.length) / (1 + count)) + 1]),
  );
  return {
    version,
    algorithm: 'character 2–4 gram sublinear TF–IDF; cosine nearest-neighbour retrieval (non-generative)',
    threshold: 0.38,
    idf,
    entries,
    documents: docs.map(doc => ({ ...doc, vector: vectorize(doc.alias, idf) })),
  };
}

let cachedModel: RetrievalModel | null = null;

export function getRetrievalModel(): RetrievalModel {
  if (!cachedModel) {
    const corpus = rawCorpus as { entries?: CorpusEntry[] } | CorpusEntry[];
    const entries = Array.isArray(corpus) ? corpus : (corpus.entries || []);
    cachedModel = fitRetrievalModel(entries);
  }
  return cachedModel;
}

export function retrieveName(query: string, model: RetrievalModel = getRetrievalModel()): RetrievalResult {
  const normalized = normalizeName(query);
  if (normalized.length < 3 || normalized.length > 120) {
    return {
      query,
      decision: 'abstain',
      candidates: [],
      explanation: 'Use a chemical name of 3–120 characters. Short formula-like strings and incomplete names are not resolved automatically.',
      modelVersion: model.version,
    };
  }
  const queryVector = new Map(vectorize(normalized, model.idf));
  const best = new Map<number, { score: number; alias: string }>();
  for (const doc of model.documents) {
    const score = normalized === doc.alias
      ? 1
      : doc.vector.reduce((sum, [gram, weight]) => sum + weight * (queryVector.get(gram) || 0), 0);
    if (score > (best.get(doc.entry)?.score || 0)) {
      best.set(doc.entry, { score, alias: doc.alias });
    }
  }
  const candidates: RetrievalCandidate[] = [...best]
    .sort((a, b) => b[1].score - a[1].score)
    .filter(([, match]) => match.score >= model.threshold)
    .slice(0, 5)
    .map(([index, match]) => ({
      name: model.entries[index].name,
      smiles: model.entries[index].smiles,
      source: model.entries[index].source,
      sourceUrl: model.entries[index].sourceUrl,
      ...(model.entries[index].cid ? { cid: model.entries[index].cid } : {}),
      score: Math.round(Math.min(1, match.score) * 1000) / 1000,
      matchedAlias: match.alias,
    }));
  const exact = candidates.filter(c => c.score === 1);
  return {
    query,
    decision: !candidates.length ? 'abstain' : exact.length === 1 ? 'exact' : 'suggestions',
    candidates: exact.length ? exact : candidates,
    explanation: !candidates.length
      ? 'No sufficiently similar known name was found. The model abstained instead of generating a structure.'
      : exact.length > 1
        ? 'This name maps to more than one retained structure. Choose an explicit identity; no stereochemistry is assumed.'
        : 'Retrieved deterministically from the RDKit-validated C3 + PubChem corpus. Scores measure name similarity, not chemical certainty.',
    modelVersion: model.version,
  };
}
