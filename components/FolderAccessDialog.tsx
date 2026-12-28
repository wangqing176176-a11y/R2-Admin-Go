"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { Check, Eye, EyeOff, LockKeyhole, ShieldCheck, UnlockKeyhole, UsersRound, UserRoundCheck, ContactRound } from "lucide-react";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "@/components/Modal";
import ActionButtonContent from "./ActionButtonContent";
import FolderMemberPicker from "@/components/FolderMemberPicker";
import AnnouncementSelect from "./announcements/AnnouncementSelect";
import { ACCESS_ICON_BUTTON_CLASS, ACCESS_INPUT_CLASS, ACCESS_LABEL_CLASS, AccessToggle } from "./AccessFormControls";
import styles from "./FolderAccessDialog.module.css";
import { getFileIconSrc } from "@/lib/file-icons";
import { emptyFolderAccessPolicy, type FolderAccessMode, type FolderAccessPolicy, type FolderAccessRole } from "@/lib/folder-access-policy";
import { buildFolderPolicyDraft, getFolderGrantScope, hasFolderPolicyChanges, type FolderGrantScope } from "@/lib/folder-access-form";
import { useLoadingTestMode } from "@/lib/loading-test";
import { useI18n } from "@/components/I18nProvider";

export type FolderPolicyMember = { userId: string; displayName: string; role: FolderAccessRole; status: "active" | "disabled" };
type PolicyView = { ownerUserId: string; hint?: string; policy: FolderAccessPolicy; passwordEnabled: boolean; enabled: boolean };
type Props = {
  open: boolean;
  target: { bucketId: string; prefix: string; folderName: string };
  currentUserId: string;
  request: (url: string, init?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onExited: () => void;
  onSaved: (removed: boolean) => Promise<void>;
  confirmRemove: () => Promise<boolean>;
};

const roles: FolderAccessRole[] = ["super_admin", "admin", "member"];
const scopes: FolderGrantScope[] = ["roles", "users", "combined"];
const modeIcons = { password: LockKeyhole, members: UsersRound, members_password: ShieldCheck };

export default function FolderAccessDialog({ open, target, currentUserId, request, onClose, onExited, onSaved, confirmRemove }: Props) {
  const { t, tx, locale } = useI18n();
  const loadingTestMode = useLoadingTestMode();
  const id = useId();
  const [policy, setPolicy] = useState<FolderAccessPolicy>(emptyFolderAccessPolicy);
  const [existing, setExisting] = useState<PolicyView | null>(null);
  const [members, setMembers] = useState<FolderPolicyMember[]>([]);
  const [grantScope, setGrantScope] = useState<FolderGrantScope>("roles");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<"save" | "remove">("save");
  const busyVisual = busy || loadingTestMode === "modal-busy" || loadingTestMode === "save" || loadingTestMode === "all";
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const requestRef = useRef(request);
  const mutationRef = useRef(false);
  requestRef.current = request;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setLoaded(false);
    setExisting(null);
    setError("");
    setPassword("");
    setShowPassword(false);
    const query = new URLSearchParams({ bucket: target.bucketId, prefix: target.prefix, manage: "1" });
    void requestRef.current("/api/folder-locks?" + query).then(async (res) => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "读取访问保护失败");
      if (!active) return;
      const lock = data.lock as PolicyView | null;
      const nextPolicy = lock?.policy ?? emptyFolderAccessPolicy();
      const reserved = [currentUserId, ...(lock?.ownerUserId ? [lock.ownerUserId] : [])].filter(Boolean);
      setExisting(lock);
      setPolicy(nextPolicy);
      setGrantScope(lock && nextPolicy.mode !== "password" ? getFolderGrantScope(nextPolicy, reserved) : "roles");
      setMembers(data.members ?? []);
      setLoaded(true);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "读取访问保护失败");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, target.bucketId, target.prefix, currentUserId, reload]);

  const reservedIds = [...new Set([currentUserId, ...(existing?.ownerUserId ? [existing.ownerUserId] : [])].filter(Boolean))];
  const usesMembers = policy.mode !== "password";
  const needsPassword = policy.mode !== "members";
  const draft = buildFolderPolicyDraft(policy, grantScope, reservedIds);
  const isProtected = Boolean(existing?.enabled);
  const dirty = loaded && (!isProtected || !existing || hasFolderPolicyChanges(existing.policy, draft, reservedIds) || (needsPassword && password.length > 0));
  const hasLegacyCombination = existing && getFolderGrantScope(existing.policy, reservedIds) === "combined";
  const modeLabel = (mode: FolderAccessMode) => mode === "password" ? t("access.password") : mode === "members" ? t("access.members") : t("access.double");
  const modeOptions = [
    { value: "password", label: tx("密码保护（团队成员凭密码访问）") },
    { value: "members", label: tx("成员授权（授权身份或指定成员）") },
    { value: "members_password", label: tx("双重保护（需要密码和身份授权）") },
  ] as const;
  const roleLabel = (role: FolderAccessRole) => role === "super_admin" ? t("role.superAdmin") : role === "admin" ? t("role.admin") : t("role.member");
  const scopeLabel = (scope: FolderGrantScope) => scope === "roles" ? t("access.byRole") : scope === "users" ? t("access.specificMembers") : t("access.combined");
  // The summary reports the saved policy, while the controls below edit the draft.
  const currentStatus = existing?.enabled ? modeLabel(existing.policy.mode) : tx("当前未保护");
  const StatusIcon = !isProtected ? UnlockKeyhole : existing?.passwordEnabled ? LockKeyhole : ShieldCheck;
  const ModeIcon = modeIcons[policy.mode];
  const ScopeIcon = grantScope === "users" ? UserRoundCheck : UsersRound;
  const selectedRoles = roles.filter(role => policy.allowedRoles.includes(role)).map(roleLabel);
  const roleSummary = !selectedRoles.length ? tx("请选择角色（可多选）")
    : selectedRoles.length === roles.length ? tx("全部角色")
    : selectedRoles.join(/^(zh|ja)/.test(locale) ? "、" : ", ");
  const passwordHint = usesMembers ? tx("已授权成员仍需输入密码") : t("access.teamPassword");

  const changeMode = (mode: FolderAccessMode) => {
    setPolicy((prev) => ({ ...prev, mode }));
    setShowPassword(false);
    setError("");
  };
  const toggleRole = (role: FolderAccessRole) => setPolicy((prev) => ({
    ...prev,
    allowedRoles: prev.allowedRoles.includes(role) ? prev.allowedRoles.filter((value) => value !== role) : [...prev.allowedRoles, role],
  }));
  const toggleUser = (userId: string) => {
    if (reservedIds.includes(userId) || policy.deniedUserIds.includes(userId) || members.find((member) => member.userId === userId)?.status !== "active") return;
    setPolicy((prev) => ({
      ...prev,
      allowedUserIds: prev.allowedUserIds.includes(userId) ? prev.allowedUserIds.filter((value) => value !== userId) : [...prev.allowedUserIds, userId],
    }));
  };
  const close = () => { if (!mutationRef.current) onClose(); };
  const save = async () => {
    if (mutationRef.current || !loaded || !dirty) return;
    if (needsPassword && (!existing?.passwordEnabled || password) && (password.length < 8 || password.length > 128)) {
      setError(!password ? "请设置访问密码" : password.length < 8 ? "密码至少需要 8 位" : "密码不能超过 128 位");
      document.getElementById(id + "-password")?.focus();
      return;
    }
    mutationRef.current = true;
    setOperation("save");
    setBusy(true);
    setError("");
    try {
      const res = await request("/api/folder-locks", {
        method: "POST",
        body: JSON.stringify({
          action: "upsert", bucketId: target.bucketId, prefix: target.prefix,
          policy: draft, passcode: needsPassword ? password : "", hint: existing?.hint ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败");
      if (data.lock) {
        setExisting(data.lock);
        setPolicy(data.lock.policy);
        setPassword("");
      }
      await onSaved(false);
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "保存失败"); }
    finally { mutationRef.current = false; setBusy(false); }
  };
  const remove = async () => {
    if (mutationRef.current || !loaded || !existing) return;
    mutationRef.current = true;
    try {
      if (!(await confirmRemove())) return;
      setOperation("remove");
      setBusy(true);
      setError("");
      const res = await request("/api/folder-locks", {
        method: "POST",
        body: JSON.stringify({ action: "delete", bucketId: target.bucketId, prefix: target.prefix }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "取消保护失败");
      setExisting(null);
      await onSaved(true);
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "取消保护失败"); }
    finally { mutationRef.current = false; setBusy(false); }
  };

  return (
    <Modal open={open} title={t("access.title")} showHeaderClose
      panelClassName="max-w-[94vw] sm:max-w-[540px]"
      contentClassName="px-5 py-5 sm:px-6"
      busy={busyVisual}
      busyLabel={tx(operation === "remove" ? "正在解除…" : "正在保存…")}
      loading={loading}
      loadingLabel={t("access.loading")}
      onClose={close} onExited={onExited} closeOnBackdropClick={!busyVisual}
      footer={
        <div className={styles.footer}>
          {isProtected && loaded && (
            <button type="button" disabled={busyVisual} onClick={() => void remove()}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-red-600 transition-colors hover:text-red-700 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-red-400">
              <ActionButtonContent busy={busyVisual && operation === "remove"} label={t("access.remove")} busyLabel={tx("正在解除…")} icon={<UnlockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />} />
            </button>
          )}
          {dirty && isProtected && (
            <span className="ml-auto hidden items-center gap-1.5 text-xs text-slate-500 sm:inline-flex dark:text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />{t("access.unsaved")}
            </span>
          )}
          <div className="ml-auto flex max-w-full flex-wrap justify-end gap-2">
            <button type="button" disabled={busyVisual} onClick={close} className={MODAL_CANCEL_BUTTON_CLASS}>{t("common.cancel")}</button>
            <button type="submit" form={id + "-form"} disabled={busyVisual || !dirty}
              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
              <ActionButtonContent busy={busyVisual && operation === "save"} label={t("access.save")} busyLabel={tx("正在保存…")} icon={<Check aria-hidden="true" className="h-4 w-4 shrink-0" />} />
            </button>
          </div>
        </div>
      }>
      <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-gray-950/60">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center">
          <Image src={getFileIconSrc("folder", target.folderName)} alt="" width={32} height={32}
            unoptimized draggable={false} className="block h-8 w-8 object-contain" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={target.folderName}>{target.folderName}</span>
        <span className="flex max-w-[55%] items-center gap-1.5 text-right text-xs leading-4 text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400" aria-live="polite">
          {loaded ? <>
            <StatusIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="max-sm:sr-only">{t("access.status")} </span>
              <span className={isProtected ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400"}>{currentStatus}</span>
            </span>
          </> : tx(loading ? "正在读取保护状态" : "状态读取失败")}
        </span>
      </div>

      {loading ? <div className="h-60" /> : loaded ? (
        <form id={id + "-form"} className="mt-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={busy} className="min-w-0 divide-y divide-slate-100 dark:divide-gray-800">
            <div className="grid min-w-0 grid-cols-1 gap-4 pb-4 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <div className={`${ACCESS_LABEL_CLASS} mb-2`}>{t("access.mode")}</div>
                <AnnouncementSelect<FolderAccessMode> label={t("access.mode")} value={policy.mode}
                  className="max-[360px]:gap-1 max-[360px]:px-2 max-[360px]:text-xs"
                  leadingIcon={<ModeIcon className="h-4 w-4" />}
                  options={modeOptions}
                  onChange={changeMode} disabled={busy || !open} />
              </div>
              {usesMembers && (
                <>
                  <div className="min-w-0">
                    <div className={`${ACCESS_LABEL_CLASS} mb-2`}>{t("access.scope")}</div>
                    <AnnouncementSelect<FolderGrantScope> label={t("access.scope")} value={grantScope}
                      leadingIcon={<ScopeIcon className="h-4 w-4" />}
                      options={scopes.filter(value => value !== "combined" || hasLegacyCombination)
                        .map(value => ({ value, label: scopeLabel(value) }))}
                      onChange={value => { setGrantScope(value); setError(""); }} disabled={busy || !open} />
                  </div>
                  {grantScope !== "users" && (
                    <div className="min-w-0">
                      <div className={`${ACCESS_LABEL_CLASS} mb-2`}>{tx("允许访问的角色")}</div>
                      <AnnouncementSelect<FolderAccessRole> multiple label={tx("允许访问的角色")}
                        leadingIcon={<ContactRound className="h-4 w-4" />}
                        value={policy.allowedRoles} summary={roleSummary}
                        options={roles.map(value => ({ value, label: roleLabel(value) }))}
                        onToggle={toggleRole} disabled={busy || !open} />
                    </div>
                  )}
                  {grantScope !== "roles" && (
                    <div role="group" aria-labelledby={id + "-members"} className={grantScope === "combined" ? "min-w-0 sm:col-span-2" : "min-w-0"}>
                      <div id={id + "-members"} className={`${ACCESS_LABEL_CLASS} mb-2`}>{tx("允许访问的成员")}</div>
                      <FolderMemberPicker members={members} selectedIds={policy.allowedUserIds} reservedIds={reservedIds}
                        excludedIds={policy.deniedUserIds} currentUserId={currentUserId} disabled={busy || !open} onToggle={toggleUser} />
                    </div>
                  )}
                </>
              )}
            </div>

            {needsPassword && (
              <div className={usesMembers ? "py-4" : "pt-4"}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <label htmlFor={id + "-password"} className={`${ACCESS_LABEL_CLASS} flex items-center gap-2.5`}>
                    <LockKeyhole aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
                    {t("access.accessPassword")}
                  </label>
                  <span id={id + "-hint"} className="text-xs leading-5 text-slate-500 dark:text-slate-400">{passwordHint}</span>
                </div>
                <div className="relative mt-2.5">
                  <input id={id + "-password"} aria-describedby={id + "-hint"} type={showPassword ? "text" : "password"}
                    autoComplete="new-password" maxLength={128} value={password}
                    onChange={event => { setPassword(event.target.value); setError(""); }}
                    placeholder={existing?.passwordEnabled ? t("access.passwordKeep") : tx("请设置访问密码")}
                    className={`${ACCESS_INPUT_CLASS} pl-3 pr-11`} />
                  <button type="button" aria-label={t(showPassword ? "access.hidePassword" : "access.showPassword")}
                    aria-pressed={showPassword} aria-controls={id + "-password"} onClick={() => setShowPassword(prev => !prev)}
                    className={`${ACCESS_ICON_BUTTON_CLASS} absolute right-1 top-1`}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {usesMembers && (
              <label className={`${ACCESS_LABEL_CLASS} flex cursor-pointer items-center justify-between gap-3 pt-4`}>
                <span className="flex min-h-6 items-center gap-2.5">
                  <EyeOff aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
                  {tx("对无权成员隐藏文件夹")}
                </span>
                <AccessToggle title={tx("对无权成员隐藏文件夹")} checked={policy.hideUnauthorized}
                  onChange={hideUnauthorized => setPolicy(prev => ({ ...prev, hideUnauthorized }))} />
              </label>
            )}
          </fieldset>
          {error && <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300">{tx(error)}</div>}
        </form>
      ) : <div className="flex min-h-60 flex-col items-center justify-center gap-4">
        <div role="alert" className="text-sm text-red-600 dark:text-red-300">{tx(error)}</div>
        <button type="button" onClick={() => setReload(value => value + 1)} className={MODAL_CANCEL_BUTTON_CLASS}>{t("common.reload")}</button>
      </div>}
    </Modal>
  );
}
