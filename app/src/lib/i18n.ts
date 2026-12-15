"use client";
import { createContext, useContext, useSyncExternalStore } from "react";

// El idioma del sitio. Mismo patron que el tema: un store externo que se lee con
// `useSyncExternalStore`, persistido en localStorage, y resuelto por un script inline en
// el `<head>` antes del primer pintado. Asi no hay parpadeo de idioma ni de tema.
//
// Cada componente trae su propio diccionario en vez de compartir uno gigante: mantiene
// el copy junto al markup que lo usa, y evita que un archivo central se vuelva el cuello
// de botella de cada cambio.
export type Lang = "en" | "es";
export const LANGS: Lang[] = ["en", "es"];
export const LANG_LABEL: Record<Lang, string> = { en: "EN", es: "ES" };

const KEY = "vespi-lang";
const EVENT = "vespi-lang-change";
let fallback: Lang = "en";

function subscribe(callback: () => void) {
  // A switch made in another tab arrives as a storage event: this tab's <html lang> follows it, as setLang does here.
  const fromStorage = () => {
    document.documentElement.lang = snapshot();
    callback();
  };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", fromStorage);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", fromStorage);
  };
}

function snapshot(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "es" || saved === "en" ? saved : /^es\b/i.test(navigator.languages?.[0] || navigator.language) ? "es" : "en";
  } catch {
    return fallback;
  }
}

// The language the server chose for the first paint (from ?lang=, the saved cookie or Accept-Language), so a
// browser in Spanish never sees English before hydration. Without a provider it stays "en", as before.
const InitialLang = createContext<Lang>("en");
export const InitialLangProvider = InitialLang.Provider;

export function useLang(): Lang {
  const initial = useContext(InitialLang);
  return useSyncExternalStore(subscribe, snapshot, () => initial);
}

export function setLang(next: Lang) {
  fallback = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {}
  // Mirrored in a cookie so the server paints the next visit in the chosen language.
  document.cookie = `${KEY}=${next}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = next;
  window.dispatchEvent(new Event(EVENT));
}
