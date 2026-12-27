import { NextRequest, NextResponse } from "next/server";
import { getAppAccessContextFromRequest, requirePermission } from "@/lib/access-control";
import { readSessionClaims, supabaseAdminRestFetch } from "@/lib/supabase";

export const runtime = "edge";
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: unknown) => json({ error: error instanceof Error ? error.message : "账号安全操作失败，请重试。" }, Number((error as { status?: number })?.status) || 500);
const read = async <T>(response: Response): Promise<T> => {
  if (!response.ok) throw Object.assign(new Error("账号安全服务暂不可用，请联系管理员。"), { status: 503 });
  return await response.json() as T;
};

const getContext = async (req: NextRequest) => {
  const ctx = await getAppAccessContextFromRequest(req);
  requirePermission(ctx, "account.self.manage", "你没有管理账号安全的权限");
  return { ctx, sessionId: readSessionClaims(ctx.token).sessionId };
};

export async function GET(req: NextRequest) {
  try {
    const { ctx, sessionId } = await getContext(req);
    const devices = await supabaseAdminRestFetch("rpc/app_list_login_devices", { method: "POST", body: { p_user: ctx.user.id } })
      .then(read<{ id: string; user_agent: string | null; ip: string | null; created_at: string; last_active_at: string }[]>);
    return json({ devices: devices.map(device => ({ ...device, current: device.id === sessionId })) });
  } catch (error) { return fail(error); }
}

export async function DELETE(req: NextRequest) {
  try {
    const { ctx, sessionId } = await getContext(req);
    const body = await req.json().catch(() => null);
    const target = body?.deviceId;
    const allOthers = body?.allOthers === true;
    if (allOthers === Boolean(target) || (!allOthers && (typeof target !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(target) || target === sessionId))) {
      return json({ error: "请选择需要退出的其他设备。" }, 400);
    }
    const removed = await supabaseAdminRestFetch("rpc/app_revoke_login_devices", { method: "POST", body: { p_user: ctx.user.id, p_current: sessionId, p_target: allOthers ? null : target } }).then(read<number>);
    return json({ removed });
  } catch (error) { return fail(error); }
}
