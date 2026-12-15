import { NextRequest, NextResponse } from "next/server";
import { getAppAccessContextFromRequest, requirePermission } from "@/lib/access-control";
import { stopUserShare, updateUserShare, type ShareUpdateInput } from "@/lib/shares";
import { toChineseErrorMessage } from "@/lib/error-zh";
import { writeAuditLog } from "@/lib/audit-logs";

export const runtime = "edge";

const toStatus = (error: unknown) => {
  const status = Number((error as { status?: unknown })?.status ?? NaN);
  return Number.isFinite(status) && status >= 100 ? status : 500;
};

const toMessage = (error: unknown) => toChineseErrorMessage(error, "分享操作失败，请稍后重试。");

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const access = await getAppAccessContextFromRequest(req);
    requirePermission(access, "share.manage", "你没有管理分享的权限");
    const params = await ctx.params;
    const shareId = String(params.id ?? "").trim();
    if (!shareId) return NextResponse.json({ error: "缺少分享 ID" }, { status: 400 });

    const body = (await req.json().catch(() => ({}))) as ShareUpdateInput & { action?: string };
    const action = String(body.action ?? "stop").trim();
    if (action !== "stop" && action !== "update") {
      return NextResponse.json({ error: "无效操作" }, { status: 400 });
    }

    if (action === "update") {
      const share = await updateUserShare(access, shareId, {
        passcodeEnabled: body.passcodeEnabled,
        extendDays: body.extendDays,
        settings: body.settings,
        note: body.note,
        ...(body.passcode !== undefined ? { passcode: body.passcode } : {}),
      });
      await writeAuditLog(access, {
        bucketId: share.bucketId,
        action: "share_update",
        itemType: "share",
        itemKey: share.itemKey,
        itemName: share.itemName,
        summary: `${access.displayName} 更新分享「${share.itemName}」`,
        metadata: { shareId: share.id, shareCode: share.shareCode, itemType: share.itemType },
      });
      return NextResponse.json({ share });
    }

    const share = await stopUserShare(access, shareId);
    await writeAuditLog(access, {
      bucketId: share.bucketId,
      action: "share_stop",
      itemType: "share",
      itemKey: share.itemKey,
      itemName: share.itemName,
      summary: `${access.displayName} 停止分享「${share.itemName}」`,
      metadata: { shareId: share.id, shareCode: share.shareCode, itemType: share.itemType },
    });
    return NextResponse.json({ share });
  } catch (error: unknown) {
    return NextResponse.json({ error: toMessage(error) }, { status: toStatus(error) });
  }
}
