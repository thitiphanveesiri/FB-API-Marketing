import type { QuickReply } from "./types";

const norm = (s: string) => s.toLowerCase().normalize("NFC");

/** Active rules whose keywords appear in the customer's text, most keyword hits first (ties keep sheet order). A keyword of just "*" matches any text, ranked below real keywords. */
export function suggestReplies(text: string, rules: QuickReply[], max = 4): QuickReply[] {
  const t = norm(text);
  if (!t.trim()) return [];
  return rules
    .map((r, i) => ({ r, i, hits: r.active ? r.keywords.split(/[,;\n]/).map((k) => norm(k).trim()).reduce((n, k) => n + (k === "*" ? 1 : k && t.includes(k) ? 2 : 0), 0) : 0 }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.i - b.i)
    .slice(0, max)
    .map((x) => x.r);
}

export const fillReply = (text: string, name: string) => text.replace(/\{name\}/g, name);
