"use client";

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "hf_theme";

const listeners = new Set<() => void>();
let cached: Theme | null = null;

function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getThemeSnapshot(): Theme {
  if (cached) return cached;
  if (typeof window === "undefined") return "light";
  cached =
    window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  return cached;
}

function getServerThemeSnapshot(): Theme {
  return "light";
}

export function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  if (theme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

export function setTheme(theme: Theme) {
  cached = theme;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, theme);
  }
  applyTheme(theme);
  listeners.forEach((listener) => listener());
}

/** Tema aktif; membaca localStorage tanpa setState di dalam effect. */
export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
}
