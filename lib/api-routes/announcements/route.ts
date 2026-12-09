import { NextRequest, NextResponse } from "next/server";
import { getAppAccessContextFromRequest, listTeamMembersByTeamId, requirePermission } from "@/lib/access-control";
import { supabaseAdminRestFetch } from "@/lib/supabase";
import { isAnnouncementActive, isAnnouncementId, matchesAnnouncementAudience, normalizeAnnouncementConfig, shouldDisplayAnnouncement, type Announcement, type AnnouncementReceipt } from "@/lib/announcements";

export const runtime = "edge";
type Row = { id: string; team_id: string; revision: number; status: Announcement["status"]; config: unknown; created_at: string; updated_at: string };
type ReceiptRow = { announcement_id: string; user_id: string; revision: number; first_seen_at: string; last_seen_at: string; acknowledged_at: string | null };
const fields = "id,team_id,revision,status,config,created_at,updated_at";
function fail(code: string, status = 400): never { throw Object.assign(new Error(`ann.error.${code}`), { status }); }
async function read<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(data?.code)) fail("schema", 503);
    fail("request", response.status >= 500 ? 502 : response.status);
  }
  return data as T;
}
function record(row: Row): Announcement {
  return { id: row.id, teamId: row.team_id, revision: row.revision, status: row.status, config: normalizeAnnouncementConfig(row.config), createdAt: row.created_at, updatedAt: row.updated_at };
}
function receipt(row: ReceiptRow): AnnouncementReceipt {
  return { userId: row.user_id, revision: row.revision, firstSeenAt: row.first_seen_at, lastSeenAt: row.last_seen_at, acknowledgedAt: row.acknowledged_at };
}
const teamFilter = (teamId: string) => `team_id=eq.${encodeURIComponent(teamId)}`;
async function find(teamId: string, id: unknown) {
  if (!isAnnouncementId(id)) fail("validation");
  const rows = await read<Row[]>(await supabaseAdminRestFetch(`app_announcements?select=${fields}&${teamFilter(teamId)}&id=eq.${id}&limit=1`));
  if (!rows[0]) fail("changed", 409);
  return record(rows[0]);
}
function errorResponse(error: unknown) {
  const status = Number((error as { status?: number })?.status) || (error instanceof Error && error.message.startsWith("ann.error.") ? 400 : 500);
  const message = error instanceof Error && error.message.startsWith("ann.error.") ? error.message : status === 401 ? "ann.error.auth" : "ann.error.request";
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
async function bodyOf(req: NextRequest): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 300000) fail("content");
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) fail("validation");
    return value;
  } catch { return fail("validation"); }
}
function validRevision(value: unknown): value is number { return Number.isSafeInteger(value) && Number(value) > 0; }

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req, { bypassCache: true });
    const url = new URL(req.url);
    const manage = url.searchParams.get("manage") === "1";
    const receiptId = url.searchParams.get("receipts");
    if (manage || receiptId) requirePermission(ctx, "team.member.manage", "ann.error.permission");
    if (receiptId) {
      const announcement = await find(ctx.team.id, receiptId);
      const rows: ReceiptRow[] = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await read<ReceiptRow[]>(await supabaseAdminRestFetch(`app_announcement_receipts?select=announcement_id,user_id,revision,first_seen_at,last_seen_at,acknowledged_at&${teamFilter(ctx.team.id)}&announcement_id=eq.${announcement.id}&revision=eq.${announcement.revision}&order=user_id.asc&limit=1000&offset=${offset}`));
        rows.push(...page);
        if (page.length < 1000) break;
      }
      return NextResponse.json({ receipts: rows.map(receipt), revision: announcement.revision }, { headers: { "Cache-Control": "no-store" } });
    }
    const rows = await read<Row[]>(await supabaseAdminRestFetch(`app_announcements?select=${fields}&${teamFilter(ctx.team.id)}${manage ? "" : "&status=eq.published"}&order=updated_at.desc&limit=1000`));
    const announcements = rows.map(record);
    if (manage) return NextResponse.json({ announcements }, { headers: { "Cache-Control": "no-store" } });
    const candidates = announcements.filter((item) => isAnnouncementActive(item) && matchesAnnouncementAudience(item.config, ctx.user.id, ctx.role));
    const receiptMap = new Map<string, AnnouncementReceipt>();
    if (candidates.length) {
      const currentVersions = candidates.map((item) => `and(announcement_id.eq.${item.id},revision.eq.${item.revision})`).join(",");
      const rows = await read<ReceiptRow[]>(await supabaseAdminRestFetch(`app_announcement_receipts?select=announcement_id,user_id,revision,first_seen_at,last_seen_at,acknowledged_at&${teamFilter(ctx.team.id)}&user_id=eq.${ctx.user.id}&or=${encodeURIComponent(`(${currentVersions})`)}&limit=50`));
      for (const row of rows) receiptMap.set(row.announcement_id, receipt(row));
    }
    const timeZone = (url.searchParams.get("timeZone") || "UTC").slice(0, 100);
    let sessionId = "current";
    try { sessionId = String(JSON.parse(atob(ctx.token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).session_id || "current"); } catch { /* Some auth providers omit a session ID. */ }
    return NextResponse.json({
      sessionId,
      announcements: candidates.filter((item) => shouldDisplayAnnouncement(item, receiptMap.get(item.id), Date.now(), timeZone)).sort((a, b) => a.config.priority - b.config.priority || b.updatedAt.localeCompare(a.updatedAt)),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req, { bypassCache: true });
    const body = await bodyOf(req);
    if (body.action === "seen" || body.action === "acknowledge") {
      if (!validRevision(body.revision)) fail("validation");
      const announcement = await find(ctx.team.id, body.id);
      if (announcement.revision !== body.revision || !isAnnouncementActive(announcement) || !matchesAnnouncementAudience(announcement.config, ctx.user.id, ctx.role)) fail("changed", 409);
      const recorded = await read<boolean>(await supabaseAdminRestFetch("rpc/record_announcement_receipt", { method: "POST", body: { p_announcement_id: announcement.id, p_team_id: ctx.team.id, p_user_id: ctx.user.id, p_revision: announcement.revision, p_acknowledge: body.action === "acknowledge" } }));
      if (!recorded) fail("changed", 409);
      return NextResponse.json({ success: true });
    }
    requirePermission(ctx, "team.member.manage", "ann.error.permission");
    const config = normalizeAnnouncementConfig(body.config, body.status === "published");
    if (body.status !== "draft" && body.status !== "published") fail("validation");
    if (body.status === "published") await validateRecipients(ctx.team.id, config.userIds);
    const existing = await read<Array<{ id: string }>>(await supabaseAdminRestFetch(`app_announcements?select=id&${teamFilter(ctx.team.id)}&limit=50`));
    if (existing.length >= 50) fail("limit");
    const rows = await read<Row[]>(await supabaseAdminRestFetch("app_announcements", { method: "POST", body: { team_id: ctx.team.id, created_by: ctx.user.id, status: body.status, config }, prefer: "return=representation" }));
    return NextResponse.json({ announcement: record(rows[0]) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
async function validateRecipients(teamId: string, ids: string[]) {
  if (!ids.length) return;
  const members = await listTeamMembersByTeamId(teamId);
  const available = new Set(members.filter((member) => member.status === "active").map((member) => member.user_id));
  if (ids.some((id) => !available.has(id))) fail("recipients");
}
export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req, { bypassCache: true });
    requirePermission(ctx, "team.member.manage", "ann.error.permission");
    const body = await bodyOf(req);
    if (!isAnnouncementId(body.id) || !validRevision(body.expectedRevision) || (body.status !== "draft" && body.status !== "published")) fail("validation");
    const config = normalizeAnnouncementConfig(body.config, body.status === "published");
    if (body.status === "published") await validateRecipients(ctx.team.id, config.userIds);
    const rows = await read<Row[]>(await supabaseAdminRestFetch(`app_announcements?${teamFilter(ctx.team.id)}&id=eq.${body.id}&revision=eq.${body.expectedRevision}`, { method: "PATCH", body: { config, status: body.status, revision: body.expectedRevision + 1, updated_at: new Date().toISOString() }, prefer: "return=representation" }));
    if (!rows[0]) fail("changed", 409);
    return NextResponse.json({ announcement: record(rows[0]) });
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req, { bypassCache: true });
    requirePermission(ctx, "team.member.manage", "ann.error.permission");
    const body = await bodyOf(req);
    if (!isAnnouncementId(body.id) || !validRevision(body.expectedRevision)) fail("validation");
    const rows = await read<Row[]>(await supabaseAdminRestFetch(`app_announcements?${teamFilter(ctx.team.id)}&id=eq.${body.id}&revision=eq.${body.expectedRevision}`, { method: "DELETE", prefer: "return=representation" }));
    if (!rows.length) fail("changed", 409);
    return NextResponse.json({ success: true });
  } catch (error) { return errorResponse(error); }
}
