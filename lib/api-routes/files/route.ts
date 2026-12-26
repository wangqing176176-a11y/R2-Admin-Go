import { NextRequest, NextResponse } from "next/server";
import {
  getAppAccessContextFromRequest,
  requirePermission,
} from "@/lib/access-control";
import { createR2Bucket, getPresignedObjectUrl } from "@/lib/r2-s3";
import { issueRouteToken, readRouteToken, type PutRouteToken } from "@/lib/route-token";
import { resolveBucketCredentials } from "@/lib/user-buckets";
import { toChineseErrorMessage } from "@/lib/error-zh";
import {
  assertFolderUnlockedForPath,
  createFolderAccessReader,
} from "@/lib/folder-locks";
import {
  isRecycleHiddenKey,
  listFavoriteKeySet,
  moveItemsToRecycle,
} from "@/lib/file-marks";
import { writeAuditLog } from "@/lib/audit-logs";
import { assertFolderRouteAccess, folderRouteAccessFor, setFolderRouteSession } from "@/lib/folder-route-access";

export const runtime = "edge";
const FOLDER_STATS_SCAN_OBJECT_LIMIT = 100_000;
const FOLDER_STATS_SCAN_PAGE_LIMIT = 120;

const toStatus = (error: unknown) => {
  const status = Number((error as { status?: unknown })?.status ?? NaN);
  return Number.isFinite(status) && status >= 100 ? status : 500;
};

const toMessage = (error: unknown) => toChineseErrorMessage(error, "请求失败，请稍后重试。");

const json = (status: number, obj: unknown) => NextResponse.json(obj, { status });

const resolveBucket = async (req: NextRequest, bucketId: string) => {
  const ctx = await getAppAccessContextFromRequest(req);
  return {
    ctx,
    resolved: await resolveBucketCredentials(ctx, bucketId),
  };
};

const normalizeIsoTime = (value: unknown) => {
  if (typeof value !== "string" || !value) return undefined;
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return undefined;
  return new Date(t).toISOString();
};

const readObjectSize = (value: unknown) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
};

const collectFolderStatsForLevel = async (
  bucket: ReturnType<typeof createR2Bucket>,
  prefix: string,
  canRead: (key: string) => boolean,
) => {
  const stats = new Map<string, { size: number; lastModified?: string }>();
  let cursor: string | undefined;
  let scanned = 0;

  for (let page = 0; page < FOLDER_STATS_SCAN_PAGE_LIMIT; page += 1) {
    const pageRes = await bucket.list({ prefix, cursor, limit: 1000 });
    for (const obj of pageRes.objects ?? []) {
      const key = typeof obj?.key === "string" ? obj.key : "";
      if (!key || !key.startsWith(prefix)) continue;
      if (!canRead(key)) continue;

      const rest = key.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (!rest || slash <= 0) continue;

      const topFolderName = rest.slice(0, slash);
      const folderKey = `${prefix}${topFolderName}/`;
      const size = readObjectSize(obj?.size);
      const uploaded = normalizeIsoTime(obj?.uploaded);
      const prev = stats.get(folderKey) ?? { size: 0 };
      prev.size += size;
      if (uploaded && (!prev.lastModified || uploaded > prev.lastModified)) {
        prev.lastModified = uploaded;
      }
      stats.set(folderKey, prev);

      scanned += 1;
      if (scanned >= FOLDER_STATS_SCAN_OBJECT_LIMIT) break;
    }
    if (scanned >= FOLDER_STATS_SCAN_OBJECT_LIMIT) break;
    if (!pageRes.truncated || !pageRes.cursor) break;
    cursor = pageRes.cursor;
  }

  return stats;
};

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    requirePermission(ctx, "object.list", "你没有浏览文件的权限");

    const { searchParams } = new URL(req.url);
    const bucketId = searchParams.get("bucket");
    const prefix = searchParams.get("prefix") || "";
    const foldersOnly = searchParams.get("foldersOnly") === "1";
    const includeFolderStats =
      searchParams.get("folderStats") === "1" || searchParams.get("includeFolderStats") === "1";

    if (!bucketId) return json(400, { error: "缺少存储桶参数" });

    const [{ creds }, access, favoriteKeys] = await Promise.all([
      resolveBucketCredentials(ctx, bucketId),
      createFolderAccessReader(req, ctx, bucketId),
      foldersOnly ? new Set<string>() : listFavoriteKeySet(ctx, bucketId),
    ]);
    const currentLock = access.assert(prefix);

    const bucket = createR2Bucket(creds);
    // A directory can contain more than R2's default 1,000 entries. Merge every
    // page so the "all files" view and conflict markers are actually complete.
    const listed = { objects: [] as Array<{ key: string; size?: number; uploaded?: string }>, delimitedPrefixes: [] as string[] };
    let listCursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, delimiter: "/", cursor: listCursor, limit: 1000 });
      const objects = page.objects ?? [];
      listed.objects.push(...(foldersOnly ? objects.filter(object => object.key.endsWith("/")) : objects));
      listed.delimitedPrefixes.push(...(page.delimitedPrefixes ?? []));
      listCursor = page.truncated ? page.cursor : undefined;
    } while (listCursor);
    // Recursive folder stats are expensive on large prefixes. Keep list loading fast by default
    // and only enable deep scanning when explicitly requested.
    const folderStats = !foldersOnly && includeFolderStats ? await collectFolderStatsForLevel(bucket, prefix, (key) => access.decision(key) === "allow") : new Map<string, { size: number; lastModified?: string }>();
    const folderPlaceholderMeta = new Map<string, { size?: number; lastModified?: string }>();
    for (const o of listed.objects ?? []) {
      const k = typeof o?.key === "string" ? (o.key as string) : "";
      if (isRecycleHiddenKey(k)) continue;
      if (!k || !k.endsWith("/")) continue;
      folderPlaceholderMeta.set(k, {
        size: Number.isFinite(Number(o.size)) ? Number(o.size) : undefined,
        lastModified: normalizeIsoTime(o.uploaded),
      });
    }

    const folders = (listed.delimitedPrefixes ?? [])
      .filter((p: string) => !isRecycleHiddenKey(p) && access.isVisible(p))
      .map((p: string) => {
      const stats = folderStats.get(p);
      const placeholder = folderPlaceholderMeta.get(p);
      const protection = access.describe(p);
      return {
        name: p.replace(prefix, "").replace(/\/$/, ""),
        key: p,
        type: "folder" as const,
        ...protection,
        size: protection.unlocked ? stats?.size ?? placeholder?.size : undefined,
        lastModified: protection.unlocked ? stats?.lastModified ?? placeholder?.lastModified : undefined,
        isFavorite: favoriteKeys.has(p),
      };
    });

    const folderKeys = new Set<string>(
      (listed.delimitedPrefixes ?? []).filter((p: string) => !isRecycleHiddenKey(p)),
    );
    const files = foldersOnly ? [] : (listed.objects ?? [])
      .filter((o) => {
        const key = typeof o.key === "string" ? o.key : "";
        if (!key || isRecycleHiddenKey(key) || access.decision(key) !== "allow") return false;
        return !(key.endsWith("/") && Number(o.size ?? 0) === 0);
      })
      .map((o) => ({
        name: String(o.key).replace(prefix, ""),
        key: o.key,
        size: o.size,
        lastModified: o.uploaded,
        type: "file" as const,
        ...access.describe(String(o.key)),
        isFavorite: favoriteKeys.has(String(o.key)),
      }));

    for (const o of listed.objects ?? []) {
      const k = typeof o?.key === "string" ? (o.key as string) : "";
      const size = Number(o?.size ?? 0);
      if (isRecycleHiddenKey(k)) continue;
      if (!k || !k.startsWith(prefix) || !k.endsWith("/") || size !== 0) continue;
      if (!access.isVisible(k)) continue;
      const rest = k.slice(prefix.length);
      if (!rest) continue;
      const inner = rest.endsWith("/") ? rest.slice(0, -1) : rest;
      if (!inner || inner.includes("/")) continue;
      if (!folderKeys.has(k)) {
        folderKeys.add(k);
        const stats = folderStats.get(k);
        const uploaded = normalizeIsoTime(o.uploaded);
        const protection = access.describe(k);
        folders.push({
          name: inner,
          key: k,
          type: "folder" as const,
          ...protection,
          size: protection.unlocked ? stats?.size ?? (Number.isFinite(size) ? size : undefined) : undefined,
          lastModified: protection.unlocked ? stats?.lastModified ?? uploaded : undefined,
          isFavorite: favoriteKeys.has(k),
        });
      }
    }

    if (foldersOnly) {
      return NextResponse.json({ items: folders }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const items = [...folders, ...files];
    const nameCounts = new Map<string, number>();
    for (const item of items) {
      const comparable = item.name.normalize("NFKC").trim().toLocaleLowerCase("und");
      nameCounts.set(comparable, (nameCounts.get(comparable) ?? 0) + 1);
    }

    return NextResponse.json({
      items: items.map((item) => ({
        ...item,
        hasNameConflict: (nameCounts.get(item.name.normalize("NFKC").trim().toLocaleLowerCase("und")) ?? 0) > 1,
      })),
      lockContext: currentLock
        ? {
            currentPrefixLocked: true,
            prefix: currentLock.prefix,
            hint: currentLock.hint ?? null,
          }
        : {
            currentPrefixLocked: false,
          },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error: unknown) {
    const lock = (error as { folderLock?: unknown })?.folderLock;
    return json(toStatus(error), {
      error: toMessage(error),
      ...(lock && typeof lock === "object" ? { lock } : {}),
    });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    requirePermission(ctx, "object.delete", "你没有删除文件的权限");

    const { searchParams } = new URL(req.url);
    const bucketId = searchParams.get("bucket");
    const key = searchParams.get("key");

    if (!bucketId || !key) return json(400, { error: "请求参数不完整" });
    await assertFolderUnlockedForPath(req, ctx, bucketId, key);

    const moved = await moveItemsToRecycle(ctx, bucketId, [{ key }]);
    for (const item of moved) {
      await writeAuditLog(ctx, {
        bucketId,
        action: "move_to_recycle",
        itemType: item.type,
        itemKey: item.key,
        itemName: item.name,
        summary: `${ctx.displayName} 将「${item.name}」移入回收站`,
      });
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const lock = (error as { folderLock?: unknown })?.folderLock;
    return json(toStatus(error), { error: toMessage(error), ...(lock && typeof lock === "object" ? { lock } : {}) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAppAccessContextFromRequest(req);
    const body = (await req.json()) as {
      action?: "check_conflicts";
      bucket?: string;
      keys?: string[];
      key?: string;
      purpose?: string;
      conflictPolicy?: "reject" | "replace";
    };
    const { bucket, key, purpose, conflictPolicy } = body;
    if (body.action === "check_conflicts") {
      if (!bucket || !Array.isArray(body.keys)) return json(400, { error: "请求参数不完整" });
      requirePermission(ctx, "object.upload", "你没有上传文件的权限");
      const keys = Array.from(new Set(body.keys.map((item) => String(item ?? "").trim()).filter(Boolean)));
      if (!keys.length || keys.length > 50) return json(400, { error: "单次最多检查 50 个上传文件" });

      const access = await createFolderAccessReader(req, ctx, bucket);
      for (const itemKey of keys) access.assert(itemKey);
      const { creds } = await resolveBucketCredentials(ctx, bucket);
      const storageBucket = createR2Bucket(creds);
      const conflicts: string[] = [];
      let nextIndex = 0;
      const worker = async () => {
        for (;;) {
          const index = nextIndex++;
          if (index >= keys.length) return;
          const itemKey = keys[index];
          if (await storageBucket.head(itemKey)) conflicts.push(itemKey);
        }
      };
      await Promise.all(Array.from({ length: Math.min(8, keys.length) }, worker));
      return NextResponse.json({ conflicts });
    }
    if (!bucket || !key) return json(400, { error: "请求参数不完整" });
    const isOnlineEditor = purpose === "online_editor";
    if (isOnlineEditor) {
      requirePermission(ctx, "object.read", "你没有读取文件的权限");
      requirePermission(ctx, "preview.online", "你没有在线预览权限");
      requirePermission(ctx, "editor.online.save", "你没有在线编辑保存权限");
    } else {
      requirePermission(ctx, "object.upload", "你没有上传文件的权限");
    }
    const lock = await assertFolderUnlockedForPath(req, ctx, bucket, key);

    const { creds } = await resolveBucketCredentials(ctx, bucket);
    const storageBucket = createR2Bucket(creds);
    const existing = await storageBucket.head(key);
    if (isOnlineEditor) {
      if (!existing) return json(404, { error: "源文件不存在或已被删除" });
    } else if (existing) {
      if (conflictPolicy !== "replace") {
        return json(409, {
          error: "目标位置已存在同名文件，系统已阻止覆盖。请重新选择“保留两个”或“替换原文件”。",
          conflict: true,
        });
      }
      requirePermission(ctx, "object.delete", "替换同名文件需要删除文件权限");
      const moved = await moveItemsToRecycle(ctx, bucket, [{ key, type: "file", size: existing.size }]);
      for (const item of moved) {
        await writeAuditLog(ctx, {
          bucketId: bucket,
          action: "move_to_recycle",
          itemType: "file",
          itemKey: item.key,
          itemName: item.name,
          summary: `${ctx.displayName} 替换同名文件前将旧版「${item.name}」移入回收站`,
        });
      }
    }
    const ifNoneMatch = isOnlineEditor ? undefined : "*";
    let directUrl = "";
    try {
      if (lock) throw new Error("Protected uploads use the authenticated proxy");
      directUrl = await getPresignedObjectUrl({
        creds,
        ...(ifNoneMatch ? { headers: { "if-none-match": ifNoneMatch } } : {}),
        key,
        method: "PUT",
        expiresInSeconds: 15 * 60,
      });
    } catch {
      // Keep proxy fallback URL below.
    }

    const token = await issueRouteToken(
      {
        op: "put",
        creds,
        ...(ifNoneMatch ? { ifNoneMatch } : {}),
        key,
        permission: isOnlineEditor ? "editor.online.save" : "object.upload",
        ...(lock ? { folderAccess: folderRouteAccessFor(ctx, bucket) } : {}),
      },
      15 * 60,
    );

    const proxyUrl = `/api/files?token=${encodeURIComponent(token)}`;
    await writeAuditLog(ctx, {
      bucketId: bucket,
      action: "upload",
      itemType: "file",
      itemKey: key,
      itemName: key.split("/").pop() || key,
      summary: isOnlineEditor
        ? `${ctx.displayName} 在线编辑并保存「${key}」`
        : `${ctx.displayName} 上传「${key}」`,
    });
    const res = NextResponse.json({
      url: directUrl || proxyUrl,
      proxyUrl,
      isDirect: Boolean(directUrl),
      uploadHeaders: ifNoneMatch ? { "If-None-Match": ifNoneMatch } : {},
    });
    if (lock) await setFolderRouteSession(res, ctx);
    return res;
  } catch (error: unknown) {
    const lock = (error as { folderLock?: unknown })?.folderLock;
    return json(toStatus(error), { error: toMessage(error), ...(lock && typeof lock === "object" ? { lock } : {}) });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    let creds: PutRouteToken["creds"];
    let ifNoneMatch: string | undefined;
    let key: string;

    if (token) {
      const payload = await readRouteToken<PutRouteToken>(token, "put");
      if (payload.folderAccess) {
        await assertFolderRouteAccess(req, payload.folderAccess, payload.key, payload.permission ?? "object.upload");
      }
      creds = payload.creds;
      ifNoneMatch = payload.ifNoneMatch;
      key = payload.key;
    } else {
      const bucketId = searchParams.get("bucket");
      const keyFromQuery = searchParams.get("key");
      if (!bucketId || !keyFromQuery) return new Response(JSON.stringify({ error: "请求参数不完整" }), { status: 400 });

      const { ctx, resolved } = await resolveBucket(req, bucketId);
      requirePermission(ctx, "object.upload", "你没有上传文件的权限");
      await assertFolderUnlockedForPath(req, ctx, bucketId, keyFromQuery);
      creds = resolved.creds;
      ifNoneMatch = "*";
      key = keyFromQuery;
    }

    const bucket = createR2Bucket(creds);
    const contentType = req.headers.get("content-type") || undefined;
    const result = await bucket.put(key, req.body, {
      ...(ifNoneMatch ? { ifNoneMatch } : {}),
      httpMetadata: contentType ? { contentType } : undefined,
    });

    const headers = new Headers();
    if (result?.etag) headers.set("ETag", result.etag);
    return new Response(null, { status: 200, headers });
  } catch (error: unknown) {
    const lock = (error as { folderLock?: unknown })?.folderLock;
    return new Response(JSON.stringify({ error: toMessage(error), ...(lock && typeof lock === "object" ? { lock } : {}) }), {
      status: toStatus(error),
      headers: { "Content-Type": "application/json" },
    });
  }
}
