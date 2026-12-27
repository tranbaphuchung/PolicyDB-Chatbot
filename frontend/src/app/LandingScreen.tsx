import { AnsweringAs } from "../chat/AnsweringAs";
import { Composer } from "../composer/Composer";
import { ChevronIcon } from "../shared/icons";
import type { Role } from "../shared/types";

const FAQ_SUGGESTIONS = [
  { short: "Extension if unwell", full: "Can I get an extension on an assignment if I'm unwell?" },
  { short: "Late penalty", full: "What is the penalty for submitting an assessment late?" },
  { short: "Special consideration", full: "How do I apply for special consideration?" },
  { short: "Academic misconduct", full: "What counts as academic misconduct?" },
  { short: "Use of AI tools", full: "What is the policy on using AI tools for assessments?" },
];

interface LandingScreenProps {
  role: Role;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: (query: string) => void;
  sending: boolean;
  onOpenSettings: () => void;
}

// The first screen: prompt, composer, and starter questions. Shown until a turn exists.
export function LandingScreen({
  role,
  draft,
  onDraftChange,
  onSubmit,
  sending,
  onOpenSettings,
}: LandingScreenProps) {
  return (
    <div className="landing">
      <h2 className="landing__heading">Ask a policy question…</h2>
      <Composer
        id="composer-landing"
        value={draft}
        onChange={onDraftChange}
        onSubmit={onSubmit}
        disabled={sending}
      />
      <div className="landing__meta">
        <span>
          <AnsweringAs role={role} onOpenSettings={onOpenSettings} />
        </span>
        <span>History not stored</span>
      </div>
      {/* A suggestion fills the composer rather than sending, so it can be edited first. */}
      <div className="landing__suggestions">
        {FAQ_SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion.short}
            type="button"
            className="pill"
            onClick={() => onDraftChange(suggestion.full)}
          >
            {suggestion.short}
            <ChevronIcon />
          </button>
        ))}
      </div>
    </div>
  );
}
