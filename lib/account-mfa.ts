// Supabase Auth native TOTP endpoints. No authenticator secrets are persisted by QingDock.
export type AuthFactor = { id: string; factor_type: string; status: string; friendly_name?: string; created_at?: string };
export type TotpEnrollment = { id: string; totp: { qr_code: string; secret: string; uri: string } };
export type MfaSession = { access_token: string; refresh_token: string; user?: { id: string; email?: string } };

const request = async <T>(accessToken: string, path: string, method = "GET", body?: unknown): Promise<T> => {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "");
  if (!url || !key || !accessToken) throw new Error("登录状态已失效，请重新登录。");
  const res = await fetch(url + "/auth/v1" + path, {
    method, headers: { apikey: key, Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(data.msg ?? data.message ?? data.error_description ?? data.error ?? "身份验证失败，请重试。"));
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
