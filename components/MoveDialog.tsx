"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, LockKeyhole, Plus, Search, X } from "lucide-react";
import { getFileIconSrc } from "@/lib/file-icons";
import type { FolderAccessDecision, FolderAccessMode } from "@/lib/folder-access-policy";
import Modal from "./Modal";
import ActionButtonContent from "./ActionButtonContent";
import { useLoadingTestMode } from "@/lib/loading-test";
import { useI18n } from "./I18nProvider";
import DashRing from "./loading-ui/DashRing";

type Item = {
  key: string;
  name: string;
  type: "folder" | "file";
  size?: number;
  locked?: boolean;
  access?: FolderAccessDecision;
  protectionMode?: FolderAccessMode;
};
type Directory = {
  folders: Item[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  unlockRequired?: boolean;
};
type Props = {
  open: boolean;
  action: string;
  submitting: boolean;
  sources: Item[];
  formatSize: (bytes?: number) => string;
  selectedPath: string[];
  expandedKeys: Set<string>;
  nodes: Record<string, Directory>;
  canSearch: boolean;
  onSelect: (path: string[]) => void;
  onToggle: (path: string[]) => void;
  onLoad: (path: string[]) => void;
  onUnlockRequest: (path: string[], item?: Item) => void;
  onNewFolder?: () => void;
  onClose: () => void;
  onSubmit: () => void;
};

const pathFor = (key: string) => key === "/" ? [] : key.slice(0, -1).split("/");
const batchSize = 12;
const toolbarButtonClass = "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 px-2 text-[13px] font-medium whitespace-nowrap text-slate-700 transition-colors enabled:hover:border-blue-200 enabled:hover:bg-blue-50 enabled:hover:text-blue-600 disabled:opacity-50 sm:h-8 sm:px-2.5 dark:border-gray-700 dark:text-slate-200 dark:enabled:hover:border-blue-800 dark:enabled:hover:bg-blue-950 dark:enabled:hover:text-blue-300";

function SourceList({ sources, formatSize }: Pick<Props, "sources" | "formatSize">) {
  const { t } = useI18n();
  const duplicateNames = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const item of sources) {
      if (seen.has(item.name)) duplicates.add(item.name);
      seen.add(item.name);
    }
    return duplicates;
  }, [sources]);
  return (
    <ul className="max-h-28 overflow-y-auto overscroll-contain rounded-lg bg-slate-50 px-3 dark:bg-gray-800/70">
      {sources.map(item => (
        <li key={item.key} className="flex min-h-9 items-center gap-2.5 text-sm">
          <img src={getFileIconSrc(item.type, item.name)} alt="" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 py-1" title={item.key}>
            <span className="block truncate font-medium">{item.name}</span>
            {duplicateNames.has(item.name) && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
              {[t("nav.files"), ...item.key.split("/").filter(Boolean).slice(0, -1)].join(" / ")}
            </span>}
          </span>
          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
            {item.type === "folder" ? t("delete.folder") : formatSize(item.size)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Walk only the visible tree, reusing the folders already read for browsing.
// Limit both concurrency and the work done before the user asks for more.
function useFolderSearch(query: string, nodes: Props["nodes"], onLoad: Props["onLoad"]) {
  const [term, setTerm] = useState("");
  const [batch, setBatch] = useState(0);
  useEffect(() => {
    setTerm("");
    if (!query) return;
    const timer = setTimeout(() => {
      setTerm(query);
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);
  const scan = useMemo(() => {
    const matches: Item[] = [];
    const pending: string[] = [];
    const failed: string[] = [];
    let loading = 0;
    if (query && query === term) {
      const queue = new Set(["/"]);
      for (const key of queue) {
        const node = nodes[key];
        if (node?.loading) { loading++; continue; }
        if (node?.error) {
          if (!node.unlockRequired) failed.push(key);
          continue;
        }
        if (!node?.loaded) { pending.push(key); continue; }
        for (const item of node.folders) {
          if (item.name.toLowerCase().includes(term)) matches.push(item);
          if ((!item.access || item.access === "allow") && !nodes[item.key]?.unlockRequired) queue.add(item.key);
        }
      }
    }
    return { matches, pending, loading, failed };
  }, [nodes, query, term]);
  const remaining = useRef(0);
  useEffect(() => { remaining.current = batchSize; }, [batch, term]);
  useEffect(() => {
    const count = Math.min(remaining.current, Math.max(0, 2 - scan.loading), scan.pending.length);
    for (const key of scan.pending.slice(0, count)) {
      remaining.current--;
      onLoad(pathFor(key));
    }
  }, [scan, onLoad, batch]);
  return {
    ...scan,
    searching: query !== term || scan.loading > 0,
    more: () => setBatch(n => n + 1),
  };
}

export default function MoveDialog({
  open, action, submitting, sources, formatSize, selectedPath, expandedKeys, nodes, canSearch,
  onSelect, onToggle, onLoad, onUnlockRequest, onNewFolder, onClose, onSubmit,
}: Props) {
  const { t, tx } = useI18n();
  const loadingTestMode = useLoadingTestMode();
  const processing = submitting || loadingTestMode === "modal-busy" || loadingTestMode === "action" || loadingTestMode === "all";
  const [toolbar, setToolbar] = useState<"summary" | "details" | "search">("summary");
  const [query, setQuery] = useState("");
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchOpen = canSearch && toolbar === "search";
  const detailsOpen = toolbar === "details";
  const resetToolbar = useCallback(() => {
    setQuery("");
    setToolbar("summary");
  }, []);
  useEffect(() => {
    if (!open || !searchOpen) return;
    const field = searchInput.current?.parentElement;
    const panel = field?.closest<HTMLElement>(".r2-modal-panel");
    if (!panel || !field) return;
    const dismissOnBlankClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || field.contains(target) || target.closest("button")) return;
      resetToolbar();
    };
    panel.addEventListener("click", dismissOnBlankClick);
    return () => panel.removeEventListener("click", dismissOnBlankClick);
  }, [open, searchOpen, resetToolbar]);
  const closeSearch = () => {
    resetToolbar();
    searchButton.current?.focus({ preventScroll: true });
  };
  const term = open && searchOpen ? query.trim().toLowerCase() : "";
  const sourceFolders = useMemo(() => new Set(
    sources.filter(item => item.type === "folder").map(item => item.key)
  ), [sources]);
  const folderCount = sourceFolders.size;
  const fileCount = sources.length - folderCount;
  const summary = sources.length === 1 ? sources[0].name : [
    fileCount ? tx("{count} 个文件", { count: fileCount }) : "",
    folderCount ? tx("{count} 个文件夹", { count: folderCount }) : "",
  ].filter(Boolean).join(" · ");
  const results = useFolderSearch(term, nodes, onLoad);
  const selectedKey = selectedPath.join("/") + "/";
  const root = t("nav.files");
  const prefix = selectedKey === "/" ? "" : selectedKey;
  const includesSource = (path: string[]) => path.some((_, index) => sourceFolders.has(path.slice(0, index + 1).join("/") + "/"));
  const insideSource = includesSource(selectedPath);
  const sameLocation = sources.every(item => item.key === prefix + item.name + (item.type === "folder" ? "/" : ""));
  const unavailable = insideSource || !nodes[selectedKey]?.loaded || Boolean(nodes[selectedKey]?.error);
  const breadcrumbs = [root, ...selectedPath];
  const revealSelection = useCallback((element: HTMLDivElement | null) => {
    element?.scrollIntoView({ block: "nearest" });
  }, []);

  const renderFolder = (item?: Item, depth = 0, result = false): ReactNode => {
    const key = item?.key ?? "/";
    const name = item?.name ?? root;
    const path = pathFor(key);
    const node = nodes[key];
    const selected = selectedKey === key;
    const denied = item?.access === "deny_visible" || item?.access === "deny_hidden";
    const locked = node?.unlockRequired || item?.access === "password_required";
    const blocked = denied || (result ? includesSource(path) : sourceFolders.has(key));
    const expandable = !result && !blocked && !locked && (!node?.loaded || node.folders.length > 0 || Boolean(node.error));
    const expanded = expandable && expandedKeys.has(key);
    const indent = Math.min(depth, 6) * 18;
    const hint = denied ? tx("没有访问权限") : blocked ? tx("不能选择自身或子文件夹") : locked ? tx("请先解锁此文件夹") : name;
    return (
      <div key={key} className="relative">
        <div ref={selected && !result ? revealSelection : undefined}
          className={`flex min-h-11 items-center rounded-lg pr-3 text-sm sm:min-h-10 ${selected
            ? "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300"
            : blocked ? "opacity-50" : "text-slate-700 hover:bg-slate-50 dark:text-gray-200 dark:hover:bg-gray-800"}`}
          style={{ paddingLeft: result ? 12 : indent + 2 }}>
          {!result && (expandable ? (
            <button type="button" aria-expanded={expanded} aria-label={`${expanded ? t("details.collapse") : t("common.expand")} ${name}`}
              className="flex size-10 shrink-0 items-center justify-center text-slate-400 hover:text-blue-600 sm:size-9 dark:hover:text-blue-300"
              onClick={() => onToggle(path)}>
              <ChevronRight className={`size-4 transition-transform ${expanded ? "rotate-90" : ""}`} />
            </button>
          ) : <span className="w-10 shrink-0 sm:w-9" />)}
          <button type="button" aria-pressed={selected} title={hint} disabled={blocked}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left disabled:cursor-not-allowed sm:min-h-10"
            onClick={() => {
              if (searchOpen) resetToolbar();
              if (locked) onUnlockRequest(path, item);
              else onSelect(path);
            }}>
            <span className="relative size-6 shrink-0">
              <img src={getFileIconSrc("folder", name)} alt="" className="size-6" />
              {(locked || item?.locked) && <span className="absolute -right-1 -bottom-0.5 rounded-full bg-amber-500 p-0.5 text-white">
                <LockKeyhole aria-label={hint} className="size-2.5" />
              </span>}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{name}</span>
              {result && <span className="block truncate text-xs font-normal text-slate-500 dark:text-slate-400">
                {[root, ...path.slice(0, -1)].join(" / ")}
              </span>}
            </span>
            {selected && <Check className="size-4 shrink-0" strokeWidth={2.5} />}
          </button>
        </div>
        {expanded && <div className="relative">
          <span aria-hidden className="absolute inset-y-0 w-px bg-slate-100 dark:bg-gray-800" style={{ left: indent + 20 }} />
          {!node || node.loading ? (
            <div className="py-2 text-xs text-slate-400" style={{ paddingLeft: indent + 40 }}>{t("move.loading")}</div>
          ) : node.error ? (
            <div className="flex items-center gap-2 py-2 text-xs text-slate-500" style={{ paddingLeft: indent + 40 }}>
              {tx(node.error)}
              <button type="button" className="text-blue-600" onClick={() => onLoad(path)}>{t("common.retry")}</button>
            </div>
          ) : node.folders.map(folder => renderFolder(folder, depth + 1))}
        </div>}
      </div>
    );
  };

  return (
    <Modal open={open} title={t("move.title", { action })} showHeaderClose onClose={onClose} onExited={resetToolbar}
      busy={processing} busyLabel={t("move.progress", { action })}
      panelClassName="max-w-[94vw] sm:max-w-[600px] h-[min(660px,calc(100dvh-1.5rem))]"
      contentClassName="p-0! overscroll-contain [&>div:first-child]:h-full"
      footer={
        <div className="flex flex-col gap-2 py-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t("move.target")}{sameLocation && !term && <span> · {tx("请选择其他目标位置")}</span>}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[13px]" title={breadcrumbs.join(" / ")}>
              {selectedPath.length > 0 && <>
                <span className="min-w-0 truncate text-slate-500 dark:text-slate-400">{breadcrumbs.slice(0, -1).join(" › ")}</span>
                <ChevronRight className="size-3.5 shrink-0 text-slate-400" />
              </>}
              <span className="max-w-[75%] shrink-0 truncate font-medium">{breadcrumbs[breadcrumbs.length - 1]}</span>
            </div>
          </div>
          <div className="flex shrink-0 justify-end gap-2">
            <button type="button" onClick={onClose} disabled={processing}
              className="min-h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium shadow-sm sm:min-h-9 dark:border-gray-700 dark:bg-gray-800">
              {t("common.cancel")}
            </button>
            <button type="button" onClick={onSubmit} disabled={processing || unavailable || sameLocation || !!term}
              title={sameLocation ? tx("请选择其他目标位置") : undefined}
              className="min-h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9">
              <ActionButtonContent busy={processing} label={t("move.here", { action })} busyLabel={t("move.progress", { action })} />
            </button>
          </div>
        </div>
      }>
      <div className="flex h-full flex-col gap-2.5 px-3 pt-3 pb-2 sm:gap-3 sm:px-5 sm:pt-4">
        <div className="flex shrink-0 items-center gap-2">
          {searchOpen ? (
            <div className="relative h-9 min-w-0 flex-1 sm:h-8">
              <input ref={searchInput} autoFocus type="text" role="searchbox" aria-label={tx("搜索文件夹")} placeholder={tx("搜索文件夹")}
                value={query} onChange={event => setQuery(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
                  event.stopPropagation();
                  closeSearch();
                }}
                className="block h-full w-full rounded-lg border border-slate-200 bg-transparent pr-9 pl-2.5 text-base outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/10 sm:pr-8 sm:text-[13px] dark:border-gray-700" />
              <button type="button" onClick={closeSearch} aria-label={tx("关闭搜索")} title={tx("关闭搜索")}
                className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700 sm:w-8 dark:hover:text-slate-200">
                <X aria-hidden className="size-4" />
              </button>
            </div>
          ) : (
            <button type="button" aria-expanded={detailsOpen} onClick={() => setToolbar(detailsOpen ? "summary" : "details")}
              className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg bg-slate-50 px-2.5 text-left text-[13px] whitespace-nowrap hover:bg-slate-100 sm:h-8 sm:px-3 dark:bg-gray-800/70 dark:hover:bg-gray-800">
              <span className="truncate font-medium">{tx("已选 {count} 项", { count: sources.length })}</span>
              <span className="hidden min-w-0 flex-1 truncate text-xs text-slate-500 min-[480px]:block dark:text-slate-400" title={summary}>{summary}</span>
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-blue-600 dark:text-blue-400">
                <span className="hidden sm:inline">{detailsOpen ? t("details.collapse") : t("common.expand")}</span>
                <ChevronDown aria-hidden className={`size-3.5 ${detailsOpen ? "rotate-180" : ""}`} />
              </span>
            </button>
          )}
          {canSearch && (
            <button type="button" ref={searchButton} aria-expanded={searchOpen}
              title={tx("搜索文件夹")}
              onClick={() => searchOpen ? searchInput.current?.focus() : setToolbar("search")}
              className={toolbarButtonClass}>
              <Search aria-hidden className="size-4 text-blue-500 dark:text-blue-400" />
              {tx("搜索")}
            </button>
          )}
          {onNewFolder && (
            <button type="button" disabled={unavailable || !!term} onClick={onNewFolder}
              aria-label={t("mkdir.title")} title={t("mkdir.title")}
              className={toolbarButtonClass}>
              <span aria-hidden className="relative size-5 shrink-0">
                <img src={getFileIconSrc("folder", "")} alt="" className="size-5" />
                <Plus strokeWidth={3} className="absolute -right-0.5 bottom-0 size-2.5 rounded-full bg-blue-600 p-px text-white ring-1 ring-white dark:ring-gray-900" />
              </span>
              <span className="hidden min-[400px]:inline">{t("mkdir.title")}</span>
            </button>
          )}
        </div>
        {detailsOpen && <div className="shrink-0"><SourceList sources={sources} formatSize={formatSize} /></div>}
        <div key={term} className="min-h-32 flex-1 overflow-y-auto overscroll-contain">
          {!term ? renderFolder() : <>
            {results.matches.map(item => renderFolder(item, 0, true))}
            <div role="status" className={`flex flex-col items-center gap-2 py-4 text-center text-xs text-slate-500 dark:text-slate-400 ${results.searching && !results.matches.length ? "h-full justify-center" : ""}`}>
              {results.searching ? <DashRing aria-label={t("move.loading")} className="size-5 text-blue-600 dark:text-blue-400" /> : <>
                {!results.matches.length && !results.failed.length && !results.pending.length && <span>{tx("未找到匹配的文件夹")}</span>}
                {!!results.pending.length && <button type="button" onClick={results.more} className="p-2 text-sm text-blue-600 dark:text-blue-400">{tx("继续搜索")}</button>}
                {!!results.failed.length && <span>{tx("部分目录读取失败")}
                  <button type="button" className="ml-2 text-blue-600" onClick={() => onLoad(pathFor(results.failed[0]))}>{t("common.retry")}</button>
                </span>}
              </>}
            </div>
          </>}
        </div>
      </div>
    </Modal>
  );
}
