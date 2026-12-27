import { isAbortError } from "../shared/api";
import { ROLE_LABELS } from "../shared/types";
import type { DisplayTurn } from "./useChat";

// The File System Access API is Chromium-only and missing from some TS lib versions.
type SaveFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{
  createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
}>;

// Renders the conversation as the plain text body of the downloaded .txt file.
export function buildTranscriptText(turns: DisplayTurn[]): string {
  const lines: string[] = [
    "POLICY DB: conversation transcript",
    `Downloaded ${new Date().toLocaleString()}`,
    "",
  ];

  for (const turn of turns) {
    lines.push(`You (${ROLE_LABELS[turn.role]}): ${turn.query}`, "");

    if (turn.status === "done") {
      lines.push(`Assistant: ${turn.answer}`, "");
      if (turn.citations?.length) {
        lines.push("Sources:");
        for (const citation of turn.citations) {
          lines.push(`- ${citation.label}${citation.url ? ` (${citation.url})` : ""}`);
        }
        lines.push("");
      }
      if (turn.escalation) {
        lines.push(`Note: ${turn.escalationReason ?? "This may be worth checking with the relevant office."}`, "");
      }
    } else if (turn.status === "error") {
      lines.push("Assistant: (this message failed to send)", "");
    }

    lines.push("---", "");
  }

  return lines.join("\n");
}

// Saves the transcript, preferring Chromium's native Save As dialog when it exists.
export async function downloadTranscript(turns: DisplayTurn[]) {
  const text = buildTranscriptText(turns);
  const suggestedName = `policy-db-transcript-${Date.now()}.txt`;

  const showSaveFilePicker = (window as unknown as { showSaveFilePicker?: SaveFilePicker })
    .showSaveFilePicker;

  if (showSaveFilePicker) {
    try {
      const handle = await showSaveFilePicker({
        suggestedName,
        types: [{ description: "Text file", accept: { "text/plain": [".txt"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return;
    } catch (err) {
      // Cancelling the picker is a deliberate "never mind", so do not fall back.
      if (isAbortError(err)) return;
      // Any other failure falls through to the anchor download rather than losing the export.
    }
  }

  saveViaAnchor(text, suggestedName);
}

// Fallback download for Firefox and Safari, which have no save picker.
function saveViaAnchor(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
