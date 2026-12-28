"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import LoadingState from "@/components/LoadingState";
import VerificationCodeInput, { EMAIL_CODE_LENGTH, EMAIL_CODE_MAX_LENGTH } from "@/components/VerificationCodeInput";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "@/components/Modal";
import { useI18n, type AppLocale } from "@/components/I18nProvider";

type SubmitResult = { ok: boolean; message?: string };

type AuthDialogCopy = {
  iframeTitle: string;
  databaseLoading: string;
  forgotTitle: string;
  forgotDescription: string;
  cancel: string;
  verifyContinue: string;
  registeredEmail: string;
  verificationCode: string;
  sendCode: string;
  resetTitle: string;
  resetDescription: string;
  later: string;
  savePassword: string;
  newPassword: string;
  confirmPassword: string;
};

const AUTH_DIALOG_COPY: Record<AppLocale, AuthDialogCopy> = {
  "zh-CN": { iframeTitle: "QingDock 登录注册页面", databaseLoading: "正在请求数据库", forgotTitle: "找回密码", forgotDescription: "输入注册邮箱并验证邮箱验证码，验证后可设置新密码。", cancel: "取消", verifyContinue: "验证并继续", registeredEmail: "注册邮箱", verificationCode: "邮箱验证码", sendCode: "发送验证码", resetTitle: "设置新密码", resetDescription: "请设置新的登录密码，设置完成后使用新密码登录。", later: "稍后再说", savePassword: "保存新密码", newPassword: "新密码", confirmPassword: "确认新密码" },
  "zh-TW": { iframeTitle: "QingDock 登入註冊頁面", databaseLoading: "正在連線資料庫", forgotTitle: "找回密碼", forgotDescription: "輸入註冊郵件並驗證郵件驗證碼，完成後即可設定新密碼。", cancel: "取消", verifyContinue: "驗證並繼續", registeredEmail: "註冊郵件", verificationCode: "郵件驗證碼", sendCode: "傳送驗證碼", resetTitle: "設定新密碼", resetDescription: "請設定新的登入密碼，完成後使用新密碼登入。", later: "稍後再說", savePassword: "儲存新密碼", newPassword: "新密碼", confirmPassword: "確認新密碼" },
  en: { iframeTitle: "QingDock sign-in and registration", databaseLoading: "Connecting to the database", forgotTitle: "Reset password", forgotDescription: "Enter your registered email and verify the code before choosing a new password.", cancel: "Cancel", verifyContinue: "Verify and continue", registeredEmail: "Registered email", verificationCode: "Email verification code", sendCode: "Send code", resetTitle: "Set a new password", resetDescription: "Choose a new password, then use it the next time you sign in.", later: "Not now", savePassword: "Save new password", newPassword: "New password", confirmPassword: "Confirm new password" },
  ja: { iframeTitle: "QingDock ログイン・登録ページ", databaseLoading: "データベースに接続中", forgotTitle: "パスワードを再設定", forgotDescription: "登録メールアドレスと認証コードを確認してから、新しいパスワードを設定します。", cancel: "キャンセル", verifyContinue: "確認して続行", registeredEmail: "登録メールアドレス", verificationCode: "メール認証コード", sendCode: "コードを送信", resetTitle: "新しいパスワードを設定", resetDescription: "新しいログインパスワードを設定してください。", later: "後で", savePassword: "新しいパスワードを保存", newPassword: "新しいパスワード", confirmPassword: "新しいパスワードを確認" },
  de: { iframeTitle: "QingDock-Anmeldung und -Registrierung", databaseLoading: "Verbindung zur Datenbank", forgotTitle: "Passwort zurücksetzen", forgotDescription: "Geben Sie Ihre registrierte E-Mail-Adresse ein und bestätigen Sie den Code, bevor Sie ein neues Passwort festlegen.", cancel: "Abbrechen", verifyContinue: "Bestätigen und fortfahren", registeredEmail: "Registrierte E-Mail", verificationCode: "E-Mail-Bestätigungscode", sendCode: "Code senden", resetTitle: "Neues Passwort festlegen", resetDescription: "Legen Sie ein neues Passwort für die nächste Anmeldung fest.", later: "Später", savePassword: "Neues Passwort speichern", newPassword: "Neues Passwort", confirmPassword: "Neues Passwort bestätigen" },
  ru: { iframeTitle: "Вход и регистрация QingDock", databaseLoading: "Подключение к базе данных", forgotTitle: "Сбросить пароль", forgotDescription: "Введите зарегистрированный адрес, подтвердите код и задайте новый пароль.", cancel: "Отмена", verifyContinue: "Подтвердить и продолжить", registeredEmail: "Зарегистрированная эл. почта", verificationCode: "Код из письма", sendCode: "Отправить код", resetTitle: "Задать новый пароль", resetDescription: "Задайте новый пароль и используйте его при следующем входе.", later: "Не сейчас", savePassword: "Сохранить новый пароль", newPassword: "Новый пароль", confirmPassword: "Подтвердите новый пароль" },
};

type AuthLandingPageIframeProps = {
  loading: boolean;
  showLoadingOverlay?: boolean;
  loginNotice: string;
  registerNotice: string;
  registerCodeCooldown: number;
  forgotOpen: boolean;
  forgotEmail: string;
  forgotCode: string;
  forgotNotice: string;
  forgotCodeCooldown: number;
  resetPasswordOpen: boolean;
  resetPasswordValue: string;
  resetPasswordConfirmValue: string;
  setForgotOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setForgotEmail: React.Dispatch<React.SetStateAction<string>>;
  setForgotCode: React.Dispatch<React.SetStateAction<string>>;
  setResetPasswordOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setResetPasswordValue: React.Dispatch<React.SetStateAction<string>>;
  setResetPasswordConfirmValue: React.Dispatch<React.SetStateAction<string>>;
  onOpenForgot: (email: string) => void;
  submitLogin: (payload: { email: string; password: string; rememberMe: boolean }) => Promise<SubmitResult>;
  submitRegister: (payload: { email: string; password: string; code: string; agree: boolean }) => Promise<SubmitResult>;
  submitSendRegisterCode: (payload: { email: string; password: string; agree: boolean }) => Promise<SubmitResult>;
  submitSendRecoveryCode: (payload: { email: string }) => Promise<SubmitResult>;
  submitVerifyRecoveryCode: (payload: { email: string; code: string }) => Promise<SubmitResult>;
  submitResetPasswordFromRecovery: (payload: { password: string; confirm: string }) => Promise<SubmitResult>;
};

const setMessage = (element: HTMLElement | null, text: string) => {
  if (!element) return;
  element.textContent = text;
  element.hidden = !text;
};

const injectUiFontIntoIframe = (doc: Document) => {
  if (doc.getElementById("r2-ui-fonts")) return;

  const useAppleSystemFont = document.documentElement.classList.contains("r2-apple-font");

  const fontFaces = Array.from(document.styleSheets).flatMap((sheet) => {
    try {
      return Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .filter((rule) => rule.startsWith("@font-face") && rule.includes("MiSans"));
    } catch {
      return [];
    }
  });

  if (!useAppleSystemFont && !fontFaces.length) return;
  const style = doc.createElement("style");
  style.id = "r2-ui-fonts";
  const fontStack = useAppleSystemFont
    ? '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    : "MiSans, ui-sans-serif, system-ui, sans-serif";
  style.textContent = `${useAppleSystemFont ? "" : `${fontFaces.join("\n")}\n`}html, body, button, input, select, textarea { font-family: ${fontStack}; }`;
  doc.head.append(style);
};

export default function AuthLandingPageIframe({
  loading,
  showLoadingOverlay = true,
  loginNotice,
  registerNotice,
  registerCodeCooldown,
  forgotOpen,
  forgotEmail,
  forgotCode,
  forgotNotice,
  forgotCodeCooldown,
  resetPasswordOpen,
  resetPasswordValue,
  resetPasswordConfirmValue,
  setForgotOpen,
  setForgotEmail,
  setForgotCode,
  setResetPasswordOpen,
  setResetPasswordValue,
  setResetPasswordConfirmValue,
  onOpenForgot,
  submitLogin,
  submitRegister,
  submitSendRegisterCode,
  submitSendRecoveryCode,
  submitVerifyRecoveryCode,
  submitResetPasswordFromRecovery,
}: AuthLandingPageIframeProps) {
  const { locale } = useI18n();
  const copy = AUTH_DIALOG_COPY[locale];
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const bridgeCleanupRef = useRef<(() => void) | null>(null);

  const iframeSrc = useMemo(() => "/landing-page/index.html?v=20261228-otp8-radius", []);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let cancelled = false;

    const attachBridge = () => {
      if (cancelled) return;
      const doc = iframe.contentDocument;
      if (!doc) {
        window.setTimeout(attachBridge, 50);
        return;
      }
      injectUiFontIntoIframe(doc);

      const loginForm = doc.querySelector<HTMLFormElement>("#loginForm");
      const registerForm = doc.querySelector<HTMLFormElement>("#registerForm");
      const loginMessage = doc.querySelector<HTMLElement>("#loginMessage");
      const registerMessage = doc.querySelector<HTMLElement>("#registerMessage");
      const sendCodeButton = doc.querySelector<HTMLButtonElement>("#sendCode");
      const forgotLink = doc.querySelector<HTMLAnchorElement>(".form-row .text-link");
      const loginSubmitButton = doc.querySelector<HTMLButtonElement>("#loginForm .primary-button");
      const registerSubmitButton = doc.querySelector<HTMLButtonElement>("#registerForm .primary-button");
      const iframeI18n = (iframe.contentWindow as (Window & { QingDockLandingI18n?: { t: (key: string, values?: Record<string, string | number>) => string } }) | null)?.QingDockLandingI18n;
      const iframeT = (key: string, values?: Record<string, string | number>) => iframeI18n?.t(key, values) ?? key;

      if (!loginForm || !registerForm || !loginMessage || !registerMessage || !sendCodeButton || !forgotLink || !loginSubmitButton || !registerSubmitButton) {
        window.setTimeout(attachBridge, 50);
        return;
      }

      const syncText = () => {
        setMessage(loginMessage, loginNotice);
        setMessage(registerMessage, registerNotice);
        sendCodeButton.disabled = loading || registerCodeCooldown > 0;
        sendCodeButton.textContent = registerCodeCooldown > 0 ? iframeT("resendIn", { seconds: registerCodeCooldown }) : iframeT("sendCode");
        loginSubmitButton.disabled = loading;
        registerSubmitButton.disabled = loading;
      };

      const stop = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
        (event as Event & { stopImmediatePropagation?: () => void }).stopImmediatePropagation?.();
      };

      const onLoginSubmit = async (event: Event) => {
        stop(event);
        const email = doc.querySelector<HTMLInputElement>('input[name="loginEmail"]')?.value.trim() ?? "";
        const password = doc.querySelector<HTMLInputElement>('input[name="loginPassword"]')?.value.trim() ?? "";
        const rememberMe = doc.querySelector<HTMLInputElement>('input[name="remember"]')?.checked ?? false;
        if (!email || !password) {
          setMessage(loginMessage, iframeT("emailPasswordRequired"));
          return;
        }
        const result = await submitLogin({ email, password, rememberMe });
        setMessage(loginMessage, result.ok ? "" : result.message ?? iframeT("loginFailed"));
      };

      const onRegisterSubmit = async (event: Event) => {
        stop(event);
        const email = doc.querySelector<HTMLInputElement>('input[name="registerEmail"]')?.value.trim() ?? "";
        const password = doc.querySelector<HTMLInputElement>('input[name="registerPassword"]')?.value.trim() ?? "";
        const code = doc.querySelector<HTMLInputElement>('input[name="emailCode"]')?.value.trim() ?? "";
        const agree = doc.querySelector<HTMLInputElement>('#agreementCheckbox')?.checked ?? false;
        const result = await submitRegister({ email, password, code, agree });
        setMessage(registerMessage, result.ok ? "" : result.message ?? iframeT("registerFailed"));
      };

      const onSendRegisterCode = async (event: Event) => {
        stop(event);
        const email = doc.querySelector<HTMLInputElement>('input[name="registerEmail"]')?.value.trim() ?? "";
        const password = doc.querySelector<HTMLInputElement>('input[name="registerPassword"]')?.value.trim() ?? "";
        const agree = doc.querySelector<HTMLInputElement>('#agreementCheckbox')?.checked ?? false;
        const result = await submitSendRegisterCode({ email, password, agree });
        setMessage(registerMessage, result.ok ? iframeT("codeSent") : result.message ?? iframeT("sendCodeFailed"));
        syncText();
      };

      const onForgotLinkClick = (event: Event) => {
        stop(event);
        const email = doc.querySelector<HTMLInputElement>('input[name="loginEmail"]')?.value.trim() ?? "";
        onOpenForgot(email);
      };

      loginForm.addEventListener("submit", onLoginSubmit, true);
      registerForm.addEventListener("submit", onRegisterSubmit, true);
      loginSubmitButton.addEventListener("click", onLoginSubmit, true);
      registerSubmitButton.addEventListener("click", onRegisterSubmit, true);
      sendCodeButton.addEventListener("click", onSendRegisterCode, true);
      forgotLink.addEventListener("click", onForgotLinkClick, true);

      bridgeCleanupRef.current?.();
      bridgeCleanupRef.current = () => {
        loginForm.removeEventListener("submit", onLoginSubmit, true);
        registerForm.removeEventListener("submit", onRegisterSubmit, true);
        loginSubmitButton.removeEventListener("click", onLoginSubmit, true);
        registerSubmitButton.removeEventListener("click", onRegisterSubmit, true);
        sendCodeButton.removeEventListener("click", onSendRegisterCode, true);
        forgotLink.removeEventListener("click", onForgotLinkClick, true);
      };

      syncText();
    };

    attachBridge();

    return () => {
      cancelled = true;
      bridgeCleanupRef.current?.();
      bridgeCleanupRef.current = null;
    };
  }, [iframeLoaded, loading, loginNotice, registerNotice, registerCodeCooldown, submitLogin, submitRegister, submitSendRegisterCode, submitSendRecoveryCode, onOpenForgot, locale]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !iframeLoaded) return;
    const doc = iframe.contentDocument;
    if (!doc) return;
    const loginMessage = doc.querySelector<HTMLElement>("#loginMessage");
    const registerMessage = doc.querySelector<HTMLElement>("#registerMessage");
    setMessage(loginMessage, loginNotice);
    setMessage(registerMessage, registerNotice);
  }, [iframeLoaded, loginNotice, registerNotice]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !iframeLoaded) return;
    const doc = iframe.contentDocument;
    if (!doc) return;
    const sendCodeButton = doc.querySelector<HTMLButtonElement>("#sendCode");
    if (!sendCodeButton) return;
    sendCodeButton.disabled = loading || registerCodeCooldown > 0;
    const iframeI18n = (iframe.contentWindow as (Window & { QingDockLandingI18n?: { t: (key: string, values?: Record<string, string | number>) => string } }) | null)?.QingDockLandingI18n;
    sendCodeButton.textContent = registerCodeCooldown > 0 ? iframeI18n?.t("resendIn", { seconds: registerCodeCooldown }) ?? `${registerCodeCooldown}s` : iframeI18n?.t("sendCode") ?? copy.sendCode;
  }, [iframeLoaded, loading, registerCodeCooldown, copy.sendCode, locale]);

  return (
    <>
      <iframe
        ref={iframeRef}
        src={iframeSrc}
        title={copy.iframeTitle}
        inert={loading}
        className="block h-dvh w-full border-0"
        onLoad={() => setIframeLoaded(true)}
        allow="clipboard-read; clipboard-write"
      />

      {loading && showLoadingOverlay ? (
        <LoadingState
          label={copy.databaseLoading}
          className="fixed inset-0 z-40 bg-white/90 dark:bg-slate-950/90"
        />
      ) : null}

      <Modal
        open={forgotOpen}
        title={copy.forgotTitle}
        description={copy.forgotDescription}
        onClose={() => setForgotOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setForgotOpen(false)}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              {copy.cancel}
            </button>
            <button
              onClick={() => {
                void submitVerifyRecoveryCode({ email: forgotEmail.trim(), code: forgotCode.trim() });
              }}
              disabled={loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copy.verifyContinue}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">{copy.registeredEmail}</label>
            <input
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
            />
          </div>
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="iframe-recovery-code" className="text-sm font-medium text-gray-700 dark:text-gray-200">{copy.verificationCode}</label>
              <button
                type="button"
                onClick={() => { void submitSendRecoveryCode({ email: forgotEmail.trim() }); }}
                disabled={loading || forgotCodeCooldown > 0}
                className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950"
              >
                {forgotCodeCooldown > 0 ? `${forgotCodeCooldown}s` : copy.sendCode}
              </button>
            </div>
            <VerificationCodeInput id="iframe-recovery-code" value={forgotCode} onChange={setForgotCode} className="r2-code-input-spread [&_.r2-code-slot]:rounded-xl!" length={EMAIL_CODE_LENGTH} maxLength={EMAIL_CODE_MAX_LENGTH} disabled={loading} />
          </div>
          {forgotNotice ? <div className="text-sm text-red-600 dark:text-red-300">{forgotNotice}</div> : null}
        </div>
      </Modal>

      <Modal
        open={resetPasswordOpen}
        title={copy.resetTitle}
        description={copy.resetDescription}
        onClose={() => setResetPasswordOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setResetPasswordOpen(false)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {copy.later}
            </button>
            <button
              onClick={() => {
                void submitResetPasswordFromRecovery({ password: resetPasswordValue.trim(), confirm: resetPasswordConfirmValue.trim() });
              }}
              disabled={loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copy.savePassword}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">{copy.newPassword}</label>
            <input
              type="password"
              value={resetPasswordValue}
              onChange={(e) => setResetPasswordValue(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">{copy.confirmPassword}</label>
            <input
              type="password"
              value={resetPasswordConfirmValue}
              onChange={(e) => setResetPasswordConfirmValue(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
            />
          </div>
        </div>
      </Modal>
    </>
  );
}
