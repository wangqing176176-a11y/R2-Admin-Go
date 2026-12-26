"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, Clock3, Copy, KeyRound, LockKeyhole, MoreHorizontal, RefreshCw, Search, Settings2, Trash2, UserCheck, UserX, X } from "lucide-react";
import type { PermissionKey } from "@/lib/access-control";
import { ACCESS_LABEL_CLASS } from "./AccessFormControls";
import AnnouncementSelect from "./announcements/AnnouncementSelect";
import { useI18n } from "./I18nProvider";
import { permissionIcons } from "./permissionIcons";
import LoadingState from "./LoadingState";
import FadeArc from "./loading-ui/FadeArc";

const panelClass = "flex h-full min-h-0 flex-col px-4 pt-4 sm:px-6 sm:pt-5";
const headingClass = "flex min-h-9 flex-wrap items-center justify-between gap-2";
const titleClass = "text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100";
const listClass = "min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto overscroll-contain pb-3 dark:divide-gray-800";
const centeredListClass = `${listClass} grid place-items-center`;
const muted = "text-xs text-slate-500 dark:text-slate-400";
const linkClass = "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950";
const primaryClass = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-[13px] font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";
const inputClass = "w-full rounded-lg border border-slate-200 bg-white text-base outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/10 sm:text-sm dark:border-gray-700 dark:bg-gray-950";

type Member = {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  status: "active" | "disabled";
  role: "super_admin" | "admin" | "member";
  createdAt: string;
};
type MemberProps<T extends Member> = {
  members: T[];
  team: string;
  userId?: string;
  loading: boolean;
  loadError?: boolean;
  onRefresh: () => void;
  onManage?: () => void;
  memberActions?: {
    onManage: (member: T) => void;
    onCopyEmail: (email: string) => void;
    canModify: (member: T) => boolean;
    onToggleStatus: (member: T) => void;
    onResetPassword: (member: T) => void;
    busy: boolean;
  };
  formatDate: (date: string) => string;
};

export function TeamMembersPanel<T extends Member>({ members, team, userId, loading, loadError, onRefresh, onManage, memberActions, formatDate }: MemberProps<T>) {
  const { t, tx } = useI18n();
  const [query, setQuery] = useState("");
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"reset" | "disable" | "enable" | null>(null);
  const memberMenuRef = useRef<HTMLDivElement>(null);
  const term = query.trim().toLowerCase();
  const visible = term ? members.filter(m => [m.displayName, m.email, m.userId].some(value => value?.toLowerCase().includes(term))) : members;
  const roles = { super_admin: t("role.superAdmin"), admin: t("role.admin"), member: t("role.member") };
  const quickActionClass = "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors enabled:hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:text-slate-400 dark:enabled:hover:bg-gray-800 dark:disabled:text-slate-500";
  const closeMemberActions = () => { setExpandedMemberId(null); setConfirmAction(null); };
  const runMemberAction = (action: () => void) => { closeMemberActions(); action(); };
  useEffect(() => {
    if (expandedMemberId) memberMenuRef.current?.scrollIntoView({ block: "nearest" });
  }, [expandedMemberId, confirmAction]);

  return (
    <div className={panelClass}>
      <div className={`${headingClass} shrink-0`}>
        <h2 className={`${titleClass} flex min-w-0 flex-1 items-baseline gap-2`}>
          <span className="truncate" title={team}>{team || tx("团队成员")}</span>
          <span className={`shrink-0 font-normal ${muted}`}>{loadError || (loading && !members.length) ? "—" : members.length}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => { closeMemberActions(); onRefresh(); }} disabled={loading} className={linkClass}>
            {loading ? <FadeArc aria-hidden className="size-3.5" /> : <RefreshCw aria-hidden className="size-3.5" />}{tx("刷新")}
          </button>
          {onManage && <button type="button" onClick={onManage} className={linkClass}>
            {tx("完整管理")}<ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
          </button>}
        </div>
      </div>
      <div className="relative my-3 shrink-0">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input value={query} onChange={event => { closeMemberActions(); setQuery(event.target.value); }}
          aria-label={tx("搜索成员姓名或邮箱")} placeholder={tx("搜索成员姓名或邮箱")}
          className={`h-10 px-9 sm:h-9 ${inputClass}`} />
        {query && <button type="button" aria-label={tx("清除搜索")} onClick={() => { closeMemberActions(); setQuery(""); }}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-400 hover:text-blue-600 dark:hover:text-blue-300">
          <X className="size-4" />
        </button>}
      </div>
      <ul key={term} className={loadError || !visible.length ? centeredListClass : listClass} aria-busy={loading}>
        {!loadError && visible.map(member => {
          const name = member.displayName || member.email || tx("未命名成员");
          const active = member.status === "active";
          const expanded = expandedMemberId === member.id;
          const modifyDisabled = !memberActions || memberActions.busy || !memberActions.canModify(member);
          const statusAction = active ? "disable" : "enable";
          const confirming = expanded && (confirmAction === "reset" || confirmAction === statusAction);
          const statusActionClass = active ? "enabled:text-red-600 dark:enabled:text-red-400" : "enabled:text-emerald-600 dark:enabled:text-emerald-400";
          return (
            <li key={member.id} onKeyDown={event => {
              if (event.key === "Escape" && expanded) {
                event.stopPropagation();
                event.currentTarget.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
                closeMemberActions();
              }
            }}>
              <div className="flex items-center gap-2.5 py-3 pr-1 sm:gap-3">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                {Array.from(name)[0]?.toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <span className="truncate" title={name}>{name}</span>
                  {member.userId === userId && <span className="shrink-0 rounded bg-blue-50 px-1.5 text-[11px] text-blue-600 dark:bg-blue-950 dark:text-blue-300">{tx("我")}</span>}
                </div>
                <p className={`mt-0.5 truncate ${muted}`} title={member.email || member.userId}>{member.email || member.userId}</p>
              </div>
              <div className="max-w-[45%] text-right text-xs leading-5 [overflow-wrap:anywhere]">
                <div className="font-medium">{roles[member.role]}</div>
                <div className={`flex flex-wrap items-center justify-end gap-x-2 ${muted}`}>
                  <span className="inline-flex items-center gap-1">
                    <span className={`size-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-slate-400"}`} />
                    {tx(active ? "正常" : "已停用")}
                  </span>
                  <span>{tx("{date} 加入", { date: formatDate(member.createdAt) })}</span>
                </div>
              </div>
              {memberActions && <button type="button" aria-label={`${tx("操作")}：${name}`} aria-expanded={expanded} onClick={() => { setExpandedMemberId(expanded ? null : member.id); setConfirmAction(null); }} className="flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-400 dark:hover:bg-gray-800">
                <MoreHorizontal aria-hidden className="size-4" />
              </button>}
              </div>
              {memberActions && expanded && <div ref={memberMenuRef} className="mb-2 flex flex-wrap items-center justify-end gap-1 rounded-lg bg-slate-50 p-1.5 dark:bg-white/[0.045]">
                {confirming ? <>
                  <span className="min-w-0 flex-1 px-1 text-xs text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">{confirmAction === "reset" ? tx("确认重置成员 {name} 的密码吗？重置后会生成新的临时密码。", { name }) : tx(active ? "确认禁用成员 {name} 的账号吗？" : "确认启用成员 {name} 的账号吗？", { name })}</span>
                  <button type="button" className={quickActionClass} onClick={() => setConfirmAction(null)}>{t("common.cancel")}</button>
                  <button type="button" disabled={modifyDisabled} className={`${quickActionClass} ${confirmAction === "reset" ? "enabled:text-red-600 dark:enabled:text-red-400" : statusActionClass}`} onClick={() => {
                    if (modifyDisabled) return;
                    runMemberAction(() => confirmAction === "reset" ? memberActions.onResetPassword(member) : memberActions.onToggleStatus(member));
                  }}>{tx(confirmAction === "reset" ? "重置密码" : active ? "禁用账号" : "启用账号")}</button>
                </> : <>
                  <button type="button" className={quickActionClass} onClick={() => runMemberAction(() => memberActions.onManage(member))}><Settings2 aria-hidden className="size-3.5" />{tx("管理成员")}</button>
                  <button type="button" disabled={!member.email?.trim()} className={quickActionClass} onClick={() => runMemberAction(() => memberActions.onCopyEmail(member.email))}><Copy aria-hidden className="size-3.5" />{tx("复制邮箱")}</button>
                  <button type="button" disabled={modifyDisabled} className={quickActionClass} onClick={() => setConfirmAction("reset")}><KeyRound aria-hidden className="size-3.5" />{tx("重置密码")}</button>
                  <button type="button" disabled={modifyDisabled} className={`${quickActionClass} ${statusActionClass}`} onClick={() => setConfirmAction(statusAction)}>{active ? <UserX aria-hidden className="size-3.5" /> : <UserCheck aria-hidden className="size-3.5" />}{tx(active ? "禁用账号" : "启用账号")}</button>
                </>}
              </div>}
            </li>
          );
        })}
        {(loadError || !visible.length) && <li className={`w-full text-center ${muted}`}>
          {loading ? <LoadingState variant="compact" label={tx("正在加载团队成员…")} /> : tx(loadError ? "加载失败，请重试" : term ? "没有匹配的成员" : "暂无成员")}
        </li>}
      </ul>
    </div>
  );
}

type Permission = { key: PermissionKey; label: string };
type RequestRecord = {
  id: string;
  permKey: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "canceled";
  createdAt: string;
  reviewedAt?: string | null;
  requesterHidden?: boolean;
  userId: string;
  requesterDisplayName?: string;
  requesterEmail?: string;
  reviewerDisplayName?: string;
  reviewerEmail?: string;
};
type ClearFilter = "approved" | "all";

function PermissionTabs<K extends string>({ tabs, value, onChange, children }: {
  tabs: readonly { key: K; label: string; count: number }[];
  value: K;
  onChange: (key: K) => void;
  children?: ReactNode;
}) {
  return (
    <div className="mt-3 flex shrink-0 items-center gap-2 border-b border-slate-100 sm:gap-5 dark:border-gray-800">
      <div className="flex min-w-0 flex-1 gap-3 overflow-x-auto sm:gap-5">
        {tabs.map(tab => (
          <button key={tab.key} type="button" aria-pressed={value === tab.key} onClick={() => onChange(tab.key)}
            className={`flex min-h-10 shrink-0 items-center justify-center gap-1 border-b-2 py-2 text-xs font-medium whitespace-nowrap sm:text-[13px] ${value === tab.key
              ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"}`}>
            {tab.label}
            <span className="text-[11px] tabular-nums">{tab.count}</span>
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

function ClearHistory({ approved, busy, onClear, reviews = false }: {
  reviews?: boolean;
  approved: boolean;
  busy: boolean;
  onClear: (filter: ClearFilter) => Promise<void>;
}) {
  const { t, tx } = useI18n();
  const [step, setStep] = useState<"options" | ClearFilter | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const promptId = useId();
  useEffect(() => {
    if (!step) return;
    popover.current?.querySelector("button")?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setStep(null);
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
    };
  }, [step]);
  const close = () => {
    setStep(null);
    trigger.current?.focus({ preventScroll: true });
  };
  const confirmText = step === "all"
    ? (reviews ? "清除我的全部已处理记录？" : "清除全部申请记录？待审批的申请仍然有效。")
    : (reviews ? "从我的审批记录中清除已通过的申请？" : "确定删除已通过的申请记录吗？");
  const optionClass = "block min-h-10 w-full rounded-md px-3 py-2 text-left text-[13px] hover:bg-slate-100 dark:hover:bg-gray-800";
  return (
    <div className="relative shrink-0" ref={root} onKeyDown={event => {
      if (event.key === "Escape" && step) { event.stopPropagation(); close(); }
    }}>
      <button ref={trigger} type="button" aria-expanded={Boolean(step)} aria-label={tx("清除记录")}
        disabled={busy} onClick={() => setStep(step ? null : "options")}
        className="flex size-9 items-center justify-center gap-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50 sm:w-auto sm:px-2 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-100">
        <Trash2 className="size-4 sm:size-3.5" />
        <span className="hidden sm:inline">{tx("清除记录")}</span>
        <ChevronDown className={`hidden size-3.5 transition-transform sm:block ${step ? "rotate-180" : ""}`} />
      </button>
      {step && <div ref={popover} role="group" aria-label={tx("清除记录")}
        aria-describedby={step === "options" ? undefined : promptId}
        className="absolute top-full right-0 z-10 mt-1 max-h-[min(14rem,30dvh)] w-60 max-w-[75vw] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white p-1 text-slate-800 shadow-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
        {step === "options" ? <>
          {approved && <button type="button" className={optionClass} onClick={() => setStep("approved")}>{tx("清除已通过记录")}</button>}
          <button type="button" className={`${optionClass} text-red-600 dark:text-red-400`} onClick={() => setStep("all")}>{tx("清除全部记录")}</button>
        </> : <div className="p-2">
          <p id={promptId} className="text-[13px] leading-5">{tx(confirmText)}</p>
          <div className="mt-2 flex flex-wrap justify-end gap-1">
            <button type="button" className={linkClass} onClick={close}>{t("common.cancel")}</button>
            <button type="button" className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              disabled={busy} onClick={() => { close(); void onClear(step); }}>{tx("确认清除")}</button>
          </div>
        </div>}
      </div>}
    </div>
  );
}

const statusColors = {
  pending: "text-amber-700 dark:text-amber-300", approved: "text-emerald-700 dark:text-emerald-400",
  rejected: "text-red-600 dark:text-red-400", canceled: "text-slate-500 dark:text-slate-400",
};
const statusLabels = { pending: "待审批", approved: "已通过", rejected: "已拒绝", canceled: "已取消" };

type PermissionProps = {
  overview: { enabled: Permission[]; disabled: Permission[] };
  requestable: Permission[];
  records: RequestRecord[];
  loading: boolean;
  submitting: boolean;
  clearing: boolean;
  formatTime: (date: string) => string;
  getLabel: (key: string) => string;
  onRequest?: (key: PermissionKey, reason: string) => Promise<boolean>;
  onClear: (filter: ClearFilter) => Promise<void>;
};

export function MyPermissionsPanel({
  overview, requestable, records, loading, submitting, clearing, formatTime, getLabel, onRequest, onClear,
}: PermissionProps) {
  const { t, tx } = useI18n();
  const [view, setView] = useState<"enabled" | "disabled" | "history">("enabled");
  const [requestKey, setRequestKey] = useState<PermissionKey | "" | null>(null);
  const [reason, setReason] = useState("");
  const history = records.filter(item => !item.requesterHidden);
  const pending = new Set(records.filter(item => item.status === "pending").map(item => item.permKey));
  const hasApproved = history.some(item => item.status === "approved");
  const disabledKeys = new Set(overview.disabled.map(item => item.key));
  const available = requestable.filter(item => disabledKeys.has(item.key) && !pending.has(item.key));
  const selected = available.find(item => item.key === requestKey);
  const tabs = [
    { key: "enabled", label: tx("已开启"), count: overview.enabled.length },
    { key: "disabled", label: tx("未开启"), count: overview.disabled.length },
    { key: "history", label: tx("申请记录"), count: history.length },
  ] as const;
  const closeForm = () => {
    setReason("");
    setRequestKey(null);
  };
  if (onRequest && requestKey !== null) {
    const RequestIcon = selected ? permissionIcons[selected.key] : KeyRound;
    return (
      <form className={`${panelClass} overflow-y-auto pb-4`} onSubmit={async event => {
        event.preventDefault();
        if (!selected || submitting || loading) return;
        if (await onRequest(selected.key, reason)) {
          closeForm();
          setView("history");
        }
      }}>
        <div className="flex items-center gap-2">
          <button type="button" disabled={submitting} className={linkClass} aria-label={tx("返回我的权限")} onClick={closeForm}>
            <ArrowLeft className="size-4" />
          </button>
          <h2 className={titleClass}>{tx("申请权限")}</h2>
        </div>
        <div className="mt-5 min-w-0 shrink-0">
          <div className={`${ACCESS_LABEL_CLASS} mb-2`}>{tx("申请的权限")}</div>
          <AnnouncementSelect<PermissionKey | "">
            label={tx("申请的权限")}
            value={selected?.key ?? ""}
            placeholder={tx("请选择申请权限")}
            leadingIcon={<RequestIcon className="size-4" />}
            options={available.map(item => ({ value: item.key, label: tx(item.label) }))}
            disabled={submitting || loading || !available.length}
            onChange={setRequestKey}
          />
        </div>
        <label className={`${ACCESS_LABEL_CLASS} mt-4 block`}>
          {tx("申请原因（选填）")}
          <textarea value={reason} disabled={submitting} onChange={event => setReason(event.target.value)}
            rows={3} maxLength={300} className={`${inputClass} mt-2 block resize-none px-3 py-2`} />
        </label>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" disabled={submitting} className={linkClass} onClick={closeForm}>{t("common.cancel")}</button>
          <button type="submit" disabled={!selected || submitting || loading} className={primaryClass}>
            {submitting && <FadeArc aria-hidden className="size-4" />}{tx("提交申请")}
          </button>
        </div>
      </form>
    );
  }
  return (
    <div className={panelClass}>
      <div className={headingClass}>
        <h2 className={titleClass}>{tx("我的权限")}</h2>
        {onRequest && available.length > 0 && <button type="button" disabled={loading || submitting || clearing}
          className={primaryClass} onClick={() => setRequestKey("")}>
          <KeyRound className="size-4" />{tx("申请权限")}
        </button>}
      </div>
      <PermissionTabs tabs={tabs} value={view} onChange={setView}>
        {view === "history" && history.length > 0 && (
          <ClearHistory approved={hasApproved} busy={clearing || loading} onClear={onClear} />
        )}
      </PermissionTabs>
      {view === "history" ? (
        <div className={history.length ? listClass : centeredListClass} aria-busy={loading}>
          {history.map(record => (
            <div key={record.id} className="py-3 pr-1">
              <div className="flex items-center justify-between gap-2 text-sm font-medium">
                <span>{tx(getLabel(record.permKey))}</span>
                <span className={`shrink-0 text-xs ${statusColors[record.status]}`}>{tx(statusLabels[record.status])}</span>
              </div>
              {record.reason && <p className="mt-1 break-words text-[13px] text-slate-600 dark:text-slate-300">{record.reason}</p>}
              <div className={`mt-1 flex flex-wrap gap-x-4 gap-y-1 ${muted}`}>
                <span>{tx("申请时间：{time}", { time: formatTime(record.createdAt) })}</span>
                {record.reviewedAt && <span>{tx("审批时间：{time}", { time: formatTime(record.reviewedAt) })}</span>}
              </div>
            </div>
          ))}
          {!history.length && (loading ? <LoadingState variant="compact" label={tx("正在加载申请记录…")} /> : <p className={`text-center ${muted}`}>{tx("暂无权限申请记录")}</p>)}
        </div>
      ) : (
        <ul key={view} className={overview[view].length ? listClass : centeredListClass} aria-busy={loading}>
          {overview[view].map(item => {
            const enabled = view === "enabled";
            const waiting = !enabled && pending.has(item.key);
            const Icon = enabled ? permissionIcons[item.key] : waiting ? Clock3 : LockKeyhole;
            return (
              <li key={item.key} className="flex min-h-11 items-center gap-2.5 py-1 pr-1 text-[13px]">
                <Icon aria-hidden strokeWidth={1.8} className={`size-4 shrink-0 ${enabled ? "text-slate-500 dark:text-slate-400" : waiting ? "text-amber-500" : "text-slate-400"}`} />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{tx(item.label)}</span>
                {waiting ? <span className="text-xs text-amber-700 dark:text-amber-300">{tx("待审批")}</span>
                  : onRequest && !enabled && available.some(option => option.key === item.key) && (
                    <button type="button" disabled={loading || submitting} className={linkClass} onClick={() => setRequestKey(item.key)}>
                      {tx("申请")}
                    </button>
                  )}
              </li>
            );
          })}
          {!overview[view].length && <li className={`w-full text-center ${muted}`}>{loading ? <LoadingState variant="compact" label={tx("正在加载…")} /> : tx("暂无权限项")}</li>}
        </ul>
      )}
    </div>
  );
}

type ReviewFilter = "pending" | "processed";

const reviewButtonClass = "inline-flex h-8 items-center justify-center rounded-lg px-3 text-xs font-medium transition-colors disabled:opacity-50 sm:h-7";

function ReviewDetails({ record, formatTime }: { record: RequestRecord; formatTime: PermissionProps["formatTime"] }) {
  const { tx } = useI18n();
  const reviewer = [record.reviewerDisplayName, record.reviewerEmail].filter(Boolean).join(" · ");
  const field = (label: string, value: string) => (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      <dt className="w-20 shrink-0 text-slate-500 dark:text-slate-400">{tx(label)}</dt>
      <dd className="min-w-0 flex-[1_1_10rem] whitespace-pre-wrap text-slate-800 [overflow-wrap:anywhere] dark:text-slate-200">{value}</dd>
    </div>
  );
  return (
    <dl className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 dark:bg-gray-800/60">
      {field("申请账号", record.requesterEmail || record.userId)}
      {record.reviewedAt && field("申请时间", formatTime(record.createdAt))}
      {field("申请理由", record.reason || tx("申请人未填写补充说明。"))}
      {record.status !== "pending" && field("处理人", reviewer || "—")}
    </dl>
  );
}

export function PermissionReviewPanel({
  records, loading, reviewingId, clearing, formatTime, getLabel, onReview, onClear, onDelete, onRefresh,
}: Pick<PermissionProps, "records" | "loading" | "clearing" | "formatTime" | "getLabel" | "onClear"> & {
  reviewingId: string | null;
  onReview: (id: string, status: "approved" | "rejected") => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRefresh: () => void;
}) {
  const { t, tx } = useI18n();
  const [view, setView] = useState<ReviewFilter>("pending");
  const [active, setActive] = useState<{ id: string; mode: "details" | "delete" } | null>(null);
  const activeRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const pending = records.filter(item => item.status === "pending");
  const processed = records.filter(item => item.status !== "pending");
  const visible = view === "pending" ? pending : processed;
  const tabs = [
    { key: "pending", label: tx("待审批"), count: pending.length },
    { key: "processed", label: tx("已处理"), count: processed.length },
  ] as const;
  const busy = loading || clearing || Boolean(reviewingId);
  return (
    <div className={panelClass}>
      <div className={headingClass}>
        <h2 className={titleClass}>{tx("权限审批")}</h2>
        <button type="button" disabled={busy} onClick={onRefresh} className={linkClass}>
          {loading ? <FadeArc aria-hidden className="size-3.5" /> : <RefreshCw aria-hidden className="size-3.5" />}
          {tx("刷新")}
        </button>
      </div>
      <PermissionTabs tabs={tabs} value={view} onChange={key => { setActive(null); setView(key); }}>
        {view === "processed" && processed.length > 0 && (
          <ClearHistory reviews approved={processed.some(item => item.status === "approved")} busy={busy} onClear={onClear} />
        )}
      </PermissionTabs>
      <ul key={view} className={visible.length ? listClass : centeredListClass} aria-busy={busy}>
        {visible.map(record => {
          const name = record.requesterDisplayName || record.requesterEmail || record.userId;
          const mode = active?.id === record.id ? active.mode : null;
          const expanded = mode === "details";
          const label = tx(getLabel(record.permKey));
          return (
            <li key={record.id} ref={mode ? activeRow : null} className="py-2.5 pr-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="min-w-0 flex-[1_1_11rem]">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px] [overflow-wrap:anywhere]">
                    <span className="font-medium text-slate-900 dark:text-slate-100" title={record.requesterEmail}>{name}</span>
                    <span className="text-xs text-slate-600 dark:text-slate-300">{tx("权限：{permission}", { permission: label })}</span>
                  </div>
                  <p className={`mt-1 ${muted}`}>{record.reviewedAt
                    ? tx("审批时间：{time}", { time: formatTime(record.reviewedAt) })
                    : tx("申请时间：{time}", { time: formatTime(record.createdAt) })}</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  <button type="button" aria-expanded={expanded}
                    aria-label={`${tx(expanded ? "收起详情" : "查看详情")} · ${name} · ${label}`}
                    onClick={() => setActive(expanded ? null : { id: record.id, mode: "details" })}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-xs text-blue-600 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950">
                    {tx(expanded ? "收起详情" : "查看详情")}
                    <ChevronDown aria-hidden className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
                  </button>
                  {record.status === "pending" ? <>
                    {reviewingId === record.id && <FadeArc aria-hidden className="size-4 text-blue-500" />}
                    <button type="button" disabled={busy} onClick={() => void onReview(record.id, "rejected")}
                      className={`${reviewButtonClass} border border-slate-200 hover:bg-slate-50 dark:border-gray-700 dark:hover:bg-gray-800`}>
                      {tx("拒绝")}
                    </button>
                    <button type="button" disabled={busy} onClick={() => void onReview(record.id, "approved")}
                      className={`${reviewButtonClass} bg-blue-600 text-white hover:bg-blue-700`}>
                      {tx("批准")}
                    </button>
                  </> : <>
                    <span className={`text-xs ${statusColors[record.status]}`}>{tx(statusLabels[record.status])}</span>
                    <button type="button" disabled={busy} title={tx("删除记录")} aria-label={`${tx("删除记录")} · ${name} · ${label}`}
                      aria-expanded={mode === "delete"} onClick={() => setActive(mode === "delete" ? null : { id: record.id, mode: "delete" })}
                      className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-300">
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </>}
                </div>
              </div>
              {expanded && <ReviewDetails record={record} formatTime={formatTime} />}
              {mode === "delete" && record.status !== "pending" && (
                <div className="mt-2 flex flex-wrap items-center justify-end gap-2 rounded-lg bg-slate-50 p-2 text-xs dark:bg-gray-800/60">
                  <span className="mr-auto">{tx("从我的审批记录中删除这一条？")}</span>
                  <button type="button" className={linkClass} onClick={() => setActive(null)}>{t("common.cancel")}</button>
                  <button type="button" disabled={busy} className={`${reviewButtonClass} bg-red-600 text-white hover:bg-red-700`}
                    onClick={() => { setActive(null); void onDelete(record.id); }}>{tx("确认删除")}</button>
                </div>
              )}
            </li>
          );
        })}
        {!visible.length && <li className={`w-full text-center ${muted}`}>
          {loading ? <LoadingState variant="compact" label={tx("正在加载申请记录…")} /> : tx(view === "pending" ? "暂无待审批的申请" : "暂无已处理的申请")}
        </li>}
      </ul>
    </div>
  );
}
