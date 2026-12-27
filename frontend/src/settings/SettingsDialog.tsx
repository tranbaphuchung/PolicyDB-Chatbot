import { useRef, useState } from "react";
import { Dialog } from "../shared/Dialog";
import { ROLES, ROLE_LABELS } from "../shared/types";
import type { Role } from "../shared/types";
import type { Appearance } from "./useResolvedTheme";

const ROLE_OPTIONS = ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }));

const APPEARANCE_OPTIONS: { value: Appearance; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  role: Role;
  onRole: (role: Role) => void;
  appearance: Appearance;
  onAppearance: (appearance: Appearance) => void;
  reduceAnimations: boolean;
  onReduceAnimations: (value: boolean) => void;
}

// Settings panel. Appearance and Reduce Animations preview live; role waits for Save.
// Closing any other way reverts the live previews to the values the dialog opened with.
export function SettingsDialog({
  open,
  onClose,
  role,
  onRole,
  appearance,
  onAppearance,
  reduceAnimations,
  onReduceAnimations,
}: SettingsDialogProps) {
  const [draftRole, setDraftRole] = useState(role);
  const [committedAppearance, setCommittedAppearance] = useState(appearance);
  const [committedReduceAnimations, setCommittedReduceAnimations] = useState(reduceAnimations);
  const saving = useRef(false);

  // Re-read the committed values each time the dialog opens, without an extra render pass.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraftRole(role);
      setCommittedAppearance(appearance);
      setCommittedReduceAnimations(reduceAnimations);
    }
  }

  // Every close route ends here, including the dialog's own close event after Save,
  // so `saving` is what stops that second pass from undoing what Save just applied.
  const handleClose = () => {
    if (!saving.current) {
      onAppearance(committedAppearance);
      onReduceAnimations(committedReduceAnimations);
    }
    saving.current = false;
    onClose();
  };

  const save = () => {
    saving.current = true;
    onRole(draftRole);
    setCommittedAppearance(appearance);
    setCommittedReduceAnimations(reduceAnimations);
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} titleId="settings-title" title="Settings">
      <div className="settings-section">
        <h3 className="settings-section__title">General</h3>
        <fieldset className="settings-group">
          <legend>
            Role
            <span className="settings-group__hint">Determines which policy set answers apply to.</span>
          </legend>
          <SegmentedControl
            name="role"
            ariaLabel="Role"
            options={ROLE_OPTIONS}
            value={draftRole}
            onChange={setDraftRole}
          />
        </fieldset>

        <fieldset className="settings-group">
          <legend>Appearance</legend>
          <SegmentedControl
            name="appearance"
            ariaLabel="Appearance"
            options={APPEARANCE_OPTIONS}
            value={appearance}
            onChange={onAppearance}
          />
        </fieldset>
      </div>

      <div className="settings-section">
        <h3 className="settings-section__title">Accessibility</h3>
        <fieldset className="settings-group">
          <legend>
            Reduce Animations
            <span className="settings-group__hint">
              Turns off all animations across the site, including message typing, header transitions,
              and popup effects.
            </span>
          </legend>
          <label className="settings-toggle">
            <input
              type="checkbox"
              checked={reduceAnimations}
              onChange={(e) => onReduceAnimations(e.target.checked)}
            />
            <span className="settings-toggle__switch" aria-hidden="true" />
            <span>{reduceAnimations ? "On" : "Off"}</span>
          </label>
        </fieldset>
      </div>

      <div className="dialog__actions">
        <button type="button" className="button button--secondary" onClick={handleClose}>
          Cancel
        </button>
        <button type="button" className="button button--primary" onClick={save}>
          Save
        </button>
      </div>
    </Dialog>
  );
}

interface SegmentedControlProps<T extends string> {
  // Groups the radios in the DOM, so arrow keys move between them.
  name: string;
  ariaLabel: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

// A row of visually hidden radios styled as one segmented button group.
function SegmentedControl<T extends string>({
  name,
  ariaLabel,
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => (
        <label key={option.value} className="segmented__option">
          <input
            type="radio"
            name={name}
            className="visually-hidden"
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
