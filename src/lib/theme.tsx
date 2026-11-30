// =====================================================================================
// FILE: src/lib/theme.tsx  -  THEME SYSTEM (3 colour themes) via React Context + <html data-theme>
// + localStorage
// =====================================================================================
// KEYWORDS: createContext / useContext (Context API), Provider component, useEffect (read/write
// localStorage), document.documentElement.dataset.theme (CSS variable switch), THREE colours as hex
// because WebGL shaders cannot read CSS variables.
// FLOW: user clicks the header button -> cycle() -> setName(next) -> effect writes data-theme on
// <html> (CSS variables change instantly) + saves to localStorage -> 3D scenes read theme.three.*
// from context.
// CROSS-Q: WHY Context and not Redux/props?  A: tiny global value read in a few places (Header, 3D
// scenes); Context is enough. WHY keep colours for 3D in JS?  A: three.js materials need real
// colour values, not var(--x). WHY a brief flash of the default theme on load?  A: localStorage is
// not readable on the server, so the first render uses 'night' and the saved theme is applied right
// after hydration.
// 'use client': uses state, effects and localStorage.
"use client";

// Context + hooks used below.
import { createContext, useContext, useEffect, useState } from "react";

/**
 * Multi-theme system. Each theme swaps the CSS custom properties on <html>
 * via data-theme, and exposes accent hexes for the WebGL scenes (shader/material
 * colors can't read CSS vars).
 */
// ThemeName: the three theme ids (union type).
export type ThemeName = "night" | "turf" | "royal";

// ThemeDef: what a theme contains (id, label, emoji icon, and colours for the 3D scenes).
export interface ThemeDef {
  name: ThemeName;
  label: string;
  icon: string;
  // `three` colours: glow (key light/core), cool and warm (secondary lights), particles (floating
  // dots).
  /** Colors fed to 3D scenes. */
  three: {
    glow: string; // core / key light
    cool: string; // secondary light
    warm: string; // tertiary light
    particles: string;
  };
}

// THEMES: the list of available themes (order = the order cycle() goes through).
export const THEMES: ThemeDef[] = [
  {
    // Night Match (default): dark with green/ice/purple accents.
    name: "night",
    label: "Night Match",
    icon: "🌙",
    three: { glow: "#1ad17a", cool: "#8fd8ff", warm: "#9945ff", particles: "#8fd8ff" },
  },
  {
    // Turf: lime/green pitch palette.
    name: "turf",
    label: "Turf",
    icon: "🌿",
    three: { glow: "#c6ff3d", cool: "#3ddb84", warm: "#ffcf5c", particles: "#c6ff3d" },
  },
  {
    // Royal: purple/blue/gold palette.
    name: "royal",
    label: "Royal",
    icon: "👑",
    three: { glow: "#9945ff", cool: "#5aa2ff", warm: "#ffcf5c", particles: "#b28dff" },
  },
];

// localStorage key where the choice is saved.
const KEY = "matchpulse.theme";

// createContext(defaultValue): the default is used only if a component reads the context OUTSIDE a
// ThemeProvider (then setTheme/cycle are harmless no-ops).
const ThemeContext = createContext<{
  theme: ThemeDef;
  setTheme: (name: ThemeName) => void;
  cycle: () => void;
}>({ theme: THEMES[0], setTheme: () => {}, cycle: () => {} });

// ThemeProvider: owns the state and shares it with the whole app (mounted in layout.tsx).
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // State holds only the NAME; the full theme object is derived below. Initial 'night' = same on
  // server and first client render (avoids hydration mismatch).
  const [name, setName] = useState<ThemeName>("night");

  // Effect 1 (runs once on mount): load the saved theme from localStorage.
  useEffect(() => {
    // localStorage exists only in the browser, so it must be read inside an effect, not during
    // render.
    const stored = localStorage.getItem(KEY) as ThemeName | null;
    // Accept it only if it is a known theme (guards against stale/garbage values).
    if (stored && THEMES.some((t) => t.name === stored)) setName(stored);
  }, []);

  // Effect 2 (runs on mount and whenever `name` changes): apply and persist the theme.
  useEffect(() => {
    // Setting data-theme on <html> makes the matching CSS variable block in globals.css apply
    // instantly.
    document.documentElement.dataset.theme = name;
    // Save the choice. HONEST NOTE: no try/catch, so it would throw if storage is blocked (private
    // mode).
    localStorage.setItem(KEY, name);
  }, [name]);

  // Derive the full theme object from the name (fallback to the first theme).
  const theme = THEMES.find((t) => t.name === name) ?? THEMES[0];
  // cycle(): advance to the next theme, wrapping around with modulo.
  const cycle = () => {
    const i = THEMES.findIndex((t) => t.name === name);
    setName(THEMES[(i + 1) % THEMES.length].name);
  };

  // Provide { theme, setTheme, cycle } to every descendant.
  return (
    <ThemeContext.Provider value={{ theme, setTheme: setName, cycle }}>
      {children}
    </ThemeContext.Provider>
  );
}

// useTheme(): small custom hook so components don't need to import the context object.
export function useTheme() {
  return useContext(ThemeContext);
}
