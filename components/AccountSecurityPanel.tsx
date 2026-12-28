"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, KeyRound, Laptop, Monitor, RefreshCw, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { enrollTotp, listAuthFactors, removeAuthFactor, verifyTotp, type AuthFactor, type MfaSession, type TotpEnrollment } from "@/lib/account-mfa";
import { useI18n } from "./I18nProvider";
import LoadingState from "./LoadingState";
import ActionButtonContent from "./ActionButtonContent";
import InlineErrorNotice from "./InlineErrorNotice";
import { useLoadingTestMode } from "@/lib/loading-test";
import FadeArc from "./loading-ui/FadeArc";
import MicrosoftAuthenticatorIcon from "./MicrosoftAuthenticatorIcon";
import VerificationCodeInput from "./VerificationCodeInput";
import Modal, { ACCOUNT_CENTER_CANCEL_BUTTON_CLASS } from "./Modal";

type Device = { id: string; user_agent: string | null; ip: string | null; created_at: string; last_active_at: string; current: boolean };
type SecurityData = { devices: Device[] };
type Props = {
  accessToken: string;
  request: (url: string, options?: RequestInit) => Promise<Response>;
  onSession: (session: MfaSession) => void;
  onPassword: () => void;
  onDelete: () => void;
  canManage: boolean;
  canDelete: boolean;
};

const button = "r2-account-action inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-slate-200";
const primary = "r2-account-action r2-account-action-primary inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50";
const note = "text-xs leading-relaxed text-slate-500 dark:text-slate-400";

function deviceInfo(ua: string) {
  const os = /iPhone/i.test(ua) ? "iPhone" : /iPad/i.test(ua) ? "iPad" : /Android/i.test(ua) ? "Android" : /Macintosh|Mac OS X/i.test(ua) ? "macOS" : /Windows/i.test(ua) ? "Windows" : /Linux/i.test(ua) ? "Linux" : "";
  const browser = /Edg(?:A|iOS)?\//i.test(ua) ? "Edge" : /Firefox|FxiOS/i.test(ua) ? "Firefox" : /Chrome|CriOS/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "";
  return { name: [os, browser].filter(Boolean).join(" · "), mobile: /Android|iPhone|iPad|Mobile/i.test(ua) };
}
const getData = async <T,>(res: Response): Promise<T> => {
  const value = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(value.error ?? "账号安全服务暂不可用"));
  return value as T;
};

type DeviceConfirmation = Device | "all" | null;

function deviceAddress(ip: string | null) {
  return ip?.replace(/\/(?:32|128)$/, "") || "—";
}

export function LoginDevicesPanel({ devices, loading, busy, confirm, error, notice, onBack, onRefresh, onConfirm, onCancel, onRevoke, onDismissError }: {
  devices: Device[] | undefined;
  loading: boolean;
  busy: boolean;
  confirm: DeviceConfirmation;
  error: string;
  notice: string;
  onBack: () => void;
  onRefresh: () => void;
  onConfirm: (device: Device | "all") => void;
  onCancel: () => void;
  onRevoke: () => void;
  onDismissError?: () => void;
}) {
  const { tx, locale, timeZone } = useI18n();
  const loadingTestMode = useLoadingTestMode();
  const revoking = confirm !== null && (busy || loadingTestMode === "modal-busy");
  const otherCount = devices?.filter(device => !device.current).length ?? 0;
  const date = (value: string) => {
    const time = new Date(value);
    if (!Number.isFinite(time.getTime())) return "—";
    try {
      return time.toLocaleString(locale, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone });
    } catch { return "—"; }
  };
  const errorMessage = error && <InlineErrorNotice message={tx(error)} onClose={onDismissError} />;
  return <div className="r2-security-view-forward flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-4 sm:px-7 sm:pt-5">
    <header className="shrink-0 pb-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} disabled={busy} aria-label={tx("返回")} className="r2-account-action flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 disabled:opacity-50 dark:text-slate-400"><ArrowLeft aria-hidden className="size-4" /></button>
        <h2 className="min-w-0 flex-1 text-base font-semibold [overflow-wrap:anywhere]">{tx("登录设备管理")}</h2>
        {devices && <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">{tx("{count} 台设备", { count: devices.length })}</span>}
        <button type="button" disabled={busy || loading} aria-label={tx("刷新")} title={tx("刷新")} className="r2-account-action flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 disabled:opacity-50 dark:text-slate-400" onClick={onRefresh}><RefreshCw aria-hidden className={"size-4 " + (loading ? "animate-spin" : "")} /></button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="min-w-0 flex-[1_1_12rem] text-xs leading-relaxed text-slate-500 dark:text-slate-400">{tx("同一设备上的不同浏览器可能分别显示。")}</p>
        {otherCount > 0 && <button data-security-device-bulk-action="" type="button" disabled={busy || loading} className="r2-account-action ml-auto inline-flex min-h-8 max-w-full shrink-0 items-center justify-end rounded-lg px-2 py-1 text-right text-xs font-medium text-blue-600 disabled:opacity-50 dark:text-blue-300" onClick={() => onConfirm("all")}>{tx("退出所有其他设备")}</button>}
      </div>
      {!confirm && error && <div className="mt-2">{errorMessage}</div>}
      {notice && <div role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</div>}
    </header>
    <div data-security-device-list="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3" aria-busy={loading}>
      {loading && !devices ? <LoadingState variant="compact" className="min-h-36" /> : devices?.length ? <ul className="space-y-2.5">
        {[...devices].sort((a, b) => Number(b.current) - Number(a.current)).map(device => {
          const info = deviceInfo(device.user_agent || "");
          const Icon = info.mobile ? Smartphone : Laptop;
          return <li key={device.id} className={"rounded-xl border p-3 " + (device.current ? "border-blue-200/80 bg-blue-50/40 dark:border-blue-900/70 dark:bg-blue-950/20" : "border-slate-200 dark:border-gray-800")}>
            <div className="flex items-start gap-3">
              <div className={"flex size-10 shrink-0 items-center justify-center rounded-lg " + (device.current ? "bg-blue-100/80 text-blue-600 dark:bg-blue-950 dark:text-blue-300" : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-slate-400")}><Icon aria-hidden className="size-5" /></div>
              <div className="min-w-0 flex-1 self-center">
                <span className="block text-sm font-semibold [overflow-wrap:anywhere] text-slate-900 dark:text-slate-100">{info.name || tx("未知设备")}</span>
                <p className="mt-1 text-xs leading-4 text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">IP: <span className="tabular-nums">{deviceAddress(device.ip)}</span></p>
              </div>
              {device.current ? <span className="max-w-[40%] shrink-0 self-center rounded-md bg-blue-100/80 px-2.5 py-0.5 text-center text-xs font-medium leading-4 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">{tx("当前设备")}</span> : <button disabled={busy || loading} type="button" className="r2-account-action r2-account-action-danger inline-flex min-h-8 max-w-[40%] shrink-0 items-center justify-center self-center rounded-lg px-2.5 py-1 text-xs font-medium text-red-600 disabled:opacity-50 dark:text-red-400" onClick={() => onConfirm(device)}>{tx("退出设备")}</button>}
            </div>
            <dl className={"mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,124px),1fr))] gap-x-3 gap-y-2 border-t pt-2.5 " + (device.current ? "border-blue-100 dark:border-blue-900/60" : "border-slate-100 dark:border-gray-800")}>
              <div className="min-w-0"><dt className="text-xs leading-4 text-slate-500 dark:text-slate-400">{tx("登录时间")}</dt><dd className="mt-1 text-xs leading-4 tabular-nums text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">{date(device.created_at)}</dd></div>
              <div className="min-w-0"><dt className="text-xs leading-4 text-slate-500 dark:text-slate-400">{tx("最近会话活动")}</dt><dd className="mt-1 text-xs leading-4 tabular-nums text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">{date(device.last_active_at)}</dd></div>
            </dl>
          </li>;
        })}
      </ul> : devices && <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{tx("暂无登录设备")}</p>}
    </div>
    <Modal open={confirm !== null} title={tx(confirm === "all" ? "退出所有其他设备？" : "退出此设备？")} onClose={onCancel} busy={revoking} busyLabel={tx("正在退出…")} zIndex={350} panelClassName="max-w-sm" closeOnBackdropClick={false} accountCenterStyle
      footer={<div className="flex flex-wrap justify-end gap-2"><button type="button" className={ACCOUNT_CENTER_CANCEL_BUTTON_CLASS} disabled={revoking} onClick={onCancel}>{tx("取消")}</button><button type="button" disabled={revoking} aria-busy={revoking} onClick={onRevoke} className="r2-account-action r2-account-action-danger-solid min-h-9 rounded-lg bg-red-600 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"><ActionButtonContent busy={revoking} label={tx("确认退出")} busyLabel={tx("正在退出…")} /></button></div>}>
      <div className="space-y-3">
        {confirm === "all" ? <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{tx("{count} 台其他设备", { count: otherCount })}</p> : confirm && <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-gray-800"><p className="text-sm font-medium">{deviceInfo(confirm.user_agent || "").name || tx("未知设备")}</p><p className="mt-1 text-xs text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">IP: {deviceAddress(confirm.ip)}</p></div>}
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{tx("所选会话将失效，需要重新登录。当前设备不受影响。")}</p>
        {errorMessage}
      </div>
    </Modal>
  </div>;
}

export default function AccountSecurityPanel({ accessToken, request, onSession, onPassword, onDelete, canManage, canDelete }: Props) {
  const { tx } = useI18n();
  const [data, setData] = useState<SecurityData | null>(null);
  const [factors, setFactors] = useState<AuthFactor[] | null>(null);
  const [view, setView] = useState<"overview" | "devices" | "mfa">("overview");
  const [hasReturned, setHasReturned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<DeviceConfirmation>(null);
  const [setup, setSetup] = useState<TotpEnrollment | null>(null);
  const [removing, setRemoving] = useState<AuthFactor | null>(null);
  const [code, setCode] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const verified = factors?.filter(f => f.status === "verified") ?? [];
  const totp = verified.filter(f => f.factor_type === "totp");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [next, nextFactors] = await Promise.all([
        request("/api/account/security").then(getData<SecurityData>),
        listAuthFactors(accessToken),
      ]);
      setData(next);
      setFactors(nextFactors);
    } catch (e) { setError(e instanceof Error ? e.message : tx("读取账号安全信息失败")); }
    finally { setLoading(false); }
  // request is recreated by the workspace on each render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);
  useEffect(() => { if (canManage) void load(); else setLoading(false); }, [load, canManage]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(""); setNotice("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : tx("操作失败，请重试")); }
    finally { setBusy(false); }
  };
  const back = () => {
    if (busy) return;
    setHasReturned(true); setView("overview"); setError(""); setNotice(""); setCode(""); setSetup(null); setRemoving(null); setConfirm(null); setShowSecret(false);
  };
  const startSetup = () => void run(async () => {
    // Clean up abandoned, unverified TOTP enrollments only.
    for (const factor of await listAuthFactors(accessToken)) {
      if (factor.factor_type === "totp" && factor.status === "unverified") await removeAuthFactor(accessToken, factor.id);
    }
    setSetup(await enrollTotp(accessToken)); setCode(""); setShowSecret(false);
  });
  const submitFactor = () => void run(async () => {
    const factorId = setup?.id ?? removing?.id;
    if (!factorId) return;
    const elevated = await verifyTotp(accessToken, factorId, code);
    onSession(elevated);
    if (removing) {
      await removeAuthFactor(elevated.access_token, removing.id);
      setNotice(tx("已移除身份验证器"));
    } else setNotice(tx("双重身份验证已启用"));
    setSetup(null); setRemoving(null); setCode(""); setShowSecret(false);
    setFactors(await listAuthFactors(elevated.access_token));
  });
  const revoke = () => void run(async () => {
    if (!confirm) return;
    const result = await request("/api/account/security", { method: "DELETE", body: JSON.stringify(confirm === "all" ? { allOthers: true } : { deviceId: confirm.id }) }).then(getData<{ removed: number }>);
    setData(previous => previous ? { devices: previous.devices.filter(device => device.current || (confirm !== "all" && device.id !== confirm.id)) } : previous);
    setConfirm(null);
    setNotice(result.removed ? tx("已退出所选设备") : tx("该设备已退出"));
    const next = await request("/api/account/security").then(getData<SecurityData>);
    setData(next);
  });
  const row = (
    icon: ReactNode,
    title: string,
    description: string,
    value: string,
    onClick: () => void,
    tone: "neutral" | "success" | "danger" = "neutral",
  ) => (
    <button
      type="button"
      data-security-setting=""
      disabled={busy}
      onClick={onClick}
      className={`r2-account-action ${tone === "danger" ? "r2-account-action-danger" : ""} grid min-h-[68px] w-full grid-cols-[36px_minmax(0,1fr)_auto_14px] items-center gap-x-3 rounded-xl px-2.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500 disabled:opacity-50 max-[360px]:gap-x-2`}
    >
      <span aria-hidden className={"flex size-9 shrink-0 items-center justify-center rounded-lg " + (tone === "danger"
        ? "bg-red-50 text-red-600 ring-1 ring-inset ring-red-100/70 dark:bg-red-950/40 dark:text-red-400 dark:ring-red-900/40"
        : "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200/70 dark:bg-gray-800 dark:text-slate-300 dark:ring-gray-700")}>{icon}</span>
      <span className="min-w-0">
        <span className={"block text-sm font-medium leading-5 [overflow-wrap:anywhere] " + (tone === "danger" ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-slate-100")}>{title}</span>
        <span className="mt-1 block text-xs leading-4 text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">{description}</span>
      </span>
      <span className={"min-w-0 max-w-[110px] text-right text-xs font-medium leading-4 [overflow-wrap:anywhere] " + (tone === "danger" ? "text-red-600 dark:text-red-400" : tone === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400")}>{value}</span>
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-slate-400" />
    </button>
  );
  const backHeader = (title: string, extra?: ReactNode) => <div className="mb-4 flex items-center gap-2"><button type="button" onClick={back} disabled={busy} aria-label={tx("返回")} className="r2-account-action flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400"><ArrowLeft className="size-4" /></button><h2 className="min-w-0 flex-1 text-base font-semibold">{title}</h2>{extra}</div>;
  const feedback = <>{error && <InlineErrorNotice className="mb-3" message={tx(error)} onClose={() => setError("")} />}{notice && <div role="status" className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</div>}</>;

  if (view === "devices") return <LoginDevicesPanel devices={data?.devices} loading={loading} busy={busy} confirm={confirm} error={error} notice={notice}
    onBack={back} onRefresh={() => void load()}
    onConfirm={device => { setError(""); setNotice(""); setConfirm(device); }}
    onCancel={() => { if (!busy) { setConfirm(null); setError(""); } }}
    onRevoke={revoke} onDismissError={() => setError("")} />;

  return <div key={view} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:px-7 sm:py-5 ${view === "mfa" ? "r2-security-view-forward" : hasReturned ? "r2-security-view-back" : ""}`}>
    {view === "overview" ? <>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-2"><h2 className="text-lg font-semibold">{tx("账号安全")}</h2>{canManage && <button type="button" disabled={loading || busy} onClick={() => void load()} className="r2-account-action inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-blue-600 disabled:opacity-50 dark:text-blue-300">{loading ? <FadeArc aria-hidden className="size-3.5" /> : <RefreshCw aria-hidden className="size-3.5" />}{tx("刷新")}</button>}</div>
      {feedback}
      <div aria-busy={loading}>
        {canManage && <div className="-mx-2.5 space-y-1" data-security-settings-group="">
          {row(<Monitor className="size-[18px]" />, tx("登录设备管理"), tx("管理您的登录会话"), data ? tx("{count} 台设备", { count: data.devices.length }) : "—", () => setView("devices"))}
          {row(<ShieldCheck className="size-[18px]" />, tx("双重身份验证 (2FA)"), "Microsoft Authenticator", factors ? tx(verified.length ? "已启用" : "未启用") : "—", () => setView("mfa"), verified.length ? "success" : "neutral")}
          {row(<KeyRound className="size-[18px]" />, tx("修改密码"), tx("更新账号的登录密码"), tx("修改"), onPassword)}
        </div>}
        {canDelete && <div data-security-danger-group="" className={canManage ? "mt-5 border-t border-slate-200 pt-3 dark:border-gray-800" : ""}>
          <div className="-mx-2.5">{row(<Trash2 className="size-[18px]" />, tx("注销账号"), tx("永久删除账号及相关数据"), tx("注销"), onDelete, "danger")}</div>
        </div>}
      </div>
    </> : <>
      {backHeader(tx("双重身份验证 (2FA)"))}
      {feedback}
      {setup || removing ? <form onSubmit={e => { e.preventDefault(); if (!busy && code.length === 6) submitFactor(); }} className="space-y-4">
        {setup ? <>
          <p className="text-sm leading-relaxed">{tx("打开 Microsoft Authenticator，添加“其他账号”，扫描下方二维码。")}</p>
          <div className="flex justify-center"><div className="rounded-lg border border-slate-200 bg-white p-3">
            {/* The QR comes from the trusted Supabase Auth endpoint and is rendered only as an image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt={tx("身份验证器设置二维码")} className="size-36" src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(setup.totp.qr_code)} />
          </div></div>
          <button type="button" onClick={() => setShowSecret(!showSecret)} className="r2-account-action inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-medium text-blue-600 dark:text-blue-400">{tx(showSecret ? "隐藏设置密钥" : "无法扫码？显示设置密钥")}</button>
          {showSecret && <div className="select-all break-all rounded-lg bg-slate-100 p-3 font-mono text-xs dark:bg-gray-800">{setup.totp.secret}</div>}
          <p className={note}>{tx("开启后，其他登录会话可能会退出。请妥善保管验证器，遗失后可能无法登录。")}</p>
        </> : <p className="text-sm leading-relaxed">{tx("请输入当前验证器的动态验证码，确认移除该身份验证器。")}</p>}
        <div><label htmlFor="security-totp-code" className="mb-2 block text-sm font-medium">{tx("6 位动态验证码")}</label><VerificationCodeInput id="security-totp-code" value={code} onChange={setCode} disabled={busy} invalid={Boolean(error)} /></div>
        <div className="flex gap-2"><button type="button" className={button + " min-w-0 flex-1 basis-0"} disabled={busy} onClick={() => { setSetup(null); setRemoving(null); setCode(""); setShowSecret(false); }}>{tx("取消")}</button><button type="submit" className={primary + " min-w-0 flex-1 basis-0"} disabled={busy || code.length !== 6} aria-busy={busy}><ActionButtonContent busy={busy} label={tx(setup ? "验证并启用" : "验证并移除")} busyLabel={tx("正在验证")} /></button></div>
      </form> : <>
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-gray-800">
          <MicrosoftAuthenticatorIcon className="size-11" />
          <div className="min-w-0 flex-1"><div className="text-sm font-medium">Microsoft Authenticator</div><div className={"mt-1 " + note}>{tx("登录时额外输入验证器生成的动态验证码")}</div></div>
        </div>
        {loading ? <LoadingState variant="compact" className="min-h-32" /> : factors && <>
          {verified.length > 0 ? <div className="mb-3 space-y-2">{verified.map(factor => <div key={factor.id} className="flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-3 dark:border-gray-800"><ShieldCheck className="size-4 shrink-0 text-emerald-600" /><div className="min-w-0 flex-1 text-sm">{factor.friendly_name || (factor.factor_type === "totp" ? tx("身份验证器") : factor.factor_type)}<span className="ml-2 text-xs text-emerald-600 dark:text-emerald-400">{tx("已启用")}</span></div>{factor.factor_type === "totp" && <button type="button" disabled={busy} onClick={() => { setRemoving(factor); setCode(""); }} className="r2-account-action r2-account-action-danger inline-flex min-h-8 items-center rounded-lg px-2 text-xs text-red-600 dark:text-red-400">{tx("移除")}</button>}</div>)}</div> : <p className={"mb-4 " + note}>{tx("使用 Microsoft Authenticator 保护账号，防止他人仅凭密码登录。")}</p>}
          {(!verified.length || totp.length > 0) && <button type="button" className={primary + " w-full"} onClick={startSetup} disabled={busy}>{tx(busy ? "正在处理…" : verified.length ? "添加身份验证器" : "启用双重身份验证")}</button>}
        </>}
      </>}
    </>}
  </div>;
}
