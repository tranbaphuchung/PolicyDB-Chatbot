import { useMemo } from "react";
import { ExclamationIcon, ListIcon } from "../shared/icons";
import { usePreferences } from "../shared/PreferencesContext";
import type { Citation } from "../shared/types";
import { AnsweringAs } from "./AnsweringAs";
import { formatAnswer } from "./formatAnswer";
import type { InlineNode } from "./formatAnswer";
import type { DisplayTurn } from "./useChat";
import { useTypewriter } from "./useTypewriter";

const DEFAULT_ESCALATION_REASON = "This is worth checking with the relevant university office directly.";

// Longer labels are breadcrumb paths, so the bubble would otherwise dominate the line.
const INLINE_LABEL_MAX_CHARS = 14;

interface AssistantAnswerProps {
  turn: DisplayTurn;
  onOpenCitations: (citationId?: string) => void;
  onOpenSettings: () => void;
}

// A completed answer: the formatted text, then its sources and role footer.
// Mounts once, when the turn first becomes "done", so the typing effect plays once.
export function AssistantAnswer({ turn, onOpenCitations, onOpenSettings }: AssistantAnswerProps) {
  const { reduceAnimations } = usePreferences();
  const blocks = useMemo(
    () => formatAnswer(turn.answer ?? "", turn.citations ?? []),
    [turn.answer, turn.citations],
  );
  const { visible, done } = useTypewriter(blocks, !reduceAnimations);
  const citationCount = turn.citations?.length ?? 0;

  return (
    <div className="turn__assistant">
      <span className="visually-hidden">Assistant said: </span>

      {visible.map((block, i) =>
        block.kind === "bullets" ? (
          <ul key={i} className="turn__bullets">
            {block.items.map((item, j) => (
              <li key={j}>
                <InlineContent nodes={item} onOpenCitation={onOpenCitations} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="turn__paragraph">
            <InlineContent nodes={block.content} onOpenCitation={onOpenCitations} />
          </p>
        ),
      )}

      {/* The footer waits for the reveal so it never sits above a still-typing answer. */}
      {done && (
        <>
          {/* Warns that this answer should be confirmed with a real person. */}
          {turn.escalation && (
            <div className="escalation-notice">
              <ExclamationIcon />
              <p>{turn.escalationReason ?? DEFAULT_ESCALATION_REASON}</p>
            </div>
          )}

          <div className="turn__footer">
            {citationCount > 0 ? (
              <button type="button" className="link-button" onClick={() => onOpenCitations()}>
                <ListIcon size={16} /> View sources ({citationCount})
              </button>
            ) : (
              <span />
            )}
            <span className="turn__role">
              <AnsweringAs role={turn.role} onOpenSettings={onOpenSettings} />
            </span>
          </div>
        </>
      )}
    </div>
  );
}

// Renders one line of parsed answer content as text, bold spans and citation bubbles.
function InlineContent({
  nodes,
  onOpenCitation,
}: {
  nodes: InlineNode[];
  onOpenCitation: (citationId: string) => void;
}) {
  return (
    <>
      {nodes.map((node, i) => {
        if (node.kind === "bold") return <strong key={i}>{node.value}</strong>;
        if (node.kind === "text") return <span key={i}>{node.value}</span>;
        // A bracket with no matching citation stays plain text, not a dead button.
        if (!node.citation) return <span key={i}>[{node.label}]</span>;
        return (
          <CitationMarker
            key={i}
            citation={node.citation}
            markerNumber={node.markerNumber}
            onOpen={onOpenCitation}
          />
        );
      })}
    </>
  );
}

// The inline citation bubble; opens the citations dialog on that entry.
// Number and label are aria-hidden because the button's aria-label states both in full.
function CitationMarker({
  citation,
  markerNumber,
  onOpen,
}: {
  citation: Citation;
  markerNumber?: number;
  onOpen: (citationId: string) => void;
}) {
  const shortLabel =
    citation.label.length > INLINE_LABEL_MAX_CHARS
      ? `${citation.label.slice(0, INLINE_LABEL_MAX_CHARS)}...`
      : citation.label;

  return (
    <button
      type="button"
      className="citation-marker"
      aria-label={`Citation ${markerNumber}: ${citation.label}`}
      onClick={() => onOpen(citation.id)}
    >
      <span className="citation-marker__number" aria-hidden="true">
        {markerNumber}
      </span>
      <span className="citation-marker__label" aria-hidden="true">
        {shortLabel}
      </span>
    </button>
  );
}
