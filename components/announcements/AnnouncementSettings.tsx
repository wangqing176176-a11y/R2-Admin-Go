"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Eye, FileText, Megaphone, Plus, RefreshCw, Save, Search, Send, Trash2, Users } from "lucide-react";
import { useI18n } from "../I18nProvider";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "../Modal";
import DashRing from "../loading-ui/DashRing";
import FadeArc from "../loading-ui/FadeArc";
import { ANNOUNCEMENT_MAX_PRIORITY, announcementContent, announcementText, emptyAnnouncementConfig, emptyAnnouncementContent, matchesAnnouncementAudience, normalizeAnnouncementConfig, type Announcement, type AnnouncementConfig, type AnnouncementContent, type AnnouncementFetcher, type AnnouncementMember, type AnnouncementReceipt } from "@/lib/announcements";
import type { AppRole } from "@/lib/access-control";
import AnnouncementEditor from "./AnnouncementEditor";
import AnnouncementDialog from "./AnnouncementDialog";
import AnnouncementSelect from "./AnnouncementSelect";
import { useAnnouncementApi, useAnnouncementI18n } from "./useAnnouncementApi";

const inputClass = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100";
const secondaryClass = "inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-blue-950/40 dark:hover:text-blue-300";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0"><span className="mb-2 block text-xs font-medium text-gray-600 dark:text-gray-300">{label}</span>{children}</label>;
}
function localDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const errorKey = (error: unknown) => error instanceof Error && error.message.startsWith("ann.error.") ? error.message : "ann.error.request";

export default function AnnouncementSettings({ fetcher, onNotify }: { fetcher: AnnouncementFetcher; onNotify: (notice: { kind: "success" | "error"; message: string }) => void }) {
  const { locale, a } = useAnnouncementI18n();
  const { timeZone } = useI18n();
  const api = useAnnouncementApi(fetcher);
  const fetcherRef = useRef(fetcher);
  useLayoutEffect(() => { fetcherRef.current = fetcher; }, [fetcher]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [members, setMembers] = useState<AnnouncementMember[]>([]);
  const [memberError, setMemberError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [original, setOriginal] = useState<Announcement | null>(null);
  const [config, setConfig] = useState<AnnouncementConfig>(() => emptyAnnouncementConfig(locale));
  const [snapshot, setSnapshot] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [formError, setFormError] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [preview, setPreview] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [receiptTarget, setReceiptTarget] = useState<Announcement | null>(null);
  const [receipts, setReceipts] = useState<AnnouncementReceipt[]>([]);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState("");
  const [receiptRefresh, setReceiptRefresh] = useState(0);
  const [receiptSearch, setReceiptSearch] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const data = await api<{ announcements: Announcement[] }>("?manage=1", { signal });
      if (!signal?.aborted) setAnnouncements(data.announcements);
    } catch (reason) { if (!signal?.aborted) setError(errorKey(reason)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [api]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    void fetcherRef.current("/api/team/members", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) setMembers((data.members as AnnouncementMember[]).filter((member) => member.status === "active"));
    }).catch(() => { if (!controller.signal.aborted) setMemberError("ann.error.request"); });
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (!receiptTarget) return;
    const controller = new AbortController();
    setReceiptLoading(true); setReceiptError(""); setReceipts([]);
    void api<{ receipts: AnnouncementReceipt[]; revision: number }>(`?receipts=${receiptTarget.id}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      if (data.revision !== receiptTarget.revision) throw new Error("ann.error.changed");
      setReceipts(data.receipts);
    }).catch((reason) => { if (!controller.signal.aborted) setReceiptError(errorKey(reason)); }).finally(() => { if (!controller.signal.aborted) setReceiptLoading(false); });
    return () => controller.abort();
  }, [api, receiptTarget, receiptRefresh]);

  const startEdit = (item: Announcement | null) => {
    const next = item ? structuredClone(item.config) : emptyAnnouncementConfig(locale);
    setOriginal(item); setConfig(next); setSnapshot(JSON.stringify(next)); setMemberSearch(""); setFormError(""); setEditing(true);
  };
  const leave = () => {
    if (saving) return;
    if (JSON.stringify(config) !== snapshot) setDiscardOpen(true);
    else setEditing(false);
  };
  const change = <K extends keyof AnnouncementConfig>(key: K, value: AnnouncementConfig[K]) => setConfig((previous) => ({ ...previous, [key]: value }));
  const contentLocale = config.defaultLocale;
  const content = config.contents[contentLocale] ?? emptyAnnouncementContent();
  const changeContent = (value: Partial<AnnouncementContent>) => setConfig((previous) => ({ ...previous, contents: { ...previous.contents, [contentLocale]: { ...(previous.contents[contentLocale] ?? emptyAnnouncementContent()), ...value } } }));
  const save = async (status: "draft" | "published") => {
    if (savingRef.current) return;
    setFormError("");
    let validated: AnnouncementConfig;
    try { validated = normalizeAnnouncementConfig(config, status === "published"); }
    catch (reason) { setFormError(errorKey(reason)); return; }
    savingRef.current = true; setSaving(true);
    try {
      const data = await api<{ announcement: Announcement }>("", { method: original ? "PATCH" : "POST", body: JSON.stringify({ ...(original ? { id: original.id, expectedRevision: original.revision } : {}), config: validated, status }) });
      setOriginal(data.announcement); setConfig(data.announcement.config); setSnapshot(JSON.stringify(data.announcement.config));
      setAnnouncements((items) => [data.announcement, ...items.filter((item) => item.id !== data.announcement.id)]);
      onNotify({ kind: "success", message: a(status === "draft" ? "saved" : "publishedSuccess") });
    } catch (reason) { setFormError(errorKey(reason)); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const remove = async () => {
    if (!deleteTarget || deletingRef.current) return;
    deletingRef.current = true; setDeleting(true);
    try {
      await api("", { method: "DELETE", body: JSON.stringify({ id: deleteTarget.id, expectedRevision: deleteTarget.revision }) });
      setAnnouncements((items) => items.filter((item) => item.id !== deleteTarget.id)); setDeleteTarget(null);
      onNotify({ kind: "success", message: a("deleted") });
    } catch (reason) { onNotify({ kind: "error", message: a(errorKey(reason)) }); }
    finally { deletingRef.current = false; setDeleting(false); }
  };
  const previewAnnouncement: Announcement = { id: original?.id ?? "preview", teamId: original?.teamId ?? "preview", status: "published", revision: original ? original.revision + 1 : 1, config, createdAt: original?.createdAt ?? new Date().toISOString(), updatedAt: new Date().toISOString() };
  const currentRecipients = receiptTarget ? members.filter((member) => matchesAnnouncementAudience(receiptTarget.config, member.userId, member.role)) : [];
  const receiptMap = new Map(receipts.map((item) => [item.userId, item]));
  const membersMatching = members.filter((member) => `${member.displayName} ${member.email}`.toLowerCase().includes(memberSearch.toLowerCase()));
  const renderError = (message: string, retry?: () => void) => <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"><span>{a(message)}</span>{retry ? <button type="button" onClick={retry} className="shrink-0 rounded-md border border-current px-2 py-1 text-xs">{a("retry")}</button> : null}</div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-gray-100"><Megaphone className="h-5 w-5 text-blue-600 dark:text-blue-400" />{a("tab")}</h2><p className="mt-1.5 max-w-2xl text-xs leading-5 text-gray-500 dark:text-gray-400">{a("intro")}</p></div>
      {!editing ? <div className="flex shrink-0 items-center gap-2"><button type="button" onClick={() => void load()} disabled={loading} aria-label={a("retry")} title={a("retry")} className={secondaryClass}>{loading ? <FadeArc aria-hidden className="h-4 w-4" /> : <RefreshCw aria-hidden className="h-4 w-4" />}</button><button type="button" disabled={Boolean(error) || loading || announcements.length >= 50} onClick={() => startEdit(null)} className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40"><Plus className="h-4 w-4" />{a("new")}</button></div> : <button type="button" disabled={saving} onClick={leave} className={secondaryClass}><ArrowLeft className="h-3.5 w-3.5" />{a("back")}</button>}
    </div>
    {error ? renderError(error, () => void load()) : null}
    {loading && !editing ? <div role="status" className="flex min-h-60 items-center justify-center gap-2 text-sm text-gray-400"><DashRing className="h-5 w-5 text-blue-500" />{a("loading")}</div> : editing ? <div className="space-y-4">
      <fieldset disabled={saving} className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-900">
          <Field label={a("title")}><input aria-label={a("title")} maxLength={120} value={content.title} onChange={(event) => changeContent({ title: event.target.value })} placeholder={a("titlePlaceholder")} className={inputClass} /></Field>
          <div className="flex flex-1 flex-col"><div className="mb-2 shrink-0 text-xs font-medium text-gray-600 dark:text-gray-300">{a("body")}</div><AnnouncementEditor blocks={content.blocks} documentKey={`${original?.id ?? "new"}:${contentLocale}`} onChange={(blocks) => changeContent({ blocks })} disabled={saving} /></div>
        </div>
        <div className="flex min-w-0 flex-col gap-5 rounded-xl border border-gray-200 bg-white p-4 sm:p-5 [&>label:last-child]:mt-auto dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{a("display")}</h3>
          <Field label={a("frequency")}><AnnouncementSelect label={a("frequency")} value={config.frequency} onChange={(value) => change("frequency", value)} options={(["login", "once", "daily"] as const).map((value) => ({ value, label: a(value) }))} /></Field>
          <Field label={a("ackSetting")}><AnnouncementSelect label={a("ackSetting")} value={config.requireAcknowledgement ? "required" : "optional"} onChange={(value) => change("requireAcknowledgement", value === "required")} options={[{ value: "required", label: a("ackRequired") }, { value: "optional", label: a("ackOptional") }]} /></Field>
          <Field label={a("level")}><AnnouncementSelect label={a("level")} value={config.level} onChange={(value) => change("level", value)} options={(["info", "important", "warning"] as const).map((value) => ({ value, label: a(value) }))} /></Field>
          <Field label={a("priority")}><AnnouncementSelect label={a("priority")} value={config.priority} onChange={(value) => change("priority", value)} options={Array.from({ length: ANNOUNCEMENT_MAX_PRIORITY + 1 }, (_, value) => ({ value, label: `T${value}` }))} /></Field>
          <Field label={a("start")}><input aria-label={a("start")} type="datetime-local" value={localDate(config.startsAt)} onChange={(event) => change("startsAt", event.target.value ? new Date(event.target.value).toISOString() : null)} className={inputClass} /></Field>
          <Field label={a("end")}><input aria-label={a("end")} type="datetime-local" value={localDate(config.endsAt)} min={localDate(config.startsAt)} onChange={(event) => change("endsAt", event.target.value ? new Date(event.target.value).toISOString() : null)} className={inputClass} /></Field>
        </div>
        <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5 xl:col-span-2 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{a("audience")}</h3>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">{(["all", "targeted"] as const).map((audience) => <label key={audience} className="flex cursor-pointer items-center gap-2 text-sm text-gray-600 dark:text-gray-300"><input type="radio" name="announcement-audience" checked={config.audience === audience} onChange={() => change("audience", audience)} className="h-4 w-4 accent-blue-600" />{a(audience)}</label>)}</div>
          {config.audience === "targeted" ? <div className="mt-4 space-y-3 border-t border-gray-100 pt-4 dark:border-gray-800">
            <div className="flex flex-wrap gap-2">{(["super_admin", "admin", "member"] as AppRole[]).map((role) => <label key={role} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${config.roles.includes(role) ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}><input type="checkbox" checked={config.roles.includes(role)} onChange={(event) => change("roles", event.target.checked ? [...config.roles, role] : config.roles.filter((value) => value !== role))} className="h-3.5 w-3.5 accent-blue-600" />{a(role)}</label>)}</div>
            <p className="text-[11px] text-gray-400">{a("targetHint")}</p>
            <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} aria-label={a("search")} placeholder={a("search")} className={`${inputClass} pl-9`} /></div>
            {memberError ? renderError(memberError) : <div className="max-h-52 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-800">{membersMatching.length ? membersMatching.map((member) => <label key={member.userId} className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2.5 last:border-0 hover:bg-blue-50/50 dark:border-gray-800 dark:hover:bg-blue-950/20"><input type="checkbox" checked={config.userIds.includes(member.userId)} onChange={(event) => change("userIds", event.target.checked ? [...config.userIds, member.userId] : config.userIds.filter((id) => id !== member.userId))} className="h-4 w-4 shrink-0 accent-blue-600" /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-gray-800 dark:text-gray-100">{member.displayName || member.email}</span><span className="block truncate text-[11px] text-gray-400">{member.email}</span></span><span className="shrink-0 text-[11px] text-gray-400">{a(member.role)}</span></label>) : <div className="px-3 py-6 text-center text-xs text-gray-400">{a("noMembers")}</div>}</div>}
            <p className="text-xs text-blue-600 dark:text-blue-300">{a("selected", { count: config.userIds.length })}</p>
          </div> : null}
        </div>
      </fieldset>
      {formError ? renderError(formError) : null}
      {original?.status === "published" ? <p className="px-1 text-xs leading-5 text-gray-400">{a("draftHint")}</p> : null}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-sm backdrop-blur-sm dark:border-gray-800 dark:bg-gray-900/95">
        <button type="button" disabled={saving} onClick={() => setPreview(true)} className={secondaryClass}><Eye className="h-4 w-4" />{a("preview")}</button>
        <button type="button" disabled={saving} onClick={() => void save("draft")} className={secondaryClass}>{saving ? <DashRing className="h-4 w-4" /> : <Save className="h-4 w-4" />}{a("saveDraft")}</button>
        <button type="button" disabled={saving} onClick={() => void save("published")} className="inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40">{saving ? <DashRing className="h-4 w-4" /> : <Send className="h-4 w-4" />}{a(original?.status === "published" ? "republish" : "publish")}</button>
      </div>
    </div> : !error && !announcements.length ? <div className="flex min-h-72 flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-white p-6 text-center dark:border-gray-800 dark:bg-gray-900"><span className="mb-4 rounded-2xl bg-blue-50 p-4 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300"><Megaphone className="h-7 w-7" /></span><h3 className="text-sm font-medium text-gray-800 dark:text-gray-100">{a("empty")}</h3><p className="mt-2 max-w-sm text-xs leading-5 text-gray-400">{a("emptyHint")}</p></div> : <div className="space-y-3">{announcements.map((item) => {
      const body = announcementContent(item.config, locale);
      const status = item.status === "draft" ? "draft" : item.config.endsAt && Date.parse(item.config.endsAt) <= Date.now() ? "expired" : item.config.startsAt && Date.parse(item.config.startsAt) > Date.now() ? "scheduled" : "published";
      return <article key={item.id} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-start gap-3"><span className="shrink-0 rounded-xl bg-blue-50 p-2.5 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300"><FileText className="h-5 w-5" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => startEdit(item)} className="min-w-0 break-words text-left text-sm font-semibold text-gray-900 hover:text-blue-600 dark:text-gray-100 dark:hover:text-blue-300">{body.title || a("untitled")}</button><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status === "published" ? "bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-300" : status === "scheduled" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-300" : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"}`}>{a(status)}</span></div><p className="mt-1.5 line-clamp-2 break-words text-xs leading-5 text-gray-500 dark:text-gray-400">{announcementText(body) || a("bodyPlaceholder")}</p></div></div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3 dark:border-gray-800"><div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-400"><span>{a(item.config.frequency)}</span><span>{a(item.config.audience)}</span><span>{a("version", { revision: item.revision })}</span>{item.config.requireAcknowledgement ? <span className="text-blue-600 dark:text-blue-300">{a("ackSetting")}</span> : null}</div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setReceiptSearch(""); setReceiptTarget(item); }} className={secondaryClass}><Users className="h-3.5 w-3.5" />{a("readRecords")}</button><button type="button" onClick={() => startEdit(item)} className={secondaryClass}>{a("edit")}</button><button type="button" onClick={() => setDeleteTarget(item)} className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-red-100 px-3 py-2 text-xs text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/30"><Trash2 className="h-3.5 w-3.5" />{a("delete")}</button></div></div>
      </article>;
    })}</div>}

    {preview ? <AnnouncementDialog key={`preview:${contentLocale}`} announcement={previewAnnouncement} contentLocale={contentLocale} preview onComplete={() => setPreview(false)} /> : null}
    <Modal open={discardOpen} title={a("discardTitle")} showHeaderClose onClose={() => setDiscardOpen(false)} panelClassName="max-w-md" zIndex={440} footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setDiscardOpen(false)} className={MODAL_CANCEL_BUTTON_CLASS}>{a("cancel")}</button><button type="button" onClick={() => { setDiscardOpen(false); setEditing(false); }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700">{a("discard")}</button></div>}><p className="text-sm text-gray-500 dark:text-gray-400">{a("discardTitle")}</p></Modal>
    <Modal open={Boolean(deleteTarget)} title={a("deleteTitle")} showHeaderClose onClose={() => { if (!deleting) setDeleteTarget(null); }} panelClassName="max-w-md" zIndex={440} footer={<div className="flex justify-end gap-2"><button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className={MODAL_CANCEL_BUTTON_CLASS}>{a("cancel")}</button><button type="button" disabled={deleting} onClick={() => void remove()} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-40">{deleting ? <DashRing className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}{a("delete")}</button></div>}><p className="text-sm leading-6 text-gray-500 dark:text-gray-400">{a("deleteHint")}</p></Modal>
    <Modal open={Boolean(receiptTarget)} title={a("readRecords")} showHeaderClose onClose={() => setReceiptTarget(null)} panelClassName="max-w-[94vw] sm:max-w-2xl" zIndex={430}>
      <div className="space-y-4"><p className="text-xs leading-5 text-gray-400">{a("recordsHint")}</p>{receiptError ? renderError(receiptError, () => setReceiptRefresh((value) => value + 1)) : receiptLoading ? <div role="status" className="flex min-h-40 items-center justify-center gap-2 text-xs text-gray-400"><DashRing className="h-5 w-5 text-blue-500" />{a("loading")}</div> : <>
        <div className="grid grid-cols-3 gap-2">{[["recipientsCount", currentRecipients.length], ["seen", currentRecipients.filter((member) => receiptMap.has(member.userId)).length], ["acknowledged", currentRecipients.filter((member) => receiptMap.get(member.userId)?.acknowledgedAt).length]].map(([key, count]) => <div key={key} className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-center dark:border-blue-900/60 dark:bg-blue-950/20"><div className="text-xl font-semibold text-blue-600 dark:text-blue-300">{count}</div><div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{a(String(key))}</div></div>)}</div>
        <input aria-label={a("search")} placeholder={a("search")} value={receiptSearch} onChange={(event) => setReceiptSearch(event.target.value)} className={inputClass} />
        <div className="max-h-80 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">{currentRecipients.length ? currentRecipients.filter((member) => `${member.displayName} ${member.email}`.toLowerCase().includes(receiptSearch.toLowerCase())).map((member) => {
          const row = receiptMap.get(member.userId);
          return <div key={member.userId} className="flex items-center gap-3 px-3 py-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-medium text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">{Array.from(member.displayName || member.email || "?")[0]}</span><div className="min-w-0 flex-1"><div className="truncate text-sm text-gray-800 dark:text-gray-100">{member.displayName || member.email}</div><div className="truncate text-[11px] text-gray-400">{member.email}</div></div><div className="shrink-0 text-right"><span className={`inline-flex items-center gap-1 text-xs ${row?.acknowledgedAt ? "text-green-600 dark:text-green-300" : "text-gray-400"}`}>{row?.acknowledgedAt ? <Check className="h-3.5 w-3.5" /> : null}{a(row?.acknowledgedAt ? "acknowledged" : row ? "seen" : "unread")}</span>{row ? <div className="mt-1 text-[10px] tabular-nums text-gray-400">{new Date(row.acknowledgedAt || row.lastSeenAt).toLocaleString(locale, { timeZone })}</div> : null}</div></div>;
        }) : <div className="p-6 text-center text-xs text-gray-400">{a("noRecords")}</div>}</div>
      </>}</div>
    </Modal>
  </div>;
}
