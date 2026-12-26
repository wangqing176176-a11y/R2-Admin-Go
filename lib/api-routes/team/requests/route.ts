import { NextRequest, NextResponse } from "next/server";
import {
  assertTeamAccess,
  getAppAccessContextFromRequest,
  invalidateAppAccessContextCacheForUser,
  listProfilesByUserIds,
  requirePermission,
  sanitizePermissionInput,
  upsertPermissionOverride,
} from "@/lib/access-control";
import { readSupabaseRestArray, supabaseAdminAuthFetch, supabaseAdminRestFetch } from "@/lib/supabase";
import { toChineseErrorMessage } from "@/lib/error-zh";
import { createSystemMessages } from "@/lib/team-messages";

export const runtime = "edge";

type RequestRow = {
  id: string;
  team_id: string;
  user_id: string;
  perm_key: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected" | "canceled";
  requester_hidden?: boolean;
  app_permission_review_hides?: { request_id: string }[];
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

type ProfileRow = {
  user_id: string;
  display_name: string;
};

type MemberRoleRow = {
  user_id: string;
  role: "super_admin" | "admin" | "member";
};

const readJsonSafe = async (res: Response): Promise<Record<string, unknown>> => {
  try {
    const data = (await res.json()) as Record<string, unknown>;
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
};

const listAuthUsers = async () => {
  const res = await supabaseAdminAuthFetch("/admin/users?page=1&per_page=1000", { method: "GET" });
  const data = await readJsonSafe(res);
  const usersRaw = Array.isArray(data.users) ? data.users : [];
  return usersRaw
    .map((u) => ({
      id: String((u as { id?: unknown }).id ?? "").trim(),
      email: String((u as { email?: unknown }).email ?? "").trim(),
    }))
    .filter((u) => u.id);
};

const encodeFilter = (value: string) => encodeURIComponent(value);

const permissionLabels: Record<string, string> = {
  "bucket.add": "添加存储桶",
  "bucket.edit": "编辑存储桶",
  "object.download": "下载文件",
  "object.upload": "上传文件",
  "object.mkdir": "新建文件夹",
  "object.rename": "重命名",
  "object.move_copy": "移动文件",
  "object.delete": "删除文件",
  "preview.online": "在线预览",
  "editor.online.save": "在线编辑保存",
  "share.manage": "分享功能",
};

const getPermissionLabel = (key: string) => permissionLabels[key] || key;

const toStatus = (error: unknown) => {
  const status = Number((error as { status?: unknown })?.status ?? NaN);
  return Number.isFinite(status) && status >= 100 ? status : 500;
};

const toMessage = (error: unknown, fallback: string) => toChineseErrorMessage(error, fallback);

const resolveTeamId = (req: NextRequest, ctx: Awaited<ReturnType<typeof getAppAccessContextFromRequest>>) => {
  const queryTeamId = String(new URL(req.url).searchParams.get("teamId") ?? "").trim();
  if (!queryTeamId) return ctx.team.id;
  assertTeamAccess(ctx, queryTeamId);
  return queryTeamId;
};

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    const teamId = resolveTeamId(req, ctx);

    const canReview = ctx.permissions.has("team.permission.request.review");
    const query = `app_permission_requests?team_id=eq.${encodeFilter(teamId)}&order=created_at.desc`
      + (canReview ? "" : `&user_id=eq.${encodeFilter(ctx.user.id)}`);
    // Keep the parent requests for system messages, including dismissed reviews.
    const visibility = canReview
      ? `&select=*,app_permission_review_hides(request_id)&app_permission_review_hides.reviewer_id=eq.${encodeFilter(ctx.user.id)}`
      : "";
    let res = await supabaseAdminRestFetch(query + visibility);
    if (canReview && !res.ok) {
      const error = await readJsonSafe(res.clone());
      // Keep the review list available while the visibility migration is pending.
      if (String(error.message).includes("app_permission_review_hides")) res = await supabaseAdminRestFetch(query);
    }
    const rows = await readSupabaseRestArray<RequestRow>(res, "读取权限申请失败");
    const userIds = Array.from(new Set(rows.flatMap((r) => [r.user_id, r.reviewed_by || ""]).filter(Boolean)));
    const [profiles, authUsers, memberRoles] = await Promise.all([
      listProfilesByUserIds(userIds),
      listAuthUsers(),
      supabaseAdminRestFetch(
        "app_team_members?select=user_id,role",
        { method: "GET" },
      ).then((response) => readSupabaseRestArray<MemberRoleRow>(response, "读取团队身份失败")),
    ]);
    const profileMap = new Map((profiles as ProfileRow[]).map((p) => [p.user_id, p]));
    const userMap = new Map(authUsers.map((u) => [u.id, u]));
    const roleRank: Record<MemberRoleRow["role"], number> = { member: 1, admin: 2, super_admin: 3 };
    const roleMap = memberRoles.reduce((map, member) => {
      const current = map.get(member.user_id);
      if (!current || roleRank[member.role] > roleRank[current]) map.set(member.user_id, member.role);
      return map;
    }, new Map<string, MemberRoleRow["role"]>());

    return NextResponse.json({
      requests: rows.map((row) => ({
        id: row.id,
        teamId: row.team_id,
        userId: row.user_id,
        permKey: row.perm_key,
        reason: row.reason ?? "",
        status: row.status,
        requesterHidden: row.user_id === ctx.user.id && Boolean(row.requester_hidden),
        reviewHidden: Boolean(row.app_permission_review_hides?.length),
        reviewedBy: row.reviewed_by,
        reviewedAt: row.reviewed_at,
        requesterDisplayName: profileMap.get(row.user_id)?.display_name || "",
        requesterEmail: userMap.get(row.user_id)?.email || "",
        reviewerDisplayName: row.reviewed_by ? profileMap.get(row.reviewed_by)?.display_name || "" : "",
        reviewerEmail: row.reviewed_by ? userMap.get(row.reviewed_by)?.email || "" : "",
        reviewerRole: row.reviewed_by ? roleMap.get(row.reviewed_by) || "" : "",
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: toMessage(error, "读取权限申请失败") }, { status: toStatus(error) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    requirePermission(ctx, "team.permission.request.create", "你没有提交权限申请的权限");

    const body = (await req.json().catch(() => ({}))) as { permKey?: unknown; reason?: unknown };
    const permKey = sanitizePermissionInput(body.permKey);
    const reason = String(body.reason ?? "").trim().slice(0, 300);

    if (!permKey) return NextResponse.json({ error: "无效权限键" }, { status: 400 });

    const query = `app_permission_requests?select=id,team_id,user_id,perm_key,reason,status,reviewed_by,reviewed_at,created_at,updated_at&team_id=eq.${encodeFilter(
      ctx.team.id,
    )}&user_id=eq.${encodeFilter(ctx.user.id)}&perm_key=eq.${encodeFilter(permKey)}&status=eq.pending&limit=1`;
    const existsRes = await supabaseAdminRestFetch(query, { method: "GET" });
    const existing = await readSupabaseRestArray<RequestRow>(existsRes, "读取申请状态失败");
    if (existing[0]?.id) {
      return NextResponse.json({ error: "该权限已存在待审批申请" }, { status: 400 });
    }

    const createRes = await supabaseAdminRestFetch("app_permission_requests", {
      method: "POST",
      body: {
        team_id: ctx.team.id,
        user_id: ctx.user.id,
        perm_key: permKey,
        reason: reason || null,
        status: "pending",
      },
      prefer: "return=representation",
    });
    const rows = await readSupabaseRestArray<RequestRow>(createRes, "提交权限申请失败");
    const row = rows[0];
    if (!row?.id) throw new Error("提交权限申请失败");

    try {
      const adminRes = await supabaseAdminRestFetch(
        `app_team_members?select=user_id&team_id=eq.${encodeFilter(ctx.team.id)}&role=in.(admin,super_admin)&status=eq.active`,
        { method: "GET" },
      );
      const admins = await readSupabaseRestArray<{ user_id: string }>(adminRes, "读取管理员失败");
      await createSystemMessages({
        teamId: ctx.team.id,
        recipientUserIds: admins.map((admin) => admin.user_id).filter((id) => id !== ctx.user.id),
        body: `权限申请待办：团队成员 ${ctx.displayName} 已提交“${getPermissionLabel(permKey)}”权限开通申请，请管理员核实申请信息并及时完成审批。`,
        relatedType: "permission_request",
        relatedId: row.id,
      });
    } catch (notificationError) {
      console.warn("创建权限申请系统消息失败", notificationError);
    }

    return NextResponse.json({
      success: true,
      request: {
        id: row.id,
        permKey: row.perm_key,
        status: row.status,
        reason: row.reason ?? "",
        createdAt: row.created_at,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: toMessage(error, "提交权限申请失败") }, { status: toStatus(error) });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    requirePermission(ctx, "team.permission.request.review", "你没有审批权限申请的权限");

    const body = (await req.json().catch(() => ({}))) as {
      id?: unknown;
      status?: unknown;
      teamId?: unknown;
      expiresAt?: unknown;
    };
    const id = String(body.id ?? "").trim();
    const status = String(body.status ?? "").trim();
    const teamId = String(body.teamId ?? "").trim() || ctx.team.id;
    assertTeamAccess(ctx, teamId);

    if (!id) return NextResponse.json({ error: "缺少申请 ID" }, { status: 400 });
    if (status !== "approved" && status !== "rejected" && status !== "canceled") {
      return NextResponse.json({ error: "无效状态" }, { status: 400 });
    }

    const findRes = await supabaseAdminRestFetch(
      `app_permission_requests?select=id,team_id,user_id,perm_key,reason,status,reviewed_by,reviewed_at,created_at,updated_at&id=eq.${encodeFilter(
        id,
      )}&team_id=eq.${encodeFilter(teamId)}&limit=1`,
      { method: "GET" },
    );
    const found = await readSupabaseRestArray<RequestRow>(findRes, "读取权限申请失败");
    const target = found[0];
    if (!target?.id) return NextResponse.json({ error: "申请不存在" }, { status: 404 });

    const patchRes = await supabaseAdminRestFetch(`app_permission_requests?id=eq.${encodeFilter(target.id)}&team_id=eq.${encodeFilter(teamId)}&status=eq.pending`, {
      method: "PATCH",
      body: {
        status,
        reviewed_by: ctx.user.id,
        reviewed_at: new Date().toISOString(),
      },
      prefer: "return=representation",
    });
    const updated = await readSupabaseRestArray<RequestRow>(patchRes, "审批权限申请失败");
    const row = updated[0];
    if (!row?.id) return NextResponse.json({ error: "该申请已处理" }, { status: 409 });

    if (status === "approved") {
      const permKey = sanitizePermissionInput(target.perm_key);
      if (permKey) {
        const expiresAtRaw = String(body.expiresAt ?? "").trim();
        const expiresAt = expiresAtRaw ? new Date(expiresAtRaw).toISOString() : null;
        const linkedKeys = permKey === "editor.online.save"
          ? (["preview.online", "editor.online.save"] as const)
          : [permKey];
        for (const linkedKey of linkedKeys) {
          await upsertPermissionOverride({
            teamId,
            userId: target.user_id,
            permKey: linkedKey,
            enabled: true,
            expiresAt,
            grantedBy: ctx.user.id,
          });
        }
        invalidateAppAccessContextCacheForUser(teamId, target.user_id);
      }
    }

    try {
      const resultLabel = status === "approved" ? "批准通过" : status === "rejected" ? "审批未通过" : "已取消";
      await createSystemMessages({
        teamId,
        recipientUserIds: [target.user_id],
        body: `权限申请回执：您提交的“${getPermissionLabel(target.perm_key)}”权限开通申请已由 ${ctx.displayName} 完成审核，处理结果为“${resultLabel}”。${status === "approved" ? "相关权限将在重新登录后生效。" : "如需进一步说明，请联系团队管理员。"}`,
        relatedType: "permission_request",
        relatedId: target.id,
      });
    } catch (notificationError) {
      console.warn("创建权限审批系统消息失败", notificationError);
    }

    return NextResponse.json({
      success: true,
      request: {
        id: row.id,
        status: row.status,
        reviewedBy: row.reviewed_by,
        reviewedAt: row.reviewed_at,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: toMessage(error, "审批权限申请失败") }, { status: toStatus(error) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    const teamId = resolveTeamId(req, ctx);
    const params = new URL(req.url).searchParams;
    const scope = params.get("scope") ?? "self";
    const filter = params.get("filter") ?? "approved";
    if (scope === "team") {
      requirePermission(ctx, "team.permission.request.review", "你没有清除团队审批记录的权限");
      const id = params.get("id");
      if (filter === "single" ? !id : (filter !== "approved" && filter !== "all") || id !== null) {
        return NextResponse.json({ error: "无效状态" }, { status: 400 });
      }
      const res = await supabaseAdminRestFetch("rpc/clear_permission_reviews", {
        method: "POST",
        body: { p_team_id: teamId, p_reviewer_id: ctx.user.id, p_filter: filter, p_request_id: id },
      });
      if (!res.ok) {
        const error = await readJsonSafe(res);
        if (String(error.message).includes("clear_permission_reviews")) {
          return NextResponse.json({ error: "请先在 Supabase 执行 app_permission_request_history.sql" }, { status: 503 });
        }
        return NextResponse.json({ error: "清除审批记录失败" }, { status: 500 });
      }
      return NextResponse.json({ success: true, deleted: await res.json(), scope });
    }

    // Requests are shared with reviewers and system messages. Clearing personal
    // history must not revoke access or cancel a pending request.
    if (scope !== "self" || (filter !== "approved" && filter !== "all")) {
      return NextResponse.json({ error: "无效状态" }, { status: 400 });
    }
    const query = `app_permission_requests?select=id&team_id=eq.${encodeFilter(teamId)}&user_id=eq.${encodeFilter(ctx.user.id)}`
      + "&requester_hidden=eq.false" + (filter === "approved" ? "&status=eq.approved" : "");
    const res = await supabaseAdminRestFetch(query, {
      method: "PATCH", body: { requester_hidden: true }, prefer: "return=representation",
    });
    if (!res.ok) {
      const error = await readJsonSafe(res);
      if (String(error.message).includes("requester_hidden")) {
        return NextResponse.json({ error: "请先在 Supabase 执行 app_permission_request_history.sql" }, { status: 503 });
      }
      return NextResponse.json({ error: "清除申请记录失败" }, { status: 500 });
    }
    const cleared = await readSupabaseRestArray<{ id: string }>(res, "清除申请记录失败");
    return NextResponse.json({ success: true, deleted: cleared.length, scope });
  } catch (error: unknown) {
    return NextResponse.json({ error: toMessage(error, "清除申请记录失败") }, { status: toStatus(error) });
  }
}
