import { dueAutoReply } from "./autoSend";
import type { Dataset } from "./dataset";
import { SendError } from "./fbSend";
import { localStamp } from "./fbSync";
import { sendToLead } from "./leadSend";
import { fillReply } from "./replySuggest";
import { invalidateCache } from "./sheetCache";
import { upsertRows } from "./sheetsWrite";

const MAX_PER_RUN = 25; // keeps one cron call inside the function time limit

/** Sends every bot reply that is due. Each is saved as an "automated" message (sender_type) so it never counts as an answer for SLA. */
export async function runAutoReplies(ds: Dataset, now: string, tz: string): Promise<{ sent: number; failed: number }> {
  const rules = ds.quickReplies.filter((r) => r.active && r.autoSend);
  const out = { sent: 0, failed: 0 };
  if (!rules.length) return out;
  for (const l of ds.leads) {
    if (out.sent + out.failed >= MAX_PER_RUN) break;
    if (!l.valid || l.dropped) continue;
    const msgs = ds.messages[l.id] ?? [], rule = dueAutoReply(msgs, rules, now);
    if (!rule) continue;
    const text = fillReply(rule.text, l.name);
    let mid: string;
    try { mid = await sendToLead(l, msgs, text); } catch (e) {
      out.failed++; console.error("[auto-reply] not sent:", l.id, e instanceof SendError ? e.message : "error"); continue;
    }
    out.sent++;
    try { // shortcut: if this write fails the next tick may send again; Meta's echo normally fills the row in first. Upgrade: a claim row before sending.
      await upsertRows("messages", ["message_id"], [{ message_id: mid, lead_id: l.id, direction: "out", sender_type: "automated", sender_app: "auto", text, sent_at: localStamp(new Date().toISOString(), tz), attachment_name: "", sent_by: "" }], "upsert");
    } catch (e) { console.error("[auto-reply] sent, but saving failed:", l.id, e instanceof Error ? e.message.replace(/EAA[\w-]{20,}/g, "…") : "error"); }
  }
  if (out.sent) invalidateCache();
  return out;
}
