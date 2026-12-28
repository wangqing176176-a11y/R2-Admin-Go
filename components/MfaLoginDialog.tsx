"use client";

import { useId, useState } from "react";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "./Modal";
import { useI18n } from "./I18nProvider";
import MicrosoftAuthenticatorIcon from "./MicrosoftAuthenticatorIcon";
import VerificationCodeInput from "./VerificationCodeInput";
import ActionButtonContent from "./ActionButtonContent";
import InlineErrorNotice from "./InlineErrorNotice";
import type { AuthFactor } from "@/lib/account-mfa";

export default function MfaLoginDialog({ email, factors, busy, error, onCancel, onVerify, onDismissError }: {
  email?: string; factors: AuthFactor[]; busy: boolean; error: string;
  onDismissError?: () => void;
  onCancel: () => void; onVerify: (factor: string, code: string) => void;
}) {
  const { tx } = useI18n();
  const formId = useId();
  const codeId = formId + "-code";
  const descriptionId = formId + "-description";
  const errorId = formId + "-error";
  const [code, setCode] = useState("");
  const [factor, setFactor] = useState(factors[0]?.id ?? "");
  const canVerify = !busy && Boolean(factor) && /^\d{6}$/.test(code);

  return (
    <Modal open title={tx("双重身份验证 (2FA)")} onClose={onCancel} busy={busy} busyPresentation="inline" showHeaderClose closeOnBackdropClick={false}
      panelClassName="max-w-[460px]!" contentClassName="px-5! py-4! sm:px-6!" zIndex={500}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className={MODAL_CANCEL_BUTTON_CLASS}>{tx("取消")}</button>
          <button type="submit" form={formId} disabled={!canVerify} aria-busy={busy}
            className={`inline-grid min-h-9 place-items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors ${busy ? "cursor-wait" : "enabled:hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"}`}>
            <ActionButtonContent busy={busy} label={tx("验证并继续")} busyLabel={tx("正在验证")} />
          </button>
          <span className="sr-only" role="status" aria-live="polite">{busy ? tx("正在验证") : ""}</span>
        </div>
      }>
      <form id={formId} className="space-y-3.5" onSubmit={e => { e.preventDefault(); if (canVerify) onVerify(factor, code); }}>
        <div className="flex items-center gap-3">
          <MicrosoftAuthenticatorIcon className="size-10" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold leading-5 text-slate-900 dark:text-slate-100">Microsoft Authenticator</h3>
            {email && <p className="mt-1 text-xs text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">{email}</p>}
          </div>
        </div>
        <p id={descriptionId} className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{tx("此账号已启用双重身份验证 (2FA)。请打开 Microsoft Authenticator，获取对应账号的动态验证码。")}</p>
        {factors.length > 1 && <div>
          <label htmlFor={formId + "-factor"} className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">{tx("选择已绑定的验证项")}</label>
          <select id={formId + "-factor"} disabled={busy} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-950" value={factor} onChange={e => { setFactor(e.target.value); setCode(""); }}>
            {factors.map((f, i) => <option key={f.id} value={f.id}>{f.friendly_name || tx("验证项 {count}", { count: i + 1 })}</option>)}
          </select>
        </div>}
        <div>
          <label htmlFor={codeId} className="mb-2 block text-sm font-medium text-slate-900 dark:text-slate-100">{tx("6 位动态验证码")}</label>
          <VerificationCodeInput autoFocus id={codeId} name="code" value={code} onChange={setCode} disabled={busy} className="r2-code-input-spread"
            invalid={Boolean(error)} describedBy={descriptionId + (error ? " " + errorId : "")} />
          {error && <InlineErrorNotice id={errorId} className="mt-2" message={tx(error)} onClose={onDismissError} />}
        </div>
      </form>
    </Modal>
  );
}
