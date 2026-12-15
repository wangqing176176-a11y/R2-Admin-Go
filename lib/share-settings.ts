export type ShareAccess = "preview" | "both" | "download";

export type ShareSettings = {
  access: ShareAccess;
  showSharer: boolean;
  showTeam: boolean;
  showCreatedAt: boolean;
  showNote: boolean;
};

export const DEFAULT_SHARE_SETTINGS: ShareSettings = {
  access: "both",
  showSharer: true,
  showTeam: true,
  showCreatedAt: false,
  showNote: false,
};

export function readShareSettings(value: unknown): ShareSettings {
  if (value === undefined) return DEFAULT_SHARE_SETTINGS;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("分享设置无效");
  const row = value as Record<string, unknown>;
  const { access, showSharer, showTeam, showCreatedAt, showNote } = row;
  if ((access !== "both" && access !== "preview" && access !== "download") ||
    typeof showSharer !== "boolean" || typeof showTeam !== "boolean" ||
    typeof showCreatedAt !== "boolean" || typeof showNote !== "boolean") {
    throw new Error("分享设置无效");
  }
  return { access, showSharer, showTeam, showCreatedAt, showNote };
}

export const sameShareSettings = (a: ShareSettings, b: ShareSettings) =>
  a.access === b.access && a.showSharer === b.showSharer && a.showTeam === b.showTeam &&
  a.showCreatedAt === b.showCreatedAt && a.showNote === b.showNote;
