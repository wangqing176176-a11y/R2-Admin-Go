"use client";

import type { ReactNode } from "react";
import { ArrowUpRight, ChevronRight, HardDrive, KeyRound, LogOut, Pencil, Share2, ShieldCheck, Trash2, UserRound, Users, type LucideIcon } from "lucide-react";
import Modal from "./Modal";
import AccountActionLabel, { type AccountAction } from "./AccountActionLabel";
import HoverMarqueeText from "./HoverMarqueeText";
import { useI18n } from "./I18nProvider";
import LoadingState from "./LoadingState";

type PanelEntry = { page: "team" | "shares" | "members" | "permissions" | "reviews"; count?: number; content: ReactNode };
type Entry = PanelEntry | { label: AccountAction; icon: LucideIcon; action: () => void };
type Props = {
  page: AccountPage | null;
  onPageChange: (page: AccountPage) => void;
  storage: ReactNode;
  saving: boolean;
  loading: boolean;
  name: string;
  email: string;
  role: string;
  status?: "active" | "disabled";
  entries: (Entry | false)[];
  onClose: () => void;
  onRename?: () => void;
  onPassword: () => void;
  onDelete: () => void;
  onLogout: () => void;
};

const tabIcons = { profile: UserRound, security: KeyRound, storage: HardDrive, team: Users, shares: Share2, members: Users, permissions: ShieldCheck, reviews: KeyRound };
const panelLabels = { storage: "存储配置", team: "团队管理", shares: "分享管理", members: "团队成员", permissions: "我的权限", reviews: "权限审批" } as const;
export type AccountPage = keyof typeof tabIcons;

export default function AccountCenterDialog({ page: requestedPage, onPageChange, storage, saving, loading, name, email, role, status, entries, onClose, onRename, onPassword, onDelete, onLogout }: Props) {
  const { t, tx } = useI18n();
  const pages = { profile: tx("个人资料"), security: tx("账号安全"), storage: t("account.storage"), team: tx("团队管理"), shares: tx("分享管理"), members: tx("团队成员"), permissions: tx("我的权限"), reviews: tx("权限审批") };
  const links = entries.filter((entry): entry is Entry => Boolean(entry));
  const panels = links.filter((entry): entry is PanelEntry => "page" in entry);
  const currentPanel = panels.find(entry => entry.page === requestedPage);
  const page = !currentPanel && requestedPage !== null && requestedPage !== "profile" && requestedPage !== "security" && requestedPage !== "storage" ? "profile" : requestedPage;
  const loadingAccount = loading && (page === "profile" || page === "security");
  const tab = (key: AccountPage, count?: number) => {
    const Icon = tabIcons[key];
    const active = page === key;
    return (
      <button key={key} type="button" aria-label={pages[key]} aria-current={active ? "page" : undefined} onClick={() => onPageChange(key)}
        className={"relative flex min-h-11 min-w-0 w-full items-center justify-center rounded-lg whitespace-nowrap sm:min-h-10 sm:flex-row sm:justify-start sm:gap-2.5 sm:px-2.5 sm:py-2 sm:text-left sm:text-sm " +
          (panels.length ? "flex-col gap-1 px-0.5 py-1 text-[11px] " : "gap-1.5 px-1 py-2 text-[13px] ") + (
          active ? "bg-blue-100/80 font-medium text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
            : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-gray-800"
        )}>
        <Icon aria-hidden className={panels.length ? "size-4 shrink-0" : "hidden size-4 shrink-0 min-[400px]:block"} />
        <span className="min-w-0 max-w-full truncate">
          {key === "profile" || key === "security"
            ? <HoverMarqueeText>{pages[key]}</HoverMarqueeText>
            : <AccountActionLabel source={panelLabels[key]} title={pages[key]} />}
        </span>
        {count ? <span className="absolute top-0 right-0 rounded-full bg-red-500 px-1.5 text-[10px] leading-4 text-white sm:static sm:ml-auto">{count > 99 ? "99+" : count}</span> : null}
      </button>
    );
  };
  const actions = (
    <nav aria-label={tx("管理中心")} className="mt-5 grid grid-cols-1 gap-1">
      <h3 className="mb-1 px-2 text-xs font-medium text-slate-500 dark:text-slate-400"><HoverMarqueeText>{tx("管理中心")}</HoverMarqueeText></h3>
      <div className="hidden sm:block">{tab("storage")}</div>
      {links.map(entry => {
        if ("page" in entry) return <div key={entry.page} className="hidden sm:block">{tab(entry.page, entry.count)}</div>;
        const { icon: Icon, label, action } = entry;
        return (
          <button key={label} type="button" aria-label={tx(label)} onClick={() => { onClose(); action(); }}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 sm:min-h-10 dark:text-slate-200 dark:hover:bg-gray-800">
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate"><AccountActionLabel source={label} /></span>
            <ArrowUpRight aria-hidden className="size-4 shrink-0 text-slate-400" />
          </button>
        );
      })}
    </nav>
  );
  const logout = (
    <button type="button" onClick={onLogout} className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-gray-800">
      <LogOut aria-hidden className="size-4 shrink-0" /><HoverMarqueeText>{tx("退出登录")}</HoverMarqueeText>
    </button>
  );
  const detail = (label: string, value: ReactNode, action?: ReactNode) => (
    <div className="grid min-h-12 grid-cols-[26%_minmax(0,1fr)] items-center gap-x-3 border-b border-slate-100 py-1.5 text-sm leading-5 dark:border-gray-800">
      <dt className="min-w-0 text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">{label}</dt>
      <dd className="flex min-w-0 items-center gap-3">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{value}</span>
        {action}
      </dd>
    </div>
  );
  return (
    <Modal open={page !== null} onClose={onClose} busy={saving} busyLabel={tx("正在保存")} showHeaderClose title={t("account.center")}
      panelClassName="max-w-[94vw] sm:max-w-[760px]" contentClassName="p-0! overflow-hidden! [&>div:first-child]:h-full">
      <div className="flex h-[min(660px,calc(100dvh-5.5rem))] flex-col sm:h-[min(446px,calc(100dvh-6rem))] sm:flex-row">
        <aside className="flex shrink-0 flex-col overflow-y-auto overscroll-contain border-b border-slate-100 bg-slate-50/80 p-3 sm:w-[27%] sm:border-r sm:border-b-0 sm:py-5 dark:border-gray-800 dark:bg-gray-950/50">
          <h3 className="mb-2 hidden px-2 text-xs font-medium text-slate-500 sm:block dark:text-slate-400"><HoverMarqueeText>{tx("个人设置")}</HoverMarqueeText></h3>
          <nav className={`grid shrink-0 gap-1 sm:grid-flow-row sm:grid-cols-1 ${panels.length > 2 ? "grid-cols-3" : "grid-flow-col auto-cols-fr"}`} aria-label={tx("个人设置")}>
            {tab("profile")}
            {tab("security")}
            <div className="min-w-0 sm:hidden">{tab("storage")}</div>
            {panels.map(entry => <div key={entry.page} className="min-w-0 sm:hidden">{tab(entry.page, entry.count)}</div>)}
          </nav>
          <div className="hidden sm:block">{actions}</div>
          <div className="mt-auto hidden pt-5 sm:block"><div className="border-t border-slate-200 pt-2 dark:border-gray-800">{logout}</div></div>
        </aside>
        <section key={page} className={`min-h-0 min-w-0 flex-1 overscroll-contain ${page === "team" || page === "members" || page === "shares" ? "overflow-hidden" : "overflow-y-auto"}`}>
          {loadingAccount ? <LoadingState variant="compact" label={tx("正在加载账号信息…")} className="h-full" /> : currentPanel ? currentPanel.content : page === "storage" ? (
            <div className="px-3 pb-2 sm:px-5">{storage}</div>
          ) : (
            <div className="p-5 sm:p-7">
              <h2 className="hidden text-lg font-semibold sm:block">{pages[page ?? "profile"]}</h2>
              <div className="flex items-center gap-3 border-b border-slate-100 pb-5 sm:mt-5 sm:gap-4 dark:border-gray-800">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xl font-semibold text-blue-600 sm:size-16 sm:text-2xl dark:bg-blue-950 dark:text-blue-300">
                  {Array.from(name)[0]?.toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold sm:text-lg" title={name}>{name}</span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">
                      <ShieldCheck aria-hidden className="size-3.5" />{role}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[13px] text-slate-500 dark:text-slate-400" title={email}>{email}</div>
                </div>
              </div>
              {page === "profile" ? <dl className="sm:mt-2">
                {detail(tx("用户名"), name, onRename && <button type="button" aria-label={tx("修改用户名")} onClick={onRename}
                  className="inline-flex h-8 min-h-0 shrink-0 items-center justify-center gap-1.5 p-0 text-sm leading-5 whitespace-nowrap text-blue-600 hover:underline dark:text-blue-400">
                  <Pencil aria-hidden className="size-3.5" />{tx("修改")}
                </button>)}
                {detail(tx("登录邮箱"), email)}
                {detail(tx("账号身份"), role)}
                {detail(tx("账号状态"), status ? <span className="flex items-center gap-2">
                  <span className={`size-2 shrink-0 rounded-full ${status === "active" ? "bg-green-500" : "bg-slate-400"}`} />
                  {status === "active" ? tx("正常") : tx("已停用")}
                </span> : "—")}
              </dl> : (
                <div className="divide-y divide-slate-100 dark:divide-gray-800">
                  <button type="button" onClick={onPassword} className="flex min-h-14 w-full items-center gap-3 text-sm hover:text-blue-600 dark:hover:text-blue-300">
                    <KeyRound className="size-4" />{tx("修改密码")}<ChevronRight className="ml-auto size-4 text-slate-400" />
                  </button>
                  <button type="button" onClick={onDelete} className="flex min-h-14 w-full items-center gap-3 text-sm text-red-600 dark:text-red-400">
                    <Trash2 className="size-4" />{tx("注销账号")}<ChevronRight className="ml-auto size-4 text-slate-400" />
                  </button>
                </div>
              )}
            </div>
          )}
          {!currentPanel && !loadingAccount && <div className="px-3 pb-3 sm:hidden">
            {links.length > panels.length && actions}
            <div className="mt-3 border-t border-slate-100 pt-2 dark:border-gray-800">{logout}</div>
          </div>}
        </section>
      </div>
    </Modal>
  );
}
