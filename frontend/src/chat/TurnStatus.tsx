import type { ChatError } from "../shared/api";

// Placeholder shown while a turn is waiting on the backend.
export function PendingAnswer() {
  return (
    <div className="turn__assistant turn__assistant--loading">
      <span className="visually-hidden">Assistant: </span>
      <LoadingDots />
      <span>Finding relevant policy…</span>
    </div>
  );
}

function LoadingDots() {
  return (
    <span className="loading-dots" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

// Failed turn, with a retry button. role="alert" so the failure is announced.
export function TurnError({ error, onRetry }: { error?: ChatError; onRetry: () => void }) {
  return (
    <div className="turn__error" role="alert">
      <p>{errorMessage(error)}</p>
      <button type="button" className="button button--secondary" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

// A 422 is a client bug, so the user gets actionable wording instead.
function errorMessage(error?: ChatError): string {
  if (!error) return "Something went wrong. Please try again.";
  if (error.kind === "network") return error.message;
  if (error.kind === "server") return error.detail;
  return "That request couldn't be sent. Please rephrase and try again.";
}
