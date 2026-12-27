import { useCallback, useRef, useState } from "react";
import { ChatRequestError, isAbortError, sendChatMessage } from "../shared/api";
import type { ChatError } from "../shared/api";
import type { ChatTurn, Citation, Role } from "../shared/types";

// One turn as the UI renders it: the wire format plus status and error state.
export interface DisplayTurn {
  id: string;
  query: string;
  // The role active when this turn was sent, so old answers keep their own label.
  role: Role;
  status: "pending" | "done" | "error";
  answer?: string;
  citations?: Citation[];
  escalation?: boolean;
  escalationReason?: string | null;
  error?: ChatError;
}

let nextId = 0;
const makeId = () => `turn-${++nextId}`;

// Builds the `history` field of a request from the turns before `upToIndex`.
// Pending and failed turns are skipped: they have no answer to send back.
function buildHistory(turns: DisplayTurn[], upToIndex: number): ChatTurn[] {
  return turns
    .slice(0, upToIndex)
    .filter((turn) => turn.status === "done")
    .map((turn) => ({
      query: turn.query,
      answer: turn.answer ?? "",
      citation_ids: (turn.citations ?? []).map((citation) => citation.id),
    }));
}

// Holds the conversation in memory only: no cookies or storage, so a refresh clears it.
// Only one request runs at a time; callers must check `isSending` before calling send.
export function useChat(role: Role) {
  const [turns, setTurns] = useState<DisplayTurn[]>([]);
  const [isSending, setIsSending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const updateTurn = useCallback((id: string, changes: Partial<DisplayTurn>) => {
    setTurns((prev) => prev.map((turn) => (turn.id === id ? { ...turn, ...changes } : turn)));
  }, []);

  const runTurn = useCallback(
    async (id: string, query: string, history: ChatTurn[]) => {
      setIsSending(true);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const response = await sendChatMessage({ query, role, history }, controller.signal);
        updateTurn(id, {
          status: "done",
          answer: response.text,
          citations: response.citations,
          escalation: response.escalation,
          escalationReason: response.escalation_reason,
          error: undefined,
        });
      } catch (err) {
        // An abort means "new chat" tore this turn down, so leave its state alone.
        if (isAbortError(err)) return;
        const error: ChatError =
          err instanceof ChatRequestError
            ? err.error
            : { kind: "network", message: "Something went wrong. Please try again." };
        updateTurn(id, { status: "error", error });
      } finally {
        setIsSending(false);
        abortRef.current = null;
      }
    },
    [role, updateTurn],
  );

  const send = useCallback(
    (query: string) => {
      const id = makeId();
      const history = buildHistory(turns, turns.length);
      setTurns((prev) => [...prev, { id, query, role, status: "pending" }]);
      void runTurn(id, query, history);
    },
    [turns, role, runTurn],
  );

  // Resends a failed turn with the same history it originally had, not the latest.
  const retry = useCallback(
    (id: string) => {
      const index = turns.findIndex((turn) => turn.id === id);
      if (index === -1) return;
      const history = buildHistory(turns, index);
      updateTurn(id, { status: "pending", error: undefined });
      void runTurn(id, turns[index].query, history);
    },
    [turns, runTurn, updateTurn],
  );

  const newConversation = useCallback(() => {
    abortRef.current?.abort();
    setTurns([]);
  }, []);

  return { turns, isSending, send, retry, newConversation };
}
