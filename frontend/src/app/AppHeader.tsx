import { AnimatePresence, LayoutGroup, motion, MotionConfig } from "motion/react";
import { DownloadIcon, ListIcon, PlusIcon, SettingsIcon } from "../shared/icons";

interface AppHeaderProps {
  // New chat, Download and Citations only exist once there is a conversation.
  hasHistory: boolean;
  reduceAnimations: boolean;
  onNewChat: () => void;
  onDownload: () => void;
  onOpenCitations: () => void;
  onOpenSettings: () => void;
}

// MotionConfig keeps the header layout and the chat button fade on one timing.
// LayoutGroup measures them together, so the slide is not thrown off by the fade.
export function AppHeader({
  hasHistory,
  reduceAnimations,
  onNewChat,
  onDownload,
  onOpenCitations,
  onOpenSettings,
}: AppHeaderProps) {
  // Motion's reducedMotion only covers positional values, so opacity needs this too.
  const fadeTransition = reduceAnimations ? { duration: 0 } : undefined;

  return (
    <header className="app__header">
      <MotionConfig
        transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
        reducedMotion={reduceAnimations ? "always" : "user"}
      >
        <LayoutGroup>
          <div className={`app__header-top${hasHistory ? " app__header-top--chat" : ""}`}>
            <h1 className="app__logo">
              <motion.button
                layout
                type="button"
                className="app__logo-button"
                disabled={!hasHistory}
                onClick={onNewChat}
                aria-haspopup="dialog"
                aria-label="Policy DB, start a new chat"
              >
                Policy DB
              </motion.button>
            </h1>
            <div className="app__header-actions">
              <AnimatePresence>
                {hasHistory && [
                  <motion.button
                    key="new-chat"
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={fadeTransition}
                    type="button"
                    className="button button--outline"
                    onClick={onNewChat}
                    aria-haspopup="dialog"
                  >
                    <PlusIcon /> New chat
                  </motion.button>,
                  <motion.button
                    key="download"
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={fadeTransition}
                    type="button"
                    className="button button--outline"
                    onClick={onDownload}
                  >
                    <DownloadIcon /> Download
                  </motion.button>,
                  <motion.button
                    key="citations"
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={fadeTransition}
                    type="button"
                    className="button button--outline"
                    onClick={onOpenCitations}
                    aria-haspopup="dialog"
                  >
                    <ListIcon /> Citations
                  </motion.button>,
                ]}
              </AnimatePresence>
              <motion.a
                layout
                className="button button--outline app__repository-link"
                href="https://github.com/tranbaphuchung/PolicyDB-Chatbot"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub repository (opens in a new tab)"
              >
                GitHub
              </motion.a>
              <motion.button
                layout
                type="button"
                className="button button--outline"
                onClick={onOpenSettings}
                aria-haspopup="dialog"
              >
                <SettingsIcon /> Settings
              </motion.button>
            </div>
          </div>
        </LayoutGroup>
      </MotionConfig>
    </header>
  );
}
