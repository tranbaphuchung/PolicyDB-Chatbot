import { ROLE_LABELS } from "../shared/types";
import type { Role } from "../shared/types";

interface AnsweringAsProps {
  role: Role;
  onOpenSettings: () => void;
}

// "Answering as X. Change in Settings" line, shown on the landing screen and each answer.
// The link always opens the live Settings, even where `role` is a past turn's role.
export function AnsweringAs({ role, onOpenSettings }: AnsweringAsProps) {
  return (
    <>
      Answering as <strong>{ROLE_LABELS[role]}</strong>. Change in{" "}
      <button type="button" className="link-button link-button--inline" onClick={onOpenSettings}>
        Settings
      </button>
    </>
  );
}
