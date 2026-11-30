import test from "node:test";
import assert from "node:assert/strict";
import { fillReply, suggestReplies } from "./replySuggest";

const r = (id: string, keywords: string, active = true) => ({ id, title: id, keywords, text: `t-${id}`, active, autoSend: false, delayMin: 0 });
const rules = [r("A", "ราคา, กี่บาท"), r("B", "ส่ง,จัดส่ง"), r("C", "price", false), r("D", "ราคา,ส่ง")];

test("matches Thai keywords, ranks by hits, skips inactive", () => {
  assert.deepEqual(suggestReplies("ขอราคาและจัดส่งหน่อยค่ะ", rules).map((x) => x.id), ["B", "D", "A"]);
  assert.deepEqual(suggestReplies("PRICE?", rules), []);
});
test("empty text and max", () => {
  assert.deepEqual(suggestReplies("  ", rules), []);
  assert.equal(suggestReplies("ราคา ส่ง", rules, 1).length, 1);
});
test("fillReply", () => assert.equal(fillReply("สวัสดี {name} {name}", "ฝน"), "สวัสดี ฝน ฝน"));
