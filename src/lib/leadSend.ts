import { loadChannels, type Channel } from "@/lib/channels";
import { channelOf, type Lead, type Message } from "@/lib/types";
import { psidOf, minutesSinceCustomer, sendText, SendError, WINDOW_HOURS } from "@/lib/fbSend";
import { instagramRecipientFor } from "@/lib/instagramWebhook";
import { externalRecipientOf } from "@/lib/externalWebhook";
import { sendExternalText } from "@/lib/externalSend";
import { metaApiVersion } from "@/lib/metaApi";

/** Sends `text` to the customer of `lead` on its own channel (Messenger, Instagram, LINE, WhatsApp, WeChat) and returns Meta's/the platform's message id.
 *  Shared by the dashboard reply (a person) and the auto-reply tick (the bot). Throws SendError with a message safe to show. */
export async function sendToLead(lead: Lead, msgs: Message[], text: string): Promise<string> {
  const channel = channelOf(lead);
  if (channel === "instagram" && Buffer.byteLength(text, "utf8") >= 1000) throw new SendError("ข้อความ Instagram ต้องสั้นกว่า 1,000 ไบต์", 400);
  const channels = await loadChannels();
  let ch: Channel | undefined;
  let externalRecipient: string | null = null;
  const external = channel === "line" || channel === "whatsapp" || channel === "wechat", extLabel = channel === "line" ? "LINE" : channel === "wechat" ? "WeChat" : "WhatsApp";
  if (external) {
    ch = channels.find((item) => item.channel === channel && item.active && item.accessToken && item.sheetPageId === lead.pageId && externalRecipientOf(lead.id, channel, item.accountId) !== null);
    if (!ch) throw new SendError(`${extLabel} นี้ยังไม่ได้เชื่อมตอบกลับ — ตรวจสอบการเชื่อมต่อในหน้า Upload`, 400);
    externalRecipient = externalRecipientOf(lead.id, channel, ch.accountId);
  } else {
    ch = channel === "instagram"
      ? channels.find((item) => item.channel === "instagram" && item.active && item.accessToken && (item.sheetPageId === lead.pageId || item.channelId === `instagram:${lead.pageId}`) && instagramRecipientFor(lead, item.accountId) !== null)
      : channels.find((item) => item.channel === "facebook" && item.active && item.accessToken && item.sheetPageId === lead.pageId);
    if (!ch) throw new SendError(channel === "instagram" ? "บัญชี Instagram นี้ยังไม่ได้เชื่อมข้อความ (ไปที่หน้า Upload → เชื่อมเพจ Facebook ที่ผูก Instagram ไว้)" : "เพจนี้ยังไม่ได้เชื่อม Messenger (ไปที่หน้า Upload → เชื่อมช่องทางแชท)", 400);
  }

  const tz = process.env.APP_TZ || "Asia/Bangkok", base = process.env.FB_GRAPH_BASE || "https://graph.facebook.com";
  const since = minutesSinceCustomer(msgs, tz);
  if (channel === "instagram" && since == null) throw new SendError("ส่งข้อความ Instagram ได้หลังจากลูกค้าทักมาเท่านั้น", 400);
  if ((channel === "whatsapp" || channel === "wechat") && since == null) throw new SendError(`ส่งข้อความ ${extLabel} ได้หลังจากลูกค้าทักมาผ่าน Webhook เท่านั้น`, 400);
  const windowHours = channel === "wechat" ? 48 : WINDOW_HOURS; // WeChat allows a customer-service reply for 48 h after the customer's message
  if (channel !== "line" && since != null && since > windowHours * 60) throw new SendError(`ส่งไม่ได้: ลูกค้าทักล่าสุดเกิน ${windowHours} ชั่วโมงแล้ว — ตอบในช่องทางของลูกค้าหรือรอให้ลูกค้าทักมาใหม่`, 400);
  let mid: string;
  if (external) {
    if (!externalRecipient) throw new SendError(`ไม่พบผู้รับ ${extLabel} ของลีดนี้`, 400);
    mid = await sendExternalText(ch, channel, externalRecipient, text);
  } else {
    const instagram = channel === "instagram" ? instagramRecipientFor(lead, ch.accountId) : null;
    const pageId = channel === "instagram" ? ch.channelId.slice("instagram:".length) : ch.accountId;
    const psid = instagram ?? await psidOf(lead.id, ch.accountId, ch.accessToken, base, lead.fbUserId);
    mid = await sendText({
      pageId, token: ch.accessToken, psid, text, base, channel,
      ...(channel === "instagram" ? { apiVersion: metaApiVersion("v27.0") } : {}),
    });
  }
  return mid;
}
