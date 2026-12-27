import { Dialog } from "../shared/Dialog";

// First-run explainer, shown once per page load.
export function WelcomeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} titleId="welcome-title" title="Welcome to Policy DB">
      <p>
        <strong>What this is:</strong> an AI assistant for asking questions about La Trobe University
        policy in plain language. Every answer is paired with citations back to the source policy. Use
        the citations button (top right) any time to see exactly where an answer came from.
      </p>
      <p>
        <strong>Role:</strong> pick Student, Researcher, or Staff on the home screen (or in Settings,
        top right, any time). This determines which policy set answers apply to.
      </p>
      <p>
        <strong>Sessions aren't saved.</strong> If you want to keep a record of this conversation, use
        the download button (top right) to export it as a transcript before you close the tab.
      </p>
      <div className="callout">
        <p>
          <strong>Dev build:</strong> this is running on local development hardware, not the production
          server. Response times here are noticeably slower than they'll be in the deployed system.
          That's a hardware and environment difference (laptop vs. server), not a reflection of
          real-world performance.
        </p>
      </div>
      <div className="dialog__actions dialog__actions--block">
        <button type="button" className="button button--primary button--block" onClick={onClose}>
          Get started
        </button>
      </div>
    </Dialog>
  );
}
