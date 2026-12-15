"use client";

import { useEffect, useRef, useState } from "react";
import libarchivePackage from "libarchive.js/package.json";
import { Archive, ChevronDown, ChevronRight, ChevronsDownUp, Download, Eye, EyeOff, File as FileIcon, FolderOpen, LockKeyhole, Menu, MoreHorizontal, Search, X } from "lucide-react";
import ArtVideoPlayer from "./ArtVideoPlayer";
import AudioPreviewPlayer from "./AudioPreviewPlayer";
import LocalEpubPreview from "./LocalEpubPreview";
import LocalImagePreview from "./LocalImagePreview";
import LocalModelPreview from "./LocalModelPreview";
import LocalPdfPreview from "./LocalPdfPreview";
import TextPreviewPanel from "./TextPreviewPanel";
import ZiziyiOfficeFrame from "./ZiziyiOfficeFrame";
import { buildMlightCadPreviewUrl } from "@/lib/mlightcad";
import { getFileIconSrc } from "@/lib/file-icons";
import { SAFE_PREVIEW_SETTINGS, resolvePreviewKind } from "@/lib/preview-policy";
import { useResponsivePreviewToolbar } from "./useResponsivePreviewToolbar";
import LoadingState from "./LoadingState";
import { useI18n } from "./I18nProvider";

type ArchiveNode = {
  name: string;
  path: string;
  directory: boolean;
  size?: number;
  entry?: ArchiveEntry;
  children: ArchiveNode[];
};

type ArchiveEntry = {
  size?: number;
  extract: () => Promise<Blob>;
};

type ArchiveTreeEntry = {
  path: string;
  directory: boolean;
  size?: number;
  entry?: ArchiveEntry;
};

type LibarchiveReader = {
  close: () => Promise<void>;
  getFilesArray: () => Promise<Array<{ file: unknown; path: string }>>;
  hasEncryptedData: () => Promise<boolean | null>;
  usePassword: (password: string) => Promise<void>;
};

type LibarchiveCompressedFile = { name: string; size?: number; extract: () => Promise<File> };

const isLibarchiveCompressedFile = (value: unknown): value is LibarchiveCompressedFile => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<LibarchiveCompressedFile>;
  return typeof candidate.name === "string" && typeof candidate.extract === "function";
};

const withTimeout = <T,>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> => new Promise((resolve, reject) => {
  const timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  promise.then(
    (value) => { window.clearTimeout(timer); resolve(value); },
    (reason) => { window.clearTimeout(timer); reject(reason); },
  );
});

const toArchiveEntries = (entries: Array<{ file: unknown; path: string }>) => entries.flatMap(({ file: compressedFile, path }) => {
  if (!isLibarchiveCompressedFile(compressedFile)) return [];
  return [{
    compressedFile,
    treeEntry: {
      path: `${path ?? ""}${compressedFile.name}`,
      directory: false,
      size: compressedFile.size,
      entry: {
        size: compressedFile.size,
        extract: () => compressedFile.extract(),
      },
    } satisfies ArchiveTreeEntry,
  }];
});

type EntryPreview =
  | { kind: "empty" }
  | { kind: "folder"; node: ArchiveNode }
  | { kind: "loading" }
  | { kind: "unsupported"; message: string }
  | { kind: "error"; message: string }
  | { kind: "text"; text: string }
  | { kind: "image" | "pdf" | "audio" | "video" | "model" | "cad" | "ebook" | "office"; url: string };

type PreviewableKind = "text" | "image" | "pdf" | "audio" | "video" | "model" | "cad" | "ebook" | "office";
type OperationNotice = { kind: "success" | "error" | "warning" | "info"; message: string };

const localPreviewKind = (name: string): PreviewableKind | "unsupported" => {
  // Archive entries never leave the browser, so Office files can use the
  // bundled ZIZIYI bridge even when the team's top-level Office source is off.
  if (/^(doc|docx|ppt|pptx|xls|xlsx)$/.test(getExtension(name))) return "office";
  const kind = resolvePreviewKind(name, SAFE_PREVIEW_SETTINGS);
  return kind === "text" || kind === "image" || kind === "pdf" || kind === "audio" || kind === "video" || kind === "model" || kind === "cad" || kind === "ebook"
    ? kind
    : "unsupported";
};

const getExtension = (name: string) => name.includes(".") ? name.split(".").pop()!.toLocaleLowerCase() : "";

const archiveErrorMessage = (reason: unknown) => {
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  return "";
};

const shouldRequestArchivePassword = (reason: unknown, archiveName: string) => {
  const message = archiveErrorMessage(reason);
  if (/(?:passphrase|password|encrypted|encryption|decrypt|密码|口令)/i.test(message)) return true;

  // libarchive can report an unencrypted/unknown status for 7Z and RAR until it
  // actually attempts to extract an encrypted entry. Some builds surface that
  // late failure as a generic CRC/decompression error instead of a password error.
  const extension = getExtension(archiveName);
  if (extension !== "7z" && extension !== "rar") return false;
  if (!message.trim()) return true;
  return /(?:bad (?:7-zip|rar).*data|(?:7-zip|rar).*(?:crc|data)|(?:crc|checksum) error|corrupt(?:ed)? input data|(?:lzma|xz).*data error|internal error extracting rar)/i.test(message);
};

const formatSize = (bytes?: number) => {
  if (!Number.isFinite(bytes ?? NaN)) return "—";
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};

const mimeType = (extension: string) => {
  const types: Record<string, string> = {
    pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac",
    mp4: "video/mp4", webm: "video/webm", m4v: "video/x-m4v",
    glb: "model/gltf-binary", gltf: "model/gltf+json", obj: "model/obj", stl: "model/stl", "3mf": "model/3mf", dae: "model/vnd.collada+xml", wrl: "model/vrml",
    dwg: "application/acad", dxf: "image/vnd.dxf", dwt: "application/acad", epub: "application/epub+zip",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  return types[extension] ?? "application/octet-stream";
};

const sortTree = (node: ArchiveNode) => {
  node.children.sort((left, right) => Number(right.directory) - Number(left.directory) || left.name.localeCompare(right.name, "zh-CN", { numeric: true }));
  node.children.forEach(sortTree);
};

const countArchiveDescendants = (node: ArchiveNode): { folders: number; files: number } => node.children.reduce(
  (totals, child) => {
    if (!child.directory) return { folders: totals.folders, files: totals.files + 1 };
    const nested = countArchiveDescendants(child);
    return { folders: totals.folders + 1 + nested.folders, files: totals.files + nested.files };
  },
  { folders: 0, files: 0 },
);

const buildTree = (files: ArchiveTreeEntry[]) => {
  const root: ArchiveNode = { name: "压缩包", path: "", directory: true, children: [] };
  const map = new Map<string, ArchiveNode>([["", root]]);
  files.forEach((item) => {
    const normalized = item.path.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!normalized) return;
    const parts = normalized.split("/").filter(Boolean);
    let parent = root;
    parts.forEach((part, index) => {
      const path = parts.slice(0, index + 1).join("/");
      const isLast = index === parts.length - 1;
      const directory = !isLast || item.directory;
      let node = map.get(path);
      if (!node) {
        node = { name: part, path, directory, children: [] };
        map.set(path, node);
        parent.children.push(node);
      }
      if (isLast) {
        node.directory = item.directory;
        node.entry = item.directory ? undefined : item.entry;
        node.size = item.directory ? undefined : item.size;
      }
      parent = node;
    });
  });
  sortTree(root);
  return { root, map };
};

const nodeIcon = (node: ArchiveNode) => {
  return <img src={getFileIconSrc(node.directory ? "folder" : "file", node.name)} alt="" aria-hidden="true" className="h-5 w-5 shrink-0 object-contain" draggable={false} />;
};

export default function LocalZipPreview({ canDownload = true, sourceUrl, name = "压缩包", size, onNotify }: { canDownload?: boolean; sourceUrl: string; name?: string; size?: number; onNotify?: (notice: OperationNotice) => void }) {
  const { tx } = useI18n();
  const mobileActionsRef = useRef<HTMLDivElement>(null);
  const searchHeaderRef = useRef<HTMLDivElement>(null);
  const archiveReaderRef = useRef<LibarchiveReader | null>(null);
  const archiveEncryptedRef = useRef(false);
  const passwordAttemptedRef = useRef(false);
  const pendingUnlockPathRef = useRef("");
  const [tree, setTree] = useState<ArchiveNode | null>(null);
  const [nodeMap, setNodeMap] = useState(new Map<string, ArchiveNode>());
  const [expanded, setExpanded] = useState(() => new Set<string>());
  const [selectedPath, setSelectedPath] = useState("");
  const [preview, setPreview] = useState<EntryPreview>({ kind: "empty" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const tooLarge = Number.isFinite(size ?? NaN) && (size ?? 0) > 250 * 1024 * 1024;
  const selectedNode = nodeMap.get(selectedPath) ?? tree;
  const nodes = [...nodeMap.values()];
  const fileCount = nodes.filter((node) => !node.directory).length;
  const folderCount = Math.max(0, nodes.filter((node) => node.directory).length - 1);
  const uncompressedSize = nodes.filter((node) => !node.directory).reduce((total, node) => total + (node.size ?? 0), 0);
  const hasUncompressedSize = nodes.some((node) => !node.directory && node.size !== undefined);

  useEffect(() => {
    if (!searchOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (searchHeaderRef.current?.contains(event.target as Node)) return;
      setSearchOpen(false);
      setQuery("");
    };
    window.document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => window.document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [searchOpen]);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let libarchiveReader: LibarchiveReader | null = null;
    const resetFrame = window.requestAnimationFrame(() => { if (!disposed) setMobileTreeOpen(false); });
    if (tooLarge) return () => { disposed = true; window.cancelAnimationFrame(resetFrame); controller.abort(); };
    setLoading(true);
    setError("");
    setTree(null);
    setNodeMap(new Map());
    setPasswordRequired(false);
    setPassword("");
    setPasswordError("");
    setUnlocking(false);
    archiveEncryptedRef.current = false;
    passwordAttemptedRef.current = false;
    pendingUnlockPathRef.current = "";
    void (async () => {
      try {
        const file = await withTimeout((async (): Promise<File> => {
          const response = await fetch(sourceUrl, { signal: controller.signal });
        if (!response.ok) throw new Error(`读取压缩包失败（${response.status}）`);
        const length = Number(response.headers.get("content-length") ?? 0);
        if (length > 250 * 1024 * 1024) throw new Error("压缩包超过 250 MB，请下载后在本地解压");
        const blob = await response.blob();
        return new File([blob], name, { type: blob.type || "application/octet-stream" });
        })(), 120_000, "压缩包读取超时，请检查网络后重试");
        const { Archive: Libarchive } = await import("libarchive.js");
        Libarchive.init({ workerUrl: `/libarchive/${libarchivePackage.version}/worker-bundle.js` });
        const reader = await withTimeout(
          Libarchive.open(file) as unknown as Promise<LibarchiveReader>,
          90_000,
          "压缩包解析超时，文件可能损坏或格式不兼容",
        );
        libarchiveReader = reader;
        archiveReaderRef.current = reader;
        const encrypted = await withTimeout(reader.hasEncryptedData(), 30_000, "加密状态检测超时，文件可能损坏或格式不兼容");
        if (disposed) return;
        if (encrypted) {
          archiveEncryptedRef.current = true;
          setPasswordRequired(true);
          return;
        }
        const entries = await withTimeout(reader.getFilesArray(), 90_000, "压缩包目录读取超时，文件可能损坏或格式不兼容");
        const next = buildTree(toArchiveEntries(entries).map(({ treeEntry }) => treeEntry));
        if (disposed) return;
        setTree(next.root);
        setNodeMap(next.map);
        setExpanded(new Set(next.root.children.filter((node) => node.directory).map((node) => node.path)));
        setSelectedPath("");
      } catch (reason) {
        controller.abort();
        if (!disposed && libarchiveReader && shouldRequestArchivePassword(reason, name)) {
          archiveEncryptedRef.current = true;
          setPasswordRequired(true);
        } else if (!disposed && (reason as { name?: unknown })?.name !== "AbortError") {
          setError(reason instanceof Error ? reason.message : "压缩包解析失败");
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    })();
    return () => {
      disposed = true;
      window.cancelAnimationFrame(resetFrame);
      controller.abort();
      if (archiveReaderRef.current === libarchiveReader) archiveReaderRef.current = null;
      void libarchiveReader?.close().catch(() => undefined);
    };
  }, [name, sourceUrl, tooLarge]);

  useEffect(() => {
    let disposed = false;
    let objectUrl = "";
    void (async () => {
      if (!selectedNode) {
        setPreview({ kind: "empty" });
        return;
      }
      if (selectedNode.directory) {
        setPreview({ kind: "folder", node: selectedNode });
        return;
      }
      if (!selectedNode.entry) {
        setPreview({ kind: "error", message: "无法读取该文件在压缩包中的数据记录。" });
        return;
      }
      const extension = getExtension(selectedNode.name);
      const kind = localPreviewKind(selectedNode.name);
      if (kind === "unsupported") {
        setPreview({ kind, message: "此文件格式暂未纳入浏览器本地预览范围。为避免将文件提交至外部服务，请下载后使用本地应用打开。" });
        return;
      }
      const limit = kind === "text" ? 5 * 1024 * 1024 : 120 * 1024 * 1024;
      if ((selectedNode.size ?? 0) > limit) {
        setPreview({ kind: "unsupported", message: `该文件体积超过本地${kind === "text" ? "文本" : "文件"}预览上限（${formatSize(limit)}），请下载后查看。` });
        return;
      }
      setPreview({ kind: "loading" });
      try {
        if (kind === "text") {
          const text = await (await selectedNode.entry.extract()).text();
          if (disposed) return;
          let displayText = text;
          if (extension === "json") {
            try { displayText = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Keep the original malformed JSON. */ }
          }
          setPreview({ kind, text: displayText });
        } else {
          const blob = await selectedNode.entry.extract();
          if (disposed) return;
          objectUrl = URL.createObjectURL(new Blob([blob], { type: mimeType(extension) }));
          setPreview({ kind, url: objectUrl });
        }
      } catch (reason) {
        if (!disposed && shouldRequestArchivePassword(reason, name)) {
          pendingUnlockPathRef.current = selectedNode.path;
          archiveEncryptedRef.current = true;
          setPassword("");
          setPasswordError(passwordAttemptedRef.current ? "密码错误，或该压缩包采用了当前浏览器不支持的加密方式。" : "");
          setPasswordRequired(true);
          return;
        }
        if (!disposed) setPreview({
          kind: "error",
          message: archiveEncryptedRef.current
            ? "文件解密失败，请重新打开压缩包并确认密码是否正确。"
            : kind === "text"
              ? "无法解码此文本文件，文件可能使用了不兼容的字符编码。"
              : "文件解压失败，压缩包可能已损坏或采用了不兼容的加密方式。",
        });
      }
    })();
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [name, selectedNode]);

  useEffect(() => {
    if (!mobileActionsOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!mobileActionsRef.current?.contains(event.target as Node)) setMobileActionsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileActionsOpen(false);
    };
    window.document.addEventListener("pointerdown", closeOnOutsidePress);
    window.document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.document.removeEventListener("pointerdown", closeOnOutsidePress);
      window.document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileActionsOpen]);

  const unlockArchive = async () => {
    const reader = archiveReaderRef.current;
    const value = password;
    const pendingPath = pendingUnlockPathRef.current;
    if (!reader) {
      setPasswordError("压缩包会话已失效，请关闭预览后重新打开。");
      return;
    }
    if (!value) {
      setPasswordError("请输入压缩包密码。");
      return;
    }
    setUnlocking(true);
    setPasswordError("");
    passwordAttemptedRef.current = true;
    try {
      await withTimeout(reader.usePassword(value), 15_000, "密码提交超时，请重试");
      const entries = await withTimeout(reader.getFilesArray(), 90_000, "目录解密超时，请确认密码是否正确");
      const normalizedEntries = toArchiveEntries(entries);
      const smallEntries = normalizedEntries
        .filter(({ compressedFile }) => (compressedFile.size ?? 0) <= 8 * 1024 * 1024)
        .sort((left, right) => (left.compressedFile.size ?? 0) - (right.compressedFile.size ?? 0));
      const verificationEntry = smallEntries.find(({ treeEntry }) => treeEntry.path === pendingPath) ?? smallEntries[0];
      if (verificationEntry) {
        await withTimeout(verificationEntry.compressedFile.extract(), 45_000, "密码验证超时，请重试");
      }
      const next = buildTree(normalizedEntries.map(({ treeEntry }) => treeEntry));
      const resumePath = pendingPath && next.map.has(pendingPath) ? pendingPath : "";
      setTree(next.root);
      setNodeMap(next.map);
      setExpanded(new Set(next.root.children.filter((node) => node.directory).map((node) => node.path)));
      setSelectedPath(resumePath);
      setPassword("");
      setPasswordRequired(false);
      archiveEncryptedRef.current = true;
      pendingUnlockPathRef.current = "";
      onNotify?.({ kind: "success", message: "压缩包已解锁" });
    } catch {
      setPasswordError("密码错误，或该压缩包采用了当前浏览器不支持的加密方式。");
    } finally {
      setUnlocking(false);
    }
  };

  const downloadEntry = async () => {
    if (!canDownload || !selectedNode?.entry) return;
    try {
      const blob = await selectedNode.entry.extract();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = selectedNode.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      onNotify?.({ kind: "success", message: tx("已开始下载「{name}」", { name: selectedNode.name }) });
    } catch (reason) {
      if (shouldRequestArchivePassword(reason, name)) {
        pendingUnlockPathRef.current = selectedNode.path;
        archiveEncryptedRef.current = true;
        setPassword("");
        setPasswordError(passwordAttemptedRef.current ? "密码错误，或该压缩包采用了当前浏览器不支持的加密方式。" : "");
        setPasswordRequired(true);
        onNotify?.({ kind: "warning", message: "该文件需要压缩包密码，请先解锁" });
        return;
      }
      setPreview({ kind: "error", message: "提取文件失败，无法完成下载。" });
      onNotify?.({ kind: "error", message: archiveEncryptedRef.current ? "文件提取失败，请确认压缩包密码是否正确" : "压缩包内文件提取失败，无法下载" });
    }
  };

  const filteredPaths = (() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return null;
    const paths = new Set<string>();
    nodes.forEach((node) => {
      if (!node.path.toLocaleLowerCase().includes(normalized)) return;
      paths.add(node.path);
      const parts = node.path.split("/");
      while (parts.length > 1) { parts.pop(); paths.add(parts.join("/")); }
    });
    return paths;
  })();

  const selectNode = (node: ArchiveNode) => {
    setSelectedPath(node.path);
    if (node.directory) setExpanded((current) => { const next = new Set(current); if (next.has(node.path)) next.delete(node.path); else next.add(node.path); return next; });
    else setMobileTreeOpen(false);
  };

  const renderNodes = (items: ArchiveNode[], depth = 0): React.ReactNode => items.map((node) => {
    if (filteredPaths && !filteredPaths.has(node.path)) return null;
    const isExpanded = expanded.has(node.path) || Boolean(query.trim());
    const selected = selectedNode?.path === node.path;
    return <div key={node.path}><button type="button" onClick={() => selectNode(node)} className={`flex h-9 w-full items-center gap-1.5 pr-2 text-left text-xs ${selected ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800 dark:hover:text-gray-100"}`} style={{ paddingLeft: `${8 + depth * 14}px` }}>{node.directory ? <span className="flex h-6 w-4 shrink-0 items-center justify-center text-gray-400 dark:text-gray-500">{isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</span> : <span className="w-4 shrink-0" />}{nodeIcon(node)}<span className="min-w-0 flex-1 truncate" title={node.path}>{node.name}</span>{!node.directory ? <span className="shrink-0 text-[10px] text-gray-400 dark:text-gray-500">{formatSize(node.size)}</span> : null}</button>{node.directory && isExpanded ? renderNodes(node.children, depth + 1) : null}</div>;
  });

  const breadcrumbs = selectedNode?.path ? selectedNode.path.split("/") : [];
  const renderPreview = () => {
    if (!selectedNode || preview.kind === "empty") return <EmptyArchiveState onOpenDirectory={() => setMobileTreeOpen(true)} />;
    if (preview.kind === "loading") return <LoadingState variant="preview" label={tx("正在解压文件…")} className="bg-white dark:bg-gray-950" />;
    if (preview.kind === "folder") {
      const totals = countArchiveDescendants(preview.node);
      return <div className="flex h-full items-center justify-center p-6"><div className="w-full max-w-sm rounded-xl border border-blue-100 bg-blue-50/60 p-6 text-center dark:border-blue-900 dark:bg-blue-950/20"><FolderOpen className="mx-auto h-12 w-12 text-blue-500" /><div className="mt-3 truncate font-medium text-gray-900 dark:text-gray-100">{preview.node.name}</div><div className="mt-1 text-sm text-gray-500 dark:text-gray-400">{tx("包含 {folders} 个文件夹、{files} 个文件", { folders: totals.folders, files: totals.files })}</div><button type="button" onClick={() => setMobileTreeOpen(true)} className="mx-auto mt-5 inline-flex h-9 items-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 md:hidden dark:bg-blue-600 dark:hover:bg-blue-500"><FolderOpen className="h-4 w-4" />{tx("打开文件目录")}<ChevronRight className="h-4 w-4" /></button><div className="mt-4 hidden text-xs text-blue-700 md:block dark:text-blue-300">{tx("从左侧目录选择文件即可在此处预览")}</div></div></div>;
    }
    if (preview.kind === "unsupported" || preview.kind === "error") return <div className="flex h-full items-center justify-center bg-white p-6 text-center dark:bg-gray-950"><div className="max-w-md"><FileIcon className="mx-auto h-12 w-12 text-gray-300 dark:text-gray-600" /><div className="mt-4 font-medium text-gray-800 dark:text-gray-100">{tx(preview.kind === "unsupported" ? "暂不支持本地预览" : "文件读取失败")}</div><div className={`mt-2 text-sm leading-6 ${preview.kind === "error" ? "text-red-600 dark:text-red-300" : "text-gray-500 dark:text-gray-400"}`}>{tx(preview.message)}</div>{selectedNode.entry ? <button type="button" onClick={() => void downloadEntry()} className="mt-5 inline-flex h-9 items-center gap-2 rounded-md bg-blue-600 px-4 text-sm text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"><Download className="h-4 w-4" />{tx("下载此文件")}</button> : null}</div></div>;
    if (preview.kind === "text") return <TextPreviewPanel key={selectedNode.name} name={selectedNode.name} text={preview.text} />;
    if (preview.kind === "image") return <LocalImagePreview canDownload={canDownload} sourceUrl={preview.url} name={selectedNode.name} onNotify={onNotify} />;
    if (preview.kind === "pdf") return <LocalPdfPreview canDownload={canDownload} sourceUrl={preview.url} name={selectedNode.name} onNotify={onNotify} />;
    if (preview.kind === "office") return <ZiziyiOfficeFrame key={selectedNode.path} sourceUrl={preview.url} fileName={selectedNode.name} userId="archive-viewer" userName={tx("压缩包预览")} mode="view" className="bg-white dark:bg-gray-950" />;
    if (preview.kind === "ebook") return <LocalEpubPreview sourceUrl={preview.url} name={selectedNode.name} size={selectedNode.size} />;
    if (preview.kind === "model") return <LocalModelPreview canDownload={canDownload} sourceUrl={preview.url} name={selectedNode.name} onNotify={onNotify} />;
    if (preview.kind === "cad") {
      const cadUrl = buildMlightCadPreviewUrl(preview.url, selectedNode.name);
      return cadUrl ? <iframe src={cadUrl} className="h-full w-full border-0 bg-white dark:bg-gray-950" title={tx("CAD 预览：{name}", { name: selectedNode.name })} allowFullScreen /> : <div className="flex h-full items-center justify-center bg-white px-6 text-center text-sm text-red-600 dark:bg-gray-950 dark:text-red-300">{tx("CAD 预览器地址未配置")}</div>;
    }
    if (preview.kind === "audio") return <div className="h-full overflow-hidden bg-white dark:bg-gray-900"><AudioPreviewPlayer name={selectedNode.name} keyPath={selectedNode.path} url={preview.url} size={selectedNode.size} onDownload={canDownload ? downloadEntry : undefined} /></div>;
    if (!canDownload) return <video src={preview.url} controls controlsList="nodownload" playsInline className="h-full w-full bg-black" />;
    return <div className="h-full overflow-hidden bg-black"><ArtVideoPlayer url={preview.url} title={selectedNode.name} /></div>;
  };

  const mobileActions = [
    ...(canDownload && selectedNode?.entry ? [{ id: "download", label: tx("下载当前文件"), shortLabel: tx("下载"), icon: <Download className="h-4 w-4" />, disabled: false, run: () => { void downloadEntry(); } }] : []),
    ...(selectedNode?.path ? [{ id: "parent", label: tx("返回上级目录"), shortLabel: tx("上级"), icon: <FolderOpen className="h-4 w-4" />, disabled: false, run: () => { const parts = selectedNode.path.split("/"); parts.pop(); setSelectedPath(parts.join("/")); } }] : []),
    ...(selectedNode?.path ? [{ id: "root", label: tx("返回压缩包根目录"), shortLabel: tx("根目录"), icon: <Archive className="h-4 w-4" />, disabled: false, run: () => setSelectedPath("") }] : []),
    { id: "expand", label: tx("展开全部目录"), shortLabel: tx("展开"), icon: <ChevronsDownUp className="h-4 w-4" />, disabled: false, run: () => setExpanded(new Set(nodes.filter((node) => node.directory).map((node) => node.path))) },
    { id: "collapse", label: tx("折叠全部目录"), shortLabel: tx("折叠"), icon: <ChevronsDownUp className="h-4 w-4 rotate-180" />, disabled: false, run: () => setExpanded(new Set()) },
  ];
  const { measureRef: mobileToolbarMeasureRef, visibleCount: mobileVisibleActionCount } = useResponsivePreviewToolbar({
    fixedWidths: [32, 96],
    actionWidths: mobileActions.map(() => 44),
    moreWidth: 44,
    horizontalPadding: 12,
    fallbackVisibleCount: canDownload && selectedNode?.entry ? 1 : 0,
  });
  const mobileOverflowActions = mobileActions.slice(mobileVisibleActionCount);

  if (tooLarge) return <div className="flex h-full items-center justify-center bg-white px-6 text-center text-sm text-amber-700 dark:bg-gray-950 dark:text-amber-300">{tx("压缩包超过 250 MB。为避免浏览器内存占用过高，请下载后在本地解压。")}</div>;
  if (passwordRequired) {
    return (
      <div className="flex h-full items-center justify-center bg-white px-5 py-8 dark:bg-gray-950">
        <form
          className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900"
          onSubmit={(event) => { event.preventDefault(); void unlockArchive(); }}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300"><LockKeyhole className="h-6 w-6" /></div>
          <div className="mt-4 text-center text-base font-medium text-gray-900 dark:text-gray-100">{tx("此压缩包需要密码")}</div>
          <div className="mt-1 truncate text-center text-xs text-gray-500 dark:text-gray-400" title={name}>{name}</div>
          <label className="mt-5 block text-xs font-medium text-gray-700 dark:text-gray-300" htmlFor="archive-password">{tx("压缩包密码")}</label>
          <div className={`mt-2 flex h-10 items-center rounded-lg border bg-white px-3 dark:bg-gray-950 ${passwordError ? "border-red-400 dark:border-red-700" : "border-gray-300 focus-within:border-blue-500 dark:border-gray-700 dark:focus-within:border-blue-500"}`}>
            <input
              id="archive-password"
              autoFocus
              autoComplete="off"
              type={showPassword ? "text" : "password"}
              value={password}
              disabled={unlocking}
              onChange={(event) => { setPassword(event.target.value); if (passwordError) setPasswordError(""); }}
              placeholder={tx("请输入密码")}
              className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 disabled:opacity-60 dark:text-gray-100 dark:placeholder:text-gray-600"
            />
            <button type="button" onClick={() => setShowPassword((value) => !value)} className="ml-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200" title={tx(showPassword ? "隐藏密码" : "显示密码")} aria-label={tx(showPassword ? "隐藏密码" : "显示密码")}>
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {passwordError ? <div className="mt-2 text-xs leading-5 text-red-600 dark:text-red-300">{tx(passwordError)}</div> : <div className="mt-2 text-xs leading-5 text-gray-400 dark:text-gray-500">{tx("密码仅用于当前浏览器内解密，不会上传或保存。")}</div>}
          <button type="submit" disabled={unlocking || !password} className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500">
            {tx(unlocking ? "正在验证密码…" : "解锁并预览")}
          </button>
        </form>
      </div>
    );
  }
  if (error) return <div className="flex h-full items-center justify-center bg-white px-6 text-center text-sm text-red-600 dark:bg-gray-950 dark:text-red-300">{tx(error)}</div>;
  if (loading || !tree) return <LoadingState variant="preview" label={tx("正在解析压缩包…")} className="bg-white px-6 dark:bg-gray-950" />;

  return (
    <div className="relative flex h-full min-h-0 overflow-hidden bg-white text-gray-800 dark:bg-gray-900 dark:text-gray-100">
      <button type="button" className={`${mobileTreeOpen ? "opacity-100" : "pointer-events-none opacity-0"} absolute inset-0 z-20 bg-black/25 transition-opacity duration-300 ease-out motion-reduce:transition-none md:hidden`} onClick={() => setMobileTreeOpen(false)} aria-label={tx("关闭压缩包目录")} />
      <aside className={`${mobileTreeOpen ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-full opacity-0"} absolute inset-y-0 left-0 z-30 flex w-[min(86vw,21rem)] flex-col border-r border-gray-200 bg-white shadow-xl transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none md:pointer-events-auto md:relative md:translate-x-0 md:w-72 md:shrink-0 md:opacity-100 md:shadow-none dark:border-gray-800 dark:bg-gray-900`}>
        <div ref={searchHeaderRef} className="relative flex h-11 shrink-0 items-center border-b border-gray-200 px-3 dark:border-gray-800"><div className={`flex min-w-0 flex-1 items-center gap-1.5 transition-opacity ${searchOpen ? "opacity-0" : "opacity-100"}`}><img src="/file-icons/archivepackage.svg" alt="" aria-hidden="true" className="h-7 w-7 shrink-0 object-contain" draggable={false} /><span className="truncate text-xs font-medium text-gray-700 dark:text-gray-200" title={name}>{name}</span></div>{searchOpen ? <label className="absolute inset-y-1.5 left-2 right-20 flex items-center gap-1.5 rounded-md border border-blue-300 bg-white px-2 shadow-sm dark:border-blue-700 dark:bg-gray-950 md:right-10"><Search className="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500" /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { setSearchOpen(false); setQuery(""); } }} placeholder={tx("搜索压缩包内容")} className="min-w-0 flex-1 bg-transparent text-xs text-gray-800 outline-none placeholder:text-gray-400 dark:text-gray-100 dark:placeholder:text-gray-500" /></label> : null}<button type="button" onClick={() => { setSearchOpen((open) => !open); if (searchOpen) setQuery(""); }} className="absolute right-10 z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-blue-50 hover:text-blue-700 dark:text-gray-400 dark:hover:bg-blue-950/60 dark:hover:text-blue-300 md:right-1" title={tx(searchOpen ? "关闭搜索" : "搜索压缩包内容")} aria-label={tx(searchOpen ? "关闭搜索" : "搜索压缩包内容")}><Search className="h-4 w-4" /></button><button type="button" onClick={() => { setMobileTreeOpen(false); setSearchOpen(false); setQuery(""); }} className="absolute right-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 md:hidden dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200"><X className="h-4 w-4" /></button></div>
        <div className="min-h-0 flex-1 overflow-auto py-1">{tree ? renderNodes(tree.children) : null}{filteredPaths?.size === 0 ? <div className="px-4 py-8 text-center text-xs text-gray-400 dark:text-gray-500">{tx("没有匹配的文件或文件夹")}</div> : null}</div>
        <div className="shrink-0 border-t border-gray-200 px-3 py-2 dark:border-gray-800"><div className="truncate text-[11px] leading-5 text-gray-500 dark:text-gray-400">{tx("{folders} 个文件夹 · {files} 个文件 · 解压后 {size}", { folders: folderCount, files: fileCount, size: hasUncompressedSize ? formatSize(uncompressedSize) : tx("大小未知") })}</div></div>
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={mobileToolbarMeasureRef} className="relative flex h-11 shrink-0 items-center gap-0.5 border-b border-gray-200 bg-white px-1.5 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 md:hidden">
          <button type="button" onClick={() => setMobileTreeOpen(true)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("打开压缩包目录")} aria-label={tx("打开压缩包目录")}><Menu className="h-4 w-4" /></button>
          <span className="min-w-0 flex-1 truncate px-1 text-xs font-medium" title={selectedNode?.path || tx("压缩包")}>{selectedNode?.name || tx("压缩包")}</span>
          {mobileActions.slice(0, mobileVisibleActionCount).map((action) => <button key={action.id} type="button" disabled={action.disabled} onClick={action.run} className="inline-flex h-10 w-11 shrink-0 flex-col items-center justify-center gap-1 rounded-md leading-none hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={action.label} aria-label={action.label}>{action.icon}<span className="text-[9px] leading-[0.75rem]">{action.shortLabel}</span></button>)}
          {mobileOverflowActions.length ? <div ref={mobileActionsRef} className="relative shrink-0">
            <button type="button" onClick={() => setMobileActionsOpen((value) => !value)} className={`inline-flex h-10 w-11 flex-col items-center justify-center gap-1 rounded-md leading-none ${mobileActionsOpen ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("更多压缩包工具")} aria-label={tx("更多压缩包工具")} aria-expanded={mobileActionsOpen}><MoreHorizontal className="h-4 w-4" /><span className="text-[9px] leading-[0.75rem]">{tx("更多")}</span></button>
            {mobileActionsOpen ? (
              <div className="absolute right-0 top-11 z-40 grid w-44 gap-0.5 rounded-lg border border-gray-200 bg-white p-1.5 text-gray-700 shadow-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                {mobileOverflowActions.map((action) => <button key={action.id} type="button" disabled={action.disabled} onClick={() => { action.run(); setMobileActionsOpen(false); }} className="flex h-9 items-center gap-2 rounded-md px-2.5 text-left text-xs hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40 dark:hover:bg-blue-950/60 dark:hover:text-blue-300">{action.icon}<span>{action.label}</span></button>)}
              </div>
            ) : null}
          </div> : null}
        </div>

        <div className="hidden h-11 shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-3 dark:border-gray-800 dark:bg-gray-900 md:flex"><div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap text-xs text-gray-500 dark:text-gray-400"><button type="button" onClick={() => setSelectedPath("")} className="shrink-0 rounded px-1.5 py-1 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300">{tx("压缩包")}</button>{breadcrumbs.map((segment, index) => { const path = breadcrumbs.slice(0, index + 1).join("/"); return <span key={path} className="flex shrink-0 items-center gap-1"><ChevronRight className="h-3 w-3 text-gray-300 dark:text-gray-600" /><button type="button" onClick={() => setSelectedPath(path)} className={`max-w-40 truncate rounded px-1.5 py-1 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300 ${index === breadcrumbs.length - 1 ? "font-medium text-gray-800 dark:text-gray-100" : ""}`}>{segment}</button></span>; })}</div>{canDownload && selectedNode?.entry ? <button type="button" onClick={() => void downloadEntry()} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-gray-600 hover:bg-blue-50 hover:text-blue-700 dark:text-gray-300 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"><Download className="h-4 w-4" />{tx("下载文件")}</button> : null}</div>
        <div className="min-h-0 flex-1 overflow-hidden bg-white dark:bg-gray-950">{renderPreview()}</div>
      </main>
    </div>
  );
}

function EmptyArchiveState({ onOpenDirectory }: { onOpenDirectory: () => void }) {
  const { tx } = useI18n();
  return <div className="flex h-full items-center justify-center bg-white p-6 text-center dark:bg-gray-950"><div><Archive className="mx-auto h-14 w-14 text-blue-200 dark:text-blue-500" /><div className="mt-3 font-medium text-gray-800 dark:text-gray-100">{tx("选择一个文件开始预览")}</div><div className="mt-2 max-w-sm text-sm leading-6 text-gray-500 dark:text-gray-400">{tx("支持 PDF、图片、文本与代码、音频、视频、CAD 及 3D 模型等浏览器本地预览格式。其他格式将提供安全提示和下载入口。")}</div><button type="button" onClick={onOpenDirectory} className="mx-auto mt-5 inline-flex h-9 items-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 md:hidden dark:bg-blue-600 dark:hover:bg-blue-500"><FolderOpen className="h-4 w-4" />{tx("打开文件目录")}<ChevronRight className="h-4 w-4" /></button></div></div>;
}
