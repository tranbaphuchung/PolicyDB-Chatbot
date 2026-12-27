import { useEffect, useState } from "react";

export type Appearance = "light" | "dark" | "system";

// Turns the Appearance setting into the theme to apply, following the OS for "system".
export function useResolvedTheme(appearance: Appearance): "light" | "dark" {
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false,
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    query.addEventListener("change", handler);
    return () => query.removeEventListener("change", handler);
  }, []);

  if (appearance === "system") return systemDark ? "dark" : "light";
  return appearance;
}
