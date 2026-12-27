import { AssistantAnswer } from "./AssistantAnswer";
import { PendingAnswer, TurnError } from "./TurnStatus";
import type { DisplayTurn } from "./useChat";

interface TranscriptProps {
  turns: DisplayTurn[];
  onRetry: (id: string) => void;
  onOpenCitations: (citationId?: string) => void;
  onOpenSettings: () => void;
}

// The conversation list. role="log" + aria-live announces new turns without stealing focus.
export function Transcript({ turns, onRetry, onOpenCitations, onOpenSettings }: TranscriptProps) {
  return (
    <div className="transcript" role="log" aria-live="polite" aria-label="Conversation">
      {turns.map((turn) => (
        <div key={turn.id} className="turn">
          <div className="turn__user">
            <span className="visually-hidden">You said: </span>
            {turn.query}
          </div>

          {turn.status === "pending" && <PendingAnswer />}

          {turn.status === "error" && <TurnError error={turn.error} onRetry={() => onRetry(turn.id)} />}

          {turn.status === "done" && (
            <AssistantAnswer
              turn={turn}
              onOpenCitations={onOpenCitations}
              onOpenSettings={onOpenSettings}
            />
          )}
        </div>
      ))}
    </div>
  );
}
