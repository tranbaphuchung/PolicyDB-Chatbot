import { useEffect, useRef, useState } from "react";
import { CitationsDialog } from "../citations/CitationsDialog";
import { Composer } from "../composer/Composer";
import { Transcript } from "../chat/Transcript";
import { downloadTranscript } from "../chat/downloadTranscript";
import { useChat } from "../chat/useChat";
import { SettingsDialog } from "../settings/SettingsDialog";
import { useResolvedTheme } from "../settings/useResolvedTheme";
import type { Appearance } from "../settings/useResolvedTheme";
import { PreferencesProvider } from "../shared/PreferencesContext";
import type { Role } from "../shared/types";
import { AppHeader } from "./AppHeader";
import { LandingScreen } from "./LandingScreen";
import { NewChatDialog } from "./NewChatDialog";
import { WelcomeDialog } from "./WelcomeDialog";

// Owns the app's shared state and picks between the landing screen and the chat screen.
export default function App() {
  const [role, setRole] = useState<Role>("student");
  const [appearance, setAppearance] = useState<Appearance>("system");
  const [reduceAnimations, setReduceAnimations] = useState(false);
  const [draft, setDraft] = useState("");
  const [citationsOpen, setCitationsOpen] = useState(false);
  const [highlightedCitationId, setHighlightedCitationId] = useState<string | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(true);

  const chat = useChat(role);
  const theme = useResolvedTheme(appearance);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Lets plain CSS transitions honour the setting too, not just Motion's animations.
  useEffect(() => {
    document.documentElement.setAttribute("data-reduce-motion", String(reduceAnimations));
  }, [reduceAnimations]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.turns.length]);

  const hasHistory = chat.turns.length > 0;

  const handleSend = (query: string) => {
    setDraft("");
    chat.send(query);
  };

  const requestNewChat = () => {
    if (!hasHistory) return;
    setNewChatOpen(true);
  };

  const confirmNewChat = () => {
    chat.newConversation();
    setNewChatOpen(false);
  };

  // A citation id is only passed by an inline marker, which highlights that entry.
  const openCitations = (citationId?: string) => {
    setHighlightedCitationId(citationId ?? null);
    setCitationsOpen(true);
  };

  const closeCitations = () => {
    setCitationsOpen(false);
    setHighlightedCitationId(null);
  };

  const openSettings = () => setSettingsOpen(true);

  return (
    <PreferencesProvider value={{ reduceAnimations }}>
      {/* tabIndex on #main is what makes this actually move focus, not just scroll. */}
      <a href="#main" className="skip-link">
        Skip to conversation
      </a>

      <div className="app">
        <AppHeader
          hasHistory={hasHistory}
          reduceAnimations={reduceAnimations}
          onNewChat={requestNewChat}
          onDownload={() => void downloadTranscript(chat.turns)}
          onOpenCitations={() => openCitations()}
          onOpenSettings={openSettings}
        />

        {/* .app__main is the only scroll container, so the page itself never scrolls. */}
        <main id="main" tabIndex={-1} className="app__main">
          {!hasHistory ? (
            <LandingScreen
              role={role}
              draft={draft}
              onDraftChange={setDraft}
              onSubmit={handleSend}
              sending={chat.isSending}
              onOpenSettings={openSettings}
            />
          ) : (
            <div className="chat">
              <div className="chat__scroll">
                <Transcript
                  turns={chat.turns}
                  onRetry={chat.retry}
                  onOpenCitations={openCitations}
                  onOpenSettings={openSettings}
                />
                <div ref={transcriptEndRef} />
              </div>
              <div className="chat__composer">
                <Composer
                  id="composer-chat"
                  value={draft}
                  onChange={setDraft}
                  onSubmit={handleSend}
                  disabled={chat.isSending}
                  footnote="Chat history is not stored. Download the transcript before starting a new chat."
                />
              </div>
            </div>
          )}
        </main>
      </div>

      <WelcomeDialog open={welcomeOpen} onClose={() => setWelcomeOpen(false)} />

      <CitationsDialog
        open={citationsOpen}
        onClose={closeCitations}
        turns={chat.turns}
        focusCitationId={highlightedCitationId}
      />

      <NewChatDialog
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        onDownload={() => void downloadTranscript(chat.turns)}
        onConfirm={confirmNewChat}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        role={role}
        onRole={setRole}
        appearance={appearance}
        onAppearance={setAppearance}
        reduceAnimations={reduceAnimations}
        onReduceAnimations={setReduceAnimations}
      />
    </PreferencesProvider>
  );
}
