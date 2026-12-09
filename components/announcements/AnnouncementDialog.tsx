"use client";
import { useState } from "react";
import { AlertTriangle, Bell, Check, CheckCheck, Megaphone } from "lucide-react";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "../Modal";
import DashRing from "../loading-ui/DashRing";
import { announcementContent, type Announcement } from "@/lib/announcements";
import type { WorkspaceLocale } from "@/lib/workspace-i18n";
import AnnouncementBody from "./AnnouncementBody";
import { useAnnouncementI18n } from "./useAnnouncementApi";

export default function AnnouncementDialog({ announcement, preview = false, contentLocale, position, busy = false, error, onComplete }: {
  announcement: Announcement; preview?: boolean; contentLocale?: WorkspaceLocale; position?: { current: number; total: number }; busy?: boolean; error?: string;
  onComplete: (acknowledge: boolean) => void;
}) {
  const { locale, a } = useAnnouncementI18n();
  const [checked, setChecked] = useState(false);
  const config = announcement.config, content = announcementContent(config, contentLocale ?? locale);
  const Icon = config.level === "warning" ? AlertTriangle : config.level === "important" ? Megaphone : Bell;
  const tone = config.level === "warning" ? "border-amber-100 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300" : config.level === "important" ? "border-indigo-100 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-300" : "border-blue-100 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300";
  return <Modal open title={content.title || a("untitled")} showHeaderClose={preview || !config.requireAcknowledgement} closeOnBackdropClick={preview || !config.requireAcknowledgement} onClose={() => { if (!busy) onComplete(false); }}
    zIndex={preview ? 430 : 420} panelClassName="max-w-[94vw] sm:max-w-2xl" contentClassName="px-5 py-5 sm:px-7 sm:py-6"
    headerRight={position && position.total > 1 ? <span className="self-center text-xs tabular-nums text-gray-400">{a("position", position)}</span> : undefined}
    footer={<div className="space-y-3 py-1">
      {config.requireAcknowledgement ? <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-600 dark:text-gray-300"><input type="checkbox" checked={checked} disabled={busy} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" /><span>{a("readCheck")}</span></label> : null}
      {error ? <p role="alert" className="text-xs text-red-600 dark:text-red-300">{a(error)}</p> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {preview || !config.requireAcknowledgement ? <button type="button" disabled={busy} onClick={() => onComplete(false)} className={MODAL_CANCEL_BUTTON_CLASS}>{a(preview ? "close" : "later")}</button> : null}
        <button type="button" onClick={() => onComplete(true)} disabled={busy || (config.requireAcknowledgement && !checked)} className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40">{busy ? <DashRing className="h-4 w-4" /> : config.requireAcknowledgement ? <CheckCheck className="h-4 w-4" /> : <Check className="h-4 w-4" />}{a(position && position.current < position.total ? "next" : "confirm")}</button>
      </div>
    </div>}>
    <div className={`mb-5 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${tone}`}><Icon className="h-4 w-4 shrink-0" /><span>{a(config.level)}</span><span className="ml-auto shrink-0 font-normal opacity-70">{a("version", { revision: announcement.revision })}</span></div>
    {preview ? <p className="mb-4 text-xs text-gray-400">{a("previewHint")}</p> : null}
    <AnnouncementBody blocks={content.blocks} />
  </Modal>;
}
