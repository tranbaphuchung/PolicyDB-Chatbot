import { useEffect, useRef, useState } from "react";
import type { Block, InlineNode } from "./formatAnswer";

// The backend is not streaming, so the typing effect is faked over a complete answer.
// It slices the parsed block tree, never raw text, so no half-typed **bold appears.

const CHARS_PER_SECOND = 70;
// Citation markers have no text length, so they get a weight of their own.
const CITATION_WEIGHT = 3;

function weighInline(nodes: InlineNode[]): number {
  return nodes.reduce(
    (total, node) =>
      total + (node.kind === "citation" ? CITATION_WEIGHT : Math.max(node.value.length, 1)),
    0,
  );
}

function weighBlocks(blocks: Block[]): number {
  return blocks.reduce(
    (total, block) =>
      total +
      (block.kind === "paragraph"
        ? weighInline(block.content)
        : block.items.reduce((sum, item) => sum + weighInline(item), 0)),
    0,
  );
}

// Takes nodes off the front until `budget` runs out, cutting the last text node mid-word.
function sliceInline(nodes: InlineNode[], budget: { remaining: number }): InlineNode[] {
  const out: InlineNode[] = [];

  for (const node of nodes) {
    if (budget.remaining <= 0) break;

    // Citation markers are atomic: shown whole once the budget reaches them.
    if (node.kind === "citation") {
      out.push(node);
      budget.remaining -= CITATION_WEIGHT;
      continue;
    }

    const length = Math.max(node.value.length, 1);
    if (length <= budget.remaining) {
      out.push(node);
      budget.remaining -= length;
    } else {
      out.push({ kind: node.kind, value: node.value.slice(0, budget.remaining) });
      budget.remaining = 0;
    }
  }

  return out;
}

function sliceBlocks(blocks: Block[], total: number): Block[] {
  const budget = { remaining: total };
  const out: Block[] = [];

  for (const block of blocks) {
    if (budget.remaining <= 0) break;

    if (block.kind === "paragraph") {
      const content = sliceInline(block.content, budget);
      if (content.length) out.push({ kind: "paragraph", content });
      continue;
    }

    const items: InlineNode[][] = [];
    for (const item of block.items) {
      if (budget.remaining <= 0) break;
      const sliced = sliceInline(item, budget);
      if (sliced.length) items.push(sliced);
    }
    if (items.length) out.push({ kind: "bullets", items });
  }

  return out;
}

export interface TypewriterResult {
  // A prefix of the full blocks, growing until the reveal finishes.
  visible: Block[];
  done: boolean;
}

// Reveals `blocks` over time. With `enabled` false the whole answer shows immediately.
// Only meant to be mounted once per turn, so the reveal never restarts on re-render.
export function useTypewriter(blocks: Block[], enabled: boolean): TypewriterResult {
  const total = weighBlocks(blocks);
  const [revealed, setRevealed] = useState(() => (enabled ? 0 : total));

  // Refs keep the animation loop reading current values without restarting on each render.
  const totalRef = useRef(total);
  const revealedRef = useRef(revealed);

  useEffect(() => {
    totalRef.current = total;
  }, [total]);

  useEffect(() => {
    if (!enabled) {
      revealedRef.current = totalRef.current;
      setRevealed(totalRef.current);
      return;
    }

    let frame = 0;
    let last = performance.now();
    // Fractional characters left over from the last frame, so slow frames still count.
    let carry = 0;

    const tick = (now: number) => {
      carry += ((now - last) / 1000) * CHARS_PER_SECOND;
      last = now;
      const step = Math.max(1, Math.floor(carry));
      carry -= step;

      revealedRef.current = Math.min(totalRef.current, revealedRef.current + step);
      setRevealed(revealedRef.current);

      if (revealedRef.current < totalRef.current) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [enabled]);

  const done = revealed >= total;
  return { visible: done ? blocks : sliceBlocks(blocks, revealed), done };
}
