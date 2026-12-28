const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { NextRequest } = require("next/server");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, "..", relative);
  const mod = new Module(filename, module);
  mod.filename = filename; mod.paths = module.paths;
  mod.require = name => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
  return mod.exports;
}
const user = "11111111-1111-4111-8111-111111111111";
const current = "22222222-2222-4222-8222-222222222222";
const target = "33333333-3333-4333-8333-333333333333";
function fixture() {
  const calls = [];
  const route = load("lib/api-routes/account-security/route.ts", {
    "@/lib/access-control": {
      getAppAccessContextFromRequest: async () => ({ user: { id: user, email: "test@example.com" }, token: "server-token" }),
      requirePermission: (_ctx, permission) => assert.equal(permission, "account.self.manage"),
    },
    "@/lib/supabase": {
      readSessionClaims: () => ({ sessionId: current }),
      supabaseAdminRestFetch: async (name, options) => {
        calls.push({ name, options });
        if (name === "rpc/app_list_login_devices") return Response.json([{ id: target }, { id: current }]);
        if (name === "rpc/app_revoke_login_devices") return Response.json(1);
        throw new Error(name);
      },
    },
  });
  const req = (method, body) => new NextRequest("https://example.com/api/account/security", { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return { route, calls, req };
}

test("login devices require only the device RPC and identify the real session", async () => {
  const { route, req, calls } = fixture();
  const res = await route.GET(req("GET"));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { devices: [{ id: target, current: false }, { id: current, current: true }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.body.p_user, user);
  assert.equal(route.PATCH, undefined);
});

const verificationHelpers = require("../public/assets/verification-code.mjs");
function loadVerificationCodeInput() {
  return load("components/VerificationCodeInput.tsx", {
    "@/public/assets/verification-code.mjs": verificationHelpers,
  });
}

function loadSecurityPanel() {
  return load("components/AccountSecurityPanel.tsx", {
    "@/lib/account-mfa": {},
    "./I18nProvider": { useI18n: () => ({ tx: (text, params) => params ? text.replace("{count}", params.count) : text, locale: "zh-CN", timeZone: "Asia/Shanghai" }) },
    "./LoadingState": { default: () => null },
    "@/lib/loading-test": { useLoadingTestMode: () => "off" },
    "./ActionButtonContent": load("components/ActionButtonContent.tsx", { "./loading-ui/FadeArc": { default: () => null }, "./ActionButtonContent.module.css": { default: { root: "action-button-content", busy: "action-button-busy" } } }),
    "./InlineErrorNotice": load("components/InlineErrorNotice.tsx", { "./I18nProvider": { useI18n: () => ({ t: key => key }) } }),
    "./MicrosoftAuthenticatorIcon": load("components/MicrosoftAuthenticatorIcon.tsx"),
    "./VerificationCodeInput": loadVerificationCodeInput(),
    "./loading-ui/FadeArc": { default: () => null },
    "./Modal": { default: ({ open, children, footer, title, zIndex }) => open ? React.createElement("div", { role: "dialog", "data-z-index": zIndex }, title, children, footer) : null, ACCOUNT_CENTER_CANCEL_BUTTON_CLASS: "r2-account-action rounded-lg" },
  });
}

test("account security overview uses rounded, aligned rows and isolates account deletion", () => {
  const panel = loadSecurityPanel().default;
  const markup = renderToStaticMarkup(React.createElement(panel, {
    accessToken: "mock", request: async () => Response.json({ devices: [] }),
    canManage: true, canDelete: true, onSession() {}, onPassword() {}, onDelete() {},
  }));
  const rows = [...markup.matchAll(/<button[^>]*data-security-setting=""[^>]*>(.*?)<\/button>/gs)];
  assert.equal(rows.length, 4);
  for (const [index, label] of ["登录设备管理", "双重身份验证 (2FA)", "修改密码", "注销账号"].entries()) {
    assert.ok(rows[index][0].includes(label));
    assert.match(rows[index][0], /grid-cols-\[36px_minmax\(0,1fr\)_auto_14px\]/);
    assert.match(rows[index][0], /min-h-\[68px\]/);
    assert.match(rows[index][0], /rounded-xl px-2.5/);
    assert.match(rows[index][0], /size-9 shrink-0 items-center justify-center rounded-lg/);
    assert.match(rows[index][0], /lucide-chevron-right/);
  }
  assert.match(markup, /<button[^>]*class="r2-account-action inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-\[13px\] font-medium text-blue-600[^"]*"[^>]*>刷新<\/button>/);
  assert.ok(!markup.includes("账号安全邮件通知"));
  assert.match(rows[3][0], /bg-red-50/);
  assert.match(markup, /data-security-danger-group="" class="mt-5 border-t[^"]*pt-3/);
  assert.match(markup, /class="-mx-2.5 space-y-1" data-security-settings-group/);
  assert.ok(markup.indexOf('data-security-danger-group') > markup.indexOf("修改密码"));
});

test("MFA login uses the local official Microsoft Authenticator icon and account-specific copy", () => {
  const icon = load("components/MicrosoftAuthenticatorIcon.tsx");
  const dialog = load("components/MfaLoginDialog.tsx", {
    "./I18nProvider": { useI18n: () => ({ tx: (text, params) => params ? text.replace("{count}", params.count) : text }) },
    "./InlineErrorNotice": load("components/InlineErrorNotice.tsx", { "./I18nProvider": { useI18n: () => ({ t: key => key }) } }),
    "./MicrosoftAuthenticatorIcon": icon,
    "./VerificationCodeInput": loadVerificationCodeInput(),
    "./ActionButtonContent": load("components/ActionButtonContent.tsx", { "./loading-ui/FadeArc": { default: () => React.createElement("svg", { "data-spinner": "" }) }, "./ActionButtonContent.module.css": { default: { root: "action-button-content", busy: "action-button-busy" } } }),
    "./Modal": { default: ({ children, footer, title, busyPresentation }) => React.createElement("div", { role: "dialog", "data-busy-presentation": busyPresentation }, title, children, footer), MODAL_CANCEL_BUTTON_CLASS: "rounded-lg" },
  }).default;
  const factor = { id: target, factor_type: "totp", status: "verified" };
  const render = (factors = [factor], error = "", busy = false) => renderToStaticMarkup(React.createElement(dialog, {
    email: "test@example.com", factors, error, busy, onCancel() {}, onVerify() {},
  }));
  const markup = render();
  assert.match(markup, /双重身份验证 \(2FA\)/);
  assert.match(markup, /src="\/assets\/microsoft-authenticator.png"/);
  assert.match(markup, /Microsoft Authenticator<\/h3>/);
  assert.match(markup, /test@example.com/);
  assert.match(markup, /此账号已启用双重身份验证 \(2FA\)。请打开 Microsoft Authenticator/);
  assert.doesNotMatch(markup, /其他身份验证器|<select/);
  assert.match(markup, /<input[^>]*autocomplete="one-time-code"/i);
  assert.equal((markup.match(/class="r2-code-slot"/g) || []).length, 6);
  const formId = markup.match(/<form id="([^"]+)"/)?.[1];
  assert.ok(formId);
  assert.ok(markup.includes(`type="submit" form="${formId}" disabled=""`));
  assert.match(markup, /data-busy-presentation="inline"/);
  const verifying = render([factor], "", true);
  assert.match(verifying, /type="submit"[^>]*disabled=""[^>]*aria-busy="true"[^>]*>[\s\S]*?data-spinner=""[\s\S]*?正在验证<\/span>/);
  assert.match(verifying, /<input[^>]*disabled=""/);
  assert.match(verifying, /role="status" aria-live="polite">正在验证/);
  assert.match(render([factor], "验证码无效"), /role="alert"[^>]*><span[^>]*>验证码无效/);
  assert.match(render([factor, { ...factor, id: current }]), /选择已绑定的验证项.*验证项 1.*验证项 2/s);
  const asset = fs.readFileSync(path.resolve(__dirname, "../public/assets/microsoft-authenticator.png"));
  assert.equal(asset.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.match(fs.readFileSync(path.resolve(__dirname, "../components/AccountSecurityPanel.tsx"), "utf8"), /<MicrosoftAuthenticatorIcon className="size-11" \/>/);
});

test("inline modal busy mode keeps controls locked without rendering a busy card", () => {
  const modal = load("components/Modal.tsx", {
    "@/components/LoadingState": { default: () => null },
    "@/components/loading-ui/DashRing": { default: () => null },
    "@/lib/loading-test": { useLoadingTestMode: () => null },
    "./I18nProvider": { useI18n: () => ({ t: key => key }) },
    "react": { ...React, default: React },
  }).default;
  const render = busyPresentation => renderToStaticMarkup(React.createElement(modal, {
    open: true, title: "双重身份验证", busy: true, busyPresentation, showHeaderClose: true, onClose() {},
  }, React.createElement("input", { value: "123456", readOnly: true })));
  const inline = render("inline");
  assert.match(inline, /aria-busy="true"[^>]*inert=""/);
  assert.match(inline, /aria-label="common.close" disabled=""/);
  assert.doesNotMatch(inline, /r2-modal-busy-card-enter|r2-modal-busy-enter/);
  assert.doesNotMatch(render(undefined), /r2-modal-busy-card-enter|backdrop-blur/);
  assert.match(inline, /role="status" aria-live="polite">正在处理中…/);
  const page = fs.readFileSync(path.resolve(__dirname, "../app/page.tsx"), "utf8");
  const iframe = fs.readFileSync(path.resolve(__dirname, "../components/AuthLandingPageIframe.tsx"), "utf8");
  assert.match(page, /showLoadingOverlay=\{!pendingMfaLogin && !pendingMfaRecovery\}/);
  assert.match(iframe, /loading && showLoadingOverlay/);
});

test("device management keeps controls outside the scrollable list, with a separate confirmation dialog", () => {
  const { LoginDevicesPanel } = loadSecurityPanel();
  const device = { id: target, user_agent: "Windows Chrome", ip: "192.0.2.1/32", created_at: "2026-12-27T14:39:00Z", last_active_at: "2026-12-27T15:39:00Z", current: false };
  const active = { ...device, id: current, user_agent: "iPhone Safari", ip: "2001:db8::1/128", current: true };
  const render = (confirm, devices = [device, active], error = "") => renderToStaticMarkup(React.createElement(LoginDevicesPanel, {
    devices, busy: false, loading: false, confirm, error, notice: "",
    onBack() {}, onRefresh() {}, onConfirm() {}, onCancel() {}, onRevoke() {},
  }));
  const markup = render(null);
  assert.match(markup, /r2-security-view-forward/);
  assert.match(markup, /data-security-device-list="" class="[^"]*flex-1 overflow-y-auto/);
  assert.doesNotMatch(markup, /data-security-device-footer|台其他设备/);
  const header = markup.slice(markup.indexOf("<header"), markup.indexOf("</header>"));
  assert.match(header, /同一设备上的不同浏览器可能分别显示。<\/p><button[^>]*data-security-device-bulk-action=""[^>]*class="[^"]*ml-auto[^"]*text-blue-600[^"]*"[^>]*>退出所有其他设备<\/button>/);
  assert.ok(markup.indexOf("当前设备") < markup.indexOf("Windows · Chrome"));
  assert.match(markup, /IP: <span[^>]*>2001:db8::1<\/span><\/p><\/div><span class="[^"]*self-center[^"]*text-blue-700[^"]*">当前设备<\/span>/);
  assert.ok(markup.indexOf("退出所有其他设备") < markup.indexOf("data-security-device-list"));
  assert.equal((markup.match(/>退出设备<\/button>/g) || []).length, 1);
  assert.doesNotMatch(markup, /\/(?:32|128)</);
  assert.doesNotMatch(markup, /role="dialog"/);
  assert.doesNotMatch(render(null, [active]), /data-security-device-bulk-action|退出所有其他设备/);
  const single = render(device, [active, device], "操作失败");
  assert.match(single, /role="dialog" data-z-index="350"/);
  assert.match(single.slice(single.indexOf('role="dialog"')), /退出此设备？.*Windows · Chrome.*操作失败.*确认退出/s);
  assert.equal((single.match(/操作失败/g) || []).length, 1);
  const all = render("all");
  assert.match(all.slice(all.indexOf('role="dialog"')), /退出所有其他设备？.*1 台其他设备.*当前设备不受影响/s);
});

test("verification fields render centered numeric cells and keep native one-time-code input", () => {
  const Input = loadVerificationCodeInput().default;
  const render = (value, maxLength = 6) => renderToStaticMarkup(React.createElement(Input, { id: "code", value, maxLength, onChange() {} }));
  const markup = render("012345");
  const emailMarkup = renderToStaticMarkup(React.createElement(Input, { id: "email-code", value: "", length: verificationHelpers.EMAIL_CODE_LENGTH, maxLength: verificationHelpers.EMAIL_CODE_MAX_LENGTH, onChange() {} }));
  assert.equal((emailMarkup.match(/class="r2-code-slot"/g) || []).length, 8);
  assert.match(emailMarkup, /maxLength="8"/);

  assert.equal((markup.match(/class="r2-code-slot"/g) || []).length, 6);
  for (const digit of "012345") assert.match(markup, new RegExp(`class="r2-code-slot"[^>]*>${digit}<\/span>`));
  assert.match(markup, /<input[^>]*inputMode="numeric"[^>]*autoComplete="one-time-code"/i);
  assert.match(markup, /value="012345"/);
  assert.equal((render("12345678", 10).match(/class="r2-code-slot"/g) || []).length, 8);
  assert.equal((render("", 10).match(/class="r2-code-slot"/g) || []).length, 6);
  const css = fs.readFileSync(path.resolve(__dirname, "../public/assets/verification-code.css"), "utf8");
  assert.match(css, /margin-inline: auto/);
  assert.match(css, /\.r2-code-slot[\s\S]*?border-radius: 9px/);
  const html = fs.readFileSync(path.resolve(__dirname, "../public/landing-page/index.html"), "utf8");
  assert.equal((html.match(/class="r2-code-slot"/g) || []).length, 8);
  assert.match(html, /name="emailCode" inputmode="numeric" autocomplete="one-time-code"/);
  assert.match(html, /verification-code\.js/);
});

test("verification input preserves leading zeroes, accepts paste, and allows selecting any filled digit", () => {
  const { normalizeVerificationCode, pasteVerificationCode, verificationSlotSelection, verificationSlotAt, EMAIL_CODE_MAX_LENGTH } = verificationHelpers;
  assert.equal(normalizeVerificationCode("０1－２ 3 4 5", 6), "012345");
  assert.equal(normalizeVerificationCode("0123456789", 6), "012345");
  assert.equal(EMAIL_CODE_MAX_LENGTH, 8);
  assert.deepEqual(pasteVerificationCode("123", "０１２ ３４５", 1, 2, 6, 6), { value: "012345", cursor: 6 });
  assert.deepEqual(pasteVerificationCode("12", "345", 2, 2, 6, 6), { value: "12345", cursor: 5 });
  assert.deepEqual(pasteVerificationCode("12", "1234 5678", 2, 2, 6, 10), { value: "12345678", cursor: 8 });
  assert.deepEqual(verificationSlotSelection(2, 6), { start: 2, end: 3 });
  assert.deepEqual(verificationSlotSelection(5, 2), { start: 2, end: 2 });
  assert.equal(verificationSlotAt([0, 50, 100].map(left => ({ getBoundingClientRect: () => ({ left, width: 48 }) })), 78), 1);
});

test("security navigation animates both directions and list icons use optical heading alignment", () => {
  const security = fs.readFileSync(path.resolve(__dirname, "../components/AccountSecurityPanel.tsx"), "utf8");
  const storage = fs.readFileSync(path.resolve(__dirname, "../components/StorageSettingsPanel.tsx"), "utf8");
  const css = fs.readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
  assert.match(security, /setHasReturned\(true\); setView\("overview"\)/);
  assert.match(security, /key=\{view\}[^>]*r2-security-view-forward[^>]*r2-security-view-back/);
  assert.match(storage, /className="-mx-1 pb-3 sm:-mx-2"/);
  assert.match(css, /r2-security-view-forward 180ms/);
  assert.match(css, /r2-security-view-back 180ms/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*\.r2-security-view-forward, \.r2-security-view-back \{ animation: none; \}/);
  // The cancel and primary actions use the same text size and height.
  assert.match(security, /const button = "[^"]*min-h-10[^"]*text-sm font-medium/);
  assert.match(security, /const primary = "[^"]*min-h-10[^"]*text-sm font-medium/);
});

test("revoke excludes the current session and binds identity on the server", async () => {
  const { route, req, calls } = fixture();
  assert.equal((await route.DELETE(req("DELETE", { deviceId: current }))).status, 400);
  assert.equal((await route.DELETE(req("DELETE", { allOthers: true, deviceId: target }))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await route.DELETE(req("DELETE", { deviceId: target, userId: target }))).status, 200);
  assert.deepEqual(calls[0].options.body, { p_user: user, p_current: current, p_target: target });
  assert.equal((await route.DELETE(req("DELETE", { allOthers: true }))).status, 200);
  assert.deepEqual(calls[1].options.body, { p_user: user, p_current: current, p_target: null });
});

test("TOTP only verifies after explicit valid-length input, with Supabase native challenge then verify", async () => {
  const module = load("lib/account-mfa.ts");
  const original = global.fetch;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const calls = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.com";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock";
  global.fetch = async (url, options) => { calls.push({ url, options }); return Response.json(url.endsWith("/challenge") ? { id: "challenge-id" } : { access_token: "new-access", refresh_token: "new-refresh" }); };
  try {
    await assert.rejects(() => module.verifyTotp("access", target, "12345"));
    assert.equal(calls.length, 0);
    assert.deepEqual(await module.verifyTotp("access", target, "123456"), { access_token: "new-access", refresh_token: "new-refresh" });
    assert.match(calls[0].url, /\/challenge$/);
    assert.match(calls[1].url, /\/verify$/);
    assert.deepEqual(JSON.parse(calls[1].options.body), { challenge_id: "challenge-id", code: "123456" });
  } finally {
    global.fetch = original;
    if (url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    if (key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = key;
  }
});

test("MFA errors use safe translatable messages for codes and legacy responses", async () => {
  const { getMfaErrorMessage, MFA_ERROR_MESSAGES, enrollTotp } = load("lib/account-mfa.ts");
  const translations = load("lib/workspace-interaction-i18n.ts").WORKSPACE_INTERACTION_TEXT;
  const notices = load("lib/workspace-notice-i18n.ts").WORKSPACE_NOTICE_TEXT;
  for (const [code, source] of Object.entries(MFA_ERROR_MESSAGES)) {
    assert.equal(getMfaErrorMessage({ error_code: code, msg: "raw server detail" }), source);
    for (const locale of ["en", "zh-TW", "ja", "de", "ru"]) assert.ok(translations[locale][source] || notices[locale][source], `${locale}: ${code}`);
  }
  assert.equal(getMfaErrorMessage({ msg: 'A factor with the friendly name "" for this user already exists' }), MFA_ERROR_MESSAGES.mfa_factor_name_conflict);
  assert.equal(getMfaErrorMessage({ message: "Invalid TOTP code entered" }), MFA_ERROR_MESSAGES.mfa_verification_failed);
  assert.equal(getMfaErrorMessage({ msg: "unrecognized internal detail" }, 429), MFA_ERROR_MESSAGES.over_request_rate_limit);
  assert.equal(getMfaErrorMessage(new TypeError("Failed to fetch")), "网络请求失败，请检查网络后重试。");
  assert.equal(getMfaErrorMessage({ msg: "unrecognized internal detail" }), "身份验证失败，请重试。");
  const original = global.fetch;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.com";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock";
  global.fetch = async () => Response.json({ error_code: "mfa_factor_name_conflict", msg: "raw server detail" }, { status: 422 });
  try { await assert.rejects(() => enrollTotp("access"), error => error.message === MFA_ERROR_MESSAGES.mfa_factor_name_conflict); }
  finally {
    global.fetch = original;
    if (url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    if (key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = key;
  }
});

test("inline error notices provide a non-submit dismiss action", () => {
  const Notice = load("components/InlineErrorNotice.tsx", { "./I18nProvider": { useI18n: () => ({ t: key => key === "common.close" ? "Close" : key }) } }).default;
  let dismissed = 0;
  const node = Notice({ message: "Verification failed", onClose: () => dismissed++ });
  const button = React.Children.toArray(node.props.children).find(child => child?.type === "button");
  assert.equal(button.props.type, "button");
  assert.equal(button.props["aria-label"], "Close");
  button.props.onClick();
  assert.equal(dismissed, 1);
});

test("SQL requires verified MFA only when present, and optional cleanup disables the retired email feature", () => {
  const sql = fs.readFileSync(path.resolve(__dirname, "../supabase/app_account_security.sql"), "utf8");
  assert.doesNotMatch(sql, /email_notifications|app_security_email_available/);
  const cleanup = fs.readFileSync(path.resolve(__dirname, "../supabase/remove_account_security_email.sql"), "utf8");
  assert.match(cleanup, /drop trigger if exists qingdock_security_new_session/);
  assert.match(cleanup, /set email_notifications = false/);
  assert.doesNotMatch(cleanup, /drop table|delete from auth\.sessions|drop function if exists public\.app_check_auth_session/i);
  assert.match(sql, /f\.status = 'verified'/);
  assert.match(sql, /then 'mfa_required'/);
  assert.match(sql, /s\.id <> p_current/);
  assert.match(sql, /as restrictive for all to authenticated/);
});

test("all account-center panels use the shared background-only hover system", () => {
  const files = ["AccountCenterDialog.tsx", "AccountSecurityPanel.tsx", "AccountMemberPanels.tsx", "AccountManagementPanels.tsx", "StorageSettingsPanel.tsx"];
  for (const file of files) {
    const content = fs.readFileSync(path.resolve(__dirname, "../components", file), "utf8");
    assert.match(content, /r2-account-action/, file);
    // Underlined permission tabs intentionally retain their original text-only hover.
    const ordinaryActions = file === "AccountMemberPanels.tsx" ? content.replace(/function PermissionTabs[\s\S]*?(?=function ClearHistory)/, "") : content;
    assert.doesNotMatch(ordinaryActions, /(?:group-)?hover:(?:text-|underline|bg-|border-)/, file);
    if (file === "AccountMemberPanels.tsx") {
      const tabs = content.match(/function PermissionTabs[\s\S]*?(?=function ClearHistory)/)?.[0];
      assert.ok(tabs);
      assert.match(tabs, /hover:text-slate-800/);
      assert.match(tabs, /border-b-2/);
      assert.doesNotMatch(tabs, /r2-account-action|hover:bg-|rounded-t-md/);
    }
  }
  const css = fs.readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
  const hover = css.match(/\.r2-account-action:not\(:disabled\):hover\s*\{([^}]+)\}/)?.[1];
  assert.ok(hover);
  assert.match(hover, /background-color: var\(--r2-account-hover-bg\)/);
  assert.doesNotMatch(hover, /(?:^|[;\n])\s*(?:color|border-color)\s*:/);
  assert.match(css, /:root\.dark \.r2-account-action/);
  assert.match(css, /r2-account-action-danger-solid/);
});
