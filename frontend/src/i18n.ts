// Interface language. The Chinese text in the source is the message key; the
// English catalog maps it to a translation. Anything not yet translated falls
// back to the Chinese original, so pages can be translated one at a time.
//
// The language is chosen once per page load: a saved choice (the `lang`
// cookie, shared with the server so its messages and pages match), else the
// browser's language. Switching saves the choice and reloads the page.
import { EN } from "./locales/en";

export type Lang = "zh" | "en";

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function detect(): Lang {
  const saved = readCookie("lang");
  if (saved === "zh" || saved === "en") return saved;
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of preferred) {
    const code = (tag || "").toLowerCase();
    if (code.startsWith("zh")) return "zh";
    if (code.startsWith("en")) return "en";
  }
  return "en";
}

export const lang: Lang = detect();
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";

export function setLang(next: Lang): void {
  document.cookie = `lang=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  window.location.reload();
}

/** Translate ``zh`` (the Chinese source text) and fill ``{name}`` placeholders. */
export function tr(zh: string, vars?: Record<string, string | number | null | undefined>): string {
  const text = lang === "en" ? EN[zh] ?? zh : zh;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key] ?? "") : whole));
}
