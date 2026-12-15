export const TIME_ZONE_STORE_KEY = "r2_admin_time_zone_v1";

export function validTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value === "system") return false;
  try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return true; } catch { return false; }
}

const zoneOptions = new Map<string, { value: string; label: string }[]>();
export function getTimeZoneOptions(locale: string) {
  if (zoneOptions.has(locale)) return zoneOptions.get(locale)!;
  const fallback = ["Asia/Shanghai", "Asia/Hong_Kong", "Asia/Taipei", "Asia/Tokyo", "Asia/Singapore", "Asia/Kolkata", "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Moscow", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Australia/Sydney", "Pacific/Auckland"];
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : fallback;
  const options = Array.from(new Set(["UTC", ...fallback, ...zones])).filter(validTimeZone).map(zone => {
    const name = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(new Date())
      .find(part => part.type === "timeZoneName")?.value || zone;
    return { value: zone, label: zone === "UTC" ? "UTC" : `${name} · ${zone}` };
  });
  zoneOptions.set(locale, options);
  return options;
}

export function createTimeFormatters(locale: string, timeZone?: string) {
  const dateParts = new Intl.DateTimeFormat("en-GB", {timeZone, calendar:"gregory", numberingSystem:"latn", year:"numeric", month:"2-digit", day:"2-digit"});
  const time = new Intl.DateTimeFormat("en-GB", {timeZone, hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23"});
  const messageTime = new Intl.DateTimeFormat("en-GB", {timeZone, hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
  const full = new Intl.DateTimeFormat(locale, {timeZone, dateStyle:"medium", timeStyle:"short", hourCycle:"h23"});
  const parse = (value?: string | null) => {
    const date = value ? new Date(value) : null;
    return date && Number.isFinite(date.getTime()) ? date : null;
  };
  const parts = (date: Date) => Object.fromEntries(dateParts.formatToParts(date).map(p=>[p.type,p.value]));
  const dayKey = (date: Date) => { const p = parts(date); return `${p.year}-${p.month}-${p.day}`; };
  const dayIndex = (date: Date) => { const p=parts(date); return Date.UTC(Number(p.year), Number(p.month)-1, Number(p.day))/86400000; };
  const formatDateOnly = (value?: string | null) => { const date=parse(value); return date ? dayKey(date) : "-"; };
  const formatTimeOnly = (value?: string | null) => { const date=parse(value); return date ? time.format(date) : "-"; };
  const standard = (value?: string | null, minute=false) => {
    const date=parse(value);
    return date ? `${dayKey(date)} ${minute ? messageTime.format(date) : time.format(date)}` : "-";
  };
  const relative = (value?: string | null, now=new Date(), displayLocale=locale, group=false) => {
    const date=parse(value); if(!date) return "";
    const days=dayIndex(now)-dayIndex(date);
    if(days===0) return group ? new Intl.RelativeTimeFormat(displayLocale,{numeric:"auto"}).format(0,"day") : messageTime.format(date);
    if(days===1) return new Intl.RelativeTimeFormat(displayLocale,{numeric:"auto"}).format(-1,"day");
    return new Intl.DateTimeFormat(displayLocale,{timeZone,year:group || parts(date).year!==parts(now).year?"numeric":undefined,month:"short",day:"numeric"}).format(date);
  };
  return {
    formatDateOnly, formatDateYmd: (value?: string | null) => formatDateOnly(value) === "-" ? "-" : formatDateOnly(value).replaceAll("-", "/"),
    formatTimeOnly,
    formatDateTime: (value?: string | null) => {const date=parse(value);return date?new Intl.DateTimeFormat(locale,{timeZone,dateStyle:"medium",timeStyle:"medium"}).format(date):"-";},
    formatStandardDateTime: (value?: string | null) => standard(value),
    formatStandardDateTimeMinute: (value?: string | null) => standard(value,true),
    isSameLocalDate: (left:Date,right:Date) => dayKey(left)===dayKey(right),
    messageTime, messageDateTime: full,
    formatConversationListTime: (value?:string|null, now=new Date(), displayLocale=locale) => relative(value,now,displayLocale),
    formatMessageDateGroup: (value?:string|null, now=new Date(), displayLocale=locale) => relative(value,now,displayLocale,true),
  };
}
