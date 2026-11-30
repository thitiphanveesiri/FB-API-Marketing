// Pure: which bot reply (if any) is due for a chat right now. No I/O — the tick route sends it.
import { suggestReplies } from "./replySuggest";
import { isClosingMessage, minutesBetween } from "./sla";
import type { Message, QuickReply } from "./types";

/** Older than this and the customer has waited long enough that a canned line would only look odd (also stops a blast when auto-send is first switched on). */
export const AUTO_MAX_AGE_MIN = 120;

/** The customer's unanswered messages (the recent ones; an old unanswered message is left to the people) are those after the last message WE sent (a person or the bot). If a person already answered, or the bot
 *  already did for this message, nothing is due: one bot reply per customer message. Closing messages ("ok", "thanks", stickers) are ignored. */
export function dueAutoReply(msgs: Message[], rules: QuickReply[], now: string): QuickReply | null {
  let i = msgs.length; while (i > 0 && msgs[i - 1].direction !== "out") i--;
  const waiting = msgs.slice(i).filter((m) => m.direction === "in" && !isClosingMessage(m.text) && minutesBetween(m.at, now) <= AUTO_MAX_AGE_MIN);
  if (!waiting.length) return null;
  const age = minutesBetween(waiting[0].at, now);
  return suggestReplies(waiting.map((m) => m.text).join(" "), rules.filter((r) => r.autoSend && age >= r.delayMin), 1)[0] ?? null;
}
