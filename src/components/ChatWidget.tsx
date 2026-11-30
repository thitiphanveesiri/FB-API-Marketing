"use client";
import { Bot, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { answer, HELP } from "@/lib/chatbot";
import { ANCHOR, nowStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";

interface Msg { from: "me" | "bot"; text: string }

/** Floating chat at the bottom right. Answers come from the data already on the page (see lib/chatbot.ts). */
export default function ChatWidget() {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([{ from: "bot", text: HELP }]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, open]);

  const send = async () => {
    const q = text.trim(); if (!q) return;
    setText("");
    const first = answer(q, data, ANCHOR, nowStamp().slice(0, 16));
    if (first !== HELP) { setMsgs((m) => [...m, { from: "me", text: q }, { from: "bot", text: first }]); return; }
    // the keyword rules could not place it: let the AI rephrase it (only the question text leaves the browser), then answer with the same rules
    setMsgs((m) => [...m, { from: "me", text: q }, { from: "bot", text: "กำลังคิด…" }]);
    let reply = HELP;
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q }) });
      const j = (await res.json()) as { text?: string | null; message?: string };
      if (j.text) reply = answer(j.text, data, ANCHOR, nowStamp().slice(0, 16));
      else if (!res.ok && j.message) reply = `${j.message}\n\n${HELP}`; // say why the AI did not answer (quota, rate limit, not configured) instead of silently showing the menu
    } catch { /* no AI: show the examples */ }
    setMsgs((m) => [...m.slice(0, -1), { from: "bot", text: reply }]);
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open && (
        <div role="dialog" aria-label="ถามข้อมูล" className="flex h-[28rem] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
          <div className="flex items-center gap-2 bg-gradient-to-r from-[#06130d] via-[#0b3a2a] to-brand px-4 py-2.5 text-sm font-semibold text-white"><span className="bot-icon flex h-7 w-7 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25"><Bot size={16} aria-hidden /></span>ผู้ช่วย AI · ถามข้อมูลแอดและเซลล์<Sparkles size={14} className="ml-auto text-emerald-300" aria-hidden /></div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
            {msgs.map((m, i) => (
              <div key={i} className={m.from === "me" ? "flex justify-end" : "flex"}>
                <p className={`bot-msg max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.from === "me" ? "bg-brand text-white" : "bg-brand-faint text-ink"}`}>{m.text}</p>
              </div>
            ))}
            <div ref={end} />
          </div>
          <form className="flex gap-2 border-t border-line p-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์คำถาม…" aria-label="คำถาม" className="min-w-0 flex-1 rounded-full border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />
            <button type="submit" className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">ส่ง</button>
          </form>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "ปิดแชท" : "เปิดแชทถามข้อมูล"} aria-expanded={open}
        className="bot-fab flex h-13 w-13 items-center justify-center rounded-full bg-gradient-to-br from-brand-2 via-brand to-[#06130d] text-white ring-2 ring-white/70" style={{ width: 52, height: 52 }}>{open ? <X size={22} aria-hidden /> : <span className="bot-icon"><Bot size={26} aria-hidden /></span>}</button>
    </div>
  );
}
