"use client";

import type { ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, ChevronRight, HardDrive, KeyRound, LogOut, Pencil, Share2, ShieldCheck, UserRound, Users, type LucideIcon } from "lucide-react";
import Modal from "./Modal";
import AccountActionLabel, { type AccountAction } from "./AccountActionLabel";
import HoverMarqueeText from "./HoverMarqueeText";
import { useI18n } from "./I18nProvider";
import LoadingState from "./LoadingState";
import styles from "./AccountCenterDialog.module.css";

type PanelEntry = { page: "team" | "shares" | "members" | "permissions" | "reviews"; count?: number; content: ReactNode };
type Entry = PanelEntry | { label: AccountAction; icon: LucideIcon; action: () => void };
type Props = {
  page: AccountPage | null;
  onPageChange: (page: AccountPage) => void;
  storage: ReactNode;
  security: ReactNode;
  saving: boolean;
  loading: boolean;
  name: string;
  email: string;
  role: string;
  status?: "active" | "disabled";
  entries: (Entry | false)[];
  onClose: () => void;
  onRename?: () => void;
  onLogout: () => void;
};

const tabIcons = { profile: UserRound, security: KeyRound, storage: HardDrive, team: Users, shares: Share2, members: Users, permissions: ShieldCheck, reviews: KeyRound };
const panelLabels = { storage: "存储配置", team: "团队管理", shares: "分享管理", members: "团队成员", permissions: "我的权限", reviews: "权限审批" } as const;
type DetailPage = keyof typeof tabIcons;
// The overview is a settings home on mobile and opens the profile on desktop.
export type AccountPage = DetailPage | "overview";

export default function AccountCenterDialog({ page: requestedPage, onPageChange, storage, security, saving, loading, name, email, role, status, entries, onClose, onRename, onLogout }: Props) {
  const { t, tx } = useI18n();
  const pages = { profile: tx("个人资料"), security: tx("账号安全"), storage: t("account.storage"), team: tx("团队管理"), shares: tx("分享管理"), members: tx("团队成员"), permissions: tx("我的权限"), reviews: tx("权限审批") };
  const links = entries.filter((entry): entry is Entry => Boolean(entry));
  const panels = links.filter((entry): entry is PanelEntry => "page" in entry);
  const currentPanel = panels.find(entry => entry.page === requestedPage);
  const page: DetailPage = currentPanel ? currentPanel.page : requestedPage === "security" || requestedPage === "storage" ? requestedPage : "profile";
  const overview = requestedPage === "overview";
  const loadingAccount = loading && (page === "profile" || page === "security");
  const badge = (count?: number) => count ? <span className="shrink-0 rounded-full bg-red-500 px-1.5 text-[10px] leading-4 text-white">{count > 99 ? "99+" : count}</span> : null;
  const navigate = (key: DetailPage) => onPageChange(key);
  const tab = (key: DetailPage, count?: number) => {
    const Icon = tabIcons[key];
    const active = page === key;
    return (
      <button key={key} type="button" aria-label={pages[key]} aria-current={active ? "page" : undefined} onClick={() => navigate(key)}
        className={"r2-account-action flex min-h-10 min-w-0 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm " + (
          active ? "r2-account-action-selected bg-blue-100/80 font-medium text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
            : "text-slate-700 dark:text-slate-200"
        )}>
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {key === "profile" || key === "security"
            ? <HoverMarqueeText>{pages[key]}</HoverMarqueeText>
            : <AccountActionLabel source={panelLabels[key]} title={pages[key]} />}
        </span>
        {badge(count)}
      </button>
    );
  };
  const externalAction = (entry: Exclude<Entry, PanelEntry>, mobile = false) => {
    const { icon: Icon, label, action } = entry;
    return <button key={label} type="button" aria-label={tx(label)} onClick={() => { onClose(); action(); }}
      className={`r2-account-action flex min-w-0 w-full items-center gap-3 rounded-xl text-left text-sm text-slate-700 dark:text-slate-200 ${mobile ? "min-h-14 px-3.5 py-2.5" : "min-h-10 px-2.5 py-2"}`}>
      <Icon aria-hidden className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><AccountActionLabel source={label} /></span>
      <ArrowUpRight aria-hidden className="size-4 shrink-0 text-slate-400" />
    </button>;
  };
  const logout = (
    <button type="button" onClick={onLogout} className="r2-account-action r2-account-action-danger flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-white px-3 text-sm font-medium text-red-600 sm:min-h-10 sm:justify-start sm:bg-transparent sm:text-slate-600 dark:bg-gray-900 dark:text-red-400 sm:dark:bg-transparent sm:dark:text-slate-300">
      <LogOut aria-hidden className="size-4 shrink-0" /><HoverMarqueeText>{tx("退出登录")}</HoverMarqueeText>
    </button>
  );
  const identity = (
    <>
      <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-2xl font-semibold text-blue-600 sm:size-16 dark:bg-blue-950 dark:text-blue-300">
        {Array.from(name)[0]?.toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="min-w-0 break-words text-lg font-semibold [overflow-wrap:anywhere]" title={name}>{name}</span>
          <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200">
            <ShieldCheck aria-hidden className="size-3.5 shrink-0" />{role}
          </span>
        </div>
        <div className="mt-1.5 truncate text-[13px] text-slate-500 dark:text-slate-400" title={email}>{email}</div>
      </div>
    </>
  );
  const mobileLink = (key: DetailPage, count?: number) => {
    const Icon = tabIcons[key];
    return <button key={key} type="button" onClick={() => navigate(key)} aria-label={pages[key]}
      className="r2-account-action flex min-h-14 min-w-0 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100/80 text-slate-500 dark:bg-gray-800 dark:text-slate-400"><Icon aria-hidden className="size-[18px]" /></span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{pages[key]}</span>
      {badge(count)}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-slate-400" />
    </button>;
  };
  // New profile fields can join this list without introducing per-row sizing or layout rules.
  const profileFields: { key: string; label: string; value: ReactNode; action?: ReactNode }[] = [
    { key: "name", label: tx("用户名"), value: name, action: onRename && <button type="button" aria-label={tx("修改用户名")} onClick={onRename}
      className="r2-account-action inline-flex h-8 min-h-0 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium whitespace-nowrap text-blue-600 dark:text-blue-400">
      <Pencil aria-hidden className="size-3.5" />{tx("修改")}
    </button> },
    { key: "email", label: tx("登录邮箱"), value: email },
    { key: "role", label: tx("账号身份"), value: role },
    { key: "status", label: tx("账号状态"), value: status ? <span className="inline-flex items-center gap-2">
      <span className={`size-2 shrink-0 rounded-full ${status === "active" ? "bg-emerald-500" : "bg-slate-400"}`} />
      {status === "active" ? tx("正常") : tx("已停用")}
    </span> : "—" },
  ];
  return (
    <Modal open={requestedPage !== null} onClose={onClose} busy={saving} busyLabel={tx("正在保存")} showHeaderClose accountCenterStyle title={t("account.center")}
      headerLeading={!overview && <button type="button" disabled={saving} onClick={() => onPageChange("overview")} aria-label={tx("返回账号中心")}
        className="r2-account-action -my-1 -ml-2 flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-600 disabled:opacity-50 sm:hidden dark:text-slate-300"><ArrowLeft aria-hidden className="size-[18px]" /></button>}
      containerClassName={styles.container} panelClassName={styles.dialog} contentClassName="p-0! overflow-hidden! [&>div:first-child]:h-full">
      <div className={styles.layout}>
        <aside className="hidden shrink-0 flex-col overflow-y-auto overscroll-contain bg-slate-50/80 p-3 sm:flex sm:w-[25%] sm:py-5 dark:bg-gray-950/50">
          <h3 className="mb-2 px-2 text-xs font-medium text-slate-500 dark:text-slate-400"><HoverMarqueeText>{tx("个人设置")}</HoverMarqueeText></h3>
          <nav className="grid gap-1" aria-label={tx("个人设置")}>
            {tab("profile")}
            {tab("security")}
          </nav>
          <nav aria-label={tx("管理中心")} className="mt-6 grid gap-1">
            <h3 className="mb-1 px-2 text-xs font-medium text-slate-500 dark:text-slate-400"><HoverMarqueeText>{tx("管理中心")}</HoverMarqueeText></h3>
            {tab("storage")}
            {links.map(entry => "page" in entry ? tab(entry.page, entry.count) : externalAction(entry))}
          </nav>
          <div className="mt-auto pt-6">{logout}</div>
        </aside>
        {overview && <section className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:hidden dark:bg-gray-950/60" aria-label={t("account.center")}>
          {loading ? <LoadingState variant="compact" label={tx("正在加载账号信息…")} className="min-h-28" /> : <button type="button" onClick={() => navigate("profile")} aria-label={pages.profile}
            className="r2-account-action mb-6 flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left dark:bg-gray-900">
            {identity}<ChevronRight aria-hidden className="size-4 shrink-0 text-slate-400" />
          </button>}
          <nav aria-label={tx("个人设置")} className="mb-5">
            <h2 className="mb-2 px-1 text-xs font-medium text-slate-500 dark:text-slate-400">{tx("个人设置")}</h2>
            <div className="rounded-2xl bg-white p-1 dark:bg-gray-900">{mobileLink("profile")}{mobileLink("security")}</div>
          </nav>
          <nav aria-label={tx("管理中心")}>
            <h2 className="mb-2 px-1 text-xs font-medium text-slate-500 dark:text-slate-400">{tx("管理中心")}</h2>
            <div className="rounded-2xl bg-white p-1 dark:bg-gray-900">
              {mobileLink("storage")}
              {links.map(entry => "page" in entry ? mobileLink(entry.page, entry.count) : externalAction(entry, true))}
            </div>
          </nav>
          <div className="mt-6">{logout}</div>
        </section>}
        <section key={page} aria-label={pages[page]} className={`${overview ? "hidden sm:flex" : "flex"} min-h-0 min-w-0 flex-1 flex-col overflow-hidden`}>
          {loadingAccount ? <LoadingState variant="compact" label={tx("正在加载账号信息…")} className="h-full" /> : currentPanel ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{currentPanel.content}</div> : page === "security" ? security : page === "storage" ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-2 sm:px-5">{storage}</div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-7">
              <h2 className="text-lg font-semibold">{pages.profile}</h2>
              <div className="mt-5 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-blue-50/80 to-slate-50/60 p-4 sm:gap-4 sm:p-5 dark:from-blue-950/30 dark:to-gray-800/40">{identity}</div>
              <dl className={styles.profileGrid}>
                {profileFields.map(field => <div key={field.key} className={styles.profileField}>
                  <dt className="min-w-0 text-xs leading-5 text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">{field.label}</dt>
                  <dd className="min-w-0 text-sm font-medium leading-6 text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">{field.value}</dd>
                  {field.action && <div className={styles.fieldAction}>{field.action}</div>}
                </div>)}
              </dl>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
