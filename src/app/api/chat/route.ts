import { connection, NextResponse } from "next/server";
import { fail, noStore, userGate } from "@/lib/adminGate";
import { rewrite } from "@/lib/chatAi";
import { HELP, answer } from "@/lib/chatbot";
import { scopeDataset } from "@/lib/authz";
import { localToday, nowStamp } from "@/lib/dates";
import { dbConfigured, reserveGeminiDailyCall } from "@/lib/db";
import { positiveLimit, reserveFallbackGeminiSlot } from "@/lib/geminiQuota";

export const maxDuration = 15;
const minuteHits = new Map<string, number[]>();

/** Gemini is a bounded intent-rewrite fallback, never the source of business metrics or chat summaries. */
export async function POST(req: Request) {
  await connection();
  const gate = await userGate(req);
  if ("err" in gate) return gate.err;

  let question = "";
  try {
    const body = (await req.json()) as { question?: unknown };
    if (typeof body.question !== "string") return fail(400, "พิมพ์คำถามก่อน");
    question = body.question.trim();
  } catch {
    return fail(400, "รูปแบบคำถามไม่ถูกต้อง");
  }
  if (!question) return fail(400, "พิมพ์คำถามก่อน");
  if (question.length > 300) return fail(413, "คำถามยาวเกินไป (สูงสุด 300 ตัวอักษร)");

  const dataset = scopeDataset(gate.mapped.dataset, gate.me);
  const today = localToday();
  const now = nowStamp();

  // Guard the server endpoint as well as the UI: direct calls cannot spend Gemini on questions
  // that the deterministic keyword/report engine already answers.
  if (answer(question, dataset, today, now) !== HELP) {
    return NextResponse.json({ ok: true, text: null, skipped: "keyword_answered" }, noStore);
  }

  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return fail(503, "AI ยังไม่ได้ตั้งค่า");

  const perMinuteLimit = positiveLimit(process.env.GEMINI_USER_PER_MINUTE, 5, 60);
  const current = Date.now();
  const recent = (minuteHits.get(gate.me.id) ?? []).filter((time) => current - time < 60_000);
  if (recent.length >= perMinuteLimit) return fail(429, "ถาม AI ถี่เกินไป รอสักครู่");

  const dailyLimit = positiveLimit(process.env.GEMINI_DAILY_MAX_CALLS, 10, 500);
  let reserved = false;
  try {
    if (dbConfigured()) {
      reserved = await reserveGeminiDailyCall(new Date().toISOString().slice(0, 10), dailyLimit);
    } else {
      // Local/Sheets fallback is process-local; production should use DATABASE_URL for a shared cap.
      reserved = reserveFallbackGeminiSlot(gate.me.id, current, dailyLimit, perMinuteLimit);
    }
  } catch {
    // Fail closed: a quota-store failure must never become an unmetered Gemini request.
    return fail(503, "ตรวจสอบโควต้า AI ไม่สำเร็จ ระบบพักการเรียก AI ไว้ก่อน");
  }
  if (!reserved) return fail(429, "ใช้โควต้า AI รายวันครบแล้ว");
  minuteHits.set(gate.me.id, [...recent, current]);

  try {
    const rewritten = await rewrite(question, {
      ads: dataset.ads.map((ad) => ad.name),
      pages: dataset.pages.map((page) => page.name),
      reps: dataset.users.filter((user) => user.role === "Sales Representative").map((user) => user.name),
    }, key);

    // Accept only a rewrite that the existing deterministic engine recognizes. Gemini never
    // supplies the final metrics, and malformed/out-of-domain generations fall back to HELP.
    const recognized = rewritten && answer(rewritten, dataset, today, now) !== HELP ? rewritten : null;
    return NextResponse.json({ ok: true, text: recognized }, noStore);
  } catch {
    return fail(502, "ถาม AI ไม่สำเร็จ");
  }
}
