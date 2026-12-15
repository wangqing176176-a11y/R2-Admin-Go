const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const code = ts.transpileModule(fs.readFileSync("lib/time-zone.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} };
new Function("exports", code)(mod.exports);
const { createTimeFormatters, validTimeZone, getTimeZoneOptions } = mod.exports;

test("time zone selection changes displayed dates and times without changing the instant", () => {
  const value = "2026-12-15T01:20:30Z";
  const shanghai = createTimeFormatters("zh-CN", "Asia/Shanghai");
  const losAngeles = createTimeFormatters("en", "America/Los_Angeles");
  assert.equal(shanghai.formatStandardDateTime(value), "2026-12-15 09:20:30");
  assert.equal(losAngeles.formatStandardDateTime(value), "2026-12-14 17:20:30");
  assert.equal(shanghai.messageTime.format(new Date(value)), "09:20");
  assert.equal(losAngeles.formatDateYmd(value), "2026/12/14");
  assert.equal(shanghai.formatDateYmd(undefined), "-");
  assert.equal(shanghai.formatTimeOnly("invalid"), "-");
});

test("summer time is resolved for the date being displayed", () => {
  const ny = createTimeFormatters("en", "America/New_York");
  assert.equal(ny.messageTime.format(new Date("2026-01-15T12:00:00Z")), "07:00");
  assert.equal(ny.messageTime.format(new Date("2026-07-15T12:00:00Z")), "08:00");
});

test("chat day grouping follows the selected zone across midnight and DST", () => {
  const la = createTimeFormatters("en", "America/Los_Angeles");
  const now = new Date("2026-03-09T07:10:00Z");
  assert.equal(la.formatMessageDateGroup("2026-03-09T06:30:00Z", now), "yesterday");
  assert.equal(la.formatMessageDateGroup("2026-03-09T07:00:00Z", now), "today");
  assert.equal(la.isSameLocalDate(new Date("2026-03-09T06:30:00Z"), now), false);
});

test("invalid preferences are rejected and zone options remain localized", () => {
  assert.equal(validTimeZone("Asia/Shanghai"), true);
  assert.equal(validTimeZone("UTC"), true);
  assert.equal(validTimeZone("not-a-zone"), false);
  assert.equal(validTimeZone(null), false);
  assert.equal(validTimeZone("system"), false);
  for (const locale of ["zh-CN", "zh-TW", "en", "ja", "de", "ru"]) {
    const options = getTimeZoneOptions(locale);
    assert.ok(options.some(option => option.value === "Asia/Shanghai"));
    assert.ok(options.some(option => option.value === "UTC"));
    assert.ok(options.every(option => validTimeZone(option.value) && option.label));
  }
});
