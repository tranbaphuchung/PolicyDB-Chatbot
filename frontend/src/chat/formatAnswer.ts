import type { Citation } from "../shared/types";
import { matchCitations, type Token as CitationToken } from "../citations/citationMatcher";

export type InlineNode =
  | { kind: "text"; value: string }
  | { kind: "bold"; value: string }
  | CitationToken;

export type Block =
  | { kind: "paragraph"; content: InlineNode[] }
  | { kind: "bullets"; items: InlineNode[][] };

const BOLD_RE = /\*\*(.+?)\*\*/g;

// Moves sentence punctuation from after a citation bracket to before it.
// The trailing (?!\S) keeps this to real word boundaries, not mid-abbreviation.
const TRAILING_PUNCT_AFTER_CITATION_RE = /\s*(\[[^\]]+\])([.,!?;:])(?!\S)/g;

function moveTrailingPunctuationBeforeCitation(line: string): string {
  return line.replace(TRAILING_PUNCT_AFTER_CITATION_RE, "$2 $1");
}

// Splits one plain-text run into text and **bold** nodes.
function parseBold(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(BOLD_RE)) {
    const start = match.index;
    if (start > lastIndex) {
      nodes.push({ kind: "text", value: text.slice(lastIndex, start) });
    }
    nodes.push({ kind: "bold", value: match[1] });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push({ kind: "text", value: text.slice(lastIndex) });
  }
  return nodes;
}

function parseInline(line: string, citations: Citation[]): InlineNode[] {
  return matchCitations(line, citations).flatMap((token) =>
    token.kind === "citation" ? [token] : parseBold(token.value),
  );
}

// Parses only what the backend prompt may emit: **bold**, "* " bullets, citations.
// Not a markdown renderer: anything else stays literal text, and output is never HTML.
export function formatAnswer(text: string, citations: Citation[]): Block[] {
  const blocks: Block[] = [];
  let currentBullets: InlineNode[][] | null = null;

  for (const rawLine of text.split("\n")) {
    const line = moveTrailingPunctuationBeforeCitation(rawLine.trim());

    if (line === "") {
      currentBullets = null;
      continue;
    }

    if (line.startsWith("* ")) {
      const content = parseInline(line.slice(2), citations);
      if (currentBullets) {
        currentBullets.push(content);
      } else {
        currentBullets = [content];
        blocks.push({ kind: "bullets", items: currentBullets });
      }
      continue;
    }

    currentBullets = null;
    blocks.push({ kind: "paragraph", content: parseInline(line, citations) });
  }

  return blocks;
}
