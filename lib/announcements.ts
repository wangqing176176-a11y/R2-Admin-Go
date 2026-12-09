import type { WorkspaceLocale } from "./workspace-i18n";
import type { AppRole } from "./access-control";

export const ANNOUNCEMENT_LOCALES: WorkspaceLocale[] = ["zh-CN", "en", "zh-TW", "ja", "de", "ru"];
export const ANNOUNCEMENT_SIZES = [12, 14, 16, 18, 24, 32] as const;
export const ANNOUNCEMENT_COLORS = ["inherit", "#2563eb", "#dc2626", "#16a34a", "#d97706", "#9333ea"] as const;
export const ANNOUNCEMENT_MAX_PRIORITY = 7;
export type AnnouncementRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; size?: number; color?: string };
export type AnnouncementBlock = { align: "left" | "center" | "right"; list?: "bullet" | "number"; runs: AnnouncementRun[] };
export type AnnouncementContent = { title: string; blocks: AnnouncementBlock[] };
export type AnnouncementConfig = {
  defaultLocale: WorkspaceLocale;
  contents: Partial<Record<WorkspaceLocale, AnnouncementContent>>;
  frequency: "login" | "once" | "daily";
  audience: "all" | "targeted";
  roles: AppRole[];
  userIds: string[];
  requireAcknowledgement: boolean;
  level: "info" | "important" | "warning";
  priority: number;
  startsAt: string | null;
  endsAt: string | null;
};
export type AnnouncementReceipt = { userId: string; revision: number; firstSeenAt: string; lastSeenAt: string; acknowledgedAt: string | null };
export type Announcement = { id: string; teamId: string; revision: number; status: "draft" | "published"; config: AnnouncementConfig; createdAt: string; updatedAt: string };
export type AnnouncementMember = { userId: string; displayName: string; email: string; role: AppRole; status: string };
export type AnnouncementFetcher = (input: string, init?: RequestInit) => Promise<Response>;
export const isAnnouncementId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const announcementText = (content?: AnnouncementContent) => content?.blocks.map((block) => block.runs.map((run) => run.text).join("")).join("\n") ?? "";
export const emptyAnnouncementContent = (): AnnouncementContent => ({ title: "", blocks: [{ align: "left", runs: [{ text: "" }] }] });
export const emptyAnnouncementConfig = (locale: WorkspaceLocale): AnnouncementConfig => ({
  defaultLocale: locale, contents: { [locale]: emptyAnnouncementContent() }, frequency: "once", audience: "all", roles: [], userIds: [],
  requireAcknowledgement: true, level: "info", priority: 0, startsAt: null, endsAt: null,
});
export function announcementContent(config: AnnouncementConfig, locale: WorkspaceLocale): AnnouncementContent {
  const localized = config.contents[locale];
  return localized?.title.trim() && announcementText(localized).trim() ? localized : config.contents[config.defaultLocale] ?? emptyAnnouncementContent();
}

function invalid(key = "validation"): never { throw new Error(`ann.error.${key}`); }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
export function normalizeAnnouncementConfig(value: unknown, publishing = false): AnnouncementConfig {
  const raw = object(value);
  if (!ANNOUNCEMENT_LOCALES.includes(raw.defaultLocale as WorkspaceLocale)) return invalid();
  if (!["login", "once", "daily"].includes(String(raw.frequency)) || !["all", "targeted"].includes(String(raw.audience)) || !["info", "important", "warning"].includes(String(raw.level))) return invalid();
  if (typeof raw.requireAcknowledgement !== "boolean" || !Number.isInteger(raw.priority) || Number(raw.priority) < 0 || Number(raw.priority) > 99) return invalid();
  if (!Array.isArray(raw.roles) || raw.roles.some((role) => !["super_admin", "admin", "member"].includes(String(role)))) return invalid();
  if (!Array.isArray(raw.userIds) || raw.userIds.length > 1000 || raw.userIds.some((id) => !isAnnouncementId(id))) return invalid();
  const roles = Array.from(new Set(raw.roles)) as AppRole[];
  const userIds = Array.from(new Set(raw.userIds)) as string[];
  if (publishing && raw.audience === "targeted" && !roles.length && !userIds.length) return invalid("audience");
  const date = (value: unknown) => {
    if (value === null || value === "") return null;
    if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return invalid("dates");
    return new Date(value).toISOString();
  };
  const startsAt = date(raw.startsAt), endsAt = date(raw.endsAt);
  if (startsAt && endsAt && startsAt >= endsAt) return invalid("dates");
  const contents: AnnouncementConfig["contents"] = {};
  const sourceContents = object(raw.contents);
  for (const locale of ANNOUNCEMENT_LOCALES) {
    if (!Object.hasOwn(sourceContents, locale)) continue;
    const content = object(sourceContents[locale]);
    if (typeof content.title !== "string" || content.title.length > 120 || !Array.isArray(content.blocks) || content.blocks.length > 200) return invalid("content");
    let total = 0, runCount = 0;
    const blocks = content.blocks.map((value): AnnouncementBlock => {
      const block = object(value);
      if (!["left", "center", "right"].includes(String(block.align)) || (block.list !== undefined && block.list !== "bullet" && block.list !== "number") || !Array.isArray(block.runs)) return invalid("content");
      const runs = block.runs.map((value): AnnouncementRun => {
        const run = object(value);
        if (typeof run.text !== "string" || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(run.text)) return invalid("content");
        total += run.text.length; runCount += 1;
        if (total > 20000 || runCount > 2000) return invalid("content");
        if (run.size !== undefined && !(ANNOUNCEMENT_SIZES as readonly unknown[]).includes(run.size)) return invalid("content");
        if (run.color !== undefined && !(ANNOUNCEMENT_COLORS as readonly unknown[]).includes(run.color)) return invalid("content");
        for (const mark of ["bold", "italic", "underline"] as const) if (run[mark] !== undefined && typeof run[mark] !== "boolean") return invalid("content");
        return { text: run.text, ...(run.bold ? { bold: true } : {}), ...(run.italic ? { italic: true } : {}), ...(run.underline ? { underline: true } : {}), ...(run.size ? { size: run.size as number } : {}), ...(run.color ? { color: run.color as string } : {}) };
      });
      return { align: block.align as AnnouncementBlock["align"], ...(block.list ? { list: block.list as "bullet" | "number" } : {}), runs };
    });
    contents[locale] = { title: content.title.trim(), blocks };
  }
  if (publishing && (!contents[raw.defaultLocale as WorkspaceLocale]?.title || !announcementText(contents[raw.defaultLocale as WorkspaceLocale]).trim())) return invalid("requiredContent");
  for (const content of Object.values(contents)) if (publishing && (content.title || announcementText(content).trim()) && (!content.title || !announcementText(content).trim())) return invalid("requiredContent");
  // Older stored tiers remain readable and fold into the lowest available tier.
  return { defaultLocale: raw.defaultLocale as WorkspaceLocale, contents, frequency: raw.frequency as AnnouncementConfig["frequency"], audience: raw.audience as AnnouncementConfig["audience"], roles: raw.audience === "all" ? [] : roles, userIds: raw.audience === "all" ? [] : userIds, requireAcknowledgement: raw.requireAcknowledgement, level: raw.level as AnnouncementConfig["level"], priority: Math.min(Number(raw.priority), ANNOUNCEMENT_MAX_PRIORITY), startsAt, endsAt };
}

export function matchesAnnouncementAudience(config: AnnouncementConfig, userId: string, role: AppRole) {
  return config.audience === "all" || config.roles.includes(role) || config.userIds.includes(userId);
}
export function isAnnouncementActive(announcement: Announcement, now = Date.now()) {
  return announcement.status === "published" && (!announcement.config.startsAt || Date.parse(announcement.config.startsAt) <= now) && (!announcement.config.endsAt || Date.parse(announcement.config.endsAt) > now);
}
function day(value: number, timeZone: string) {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value); }
  catch { return new Date(value).toISOString().slice(0, 10); }
}
export function shouldDisplayAnnouncement(announcement: Announcement, receipt?: AnnouncementReceipt, now = Date.now(), timeZone = "UTC") {
  if (!isAnnouncementActive(announcement, now)) return false;
  if (receipt?.revision !== announcement.revision) receipt = undefined;
  if (!receipt) return true;
  if (announcement.config.frequency === "login") return true;
  if (announcement.config.requireAcknowledgement && !receipt.acknowledgedAt) return true;
  if (announcement.config.frequency === "once") return false;
  return day(Date.parse(receipt.lastSeenAt), timeZone) !== day(now, timeZone);
}
