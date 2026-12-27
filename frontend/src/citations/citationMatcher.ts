import type { Citation } from "../shared/types";

export interface TextToken {
  kind: "text";
  value: string;
}

export interface CitationToken {
  kind: "citation";
  // Raw bracket contents, used as the accessible name when nothing matched.
  label: string;
  citation?: Citation;
  // 1-based position in the citations array; undefined when unmatched.
  markerNumber?: number;
}

export type Token = TextToken | CitationToken;

const BRACKET_RE = /\[([^\]]+)\]/g;

// The backend should emit one label per bracket, but comma-joined pairs happen.
const MULTI_LABEL_SPLIT_RE = /,\s+/;

interface ResolvedLabel {
  label: string;
  citation?: Citation;
  markerNumber?: number;
}

// Looks up one label by exact string match, since the backend reproduces labels verbatim.
function findLabel(label: string, citations: Citation[]): ResolvedLabel {
  const index = citations.findIndex((c) => c.label === label);
  if (index === -1) return { label };
  return { label, citation: citations[index], markerNumber: index + 1 };
}

function resolveLabels(raw: string, citations: Citation[]): ResolvedLabel[] {
  const exact = findLabel(raw, citations);
  if (exact.citation) return [exact];

  // Split on commas only if every piece matches a citation.
  const parts = raw.split(MULTI_LABEL_SPLIT_RE).map((part) => part.trim());
  if (parts.length > 1) {
    const resolved = parts.map((part) => findLabel(part, citations));
    if (resolved.every((r) => r.citation)) return resolved;
  }

  return [{ label: raw }];
}

// Splits a line into plain text and citation tokens.
// Unmatched brackets and never-cited citations are both expected, so neither is an error.
export function matchCitations(line: string, citations: Citation[]): Token[] {
  const tokens: Token[] = [];
  let lastIndex = 0;

  for (const match of line.matchAll(BRACKET_RE)) {
    const start = match.index;
    if (start > lastIndex) {
      tokens.push({ kind: "text", value: line.slice(lastIndex, start) });
    }
    for (const resolved of resolveLabels(match[1], citations)) {
      tokens.push({ kind: "citation", ...resolved });
    }
    lastIndex = start + match[0].length;
  }

  if (lastIndex < line.length) {
    tokens.push({ kind: "text", value: line.slice(lastIndex) });
  }
  return tokens;
}
