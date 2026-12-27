import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Dialog } from "../shared/Dialog";
import { usePreferences } from "../shared/PreferencesContext";
import type { DisplayTurn } from "../chat/useChat";

interface CitationsDialogProps {
  open: boolean;
  onClose: () => void;
  turns: DisplayTurn[];
  // Set when opened from an inline marker: that citation is scrolled to and highlighted.
  focusCitationId?: string | null;
}

interface AnsweredTurn {
  turn: DisplayTurn;
  responseNumber: number;
  isLatest: boolean;
}

// Every citation in the conversation, grouped by the answer that returned it.
export function CitationsDialog({ open, onClose, turns, focusCitationId }: CitationsDialogProps) {
  const { reduceAnimations } = usePreferences();
  const scrollBehavior = reduceAnimations ? "auto" : "smooth";

  // Numbered oldest first so "Response 1" is stable, then reversed to show newest first.
  const answeredTurns: AnsweredTurn[] = useMemo(
    () =>
      turns
        .filter((turn) => turn.status === "done")
        .map((turn, i, all) => ({ turn, responseNumber: i + 1, isLatest: i === all.length - 1 }))
        .reverse(),
    [turns],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  // 0 at the top, 1 at the bottom: drives the rail thumb.
  const [scrollFraction, setScrollFraction] = useState(0);
  const [overflowing, setOverflowing] = useState(false);

  const updateScrollFraction = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const range = el.scrollHeight - el.clientHeight;
    setOverflowing(range > 1);
    setScrollFraction(range > 0 ? el.scrollTop / range : 0);
  }, []);

  // New citations change scrollHeight without firing a scroll event, so observe resizes too.
  useEffect(() => {
    const el = scrollRef.current;
    if (!open || !el) return;
    updateScrollFraction();
    const observer = new ResizeObserver(updateScrollFraction);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [open, answeredTurns, updateScrollFraction]);

  useEffect(() => {
    if (!open || !focusCitationId) return;
    itemRefs.current.get(focusCitationId)?.scrollIntoView({ block: "center", behavior: scrollBehavior });
  }, [open, focusCitationId, scrollBehavior]);

  const scrollToEdge = (edge: "top" | "bottom") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: edge === "top" ? 0 : el.scrollHeight, behavior: scrollBehavior });
  };

  return (
    <Dialog open={open} onClose={onClose} titleId="citations-title" title="Citations" className="dialog--wide">
      <p className="dialog__hint">All clauses cited in this chat, newest first.</p>
      {answeredTurns.length === 0 ? (
        <p>No citations yet.</p>
      ) : (
        <div className="citations-panel">
          <div className="citations-panel__scroll" ref={scrollRef} onScroll={updateScrollFraction}>
            {answeredTurns.map(({ turn, responseNumber, isLatest }) => (
              <section key={turn.id} className="citations-group">
                <h3 className="citations-group__title">
                  Response {responseNumber}
                  {isLatest ? " (latest)" : ""}
                </h3>
                <p className="citations-group__query">“{turn.query}”</p>
                <ol className="citations-list">
                  {(turn.citations ?? []).map((citation) => (
                    <li
                      key={citation.id}
                      ref={(el) => {
                        if (el) itemRefs.current.set(citation.id, el);
                        else itemRefs.current.delete(citation.id);
                      }}
                      className={`citations-list__item${
                        citation.id === focusCitationId ? " citations-list__item--highlighted" : ""
                      }`}
                    >
                      {/* No number badge: the <ol> marker already states the position. */}
                      <span className="citations-list__label">{citation.label}</span>
                      <p className="citations-list__snippet">“{citation.snippet}”</p>
                      {citation.url ? (
                        <a
                          href={citation.url}
                          target="_blank"
                          rel="noreferrer"
                          className="button button--outline citations-list__go"
                        >
                          Go to policy
                          <span className="visually-hidden"> (opens in a new tab)</span>
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
          {/* Custom rail: two end buttons plus a thumb that reports scroll position.
              The thumb is not draggable, so it is not a tab stop. */}
          {overflowing ? (
            <div className="citations-panel__rail">
              <span className="citations-panel__rail-track" aria-hidden="true" />
              <button
                type="button"
                className="citations-panel__rail-end citations-panel__rail-end--top"
                aria-label="Scroll to top"
                onClick={() => scrollToEdge("top")}
              />
              <span
                className="citations-panel__rail-thumb"
                aria-hidden="true"
                style={{ "--rail-fraction": scrollFraction } as CSSProperties}
              />
              <button
                type="button"
                className="citations-panel__rail-end citations-panel__rail-end--bottom"
                aria-label="Scroll to bottom"
                onClick={() => scrollToEdge("bottom")}
              />
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
