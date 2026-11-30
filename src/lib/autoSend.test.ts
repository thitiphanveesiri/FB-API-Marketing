import test from "node:test";
import assert from "node:assert/strict";
import { dueAutoReply } from "./autoSend";
import type { Message, QuickReply } from "./types";

const m = (direction: "in" | "out", text: string, at: string, senderType?: Message["senderType"]): Message => ({ id: at + text, leadId: "L", direction, text, at, simulated: false, senderType });
const rule = (id: string, keywords: string, delayMin: number, autoSend = true): QuickReply => ({ id, title: id, keywords, text: id, active: true, autoSend, delayMin });
const rules = [rule("PRICE", "ราคา", 0), rule("WAIT", "*", 2), rule("OFF", "สวัสดี", 0, false)];

test("keyword rule fires at once, catch-all only after its delay", () => {
  const chat = [m("in", "ขอราคาหน่อย", "2026-11-30T10:00")];
  assert.equal(dueAutoReply(chat, rules, "2026-11-30T10:00")?.id, "PRICE");
  const other = [m("in", "มีโปรไหม", "2026-11-30T10:00")];
  assert.equal(dueAutoReply(other, rules, "2026-11-30T10:01"), null);
  assert.equal(dueAutoReply(other, rules, "2026-11-30T10:02")?.id, "WAIT");
});
test("nothing is due once anyone (person or bot) has answered", () => {
  const sent = [m("in", "ขอราคา", "2026-11-30T10:00"), m("out", "x", "2026-11-30T10:01", "human")];
  assert.equal(dueAutoReply(sent, rules, "2026-11-30T10:05"), null);
  assert.equal(dueAutoReply([m("in", "ขอราคา", "2026-11-30T10:00"), m("out", "x", "2026-11-30T10:00", "automated")], rules, "2026-11-30T10:05"), null);
});
test("closing messages, suggest-only rules and stale chats are skipped", () => {
  assert.equal(dueAutoReply([m("in", "ขอบคุณค่ะ", "2026-11-30T10:00")], rules, "2026-11-30T10:05"), null);
  assert.equal(dueAutoReply([m("in", "สวัสดีค่ะ", "2026-11-30T10:00")], [rule("OFF", "สวัสดี", 0, false)], "2026-11-30T10:05"), null);
  assert.equal(dueAutoReply([m("in", "ขอราคา", "2026-11-30T08:00")], rules, "2026-11-30T10:30"), null);
});
