import type { NextRequest } from "next/server";
import { DEFAULT_SHARE_SETTINGS, readShareSettings, sameShareSettings, type ShareAccess, type ShareSettings } from "@/lib/share-settings";
import { createR2Bucket, getPresignedObjectUrl } from "@/lib/r2-s3";
import { issueRouteToken, type RouteTokenCredentials } from "@/lib/route-token";
import {
  createPasscodeSalt,
  createShareCode,
  hashPasscode,
  normalizePasscode,
  normalizeShareCode,
  validatePasscode,
  verifyPasscodeHash,
} from "@/lib/share-security";
import { readSupabaseRestArray, supabaseAdminRestFetch } from "@/lib/supabase";
import { credentialsFromStoredBucketRow, resolveBucketCredentials } from "@/lib/user-buckets";
import { listProfilesByUserIds, type AppAccessContext } from "@/lib/access-control";
import { createFolderAccessReader, isPathProtectedByAnyFolderLock, isPathProtectedByAnyFolderLockForTeam } from "@/lib/folder-locks";

export type ShareItemType = "file" | "folder";
export type ShareStatus = "active" | "expired" | "stopped";

type ShareRow = {
  id: string;
  team_id: string;
  user_id: string;
  bucket_id: string;
  share_code: string;
  item_type: ShareItemType;
  item_key: string;
  item_name: string;
  collection_items?: unknown;
  share_settings?: unknown;
  note: string | null;
  passcode_enabled: boolean;
  passcode_salt: string | null;
  passcode_hash: string | null;
  expires_at: string | null;
  is_active: boolean;
  access_count: number | string | null;
  last_accessed_at: string | null;
  created_at: string;
  updated_at: string;
};

type BucketRowForShare = {
  id: string;
  team_id: string;
  bucket_name: string;
  account_id: string;
  access_key_id_enc: string;
  secret_access_key_enc: string;
};

export type ShareView = {
  settings: ShareSettings;
  id: string;
  ownerUserId: string;
  createdByName?: string;
  shareCode: string;
  bucketId: string;
  itemType: ShareItemType;
  itemKey: string;
  itemName: string;
  isCollection?: boolean;
  collectionCount?: number;
  collectionItems?: Array<Pick<ShareCollectionItem, "type" | "name">>;
  note?: string;
  passcodeEnabled: boolean;
  expiresAt?: string;
  isActive: boolean;
  status: ShareStatus;
  accessCount: number;
  lastAccessedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type ShareCreateInput = {
  settings?: ShareSettings;
  bucketId: string;
  itemType: ShareItemType;
  itemKey: string;
  itemName?: string;
  items?: ShareCollectionItem[];
  expireDays?: 0 | 1 | 7 | 30;
  passcode?: string;
  note?: string;
};

export type ShareCollectionItem = {
  type: ShareItemType;
  key: string;
  name?: string;
  virtualName?: string;
  size?: number;
};

export type PublicShareMeta = {
  id: string;
  shareCode: string;
  itemType: ShareItemType;
  itemKey: string;
  itemName: string;
  isCollection?: boolean;
  collectionCount?: number;
  note?: string;
  access: ShareAccess;
  sharerName?: string;
  teamName?: string;
  createdAt?: string;
  passcodeEnabled: boolean;
  expiresAt?: string;
  isActive: boolean;
  status: ShareStatus;
  downloadName: string;
};

type PublicShareProfileRow = {
  display_name: string | null;
};

type PublicShareTeamRow = {
  name: string | null;
};

// Older databases may not have share_settings yet. Only return explicitly mapped fields to clients.
const SELECT_COLUMNS = "*";
const settingsFor = (row: ShareRow) => readShareSettings(row.share_settings ?? undefined);

const encodeFilter = (value: string) => encodeURIComponent(value);
const createHttpError = (status: number, message: string) => {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
};

const normalizeItemKey = (itemType: ShareItemType, raw: string) => {
  let key = String(raw ?? "").trim();
  while (key.startsWith("/")) key = key.slice(1);
  if (!key) throw new Error("分享对象路径不能为空");
  if (itemType === "folder") {
    if (!key.endsWith("/")) key += "/";
  } else if (key.endsWith("/")) {
    throw new Error("文件分享路径格式不正确");
  }
  return key;
};

const normalizeItemName = (itemType: ShareItemType, key: string, raw?: string) => {
  const manual = String(raw ?? "").trim();
  if (manual) return manual.slice(0, 180);
  if (itemType === "folder") {
    const segs = key.split("/").filter(Boolean);
    return (segs[segs.length - 1] || "文件夹").slice(0, 180);
  }
  return (key.split("/").pop() || "文件").slice(0, 180);
};

const normalizeVirtualName = (raw: string, fallback: string, used: Set<string>) => {
  const base = (String(raw ?? "").trim().replace(/[\\/]/g, "_") || fallback).slice(0, 180);
  let name = base;
  let suffix = 2;
  while (used.has(name)) name = `${base} (${suffix++})`.slice(0, 180);
  used.add(name);
  return name;
};

export const getShareCollectionItems = (row: Pick<ShareRow, "collection_items">): ShareCollectionItem[] => {
  if (!Array.isArray(row.collection_items)) return [];
  const used = new Set<string>();
  return row.collection_items.flatMap((value, index) => {
    if (!value || typeof value !== "object") return [];
    const item = value as Partial<ShareCollectionItem>;
    const type: ShareItemType = item.type === "folder" ? "folder" : item.type === "file" ? "file" : "file";
    try {
      const key = normalizeItemKey(type, String(item.key ?? ""));
      const name = normalizeItemName(type, key, item.name);
      const rawSize = Number(item.size ?? NaN);
      const size = type === "file" && Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : undefined;
      return [{
        type,
        key,
        name,
        virtualName: normalizeVirtualName(String(item.virtualName ?? name), name || `项目 ${index + 1}`, used),
        ...(size !== undefined ? { size } : {}),
      }];
    } catch {
      return [];
    }
  });
};

export const isCollectionShare = (row: Pick<ShareRow, "collection_items">) => getShareCollectionItems(row).length > 0;

const normalizeExpireDays = (raw: unknown): 0 | 1 | 7 | 30 => {
  const n = Number(raw);
  if (n === 1 || n === 7 || n === 30) return n;
  return 0;
};

const normalizeNote = (raw: unknown) => {
  const note = String(raw ?? "").trim();
  if (!note) return null;
  return note.slice(0, 120);
};

const nowMs = () => Date.now();

const isExpiredBy = (expiresAt: string | null | undefined, tMs: number) => {
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  return Number.isFinite(ts) && ts <= tMs;
};

const toShareStatus = (row: ShareRow): ShareStatus => {
  if (!row.is_active) return "stopped";
  if (isExpiredBy(row.expires_at, nowMs())) return "expired";
  return "active";
};

const toShareView = (row: ShareRow): ShareView => ({
  settings: settingsFor(row),
  id: row.id,
  ownerUserId: row.user_id,
  shareCode: row.share_code,
  bucketId: row.bucket_id,
  itemType: row.item_type,
  itemKey: row.item_key,
  itemName: row.item_name,
  isCollection: isCollectionShare(row),
  collectionCount: getShareCollectionItems(row).length || undefined,
  collectionItems: getShareCollectionItems(row).length
    ? getShareCollectionItems(row).map((item) => ({ type: item.type, name: item.name }))
    : undefined,
  note: row.note ?? undefined,
  passcodeEnabled: Boolean(row.passcode_enabled),
  expiresAt: row.expires_at ?? undefined,
  isActive: Boolean(row.is_active),
  status: toShareStatus(row),
  accessCount: Number(row.access_count ?? 0) || 0,
  lastAccessedAt: row.last_accessed_at ?? undefined,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toPublicMeta = (row: ShareRow, settings = settingsFor(row)): PublicShareMeta => ({
  id: row.id,
  shareCode: row.share_code,
  itemType: row.item_type,
  itemKey: row.item_key,
  itemName: row.item_name,
  isCollection: isCollectionShare(row),
  collectionCount: getShareCollectionItems(row).length || undefined,
  access: settings.access,
  note: settings.showNote ? row.note ?? undefined : undefined,
  createdAt: settings.showCreatedAt ? row.created_at : undefined,
  passcodeEnabled: Boolean(row.passcode_enabled),
  expiresAt: row.expires_at ?? undefined,
  isActive: Boolean(row.is_active),
  status: toShareStatus(row),
  downloadName: row.item_type === "folder" ? "" : row.item_name || row.item_key.split("/").pop() || "download",
});

const normalizePublicDisplayText = (value: unknown, fallback: string) => {
  const text = String(value ?? "").trim();
  return (text || fallback).slice(0, 48);
};

const resolvePublicShareOwnerInfo = async (row: ShareRow) => {
  const settings = settingsFor(row);
  const [profileRows, teamRows] = await Promise.all([
    settings.showSharer ? readShareRowsByQuery<PublicShareProfileRow>(
      `app_user_profiles?select=display_name&user_id=eq.${encodeFilter(row.user_id)}&limit=1`,
    ).catch(() => []) : [],
    settings.showTeam ? readShareRowsByQuery<PublicShareTeamRow>(
      `app_teams?select=name&id=eq.${encodeFilter(row.team_id)}&limit=1`,
    ).catch(() => []) : [],
  ]);

  return {
    sharerName: settings.showSharer ? normalizePublicDisplayText(profileRows[0]?.display_name, "分享用户") : undefined,
    teamName: settings.showTeam ? normalizePublicDisplayText(teamRows[0]?.name, "协作团队") : undefined,
  };
};

export const resolvePublicShareMeta = async (row: ShareRow): Promise<PublicShareMeta> => {
  const meta = toPublicMeta(row);
  const ownerInfo = await resolvePublicShareOwnerInfo(row);
  return {
    ...meta,
    ...ownerInfo,
  };
};

const ensureShareActive = (row: ShareRow) => {
  if (!row.is_active) throw new Error("该分享已停止");
  if (isExpiredBy(row.expires_at, nowMs())) throw new Error("该分享已过期");
};

const readShareRowsByQuery = async <T = ShareRow>(pathWithQuery: string) => {
  const res = await supabaseAdminRestFetch(pathWithQuery, { method: "GET" });
  return await readSupabaseRestArray<T>(res, "读取分享信息失败");
};

const keyFollowsMovedObject = (key: string, sourceKey: string) =>
  sourceKey.endsWith("/") ? key.startsWith(sourceKey) : key === sourceKey;

const remapKeyForMovedObject = (key: string, sourceKey: string, targetKey: string) =>
  `${targetKey}${key.slice(sourceKey.length)}`;

// Public shares are durable links to object keys. Keep both ordinary and collection
// shares valid when a team object is renamed or moved.
export const remapSharesForObjectMove = async (
  ctx: AppAccessContext,
  bucketId: string,
  sourceKey: string,
  targetKey: string,
) => {
  const rows = await readShareRowsByQuery<ShareRow>(
    `user_r2_shares?select=${SELECT_COLUMNS}&team_id=eq.${encodeFilter(ctx.team.id)}&bucket_id=eq.${encodeFilter(bucketId)}`,
  );
  let updated = 0;
  for (const row of rows) {
    const collection = getShareCollectionItems(row);
    const hasCollectionChange = collection.some((item) => keyFollowsMovedObject(item.key, sourceKey));
    const hasRootChange = !collection.length && keyFollowsMovedObject(row.item_key, sourceKey);
    if (!hasCollectionChange && !hasRootChange) continue;

    const body: Record<string, unknown> = {};
    if (hasRootChange) {
      const nextKey = remapKeyForMovedObject(row.item_key, sourceKey, targetKey);
      body.item_key = nextKey;
      body.item_name = normalizeItemName(row.item_type, nextKey);
    }
    if (hasCollectionChange) {
      body.collection_items = collection.map((item) => {
        if (!keyFollowsMovedObject(item.key, sourceKey)) return item;
        const nextKey = remapKeyForMovedObject(item.key, sourceKey, targetKey);
        return { ...item, key: nextKey, name: normalizeItemName(item.type, nextKey) };
      });
    }
    const res = await supabaseAdminRestFetch(`user_r2_shares?id=eq.${encodeFilter(row.id)}`, {
      method: "PATCH",
      body,
      prefer: "return=minimal",
    });
    if (!res.ok) throw new Error("同步分享路径失败");
    updated += 1;
  }
  return updated;
};

export const stopSharesForDeletedObjectKeys = async (
  ctx: AppAccessContext,
  bucketId: string,
  sourceKeys: string[],
) => {
  const keys = Array.from(new Set(sourceKeys.filter(Boolean)));
  if (!keys.length) return 0;
  const matchesDeletedKey = (key: string) => keys.some((sourceKey) => keyFollowsMovedObject(key, sourceKey));
  const rows = await readShareRowsByQuery<ShareRow>(
    `user_r2_shares?select=${SELECT_COLUMNS}&team_id=eq.${encodeFilter(ctx.team.id)}&bucket_id=eq.${encodeFilter(bucketId)}&is_active=eq.true`,
  );
  const affected = rows.filter((row) => {
    const collection = getShareCollectionItems(row);
    return collection.length ? collection.some((item) => matchesDeletedKey(item.key)) : matchesDeletedKey(row.item_key);
  });
  for (const row of affected) {
    const res = await supabaseAdminRestFetch(`user_r2_shares?id=eq.${encodeFilter(row.id)}`, {
      method: "PATCH",
      body: { is_active: false },
      prefer: "return=minimal",
    });
    if (!res.ok) throw new Error("停止失效分享失败");
  }
  return affected.length;
};

const buildStoppedShareImmediateCleanupQuery = (teamId: string) =>
  `user_r2_shares?team_id=eq.${encodeFilter(teamId)}&is_active=eq.false`;

const buildExpiredShareImmediateCleanupQuery = (teamId: string, cutoffIso: string) =>
  `user_r2_shares?team_id=eq.${encodeFilter(teamId)}&is_active=eq.true&expires_at=not.is.null&expires_at=lt.${encodeFilter(cutoffIso)}`;

export const cleanupStoppedSharesNow = async (ctx: AppAccessContext): Promise<number> => {
  const res = await supabaseAdminRestFetch(buildStoppedShareImmediateCleanupQuery(ctx.team.id), {
    method: "DELETE",
    prefer: "return=representation",
  });
  const rows = await readSupabaseRestArray<{ id: string }>(res, "立即清理已停止分享失败");
  return rows.length;
};

export const cleanupExpiredSharesNow = async (ctx: AppAccessContext): Promise<number> => {
  const cutoffIso = new Date().toISOString();
  const res = await supabaseAdminRestFetch(buildExpiredShareImmediateCleanupQuery(ctx.team.id, cutoffIso), {
    method: "DELETE",
    prefer: "return=representation",
  });
  const rows = await readSupabaseRestArray<{ id: string }>(res, "立即清理已过期分享失败");
  return rows.length;
};

const resolveShareBucketCredentials = async (row: ShareRow): Promise<RouteTokenCredentials> => {
  const res = await supabaseAdminRestFetch(
    `user_r2_buckets?select=id,team_id,bucket_name,account_id,access_key_id_enc,secret_access_key_enc&id=eq.${encodeFilter(
      row.bucket_id,
    )}&team_id=eq.${encodeFilter(row.team_id)}&limit=1`,
    { method: "GET" },
  );
  const buckets = await readSupabaseRestArray<BucketRowForShare>(res, "读取分享桶信息失败");
  const bucket = buckets[0];
  if (!bucket?.id) throw new Error("分享对应的存储桶不存在或已被删除");

  return await credentialsFromStoredBucketRow(bucket);
};

const resolveShareCodeCollision = async (payload: Record<string, unknown>) => {
  for (let i = 0; i < 5; i += 1) {
    const nextPayload = { ...payload, share_code: createShareCode(10) };
    const res = await supabaseAdminRestFetch("user_r2_shares", {
      method: "POST",
      body: nextPayload,
      prefer: "return=representation",
    });

    if (res.ok) {
      const rows = await readSupabaseRestArray<ShareRow>(res, "创建分享失败");
      if (rows[0]?.id) return rows[0];
      throw new Error("创建分享失败");
    }

    const text = await res.text().catch(() => "");
    if (!/duplicate key/i.test(text)) {
      throw new Error(text || "创建分享失败");
    }
  }
  throw new Error("生成分享链接失败，请稍后重试");
};

export const createUserShare = async (ctx: AppAccessContext, input: ShareCreateInput): Promise<ShareView> => {
  const settings = readShareSettings(input.settings);
  const ownerId = String(ctx.user.id ?? "").trim();
  if (!ownerId) throw new Error("登录状态已失效，请重新登录。");
  const bucketId = String(input.bucketId ?? "").trim();
  if (!bucketId) throw new Error("缺少存储桶参数");
  const rawCollection = Array.isArray(input.items) ? input.items : [];
  const collectionInput = rawCollection.length > 1 ? rawCollection : [];
  if (collectionInput.length > 100) throw new Error("一次最多分享 100 个文件或文件夹");
  const itemType: ShareItemType = collectionInput.length ? "folder" : input.itemType === "folder" ? "folder" : "file";
  const itemKey = collectionInput.length
    ? "__share_collection__/"
    : normalizeItemKey(itemType, input.itemKey);
  const itemName = collectionInput.length
    ? `${collectionInput.length} 项分享`
    : normalizeItemName(itemType, itemKey, input.itemName);
  const usedKeys = new Set<string>();
  const usedVirtualNames = new Set<string>();
  const collectionItems: ShareCollectionItem[] = collectionInput.flatMap((raw, index) => {
    const type: ShareItemType = raw?.type === "folder" ? "folder" : raw?.type === "file" ? "file" : "file";
    try {
      const key = normalizeItemKey(type, raw?.key);
      if (usedKeys.has(key)) return [];
      usedKeys.add(key);
      const name = normalizeItemName(type, key, raw?.name);
      const rawSize = Number(raw?.size ?? NaN);
      const size = type === "file" && Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : undefined;
      return [{
        type,
        key,
        name,
        virtualName: normalizeVirtualName(raw?.virtualName ?? name, `项目 ${index + 1}`, usedVirtualNames),
        ...(size !== undefined ? { size } : {}),
      }];
    } catch {
      throw new Error("分享对象路径格式不正确");
    }
  });
  if (collectionInput.length && collectionItems.length < 2) throw new Error("请至少选择两个不同的文件或文件夹");
  const expireDays = normalizeExpireDays(input.expireDays);
  const note = normalizeNote(input.note);

  const passcodeRaw = normalizePasscode(input.passcode ?? "");
  const passcodeEnabled = passcodeRaw.length > 0;
  let passcodeSalt: string | null = null;
  let passcodeHash: string | null = null;
  if (passcodeEnabled) {
    const check = validatePasscode(passcodeRaw);
    if (!check.ok) throw new Error(check.message);
    passcodeSalt = createPasscodeSalt();
    try {
      passcodeHash = await hashPasscode(check.passcode, passcodeSalt);
    } catch {
      throw new Error("提取码处理失败，请稍后重试。");
    }
  }

  const targets = collectionItems.length ? collectionItems : [{ type: itemType, key: itemKey, name: itemName }];
  const folderLocks = await Promise.all(targets.map((target) => isPathProtectedByAnyFolderLock(ctx, bucketId, target.key)));
  if (folderLocks.some(Boolean)) throw createHttpError(400, "加密文件夹内暂不支持分享");

  const { creds } = await resolveBucketCredentials(ctx, bucketId);
  const bucket = createR2Bucket(creds);

  const verifiedFileSizes = new Map<string, number>();
  await Promise.all(targets.map(async (target) => {
    if (target.type === "file") {
      const head = await bucket.head(target.key);
      if (!head) throw new Error(`分享文件不存在或已被删除：${target.name}`);
      const size = Number(head.size ?? target.size ?? NaN);
      if (Number.isFinite(size) && size >= 0) verifiedFileSizes.set(target.key, size);
      return;
    }
    const list = await bucket.list({ prefix: target.key, limit: 1 });
    const marker = await bucket.head(target.key);
    const hasObjects = Array.isArray(list.objects) && list.objects.length > 0;
    const hasFolders = Array.isArray(list.delimitedPrefixes) && list.delimitedPrefixes.length > 0;
    if (!hasObjects && !hasFolders && !marker) throw new Error(`分享文件夹不存在或为空：${target.name}`);
  }));

  const storedCollectionItems = collectionItems.map((item) => {
    const size = item.type === "file" ? verifiedFileSizes.get(item.key) ?? item.size : undefined;
    return size !== undefined ? { ...item, size } : item;
  });

  const expiresAt = expireDays > 0 ? new Date(Date.now() + expireDays * 24 * 3600 * 1000).toISOString() : null;

  const payload: Record<string, unknown> = {
    team_id: ctx.team.id,
    user_id: ownerId,
    bucket_id: bucketId,
    item_type: itemType,
    item_key: itemKey,
    item_name: itemName,
    ...(storedCollectionItems.length ? { collection_items: storedCollectionItems } : {}),
    ...(!sameShareSettings(settings, DEFAULT_SHARE_SETTINGS) ? { share_settings: settings } : {}),
    note,
    passcode_enabled: passcodeEnabled,
    passcode_salt: passcodeSalt,
    passcode_hash: passcodeHash,
    expires_at: expiresAt,
    is_active: true,
    share_code: createShareCode(10),
  };

  const created = await resolveShareCodeCollision(payload);
  return toShareView(created);
};

export const assertPublicShareNotLocked = async (row: Pick<ShareRow, "team_id" | "bucket_id" | "item_key" | "collection_items">) => {
  const collection = getShareCollectionItems(row);
  const keys = collection.length ? collection.map((item) => item.key) : [row.item_key];
  const locks = await Promise.all(keys.map((key) => isPathProtectedByAnyFolderLockForTeam(row.team_id, row.bucket_id, key)));
  if (!locks.some(Boolean)) return;
  throw createHttpError(403, "该分享中包含已启用加密的目录，暂不可访问");
};

export const listUserShares = async (ctx: AppAccessContext, req: NextRequest): Promise<ShareView[]> => {
  const res = await supabaseAdminRestFetch(
    `user_r2_shares?select=${SELECT_COLUMNS}&team_id=eq.${encodeFilter(ctx.team.id)}&order=created_at.desc`,
    {
      method: "GET",
    },
  );
  const rows = await readSupabaseRestArray<ShareRow>(res, "读取分享列表失败");
  const readers = new Map(await Promise.all([...new Set(rows.map((row) => row.bucket_id))]
    .map(async (bucketId) => [bucketId, await createFolderAccessReader(req, ctx, bucketId)] as const)));
  const visibleRows = rows.filter((row) => {
    const collection = getShareCollectionItems(row);
    const keys = collection.length ? collection.map((item) => item.key) : [row.item_key];
    return keys.every(readers.get(row.bucket_id)!.isVisible);
  });
  const profiles = await listProfilesByUserIds(Array.from(new Set(rows.map((row) => row.user_id).filter(Boolean))));
  const profileMap = new Map(profiles.map((profile) => [profile.user_id, profile.display_name]));
  return visibleRows.map((row) => ({
    ...toShareView(row),
    createdByName: profileMap.get(row.user_id)?.trim() || "未知成员",
  }));
};

export type ShareUpdateInput = {
  passcodeEnabled?: boolean;
  settings?: ShareSettings;
  note?: string;
  extendDays?: 0 | 1 | 7 | 30;
  passcode?: string;
};

export const updateUserShare = async (
  ctx: AppAccessContext,
  shareId: string,
  input: ShareUpdateInput,
): Promise<ShareView> => {
  const id = String(shareId ?? "").trim();
  if (!id) throw new Error("缺少分享 ID");

  const findRes = await supabaseAdminRestFetch(
    `user_r2_shares?select=${SELECT_COLUMNS}&team_id=eq.${encodeFilter(ctx.team.id)}&id=eq.${encodeFilter(id)}&limit=1`,
    { method: "GET" },
  );
  const existingRows = await readSupabaseRestArray<ShareRow>(findRes, "读取分享信息失败");
  const existing = existingRows[0];
  if (!existing?.id) throw new Error("未找到分享记录");

  const patch: Record<string, unknown> = {};
  if (input.settings !== undefined) patch.share_settings = readShareSettings(input.settings);
  if (input.note !== undefined) patch.note = normalizeNote(input.note);
  if (input.extendDays !== undefined) {
    const extendDays = normalizeExpireDays(input.extendDays);
    if (extendDays === 0) {
      patch.expires_at = null;
    } else {
      const currentMs = existing.expires_at ? Date.parse(existing.expires_at) : NaN;
      const baseMs = Number.isFinite(currentMs) && currentMs > Date.now() ? currentMs : Date.now();
      patch.expires_at = new Date(baseMs + extendDays * 24 * 3600 * 1000).toISOString();
    }
  }

  if (input.passcodeEnabled === false) {
    patch.passcode_enabled = false;
    patch.passcode_salt = null;
    patch.passcode_hash = null;
  } else if (input.passcode !== undefined || (input.passcodeEnabled === true && !existing.passcode_enabled)) {
    const normalized = normalizePasscode(input.passcode ?? "");
    const check = validatePasscode(normalized);
    if (!check.ok) throw new Error(check.message);
    const salt = createPasscodeSalt();
    patch.passcode_enabled = true;
    patch.passcode_salt = salt;
    patch.passcode_hash = await hashPasscode(check.passcode, salt);
  }

  if (!Object.keys(patch).length) throw new Error("没有需要保存的修改");
  const updateRes = await supabaseAdminRestFetch(
    `user_r2_shares?team_id=eq.${encodeFilter(ctx.team.id)}&id=eq.${encodeFilter(id)}`,
    { method: "PATCH", body: patch, prefer: "return=representation" },
  );
  const updatedRows = await readSupabaseRestArray<ShareRow>(updateRes, "更新分享失败");
  const updated = updatedRows[0];
  if (!updated?.id) throw new Error("更新分享失败");
  return {
    ...toShareView(updated),
    createdByName: ctx.user.id === updated.user_id ? ctx.displayName : undefined,
  };
};

export const stopUserShare = async (ctx: AppAccessContext, shareId: string): Promise<ShareView> => {
  const id = String(shareId ?? "").trim();
  if (!id) throw new Error("缺少分享 ID");

  const res = await supabaseAdminRestFetch(
    `user_r2_shares?team_id=eq.${encodeFilter(ctx.team.id)}&id=eq.${encodeFilter(id)}`,
    {
      method: "PATCH",
      body: { is_active: false },
      prefer: "return=representation",
    },
  );
  const rows = await readSupabaseRestArray<ShareRow>(res, "停止分享失败");
  const row = rows[0];
  if (!row?.id) throw new Error("未找到分享记录");
  return toShareView(row);
};

export const getPublicShareMeta = async (shareCode: string): Promise<PublicShareMeta | null> => {
  const code = normalizeShareCode(shareCode);
  if (!code) return null;
  const rows = await readShareRowsByQuery(
    `user_r2_shares?select=${SELECT_COLUMNS}&share_code=eq.${encodeFilter(code)}&limit=1`,
  );
  const row = rows[0];
  if (!row?.id) return null;
  return await resolvePublicShareMeta(row);
};

export const getPublicShareRow = async (shareCode: string): Promise<ShareRow | null> => {
  const code = normalizeShareCode(shareCode);
  if (!code) return null;
  const rows = await readShareRowsByQuery(
    `user_r2_shares?select=${SELECT_COLUMNS}&share_code=eq.${encodeFilter(code)}&limit=1`,
  );
  return rows[0] ?? null;
};

export const verifySharePasscode = async (row: ShareRow, passcode: string) => {
  if (!row.passcode_enabled) return true;
  if (!row.passcode_salt || !row.passcode_hash) return false;
  const normalized = normalizePasscode(passcode);
  if (!normalized) return false;
  return await verifyPasscodeHash(normalized, row.passcode_salt, row.passcode_hash);
};

export const ensurePublicShareReady = (row: ShareRow) => {
  ensureShareActive(row);
  return toPublicMeta(row);
};

export const resolvePublicShareCredentials = async (row: ShareRow) => {
  return await resolveShareBucketCredentials(row);
};

const encodeRFC5987ValueChars = (value: string) =>
  encodeURIComponent(value)
    .replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/\*/g, "%2A");

const buildContentDisposition = (filename: string, kind: "attachment" | "inline") => {
  const safeFallback = filename.replace(/[\/\\"]/g, "_");
  const encoded = encodeRFC5987ValueChars(filename);
  return `${kind}; filename="${safeFallback}"; filename*=UTF-8''${encoded}`;
};

export const issueDownloadRedirectUrl = async (
  origin: string,
  creds: RouteTokenCredentials,
  key: string,
  filename: string,
  forceDownload = true,
  forceProxy = false,
): Promise<string> => {
  if (!forceProxy) {
    try {
      const contentDisposition = buildContentDisposition(filename || "download", forceDownload ? "attachment" : "inline");
      return await getPresignedObjectUrl({
        creds,
        key,
        method: "GET",
        expiresInSeconds: 24 * 3600,
        responseContentDisposition: contentDisposition,
      });
    } catch {
      // Fall through to proxy mode.
    }
  }

  const token = await issueRouteToken(
    {
      op: "object",
      publicShare: true,
      creds,
      key,
      download: forceDownload,
    },
    60 * 60,
  );
  const base = origin.replace(/\/$/, "");
  return `${base}/api/object?token=${encodeURIComponent(token)}${
    filename ? `&filename=${encodeURIComponent(filename)}` : ""
  }`;
};

export const normalizeShareFolderPath = (raw: string) => {
  const input = String(raw ?? "").trim();
  if (!input) return "";
  const normalized = input.replaceAll("\\", "/");
  const parts = normalized
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.some((p) => p === "." || p === "..")) {
    throw new Error("目录路径无效");
  }
  return parts.length ? `${parts.join("/")}/` : "";
};

export const resolveShareDownloadKey = (row: ShareRow, rawKey: string | null) => {
  const collection = getShareCollectionItems(row);
  if (collection.length) {
    const key = String(rawKey ?? "").trim();
    if (!key || key.endsWith("/")) throw new Error("不支持下载文件夹");
    const allowed = collection.some((item) => item.type === "file" ? key === item.key : key.startsWith(item.key));
    if (!allowed) throw new Error("下载路径超出分享范围");
    return key;
  }
  if (row.item_type === "file") return row.item_key;

  const key = String(rawKey ?? "").trim();
  if (!key) throw new Error("缺少文件路径参数");
  if (!key.startsWith(row.item_key)) throw new Error("下载路径超出分享范围");
  if (key.endsWith("/")) throw new Error("不支持下载文件夹");
  return key;
};

export const touchShareAccess = async (row: ShareRow) => {
  const nextCount = (Number(row.access_count ?? 0) || 0) + 1;
  const res = await supabaseAdminRestFetch(`user_r2_shares?id=eq.${encodeFilter(row.id)}`, {
    method: "PATCH",
    body: {
      access_count: nextCount,
      last_accessed_at: new Date().toISOString(),
    },
    prefer: "return=minimal",
  });
  if (!res.ok) {
    return;
  }
};

export const sanitizeShareFileName = (raw: string) => {
  const cleaned = String(raw ?? "").replaceAll("\n", " ").replaceAll("\r", " ").replaceAll('"', "'");
  const safe = cleaned.trim();
  return safe.slice(0, 180) || "download";
};
