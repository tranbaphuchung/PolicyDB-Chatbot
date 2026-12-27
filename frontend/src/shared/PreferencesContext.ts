import { createContext, useContext } from "react";

// UI preferences shared by components several levels down.
export interface Preferences {
  // Settings > Accessibility > Reduce Animations. Also skips the typing effect.
  reduceAnimations: boolean;
}

const defaultPreferences: Preferences = { reduceAnimations: false };

const PreferencesContext = createContext<Preferences>(defaultPreferences);

export const PreferencesProvider = PreferencesContext.Provider;

export function usePreferences(): Preferences {
  return useContext(PreferencesContext);
}
