// More chat-helper answers for marketing and sales managers. Pure: every number is computed here from the (already role-scoped) dataset.
// `reports()` returns null when the question is not one of these, so lib/chatbot.ts falls through to its older answers.
import type { Dataset } from "./dataset";
import { addDays } from "./dates";
import { aggregate, derive, fmtInt, fmtMins, fmtMoney, fmtPct, leadStats, salesRows } from "./metrics";
import { pageOfAd } from "./queries";
import { computeSla } from "./sla";
import { channelOf, type ChatChannel } from "./types";
import type { Question } from "./chatbot";

const has = (t: string, ...w: string[]) => w.some((x) => t.includes(x));
const CH_TH: Record<ChatChannel, string> = { facebook: "Facebook", instagram: "Instagram", line: "LINE OA", whatsapp: "WhatsApp", wechat: "WeChat" };
const dayMs = 86_400_000;
const spanDays = (s: string, e: string) => Math.round((Date.UTC(+e.slice(0, 4), +e.slice(5, 7) - 1, +e.slice(8, 10)) - Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))) / dayMs) + 1;
const top = <T,>(xs: T[], n = 5) => xs.slice(0, n);
const lines = (xs: string[]) => xs.map((x, i) => `${i + 1}. ${x}`).join("\n");
const delta = (cur: number | null, prev: number | null) => cur == null || prev == null || prev === 0 ? "" : ` (${cur >= prev ? "↑" : "↓"} ${Math.abs(((cur - prev) / prev) * 100).toFixed(1)}%)`;

export function reports(q: Question, d: Dataset, today: string, now: string): string | null {
  const t = q.text, { start, end } = q.period;
  const head = `(${q.period.label}: ${start} – ${end})`;
  const inR = (x: string) => x >= start && x <= end;
  const perf = d.perf.filter((p) => inR(p.date)), leads = d.leads.filter((l) => inR(l.createdAt));
  const campaigns = new Map(d.campaigns.map((c) => [c.id, c]));
  const pageName = (id: string) => d.pages.find((p) => p.id === id)?.name ?? id;
  const repName = (id: string | null) => (id ? d.users.find((u) => u.id === id)?.name ?? id : "ยังไม่ได้แจก");
  const isAds = has(t, "แอด", "ads", "โฆษณา");

  // ---- sales ----
  if (has(t, "sla", "เกินเวลา", "ตอบเกิน", "ช้าเกิน")) {
    const r = computeSla({ leads: d.leads, messages: d.messages, comments: d.comments, pages: d.pages, users: d.users, start, end, now });
    const rows = r.reps.filter((x) => x.late > 0 || x.open > 0).sort((a, b) => b.late - a.late);
    if (!rows.length) return `${head}\nไม่มีแชทที่ตอบเกินเวลา (${15} นาที) ในช่วงนี้`;
    return `${head}\nแชทตอบเกิน 15 นาที ${r.totals.late} ครั้ง (หักคะแนน ${r.totals.lateDeduct}) · ค้างอยู่ตอนนี้ ${r.reps.reduce((s, x) => s + x.open, 0)}\n\n` +
      lines(top(rows, 8).map((x) => `${x.name}: เกิน ${x.late} ครั้ง · ค้าง ${x.open} · ตอบเฉลี่ย ${fmtMins(x.avgMin)} · คะแนน ${x.score}`));
  }
  if (has(t, "ยังไม่ตอบ", "ไม่ได้ตอบ", "ไม่ตอบ", "not responded", "ลีดค้าง")) {
    const reps = d.users.filter((u) => u.role === "Sales Representative");
    const rows = salesRows(leads, reps.map((u) => u.id)).filter((r) => r.notResponded > 0).sort((a, b) => b.notResponded - a.notResponded);
    const unassigned = leads.filter((l) => l.valid && !l.repId && l.firstResponseMin == null).length;
    if (!rows.length && !unassigned) return `${head}\nไม่มีลีดที่ยังไม่ได้ตอบ`;
    return `${head}\nลีดที่ยังไม่ได้ตอบ ${rows.reduce((s, r) => s + r.notResponded, 0) + unassigned}${unassigned ? ` (ยังไม่ได้แจกเซลล์ ${unassigned})` : ""}\n\n` + lines(top(rows, 8).map((r) => `${repName(r.repId)}: ค้าง ${r.notResponded} จากลีด ${r.assigned}`));
  }
  if (has(t, "ติดตาม", "follow") && has(t, "ค้าง", "เกินกำหนด", "ครบกำหนด", "วันนี้", "ถึงกำหนด")) {
    const due = d.leads.filter((l) => l.valid && !l.dropped && l.status !== "Converted" && l.followUpDate && l.followUpDate <= today);
    if (!due.length) return "ไม่มีลีดที่ถึงกำหนดติดตาม";
    const by = new Map<string, number>(); for (const l of due) by.set(l.repId ?? "", (by.get(l.repId ?? "") ?? 0) + 1);
    return `ลีดถึงกำหนดติดตามหรือเกินกำหนด ${due.length} ราย (ณ ${today})\n\n` + lines(top([...by].sort((a, b) => b[1] - a[1]), 8).map(([id, n]) => `${repName(id || null)}: ${n} ราย`));
  }
  if (has(t, "หลุด", "dropped", "drop")) {
    const dropped = d.leads.filter((l) => l.dropped && inR(l.dropped.at.slice(0, 10)));
    if (!dropped.length) return `${head}\nไม่มีลีดที่หลุดในช่วงนี้`;
    const by = new Map<string, number>(); for (const l of dropped) by.set(l.dropped!.reason, (by.get(l.dropped!.reason) ?? 0) + 1);
    return `${head}\nลีดหลุด ${dropped.length} ราย แยกตามเหตุผล:\n` + lines([...by].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r}: ${n} (${fmtPct((n / dropped.length) * 100, 0)})`));
  }
  if (has(t, "อัตราปิด", "closing rate", "conversion rate", "อัตราการปิด")) {
    const reps = d.users.filter((u) => u.role === "Sales Representative");
    const rows = salesRows(leads, reps.map((u) => u.id)).filter((r) => r.assigned > 0).sort((a, b) => (b.conversionRate ?? -1) - (a.conversionRate ?? -1));
    if (!rows.length) return `${head}\nไม่มีลีดที่ผูกกับเซลล์ในช่วงนี้`;
    return `${head}\nอัตราปิด = ปิดการขาย ÷ ลีดมีคุณสมบัติ\n` + lines(top(rows, 8).map((r) => `${repName(r.repId)}: ${fmtPct(r.conversionRate)} (ปิด ${r.converted} / มีคุณสมบัติ ${r.qualified}) · ลีด ${r.assigned}`));
  }
  if (has(t, "ลีด") && has(t, "แจก", "กี่คน", "กี่ลีด", "กี่ราย")) {
    const v = leads.filter((l) => l.valid);
    const by = new Map<string, number>(); for (const l of v) by.set(l.repId ?? "", (by.get(l.repId ?? "") ?? 0) + 1);
    return `${head}\nลีดใหม่ ${v.length} ราย` + (v.length ? `\n\n` + lines([...by].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${repName(id || null)}: ${n}`)) : "");
  }

  // ---- marketing ----
  if (has(t, "เทียบ", "เปลี่ยนไป", "compare", "vs", "ก่อนหน้า")) {
    const days = spanDays(start, end), pEnd = addDays(start, -1), pStart = addDays(pEnd, -(days - 1));
    const sum = (a: string, b: string) => { const g = aggregate(d.perf.filter((p) => p.date >= a && p.date <= b)); return { g, dv: derive(g), ls: leadStats(d.leads.filter((l) => l.createdAt >= a && l.createdAt <= b)) }; };
    const c = sum(start, end), p = sum(pStart, pEnd);
    const row = (label: string, cur: number | null, prev: number | null, f: (n: number | null) => string) => `${label}: ${f(cur)} (ก่อนหน้า ${f(prev)})${delta(cur, prev)}`;
    return `${head} เทียบกับ ${pStart} – ${pEnd}\n` + [
      row("ใช้เงิน", c.g.spend, p.g.spend, (n) => fmtMoney(n)), row("แชท", c.g.messages, p.g.messages, (n) => fmtInt(n)),
      row("ต้นทุน/แชท", c.dv.costPerMessage, p.dv.costPerMessage, (n) => fmtMoney(n)), row("ลีดมีคุณสมบัติ", c.ls.qualified, p.ls.qualified, (n) => fmtInt(n)),
    ].join("\n");
  }
  if (isAds && has(t, "หยุด", "ควรปิด", "ปิดแอด", "แพงแต่", "ไม่ได้ลีด", "ไม่คุ้ม", "เฝ้าดู", "เผาเงิน")) {
    const rows = d.ads.map((a) => ({ a, g: aggregate(perf.filter((p) => p.adId === a.id)) })).filter((r) => r.g.spend > 0);
    const costs = rows.map((r) => derive(r.g).costPerMessage).filter((n): n is number => n != null).sort((x, y) => x - y);
    if (!costs.length && !rows.length) return `${head}\nไม่มีข้อมูลโฆษณาในช่วงนี้`;
    const median = costs.length ? costs[Math.floor(costs.length / 2)] : null;
    const noChat = rows.filter((r) => r.g.messages === 0).sort((x, y) => y.g.spend - x.g.spend);
    const pricey = rows.filter((r) => median != null && (derive(r.g).costPerMessage ?? 0) > median * 1.5).sort((x, y) => (derive(y.g).costPerMessage ?? 0) - (derive(x.g).costPerMessage ?? 0));
    if (!noChat.length && !pricey.length) return `${head}\nไม่มีแอดที่น่ากังวล (ไม่มีแอดที่ใช้เงินแล้วไม่ได้แชท และไม่มีแอดที่ต้นทุน/แชทเกิน 1.5 เท่าของค่ากลาง ${fmtMoney(median)})`;
    return `${head}\nแอดที่ควรเฝ้าดู (เกณฑ์: ต้นทุน/แชท > 1.5 เท่าของค่ากลาง ${fmtMoney(median)} หรือใช้เงินแล้วไม่ได้แชทเลย)\n` +
      (noChat.length ? `\nใช้เงินแต่ไม่ได้แชท:\n${lines(top(noChat).map((r) => `${r.a.name}: ใช้ ${fmtMoney(r.g.spend)}`))}\n` : "") +
      (pricey.length ? `\nต้นทุน/แชทสูง:\n${lines(top(pricey).map((r) => `${r.a.name}: ${fmtMoney(derive(r.g).costPerMessage)}/แชท · ใช้ ${fmtMoney(r.g.spend)}`))}` : "");
  }
  if (isAds && has(t, "คุณสมบัติ", "ลีดดี", "qualified", "คุณภาพ")) {
    const rows = d.ads.map((a) => ({ a, ls: leadStats(leads.filter((l) => l.adId === a.id)), g: aggregate(perf.filter((p) => p.adId === a.id)) })).filter((r) => r.ls.qualified > 0).sort((x, y) => y.ls.qualified - x.ls.qualified);
    if (!rows.length) return `${head}\nยังไม่มีลีดมีคุณสมบัติที่ผูกกับแอดในช่วงนี้`;
    return `${head}\nแอดที่ได้ลีดมีคุณสมบัติมากสุด:\n` + lines(top(rows).map((r) => `${r.a.name}: ${r.ls.qualified} ราย (ลีดทั้งหมด ${r.ls.valid}) · ใช้ ${fmtMoney(r.g.spend)}`));
  }
  if (/เพจไหน|page.*(best|worst)/.test(t)) {
    const rows = d.pages.map((p) => {
      const ids = d.ads.filter((a) => pageOfAd(a, campaigns.get(a.campaignId)) === p.id).map((a) => a.id);
      const g = aggregate(perf.filter((x) => ids.includes(x.adId)));
      return { p, g, cpm: derive(g).costPerMessage };
    }).filter((r) => r.g.spend > 0 && r.cpm != null);
    if (!rows.length) return `${head}\nไม่มีเพจที่ใช้เงินโฆษณาในช่วงนี้`;
    const worst = has(t, "แย่", "แพง", "สูงสุด", "worst");
    rows.sort((x, y) => (worst ? y.cpm! - x.cpm! : x.cpm! - y.cpm!));
    return `${head}\nเพจเรียงตามต้นทุน/แชท (${worst ? "แพงสุดก่อน" : "ถูกสุดก่อน"}):\n` + lines(top(rows).map((r) => `${r.p.name}: ${fmtMoney(r.cpm)}/แชท · ใช้ ${fmtMoney(r.g.spend)} · แชท ${fmtInt(r.g.messages)}`));
  }
  if (has(t, "ช่องทาง", "channel", "มาจากเพจ", "มาจากไหน")) {
    const v = leads.filter((l) => l.valid);
    if (!v.length) return `${head}\nไม่มีลีดในช่วงนี้`;
    const byCh = new Map<ChatChannel, Lead[]>(); for (const l of v) { const c = channelOf(l); byCh.set(c, [...(byCh.get(c) ?? []), l]); }
    const out = [...byCh].sort((a, b) => b[1].length - a[1].length).map(([c, ls]) => {
      const byPage = new Map<string, number>(); for (const l of ls) byPage.set(l.pageId, (byPage.get(l.pageId) ?? 0) + 1);
      const pages = top([...byPage].sort((a, b) => b[1] - a[1]), 5).map(([id, n]) => `${pageName(id)} ${n}`).join(" · ");
      return `${CH_TH[c]}: ${ls.length} ลีด (${fmtPct((ls.length / v.length) * 100, 0)}) — ${pages}`;
    });
    return `${head}\nลีดแยกตามช่องทาง (และเพจ/OA ที่ได้มากสุด):\n${lines(out)}\n\nTikTok: ยังไม่มีแชทเข้าระบบ (รับ webhook ได้แล้ว แต่ยังไม่แปลงข้อความเป็นลีด)`;
  }
  return null;
}

type Lead = import("./types").Lead;
