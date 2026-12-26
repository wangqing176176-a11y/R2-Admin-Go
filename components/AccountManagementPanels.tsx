"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Copy, ExternalLink, MoreHorizontal, RefreshCw, Settings2, Share2, XCircle } from "lucide-react";
import { useI18n } from "./I18nProvider";
import LoadingState from "./LoadingState";
import FadeArc from "./loading-ui/FadeArc";

export type OverviewLoadState = "idle" | "ready" | "error";

type Share = {
  id: string;
  itemName: string;
  itemType: "file" | "folder";
  isCollection?: boolean;
  collectionCount?: number;
  status: "active" | "expired" | "stopped";
  expiresAt?: string;
  createdAt: string;
};

const actionClass = "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors enabled:hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:text-slate-400 dark:enabled:hover:bg-gray-800 dark:disabled:text-slate-500";
const headerActionClass = "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-blue-600 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950";
const mutedClass = "text-xs text-slate-500 dark:text-slate-400";
const statusPriority = { active: 0, expired: 1, stopped: 2 } as const;
const dateValue = (date: string) => Date.parse(date) || 0;

export function ShareManagementPanel<T extends Share>({ shares, state, loading, stoppingId, onRefresh, onManage, onEdit, onCopy, onOpen, onStop, formatDate, renderIcon }: {
  shares: T[];
  state: OverviewLoadState;
  loading: boolean;
  stoppingId: string | null;
  onRefresh: () => void;
  onManage: () => void;
  onEdit: (share: T) => void;
  onCopy: (share: T) => void;
  onOpen: (share: T) => void;
  onStop: (share: T) => void;
  formatDate: (date: string) => string;
  renderIcon: (share: T) => ReactNode;
}) {
  const { t, tx } = useI18n();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pending = loading || state === "idle";
  const sortedShares = [...shares].sort((a, b) => statusPriority[a.status] - statusPriority[b.status] || dateValue(b.createdAt) - dateValue(a.createdAt));
  const closeActions = () => { setExpandedId(null); setConfirmId(null); };

  useEffect(() => {
    if (expandedId) menuRef.current?.scrollIntoView({ block: "nearest" });
  }, [expandedId, confirmId]);

  return (
    <div className="flex h-full min-h-0 flex-col px-4 pt-4 sm:px-6 sm:pt-5" aria-busy={pending}>
      <div className="mb-3 flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 flex-1 items-baseline gap-2 text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">
          <span className="truncate">{tx("分享管理")}</span>
          <span className={`shrink-0 font-normal ${mutedClass}`}>{pending || state === "error" ? "—" : shares.length}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => { closeActions(); onRefresh(); }} disabled={pending} className={headerActionClass}>
            {pending ? <FadeArc aria-hidden className="size-3.5" /> : <RefreshCw aria-hidden className="size-3.5" />}{tx("刷新")}
          </button>
          <button type="button" onClick={onManage} className={headerActionClass}>
            {tx("完整管理")}<ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
          </button>
        </div>
      </div>
      <ul className={`min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3 ${pending || state === "error" || !sortedShares.length ? "grid place-items-center" : "space-y-1"}`} aria-busy={pending}>
        {pending ? <li className="w-full"><LoadingState variant="compact" label={tx("正在加载…")} /></li>
          : state === "error" ? <li role="alert" className="text-center text-sm text-slate-500 dark:text-slate-400">{tx("加载失败，请重试")}</li>
            : !sortedShares.length ? <li className="flex flex-col items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400"><Share2 aria-hidden className="size-7 text-slate-400" />{tx("暂无分享记录")}</li>
              : sortedShares.map(share => {
                const active = share.status === "active";
                const expanded = expandedId === share.id;
                const confirming = confirmId === share.id;
                const kind = share.isCollection ? tx("文件集合 · {count} 项", { count: share.collectionCount ?? 0 }) : tx(share.itemType === "folder" ? "文件夹" : "文件");
                const validity = share.status === "stopped" ? `${t("sharePage.time")} ${formatDate(share.createdAt)}` : share.expiresAt ? tx("{date} 失效", { date: formatDate(share.expiresAt) }) : tx("长期有效");
                return (
                  <li key={share.id} className="rounded-lg" onKeyDown={event => {
                    if (event.key === "Escape" && expanded) {
                      event.stopPropagation();
                      event.currentTarget.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
                      closeActions();
                    }
                  }}>
                    <div className="flex min-w-0 items-center gap-2.5 py-2">
                      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center">{renderIcon(share)}</span>
                      <div className="min-w-0 flex-1">
                        <p title={share.itemName} className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{share.itemName}</p>
                        <p className={`mt-0.5 truncate ${mutedClass}`}>{kind} · {validity}</p>
                      </div>
                      <span className={`shrink-0 text-xs ${active ? "text-emerald-600 dark:text-emerald-400" : share.status === "expired" ? "text-amber-600 dark:text-amber-400" : "text-slate-500 dark:text-slate-400"}`}>{t(active ? "sharePage.active" : share.status === "expired" ? "sharePage.expired" : "sharePage.stopped")}</span>
                      <button type="button" aria-label={`${tx("操作")}：${share.itemName}`} aria-expanded={expanded} disabled={stoppingId === share.id} onClick={() => { setExpandedId(expanded ? null : share.id); setConfirmId(null); }} className="flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-gray-800">
                        {stoppingId === share.id ? <FadeArc aria-hidden className="size-4" /> : <MoreHorizontal aria-hidden className="size-4" />}
                      </button>
                    </div>
                    {expanded && <div ref={menuRef} className="mb-1 flex flex-wrap items-center justify-end gap-1 rounded-lg bg-slate-50 p-1.5 dark:bg-white/[0.045]">
                      {confirming && active ? <>
                        <span className="min-w-0 flex-1 px-1 text-xs text-slate-600 dark:text-slate-300">{tx("确认停止此分享？")}</span>
                        <button type="button" className={actionClass} onClick={() => setConfirmId(null)}>{t("common.cancel")}</button>
                        <button type="button" disabled={Boolean(stoppingId)} className={`${actionClass} enabled:text-red-600 dark:enabled:text-red-400`} onClick={() => { closeActions(); onStop(share); }}>{tx("停止分享")}</button>
                      </> : <>
                        <button type="button" className={actionClass} onClick={() => { closeActions(); onEdit(share); }}><Settings2 aria-hidden className="size-3.5" />{tx("管理分享")}</button>
                        <button type="button" disabled={!active} className={actionClass} onClick={() => { closeActions(); onCopy(share); }}><Copy aria-hidden className="size-3.5" />{tx("复制链接")}</button>
                        <button type="button" disabled={!active} className={actionClass} onClick={() => { closeActions(); onOpen(share); }}><ExternalLink aria-hidden className="size-3.5" />{tx("打开链接")}</button>
                        <button type="button" className={`${actionClass} enabled:text-red-600 dark:enabled:text-red-400`} onClick={() => setConfirmId(share.id)} disabled={!active || Boolean(stoppingId)}><XCircle aria-hidden className="size-3.5" />{tx("停止分享")}</button>
                      </>}
                    </div>}
                  </li>
                );
              })}
      </ul>
    </div>
  );
}
