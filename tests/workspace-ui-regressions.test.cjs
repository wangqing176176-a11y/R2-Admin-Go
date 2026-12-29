const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const React = require("react");
const ts = require("typescript");

function loader(mocks = {}) {
  const cache = new Map();
  const load = (filename) => {
    filename = path.resolve(__dirname, "..", filename);
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = new Module(filename, module);
    cache.set(filename, mod);
    mod.filename = filename;
    mod.paths = module.paths;
    mod.require = (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.endsWith(".module.css")) return new Proxy({}, { get: (_, key) => key === "__esModule" ? false : String(key) });
      if (name.startsWith(".")) {
        const target = path.resolve(path.dirname(filename), name);
        return load(fs.existsSync(target + ".ts") ? target + ".ts" : target + ".tsx");
      }
      return require(name);
    };
    mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText, filename);
    return mod.exports;
  };
  return load;
}
const load = loader();
const { translateWorkspaceText } = load("lib/workspace-i18n.ts");
const { WORKSPACE_INTERACTION_TEXT } = load("lib/workspace-interaction-i18n.ts");
const { WORKSPACE_NOTICE_TEXT } = load("lib/workspace-notice-i18n.ts");
const tx = (source, values) => translateWorkspaceText("en", source, values);
const textOf = (node) => typeof node === "string" || typeof node === "number" ? String(node)
  : React.Children.toArray(node?.props?.children).map(textOf).join(" ");
function find(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (predicate(node)) return node;
  for (const child of React.Children.toArray(node.props?.children)) {
    const found = find(child, predicate);
    if (found) return found;
  }
  return null;
}

test("interaction translations cover every locale and retain interpolation values", () => {
  const placeholders = (text) => [...text.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]).sort();
  const sources = Object.keys(WORKSPACE_INTERACTION_TEXT.en);
  for (const [locale, dictionary] of Object.entries(WORKSPACE_INTERACTION_TEXT)) {
    assert.deepEqual(Object.keys(dictionary), sources);
    for (const source of sources) {
      assert.ok(dictionary[source]);
      assert.deepEqual(placeholders(dictionary[source]), placeholders(source), `${locale}: ${source}`);
    }
  }
  assert.equal(tx("已保存"), "Saved");
  assert.equal(tx("下载模板"), "Download template");
  assert.equal(tx("已授予 {count} 名成员访问权限", { count: 2 }), "Members with access: 2");
  assert.equal(tx("文件下载"), "File download");
  assert.equal(tx("下载完成"), "Download complete");
});

test("message bubbles show compact time and accessible receipt icons outside the text", () => {
  const { Check, CheckCheck, Clock3, CircleAlert } = require("lucide-react");
  const Bubble = loader({ "./I18nProvider": { useI18n: () => ({ tx }) } })("components/MessageBubble.tsx").default;
  const createdAt = "2026-08-22T10:20:00Z";
  const render = (state, own = true) => Bubble({
    message: { id: "msg", createdAt, ...state }, own, sender: "Alex", children: "Hello",
    time: "10:20", dateTimeLabel: "Aug 22, 2026, 10:20", onContextMenu() {},
  });
  const receipt = node => node.props?.role === "img";
  for (const [state, icon, label] of [
    [{ deliveryState: "sending" }, Clock3, "Sending"],
    [{ deliveryState: "failed" }, CircleAlert, "Failed to send"],
    [{ readAt: null }, Check, "Sent · Unread"],
    [{ readAt: createdAt }, CheckCheck, "Read"],
    [{ isGroup: true, readAt: createdAt, readByOther: false }, Check, "Sent"],
    [{ isGroup: true, readAt: createdAt, readByOther: true }, CheckCheck, "Read by at least one group member"],
  ]) {
    const row = render(state);
    const bubble = find(row, node => node.props?.onContextMenu);
    assert.equal(textOf(bubble), "Hello");
    assert.equal(find(bubble, receipt), null);
    assert.equal(textOf(find(row, node => node.type === "time")), "10:20");
    assert.equal(find(row, receipt).type, icon);
    assert.equal(find(row, receipt).props["aria-label"], label);
    assert.ok(bubble.props.title.includes("Aug 22, 2026") && bubble.props.title.includes(label));
  }
  assert.equal(find(render({ readAt: createdAt }, false), receipt), null);
});

test("group receipts ignore the sender's read copy regardless of row order", async () => {
  const now = new Date().toISOString();
  const own = { id: "self", sender_user_id: "me", recipient_user_id: "me", kind: "direct", body: "Hello",
    related_type: "team_group", related_id: "group-message", read_at: now, created_at: now };
  const unread = { ...own, id: "unread", recipient_user_id: "peer1", read_at: null };
  const read = { ...own, id: "read", recipient_user_id: "peer2" };
  let rows;
  const { GET } = loader({
    "@/lib/access-control": {
      getAppAccessContextFromRequest: async () => ({ team: { id: "team" }, user: { id: "me" } }),
      listProfilesByUserIds: async () => [{ user_id: "me", updated_at: now }],
    },
    "@/lib/supabase": {
      supabaseAdminAuthFetch: async () => Response.json({ users: [] }),
      supabaseAdminRestFetch: async query => query.startsWith("app_messages?") ? rows : [],
      readSupabaseRestArray: async data => data,
    },
    "@/lib/error-zh": { toChineseErrorMessage: error => error.message },
  })("lib/api-routes/messages/route.ts");
  for (rows of [[own], [own, unread], [read, own, unread], [own, unread, read]]) {
    const { messages } = await (await GET()).json();
    assert.equal(messages.length, 1);
    assert.equal(messages[0].id, own.id);
    assert.equal(messages[0].readAt, now);
    assert.equal(messages[0].readByOther, rows.includes(read));
    assert.equal(messages[0].readByOtherAt, rows.includes(read) ? now : null);
  }
});

test("toolbar hover titles translate their conditional states and preserve folder names", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../app/page.tsx"), "utf8");
  const parsed = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const titles = [];
  function visit(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(parsed) === "title" && node.initializer && ts.isJsxExpression(node.initializer)) titles.push(node.initializer.expression.getText(parsed));
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  const evaluate = (key, locale, values = {}) => {
    const expression = titles.find((title) => title.includes(JSON.stringify(key)));
    assert.ok(expression, `Missing rendered tooltip: ${key}`);
    const context = { tx: (text, params) => translateWorkspaceText(locale, text, params), searchTerm: "", themeMode: "system", canManageFolderLocks: true, singleSelectedFolder: { name: "项目文件" }, ...values };
    return new Function(...Object.keys(context), `return (${expression});`)(...Object.values(context));
  };
  for (const locale of ["zh-TW", "en", "ja", "de", "ru"]) {
    const share = evaluate("为所选文件或文件夹创建分享链接", locale);
    assert.notEqual(share, "为所选文件或文件夹创建分享链接");
    assert.notEqual(evaluate("搜索中无法新建文件夹", locale, { searchTerm: "keyword" }), "搜索中无法新建文件夹");
    for (const themeMode of ["system", "light", "dark"]) assert.ok(evaluate("主题：跟随系统", locale, { themeMode }));
    assert.ok(evaluate("管理文件夹「{name}」的访问保护", locale).includes("项目文件"));
  }
  assert.equal(evaluate("为所选文件或文件夹创建分享链接", "zh-CN"), "为所选文件或文件夹创建分享链接");
  assert.equal(evaluate("管理文件夹「{name}」的访问保护", "zh-CN"), "管理文件夹「项目文件」的访问保护");
});

test("product notices and handled errors have complete translations and matching parameters", () => {
  const placeholders = (text) => [...text.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]).sort();
  const keys = Object.keys(WORKSPACE_NOTICE_TEXT.en);
  for (const [locale, dictionary] of Object.entries(WORKSPACE_NOTICE_TEXT)) {
    assert.deepEqual(Object.keys(dictionary), keys);
    for (const source of keys) {
      assert.ok(dictionary[source]);
      assert.deepEqual(placeholders(dictionary[source]), placeholders(source), `${locale}: ${source}`);
    }
  }
  const files = ["app/page.tsx", "lib/error-zh.ts", ...fs.readdirSync(path.resolve(__dirname, "../components")).filter((file) => file.endsWith(".tsx")).map((file) => `components/${file}`)];
  const notices = new Set();
  for (const file of files) {
    const source = fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
    const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function literals(node) {
      if (ts.isStringLiteralLike(node) && /[\u3400-\u9fff]/.test(node.text)) notices.add(node.text);
      ts.forEachChild(node, literals);
    }
    function visit(node) {
      if (ts.isCallExpression(node) && ["setToast", "toChineseErrorMessage", "onNotify"].includes(node.expression.getText(parsed))) literals(node);
      ts.forEachChild(node, visit);
    }
    if (file === "lib/error-zh.ts") literals(parsed); else visit(parsed);
  }
  for (const source of notices) assert.notEqual(tx(source), source, `Untranslated notice: ${source}`);
  for (const locale of ["en", "zh-TW", "ja", "de", "ru"]) {
    for (const source of ["协作成员", "加入团队", "最近登录", "原始路径", "释放以上传到当前目录", "文件会加入现有上传队列"]) assert.ok(Object.hasOwn(WORKSPACE_NOTICE_TEXT[locale], source));
    const name = "项目资料.zip";
    assert.ok(translateWorkspaceText(locale, "已定位到：{name}", { name }).includes(name));
    assert.ok(translateWorkspaceText(locale, "已彻底删除 {count} 项", { count: 12 }).includes("12"));
  }
});

test("notice queue keeps different counts and names while deduplicating identical notices", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../app/page.tsx"), "utf8");
  const parsed = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = {};
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ["normalizeToast", "setToast"].includes(node.name.getText(parsed))) declarations[node.name.getText(parsed)] = node.getText(parsed);
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  const javascript = ts.transpileModule(`const ${declarations.normalizeToast}; const ${declarations.setToast}; return setToast;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let queue = [];
  const notify = new Function("useCallback", "setToastQueue", "toastSequenceRef", javascript)((fn) => fn, (update) => { queue = typeof update === "function" ? update(queue) : update; }, { current: 0 });
  notify("已彻底删除 {count} 项", { count: 1 });
  notify("已彻底删除 {count} 项", { count: 2 });
  notify("已彻底删除 {count} 项", { count: 2 });
  assert.equal(queue.length, 2);
  assert.deepEqual(queue.map((notice) => notice.kind), ["success", "success"]);
  assert.deepEqual(queue.map((notice) => tx(notice.message, notice.values)), ["Permanently deleted 1 items", "Permanently deleted 2 items"]);
  notify("已定位到：{name}", { name: "项目文件.txt" });
  assert.equal(tx(queue.at(-1).message, queue.at(-1).values), "Located: 项目文件.txt");
});

test("account action labels preserve Chinese and use short foreign text with full hover descriptions", () => {
  let locale = "en";
  const context = { useI18n: () => ({ locale, tx: (source) => translateWorkspaceText(locale, source) }) };
  const Label = loader({ "./I18nProvider": context })("components/AccountActionLabel.tsx").default;
  const sources = ["修改用户名", "修改密码", "退出登录", "注销账号", "权限审批", "分享管理", "团队管理", "平台管理"];
  for (locale of ["zh-CN", "zh-TW"]) for (const source of sources) {
    const label = Label({ source });
    assert.equal(label.type, React.Fragment);
    assert.equal(textOf(label), translateWorkspaceText(locale, source));
  }
  for (locale of ["en", "ja", "de", "ru"]) for (const source of sources) {
    const label = Label({ source });
    assert.notEqual(label.type, React.Fragment);
    assert.equal(label.props.title, translateWorkspaceText(locale, source));
    assert.ok(textOf(label).length > 0 && textOf(label).length <= 14);
  }
});

test("account profile fields preserve their labels, full values, and optional rename action", () => {
  const AccountCenterDialog = loader({
    "./Modal": { default: () => null, __esModule: true },
    "./I18nProvider": { useI18n: () => ({ tx: source => source, t: key => key }) },
  })("components/AccountCenterDialog.tsx").default;
  const props = { page: "profile", name: "Member A", email: "a@example.com", role: "管理员", status: "active", entries: [], loading: false, saving: false };
  for (const onRename of [undefined, () => {}]) {
    const tree = AccountCenterDialog({ ...props, onRename });
    const list = find(tree, node => node.type === "dl");
    const rows = React.Children.toArray(list.props.children);
    assert.equal(rows.length, 4);
    for (const row of rows) {
      assert.equal(row.props.className, rows[0].props.className);
      const value = find(row, node => node.type === "dd");
      assert.ok(value);
    }
    assert.deepEqual(rows.map(row => textOf(find(row, node => node.type === "dt"))), ["用户名", "登录邮箱", "账号身份", "账号状态"]);
    assert.deepEqual(rows.map(row => textOf(find(row, node => node.type === "dd"))).map(value => value.trim()), ["Member A", "a@example.com", "管理员", "正常"]);
    const button = find(rows[0], node => node.type === "button");
    assert.equal(Boolean(button), Boolean(onRename));
    if (button) assert.match(button.props.className, /h-8 min-h-0 shrink-0 items-center/);
  }
});

test("account overview opens authorized detail pages and detail navigation returns to overview", () => {
  const AccountCenterDialog = loader({
    "./Modal": { default: () => null, __esModule: true },
    "./I18nProvider": { useI18n: () => ({ tx: source => source, t: key => key }) },
  })("components/AccountCenterDialog.tsx").default;
  let page = "overview";
  let logouts = 0;
  const props = { name: "Member", email: "member@example.com", role: "成员", loading: false, saving: false,
    entries: [false, { page: "members", content: "Team panel" }, { page: "reviews", count: 3, content: "Review panel" }],
    onPageChange: next => { page = next; }, onLogout: () => { logouts++; }, onClose() {}, storage: "Storage panel", security: "Security panel" };
  const overview = AccountCenterDialog({ ...props, page });
  const home = find(overview, node => node.type === "section" && node.props["aria-label"] === "account.center");
  assert.ok(home);
  assert.equal(find(home, node => node.type === "button" && node.props["aria-label"] === "团队管理"), null);
  const reviews = find(home, node => node.type === "button" && node.props["aria-label"] === "权限审批");
  assert.match(textOf(reviews), /3/);
  reviews.props.onClick();
  assert.equal(page, "reviews");
  const detail = AccountCenterDialog({ ...props, page });
  assert.equal(find(detail, node => node.type === "section" && node.props["aria-label"] === "account.center"), null);
  assert.ok(textOf(detail).includes("Review panel"));
  detail.props.headerLeading.props.onClick();
  assert.equal(page, "overview");
  find(home, node => node.type === "button" && node.props.onClick === props.onLogout).props.onClick();
  assert.equal(logouts, 1);
  const directLink = AccountCenterDialog({ ...props, page: "storage" });
  assert.ok(textOf(directLink).includes("Storage panel"));
  assert.ok(directLink.props.headerLeading);
});

test("collaboration states, joined time, and member picker render translated content while preserving names", () => {
  const mockReact = { ...React, useState: (initial) => [initial, () => {}], useRef: (initial) => ({ current: initial }), useMemo: (factory) => factory(), useEffect() {}, useId: () => "members" };
  const context = { useI18n: () => ({ locale: "en", tx, t: (key) => ({ "role.superAdmin": "Super Admin", "role.admin": "Admin", "role.member": "Member" })[key] }) };
  const componentLoader = loader({ react: mockReact, "./I18nProvider": context, "react-dom": { createPortal: (node) => node } });
  const Presence = componentLoader("components/EditorPresenceMenu.tsx").default;
  const tree = Presence({ editors: [{ id: "one", name: "王庆", onlineAt: "2026-12-06T13:59:00Z" }], status: "connected", currentUserId: "one" });
  assert.match(textOf(tree), /Collaborating: 1/);
  assert.match(textOf(tree), /Current collaborators/);
  assert.match(textOf(tree), /王庆/);
  assert.match(textOf(tree), /Joined/);
  assert.doesNotMatch(textOf(tree).replaceAll("王庆", "").replaceAll("王", ""), /[\u3400-\u9fff]/);
  for (const status of ["idle", "connecting", "fallback", "error"]) {
    assert.doesNotMatch(textOf(Presence({ editors: [], status })), /[\u3400-\u9fff]/);
  }
  let stateIndex = 0;
  mockReact.useState = (initial) => [stateIndex++ === 0 ? true : initial, () => {}];
  const previousDocument = global.document;
  global.document = { body: {} };
  try {
    const Picker = componentLoader("components/FolderMemberPicker.tsx").default;
    const picker = Picker({ members: [{ userId: "one", displayName: "王庆", role: "admin", status: "active" }, { userId: "two", displayName: "张三", role: "member", status: "active" }], selectedIds: ["two"], reservedIds: ["one"], currentUserId: "one", onToggle() {} });
    assert.match(textOf(picker), /Members with access: 2/);
    assert.match(textOf(picker), /You and the creator retain access/);
    assert.match(textOf(picker), /Member/);
    assert.ok(find(picker, (node) => node.props?.placeholder === "Search members"));
  } finally { global.document = previousDocument; }
});

test("tab indicator uses unscaled layout coordinates during an animated modal entrance", () => {
  const indicator = { style: { removeProperty(name) { delete this[name]; } } };
  const root = { querySelector: () => active, getBoundingClientRect() { throw Error("Scaled screen coordinates must not be used"); } };
  const active = { offsetLeft: 16, offsetTop: 3, offsetWidth: 146, offsetHeight: 38, offsetParent: root };
  let refs = 0;
  const mockReact = { ...React, useRef: () => [{ current: root }, { current: indicator }, { current: false }][refs++], useCallback: (fn) => fn, useLayoutEffect: (fn) => fn(), useEffect() {} };
  const previousFrame = global.requestAnimationFrame;
  global.requestAnimationFrame = (fn) => { fn(); return 1; };
  try {
    const Tabs = loader({ react: mockReact })("components/SlidingTabList.tsx").default;
    Tabs({ activeKey: "uploading", children: null, variant: "underline" });
    assert.equal(indicator.style.width, "146px");
    assert.equal(indicator.style.height, "2px");
    assert.equal(indicator.style.transform, "translate3d(16px, 39px, 0)");
    refs = 0;
    Tabs({ activeKey: "uploading", children: null, variant: "pill" });
    assert.equal(indicator.style.height, "38px");
    assert.equal(indicator.style.transform, "translate3d(16px, 3px, 0)");
  } finally { global.requestAnimationFrame = previousFrame; }
});

test("stacked notices keep independent lifetimes and remove only the dismissed item after its exit", () => {
  const previous = { setTimeout: global.setTimeout, clearTimeout: global.clearTimeout, requestAnimationFrame: global.requestAnimationFrame, cancelAnimationFrame: global.cancelAnimationFrame, document: global.document };
  let now = 0, sequence = 0, current;
  const timers = new Map();
  const schedule = (callback, delay) => { const id = ++sequence; timers.set(id, { callback, at: now + delay }); return id; };
  const advance = (until) => {
    while (true) {
      const next = [...timers.entries()].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at; timers.delete(next[0]); next[1].callback();
    }
    now = until;
  };
  Object.assign(global, { setTimeout: schedule, clearTimeout: (id) => timers.delete(id), requestAnimationFrame: (fn) => schedule(fn, 16), cancelAnimationFrame: (id) => timers.delete(id), document: { body: {} } });
  const mockReact = { ...React, useState(initial) { const owner = current, index = owner.index++; owner.states[index] ??= initial; return [owner.states[index], (value) => { owner.states[index] = value; }]; }, useRef(initial) { const index = current.index++; return current.states[index] ??= { current: initial }; }, useCallback: (fn) => fn, useEffect(fn) { if (!current.mounted) current.effects.push(fn); } };
  try {
    const Stack = loader({ react: mockReact, "react-dom": { createPortal: (node) => node }, "./I18nProvider": { useI18n: () => ({ tx }) } })("components/ToastStack.tsx").default;
    const removed = [];
    const onDismiss = (id) => removed.push(id);
    const entries = [{ id: 1, kind: "info", message: "已清空回收站（{count} 项）", values: { count: 3 } }, { id: 2, kind: "warning", message: "下载失败" }];
    const children = React.Children.toArray(Stack({ entries, onDismiss }).props.children);
    assert.equal(children.length, 2);
    const fixture = (element) => {
      const state = { states: [], effects: [], mounted: false, render() { current = state; state.index = 0; return element.type(element.props); } };
      state.render(); current = state; for (const effect of state.effects) effect(); state.mounted = true; return state;
    };
    const first = fixture(children[0]);
    assert.match(textOf(first.render()), /Recycle bin emptied \(3 items\)/);
    advance(300);
    const second = fixture(children[1]);
    advance(5000);
    assert.deepEqual(removed, []);
    assert.doesNotMatch(first.render().props.className, /\bopen\b/);
    assert.match(second.render().props.className, /\bopen\b/);
    advance(5194);
    assert.doesNotMatch(first.render().props.className, /\bcollapsed\b/);
    advance(5195);
    assert.match(first.render().props.className, /\bcollapsed\b/);
    assert.deepEqual(removed, []);
    advance(5435);
    assert.deepEqual(removed, [1]);
    const close = find(second.render(), (node) => node.type === "button");
    current = second; close.props.onClick();
    assert.deepEqual(removed, [1]);
    advance(5870);
    assert.deepEqual(removed, [1, 2]);
    advance(10000);
    assert.deepEqual(removed, [1, 2]);
  } finally { Object.assign(global, previous); }
});

test("account management panels reuse the full member list and prioritize all shares by status", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const loadPanels = loader({
    "./I18nProvider": { useI18n: () => ({ tx, t: key => key }) },
  });
  const { TeamMembersPanel } = loadPanels("components/AccountMemberPanels.tsx");
  const { ShareManagementPanel } = loadPanels("components/AccountManagementPanels.tsx");
  const common = { state: "ready", loading: false, onRefresh() {}, onManage() {} };
  const member = (id, role, status, createdAt) => ({ id, userId: id, displayName: `Member ${id}`, email: `${id}@example.com`, role, status, createdAt });
  const members = [member("A", "member", "active", "2026-01-01"), member("B", "admin", "disabled", "2026-02-01"), member("C", "super_admin", "active", "2026-03-01"), member("D", "member", "active", "2026-04-01")];
  const memberProps = { ...common, members, userId: "A", team: "Example team", formatDate: date => date, memberActions: { onManage() {}, onCopyEmail() {}, canModify: () => false, onToggleStatus() {}, onResetPassword() {}, busy: false } };
  const team = renderToStaticMarkup(React.createElement(TeamMembersPanel, memberProps));
  assert.match(team, /Open management/);
  assert.match(team, /Search by name or email/);
  assert.match(team, /overflow-y-auto/);
  assert.match(team, /Disabled/);
  for (const member of members) assert.ok(team.includes(member.displayName));
  assert.equal((team.match(/aria-expanded="false"/g) || []).length, members.length);
  assert.doesNotMatch(team, /<dl/);
  const collaborator = renderToStaticMarkup(React.createElement(TeamMembersPanel, { ...memberProps, onManage: undefined, memberActions: undefined }));
  assert.doesNotMatch(collaborator, /Open management/);
  assert.doesNotMatch(collaborator, /aria-expanded=/);
  const share = (id, status, createdAt) => ({ id, itemName: `Share ${id}`, itemType: "file", status, createdAt });
  const shares = [share("A", "active", "2026-01-01"), share("B", "expired", "2026-02-01"), share("C", "stopped", "2026-03-01"), share("D", "active", "2026-04-01")];
  const props = { ...common, shares, stoppingId: null, onEdit() {}, onCopy() {}, onOpen() {}, onStop() {}, formatDate: date => date, renderIcon: () => null };
  const sharing = renderToStaticMarkup(React.createElement(ShareManagementPanel, props));
  assert.doesNotMatch(sharing, /<dl/);
  assert.match(sharing, /overflow-y-auto/);
  assert.ok(sharing.indexOf("Share D") < sharing.indexOf("Share A"));
  assert.ok(sharing.indexOf("Share A") < sharing.indexOf("Share B"));
  assert.ok(sharing.indexOf("Share B") < sharing.indexOf("Share C"));
  assert.equal((sharing.match(/aria-expanded="false"/g) || []).length, 4);
  const unavailable = renderToStaticMarkup(React.createElement(ShareManagementPanel, { ...props, state: "error" }));
  assert.match(unavailable, /Could not load\. Try again\./);
  assert.ok(!unavailable.includes("Share D"));
  const empty = renderToStaticMarkup(React.createElement(ShareManagementPanel, { ...props, shares: [] }));
  assert.match(empty, /No shares yet/);
  for (const loadingMarkup of [
    renderToStaticMarkup(React.createElement(TeamMembersPanel, { ...memberProps, members: [], loading: true })),
    renderToStaticMarkup(React.createElement(ShareManagementPanel, { ...props, loading: true })),
  ]) {
    assert.match(loadingMarkup, /<ul[^>]*min-h-0 flex-1[^>]*grid place-items-center/);
    assert.match(loadingMarkup, /r2-dash-ring/);
    assert.match(loadingMarkup, /r2-fade-arc/);
    assert.doesNotMatch(loadingMarkup, /animate-spin|lucide-loader-circle/);
  }
});

test("account management quick actions remain visible when unavailable", () => {
  const renderExpanded = (file, component, props) => {
    let expanded = false;
    const loadPanel = loader({
      react: {
        ...React,
        useState: initial => {
          const value = initial === null && !expanded ? (expanded = true, "A") : initial;
          return [value, () => {}];
        },
        useRef: initial => ({ current: initial }),
        useEffect: () => {},
      },
      "./I18nProvider": { useI18n: () => ({ tx: source => source, t: key => key }) },
    });
    return loadPanel(file)[component](props);
  };
  const checkActions = (tree, actions) => {
    for (const [label, disabled] of Object.entries(actions)) {
      const button = find(tree, node => node.type === "button" && textOf(node).trim() === label);
      assert.ok(button, `${label} is visible`);
      assert.equal(Boolean(button.props.disabled), disabled, `${label} disabled state`);
      if (disabled) {
        assert.match(button.props.className, /disabled:text-slate-400/);
        assert.match(button.props.className, /dark:disabled:text-slate-500/);
      }
    }
  };
  const common = { loading: false, onRefresh() {}, onManage() {}, formatDate: date => date };
  const member = { id: "A", userId: "A", displayName: "Member A", email: "a@example.com", role: "admin", status: "active", createdAt: "2026-01-01" };
  const renderMember = (allowed, data = member, busy = false) => renderExpanded("components/AccountMemberPanels.tsx", "TeamMembersPanel", {
    ...common, members: [data], team: "Example team",
    memberActions: { onManage() {}, onCopyEmail() {}, canModify: () => allowed, onToggleStatus() {}, onResetPassword() {}, busy },
  });
  checkActions(renderMember(false), { "管理成员": false, "复制邮箱": false, "重置密码": true, "禁用账号": true });
  checkActions(renderMember(true), { "管理成员": false, "复制邮箱": false, "重置密码": false, "禁用账号": false });
  checkActions(renderMember(false, { ...member, email: "", status: "disabled" }), { "管理成员": false, "复制邮箱": true, "重置密码": true, "启用账号": true });
  checkActions(renderMember(true, member, true), { "重置密码": true, "禁用账号": true });
  for (const status of ["active", "expired", "stopped"]) {
    const share = { id: "A", itemName: "Share A", itemType: "file", status, createdAt: "2026-01-01" };
    const tree = renderExpanded("components/AccountManagementPanels.tsx", "ShareManagementPanel", {
      ...common, shares: [share], state: "ready", stoppingId: null,
      onEdit() {}, onCopy() {}, onOpen() {}, onStop() {}, renderIcon: () => null,
    });
    checkActions(tree, { "管理分享": false, "复制链接": status !== "active", "打开链接": status !== "active", "停止分享": status !== "active" });
  }
});

test("member reset and status actions require inline confirmation before they run", () => {
  const state = [];
  let hook = 0;
  const { TeamMembersPanel } = loader({
    react: {
      ...React,
      useState: initial => {
        const index = hook++;
        if (!(index in state)) state[index] = initial;
        return [state[index], next => { state[index] = next; }];
      },
      useRef: initial => ({ current: initial }),
      useEffect() {},
    },
    "./I18nProvider": { useI18n: () => ({ tx: (source, values) => source.replace("{name}", values?.name ?? ""), t: key => key }) },
  })("components/AccountMemberPanels.tsx");
  const member = { id: "A", userId: "A", displayName: "Member A", email: "a@example.com", role: "member", status: "active", createdAt: "2026-01-01" };
  const calls = [];
  let allowed = true;
  const props = {
    members: [member, { ...member, id: "B", userId: "B", displayName: "Member B" }], team: "Example team", loading: false,
    onRefresh() {}, formatDate: date => date,
    memberActions: { onManage() {}, onCopyEmail() {}, canModify: () => allowed, busy: false,
      onResetPassword: item => calls.push(["reset", item.id]), onToggleStatus: item => calls.push(["status", item.id, item.status]) },
  };
  const render = () => { hook = 0; return TeamMembersPanel(props); };
  const getButton = label => find(render(), node => node.type === "button" && (node.props["aria-label"] === label || textOf(node).trim() === label));
  const click = label => {
    const button = getButton(label);
    assert.ok(button && !button.props.disabled, `${label} is actionable`);
    button.props.onClick();
  };
  click("操作：Member A");
  click("重置密码");
  assert.match(textOf(render()), /重置后会生成新的临时密码/);
  assert.equal(getButton("管理成员"), null);
  assert.deepEqual(calls, []);
  click("common.cancel");
  assert.ok(getButton("管理成员"));
  click("重置密码");
  allowed = false;
  assert.equal(getButton("重置密码").props.disabled, true);
  allowed = true;
  click("重置密码");
  assert.deepEqual(calls, [["reset", "A"]]);
  assert.equal(getButton("重置密码"), null);

  click("操作：Member A");
  click("禁用账号");
  assert.match(textOf(render()), /确认禁用成员 Member A 的账号吗？/);
  click("操作：Member B");
  assert.ok(getButton("管理成员"));
  click("禁用账号");
  assert.deepEqual(calls, [["reset", "A"]]);
  click("禁用账号");
  assert.deepEqual(calls, [["reset", "A"], ["status", "B", "active"]]);

  member.status = "disabled";
  click("操作：Member A");
  click("启用账号");
  assert.match(textOf(render()), /确认启用成员 Member A 的账号吗？/);
  click("启用账号");
  assert.deepEqual(calls, [["reset", "A"], ["status", "B", "active"], ["status", "A", "disabled"]]);
});
