"use client";
import { useMemo, useState } from "react";
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { CalendarClock, ExternalLink, GripVertical } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLeadActions } from "@/lib/useLeadActions";
import { roleCan } from "@/lib/queries";
import { Avatar, Badge, Select, SearchBox, STATUS_COLOR, cn, ChannelIcon } from "@/components/ui";
import LeadDrawer from "@/components/LeadDrawer";
import ChannelFilter, { countByChannel } from "@/components/ChannelFilter";
import { BOARD_COLUMNS, ChatChannel, channelOf, Lead, LeadQuality, LeadStatus, SALES_STAGES, statusTh } from "@/lib/types";
import { ANCHOR, fmtShort, NOW_ISO, relTime } from "@/lib/dates";

const COLUMN_HELP: Record<LeadQuality, string> = {
  "Not Responded": "ลูกค้าทักมาแล้ว แต่ยังไม่ได้รับการตอบกลับ", "Very Poor": "ไม่ตรงกลุ่ม หรือไม่มีความสนใจ", Average: "ได้คุยกันบ้าง สนใจเล็กน้อย",
  Qualified: "ตรงกลุ่ม มีความตั้งใจจริง", "Appointment Booked": "นัดวันเข้าใช้บริการได้แล้ว", "Connection Created": "ได้ข้อมูลติดต่อ สร้างคอนเนกชันใหม่แล้ว",
};
/** Which column a chat sits in: its stage if that is a chat type, otherwise (sales-stage leads) its quality grade. */
const columnOf = (l: Lead): LeadQuality => ((BOARD_COLUMNS as readonly string[]).includes(l.status) ? (l.status as LeadQuality) : l.quality);

/** A badge that never grows past its card: long Page / ad names are cut with "…" (full text on hover). */
function Chip({ tone, icon, children }: { tone: "blue" | "gray" | "green" | "violet"; icon?: React.ReactNode; children: string }) {
  return <Badge tone={tone} className="max-w-full min-w-0"><span title={children} className="inline-flex min-w-0 items-center gap-1">{icon && <span className="shrink-0">{icon}</span>}<span className="truncate">{children}</span></span></Badge>;
}

function Card({ lead, dragging, onOpen, fbHref }: { lead: Lead; dragging?: boolean; onOpen?: () => void; fbHref?: string }) {
  const { data } = useStore();
  const ad = lead.adId ?? "ไม่มีโฆษณา";
  const rep = data.users.find((u) => u.id === lead.repId);
  const page = data.pages.find((p) => p.id === lead.pageId)?.name ?? "";
  const overdue = lead.followUpDate && lead.followUpDate < ANCHOR;
  return (
    <div className={cn("min-w-0 overflow-hidden rounded-xl border border-line bg-surface p-3 text-left shadow-card transition duration-150 hover:-translate-y-0.5 hover:border-brand-2/60 hover:shadow-pop", dragging && "rotate-1 shadow-pop ring-2 ring-brand-2")}>
      <button type="button" onClick={onOpen} className="block w-full min-w-0 text-left" aria-label={`เปิด ${lead.name}`}>
        <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate text-sm font-semibold">{lead.name}</p><span className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] text-muted">{lead.id}</span></div>
        <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">{lead.lastMessage}</p>
        <div className="mt-2 flex min-w-0 flex-wrap gap-1">
          <Chip tone="blue">{ad}</Chip>
          <Chip tone="gray" icon={<ChannelIcon id={channelOf(lead)} size={11} />}>{page}</Chip>
          {lead.unread && <Chip tone="green">ยังไม่ได้อ่าน</Chip>}
          {columnOf(lead) !== lead.status && <Chip tone="violet">{statusTh(lead.status)}</Chip>}
        </div>
        {(lead.phone || lead.email || lead.whatsapp) && <p className="mt-1.5 truncate text-[11px] text-muted">{lead.phone}{lead.whatsapp ? ` · WhatsApp ${lead.whatsapp}` : ""}{lead.email ? ` · ${lead.email}` : ""}</p>}
      </button>
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2 text-[11px] text-muted">
        <span className="flex min-w-0 items-center gap-1.5">{rep ? <Avatar name={rep.name} hue={rep.hue} size={18} /> : <span className="h-[18px] w-[18px] shrink-0 rounded-full border border-dashed border-gray-300" />}<span className="truncate">{rep?.name.split(" ")[0] ?? "ยังไม่มีผู้ดูแล"}</span></span>
        <span className="flex shrink-0 items-center gap-1">{relTime(lead.lastContactAt, NOW_ISO)}{fbHref && <a href={fbHref} target="_blank" rel="noopener noreferrer" title="เปิด Inbox ของเพจนี้ใน Facebook" aria-label="เปิด Inbox ของเพจนี้ใน Facebook" className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-[#1877F2]"><ExternalLink size={12} /></a>}</span>
      </div>
      {lead.followUpDate && <p className={cn("mt-1.5 flex items-center gap-1 text-[11px]", overdue ? "font-semibold text-red-500" : "text-muted")}><CalendarClock size={11} className="shrink-0" /> <span className="truncate">นัดติดตาม {fmtShort(lead.followUpDate)}{overdue && " (เลยกำหนด)"}</span></p>}
    </div>
  );
}

function DraggableCard({ lead, onOpen, enabled }: { lead: Lead; onOpen: () => void; enabled: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id, disabled: !enabled });
  const { sourceMeta } = useStore();
  const fbPage = channelOf(lead) === "facebook" ? sourceMeta?.fbPages?.[lead.pageId] : undefined;
  const fbHref = fbPage ? `https://business.facebook.com/latest/inbox/all/?asset_id=${encodeURIComponent(fbPage)}` : undefined;
  return (
    <div ref={setNodeRef} className={cn("group relative", isDragging && "opacity-30")}>
      <Card lead={lead} onOpen={onOpen} fbHref={fbHref} />
      {enabled && <button {...listeners} {...attributes} aria-label={`ลาก ${lead.name}`} className="absolute right-1 top-6 cursor-grab touch-none rounded p-1 text-gray-300 hover:bg-gray-100 hover:text-gray-500 active:cursor-grabbing"><GripVertical size={14} /></button>}
    </div>
  );
}

const COLUMN_PAGE = 30;

function Column({ status, leads, onOpen, enabled, hiddenOnPhone }: { status: LeadQuality; leads: Lead[]; onOpen: (id: string) => void; enabled: boolean; hiddenOnPhone: boolean }) {
  const { isOver, setNodeRef } = useDroppable({ id: status });
  const [shown, setShown] = useState(COLUMN_PAGE); // like the Facebook inbox: older chats appear as you scroll
  const overdue = leads.filter((l) => l.followUpDate && l.followUpDate < ANCHOR).length;
  const unassigned = leads.filter((l) => !l.repId).length;
  const more = leads.length > shown;
  return (
    <section ref={setNodeRef} style={{ borderTopColor: STATUS_COLOR[status] }} className={cn(hiddenOnPhone && "max-lg:hidden", "flex w-full flex-col overflow-hidden lg:w-[288px] lg:shrink-0 rounded-2xl border border-t-[3px] shadow-card transition-colors", isOver ? "border-brand-2 bg-brand-faint" : "border-line bg-gray-50")} aria-label={statusTh(status)}>
      <header className="border-b border-line bg-surface/70 px-3.5 py-3">
        <div className="flex items-center justify-between"><h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold tracking-tight"><span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLOR[status] }} />{statusTh(status)}</h3><span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold tabnum ring-1 ring-line">{leads.length}</span></div>
        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted">{COLUMN_HELP[status]}</p>
        <p className="mt-1 text-[11px] text-muted">{overdue > 0 && <span className="mr-2 text-red-500">{overdue} เลยกำหนด</span>}{unassigned > 0 && <span>{unassigned} ยังไม่มีผู้ดูแล</span>}{overdue === 0 && unassigned === 0 && "เรียบร้อยดี"}</p>
      </header>
      <div className="min-h-[120px] space-y-2.5 p-2.5 lg:max-h-[calc(100vh-320px)] lg:overflow-y-auto lg:overflow-x-hidden"
        onScroll={(e) => {
          if (!more) return;
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) setShown((s) => Math.min(s + COLUMN_PAGE, leads.length));
        }}>
        {leads.length === 0 && <p className="py-6 text-center text-xs text-gray-400">วางแชทที่นี่</p>}
        {leads.slice(0, shown).map((l) => <DraggableCard key={l.id} lead={l} enabled={enabled} onOpen={() => onOpen(l.id)} />)}
        {more && <button type="button" onClick={() => setShown((n) => Math.min(n + COLUMN_PAGE, leads.length))} className="w-full py-1 text-center text-xs text-brand">แสดงเพิ่ม (เหลือ {leads.length - shown} รายการ)</button>}
      </div>
    </section>
  );
}

export default function Board() {
  const { data, user, filters } = useStore();
  const act = useLeadActions();
  const [q, setQ] = useState("");
  const [rep, setRep] = useState("all");
  const [stage, setStage] = useState("all");
  const [ch, setCh] = useState<ChatChannel | "all">("all");
  const [active, setActive] = useState<Lead | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }));
  const canEdit = roleCan.editLeads(user.role);

  const scoped = useMemo(() => data.leads.filter((l) => l.valid && !l.dropped
    && (user.role !== "Sales Representative" || l.repId === user.id)
    && (filters.pageId === "all" || l.pageId === filters.pageId)), [data.leads, user, filters.pageId]);
  const perChannel = useMemo(() => countByChannel(scoped), [scoped]);
  const leads = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return scoped.filter((l) => (ch === "all" || channelOf(l) === ch)
      && (rep === "all" || (rep === "none" ? !l.repId : l.repId === rep))
      && (stage === "all" || (stage === "none" ? !SALES_STAGES.includes(l.status) : l.status === stage))
      && (!needle || `${l.name} ${l.id} ${l.adId ?? ""}`.toLowerCase().includes(needle)));
  }, [scoped, q, rep, ch, stage]);

  const [phoneTab, setPhoneTab] = useState<LeadQuality>(BOARD_COLUMNS[0]);
  const grouped = useMemo(() => {
    const m = Object.fromEntries(BOARD_COLUMNS.map((s) => [s, [] as Lead[]])) as Record<LeadQuality, Lead[]>;
    for (const l of leads) m[columnOf(l)].push(l);
    for (const s of BOARD_COLUMNS) m[s].sort((a, b) => b.lastContactAt.localeCompare(a.lastContactAt));
    return m;
  }, [leads]);

  const pipeline = useMemo(() => ({
    stages: SALES_STAGES.map((stage) => ({ stage, count: scoped.filter((lead) => lead.status === stage).length })),
    active: scoped.length,
    unassigned: scoped.filter((lead) => !lead.repId).length,
    overdue: scoped.filter((lead) => lead.followUpDate && lead.followUpDate < ANCHOR).length,
    withoutSalesStage: scoped.filter((lead) => !SALES_STAGES.includes(lead.status)).length,
  }), [scoped]);
  const pageLabel = filters.pageId === "all" ? "ทุกเพจ" : data.pages.find((page) => page.id === filters.pageId)?.name ?? "เพจที่เลือก";

  const onStart = (e: DragStartEvent) => setActive(data.leads.find((l) => l.id === e.active.id) ?? null);
  const onEnd = async (e: DragEndEvent) => {
    setActive(null);
    const lead = data.leads.find((l) => l.id === e.active.id);
    const to = e.over?.id as LeadStatus | undefined;
    if (lead && to && to !== columnOf(lead) && to !== lead.status) await act.move(lead, to);
  };

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5" aria-labelledby="pipeline-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand">CRM · Customer overview</p>
            <h2 id="pipeline-heading" className="mt-1 text-lg font-semibold text-ink">สรุป Pipeline ลูกค้า</h2>
            <p className="mt-1 text-xs text-muted">{pipeline.active.toLocaleString()} ราย · {pageLabel} · สถานะปัจจุบัน ไม่รวมข้อมูล invalid และ dropped</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="gray">ยังไม่มีผู้ดูแล <b className="tabnum">{pipeline.unassigned.toLocaleString()}</b></Badge>
            <Badge tone={pipeline.overdue > 0 ? "red" : "green"}>เลยกำหนดติดตาม <b className="tabnum">{pipeline.overdue.toLocaleString()}</b></Badge>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {pipeline.stages.map(({ stage, count }) => (
            <div key={stage} className="rounded-xl border border-line bg-bg/60 p-3 sm:p-3.5">
              <p className="flex items-center gap-2 text-xs font-medium text-muted"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[stage] }} />{statusTh(stage)}</p>
              <p className="mt-2 text-2xl font-semibold leading-none text-ink tabnum">{count.toLocaleString()}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">Pipeline นับเฉพาะขั้นการขาย New → In-Process → Intake → Converted เท่านั้น · อีก {pipeline.withoutSalesStage.toLocaleString()} รายยังมีสถานะด้านการสนทนา/คุณภาพ ซึ่งแสดงแยกในบอร์ดด้านล่าง</p>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">สถานะการสนทนา</h1>
        <div className="ml-auto flex flex-wrap items-end gap-2">
          <SearchBox className="w-56" value={q} onChange={setQ} placeholder="ค้นหาชื่อ, Lead ID, Ad ID…" />
          <Select value={stage} onChange={setStage} options={[{ value: "all", label: "ขั้นการขายทั้งหมด" }, ...SALES_STAGES.map((x) => ({ value: x, label: statusTh(x) })), { value: "none", label: "ยังไม่เข้าขั้นการขาย" }]} />
          {user.role !== "Sales Representative" && <Select value={rep} onChange={setRep} options={[{ value: "all", label: "เซลล์ทุกคน" }, { value: "none", label: "ยังไม่มีผู้ดูแล" }, ...data.users.filter((u) => u.role === "Sales Representative").map((u) => ({ value: u.id, label: u.name }))]} />}
        </div>
      </div>
      <ChannelFilter value={ch} onChange={setCh} counts={perChannel} />
      <p className="text-xs text-muted">การ์ดเรียงตามข้อความล่าสุดเหมือน Facebook Inbox และเลื่อนลงในคอลัมน์เพื่อโหลดรายการเก่าเพิ่ม · ลากการ์ดด้วยไอคอนจับ (⋮⋮) ไปวางในกล่องที่ต้องการ หรือเปิดการ์ดแล้วเปลี่ยนสถานะจากเมนู การย้ายที่มีความเสี่ยงจะขอให้ยืนยันก่อน และทุกการย้ายถูกบันทึกลง Google Sheet {!canEdit && "· บทบาทของคุณดูได้อย่างเดียว"}</p>
      {data.leads.length === 0 && <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-muted">ยังไม่มีแชทในระบบ — ไปที่หน้า <b>Upload</b> เพื่อนำเข้าข้อมูลแชท/ลูกค้าจากเพจ Facebook</p>}
      <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
        {/* Phones: one status at a time (tabs) so nothing scrolls inside anything else; lg+: the full board. */}
        <div className="flex flex-wrap gap-1.5 lg:hidden" role="tablist" aria-label="สถานะ">
          {BOARD_COLUMNS.map((s) => <button key={s} role="tab" aria-selected={s === phoneTab} onClick={() => setPhoneTab(s)} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium transition", s === phoneTab ? "border-brand bg-brand text-white" : "border-line bg-surface text-muted")}>{statusTh(s)} <span className="tabnum">{grouped[s].length}</span></button>)}
        </div>
        <div className="lg:flex lg:gap-3 lg:overflow-x-auto lg:pb-3">
          {BOARD_COLUMNS.map((s) => <Column key={s} status={s} leads={grouped[s]} onOpen={setOpenId} enabled={canEdit} hiddenOnPhone={s !== phoneTab} />)}
        </div>
        <DragOverlay>{active ? <div className="w-[256px]"><Card lead={active} dragging /></div> : null}</DragOverlay>
      </DndContext>
      <LeadDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
