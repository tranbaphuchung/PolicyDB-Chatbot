import type { ApiErrorBody, ChatRequest, ChatResponse } from "./types";

// The three failure modes the UI has to tell apart, per policy_db_reference.md section 5.
export type ChatError =
  | { kind: "network"; message: string }
  | { kind: "server"; status: 500; detail: string }
  | { kind: "validation"; status: 422; detail: unknown };

export class ChatRequestError extends Error {
  readonly error: ChatError;

  constructor(error: ChatError) {
    super(errorSummary(error));
    this.error = error;
  }
}

// Short text for the Error.message field; the UI renders its own wording instead.
function errorSummary(error: ChatError): string {
  if (error.kind === "network") return error.message;
  if (error.kind === "server") return error.detail;
  return "The request was malformed.";
}

// POSTs one chat turn. Dev goes through the Vite proxy; prod is same-origin.
export async function sendChatMessage(
  request: ChatRequest,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    // An aborted request is a deliberate cancel, not a failure to report.
    if (isAbortError(err)) throw err;
    throw new ChatRequestError({
      kind: "network",
      message: "Couldn't reach the server. Check your connection and try again.",
    });
  }

  if (response.status === 422) {
    throw new ChatRequestError({ kind: "validation", status: 422, detail: await safeJson(response) });
  }

  if (response.status === 500) {
    const body = (await safeJson(response)) as Partial<ApiErrorBody> | undefined;
    throw new ChatRequestError({
      kind: "server",
      status: 500,
      detail: body?.detail ?? "Something went wrong answering that question. Please try again.",
    });
  }

  if (!response.ok) {
    throw new ChatRequestError({ kind: "network", message: `Unexpected response (${response.status}).` });
  }

  return (await response.json()) as ChatResponse;
}

// True for the DOMException fetch throws when an AbortController cancels a request.
export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

// Parses a JSON body, returning undefined rather than throwing on malformed JSON.
async function safeJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}
