import { useRef, useState } from "react";
import type { KeyboardEvent, SubmitEvent } from "react";
import { motion } from "motion/react";
import { MicIcon, SendIcon } from "../shared/icons";

// Taller than this and the textarea scrolls instead of growing.
const MAX_TEXTAREA_HEIGHT = 160;

interface ComposerProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  disabled: boolean;
  // Shown under the field on the landing screen only.
  footnote?: string;
}

// The message input, used on both the landing screen and the chat screen.
// Dictate is an intentionally inert placeholder until a dictation library is added.
export function Composer({ id, value, onChange, onSubmit, disabled, footnote }: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Once send appears it stays; clearing the field never hides it again.
  const [sendRevealed, setSendRevealed] = useState(false);
  if (!sendRevealed && value.trim() !== "") setSendRevealed(true);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSubmit(trimmed);
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    submit();
  };

  // Enter sends; Shift+Enter inserts a newline.
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  // Grow to fit content. Reset to auto first so it can shrink.
  const handleInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  };

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <label htmlFor={id} className="visually-hidden">
        Ask about a policy
      </label>
      <div className="composer__field">
        <textarea
          id={id}
          ref={textareaRef}
          className="composer__input"
          placeholder="Ask about a policy…"
          rows={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
        />
        <div className="composer__toolbar">
          <div className="composer__toolbar-right">
            {/* `layout` slides dictate left when send appears beside it. */}
            <motion.button
              layout
              type="button"
              className="composer__tool"
              aria-label="Dictate (coming soon)"
              disabled
            >
              <MicIcon />
            </motion.button>
            {sendRevealed && (
              <motion.button
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.32 }}
                type="submit"
                className="composer__send"
                disabled={disabled || value.trim() === ""}
                aria-label="Send"
              >
                <SendIcon />
              </motion.button>
            )}
          </div>
        </div>
      </div>
      {footnote ? <p className="composer__footnote">{footnote}</p> : null}
    </form>
  );
}
