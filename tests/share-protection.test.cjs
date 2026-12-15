/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS test loader transpiles TypeScript modules. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { NextRequest } = require("next/server");

function loader(mocks) {
  const cache = new Map();
  function load(name) {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (!name.startsWith("@/")) return require(name);
    const filename = path.resolve(__dirname, "..", name.slice(2) + ".ts");
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = new Module(filename, module);
    cache.set(filename, mod);
    mod.filename = filename;
    mod.paths = module.paths;
    mod.require = load;
    mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText, filename);
    return mod.exports;
  }
  return load;
}

function fixture(protectedLink = true, allowed = true) {
  let row = {
    id: "share-id", team_id: "team-id", user_id: "user-id", bucket_id: "bucket-id",
    share_code: "share-code", item_type: "file", item_key: "test.pdf", item_name: "test.pdf",
    note: null, passcode_enabled: protectedLink,
    passcode_salt: protectedLink ? "b2xkLXNhbHQ" : null,
    passcode_hash: protectedLink ? "old-hash" : null,
    expires_at: null, is_active: true, access_count: 0,
    created_at: "2026-12-15T00:00:00Z", updated_at: "2026-12-15T00:00:00Z",
  };
  const patches = [];
  const ctx = { team: { id: "team-id" }, user: { id: "user-id" }, displayName: "Tester" };
  const load = loader({
    "@/lib/r2-s3": {}, "@/lib/route-token": {}, "@/lib/user-buckets": {}, "@/lib/folder-locks": {},
    "@/lib/env": { getEnvString: () => "test-pepper" },
    "@/lib/access-control": {
      getAppAccessContextFromRequest: async () => ctx,
      requirePermission: () => { if (!allowed) throw Object.assign(new Error("Forbidden"), { status: 403 }); },
    },
    "@/lib/audit-logs": { writeAuditLog: async () => {} },
    "@/lib/error-zh": { toChineseErrorMessage: error => error.message },
    "@/lib/supabase": {
      supabaseAdminRestFetch: async (query, options = {}) => {
        if (options.method === "PATCH") {
          assert.match(query, /team_id=eq.team-id/);
          assert.match(query, /id=eq.share-id/);
          patches.push(options.body);
          row = { ...row, ...options.body };
        }
        return new Response(JSON.stringify([row]));
      },
      readSupabaseRestArray: async response => response.json(),
    },
  });
  return { load, ctx, patches, row: () => row, shares: load("@/lib/shares") };
}

test("disabling protection clears stored credentials and permits access without a code", async () => {
  const f = fixture();
  const result = await f.shares.updateUserShare(f.ctx, "share-id", { passcodeEnabled: false });
  assert.equal(result.passcodeEnabled, false);
  assert.deepEqual(f.patches[0], { passcode_enabled: false, passcode_salt: null, passcode_hash: null });
  const publicRow = await f.shares.getPublicShareRow("share-code");
  assert.equal(await f.shares.verifySharePasscode(publicRow, ""), true);
});

test("unrelated updates preserve the existing protection and credentials", async () => {
  const f = fixture();
  const result = await f.shares.updateUserShare(f.ctx, "share-id", { note: "Updated", passcodeEnabled: true });
  assert.equal(result.passcodeEnabled, true);
  assert.deepEqual(f.patches[0], { note: "Updated" });
  assert.equal(f.row().passcode_hash, "old-hash");
});

test("enabling protection requires a valid code and stores a working hash", async () => {
  const f = fixture(false);
  for (const passcode of [undefined, "", "abc", "a!bc"]) {
    await assert.rejects(f.shares.updateUserShare(f.ctx, "share-id", { passcodeEnabled: true, passcode }));
  }
  assert.equal(f.patches.length, 0);
  const result = await f.shares.updateUserShare(f.ctx, "share-id", { passcodeEnabled: true, passcode: "ABCD1234" });
  assert.equal(result.passcodeEnabled, true);
  assert.ok(f.row().passcode_salt);
  assert.notEqual(f.row().passcode_hash, "ABCD1234");
  assert.equal(await f.shares.verifySharePasscode(f.row(), "ABCD1234"), true);
  assert.equal(await f.shares.verifySharePasscode(f.row(), "wrong"), false);
});

test("replacing a code preserves protection and invalidates the old credentials", async () => {
  const f = fixture();
  await f.shares.updateUserShare(f.ctx, "share-id", { passcode: "NEW12345" });
  assert.equal(f.row().passcode_enabled, true);
  assert.notEqual(f.row().passcode_hash, "old-hash");
  assert.equal(await f.shares.verifySharePasscode(f.row(), "NEW12345"), true);
});

test("PATCH forwards an explicit false and preserves other share settings", async () => {
  const f = fixture();
  const route = f.load("@/lib/api-routes/shares/[id]/route");
  const response = await route.PATCH(new NextRequest("http://localhost/api/shares/share-id", {
    method: "PATCH", body: JSON.stringify({ action: "update", passcodeEnabled: false, note: "Public" }),
  }), { params: Promise.resolve({ id: "share-id" }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).share.passcodeEnabled, false);
  assert.equal(f.row().note, "Public");
  assert.equal(f.row().passcode_hash, null);
});

test("PATCH still requires share management permission to disable protection", async () => {
  const f = fixture(true, false);
  const route = f.load("@/lib/api-routes/shares/[id]/route");
  const response = await route.PATCH(new NextRequest("http://localhost/api/shares/share-id", {
    method: "PATCH", body: JSON.stringify({ action: "update", passcodeEnabled: false }),
  }), { params: Promise.resolve({ id: "share-id" }) });
  assert.equal(response.status, 403);
  assert.equal(f.patches.length, 0);
  assert.equal(f.row().passcode_enabled, true);
});
