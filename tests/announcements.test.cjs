const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { NextRequest } = require("next/server");

function loader(mocks = {}) {
  const cache = new Map();
  function load(name) {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (!name.startsWith("@/")) return require(name);
    const base = path.resolve(__dirname, "..", name.slice(2));
    const filename = fs.existsSync(base + ".ts") ? base + ".ts" : base + ".tsx";
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = new Module(filename, module); cache.set(filename, mod);
    mod.filename = filename; mod.paths = module.paths; mod.require = load;
    mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
    return mod.exports;
  }
  return load;
}
const load = loader();
const model = load("@/lib/announcements");
const translations = load("@/lib/announcement-i18n");
const userId = "11111111-1111-4111-8111-111111111111", otherUser = "22222222-2222-4222-8222-222222222222";
const teamId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", otherTeam = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
function config(extra = {}) {
  return { ...model.emptyAnnouncementConfig("zh-CN"), contents: { "zh-CN": { title: "团队公告", blocks: [{ align: "left", runs: [{ text: "欢迎加入团队", bold: true, size: 24 }] }] } }, ...extra };
}
function announcement(extra = {}) { return { id, teamId, revision: 1, status: "published", config: config(), createdAt: "2026-12-09T01:00:00Z", updatedAt: "2026-12-09T01:00:00Z", ...extra }; }
function seen(extra = {}) { return { userId, revision: 1, firstSeenAt: "2026-12-08T23:00:00Z", lastSeenAt: "2026-12-08T23:00:00Z", acknowledgedAt: null, ...extra }; }
function row(item) { return { id: item.id, team_id: item.teamId, revision: item.revision, status: item.status, config: item.config, created_at: item.createdAt, updated_at: item.updatedAt }; }

test("announcement documents preserve supported formatting and discard executable attributes", () => {
  const input = config();
  input.contents["zh-CN"].blocks[0].runs[0].onClick = "steal()";
  input.contents["zh-CN"].blocks[0].runs[0].html = "<script>steal()</script>";
  const normalized = model.normalizeAnnouncementConfig(input, true);
  assert.deepEqual(normalized.contents["zh-CN"].blocks[0].runs[0], { text: "欢迎加入团队", bold: true, size: 24 });
  const Body = load("@/components/announcements/AnnouncementBody").default;
  const markup = renderToStaticMarkup(React.createElement(Body, { blocks: [{ align: "center", runs: [{ text: '<img src=x onerror="steal()">', bold: true, size: 24 }] }] }));
  assert.ok(markup.includes("&lt;img"));
  assert.ok(!markup.includes("<img"));
  assert.match(markup, /font-weight:700/);
  assert.match(markup, /font-size:24px/);
  assert.match(markup, /text-align:center/);
  const invalidSize = config(); invalidSize.contents["zh-CN"].blocks[0].runs[0].size = 9999;
  assert.throws(() => model.normalizeAnnouncementConfig(invalidSize), /ann.error.content/);
  const invalidColor = config(); invalidColor.contents["zh-CN"].blocks[0].runs[0].color = "url(javascript:evil)";
  assert.throws(() => model.normalizeAnnouncementConfig(invalidColor), /ann.error.content/);
});

test("publishing validates content, lengths, targeting and schedule, while drafts may be empty", () => {
  assert.doesNotThrow(() => model.normalizeAnnouncementConfig(model.emptyAnnouncementConfig("en")));
  assert.throws(() => model.normalizeAnnouncementConfig(model.emptyAnnouncementConfig("en"), true), /requiredContent/);
  assert.throws(() => model.normalizeAnnouncementConfig(config({ audience: "targeted" }), true), /audience/);
  assert.throws(() => model.normalizeAnnouncementConfig(config({ startsAt: "2026-12-10T00:00:00Z", endsAt: "2026-12-09T00:00:00Z" }), true), /dates/);
  assert.throws(() => model.normalizeAnnouncementConfig(config({ contents: { "zh-CN": { title: "标题", blocks: [{ align: "left", runs: [{ text: "a".repeat(20001) }] }] } } }), true), /content/);
  assert.throws(() => model.normalizeAnnouncementConfig(config({ contents: { ...config().contents, en: { title: "Incomplete translation", blocks: [] } } }), true), /requiredContent/);
  assert.throws(() => model.normalizeAnnouncementConfig(config({ roles: ["owner"] })), /validation/);
  assert.deepEqual(model.normalizeAnnouncementConfig(config({ audience: "all", roles: ["admin"], userIds: [otherUser] })).userIds, []);
});

test("audiences match either selected roles or selected users and language fallback preserves authored text", () => {
  const targeted = config({ audience: "targeted", roles: ["admin"], userIds: [otherUser] });
  assert.equal(model.matchesAnnouncementAudience(targeted, userId, "member"), false);
  assert.equal(model.matchesAnnouncementAudience(targeted, userId, "admin"), true);
  assert.equal(model.matchesAnnouncementAudience(targeted, otherUser, "member"), true);
  assert.equal(model.announcementContent(targeted, "de").title, "团队公告");
  targeted.contents.en = { title: "Team news", blocks: [{ align: "left", runs: [{ text: "Welcome, 王庆" }] }] };
  assert.equal(model.announcementContent(targeted, "en").title, "Team news");
  assert.equal(model.announcementContent(targeted, "ja").title, "团队公告");
});

test("display rules handle acknowledgement, republished revisions, time windows and local midnight", () => {
  const now = Date.parse("2026-12-09T01:00:00Z");
  assert.equal(model.shouldDisplayAnnouncement(announcement(), undefined, now), true);
  assert.equal(model.shouldDisplayAnnouncement(announcement(), seen(), now), true);
  assert.equal(model.shouldDisplayAnnouncement(announcement(), seen({ acknowledgedAt: "2026-12-08T23:00:00Z" }), now), false);
  assert.equal(model.shouldDisplayAnnouncement(announcement({ revision: 2 }), seen({ acknowledgedAt: "2026-12-08T23:00:00Z" }), now), true);
  assert.equal(model.shouldDisplayAnnouncement(announcement({ config: config({ requireAcknowledgement: false }) }), seen(), now), false);
  assert.equal(model.shouldDisplayAnnouncement(announcement({ config: config({ frequency: "login" }) }), seen({ acknowledgedAt: "2026-12-08T23:00:00Z" }), now), true);
  const daily = announcement({ config: config({ frequency: "daily", requireAcknowledgement: false }) });
  assert.equal(model.shouldDisplayAnnouncement(daily, seen(), now, "Asia/Shanghai"), false);
  assert.equal(model.shouldDisplayAnnouncement(daily, seen(), now, "UTC"), true);
  assert.equal(model.shouldDisplayAnnouncement(announcement({ status: "draft" }), undefined, now), false);
  assert.equal(model.shouldDisplayAnnouncement(announcement({ config: config({ startsAt: "2026-12-10T00:00:00Z" }) }), undefined, now), false);
  assert.equal(model.shouldDisplayAnnouncement(announcement({ config: config({ endsAt: "2026-12-08T00:00:00Z" }) }), undefined, now), false);
});

function fixture(items = [announcement()], overrides = {}) {
  let context = { token: `e30.${btoa(JSON.stringify({ session_id: "stable-login-session" }))}.signature`, user: { id: userId }, team: { id: teamId }, role: "admin", permissions: new Set(["team.member.manage"]), status: "active", ...overrides };
  let rows = items.map(row), receipts = [], unavailable = false, calls = [];
  const members = [{ user_id: userId, role: "admin", status: "active" }, { user_id: otherUser, role: "member", status: "active" }];
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
  const rest = async (query, options = {}) => {
    calls.push({ query, options });
    if (unavailable) return json({ code: "42P01" }, 404);
    const url = new URL(query, "https://database.test/");
    const filter = (key) => url.searchParams.get(key)?.replace(/^eq\./, "");
    const match = (item) => (!filter("team_id") || item.team_id === filter("team_id")) && (!filter("id") || item.id === filter("id")) && (!filter("revision") || item.revision === Number(filter("revision"))) && (!filter("status") || item.status === filter("status"));
    if (url.pathname === "/app_announcements") {
      if (options.method === "POST") { const item = { ...row(announcement()), ...options.body }; rows.push(item); return json([item], 201); }
      if (options.method === "PATCH") { const matches = rows.filter(match); for (const item of matches) Object.assign(item, options.body); return json(matches); }
      if (options.method === "DELETE") { const matches = rows.filter(match); rows = rows.filter((item) => !matches.includes(item)); return json(matches); }
      return json(rows.filter(match).slice(0, Number(url.searchParams.get("limit") || 1000)));
    }
    if (url.pathname === "/app_announcement_receipts") {
      return json(receipts.filter((item) => item.team_id === filter("team_id") && (!filter("user_id") || item.user_id === filter("user_id")) && (!filter("announcement_id") || item.announcement_id === filter("announcement_id")) && (!filter("revision") || item.revision === Number(filter("revision")))));
    }
    if (url.pathname === "/rpc/record_announcement_receipt") {
      const body = options.body;
      if (!rows.some((item) => item.id === body.p_announcement_id && item.team_id === body.p_team_id && item.revision === body.p_revision && item.status === "published")) return json(false);
      let receipt = receipts.find((item) => item.announcement_id === body.p_announcement_id && item.user_id === body.p_user_id && item.revision === body.p_revision);
      if (!receipt) { receipt = { announcement_id: body.p_announcement_id, team_id: body.p_team_id, user_id: body.p_user_id, revision: body.p_revision, first_seen_at: new Date().toISOString(), last_seen_at: new Date().toISOString(), acknowledged_at: null }; receipts.push(receipt); }
      receipt.last_seen_at = new Date().toISOString();
      if (body.p_acknowledge && !receipt.acknowledged_at) receipt.acknowledged_at = new Date().toISOString();
      return json(true);
    }
    throw Error(`Unexpected query: ${query}`);
  };
  const route = loader({ "@/lib/access-control": {
    getAppAccessContextFromRequest: async () => context,
    listTeamMembersByTeamId: async (id) => id === teamId ? members : [],
    requirePermission: (ctx, permission, message) => { if (!ctx.permissions.has(permission)) throw Object.assign(new Error(message), { status: 403 }); },
  }, "@/lib/supabase": { supabaseAdminRestFetch: rest } })("@/lib/api-routes/announcements/route");
  return { request(method, body, query = "") { return route[method](new NextRequest(`https://app.test/api/announcements${query}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })); }, rows: () => rows, receipts: () => receipts, calls, members, setContext: (next) => { context = { ...context, ...next }; }, unavailable: () => { unavailable = true; } };
}

test("login feed excludes foreign teams, drafts and non-targeted members", async () => {
  const foreign = announcement({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", teamId: otherTeam });
  const draft = announcement({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", status: "draft" });
  const privateItem = announcement({ id: "ffffffff-ffff-4fff-8fff-ffffffffffff", config: config({ audience: "targeted", userIds: [otherUser] }) });
  const app = fixture([announcement(), foreign, draft, privateItem]);
  const response = await app.request("GET");
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.announcements.map((item) => item.id), [id]);
  assert.equal(data.sessionId, "stable-login-session");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("ordinary members can receive but cannot list, create, edit, delete or inspect reading records", async () => {
  const app = fixture([announcement()], { role: "member", permissions: new Set() });
  assert.equal((await app.request("GET")).status, 200);
  assert.equal((await app.request("GET", null, "?manage=1")).status, 403);
  assert.equal((await app.request("GET", null, `?receipts=${id}`)).status, 403);
  for (const method of ["POST", "PATCH", "DELETE"]) assert.equal((await app.request(method, { id, expectedRevision: 1, status: "published", config: config() })).status, 403);
  assert.equal(app.calls.some((call) => call.options.method === "PATCH"), false);
});

test("management cannot mutate another team's notice or target foreign or disabled users", async () => {
  const app = fixture([announcement({ teamId: otherTeam })]);
  assert.equal((await app.request("PATCH", { id, expectedRevision: 1, status: "published", config: config() })).status, 409);
  assert.equal((await app.request("DELETE", { id, expectedRevision: 1 })).status, 409);
  assert.equal(app.rows().length, 1);
  const foreignUser = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const body = { status: "published", config: config({ audience: "targeted", userIds: [foreignUser] }) };
  assert.equal((await app.request("POST", body)).status, 400);
  app.members[1].status = "disabled";
  body.config.userIds = [otherUser];
  assert.equal((await app.request("POST", body)).status, 400);
  assert.equal(app.rows().length, 1);
});

test("creation binds the server's team and owner; updates use optimistic version checks", async () => {
  const app = fixture([]);
  let response = await app.request("POST", { teamId: otherTeam, createdBy: otherUser, status: "published", config: config() });
  assert.equal(response.status, 201);
  assert.equal(app.rows()[0].team_id, teamId);
  assert.equal(app.rows()[0].created_by, userId);
  response = await app.request("PATCH", { id, expectedRevision: 1, status: "published", config: config({ priority: 5 }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).announcement.revision, 2);
  response = await app.request("PATCH", { id, expectedRevision: 1, status: "published", config: config({ priority: 1 }) });
  assert.equal(response.status, 409);
  assert.equal(app.rows()[0].config.priority, 5);
});

test("receipt writes ignore forged identities, reject stale or untargeted notices and preserve acknowledgements", async () => {
  const app = fixture();
  assert.equal((await app.request("POST", { action: "acknowledge", id, revision: 2 })).status, 409);
  assert.equal((await app.request("POST", { action: "acknowledge", id, revision: 1, userId: otherUser, teamId: otherTeam })).status, 200);
  assert.equal(app.receipts()[0].user_id, userId);
  const confirmedAt = app.receipts()[0].acknowledged_at;
  assert.equal((await app.request("POST", { action: "seen", id, revision: 1 })).status, 200);
  assert.equal(app.receipts()[0].acknowledged_at, confirmedAt);
  assert.equal(app.receipts().length, 1);
  app.rows()[0].config = config({ audience: "targeted", userIds: [otherUser] });
  assert.equal((await app.request("POST", { action: "acknowledge", id, revision: 1 })).status, 409);
  app.rows()[0].config = config(); app.rows()[0].status = "draft";
  assert.equal((await app.request("POST", { action: "acknowledge", id, revision: 1 })).status, 409);
});

test("first-time delivery stays pending until required confirmation, then resets for a new version", async () => {
  const app = fixture();
  await app.request("POST", { action: "seen", id, revision: 1 });
  assert.equal((await (await app.request("GET")).json()).announcements.length, 1);
  await app.request("POST", { action: "acknowledge", id, revision: 1 });
  assert.equal((await (await app.request("GET")).json()).announcements.length, 0);
  await app.request("PATCH", { id, expectedRevision: 1, status: "published", config: config() });
  assert.equal((await (await app.request("GET")).json()).announcements.length, 1);
});

test("missing announcement schema is reported as setup-required without changing authentication", async () => {
  const app = fixture(); app.unavailable();
  const response = await app.request("GET", null, "?manage=1");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "ann.error.schema" });
});

test("announcement UI translations cover all six locales with identical placeholders", () => {
  const dictionaries = translations.ANNOUNCEMENT_TEXT;
  const keys = Object.keys(dictionaries["zh-CN"]);
  const parameters = (text) => [...text.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]).sort();
  for (const locale of model.ANNOUNCEMENT_LOCALES) {
    assert.deepEqual(Object.keys(dictionaries[locale]), keys);
    for (const key of keys) { assert.ok(dictionaries[locale][key]); assert.deepEqual(parameters(dictionaries[locale][key]), parameters(dictionaries["zh-CN"][key]), `${locale}:${key}`); }
    assert.ok(translations.translateAnnouncement(locale, "version", { revision: 3 }).includes("3"));
  }
  const sql = fs.readFileSync(path.resolve(__dirname, "../supabase/app_announcements.sql"), "utf8");
  assert.match(sql, /revoke all on public\.app_announcements, public\.app_announcement_receipts from anon, authenticated/);
  assert.match(sql, /acknowledged_at = coalesce\(app_announcement_receipts\.acknowledged_at, excluded\.acknowledged_at\)/);
  assert.match(sql, /revision = p_revision and status = 'published' for share/);
});
