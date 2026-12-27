import { Dialog } from "../shared/Dialog";
import { DownloadIcon } from "../shared/icons";

interface NewChatDialogProps {
  open: boolean;
  onClose: () => void;
  onDownload: () => void;
  onConfirm: () => void;
}

// Confirms discarding the conversation, since nothing is stored once it is gone.
export function NewChatDialog({ open, onClose, onDownload, onConfirm }: NewChatDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} titleId="new-chat-title" title="Start a new chat">
      <p>
        <strong>Chat history is not stored.</strong> Starting a new chat permanently discards this
        conversation and its citations. Download the transcript first if you need a record.
      </p>
      <div className="dialog__actions dialog__actions--split">
        <button type="button" className="button button--outline" onClick={onDownload}>
          <DownloadIcon /> Download transcript (.txt)
        </button>
        <div className="dialog__actions-group">
          <button type="button" className="button button--outline" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button--danger" onClick={onConfirm}>
            Discard and start new
          </button>
        </div>
      </div>
    </Dialog>
  );
}
