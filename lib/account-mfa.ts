// Supabase Auth native TOTP endpoints. No authenticator secrets are persisted by QingDock.
export type AuthFactor = { id: string; factor_type: string; status: string; friendly_name?: string; created_at?: string };
export type TotpEnrollment = { id: string; totp: { qr_code: string; secret: string; uri: string } };
export type MfaSession = { access_token: string; refresh_token: string; user?: { id: string; email?: string } };

// Stable source messages are translated by the UI; never display Auth's raw payload.
export const MFA_ERROR_MESSAGES: Record<string, string> = {
  mfa_factor_name_conflict: "已存在同名身份验证器，请使用已绑定的验证器。",
  mfa_verified_factor_exists: "该账号已绑定身份验证器，请勿重复添加。",
  too_many_enrolled_mfa_factors: "已达到身份验证器数量上限，请移除不再使用的验证器后重试。",
  mfa_factor_not_found: "未找到该身份验证器，请刷新后重试。",
  mfa_ip_address_mismatch: "网络环境已发生变化，请重新开始身份验证。",
  mfa_challenge_expired: "本次验证已过期，请重新输入当前动态验证码。",
  mfa_verification_failed: "动态验证码不正确，请输入验证器当前显示的验证码。",
  mfa_verification_rejected: "身份验证未通过，请重新输入当前动态验证码。",
  mfa_totp_enroll_not_enabled: "暂时无法添加身份验证器，请联系管理员。",
  mfa_totp_verify_not_enabled: "双重身份验证服务暂不可用，请稍后重试或联系管理员。",
  insufficient_aal: "请完成双重身份验证后继续。",
  session_expired: "登录状态已失效，请重新登录。",
  session_not_found: "登录状态已失效，请重新登录。",
  bad_jwt: "登录状态已失效，请重新登录。",
  user_not_found: "登录状态已失效，请重新登录。",
  over_request_rate_limit: "验证请求过于频繁，请稍后重试。",
};

export function getMfaErrorMessage(error: unknown, status?: number): string {
  const record = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const code = String(record.error_code ?? record.code ?? record.error ?? "");
  if (Object.hasOwn(MFA_ERROR_MESSAGES, code)) return MFA_ERROR_MESSAGES[code];
  const raw = String(error instanceof Error ? error.message : record.msg ?? record.message ?? record.error_description ?? record.error ?? error ?? "").trim();
  if (Object.values(MFA_ERROR_MESSAGES).includes(raw)) return raw;
  if (/friendly name.*already exists/i.test(raw)) return MFA_ERROR_MESSAGES.mfa_factor_name_conflict;
  if (/too many.*(?:factors|enroll)/i.test(raw)) return MFA_ERROR_MESSAGES.too_many_enrolled_mfa_factors;
  if (/(?:factor|authenticator).*not found/i.test(raw)) return MFA_ERROR_MESSAGES.mfa_factor_not_found;
  if (/challenge.*expired/i.test(raw)) return MFA_ERROR_MESSAGES.mfa_challenge_expired;
  if (/verification.*(?:failed|invalid)|invalid.*(?:totp|verification code)|incorrect.*code/i.test(raw)) return MFA_ERROR_MESSAGES.mfa_verification_failed;
  if (/failed to fetch|fetch failed|networkerror|network request failed|load failed|aborterror|timed?\s*out/i.test(raw)) return "网络请求失败，请检查网络后重试。";
  if (status === 429) return MFA_ERROR_MESSAGES.over_request_rate_limit;
  if (status === 401 || /(?:jwt|token|session).*(?:expired|invalid|missing|not found)/i.test(raw)) return MFA_ERROR_MESSAGES.session_expired;
  return "身份验证失败，请重试。";
}

const request = async <T>(accessToken: string, path: string, method = "GET", body?: unknown): Promise<T> => {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "");
  if (!url || !key || !accessToken) throw new Error("登录状态已失效，请重新登录。");
  const res = await fetch(url + "/auth/v1" + path, {
    method, headers: { apikey: key, Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
  }).catch(() => { throw new Error("网络请求失败，请检查网络后重试。"); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(getMfaErrorMessage(data, res.status));
  return data as T;
};

export async function listAuthFactors(token: string) {
  const user = await request<{ factors?: AuthFactor[] }>(token, "/user");
  return Array.isArray(user.factors) ? user.factors : [];
}
export const enrollTotp = (token: string) => request<TotpEnrollment>(token, "/factors", "POST", { factor_type: "totp", issuer: "QingDock" });
export const removeAuthFactor = (token: string, factor: string) => request(token, "/factors/" + encodeURIComponent(factor), "DELETE");
export async function verifyTotp(token: string, factor: string, code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error("请输入 6 位动态验证码。");
  const path = "/factors/" + encodeURIComponent(factor);
  const challenge = await request<{ id: string }>(token, path + "/challenge", "POST", { factorId: factor });
  const session = await request<MfaSession>(token, path + "/verify", "POST", { challenge_id: challenge.id, code });
  if (!session.access_token || !session.refresh_token) throw new Error("身份验证未完成，请重试。");
  return session;
}
export const signOutAuthSession = (token: string) => request(token, "/logout?scope=local", "POST");
