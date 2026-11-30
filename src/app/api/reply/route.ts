import { connection, NextResponse } from "next/server";
import { fail, noStore, userGate } from "@/lib/adminGate";
import { sendToLead } from "@/lib/leadSend";
import { SendError } from "@/lib/fbSend";
import { localStamp } from "@/lib/fbSync";
import { invalidateCache } from "@/lib/sheetCache";
import { upsertRows } from "@/lib/sheetsWrite";
import { roleCan } from "@/lib/queries";

export const maxDuration = 30;

/** Send a Messenger reply from the dashboard and record WHO sent it (messages.sent_by) — that is what SLA attributes the reply to. */
export async function POST(req: Request) {
  await connection();
  const g = await userGate(req); if ("err" in g) return g.err;
  try {
    const b = (await req.json()) as { leadId?: string; text?: string };
    const text = (b.text ?? "").trim();
    if (!b.leadId || !text) return fail(400, "พิมพ์ข้อความก่อนส่ง");
    if (text.length > 2000) return fail(400, "ข้อความยาวเกินไป (สูงสุด 2,000 ตัวอักษร)");
    const { mapped, me } = g;
    if (!roleCan.editLeads(me.role)) return fail(403, "บทบาทของคุณตอบแชทไม่ได้");
    const lead = mapped.dataset.leads.find((l) => l.id === b.leadId);
    if (!lead) return fail(404, "ไม่พบลีดนี้");
    if (me.role === "Sales Representative" && lead.repId && lead.repId !== me.id) return fail(403, "ตอบได้เฉพาะลีดที่ได้รับมอบหมาย");
    const tz = process.env.APP_TZ || "Asia/Bangkok";
    const mid = await sendToLead(lead, mapped.dataset.messages[lead.id] ?? [], text);

    const at = localStamp(new Date().toISOString(), tz);
    // From here the customer HAS the message. If the sheet write fails we still answer ok (saved:false): an error here would make the
    // admin press Send again and the customer would get the same message twice. Meta's echo (webhook) fills the sheet in anyway.
    const upd: Record<string, string | boolean> = { lead_id: lead.id, last_contact_at: at, last_message: text.slice(0, 300), unread: false };
    if (me.role === "Sales Representative" && !lead.repId) upd.assigned_to = me.id; // the first salesperson to answer owns the case
    if (lead.status === "Not Responded") { upd.status = "Average"; upd.quality = "Average"; }
    let saved = true;
    try {
      // upsert: Meta's echo of this message may already be saved without a sender — this fills in sent_by
      await upsertRows("messages", ["message_id"], [{ message_id: mid, lead_id: lead.id, direction: "out", sender_type: "human", text, sent_at: at, attachment_name: "", sent_by: me.id }], "upsert");
      await upsertRows("leads", ["lead_id"], [upd], "updateOnly");
    } catch (e) { saved = false; console.error("[api/reply] sent, but the sheet write failed:", e instanceof Error ? e.message.replace(/EAA[\w-]{20,}/g, "…") : "error"); }
    invalidateCache();
    return NextResponse.json({ ok: true, messageId: mid, at, status: upd.status ?? lead.status, saved }, noStore);
  } catch (e) {
    if (e instanceof SendError) return fail(e.status, e.message);
    console.error("[api/reply]", e instanceof Error ? e.message.replace(/EAA[\w-]{20,}/g, "…") : "error");
    return fail(502, "ส่งข้อความไม่สำเร็จ (ข้อความยังไม่ถูกส่งถึงลูกค้า) ลองใหม่อีกครั้ง");
  }
}
