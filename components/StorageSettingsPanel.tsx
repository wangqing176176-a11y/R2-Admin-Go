"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Ellipsis, HardDrive, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useI18n } from "./I18nProvider";
import FadeArc from "./loading-ui/FadeArc";

type Choice = { label: string; icon: ReactNode; action: () => void; danger?: boolean };
type Connection = {
  id: string;
  name: string;
  detail: string;
  icon: ReactNode;
  isDefault?: boolean;
  iconClass: string;
};
type Props = {
  providers: Choice[];
  connections: Connection[];
  currentId: string | null;
  savingId?: string | null;
  onSwitch: (id: string) => void;
  manage?: { edit: (id: string) => void; remove: (id: string) => void; makeDefault: (id: string) => Promise<void> };
};

function StorageMenu({ label, choices, add = false, busy = false }: { label: string; choices: Choice[]; add?: boolean; busy?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const button = anchor.current, panel = menu.current;
    if (!expanded || !button || !panel) return;
    const viewport = window.visualViewport;
    const place = () => {
      const rect = button.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const right = left + (viewport?.width ?? innerWidth);
      const bottom = top + (viewport?.height ?? innerHeight);
      panel.style.maxHeight = Math.max(48, bottom - top - 24) + "px";
      const y = rect.bottom + 6 + panel.offsetHeight <= bottom - 12 ? rect.bottom + 6 : rect.top - panel.offsetHeight - 6;
      panel.style.top = Math.max(top + 12, Math.min(y, bottom - panel.offsetHeight - 12)) + "px";
      panel.style.left = Math.max(left + 12, Math.min(rect.right, right - 12) - panel.offsetWidth) + "px";
    };
    const dismiss = (event: Event) => {
      if (!button.contains(event.target as Node) && !panel.contains(event.target as Node)) setExpanded(false);
    };
    place();
    panel.querySelector("button")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
    };
  }, [expanded]);

  return <>
    <button ref={anchor} type="button" aria-label={label} title={label} disabled={busy} aria-busy={busy} aria-haspopup="menu"
      aria-controls={expanded ? id : undefined} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
      className={add
        ? "r2-account-action r2-account-action-primary inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-white transition-colors sm:min-h-8 sm:text-sm"
        : "r2-account-action inline-flex size-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400"}>
      {busy ? <FadeArc aria-hidden="true" className="size-4" /> : add ? <><Plus className="size-4 shrink-0" />{label}<ChevronDown className={`size-4 shrink-0 ${expanded ? "rotate-180" : ""}`} /></> : <Ellipsis className="size-5" />}
    </button>
    {expanded && createPortal(
      <div ref={menu} id={id} role="menu" aria-label={label}
        onKeyDown={event => {
          if (event.key === "Escape" || event.key === "Tab") {
            event.stopPropagation();
            if (event.key === "Escape") event.preventDefault();
            setExpanded(false);
            anchor.current?.focus({ preventScroll: true });
          }
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
            const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + (event.key === "ArrowDown" ? 1 : -1);
            buttons[(next + buttons.length) % buttons.length]?.focus();
          }
        }}
        className={`fixed z-[360] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white p-1 shadow-xl shadow-slate-900/10 dark:border-gray-700 dark:bg-gray-900 ${add ? "w-52" : "w-44"}`}>
        {choices.map(choice => (
          <button key={choice.label} type="button" role="menuitem" onClick={() => {
            setExpanded(false);
            anchor.current?.focus({ preventScroll: true });
            choice.action();
          }} className={`r2-account-action flex w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] font-medium leading-5 focus-visible:outline-blue-500 ${add
            ? "min-h-11 py-2 sm:min-h-10 sm:text-sm"
            : "min-h-10 py-1.5 sm:min-h-9"} ${choice.danger ? "r2-account-action-danger text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-100"}`}>
            <span className="flex size-5 shrink-0 items-center justify-center">{choice.icon}</span>
            <span className="min-w-0">{choice.label}</span>
          </button>
        ))}
      </div>, document.body)}
  </>;
}

export default function StorageSettingsPanel({ connections, currentId, providers, onSwitch, manage, savingId }: Props) {
  const { t, tx } = useI18n();
  return (
    <>
      <div className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 bg-white px-1 pt-4 pb-3 sm:pt-5 dark:bg-gray-900">
        <h2 className="min-w-0 text-base font-semibold [overflow-wrap:anywhere] sm:text-lg">{t("account.storage")} <span className="ml-1 text-[13px] font-normal text-slate-500">{connections.length}</span></h2>
        {providers.length > 0 && <StorageMenu add label={tx("添加存储")} choices={providers} />}
      </div>
      {connections.length > 0 && <ul className="-mx-1 pb-3 sm:-mx-2">
        {connections.map((item, index) => {
          const current = item.id === currentId;
          const choices: Choice[] = [];
          if (manage) {
            choices.push({ label: tx("编辑"), icon: <Pencil className="size-4" />, action: () => manage.edit(item.id) });
            if (!item.isDefault) choices.push({ label: tx("设为默认"), icon: <Star className="size-4" />, action: () => void manage.makeDefault(item.id) });
            choices.push({ label: tx("删除"), icon: <Trash2 className="size-4" />, action: () => manage.remove(item.id), danger: true });
          }
          return (
            <li key={item.id} className={`flex min-h-16 items-center gap-2 px-2 py-2 sm:gap-3 sm:px-3 ${current ? "rounded-xl bg-blue-50 dark:bg-blue-950/40" : index && connections[index-1].id !== currentId ? "border-t border-slate-100 dark:border-gray-800" : ""}`}>
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${item.iconClass}`}>{item.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:flex-nowrap">
                  <span className="truncate text-sm font-medium" title={item.name}>{item.name}</span>
                  {item.isDefault && <span className="shrink-0 rounded-full border border-slate-300 px-1.5 text-[10px] leading-4 text-slate-600 dark:border-slate-600 dark:text-slate-300">{tx("默认")}</span>}
                </div>
                <div title={item.detail} className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{item.detail}</div>
              </div>
              <div className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-blue-600 sm:gap-3 dark:text-blue-400">
                {current ? <span className="inline-flex items-center gap-1"><Check aria-hidden className="size-4" />{tx("使用中")}</span>
                  : <button type="button" className="r2-account-action inline-flex min-h-9 items-center justify-center rounded-lg px-2" onClick={() => onSwitch(item.id)}>{tx("切换")}</button>}
                {manage && <StorageMenu busy={savingId === item.id} label={savingId === item.id ? tx("正在保存…") : tx("管理存储连接：{name}", { name: item.name })} choices={choices} />}
              </div>
            </li>
          );
        })}
      </ul>}
      {!connections.length && <div className="flex min-h-40 flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
        <HardDrive aria-hidden="true" className="size-8 shrink-0 text-slate-400" />
        <p className="max-w-full leading-relaxed">{tx(providers.length ? "当前账号还未添加存储连接，请点击右上角「添加存储」。" : "暂无可用的存储连接")}</p>
      </div>}
    </>
  );
}
