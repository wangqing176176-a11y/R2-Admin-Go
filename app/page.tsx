"use client";

import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import workspaceStyles from "./workspace-surfaces.module.css";
import JSZip from "jszip";
import AuthLandingPageIframe from "@/components/AuthLandingPageIframe";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "@/components/Modal";
import LoadingState from "@/components/LoadingState";
import DashRing from "@/components/loading-ui/DashRing";
import FadeArc from "@/components/loading-ui/FadeArc";
import FileSelectionCheckbox from "@/components/FileSelectionCheckbox";
import FileListLoadMore from "@/components/FileListLoadMore";
import BrandLogo from "@/components/BrandLogo";
import StorageSidebar, { type TransferModeOverride } from "@/components/StorageSidebar";
import SlidingTabList from "@/components/SlidingTabList";
import useFileListWindow from "@/components/useFileListWindow";
import useFileListHeaderAlignment from "@/components/useFileListHeaderAlignment";
import FolderAccessDialog from "@/components/FolderAccessDialog";
import type { FolderAccessDecision, FolderAccessMode } from "@/lib/folder-access-policy";
import ArtVideoPlayer from "@/components/ArtVideoPlayer";
import AudioPreviewPlayer from "@/components/AudioPreviewPlayer";
import LocalMediaOpenPanel from "@/components/LocalMediaOpenPanel";
import LocalPdfPreview from "@/components/LocalPdfPreview";
import PdfBrowserPreview from "@/components/PdfBrowserPreview";
import LocalImagePreview from "@/components/LocalImagePreview";
import LocalZipPreview from "@/components/LocalZipPreview";
import LocalEpubPreview from "@/components/LocalEpubPreview";
import LocalModelPreview from "@/components/LocalModelPreview";
import XMindPreviewFrame from "@/components/XMindPreviewFrame";
import PhotopeaPreviewFrame from "@/components/PhotopeaPreviewFrame";
import OfficePreviewFrame from "@/components/OfficePreviewFrame";
import ZiziyiOfficeFrame, { type ZiziyiOfficeFrameHandle } from "@/components/ZiziyiOfficeFrame";
import useFileEditorPresence, { type FileEditorParticipant } from "@/components/useFileEditorPresence";
import { decodeTextFile, encodeTextFile, type TextFileEncoding, type TextLineEnding } from "@/lib/text-encoding";
import TextPreviewPanel from "@/components/TextPreviewPanel";
import PreviewIframe from "@/components/PreviewIframe";
import cloudflareProviderIcon from "../icon/cloudflare.svg";
import dropboxProviderIcon from "../icon/dropbox.svg";
import oneDriveProviderIcon from "../icon/onedrive.svg";
import s3ProviderIcon from "../icon/s3.svg";
import webDavProviderIcon from "../icon/webdav.svg";
import { toChineseErrorMessage } from "@/lib/error-zh";
import { buildMemberImportTemplateWorkbook, buildTeamMembersExportWorkbook } from "@/lib/team-member-workbook";
import { FILE_ICON_PRELOAD_SRCS, getFileIconSrc } from "@/lib/file-icons";
import { getFileTypeLabel } from "@/lib/file-types";
import { FileListCache } from "@/lib/file-list-cache";
import {
  countUploadKeyConflicts,
  planUploadKeys,
  type UploadConflictDecision,
  type UploadConflictPolicy,
} from "@/lib/upload-conflicts";
import { buildMlightCadPreviewUrl } from "@/lib/mlightcad";
import {
  isBrowserPlayableAudioExt,
  isBrowserPlayableVideoExt,
  isLocalAudioOpenExt,
  isLocalMediaOpenExt,
  isLocalVideoOpenExt,
} from "@/lib/media-preview";
import { getPortableObjectNameError } from "@/lib/object-name";
import { assertOfficeFileSignature } from "@/lib/office-file-signature";
import { setLoadingTestMode, useLoadingTestMode, type LoadingTestMode } from "@/lib/loading-test";
import { getPreviewHintParts } from "@/lib/preview-hints";
import {
  BEST_PREVIEW_SETTINGS,
  SAFE_PREVIEW_SETTINGS,
  getLocalPreviewRenderer,
  getTeamPreviewPreset,
  previewKindNeedsSameOriginFetch,
  resolvePreviewKind,
  normalizeTeamPreviewSettings,
  type PreviewKind,
  type TeamPreviewMode,
  type TeamPreviewSettings,
} from "@/lib/preview-policy";
import { LEGAL_DOCS, LEGAL_TAB_LABELS, LEGAL_TAB_ORDER, type LegalTabKey } from "@/lib/legal-docs";
import { 
  Folder, Trash2, Upload, RefreshCw, 
  ChevronLeft, ChevronRight, Search,
  Menu, Sun, Moon, Monitor, ChevronDown, Languages, MousePointer2, MousePointerClick, History,
  Edit2, TextCursorInput,
  LogOut, ShieldCheck, Eye, EyeOff,
  Download, Link2, Copy, ArrowRightLeft, FolderOpen, X,
  Pause, Play, CircleX, CircleHelp,
  Globe, BadgeInfo, Mail, BookOpen,
  FolderPlus, FolderClosed, UserCircle2,
  HardDrive, ArrowUpDown, Share2, LayoutGrid, List as ListIcon, Ellipsis,
  Users, Crown, UserPlus, UserX, UserCheck, KeyRound, CheckCircle2, Settings2, FileSpreadsheet, AlertTriangle, Lock, Star, StarOff, ArchiveRestore, ClipboardList, CalendarDays,
  Check, ListFilter, Maximize, Minimize,
  MessageSquare, SendHorizontal, Bell, Megaphone, Paperclip, Pin, PinOff, UserRoundSearch, FileIcon, UsersRound, Quote, Forward, Flag, Save,
  Cloud, Server, Settings,
} from "lucide-react";

type ThemeMode = "system" | "light" | "dark";
type FileOpenMode = "double" | "single";
type InterfaceLanguage = "zh-CN";
const SYSTEM_SETTINGS_TABS = [
  { id: "general", label: "常规设置" },
  { id: "preview", label: "预览源配置" },
] as const;
type SystemSettingsTab = (typeof SYSTEM_SETTINGS_TABS)[number]["id"];

const THEME_STORE_KEY = "r2_admin_theme_v1";
const FILE_VIEW_STORE_KEY = "r2_admin_file_view_v1";
const STARTUP_LOCATION_STORE_KEY = "r2_admin_startup_location_v1";
const FILE_OPEN_MODE_STORE_KEY = "r2_admin_file_open_mode_v1";
const INTERFACE_LANGUAGE_STORE_KEY = "r2_admin_interface_language_v1";
const lastFileLocationKey = (userId: string) => `r2_admin_last_file_location_v1:${userId}`;
type StartupLocation = "root" | "last";
type FileLocation = { bucketId: string; path: string[] };

const readLastFileLocation = (userId: string): FileLocation | null => {
  try {
    if (localStorage.getItem(STARTUP_LOCATION_STORE_KEY) !== "last") return null;
    const saved = JSON.parse(localStorage.getItem(lastFileLocationKey(userId)) || "null");
    if (typeof saved?.bucketId === "string" && Array.isArray(saved.path)
      && saved.path.every((part: unknown) => typeof part === "string" && part.length > 0 && !part.includes("/"))) {
      return { bucketId: saved.bucketId, path: saved.path };
    }
  } catch {
    // Use the default root if local preferences cannot be read.
  }
  return null;
};
const OTP_RESEND_COOLDOWN_MS = 60_000;
type ToastKind = "success" | "error" | "warning" | "info";
type ToastPayload = { kind: ToastKind; message: string; detail?: string };
type ToastState = ToastPayload | string | null;
type ConfirmDialogOptions = {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};
type AuditLogView = {
  id: string;
  bucketId: string;
  actorUserId: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  actionLabel: string;
  itemType: "file" | "folder" | "bucket" | "share" | "system";
  itemTypeLabel: string;
  itemKey: string;
  itemName: string;
  sourceKey: string;
  targetKey: string;
  summary: string;
  status: "success" | "failed";
  metadata: Record<string, unknown>;
  createdAt: string;
};
type AuditLogColumnKey = "time" | "actor" | "action" | "object" | "path" | "status";
type AuditLogColumnWidths = Record<AuditLogColumnKey, number>;
type FileListColumnKey = "type" | "size" | "time";
type FileListColumnWidths = Record<FileListColumnKey, number>;

const AUDIT_LOG_COLUMN_MIN_WIDTHS: AuditLogColumnWidths = {
  time: 86,
  actor: 96,
  action: 78,
  object: 132,
  path: 220,
  status: 72,
};

const AUDIT_LOG_COLUMN_DEFAULT_WIDTHS: AuditLogColumnWidths = {
  time: 100,
  actor: 120,
  action: 100,
  object: 176,
  path: 360,
  status: 88,
};
const AUDIT_LOG_COLUMN_ORDER: AuditLogColumnKey[] = ["time", "actor", "action", "object", "path", "status"];

const FILE_LIST_COLUMN_ORDER: FileListColumnKey[] = ["type", "size", "time"];
const FILE_LIST_COLUMN_MIN_WIDTHS: FileListColumnWidths = {
  type: 96,
  size: 96,
  time: 96,
};
const FILE_LIST_COLUMN_MAX_WIDTHS: FileListColumnWidths = {
  type: 360,
  size: 320,
  time: 360,
};
const FILE_LIST_COLUMN_DEFAULT_WIDTHS: FileListColumnWidths = {
  type: 176,
  size: 168,
  time: 128,
};
const FILE_LIST_EXPANDED_DETAILS_COLUMN_WIDTHS: FileListColumnWidths = {
  type: 144,
  size: 140,
  time: 96,
};
const FILE_LIST_SELECTION_COLUMN_WIDTH = 28;
const FILE_LIST_NAME_MIN_WIDTH = 160;
const DETAILS_PANEL_TRANSITION_MS = 220;
const DETAILS_PANEL_SETTLE_MS = DETAILS_PANEL_TRANSITION_MS + 20;

const getFileListGridContentWidth = (element: HTMLElement) => {
  const style = window.getComputedStyle(element);
  const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
  const paddingRight = Number.parseFloat(style.paddingRight) || 0;
  return Math.max(0, element.clientWidth - paddingLeft - paddingRight);
};

const fitFileListColumnWidths = (widths: FileListColumnWidths, contentWidth: number): FileListColumnWidths => {
  const clamped = Object.fromEntries(
    FILE_LIST_COLUMN_ORDER.map((key) => [
      key,
      Math.min(FILE_LIST_COLUMN_MAX_WIDTHS[key], Math.max(FILE_LIST_COLUMN_MIN_WIDTHS[key], Math.round(widths[key]))),
    ]),
  ) as FileListColumnWidths;
  const minimumTotal = FILE_LIST_COLUMN_ORDER.reduce((sum, key) => sum + FILE_LIST_COLUMN_MIN_WIDTHS[key], 0);
  const availableTotal = Math.max(
    minimumTotal,
    Math.floor(contentWidth - FILE_LIST_SELECTION_COLUMN_WIDTH - FILE_LIST_NAME_MIN_WIDTH),
  );
  const currentTotal = FILE_LIST_COLUMN_ORDER.reduce((sum, key) => sum + clamped[key], 0);
  if (currentTotal <= availableTotal) return clamped;

  const expandableTotal = currentTotal - minimumTotal;
  const availableExpandable = Math.max(0, availableTotal - minimumTotal);
  const ratio = expandableTotal > 0 ? Math.min(1, availableExpandable / expandableTotal) : 0;
  return Object.fromEntries(
    FILE_LIST_COLUMN_ORDER.map((key) => [
      key,
      Math.round(FILE_LIST_COLUMN_MIN_WIDTHS[key] + (clamped[key] - FILE_LIST_COLUMN_MIN_WIDTHS[key]) * ratio),
    ]),
  ) as FileListColumnWidths;
};

const normalizeToast = (t: ToastState): ToastPayload | null => {
  if (!t) return null;
  if (typeof t === "string") {
    const msg = t.trim();
    const kind: ToastKind =
      /失败|错误|异常/.test(msg)
        ? "error"
        : /无权|权限不足|没有[^，。]*权限|当前身份没有|仅管理员可|协作成员不能/.test(msg)
          ? "info"
          : /请|不能|不可|未配置|不存在|失效|无效|过期|不完整|不能为空|不一致|未选择|无法|超出|冲突|已被|已加入其他|已注册/.test(msg)
          ? "warning"
          : /成功|已|完成|通过/.test(msg)
            ? "success"
            : "info";
    return { kind, message: msg };
  }
  return t;
};

const ToastVariantIcon = ({ kind }: { kind: ToastKind }) => {
  const path = kind === "success"
    ? "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2m-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9Z"
    : kind === "error"
      ? "M12 2c5.53 0 10 4.47 10 10s-4.47 10-10 10S2 17.53 2 12 6.47 2 12 2m3.59 5L12 10.59 8.41 7 7 8.41 10.59 12 7 15.59 8.41 17 12 13.41 15.59 17 17 15.59 13.41 12 17 8.41 15.59 7Z"
      : kind === "warning"
        ? ""
        : "M13 9h-2V7h2m0 10h-2v-6h2m-1-9A10 10 0 0 0 2 12a10 10 0 0 0 10 10 10 10 0 0 0 10-10A10 10 0 0 0 12 2Z";
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      className="r2-toast-icon"
      style={{
        display: "inline-block",
        width: 20,
        height: 20,
        marginInlineEnd: 8,
        flexShrink: 0,
        color: "#fff",
        fill: "currentColor",
        userSelect: "none",
      }}
    >
      {kind === "warning" ? (
        <>
          <path d="M12 3 2 21h20L12 3Z" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinejoin="round" />
          <path d="M12 9v5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
          <circle cx="12" cy="17.5" r="1.2" fill="currentColor" />
        </>
      ) : <path d={path} />}
    </svg>
  );
};

type PreviewSourceOption<T extends string> = {
  value: T;
  label: string;
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
};

const PreviewSourceDropdown = <T extends string>({
  value,
  options,
  disabled = false,
  onChange,
  rootClassName,
  buttonClassName,
  menuClassName,
  ariaLabel = "预览源选项",
}: {
  value: T;
  options: readonly PreviewSourceOption<T>[];
  disabled?: boolean;
  onChange: (value: T) => void;
  rootClassName?: string;
  buttonClassName?: string;
  menuClassName?: string;
  ariaLabel?: string;
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find((option) => option.value === value) ?? options[0];
  const SelectedIcon = selectedOption?.icon;

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={rootClassName ?? "relative w-full"}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex h-10 w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 text-left text-sm text-gray-800 outline-none transition hover:border-blue-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:hover:border-blue-800 ${buttonClassName ?? ""}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
          {SelectedIcon ? <SelectedIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" aria-hidden={true} /> : null}
          <span className="truncate">{selectedOption?.label ?? "请选择"}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform dark:text-gray-500 ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className={`absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 overflow-hidden rounded-lg border border-gray-200 bg-white p-1.5 shadow-xl dark:border-slate-700/80 dark:bg-slate-900 dark:shadow-black/35 dark:ring-1 dark:ring-white/5 ${menuClassName ?? ""}`} role="listbox" aria-label={ariaLabel}>
          {options.map((option) => {
            const selected = option.value === value;
            const OptionIcon = option.icon;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${selected ? "bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-200" : "text-gray-700 hover:bg-gray-50 dark:text-slate-200 dark:hover:bg-slate-800/80"}`}
              >
                <span className="flex min-w-0 flex-1 items-center gap-2 truncate whitespace-nowrap">
                  {OptionIcon ? <OptionIcon className="h-4 w-4 shrink-0" aria-hidden={true} /> : null}
                  <span className="truncate">{option.label}</span>
                </span>
                {selected ? <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

const useMediaQuery = (query: string) => {
  const [matches, setMatches] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  });
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
};

const PAGE_SIZE_OPTIONS = [15, 20] as const;

const PaginationBar = ({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  alwaysVisible = false,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  alwaysVisible?: boolean;
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const [openMenu, setOpenMenu] = useState<"size" | "page" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!openMenu) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [openMenu]);
  if (!alwaysVisible && total <= PAGE_SIZE_OPTIONS[0]) return null;
  return (
    <div ref={rootRef} className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-t border-gray-100 bg-white px-3 py-1 text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 md:px-4">
      <span className="tabular-nums">共 {total} 项</span>
      <div className="flex items-center gap-0.5">
        <div className="relative">
          <button
            type="button"
            aria-label="选择每页条数"
            aria-expanded={openMenu === "size"}
            onClick={() => setOpenMenu((current) => current === "size" ? null : "size")}
            className="inline-flex h-6 items-center gap-1 rounded-md px-2 font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
          >
            {pageSize} 条/页
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openMenu === "size" ? "rotate-180" : ""}`} />
          </button>
          {openMenu === "size" ? (
            <div className="absolute bottom-[calc(100%+0.4rem)] right-0 z-50 min-w-28 overflow-hidden rounded-xl border border-gray-200 bg-white p-1 shadow-xl shadow-gray-900/10 dark:border-gray-700 dark:bg-gray-900 dark:shadow-black/30">
              {PAGE_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => { onPageSizeChange(size); setOpenMenu(null); }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    size === pageSize
                      ? "bg-blue-50 font-medium text-blue-600 dark:bg-blue-950/40 dark:text-blue-300"
                      : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                  }`}
                >
                  {size} 条/页
                  {size === pageSize ? <Check className="h-3.5 w-3.5" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)} className="inline-flex h-6 items-center gap-0.5 rounded-md px-1.5 text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:pointer-events-none disabled:opacity-30 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white">
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">上一页</span>
        </button>
        <div className="relative">
          <button
            type="button"
            aria-label="选择页码"
            aria-expanded={openMenu === "page"}
            onClick={() => setOpenMenu((current) => current === "page" ? null : "page")}
            className="inline-flex h-6 min-w-16 items-center justify-center gap-1 rounded-md px-1.5 font-medium tabular-nums text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            {page} / {totalPages}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openMenu === "page" ? "rotate-180" : ""}`} />
          </button>
          {openMenu === "page" ? (
            <div className="absolute bottom-[calc(100%+0.4rem)] left-1/2 z-50 max-h-56 min-w-24 -translate-x-1/2 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-xl shadow-gray-900/10 dark:border-gray-700 dark:bg-gray-900 dark:shadow-black/30">
              {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  onClick={() => { onPageChange(pageNumber); setOpenMenu(null); }}
                  className={`flex w-full items-center justify-center rounded-lg px-3 py-2 text-xs tabular-nums transition-colors ${
                    pageNumber === page
                      ? "bg-blue-50 font-medium text-blue-600 dark:bg-blue-950/40 dark:text-blue-300"
                      : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                  }`}
                >
                  第 {pageNumber} 页
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} className="inline-flex h-6 items-center gap-0.5 rounded-md px-1.5 text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:pointer-events-none disabled:opacity-30 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white">
          <span className="hidden sm:inline">下一页</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

const BrandMark = ({
  className,
  tone = "auto",
}: {
  className?: string;
  tone?: "auto" | "light" | "dark";
}) => <BrandLogo tone={tone} className={className} />;

type CompactMultiSelectOption = { value: string; label: string };

const CompactMultiSelect = ({
  values,
  options,
  allLabel,
  onConfirm,
  mobileAlign = "right",
  emptyMeansAll = true,
  placeholder = "请选择",
  selectionMode = "multiple",
  showAllOption = true,
}: {
  values: string[];
  options: CompactMultiSelectOption[];
  allLabel: string;
  onConfirm: (values: string[]) => void;
  mobileAlign?: "left" | "right";
  emptyMeansAll?: boolean;
  placeholder?: string;
  selectionMode?: "single" | "multiple";
  showAllOption?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(values);
  const [popupPosition, setPopupPosition] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (event: Event) => {
      const target = event.target as Node | null;
      if (!target || rootRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const positionPopup = (trigger: HTMLButtonElement) => {
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(256, viewportWidth - 24);
    const preferredLeft = mobileAlign === "left" ? rect.left : rect.right - width;
    const left = Math.min(Math.max(12, preferredLeft), viewportWidth - width - 12);
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const placeAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableHeight = Math.max(150, Math.min(360, placeAbove ? spaceAbove - 6 : spaceBelow - 6));
    setPopupPosition({
      left,
      width,
      maxHeight: availableHeight,
      ...(placeAbove ? { bottom: viewportHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
    });
  };

  const allSelected = options.length > 0 && draft.length === options.length;
  const label = values.length === 0
    ? (emptyMeansAll ? allLabel : placeholder)
    : values.length === 1
      ? options.find((option) => option.value === values[0])?.label || "已选 1 项"
      : `已选 ${values.length} 项`;

  return (
    <>
      <div ref={rootRef} className="relative min-w-0">
        <button
          type="button"
          onClick={(event) => {
            setDraft(values);
            positionPopup(event.currentTarget);
            setOpen((current) => !current);
          }}
          className={`inline-flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 text-sm outline-none transition focus:ring-2 focus:ring-blue-500/20 dark:bg-slate-900/75 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ${
            values.length > 0
              ? "border-blue-300 text-blue-700 dark:border-blue-700/70 dark:text-blue-200"
              : "border-gray-200 text-gray-700 dark:border-slate-700/80 dark:text-slate-100"
          }`}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <span className="min-w-0 truncate">{label}</span>
          <ListFilter className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" />
        </button>
      </div>
      {open && popupPosition && typeof document !== "undefined" ? createPortal(
        <div
          ref={popupRef}
          className="fixed z-[520] flex flex-col overflow-hidden overscroll-contain rounded-xl border border-gray-200 bg-white shadow-xl shadow-gray-900/15 dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/40 dark:ring-1 dark:ring-white/5"
          style={popupPosition}
        >
          <div className="r2-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
            {showAllOption ? (
              <>
                <button
                  type="button"
                  onClick={() => setDraft(emptyMeansAll ? [] : options.map((option) => option.value))}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm text-gray-800 hover:bg-gray-50 dark:text-slate-100 dark:hover:bg-slate-800/80"
                >
                  <span>全部</span>
                  <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    (emptyMeansAll && draft.length === 0) || allSelected || draft.length > 0
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-gray-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-800/80"
                  }`}>
                    {(emptyMeansAll && draft.length === 0) || allSelected
                      ? <Check className="h-3.5 w-3.5" />
                      : draft.length > 0
                        ? <span className="text-sm leading-none">−</span>
                        : <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
                <div className="my-1 border-t border-gray-100 dark:border-slate-700/70" />
              </>
            ) : null}
            {options.map((option) => {
              const checked = draft.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setDraft((current) => selectionMode === "single"
                    ? [option.value]
                    : current.includes(option.value)
                      ? current.filter((value) => value !== option.value)
                      : [...current, option.value],
                  )}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm text-gray-800 hover:bg-gray-50 dark:text-slate-100 dark:hover:bg-slate-800/80"
                >
                  <span className="truncate">{option.label}</span>
                  <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    checked
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-gray-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-800/80"
                  }`}>
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-gray-100 bg-white p-2 dark:border-slate-700/70 dark:bg-slate-900/90">
            <button
              type="button"
              onClick={() => setDraft([])}
              className="h-8 rounded-lg bg-blue-50 text-sm font-medium text-blue-600 hover:bg-blue-100 dark:bg-slate-800 dark:text-blue-200 dark:hover:bg-slate-700"
            >
              重置
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm(emptyMeansAll && draft.length === options.length ? [] : draft);
                setOpen(false);
              }}
              className="h-8 rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700"
            >
              确定
            </button>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
};


const LoaderOrbit = ({ className }: { className?: string }) => {
  return <DashRing role="presentation" aria-hidden="true" className={["shrink-0 text-blue-600 dark:text-blue-400", className].filter(Boolean).join(" ")} />;
};

const LoaderDots = ({ className }: { className?: string }) => {
  return (
    <span aria-hidden="true" className={["r2-loader-dots", className].filter(Boolean).join(" ")}>
      {Array.from({ length: 3 }).map((_, idx) => (
        <span key={idx} style={{ animationDelay: `${idx * 0.16}s` }} />
      ))}
    </span>
  );
};

const TransferMotionIcon = ({
  uploading = false,
  downloading = false,
  className,
}: {
  uploading?: boolean;
  downloading?: boolean;
  className?: string;
}) => {
  return (
    <svg
      key={`${uploading}-${downloading}`}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-uploading={uploading}
      data-downloading={downloading}
      className={["r2-transfer-motion-icon shrink-0", className].filter(Boolean).join(" ")}
    >
      <g className={`r2-transfer-motion-arrow r2-transfer-motion-arrow-up${uploading ? " is-moving" : ""}`}>
        <path d="M7.5 18V4M7.5 4 3.75 7.75M7.5 4l3.75 3.75" />
      </g>
      <g className={`r2-transfer-motion-arrow r2-transfer-motion-arrow-down${downloading ? " is-moving" : ""}`}>
        <path d="M16.5 6v14m0 0 3.75-3.75M16.5 20l-3.75-3.75" />
      </g>
    </svg>
  );
};

const SmoothRefreshIcon = ({ className, spinning }: { className?: string; spinning: boolean }) => {
  const [keepSpinning, setKeepSpinning] = useState(spinning);
  const stopAfterCurrentTurnRef = useRef(false);

  useEffect(() => {
    if (spinning) {
      stopAfterCurrentTurnRef.current = false;
      setKeepSpinning(true);
      return;
    }
    if (keepSpinning) stopAfterCurrentTurnRef.current = true;
  }, [spinning, keepSpinning]);

  return (
    <RefreshCw
      className={`${className ?? ""} ${keepSpinning ? "r2-refresh-spin" : ""}`.trim()}
      onAnimationIteration={() => {
        if (!stopAfterCurrentTurnRef.current) return;
        stopAfterCurrentTurnRef.current = false;
        setKeepSpinning(false);
      }}
    />
  );
};

const QrImageCard = ({
  src,
  alt,
  sizeClass,
  framed = true,
}: {
  src: string;
  alt: string;
  sizeClass: string;
  framed?: boolean;
}) => {
  const [loading, setLoading] = useState(Boolean(src));
  const [error, setError] = useState("");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setLoading(Boolean(src));
      setError("");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [src]);

  return (
    <div
      className={[
        sizeClass,
        "relative overflow-hidden bg-white",
        framed ? "rounded-lg border border-gray-200 p-2 dark:border-gray-800" : "rounded-md",
      ].join(" ")}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          className={`h-full w-full rounded object-contain transition-opacity ${loading || error ? "opacity-0" : "opacity-100"}`}
          onLoad={() => {
            setLoading(false);
            setError("");
          }}
          onError={() => {
            setLoading(false);
            setError("二维码加载失败，请稍后重试。");
          }}
        />
      ) : null}

      {loading ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-white/92 text-gray-600 dark:bg-gray-900/92 dark:text-gray-200">
          <LoaderOrbit className="h-5 w-5" />
          <span className="text-xs font-medium">二维码生成中...</span>
        </div>
      ) : null}

      {!loading && error ? (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/92 px-4 text-center text-xs font-medium text-red-600 dark:bg-gray-900/92 dark:text-red-300">
          {error}
        </div>
      ) : null}
    </div>
  );
};

const getUploadPanelPosition = (anchor?: HTMLElement | null) => {
  const margin = 12;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(460, viewportWidth - margin * 2);
  const height = Math.min(viewportHeight * 0.6, 420, viewportHeight - margin * 2);
  const rect = anchor?.getBoundingClientRect();
  const left = Math.min(Math.max(margin, (rect?.right ?? viewportWidth - margin) - width), viewportWidth - width - margin);
  const top = Math.max(margin, Math.min((rect?.bottom ?? 64) + 8, viewportHeight - height - margin));
  const anchorCenterX = rect ? rect.left + rect.width / 2 : left + width;
  const anchorCenterY = rect ? rect.top + rect.height / 2 : top;
  const originX = Math.max(16, Math.min(width - 16, anchorCenterX - left));
  const originY = Math.max(0, Math.min(height, anchorCenterY - top));
  return { left, top, width, originX, originY };
};

const FileListLoadingOverlay = ({
  gridClassName,
  gridStyle,
}: {
  gridClassName: string;
  gridStyle?: React.CSSProperties;
}) => {
  return (
    <div
      className="relative h-full min-h-[17rem] overflow-hidden py-2 md:min-h-[26rem]"
      role="status"
      aria-live="polite"
      aria-label="正在刷新文件列表"
    >
      <div aria-hidden="true">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div
            key={`skeleton-${idx}`}
            className={`flex h-14 items-center gap-3 px-3 even:bg-slate-50/60 dark:even:bg-slate-800/15 md:grid md:gap-x-0 md:px-4 md:pr-2 ${gridClassName}`}
            style={gridStyle}
          >
            <div className="flex w-7 shrink-0 items-center"><div className="r2-skeleton-shimmer h-4 w-4 rounded-[3px] opacity-70 motion-reduce:animate-none" /></div>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="r2-skeleton-shimmer h-7 w-7 shrink-0 rounded-md opacity-70 motion-reduce:animate-none" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="r2-skeleton-shimmer h-2.5 rounded-md opacity-70 motion-reduce:animate-none" style={{ width: `${34 + (idx % 4) * 12}%` }} />
                <div className="r2-skeleton-shimmer h-2 w-16 rounded-md opacity-50 motion-reduce:animate-none md:hidden" />
              </div>
            </div>
            <div className="hidden pl-3 md:block"><div className="r2-skeleton-shimmer h-2.5 w-12 rounded-md opacity-60 motion-reduce:animate-none" /></div>
            <div className="hidden pl-3 md:block"><div className="r2-skeleton-shimmer h-2.5 w-10 rounded-md opacity-60 motion-reduce:animate-none" /></div>
            <div className="hidden pl-3 md:block"><div className="r2-skeleton-shimmer h-2.5 w-20 rounded-md opacity-60 motion-reduce:animate-none" /></div>
          </div>
        ))}
      </div>
    </div>
  );
};

const InlineEditField = ({
  editorRef,
  value,
  onChange,
  onSubmit,
  onCancel,
  disabled,
  placeholder,
  maxLength,
  autoFocus,
  align = "left",
  size = "default",
  selectRangeOnFocus,
  inputClassName,
}: {
  editorRef?: React.RefObject<HTMLDivElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  align?: "left" | "center";
  size?: "compact" | "default" | "file";
  selectRangeOnFocus?: [number, number];
  inputClassName?: string;
}) => {
  const compact = size === "compact";
  const file = size === "file";
  const inputHeightClass = compact ? "h-7" : file ? "h-8" : "h-8";
  const actionSizeClass = compact ? "h-7 w-7" : file ? "h-8 w-8" : "h-8 w-8";

  return (
    <div
      ref={editorRef}
      className={[
        "flex min-w-0 items-center gap-1.5",
        file ? "w-full" : "",
      ].join(" ")}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => {
          const input = e.currentTarget;
          if (selectRangeOnFocus) {
            const [start, end] = selectRangeOnFocus;
            window.requestAnimationFrame(() => {
              input.setSelectionRange(
                Math.max(0, Math.min(start, input.value.length)),
                Math.max(0, Math.min(end, input.value.length)),
              );
            });
            return;
          }
          input.select();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSubmit();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={maxLength}
        className={[
          inputHeightClass,
          "min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2.5 text-gray-900 outline-none transition-colors placeholder:text-gray-400 disabled:cursor-not-allowed disabled:opacity-70",
          "focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-slate-600 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-400",
          compact ? "text-xs" : file ? "text-sm font-medium" : "text-sm",
          inputClassName || "",
          align === "center" ? "text-center" : "",
        ].join(" ")}
      />
      <button
        type="button"
        onClick={onCancel}
        disabled={disabled}
        className={[
          actionSizeClass,
          "inline-flex shrink-0 items-center justify-center rounded-md border border-red-600 bg-red-600 text-white shadow-sm shadow-red-600/20 transition-colors hover:border-red-700 hover:bg-red-700",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/35 focus-visible:ring-offset-1",
          "disabled:cursor-not-allowed disabled:border-red-500 disabled:bg-red-500 disabled:text-white disabled:opacity-100",
          "dark:border-red-500 dark:bg-red-600 dark:text-white dark:hover:border-red-400 dark:hover:bg-red-500 dark:disabled:border-red-500 dark:disabled:bg-red-600",
        ].join(" ")}
        aria-label="取消编辑"
        title="取消"
      >
        <X strokeWidth={2.4} className={compact ? "h-3.5 w-3.5 text-white" : file ? "h-4 w-4 text-white" : "h-4 w-4 text-white"} />
      </button>
      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled}
        className={[
          actionSizeClass,
          "inline-flex shrink-0 items-center justify-center rounded-md border border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20 transition-colors hover:border-blue-700 hover:bg-blue-700",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/35 focus-visible:ring-offset-1",
          "disabled:cursor-not-allowed disabled:border-blue-500 disabled:bg-blue-500 disabled:text-white disabled:opacity-100",
          "dark:border-blue-500 dark:bg-blue-600 dark:text-white dark:hover:border-blue-400 dark:hover:bg-blue-500 dark:disabled:border-blue-500 dark:disabled:bg-blue-600",
        ].join(" ")}
        aria-label="确认编辑"
        title="确认"
      >
        {disabled ? (
          <FadeArc aria-hidden="true" className={compact ? "h-3.5 w-3.5 text-white" : file ? "h-4 w-4 text-white" : "h-4 w-4 text-white"} />
        ) : (
          <Check strokeWidth={2.4} className={compact ? "h-3.5 w-3.5 text-white" : file ? "h-4 w-4 text-white" : "h-4 w-4 text-white"} />
        )}
      </button>
    </div>
  );
};

// --- 类型定义 ---
type StorageProvider = "cloudflare_r2" | "aws_s3" | "custom_s3" | "webdav" | "onedrive" | "google_drive" | "dropbox";
const STORAGE_PROVIDER_OPTIONS: Array<{ value: StorageProvider; label: string }> = [
  { value: "cloudflare_r2", label: "Cloudflare R2" },
  { value: "custom_s3", label: "S3 对象存储" },
  { value: "webdav", label: "WebDAV 服务器" },
  { value: "onedrive", label: "OneDrive" },
  { value: "dropbox", label: "Dropbox" },
];
const STORAGE_PROVIDER_LABELS: Record<StorageProvider, string> = {
  cloudflare_r2: "Cloudflare R2",
  aws_s3: "S3 对象存储",
  custom_s3: "S3 对象存储",
  webdav: "WebDAV 服务器",
  onedrive: "OneDrive",
  google_drive: "Google Drive",
  dropbox: "Dropbox",
};
const getStorageProviderLabel = (provider?: StorageProvider) =>
  provider ? STORAGE_PROVIDER_LABELS[provider] : "Cloudflare R2";
const COMMON_S3_REGIONS = [
  "us-east-1",
  "us-east-2",
  "us-west-1",
  "us-west-2",
  "ap-east-1",
  "ap-south-1",
  "ap-northeast-1",
  "ap-northeast-2",
  "ap-southeast-1",
  "ap-southeast-2",
  "eu-central-1",
  "eu-west-1",
  "cn-north-1",
  "cn-northwest-1",
] as const;
const isCommonS3Region = (region: string) => (COMMON_S3_REGIONS as readonly string[]).includes(region);
const isS3StorageProvider = (provider?: StorageProvider) =>
  provider === "cloudflare_r2" || provider === "aws_s3" || provider === "custom_s3" || !provider;
type OAuthStorageProvider = Extract<StorageProvider, "onedrive" | "google_drive" | "dropbox">;
const isOAuthStorageProvider = (provider?: StorageProvider): provider is OAuthStorageProvider =>
  provider === "onedrive" || provider === "google_drive" || provider === "dropbox";

const StorageProviderIcon = ({ provider, className = "h-7 w-7" }: { provider: StorageProvider; className?: string }) => {
  const source = provider === "cloudflare_r2"
    ? cloudflareProviderIcon
    : provider === "aws_s3" || provider === "custom_s3"
      ? s3ProviderIcon
      : provider === "webdav"
        ? webDavProviderIcon
        : provider === "onedrive"
          ? oneDriveProviderIcon
          : provider === "dropbox"
            ? dropboxProviderIcon
            : null;
  if (source) {
    const darkSurface = provider === "aws_s3" || provider === "custom_s3" ? "dark:rounded-sm dark:bg-white dark:p-px" : "";
    const visualScale = provider === "cloudflare_r2" ? "scale-[1.65]" : "scale-150";
    return <img src={source.src} alt="" aria-hidden="true" draggable={false} className={`${className} ${visualScale} ${darkSurface} origin-center object-contain`} />;
  }
  if (provider === "google_drive") return <FolderOpen className={`${className} text-green-500`} strokeWidth={1.8} />;
  return <Cloud className={`${className} text-orange-500`} strokeWidth={1.8} />;
};

type Bucket = {
  id: string;
  Name: string;
  CreationDate: string;
  transferMode?: "presigned" | "proxy" | "presigned_needs_bucket_name";
  bucketName?: string;
  accountId?: string;
  provider?: StorageProvider;
  providerLabel?: string;
  endpoint?: string;
  region?: string;
  rootPath?: string;
  username?: string;
  tenantId?: string;
  driveId?: string;
  pathStyle?: boolean;
  supportsMultipart?: boolean;
  isDefault?: boolean;
  publicBaseUrl?: string;
  customBaseUrl?: string;
};
type FileItem = {
  name: string;
  key: string;
  type: "folder" | "file";
  size?: number;
  lastModified?: string;
  locked?: boolean;
  unlocked?: boolean;
  access?: FolderAccessDecision;
  protectionMode?: FolderAccessMode;
  isFavorite?: boolean;
  hasNameConflict?: boolean;
  favoriteId?: string;
  trashId?: string;
  originalPath?: string;
  deletedBy?: string;
  deletedByEmail?: string;
  deletedAt?: string;
  storageKey?: string;
};
type MobileSelectionAction = {
  id: string;
  label: string;
  icon: React.JSX.Element;
  danger?: boolean;
  onClick: () => void;
};
type MoveTreeNodeState = {
  folders: FileItem[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
  unlockRequired?: boolean;
};
type FileSpace = "files" | "favorites" | "trash";
type FileContextMenuState =
  | {
      kind: "item";
      item: FileItem;
      x: number;
      y: number;
    }
  | {
      kind: "blank";
      x: number;
      y: number;
    };
type MessageContextMenuState = {
  message: TeamMessage;
  x: number;
  y: number;
};
type MessageChannelContextMenuState = {
  id: string;
  label: string;
  group: boolean;
  x: number;
  y: number;
};
type ObjectPropertiesTab = "general" | "file" | "activity";
type FileSortKey = "name" | "size" | "type" | "time";
type FileSortDirection = "asc" | "desc";
type FileViewMode = "list" | "grid";
type AppSession = {
  accessToken: string;
  refreshToken: string;
  userId?: string;
  email?: string;
};
type RecoverySession = {
  accessToken: string;
  refreshToken: string;
};
type LinkConfig = {
  publicBaseUrl?: string;
  customBaseUrl?: string;
  s3BucketName?: string;
};
type LinkConfigMap = Record<string, LinkConfig>;
type S3BucketNameCheck = {
  bucketName: string;
  ok: boolean;
  hint?: string;
  checkedAt: number;
};
type S3BucketNameCheckMap = Record<string, S3BucketNameCheck>;
type TransferModeOverrideMap = Record<string, TransferModeOverride>;
type BucketFormState = {
  provider: StorageProvider;
  bucketLabel: string;
  bucketName: string;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  region: string;
  pathStyle: boolean;
  rootPath: string;
  username: string;
  password: string;
  accessToken: string;
  refreshToken: string;
  clientId: string;
  clientSecret: string;
  tenantId: string;
  driveId: string;
  publicBaseUrl: string;
  customBaseUrl: string;
};
type BucketFormErrors = {
  bucketName?: string;
  accountId?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  endpoint?: string;
  username?: string;
  password?: string;
  accessToken?: string;
};
type PreviewState =
  | null
  | {
      name: string;
      key: string;
      bucket: string;
      kind: PreviewKind;
      url?: string;
      text?: string;
      textEncoding?: TextFileEncoding;
      textLineEnding?: TextLineEnding;
      error?: string;
      size?: number;
      lastModified?: string;
    };
type UploadStatus = "queued" | "uploading" | "paused" | "done" | "error" | "canceled";
const isActiveUploadStatus = (status: UploadStatus) => status === "queued" || status === "uploading" || status === "paused";
type DownloadTaskStatus = "preparing" | "downloading" | "packing" | "paused" | "done" | "error" | "canceled";
const isActiveDownloadStatus = (status: DownloadTaskStatus) => status !== "done" && status !== "error" && status !== "canceled";
type TransferMotionPreview = "off" | "upload" | "download" | "both";
type TransferCenterPreview = "off" | "uploading" | "uploaded" | "downloading" | "downloaded";
type PresencePreviewMode = "off" | "loading" | "error" | "collaborators";
type ConnectionStatusPreview = "off" | "connected" | "error" | "unbound";
type MultipartUploadState = {
  uploadId: string;
  uploadKey: string;
  partSize: number;
  parts: Record<string, string>; // partNumber -> etag
};
type UploadTask = {
  id: string;
  bucket: string;
  conflictPolicy: UploadConflictPolicy;
  file: File;
  key: string;
  resumeKey?: string;
  multipart?: MultipartUploadState;
  startedAt?: number;
  loaded: number;
  speedBps: number;
  status: UploadStatus;
  error?: string;
};
type UploadConflictDialogState = {
  count: number;
  names: string[];
};
type DownloadTask = {
  id: string;
  bucket: string;
  name: string;
  kind: "file" | "archive";
  status: DownloadTaskStatus;
  completedItems: number;
  totalItems: number;
  loadedBytes?: number;
  totalBytes?: number;
  speedBps: number;
  sources: FileItem[];
  resultLabel?: string;
  error?: string;
};

const createTransferPreviewFile = (name: string, size: number, type: string) => ({
  name,
  size,
  type,
  lastModified: Date.UTC(2026, 8, 30, 12, 0, 0),
  webkitRelativePath: "",
}) as unknown as File;
type FileListCacheEntry = {
  items: FileItem[];
  lockContext?: { currentPrefixLocked: boolean; prefix?: string; hint?: string | null };
};
type ShareRecord = {
  id: string;
  ownerUserId?: string;
  createdByName?: string;
  shareCode: string;
  shareUrl?: string;
  itemType: "file" | "folder";
  itemKey: string;
  itemName: string;
  isCollection?: boolean;
  collectionCount?: number;
  collectionItems?: Array<{ type: "file" | "folder"; name: string }>;
  note?: string;
  passcodeEnabled: boolean;
  expiresAt?: string;
  isActive: boolean;
  status: "active" | "expired" | "stopped";
  accessCount: number;
  lastAccessedAt?: string;
  createdAt: string;
  updatedAt: string;
};
type ShareStatusFilter = "active" | "expired" | "stopped";
type ShareExpireDays = 0 | 1 | 7 | 30;
type TeamMessage = {
  id: string;
  teamId: string;
  senderUserId: string | null;
  recipientUserId: string;
  kind: "direct" | "system";
  body: string;
  relatedType?: string | null;
  relatedId?: string | null;
  readAt?: string | null;
  createdAt: string;
  isGroup?: boolean;
  attachment?: MessageFileAttachment | null;
  deliveryState?: "sending" | "sent" | "failed";
};
type MessageFileAttachment = {
  bucketId: string;
  key: string;
  name: string;
  itemType?: "file" | "folder";
  size?: number;
  storageKey?: string;
};
type MessageMember = {
  userId: string;
  displayName: string;
  email: string;
  role: AppRole;
  status: "active" | "disabled";
  joinedAt?: string | null;
  registeredAt?: string | null;
  lastSignInAt?: string | null;
  lastActiveAt?: string | null;
};
type MessageQuotePayload = {
  messageId?: string;
  sender: string;
  text?: string;
  attachment?: MessageFileAttachment;
};
const MESSAGE_QUOTE_PREFIX = "[[R2_QUOTE]]";
const MESSAGE_QUOTE_SUFFIX = "[[/R2_QUOTE]]";
const MESSAGE_CHANNEL_PREFS_KEY = "r2_message_channel_prefs_v1";

const serializeMessageQuote = (quote: MessageQuotePayload, body: string) =>
  `${MESSAGE_QUOTE_PREFIX}${encodeURIComponent(JSON.stringify(quote))}${MESSAGE_QUOTE_SUFFIX}\n${body}`;

const parseMessageQuote = (body: string): { quote: MessageQuotePayload | null; body: string } => {
  if (!body.startsWith(MESSAGE_QUOTE_PREFIX)) return { quote: null, body };
  const suffixIndex = body.indexOf(MESSAGE_QUOTE_SUFFIX, MESSAGE_QUOTE_PREFIX.length);
  if (suffixIndex < 0) return { quote: null, body };
  try {
    const encoded = body.slice(MESSAGE_QUOTE_PREFIX.length, suffixIndex);
    const quote = JSON.parse(decodeURIComponent(encoded)) as MessageQuotePayload;
    const nextBody = body.slice(suffixIndex + MESSAGE_QUOTE_SUFFIX.length).replace(/^\n/, "");
    return { quote, body: nextBody };
  } catch {
    return { quote: null, body };
  }
};
type AppRole = "super_admin" | "admin" | "member";
type PermissionKey =
  | "account.self.manage"
  | "account.self.delete"
  | "bucket.read"
  | "bucket.add"
  | "bucket.edit"
  | "object.list"
  | "object.read"
  | "object.download"
  | "object.upload"
  | "object.rename"
  | "object.move_copy"
  | "object.mkdir"
  | "object.delete"
  | "object.search"
  | "preview.online"
  | "editor.online.save"
  | "share.manage"
  | "team.member.read"
  | "team.member.manage"
  | "team.role.manage"
  | "team.permission.grant"
  | "team.permission.request.create"
  | "team.permission.request.review"
  | "sys.team.read"
  | "sys.team.manage"
  | "sys.admin.manage"
  | "sys.metrics.read";
type MePayload = {
  profile: {
    userId: string;
    email: string;
    displayName: string;
    role: AppRole;
    roleLabel: string;
    status: "active" | "disabled";
  };
  team: {
    id: string;
    name: string;
    ownerUserId: string;
    previewMode: TeamPreviewMode;
    previewSettings: TeamPreviewSettings;
  };
  permissions: PermissionKey[];
  stats: {
    bucketCount: number;
    teamMemberCount: number;
    pendingRequestCount: number;
  };
  features: {
    canOpenTeamConsole: boolean;
    canOpenPlatformConsole: boolean;
  };
};
type TeamMemberRecord = {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: AppRole;
  status: "active" | "disabled";
  createdAt: string;
  updatedAt: string;
  accountCreatedAt?: string;
  lastSignInAt?: string;
  permissions: Array<{ id: string; permKey: PermissionKey; enabled: boolean; expiresAt?: string | null }>;
};

const getRoleLabel = (role?: AppRole | string | null) => {
  if (role === "super_admin") return "超级管理员";
  if (role === "admin") return "管理员";
  if (role === "member") return "协作成员";
  return role || "未知身份";
};

type PermissionRequestRecord = {
  id: string;
  teamId: string;
  userId: string;
  permKey: PermissionKey;
  reason: string;
  status: "pending" | "approved" | "rejected" | "canceled";
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  requesterDisplayName?: string;
  requesterEmail?: string;
  reviewerDisplayName?: string;
  reviewerEmail?: string;
  reviewerRole?: AppRole | "";
  createdAt: string;
  updatedAt: string;
};
type PlatformSummary = {
  totals: {
    teams: number;
    members: number;
    buckets: number;
    pendingRequests: number;
  };
  teams: Array<{
    id: string;
    name: string;
    ownerUserId: string;
    members: number;
    admins: number;
    buckets: number;
    pendingRequests: number;
    createdAt: string;
    updatedAt: string;
  }>;
};
type MemberImportMode = "single" | "batch";
type MemberBatchDraft = {
  rowNo: number;
  displayName: string;
  email: string;
  password: string;
  roleInput: string;
  role: AppRole;
  errors: string[];
};
type MemberBatchResult = {
  index: number;
  email: string;
  reason: string;
};
type MemberBatchOutcome = {
  rowNo: number;
  status: "success" | "failed";
  reason?: string;
};
type XlsxRuntime = {
  read: (data: ArrayBuffer, opts?: Record<string, unknown>) => { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: {
    sheet_to_json: (sheet: unknown, opts?: Record<string, unknown>) => unknown[][];
    decode_range: (range: string) => { s: { r: number } };
  };
};

// --- 辅助函数 ---
const formatSize = (bytes?: number) => {
  if (bytes === undefined) return "-";
  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(sizes.length - 1, Math.max(0, Math.floor(Math.log(bytes) / Math.log(k))));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

const formatDateYmd = (value?: string) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}/${month}/${day}`;
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString();
};

const formatDateOnly = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatStandardDateTime = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  const second = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
};

const formatStandardDateTimeMinute = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
};

const formatTimeOnly = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

const isSameLocalDate = (left: Date, right: Date) =>
  left.getFullYear() === right.getFullYear()
  && left.getMonth() === right.getMonth()
  && left.getDate() === right.getDate();

const startOfLocalDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const formatConversationListTime = (value?: string | null, now = new Date()) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  if (isSameLocalDate(date, now)) return formatTimeOnly(value).slice(0, 5);
  const dayDifference = Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / 86_400_000);
  if (dayDifference === 1) return "昨天";
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日`;
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
};

const formatMessageDateGroup = (value?: string | null, now = new Date()) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  if (isSameLocalDate(date, now)) return "今天";
  const dayDifference = Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / 86_400_000);
  if (dayDifference === 1) return "昨天";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
};

const formatMessageSyncAge = (value: string | null, nowMs: number) => {
  if (!value) return "尚未同步";
  const syncedMs = Date.parse(value);
  if (!Number.isFinite(syncedMs)) return "尚未同步";
  const seconds = Math.max(0, Math.floor((nowMs - syncedMs) / 1000));
  if (seconds < 60) return "刚刚同步";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前同步`;
  return `${Math.floor(minutes / 60)} 小时前同步`;
};

const getNameExtension = (name: string) => {
  const base = name.split("?")[0];
  const parts = base.split("/");
  const last = parts[parts.length - 1] || "";
  const idx = last.lastIndexOf(".");
  if (idx <= 0 || idx === last.length - 1) return "";
  return last.slice(idx + 1).toLowerCase();
};

const inferOpenWith = (ext: string) => {
  if (!ext) return "系统默认应用";
  if (/^(jpg|jpeg|png|gif|webp|svg|bmp|ico|tiff)$/.test(ext)) return "浏览器、预览、Photoshop";
  if (isBrowserPlayableVideoExt(ext)) return "浏览器、VLC、IINA、PotPlayer";
  if (isLocalMediaOpenExt(ext)) return "VLC、PotPlayer、IINA、系统默认播放器";
  if (/^(mp3|wav|flac|ogg|m4a|aac)$/.test(ext)) return "音乐、VLC、浏览器";
  if (ext === "pdf") return "浏览器、预览、Adobe Acrobat";
  if (/^(doc|docx)$/.test(ext)) return "Microsoft Word、WPS、Pages";
  if (/^(xls|xlsx|csv)$/.test(ext)) return "Microsoft Excel、WPS、Numbers";
  if (/^(ppt|pptx)$/.test(ext)) return "Microsoft PowerPoint、WPS、Keynote";
  if (/^(txt|md|markdown|log|ini|conf)$/.test(ext)) return "文本编辑器、VS Code";
  if (/^(json|js|jsx|ts|tsx|css|html|xml|yaml|yml|sql|py|go|java|rs|swift|kt|php|rb|sh)$/.test(ext)) return "VS Code、JetBrains IDE、文本编辑器";
  if (/^(zip|rar|7z|tar|gz|bz2|xz)$/.test(ext)) return "系统归档工具、Keka、WinRAR、7-Zip";
  if (/^(psd|psb)$/.test(ext)) return "Adobe Photoshop";
  if (/^(ai|eps)$/.test(ext)) return "Adobe Illustrator";
  if (/^(dwg|dxf|step|stp|iges|igs|ifc)$/.test(ext)) return "AutoCAD、Fusion 360、工程查看器";
  return "系统默认应用";
};

const SHARE_EXPIRE_OPTIONS: { value: ShareExpireDays; label: string }[] = [
  { value: 1, label: "1天" },
  { value: 7, label: "7天" },
  { value: 30, label: "30天" },
  { value: 0, label: "永久有效" },
];

const REQUESTABLE_PERMISSION_OPTIONS: { key: PermissionKey; label: string }[] = [
  { key: "bucket.add", label: "添加存储桶" },
  { key: "bucket.edit", label: "编辑存储桶" },
  { key: "object.download", label: "下载文件" },
  { key: "object.upload", label: "上传文件" },
  { key: "object.mkdir", label: "新建文件夹" },
  { key: "object.rename", label: "重命名" },
  { key: "object.move_copy", label: "移动文件" },
  { key: "object.delete", label: "删除文件" },
  { key: "preview.online", label: "在线预览" },
  { key: "editor.online.save", label: "在线编辑保存" },
  { key: "share.manage", label: "分享功能" },
];

const PERMISSION_OVERVIEW_OPTIONS: { key: PermissionKey; label: string }[] = [
  { key: "bucket.read", label: "查看/切换存储桶" },
  { key: "object.list", label: "浏览文件列表" },
  { key: "object.read", label: "文件预览" },
  { key: "object.search", label: "搜索文件" },
  { key: "bucket.add", label: "添加存储桶" },
  { key: "bucket.edit", label: "编辑存储桶" },
  { key: "object.download", label: "下载文件" },
  { key: "object.upload", label: "上传文件" },
  { key: "object.mkdir", label: "新建文件夹" },
  { key: "object.rename", label: "重命名" },
  { key: "object.move_copy", label: "移动文件" },
  { key: "object.delete", label: "删除文件" },
  { key: "preview.online", label: "在线预览" },
  { key: "editor.online.save", label: "在线编辑保存" },
  { key: "share.manage", label: "分享功能" },
  { key: "account.self.manage", label: "修改用户名/密码" },
  { key: "account.self.delete", label: "注销账号" },
  { key: "team.permission.request.create", label: "发起权限申请" },
  { key: "team.member.read", label: "查看团队成员" },
  { key: "team.member.manage", label: "新增/禁用成员" },
  { key: "team.role.manage", label: "调整成员角色" },
  { key: "team.permission.grant", label: "配置成员权限" },
  { key: "team.permission.request.review", label: "审批权限申请" },
  { key: "sys.team.read", label: "查看跨团队数据" },
  { key: "sys.team.manage", label: "管理跨团队配置" },
  { key: "sys.admin.manage", label: "管理管理员账号" },
  { key: "sys.metrics.read", label: "查看平台统计" },
];

const PERMISSION_LABEL_MAP = Object.fromEntries(
  PERMISSION_OVERVIEW_OPTIONS.map((item) => [item.key, item.label]),
) as Record<PermissionKey, string>;

const getPermissionLabel = (key: PermissionKey | string) =>
  (PERMISSION_LABEL_MAP[key as PermissionKey] ?? key) as string;

const MEMBER_IMPORT_HEADER_ALIASES = {
  displayName: ["用户名", "姓名", "displayname", "display_name", "name", "username"],
  email: ["邮箱", "email", "mail"],
  password: ["初始密码", "密码", "password", "pwd"],
  role: ["身份", "角色", "role"],
} as const;

const normalizeImportHeader = (value: string) =>
  value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replaceAll(/\s+/g, "")
    .replaceAll("-", "")
    .replaceAll("_", "");

const normalizeImportRole = (raw: string): AppRole | null => {
  const v = raw.trim().toLowerCase();
  if (!v) return "member";
  if (v === "member" || v === "协作成员" || v === "成员" || v === "普通成员") return "member";
  if (v === "admin" || v === "管理员" || v === "管理") return "admin";
  if (v === "super_admin" || v === "superadmin" || v === "超级管理员" || v === "超级管理") return "super_admin";
  return null;
};

const resolveMemberImportColumns = (rows: string[][]) => {
  const fallback = { displayName: 0, email: 1, password: 2, role: 3, headerIndex: -1 };
  const firstFilledIndex = rows.findIndex((row) => row.some((cell) => String(cell ?? "").trim()));
  if (firstFilledIndex < 0) return fallback;

  for (let rowIndex = firstFilledIndex; rowIndex < Math.min(rows.length, firstFilledIndex + 16); rowIndex++) {
    const normalized = (rows[rowIndex] ?? []).map((cell) => normalizeImportHeader(cell));
    const pickIndex = (aliases: readonly string[]) => {
      const aliasSet = new Set(aliases.map((alias) => normalizeImportHeader(alias)));
      return normalized.findIndex((cell) => aliasSet.has(cell));
    };
    const displayName = pickIndex(MEMBER_IMPORT_HEADER_ALIASES.displayName);
    const email = pickIndex(MEMBER_IMPORT_HEADER_ALIASES.email);
    const password = pickIndex(MEMBER_IMPORT_HEADER_ALIASES.password);
    const role = pickIndex(MEMBER_IMPORT_HEADER_ALIASES.role);
    if ([displayName, email, password, role].filter((index) => index >= 0).length < 2) continue;

    return {
      displayName: displayName >= 0 ? displayName : 0,
      email: email >= 0 ? email : 1,
      password: password >= 0 ? password : 2,
      role: role >= 0 ? role : 3,
      headerIndex: rowIndex,
    };
  }
  return fallback;
};

const buildMemberBatchDrafts = (rows: string[][], existingEmails: Set<string>, firstRowNo = 1) => {
  const cols = resolveMemberImportColumns(rows);
  const firstFilledIndex = rows.findIndex((row) => row.some((cell) => String(cell ?? "").trim()));
  const start = cols.headerIndex >= 0 ? cols.headerIndex + 1 : Math.max(0, firstFilledIndex);
  const emailInBatch = new Set<string>();
  const drafts: MemberBatchDraft[] = [];

  for (let i = start; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const displayName = String(row[cols.displayName] ?? "").trim();
    const email = String(row[cols.email] ?? "").trim().toLowerCase();
    const password = String(row[cols.password] ?? "").trim();
    const roleRaw = String(row[cols.role] ?? "").trim();
    if (!displayName && !email && !password && !roleRaw) continue;

    const errors: string[] = [];
    if (!displayName) errors.push("用户名不能为空");
    if (!email || !email.includes("@")) errors.push("邮箱格式不正确");
    if (password.length < 6) errors.push("初始密码至少 6 位");
    if (email && emailInBatch.has(email)) errors.push("导入列表中邮箱重复");
    if (email && existingEmails.has(email)) errors.push("该邮箱已在团队中");

    const role = normalizeImportRole(roleRaw);
    if (!role) errors.push("身份不合法（仅支持协作成员、管理员、超级管理员）");
    if (email) emailInBatch.add(email);

    drafts.push({
      rowNo: firstRowNo + i,
      displayName,
      email,
      password,
      roleInput: roleRaw,
      role: role ?? "member",
      errors,
    });
  }
  return drafts;
};

const downloadWorkbookBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const LOGIN_PAGE = {
  title: "QingDock",
  subtitle: "统一云存储与文件协作平台",
  advantages: [
    "支持图片、视频、音频、文档、代码等文件预览",
    "不限速下载与上传大文件、重命名、移动复制、删除等文件操作",
    "一个账号可以保存并管理多个平台的存储连接",
  ],
  announcementTitle: "公告",
  announcementText: `近期更新 V2.0版本
  
- 增加了文件列表自定义排序功能。
- 修复了已知问题。
`,
  footer: "By Wang Qing",
};

const LOGIN_LINKS = [
  { label: "我的博客", href: "https://qinghub.top", icon: "globe" as const },
  { label: "使用教程", href: "https://github.com/wangqing176176-a11y/qing-r2-cloudy", icon: "book" as const },
  { label: "关于页面", href: "https://qinghub.top/about/", icon: "about" as const },
  { label: "电子邮箱", href: "mailto:wangqing176176@gmail.com", icon: "mail" as const },
] as const;

type MultipartResumeRecord = {
  bucket: string;
  key: string;
  size: number;
  lastModified: number;
  name: string;
  uploadId: string;
  uploadKey: string;
  partSize: number;
  parts: Record<string, string>; // partNumber -> etag
};

const RESUME_STORE_KEY = "r2_multipart_resume_v1";
const SESSION_STORE_KEY = "r2_supabase_session_v1";
const SESSION_STORE_KEY_EPHEMERAL = "r2_supabase_session_tmp_v1";
const MAX_UPLOAD_TASKS = 50;

const getJwtExpirationMs = (token: string) => {
  try {
    const payload = token.split(".")[1];
    if (!payload) return 0;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const parsed = JSON.parse(atob(padded)) as { exp?: unknown };
    const expiresAt = Number(parsed.exp);
    return Number.isFinite(expiresAt) ? expiresAt * 1000 : 0;
  } catch {
    return 0;
  }
};

const getResumeKey = (bucket: string, key: string, file: File) =>
  `${bucket}|${key}|${file.size}|${file.lastModified}`;

const toPrefixFromPath = (currentPath: string[]) => (currentPath.length > 0 ? `${currentPath.join("/")}/` : "");

const MOVE_TREE_ROOT_KEY = "/";

const getMoveTreeKey = (currentPath: string[]) => (currentPath.length > 0 ? `${currentPath.join("/")}/` : MOVE_TREE_ROOT_KEY);

const getMovePathFromTreeKey = (key: string) => (key === MOVE_TREE_ROOT_KEY ? [] : key.replace(/\/$/, "").split("/").filter(Boolean));

const getMoveTreeAncestorKeys = (currentPath: string[]) => {
  const keys = new Set<string>([MOVE_TREE_ROOT_KEY]);
  for (let i = 1; i < currentPath.length; i += 1) {
    keys.add(getMoveTreeKey(currentPath.slice(0, i)));
  }
  return keys;
};

const getMoveTreeExpandedKeysForPath = (currentPath: string[]) => {
  return getMoveTreeAncestorKeys(currentPath);
};

const formatMoveTargetLabel = (currentPath: string[]) => (currentPath.length > 0 ? `/${currentPath.join("/")}/` : "/");

const loadResumeStore = (): Record<string, MultipartResumeRecord> => {
  try {
    const raw = localStorage.getItem(RESUME_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, MultipartResumeRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const saveResumeStore = (next: Record<string, MultipartResumeRecord>) => {
  localStorage.setItem(RESUME_STORE_KEY, JSON.stringify(next));
};

const loadResumeRecord = (resumeKey: string): MultipartResumeRecord | null => {
  const store = loadResumeStore();
  const rec = store[resumeKey];
  return rec && typeof rec === "object" ? rec : null;
};

const upsertResumeRecord = (resumeKey: string, rec: MultipartResumeRecord) => {
  const store = loadResumeStore();
  store[resumeKey] = rec;
  saveResumeStore(store);
};

const deleteResumeRecord = (resumeKey: string) => {
  const store = loadResumeStore();
  if (!(resumeKey in store)) return;
  delete store[resumeKey];
  saveResumeStore(store);
};

type FileSortOption = {
  key: FileSortKey;
  direction: FileSortDirection;
  label: string;
};

const FILE_SORT_GROUPS: FileSortOption[][] = [
  [
    { key: "time", direction: "desc", label: "时间（最新）" },
    { key: "time", direction: "asc", label: "时间（最早）" },
  ],
  [
    { key: "name", direction: "asc", label: "名称（A-Z）" },
    { key: "name", direction: "desc", label: "名称（Z-A）" },
  ],
  [
    { key: "size", direction: "asc", label: "大小（小-大）" },
    { key: "size", direction: "desc", label: "大小（大-小）" },
  ],
  [
    { key: "type", direction: "asc", label: "类型（A-Z）" },
    { key: "type", direction: "desc", label: "类型（Z-A）" },
  ],
];

const getFileSortLabel = (key: FileSortKey, direction: FileSortDirection) => {
  if (key === "time") return direction === "desc" ? "时间（最新）" : "时间（最早）";
  if (key === "size") return direction === "asc" ? "大小（小-大）" : "大小（大-小）";
  if (key === "type") return direction === "asc" ? "类型（A-Z）" : "类型（Z-A）";
  return direction === "asc" ? "名称（A-Z）" : "名称（Z-A）";
};

const SortTriangleIcon = ({
  active = false,
  direction = "asc",
  small = false,
}: {
  active?: boolean;
  direction?: FileSortDirection;
  small?: boolean;
}) => {
  const upTone = active && direction === "asc" ? "text-blue-600 dark:text-blue-300" : "text-gray-300 dark:text-gray-600";
  const downTone = active && direction === "desc" ? "text-blue-600 dark:text-blue-300" : "text-gray-300 dark:text-gray-600";
  const size = small ? "h-3 w-3" : "h-3 w-3";
  const spacing = small ? "-space-y-[5px]" : "-space-y-[5px]";
  return (
    <span className={`inline-flex select-none flex-col items-center justify-center ${spacing}`} aria-hidden="true">
      <svg viewBox="0 0 10 10" className={`${size} ${upTone}`} fill="currentColor">
        <path d="M5 1.9Q5.26 2.04 5.46 2.34L8.05 6.22Q8.48 6.86 7.74 6.86H2.26Q1.52 6.86 1.95 6.22L4.54 2.34Q4.74 2.04 5 1.9Z" />
      </svg>
      <svg viewBox="0 0 10 10" className={`${size} ${downTone}`} fill="currentColor">
        <path d="M2.26 3.14H7.74Q8.48 3.14 8.05 3.78L5.46 7.66Q5.26 7.96 5 8.1Q4.74 7.96 4.54 7.66L1.95 3.78Q1.52 3.14 2.26 3.14Z" />
      </svg>
    </span>
  );
};

const SortControl = ({
  disabled,
  sortKey,
  sortDirection,
  onChange,
  compact = false,
  small = false,
}: {
  disabled: boolean;
  sortKey: FileSortKey;
  sortDirection: FileSortDirection;
  onChange: (key: FileSortKey, direction: FileSortDirection) => void;
  compact?: boolean;
  small?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const currentLabel = getFileSortLabel(sortKey, sortDirection);

  useEffect(() => {
    if (!open) return;
    if (compact) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (rootRef.current && rootRef.current.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [compact, open]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (disabled) setOpen(false);
  }, [disabled]);

  const tone = compact ? "text-gray-600 dark:text-gray-200" : "text-gray-500 dark:text-gray-300";
  const size = small ? "w-7 h-7" : compact ? "w-full h-14" : "w-12 h-14";
  const icon = small ? "w-3.5 h-3.5" : compact ? "w-5 h-5" : "w-4 h-4";
  const menu = (
    <div className="w-48 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/40 dark:ring-1 dark:ring-white/5">
      <div className="px-3 py-2 text-xs font-normal text-gray-500 dark:text-slate-400">排序方式</div>
      {FILE_SORT_GROUPS.map((group, groupIndex) => (
        <div
          key={`sort-group-${groupIndex}`}
          className={groupIndex === 0 ? "" : "border-t border-gray-100 dark:border-slate-700/70"}
        >
          {group.map((opt) => {
            const active = opt.key === sortKey && opt.direction === sortDirection;
            return (
              <button
                key={`${opt.key}-${opt.direction}`}
                type="button"
                onClick={() => {
                  onChange(opt.key, opt.direction);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2.5 text-left text-[13px] font-normal leading-tight transition-colors ${
                  active
                    ? "text-blue-600 dark:text-blue-300"
                    : "text-slate-600 hover:bg-gray-50 dark:text-slate-300 dark:hover:bg-slate-800/80"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <div ref={rootRef} className={`relative ${size}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setOpen((v) => !v);
        }}
        disabled={disabled}
        title={`排序：${currentLabel}`}
        aria-label="排序"
        className={`${size} ${small ? "flex items-center justify-center" : "flex flex-col items-center justify-center gap-1"} rounded-lg transition-colors ${
          disabled
            ? `opacity-50 cursor-not-allowed ${tone}`
            : `${tone} hover:bg-blue-50/70 hover:text-blue-600 active:scale-95 dark:hover:bg-slate-800/80 dark:hover:text-blue-200`
        }`}
      >
        {small ? <SortTriangleIcon active direction={sortDirection} small /> : <ArrowUpDown className={icon} />}
        {small ? null : <span className="text-[10px] leading-none">排序</span>}
      </button>

      {open ? (
        compact ? (
          <div className="fixed inset-0 z-[70] md:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-black/35"
              onClick={() => setOpen(false)}
              aria-label="关闭排序菜单"
            />
            <div className="pointer-events-none absolute inset-0 flex items-start justify-center px-4 pt-[18svh]">
              <div className="pointer-events-auto" onClick={(e) => e.stopPropagation()}>
                {menu}
              </div>
            </div>
          </div>
        ) : (
          <div className={`absolute top-[calc(100%+0.5rem)] z-30 ${small ? "right-0" : "left-0"}`}>
            {menu}
          </div>
        )
      ) : null}
    </div>
  );
};

const FileStateBadges = ({ locked, favorite, large = false }: { locked: boolean; favorite: boolean; large?: boolean }) => {
  if (!locked && !favorite) return null;

  return (
    <span className={workspaceStyles.fileBadges} data-pair={locked && favorite} data-size={large ? "large" : undefined}>
      {locked ? (
        <span className={workspaceStyles.fileBadge} role="img" aria-label="受保护文件夹" title="受保护文件夹">
          <Lock strokeWidth={2.25} aria-hidden="true" />
        </span>
      ) : null}
      {favorite ? (
        <span className={workspaceStyles.fileBadge} role="img" aria-label="已收藏" title="已收藏">
          <Star strokeWidth={2.25} aria-hidden="true" />
        </span>
      ) : null}
    </span>
  );
};

const ViewModeToggle = ({
  value,
  onChange,
  compact = false,
}: {
  value: FileViewMode;
  onChange: (next: FileViewMode) => void;
  compact?: boolean;
}) => {
  const buttonClass = `relative z-[1] inline-flex h-7 items-center justify-center rounded-md transition-colors ${compact ? "w-7" : "gap-1 px-2 text-[11px]"}`;

  return (
    <SlidingTabList
      activeKey={value}
      className={`${workspaceStyles.viewToggle} inline-flex items-center rounded-lg border p-0.5`}
      indicatorClassName="bg-[var(--workspace-accent-fill)]"
      role="tablist"
      aria-label="文件视图模式"
    >
      <button
        type="button"
        role="tab"
        aria-selected={value === "list"}
        title="列表视图"
        className={buttonClass}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onChange("list");
        }}
      >
        <ListIcon className="h-3.5 w-3.5" />
        {compact ? null : <span>列表</span>}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={value === "grid"}
        title="图标视图"
        className={buttonClass}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onChange("grid");
        }}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        {compact ? null : <span>图标</span>}
      </button>
    </SlidingTabList>
  );
};

const MoveDirectoryTree = ({
  selectedPath,
  expandedKeys,
  nodes,
  onSelect,
  onToggle,
  onRetry,
  onUnlockRequest,
}: {
  selectedPath: string[];
  expandedKeys: Set<string>;
  nodes: Record<string, MoveTreeNodeState>;
  onSelect: (nextPath: string[]) => void;
  onToggle: (nextPath: string[]) => void;
  onRetry: (nextPath: string[]) => void;
  onUnlockRequest: (nextPath: string[], item?: FileItem) => void;
}) => {
  const selectedKey = getMoveTreeKey(selectedPath);

  const renderStatusRow = (depth: number, kind: "loading" | "empty" | "error", message: string, retryPath?: string[]) => (
    <div
      className={[
        "flex min-h-9 items-center gap-2 py-1.5 pr-3 text-xs",
        kind === "error" ? "text-amber-600 dark:text-amber-300" : "text-gray-400 dark:text-gray-500",
      ].join(" ")}
      style={{ paddingLeft: `${Math.max(0, depth) * 22 + 40}px` }}
    >
      {kind === "loading" ? (
        <DashRing role="presentation" aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400 [&_circle]:stroke-[2.2]" />
      ) : kind === "error" ? (
        <Lock className="h-3.5 w-3.5" />
      ) : (
        <span className="h-px w-4 bg-gray-200 dark:bg-gray-800" />
      )}
      <span className="min-w-0 flex-1 truncate">{message}</span>
      {kind === "error" && retryPath ? (
        <button
          type="button"
          onClick={() => onRetry(retryPath)}
          className="shrink-0 rounded-md px-2 py-1 font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
        >
          重试
        </button>
      ) : null}
    </div>
  );

  const renderNode = (nodePath: string[], name: string, depth: number, isRoot = false, item?: FileItem): React.ReactNode => {
    const key = getMoveTreeKey(nodePath);
    const state = nodes[key];
    const expanded = expandedKeys.has(key);
    const selected = selectedKey === key;
    const loading = Boolean(state?.loading);
    const folders = state?.folders ?? [];
    const locked = Boolean(item?.locked);

    return (
      <React.Fragment key={key}>
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              if (state?.unlockRequired) {
                onUnlockRequest(nodePath, item);
                return;
              }
              onSelect(nodePath);
              onToggle(nodePath);
            }}
            className={[
            "group mx-2 flex min-h-10 w-[calc(100%_-_1rem)] items-center gap-2 rounded-lg py-2 pr-3 text-left text-sm transition-colors",
              selected
                ? "bg-blue-50 text-blue-700 shadow-[inset_0_0_0_1px_rgba(59,130,246,0.08)] dark:bg-blue-950/35 dark:text-blue-200 dark:shadow-[inset_0_0_0_1px_rgba(96,165,250,0.12)]"
                : "text-gray-700 hover:bg-slate-50 dark:text-gray-200 dark:hover:bg-gray-800/60",
            ].join(" ")}
            style={{ paddingLeft: `${depth * 22 + 10}px` }}
          >
            <span
              role="button"
              tabIndex={0}
              aria-label={expanded ? "收起目录" : "展开目录"}
              onClick={(event) => {
                event.stopPropagation();
                if (state?.unlockRequired) {
                  onUnlockRequest(nodePath, item);
                  return;
                }
                onToggle(nodePath);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.stopPropagation();
                if (state?.unlockRequired) {
                  onUnlockRequest(nodePath, item);
                  return;
                }
                onToggle(nodePath);
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-400 transition-colors hover:bg-white hover:text-gray-700 dark:text-gray-500 dark:hover:bg-gray-900 dark:hover:text-gray-200"
            >
              <ChevronRight className={`h-4 w-4 transition-transform ${expanded ? "rotate-90" : ""}`} />
            </span>
            <span className="relative shrink-0">
              <img
                src={getFileIconSrc("folder", name)}
                alt=""
                aria-hidden="true"
                className="h-6 w-6 object-contain"
                draggable={false}
              />
              {locked ? (
                <span className="absolute bottom-0 right-0 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-white shadow-sm ring-1 ring-white dark:bg-amber-400 dark:text-gray-900 dark:ring-gray-900">
                  <Lock className="h-2 w-2" />
                </span>
              ) : null}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            {state?.loaded ? (
              <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-normal text-gray-400 dark:bg-gray-800 dark:text-gray-500">
                {folders.length} 项
              </span>
            ) : null}
          </button>
        </div>

        {expanded ? (
          loading || !state ? (
            renderStatusRow(depth + 1, "loading", "正在读取目录...")
          ) : state?.error ? (
            renderStatusRow(depth + 1, "error", state.error, state.error.includes("加密") ? undefined : nodePath)
          ) : folders.length === 0 ? (
            renderStatusRow(depth + 1, "empty", "没有子文件夹")
          ) : (
            <div className="space-y-px">
              {folders.map((folder) => renderNode([...nodePath, folder.name], folder.name, depth + 1, false, folder))}
            </div>
          )
        ) : null}
      </React.Fragment>
    );
  };

  return (
    <div className="h-full overflow-y-auto px-1 py-3">
      <div className="w-full space-y-px">
        {renderNode([], "全部文件", 0, true)}
      </div>
    </div>
  );
};

const formatWatermarkDate = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(date.getFullYear()).slice(-2)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
};

const getWatermarkAccountName = (account?: string) => {
  const trimmed = String(account ?? "").trim();
  if (!trimmed) return "未读取账号";
  return trimmed.split("@")[0] || trimmed;
};

const ScreenWatermark = ({
  account,
  displayName,
  roleLabel,
  dark,
}: {
  account?: string;
  displayName: string;
  roleLabel: string;
  dark: boolean;
}) => {
  const shortRole =
    roleLabel === "超级管理员" ? "超管" : roleLabel === "管理员" ? "管理员" : roleLabel === "协作成员" ? "成员" : roleLabel || "身份";
  const watermarkText = `${getWatermarkAccountName(account)} · ${displayName || "未命名"} · ${shortRole} · ${formatWatermarkDate(new Date())}`;
  const positions = [
    [36, 108], [736, 108], [386, 288], [1086, 288],
    [36, 468], [736, 468], [386, 648], [1086, 648],
  ];

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[200] select-none overflow-hidden">
      {positions.map(([left, top], index) => (
        <span
          key={index}
          className="absolute whitespace-nowrap text-[13px] font-normal"
          style={{ left, top, color: dark ? "rgba(255,255,255,0.09)" : "rgba(15,23,42,0.065)", transform: "rotate(-21deg)" }}
        >
          {watermarkText}
        </span>
      ))}
    </div>
  );
};

export default function R2Admin() {
  // --- 状态管理 ---
  const loadingTestMode = useLoadingTestMode();
  const [auth, setAuth] = useState<AppSession | null>(null);
  const authRef = useRef<AppSession | null>(null);
  const restoringSessionRef = useRef(false);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [fileSpace, setFileSpace] = useState<FileSpace>("files");
  const [trashCanPermanentDelete, setTrashCanPermanentDelete] = useState(false);
  const [path, setPath] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [fileListLoading, setFileListLoading] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"checking" | "connected" | "unbound" | "error">("checking");
  const [connectionDetail, setConnectionDetail] = useState<string | null>(null);
  const [fileListError, setFileListError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(true);
  const [restoringSession, setRestoringSession] = useState(false);
  const [selectedItem, setSelectedItem] = useState<FileItem | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [mobileSelectionBarMounted, setMobileSelectionBarMounted] = useState(false);
  const [selectionActionLoading, setSelectionActionLoading] = useState<string | null>(null);
  const mobileSelectionBarRef = useRef<HTMLDivElement>(null);
  const mobileSelectionBarActionsRef = useRef<MobileSelectionAction[]>([]);
  const mobileSelectionCountRef = useRef(0);
  const [fileContextMenu, setFileContextMenu] = useState<FileContextMenuState | null>(null);
  const fileContextMenuRef = useRef<HTMLDivElement>(null);
  const [objectPropertiesTarget, setObjectPropertiesTarget] = useState<FileItem | null>(null);
  const [objectPropertiesTab, setObjectPropertiesTab] = useState<ObjectPropertiesTab>("general");
  const [preview, setPreview] = useState<PreviewState>(null);
  const [previewClosing, setPreviewClosing] = useState(false);
  const [previewEditorDirty, setPreviewEditorDirty] = useState(false);
  const [previewEditorActive, setPreviewEditorActive] = useState(false);
  const [officeEditorMode, setOfficeEditorMode] = useState(false);
  const [officeSaving, setOfficeSaving] = useState(false);
  const ziziyiOfficeRef = useRef<ZiziyiOfficeFrameHandle>(null);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [previewHintOpen, setPreviewHintOpen] = useState(false);
  const [uploadPanelOpen, setUploadPanelOpen] = useState(false);
  const [uploadPanelPosition, setUploadPanelPosition] = useState<{
    left: number;
    top: number;
    width: number;
    originX: number;
    originY: number;
  } | null>(null);
  const desktopTransferButtonRef = useRef<HTMLButtonElement>(null);
  const mobileTransferButtonRef = useRef<HTMLButtonElement>(null);
  const updateUploadPanelPosition = useCallback(() => {
    const anchor = [desktopTransferButtonRef.current, mobileTransferButtonRef.current]
      .find((button) => button && button.getClientRects().length > 0);
    setUploadPanelPosition(getUploadPanelPosition(anchor));
  }, []);
  const [transferPanelMounted, setTransferPanelMounted] = useState(false);
  const [transferPanelClosing, setTransferPanelClosing] = useState(false);
  const [uploadPanelTab, setUploadPanelTab] = useState<"uploading" | "uploaded" | "downloading" | "downloaded">("uploading");
  const [uploadTasks, setUploadTasks] = useState<UploadTask[]>([]);
  const [downloadTasks, setDownloadTasks] = useState<DownloadTask[]>([]);
  const [transferMotionPreview, setTransferMotionPreview] = useState<TransferMotionPreview>("off");
  const [transferCenterPreview, setTransferCenterPreview] = useState<TransferCenterPreview>("off");
  const [presencePreviewMode, setPresencePreviewMode] = useState<PresencePreviewMode>("off");
  const [connectionStatusPreview, setConnectionStatusPreview] = useState<ConnectionStatusPreview>("off");
  const [uploadQueuePaused, setUploadQueuePaused] = useState(false);
  const [dragUploadActive, setDragUploadActive] = useState(false);
  const dragUploadDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const mobileLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mobileLongPressHandledRef = useRef(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<FileItem[]>([]);
  const [searchCursor, setSearchCursor] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchMoreLoading, setSearchMoreLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRequestSeqRef = useRef(0);
  const searchMorePendingRef = useRef(false);
  const [fileSortKey, setFileSortKey] = useState<FileSortKey>("name");
  const [fileSortDirection, setFileSortDirection] = useState<FileSortDirection>("asc");
  const [fileViewMode, setFileViewMode] = useState<FileViewMode>("list");
  const [startupLocation, setStartupLocation] = useState<StartupLocation>("root");
  const [fileOpenMode, setFileOpenMode] = useState<FileOpenMode>("double");
  const [interfaceLanguage, setInterfaceLanguage] = useState<InterfaceLanguage>("zh-CN");
  const [fileListColumnWidths, setFileListColumnWidths] = useState<FileListColumnWidths>(FILE_LIST_COLUMN_DEFAULT_WIDTHS);
  const [resizingFileListColumn, setResizingFileListColumn] = useState<FileListColumnKey | null>(null);
  const fileListScrollRef = useRef<HTMLDivElement>(null);
  const fileListHeaderRef = useRef<HTMLDivElement>(null);
  const fileListColumnsUserSizedRef = useRef(false);
  const fileListDetailsPanelLayoutRef = useRef<string | null>(null);
  const fileListDetailsPanelTransitionRef = useRef(false);
  const fileListDetailsPanelTransitionTimerRef = useRef<number | null>(null);
  const bindFileListScroll = useFileListHeaderAlignment(fileListScrollRef, fileListHeaderRef);
  const [recycleTypeFilters, setRecycleTypeFilters] = useState<string[]>([]);
  const [recycleActorFilters, setRecycleActorFilters] = useState<string[]>([]);
  const [recycleDateFrom, setRecycleDateFrom] = useState("");
  const [recycleDateTo, setRecycleDateTo] = useState("");
  const [recycleDateRangeOpen, setRecycleDateRangeOpen] = useState(false);
  const [recycleFilterSourceItems, setRecycleFilterSourceItems] = useState<FileItem[]>([]);
  const [currentFolderLockContext, setCurrentFolderLockContext] = useState<{ currentPrefixLocked: boolean; prefix?: string; hint?: string | null }>({
    currentPrefixLocked: false,
  });
  const [linkConfigMap, setLinkConfigMap] = useState<LinkConfigMap>({});
  const [s3BucketNameCheckMap, setS3BucketNameCheckMap] = useState<S3BucketNameCheckMap>({});
  const [transferModeOverrideMap, setTransferModeOverrideMap] = useState<TransferModeOverrideMap>({});

  const [toastQueue, setToastQueue] = useState<ToastPayload[]>([]);
  const toastPayload = toastQueue[0] ?? null;
  const [toastLeaving, setToastLeaving] = useState(false);
  const dismissToast = useCallback(() => {
    setToastQueue((current) => current.slice(1));
  }, []);
  const setToast = useCallback((next: ToastState) => {
    const payload = normalizeToast(next);
    if (!payload) {
      dismissToast();
      return;
    }
    setToastQueue((current) => {
      const last = current[current.length - 1];
      if (last?.kind === payload.kind && last.message === payload.message) return current;
      if (current.length < 8) return [...current, payload];
      return [current[0], ...current.slice(-6), payload];
    });
  }, [dismissToast]);

  const isMobile = useMediaQuery("(max-width: 767px)");
  const isXlUp = useMediaQuery("(min-width: 1280px)");
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [mobileAccountDrawerOpen, setMobileAccountDrawerOpen] = useState(false);
  const [detailsPanelCollapsed, setDetailsPanelCollapsed] = useState(true);
  const [detailsPanelContentVisible, setDetailsPanelContentVisible] = useState(false);
  const detailsPanelContentTimerRef = useRef<number | null>(null);

  const collapseDetailsPanel = () => {
    if (detailsPanelContentTimerRef.current) window.clearTimeout(detailsPanelContentTimerRef.current);
    detailsPanelContentTimerRef.current = null;
    setDetailsPanelContentVisible(false);
    setDetailsPanelCollapsed(true);
  };

  const expandDetailsPanel = () => {
    if (detailsPanelContentTimerRef.current) window.clearTimeout(detailsPanelContentTimerRef.current);
    setDetailsPanelContentVisible(false);
    setDetailsPanelCollapsed(false);
    detailsPanelContentTimerRef.current = window.setTimeout(() => {
      detailsPanelContentTimerRef.current = null;
      setDetailsPanelContentVisible(true);
    }, DETAILS_PANEL_SETTLE_MS);
  };

  const [loginAnnouncementOpen, setLoginAnnouncementOpen] = useState(false);

  const [themeMode, setThemeMode] = useState<ThemeMode>("system");
  const [resolvedDark, setResolvedDark] = useState(false);

  const [inlineRenameKey, setInlineRenameKey] = useState<string | null>(null);
  const [inlineRenameValue, setInlineRenameValue] = useState("");
  const [inlineRenameSavingKey, setInlineRenameSavingKey] = useState<string | null>(null);
  const inlineRenameEditorRef = useRef<HTMLDivElement>(null);

  const [moveOpen, setMoveOpen] = useState(false);
  const [moveMode, setMoveMode] = useState<"move" | "copy">("move");
  const [moveTarget, setMoveTarget] = useState("");
  const [moveSources, setMoveSources] = useState<string[]>([]);
  const [moveBrowserPath, setMoveBrowserPath] = useState<string[]>([]);
  const [moveTreeNodes, setMoveTreeNodes] = useState<Record<string, MoveTreeNodeState>>({});
  const [moveTreeExpanded, setMoveTreeExpanded] = useState<Set<string>>(() => new Set([MOVE_TREE_ROOT_KEY]));
  const [moveSubmitting, setMoveSubmitting] = useState(false);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState("");
  const [mkdirSubmitting, setMkdirSubmitting] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [favoriteActionLoadingKey, setFavoriteActionLoadingKey] = useState<string | null>(null);
  const [recycleActionLoadingId, setRecycleActionLoadingId] = useState<string | null>(null);

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkPublic, setLinkPublic] = useState("");
  const [linkCustom, setLinkCustom] = useState("");
  const [linkS3BucketName, setLinkS3BucketName] = useState("");
  const [shareCreateOpen, setShareCreateOpen] = useState(false);
  const [shareManageOpen, setShareManageOpen] = useState(false);
  const [shareManagePageOpen, setShareManagePageOpen] = useState(false);
  const [messagesPageOpen, setMessagesPageOpen] = useState(false);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [messageMembers, setMessageMembers] = useState<MessageMember[]>([]);
  const [selectedMessagePeerId, setSelectedMessagePeerId] = useState<string>("");
  const [messageMobileConversationOpen, setMessageMobileConversationOpen] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [messageComposerHeight, setMessageComposerHeight] = useState(112);
  const [messageMemberSearchOpen, setMessageMemberSearchOpen] = useState(false);
  const [messageMemberSearch, setMessageMemberSearch] = useState("");
  const messageMemberSearchRef = useRef<HTMLDivElement>(null);
  const [messageMemberDetail, setMessageMemberDetail] = useState<MessageMember | null>(null);
  const [messageGroupMembersOpen, setMessageGroupMembersOpen] = useState(false);
  const [messageFilePickerOpen, setMessageFilePickerOpen] = useState(false);
  const [messageFilePickerBucketId, setMessageFilePickerBucketId] = useState("");
  const [messageFilePickerPath, setMessageFilePickerPath] = useState<string[]>([]);
  const [messageFilePickerItems, setMessageFilePickerItems] = useState<FileItem[]>([]);
  const [messageFilePickerSelected, setMessageFilePickerSelected] = useState<Record<string, MessageFileAttachment>>({});
  const [messageFilePickerSearch, setMessageFilePickerSearch] = useState("");
  const [messageFilePickerLoading, setMessageFilePickerLoading] = useState(false);
  const [messageSending, setMessageSending] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messageReviewLoadingId, setMessageReviewLoadingId] = useState<string | null>(null);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [messagesLastSyncedAt, setMessagesLastSyncedAt] = useState<string | null>(null);
  const [messageSyncClock, setMessageSyncClock] = useState(() => Date.now());
  const [messageDateFrom, setMessageDateFrom] = useState("");
  const [messageDateTo, setMessageDateTo] = useState("");
  const [messageDateRangeOpen, setMessageDateRangeOpen] = useState(false);
  const [messageClearOpen, setMessageClearOpen] = useState(false);
  const [messageClearMode, setMessageClearMode] = useState<"range" | "all">("range");
  const [messageClearFrom, setMessageClearFrom] = useState("");
  const [messageClearTo, setMessageClearTo] = useState("");
  const [messageClearSubmitting, setMessageClearSubmitting] = useState(false);
  const [messageSystemFilter, setMessageSystemFilter] = useState<"pending" | "processed">("pending");
  const [messageUnreadBoundary, setMessageUnreadBoundary] = useState<{ peerId: string; messageId: string } | null>(null);
  const [messageShowJumpToBottom, setMessageShowJumpToBottom] = useState(false);
  const [messageContextMenu, setMessageContextMenu] = useState<MessageContextMenuState | null>(null);
  const [messageChannelContextMenu, setMessageChannelContextMenu] = useState<MessageChannelContextMenuState | null>(null);
  const [messageQuoteTarget, setMessageQuoteTarget] = useState<TeamMessage | null>(null);
  const [messageQuoteHighlightId, setMessageQuoteHighlightId] = useState<string | null>(null);
  const [messagePinnedPeers, setMessagePinnedPeers] = useState<Set<string>>(() => new Set(["group"]));
  const [messageReminderPeers, setMessageReminderPeers] = useState<Set<string>>(() => new Set());
  const [messageChannelPrefsHydrated, setMessageChannelPrefsHydrated] = useState(false);
  const [messageForwardTarget, setMessageForwardTarget] = useState<TeamMessage | null>(null);
  const [messageForwardSending, setMessageForwardSending] = useState(false);
  const [shareTarget, setShareTarget] = useState<FileItem | null>(null);
  const [shareTargets, setShareTargets] = useState<FileItem[]>([]);
  const [shareExpireDays, setShareExpireDays] = useState<ShareExpireDays>(7);
  const [sharePasscodeEnabled, setSharePasscodeEnabled] = useState(false);
  const [sharePasscode, setSharePasscode] = useState("");
  const [sharePasscodeVisible, setSharePasscodeVisible] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [shareSubmitting, setShareSubmitting] = useState(false);
  const [shareResult, setShareResult] = useState<ShareRecord | null>(null);
  const [shareResults, setShareResults] = useState<ShareRecord[]>([]);
  const [shareRecords, setShareRecords] = useState<ShareRecord[]>([]);
  const [expandedShareCollectionIds, setExpandedShareCollectionIds] = useState<Set<string>>(() => new Set());
  const [shareListLoading, setShareListLoading] = useState(false);
  const [shareStoppingId, setShareStoppingId] = useState<string | null>(null);
  const [shareStatusFilter, setShareStatusFilter] = useState<ShareStatusFilter>("active");
  const shareEmptyLabel = shareStatusFilter === "expired"
    ? "暂无已过期的分享记录"
    : shareStatusFilter === "stopped"
      ? "暂无已停止的分享记录"
      : "暂无生效中的分享记录";
  const [sharePage, setSharePage] = useState(1);
  const [sharePageSize, setSharePageSize] = useState(20);
  const [shareCleanupLoading, setShareCleanupLoading] = useState(false);
  const [shareQrPreviewUrl, setShareQrPreviewUrl] = useState("");
  const [shareQrOpen, setShareQrOpen] = useState(false);
  const [shareQrSaving, setShareQrSaving] = useState(false);
  const [shareEditTarget, setShareEditTarget] = useState<ShareRecord | null>(null);
  const [shareEditExtendDays, setShareEditExtendDays] = useState<ShareExpireDays | null>(null);
  const [shareEditPasscode, setShareEditPasscode] = useState("");
  const [shareEditPasscodeVisible, setShareEditPasscodeVisible] = useState(false);
  const [shareEditSaving, setShareEditSaving] = useState(false);
  const [folderUnlockOpen, setFolderUnlockOpen] = useState(false);
  const [folderUnlockTarget, setFolderUnlockTarget] = useState<{
    bucketId: string;
    prefix: string;
    folderName?: string;
    hint?: string;
    protectionMode?: FolderAccessMode;
    nextAction: "enter" | "refresh" | "move_tree";
  } | null>(null);
  const [folderUnlockPasscode, setFolderUnlockPasscode] = useState("");
  const [showFolderUnlockPasscode, setShowFolderUnlockPasscode] = useState(false);
  const [folderUnlockSubmitting, setFolderUnlockSubmitting] = useState(false);
  const [folderLockManageOpen, setFolderLockManageOpen] = useState(false);
  const [folderLockManageTarget, setFolderLockManageTarget] = useState<{ bucketId: string; prefix: string; folderName: string } | null>(null);
  const [meInfo, setMeInfo] = useState<MePayload | null>(null);
  const [meLoading, setMeLoading] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [teamConsoleOpen, setTeamConsoleOpen] = useState(false);
  const [teamConsoleLoading, setTeamConsoleLoading] = useState(false);
  const [teamMemberViewerOpen, setTeamMemberViewerOpen] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);
  const [teamMembersLoading, setTeamMembersLoading] = useState(false);
  const [teamNameEditing, setTeamNameEditing] = useState(false);
  const [teamNameDraft, setTeamNameDraft] = useState("");
  const [teamNameSaving, setTeamNameSaving] = useState(false);
  const [systemSettingsTab, setSystemSettingsTab] = useState<SystemSettingsTab | null>(null);
  const [previewModeSaving, setPreviewModeSaving] = useState(false);
  const [previewSafetyNoticeOpen, setPreviewSafetyNoticeOpen] = useState(false);
  const teamNameEditorRef = useRef<HTMLDivElement>(null);
  const [teamMemberSearch, setTeamMemberSearch] = useState("");
  const [teamMemberSearchOpen, setTeamMemberSearchOpen] = useState(false);
  const teamMemberSearchInputRef = useRef<HTMLInputElement>(null);
  const teamMemberSearchButtonRef = useRef<HTMLButtonElement>(null);
  const [selectedTeamMemberId, setSelectedTeamMemberId] = useState<string | null>(null);
  const [teamMemberCreateOpen, setTeamMemberCreateOpen] = useState(false);
  const [memberDisplayNameEditId, setMemberDisplayNameEditId] = useState<string | null>(null);
  const [memberDisplayNameDraft, setMemberDisplayNameDraft] = useState("");
  const [memberDisplayNameSavingId, setMemberDisplayNameSavingId] = useState<string | null>(null);
  const memberDisplayNameEditorRef = useRef<HTMLDivElement>(null);
  const [memberImportMode, setMemberImportMode] = useState<MemberImportMode>("single");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberPassword, setNewMemberPassword] = useState("");
  const [newMemberPasswordVisible, setNewMemberPasswordVisible] = useState(false);
  const [newMemberDisplayName, setNewMemberDisplayName] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<AppRole>("member");
  const [memberCreating, setMemberCreating] = useState(false);
  const [memberBatchFileName, setMemberBatchFileName] = useState("");
  const [memberBatchDrafts, setMemberBatchDrafts] = useState<MemberBatchDraft[]>([]);
  const [memberBatchParsing, setMemberBatchParsing] = useState(false);
  const [memberBatchImporting, setMemberBatchImporting] = useState(false);
  const [memberTemplateDownloading, setMemberTemplateDownloading] = useState(false);
  const [memberExporting, setMemberExporting] = useState(false);
  const [memberBatchOutcomes, setMemberBatchOutcomes] = useState<MemberBatchOutcome[]>([]);
  const [memberBatchCompleted, setMemberBatchCompleted] = useState(false);
  const [memberBatchPasswordsVisible, setMemberBatchPasswordsVisible] = useState(false);
  const [memberActionLoadingId, setMemberActionLoadingId] = useState<string | null>(null);
  const [permissionGroupSavingKey, setPermissionGroupSavingKey] = useState<string | null>(null);
  const [resetPasswordResultOpen, setResetPasswordResultOpen] = useState(false);
  const [resetPasswordResult, setResetPasswordResult] = useState<{ memberLabel: string; password: string } | null>(null);
  const [permissionSavingKeys, setPermissionSavingKeys] = useState<string[]>([]);
  const [permissionSavingEnabled, setPermissionSavingEnabled] = useState<boolean | null>(null);
  const [requestRecords, setRequestRecords] = useState<PermissionRequestRecord[]>([]);
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestRecordsHydrated, setRequestRecordsHydrated] = useState(false);
  const [requestPermKeys, setRequestPermKeys] = useState<PermissionKey[]>(["object.upload"]);
  const [requestReason, setRequestReason] = useState("");
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestClearing, setRequestClearing] = useState(false);
  const [platformConsoleOpen, setPlatformConsoleOpen] = useState(false);
  const [platformSummary, setPlatformSummary] = useState<PlatformSummary | null>(null);
  const [platformLoading, setPlatformLoading] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);
  const [uploadConflictDialog, setUploadConflictDialog] = useState<UploadConflictDialogState | null>(null);
  const [bucketHintOpen, setBucketHintOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [addBucketOpen, setAddBucketOpen] = useState(false);
  const [editingBucketId, setEditingBucketId] = useState<string | null>(null);
  const [accountCenterOpen, setAccountCenterOpen] = useState(false);
  const [storageProviderMenuOpen, setStorageProviderMenuOpen] = useState(false);
  const [storageProviderMenuPosition, setStorageProviderMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [profileEditOpen, setProfileEditOpen] = useState(false);
  const [permissionOverviewOpen, setPermissionOverviewOpen] = useState(false);
  const [permissionRequestOpen, setPermissionRequestOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [bucketDeleteOpen, setBucketDeleteOpen] = useState(false);
  const [bucketDeleteTargetId, setBucketDeleteTargetId] = useState<string | null>(null);
  const [auditLogOpen, setAuditLogOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogView[]>([]);
  const [auditLogSelectedIds, setAuditLogSelectedIds] = useState<Set<string>>(new Set());
  const [auditLogLoading, setAuditLogLoading] = useState(false);
  const [auditLogClearing, setAuditLogClearing] = useState(false);
  const [auditLogError, setAuditLogError] = useState<string | null>(null);
  const [auditLogKeyword, setAuditLogKeyword] = useState("");
  const [auditLogQueryKeyword, setAuditLogQueryKeyword] = useState("");
  const [auditLogPage, setAuditLogPage] = useState(1);
  const [auditLogPageSize, setAuditLogPageSize] = useState(20);
  const [auditLogActionFilters, setAuditLogActionFilters] = useState<string[]>([]);
  const [auditLogActorFilters, setAuditLogActorFilters] = useState<string[]>([]);
  const [auditLogDateFrom, setAuditLogDateFrom] = useState("");
  const [auditLogDateTo, setAuditLogDateTo] = useState("");
  const [auditLogDateRangeOpen, setAuditLogDateRangeOpen] = useState(false);
  const [auditLogColumnWidths, setAuditLogColumnWidths] = useState<AuditLogColumnWidths>(AUDIT_LOG_COLUMN_DEFAULT_WIDTHS);
  const [auditActorDetailLog, setAuditActorDetailLog] = useState<AuditLogView | null>(null);
  const [objectActivityLogs, setObjectActivityLogs] = useState<AuditLogView[]>([]);
  const [objectActivityLoading, setObjectActivityLoading] = useState(false);

  const uploadTasksRef = useRef<UploadTask[]>([]);
  const uploadProcessingRef = useRef(false);
  const uploadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const downloadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const downloadStopReasonsRef = useRef<Map<string, "paused" | "canceled">>(new Map());
  const uploadQueuePausedRef = useRef(false);
  const uploadRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileListCacheRef = useRef(new FileListCache<FileListCacheEntry>());
  const fileListBlockingRequestRef = useRef<number | null>(null);
  const searchTermRef = useRef(searchTerm);
  const recycleFiltersRef = useRef<{ types: string[]; actors: string[]; dateFrom: string; dateTo: string }>({
    types: [],
    actors: [],
    dateFrom: "",
    dateTo: "",
  });
  const fileListRequestSeqRef = useRef(0);
  const confirmDialogResolveRef = useRef<((confirmed: boolean) => void) | null>(null);
  const uploadConflictResolveRef = useRef<((decision: UploadConflictDecision) => void) | null>(null);
  const meInfoLoadingRef = useRef(false);
  const selectedBucketRef = useRef<string | null>(null);
  const checkedStartupLocationRef = useRef<string | null>(null);
  const pendingStartupLocationRef = useRef<FileLocation | null>(null);
  const fileSpaceRef = useRef<FileSpace>("files");
  const pathRef = useRef<string[]>([]);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const storageProviderMenuRef = useRef<HTMLDivElement>(null);
  const storageProviderMenuButtonRef = useRef<HTMLButtonElement>(null);
  const storageProviderPopupRef = useRef<HTMLDivElement>(null);
  const auditLogDateRangeRef = useRef<HTMLDivElement>(null);
  const messageDateRangeRef = useRef<HTMLDivElement>(null);
  const messageConversationPanelRef = useRef<HTMLElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const messageListEndRef = useRef<HTMLDivElement>(null);
  const messageDraftRef = useRef<HTMLTextAreaElement>(null);
  const messageContextMenuRef = useRef<HTMLDivElement>(null);
  const messageChannelContextMenuRef = useRef<HTMLDivElement>(null);
  const messageNearBottomRef = useRef(true);
  const messageRenderedPeerRef = useRef("");
  const messageLocateTargetRef = useRef<{ bucketId: string; path: string[]; target: FileItem } | null>(null);
  const messagesLoadingRef = useRef(false);
  const recycleDateRangeRef = useRef<HTMLDivElement>(null);
  const memberBatchFileRef = useRef<HTMLInputElement>(null);
  const xlsxRuntimeRef = useRef<XlsxRuntime | null>(null);

  const cancelInlineRename = () => {
    setInlineRenameKey(null);
    setInlineRenameValue("");
    setInlineRenameSavingKey(null);
  };

  const cancelTeamNameEdit = () => {
    setTeamNameEditing(false);
    setTeamNameDraft(meInfo?.team.name || "");
  };

  const cancelMemberDisplayNameEdit = () => {
    setMemberDisplayNameEditId(null);
    setMemberDisplayNameDraft("");
  };

  const openConfirmDialog = (options: ConfirmDialogOptions) =>
    new Promise<boolean>((resolve) => {
      confirmDialogResolveRef.current?.(false);
      confirmDialogResolveRef.current = resolve;
      setConfirmDialog(options);
    });

  const resolveConfirmDialog = (confirmed: boolean) => {
    const resolve = confirmDialogResolveRef.current;
    confirmDialogResolveRef.current = null;
    setConfirmDialog(null);
    resolve?.(confirmed);
  };

  const openUploadConflictDialog = (options: UploadConflictDialogState) =>
    new Promise<UploadConflictDecision>((resolve) => {
      uploadConflictResolveRef.current?.("cancel");
      uploadConflictResolveRef.current = resolve;
      setUploadConflictDialog(options);
    });

  const resolveUploadConflictDialog = (decision: UploadConflictDecision) => {
    const resolve = uploadConflictResolveRef.current;
    uploadConflictResolveRef.current = null;
    setUploadConflictDialog(null);
    resolve?.(decision);
  };

  useEffect(() => {
    uploadTasksRef.current = uploadTasks;
  }, [uploadTasks]);

  useEffect(() => {
    uploadQueuePausedRef.current = uploadQueuePaused;
  }, [uploadQueuePaused]);

  useLayoutEffect(() => {
    if (!uploadPanelOpen) return;
    updateUploadPanelPosition();
    window.addEventListener("resize", updateUploadPanelPosition);
    return () => window.removeEventListener("resize", updateUploadPanelPosition);
  }, [uploadPanelOpen, updateUploadPanelPosition]);

  useLayoutEffect(() => {
    const header = fileListHeaderRef.current;
    if (!header) return;
    const detailsPanelLayoutKey = detailsPanelCollapsed ? "collapsed-compact-v3" : "expanded-compact-v3";
    if (fileListDetailsPanelLayoutRef.current === detailsPanelLayoutKey) return;
    const firstLayout = fileListDetailsPanelLayoutRef.current === null;
    fileListDetailsPanelLayoutRef.current = detailsPanelLayoutKey;
    fileListColumnsUserSizedRef.current = false;
    const preset = detailsPanelCollapsed
      ? FILE_LIST_COLUMN_DEFAULT_WIDTHS
      : FILE_LIST_EXPANDED_DETAILS_COLUMN_WIDTHS;

    if (fileListDetailsPanelTransitionTimerRef.current) {
      window.clearTimeout(fileListDetailsPanelTransitionTimerRef.current);
      fileListDetailsPanelTransitionTimerRef.current = null;
    }

    if (firstLayout) {
      const contentWidth = getFileListGridContentWidth(header);
      setFileListColumnWidths(fitFileListColumnWidths(preset, contentWidth));
      return;
    }

    fileListDetailsPanelTransitionRef.current = true;
    setFileListColumnWidths(preset);
    fileListDetailsPanelTransitionTimerRef.current = window.setTimeout(() => {
      fileListDetailsPanelTransitionTimerRef.current = null;
      fileListDetailsPanelTransitionRef.current = false;
      const currentHeader = fileListHeaderRef.current;
      if (!currentHeader) return;
      const contentWidth = getFileListGridContentWidth(currentHeader);
      setFileListColumnWidths((current) => {
        const next = fitFileListColumnWidths(current, contentWidth);
        return FILE_LIST_COLUMN_ORDER.every((key) => next[key] === current[key]) ? current : next;
      });
    }, DETAILS_PANEL_SETTLE_MS);
  }, [detailsPanelCollapsed]);

  useLayoutEffect(() => {
    const header = fileListHeaderRef.current;
    if (!header || typeof ResizeObserver === "undefined") return;
    if (fileListDetailsPanelLayoutRef.current === null) {
      fileListDetailsPanelLayoutRef.current = detailsPanelCollapsed ? "collapsed-compact-v3" : "expanded-compact-v3";
    }
    const keepColumnsInsideList = () => {
      if (fileListDetailsPanelTransitionRef.current) return;
      const contentWidth = getFileListGridContentWidth(header);
      setFileListColumnWidths((current) => {
        const source = fileListColumnsUserSizedRef.current
          ? current
          : detailsPanelCollapsed
            ? FILE_LIST_COLUMN_DEFAULT_WIDTHS
            : FILE_LIST_EXPANDED_DETAILS_COLUMN_WIDTHS;
        const next = fitFileListColumnWidths(source, contentWidth);
        return FILE_LIST_COLUMN_ORDER.every((key) => next[key] === current[key]) ? current : next;
      });
    };
    keepColumnsInsideList();
    const observer = new ResizeObserver(keepColumnsInsideList);
    observer.observe(header);
    return () => observer.disconnect();
  }, [detailsPanelCollapsed, fileListLoading, fileSpace, fileViewMode, files.length, searchLoading, searchResults.length]);

  useEffect(() => () => {
    if (fileListDetailsPanelTransitionTimerRef.current) window.clearTimeout(fileListDetailsPanelTransitionTimerRef.current);
    if (detailsPanelContentTimerRef.current) window.clearTimeout(detailsPanelContentTimerRef.current);
  }, []);

  useEffect(() => {
    if (uploadPanelOpen) {
      setTransferPanelMounted(true);
      setTransferPanelClosing(false);
      return;
    }
    if (!transferPanelMounted) return;
    setTransferPanelClosing(true);
    const timer = window.setTimeout(() => setTransferPanelMounted(false), 210);
    return () => window.clearTimeout(timer);
  }, [transferPanelMounted, uploadPanelOpen]);

  useEffect(() => {
    selectedBucketRef.current = selectedBucket;
    fileSpaceRef.current = fileSpace;
    pathRef.current = path;
    searchTermRef.current = searchTerm;
  }, [selectedBucket, fileSpace, path, searchTerm]);

  useEffect(() => {
    if (selectedKeys.size > 0) {
      mobileSelectionCountRef.current = selectedKeys.size;
      setMobileSelectionBarMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMobileSelectionBarMounted(false), 210);
    return () => window.clearTimeout(timer);
  }, [selectedKeys.size]);

  useEffect(() => {
    if (!isMobile || selectedKeys.size === 0 || selectionActionLoading) return;
    const closeSelectionOnBlankPress = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (mobileSelectionBarRef.current?.contains(target)) return;
      if (target.closest("button, a, input, textarea, select, [role='button'], [role='checkbox'], [data-mobile-selection-item]")) return;
      setSelectedKeys(new Set());
      setSelectedItem(null);
    };
    window.document.addEventListener("pointerdown", closeSelectionOnBlankPress, { passive: true });
    return () => window.document.removeEventListener("pointerdown", closeSelectionOnBlankPress);
  }, [isMobile, selectedKeys.size, selectionActionLoading]);

  useEffect(() => {
    return () => {
      if (uploadRefreshTimerRef.current) clearTimeout(uploadRefreshTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = folderInputRef.current;
    if (!el) return;
    el.setAttribute("webkitdirectory", "");
    el.setAttribute("directory", "");
  });

  useEffect(() => {
    if (!inlineRenameKey && !teamNameEditing && !memberDisplayNameEditId) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inlineRenameEditorRef.current?.contains(target)) return;
      if (teamNameEditorRef.current?.contains(target)) return;
      if (memberDisplayNameEditorRef.current?.contains(target)) return;
      if (inlineRenameKey && !inlineRenameSavingKey) {
        setInlineRenameKey(null);
        setInlineRenameValue("");
        setInlineRenameSavingKey(null);
      }
      if (teamNameEditing && !teamNameSaving) {
        setTeamNameEditing(false);
        setTeamNameDraft(meInfo?.team.name || "");
      }
      if (memberDisplayNameEditId && !memberDisplayNameSavingId) {
        setMemberDisplayNameEditId(null);
        setMemberDisplayNameDraft("");
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [
    inlineRenameKey,
    inlineRenameSavingKey,
    teamNameEditing,
    teamNameSaving,
    memberDisplayNameEditId,
    memberDisplayNameSavingId,
    meInfo?.team.name,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const warmed = new Set<string>();
    for (const src of FILE_ICON_PRELOAD_SRCS) {
      if (!src || warmed.has(src)) continue;
      warmed.add(src);
      const img = new Image();
      img.decoding = "async";
      img.src = src;
    }
  }, []);

  // 登录表单状态
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerCode, setRegisterCode] = useState("");
  const [registerAgree, setRegisterAgree] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalActiveTab, setLegalActiveTab] = useState<LegalTabKey>("terms");
  const [registerNotice, setRegisterNotice] = useState("");
  const [loginNotice, setLoginNotice] = useState("");
  const [registerCodeCooldownUntil, setRegisterCodeCooldownUntil] = useState(0);
  const [authUiNowTs, setAuthUiNowTs] = useState(() => Date.now());
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotCode, setForgotCode] = useState("");
  const [forgotNotice, setForgotNotice] = useState("");
  const [forgotCodeCooldownUntil, setForgotCodeCooldownUntil] = useState(0);
  const [resetPasswordOpen, setResetPasswordOpen] = useState(false);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordConfirmValue, setResetPasswordConfirmValue] = useState("");
  const [recoverySession, setRecoverySession] = useState<RecoverySession | null>(null);
  const [changePasswordValue, setChangePasswordValue] = useState("");
  const [changePasswordConfirmValue, setChangePasswordConfirmValue] = useState("");
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showRegisterSecret, setShowRegisterSecret] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showChangePasswordConfirm, setShowChangePasswordConfirm] = useState(false);
  const [showBucketAccessKeyId, setShowBucketAccessKeyId] = useState(false);
  const [showBucketSecretAccessKey, setShowBucketSecretAccessKey] = useState(false);

  const [bucketForm, setBucketForm] = useState<BucketFormState>({
    provider: "cloudflare_r2",
    bucketLabel: "",
    bucketName: "",
    accountId: "",
    accessKeyId: "",
    secretAccessKey: "",
    endpoint: "",
    region: "us-east-1",
    pathStyle: true,
    rootPath: "",
    username: "",
    password: "",
    accessToken: "",
    refreshToken: "",
    clientId: "",
    clientSecret: "",
    tenantId: "common",
    driveId: "",
    publicBaseUrl: "",
    customBaseUrl: "",
  });
  const [bucketFormErrors, setBucketFormErrors] = useState<BucketFormErrors>({});
  const [bucketOAuthGrantToken, setBucketOAuthGrantToken] = useState("");
  const [bucketOAuthProvider, setBucketOAuthProvider] = useState<OAuthStorageProvider | null>(null);
  const [bucketOAuthLoading, setBucketOAuthLoading] = useState(false);
  const bucketOAuthPopupRef = useRef<Window | null>(null);

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const supabaseRealtimeUrl = String(
    process.env.NEXT_PUBLIC_SUPABASE_REALTIME_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  ).replace(/\/$/, "");
  const supabaseAnonKey = String(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  ).trim();
  const registerCodeCooldown = Math.max(0, Math.ceil((registerCodeCooldownUntil - authUiNowTs) / 1000));
  const forgotCodeCooldown = Math.max(0, Math.ceil((forgotCodeCooldownUntil - authUiNowTs) / 1000));

  useEffect(() => {
    if (!authRequired) return;
    const now = Date.now();
    const hasCooldown = registerCodeCooldownUntil > now || forgotCodeCooldownUntil > now;
    if (!hasCooldown) return;
    setAuthUiNowTs(now);
    const timer = window.setInterval(() => setAuthUiNowTs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [authRequired, registerCodeCooldownUntil, forgotCodeCooldownUntil]);

  const parseStoredSession = (raw: string | null): AppSession | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as AppSession;
      const accessToken = String(parsed?.accessToken ?? "").trim();
      const refreshToken = String(parsed?.refreshToken ?? "").trim();
      if (!accessToken || !refreshToken) return null;
      return {
        accessToken,
        refreshToken,
        userId: parsed.userId ? String(parsed.userId) : undefined,
        email: parsed.email ? String(parsed.email) : undefined,
      };
    } catch {
      return null;
    }
  };

  const persistSession = (session: AppSession | null, persistent: boolean) => {
    if (!session) {
      localStorage.removeItem(SESSION_STORE_KEY);
      sessionStorage.removeItem(SESSION_STORE_KEY_EPHEMERAL);
      return;
    }
    if (persistent) {
      localStorage.setItem(SESSION_STORE_KEY, JSON.stringify(session));
      sessionStorage.removeItem(SESSION_STORE_KEY_EPHEMERAL);
      return;
    }
    // "未勾选记住登录状态" 不落盘，避免下次启动自动恢复旧会话。
    sessionStorage.removeItem(SESSION_STORE_KEY_EPHEMERAL);
    localStorage.removeItem(SESSION_STORE_KEY);
  };

  const activateRecoverySession = (accessToken: string, refreshToken?: string) => {
    const nextAccessToken = String(accessToken ?? "").trim();
    const nextRefreshToken = String(refreshToken ?? "").trim();
    if (!nextAccessToken) return false;

    persistSession(null, false);
    restoringSessionRef.current = false;
    setRestoringSession(false);
    setAuth(null);
    setAuthRequired(true);
    setConnectionStatus("error");
    setConnectionDetail("请设置新密码后再登录");
    setRecoverySession({ accessToken: nextAccessToken, refreshToken: nextRefreshToken });
    setResetPasswordValue("");
    setResetPasswordConfirmValue("");
    setResetPasswordOpen(true);
    setRegisterOpen(false);
    return true;
  };

  const verifyRecoverySessionWithSupabase = async (tokenHash: string, token?: string, email?: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase 前端环境变量未配置");

    const tryVerify = async (payload: Record<string, unknown>) => {
      const res = await fetch(`${supabaseUrl}/auth/v1/verify`, {
        method: "POST",
        headers: {
          apikey: supabaseAnonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe(res);
      const accessToken = String((data as { access_token?: unknown }).access_token ?? "").trim();
      const refreshToken = String((data as { refresh_token?: unknown }).refresh_token ?? "").trim();
      if (!res.ok || !accessToken) {
        const message = String(
          (data as { msg?: unknown; error_description?: unknown; error?: unknown }).msg ??
            (data as { error_description?: unknown }).error_description ??
            (data as { error?: unknown }).error ??
            "重置链接无效或已过期",
        );
        throw new Error(message);
      }
      return { accessToken, refreshToken };
    };

    if (tokenHash) {
      return await tryVerify({ type: "recovery", token_hash: tokenHash });
    }
    if (token && email) {
      return await tryVerify({ type: "recovery", token, email });
    }
    throw new Error("重置链接无效或已过期");
  };

  const refreshAccessToken = async (current: AppSession): Promise<AppSession | null> => {
    if (!supabaseUrl || !supabaseAnonKey || !current.refreshToken) return null;
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        refresh_token: current.refreshToken,
      }),
    });
    const data = await readJsonSafe(res);
    if (!res.ok || !(data as { access_token?: unknown }).access_token || !(data as { refresh_token?: unknown }).refresh_token) {
      return null;
    }
    const next: AppSession = {
      accessToken: String((data as { access_token: string }).access_token),
      refreshToken: String((data as { refresh_token: string }).refresh_token),
      userId: String(((data as { user?: { id?: string } }).user?.id ?? current.userId) || ""),
      email: String(((data as { user?: { email?: string } }).user?.email ?? current.email) || ""),
    };
    const isPersistent = !!localStorage.getItem(SESSION_STORE_KEY);
    persistSession(next, isPersistent);
    setAuth(next);
    return next;
  };

  useEffect(() => {
    authRef.current = auth;
  }, [auth]);

  useEffect(() => {
    fileListCacheRef.current.invalidate();
    fileListBlockingRequestRef.current = null;
  }, [auth?.userId]);

  // --- 初始化 ---
  useEffect(() => {
    const persisted = parseStoredSession(localStorage.getItem(SESSION_STORE_KEY));
    if (sessionStorage.getItem(SESSION_STORE_KEY_EPHEMERAL)) {
      // 清理历史版本遗留的临时会话。
      sessionStorage.removeItem(SESSION_STORE_KEY_EPHEMERAL);
    }
    const next = persisted;
    if (next) {
      restoringSessionRef.current = true;
      setRestoringSession(true);
      setAuth(next);
      if (next.email) setFormEmail(next.email);
      setRememberMe(Boolean(persisted));
      setAuthRequired(false);
      setConnectionStatus("checking");
      setConnectionDetail(null);
    } else {
      restoringSessionRef.current = false;
      setRestoringSession(false);
      setAuthRequired(true);
      setConnectionStatus("error");
      setConnectionDetail("请登录后继续使用");
    }

    const storedLinks = localStorage.getItem("r2_link_config_v1");
    if (storedLinks) {
      try {
        setLinkConfigMap(JSON.parse(storedLinks));
      } catch {
        localStorage.removeItem("r2_link_config_v1");
      }
    }

    const storedChecks = localStorage.getItem("r2_s3_bucket_check_v1");
    if (storedChecks) {
      try {
        setS3BucketNameCheckMap(JSON.parse(storedChecks));
      } catch {
        localStorage.removeItem("r2_s3_bucket_check_v1");
      }
    }

    const storedModeOverrides = localStorage.getItem("r2_transfer_mode_override_v1");
    if (storedModeOverrides) {
      try {
        setTransferModeOverrideMap(JSON.parse(storedModeOverrides));
      } catch {
        localStorage.removeItem("r2_transfer_mode_override_v1");
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const cleanUrlSearchAuthParams = () => {
      const url = new URL(window.location.href);
      [
        "type",
        "access_token",
        "refresh_token",
        "token_hash",
        "token",
        "email",
        "expires_in",
        "expires_at",
        "error",
        "error_code",
        "error_description",
        "code",
      ].forEach((k) => url.searchParams.delete(k));
      const cleanUrl = `${url.pathname}${url.searchParams.toString() ? `?${url.searchParams.toString()}` : ""}`;
      window.history.replaceState({}, document.title, cleanUrl);
    };

    const run = async () => {
      const hash = window.location.hash.replace(/^#/, "");
      if (hash) {
        const hashParams = new URLSearchParams(hash);
        const type = String(hashParams.get("type") ?? "");
        const accessToken = String(hashParams.get("access_token") ?? "").trim();
        const refreshToken = String(hashParams.get("refresh_token") ?? "").trim();
        if (type === "recovery" && accessToken) {
          if (!cancelled && activateRecoverySession(accessToken, refreshToken)) {
            setToast("检测到密码重置请求，请设置新密码");
          }
          const cleanHashUrl = `${window.location.pathname}${window.location.search}`;
          window.history.replaceState({}, document.title, cleanHashUrl);
          return;
        }
      }

      const query = new URLSearchParams(window.location.search);
      const type = String(query.get("type") ?? "").trim();
      if (type !== "recovery") return;

      const accessToken = String(query.get("access_token") ?? "").trim();
      const refreshToken = String(query.get("refresh_token") ?? "").trim();
      if (accessToken) {
        if (!cancelled && activateRecoverySession(accessToken, refreshToken)) {
          setToast("检测到密码重置请求，请设置新密码");
        }
        cleanUrlSearchAuthParams();
        return;
      }

      const tokenHash = String(query.get("token_hash") ?? "").trim();
      const token = String(query.get("token") ?? "").trim();
      const email = String(query.get("email") ?? "").trim();
      try {
        const verified = await verifyRecoverySessionWithSupabase(tokenHash, token, email);
        if (!cancelled && activateRecoverySession(verified.accessToken, verified.refreshToken)) {
          setToast("检测到密码重置请求，请设置新密码");
        }
      } catch (error) {
        if (!cancelled) {
          const message = toChineseErrorMessage(error, "重置链接无效或已过期，请重新发起忘记密码");
          setToast(message || "重置链接无效或已过期，请重新发起忘记密码");
        }
      } finally {
        cleanUrlSearchAuthParams();
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [supabaseAnonKey, supabaseUrl]);

  useLayoutEffect(() => {
    const t = toastPayload;
    if (!t) return;
    const ms = t.kind === "error" ? 7_000 : t.kind === "warning" ? 6_000 : 5_000;
    setToastLeaving(false);
    const exitTimer = window.setTimeout(() => setToastLeaving(true), ms - 195);
    const timer = window.setTimeout(dismissToast, ms);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(timer);
    };
  }, [dismissToast, toastPayload]);

  const ToastView = toastPayload
    ? (() => {
        const backgroundColor =
          toastPayload.kind === "success"
            ? "#2e7d32"
            : toastPayload.kind === "error"
              ? "#d32f2f"
              : toastPayload.kind === "warning"
                ? "#ed6c02"
                : "#313131";
        const node = (
          <div
            className="r2-toast-stack pointer-events-none fixed z-[9999] flex"
            style={{
              boxSizing: "border-box",
              position: "fixed",
              bottom: 14,
              left: isMobile ? 16 : 20,
              width: isMobile ? "calc(100% - 32px)" : "auto",
              maxWidth: isMobile ? "calc(100% - 32px)" : "calc(100% - 40px)",
              display: "flex",
              zIndex: 9999,
              pointerEvents: "none",
            }}
          >
            <div
              className={`r2-toast-content r2-toast-${toastPayload.kind} pointer-events-auto ${toastLeaving ? "r2-snackbar-exit" : "r2-snackbar-enter"}`}
              role={toastPayload.kind === "error" || toastPayload.kind === "warning" ? "alert" : "status"}
              aria-live={toastPayload.kind === "error" || toastPayload.kind === "warning" ? "assertive" : "polite"}
              style={{
                display: "flex",
                flexGrow: 1,
                flexWrap: "nowrap",
                alignItems: "center",
                minWidth: isMobile ? 0 : 288,
                maxWidth: "100%",
                padding: "6px 16px",
                borderRadius: 12,
                color: "#fff",
                backgroundColor,
                fontSize: 14,
                fontWeight: 400,
                lineHeight: 1.43,
                letterSpacing: "0.01071em",
                boxShadow:
                  "0 3px 5px -1px rgb(0 0 0 / 20%), 0 6px 10px 0 rgb(0 0 0 / 14%), 0 1px 18px 0 rgb(0 0 0 / 12%)",
                pointerEvents: "auto",
              }}
            >
              <div
                className="r2-toast-message"
                style={{ display: "flex", flex: "1 1 auto", alignItems: "center", minWidth: 0, padding: "8px 0" }}
              >
                <ToastVariantIcon kind={toastPayload.kind} />
                <span className="min-w-0 break-words" style={{ minWidth: 0, color: "inherit" }}>
                  {toastPayload.message}
                </span>
              </div>
              <button
                type="button"
                onClick={dismissToast}
                className="ml-3 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                aria-label="关闭提示"
                title="关闭"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
        if (typeof document === "undefined") return node;
        return createPortal(node, document.body);
      })()
    : null;

  useEffect(() => {
    if (!authRequired) return;
    setLoginAnnouncementOpen(!isMobile);
  }, [authRequired, isMobile]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (accountMenuRef.current?.contains(target)) return;
      setAccountMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!storageProviderMenuOpen) return;
    const onDown = (event: Event) => {
      const target = event.target as Node | null;
      if (target && (storageProviderMenuRef.current?.contains(target) || storageProviderPopupRef.current?.contains(target))) return;
      setStorageProviderMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStorageProviderMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [storageProviderMenuOpen]);

  useLayoutEffect(() => {
    if (!storageProviderMenuOpen) {
      setStorageProviderMenuPosition(null);
      return;
    }
    const updatePosition = () => {
      const trigger = storageProviderMenuButtonRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const menuWidth = 224;
      const menuHeight = 324;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const left = Math.min(Math.max(12, rect.right - menuWidth), viewportWidth - menuWidth - 12);
      const top = rect.bottom + 8 + menuHeight <= viewportHeight - 12
        ? rect.bottom + 8
        : Math.max(12, rect.top - menuHeight - 8);
      setStorageProviderMenuPosition({ left, top });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [storageProviderMenuOpen]);

  useEffect(() => {
    if (!auditLogDateRangeOpen) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (auditLogDateRangeRef.current?.contains(target)) return;
      setAuditLogDateRangeOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAuditLogDateRangeOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [auditLogDateRangeOpen]);

  useEffect(() => {
    if (!messageDateRangeOpen) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (messageDateRangeRef.current?.contains(target)) return;
      setMessageDateRangeOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMessageDateRangeOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [messageDateRangeOpen]);

  useEffect(() => {
    if (!recycleDateRangeOpen) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (recycleDateRangeRef.current?.contains(target)) return;
      setRecycleDateRangeOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRecycleDateRangeOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [recycleDateRangeOpen]);

  useEffect(() => {
    if (!fileContextMenu) return;
    const frame = window.requestAnimationFrame(() => {
      const menu = fileContextMenuRef.current;
      if (!menu) return;
      const rect = menu.getBoundingClientRect();
      const nextX = Math.max(8, Math.min(fileContextMenu.x, window.innerWidth - rect.width - 8));
      const nextY = Math.max(8, Math.min(fileContextMenu.y, window.innerHeight - rect.height - 8));
      if (Math.abs(nextX - fileContextMenu.x) > 1 || Math.abs(nextY - fileContextMenu.y) > 1) {
        setFileContextMenu((prev) => (prev ? { ...prev, x: nextX, y: nextY } : prev));
      }
    });
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (target && fileContextMenuRef.current?.contains(target)) return;
      setFileContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFileContextMenu(null);
    };
    const onClose = () => setFileContextMenu(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [fileContextMenu]);

  useEffect(() => {
    if (!messageContextMenu) return;
    const frame = window.requestAnimationFrame(() => {
      const menu = messageContextMenuRef.current;
      if (!menu) return;
      const rect = menu.getBoundingClientRect();
      const nextX = Math.max(8, Math.min(messageContextMenu.x, window.innerWidth - rect.width - 8));
      const nextY = Math.max(8, Math.min(messageContextMenu.y, window.innerHeight - rect.height - 8));
      if (Math.abs(nextX - messageContextMenu.x) > 1 || Math.abs(nextY - messageContextMenu.y) > 1) {
        setMessageContextMenu((prev) => (prev ? { ...prev, x: nextX, y: nextY } : prev));
      }
    });
    const onDown = (event: Event) => {
      const target = event.target as Node | null;
      if (target && messageContextMenuRef.current?.contains(target)) return;
      setMessageContextMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMessageContextMenu(null);
    };
    const onClose = () => setMessageContextMenu(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onClose);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onClose);
    };
  }, [messageContextMenu]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(MESSAGE_CHANNEL_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { pinned?: string[]; reminders?: string[] };
        setMessagePinnedPeers(new Set(Array.isArray(parsed.pinned) ? parsed.pinned : ["group"]));
        setMessageReminderPeers(new Set(Array.isArray(parsed.reminders) ? parsed.reminders : []));
      }
    } catch {
      // Ignore malformed local preferences and keep the safe defaults.
    } finally {
      setMessageChannelPrefsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!messageChannelPrefsHydrated) return;
    localStorage.setItem(MESSAGE_CHANNEL_PREFS_KEY, JSON.stringify({
      pinned: Array.from(messagePinnedPeers),
      reminders: Array.from(messageReminderPeers),
    }));
  }, [messageChannelPrefsHydrated, messagePinnedPeers, messageReminderPeers]);

  useEffect(() => {
    if (!messageChannelContextMenu) return;
    const frame = window.requestAnimationFrame(() => {
      const menu = messageChannelContextMenuRef.current;
      if (!menu) return;
      const rect = menu.getBoundingClientRect();
      const nextX = Math.max(8, Math.min(messageChannelContextMenu.x, window.innerWidth - rect.width - 8));
      const nextY = Math.max(8, Math.min(messageChannelContextMenu.y, window.innerHeight - rect.height - 8));
      if (Math.abs(nextX - messageChannelContextMenu.x) > 1 || Math.abs(nextY - messageChannelContextMenu.y) > 1) {
        setMessageChannelContextMenu((current) => current ? { ...current, x: nextX, y: nextY } : current);
      }
    });
    const close = (event?: Event) => {
      const target = event?.target as Node | null;
      if (target && messageChannelContextMenuRef.current?.contains(target)) return;
      setMessageChannelContextMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [messageChannelContextMenu]);

  useEffect(() => {
    setFileContextMenu(null);
  }, [selectedBucket]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORE_KEY);
      if (stored === "light" || stored === "dark" || stored === "system") setThemeMode(stored);
      const savedView = localStorage.getItem(FILE_VIEW_STORE_KEY);
      if (savedView === "list" || savedView === "grid") setFileViewMode(savedView);
      if (localStorage.getItem(STARTUP_LOCATION_STORE_KEY) === "last") setStartupLocation("last");
      if (localStorage.getItem(FILE_OPEN_MODE_STORE_KEY) === "single") setFileOpenMode("single");
      if (localStorage.getItem(INTERFACE_LANGUAGE_STORE_KEY) === "zh-CN") setInterfaceLanguage("zh-CN");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const isDark = themeMode === "dark" || (themeMode === "system" && prefersDark);
    setResolvedDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
    try {
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) themeMeta.setAttribute("content", isDark ? "#111827" : "#f9fafb");
    } catch {
      // ignore
    }
    try {
      localStorage.setItem(THEME_STORE_KEY, themeMode);
    } catch {
      // ignore
    }
  }, [prefersDark, themeMode]);

  const changeFileViewMode = (next: FileViewMode) => {
    setFileViewMode(next);
    try {
      localStorage.setItem(FILE_VIEW_STORE_KEY, next);
    } catch {
      // Keep the setting for this session if storage is unavailable.
    }
  };

  const changeStartupLocation = (next: StartupLocation) => {
    setStartupLocation(next);
    try {
      localStorage.setItem(STARTUP_LOCATION_STORE_KEY, next);
      if (next === "root" && auth?.userId) localStorage.removeItem(lastFileLocationKey(auth.userId));
    } catch {
      // Keep the setting for this session if storage is unavailable.
    }
  };

  const changeFileOpenMode = (next: FileOpenMode) => {
    setFileOpenMode(next);
    try {
      localStorage.setItem(FILE_OPEN_MODE_STORE_KEY, next);
    } catch {
      // Keep the setting for this session if storage is unavailable.
    }
  };

  const changeInterfaceLanguage = (next: InterfaceLanguage) => {
    setInterfaceLanguage(next);
    try {
      localStorage.setItem(INTERFACE_LANGUAGE_STORE_KEY, next);
    } catch {
      // Keep the setting for this session if storage is unavailable.
    }
  };

  useEffect(() => {
    if (!auth?.userId || !selectedBucket || fileSpace !== "files" || startupLocation !== "last") return;
    try {
      localStorage.setItem(lastFileLocationKey(auth.userId), JSON.stringify({ bucketId: selectedBucket, path }));
    } catch {
      // Browsing still works if storage is unavailable.
    }
  }, [auth?.userId, selectedBucket, path, fileSpace, startupLocation]);

  useEffect(() => {
    if (!isMobile) {
      setMobileNavOpen(false);
      setMobileDetailOpen(false);
    }
  }, [isMobile]);

  // 移动端详情弹窗只由“操作”按钮触发，不跟随选中项自动弹出。

  useEffect(() => {
    if (!auth) {
      setSystemSettingsTab(null);
      checkedStartupLocationRef.current = null;
      pendingStartupLocationRef.current = null;
      if (restoringSessionRef.current) {
        restoringSessionRef.current = false;
        setRestoringSession(false);
      }
      setAuthRequired(true);
      setBuckets([]);
      setSelectedBucket(null);
      setFiles([]);
      fileListCacheRef.current.invalidate();
      setFileListError(null);
      setPath([]);
      setAccountCenterOpen(false);
      setProfileEditOpen(false);
      setPermissionRequestOpen(false);
      setChangePasswordOpen(false);
      setDeleteAccountOpen(false);
      setForgotOpen(false);
      setForgotNotice("");
      setRegisterNotice("");
      setFormPassword("");
      setRegisterPassword("");
      setRegisterCode("");
      setShareCreateOpen(false);
      setShareManageOpen(false);
      setShareTarget(null);
      setShareResult(null);
      setShareTargets([]);
      setShareResults([]);
      setShareRecords([]);
      setMeInfo(null);
      setProfileNameDraft("");
      setTeamMembers([]);
      setMemberImportMode("single");
      setMemberBatchFileName("");
      setMemberBatchDrafts([]);
      setMemberBatchParsing(false);
      setMemberBatchImporting(false);
      setMemberTemplateDownloading(false);
      setMemberBatchOutcomes([]);
      setMemberBatchCompleted(false);
      setMemberBatchPasswordsVisible(false);
      setMemberActionLoadingId(null);
      setResetPasswordResultOpen(false);
      setResetPasswordResult(null);
      setRequestRecords([]);
      setPlatformSummary(null);
      setTeamConsoleOpen(false);
      setPlatformConsoleOpen(false);
      setShareQrOpen(false);
      setShareQrPreviewUrl("");
      setConnectionStatus("error");
      setConnectionDetail("请登录后继续使用");
      return;
    }
    let cancelled = false;
    let meTimer: number | null = null;

    (async () => {
      await fetchBuckets();
      if (cancelled) return;
      // Let bucket selection commit first so file list fetching can start ASAP.
      meTimer = window.setTimeout(() => {
        if (cancelled) return;
        void fetchMeInfo();
      }, 0);
    })();

    return () => {
      cancelled = true;
      if (meTimer !== null) window.clearTimeout(meTimer);
    };
  }, [auth]);

  const readJsonSafe = async (res: Response) => {
    try {
      return await res.clone().json();
    } catch {
      const text = await res
        .clone()
        .text()
        .catch(() => "");
      return text ? { error: text } : {};
    }
  };

  const openLegalModal = (tab: LegalTabKey) => {
    setLegalActiveTab(tab);
    setLegalModalOpen(true);
    setRegisterNotice("");
  };

  // --- 核心：带鉴权的 Fetch ---
  const fetchWithAuth = async (url: string, options: RequestInit = {}, tryRefresh = true): Promise<Response> => {
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> | undefined),
    };
    if (!headers["content-type"] && typeof options.body === "string") headers["content-type"] = "application/json";
    const current = authRef.current;
    if (current?.accessToken) headers.Authorization = `Bearer ${current.accessToken}`;

    const res = await fetch(url, { ...options, headers, credentials: options.credentials ?? "same-origin" });
    if (res.status === 423) {
      const data = await res.clone().json().catch(() => null);
      if (data?.lock?.bucketId && data?.lock?.prefix) {
        setFolderUnlockTarget({ bucketId: data.lock.bucketId, prefix: data.lock.prefix, hint: data.lock.hint, protectionMode: data.lock.protectionMode, nextAction: "refresh" });
        setFolderUnlockPasscode("");
        setShowFolderUnlockPasscode(false);
        setFolderUnlockOpen(true);
      }
    }
    if (res.status !== 401 || !tryRefresh || !current?.refreshToken) return res;

    const next = await refreshAccessToken(current);
    if (!next?.accessToken) return res;
    return await fetchWithAuth(url, options, false);
  };

  useEffect(() => {
    const onStorageOAuthResult = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: unknown;
        ok?: unknown;
        provider?: unknown;
        grantToken?: unknown;
        error?: unknown;
      } | null;
      if (!data || data.type !== "storage-oauth-result") return;
      if (!isOAuthStorageProvider(data.provider as StorageProvider)) return;
      bucketOAuthPopupRef.current = null;
      setBucketOAuthLoading(false);
      if (!data.ok || !String(data.grantToken ?? "").trim()) {
        setToast(String(data.error ?? "账号授权失败，请重试"));
        return;
      }
      const provider = data.provider as OAuthStorageProvider;
      setBucketOAuthGrantToken(String(data.grantToken));
      setBucketOAuthProvider(provider);
      setBucketForm((prev) => ({
        ...prev,
        bucketLabel: prev.bucketLabel.trim() ? prev.bucketLabel : getStorageProviderLabel(provider),
      }));
      setBucketFormErrors((prev) => ({ ...prev, accessToken: undefined }));
      setToast(`${getStorageProviderLabel(provider)} 授权成功，请点击保存`);
    };
    window.addEventListener("message", onStorageOAuthResult);
    return () => window.removeEventListener("message", onStorageOAuthResult);
  }, []);

  const permissionSet = useMemo(() => new Set<PermissionKey>(meInfo?.permissions ?? []), [meInfo?.permissions]);
  const hasPermission = (key: PermissionKey) => permissionSet.has(key);
  const canManageFolderLocks = meInfo?.profile.role === "admin" || meInfo?.profile.role === "super_admin";
  const roleLabel = meInfo?.profile.roleLabel ?? "身份加载中";
  const displayName = meInfo?.profile.displayName || auth?.email?.split("@")[0] || "未命名成员";
  const canAddBucket = hasPermission("bucket.add");
  const canEditBucket = hasPermission("bucket.edit");
  const canUploadObject = hasPermission("object.upload");
  const canOnlinePreview = hasPermission("preview.online");
  const canOnlineEditSave = hasPermission("editor.online.save");
  const canEditPreviewOnline = canOnlineEditSave && fileSpace !== "trash";
  const notifyOnlineEditDenied = () => {
    if (fileSpace === "trash") {
      setToast({ kind: "warning", message: "回收站中的文件不能在线编辑" });
    } else if (!canOnlineEditSave) {
      setToast({ kind: "warning", message: "当前身份没有在线编辑保存权限" });
    } else {
      setToast({ kind: "warning", message: "当前文件暂时无法在线编辑" });
    }
  };
  const canRenameObject = hasPermission("object.rename");
  const canMoveCopyObject = hasPermission("object.move_copy");
  const canMkdirObject = hasPermission("object.mkdir");
  const canDeleteObject = hasPermission("object.delete");
  const canManageShare = hasPermission("share.manage");
  const canConfigurePreviewSource = hasPermission("team.member.manage");
  const activeSettingsTab = systemSettingsTab === "preview" && !canConfigurePreviewSource ? "general" : systemSettingsTab;
  const teamPreviewMode: TeamPreviewMode = meInfo?.team.previewMode ?? "local";
  const teamPreviewSettings = useMemo(
    () => normalizeTeamPreviewSettings(meInfo?.team.previewSettings, teamPreviewMode),
    [meInfo?.team.previewSettings, teamPreviewMode],
  );
  const isZiziyiOfficeProvider = teamPreviewSettings.office === "ziziyi";
  const editorPresenceAvailable = Boolean(
    preview
    && (preview.kind === "office" || preview.kind === "pdf" || preview.kind === "text"),
  );
  const editorPresenceEditing = Boolean(officeEditorMode || previewEditorActive);
  const { editors: filePresenceEditors, status: filePresenceStatus } = useFileEditorPresence({
    enabled: Boolean(
      editorPresenceAvailable
      && auth?.accessToken,
    ),
    editing: editorPresenceEditing,
    supabaseUrl: supabaseRealtimeUrl,
    supabaseKey: supabaseAnonKey,
    teamId: meInfo?.team.id || "",
    bucketId: preview && editorPresenceAvailable ? preview.bucket : "",
    objectKey: preview && editorPresenceAvailable ? preview.key : "",
    userId: meInfo?.profile.userId || auth?.userId || "",
    userName: displayName,
    getAccessToken: async () => {
      const current = authRef.current;
      if (!current?.accessToken) return null;
      const expiresAt = getJwtExpirationMs(current.accessToken);
      if (!expiresAt || expiresAt - Date.now() > 60_000) return current.accessToken;
      const refreshed = await refreshAccessToken(current);
      return refreshed?.accessToken ?? null;
    },
  });
  const presenceCurrentUserId = meInfo?.profile.userId || auth?.userId || "interface-test-current-user";
  const simulatedPresenceEditors = useMemo<FileEditorParticipant[]>(() => {
    const now = Date.now();
    const names = [displayName, "李敏", "张磊", "陈晨", "赵宁", "周妍"];
    return names.map((name, index) => ({
      id: index === 0 ? presenceCurrentUserId : `interface-test-collaborator-${index}`,
      name,
      onlineAt: new Date(now - index * 3 * 60_000).toISOString(),
    }));
  }, [displayName, presenceCurrentUserId]);
  const presencePreviewActive = process.env.NODE_ENV === "development" && presencePreviewMode !== "off";
  const visiblePresenceEditors = presencePreviewMode === "collaborators" && presencePreviewActive
    ? simulatedPresenceEditors
    : (presencePreviewMode === "loading" || presencePreviewMode === "error") && presencePreviewActive
      ? []
      : filePresenceEditors;
  const visiblePresenceStatus = presencePreviewMode === "loading" && presencePreviewActive
    ? "connecting" as const
    : presencePreviewMode === "error" && presencePreviewActive
      ? "error" as const
    : presencePreviewMode === "collaborators" && presencePreviewActive
      ? "connected" as const
      : filePresenceStatus;
  const visiblePresenceCurrentUserId = presencePreviewActive
    ? presenceCurrentUserId
    : meInfo?.profile.userId || auth?.userId;
  const teamPreviewPreset = getTeamPreviewPreset(teamPreviewSettings);
  const externalPreviewSourceCount = [
    teamPreviewSettings.office !== "local",
    teamPreviewSettings.design !== "local",
    teamPreviewSettings.xmind !== "local",
  ].filter(Boolean).length;
  const canReadTeamMembers = hasPermission("team.member.read");
  const canViewTeamConsole = Boolean(meInfo?.features.canOpenTeamConsole);
  const canViewPlatformConsole = Boolean(meInfo?.features.canOpenPlatformConsole);
  const canCreatePermissionRequest = hasPermission("team.permission.request.create");
  const canReviewPermissionRequest = hasPermission("team.permission.request.review");
  const canOpenPermissionOverview = meInfo?.profile.role === "member";
  const canViewAuditLog = meInfo?.profile.role === "admin" || meInfo?.profile.role === "super_admin";
  const pendingReviewRequestCount = canReviewPermissionRequest
    ? Math.max(
        meInfo?.stats.pendingRequestCount ?? 0,
        requestRecords.reduce((total, record) => total + (record.status === "pending" ? 1 : 0), 0),
      )
    : 0;
  const pendingReviewRequestLabel = pendingReviewRequestCount > 99 ? "99+" : String(pendingReviewRequestCount);
  const unreadMessageCount = messages.reduce(
    (total, message) => total + (!message.readAt && message.recipientUserId === meInfo?.profile.userId ? 1 : 0),
    0,
  );
  const unreadMessageLabel = unreadMessageCount > 99 ? "99+" : String(unreadMessageCount);
  const teamMemberSearchTerm = teamMemberSearch.trim().toLowerCase();
  const filteredTeamMembers = useMemo(() => {
    return teamMembers.filter((member) => {
      const haystack = `${member.displayName} ${member.email} ${member.userId}`.toLowerCase();
      return haystack.includes(teamMemberSearchTerm);
    });
  }, [teamMembers, teamMemberSearchTerm]);
  const selectedTeamMember = filteredTeamMembers.find((member) => member.id === selectedTeamMemberId)
    ?? filteredTeamMembers[0]
    ?? null;
  const formatUploadTaskDestinationLabel = (_bucket: string, key: string) => {
    const normalizedKey = String(key ?? "").replace(/^\/+/, "");
    const segments = normalizedKey.split("/").filter(Boolean);
    const first = segments[0] ?? "";
    // Hide system-style userId prefix (UUID) in upload list display.
    const visibleSegments =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(first)
        ? segments.slice(1)
        : segments;
    const dirSegments = visibleSegments.length > 1 ? visibleSegments.slice(0, -1) : [];
    return dirSegments.length ? `上传路径：根目录 / ${dirSegments.join(" / ")}` : "上传路径：根目录";
  };
  const permissionOverview = useMemo(() => {
    const enabled: Array<{ key: PermissionKey; label: string }> = [];
    const disabled: Array<{ key: PermissionKey; label: string }> = [];
    for (const item of PERMISSION_OVERVIEW_OPTIONS) {
      if (permissionSet.has(item.key)) {
        enabled.push(item);
      } else {
        disabled.push(item);
      }
    }
    return { enabled, disabled };
  }, [permissionSet]);
  const approvedRequestCount = useMemo(
    () => requestRecords.reduce((total, item) => total + (item.status === "approved" ? 1 : 0), 0),
    [requestRecords],
  );
  const pickSupabaseAuthError = (raw: unknown, fallback: string) => {
    const obj = raw as { msg?: unknown; error_description?: unknown; error?: unknown };
    const message = String(obj?.msg ?? obj?.error_description ?? obj?.error ?? fallback);
    return toChineseErrorMessage(message, fallback);
  };

  const readAppSessionFromAuthData = (raw: unknown, fallbackEmail?: string): AppSession | null => {
    const data = raw as {
      access_token?: unknown;
      refresh_token?: unknown;
      user?: { id?: unknown; email?: unknown };
    };
    const accessToken = String(data?.access_token ?? "").trim();
    const refreshToken = String(data?.refresh_token ?? "").trim();
    if (!accessToken || !refreshToken) return null;
    const email = String(data?.user?.email ?? fallbackEmail ?? "").trim();
    return {
      accessToken,
      refreshToken,
      userId: String(data?.user?.id ?? ""),
      email: email || undefined,
    };
  };

  const readRecoverySessionFromAuthData = (raw: unknown): RecoverySession | null => {
    const data = raw as { access_token?: unknown; refresh_token?: unknown };
    const accessToken = String(data?.access_token ?? "").trim();
    const refreshToken = String(data?.refresh_token ?? "").trim();
    if (!accessToken) return null;
    return { accessToken, refreshToken };
  };

  const sendRegisterOtpWithServer = async (email: string, password: string) => {
    const res = await fetch("/api/auth/register-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await readJsonSafe(res);
    if (!res.ok) {
      throw new Error(String((data as { error?: unknown }).error ?? "发送注册验证码失败，请重试。"));
    }
  };

  const verifyEmailOtpWithSupabase = async (email: string, token: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase 前端环境变量未配置");
    const res = await fetch(`${supabaseUrl}/auth/v1/verify`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "signup",
        email,
        token,
      }),
    });
    const data = await readJsonSafe(res);
    const session = readAppSessionFromAuthData(data, email);
    if (!res.ok || !session) {
      throw new Error(pickSupabaseAuthError(data, "验证码无效或已过期，请重试。"));
    }
    return session;
  };

  const sendRecoveryOtpWithSupabase = async (email: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase 前端环境变量未配置");
    const res = await fetch(`${supabaseUrl}/auth/v1/recover`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    });
    const data = await readJsonSafe(res);
    if (!res.ok) {
      throw new Error(pickSupabaseAuthError(data, "发送重置验证码失败，请重试。"));
    }
  };

  const verifyRecoveryCodeWithSupabase = async (email: string, token: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase 前端环境变量未配置");
    const res = await fetch(`${supabaseUrl}/auth/v1/verify`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "recovery",
        email,
        token,
      }),
    });
    const data = await readJsonSafe(res);
    const session = readRecoverySessionFromAuthData(data);
    if (!res.ok || !session) {
      throw new Error(pickSupabaseAuthError(data, "验证码无效或已过期，请重试。"));
    }
    return session;
  };

  const signInWithSupabase = async (email: string, password: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase 前端环境变量未配置");
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await readJsonSafe(res);
    const session = readAppSessionFromAuthData(data, email);
    if (!res.ok || !session) {
      throw new Error(pickSupabaseAuthError(data, "登录失败，请重试。"));
    }
    return session;
  };

  const validateLoginSession = async (session: AppSession) => {
    const res = await fetch("/api/me", {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
      },
    });
    const data = (await readJsonSafe(res)) as Partial<MePayload> & { error?: unknown };
    if (!res.ok) {
      throw new Error(String(data.error ?? "登录失败，请重试。"));
    }
    return data as MePayload;
  };

  const resetPasswordWithRecoveryToken = async (accessToken: string, password: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase 前端环境变量未配置");
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "PUT",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password }),
    });
    const data = await readJsonSafe(res);
    if (!res.ok) {
      throw new Error(
        toChineseErrorMessage(
          String(
          (data as { msg?: unknown; error_description?: unknown; error?: unknown }).msg ??
            (data as { error_description?: unknown }).error_description ??
            (data as { error?: unknown }).error ??
            "重置密码失败",
          ),
          "重置密码失败，请重试。",
        ),
      );
    }
  };

  // --- 登录逻辑 ---
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginNotice("");
    const email = formEmail.trim();
    const password = formPassword.trim();
    if (!email || !password) {
      setLoginNotice("请输入邮箱和密码");
      return;
    }

    try {
      setLoading(true);
      const session = await signInWithSupabase(email, password);
      const profile = await validateLoginSession(session);
      setMeInfo(profile);
      setProfileNameDraft(profile.profile.displayName || "");
      setAuth(session);
      persistSession(session, rememberMe);
      setAuthRequired(false);
      setConnectionStatus("checking");
      setConnectionDetail(null);
      setLoginNotice("");
      setToast("登录成功");
    } catch (error) {
      const message = toChineseErrorMessage(error, "登录失败，请重试。");
      persistSession(null, false);
      setAuth(null);
      setAuthRequired(true);
      setLoginNotice(message || "登录失败，请重试。");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setRegisterNotice("");
    const email = registerEmail.trim();
    const password = registerPassword.trim();
    const token = registerCode.trim();
    if (!email || !password || !token) {
      setRegisterNotice("请填写邮箱、密码和验证码");
      return;
    }
    if (password.length < 6) {
      setRegisterNotice("设置登录密码至少六个字符");
      return;
    }
    if (!registerAgree) {
      setRegisterNotice("请先阅读并同意本站全部条款");
      return;
    }
    try {
      setLoading(true);
      const session = await verifyEmailOtpWithSupabase(email, token);
      setAuth(session);
      persistSession(session, rememberMe);
      setAuthRequired(false);
      setConnectionStatus("checking");
      setConnectionDetail(null);
      setFormEmail(email);
      setFormPassword("");
      setRegisterPassword("");
      setRegisterCode("");
      setRegisterNotice("");
      setToast("注册并登录成功");
    } catch (error) {
      const message = toChineseErrorMessage(error, "注册失败，请重试。");
      setRegisterNotice(message || "注册失败，请重试。");
    } finally {
      setLoading(false);
    }
  };

  const handleSendRegisterCode = async () => {
    const email = registerEmail.trim();
    const password = registerPassword.trim();
    if (!email) {
      setRegisterNotice("请输入注册邮箱");
      return;
    }
    if (!password) {
      setRegisterNotice("请先输入注册密码");
      return;
    }
    if (password.length < 6) {
      setRegisterNotice("设置登录密码至少六个字符");
      return;
    }
    if (!registerAgree) {
      setRegisterNotice("请先阅读并同意本站全部条款");
      return;
    }
    if (registerCodeCooldown > 0) {
      setRegisterNotice(`请 ${registerCodeCooldown} 秒后再发送`);
      return;
    }
    try {
      setLoading(true);
      await sendRegisterOtpWithServer(email, password);
      setRegisterCodeCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_MS);
      setRegisterNotice("注册验证码已发送，请查收邮箱");
    } catch (error) {
      const message = toChineseErrorMessage(error, "发送注册验证码失败，请重试。");
      setRegisterNotice(message || "发送注册验证码失败，请重试。");
    } finally {
      setLoading(false);
    }
  };

  const handleSendRecoveryCode = async () => {
    setForgotNotice("");
    const email = forgotEmail.trim();
    if (!email) {
      setForgotNotice("请输入注册邮箱");
      return;
    }
    if (forgotCodeCooldown > 0) {
      setForgotNotice(`请 ${forgotCodeCooldown} 秒后再发送`);
      return;
    }
    try {
      setLoading(true);
      await sendRecoveryOtpWithSupabase(email);
      setForgotCodeCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_MS);
      setForgotNotice("重置验证码已发送，请查收邮箱");
    } catch (error) {
      const message = toChineseErrorMessage(error, "发送重置验证码失败，请重试。");
      setForgotNotice(message || "发送重置验证码失败");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRecoveryCode = async () => {
    setForgotNotice("");
    const email = forgotEmail.trim();
    const token = forgotCode.trim();
    if (!email || !token) {
      setForgotNotice("请输入邮箱和验证码");
      return;
    }
    try {
      setLoading(true);
      const session = await verifyRecoveryCodeWithSupabase(email, token);
      setRecoverySession(session);
      setForgotOpen(false);
      setFormEmail(email);
      setForgotCode("");
      setForgotNotice("");
      setResetPasswordValue("");
      setResetPasswordConfirmValue("");
      setResetPasswordOpen(true);
      setToast("验证码校验成功，请设置新密码");
    } catch (error) {
      const message = toChineseErrorMessage(error, "验证码无效或已过期，请重试。");
      setForgotNotice(message || "验证码无效或已过期，请重试。");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordFromRecovery = async () => {
    const password = resetPasswordValue.trim();
    const confirm = resetPasswordConfirmValue.trim();
    if (!recoverySession?.accessToken) {
      setToast("重置会话已失效，请重新发起忘记密码");
      return;
    }
    if (!password || !confirm) {
      setToast("请填写完整的新密码");
      return;
    }
    if (password.length < 6) {
      setToast("新密码至少 6 位");
      return;
    }
    if (password !== confirm) {
      setToast("两次输入的新密码不一致");
      return;
    }
    try {
      setLoading(true);
      await resetPasswordWithRecoveryToken(recoverySession.accessToken, password);
      setResetPasswordOpen(false);
      setResetPasswordValue("");
      setResetPasswordConfirmValue("");
      setRecoverySession(null);
      setForgotCode("");
      setForgotEmail("");
      setToast("密码重置成功，请使用新密码登录");
    } catch (error) {
      const message = toChineseErrorMessage(error, "重置密码失败，请重试。");
      setToast(message || "重置密码失败");
    } finally {
      setLoading(false);
    }
  };

  const submitLogin = async (payload: { email: string; password: string; rememberMe: boolean }) => {
    const email = payload.email.trim();
    const password = payload.password.trim();
    if (!email || !password) {
      const message = "请输入邮箱和密码";
      setLoginNotice(message);
      return { ok: false, message };
    }

    try {
      setLoading(true);
      const session = await signInWithSupabase(email, password);
      const profile = await validateLoginSession(session);
      setMeInfo(profile);
      setProfileNameDraft(profile.profile.displayName || "");
      setAuth(session);
      persistSession(session, payload.rememberMe);
      setAuthRequired(false);
      setConnectionStatus("checking");
      setConnectionDetail(null);
      setLoginNotice("");
      setToast("登录成功");
      return { ok: true };
    } catch (error) {
      const message = toChineseErrorMessage(error, "登录失败，请重试。");
      persistSession(null, false);
      setAuth(null);
      setAuthRequired(true);
      setLoginNotice(message || "登录失败，请重试。");
      return { ok: false, message: message || "登录失败，请重试。" };
    } finally {
      setLoading(false);
    }
  };

  const submitRegister = async (payload: { email: string; password: string; code: string; agree: boolean }) => {
    const email = payload.email.trim();
    const password = payload.password.trim();
    const token = payload.code.trim();
    if (!email || !password || !token) {
      const message = "请填写邮箱、密码和验证码";
      setRegisterNotice(message);
      return { ok: false, message };
    }
    if (password.length < 6) {
      const message = "设置登录密码至少六个字符";
      setRegisterNotice(message);
      return { ok: false, message };
    }
    if (!payload.agree) {
      const message = "请先阅读并同意本站全部条款";
      setRegisterNotice(message);
      return { ok: false, message };
    }

    try {
      setLoading(true);
      const session = await verifyEmailOtpWithSupabase(email, token);
      setAuth(session);
      persistSession(session, rememberMe);
      setAuthRequired(false);
      setConnectionStatus("checking");
      setConnectionDetail(null);
      setFormEmail(email);
      setFormPassword("");
      setRegisterPassword("");
      setRegisterCode("");
      setRegisterNotice("");
      setToast("注册并登录成功");
      return { ok: true };
    } catch (error) {
      const message = toChineseErrorMessage(error, "注册失败，请重试。");
      setRegisterNotice(message || "注册失败，请重试。");
      return { ok: false, message: message || "注册失败，请重试。" };
    } finally {
      setLoading(false);
    }
  };

  const submitSendRegisterCode = async (payload: { email: string; password: string; agree: boolean }) => {
    const email = payload.email.trim();
    const password = payload.password.trim();
    if (!email) {
      const message = "请输入注册邮箱";
      setRegisterNotice(message);
      return { ok: false, message };
    }
    if (!password) {
      const message = "请先输入注册密码";
      setRegisterNotice(message);
      return { ok: false, message };
    }
    if (password.length < 6) {
      const message = "设置登录密码至少六个字符";
      setRegisterNotice(message);
      return { ok: false, message };
    }
    if (!payload.agree) {
      const message = "请先阅读并同意本站全部条款";
      setRegisterNotice(message);
      return { ok: false, message };
    }
    if (registerCodeCooldown > 0) {
      const message = `请 ${registerCodeCooldown} 秒后再发送`;
      setRegisterNotice(message);
      return { ok: false, message };
    }

    try {
      setLoading(true);
      await sendRegisterOtpWithServer(email, password);
      setRegisterCodeCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_MS);
      setRegisterNotice("注册验证码已发送，请查收邮箱");
      return { ok: true };
    } catch (error) {
      const message = toChineseErrorMessage(error, "发送注册验证码失败，请重试。");
      setRegisterNotice(message || "发送注册验证码失败，请重试。");
      return { ok: false, message: message || "发送注册验证码失败，请重试。" };
    } finally {
      setLoading(false);
    }
  };

  const submitSendRecoveryCode = async (payload: { email: string }) => {
    const email = payload.email.trim();
    if (!email) {
      const message = "请输入注册邮箱";
      setForgotNotice(message);
      return { ok: false, message };
    }
    if (forgotCodeCooldown > 0) {
      const message = `请 ${forgotCodeCooldown} 秒后再发送`;
      setForgotNotice(message);
      return { ok: false, message };
    }

    try {
      setLoading(true);
      await sendRecoveryOtpWithSupabase(email);
      setForgotCodeCooldownUntil(Date.now() + OTP_RESEND_COOLDOWN_MS);
      setForgotNotice("重置验证码已发送，请查收邮箱");
      return { ok: true };
    } catch (error) {
      const message = toChineseErrorMessage(error, "发送重置验证码失败，请重试。");
      setForgotNotice(message || "发送重置验证码失败");
      return { ok: false, message: message || "发送重置验证码失败" };
    } finally {
      setLoading(false);
    }
  };

  const submitVerifyRecoveryCode = async (payload: { email: string; code: string }) => {
    const email = payload.email.trim();
    const token = payload.code.trim();
    if (!email || !token) {
      const message = "请输入邮箱和验证码";
      setForgotNotice(message);
      return { ok: false, message };
    }

    try {
      setLoading(true);
      const session = await verifyRecoveryCodeWithSupabase(email, token);
      setRecoverySession(session);
      setForgotOpen(false);
      setFormEmail(email);
      setForgotCode("");
      setForgotNotice("");
      setResetPasswordValue("");
      setResetPasswordConfirmValue("");
      setResetPasswordOpen(true);
      setToast("验证码校验成功，请设置新密码");
      return { ok: true };
    } catch (error) {
      const message = toChineseErrorMessage(error, "验证码无效或已过期，请重试。");
      setForgotNotice(message || "验证码无效或已过期，请重试。");
      return { ok: false, message: message || "验证码无效或已过期，请重试。" };
    } finally {
      setLoading(false);
    }
  };

  const submitResetPasswordFromRecovery = async (payload: { password: string; confirm: string }) => {
    const password = payload.password.trim();
    const confirm = payload.confirm.trim();
    if (!recoverySession?.accessToken) {
      const message = "重置会话已失效，请重新发起忘记密码";
      setToast(message);
      return { ok: false, message };
    }
    if (!password || !confirm) {
      const message = "请填写完整的新密码";
      setToast(message);
      return { ok: false, message };
    }
    if (password.length < 6) {
      const message = "新密码至少 6 位";
      setToast(message);
      return { ok: false, message };
    }
    if (password !== confirm) {
      const message = "两次输入的新密码不一致";
      setToast(message);
      return { ok: false, message };
    }

    try {
      setLoading(true);
      await resetPasswordWithRecoveryToken(recoverySession.accessToken, password);
      setResetPasswordOpen(false);
      setResetPasswordValue("");
      setResetPasswordConfirmValue("");
      setRecoverySession(null);
      setForgotCode("");
      setForgotEmail("");
      setToast("密码重置成功，请使用新密码登录");
      return { ok: true };
    } catch (error) {
      const message = toChineseErrorMessage(error, "重置密码失败，请重试。");
      setToast(message || "重置密码失败");
      return { ok: false, message: message || "重置密码失败" };
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async () => {
    const password = changePasswordValue.trim();
    const confirm = changePasswordConfirmValue.trim();
    if (!password || !confirm) {
      setToast("请填写完整的新密码信息");
      return;
    }
    if (password.length < 6) {
      setToast("新密码至少 6 位");
      return;
    }
    if (password !== confirm) {
      setToast("两次输入的新密码不一致");
      return;
    }
    try {
      setLoading(true);
      const res = await fetchWithAuth("/api/account", {
        method: "PATCH",
        body: JSON.stringify({ password }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(String((data as { error?: unknown }).error ?? "修改密码失败"));
      }
      setChangePasswordOpen(false);
      setChangePasswordValue("");
      setChangePasswordConfirmValue("");
      setShowChangePassword(false);
      setShowChangePasswordConfirm(false);
      handleLogout();
      setToast("密码修改成功，已退出登录，请使用新密码重新登录");
    } catch (error) {
      const message = toChineseErrorMessage(error, "修改密码失败，请重试。");
      setToast(message || "修改密码失败");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteAccountConfirmText.trim() !== "注销") {
      setToast("请输入“注销”确认此操作");
      return;
    }
    try {
      setLoading(true);
      const res = await fetchWithAuth("/api/account", { method: "DELETE" });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(String((data as { error?: unknown }).error ?? "注销账号失败"));
      }
      setDeleteAccountOpen(false);
      setDeleteAccountConfirmText("");
      handleLogout();
      setToast("账号已注销");
    } catch (error) {
      const message = toChineseErrorMessage(error, "注销账号失败，请重试。");
      setToast(message || "注销账号失败");
    } finally {
      setLoading(false);
    }
  };

  const resetBucketForm = () => {
    bucketOAuthPopupRef.current?.close();
    bucketOAuthPopupRef.current = null;
    setBucketOAuthGrantToken("");
    setBucketOAuthProvider(null);
    setBucketOAuthLoading(false);
    setBucketForm({
      provider: "cloudflare_r2",
      bucketLabel: "",
      bucketName: "",
      accountId: "",
      accessKeyId: "",
      secretAccessKey: "",
      endpoint: "",
      region: "us-east-1",
      pathStyle: true,
      rootPath: "",
      username: "",
      password: "",
      accessToken: "",
      refreshToken: "",
      clientId: "",
      clientSecret: "",
      tenantId: "common",
      driveId: "",
      publicBaseUrl: "",
      customBaseUrl: "",
    });
  };

  const handleStorageOAuthLogin = async () => {
    const provider = bucketForm.provider;
    if (!isOAuthStorageProvider(provider)) return;
    bucketOAuthPopupRef.current?.close();
    bucketOAuthPopupRef.current = null;
    const popup = window.open("about:blank", `storage-oauth-${provider}`, "popup=yes,width=560,height=720");
    if (!popup) {
      setToast("浏览器拦截了登录窗口，请允许弹窗后重试");
      return;
    }
    bucketOAuthPopupRef.current = popup;
    popup.document.title = `登录 ${getStorageProviderLabel(provider)}`;
    popup.document.body.innerHTML = "<p style='font:16px system-ui;padding:24px'>正在打开账号登录…</p>";
    try {
      setBucketOAuthLoading(true);
      const res = await fetchWithAuth("/api/storage-oauth", {
        method: "POST",
        body: JSON.stringify({ provider }),
      });
      const data = await readJsonSafe(res) as { authorizationUrl?: unknown; error?: unknown };
      if (!res.ok || !String(data.authorizationUrl ?? "").trim()) {
        throw new Error(String(data.error ?? "无法开始账号授权"));
      }
      popup.location.href = String(data.authorizationUrl);
      popup.focus();
      const watchPopup = window.setInterval(() => {
        if (!popup.closed) return;
        window.clearInterval(watchPopup);
        if (bucketOAuthPopupRef.current === popup) {
          bucketOAuthPopupRef.current = null;
          setBucketOAuthLoading(false);
        }
      }, 500);
    } catch (error) {
      popup.close();
      bucketOAuthPopupRef.current = null;
      setBucketOAuthLoading(false);
      setToast(toChineseErrorMessage(error, "无法开始账号授权，请重试。"));
    }
  };

  const handleSaveBucket = async () => {
    const isEditing = Boolean(editingBucketId);
    const payload = {
      provider: bucketForm.provider,
      bucketLabel: bucketForm.bucketLabel.trim(),
      bucketName: bucketForm.bucketName.trim(),
      accountId: bucketForm.accountId.trim(),
      accessKeyId: bucketForm.accessKeyId.trim(),
      secretAccessKey: bucketForm.secretAccessKey.trim(),
      endpoint: bucketForm.endpoint.trim(),
      region: bucketForm.region.trim(),
      pathStyle: bucketForm.pathStyle,
      rootPath: bucketForm.rootPath.trim(),
      username: bucketForm.username.trim(),
      password: bucketForm.password.trim(),
      accessToken: bucketForm.accessToken.trim(),
      refreshToken: bucketForm.refreshToken.trim(),
      clientId: bucketForm.clientId.trim(),
      clientSecret: bucketForm.clientSecret.trim(),
      tenantId: bucketForm.tenantId.trim(),
      driveId: bucketForm.driveId.trim(),
      publicBaseUrl: bucketForm.publicBaseUrl.trim(),
      customBaseUrl: bucketForm.customBaseUrl.trim(),
      oauthGrantToken: bucketOAuthProvider === bucketForm.provider ? bucketOAuthGrantToken : "",
      isDefault: !isEditing && buckets.length === 0,
    };
    const nextErrors: BucketFormErrors = {};
    if (isS3StorageProvider(payload.provider) && !payload.bucketName) nextErrors.bucketName = "此项必填";
    if (payload.provider === "cloudflare_r2" && !payload.accountId) nextErrors.accountId = "此项必填";
    if (isS3StorageProvider(payload.provider) && !isEditing && !payload.accessKeyId) nextErrors.accessKeyId = "此项必填";
    if (isS3StorageProvider(payload.provider) && !isEditing && !payload.secretAccessKey) nextErrors.secretAccessKey = "此项必填";
    if (payload.provider === "webdav" && !payload.endpoint) nextErrors.endpoint = "此项必填";
    if (payload.provider === "webdav" && !payload.username) nextErrors.username = "此项必填";
    if (payload.provider === "webdav" && !isEditing && !payload.password) nextErrors.password = "此项必填";
    if (isOAuthStorageProvider(payload.provider) && !isEditing && !payload.oauthGrantToken && !payload.accessToken && !(payload.refreshToken && payload.clientId)) {
      nextErrors.accessToken = `请先登录 ${getStorageProviderLabel(payload.provider)}`;
    }
    if (Object.keys(nextErrors).length > 0) {
      setBucketFormErrors(nextErrors);
      return;
    }
    setBucketFormErrors({});
    try {
      setLoading(true);
      const res = isEditing
        ? await fetchWithAuth("/api/buckets", {
            method: "PATCH",
            body: JSON.stringify({
              id: editingBucketId,
              ...payload,
              accessKeyId: payload.accessKeyId || undefined,
              secretAccessKey: payload.secretAccessKey || undefined,
              password: payload.password || undefined,
              accessToken: payload.accessToken || undefined,
              refreshToken: payload.refreshToken || undefined,
              clientId: payload.clientId || undefined,
              clientSecret: payload.clientSecret || undefined,
              oauthGrantToken: payload.oauthGrantToken || undefined,
            }),
          })
        : await fetchWithAuth("/api/buckets", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? (isEditing ? "更新失败" : "创建失败")));
      const created = (data as { bucket?: Bucket }).bucket;
      setAddBucketOpen(false);
      setEditingBucketId(null);
      setBucketFormErrors({});
      setShowBucketAccessKeyId(false);
      setShowBucketSecretAccessKey(false);
      resetBucketForm();
      await fetchBuckets();
      let createToast = isEditing ? "存储连接已更新" : "存储连接已添加";
      if (created?.id || selectedBucket) {
        const bucketIdToUse = created?.id ?? selectedBucket;
        if (!bucketIdToUse) return;
        invalidateFileListCache(bucketIdToUse);
        setPath([]);
        setSearchTerm("");
        setSelectedItem(null);
        setSelectedKeys(new Set());
        setSelectedBucket(bucketIdToUse);

        try {
          const checkRes = await fetchWithAuth(
            `/api/bucket-check?bucketId=${encodeURIComponent(bucketIdToUse)}`,
          );
          const checkData = await readJsonSafe(checkRes);
          const ok = Boolean((checkData as { ok?: unknown }).ok);
          const hint = String((checkData as { hint?: unknown }).hint ?? "").trim();
          upsertS3BucketNameCheck(bucketIdToUse, {
            bucketName: payload.bucketName || payload.rootPath || "root",
            ok,
            hint: hint || undefined,
            checkedAt: Date.now(),
          });
          if (!ok && hint) {
            createToast = `存储连接已保存，但连通性校验失败：${hint}`;
          }
        } catch {
          // ignore check errors; file list loading will show details if it fails.
        }
      }
      setToast(createToast);
    } catch (error) {
      const message = toChineseErrorMessage(error, isEditing ? "更新存储连接失败，请重试。" : "添加存储连接失败，请重试。");
      setToast(message || (isEditing ? "更新存储连接失败" : "添加存储连接失败"));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteBucket = async (bucketId: string) => {
    if (!bucketId) return;
    try {
      setLoading(true);
      const res = await fetchWithAuth(`/api/buckets?id=${encodeURIComponent(bucketId)}`, { method: "DELETE" });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "删除失败"));
      setBucketDeleteOpen(false);
      setBucketDeleteTargetId(null);
      invalidateFileListCache(bucketId);
      await fetchBuckets();
      setToast("存储连接已删除");
    } catch (error) {
      const message = toChineseErrorMessage(error, "删除存储连接失败，请重试。");
      setToast(message || "删除存储连接失败");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    void fetch("/api/folder-locks", { method: "DELETE" });
    persistSession(null, false);
    setAuth(null);
    setBuckets([]);
    setSelectedBucket(null);
    setFileListError(null);
    fileListCacheRef.current.invalidate();
    setCurrentFolderLockContext({ currentPrefixLocked: false });
    setSelectedItem(null);
    setSelectedKeys(new Set());
    setPreview(null);
    setPreviewClosing(false);
    setPreviewEditorDirty(false);
    setPreviewEditorActive(false);
    setOfficeEditorMode(false);
    setPreviewHintOpen(false);
    uploadTasksRef.current = [];
    setUploadTasks([]);
    setUploadPanelOpen(false);
    setUploadQueuePaused(false);
    cancelInlineRename();
    setMoveOpen(false);
    setLinkOpen(false);
    setAccountCenterOpen(false);
    setProfileEditOpen(false);
    setPermissionRequestOpen(false);
    setChangePasswordOpen(false);
    setDeleteAccountOpen(false);
    setDeleteOpen(false);
    setBucketDeleteTargetId(null);
    setBucketDeleteOpen(false);
    setTeamMembers([]);
    setMemberImportMode("single");
    setMemberBatchFileName("");
    setMemberBatchDrafts([]);
    setMemberBatchParsing(false);
    setMemberBatchImporting(false);
    setMemberTemplateDownloading(false);
    setMemberBatchOutcomes([]);
    setMemberBatchCompleted(false);
    setMemberBatchPasswordsVisible(false);
    setMemberActionLoadingId(null);
    setChangePasswordValue("");
    setChangePasswordConfirmValue("");
    setShowChangePassword(false);
    setShowChangePasswordConfirm(false);
    setDeleteAccountConfirmText("");
    setForgotOpen(false);
    setForgotEmail("");
    setForgotCode("");
    setForgotNotice("");
    setForgotCodeCooldownUntil(0);
    setResetPasswordOpen(false);
    setResetPasswordValue("");
    setResetPasswordConfirmValue("");
    setRecoverySession(null);
    setRegisterNotice("");
    setRegisterCode("");
    setRegisterPassword("");
    setRegisterCodeCooldownUntil(0);
    setFolderUnlockOpen(false);
    setFolderUnlockTarget(null);
    setFolderUnlockPasscode("");
    setShowFolderUnlockPasscode(false);
    setFolderLockManageOpen(false);
    setFolderLockManageTarget(null);
    setFormPassword("");
    setAuthRequired(true);
    setConnectionStatus("error");
    setConnectionDetail("已退出登录，请重新登录");
    setFormEmail("");
    setRememberMe(false);
    setLoading(false);
    setToast("退出登录成功");
  };

  const handleReloginRequired = () => {
    persistSession(null, false);
    setAuth(null);
    setAuthRequired(true);
    setFileListError(null);
    setConnectionStatus("error");
    setConnectionDetail("登录已失效，请重新登录");
    setFormPassword("");
    setLoginNotice("");
    setLoginAnnouncementOpen(!isMobile);
  };

  // --- API 调用 ---
  const invalidateFileListCache = (bucketId?: string) => {
    fileListCacheRef.current.invalidate(bucketId);
  };

  const fetchFiles = async (bucketId: string, currentPath: string[], options?: { force?: boolean; silent?: boolean; requestSeq?: number }) => {
    if (!bucketId) return;
    const force = Boolean(options?.force);
    const prefix = toPrefixFromPath(currentPath);
    const userId = authRef.current?.userId;
    const cache = fileListCacheRef.current;
    const isCurrentView = () => authRef.current?.userId === userId
      && selectedBucketRef.current === bucketId
      && toPrefixFromPath(pathRef.current) === prefix
      && fileSpaceRef.current !== "trash"
      && !(fileSpaceRef.current === "favorites" && currentPath.length === 0)
      && (options?.requestSeq == null || fileListRequestSeqRef.current === options.requestSeq);
    if (!isCurrentView()) return;
    const startupTarget = pendingStartupLocationRef.current;
    const restoringStartupLocation = startupTarget?.bucketId === bucketId && toPrefixFromPath(startupTarget.path) === prefix;
    if (!restoringStartupLocation) pendingStartupLocationRef.current = null;
    const request = cache.beginRequest(bucketId, currentPath);
    const isFreshRequest = () => isCurrentView() && cache.isCurrent(request);
    const cached = force ? undefined : cache.read(bucketId, currentPath);
    const silent = Boolean(options?.silent) || Boolean(cached);

    // Even an older snapshot is shown immediately while it revalidates. File
    // operations invalidate synchronously, so their snapshots cannot be reused.
    if (cached) {
      fileListBlockingRequestRef.current = null;
      setLoading(false);
      setFileListLoading(false);
      setFiles(cached.value.items);
      setCurrentFolderLockContext(cached.value.lockContext ?? { currentPrefixLocked: false });
      setFileListError(null);
      setConnectionStatus("connected");
      setConnectionDetail(null);
      if (cache.isFresh(cached)) return;
    }

    // A silent upload refresh may supersede an initial blocking read. Transfer
    // ownership of that loader so the older response cannot clear a newer one.
    if (!silent || fileListBlockingRequestRef.current !== null) {
      fileListBlockingRequestRef.current = request.id;
    }

    if (!silent) {
      setLoading(true);
      setFileListLoading(true);
    }
    setFileListError(null);
    try {
      const res = await fetchWithAuth(`/api/files?bucket=${encodeURIComponent(bucketId)}&prefix=${encodeURIComponent(prefix)}`);
      const data = await readJsonSafe(res);
      if (!isFreshRequest()) return;
      if (restoringStartupLocation) {
        pendingStartupLocationRef.current = null;
        if ([403, 404, 423].includes(res.status)) {
          setPath([]);
          return;
        }
      }
      if (!res.ok) {
        // Temporary background failures keep the usable snapshot. Access/lock
        // failures and failed forced refreshes must never keep stale contents.
        const message = toChineseErrorMessage((data as { error?: unknown }).error, "读取文件列表失败");
        if (cached && ![401, 403, 404, 423].includes(res.status)) {
          console.warn(message);
          return;
        }
        setFiles([]);
        cache.remove(bucketId, currentPath);
        const lock = (data as { lock?: { prefix?: string; hint?: string; protectionMode?: FolderAccessMode } }).lock;
        if (res.status === 423 && lock?.prefix && bucketId) {
          setFolderUnlockTarget({
            bucketId,
            prefix: lock.prefix,
            hint: lock.hint,
            protectionMode: lock.protectionMode,
            nextAction: "refresh",
          });
          setFolderUnlockPasscode("");
          setShowFolderUnlockPasscode(false);
          setFolderUnlockOpen(true);
        }
        setCurrentFolderLockContext({ currentPrefixLocked: false });
        setFileListError(message);
        setConnectionStatus("error");
        setConnectionDetail(null);
        return;
      }
      const items = Array.isArray((data as { items?: unknown }).items)
        ? (((data as { items?: FileItem[] }).items ?? []) as FileItem[])
        : [];
      const lockContextRaw = (data as { lockContext?: { currentPrefixLocked?: unknown; prefix?: unknown; hint?: unknown } }).lockContext;
      const lockContext = {
        currentPrefixLocked: Boolean(lockContextRaw?.currentPrefixLocked),
        prefix: typeof lockContextRaw?.prefix === "string" ? lockContextRaw.prefix : undefined,
        hint: typeof lockContextRaw?.hint === "string" ? lockContextRaw.hint : null,
      };
      if (!cache.write(request, { items, lockContext })) return;
      setFiles(items);
      setCurrentFolderLockContext(lockContext);
      setFileListError(null);
      setConnectionStatus("connected");
      setConnectionDetail(null);
    } catch (e) {
      if (!isFreshRequest()) return;
      if (cached) {
        console.warn("目录后台更新失败，暂时保留缓存", e);
        return;
      }
      setFiles([]);
      cache.remove(bucketId, currentPath);
      const message = "读取文件列表失败，请检查桶配置或网络";
      setCurrentFolderLockContext({ currentPrefixLocked: false });
      setFileListError(message);
      setConnectionStatus("error");
      setConnectionDetail(null);
      console.error(e);
    } finally {
      if (isCurrentView() && fileListBlockingRequestRef.current === request.id) {
        fileListBlockingRequestRef.current = null;
        setFileListLoading(false);
        setLoading(false);
      }
    }
  };

  const fetchFavorites = async (bucketId: string, options?: { silent?: boolean; requestSeq?: number }) => {
    if (!bucketId) return;
    const silent = Boolean(options?.silent);
    const isFreshRequest = () => options?.requestSeq == null || fileListRequestSeqRef.current === options.requestSeq;
    if (!silent) {
      setLoading(true);
      setFileListLoading(true);
    }
    setFileListError(null);
    try {
      const res = await fetchWithAuth(`/api/favorites?bucket=${encodeURIComponent(bucketId)}`);
      const data = await readJsonSafe(res);
      if (!isFreshRequest()) return;
      if (!res.ok) throw new Error(toChineseErrorMessage((data as { error?: unknown }).error, "读取收藏夹失败"));
      const items = Array.isArray((data as { items?: unknown }).items)
        ? (((data as { items?: FileItem[] }).items ?? []) as FileItem[])
        : [];
      setFiles(items);
      setCurrentFolderLockContext({ currentPrefixLocked: false });
      setFileListError(null);
      setConnectionStatus("connected");
      setConnectionDetail(null);
    } catch (error) {
      if (!isFreshRequest()) return;
      if (!silent) setFiles([]);
      if (!silent) {
        setCurrentFolderLockContext({ currentPrefixLocked: false });
        setFileListError(toChineseErrorMessage(error, "读取收藏夹失败"));
        setConnectionStatus("error");
        setConnectionDetail(null);
      } else {
        console.error(error);
      }
    } finally {
      if (!silent && isFreshRequest()) {
        setFileListLoading(false);
        setLoading(false);
      }
    }
  };

  const fetchRecycleItems = async (bucketId: string, options?: { silent?: boolean; requestSeq?: number }) => {
    if (!bucketId) return;
    const silent = Boolean(options?.silent);
    const isFreshRequest = () => options?.requestSeq == null || fileListRequestSeqRef.current === options.requestSeq;
    if (!silent) {
      setLoading(true);
      setFileListLoading(true);
    }
    setFileListError(null);
    try {
      const res = await fetchWithAuth(`/api/recycle?bucket=${encodeURIComponent(bucketId)}`);
      const data = await readJsonSafe(res);
      if (!isFreshRequest()) return;
      if (!res.ok) throw new Error(toChineseErrorMessage((data as { error?: unknown }).error, "读取回收站失败"));
      const items = Array.isArray((data as { items?: unknown }).items)
        ? (((data as { items?: FileItem[] }).items ?? []) as FileItem[])
        : [];
      setRecycleFilterSourceItems(items);
      setFiles(applyRecycleFilters(items));
      setTrashCanPermanentDelete(Boolean((data as { canPermanentDelete?: unknown }).canPermanentDelete));
      setCurrentFolderLockContext({ currentPrefixLocked: false });
      setFileListError(null);
      setConnectionStatus("connected");
      setConnectionDetail(null);
    } catch (error) {
      if (!isFreshRequest()) return;
      if (!silent) setFiles([]);
      if (!silent) {
        setTrashCanPermanentDelete(false);
        setCurrentFolderLockContext({ currentPrefixLocked: false });
        setFileListError(toChineseErrorMessage(error, "读取回收站失败"));
        setConnectionStatus("error");
        setConnectionDetail(null);
      } else {
        console.error(error);
      }
    } finally {
      if (!silent && isFreshRequest()) {
        setFileListLoading(false);
        setLoading(false);
      }
    }
  };

  const fetchCurrentFileSpace = async (
    bucketId: string,
    currentPath: string[],
    options?: { force?: boolean; silent?: boolean; space?: FileSpace },
  ) => {
    const targetSpace = options?.space ?? fileSpaceRef.current;
    const requestSeq = ++fileListRequestSeqRef.current;
    const requestOptions = { ...options, requestSeq };
    // At the root, show the saved favorite entries. Opening a favorite folder
    // keeps the user in this space while reading that folder's real contents.
    if (targetSpace === "favorites" && currentPath.length === 0) {
      await fetchFavorites(bucketId, requestOptions);
      return;
    }
    if (targetSpace === "trash") {
      await fetchRecycleItems(bucketId, requestOptions);
      return;
    }
    await fetchFiles(bucketId, currentPath, requestOptions);
  };

  const fetchAuditLogs = async () => {
    if (!canViewAuditLog) return;
    try {
      setAuditLogLoading(true);
      setAuditLogError(null);
      const params = new URLSearchParams();
      if (selectedBucket) params.set("bucket", selectedBucket);
      if (auditLogQueryKeyword.trim()) params.set("keyword", auditLogQueryKeyword.trim());
      auditLogActionFilters.forEach((action) => params.append("action", action));
      auditLogActorFilters.forEach((actor) => params.append("actor", actor));
      if (auditLogDateFrom) params.set("dateFrom", new Date(`${auditLogDateFrom}T00:00:00`).toISOString());
      if (auditLogDateTo) params.set("dateTo", new Date(`${auditLogDateTo}T23:59:59`).toISOString());
      params.set("limit", "300");
      const res = await fetchWithAuth(`/api/audit-logs?${params.toString()}`);
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取操作记录失败"));
      setAuditLogs(Array.isArray((data as { logs?: unknown }).logs) ? ((data as { logs: AuditLogView[] }).logs ?? []) : []);
      setAuditLogSelectedIds(new Set());
    } catch (error) {
      setAuditLogError(toChineseErrorMessage(error, "读取操作记录失败"));
      setAuditLogs([]);
    } finally {
      setAuditLogLoading(false);
    }
  };

  const clearAllAuditLogs = async () => {
    if (!canViewAuditLog || auditLogClearing) return;
    const selectedIds = Array.from(auditLogSelectedIds);
    const clearingSelected = selectedIds.length > 0;
    const confirmed = await openConfirmDialog({
      title: clearingSelected ? `清除已选的 ${selectedIds.length} 条记录` : "清除所有操作记录",
      description: clearingSelected
        ? `确认清除已选的 ${selectedIds.length} 条操作记录吗？记录将从数据库永久删除，且无法恢复。`
        : "确认清除当前团队的所有操作记录吗？记录将从数据库永久删除，且无法恢复。",
      confirmLabel: "永久清除",
      danger: true,
    });
    if (!confirmed) return;

    try {
      setAuditLogClearing(true);
      setAuditLogError(null);
      const res = await fetchWithAuth("/api/audit-logs", {
        method: "DELETE",
        ...(clearingSelected ? { body: JSON.stringify({ ids: selectedIds }) } : {}),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "清除操作记录失败"));
      setAuditLogSelectedIds(new Set());
      if (clearingSelected) {
        const selectedSet = new Set(selectedIds);
        setAuditLogs((current) => current.filter((log) => !selectedSet.has(log.id)));
        setToast(`已清除 ${selectedIds.length} 条操作记录`);
      } else {
        setAuditLogs([]);
        setAuditLogKeyword("");
        setAuditLogQueryKeyword("");
        setAuditLogActionFilters([]);
        setAuditLogActorFilters([]);
        setAuditLogDateFrom("");
        setAuditLogDateTo("");
        setToast("已清除所有操作记录");
      }
    } catch (error) {
      setToast(toChineseErrorMessage(error, "清除操作记录失败，请稍后重试"));
    } finally {
      setAuditLogClearing(false);
    }
  };

  const fetchObjectActivityLogs = async (item: FileItem) => {
    if (!selectedBucket || !item.key) return;
    try {
      setObjectActivityLoading(true);
      const params = new URLSearchParams({ bucket: selectedBucket, objectKey: item.key, limit: "50" });
      const res = await fetchWithAuth(`/api/audit-logs?${params.toString()}`);
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取操作记录失败"));
      setObjectActivityLogs(Array.isArray((data as { logs?: unknown }).logs) ? ((data as { logs: AuditLogView[] }).logs ?? []) : []);
    } catch (error) {
      console.error(error);
      setObjectActivityLogs([]);
    } finally {
      setObjectActivityLoading(false);
    }
  };

  const fetchBuckets = async () => {
    const userId = authRef.current?.userId;
    if (!userId) {
      setAuthRequired(true);
      if (restoringSessionRef.current) {
        restoringSessionRef.current = false;
        setRestoringSession(false);
      }
      return;
    }
    setConnectionStatus("checking");
    setConnectionDetail(null);
    try {
      const res = await fetchWithAuth("/api/buckets");
      const data = (await res.json()) as Record<string, unknown>;
      if (authRef.current?.userId !== userId) return;

      if (res.status === 401 || res.status === 403) {
        setAuth(null);
        setAuthRequired(true);
        setConnectionStatus("error");
        setConnectionDetail(restoringSessionRef.current ? "请登录后继续使用" : "登录已失效，请重新登录");
        return;
      }

      if (res.ok && data.buckets) {
        const incoming = (data.buckets as Bucket[]) ?? [];
        setAuthRequired(false);
        setBuckets(incoming);

        setLinkConfigMap((prev) => {
          const next = { ...prev };
          for (const b of incoming) {
            next[b.id] = {
              publicBaseUrl: b.publicBaseUrl ?? next[b.id]?.publicBaseUrl,
              customBaseUrl: b.customBaseUrl ?? next[b.id]?.customBaseUrl,
              s3BucketName: b.bucketName ?? next[b.id]?.s3BucketName,
            };
          }
          localStorage.setItem("r2_link_config_v1", JSON.stringify(next));
          return next;
        });

        if (incoming.length === 0) {
          setSelectedBucket(null);
          setFiles([]);
          fileListCacheRef.current.invalidate();
          setFileListError(null);
          setPath([]);
          setConnectionStatus("unbound");
          setConnectionDetail("尚未绑定存储平台");
        } else {
          setConnectionStatus("connected");
          const currentBucket = selectedBucketRef.current;
          if (!currentBucket || !incoming.some((b) => b.id === currentBucket)) {
            const preferred = incoming.find((b) => b.isDefault)?.id ?? incoming[0].id;
            const savedLocation = checkedStartupLocationRef.current === userId ? null : readLastFileLocation(userId);
            checkedStartupLocationRef.current = userId;
            if (savedLocation && incoming.some((bucket) => bucket.id === savedLocation.bucketId)) {
              pendingStartupLocationRef.current = savedLocation.path.length ? savedLocation : null;
              setSelectedBucket(savedLocation.bucketId);
              setPath(savedLocation.path);
            } else {
              setSelectedBucket(preferred);
              setPath([]);
            }
          }
        }
      } else {
        setConnectionStatus("error");
        if (data.error) {
          const message = toChineseErrorMessage(String(data.error), "连接失败，请稍后重试。");
          setConnectionDetail(message);
          setToast(`连接失败: ${message}`);
        }
      }
    } catch (e) {
      setConnectionStatus("error");
      setConnectionDetail("网络或运行时异常");
      console.error(e);
    } finally {
      if (restoringSessionRef.current) {
        restoringSessionRef.current = false;
        setRestoringSession(false);
      }
    }
  };

  const fetchMeInfo = async (options?: { silent?: boolean }) => {
    if (!authRef.current) {
      setMeInfo(null);
      return;
    }
    if (meInfoLoadingRef.current) return;
    try {
      meInfoLoadingRef.current = true;
      if (!options?.silent) setMeLoading(true);
      const res = await fetchWithAuth("/api/me");
      const data = (await readJsonSafe(res)) as Partial<MePayload> & { error?: unknown };
      if (!res.ok) {
        throw new Error(String(data.error ?? "读取账号信息失败"));
      }
      const next = data as MePayload;
      setMeInfo(next);
      setProfileNameDraft(next.profile.displayName || "");
    } catch (error) {
      if (!meInfo) {
        setToast(toChineseErrorMessage(error, "读取账号信息失败，请稍后重试。"));
      } else {
        console.warn("fetchMeInfo failed", error);
      }
    } finally {
      meInfoLoadingRef.current = false;
      if (!options?.silent) setMeLoading(false);
    }
  };

  const saveDisplayName = async () => {
    const name = profileNameDraft.trim();
    if (!name) {
      setToast("用户名不能为空");
      return;
    }
    try {
      setProfileSaving(true);
      const res = await fetchWithAuth("/api/me", {
        method: "PATCH",
        body: JSON.stringify({ displayName: name }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "更新用户名失败"));
      setToast("用户名已更新");
      await fetchMeInfo();
      setProfileEditOpen(false);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新用户名失败，请稍后重试。"));
    } finally {
      setProfileSaving(false);
    }
  };

  const fetchTeamMembers = async () => {
    if (!authRef.current || !canReadTeamMembers) return;
    try {
      setTeamMembersLoading(true);
      const res = await fetchWithAuth("/api/team/members");
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取成员失败"));
      const members = Array.isArray((data as { members?: unknown }).members)
        ? ((data as { members: TeamMemberRecord[] }).members ?? [])
        : [];
      setTeamMembers(members);
      setMemberActionLoadingId(null);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "读取成员失败，请稍后重试。"));
    } finally {
      setTeamMembersLoading(false);
    }
  };

  const fetchPermissionRequests = async (options?: { silent?: boolean }) => {
    if (!authRef.current) return;
    try {
      setRequestLoading(true);
      const res = await fetchWithAuth("/api/team/requests");
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取权限申请失败"));
      const requests = Array.isArray((data as { requests?: unknown }).requests)
        ? ((data as { requests: PermissionRequestRecord[] }).requests ?? [])
        : [];
      setRequestRecords(requests);
    } catch (error) {
      if (!options?.silent) {
        setToast(toChineseErrorMessage(error, "读取权限申请失败，请稍后重试。"));
      }
    } finally {
      setRequestLoading(false);
      setRequestRecordsHydrated(true);
    }
  };

  useEffect(() => {
    if (!auth?.userId) return;
    const refreshPermissions = () => {
      if (document.visibilityState === "visible") void fetchMeInfo({ silent: true });
    };
    const timer = window.setInterval(refreshPermissions, 30_000);
    window.addEventListener("focus", refreshPermissions);
    document.addEventListener("visibilitychange", refreshPermissions);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshPermissions);
      document.removeEventListener("visibilitychange", refreshPermissions);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.userId]);

  useEffect(() => {
    if (!meInfo || canOnlinePreview || !preview) return;
    setPreview(null);
    setPreviewClosing(false);
    setPreviewFullscreen(false);
    setPreviewEditorDirty(false);
    setPreviewEditorActive(false);
    setOfficeEditorMode(false);
    setOfficeSaving(false);
    setToast({ kind: "warning", message: "在线预览权限已关闭" });
  }, [meInfo, canOnlinePreview, preview]);

  const submitPermissionRequest = async () => {
    if (requestPermKeys.length === 0) {
      setToast("请至少选择一项权限");
      return;
    }
    try {
      setRequestSubmitting(true);
      const res = await fetchWithAuth("/api/team/requests", {
        method: "POST",
        body: JSON.stringify({ permKey: requestPermKeys[0], reason: requestReason.trim() }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "提交权限申请失败"));
      setRequestReason("");
      setToast("权限申请已提交");
      await fetchPermissionRequests();
      await fetchMeInfo();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "提交权限申请失败，请稍后重试。"));
    } finally {
      setRequestSubmitting(false);
    }
  };

  const clearApprovedPermissionRequests = async (scope: "self" | "team" = "self") => {
    if (approvedRequestCount <= 0) {
      setToast({ kind: "info", message: "当前没有可清除的已批准记录" });
      return;
    }
    const confirmText =
      scope === "team"
        ? "确定清除当前团队所有“已批准”的权限申请记录吗？该操作会同步删除数据库记录。"
        : "确定清除所有“已批准”的权限申请记录吗？该操作会同步删除数据库记录。";
    const confirmed = await openConfirmDialog({
      title: "清除已批准申请",
      description: confirmText,
      confirmLabel: "确认清除",
      danger: true,
    });
    if (!confirmed) return;
    try {
      setRequestClearing(true);
      const suffix = scope === "team" ? "?scope=team" : "";
      const res = await fetchWithAuth(`/api/team/requests${suffix}`, { method: "DELETE" });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "清除已批准申请失败"));
      const deleted = Number((data as { deleted?: unknown }).deleted ?? 0);
      setToast(`${scope === "team" ? "已清除团队" : "已清除"} ${Number.isFinite(deleted) ? deleted : 0} 条已批准记录`);
      await fetchPermissionRequests();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "清除已批准申请失败，请稍后重试。"));
    } finally {
      setRequestClearing(false);
    }
  };

  const createTeamMember = async () => {
    const email = newMemberEmail.trim();
    const password = newMemberPassword.trim();
    const displayNameInput = newMemberDisplayName.trim();
    if (!email || !password || !displayNameInput) {
      setToast("请填写成员邮箱、用户名和密码");
      return;
    }
    try {
      setMemberCreating(true);
      const res = await fetchWithAuth("/api/team/members", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          displayName: displayNameInput,
          role: newMemberRole,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "新增成员失败"));
      setNewMemberEmail("");
      setNewMemberPassword("");
      setNewMemberPasswordVisible(false);
      setNewMemberDisplayName("");
      setNewMemberRole("member");
      setToast("成员已创建");
      const createdMember = (data as { member?: { id?: string } }).member;
      setTeamMemberSearch("");
      if (createdMember?.id) setSelectedTeamMemberId(createdMember.id);
      setTeamMemberCreateOpen(false);
      await fetchTeamMembers();
      await fetchMeInfo();
    } catch (error) {
      const raw = String(error instanceof Error ? error.message : error ?? "").trim();
      if (raw) {
        setToast(toChineseErrorMessage(raw, raw));
      } else {
        setToast("新增成员失败，请稍后重试。");
      }
    } finally {
      setMemberCreating(false);
    }
  };

  const clearMemberBatchState = () => {
    setMemberBatchFileName("");
    setMemberBatchDrafts([]);
    setMemberBatchParsing(false);
    setMemberBatchImporting(false);
    setMemberTemplateDownloading(false);
    setMemberBatchOutcomes([]);
    setMemberBatchCompleted(false);
    setMemberBatchPasswordsVisible(false);
    if (memberBatchFileRef.current) {
      memberBatchFileRef.current.value = "";
    }
  };

  const loadXlsxRuntime = async (): Promise<XlsxRuntime> => {
    if (xlsxRuntimeRef.current) return xlsxRuntimeRef.current;
    if (typeof window === "undefined") {
      throw new Error("当前环境不支持解析 Excel 文件");
    }
    const existing = (window as unknown as { XLSX?: XlsxRuntime }).XLSX;
    if (existing) {
      xlsxRuntimeRef.current = existing;
      return existing;
    }

    await new Promise<void>((resolve, reject) => {
      const scriptId = "r2-member-xlsx-runtime";
      const found = document.getElementById(scriptId) as HTMLScriptElement | null;
      if (found) {
        if ((window as unknown as { XLSX?: XlsxRuntime }).XLSX || found.getAttribute("data-loaded") === "1") {
          resolve();
          return;
        }
        found.addEventListener("load", () => resolve(), { once: true });
        found.addEventListener("error", () => reject(new Error("加载 Excel 解析库失败")), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      script.async = true;
      script.onload = () => {
        script.setAttribute("data-loaded", "1");
        resolve();
      };
      script.onerror = () => reject(new Error("加载 Excel 解析库失败，请检查网络"));
      document.head.appendChild(script);
    });

    const loaded = (window as unknown as { XLSX?: XlsxRuntime }).XLSX;
    if (!loaded) throw new Error("Excel 解析库加载失败");
    xlsxRuntimeRef.current = loaded;
    return loaded;
  };

  const applyMemberImportRows = (rows: string[][], firstRowNo: number) => {
    const existingEmails = new Set(
      teamMembers
        .map((member) => String(member.email ?? "").trim().toLowerCase())
        .filter(Boolean),
    );
    const drafts = buildMemberBatchDrafts(rows, existingEmails, firstRowNo);
    setMemberBatchDrafts(drafts);
    setMemberBatchOutcomes([]);
    setMemberBatchCompleted(false);
    setMemberBatchPasswordsVisible(false);
    if (!drafts.length) {
      setToast("没有识别到可导入的数据行");
      return;
    }
    const invalid = drafts.filter((item) => item.errors.length > 0).length;
    setToast(
      invalid > 0
        ? `已解析 ${drafts.length} 条，含 ${invalid} 条待修正`
        : `已解析 ${drafts.length} 条，校验通过`,
    );
  };

  const parseMemberFile = async (file: File) => {
    const fileName = file.name || "未命名文件";
    const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
    if (!["xls", "xlsx"].includes(ext)) {
      throw new Error("仅支持 .xls/.xlsx 文件");
    }

    const xlsx = await loadXlsxRuntime();
    const buffer = await file.arrayBuffer();
    const wb = xlsx.read(buffer, { type: "array", cellDates: false, raw: false });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) throw new Error("Excel 文件内没有可读取的工作表");
    const firstSheet = wb.Sheets[firstSheetName];
    const matrixRaw = xlsx.utils.sheet_to_json(firstSheet, { header: 1, blankrows: true, raw: false, defval: "" });
    const matrix = (Array.isArray(matrixRaw) ? matrixRaw : []).map((row) =>
      (Array.isArray(row) ? row : []).map((cell) => String(cell ?? "").trim()),
    );
    const range = (firstSheet as { "!ref"?: string })["!ref"];
    const firstRowNo = range ? xlsx.utils.decode_range(range).s.r + 1 : 1;
    return { rows: matrix, firstRowNo };
  };

  const handleMemberFilePicked = async (file: File) => {
    try {
      setMemberBatchParsing(true);
      setMemberBatchFileName("");
      setMemberBatchDrafts([]);
      setMemberBatchOutcomes([]);
      setMemberBatchCompleted(false);
      setMemberBatchPasswordsVisible(false);
      const { rows, firstRowNo } = await parseMemberFile(file);
      setMemberBatchFileName(file.name || "");
      applyMemberImportRows(rows, firstRowNo);
    } catch (error) {
      setMemberBatchFileName("");
      setMemberBatchDrafts([]);
      setMemberBatchOutcomes([]);
      setMemberBatchCompleted(false);
      setToast(toChineseErrorMessage(error, "解析导入文件失败，请检查格式"));
    } finally {
      setMemberBatchParsing(false);
      if (memberBatchFileRef.current) memberBatchFileRef.current.value = "";
    }
  };

  const downloadMemberImportTemplate = async () => {
    try {
      setMemberTemplateDownloading(true);
      const roles = !hasPermission("team.role.manage")
        ? ["协作成员"]
        : canViewPlatformConsole
          ? ["协作成员", "管理员", "超级管理员"]
          : ["协作成员", "管理员"];
      const workbook = await buildMemberImportTemplateWorkbook(roles);
      downloadWorkbookBlob(workbook, "团队成员导入模板.xlsx");
      setToast("模板已下载");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "模板下载失败，请稍后重试"));
    } finally {
      setMemberTemplateDownloading(false);
    }
  };

  const exportTeamMembers = async () => {
    if (!teamMembers.length) {
      setToast("当前团队暂无成员可导出");
      return;
    }
    try {
      setMemberExporting(true);
      const exportedAt = new Date();
      const workbook = await buildTeamMembersExportWorkbook(
        meInfo?.team.name || "当前团队",
        teamMembers.map((member) => ({
          displayName: member.displayName || "未命名成员",
          email: member.email || member.userId,
          roleLabel: getRoleLabel(member.role),
          status: member.status,
          accountCreatedAt: member.accountCreatedAt,
          joinedAt: member.createdAt,
          lastSignInAt: member.lastSignInAt,
          isCurrentUser: member.userId === auth?.userId,
        })),
        exportedAt,
      );
      downloadWorkbookBlob(workbook, `团队成员-${formatDateOnly(exportedAt.toISOString())}.xlsx`);
      setToast("团队成员信息已导出");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "导出成员信息失败，请稍后重试"));
    } finally {
      setMemberExporting(false);
    }
  };

  const importMemberBatch = async () => {
    if (!memberBatchDrafts.length) {
      setToast("请先解析导入数据");
      return;
    }
    if (memberBatchCompleted) return;
    const validDrafts = memberBatchDrafts.filter((item) => item.errors.length === 0);
    if (!validDrafts.length) {
      setToast("没有可导入的有效数据，请修正 Excel 后重新上传");
      return;
    }
    try {
      setMemberBatchImporting(true);
      const res = await fetchWithAuth("/api/team/members", {
        method: "POST",
        body: JSON.stringify({
          members: validDrafts.map((item) => ({
            displayName: item.displayName,
            email: item.email,
            password: item.password,
            role: item.role,
          })),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "批量导入失败"));

      const failuresRaw = Array.isArray((data as { failures?: unknown }).failures)
        ? ((data as { failures: MemberBatchResult[] }).failures ?? [])
        : [];
      const failureByIndex = new Map(failuresRaw.map((item) => [item.index, item.reason]));
      const outcomes: MemberBatchOutcome[] = [
        ...memberBatchDrafts.filter((item) => item.errors.length > 0).map((item) => ({ rowNo: item.rowNo, status: "failed" as const, reason: item.errors.join("；") })),
        ...validDrafts.map((item, index) => {
          const reason = failureByIndex.get(index + 1);
          return { rowNo: item.rowNo, status: failureByIndex.has(index + 1) ? "failed" as const : "success" as const, reason };
        }),
      ];
      const createdCount = outcomes.filter((item) => item.status === "success").length;
      const failedCount = outcomes.length - createdCount;
      setMemberBatchOutcomes(outcomes);
      setMemberBatchCompleted(true);
      setToast({
        kind: failedCount === 0 ? "success" : createdCount === 0 ? "error" : "warning",
        message: `批量导入完成：成功 ${createdCount} 条，失败 ${failedCount} 条`,
      });

      if (createdCount > 0) {
        setNewMemberDisplayName("");
        setNewMemberEmail("");
        setNewMemberPassword("");
        setNewMemberRole("member");
        await Promise.allSettled([fetchTeamMembers(), fetchMeInfo()]);
      }
    } catch (error) {
      setToast(toChineseErrorMessage(error, "批量导入失败，请稍后重试。"));
    } finally {
      setMemberBatchImporting(false);
    }
  };

  const updateMemberRole = async (member: TeamMemberRecord, role: AppRole) => {
    const actionKey = `role:${member.id}`;
    try {
      setMemberActionLoadingId(actionKey);
      const res = await fetchWithAuth("/api/team/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId: member.id, role }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "更新角色失败"));
      setToast("角色已更新");
      await fetchTeamMembers();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新角色失败，请稍后重试。"));
    } finally {
      setMemberActionLoadingId(null);
    }
  };

  const updateMemberStatus = async (member: TeamMemberRecord, status: "active" | "disabled") => {
    const actionKey = `status:${member.id}`;
    try {
      setMemberActionLoadingId(actionKey);
      const res = await fetchWithAuth("/api/team/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId: member.id, status }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "更新成员状态失败"));
      setToast(status === "active" ? "成员已启用" : "成员已禁用");
      await fetchTeamMembers();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新成员状态失败，请稍后重试。"));
    } finally {
      setMemberActionLoadingId(null);
    }
  };

  const saveTeamName = async () => {
    const name = teamNameDraft.trim();
    if (!name) {
      setToast("团队名称不能为空");
      return;
    }
    try {
      setTeamNameSaving(true);
      const res = await fetchWithAuth("/api/team/settings", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "更新团队名称失败"));
      setMeInfo((prev) => (prev ? { ...prev, team: { ...prev.team, name } } : prev));
      setTeamNameEditing(false);
      setToast("团队名称已更新");
      void fetchMeInfo();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新团队名称失败，请稍后重试。"));
    } finally {
      setTeamNameSaving(false);
    }
  };

  const saveTeamPreviewSettings = async (previewSettings: TeamPreviewSettings) => {
    if (!canConfigurePreviewSource) return;
    if (JSON.stringify(previewSettings) === JSON.stringify(teamPreviewSettings)) return;
    try {
      setPreviewModeSaving(true);
      const res = await fetchWithAuth("/api/team/settings", {
        method: "PATCH",
        body: JSON.stringify({ previewSettings }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "更新预览源失败"));
      const nextTeam = (data as { team?: { previewMode?: TeamPreviewMode; previewSettings?: TeamPreviewSettings } }).team;
      setMeInfo((prev) => (prev ? {
        ...prev,
        team: {
          ...prev.team,
          previewMode: nextTeam?.previewMode ?? (getTeamPreviewPreset(previewSettings) === "safe" ? "local" : "third_party"),
          previewSettings: nextTeam?.previewSettings ?? previewSettings,
        },
      } : prev));
      const preset = getTeamPreviewPreset(previewSettings);
      setToast(preset === "safe" ? "已启用本地安全模式" : preset === "best" ? "已启用常规预览模式" : "已保存自定义预览配置");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新预览源失败，请稍后重试。"));
    } finally {
      setPreviewModeSaving(false);
    }
  };

  const requestTeamPreviewSettingsChange = async (nextSettings: TeamPreviewSettings) => {
    const externalSourceLabels = [
      teamPreviewSettings.office === "local" && nextSettings.office === "microsoft" ? "Microsoft Office Online（Office 文档）" : "",
      teamPreviewSettings.office === "local" && nextSettings.office === "ziziyi" ? "ZIZIYI Office（浏览器本地编辑，静态资源由第三方 CDN 加载）" : "",
      teamPreviewSettings.design === "local" && nextSettings.design === "photopea" ? "Photopea（设计源文件）" : "",
      teamPreviewSettings.xmind === "local" && nextSettings.xmind === "xmind" ? "XMind Embed Viewer（思维导图）" : "",
    ].filter(Boolean);

    if (externalSourceLabels.length) {
      const confirmed = await openConfirmDialog({
        title: "启用第三方预览源",
        description: (
          <div className="space-y-3">
            <p>启用后，成员预览对应格式时，系统可能会将可访问的文件地址或文件内容提供给以下外部服务进行解析：</p>
            <ul className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/20 dark:text-amber-200">
              {externalSourceLabels.map((label) => <li key={label} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{label}</span></li>)}
            </ul>
            <p>相关数据将离开本系统的受控处理范围，并适用对应服务商的数据处理、隐私保护与日志留存规则。该配置同时对团队成员和公开分享生效。</p>
            <p className="font-medium text-red-700 dark:text-red-300">如团队包含涉密文件、商业秘密、未公开资料或个人敏感信息，请取消并继续使用本地安全模式。</p>
          </div>
        ),
        confirmLabel: "了解风险并启用",
        cancelLabel: "保持本地安全",
        danger: true,
      });
      if (!confirmed) return;
    }

    await saveTeamPreviewSettings(nextSettings);
  };

  const setAllExternalPreviewSources = (enabled: boolean) => {
    const nextSettings: TeamPreviewSettings = {
      ...teamPreviewSettings,
      office: enabled ? "microsoft" : "local",
      design: enabled ? "photopea" : "local",
      xmind: enabled ? "xmind" : "local",
    };
    if (enabled) void requestTeamPreviewSettingsChange(nextSettings);
    else void saveTeamPreviewSettings(nextSettings);
  };

  const setAllLocalPreviewComponents = (enabled: boolean) => {
    void saveTeamPreviewSettings({
      ...teamPreviewSettings,
      pdf: enabled ? "component" : "disabled",
      image: enabled ? "component" : "disabled",
      archive: enabled ? "component" : "disabled",
      ebook: enabled ? "component" : "disabled",
      model: enabled ? "component" : "disabled",
      cad: enabled ? "component" : "disabled",
      video: enabled ? "component" : "disabled",
      audio: enabled ? "component" : "disabled",
      markdown: enabled ? "component" : "disabled",
      text: enabled ? "component" : "disabled",
      code: enabled ? "component" : "disabled",
    });
  };

  const startEditMemberDisplayName = (member: TeamMemberRecord) => {
    setMemberDisplayNameEditId(member.id);
    setMemberDisplayNameDraft(member.displayName || "");
  };

  const saveMemberDisplayName = async (member: TeamMemberRecord) => {
    const displayNameValue = memberDisplayNameDraft.trim();
    if (!displayNameValue) {
      setToast("用户名不能为空");
      return;
    }
    try {
      setMemberDisplayNameSavingId(member.id);
      const res = await fetchWithAuth("/api/team/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId: member.id, displayName: displayNameValue }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "更新用户名失败"));
      setTeamMembers((prev) => prev.map((item) => (item.id === member.id ? { ...item, displayName: displayNameValue } : item)));
      if (member.userId === auth?.userId) {
        setMeInfo((prev) => (prev ? { ...prev, profile: { ...prev.profile, displayName: displayNameValue } } : prev));
      }
      setMemberDisplayNameEditId(null);
      setMemberDisplayNameDraft("");
      setToast("成员用户名已更新");
      void fetchTeamMembers();
      if (member.userId === auth?.userId) void fetchMeInfo();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新用户名失败，请稍后重试。"));
    } finally {
      setMemberDisplayNameSavingId(null);
    }
  };

  const resetMemberPassword = async (member: TeamMemberRecord) => {
    if (member.userId === auth?.userId) {
      setToast("请在账号中心修改自己的密码");
      return;
    }
    const ok = await openConfirmDialog({
      title: "重置成员密码",
      description: `确认重置成员 ${member.email || member.displayName || member.userId} 的密码吗？重置后会生成新的临时密码。`,
      confirmLabel: "确认重置",
      danger: true,
    });
    if (!ok) return;
    const actionKey = `reset:${member.id}`;
    try {
      setMemberActionLoadingId(actionKey);
      const res = await fetchWithAuth("/api/team/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId: member.id, action: "reset_password" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "重置密码失败"));
      const password = String((data as { password?: unknown }).password ?? "").trim();
      setResetPasswordResult({
        memberLabel: member.email || member.displayName || member.userId,
        password: password || "（服务端未返回）",
      });
      setResetPasswordResultOpen(true);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "重置密码失败，请稍后重试。"));
    } finally {
      setMemberActionLoadingId(null);
    }
  };

  const deleteMemberAccount = async (member: TeamMemberRecord) => {
    if (member.userId === auth?.userId) {
      setToast("请在账号中心注销当前账号");
      return;
    }
    if (typeof window !== "undefined") {
      const confirmInput = window.prompt(
        `即将注销账号：${member.email || member.userId}\\n该操作会删除该账号及其全部数据，无法恢复。\\n请输入“注销”继续：`,
      );
      if ((confirmInput ?? "").trim() !== "注销") {
        setToast({ kind: "info", message: "已取消注销操作" });
        return;
      }
    }
    const actionKey = `delete:${member.id}`;
    try {
      setMemberActionLoadingId(actionKey);
      const res = await fetchWithAuth("/api/team/members", {
        method: "PATCH",
        body: JSON.stringify({ memberId: member.id, action: "delete_account" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "注销账号失败"));
      setToast("成员账号已注销并清理数据");
      await Promise.all([fetchTeamMembers(), fetchMeInfo()]);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "注销账号失败，请稍后重试。"));
    } finally {
      setMemberActionLoadingId(null);
    }
  };

  const isRoleDefaultPermissionEnabled = (role: AppRole, permKey: PermissionKey) => {
    if (role === "super_admin") return true;
    if (role === "admin") return !permKey.startsWith("sys.");
    if (role === "member") {
      return (
        permKey === "account.self.manage" ||
        permKey === "account.self.delete" ||
        permKey === "bucket.read" ||
        permKey === "object.list" ||
        permKey === "object.read" ||
        permKey === "object.download" ||
        permKey === "object.search" ||
        permKey === "preview.online" ||
        permKey === "editor.online.save" ||
        permKey === "team.member.read" ||
        permKey === "team.permission.request.create"
      );
    }
    return false;
  };

  const getMemberBasePermissionEnabled = (member: TeamMemberRecord, permKey: PermissionKey) => {
    const override = member.permissions.find((p) => p.permKey === permKey);
    if (override) return Boolean(override.enabled);
    return isRoleDefaultPermissionEnabled(member.role, permKey);
  };

  const getMemberPermissionEnabled = (member: TeamMemberRecord, permKey: PermissionKey) => {
    if (permKey === "preview.online" && getMemberBasePermissionEnabled(member, "editor.online.save")) return true;
    return getMemberBasePermissionEnabled(member, permKey);
  };

  const getMemberPermissionVisualState = (
    member: TeamMemberRecord,
    permKey: PermissionKey,
  ): "enabled" | "disabled" | "draft_enable" | "draft_disable" => {
    return getMemberPermissionEnabled(member, permKey) ? "enabled" : "disabled";
  };

  const toggleMemberPermission = async (member: TeamMemberRecord, permKey: PermissionKey) => {
    const current = getMemberPermissionEnabled(member, permKey);
    const nextEnabled = !current;
    const linkedKeys: PermissionKey[] = permKey === "editor.online.save" && nextEnabled
      ? ["editor.online.save", "preview.online"]
      : permKey === "preview.online" && !nextEnabled
        ? ["preview.online", "editor.online.save"]
        : [permKey];
    try {
      setPermissionSavingKeys(linkedKeys.map((key) => `${member.id}:${key}`));
      setPermissionSavingEnabled(nextEnabled);
      const res = await fetchWithAuth("/api/team/permissions", {
        method: "PATCH",
        body: JSON.stringify({ userId: member.userId, permKey, enabled: nextEnabled }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "保存权限变更失败"));
      const message = permKey === "editor.online.save"
        ? nextEnabled
          ? "已开启在线编辑保存，并同步开启在线预览"
          : "已关闭在线编辑保存，在线预览保持开启"
        : permKey === "preview.online" && !nextEnabled
          ? "已关闭在线预览，并同步关闭在线编辑保存"
          : nextEnabled
            ? "权限已开启"
            : "权限已关闭";
      setToast(message);
      await fetchTeamMembers();
      if (member.userId === auth?.userId) await fetchMeInfo();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "保存权限变更失败，请稍后重试。"));
    } finally {
      setPermissionSavingKeys([]);
      setPermissionSavingEnabled(null);
    }
  };

  const setMemberPermissionGroup = async (member: TeamMemberRecord, groupKey: string, permKeys: PermissionKey[], enabled: boolean) => {
    const tasks = permKeys.filter((permKey) => getMemberPermissionEnabled(member, permKey) !== enabled);
    if (!tasks.length) return;
    const savingKey = `${member.id}:group:${groupKey}`;
    try {
      setPermissionGroupSavingKey(savingKey);
      for (const permKey of tasks) {
        const res = await fetchWithAuth("/api/team/permissions", {
          method: "PATCH",
          body: JSON.stringify({ userId: member.userId, permKey, enabled }),
        });
        const data = await readJsonSafe(res);
        if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "保存权限变更失败"));
      }
      setToast(enabled ? "已全部启用" : "已全部禁用");
      await fetchTeamMembers();
      if (member.userId === auth?.userId) await fetchMeInfo();
    } catch (error) {
      setToast(toChineseErrorMessage(error, "保存权限变更失败，请稍后重试。"));
    } finally {
      setPermissionGroupSavingKey(null);
    }
  };

  const reviewPermissionRequest = async (requestId: string, status: "approved" | "rejected") => {
    try {
      const res = await fetchWithAuth("/api/team/requests", {
        method: "PATCH",
        body: JSON.stringify({ id: requestId, status }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "审批失败"));
      setToast(status === "approved" ? "已批准申请" : "已拒绝申请");
      await Promise.all([fetchPermissionRequests(), fetchTeamMembers(), fetchMeInfo()]);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "审批失败，请稍后重试。"));
    }
  };

  const reviewPermissionRequestFromMessage = async (requestId: string, status: "approved" | "rejected") => {
    if (messageReviewLoadingId) return;
    setMessageReviewLoadingId(requestId);
    try {
      await reviewPermissionRequest(requestId, status);
    } finally {
      setMessageReviewLoadingId(null);
    }
  };

  const fetchPlatformSummary = async () => {
    if (!authRef.current || !canViewPlatformConsole) return;
    try {
      setPlatformLoading(true);
      const res = await fetchWithAuth("/api/platform/summary");
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取平台统计失败"));
      setPlatformSummary(data as PlatformSummary);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "读取平台统计失败，请稍后重试。"));
    } finally {
      setPlatformLoading(false);
    }
  };

  useEffect(() => {
    if (!teamConsoleOpen) return;
    setTeamNameDraft(meInfo?.team.name || "");
    setTeamNameEditing(false);
  }, [teamConsoleOpen, meInfo?.team.name]);

  useEffect(() => {
    if (!teamConsoleOpen) return;
    setTeamMemberSearch("");
    setTeamMemberSearchOpen(false);
    setMemberDisplayNameEditId(null);
    setMemberDisplayNameDraft("");
    setTeamConsoleLoading(true);
    void fetchTeamMembers().finally(() => setTeamConsoleLoading(false));
  }, [teamConsoleOpen]);

  useEffect(() => {
    if (teamMemberSearchOpen) teamMemberSearchInputRef.current?.focus();
  }, [teamMemberSearchOpen]);

  const closeTeamMemberSearch = () => {
    setTeamMemberSearchOpen(false);
    setTeamMemberSearch("");
    window.requestAnimationFrame(() => teamMemberSearchButtonRef.current?.focus());
  };

  useEffect(() => {
    if (!teamMemberViewerOpen) return;
    void fetchTeamMembers();
  }, [teamMemberViewerOpen]);

  useEffect(() => {
    if (!platformConsoleOpen) return;
    void fetchPlatformSummary();
  }, [platformConsoleOpen]);

  useEffect(() => {
    if (!accountCenterOpen) return;
    void fetchMeInfo();
  }, [accountCenterOpen]);

  useEffect(() => {
    if (!permissionRequestOpen) return;
    void fetchPermissionRequests();
  }, [permissionRequestOpen]);

  const runGlobalSearch = async (bucketName: string, term: string, requestSeq: number, cursor?: string) => {
    const q = term.trim();
    const isFreshRequest = () => searchRequestSeqRef.current === requestSeq;
    if (!q || !isFreshRequest()) return;
    if (cursor) {
      if (searchMorePendingRef.current) return;
      searchMorePendingRef.current = true;
      setSearchMoreLoading(true);
    } else {
      setSearchLoading(true);
    }
    setSearchError(null);
    try {
      const params = new URLSearchParams({ bucket: bucketName, q, limit: "200" });
      if (cursor) params.set("cursor", cursor);
      const res = await fetchWithAuth(
        `/api/search?${params}`,
      );
      const data = await readJsonSafe(res);
      if (!isFreshRequest()) return;
      if (!res.ok) throw new Error(toChineseErrorMessage((data as { error?: unknown }).error, "搜索失败，请重试"));
      const items = Array.isArray((data as { items?: unknown }).items) ? (data as { items: FileItem[] }).items : [];
      setSearchResults((previous) => cursor
        ? Array.from(new Map([...previous, ...items].map((item) => [item.key, item])).values())
        : items);
      const nextCursor = (data as { cursor?: unknown }).cursor;
      setSearchCursor(typeof nextCursor === "string" && nextCursor ? nextCursor : null);
    } catch (error) {
      if (isFreshRequest()) setSearchError(toChineseErrorMessage(error, "搜索失败，请重试"));
    } finally {
      if (isFreshRequest()) {
        setSearchLoading(false);
        setSearchMoreLoading(false);
        searchMorePendingRef.current = false;
      }
    }
  };

  useEffect(() => {
    if (selectedBucket) {
      fetchCurrentFileSpace(selectedBucket, path, { space: fileSpace }).catch(() => {});
      const pendingLocate = messageLocateTargetRef.current;
      const locatingHere = pendingLocate
        && pendingLocate.bucketId === selectedBucket
        && pendingLocate.path.join("/") === path.join("/")
        && fileSpace === "files";
      if (locatingHere) {
        setSelectedItem(pendingLocate.target);
        setSelectedKeys(new Set([pendingLocate.target.key]));
        messageLocateTargetRef.current = null;
      } else {
        setSelectedItem(null);
        setSelectedKeys(new Set());
      }
    }
  }, [selectedBucket, path, auth, fileSpace]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAuditLogQueryKeyword(auditLogKeyword.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [auditLogKeyword]);

  useEffect(() => {
    if (!auditLogOpen || !canViewAuditLog) return;
    fetchAuditLogs().catch(() => {});
  }, [auditLogOpen, canViewAuditLog, selectedBucket, auditLogQueryKeyword, auditLogActionFilters, auditLogActorFilters, auditLogDateFrom, auditLogDateTo]);

  useEffect(() => {
    if (!auditLogOpen || !canViewAuditLog || !canReadTeamMembers || teamMembers.length > 0 || teamMembersLoading) return;
    void fetchTeamMembers();
  }, [auditLogOpen, canViewAuditLog, canReadTeamMembers, teamMembers.length, teamMembersLoading]);

  useEffect(() => {
    if (!messageMemberSearchOpen) return;
    const closeSearchWhenOutside = (event: PointerEvent) => {
      if (messageMemberSearchRef.current?.contains(event.target as Node)) return;
      setMessageMemberSearchOpen(false);
      setMessageMemberSearch("");
    };
    document.addEventListener("pointerdown", closeSearchWhenOutside);
    return () => document.removeEventListener("pointerdown", closeSearchWhenOutside);
  }, [messageMemberSearchOpen]);

  useEffect(() => {
    if (!messagesPageOpen || !selectedMessagePeerId) return;
    const closeConversationWhenOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || messageConversationPanelRef.current?.contains(target)) return;
      setSelectedMessagePeerId("");
      setMessageMobileConversationOpen(false);
      setMessageUnreadBoundary(null);
      setMessageQuoteTarget(null);
      setMessageContextMenu(null);
      setMessageDateRangeOpen(false);
      setMessageShowJumpToBottom(false);
    };
    document.addEventListener("pointerdown", closeConversationWhenOutside);
    return () => document.removeEventListener("pointerdown", closeConversationWhenOutside);
  }, [messagesPageOpen, selectedMessagePeerId]);

  useEffect(() => {
    if (!auth) return;
    const syncMessagesAndRequests = (silent: boolean) => {
      void fetchMessages({ silent });
      if (messagesPageOpen) void fetchPermissionRequests({ silent: true });
    };
    syncMessagesAndRequests(!messagesPageOpen);
    const poll = window.setInterval(() => syncMessagesAndRequests(true), 30_000);
    const refreshWhenActive = () => {
      if (document.visibilityState === "visible") syncMessagesAndRequests(true);
    };
    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
    };
  }, [messagesPageOpen, auth?.accessToken]);

  useEffect(() => {
    if (!messagesPageOpen) return;
    setMessageSyncClock(Date.now());
    const timer = window.setInterval(() => setMessageSyncClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [messagesPageOpen]);

  useEffect(() => {
    if (!messagesPageOpen || !selectedMessagePeerId) return;
    if (isMobile && !messageMobileConversationOpen) return;
    void markMessageConversationRead(selectedMessagePeerId);
  }, [messagesPageOpen, selectedMessagePeerId, messages.length, isMobile, messageMobileConversationOpen]);

  useEffect(() => {
    if (!messageQuoteHighlightId) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`message-row-${messageQuoteHighlightId}`);
      if (!target) {
        setMessageQuoteHighlightId(null);
        setToast("未找到原消息，记录可能已被销毁");
        return;
      }
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const timer = window.setTimeout(() => setMessageQuoteHighlightId(null), 1800);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [messageQuoteHighlightId, messageDateFrom, messageDateTo]);

  useEffect(() => {
    if (!messagesPageOpen || !selectedMessagePeerId) return;
    if (isMobile && !messageMobileConversationOpen) return;
    const peerChanged = messageRenderedPeerRef.current !== selectedMessagePeerId;
    if (peerChanged) {
      messageRenderedPeerRef.current = selectedMessagePeerId;
      messageNearBottomRef.current = true;
      setMessageShowJumpToBottom(false);
    }
    if (selectedMessagePeerId === "system") {
      if (peerChanged) messageListRef.current?.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    if (peerChanged || messageNearBottomRef.current) {
      messageListEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
      setMessageShowJumpToBottom(false);
    } else {
      setMessageShowJumpToBottom(true);
    }
  }, [messagesPageOpen, selectedMessagePeerId, messages.length, isMobile, messageMobileConversationOpen]);

  useEffect(() => {
    if (!objectPropertiesTarget || objectPropertiesTab !== "activity") return;
    fetchObjectActivityLogs(objectPropertiesTarget).catch(() => {});
  }, [objectPropertiesTarget?.key, objectPropertiesTab, selectedBucket]);

  useEffect(() => {
    const requestSeq = ++searchRequestSeqRef.current;
    searchMorePendingRef.current = false;
    setSearchMoreLoading(false);
    setSearchError(null);
    setSearchResults([]);
    setSearchCursor(null);
    if (!selectedBucket || fileSpace !== "files") {
      setSearchLoading(false);
      return;
    }
    const term = searchTerm.trim();
    if (!term) {
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    const t = setTimeout(() => {
      void runGlobalSearch(selectedBucket, term, requestSeq);
    }, 250);
    return () => {
      clearTimeout(t);
      searchRequestSeqRef.current += 1;
    };
  }, [searchTerm, selectedBucket, auth, fileSpace]);

  const persistLinkConfigMap = (next: LinkConfigMap) => {
    setLinkConfigMap(next);
    localStorage.setItem("r2_link_config_v1", JSON.stringify(next));
  };

  const upsertS3BucketNameCheck = (bucketId: string, rec: S3BucketNameCheck) => {
    setS3BucketNameCheckMap((prev) => {
      const next = { ...prev, [bucketId]: rec };
      localStorage.setItem("r2_s3_bucket_check_v1", JSON.stringify(next));
      return next;
    });
  };

  const setTransferModeOverride = (bucketId: string, mode: TransferModeOverride) => {
    setTransferModeOverrideMap((prev) => {
      const next = { ...prev, [bucketId]: mode };
      localStorage.setItem("r2_transfer_mode_override_v1", JSON.stringify(next));
      return next;
    });
  };

  const getTransferModeOverride = (bucketId: string) => {
    return (transferModeOverrideMap[bucketId] ?? "auto") as TransferModeOverride;
  };

  const getLinkConfig = (bucketName: string | null): LinkConfig => {
    if (!bucketName) return {};
    return linkConfigMap[bucketName] ?? {};
  };

  const getS3BucketNameCheck = (bucketId: string | null) => {
    if (!bucketId) return null;
    const cfg = getLinkConfig(bucketId);
    const bucketName = (cfg.s3BucketName ?? "").trim();
    if (!bucketName) return null;
    const rec = s3BucketNameCheckMap[bucketId];
    if (!rec) return null;
    if (rec.bucketName !== bucketName) return null;
    return rec;
  };

  const getS3BucketNameOverride = (bucketId: string) => {
    const cfg = getLinkConfig(bucketId);
    const bucketName = (cfg.s3BucketName ?? "").trim();
    if (!bucketName) return "";
    const rec = getS3BucketNameCheck(bucketId);
    if (rec && rec.ok === false) return "";
    return bucketName;
  };

  const normalizeBaseUrl = (raw?: string) => {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return withProto.endsWith("/") ? withProto : `${withProto}/`;
  };

  const buildObjectUrl = (baseUrl: string | undefined, key: string) => {
    if (!baseUrl) return null;
    return baseUrl + key.split("/").map(encodeURIComponent).join("/");
  };

	  const getFileExt = (name: string) => {
	    return getNameExtension(name);
	  };

  const applyRecycleFilters = (
    items: FileItem[],
    filters = recycleFiltersRef.current,
  ) => {
    const term = searchTerm.trim().toLowerCase();
    const typeSet = new Set(filters.types.map((value) => value.trim()).filter(Boolean));
    const actorSet = new Set(filters.actors.map((value) => value.trim()).filter(Boolean));
    const fromTs = filters.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00`) : NaN;
    const toTs = filters.dateTo ? Date.parse(`${filters.dateTo}T23:59:59`) : NaN;
    const textCmp = (a: string, b: string) => a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });

    return items
      .filter((item) => item.trashId)
      .filter((item) => {
        const typeLabel = getFileTypeLabel(item).trim();
        const actorLabel = (item.deletedBy || item.deletedByEmail || "").trim();
        if (typeSet.size > 0 && !typeSet.has(typeLabel)) return false;
        if (actorSet.size > 0 && !actorSet.has(actorLabel)) return false;
        if (term) {
          const haystack = [
            item.name,
            item.key,
            item.originalPath ?? "",
            actorLabel,
            typeLabel,
          ].join(" ").toLowerCase();
          if (!haystack.includes(term)) return false;
        }
        const deletedTs = Date.parse(item.deletedAt ?? "");
        if (Number.isFinite(fromTs) && (!Number.isFinite(deletedTs) || deletedTs < fromTs)) return false;
        if (Number.isFinite(toTs) && (!Number.isFinite(deletedTs) || deletedTs > toTs)) return false;
        return true;
      })
      .sort((a, b) => {
        const at = Date.parse(a.deletedAt ?? "");
        const bt = Date.parse(b.deletedAt ?? "");
        const aTime = Number.isFinite(at) ? at : -1;
        const bTime = Number.isFinite(bt) ? bt : -1;
        if (aTime !== bTime) return bTime - aTime;
        return textCmp(a.name, b.name);
      });
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setToast({ kind: "success", message: "已复制到剪贴板" });
      return;
    } catch {
      let textarea: HTMLTextAreaElement | null = null;
      try {
        textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const copied = document.execCommand("copy");
        if (!copied) throw new Error("复制命令未执行成功");
        setToast({ kind: "success", message: "已复制到剪贴板" });
      } catch {
        setToast({ kind: "error", message: "复制失败，请手动复制" });
      } finally {
        textarea?.remove();
      }
    }
  };

  const buildShareUrl = (share: Pick<ShareRecord, "shareCode"> & { shareUrl?: string }) => {
    if (share.shareUrl) return share.shareUrl;
    if (typeof window !== "undefined") return `${window.location.origin}/s/${encodeURIComponent(share.shareCode)}`;
    return `/s/${encodeURIComponent(share.shareCode)}`;
  };

  const buildShareQrImageUrl = (url: string) =>
    `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=8&data=${encodeURIComponent(url)}`;

  const findShareTarget = () => {
    if (selectedItem) return selectedItem;
    const keys = Array.from(selectedKeys);
    if (keys.length !== 1) return null;
    return filteredFiles.find((item) => item.key === keys[0]) ?? null;
  };

  const openShareCreateDialog = () => {
    if (fileSpace === "trash") {
      setToast("回收站内文件不可分享");
      return;
    }
    if (!canManageShare) {
      setToast("当前身份没有创建分享权限");
      return;
    }
    if (!selectedBucket) return;
    const target = findShareTarget();
    if (!target) {
      setToast("请先选择一个文件或文件夹再分享");
      return;
    }
    if (isItemShareBlockedByFolderLock(target)) {
      setToast("加密目录内不可分享");
      return;
    }
    setShareTarget(target);
    setShareTargets([target]);
    setShareExpireDays(7);
    setSharePasscodeEnabled(false);
    setSharePasscode("");
    setSharePasscodeVisible(false);
    setShareNote("");
    setShareResult(null);
    setShareResults([]);
    setShareCreateOpen(true);
  };

  const fetchShareRecords = async () => {
    if (!auth) return;
    if (!canManageShare) return;
    try {
      setShareListLoading(true);
      const res = await fetchWithAuth("/api/shares");
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取分享列表失败"));
      const records = Array.isArray((data as { shares?: unknown }).shares) ? ((data as { shares: ShareRecord[] }).shares ?? []) : [];
      setShareRecords(records);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "读取分享列表失败，请稍后重试。"));
    } finally {
      setShareListLoading(false);
    }
  };

  const openSystemSettings = (tab: SystemSettingsTab = "general") => {
    if (tab === "preview" && !canConfigurePreviewSource) return;
    setAuditLogOpen(false);
    setMessagesPageOpen(false);
    setShareManagePageOpen(false);
    setSelectedItem(null);
    setSelectedKeys(new Set());
    setObjectPropertiesTarget(null);
    setAccountMenuOpen(false);
    setMobileAccountDrawerOpen(false);
    setMobileNavOpen(false);
    setSystemSettingsTab(tab);
  };

  const openShareManageDialog = () => {
    if (!canManageShare) {
      setToast("当前身份没有分享管理权限");
      return;
    }
    if (isMobile) setMobileNavOpen(false);
    setSystemSettingsTab(null);
    setAuditLogOpen(false);
    setMessagesPageOpen(false);
    setShareManagePageOpen(true);
    setSelectedItem(null);
    setSelectedKeys(new Set());
    setObjectPropertiesTarget(null);
    void fetchShareRecords();
  };

  const fetchMessages = async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!auth || messagesLoadingRef.current) return;
    messagesLoadingRef.current = true;
    if (!silent) setMessagesLoading(true);
    try {
      const res = await fetchWithAuth(`/api/messages?_=${Date.now()}`, { cache: "no-store" });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取消息失败"));
      const serverMessages = Array.isArray((data as { messages?: unknown }).messages) ? (data as { messages: TeamMessage[] }).messages : [];
      setMessages((current) => {
        const pending = current.filter((message) => message.deliveryState === "sending" || message.deliveryState === "failed");
        const serverIds = new Set(serverMessages.map((message) => message.id));
        return [...serverMessages, ...pending.filter((message) => !serverIds.has(message.id))]
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      });
      setMessageMembers(Array.isArray((data as { members?: unknown }).members) ? (data as { members: MessageMember[] }).members : []);
      setMessagesLastSyncedAt(String((data as { serverTime?: unknown }).serverTime || new Date().toISOString()));
      setMessagesError(null);
    } catch (error) {
      if (!silent) setMessagesError(toChineseErrorMessage(error, "读取消息失败，请稍后重试。"));
    } finally {
      messagesLoadingRef.current = false;
      if (!silent) setMessagesLoading(false);
    }
  };

  const markMessageConversationRead = async (peerId: string) => {
    if (!auth) return;
    const system = peerId === "system";
    const group = peerId === "group";
    const isUnreadInConversation = (message: TeamMessage) => !message.readAt
      && message.recipientUserId === meInfo?.profile.userId
      && (system
        ? message.kind === "system"
        : group
          ? Boolean(message.isGroup)
          : message.kind === "direct" && !message.isGroup && message.senderUserId === peerId);
    const firstUnread = messages.find(isUnreadInConversation);
    if (firstUnread && messageUnreadBoundary?.peerId !== peerId) {
      setMessageUnreadBoundary({ peerId, messageId: firstUnread.id });
    }
    const markedMessageIds = new Set(messages.filter(isUnreadInConversation).map((message) => message.id));
    setMessages((current) => current.map((message) => {
      const matches = isUnreadInConversation(message);
      return matches ? { ...message, readAt: new Date().toISOString() } : message;
    }));
    try {
      const response = await fetchWithAuth("/api/messages", {
        method: "PATCH",
        body: JSON.stringify(system ? { system: true } : group ? { group: true } : { peerUserId: peerId }),
      });
      if (!response.ok) throw new Error("同步消息已读状态失败");
    } catch {
      setMessages((current) => current.map((message) => markedMessageIds.has(message.id) ? { ...message, readAt: null } : message));
      setMessagesError("消息已读状态同步失败，请检查网络后重试。");
    }
  };

  const openMessagesPageAt = (peerId: "" | "system", systemFilter: "pending" | "processed" = "pending") => {
    if (isMobile) setMobileNavOpen(false);
    setSystemSettingsTab(null);
    setAuditLogOpen(false);
    setShareManagePageOpen(false);
    setMessagesPageOpen(true);
    setMessageMobileConversationOpen(isMobile && Boolean(peerId));
    setSelectedMessagePeerId(peerId);
    if (peerId === "system") setMessageSystemFilter(systemFilter);
    setMessageQuoteTarget(null);
    setMessageContextMenu(null);
    setMessageDateRangeOpen(false);
    if (peerId === "system") {
      setMessageDateFrom("");
      setMessageDateTo("");
    }
    setSelectedItem(null);
    setSelectedKeys(new Set());
    setObjectPropertiesTarget(null);
    setRequestRecordsHydrated(false);
    setMessageUnreadBoundary(null);
    messageRenderedPeerRef.current = "";
    messageNearBottomRef.current = true;
    setMessageShowJumpToBottom(false);
    void fetchMessages();
    void fetchPermissionRequests({ silent: true });
  };

  const openMessagesPage = () => openMessagesPageAt("");

  const openPermissionReviewMessages = () => {
    setAccountMenuOpen(false);
    setMobileAccountDrawerOpen(false);
    setAccountCenterOpen(false);
    openMessagesPageAt("system", "pending");
  };

  const handleMessageListScroll = () => {
    const element = messageListRef.current;
    if (!element || selectedMessagePeerId === "system") return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight <= 96;
    messageNearBottomRef.current = nearBottom;
    setMessageShowJumpToBottom(!nearBottom);
  };

  const scrollMessageListToBottom = (behavior: ScrollBehavior = "smooth") => {
    messageNearBottomRef.current = true;
    setMessageShowJumpToBottom(false);
    messageListEndRef.current?.scrollIntoView({ behavior, block: "end" });
  };

  const loadMessageFilePicker = async (nextPath: string[], bucketId = messageFilePickerBucketId || selectedBucket) => {
    if (!bucketId) return;
    setMessageFilePickerLoading(true);
    try {
      const prefix = nextPath.length ? `${nextPath.join("/")}/` : "";
      const res = await fetchWithAuth(`/api/files?bucket=${encodeURIComponent(bucketId)}&prefix=${encodeURIComponent(prefix)}`);
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "读取文件列表失败"));
      const items = Array.isArray((data as { items?: unknown }).items)
        ? ((data as { items: FileItem[] }).items ?? [])
        : [];
      setMessageFilePickerPath(nextPath);
      setMessageFilePickerItems(items);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "读取全部文件失败，请稍后重试。"));
    } finally {
      setMessageFilePickerLoading(false);
    }
  };

  const openMessageFilePicker = () => {
    if (!selectedBucket) {
      setToast("请先选择存储桶，再从全部文件中选择要发送的文件");
      return;
    }
    setMessageFilePickerBucketId(selectedBucket);
    setMessageFilePickerPath([]);
    setMessageFilePickerItems([]);
    setMessageFilePickerSelected({});
    setMessageFilePickerSearch("");
    setMessageFilePickerOpen(true);
    void loadMessageFilePicker([], selectedBucket);
  };

  const toggleMessageFilePickerItem = (item: FileItem) => {
    const attachment: MessageFileAttachment = {
      bucketId: messageFilePickerBucketId,
      key: item.key,
      name: item.name,
      itemType: item.type,
      size: item.size,
      storageKey: item.storageKey,
    };
    setMessageFilePickerSelected((current) => {
      const next = { ...current };
      if (next[item.key]) {
        delete next[item.key];
      } else if (Object.keys(next).length < 20) {
        next[item.key] = attachment;
      } else {
        setToast("单次最多选择 20 个文件或文件夹");
      }
      return next;
    });
  };

  const sendMessage = async (attachments: MessageFileAttachment[] = []) => {
    const body = messageDraft.trim();
    if ((!body && attachments.length === 0) || selectedMessagePeerId === "system" || messageSending) return;
    const isGroup = selectedMessagePeerId === "group";
    const createdAt = new Date().toISOString();
    const quotePayload = messageQuoteTarget ? {
      messageId: messageQuoteTarget.id,
      sender: messageQuoteTarget.senderUserId === meInfo?.profile.userId
        ? displayName
        : messageMembers.find((member) => member.userId === messageQuoteTarget.senderUserId)?.displayName || "成员",
      text: messageQuoteTarget.attachment ? undefined : parseMessageQuote(messageQuoteTarget.body).body.trim().replace(/\s+/g, " ").slice(0, 280),
      attachment: messageQuoteTarget.attachment || undefined,
    } satisfies MessageQuotePayload : null;
    const bodyToSend = body && quotePayload ? serializeMessageQuote(quotePayload, body) : body;
    const payloads: Array<{ body: string; attachment?: MessageFileAttachment }> = [
      ...(bodyToSend ? [{ body: bodyToSend }] : []),
      ...attachments.map((attachment) => ({ body: "", attachment })),
    ];
    const optimistic = payloads.map((payload, index): TeamMessage => ({
      id: `pending-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      teamId: meInfo?.team.id || "",
      senderUserId: meInfo?.profile.userId || null,
      recipientUserId: isGroup ? (meInfo?.profile.userId || "") : selectedMessagePeerId,
      kind: "direct",
      body: payload.body,
      attachment: payload.attachment,
      isGroup,
      readAt: isGroup ? createdAt : null,
      createdAt,
      deliveryState: "sending",
    }));
    const tempIds = new Set(optimistic.map((message) => message.id));
    setMessages((current) => [...current, ...optimistic]);
    setMessageDraft("");
    setMessageQuoteTarget(null);
    setMessageSending(true);
    window.setTimeout(() => messageListEndRef.current?.scrollIntoView({ behavior: "smooth" }), 0);
    try {
      const res = await fetchWithAuth("/api/messages", {
        method: "POST",
        body: JSON.stringify({
          recipientUserId: isGroup ? undefined : selectedMessagePeerId,
          group: isGroup,
          body: bodyToSend,
          attachments,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "发送消息失败"));
      const created = Array.isArray((data as { messages?: unknown }).messages)
        ? (data as { messages: TeamMessage[] }).messages
        : [];
      setMessages((current) => [
        ...current.filter((message) => !tempIds.has(message.id)),
        ...created.map((message) => ({ ...message, deliveryState: "sent" as const })),
      ].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)));
      if (attachments.length > 0) {
        setMessageFilePickerOpen(false);
        setMessageFilePickerSelected({});
      }
      window.setTimeout(() => messageListEndRef.current?.scrollIntoView({ behavior: "smooth" }), 0);
    } catch (error) {
      setMessages((current) => current.map((message) => tempIds.has(message.id) ? { ...message, deliveryState: "failed" } : message));
      if (body) {
        setMessageDraft(body);
        if (messageQuoteTarget) setMessageQuoteTarget(messageQuoteTarget);
      }
      setToast(toChineseErrorMessage(error, "发送消息失败，请稍后重试。"));
    } finally {
      setMessageSending(false);
    }
  };

  const openMessageClearDialog = () => {
    setMessageClearMode(messageDateFrom && messageDateTo ? "range" : "all");
    setMessageClearFrom(messageDateFrom);
    setMessageClearTo(messageDateTo);
    setMessageClearOpen(true);
  };

  const clearMessageConversation = async () => {
    if (messageClearSubmitting) return;
    let dateFrom: string | undefined;
    let dateTo: string | undefined;
    if (messageClearMode === "range") {
      if (!messageClearFrom || !messageClearTo) {
        setToast("请选择完整的开始日期和结束日期");
        return;
      }
      const from = new Date(`${messageClearFrom}T00:00:00`);
      const toExclusive = new Date(`${messageClearTo}T00:00:00`);
      toExclusive.setDate(toExclusive.getDate() + 1);
      if (Number.isNaN(from.getTime()) || Number.isNaN(toExclusive.getTime()) || from >= toExclusive) {
        setToast("销毁日期范围无效，请重新选择");
        return;
      }
      dateFrom = from.toISOString();
      dateTo = toExclusive.toISOString();
    }
    setMessageClearSubmitting(true);
    try {
      const system = selectedMessagePeerId === "system";
      const group = selectedMessagePeerId === "group";
      const res = await fetchWithAuth("/api/messages", {
        method: "DELETE",
        body: JSON.stringify({
          system,
          group,
          peerUserId: system || group ? undefined : selectedMessagePeerId,
          clearAll: messageClearMode === "all",
          dateFrom,
          dateTo,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "销毁聊天记录失败"));
      const deletedCount = Number((data as { deletedCount?: unknown }).deletedCount ?? 0);
      setMessageClearOpen(false);
      setMessageUnreadBoundary(null);
      setMessageDateFrom("");
      setMessageDateTo("");
      await fetchMessages({ silent: true });
      setToast(deletedCount > 0 ? `已从数据库销毁 ${deletedCount} 条聊天记录` : "所选范围内没有可销毁的聊天记录");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "销毁聊天记录失败，请稍后重试。"));
    } finally {
      setMessageClearSubmitting(false);
    }
  };

  const openMessageContextMenu = (event: React.MouseEvent, message: TeamMessage) => {
    if (message.kind !== "direct" || (!message.attachment && !message.body.trim())) return;
    event.preventDefault();
    event.stopPropagation();
    setMessageContextMenu({ message, x: event.clientX, y: event.clientY });
  };

  const quoteMessage = (message: TeamMessage) => {
    setMessageQuoteTarget(message);
    setMessageContextMenu(null);
    window.setTimeout(() => messageDraftRef.current?.focus(), 0);
  };

  const forwardTextMessage = async (peerId: string) => {
    if (!messageForwardTarget || messageForwardSending) return;
    const isGroup = peerId === "group";
    const forwardedBody = `【转发】\n${parseMessageQuote(messageForwardTarget.body).body.trim()}`.slice(0, 2000);
    setMessageForwardSending(true);
    try {
      const res = await fetchWithAuth("/api/messages", {
        method: "POST",
        body: JSON.stringify({
          recipientUserId: isGroup ? undefined : peerId,
          group: isGroup,
          body: forwardedBody,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "转发消息失败"));
      setMessageForwardTarget(null);
      setToast("消息已转发");
      await fetchMessages({ silent: true });
    } catch (error) {
      setToast(toChineseErrorMessage(error, "转发消息失败，请稍后重试。"));
    } finally {
      setMessageForwardSending(false);
    }
  };

  const openTeamMemberViewerDialog = () => {
    if (!canReadTeamMembers) {
      setToast("当前身份没有查看团队成员的权限");
      return;
    }
    if (isMobile) setMobileNavOpen(false);
    setAccountCenterOpen(false);
    setTeamMemberViewerOpen(true);
    void fetchTeamMembers();
  };

  const normalizeSharePasscodeInput = (raw: string) =>
    String(raw ?? "")
      .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .replace(/\u3000/g, " ")
      .trim();

  const submitShareCreate = async () => {
    if (!selectedBucket || !shareTarget) return;
    const passcode = normalizeSharePasscodeInput(sharePasscode);
    if (sharePasscodeEnabled) {
      if (!passcode) {
        setToast("请输入提取码");
        return;
      }
      if (!/^[A-Za-z0-9]{4,16}$/.test(passcode)) {
        setToast("提取码仅支持 4-16 位字母或数字");
        return;
      }
    }

    try {
      setShareSubmitting(true);
      const targets = shareTargets.length > 0 ? shareTargets : [shareTarget];
      const res = await fetchWithAuth("/api/shares", {
        method: "POST",
        body: JSON.stringify({
          bucketId: selectedBucket,
          itemType: targets[0].type,
          itemKey: targets[0].key,
          itemName: targets[0].name,
          items: targets.length > 1
            ? targets.map((target) => ({ type: target.type, key: target.key, name: target.name }))
            : undefined,
          expireDays: shareExpireDays,
          passcode: sharePasscodeEnabled ? passcode : "",
          note: shareNote.trim(),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !(data as { share?: unknown }).share) {
        throw new Error(String((data as { error?: unknown }).error ?? "创建分享失败"));
      }
      const created = (data as { share: ShareRecord }).share;
      setShareResult(created);
      setShareResults([created]);
      setShareRecords((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      setToast(targets.length > 1 ? "已创建集合分享链接" : "分享已创建");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "创建分享失败，请稍后重试。"));
    } finally {
      setShareSubmitting(false);
    }
  };

  const copyShareLink = async (share: ShareRecord) => {
    await copyToClipboard(buildShareUrl(share));
  };

  const copyShareLinks = async (shares: ShareRecord[]) => {
    await copyToClipboard(shares.map((share) => buildShareUrl(share)).join("\n"));
  };

  const previewShareQr = (share: ShareRecord) => {
    const url = buildShareUrl(share);
    setShareQrPreviewUrl(url);
    setShareQrOpen(true);
  };

  const saveShareQrImage = async (shareUrl: string, shareCode = "") => {
    if (typeof window === "undefined" || !shareUrl) return;
    setShareQrSaving(true);
    try {
      const isMobileDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const qrImageUrl = buildShareQrImageUrl(shareUrl);
      const res = await fetch(qrImageUrl);
      if (!res.ok) throw new Error("二维码图片生成失败");
      const blob = await res.blob();
      const safeCode = (shareCode || "share").replace(/[^A-Za-z0-9_-]/g, "");
      const fileName = `r2-share-qr-${safeCode || "image"}.png`;

      if (isMobileDevice && typeof navigator.share === "function" && typeof File !== "undefined") {
        const file = new File([blob], fileName, { type: blob.type || "image/png" });
        const canShareFiles = typeof navigator.canShare === "function" ? navigator.canShare({ files: [file] }) : true;
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: "分享二维码",
            text: "请保存此二维码图片",
          });
          setToast({ kind: "success", message: "二维码的系统分享操作已完成" });
          return;
        }
      }

      type SaveFilePickerWindow = Window & {
        showSaveFilePicker?: (options?: {
          suggestedName?: string;
          types?: Array<{ description: string; accept: Record<string, string[]> }>;
        }) => Promise<{
          createWritable: () => Promise<{
            write: (data: Blob) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }>;
      };

      const showSaveFilePicker = (window as SaveFilePickerWindow).showSaveFilePicker;
      if (!isMobileDevice && typeof showSaveFilePicker === "function") {
        const handle = await showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: "PNG 图片", accept: { "image/png": [".png"] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        setToast("二维码图片已保存");
        return;
      }

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      setToast({
        kind: "success",
        message: isMobileDevice ? "二维码图片已开始下载，请在浏览器下载记录中查看" : "二维码图片已开始下载",
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setToast(toChineseErrorMessage(error, "保存二维码失败，请稍后重试。"));
    } finally {
      setShareQrSaving(false);
    }
  };

  const stopShare = async (share: ShareRecord) => {
    if (shareStoppingId) return;
    try {
      setShareStoppingId(share.id);
      const res = await fetchWithAuth(`/api/shares/${encodeURIComponent(share.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "stop" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "停止分享失败"));
      setShareRecords((prev) =>
        prev.map((item) => (item.id === share.id ? { ...item, isActive: false, status: "stopped", updatedAt: new Date().toISOString() } : item)),
      );
      setToast("已停止分享");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "停止分享失败，请稍后重试。"));
    } finally {
      setShareStoppingId(null);
    }
  };

  const openShareEditDialog = (share: ShareRecord) => {
    setExpandedShareCollectionIds((prev) => {
      const next = new Set(prev);
      next.delete(share.id);
      return next;
    });
    setShareEditTarget(share);
    setShareEditExtendDays(null);
    setShareEditPasscode("");
    setShareEditPasscodeVisible(false);
  };

  const saveShareEdits = async () => {
    if (!shareEditTarget || shareEditSaving) return;
    const passcode = normalizeSharePasscodeInput(shareEditPasscode);
    if (passcode && !/^[A-Za-z0-9]{4,16}$/.test(passcode)) {
      setToast("分享密码仅支持 4-16 位字母或数字");
      return;
    }
    if (shareEditExtendDays === null && !passcode) {
      setToast("请选择延长时间或输入新的分享密码");
      return;
    }
    try {
      setShareEditSaving(true);
      const res = await fetchWithAuth(`/api/shares/${encodeURIComponent(shareEditTarget.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "update",
          ...(shareEditExtendDays !== null ? { extendDays: shareEditExtendDays } : {}),
          ...(passcode ? { passcode } : {}),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !(data as { share?: unknown }).share) {
        throw new Error(String((data as { error?: unknown }).error ?? "更新分享失败"));
      }
      const updated = (data as { share: ShareRecord }).share;
      setShareRecords((current) => current.map((share) => share.id === updated.id ? {
        ...share,
        ...updated,
        createdByName: updated.createdByName || share.createdByName,
      } : share));
      setShareEditTarget((current) => current ? { ...current, ...updated, createdByName: updated.createdByName || current.createdByName } : null);
      setShareEditExtendDays(null);
      setShareEditPasscode("");
      setToast("分享设置已更新");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "更新分享失败，请稍后重试。"));
    } finally {
      setShareEditSaving(false);
    }
  };

  const cleanupStoppedSharesNow = async () => {
    const confirmed = await openConfirmDialog({
      title: "清理已停止分享",
      description: "确认永久删除全部已停止分享的数据库记录吗？该操作无法恢复。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!confirmed) return;
    try {
      setShareCleanupLoading(true);
      const res = await fetchWithAuth("/api/shares", {
        method: "PATCH",
        body: JSON.stringify({ action: "cleanup_stopped_now" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "立即清理失败"));
      const removedRaw = (data as { removed?: unknown }).removed;
      const removed = Number.isFinite(Number(removedRaw)) ? Number(removedRaw) : 0;
      setShareRecords((prev) => prev.filter((item) => item.status !== "stopped"));
      setToast(removed > 0
        ? { kind: "success", message: `已清理 ${removed} 条已停止分享` }
        : { kind: "info", message: "没有可清理的已停止分享" });
    } catch (error) {
      setToast(toChineseErrorMessage(error, "立即清理失败，请稍后重试。"));
    } finally {
      setShareCleanupLoading(false);
    }
  };

  const cleanupExpiredSharesNow = async () => {
    const confirmed = await openConfirmDialog({
      title: "清理已过期分享",
      description: "确认永久删除全部已过期分享的数据库记录吗？该操作无法恢复。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!confirmed) return;
    try {
      setShareCleanupLoading(true);
      const res = await fetchWithAuth("/api/shares", {
        method: "PATCH",
        body: JSON.stringify({ action: "cleanup_expired_now" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "立即清理失败"));
      const removedRaw = (data as { removed?: unknown }).removed;
      const removed = Number.isFinite(Number(removedRaw)) ? Number(removedRaw) : 0;
      setShareRecords((prev) => prev.filter((item) => item.status !== "expired"));
      setToast(removed > 0
        ? { kind: "success", message: `已清理 ${removed} 条已过期分享` }
        : { kind: "info", message: "没有可清理的已过期分享" });
    } catch (error) {
      setToast(toChineseErrorMessage(error, "立即清理失败，请稍后重试。"));
    } finally {
      setShareCleanupLoading(false);
    }
  };

  const applyFileSort = (key: FileSortKey, direction: FileSortDirection) => {
    setFileSortKey(key);
    setFileSortDirection(direction);
  };

  const toggleFileSortByKey = (key: FileSortKey) => {
    if (fileSortKey === key) {
      setFileSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setFileSortKey(key);
    setFileSortDirection(key === "time" ? "desc" : "asc");
  };

  const openFolderUnlockPrompt = (target: {
    bucketId: string;
    prefix: string;
    folderName?: string;
    hint?: string;
    protectionMode?: FolderAccessMode;
    nextAction: "enter" | "refresh" | "move_tree";
  }) => {
    setFolderUnlockTarget(target);
    setFolderUnlockPasscode("");
    setShowFolderUnlockPasscode(false);
    setFolderUnlockOpen(true);
  };

  // --- 操作逻辑 ---
  const handleEnterFolder = (folderName: string) => {
    if (fileSpace === "trash") return;
    setPath([...path, folderName]);
    setSearchTerm("");
  };

  const openFavoriteFolder = (item: FileItem) => {
    const nextPath = item.key.replace(/\/$/, "").split("/").filter(Boolean);
    if (!nextPath.length) return;
    setPath(nextPath);
    setSearchTerm("");
    setSearchResults([]);
    setSearchCursor(null);
    setSelectedItem(null);
    setSelectedKeys(new Set());
    setFileContextMenu(null);
  };

  const attemptEnterFolder = (item: FileItem) => {
    if (item.type !== "folder") return;
    if (!selectedBucket) return;
    if (item.access === "deny_visible" || item.access === "deny_hidden") {
      setToast("你没有访问此文件夹的权限");
      return;
    }
    if (item.access === "password_required" || (item.locked && !item.unlocked && !item.access)) {
      openFolderUnlockPrompt({
        bucketId: selectedBucket,
        prefix: item.key,
        folderName: item.name,
        protectionMode: item.protectionMode,
        nextAction: "enter",
      });
      return;
    }
    if (fileSpace === "favorites") {
      openFavoriteFolder(item);
      return;
    }
    handleEnterFolder(item.name);
  };

  const submitFolderUnlock = async () => {
    if (!folderUnlockTarget) return;
    const passcode = folderUnlockPasscode;
    if (!passcode) {
      setToast("请输入加密密码");
      return;
    }
    try {
      setFolderUnlockSubmitting(true);
      const res = await fetchWithAuth("/api/folder-locks", {
        method: "POST",
        body: JSON.stringify({
          action: "unlock",
          bucketId: folderUnlockTarget.bucketId,
          prefix: folderUnlockTarget.prefix,
          passcode,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "解锁失败"));

      const target = folderUnlockTarget;
      setFolderUnlockOpen(false);
      setFolderUnlockTarget(null);
      setFolderUnlockPasscode("");
      setShowFolderUnlockPasscode(false);
      invalidateFileListCache(target.bucketId);

      if (target.nextAction === "enter" && target.folderName && selectedBucket === target.bucketId) {
        setPath(target.prefix.replace(/\/$/, "").split("/"));
        setSearchTerm("");
      } else if (target.nextAction === "refresh" && selectedBucket === target.bucketId) {
        invalidateFileListCache(target.bucketId);
        await refreshCurrentView({ silent: true });
      } else if (target.nextAction === "move_tree" && selectedBucket === target.bucketId) {
        const nodePath = target.prefix.replace(/\/$/, "").split("/").filter(Boolean);
        const nodeKey = getMoveTreeKey(nodePath);
        const parentKey = getMoveTreeKey(nodePath.slice(0, -1));
        const folderName = nodePath[nodePath.length - 1];
        setMoveBrowserPath(nodePath);
        setMoveTarget(formatMoveTargetLabel(nodePath));
        setMoveTreeExpanded((prev) => {
          const next = new Set(prev);
          for (const key of getMoveTreeAncestorKeys(nodePath)) next.add(key);
          next.add(nodeKey);
          return next;
        });
        setMoveTreeNodes((prev) => {
          const next: Record<string, MoveTreeNodeState> = {
            ...prev,
            [nodeKey]: {
              folders: [],
              loaded: false,
              loading: false,
              error: null,
              unlockRequired: false,
            },
          };
          const parent = prev[parentKey];
          if (parent) {
            next[parentKey] = {
              ...parent,
              folders: parent.folders.map((folder) =>
                folder.name === folderName ? { ...folder, access: "allow", unlocked: true } : folder,
              ),
            };
          }
          return next;
        });
      }
      setToast("文件夹已解锁");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "解锁失败，请重试。"));
    } finally {
      setFolderUnlockSubmitting(false);
    }
  };

  const handleBreadcrumbClick = (index: number) => {
    if (fileSpace === "trash") return;
    setPath(path.slice(0, index + 1));
    setSearchTerm("");
  };

  const refreshCurrentView = async (options?: { silent?: boolean }) => {
    const bucketId = selectedBucketRef.current;
    if (!bucketId) return;
    const term = searchTermRef.current.trim();
    const space = fileSpaceRef.current;
    if (space === "files" && term) {
      const requestSeq = ++searchRequestSeqRef.current;
      searchMorePendingRef.current = false;
      setSearchMoreLoading(false);
      setSearchCursor(null);
      await runGlobalSearch(bucketId, term, requestSeq);
    } else await fetchCurrentFileSpace(bucketId, pathRef.current, { force: true, silent: options?.silent, space });
  };

  const scheduleUploadListRefresh = (bucketId: string) => {
    if (selectedBucketRef.current !== bucketId || fileSpaceRef.current !== "files") return;
    // Throttle rather than debounce: a continuous upload queue must not keep
    // postponing list updates. Refresh the latest route/search, not its closure.
    if (uploadRefreshTimerRef.current) return;
    uploadRefreshTimerRef.current = setTimeout(() => {
      uploadRefreshTimerRef.current = null;
      if (fileSpaceRef.current !== "files") return;
      refreshCurrentView({ silent: true }).catch(() => {});
    }, 800);
  };

  const isItemShareBlockedByFolderLock = (item: FileItem | null) => {
    if (!item) return false;
    if (item.protectionMode) return true;
    if (item.type === "folder" && item.locked) return true;
    if (currentFolderLockContext.currentPrefixLocked && currentFolderLockContext.prefix) {
      return item.key.startsWith(currentFolderLockContext.prefix);
    }
    return false;
  };

  const selectFileItemForAction = (item: FileItem) => {
    setSelectedItem(item);
    setSelectedKeys(new Set([item.key]));
    setMobileDetailOpen(false);
  };

  const openFileContextMenu = (e: React.MouseEvent<HTMLDivElement>, item: FileItem) => {
    if (isMobile) return;
    e.preventDefault();
    e.stopPropagation();
    cancelInlineRename();
    selectFileItemForAction(item);
    const menuWidth = 200;
    const menuHeight = item.type === "folder" ? 390 : 340;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setFileContextMenu({ kind: "item", item, x, y });
  };

  const openBlankContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isMobile) return;
    e.preventDefault();
    e.stopPropagation();
    cancelInlineRename();
    setSelectedItem(null);
    const menuWidth = 200;
    const menuHeight = 248;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setFileContextMenu({ kind: "blank", x, y });
  };

  const runFileContextMenuAction = (action: () => void | Promise<void>) => {
    setFileContextMenu(null);
    void action();
  };

  const openShareCreateDialogForItem = (item: FileItem) => {
    if (fileSpace === "trash") {
      setToast("回收站内文件不可分享");
      return;
    }
    if (!canManageShare) {
      setToast("当前身份没有创建分享权限");
      return;
    }
    if (!selectedBucket) return;
    if (isItemShareBlockedByFolderLock(item)) {
      setToast("加密目录内不可分享");
      return;
    }
    selectFileItemForAction(item);
    setShareTarget(item);
    setShareTargets([item]);
    setShareExpireDays(7);
    setSharePasscodeEnabled(false);
    setSharePasscode("");
    setSharePasscodeVisible(false);
    setShareNote("");
    setShareResult(null);
    setShareResults([]);
    setShareCreateOpen(true);
  };

  const toggleFavoriteForItem = async (item: FileItem, force?: "add" | "remove") => {
    if (!selectedBucket) return;
    if (fileSpace === "trash") return;
    const shouldRemove = force === "remove" || (force !== "add" && item.isFavorite);
    try {
      setFavoriteActionLoadingKey(item.key);
      setLoading(true);
      const res = shouldRemove
        ? await fetchWithAuth(`/api/favorites?bucket=${encodeURIComponent(selectedBucket)}&key=${encodeURIComponent(item.key)}`, {
            method: "DELETE",
          })
        : await fetchWithAuth("/api/favorites", {
            method: "POST",
            body: JSON.stringify({
              bucket: selectedBucket,
              item: {
                key: item.key,
                type: item.type,
                name: item.name,
                size: item.size,
                lastModified: item.lastModified,
              },
            }),
          });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? (shouldRemove ? "取消收藏失败" : "添加收藏失败")));
      invalidateFileListCache(selectedBucket);
      await refreshCurrentView({ silent: true });
      setSelectedItem((prev) => (prev?.key === item.key ? { ...prev, isFavorite: !shouldRemove } : prev));
      setToast(shouldRemove ? "已取消收藏" : "已添加收藏");
    } catch (error) {
      setToast(toChineseErrorMessage(error, shouldRemove ? "取消收藏失败" : "添加收藏失败"));
    } finally {
      setFavoriteActionLoadingKey(null);
      setLoading(false);
    }
  };

  const toggleFavoriteFromToolbar = async () => {
    if (fileSpace === "trash") return;
    const keys = Array.from(selectedKeys);
    const target = selectedItem ?? (keys.length === 1 ? filteredFiles.find((item) => item.key === keys[0]) ?? null : null);
    if (!target) {
      setToast("请选择 1 个文件或文件夹");
      return;
    }
    await toggleFavoriteForItem(target, fileSpace === "favorites" && path.length === 0 ? "remove" : undefined);
  };

  const toggleFavoriteForSelection = async (force?: "add" | "remove") => {
    if (!selectedBucket || fileSpace === "trash") return;
    if (!hasPermission("object.read")) {
      setToast("当前身份没有收藏权限");
      return;
    }
    const targets = Array.from(selectedKeys)
      .map((key) => filteredFiles.find((item) => item.key === key))
      .filter((item): item is FileItem => Boolean(item));
    if (!targets.length && selectedItem) targets.push(selectedItem);
    if (!targets.length) return;

    const shouldRemove = force === "remove" || (force !== "add" && ((fileSpace === "favorites" && path.length === 0) || targets.every((item) => item.isFavorite)));
    try {
      setSelectionActionLoading("favorite");
      setFavoriteActionLoadingKey("selection");
      setLoading(true);
      const results = await Promise.allSettled(targets.map(async (item) => {
        const res = shouldRemove
          ? await fetchWithAuth(`/api/favorites?bucket=${encodeURIComponent(selectedBucket)}&key=${encodeURIComponent(item.key)}`, { method: "DELETE" })
          : await fetchWithAuth("/api/favorites", {
              method: "POST",
              body: JSON.stringify({
                bucket: selectedBucket,
                item: { key: item.key, type: item.type, name: item.name, size: item.size, lastModified: item.lastModified },
              }),
            });
        const data = await readJsonSafe(res);
        if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "收藏操作失败"));
      }));
      const completed = results.filter((result) => result.status === "fulfilled").length;
      if (!completed) throw new Error(shouldRemove ? "取消收藏失败" : "添加收藏失败");
      invalidateFileListCache(selectedBucket);
      await refreshCurrentView({ silent: true });
      const partial = completed < targets.length;
      setToast({
        kind: partial ? "warning" : "success",
        message: `${shouldRemove ? "已取消收藏" : "已收藏"} ${completed} 项${partial ? `，另有 ${targets.length - completed} 项未处理` : ""}`,
      });
    } catch (error) {
      setToast(toChineseErrorMessage(error, shouldRemove ? "取消收藏失败" : "添加收藏失败"));
    } finally {
      setFavoriteActionLoadingKey(null);
      setLoading(false);
      setSelectionActionLoading(null);
    }
  };

  const openShareForSelection = () => {
    const targets = Array.from(selectedKeys)
      .map((key) => filteredFiles.find((item) => item.key === key))
      .filter((item): item is FileItem => Boolean(item));
    if (!targets.length && selectedItem) targets.push(selectedItem);
    if (!targets.length) {
      setToast("请先选择文件或文件夹再分享");
      return;
    }
    if (targets.some((item) => isItemShareBlockedByFolderLock(item))) {
      setToast("选中项中包含加密目录内对象，无法分享");
      return;
    }
    setShareTarget(targets[0]);
    setShareTargets(targets);
    setShareExpireDays(7);
    setSharePasscodeEnabled(false);
    setSharePasscode("");
    setSharePasscodeVisible(false);
    setShareNote("");
    setShareResult(null);
    setShareResults([]);
    setShareCreateOpen(true);
  };

  const openDeleteForItem = (item: FileItem) => {
    if (!canDeleteObject) {
      setToast("当前身份没有删除权限");
      return;
    }
    if (!selectedBucket) return;
    selectFileItemForAction(item);
    setDeleteOpen(true);
  };

  const restoreRecycleItem = async (item: FileItem) => {
    if (!selectedBucket || !item.trashId) return;
    const actionKey = `restore:${item.trashId}`;
    try {
      setRecycleActionLoadingId(actionKey);
      setLoading(true);
      const res = await fetchWithAuth("/api/recycle", {
        method: "PATCH",
        body: JSON.stringify({ bucket: selectedBucket, id: item.trashId, action: "restore" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "恢复失败"));
      invalidateFileListCache(selectedBucket);
      await fetchRecycleItems(selectedBucket, { silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setFileContextMenu(null);
      setToast({ kind: "success", message: "已恢复到原位置" });
    } catch (error) {
      setToast({ kind: "error", message: toChineseErrorMessage(error, "恢复失败，请稍后重试") });
    } finally {
      setRecycleActionLoadingId(null);
      setLoading(false);
    }
  };

  const permanentlyDeleteRecycle = async (item: FileItem) => {
    if (!selectedBucket || !item.trashId) return;
    if (!trashCanPermanentDelete) {
      setToast("协作成员不能彻底删除文件");
      return;
    }
    const ok = await openConfirmDialog({
      title: "彻底删除",
      description: `确认彻底删除「${item.name}」吗？该操作不可恢复。`,
      confirmLabel: "彻底删除",
      danger: true,
    });
    if (!ok) return;
    const actionKey = `delete:${item.trashId}`;
    try {
      setRecycleActionLoadingId(actionKey);
      setLoading(true);
      const res = await fetchWithAuth("/api/recycle", {
        method: "PATCH",
        body: JSON.stringify({ bucket: selectedBucket, id: item.trashId, action: "permanent_delete" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "彻底删除失败"));
      invalidateFileListCache(selectedBucket);
      await fetchRecycleItems(selectedBucket, { silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast("已彻底删除");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "彻底删除失败，请稍后重试"));
    } finally {
      setRecycleActionLoadingId(null);
      setLoading(false);
    }
  };

  const getSelectedRecycleItems = () => {
    return Array.from(selectedKeys)
      .map((key) => filteredFiles.find((item) => item.key === key))
      .filter((item): item is FileItem => Boolean(item?.trashId));
  };

  const restoreSelectedRecycleItems = async () => {
    if (!selectedBucket) return;
    const targets = getSelectedRecycleItems();
    if (!targets.length) {
      setToast({ kind: "warning", message: "请选择要恢复的文件或文件夹" });
      return;
    }
    try {
      setRecycleActionLoadingId("restore:selected");
      setSelectionActionLoading("restore");
      const res = await fetchWithAuth("/api/recycle", {
        method: "PATCH",
        body: JSON.stringify({ bucket: selectedBucket, ids: targets.map((item) => item.trashId), action: "restore_many" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "批量恢复失败"));
      invalidateFileListCache(selectedBucket);
      await fetchRecycleItems(selectedBucket, { silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast({ kind: "success", message: `已将 ${targets.length} 项恢复到原位置` });
    } catch (error) {
      setToast({ kind: "error", message: toChineseErrorMessage(error, "批量恢复失败，请稍后重试") });
    } finally {
      setRecycleActionLoadingId(null);
      setSelectionActionLoading(null);
    }
  };

  const permanentlyDeleteSelectedRecycleItems = async () => {
    if (!selectedBucket) return;
    if (!trashCanPermanentDelete) {
      setToast("协作成员不能彻底删除文件");
      return;
    }
    const targets = getSelectedRecycleItems();
    if (!targets.length) {
      setToast("请选择要彻底删除的文件");
      return;
    }
    const ok = await openConfirmDialog({
      title: "批量彻底删除",
      description: `确认彻底删除选中的 ${targets.length} 项吗？该操作不可恢复。`,
      confirmLabel: "彻底删除",
      danger: true,
    });
    if (!ok) return;
    try {
      setRecycleActionLoadingId("delete:selected");
      const res = await fetchWithAuth("/api/recycle", {
        method: "PATCH",
        body: JSON.stringify({ bucket: selectedBucket, ids: targets.map((item) => item.trashId), action: "permanent_delete_many" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "批量彻底删除失败"));
      invalidateFileListCache(selectedBucket);
      await fetchRecycleItems(selectedBucket, { silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast(`已彻底删除 ${targets.length} 项`);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "批量彻底删除失败，请稍后重试"));
    } finally {
      setRecycleActionLoadingId(null);
    }
  };

  const clearRecycleBin = async () => {
    if (!selectedBucket) return;
    if (!trashCanPermanentDelete) {
      setToast("协作成员不能清空回收站");
      return;
    }
    const ok = await openConfirmDialog({
      title: "清空回收站",
      description: "确认清空回收站吗？该操作会彻底删除当前团队回收站内所有可见文件，且不可恢复。",
      confirmLabel: "清空回收站",
      danger: true,
    });
    if (!ok) return;
    try {
      setRecycleActionLoadingId("clear:all");
      const res = await fetchWithAuth("/api/recycle", {
        method: "PATCH",
        body: JSON.stringify({ bucket: selectedBucket, action: "clear" }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "清空回收站失败"));
      invalidateFileListCache(selectedBucket);
      await fetchRecycleItems(selectedBucket, { silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast(`已清空回收站${typeof (data as { count?: unknown }).count === "number" ? `（${(data as { count: number }).count} 项）` : ""}`);
    } catch (error) {
      setToast(toChineseErrorMessage(error, "清空回收站失败，请稍后重试"));
    } finally {
      setRecycleActionLoadingId(null);
    }
  };

  const openObjectProperties = (item: FileItem) => {
    selectFileItemForAction(item);
    setObjectPropertiesTab("general");
    setObjectActivityLogs([]);
    setObjectActivityLoading(false);
    setObjectPropertiesTarget(item);
    if (canReadTeamMembers && teamMembers.length === 0 && !teamMembersLoading) {
      void fetchTeamMembers();
    }
  };

  const openFolderLockManageDialog = async (item?: FileItem | null) => {
    const target = item ?? selectedItem;
    if (!target || target.type !== "folder" || !selectedBucket) return;
    if (!canManageFolderLocks) { setToast("仅管理员可管理文件夹访问保护"); return; }
    setFolderLockManageTarget({ bucketId: selectedBucket, prefix: target.key, folderName: target.name });
    setFolderLockManageOpen(true);
  };

  const openMkdir = () => {
    if (!canMkdirObject) {
      setToast("当前身份没有新建目录权限");
      return;
    }
    if (!selectedBucket) return;
    setMkdirName("");
    setMkdirOpen(true);
  };

  const executeMkdir = async () => {
    if (!selectedBucket) return;
    const name = mkdirName.trim() ? mkdirName : "未命名文件夹";
    const nameError = getPortableObjectNameError(name);
    if (nameError) {
      setToast(nameError);
      return;
    }
    const prefix = path.length > 0 ? path.join("/") + "/" : "";
    try {
      setMkdirSubmitting(true);
      setLoading(true);
      const res = await fetchWithAuth("/api/operate", {
        method: "POST",
        body: JSON.stringify({
          bucket: selectedBucket,
          targetKey: `${prefix}${name}/`,
          operation: "mkdir",
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(String((data as { error?: unknown }).error ?? "新建文件夹失败"));
      }
      setMkdirOpen(false);
      setSearchTerm("");
      invalidateFileListCache(selectedBucket);
      await fetchFiles(selectedBucket, path, { force: true, silent: true });
      setToast("新建文件夹成功");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "新建文件夹失败，请重试"));
    } finally {
      setMkdirSubmitting(false);
      setLoading(false);
    }
  };

  const handleDelete = () => {
    if (!canDeleteObject) {
      setToast("当前身份没有删除权限");
      return;
    }
    if (!selectedBucket) return;
    if (selectedKeys.size === 0 && !selectedItem) return;
    setDeleteOpen(true);
  };

  const executeDelete = async () => {
    if (!selectedBucket) return;
    try {
      setDeleteSubmitting(true);
      setLoading(true);
      const selected = Array.from(selectedKeys)
        .map((key) => filteredFiles.find((item) => item.key === key))
        .filter(Boolean) as FileItem[];
      const targets = selected.length > 0 ? selected : selectedItem ? [selectedItem] : [];
      if (!targets.length) {
        setDeleteOpen(false);
        return;
      }

      const res = await fetchWithAuth("/api/recycle", {
        method: "POST",
        body: JSON.stringify({
          bucket: selectedBucket,
          items: targets.map((item) => ({
            key: item.key,
            type: item.type,
            name: item.name,
            size: item.size,
            lastModified: item.lastModified,
          })),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? "delete failed"));

      setDeleteOpen(false);
      invalidateFileListCache(selectedBucket);
      if (selectedBucketRef.current === selectedBucket) {
        const keepItem = (entry: FileItem) => !targets.some((target) => (
          entry.key === target.key || (target.type === "folder" && entry.key.startsWith(target.key.endsWith("/") ? target.key : `${target.key}/`))
        ));
        setFiles((current) => current.filter(keepItem));
        setSearchResults((current) => current.filter(keepItem));
      }
      await refreshCurrentView({ silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast("已移入回收站");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "删除失败，请刷新后重试"));
    } finally {
      setDeleteSubmitting(false);
      setLoading(false);
    }
  };

  const handleRename = () => {
    if (!canRenameObject) {
      setToast("当前身份没有重命名权限");
      return;
    }
    if (!selectedBucket || !selectedItem) return;
    startInlineRename(selectedItem);
  };

  const openRenameForSelection = () => {
    if (!canRenameObject) {
      setToast("当前身份没有重命名权限");
      return;
    }
    if (!selectedBucket) return;
    const keys = Array.from(selectedKeys);
    if (keys.length !== 1) {
      setToast("请选择 1 个文件/文件夹进行重命名");
      return;
    }
    const item = filteredFiles.find((f) => f.key === keys[0]);
    if (!item) {
      setToast("未找到选中文件");
      return;
    }
    openRenameFor(item);
  };

  const handleRenameFromToolbar = () => {
    if (!canRenameObject) {
      setToast("当前身份没有重命名权限");
      return;
    }
    if (!selectedBucket) return;
    if (selectedKeys.size === 1) {
      openRenameForSelection();
      return;
    }
    if (selectedItem) {
      handleRename();
      return;
    }
    setToast("请选择 1 个文件/文件夹进行重命名");
  };

  const openRenameFor = (item: FileItem) => {
    if (!canRenameObject) {
      setToast("当前身份没有重命名权限");
      return;
    }
    if (!selectedBucket) return;
    startInlineRename(item);
  };

  const startInlineRename = (item: FileItem) => {
    if (!canRenameObject) {
      setToast("当前身份没有重命名权限");
      return;
    }
    if (!selectedBucket) return;
    setSelectedItem(item);
    setSelectedKeys(new Set([item.key]));
    setInlineRenameKey(item.key);
    setInlineRenameValue(item.name);
    setMobileDetailOpen(false);
  };

  const executeInlineRename = async (item: FileItem) => {
    if (!canRenameObject) {
      setToast("当前身份没有重命名权限");
      return;
    }
    if (!selectedBucket) return;
    const newName = inlineRenameValue;
    if (!newName.trim() || newName === item.name) {
      cancelInlineRename();
      return;
    }
    const nameError = getPortableObjectNameError(newName);
    if (nameError) {
      setToast(nameError);
      return;
    }

    const currentKey = item.key;
    let prefix = "";
    if (item.type === "folder") {
      const trimmed = currentKey.endsWith("/") ? currentKey.slice(0, -1) : currentKey;
      const parts = trimmed.split("/").filter(Boolean);
      prefix = parts.length > 1 ? `${parts.slice(0, -1).join("/")}/` : "";
    } else {
      const parts = currentKey.split("/").filter(Boolean);
      prefix = parts.length > 1 ? `${parts.slice(0, -1).join("/")}/` : "";
    }
    const targetKey = prefix + newName + (item.type === "folder" ? "/" : "");

    try {
      setInlineRenameSavingKey(item.key);
      const res = await fetchWithAuth("/api/operate", {
        method: "POST",
        body: JSON.stringify({
          bucket: selectedBucket,
          sourceKey: item.key,
          targetKey,
          operation: "move",
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(toChineseErrorMessage((data as { error?: unknown }).error, "重命名失败，请刷新后重试"));
      }
      cancelInlineRename();
      invalidateFileListCache(selectedBucket);
      if (fileSpaceRef.current === "files" && selectedBucketRef.current === selectedBucket) {
        const applyRename = (current: FileItem[]) => current.map((entry) => (
          entry.key === item.key ? { ...entry, key: targetKey, name: newName } : entry
        ));
        setFiles(applyRename);
        setSearchResults(applyRename);
        void refreshCurrentView({ silent: true });
      } else {
        await refreshCurrentView({ silent: true });
      }
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast("重命名成功");
    } catch (error) {
      setToast(toChineseErrorMessage(error, "重命名失败，请刷新后重试"));
    } finally {
      setInlineRenameSavingKey(null);
    }
  };

  const handleMoveOrCopy = (mode: "move" | "copy") => {
    if (!canMoveCopyObject) {
      setToast("当前身份没有移动/复制权限");
      return;
    }
    if (!selectedBucket || !selectedItem) return;
    setMoveMode(mode);
    const defaultPath = [...path];
    setMoveBrowserPath(defaultPath);
    setMoveTreeNodes({});
    setMoveTreeExpanded(getMoveTreeExpandedKeysForPath(defaultPath));
    setMoveTarget(formatMoveTargetLabel(defaultPath));
    setMoveSources([selectedItem.key]);
    setMoveOpen(true);
  };

  const openMoveFor = (item: FileItem, mode: "move" | "copy") => {
    if (!canMoveCopyObject) {
      setToast("当前身份没有移动/复制权限");
      return;
    }
    if (!selectedBucket) return;
    setSelectedItem(item);
    setMoveMode(mode);
    const defaultPath = [...path];
    setMoveBrowserPath(defaultPath);
    setMoveTreeNodes({});
    setMoveTreeExpanded(getMoveTreeExpandedKeysForPath(defaultPath));
    setMoveTarget(formatMoveTargetLabel(defaultPath));
    setMoveSources([item.key]);
    setMoveOpen(true);
  };

  const openBatchMove = () => {
    if (!canMoveCopyObject) {
      setToast("当前身份没有移动权限");
      return;
    }
    if (!selectedBucket) return;
    const keys = Array.from(selectedKeys).filter((k) => typeof k === "string" && k.length > 0);
    if (!keys.length) {
      setToast("请选择要移动的文件或文件夹");
      return;
    }
    setMoveMode("move");
    const defaultPath = [...path];
    setMoveBrowserPath(defaultPath);
    setMoveTreeNodes({});
    setMoveTreeExpanded(getMoveTreeExpandedKeysForPath(defaultPath));
    setMoveTarget(formatMoveTargetLabel(defaultPath));
    setMoveSources(keys);
    setMoveOpen(true);
  };

  const closeMoveDialog = () => {
    setMoveOpen(false);
    setMoveSources([]);
    setMoveBrowserPath([]);
    setMoveTreeNodes({});
    setMoveTreeExpanded(new Set([MOVE_TREE_ROOT_KEY]));
  };

  const chooseMoveDirectory = (nextPath: string[]) => {
    setMoveBrowserPath(nextPath);
    setMoveTarget(formatMoveTargetLabel(nextPath));
  };

  const loadMoveTreeNode = useCallback(async (nodePath: string[]) => {
    if (!selectedBucket) return;
    const nodeKey = getMoveTreeKey(nodePath);
    const prefix = nodePath.length ? `${nodePath.join("/")}/` : "";

    setMoveTreeNodes((prev) => {
      const current = prev[nodeKey];
      if (current?.loading) return prev;
      return {
        ...prev,
        [nodeKey]: {
          folders: current?.folders ?? [],
          loaded: current?.loaded ?? false,
          loading: true,
          error: null,
          unlockRequired: false,
        },
      };
    });

    try {
      const res = await fetchWithAuth(
        `/api/files?bucket=${encodeURIComponent(selectedBucket)}&prefix=${encodeURIComponent(prefix)}`,
      );
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(toChineseErrorMessage((data as { error?: unknown }).error, "读取目录失败"));
      }

      const items = Array.isArray((data as { items?: unknown }).items)
        ? (((data as { items?: FileItem[] }).items ?? []) as FileItem[])
        : [];
      const folders = items
        .filter((item) => item.type === "folder")
        .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));

      setMoveTreeNodes((prev) => {
        const next: Record<string, MoveTreeNodeState> = {
          ...prev,
          [nodeKey]: {
            folders,
            loaded: true,
            loading: false,
            error: null,
            unlockRequired: false,
          },
        };
        for (const folder of folders) {
          if (!folder.locked || folder.access === "allow") continue;
          const lockedKey = getMoveTreeKey([...nodePath, folder.name]);
          next[lockedKey] = {
            folders: [],
            loaded: true,
            loading: false,
            error: folder.access === "deny_visible" ? "没有访问权限" : "请先解锁此文件夹",
            unlockRequired: folder.access !== "deny_visible",
          };
        }
        return next;
      });
    } catch (error) {
      setMoveTreeNodes((prev) => ({
        ...prev,
        [nodeKey]: {
          folders: prev[nodeKey]?.folders ?? [],
          loaded: true,
          loading: false,
          error: toChineseErrorMessage(error, "该文件夹已加密或无法读取"),
          unlockRequired: false,
        },
      }));
    }
  }, [selectedBucket, auth, fetchWithAuth]);

  const requestMoveTreeDirectoryUnlock = (nodePath: string[], item?: FileItem) => {
    if (!selectedBucket || nodePath.length === 0) return;
    openFolderUnlockPrompt({
      bucketId: selectedBucket,
      prefix: `${nodePath.join("/")}/`,
      folderName: item?.name || nodePath[nodePath.length - 1],
      protectionMode: item?.protectionMode,
      nextAction: "move_tree",
    });
  };

  const toggleMoveTreeDirectory = (nextPath: string[]) => {
    const key = getMoveTreeKey(nextPath);
    setMoveTreeExpanded((prev) => {
      if (key === MOVE_TREE_ROOT_KEY) return new Set([MOVE_TREE_ROOT_KEY]);
      const next = getMoveTreeAncestorKeys(nextPath);
      if (!prev.has(key)) next.add(key);
      return next;
    });
  };

  const retryMoveTreeDirectory = (nextPath: string[]) => {
    void loadMoveTreeNode(nextPath);
  };

  useEffect(() => {
    if (!moveOpen || !selectedBucket) return;

    for (const key of Array.from(moveTreeExpanded)) {
      const node = moveTreeNodes[key];
      if (node?.loaded || node?.loading || node?.error) continue;
      void loadMoveTreeNode(getMovePathFromTreeKey(key));
    }
  }, [moveOpen, selectedBucket, moveTreeExpanded, moveTreeNodes, loadMoveTreeNode]);

  const executeMoveOrCopy = async () => {
    if (!canMoveCopyObject) {
      setToast("当前身份没有移动/复制权限");
      return;
    }
    if (!selectedBucket) return;
    const rawInput = moveTarget.trim();
    if (!rawInput) {
      closeMoveDialog();
      return;
    }

    let cleaned = rawInput;
    while (cleaned.startsWith("/")) cleaned = cleaned.slice(1);
    const treatAsDirectory = rawInput.endsWith("/") || rawInput === "/";

    const sources = moveSources.length ? moveSources : selectedItem ? [selectedItem.key] : [];
    if (!sources.length) return;

    try {
      setMoveSubmitting(true);
      setLoading(true);
      const op = moveMode === "move" ? "move" : "copy";
      const manyOp = op === "move" ? "moveMany" : "copyMany";
      const useMany = sources.length > 1 || !selectedItem || sources[0] !== selectedItem.key;

      const res =
        useMany
          ? await fetchWithAuth("/api/operate", {
              method: "POST",
              body: JSON.stringify({
                bucket: selectedBucket,
                sourceKeys: sources,
                targetPrefix: cleaned,
                operation: manyOp,
              }),
            })
          : await fetchWithAuth("/api/operate", {
              method: "POST",
              body: JSON.stringify({
                bucket: selectedBucket,
                sourceKey: selectedItem.key,
                targetKey: (() => {
                  const suffix = selectedItem.type === "folder" ? "/" : "";
                  let targetKey = cleaned;
                  if (treatAsDirectory || cleaned === "") targetKey = cleaned + selectedItem.name + suffix;
                  else if (selectedItem.type === "folder" && !targetKey.endsWith("/")) targetKey += "/";
                  return targetKey;
                })(),
                operation: op,
              }),
            });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(toChineseErrorMessage((data as { error?: unknown }).error, moveMode === "move" ? "移动失败" : "复制失败"));
      }
      closeMoveDialog();
      invalidateFileListCache(selectedBucket);
      await refreshCurrentView({ silent: true });
      setSelectedItem(null);
      setSelectedKeys(new Set());
      setObjectPropertiesTarget(null);
      setToast(moveMode === "move" ? "已移动" : "已复制");
    } catch (error) {
      setToast(toChineseErrorMessage(error, moveMode === "move" ? "移动失败" : "复制失败"));
    } finally {
      setMoveSubmitting(false);
      setLoading(false);
    }
  };

  const getSignedDownloadUrl = async (bucket: string, key: string, filename?: string, options?: { forceProxy?: boolean; download?: boolean }) => {
    const qs = new URLSearchParams();
    qs.set("bucket", bucket);
    qs.set("key", key);
    if (filename) qs.set("filename", filename);
    if (options?.download) qs.set("download", "1");
    const overrideMode = getTransferModeOverride(bucket);
    if (options?.forceProxy || overrideMode === "proxy") qs.set("forceProxy", "1");
    const bucketNameOverride = getS3BucketNameOverride(bucket);
    if (bucketNameOverride) qs.set("bucketName", bucketNameOverride);
    const res = await fetchWithAuth(`/api/download?${qs.toString()}`);
    const data = await res.json();
    if (!res.ok || !data.url) throw new Error(data.error || "download url failed");
    return data.url as string;
  };

  const getSignedDownloadUrlForced = async (bucket: string, key: string, filename: string) => {
    const bucketNameOverride = getS3BucketNameOverride(bucket);
    const overrideMode = getTransferModeOverride(bucket);
    const extraBucket = bucketNameOverride ? `&bucketName=${encodeURIComponent(bucketNameOverride)}` : "";
    const extraMode = overrideMode === "proxy" ? "&forceProxy=1" : "";
    const res = await fetchWithAuth(
      `/api/download?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(key)}&download=1&filename=${encodeURIComponent(filename)}${extraBucket}${extraMode}`,
    );
    const data = await res.json();
    if (!res.ok || !data.url) throw new Error(data.error || "download url failed");
    return data.url as string;
  };

  const downloadItem = async (item: FileItem) => {
    await handleBatchDownload([item]);
  };

  const downloadMessageAttachment = async (attachment: MessageFileAttachment) => {
    if (attachment.itemType === "folder") {
      setToast("文件夹消息不支持直接下载，请先定位后查看内容");
      return;
    }
    try {
      const url = await getSignedDownloadUrlForced(
        attachment.bucketId,
        attachment.storageKey || attachment.key,
        attachment.name,
      );
      triggerDownloadUrl(url, attachment.name);
      setToast({ kind: "success", message: "已开始下载" });
    } catch (error) {
      setToast(toChineseErrorMessage(error, "文件下载失败，请确认文件仍然存在。"));
    }
  };

  const previewMessageAttachment = async (attachment: MessageFileAttachment) => {
    if (attachment.itemType === "folder") {
      locateMessageAttachment(attachment);
      return;
    }
    await previewItem(
      {
        name: attachment.name,
        key: attachment.key,
        storageKey: attachment.storageKey,
        type: "file",
        size: attachment.size,
      },
      { bucketId: attachment.bucketId },
    );
  };

  const locateMessageAttachment = (attachment: MessageFileAttachment) => {
    if (!buckets.some((bucket) => bucket.id === attachment.bucketId)) {
      setToast({ kind: "info", message: "无法定位：对应存储桶已不存在或当前账号无权访问" });
      return;
    }
    const normalizedKey = attachment.key.replace(/^\/+/, "");
    const segments = normalizedKey.split("/").filter(Boolean);
    const parentPath = segments.slice(0, -1);
    const target: FileItem = {
      name: attachment.name || segments[segments.length - 1] || "文件",
      key: attachment.key,
      storageKey: attachment.storageKey,
      type: attachment.itemType === "folder" ? "folder" : "file",
      size: attachment.size,
    };
    const alreadyInTargetDirectory = selectedBucket === attachment.bucketId
      && fileSpace === "files"
      && path.join("/") === parentPath.join("/");
    messageLocateTargetRef.current = alreadyInTargetDirectory
      ? null
      : { bucketId: attachment.bucketId, path: parentPath, target };
    setSystemSettingsTab(null);
    setAuditLogOpen(false);
    setShareManagePageOpen(false);
    setMessagesPageOpen(false);
    setMessageMobileConversationOpen(false);
    setSelectedBucket(attachment.bucketId);
    setFileSpace("files");
    setPath(parentPath);
    setFiles([]);
    setSearchTerm("");
    setSearchResults([]);
    setSearchCursor(null);
    setSelectedItem(target);
    setSelectedKeys(new Set([attachment.key]));
    setObjectPropertiesTarget(null);
    setFileContextMenu(null);
    setToast(`已定位到：${attachment.name}`);
  };

  const triggerDownloadUrl = (url: string, filename: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const updateDownloadTask = (id: string, updater: (task: DownloadTask) => DownloadTask) => {
    setDownloadTasks((previous) => previous.map((task) => (task.id === id ? updater(task) : task)));
  };

  const readDownloadResponseBlob = async (response: Response, onProgress?: (loadedBytes: number, totalBytes?: number, speedBps?: number) => void) => {
    if (!response.ok) throw new Error("下载内容失败");
    const headerSize = Number(response.headers.get("content-length"));
    const totalBytes = Number.isFinite(headerSize) && headerSize > 0 ? headerSize : undefined;

    if (!response.body) {
      const blob = await response.blob();
      const resolvedTotal = totalBytes ?? blob.size;
      onProgress?.(blob.size, resolvedTotal, 0);
      return { blob, loadedBytes: blob.size, totalBytes: resolvedTotal };
    }

    const reader = response.body.getReader();
    const chunks: ArrayBuffer[] = [];
    let loadedBytes = 0;
    let lastProgressUpdateAt = 0;
    let lastSpeedSampleAt = performance.now();
    let lastSpeedSampleBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const chunk = new Uint8Array(value.byteLength);
      chunk.set(value);
      chunks.push(chunk.buffer);
      loadedBytes += value.byteLength;
      const now = performance.now();
      if (now - lastProgressUpdateAt >= 80) {
        lastProgressUpdateAt = now;
        const elapsedSeconds = Math.max(0.001, (now - lastSpeedSampleAt) / 1000);
        const speedBps = (loadedBytes - lastSpeedSampleBytes) / elapsedSeconds;
        lastSpeedSampleAt = now;
        lastSpeedSampleBytes = loadedBytes;
        onProgress?.(loadedBytes, totalBytes, speedBps);
      }
    }

    const blob = new Blob(chunks, { type: response.headers.get("content-type") || "application/octet-stream" });
    const resolvedTotal = totalBytes ?? loadedBytes;
    onProgress?.(loadedBytes, resolvedTotal, 0);
    return { blob, loadedBytes, totalBytes: resolvedTotal };
  };

  const downloadFileWithProgress = async (url: string, filename: string, taskId: string, signal?: AbortSignal) => {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`下载「${filename}」失败`);
    const { blob } = await readDownloadResponseBlob(response, (loadedBytes, totalBytes, speedBps) => {
      updateDownloadTask(taskId, (task) => ({ ...task, loadedBytes, totalBytes: totalBytes ?? task.totalBytes, speedBps: speedBps ?? task.speedBps }));
    });
    const objectUrl = URL.createObjectURL(blob);
    triggerDownloadUrl(objectUrl, filename);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
  };

  const pauseDownloadTask = (id: string) => {
    downloadStopReasonsRef.current.set(id, "paused");
    setDownloadTasks((previous) => previous.map((task) => task.id === id && isActiveDownloadStatus(task.status) ? { ...task, status: "paused", speedBps: 0 } : task));
    downloadControllersRef.current.get(id)?.abort();
    setToast({ kind: "info", message: "下载已暂停" });
  };

  const cancelDownloadTask = (id: string) => {
    downloadStopReasonsRef.current.set(id, "canceled");
    setDownloadTasks((previous) => previous.map((task) => task.id === id && isActiveDownloadStatus(task.status) ? { ...task, status: "canceled", speedBps: 0 } : task));
    downloadControllersRef.current.get(id)?.abort();
    setToast({ kind: "info", message: "下载已取消" });
  };

  const resumeDownloadTask = (task: DownloadTask) => {
    setDownloadTasks((previous) => previous.filter((current) => current.id !== task.id));
    setToast({ kind: "info", message: "已重新开始下载" });
    void handleBatchDownload(task.sources);
  };

  const handleBatchDownload = async (requestedTargets?: FileItem[]) => {
    if (!hasPermission("object.download")) {
      setToast("当前身份没有下载权限");
      return;
    }
    if (!selectedBucket) return;
    const targets = requestedTargets ?? Array.from(selectedKeys)
      .map((k) => filteredFiles.find((item) => item.key === k))
      .filter((item): item is FileItem => Boolean(item));
    if (!targets.length) {
      setToast("请先选择要下载的文件或文件夹");
      return;
    }

    const getArchiveName = () => {
      if (targets.length === 1 && targets[0].type === "folder") return `${targets[0].name || "文件夹"}.zip`;
      const now = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      return `QingDock-下载-${now}.zip`;
    };
    const isSingleFile = targets.length === 1 && targets[0].type === "file";
    const downloadTaskId = (globalThis.crypto?.randomUUID?.() as string | undefined) ?? `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const downloadTaskName = isSingleFile
      ? targets[0].name || targets[0].key.split("/").pop() || "download"
      : getArchiveName();
    const newDownloadTask: DownloadTask = {
      id: downloadTaskId,
      bucket: selectedBucket,
      name: downloadTaskName,
      kind: isSingleFile ? "file" : "archive",
      status: "preparing",
      completedItems: 0,
      totalItems: 0,
      totalBytes: isSingleFile && Number.isFinite(targets[0].size) ? Math.max(0, Number(targets[0].size)) : undefined,
      speedBps: 0,
      sources: targets,
    };
    setDownloadTasks((previous) => [newDownloadTask, ...previous].slice(0, 100));
    setUploadPanelTab("downloading");
    setUploadPanelOpen(true);
    const downloadController = new AbortController();
    downloadControllersRef.current.set(downloadTaskId, downloadController);
    const listFolderFiles = async (folder: FileItem) => {
      const objects: FileItem[] = [];
      const pending = [folder.key];
      const visited = new Set<string>();
      while (pending.length) {
        const prefix = pending.shift()!;
        if (visited.has(prefix)) continue;
        visited.add(prefix);
        const res = await fetchWithAuth(`/api/files?bucket=${encodeURIComponent(selectedBucket)}&prefix=${encodeURIComponent(prefix)}`);
        const data = await readJsonSafe(res);
        if (!res.ok) throw new Error(String((data as { error?: unknown }).error ?? `无法读取文件夹：${folder.name}`));
        const children = Array.isArray((data as { items?: unknown }).items)
          ? ((data as { items: FileItem[] }).items ?? [])
          : [];
        children.forEach((child) => {
          if (child.type === "folder") pending.push(child.key);
          else objects.push(child);
        });
      }
      return objects;
    };

    try {
      setSelectionActionLoading("download");
      if (isSingleFile) {
        const item = targets[0];
        const filename = item.name || item.key.split("/").pop() || "download";
        updateDownloadTask(downloadTaskId, (task) => ({ ...task, status: "downloading", totalItems: 1 }));
        const url = await getSignedDownloadUrl(selectedBucket, item.storageKey || item.key, filename, { forceProxy: true, download: true });
        await downloadFileWithProgress(url, filename, downloadTaskId, downloadController.signal);
        updateDownloadTask(downloadTaskId, (task) => ({ ...task, status: "done", speedBps: 0, completedItems: 1, totalItems: 1, loadedBytes: task.loadedBytes ?? task.totalBytes, totalBytes: task.totalBytes ?? task.loadedBytes, resultLabel: "下载完成" }));
        setToast("下载完成");
        return;
      }

      const archiveItems: Array<{ item: FileItem; path: string }> = [];
      for (const target of targets) {
        if (target.type === "file") {
          archiveItems.push({ item: target, path: target.name || target.key.split("/").pop() || "download" });
          continue;
        }
        const descendants = await listFolderFiles(target);
        descendants.forEach((item) => {
          const relative = item.key.startsWith(target.key) ? item.key.slice(target.key.length) : item.name;
          archiveItems.push({ item, path: `${target.name || "文件夹"}/${relative || item.name}` });
        });
      }
      if (!archiveItems.length) {
        updateDownloadTask(downloadTaskId, (task) => ({ ...task, status: "done", resultLabel: "文件夹为空，无需下载" }));
        setToast("选中的文件夹为空，没有可下载的文件");
        return;
      }
      if (archiveItems.length > 2000) throw new Error("一次最多打包 2000 个文件，请分批下载");

      const archiveTotalBytes = archiveItems.reduce((total, { item }) => total + Math.max(0, Number(item.size) || 0), 0);
      const hasArchiveByteTotal = archiveTotalBytes > 0 && archiveItems.every(({ item }) => Number.isFinite(item.size) && Number(item.size) >= 0);
      updateDownloadTask(downloadTaskId, (task) => ({
        ...task,
        status: "downloading",
        totalItems: archiveItems.length,
        totalBytes: hasArchiveByteTotal ? archiveTotalBytes : undefined,
      }));

      const zip = new JSZip();
      const usedPaths = new Set<string>();
      const uniquePath = (raw: string) => {
        const normalized = raw.replace(/^\/+/, "") || "download";
        if (!usedPaths.has(normalized)) {
          usedPaths.add(normalized);
          return normalized;
        }
        const dot = normalized.lastIndexOf(".");
        const base = dot > 0 ? normalized.slice(0, dot) : normalized;
        const ext = dot > 0 ? normalized.slice(dot) : "";
        let index = 2;
        let candidate = `${base} (${index})${ext}`;
        while (usedPaths.has(candidate)) candidate = `${base} (${++index})${ext}`;
        usedPaths.add(candidate);
        return candidate;
      };
      let completed = 0;
      const archiveLoadedByKey = new Map<string, number>();
      const archiveSpeedByKey = new Map<string, number>();
      let lastArchiveProgressUpdateAt = 0;
      const updateArchiveProgress = (key: string, loadedBytes: number, speedBps = 0) => {
        archiveLoadedByKey.set(key, loadedBytes);
        archiveSpeedByKey.set(key, speedBps);
        const totalLoadedBytes = Array.from(archiveLoadedByKey.values()).reduce((total, value) => total + value, 0);
        const totalSpeedBps = Array.from(archiveSpeedByKey.values()).reduce((total, value) => total + value, 0);
        const now = performance.now();
        if (now - lastArchiveProgressUpdateAt < 80 && totalLoadedBytes < archiveTotalBytes) return;
        lastArchiveProgressUpdateAt = now;
        updateDownloadTask(downloadTaskId, (task) => ({
          ...task,
          loadedBytes: totalLoadedBytes,
          totalBytes: hasArchiveByteTotal ? archiveTotalBytes : task.totalBytes,
          speedBps: totalSpeedBps,
        }));
      };
      const fetchArchiveItem = async ({ item, path: archivePath }: { item: FileItem; path: string }) => {
        const filename = item.name || item.key.split("/").pop() || "download";
        const url = await getSignedDownloadUrl(selectedBucket, item.storageKey || item.key, filename, { forceProxy: true, download: true });
        const response = await fetch(url, { signal: downloadController.signal });
        if (!response.ok) throw new Error(`下载「${filename}」失败`);
        const { blob } = await readDownloadResponseBlob(response, (loadedBytes, _totalBytes, speedBps) => updateArchiveProgress(item.key, loadedBytes, speedBps));
        zip.file(uniquePath(archivePath), blob);
        completed += 1;
        updateDownloadTask(downloadTaskId, (task) => ({ ...task, completedItems: completed, totalItems: archiveItems.length }));
      };
      for (let offset = 0; offset < archiveItems.length; offset += 4) {
        await Promise.all(archiveItems.slice(offset, offset + 4).map(fetchArchiveItem));
      }
      updateDownloadTask(downloadTaskId, (task) => ({ ...task, status: "packing", speedBps: 0, completedItems: archiveItems.length, totalItems: archiveItems.length, loadedBytes: archiveTotalBytes || task.loadedBytes, totalBytes: hasArchiveByteTotal ? archiveTotalBytes : task.totalBytes }));
      const archive = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
      const url = URL.createObjectURL(archive);
      triggerDownloadUrl(url, getArchiveName());
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      updateDownloadTask(downloadTaskId, (task) => ({ ...task, status: "done", speedBps: 0, completedItems: archiveItems.length, totalItems: archiveItems.length, loadedBytes: archiveTotalBytes || task.loadedBytes, totalBytes: hasArchiveByteTotal ? archiveTotalBytes : task.totalBytes, resultLabel: "压缩包下载完成" }));
      setToast({ kind: "success", message: `压缩包下载完成，共包含 ${archiveItems.length} 个文件` });
    } catch (error) {
      const stoppedStatus = downloadStopReasonsRef.current.get(downloadTaskId);
      if (!stoppedStatus) {
        updateDownloadTask(downloadTaskId, (task) => ({ ...task, status: "error", speedBps: 0, error: toChineseErrorMessage(error, "下载打包失败，请稍后重试。") }));
        setToast(toChineseErrorMessage(error, "下载打包失败，请稍后重试。"));
      }
    } finally {
      downloadControllersRef.current.delete(downloadTaskId);
      downloadStopReasonsRef.current.delete(downloadTaskId);
      setSelectionActionLoading(null);
    }
  };

  const handleConfigureLinks = () => {
    if (!canEditBucket) {
      setToast("当前身份没有存储桶配置权限");
      return;
    }
    if (!selectedBucket) return;
    const current = getLinkConfig(selectedBucket);
    setLinkPublic(current.publicBaseUrl ?? "");
    setLinkCustom(current.customBaseUrl ?? "");
    setLinkS3BucketName(current.s3BucketName ?? "");
    setLinkOpen(true);
  };

  const saveLinkConfig = async () => {
    if (!canEditBucket) {
      setToast("当前身份没有存储桶配置权限");
      return;
    }
    if (!selectedBucket) return;
    const publicBaseUrl = normalizeBaseUrl(linkPublic || undefined);
    const customBaseUrl = normalizeBaseUrl(linkCustom || undefined);
    const s3BucketName = linkS3BucketName.trim() || undefined;
    if (!s3BucketName) {
      setToast("桶名不能为空");
      return;
    }

    try {
      const res = await fetchWithAuth(
        `/api/bucket-check?bucketId=${encodeURIComponent(selectedBucket)}&bucketName=${encodeURIComponent(s3BucketName)}`,
      );
      const data = await readJsonSafe(res);
      const ok = Boolean((data as { ok?: unknown }).ok);
      const hint = String((data as { hint?: unknown }).hint ?? "").trim();
      upsertS3BucketNameCheck(selectedBucket, { bucketName: s3BucketName, ok, hint: hint || undefined, checkedAt: Date.now() });
      if (!ok) {
        setToast(`桶名校验失败：${hint || "请检查桶名"}`);
        return;
      }

      const patchRes = await fetchWithAuth("/api/buckets", {
        method: "PATCH",
        body: JSON.stringify({
          id: selectedBucket,
          bucketName: s3BucketName,
          publicBaseUrl,
          customBaseUrl,
        }),
      });
      const patchData = await readJsonSafe(patchRes);
      if (!patchRes.ok) throw new Error(String((patchData as { error?: unknown }).error ?? "保存失败"));

      const next: LinkConfigMap = { ...linkConfigMap, [selectedBucket]: { publicBaseUrl, customBaseUrl, s3BucketName } };
      persistLinkConfigMap(next);
      setLinkOpen(false);
      setToast("已保存链接设置（桶名校验通过）");
    } catch (error) {
      const message = toChineseErrorMessage(error, "保存失败，请重试。");
      upsertS3BucketNameCheck(selectedBucket, { bucketName: s3BucketName, ok: false, hint: message, checkedAt: Date.now() });
      setToast(message || "保存失败");
    }
  };

  const copyLinkForItem = async (item: FileItem, kind: "public" | "custom") => {
    if (isItemShareBlockedByFolderLock(item)) {
      setToast("加密目录内不支持复制外链");
      return;
    }
    if (!selectedBucket) return;
    const cfg = getLinkConfig(selectedBucket);
    const baseUrl = kind === "public" ? cfg.publicBaseUrl : cfg.customBaseUrl;
    const url = buildObjectUrl(baseUrl, item.key);
    if (!url) {
      setToast(kind === "public" ? "未配置公共开发 URL" : "未配置自定义域名");
      return;
    }
    await copyToClipboard(url);
  };

  const savePreviewObject = async (bucket: string, key: string, body: Blob) => {
    if (!canOnlineEditSave) throw new Error("当前身份没有在线编辑保存权限");
    if (fileSpace === "trash") throw new Error("回收站内文件不可编辑");
    const signRes = await fetchWithAuth("/api/files", {
      method: "POST",
      body: JSON.stringify({ bucket, key, contentType: body.type || "application/octet-stream", purpose: "online_editor" }),
    });
    const signData = await readJsonSafe(signRes);
    if (!signRes.ok || !signData.url) {
      throw new Error(toChineseErrorMessage(signData.error, "获取保存地址失败"));
    }
    const put = async (url: string) => {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": body.type || "application/octet-stream" },
        body,
      });
      if (!response.ok) {
        const message = await response.text().catch(() => "");
        throw new Error(toChineseErrorMessage(message, `保存失败（HTTP ${response.status}）`));
      }
    };
    const primaryUrl = String(signData.url);
    const proxyUrl = String(signData.proxyUrl ?? "").trim();
    try {
      await put(primaryUrl);
    } catch (firstError) {
      if (!proxyUrl || proxyUrl === primaryUrl) throw firstError;
      await put(proxyUrl);
    }
    invalidateFileListCache(bucket);
    if (selectedBucket === bucket) await refreshCurrentView({ silent: true });
  };

  const saveTextPreview = async (value: string, options?: { encoding?: TextFileEncoding; lineEnding?: TextLineEnding }) => {
    if (!preview || preview.kind !== "text") return;
    const current = preview;
    const ext = getFileExt(current.name);
    const encoding = options?.encoding ?? current.textEncoding ?? "utf-8";
    const lineEnding = options?.lineEnding ?? current.textLineEnding ?? "lf";
    const charset = encoding === "utf-16le" ? "utf-16le" : encoding === "utf-16be" ? "utf-16be" : "utf-8";
    const contentType = /^(md|markdown|mdx)$/.test(ext)
      ? `text/markdown;charset=${charset}`
      : /^(html|htm)$/.test(ext)
        ? `text/html;charset=${charset}`
        : /^(css|scss|less)$/.test(ext)
          ? `text/css;charset=${charset}`
          : /^(js|mjs|cjs|jsx|ts|tsx)$/.test(ext)
            ? `text/javascript;charset=${charset}`
            : `text/plain;charset=${charset}`;
    setToast({ kind: "info", message: "正在保存…" });
    try {
      const bytes = encodeTextFile(value, encoding, lineEnding);
      const blob = new Blob([bytes as BlobPart], { type: contentType });
      await savePreviewObject(current.bucket, current.key, blob);
      setPreview((active) => active && active.bucket === current.bucket && active.key === current.key
        ? { ...active, text: value, textEncoding: encoding, textLineEnding: lineEnding, size: blob.size }
        : active);
      setToast({ kind: "success", message: "保存成功" });
      try {
        const url = await getSignedDownloadUrl(current.bucket, current.key, current.name, { forceProxy: true });
        setPreview((active) => active && active.bucket === current.bucket && active.key === current.key
          ? { ...active, url: `${url}#updated=${Date.now()}` }
          : active);
      } catch {
        // 文件写入已经成功；刷新预览地址失败不应误报为保存失败。
      }
    } catch (error) {
      const message = toChineseErrorMessage(error, "文件保存失败，请稍后重试");
      setToast({ kind: "error", message });
      throw error;
    }
  };

  const savePdfPreview = async (data: Uint8Array) => {
    if (!preview || preview.kind !== "pdf") return;
    const current = preview;
    const blob = new Blob([data as BlobPart], { type: "application/pdf" });
    await savePreviewObject(current.bucket, current.key, blob);
    setPreview((active) => active && active.bucket === current.bucket && active.key === current.key
      ? { ...active, size: blob.size }
      : active);
    try {
      const url = await getSignedDownloadUrl(current.bucket, current.key, current.name, { forceProxy: true });
      setPreview((active) => active && active.bucket === current.bucket && active.key === current.key
        ? { ...active, url: `${url}#updated=${Date.now()}` }
        : active);
    } catch {
      // 文件写入已经成功；刷新预览地址失败不应误报为保存失败。
    }
  };

  const saveZiziyiOfficePreview = async (data: Uint8Array<ArrayBuffer>) => {
    if (!preview || preview.kind !== "office") throw new Error("当前 Office 文件已关闭");
    const current = preview;
    const ext = getFileExt(current.name);
    assertOfficeFileSignature(data, ext);
    const requiredOoxmlEntry = ext === "docx"
      ? "word/document.xml"
      : ext === "xlsx"
        ? "xl/workbook.xml"
        : ext === "pptx"
          ? "ppt/presentation.xml"
          : "";
    if (requiredOoxmlEntry) {
      try {
        const archive = await JSZip.loadAsync(data);
        if (!archive.file(requiredOoxmlEntry)) throw new Error("缺少 Office 主文档内容");
      } catch {
        throw new Error(`ZIZIYI 导出的内容不是有效的 ${ext.toUpperCase()}，已拒绝覆盖存储中的原文件`);
      }
    }
    const contentType = ext === "doc"
      ? "application/msword"
      : ext === "docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : ext === "xls"
          ? "application/vnd.ms-excel"
          : ext === "xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : ext === "ppt"
              ? "application/vnd.ms-powerpoint"
              : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    const blob = new Blob([data as BlobPart], { type: contentType });
    setToast({ kind: "info", message: "正在保存…" });
    try {
      await savePreviewObject(current.bucket, current.key, blob);
      setPreview((active) => active && active.bucket === current.bucket && active.key === current.key
        ? { ...active, size: blob.size }
        : active);
      setPreviewEditorDirty(false);
      setToast({ kind: "success", message: "保存成功" });
    } catch (error) {
      setToast({ kind: "error", message: toChineseErrorMessage(error, "Office 文件保存失败，请稍后重试") });
      throw error;
    }
  };

  const previewItem = async (item: FileItem, options?: { bucketId?: string }) => {
    const previewBucketId = options?.bucketId || selectedBucket;
    if (!previewBucketId) return;
    if (item.type === "folder") return;
    if (!canOnlinePreview) {
      setToast({ kind: "warning", message: "当前身份没有在线预览权限" });
      return;
    }

    if (previewEditorDirty && preview && (preview.key !== (item.storageKey || item.key) || preview.bucket !== previewBucketId)) {
      const confirmed = await openConfirmDialog({
        title: "切换文件",
        description: "当前文件有尚未保存的修改。切换到其他文件后，这些修改会丢失。",
        confirmLabel: "放弃修改并切换",
        cancelLabel: "继续编辑",
        danger: true,
      });
      if (!confirmed) return;
      setPreviewEditorDirty(false);
    }

    const kind = resolvePreviewKind(item.name, teamPreviewSettings);

    const readKey = item.storageKey || item.key;
    const previewSeed = {
      name: item.name,
      key: readKey,
      bucket: previewBucketId,
      kind,
      size: item.size,
      lastModified: item.lastModified,
    } as NonNullable<PreviewState>;
    setPreviewClosing(false);
    setPreviewFullscreen(false);
    setPreviewHintOpen(false);
    setOfficeEditorMode(false);
    setPreviewEditorDirty(false);
    setPreviewEditorActive(false);
    setPreview(previewSeed);
    if (kind === "other") return;

    try {
      const url = await getSignedDownloadUrl(previewBucketId, readKey, item.name, {
        forceProxy: previewKindNeedsSameOriginFetch(kind) || (kind === "office" && teamPreviewSettings.office === "ziziyi"),
      });
      setPreview((prev) =>
        prev && prev.key === readKey && prev.bucket === previewBucketId ? { ...prev, url } : prev,
      );
      if (kind === "text") {
        const res = await fetch(url, { headers: { Range: "bytes=0-1048575" } });
        const decoded = decodeTextFile(new Uint8Array(await res.arrayBuffer()));
        setPreview((prev) => (prev && prev.key === readKey ? { ...prev, text: decoded.text, textEncoding: decoded.encoding, textLineEnding: decoded.lineEnding } : prev));
      }
    } catch (error) {
      const message = toChineseErrorMessage(error, "预览加载失败，请下载后查看");
      setPreview((prev) => (prev && prev.key === readKey ? { ...prev, error: message } : prev));
    }
  };

  const resolveAudioPreviewRelatedUrl = async (currentKey: string, candidateNames: string[]) => {
    if (!selectedBucket || !candidateNames.length) return undefined;
    const currentDir = currentKey.includes("/") ? currentKey.slice(0, currentKey.lastIndexOf("/") + 1) : "";
    const normalizedNames = new Set(candidateNames.map((name) => name.toLowerCase()));
    const normalizedKeys = new Set(candidateNames.map((name) => `${currentDir}${name}`.toLowerCase()));
    const found = files.find((file) => {
      if (file.type !== "file") return false;
      const fileReadKey = file.storageKey || file.key;
      const fileDir = fileReadKey.includes("/") ? fileReadKey.slice(0, fileReadKey.lastIndexOf("/") + 1) : "";
      return normalizedKeys.has(fileReadKey.toLowerCase()) || (fileDir === currentDir && normalizedNames.has(file.name.toLowerCase()));
    });
    if (!found) return undefined;
    return getSignedDownloadUrl(selectedBucket, found.storageKey || found.key, found.name);
  };

  const closePreview = async () => {
    if (!preview || previewClosing) return;
    if (previewEditorDirty) {
      const confirmed = await openConfirmDialog({
        title: "关闭文件编辑",
        description: "当前文件有尚未保存的修改，关闭后这些修改都会丢失。",
        confirmLabel: "放弃修改并关闭",
        cancelLabel: "继续编辑",
        danger: true,
      });
      if (!confirmed) return;
      setPreviewEditorDirty(false);
    }
    setPreviewHintOpen(false);
    setPreviewClosing(true);
    window.setTimeout(() => {
      setPreview(null);
      setPreviewClosing(false);
      setPreviewFullscreen(false);
      setPreviewEditorDirty(false);
      setPreviewEditorActive(false);
      setOfficeEditorMode(false);
      setOfficeSaving(false);
    }, 180);
  };

  const toggleOfficeEditor = async () => {
    if (preview?.kind !== "office" || !isZiziyiOfficeProvider) return;
    if (!canEditPreviewOnline) {
      notifyOnlineEditDenied();
      return;
    }
    if (!officeEditorMode) {
      setPreviewEditorDirty(false);
      setOfficeEditorMode(true);
      return;
    }
    if (!previewEditorDirty) {
      setOfficeEditorMode(false);
      setToast({ kind: "success", message: "没有需要保存的修改" });
      return;
    }
    if (!ziziyiOfficeRef.current) {
      setToast({ kind: "warning", message: "ZIZIYI 编辑器尚未准备完成，请稍候再试" });
      return;
    }
    if (officeSaving) return;
    setOfficeSaving(true);
    try {
      await ziziyiOfficeRef.current.save();
      setOfficeEditorMode(false);
      setPreviewEditorDirty(false);
    } catch (error) {
      setToast({ kind: "error", message: toChineseErrorMessage(error, "ZIZIYI 保存失败，请稍后重试") });
    } finally {
      setOfficeSaving(false);
    }
  };

  const formatSpeed = (bytesPerSec: number) => {
    if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "-";
    return `${formatSize(bytesPerSec)}/s`;
  };

  const xhrPut = (
    url: string,
    body: Blob,
    contentType: string | undefined,
    onProgress: (loaded: number, total: number) => void,
    signal?: AbortSignal,
    extraHeaders?: Record<string, string>,
  ) => {
    return new Promise<{ etag: string | null }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url, true);
      xhr.setRequestHeader("Content-Type", contentType || "application/octet-stream");
      for (const [key, value] of Object.entries(extraHeaders ?? {})) {
        if (key && value) xhr.setRequestHeader(key, value);
      }
      const parseUploadError = (status: number, text: string) => {
        const raw = String(text || "");
        const xmlCode = raw.match(/<Code>([^<]+)<\/Code>/i)?.[1]?.trim() || "";
        const xmlMsg = raw.match(/<Message>([^<]+)<\/Message>/i)?.[1]?.trim() || "";
        const jsonErr = raw.match(/\"error\"\s*:\s*\"([^\"]+)\"/i)?.[1]?.trim() || "";
        const merged = `${xmlCode} ${xmlMsg} ${jsonErr}`.trim();
        if (/NoSuchUpload/i.test(merged)) {
          return "分片上传会话已失效，请重试上传（系统会自动重建会话）。";
        }
        if (merged) return toChineseErrorMessage(merged, `上传失败（状态码：${status}）`);
        return `上传失败（状态码：${status}）`;
      };

      if (signal) {
        if (signal.aborted) {
          reject(new Error("上传已中止"));
          return;
        }
        const onAbort = () => {
          try {
            xhr.abort();
          } catch {
            // ignore
          }
        };
        signal.addEventListener("abort", onAbort, { once: true });
        xhr.addEventListener(
          "loadend",
          () => {
            signal.removeEventListener("abort", onAbort);
          },
          { once: true },
        );
      }

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable) {
          onProgress(evt.loaded, evt.total);
        } else {
          onProgress(evt.loaded, body.size);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(body.size, body.size);
          resolve({ etag: xhr.getResponseHeader("ETag") });
        } else {
          reject(new Error(parseUploadError(xhr.status, xhr.responseText)));
        }
      };
      xhr.onerror = () => reject(new Error("网络异常，请重试"));
      xhr.onabort = () => reject(new Error("上传已中止"));
      xhr.send(body);
    });
  };

  const uploadSingleFile = async (
    _taskId: string,
    bucket: string,
    key: string,
    file: File,
    conflictPolicy: UploadConflictPolicy,
    onLoaded: (loaded: number) => void,
    signal?: AbortSignal,
	  ) => {
	    let signRes: Response;
	    try {
	      signRes = await fetchWithAuth("/api/files", {
	        method: "POST",
	        body: JSON.stringify({ bucket, key, contentType: file.type, conflictPolicy }),
	      });
	    } catch (err: unknown) {
	      const msg = err instanceof Error ? err.message : String(err);
	      throw new Error(`请求上传签名失败：${msg}`);
	    }
	    const signData = await readJsonSafe(signRes);
	    if (!signRes.ok || !signData.url) throw new Error(toChineseErrorMessage(signData.error, `上传签名失败（状态码：${signRes.status}）`));
      const primaryUrl = String(signData.url ?? "");
      const fallbackUrl = String(signData.proxyUrl ?? "").trim();
      const uploadHeaders = signData.uploadHeaders && typeof signData.uploadHeaders === "object"
        ? signData.uploadHeaders as Record<string, string>
        : undefined;
      try {
        await xhrPut(primaryUrl, file, file.type, (loaded) => onLoaded(loaded), signal, uploadHeaders);
      } catch (firstError) {
        if (fallbackUrl && fallbackUrl !== primaryUrl) {
          await xhrPut(fallbackUrl, file, file.type, (loaded) => onLoaded(loaded), signal, uploadHeaders);
          return;
        }
        throw firstError;
      }
	  };

  const uploadMultipartFile = async (
    taskId: string,
    bucket: string,
    key: string,
    file: File,
    conflictPolicy: UploadConflictPolicy,
    onLoaded: (loaded: number) => void,
    signal?: AbortSignal,
    resetRetried = false,
  ) => {
    // R2 multipart parts should be >= 5MiB (except the last part). Choose a part size that
    // yields a few parts even for medium files, so we can upload parts in parallel and improve
    // throughput on networks where a single connection is slow.
    const pickPartSize = (size: number) => {
      const MiB = 1024 * 1024;
      const min = 8 * MiB;
      const max = 64 * MiB;
      const targetParts = 6;
      const raw = Math.ceil(size / targetParts);
      const clamped = Math.max(min, Math.min(max, raw));
      // Round up to whole MiB to avoid odd sizes.
      return Math.ceil(clamped / MiB) * MiB;
    };

    const resumeKey = getResumeKey(bucket, key, file);
    const existingTask = uploadTasksRef.current.find((t) => t.id === taskId);
    const existing = existingTask?.multipart;
    const persisted = loadResumeRecord(resumeKey);

    let uploadId: string | null = existing?.uploadId ?? persisted?.uploadId ?? null;
    let uploadKey: string | null = existing?.uploadKey ?? persisted?.uploadKey ?? null;
    let partSize = existing?.partSize ?? persisted?.partSize ?? pickPartSize(file.size);
    let partsMap: Record<string, string> = existing?.parts ?? persisted?.parts ?? {};

    const isValidPartSize = (value: number) =>
      Number.isFinite(value) && Number.isInteger(value) && value >= 5 * 1024 * 1024;
    const shouldResetMultipartSession = (message: string) => {
      const raw = String(message || "");
      return (
        raw.includes("NoSuchUpload") ||
        raw.includes("nosuchupload") ||
        raw.includes("分片上传会话已失效") ||
        raw.includes("目标资源不存在：请检查桶名、路径或文件名。")
      );
    };

    if (resetRetried) {
      // On reset retry we must force a brand-new multipart session.
      // Do not trust in-memory task state because it may still hold stale uploadId.
      uploadId = null;
      uploadKey = null;
      partsMap = {};
      partSize = pickPartSize(file.size);
      deleteResumeRecord(resumeKey);
    }

    // If the persisted record doesn't match the file, ignore it.
    if (
      persisted &&
      (persisted.size !== file.size ||
        persisted.lastModified !== file.lastModified ||
        !isValidPartSize(persisted.partSize) ||
        !persisted.uploadId ||
        !persisted.uploadKey ||
        typeof persisted.parts !== "object")
    ) {
      uploadId = existing?.uploadId ?? null;
      uploadKey = existing?.uploadKey ?? null;
      partsMap = existing?.parts ?? {};
      deleteResumeRecord(resumeKey);
    }

    if (!isValidPartSize(partSize)) {
      partSize = pickPartSize(file.size);
      partsMap = {};
      uploadId = null;
      uploadKey = null;
      deleteResumeRecord(resumeKey);
    }

	    if (!uploadId || !uploadKey) {
	      let createRes: Response;
	      try {
	        createRes = await fetchWithAuth("/api/multipart", {
	          method: "POST",
	          body: JSON.stringify({ action: "create", bucket, key, contentType: file.type, conflictPolicy }),
	        });
	      } catch (err: unknown) {
	        const msg = err instanceof Error ? err.message : String(err);
	        throw new Error(`创建分片上传失败：${msg}`);
	      }
	      const createData = await readJsonSafe(createRes);
	      if (!createRes.ok || !createData.uploadId || !createData.uploadKey) {
          throw new Error(toChineseErrorMessage(createData.error, `创建分片上传失败（状态码：${createRes.status}）`));
        }
	      uploadId = createData.uploadId as string;
	      uploadKey = createData.uploadKey as string;
	      partsMap = {};
	      partSize = pickPartSize(file.size);
	    }

    const partCount = Math.ceil(file.size / partSize);
    const normalizedPartsMap: Record<string, string> = {};
    for (const [pn, etag] of Object.entries(partsMap)) {
      const partNumber = Number.parseInt(pn, 10);
      if (!Number.isFinite(partNumber) || partNumber <= 0 || partNumber > partCount) continue;
      if (typeof etag !== "string" || !etag.trim()) continue;
      normalizedPartsMap[String(partNumber)] = etag;
    }
    partsMap = normalizedPartsMap;

    updateUploadTask(taskId, (t) => ({
      ...t,
      resumeKey,
      multipart: { uploadId: uploadId as string, uploadKey: uploadKey as string, partSize, parts: partsMap },
    }));

    upsertResumeRecord(resumeKey, {
      bucket,
      key,
      size: file.size,
      lastModified: file.lastModified,
      name: file.name,
      uploadId: uploadId as string,
      uploadKey: uploadKey as string,
      partSize,
      parts: partsMap,
    });

    const inFlightLoaded = new Map<number, number>();
    const inFlightLoadedPeak = new Map<number, number>();
    const partSizeByNumber = (partNumber: number) => {
      const start = (partNumber - 1) * partSize;
      const end = Math.min(file.size, start + partSize);
      return Math.max(0, end - start);
    };
    let committedBytes = Object.keys(partsMap).reduce((acc, pn) => {
      const n = Number.parseInt(pn, 10);
      if (!Number.isFinite(n) || n <= 0) return acc;
      return acc + partSizeByNumber(n);
    }, 0);
    const emitLoaded = () => {
      const inFlightBytes = Array.from(inFlightLoaded.values()).reduce((a, b) => a + b, 0);
      onLoaded(Math.min(file.size, committedBytes + inFlightBytes));
    };
    emitLoaded();

    const concurrency = Math.min(6, partCount);
    let nextPart = 1;
    let aborted = false;

    const uploadPart = async (partNumber: number) => {
      // Skip uploaded parts (resume).
      if (partsMap[String(partNumber)]) return;
      const start = (partNumber - 1) * partSize;
      const end = Math.min(file.size, start + partSize);
      const blob = file.slice(start, end);

	      let signRes: Response;
	      try {
	        signRes = await fetchWithAuth("/api/multipart", {
	          method: "POST",
	          body: JSON.stringify({ action: "signPart", bucket, key, uploadId, uploadKey, partNumber }),
	        });
	      } catch (err: unknown) {
	        const msg = err instanceof Error ? err.message : String(err);
	        throw new Error(`获取分片上传签名失败：${msg}`);
	      }
	      const signData = await readJsonSafe(signRes);
	      if (!signRes.ok || !signData.url) {
          throw new Error(toChineseErrorMessage(signData.error, `分片签名失败（状态码：${signRes.status}）`));
        }
      const primaryUrl = String(signData.url ?? "");
      const fallbackUrl = String(signData.proxyUrl ?? "").trim();

	      let etag: string | null = null;
	      try {
        const onPartProgress = (loaded: number, total: number) => {
          const safeLoaded = Math.min(loaded, total);
          const prevPeak = inFlightLoadedPeak.get(partNumber) ?? 0;
          const nextLoaded = Math.max(prevPeak, safeLoaded);
          inFlightLoadedPeak.set(partNumber, nextLoaded);
          inFlightLoaded.set(partNumber, nextLoaded);
          emitLoaded();
        };
        try {
          const putRes = await xhrPut(primaryUrl, blob, file.type, onPartProgress, signal);
          etag = putRes.etag;
        } catch (firstErr) {
          if (fallbackUrl && fallbackUrl !== primaryUrl) {
            const putRes = await xhrPut(fallbackUrl, blob, file.type, onPartProgress, signal);
            etag = putRes.etag;
          } else {
            throw firstErr;
          }
        }
	      } finally {
	        if (!etag) {
	          inFlightLoaded.delete(partNumber);
	          emitLoaded();
	        }
	      }
	      if (!etag) throw new Error("上传响应缺少 ETag");
        inFlightLoadedPeak.delete(partNumber);
	      inFlightLoaded.delete(partNumber);
      committedBytes = Math.min(file.size, committedBytes + blob.size);
      emitLoaded();
      partsMap[String(partNumber)] = etag;

      updateUploadTask(taskId, (t) =>
        t.multipart
          ? { ...t, multipart: { ...t.multipart, parts: { ...t.multipart.parts, [String(partNumber)]: etag } } }
          : t,
      );

      upsertResumeRecord(resumeKey, {
        bucket,
        key,
        size: file.size,
        lastModified: file.lastModified,
        name: file.name,
        uploadId: uploadId as string,
        uploadKey: uploadKey as string,
        partSize,
        parts: partsMap,
      });
    };

    const worker = async () => {
      for (;;) {
        if (aborted) return;
        const partNumber = nextPart++;
        if (partNumber > partCount) return;
        await uploadPart(partNumber);
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, partCount) }, worker));
      const parts = Object.entries(partsMap)
        .map(([pn, etag]) => ({ partNumber: Number.parseInt(pn, 10), etag }))
        .filter((p) => Number.isFinite(p.partNumber) && p.partNumber > 0)
        .sort((a, b) => a.partNumber - b.partNumber);
      let completeRes: Response;
      try {
        completeRes = await fetchWithAuth("/api/multipart", {
          method: "POST",
          body: JSON.stringify({ action: "complete", bucket, key, uploadId, uploadKey, conflictPolicy, parts }),
        });
	      } catch (err: unknown) {
	        const msg = err instanceof Error ? err.message : String(err);
	        throw new Error(`完成分片上传失败：${msg}`);
	      }
      const completeData = await readJsonSafe(completeRes);
      if (!completeRes.ok) {
          const completeMessage = toChineseErrorMessage(completeData.error, `完成分片上传失败（状态码：${completeRes.status}）`);
          const shouldResetAndRetry =
            !resetRetried &&
            (String(completeData?.error ?? completeMessage).includes("All non-trailing parts must have the same length") ||
              String(completeData?.error ?? completeMessage).includes("InvalidPart") ||
              String(completeData?.error ?? completeMessage).includes("InvalidPartOrder") ||
              shouldResetMultipartSession(completeMessage));
          if (shouldResetAndRetry) {
            await fetchWithAuth("/api/multipart", {
              method: "POST",
              body: JSON.stringify({ action: "abort", bucket, key, uploadId, uploadKey }),
            }).catch(() => {});
            deleteResumeRecord(resumeKey);
            updateUploadTask(taskId, (t) => ({ ...t, loaded: 0, multipart: undefined }));
            onLoaded(0);
            await uploadMultipartFile(taskId, bucket, key, file, conflictPolicy, onLoaded, signal, true);
            return;
          }
          throw new Error(completeMessage);
        }
      deleteResumeRecord(resumeKey);
    } catch (err) {
      aborted = true;
      const current = uploadTasksRef.current.find((t) => t.id === taskId);
      const status = current?.status;
      const abortedByUser = signal?.aborted === true;
      const errorMessage = err instanceof Error ? err.message : String(err ?? "");
      if (abortedByUser && status === "paused") {
        // Keep uploadId/parts for resume.
      } else if (abortedByUser && status === "canceled") {
        await fetchWithAuth("/api/multipart", {
          method: "POST",
          body: JSON.stringify({ action: "abort", bucket, key, uploadId, uploadKey }),
        }).catch(() => {});
        deleteResumeRecord(resumeKey);
      } else if (errorMessage.includes("已存在同名文件") || errorMessage.includes("已阻止覆盖")) {
        deleteResumeRecord(resumeKey);
        updateUploadTask(taskId, (t) => ({ ...t, multipart: undefined }));
      } else if (!resetRetried && shouldResetMultipartSession(errorMessage)) {
        await fetchWithAuth("/api/multipart", {
          method: "POST",
          body: JSON.stringify({ action: "abort", bucket, key, uploadId, uploadKey }),
        }).catch(() => {});
        deleteResumeRecord(resumeKey);
        updateUploadTask(taskId, (t) => ({ ...t, loaded: 0, multipart: undefined }));
        onLoaded(0);
        await uploadMultipartFile(taskId, bucket, key, file, conflictPolicy, onLoaded, signal, true);
        return;
      } else {
        // Keep resume record on transient errors; user can retry/resume.
      }
      throw err;
    }
  };

  const replaceUploadTasks = (updater: (tasks: UploadTask[]) => UploadTask[]) => {
    const nextTasks = updater(uploadTasksRef.current);
    uploadTasksRef.current = nextTasks;
    setUploadTasks(nextTasks);
  };

  const updateUploadTask = (id: string, updater: (t: UploadTask) => UploadTask) => {
    replaceUploadTasks((prev) => prev.map((t) => (t.id === id ? updater(t) : t)));
  };

  const pauseUploadTask = (id: string) => {
    replaceUploadTasks((prev) =>
      prev.map((t) => (t.id === id && t.status === "uploading" ? { ...t, status: "paused", speedBps: 0 } : t)),
    );
    setUploadQueuePaused(true);
    uploadControllersRef.current.get(id)?.abort();
    setToast({ kind: "info", message: "上传已暂停，可稍后继续" });
  };

  const resumeUploadTask = (id: string) => {
    replaceUploadTasks((prev) =>
      prev.map((t) =>
        t.id === id && (t.status === "paused" || t.status === "error")
          ? { ...t, status: "queued", speedBps: 0, startedAt: undefined, error: undefined }
          : t,
      ),
    );
    setUploadQueuePaused(false);
    setToast({ kind: "info", message: "已继续上传" });
    setTimeout(() => processUploadQueue(), 0);
  };

  const abortMultipartForTask = async (taskId: string) => {
    const t = uploadTasksRef.current.find((x) => x.id === taskId);
    if (!t?.multipart?.uploadId) return true;
    try {
      const response = await fetchWithAuth("/api/multipart", {
        method: "POST",
      body: JSON.stringify({ action: "abort", bucket: t.bucket, key: t.key, uploadId: t.multipart.uploadId, uploadKey: t.multipart.uploadKey }),
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      if (t.resumeKey) deleteResumeRecord(t.resumeKey);
    }
  };

  const cancelUploadTask = (id: string) => {
    replaceUploadTasks((prev) =>
      prev.map((t) => (t.id === id && (t.status === "queued" || t.status === "uploading" || t.status === "paused") ? { ...t, status: "canceled", speedBps: 0 } : t)),
    );
    uploadControllersRef.current.get(id)?.abort();
    void abortMultipartForTask(id).then((serverCleaned) => {
      setToast(serverCleaned
        ? { kind: "info", message: "上传已取消" }
        : { kind: "warning", message: "已停止本地上传，但服务端分片清理失败" });
    });
  };

  const processUploadQueue = async () => {
    if (uploadProcessingRef.current) return;
    if (uploadQueuePausedRef.current) return;
    uploadProcessingRef.current = true;
    let completedCount = 0;
    let failedCount = 0;
    try {
      for (;;) {
        if (uploadQueuePausedRef.current) break;
        const next = uploadTasksRef.current.find((t) => t.status === "queued");
        if (!next) break;

        const controller = new AbortController();
        uploadControllersRef.current.set(next.id, controller);
        const taskStartedAt = performance.now();

        updateUploadTask(next.id, (t) => ({
          ...t,
          status: "uploading",
          startedAt: taskStartedAt,
          loaded: typeof t.loaded === "number" && t.loaded > 0 ? t.loaded : 0,
          speedBps: 0,
          error: undefined,
        }));

        // Prefer multipart for most files to improve throughput on some networks/regions.
        // Keep small files as single PUT to reduce overhead.
        // Respect deployment constraints: keep files over 70MB on multipart path.
        // <=70MB uses direct PUT, >70MB uses multipart upload.
        const threshold = 70 * 1024 * 1024;
        const supportsMultipart = buckets.find((bucket) => bucket.id === next.bucket)?.supportsMultipart !== false;
        const uploadFn = supportsMultipart && next.file.size >= threshold ? uploadMultipartFile : uploadSingleFile;

        const speedPoints: Array<{ at: number; loaded: number }> = [
          { at: taskStartedAt, loaded: Math.max(0, next.loaded ?? 0) },
        ];
        let smoothedSpeedBps = 0;
        let lastLoaded = Math.max(0, next.loaded ?? 0);
        let lastUiUpdateAt = taskStartedAt;

        try {
          await uploadFn(next.id, next.bucket, next.key, next.file, next.conflictPolicy, (loaded) => {
            const now = performance.now();
            const safeLoaded = Math.max(0, loaded);
            const normalizedLoaded = Math.max(lastLoaded, safeLoaded);
            lastLoaded = normalizedLoaded;
            speedPoints.push({ at: now, loaded: normalizedLoaded });
            while (speedPoints.length > 2 && now - speedPoints[0].at > 3000) {
              speedPoints.shift();
            }
            const base = speedPoints[0];
            const deltaBytes = Math.max(0, normalizedLoaded - base.loaded);
            const deltaSec = Math.max(0.5, (now - base.at) / 1000);
            const instantSpeed = deltaBytes / deltaSec;
            smoothedSpeedBps =
              smoothedSpeedBps > 0 ? smoothedSpeedBps * 0.8 + instantSpeed * 0.2 : instantSpeed;
            const elapsedSec = Math.max(0.5, (now - taskStartedAt) / 1000);
            const avgSpeed = normalizedLoaded / elapsedSec;
            let displaySpeed = smoothedSpeedBps;
            if (Number.isFinite(avgSpeed) && avgSpeed > 0) {
              displaySpeed = Math.min(displaySpeed, avgSpeed * 1.6 + 512 * 1024);
            }
            displaySpeed = Math.min(Math.max(0, displaySpeed), 300 * 1024 * 1024);
            const shouldUpdateSpeed = now - lastUiUpdateAt >= 120;
            if (shouldUpdateSpeed) lastUiUpdateAt = now;

            updateUploadTask(next.id, (t) => ({
              ...t,
              loaded: Math.max(t.loaded, normalizedLoaded),
              speedBps: shouldUpdateSpeed && Number.isFinite(displaySpeed) ? displaySpeed : t.speedBps,
            }));
          }, controller.signal);

          updateUploadTask(next.id, (t) => ({ ...t, status: "done", loaded: t.file.size, speedBps: 0, multipart: undefined }));
          completedCount += 1;
          invalidateFileListCache(next.bucket);
          scheduleUploadListRefresh(next.bucket);
          if (next.resumeKey) deleteResumeRecord(next.resumeKey);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          const current = uploadTasksRef.current.find((t) => t.id === next.id);
          if (current?.status === "paused" || current?.status === "canceled") {
            // keep status
          } else {
            updateUploadTask(next.id, (t) => ({ ...t, status: "error", error: message, speedBps: 0 }));
            failedCount += 1;
          }
        } finally {
          uploadControllersRef.current.delete(next.id);
        }
      }
    } finally {
      uploadProcessingRef.current = false;
      if (completedCount > 0 || failedCount > 0) {
        setToast({
          kind: failedCount === 0 ? "success" : completedCount === 0 ? "error" : "warning",
          message: failedCount === 0
            ? `上传完成：${completedCount} 项`
            : completedCount === 0
              ? `上传失败：${failedCount} 项，请在传输记录中查看原因`
              : `上传完成 ${completedCount} 项，失败 ${failedCount} 项`,
        });
      }
    }
  };

  useEffect(() => {
    if (uploadQueuePaused || !uploadTasks.some((task) => task.status === "queued")) return;
    const timer = window.setTimeout(() => {
      void processUploadQueue();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [uploadQueuePaused, uploadTasks]);

  const normalizeUploadRelativePath = (rawPath: string) => {
    const parts = rawPath
      .replace(/\\/g, "/")
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return null;
    if (parts.some((s) => s === "." || s === "..")) return null;
    return parts.join("/");
  };

  const enqueueUploadFiles = async (filesToUpload: File[], mode: "file" | "folder") => {
    if (!canUploadObject) {
      setToast("当前身份没有上传权限");
      return;
    }
    if (!selectedBucket) return;
    if (!filesToUpload.length) {
      setToast(mode === "folder" ? "未选择文件夹" : "未选择文件");
      return;
    }

    const prefix = path.length > 0 ? `${path.join("/")}/` : "";
    let skippedInvalid = 0;
    const candidates: Array<{ file: File; key: string }> = [];

    for (const file of filesToUpload) {
      const rawRelative = mode === "folder" ? file.webkitRelativePath || file.name : file.name;
      const relativePath = normalizeUploadRelativePath(rawRelative);
      if (!relativePath) {
        skippedInvalid += 1;
        continue;
      }
      const key = `${prefix}${relativePath}`;
      candidates.push({ file, key });
    }

    if (!candidates.length) {
      setToast(mode === "folder" ? "所选文件夹中没有可上传文件" : "没有可上传文件");
      return;
    }

    const initialAvailableSlots = Math.max(0, MAX_UPLOAD_TASKS - uploadTasksRef.current.length);
    if (initialAvailableSlots === 0) {
      setToast({ kind: "warning", message: `上传队列已满（最多 ${MAX_UPLOAD_TASKS} 条）` });
      return;
    }
    const plannedCandidates = candidates.slice(0, initialAvailableSlots);
    const candidateKeys = plannedCandidates.map((item) => item.key);
    const existingKeys = new Set(files.map((item) => item.key));
    const getConflictNames = (occupiedKeys: Set<string>) => {
      const occupied = new Set(occupiedKeys);
      const names: string[] = [];
      for (const candidate of plannedCandidates) {
        if (occupied.has(candidate.key)) names.push(candidate.file.name);
        occupied.add(candidate.key);
      }
      return Array.from(new Set(names)).slice(0, 4);
    };

    // Start the authoritative R2 check immediately, but do not make a locally known
    // conflict wait for that network round trip before showing the decision dialog.
    const conflictCheckPromise = (async () => {
      try {
        const checkResponse = await fetchWithAuth("/api/files", {
          method: "POST",
          body: JSON.stringify({ action: "check_conflicts", bucket: selectedBucket, keys: candidateKeys }),
        });
        const checkData = await readJsonSafe(checkResponse);
        if (!checkResponse.ok || !Array.isArray(checkData.conflicts)) {
          throw new Error(toChineseErrorMessage(checkData.error, "无法检查同名文件"));
        }
        return {
          ok: true as const,
          conflicts: checkData.conflicts.filter((key: unknown): key is string => typeof key === "string" && Boolean(key)),
        };
      } catch (error) {
        return { ok: false as const, error };
      }
    })();

    const localConflictCount = countUploadKeyConflicts(candidateKeys, existingKeys);
    const localDecisionPromise = localConflictCount > 0
      ? openUploadConflictDialog({
          count: localConflictCount,
          names: getConflictNames(existingKeys),
        })
      : null;

    const conflictCheck = await conflictCheckPromise;
    if (!conflictCheck.ok) {
      if (localDecisionPromise) resolveUploadConflictDialog("cancel");
      setToast({
        kind: "error",
        message: `为防止覆盖原文件，本次上传已取消：${toChineseErrorMessage(conflictCheck.error, "无法检查同名文件")}`,
      });
      return;
    }
    for (const key of conflictCheck.conflicts) existingKeys.add(key);

    const conflictCount = countUploadKeyConflicts(candidateKeys, existingKeys);
    let conflictDecision: Exclude<UploadConflictDecision, "cancel"> = "keep-both";
    if (localDecisionPromise || conflictCount > 0) {
      const decision = localDecisionPromise
        ? await localDecisionPromise
        : await openUploadConflictDialog({
            count: conflictCount,
            names: getConflictNames(existingKeys),
          });
      if (decision === "cancel") {
        setToast({ kind: "info", message: "已取消本次上传" });
        return;
      }
      conflictDecision = decision;
    }

    const plans = planUploadKeys(candidateKeys, existingKeys, conflictDecision);
    const renamedCount = plans.filter((plan, index) => plan.key !== candidateKeys[index]).length;
    const replacementCount = plans.filter((plan) => plan.conflictPolicy === "replace").length;
    const newTasks: UploadTask[] = plannedCandidates.map(({ file }, index) => {
      const plan = plans[index];
      return {
        id: (globalThis.crypto?.randomUUID?.() as string | undefined) ?? `${Date.now()}_${Math.random().toString(16).slice(2)}`,
        bucket: selectedBucket,
        conflictPolicy: plan.conflictPolicy,
        file,
        key: plan.key,
        resumeKey: getResumeKey(selectedBucket, plan.key, file),
        loaded: 0,
        speedBps: 0,
        status: "queued",
      };
    });

    const availableSlots = Math.max(0, MAX_UPLOAD_TASKS - uploadTasksRef.current.length);
    const acceptedTasks = newTasks.slice(0, availableSlots);
    const skippedByLimit = Math.max(0, candidates.length - acceptedTasks.length);

    if (acceptedTasks.length > 0) {
      replaceUploadTasks((prev) => [...acceptedTasks, ...prev].slice(0, MAX_UPLOAD_TASKS));
      setUploadPanelTab("uploading");
      setUploadPanelOpen(true);
      setTimeout(() => processUploadQueue(), 0);
    }

    const notes: string[] = [];
    if (renamedCount > 0) notes.push(`已自动重命名 ${renamedCount} 个同名文件`);
    if (replacementCount > 0) notes.push(`将替换 ${replacementCount} 个同名文件，旧版会进入回收站`);
    if (skippedInvalid > 0) notes.push(`跳过 ${skippedInvalid} 个异常路径`);
    if (skippedByLimit > 0) notes.push(`超出队列上限未加入 ${skippedByLimit} 个（最多 ${MAX_UPLOAD_TASKS} 条）`);
    if (acceptedTasks.length === 0) {
      setToast({ kind: "warning", message: notes[0] ?? `上传队列已满（最多 ${MAX_UPLOAD_TASKS} 条）` });
      return;
    }
    setToast({
      kind: notes.length ? "warning" : "success",
      message: notes.length ? `已加入 ${acceptedTasks.length} 个上传任务（${notes.join("，")}）` : `已加入 ${acceptedTasks.length} 个上传任务`,
    });
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    setUploadPanelTab("uploading");
    void enqueueUploadFiles(files, "file");
    e.target.value = "";
  };

  const handleFolderUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    setUploadPanelTab("uploading");
    void enqueueUploadFiles(files, "folder");
    e.target.value = "";
  };

  const openUploadPicker = (mode: "file" | "folder", opts?: { preferPanelIfTasks?: boolean }) => {
    if (!selectedBucket) return;
    if (!canUploadObject) {
      setToast("当前身份没有上传权限");
      return;
    }
    void opts;
    if (mode === "folder") folderInputRef.current?.click();
    else fileInputRef.current?.click();
  };

  const dragEventHasFiles = (dataTransfer: DataTransfer | null) => {
    if (!dataTransfer) return false;
    return Array.from(dataTransfer.types ?? []).includes("Files");
  };

  const resetDragUploadState = () => {
    dragUploadDepthRef.current = 0;
    setDragUploadActive(false);
  };

  const handleFileListDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!dragEventHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragUploadDepthRef.current += 1;
    if (fileSpace === "files" && selectedBucket && canUploadObject) {
      setDragUploadActive(true);
    }
  };

  const handleFileListDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!dragEventHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = fileSpace === "files" && selectedBucket && canUploadObject ? "copy" : "none";
  };

  const handleFileListDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!dragEventHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragUploadDepthRef.current = Math.max(0, dragUploadDepthRef.current - 1);
    if (dragUploadDepthRef.current === 0) setDragUploadActive(false);
  };

  const handleFileListDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!dragEventHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    resetDragUploadState();
    if (fileSpace !== "files") {
      setToast(fileSpace === "trash" ? "回收站内不可上传文件" : "收藏夹内不可上传文件");
      return;
    }
    if (!selectedBucket) return;
    if (!canUploadObject) {
      setToast("当前身份没有上传权限");
      return;
    }
    const droppedFiles = Array.from(e.dataTransfer.files ?? []);
    void enqueueUploadFiles(droppedFiles, "file");
  };

  const toggleUploadPanelFromButton = () => {
    if (!selectedBucket) return;
    setUploadPanelOpen((prev) => !prev);
  };

  const clearMobileLongPress = () => {
    if (mobileLongPressTimerRef.current) {
      clearTimeout(mobileLongPressTimerRef.current);
      mobileLongPressTimerRef.current = null;
    }
  };

  const startMobileLongPress = (item: FileItem) => {
    clearMobileLongPress();
    mobileLongPressHandledRef.current = false;
    mobileLongPressTimerRef.current = setTimeout(() => {
      mobileLongPressHandledRef.current = true;
      setSelectedItem(item);
      setSelectedKeys(new Set([item.key]));
      if (navigator.vibrate) navigator.vibrate(12);
    }, 460);
  };

  // --- 视图数据处理 ---
  const recycleTypeOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: CompactMultiSelectOption[] = [];
    const source = recycleFilterSourceItems.length ? recycleFilterSourceItems : files;
    for (const item of source) {
      if (!item.trashId) continue;
      const label = getFileTypeLabel(item);
      if (!label || seen.has(label)) continue;
      seen.add(label);
      options.push({ value: label, label });
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, "zh-CN", { numeric: true, sensitivity: "base" }));
  }, [files, recycleFilterSourceItems]);
  const recycleActorOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: CompactMultiSelectOption[] = [];
    const source = recycleFilterSourceItems.length ? recycleFilterSourceItems : files;
    for (const item of source) {
      if (!item.trashId) continue;
      const value = (item.deletedBy || item.deletedByEmail || "").trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      options.push({ value, label: value });
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, "zh-CN", { numeric: true, sensitivity: "base" }));
  }, [files, recycleFilterSourceItems]);

  const recycleVisibleFiles = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const typeSet = new Set(recycleTypeFilters.map((value) => value.trim()).filter(Boolean));
    const actorSet = new Set(recycleActorFilters.map((value) => value.trim()).filter(Boolean));
    const fromTs = recycleDateFrom ? Date.parse(`${recycleDateFrom}T00:00:00`) : NaN;
    const toTs = recycleDateTo ? Date.parse(`${recycleDateTo}T23:59:59`) : NaN;
    const textCmp = (a: string, b: string) => a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });

    return files
      .filter((item) => item.trashId)
      .filter((item) => {
        if (term) {
          const haystack = [
            item.name,
            item.key,
            item.originalPath ?? "",
            item.deletedBy ?? "",
            getFileTypeLabel(item),
          ].join(" ").toLowerCase();
          if (!haystack.includes(term)) return false;
        }
        if (typeSet.size > 0 && !typeSet.has(getFileTypeLabel(item).trim())) return false;
        const actorKey = (item.deletedBy || item.deletedByEmail || "").trim();
        if (actorSet.size > 0 && !actorSet.has(actorKey)) return false;
        const deletedTs = Date.parse(item.deletedAt ?? "");
        if (Number.isFinite(fromTs) && (!Number.isFinite(deletedTs) || deletedTs < fromTs)) return false;
        if (Number.isFinite(toTs) && (!Number.isFinite(deletedTs) || deletedTs > toTs)) return false;
        return true;
      })
      .sort((a, b) => {
        const at = Date.parse(a.deletedAt ?? "");
        const bt = Date.parse(b.deletedAt ?? "");
        const aTime = Number.isFinite(at) ? at : -1;
        const bTime = Number.isFinite(bt) ? bt : -1;
        if (aTime !== bTime) return bTime - aTime;
        return textCmp(a.name, b.name);
      });
  }, [files, recycleActorFilters, recycleDateFrom, recycleDateTo, recycleTypeFilters, searchTerm]);

  const filteredFiles = useMemo(() => {
    if (fileSpace === "trash") return recycleVisibleFiles;
    const term = searchTerm.trim();
    const base =
      term && fileSpace === "files"
        ? searchResults
        : term
          ? files.filter((item) => {
              const haystack = [
                item.name,
                item.key,
                item.originalPath ?? "",
                item.deletedBy ?? "",
              ].join(" ").toLowerCase();
              return haystack.includes(term.toLowerCase());
            })
          : files;
    const list = [...base];
    const textCmp = (a: string, b: string) => a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });

    const typeRank = (item: FileItem) => (item.type === "folder" ? 0 : 1);
    const fileExt = (item: FileItem) => (item.type === "file" ? getFileExt(item.name) : "");
    const ts = (item: FileItem) => {
      const n = Date.parse(item.lastModified ?? "");
      return Number.isFinite(n) ? n : -1;
    };
    const direction = fileSortDirection === "asc" ? 1 : -1;

    list.sort((a, b) => {
      const rankDiff = typeRank(a) - typeRank(b);
      if (rankDiff !== 0) return rankDiff;

      if (fileSortKey === "size") {
        if (a.type === "file" && b.type === "file") {
          const bySize = (a.size ?? 0) - (b.size ?? 0);
          if (bySize !== 0) return bySize * direction;
        }
        return textCmp(a.name, b.name) * direction;
      }

      if (fileSortKey === "type") {
        const byType = textCmp(getFileTypeLabel(a), getFileTypeLabel(b));
        if (byType !== 0) return byType * direction;
        if (a.type === "file" && b.type === "file") {
          const byExt = textCmp(fileExt(a), fileExt(b));
          if (byExt !== 0) return byExt * direction;
        }
        return textCmp(a.name, b.name) * direction;
      }

      if (fileSortKey === "time") {
        const byTime = ts(a) - ts(b);
        if (byTime !== 0) return byTime * direction;
        return textCmp(a.name, b.name) * direction;
      }

      return textCmp(a.name, b.name) * direction;
    });

    return list;
  }, [
    fileSortDirection,
    fileSortKey,
    fileSpace,
    files,
    recycleVisibleFiles,
    searchResults,
    searchTerm,
  ]);

  const fileListResetKey = JSON.stringify([selectedBucket, fileSpace, path, searchTerm, fileSortKey, fileSortDirection, recycleTypeFilters, recycleActorFilters, recycleDateFrom, recycleDateTo]);
  const { visibleItems: visibleFiles, hasHiddenItems: hasHiddenFiles, showMore: showMoreFiles } = useFileListWindow(filteredFiles, fileListResetKey, fileListScrollRef);
  const isGlobalFileSearch = fileSpace === "files" && Boolean(searchTerm.trim());
  const hasMoreFiles = hasHiddenFiles || (isGlobalFileSearch && Boolean(searchCursor));
  const loadMoreFiles = () => {
    if (loading || fileListLoading || searchLoading || searchMoreLoading) return;
    if (hasHiddenFiles) {
      showMoreFiles();
    } else if (isGlobalFileSearch && selectedBucket) {
      void runGlobalSearch(selectedBucket, searchTerm, searchRequestSeqRef.current, searchCursor ?? undefined);
    }
  };
  const auditLogPageCount = Math.max(1, Math.ceil(auditLogs.length / auditLogPageSize));
  const paginatedAuditLogs = useMemo(
    () => auditLogs.slice((auditLogPage - 1) * auditLogPageSize, auditLogPage * auditLogPageSize),
    [auditLogPage, auditLogPageSize, auditLogs],
  );

  useEffect(() => {
    recycleFiltersRef.current = {
      types: recycleTypeFilters,
      actors: recycleActorFilters,
      dateFrom: recycleDateFrom,
      dateTo: recycleDateTo,
    };
  }, [recycleActorFilters, recycleDateFrom, recycleDateTo, recycleTypeFilters]);
  useEffect(() => {
    if (fileSpace !== "trash") return;
    setSelectedKeys(new Set());
    setSelectedItem(null);
  }, [fileSpace, recycleActorFilters, recycleDateFrom, recycleDateTo, recycleTypeFilters]);
  useEffect(() => {
    if (fileSpace !== "trash") return;
    const source = recycleFilterSourceItems.length ? recycleFilterSourceItems : files;
    setFiles(applyRecycleFilters(source));
  }, [fileSpace, recycleActorFilters, recycleDateFrom, recycleDateTo, recycleTypeFilters, searchTerm, recycleFilterSourceItems]);
  useEffect(() => setAuditLogPage(1), [auditLogQueryKeyword, auditLogActionFilters, auditLogActorFilters, auditLogDateFrom, auditLogDateTo, selectedBucket]);
  useEffect(() => {
    if (auditLogPage > auditLogPageCount) setAuditLogPage(auditLogPageCount);
  }, [auditLogPage, auditLogPageCount]);

  const filteredShareRecords = useMemo(() => {
    return shareRecords.filter((item) => item.status === shareStatusFilter);
  }, [shareRecords, shareStatusFilter]);
  const sharePageCount = Math.max(1, Math.ceil(filteredShareRecords.length / sharePageSize));
  const paginatedShareRecords = useMemo(
    () => filteredShareRecords.slice((sharePage - 1) * sharePageSize, sharePage * sharePageSize),
    [filteredShareRecords, sharePage, sharePageSize],
  );
  useEffect(() => setSharePage(1), [shareStatusFilter]);
  useEffect(() => {
    if (sharePage > sharePageCount) setSharePage(sharePageCount);
  }, [sharePage, sharePageCount]);

  const uploadSummary = useMemo(() => {
    const totalBytes = uploadTasks.reduce((acc, t) => acc + t.file.size, 0);
    const loadedBytes = uploadTasks.reduce((acc, t) => acc + Math.min(t.loaded, t.file.size), 0);
    const active = uploadTasks.filter((t) => isActiveUploadStatus(t.status)).length;
    const speedBps = uploadTasks.reduce((acc, t) => acc + (t.status === "uploading" ? t.speedBps : 0), 0);
    const pct = totalBytes ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
    return {
      active,
      total: uploadTasks.length,
      pct,
      speedText: formatSpeed(speedBps),
    };
  }, [uploadTasks]);

  const transferCenterPreviewActive = process.env.NODE_ENV === "development" && transferCenterPreview !== "off";
  const previewUploadTasks = useMemo<UploadTask[]>(() => {
    const bucket = selectedBucket || "interface-test-bucket";
    if (transferCenterPreview === "uploading") {
      const file = createTransferPreviewFile("产品演示视频-4K.mp4", 786_432_000, "video/mp4");
      return [{
        id: "interface-test-uploading",
        bucket,
        conflictPolicy: "reject",
        file,
        key: `界面测试/上传任务/${file.name}`,
        loaded: 482_344_960,
        speedBps: 18_874_368,
        status: "uploading",
      }];
    }
    if (transferCenterPreview === "uploaded") {
      const file = createTransferPreviewFile("品牌设计源文件.zip", 128_974_848, "application/zip");
      return [{
        id: "interface-test-uploaded",
        bucket,
        conflictPolicy: "reject",
        file,
        key: `界面测试/上传任务/${file.name}`,
        loaded: file.size,
        speedBps: 0,
        status: "done",
      }];
    }
    return [];
  }, [selectedBucket, transferCenterPreview]);
  const previewDownloadTasks = useMemo<DownloadTask[]>(() => {
    const bucket = selectedBucket || "interface-test-bucket";
    if (transferCenterPreview === "downloading") {
      return [{
        id: "interface-test-downloading",
        bucket,
        name: "项目素材归档.zip",
        kind: "archive",
        status: "downloading",
        completedItems: 37,
        totalItems: 64,
        loadedBytes: 356_515_840,
        totalBytes: 536_870_912,
        speedBps: 15_728_640,
        sources: [],
      }];
    }
    if (transferCenterPreview === "downloaded") {
      return [{
        id: "interface-test-downloaded",
        bucket,
        name: "季度项目报告.pdf",
        kind: "file",
        status: "done",
        completedItems: 1,
        totalItems: 1,
        loadedBytes: 25_690_112,
        totalBytes: 25_690_112,
        speedBps: 0,
        sources: [],
        resultLabel: "下载完成",
      }];
    }
    return [];
  }, [selectedBucket, transferCenterPreview]);
  const panelUploadTasks = transferCenterPreviewActive ? previewUploadTasks : uploadTasks;
  const panelDownloadTasks = transferCenterPreviewActive ? previewDownloadTasks : downloadTasks;
  const activeUploadTasks = useMemo(() => panelUploadTasks.filter((task) => isActiveUploadStatus(task.status)), [panelUploadTasks]);
  const completedUploadTasks = useMemo(() => panelUploadTasks.filter((task) => !isActiveUploadStatus(task.status)), [panelUploadTasks]);
  const activeDownloadTasks = useMemo(() => panelDownloadTasks.filter((task) => isActiveDownloadStatus(task.status)), [panelDownloadTasks]);
  const completedDownloadTasks = useMemo(() => panelDownloadTasks.filter((task) => !isActiveDownloadStatus(task.status)), [panelDownloadTasks]);
  const visibleUploadTasks = uploadPanelTab === "uploading" ? activeUploadTasks : uploadPanelTab === "uploaded" ? completedUploadTasks : [];
  const visibleDownloadTasks = uploadPanelTab === "downloading" ? activeDownloadTasks : uploadPanelTab === "downloaded" ? completedDownloadTasks : [];
  const allLoadingVisual = loadingTestMode === "all";
  const searchLoadingVisual = searchLoading || loadingTestMode === "search" || allLoadingVisual;
  const fileListLoadingVisual = fileListLoading || loadingTestMode === "file-list";
  const pageLoadingVisual = loadingTestMode === "page";
  const auditLogLoadingVisual = auditLogLoading || pageLoadingVisual;
  const shareListLoadingVisual = shareListLoading || pageLoadingVisual;
  const messagesLoadingVisual = messagesLoading || pageLoadingVisual;
  const teamMembersLoadingVisual = teamMembersLoading || pageLoadingVisual;
  const requestLoadingVisual = requestLoading || pageLoadingVisual;
  const platformLoadingVisual = platformLoading || pageLoadingVisual;
  const saveLoadingVisual = loadingTestMode === "save" || allLoadingVisual;
  const actionLoadingVisual = loadingTestMode === "action" || allLoadingVisual;
  const shareEditSavingVisual = shareEditSaving || saveLoadingVisual;
  const officeSavingVisual = officeSaving || saveLoadingVisual;
  const shareSubmittingVisual = shareSubmitting || actionLoadingVisual;
  const mkdirSubmittingVisual = mkdirSubmitting || actionLoadingVisual;
  const moveSubmittingVisual = moveSubmitting || actionLoadingVisual;
  const transferMotionPreviewActive = process.env.NODE_ENV === "development" && transferMotionPreview !== "off";
  const transferIconUploading = allLoadingVisual
    ? true
    : transferMotionPreviewActive
    ? transferMotionPreview === "upload" || transferMotionPreview === "both"
    : activeUploadTasks.some((task) => task.status === "queued" || task.status === "uploading");
  const transferIconDownloading = allLoadingVisual
    ? true
    : transferMotionPreviewActive
    ? transferMotionPreview === "download" || transferMotionPreview === "both"
    : activeDownloadTasks.some((task) => task.status === "preparing" || task.status === "downloading" || task.status === "packing");
  const transferButtonLabel = transferIconUploading && transferIconDownloading
    ? "正在传输"
    : transferIconUploading
      ? "正在上传"
      : transferIconDownloading
        ? "正在下载"
        : "传输中心";
  const showTransferCenterPreview = (mode: TransferCenterPreview) => {
    setTransferCenterPreview(mode);
    setTransferMotionPreview("off");
    if (mode === "off") return;
    setUploadPanelTab(mode);
    setUploadPanelOpen(true);
  };
  const runTransferPanelAction = (action: () => void) => {
    if (transferCenterPreviewActive) {
      setToast({ kind: "info", message: "当前为界面测试数据，不会执行真实传输操作" });
      return;
    }
    action();
  };

  const getIcon = (type: string, name: string, size: "xl" | "lg" | "sm" | "mobile" | "detail" | "detail-mobile" = "lg") => {
    const iconSizeClass =
      size === "detail-mobile"
        ? "h-10 w-10"
        : size === "detail"
        ? "h-[3.2rem] w-[3.2rem]"
        : size === "xl"
        ? "h-12 w-12 sm:h-14 sm:w-14"
        : size === "mobile"
          ? "h-[35px] w-[35px]"
        : size === "lg"
          ? "h-8 w-8"
          : "h-8 w-8";
    return (
      <img
        src={getFileIconSrc(type, name)}
        alt=""
        aria-hidden="true"
        className={`${iconSizeClass} shrink-0 object-contain block`}
        decoding="async"
        draggable={false}
      />
    );
  };

  if (restoringSession) {
    return (
      <div className="min-h-dvh bg-gradient-to-br from-slate-50 via-white to-slate-50 dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 px-4 sm:px-6 flex items-center justify-center">
        <div className="inline-flex items-center gap-3 rounded-full border border-gray-200 bg-white/90 px-4 py-2 text-sm text-gray-700 shadow-sm dark:border-gray-800 dark:bg-gray-900/90 dark:text-gray-200">
          <LoaderOrbit className="h-5 w-5" />
          <span>正在恢复登录状态</span>
        </div>
      </div>
    );
  }

  if (authRequired) {
    return (
      <AuthLandingPageIframe
        loading={loading}
        loginNotice={loginNotice}
        registerNotice={registerNotice}
        registerCodeCooldown={registerCodeCooldown}
        forgotOpen={forgotOpen}
        forgotEmail={forgotEmail}
        forgotCode={forgotCode}
        forgotNotice={forgotNotice}
        forgotCodeCooldown={forgotCodeCooldown}
        resetPasswordOpen={resetPasswordOpen}
        resetPasswordValue={resetPasswordValue}
        resetPasswordConfirmValue={resetPasswordConfirmValue}
        setForgotOpen={setForgotOpen}
        setForgotEmail={setForgotEmail}
        setForgotCode={setForgotCode}
        setResetPasswordOpen={setResetPasswordOpen}
        setResetPasswordValue={setResetPasswordValue}
        setResetPasswordConfirmValue={setResetPasswordConfirmValue}
        onOpenForgot={(email) => {
          setForgotEmail(email);
          setForgotCode("");
          setForgotNotice("");
          setForgotOpen(true);
        }}
        submitLogin={submitLogin}
        submitRegister={submitRegister}
        submitSendRegisterCode={submitSendRegisterCode}
        submitSendRecoveryCode={submitSendRecoveryCode}
        submitVerifyRecoveryCode={submitVerifyRecoveryCode}
        submitResetPasswordFromRecovery={submitResetPasswordFromRecovery}
      />
    );
  }

  // --- 渲染：登录界面 ---
  if (authRequired) {
    const showAnnouncementPanel = !isMobile || loginAnnouncementOpen;
    const authLoadingText = registerOpen ? "正在提交注册信息" : "正在验证账号信息";
    const legalDocs = LEGAL_DOCS;
    const legalDocsReady = LEGAL_TAB_ORDER.every((tab) => legalDocs[tab].trim().length > 0);
    const activeLegalDoc = legalDocs[legalActiveTab].replace(/^\s*#{1,6}\s*/gm, "");
    const activeLegalDocLines = activeLegalDoc.split("\n");
    const isLegalWarningLine = (line: string) => /^\s*【重点(?:提示|红线)】/.test(line);
    const getLegalLineText = (line: string) => line.replace(/^\s*【重点(?:提示|红线)】\s*/, "");
    return (
	      <div
	        className={`bg-gradient-to-br from-slate-50 via-white to-slate-50 dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 px-4 sm:px-6 font-sans text-gray-900 dark:text-gray-100 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] ${
	          isMobile
              ? showAnnouncementPanel
                ? "min-h-dvh overflow-y-auto"
                : "min-h-dvh flex items-center justify-center"
              : "h-dvh overflow-hidden flex items-center justify-center"
	        }`}
	      >
	        <div
	          className={`w-full max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-6 ${
	            isMobile ? (showAnnouncementPanel ? "h-auto items-start" : "h-auto items-center") : "h-full min-h-0 items-stretch"
	          }`}
	        >
          {/* 左侧：公告与说明 */}
          <section
            className={`min-h-0 rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col order-2 lg:order-1 dark:border-gray-800 dark:bg-gray-900 ${
              showAnnouncementPanel ? "" : "hidden"
            }`}
          >
            <div className="px-8 py-7 h-[168px] bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center">
              <div className="w-full">
                <h1 className="mt-2 text-3xl font-semibold tracking-tight">公告与说明</h1>
              </div>
            </div>

            <div className={["px-8 py-6 flex flex-col gap-5", isMobile ? "" : "grow overflow-y-auto"].filter(Boolean).join(" ")}>
              <div>
                <div className="text-xs font-semibold tracking-wide text-gray-500 dark:text-gray-400">平台优势</div>
                <ul className="mt-3 space-y-2 text-sm text-gray-800 dark:text-gray-200">
                  {LOGIN_PAGE.advantages.map((t) => (
                    <li key={t} className="flex gap-3">
                      <span className="mt-2 h-1.5 w-1.5 rounded-full bg-blue-600 flex-none" />
                      <span className="leading-relaxed">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-xs font-semibold tracking-wide text-gray-500 dark:text-gray-400">{LOGIN_PAGE.announcementTitle}</div>
                <div className="mt-3 rounded-2xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700 whitespace-pre-wrap leading-relaxed dark:border-gray-800 dark:bg-gray-950/30 dark:text-gray-200">
                  {LOGIN_PAGE.announcementText}
                </div>
              </div>

              <div className="mt-auto">
                <div className="text-xs font-semibold tracking-wide text-gray-500 dark:text-gray-400">导航</div>
                <nav className="mt-3 grid grid-cols-4 gap-2">
                  {LOGIN_LINKS.map((l) => {
                    const icon =
                      l.icon === "globe" ? (
                        <Globe className="w-5 h-5" />
                      ) : l.icon === "book" ? (
                        <BookOpen className="w-5 h-5" />
                      ) : l.icon === "about" ? (
                        <BadgeInfo className="w-5 h-5" />
                      ) : (
                        <Mail className="w-5 h-5" />
                      );

                    return (
                      <a
                        key={l.href}
                        href={l.href}
                        target={l.href.startsWith("mailto:") ? undefined : "_blank"}
                        rel={l.href.startsWith("mailto:") ? undefined : "noreferrer"}
                        className="group rounded-xl border border-gray-200 bg-white hover:bg-gray-50 transition-colors px-2 py-3 flex flex-col items-center justify-center gap-2 dark:border-gray-800 dark:bg-gray-950 dark:hover:bg-gray-900"
                      >
                        <div className="text-gray-700 group-hover:text-blue-600 transition-colors dark:text-gray-200 dark:group-hover:text-blue-300">
                          {icon}
                        </div>
                        <div className="text-[12px] text-gray-700 group-hover:text-blue-600 transition-colors dark:text-gray-200 dark:group-hover:text-blue-300">
                          {l.label}
                        </div>
                      </a>
                    );
                  })}
                </nav>

                <div className="mt-6 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                  <span>{LOGIN_PAGE.footer}</span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    版本号：V2.0
                  </span>
                </div>
              </div>
            </div>
          </section>

	          {/* 右侧：登录模块 */}
			          <section className="relative min-h-0 rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col order-1 lg:order-2 dark:border-gray-800 dark:bg-gray-900">
                <div className="px-6 py-4 sm:px-8 sm:py-7 sm:h-[168px] bg-blue-600 text-white flex items-center shrink-0">
                  <div className="flex items-center w-full">
                    <div className="shrink-0" style={{ width: "min(16rem, 36vw)", height: "2.8rem" }}>
                      <BrandMark tone="dark" className="h-full w-full" />
                    </div>
                  </div>
                </div>

			            <div className={["px-8 py-7 flex flex-col gap-5", isMobile ? "" : "grow overflow-y-auto"].filter(Boolean).join(" ")}>
			              <div className="mx-auto w-full max-w-sm">
                      <div className="relative grid grid-cols-2 rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-gray-950/40">
                        <span
                          aria-hidden="true"
                          className={`absolute left-1 top-1 bottom-1 w-[calc(50%-0.25rem)] rounded-lg bg-blue-600 transition-transform duration-300 ease-out ${
                            registerOpen ? "translate-x-full" : "translate-x-0"
                          }`}
                        />
		                        <button
		                          type="button"
                              disabled={loading}
		                          onClick={() => {
	                              setRegisterOpen(false);
	                              setLoginNotice("");
	                            }}
		                          className={`relative z-10 rounded-lg py-2 text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
		                            registerOpen ? "text-gray-600 dark:text-gray-300" : "text-white"
		                          }`}
	                        >
                          登陆
                        </button>
		                        <button
		                          type="button"
                              disabled={loading}
		                          onClick={() => {
	                              setRegisterOpen(true);
	                              setLoginNotice("");
	                            }}
		                          className={`relative z-10 rounded-lg py-2 text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
		                            registerOpen ? "text-white" : "text-gray-600 dark:text-gray-300"
		                          }`}
	                        >
                          注册
                        </button>
                      </div>
			              </div>

			              <div className="text-center">
			                <h2 className="text-3xl font-bold tracking-tight text-blue-600 dark:text-blue-400">
                        {registerOpen ? "账号注册" : "账号登录"}
                      </h2>
			              </div>

                    <div>
                      {registerOpen ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRegister(e);
                          }}
                          className="flex h-full flex-col"
                        >
                          <div className="space-y-5">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">邮箱账号</label>
                              <input
                                type="email"
                                value={registerEmail}
                                onChange={(e) => {
                                  setRegisterEmail(e.target.value);
                                  setRegisterNotice("");
                                }}
                                className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                                placeholder="请输入邮箱"
                              />
                            </div>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">登录密码</label>
                                <div className="relative">
                                  <input
                                    type={showRegisterSecret ? "text" : "password"}
                                    value={registerPassword}
                                    onChange={(e) => {
                                      setRegisterPassword(e.target.value);
                                      setRegisterNotice("");
                                    }}
                                    className="w-full px-4 py-3 pr-10 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                                    placeholder="至少六位密码"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowRegisterSecret((v) => !v)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                                    aria-label={showRegisterSecret ? "隐藏密码" : "显示密码"}
                                  >
                                    {showRegisterSecret ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                  </button>
                                </div>
                              </div>
                              <div>
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">邮箱验证码</label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void handleSendRegisterCode();
                                    }}
                                    disabled={loading || registerCodeCooldown > 0}
                                    className="shrink-0 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:text-gray-400 disabled:cursor-not-allowed dark:text-blue-300 dark:hover:text-blue-200 dark:disabled:text-gray-500"
                                  >
                                    {registerCodeCooldown > 0 ? `${registerCodeCooldown}s 后重发` : "发送验证码"}
                                  </button>
                                </div>
                                <div>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={registerCode}
                                    onChange={(e) => {
                                      setRegisterCode(e.target.value.replace(/\s+/g, ""));
                                      setRegisterNotice("");
                                    }}
                                    className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                                    placeholder="请输入邮箱验证码"
                                  />
                                </div>
                              </div>
                            </div>
                            <div className="flex items-start gap-2 py-0 min-h-9">
                              <input
                                type="checkbox"
                                id="register_agree"
                                checked={registerAgree}
                                onChange={(e) => {
                                  setRegisterAgree(e.target.checked);
                                  setRegisterNotice("");
                                }}
                                className="w-4 h-4 mt-0.5 shrink-0 text-blue-600 border-gray-300 rounded focus:ring-blue-500 dark:border-gray-700"
                              />
                              <div className="block text-sm leading-5 text-gray-600 dark:text-gray-300">
                                <label htmlFor="register_agree" className="cursor-pointer">
                                  我已阅读并同意
                                </label>
                                <span>「</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openLegalModal("terms");
                                  }}
                                  className="text-gray-700 hover:text-blue-600 transition-colors dark:text-gray-200 dark:hover:text-blue-300"
                                >
                                  用户协议
                                </button>
                                <span>」和「</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openLegalModal("privacy");
                                  }}
                                  className="text-gray-700 hover:text-blue-600 transition-colors dark:text-gray-200 dark:hover:text-blue-300"
                                >
                                  隐私政策
                                </button>
                                <span>」和「</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openLegalModal("thirdParty");
                                  }}
                                  className="text-gray-700 hover:text-blue-600 transition-colors dark:text-gray-200 dark:hover:text-blue-300"
                                >
                                  第三方服务
                                </button>
                                <span>」</span>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 space-y-3">
                            <div className="relative h-6">
                              {registerNotice ? (
                                <div className="absolute inset-x-0 -top-1 text-sm text-red-600 leading-tight text-left dark:text-red-300">{registerNotice}</div>
                              ) : null}
                            </div>
	                            <button
	                              type="submit"
                                disabled={loading}
	                              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg transition-colors shadow-blue-500/20 shadow-lg inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:bg-blue-500/75"
	                            >
                                {loading ? (
                                  <>
                                    <LoaderOrbit className="h-5 w-5" />
                                    <span className="inline-flex items-center gap-2">
                                      正在注册
                                      <LoaderDots />
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="w-5 h-5" />
                                    验证并注册
                                  </>
                                )}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <form onSubmit={handleLogin} className="flex h-full flex-col">
                          <div className="space-y-5">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">邮箱账号</label>
                              <input
                                type="email"
                                value={formEmail}
                                onChange={(e) => {
                                  setFormEmail(e.target.value);
                                  setLoginNotice("");
                                }}
                                className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                                placeholder="请输入邮箱"
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">登录密码</label>
                              <div className="relative">
                                <input
                                  type={showSecret ? "text" : "password"}
                                  value={formPassword}
                                  onChange={(e) => {
                                    setFormPassword(e.target.value);
                                    setLoginNotice("");
                                  }}
                                  className="w-full px-4 py-3 pr-10 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                                  placeholder="请输入密码"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowSecret((v) => !v)}
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                                  aria-label={showSecret ? "隐藏密码" : "显示密码"}
                                >
                                  {showSecret ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                </button>
                              </div>
                            </div>

                            <div className="flex items-start justify-between gap-3 py-0 min-h-9">
                              <div className="flex items-start gap-2">
                                <input
                                  type="checkbox"
                                  id="remember"
                                  checked={rememberMe}
                                  onChange={(e) => setRememberMe(e.target.checked)}
                                  className="w-4 h-4 mt-0.5 shrink-0 text-blue-600 border-gray-300 rounded focus:ring-blue-500 dark:border-gray-700"
                                />
                                <label htmlFor="remember" className="block text-sm leading-5 text-gray-600 dark:text-gray-300">
                                  记住登录状态
                                </label>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setForgotEmail(formEmail.trim());
                                  setForgotCode("");
                                  setForgotNotice("");
                                  setForgotOpen(true);
                                }}
                                className="shrink-0 text-sm leading-5 text-gray-600 hover:text-blue-700 transition-colors dark:text-gray-300 dark:hover:text-blue-200"
                              >
                                忘记密码
                              </button>
                            </div>
                          </div>

                          <div className="pt-2 space-y-3">
                            <div className="relative h-6">
                              {loginNotice ? (
                                <div className="absolute inset-x-0 -top-1 text-sm text-red-600 leading-tight text-left dark:text-red-300">{loginNotice}</div>
                              ) : null}
                            </div>

	                            <button
	                              type="submit"
                                disabled={loading}
	                              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg transition-colors shadow-blue-500/20 shadow-lg inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:bg-blue-500/75"
	                            >
                                {loading ? (
                                  <>
                                    <LoaderOrbit className="h-5 w-5" />
                                    <span className="inline-flex items-center gap-2">
                                      正在登录
                                      <LoaderDots />
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="w-5 h-5" />
                                    进入管理
                                  </>
                                )}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>

	                    {isMobile ? (
	                      <button
	                        type="button"
                        onClick={() => setLoginAnnouncementOpen((v) => !v)}
                        className="mt-1 inline-flex w-fit self-start items-center gap-1.5 px-0 py-0 text-xs font-medium text-gray-500 hover:text-blue-600 transition-colors dark:text-gray-400 dark:hover:text-blue-300"
                      >
                        {loginAnnouncementOpen ? "收起「公告与说明」" : "展开「公告与说明」"}
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${loginAnnouncementOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                    ) : null}
				            </div>

                  {loading ? (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/70 backdrop-blur-[2px] dark:bg-gray-900/70">
                      <div className="inline-flex items-center gap-3 rounded-2xl border border-cyan-200/70 bg-white/90 px-4 py-3 text-sm font-medium text-slate-700 shadow-lg dark:border-cyan-900/60 dark:bg-slate-900/90 dark:text-slate-100">
                        <LoaderOrbit className="h-5 w-5" />
                        <span className="inline-flex items-center gap-2">
                          {authLoadingText}
                          <LoaderDots />
                        </span>
                      </div>
                    </div>
                  ) : null}
		          </section>
        </div>

        <Modal
          open={forgotOpen}
          title="找回密码"
          description="输入注册邮箱并验证邮箱验证码，验证后可设置新密码。"
          onClose={() => setForgotOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setForgotOpen(false)}
                className={MODAL_CANCEL_BUTTON_CLASS}
              >
                取消
              </button>
              <button
                onClick={() => {
                  void handleVerifyRecoveryCode();
                }}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                验证并继续
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">注册邮箱</label>
              <input
                type="email"
                value={forgotEmail}
                onChange={(e) => {
                  setForgotEmail(e.target.value);
                  setForgotNotice("");
                }}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="请输入注册邮箱"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">邮箱验证码</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={forgotCode}
                  onChange={(e) => {
                    setForgotCode(e.target.value.replace(/\s+/g, ""));
                    setForgotNotice("");
                  }}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                  placeholder="请输入重置验证码"
                />
                <button
                  type="button"
                  onClick={() => {
                    void handleSendRecoveryCode();
                  }}
                  disabled={loading || forgotCodeCooldown > 0}
                  className="shrink-0 px-3.5 py-2.5 rounded-lg border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200 dark:hover:bg-blue-950/40"
                >
                  {forgotCodeCooldown > 0 ? `${forgotCodeCooldown}s` : "发送验证码"}
                </button>
              </div>
            </div>
            {forgotNotice ? (
              <div className="text-sm text-red-600 dark:text-red-300">{forgotNotice}</div>
            ) : null}
          </div>
        </Modal>

        <Modal
          open={resetPasswordOpen}
          title="设置新密码"
          description="请设置新的登录密码，设置完成后使用新密码登录。"
          onClose={() => setResetPasswordOpen(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setResetPasswordOpen(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-medium dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                稍后再说
              </button>
              <button
                onClick={() => {
                  void handleResetPasswordFromRecovery();
                }}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                保存新密码
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">新密码</label>
              <input
                type="password"
                value={resetPasswordValue}
                onChange={(e) => setResetPasswordValue(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="至少六位密码"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">确认新密码</label>
              <input
                type="password"
                value={resetPasswordConfirmValue}
                onChange={(e) => setResetPasswordConfirmValue(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="再次输入新密码"
              />
            </div>
          </div>
        </Modal>

        <Modal
          open={legalModalOpen}
          title="服务条款与政策"
          description="请阅读并确认相关条款内容。"
          onClose={() => setLegalModalOpen(false)}
          closeOnBackdropClick={false}
          panelClassName="max-w-4xl"
          footer={
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  window.location.assign("/404");
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium transition-colors"
              >
                不同意
              </button>
              <button
                onClick={() => {
                  setRegisterAgree(true);
                  setRegisterNotice("");
                  setLegalModalOpen(false);
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium transition-colors"
              >
                我已阅读理解并同意全部条款
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LEGAL_TAB_ORDER.map((tab) => {
                const active = legalActiveTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setLegalActiveTab(tab)}
                    className={[
                      "rounded-lg px-3 py-2 text-sm font-medium border transition-colors",
                      active
                        ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/30 dark:text-blue-200"
                        : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-300 dark:hover:bg-gray-900",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {LEGAL_TAB_LABELS[tab]}
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm leading-6 text-gray-700 whitespace-pre-wrap break-words min-h-[24rem] dark:border-gray-800 dark:bg-gray-950/40 dark:text-gray-200">
              {legalDocsReady ? (
                activeLegalDocLines.map((line, idx) => {
                  const highlight = isLegalWarningLine(line);
                  const text = getLegalLineText(line);
                  return (
                    <React.Fragment key={`${legalActiveTab}-${idx}`}>
                      {highlight ? <span className="font-semibold text-red-600 dark:text-red-300">{text}</span> : text}
                      {idx < activeLegalDocLines.length - 1 ? "\n" : null}
                    </React.Fragment>
                  );
                })
              ) : (
                <div className="text-gray-500 dark:text-gray-400">暂无内容</div>
              )}
            </div>
          </div>
        </Modal>

        {ToastView}
      </div>
    );
  }

		  // --- 渲染：主界面 ---
		  const getBucketLabel = (bucketId: string | null | undefined) => {
		    if (!bucketId) return "";
		    const found = buckets.find((b) => b.id === bucketId);
		    return found?.Name || bucketId;
		  };

	  const selectedBucketDisplayName = selectedBucket ? getBucketLabel(selectedBucket) : null;
      const bucketDeleteTargetMeta = bucketDeleteTargetId ? buckets.find((b) => b.id === bucketDeleteTargetId) ?? null : null;
      const isNewBucket = !editingBucketId;
	      const findBucketById = (bucketId: string | null | undefined) => {
	        if (!bucketId) return null;
	        return buckets.find((b) => b.id === bucketId) ?? null;
	      };
      const objectPropertiesExt = objectPropertiesTarget?.type === "file" ? getFileExt(objectPropertiesTarget.name) : "";
      const objectPropertiesIsFolder = objectPropertiesTarget?.type === "folder";
      const objectPropertiesPathLabel = (() => {
        if (!objectPropertiesTarget) return "-";
        const normalized = objectPropertiesTarget.key.replace(/\/$/, "");
        const parts = normalized.split("/").filter(Boolean);
        const root = fileSpace === "favorites" ? "我的收藏" : fileSpace === "trash" ? "我的回收" : "全部文件";
        if (!parts.length) return root;
        return [root, ...parts].join(" / ");
      })();
      const objectPropertiesFormat = objectPropertiesTarget
        ? objectPropertiesTarget.type === "folder"
          ? objectPropertiesTarget.locked
            ? "受保护文件夹"
            : "文件夹"
          : objectPropertiesExt
            ? `${objectPropertiesExt.toUpperCase()} 文件`
            : "未知格式文件"
        : "-";
      const objectPropertiesOpenWith = inferOpenWith(objectPropertiesExt);
      const objectPropertiesPreviewLabel = (() => {
        if (!objectPropertiesTarget || objectPropertiesTarget.type === "folder") return "-";
        const kind = resolvePreviewKind(objectPropertiesTarget.name, teamPreviewSettings);
        const labels: Record<PreviewKind, string> = {
          image: "支持本地预览（Viewer.js）",
          video: "支持站内预览（视频）",
          audio: "支持站内预览（音频）",
          "local-media": "建议本地播放器打开",
          text: "支持本地预览（文本/代码）",
          pdf: "支持本地预览（PDF.js）",
          archive: "支持本地预览（libarchive.js）",
          ebook: "支持本地预览（epub.js）",
          model: "支持本地预览（Online 3D Viewer）",
          cad: "支持本地预览（mLightCAD）",
          office: "支持第三方预览（Microsoft Office Online）",
          photopea: "支持第三方预览（Photopea）",
          xmind: "支持第三方预览（XMind Embed Viewer）",
          other: "当前预览源不支持",
        };
        return labels[kind];
      })();
      const objectPropertiesExtensionLabel = objectPropertiesTarget?.type === "folder"
        ? "-"
        : objectPropertiesExt
          ? `.${objectPropertiesExt}`
          : "无扩展名";
      const objectPropertiesTeamName = meInfo?.team.name || "当前团队";
      const objectPropertiesManagers = teamMembers.filter(
        (member) =>
          member.status === "active" &&
          (member.role === "admin" || member.role === "super_admin" || member.userId === meInfo?.team.ownerUserId),
      );
      const objectPropertiesFallbackManager =
        meInfo?.profile.role === "admin" || meInfo?.profile.role === "super_admin"
          ? { displayName: meInfo.profile.displayName, email: meInfo.profile.email }
          : null;
      const objectPropertiesManagerNames = objectPropertiesManagers.length
        ? objectPropertiesManagers.map((member) => member.displayName || member.email || "未命名管理员").join("、")
        : objectPropertiesFallbackManager
          ? objectPropertiesFallbackManager.displayName || objectPropertiesFallbackManager.email
          : "";
      const objectPropertiesManagerEmails = objectPropertiesManagers.length
        ? objectPropertiesManagers.map((member) => member.email).filter(Boolean).join("、")
        : objectPropertiesFallbackManager?.email ?? "";
      const auditActorMember = auditActorDetailLog
        ? teamMembers.find(
            (member) =>
              member.userId === auditActorDetailLog.actorUserId ||
              (!!auditActorDetailLog.actorEmail && member.email === auditActorDetailLog.actorEmail),
          ) ?? null
        : null;
      const auditActorIsCurrentUser = Boolean(
        auditActorDetailLog &&
          ((auditActorDetailLog.actorUserId && auditActorDetailLog.actorUserId === meInfo?.profile.userId) ||
            (auditActorDetailLog.actorEmail && auditActorDetailLog.actorEmail === meInfo?.profile.email)),
      );
      const auditActorPermissions = auditActorMember
        ? auditActorMember.permissions.filter((item) => item.enabled).map((item) => item.permKey)
        : auditActorIsCurrentUser
          ? meInfo?.permissions ?? []
          : [];
      const auditActorName =
        auditActorMember?.displayName ||
        auditActorDetailLog?.actorName ||
        auditActorDetailLog?.actorEmail ||
        "未知人员";
      const auditActorEmail = auditActorMember?.email || auditActorDetailLog?.actorEmail || "";
      const auditActorRoleLabel = auditActorMember ? getRoleLabel(auditActorMember.role) : auditActorDetailLog?.actorRole || "未知身份";
      const objectPropertiesPrimaryActivity = objectPropertiesTarget
        ? objectActivityLogs.find((log) =>
            objectPropertiesTarget.type === "folder" ? log.action === "mkdir" : log.action === "upload",
          ) ?? null
        : null;
      const objectPropertiesLatestActivity = objectActivityLogs[0] ?? null;
      const objectPropertiesTabs: { key: ObjectPropertiesTab; label: string }[] = objectPropertiesIsFolder
        ? [
            { key: "general", label: "基础信息" },
            { key: "activity", label: "内容变更" },
          ]
        : [
            { key: "general", label: "基础信息" },
            { key: "file", label: "文件详情" },
            { key: "activity", label: "操作记录" },
          ];
      const moveDialogActionLabel = moveMode === "move" ? "移动" : "复制";
      const fileSpaceRootLabel = fileSpace === "favorites" ? "我的收藏" : fileSpace === "trash" ? "我的回收" : "全部文件";
      const breadcrumbRootLabel = fileSpaceRootLabel === "全部文件" ? "根目录" : fileSpaceRootLabel;
      const recycleScopeHint = trashCanPermanentDelete
        ? "提示：当前页面显示所有人移入回收站的文件。"
        : "提示：当前页面仅显示由你移入回收站的文件。";
      const recycleDateRangeLabel =
        recycleDateFrom && recycleDateTo
          ? `${recycleDateFrom} 至 ${recycleDateTo}`
          : recycleDateFrom
            ? `${recycleDateFrom} 之后`
            : recycleDateTo
              ? `${recycleDateTo} 之前`
              : "日期范围";
      const hasRecycleDateRange = Boolean(recycleDateFrom || recycleDateTo);
      const hasRecycleFilters = recycleTypeFilters.length > 0 || recycleActorFilters.length > 0 || hasRecycleDateRange;
      const isFilesSpace = fileSpace === "files";
      const isFavoritesSpace = fileSpace === "favorites";
      const isFavoritesRoot = isFavoritesSpace && path.length === 0;
      const isBrowseRoot = path.length === 0 && (isFilesSpace || isFavoritesSpace);
      const isFolderBrowseSpace = isFilesSpace || (isFavoritesSpace && path.length > 0);
      const isTrashSpace = fileSpace === "trash";
      const showFavoriteActions = isFilesSpace || isFavoritesSpace;
      const breadcrumbVisibleCount = isMobile ? 1 : 3;
      const breadcrumbVisibleFolders = isFolderBrowseSpace ? path.slice(-breadcrumbVisibleCount) : [];
      const breadcrumbVisibleStartIndex = path.length - breadcrumbVisibleFolders.length;
      const breadcrumbHiddenCount = isFolderBrowseSpace ? Math.max(0, breadcrumbVisibleStartIndex) : 0;
      const breadcrumbHiddenTitle = breadcrumbHiddenCount > 0 ? path.slice(0, breadcrumbHiddenCount).join(" / ") : "";
      const fileListGridClass = isTrashSpace
        ? "md:grid-cols-[1.75rem_minmax(0,1.35fr)_5.5rem_7rem_minmax(0,1fr)_6.5rem_7.5rem]"
        : resizingFileListColumn
          ? ""
          : "md:transition-[grid-template-columns] md:duration-[220ms] md:ease-[cubic-bezier(0.22,1,0.36,1)]";
      const fileListGridStyle: React.CSSProperties | undefined = isTrashSpace
        ? undefined
        : {
            gridTemplateColumns: `${FILE_LIST_SELECTION_COLUMN_WIDTH}px minmax(0, 1fr) ${fileListColumnWidths.type}px ${fileListColumnWidths.size}px ${fileListColumnWidths.time}px`,
          };
      const startFileListColumnResize = (column: FileListColumnKey, event: React.PointerEvent<HTMLSpanElement>) => {
        if (isTrashSpace || window.innerWidth < 768) return;
        event.preventDefault();
        event.stopPropagation();
        const header = fileListHeaderRef.current;
        if (!header) return;

        const startX = event.clientX;
        const startWidth = fileListColumnWidths[column];
        const contentWidth = getFileListGridContentWidth(header);
        const otherColumnsWidth = FILE_LIST_COLUMN_ORDER.reduce(
          (sum, key) => sum + (key === column ? 0 : fileListColumnWidths[key]),
          0,
        );
        const availableWidth = contentWidth - FILE_LIST_SELECTION_COLUMN_WIDTH - FILE_LIST_NAME_MIN_WIDTH - otherColumnsWidth;
        const maximumWidth = Math.max(
          FILE_LIST_COLUMN_MIN_WIDTHS[column],
          Math.min(FILE_LIST_COLUMN_MAX_WIDTHS[column], Math.floor(availableWidth)),
        );
        const previousCursor = document.body.style.cursor;
        const previousUserSelect = document.body.style.userSelect;
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
        fileListColumnsUserSizedRef.current = true;
        setResizingFileListColumn(column);

        const onMove = (moveEvent: PointerEvent) => {
          const nextWidth = Math.min(
            maximumWidth,
            Math.max(FILE_LIST_COLUMN_MIN_WIDTHS[column], Math.round(startWidth + startX - moveEvent.clientX)),
          );
          setFileListColumnWidths((current) => current[column] === nextWidth ? current : { ...current, [column]: nextWidth });
        };
        const onUp = () => {
          document.body.style.cursor = previousCursor;
          document.body.style.userSelect = previousUserSelect;
          setResizingFileListColumn(null);
          document.removeEventListener("pointermove", onMove);
          document.removeEventListener("pointerup", onUp);
          document.removeEventListener("pointercancel", onUp);
          window.removeEventListener("blur", onUp);
        };
        document.addEventListener("pointermove", onMove);
        document.addEventListener("pointerup", onUp);
        document.addEventListener("pointercancel", onUp);
        window.addEventListener("blur", onUp);
      };
      const FileListColumnResizeHandle = ({ column, label }: { column: FileListColumnKey; label: string }) => (
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label={`调整${label}列宽`}
          title={`拖动${label}列左侧调整列宽`}
          onPointerDown={(event) => startFileListColumnResize(column, event)}
          className={`absolute -left-1 top-1/2 z-10 hidden h-8 w-2 -translate-y-1/2 cursor-col-resize touch-none md:block before:absolute before:left-1/2 before:top-1/2 before:h-4 before:w-0.5 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:transition-colors before:content-[''] group-hover:before:bg-blue-400/70 hover:before:bg-blue-500 ${
            resizingFileListColumn === column ? "before:bg-blue-500" : ""
          }`}
        />
      );
      const useMobileLineList = isTrashSpace || fileViewMode === "list";
      const fileListLoadMore = (
        <FileListLoadMore
          scrollRef={fileListScrollRef}
          visibleCount={visibleFiles.length}
          total={filteredFiles.length}
          hasMore={hasMoreFiles || (isGlobalFileSearch && Boolean(searchError))}
          loading={isGlobalFileSearch && searchMoreLoading}
          error={isGlobalFileSearch && !hasHiddenFiles ? searchError : null}
          scopeLabel={isGlobalFileSearch ? "搜索结果" : undefined}
          onLoadMore={loadMoreFiles}
        />
      );
      const selectedFileItems = filteredFiles.filter((item) => selectedKeys.has(item.key));
      const selectedFolderCount = selectedFileItems.filter((item) => item.type === "folder").length;
      const selectedObjectCount = selectedFileItems.length - selectedFolderCount;
      const recycleDeleteTargets = selectedFileItems.length > 0 ? selectedFileItems : selectedItem ? [selectedItem] : [];
      const recycleDeleteSingleTarget = recycleDeleteTargets.length === 1 ? recycleDeleteTargets[0] : null;
      const recycleDeleteSingleName = recycleDeleteSingleTarget?.name || recycleDeleteSingleTarget?.key.replace(/\/$/, "") || "所选内容";
      const selectedSummaryLabel =
        selectedFileItems.length > 0
          ? [
              selectedFolderCount > 0 ? `${selectedFolderCount} 个文件夹` : "",
              selectedObjectCount > 0 ? `${selectedObjectCount} 个文件` : "",
            ]
              .filter(Boolean)
              .join("、")
          : "";
      const mobileSingleSelectedItem = selectedFileItems.length === 1 ? selectedFileItems[0] : null;
      const singleSelectedFolder = mobileSingleSelectedItem?.type === "folder" ? mobileSingleSelectedItem : null;
      const mobileSelectionShouldRemoveFavorite = isFavoritesRoot || selectedFileItems.every((item) => item.isFavorite);
      const mobileSelectionActions: MobileSelectionAction[] = [
        isTrashSpace && selectedFileItems.length > 0
          ? { id: "restore", label: "恢复", icon: <ArchiveRestore className="h-5 w-5" />, onClick: () => void restoreSelectedRecycleItems() }
          : null,
        isTrashSpace && selectedFileItems.length > 0
          ? { id: "permanent-delete", label: "彻底删除", icon: <Trash2 className="h-5 w-5" />, danger: true, onClick: () => void permanentlyDeleteSelectedRecycleItems() }
          : null,
        !isTrashSpace && selectedFileItems.length > 0
          ? { id: "download", label: "下载", icon: <Download className="h-5 w-5" />, onClick: () => void handleBatchDownload() }
          : null,
        !isTrashSpace && selectedFileItems.length > 0 && selectedFileItems.every((item) => !isItemShareBlockedByFolderLock(item))
          ? { id: "share", label: "分享", icon: <Share2 className="h-5 w-5" />, onClick: openShareForSelection }
          : null,
        isFilesSpace && selectedFileItems.length > 0
          ? { id: "move", label: "移动", icon: <ArrowRightLeft className="h-5 w-5" />, onClick: openBatchMove }
          : null,
        isFilesSpace && Boolean(mobileSingleSelectedItem)
          ? { id: "rename", label: "重命名", icon: <TextCursorInput className="h-5 w-5" />, onClick: handleRenameFromToolbar }
          : null,
        showFavoriteActions && Boolean(mobileSingleSelectedItem)
          ? { id: "favorite", label: mobileSelectionShouldRemoveFavorite ? "取消收藏" : "收藏", icon: mobileSelectionShouldRemoveFavorite ? <StarOff className="h-5 w-5" /> : <Star className="h-5 w-5" />, onClick: () => void toggleFavoriteForSelection(mobileSelectionShouldRemoveFavorite ? "remove" : "add") }
          : null,
        showFavoriteActions && selectedFileItems.length > 1
          ? { id: "favorite", label: mobileSelectionShouldRemoveFavorite ? "取消收藏" : "收藏", icon: mobileSelectionShouldRemoveFavorite ? <StarOff className="h-5 w-5" /> : <Star className="h-5 w-5" />, onClick: () => void toggleFavoriteForSelection(mobileSelectionShouldRemoveFavorite ? "remove" : "add") }
          : null,
        isFilesSpace && Boolean(singleSelectedFolder)
          ? { id: "protect", label: "保护", icon: <Lock className="h-5 w-5" />, onClick: () => void openFolderLockManageDialog(singleSelectedFolder) }
          : null,
        !isTrashSpace && Boolean(mobileSingleSelectedItem)
          ? { id: "properties", label: "属性", icon: <BadgeInfo className="h-5 w-5" />, onClick: () => openObjectProperties(mobileSingleSelectedItem!) }
          : null,
        !isTrashSpace && selectedFileItems.length > 0
          ? { id: "delete", label: "删除", icon: <Trash2 className="h-5 w-5" />, danger: true, onClick: handleDelete }
          : null,
      ].filter((action): action is MobileSelectionAction => action !== null);
      if (mobileSelectionActions.length > 0) mobileSelectionBarActionsRef.current = mobileSelectionActions;
      const visibleMobileSelectionActions = mobileSelectionActions.length > 0 ? mobileSelectionActions : mobileSelectionBarActionsRef.current;
      const toolbarButtonClass = workspaceStyles.toolbarAction + " " +
        "group relative w-full h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-gray-500 transition-all duration-150 hover:-translate-y-px hover:text-blue-600 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 active:scale-95 dark:text-gray-300 dark:hover:text-blue-300 after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-5 after:-translate-x-1/2 after:scale-x-0 after:rounded-full after:bg-blue-500 after:transition-transform after:duration-150 hover:after:scale-x-100 disabled:hover:after:scale-x-0";
      const toolbarDangerButtonClass = workspaceStyles.toolbarAction + " " +
        "group relative w-full h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-red-600 transition-all duration-150 hover:-translate-y-px hover:text-red-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 active:scale-95 dark:text-red-200 dark:hover:text-red-300 after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-5 after:-translate-x-1/2 after:scale-x-0 after:rounded-full after:bg-red-500 after:transition-transform after:duration-150 hover:after:scale-x-100 disabled:hover:after:scale-x-0";
      const recycleToolbarButtonClass =
        "group relative w-full h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-gray-500 transition-all duration-150 hover:-translate-y-px hover:text-blue-600 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 active:scale-95 dark:text-gray-300 dark:hover:text-blue-300 after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-6 after:-translate-x-1/2 after:scale-x-0 after:rounded-full after:bg-blue-500 after:transition-transform after:duration-150 hover:after:scale-x-100 disabled:hover:after:scale-x-0";
      const recycleToolbarDangerButtonClass =
        "group relative w-full h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-red-600 transition-all duration-150 hover:-translate-y-px hover:text-red-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 active:scale-95 dark:text-red-200 dark:hover:text-red-300 after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-6 after:-translate-x-1/2 after:scale-x-0 after:rounded-full after:bg-red-500 after:transition-transform after:duration-150 hover:after:scale-x-100 disabled:hover:after:scale-x-0";
      const mobileToolbarButtonClass =
        "group relative w-full h-12 min-h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-gray-600 transition-all duration-150 hover:-translate-y-px hover:text-blue-600 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 active:scale-95 dark:text-gray-200 dark:hover:text-blue-300 after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-5 after:-translate-x-1/2 after:scale-x-0 after:rounded-full after:bg-blue-500 after:transition-transform after:duration-150 hover:after:scale-x-100 disabled:hover:after:scale-x-0";
      const mobileToolbarDangerButtonClass =
        "group relative w-full h-12 min-h-12 flex flex-col items-center justify-center gap-1 rounded-lg text-red-600 transition-all duration-150 hover:-translate-y-px hover:text-red-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 active:scale-95 dark:text-red-200 dark:hover:text-red-300 after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-5 after:-translate-x-1/2 after:scale-x-0 after:rounded-full after:bg-red-500 after:transition-transform after:duration-150 hover:after:scale-x-100 disabled:hover:after:scale-x-0";
      const toolbarIconClass = "w-[18px] h-[18px]";
      const accountInitial = Array.from((displayName || auth?.email || "账号").trim())[0]?.toUpperCase() || "账";
      const PropertyRow = ({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) => (
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-2">
          <div className="text-sm text-gray-500 dark:text-gray-400">{label}</div>
          <div className={`min-w-0 break-words text-sm text-gray-900 dark:text-gray-100 ${mono ? "font-mono" : ""}`}>
            {value}
          </div>
        </div>
      );
      const PropertyUnavailable = ({ children = "后续元数据支持" }: { children?: React.ReactNode }) => (
        <span className="text-gray-400 dark:text-gray-500">{children}</span>
      );
      const refreshRecycleAfterFilter = (next: Partial<typeof recycleFiltersRef.current>) => {
        if (fileSpace !== "trash") return;
        const nextFilters = { ...recycleFiltersRef.current, ...next };
        recycleFiltersRef.current = nextFilters;
        const source = recycleFilterSourceItems.length ? recycleFilterSourceItems : files;
        setFiles(applyRecycleFilters(source, nextFilters));
        void refreshCurrentView();
      };
      const RecycleFilterControls = () => (
        <>
          <CompactMultiSelect
            values={recycleTypeFilters}
            options={recycleTypeOptions}
            allLabel="全部类型"
            onConfirm={(values) => {
              setRecycleTypeFilters(values);
              refreshRecycleAfterFilter({ types: values });
            }}
            mobileAlign="left"
          />
          <CompactMultiSelect
            values={recycleActorFilters}
            options={recycleActorOptions}
            allLabel="全部人员"
            onConfirm={(values) => {
              setRecycleActorFilters(values);
              refreshRecycleAfterFilter({ actors: values });
            }}
            mobileAlign="left"
          />
          <div ref={recycleDateRangeRef} className="relative min-w-0">
            <button
              type="button"
              onClick={() => setRecycleDateRangeOpen((v) => !v)}
              className={`inline-flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${
                hasRecycleDateRange
                  ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/35 dark:text-blue-200"
                  : "border-gray-200 bg-white text-gray-700 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100"
              }`}
              aria-expanded={recycleDateRangeOpen}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <CalendarDays className="h-4 w-4 shrink-0" />
                <span className="truncate">{recycleDateRangeLabel}</span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${recycleDateRangeOpen ? "rotate-180" : ""}`} />
            </button>
            {recycleDateRangeOpen ? (
              <div className="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-gray-200 bg-white p-3 shadow-xl shadow-gray-900/10 dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/35 dark:ring-1 dark:ring-white/5">
                <div className="grid gap-2">
                  <label className="grid gap-1 text-xs text-gray-500 dark:text-gray-400">
                    开始日期
                    <input
                      type="date"
                      value={recycleDateFrom}
                      onChange={(e) => setRecycleDateFrom(e.target.value)}
                      className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100"
                    />
                  </label>
                  <label className="grid gap-1 text-xs text-gray-500 dark:text-gray-400">
                    结束日期
                    <input
                      type="date"
                      value={recycleDateTo}
                      onChange={(e) => setRecycleDateTo(e.target.value)}
                      className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100"
                    />
                  </label>
                </div>
                <div className="mt-3 flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecycleDateFrom("");
                      setRecycleDateTo("");
                      refreshRecycleAfterFilter({ dateFrom: "", dateTo: "" });
                    }}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    清除
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecycleDateRangeOpen(false);
                      refreshRecycleAfterFilter({ dateFrom: recycleDateFrom, dateTo: recycleDateTo });
                    }}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700"
                  >
                    完成
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </>
      );

      const switchFileSpace = (next: FileSpace) => {
        setSystemSettingsTab(null);
        setAuditLogOpen(false);
        setShareManagePageOpen(false);
        setMessagesPageOpen(false);
        setFileSpace(next);
        setPath([]);
        setFiles([]);
        setSearchTerm("");
        setSearchResults([]);
        setSearchCursor(null);
        setSelectedItem(null);
        setSelectedKeys(new Set());
        setFileContextMenu(null);
        setObjectPropertiesTarget(null);
        if (isMobile) setMobileNavOpen(false);
      };


      const selectBucket = (bucketId: string) => {
        setSelectedBucket(bucketId);
        setPath([]);
        setSearchTerm("");
        setSelectedItem(null);
        setSelectedKeys(new Set());
        if (isMobile) setMobileNavOpen(false);
      };

      const launchStorageConfigModal = () => {
        setStorageProviderMenuOpen(false);
        setAddBucketOpen(true);
      };

      const openAddBucketForProvider = (provider: StorageProvider) => {
          if (!canAddBucket) {
            setToast("当前身份没有添加存储桶权限");
            return;
          }
          setEditingBucketId(null);
          setBucketFormErrors({});
          setShowBucketAccessKeyId(false);
          setShowBucketSecretAccessKey(false);
		        resetBucketForm();
		        setBucketForm((prev) => ({
		          ...prev,
		          provider,
		          region: provider === "aws_s3" || provider === "custom_s3" ? prev.region || "us-east-1" : prev.region,
		        }));
		        launchStorageConfigModal();
		      };

      const openAddBucket = () => openAddBucketForProvider("cloudflare_r2");

      const closeAddBucket = () => {
        setAddBucketOpen(false);
        setEditingBucketId(null);
        setBucketFormErrors({});
        setShowBucketAccessKeyId(false);
        setShowBucketSecretAccessKey(false);
        resetBucketForm();
      };

      const openEditBucket = (bucketId?: string) => {
        if (!canEditBucket) {
          setToast("当前身份没有编辑存储桶权限");
          return;
        }
        const target = findBucketById(bucketId ?? selectedBucket);
        if (!target) {
          setToast("请先选择要编辑的存储桶");
          return;
        }
	        setEditingBucketId(target.id);
	        setBucketFormErrors({});
        setBucketOAuthGrantToken("");
        setBucketOAuthProvider(null);
        setBucketOAuthLoading(false);
        setShowBucketAccessKeyId(false);
        setShowBucketSecretAccessKey(false);
	        setBucketForm({
          provider: target.provider ?? "cloudflare_r2",
          bucketLabel: target.Name ?? "",
          bucketName: target.bucketName ?? "",
          accountId: target.accountId ?? "",
          accessKeyId: "",
          secretAccessKey: "",
          endpoint: target.endpoint ?? "",
          region: target.region ?? "us-east-1",
          pathStyle: target.pathStyle ?? true,
          rootPath: target.rootPath ?? "",
          username: target.username ?? "",
          password: "",
          accessToken: "",
          refreshToken: "",
          clientId: "",
          clientSecret: "",
          tenantId: target.tenantId ?? "common",
          driveId: target.driveId ?? "",
          publicBaseUrl: target.publicBaseUrl ?? "",
	          customBaseUrl: target.customBaseUrl ?? "",
	        });
        launchStorageConfigModal();
      };

      const openDeleteBucketConfirm = (bucketId: string) => {
        if (!canEditBucket) {
          setToast("当前身份没有编辑存储桶权限");
          return;
        }
        const target = findBucketById(bucketId);
        if (!target) {
          setToast("未找到要删除的存储桶");
          return;
        }
        setBucketDeleteTargetId(target.id);
        setBucketDeleteOpen(true);
      };

  const renderStorageSidebar = (onClose?: () => void) => {
    const bucket = findBucketById(selectedBucket);
    const currentPage = activeSettingsTab ? "settings" : auditLogOpen ? "audit" : shareManagePageOpen ? "shares" : messagesPageOpen ? "messages" : fileSpace;
    const connectionPreviewActive = process.env.NODE_ENV === "development" && connectionStatusPreview !== "off";
    const visibleConnectionStatus = connectionPreviewActive ? connectionStatusPreview : connectionStatus;
    const visibleConnectionDetail = connectionPreviewActive
      ? connectionStatusPreview === "error"
        ? "存储服务连接失败"
        : connectionStatusPreview === "unbound"
          ? "尚未绑定存储平台"
          : null
      : fileListError ?? connectionDetail;
    const activeTransfer = visibleConnectionStatus === "connected" && selectedBucket ? (() => {
      const mode = bucket?.transferMode;
      const selectedMode = getTransferModeOverride(selectedBucket);
      const s3BucketName = String(getLinkConfig(selectedBucket)?.s3BucketName ?? "").trim();
      const s3Check = getS3BucketNameCheck(selectedBucket);
      const directAvailable = mode === "presigned" ||
        (mode === "presigned_needs_bucket_name" && Boolean(s3BucketName) && (!s3Check || s3Check.ok));
      const direct = selectedMode !== "proxy" && directAvailable;
      const channel = direct ? "直接连接" : "代理转发";
      const label = selectedMode === "auto" ? (direct ? "自动直连" : "自动代理") : channel;
      let detail: string | undefined;

      if (mode === "presigned" && s3BucketName && s3Check && !s3Check.ok) {
        detail = `桶名校验失败：${s3BucketName}，${s3Check.hint || "请检查桶名"}（已忽略此桶名设置）`;
      } else if (mode === "presigned_needs_bucket_name") {
        if (!s3BucketName) {
          detail = "已配置 R2 直连，如需启动 R2 直连，请先在「编辑桶」中确认桶名并完成校验。";
        } else if (s3Check && !s3Check.ok) {
          detail = `桶名校验失败：${s3BucketName}${s3Check.hint || "请检查桶名"}，无法启用「R2 直连」，已回退至「Pages 代理」`;
        }
      }

      return {
        mode: selectedMode,
        label,
        description: selectedMode === "auto" ? `自动选择 · ${channel}` : channel,
        canSelectDirect: mode !== "proxy",
        detail,
        onSelect: (value: TransferModeOverride) => {
          setTransferModeOverride(selectedBucket, value);
          const name = value === "auto" ? "自动选择" : value === "presigned" ? "直接连接" : "代理转发";
          setToast(`已切换传输模式（${name}）`);
        },
      };
    })() : visibleConnectionStatus === "connected" && connectionPreviewActive ? {
      mode: "auto" as const,
      label: "自动直连",
      description: "自动选择 · 直接连接",
      canSelectDirect: true,
      onSelect: () => setToast({ kind: "info", message: "当前为连接状态界面测试" }),
    } : undefined;

    const connectionAction = visibleConnectionStatus === "unbound"
      ? {
          label: canAddBucket ? "去绑定" : "查看",
          onSelect: () => {
            setAccountCenterOpen(true);
            onClose?.();
          },
        }
      : visibleConnectionStatus === "error"
        ? {
            label: "重试",
            onSelect: () => {
              if (connectionPreviewActive) setConnectionStatusPreview("off");
              if (fileListError && selectedBucket) {
                void refreshCurrentView();
              } else {
                void fetchBuckets();
              }
            },
          }
        : undefined;

    return (
      <StorageSidebar
        brand={<BrandMark className="h-full w-full object-left" />}
        buckets={buckets.map(({ id, Name, provider }) => ({
          id,
          name: Name || id,
          icon: <StorageProviderIcon provider={provider ?? "cloudflare_r2"} className="h-4.5 w-4.5" />,
        }))}
        selectedBucketId={selectedBucket}
        onSelectBucket={selectBucket}
        onManageStorage={() => {
          setAccountCenterOpen(true);
          onClose?.();
        }}
        navigation={[
          [
            { id: "files", label: "全部文件", icon: Folder, onSelect: () => switchFileSpace("files") },
            { id: "favorites", label: "我的收藏", icon: Star, onSelect: () => switchFileSpace("favorites") },
            ...(canManageShare ? [{ id: "shares", label: "分享管理", icon: Share2, onSelect: openShareManageDialog }] : []),
            { id: "trash", label: "我的回收", icon: Trash2, onSelect: () => switchFileSpace("trash") },
          ],
          [
            { id: "messages", label: "我的消息", icon: MessageSquare, onSelect: openMessagesPage, unread: unreadMessageCount ? unreadMessageLabel : undefined },
            ...(canViewAuditLog ? [{
              id: "audit",
              label: "操作记录",
              icon: ClipboardList,
              onSelect: () => {
                setSystemSettingsTab(null);
                setAuditLogOpen(true);
                setShareManagePageOpen(false);
                setMessagesPageOpen(false);
                setSelectedItem(null);
                setSelectedKeys(new Set());
                setObjectPropertiesTarget(null);
                onClose?.();
              },
            }] : []),
            {
              id: "settings",
              label: "系统设置",
              icon: Settings,
              onSelect: () => openSystemSettings(),
            },
          ],
        ]}
        currentPage={currentPage}
        connectionStatus={visibleConnectionStatus}
        connectionDetail={visibleConnectionDetail}
        connectionAction={connectionAction}
        transfer={activeTransfer}
        mobileTheme={onClose ? { value: themeMode, onSelect: setThemeMode } : undefined}
        onClose={onClose}
      />
    );
  };

  const renderInlineRenameEditor = (item: FileItem, mode: "list" | "grid") => {
    const saving = inlineRenameSavingKey === item.key || allLoadingVisual;
    const extensionStart = item.type === "file" ? inlineRenameValue.lastIndexOf(".") : -1;
    const renameSelectionEnd = extensionStart > 0 ? extensionStart : inlineRenameValue.length;
    return (
      <div
        className={[
          "flex min-w-0 items-center",
          mode === "grid" ? "mx-auto w-full max-w-[15rem] justify-center" : "w-full max-w-[21rem]",
        ].join(" ")}
      >
        <InlineEditField
          editorRef={inlineRenameEditorRef}
          value={inlineRenameValue}
          onChange={setInlineRenameValue}
          onSubmit={() => void executeInlineRename(item)}
          onCancel={cancelInlineRename}
          disabled={saving}
          placeholder="输入新名称"
          autoFocus
          align={mode === "grid" ? "center" : "left"}
          size="file"
          selectRangeOnFocus={[0, renameSelectionEnd]}
        />
      </div>
    );
  };

  const renderFileContextMenu = () => {
    if (!fileContextMenu || typeof document === "undefined") return null;
    const popoverStyle: React.CSSProperties = {
      left: fileContextMenu.x,
      top: fileContextMenu.y,
      transformOrigin: `${fileContextMenu.x > window.innerWidth / 2 ? "right" : "left"} ${fileContextMenu.y > window.innerHeight / 2 ? "bottom" : "top"}`,
    };
    const menuItemClass = (disabled?: boolean, danger?: boolean) =>
      [
        "group mx-1 flex min-h-8 w-[calc(100%_-_0.5rem)] shrink-0 items-center rounded-lg px-2 py-1 text-left text-sm leading-5 transition-colors duration-150",
        disabled
          ? "cursor-not-allowed text-gray-900 opacity-[0.38] dark:text-gray-100"
          : danger
            ? "text-gray-900 hover:bg-black/[0.04] dark:text-gray-100 dark:hover:bg-white/[0.08]"
            : "text-gray-900 hover:bg-black/[0.04] dark:text-gray-100 dark:hover:bg-white/[0.08]",
      ].join(" ");
    const MenuButton = ({
      icon,
      label,
      onClick,
      disabled,
      danger,
      title,
      closeOnClick = true,
    }: {
      icon: React.ReactNode;
      label: string;
      onClick: () => void | Promise<void>;
      disabled?: boolean;
      danger?: boolean;
      title?: string;
      closeOnClick?: boolean;
    }) => (
      <button
        type="button"
        role="menuitem"
        data-danger={danger ? "true" : undefined}
        disabled={disabled}
        title={disabled ? title : undefined}
        onClick={() => {
          if (disabled) return;
          if (closeOnClick) runFileContextMenuAction(onClick);
          else void onClick();
        }}
        className={menuItemClass(disabled, danger)}
      >
        <span className="inline-flex h-5 w-9 shrink-0 items-center justify-start [&_svg]:h-5 [&_svg]:w-5">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
    );
    const separator = <div className="my-1 border-t border-gray-100 dark:border-gray-800" />;

    if (fileContextMenu.kind === "blank") {
      const canBlankUpload = fileSpace === "files" && Boolean(selectedBucket) && canUploadObject;
      const canBlankMkdir = fileSpace === "files" && Boolean(selectedBucket) && canMkdirObject;
      return createPortal(
        <div
          ref={fileContextMenuRef}
          role="menu"
          aria-label="目录操作菜单"
          onContextMenu={(e) => e.preventDefault()}
          className="r2-context-menu r2-popover-enter fixed z-[220] max-h-[calc(100dvh-1rem)] w-[200px] overflow-y-auto rounded-lg border py-1 ring-1 ring-black/[0.03] dark:ring-white/[0.05]"
          style={popoverStyle}
        >
          <MenuButton
            icon={<RefreshCw className="h-4 w-4" />}
            label="刷新"
            disabled={!selectedBucket}
            onClick={() => void refreshCurrentView()}
          />
          {separator}
          <MenuButton
            icon={<Upload className="h-4 w-4" />}
            label="上传文件"
            disabled={!canBlankUpload}
            title={canBlankUpload ? "上传文件" : fileSpace === "files" ? "当前身份没有上传权限" : "仅全部文件支持上传"}
            onClick={() => openUploadPicker("file", { preferPanelIfTasks: false })}
          />
          <MenuButton
            icon={<FolderOpen className="h-4 w-4" />}
            label="上传文件夹"
            disabled={!canBlankUpload}
            title={canBlankUpload ? "上传文件夹" : fileSpace === "files" ? "当前身份没有上传权限" : "仅全部文件支持上传"}
            onClick={() => openUploadPicker("folder", { preferPanelIfTasks: false })}
          />
          <MenuButton
            icon={<FolderPlus className="h-4 w-4" />}
            label="新建文件夹"
            disabled={!canBlankMkdir}
            title={canBlankMkdir ? "新建文件夹" : fileSpace === "files" ? "当前身份没有新建目录权限" : "仅全部文件支持新建目录"}
            onClick={openMkdir}
          />
          {separator}
          <MenuButton
            icon={<Check className="h-4 w-4" />}
            label="全选已显示文件"
            disabled={visibleFiles.length === 0}
            onClick={() => {
              setSelectedKeys(new Set(visibleFiles.map((item) => item.key)));
              setSelectedItem(visibleFiles[0] ?? null);
            }}
          />
          <MenuButton
            icon={<CircleX className="h-4 w-4" />}
            label="清除选择"
            disabled={selectedKeys.size === 0 && !selectedItem}
            onClick={() => {
              setSelectedKeys(new Set());
              setSelectedItem(null);
            }}
          />
        </div>,
        document.body,
      );
    }

    const item = fileContextMenu.item;
    const isFolder = item.type === "folder";
    const canReadObject = hasPermission("object.read") && canOnlinePreview;
    const shareBlocked = isItemShareBlockedByFolderLock(item);

    return createPortal(
      <div
        ref={fileContextMenuRef}
        role="menu"
        aria-label="文件操作菜单"
        onContextMenu={(e) => e.preventDefault()}
        className="r2-context-menu r2-popover-enter fixed z-[220] max-h-[calc(100dvh-1rem)] w-[200px] overflow-y-auto rounded-lg border py-1 ring-1 ring-black/[0.03] dark:ring-white/[0.05]"
        style={popoverStyle}
      >
        {fileSpace === "trash" ? (
          <>
            <MenuButton
              icon={<Eye className="h-4 w-4" />}
              label="预览文件"
              disabled={isFolder || !canReadObject}
              title={isFolder ? "暂不支持预览文件夹" : "预览文件"}
              onClick={() => void previewItem(item)}
            />
            <MenuButton
              icon={recycleActionLoadingId === `restore:${item.trashId}` || allLoadingVisual ? <FadeArc aria-hidden="true" className="h-5 w-5" /> : <ArchiveRestore className="h-4 w-4" />}
              label={recycleActionLoadingId === `restore:${item.trashId}` || allLoadingVisual ? "正在恢复" : "恢复到原位置"}
              disabled={Boolean(recycleActionLoadingId) || allLoadingVisual}
              closeOnClick={false}
              onClick={() => void restoreRecycleItem(item)}
            />
            <MenuButton
              icon={<Trash2 className="h-4 w-4" />}
              label="彻底删除"
              disabled={!trashCanPermanentDelete}
              danger
              title={trashCanPermanentDelete ? "彻底删除" : "协作成员不能彻底删除"}
              onClick={() => void permanentlyDeleteRecycle(item)}
            />
          </>
        ) : (
          <>
            <MenuButton
              icon={isFolder ? <FolderOpen className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              label={isFolder ? (item.access === "password_required" ? "解锁并打开" : "打开") : "预览"}
              disabled={!isFolder && !canReadObject}
              onClick={() => {
                if (isFolder) attemptEnterFolder(item);
                else void previewItem(item);
              }}
            />
            <MenuButton
              icon={<Download className="h-4 w-4" />}
              label={isFolder ? "下载文件夹" : "下载"}
              disabled={!hasPermission("object.download")}
              onClick={() => void downloadItem(item)}
            />
            {fileSpace === "files" ? (
              <>
                <MenuButton
                  icon={<TextCursorInput className="h-4 w-4" />}
                  label="重命名"
                  disabled={!canRenameObject}
                  onClick={() => openRenameFor(item)}
                />
                <MenuButton
                  icon={<ArrowRightLeft className="h-4 w-4" />}
                  label="移动"
                  disabled={!canMoveCopyObject}
                  onClick={() => openMoveFor(item, "move")}
                />
                <MenuButton
                  icon={<Copy className="h-4 w-4" />}
                  label="复制"
                  disabled={!canMoveCopyObject}
                  onClick={() => openMoveFor(item, "copy")}
                />
              </>
            ) : null}
            <MenuButton
              icon={<Share2 className="h-4 w-4" />}
              label="分享"
              disabled={!canManageShare || shareBlocked}
              title={shareBlocked ? "加密目录内不可分享" : "分享"}
              onClick={() => openShareCreateDialogForItem(item)}
            />
            <MenuButton
              icon={(fileSpace === "favorites" && path.length === 0) || item.isFavorite ? <StarOff className="h-4 w-4" /> : <Star className="h-4 w-4" />}
              label={(fileSpace === "favorites" && path.length === 0) || item.isFavorite ? "取消收藏" : "添加收藏"}
              onClick={() => void toggleFavoriteForItem(item, fileSpace === "favorites" && path.length === 0 ? "remove" : undefined)}
            />

            {isFolder && fileSpace === "files" ? (
              <>
                {separator}
                <MenuButton
                  icon={<Lock className="h-4 w-4" />}
                  label="访问保护"
                  disabled={!canManageFolderLocks}
                  onClick={() => void openFolderLockManageDialog(item)}
                />
              </>
            ) : null}
          </>
        )}

        {separator}
        <MenuButton
          icon={<BadgeInfo className="h-4 w-4" />}
          label={fileSpace === "trash" ? "查看详情" : "属性"}
          onClick={() => openObjectProperties(item)}
        />
        {fileSpace !== "trash" ? (
          <MenuButton
            icon={<Trash2 className="h-4 w-4" />}
            label="删除"
            disabled={!canDeleteObject}
            danger
            onClick={() => openDeleteForItem(item)}
          />
        ) : null}
      </div>,
      document.body,
    );
  };

  const AccountMenuHeader = ({ className = "" }: { className?: string }) => (
    <div
      ref={accountMenuRef}
      className={`relative flex h-full shrink-0 items-center px-4 ${className}`}
      onMouseEnter={() => {
        setAccountMenuOpen(true);
        if (canReviewPermissionRequest) {
          void fetchMeInfo();
          void fetchPermissionRequests({ silent: true });
        }
      }}
      onMouseLeave={() => setAccountMenuOpen(false)}
    >
      <button
        type="button"
        onClick={() => setAccountMenuOpen(true)}
        aria-haspopup="menu"
        aria-expanded={accountMenuOpen}
        className="group flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-left transition-colors hover:bg-blue-50/70 active:scale-[0.99] dark:hover:bg-blue-950/30"
        title="账号中心"
        aria-label="账号中心"
      >
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white shadow-sm shadow-blue-600/20">
          {accountInitial}
          {pendingReviewRequestCount > 0 ? (
            <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-white dark:ring-gray-900">
              {pendingReviewRequestLabel}
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-gray-900 group-hover:text-blue-700 dark:text-gray-100 dark:group-hover:text-blue-200">
              {displayName}
            </span>
            <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-[1px] text-[10px] font-medium leading-none text-blue-600 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
              {roleLabel}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-[11px] leading-tight text-gray-500 dark:text-gray-400">
            {auth?.email || "未读取到邮箱"}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-[color,transform] duration-200 group-hover:text-blue-500 dark:text-gray-500 ${accountMenuOpen ? "rotate-180" : ""}`} />
      </button>
      {accountMenuOpen ? (
        <div
          role="menu"
          className="r2-account-popover r2-popover-enter absolute right-3 top-full z-30 w-72 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.03] dark:border-gray-700 dark:bg-gray-900 dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] dark:ring-white/[0.05]"
        >
          <div className="bg-blue-600 px-4 py-4 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/95 text-base font-semibold text-blue-600 shadow-sm">
                {accountInitial}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="truncate text-base font-semibold">{displayName}</div>
                  <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold leading-none text-white ring-1 ring-white/25">
                    {roleLabel}
                  </span>
                </div>
                <div className="mt-1 truncate text-xs text-blue-100">{auth?.email || "未读取到邮箱"}</div>
              </div>
            </div>
          </div>
          <div className="p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAccountMenuOpen(false);
                setAccountCenterOpen(true);
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <UserCircle2 className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
              账号中心
            </button>
            {canViewTeamConsole && meInfo?.profile.role !== "member" ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setTeamConsoleOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Users className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                团队管理
              </button>
            ) : canReadTeamMembers ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  openTeamMemberViewerDialog();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Users className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                我的团队
              </button>
            ) : null}
            {(canAddBucket || canEditBucket) ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setAccountCenterOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <HardDrive className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                存储配置
              </button>
            ) : null}
            {canReviewPermissionRequest ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  openPermissionReviewMessages();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                <span className="min-w-0 flex-1">权限审批</span>
                {pendingReviewRequestCount > 0 ? (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
                    {pendingReviewRequestLabel}
                  </span>
                ) : null}
              </button>
            ) : canOpenPermissionOverview ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setPermissionOverviewOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                我的权限
              </button>
            ) : canCreatePermissionRequest ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setPermissionRequestOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                权限申请
              </button>
            ) : null}
            {canConfigurePreviewSource ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => openSystemSettings("preview")}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Settings2 className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                预览源配置
              </button>
            ) : null}
            <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAccountMenuOpen(false);
                setLogoutOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/30"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              退出登录
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );

  const auditActionOptions = [
    ["upload", "上传"],
    ["download", "下载"],
    ["mkdir", "新建文件夹"],
    ["rename", "重命名"],
    ["move", "移动"],
    ["copy", "复制"],
    ["move_to_recycle", "移入回收站"],
    ["restore", "恢复到原位置"],
    ["permanent_delete", "彻底删除"],
    ["clear_recycle", "清空回收站"],
    ["favorite_add", "添加收藏"],
    ["favorite_remove", "取消收藏"],
    ["share_create", "创建分享"],
    ["share_stop", "停止分享"],
    ["share_update", "更新分享"],
    ["share_cleanup", "清理分享"],
    ["folder_lock_enable", "启用加密"],
    ["folder_lock_update", "更新加密"],
    ["folder_lock_disable", "取消加密"],
  ] as const;

  const AuditLogPanel = () => {
    const actorOptions = teamMembers
      .map((member) => ({ id: member.userId, label: member.displayName || member.email || member.userId }))
      .filter((member) => member.id);
    const auditLogGridTemplate = `36px ${AUDIT_LOG_COLUMN_ORDER.map((key) => `${auditLogColumnWidths[key]}px`).join(" ")}`;
    const auditLogTableWidth = 36 + AUDIT_LOG_COLUMN_ORDER.reduce((sum, key) => sum + auditLogColumnWidths[key], 0);
    const allAuditLogsSelected = paginatedAuditLogs.length > 0 && paginatedAuditLogs.every((log) => auditLogSelectedIds.has(log.id));
    const someAuditLogsSelected = paginatedAuditLogs.some((log) => auditLogSelectedIds.has(log.id));
    const toggleAllAuditLogs = (checked: boolean) => {
      setAuditLogSelectedIds((current) => {
        const next = new Set(current);
        for (const log of paginatedAuditLogs) {
          if (checked) next.add(log.id);
          else next.delete(log.id);
        }
        return next;
      });
    };
    const toggleAuditLog = (id: string, checked: boolean) => {
      setAuditLogSelectedIds((current) => {
        const next = new Set(current);
        if (checked) next.add(id);
        else next.delete(id);
        return next;
      });
    };
    const startAuditLogColumnResize = (key: AuditLogColumnKey, e: React.PointerEvent<HTMLSpanElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startWidth = auditLogColumnWidths[key];
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const onMove = (event: PointerEvent) => {
        const nextWidth = Math.max(
          AUDIT_LOG_COLUMN_MIN_WIDTHS[key],
          Math.round(startWidth + event.clientX - startX),
        );
        setAuditLogColumnWidths((prev) => ({ ...prev, [key]: nextWidth }));
      };
      const onUp = () => {
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        document.removeEventListener("pointercancel", onUp);
      };
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
      document.addEventListener("pointercancel", onUp);
    };
    const AuditLogHeaderCell = ({ label, column, align = "left" }: { label: string; column: AuditLogColumnKey; align?: "left" | "right" }) => (
      <div className={`group relative min-w-0 select-none pr-3 ${align === "right" ? "text-right" : ""}`}>
        <span className="truncate">{label}</span>
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label={`调整${label}列宽`}
          title="拖动调整列宽"
          onPointerDown={(e) => startAuditLogColumnResize(column, e)}
          className="absolute -right-1 top-0 h-full w-2 cursor-col-resize rounded-full transition-colors hover:bg-blue-500/70 group-hover:bg-blue-400/40"
        />
      </div>
    );
    const auditLogDateRangeLabel =
      auditLogDateFrom && auditLogDateTo
        ? `${auditLogDateFrom} 至 ${auditLogDateTo}`
        : auditLogDateFrom
          ? `${auditLogDateFrom} 之后`
          : auditLogDateTo
            ? `${auditLogDateTo} 之前`
            : "日期范围";
    const hasAuditLogDateRange = Boolean(auditLogDateFrom || auditLogDateTo);
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-gray-50/30 dark:bg-transparent">
        <div className="shrink-0 bg-white dark:bg-slate-900/90">
          <div className={`${workspaceStyles.toolbar} flex h-16 items-center border-b px-3 md:px-0`}>
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="-ml-1 mr-1 rounded-lg p-2.5 text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800 md:hidden"
              aria-label="打开菜单"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-3 md:px-6">
              <div className="flex min-w-0 items-center gap-2.5 text-xl font-semibold text-gray-900 dark:text-gray-100">
                <ClipboardList className="h-7 w-7 shrink-0 text-blue-600 dark:text-blue-300" />
                <span className="truncate">操作记录</span>
              </div>
              <button
                type="button"
                className="hidden min-w-0 max-w-[18rem] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-normal text-blue-600 transition-colors hover:text-blue-700 dark:text-blue-300 dark:hover:text-blue-200 md:inline-flex"
                title="当前团队"
                aria-label="当前团队"
              >
                <Users className="h-4 w-4 shrink-0" />
                <span className="truncate">当前团队：{meInfo?.team.name || "当前团队"}</span>
                <ChevronDown className="h-4 w-4 shrink-0" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileAccountDrawerOpen(true);
                if (canReviewPermissionRequest) {
                  void fetchMeInfo();
                  void fetchPermissionRequests({ silent: true });
                }
              }}
              className="ml-auto inline-flex h-9 min-w-0 max-w-[38vw] shrink-0 items-center gap-1.5 rounded-full px-1.5 text-xs text-gray-600 transition-colors hover:bg-blue-50 hover:text-blue-700 active:scale-95 dark:text-gray-200 dark:hover:bg-blue-950/30 dark:hover:text-blue-200 md:hidden"
              title="账号中心"
              aria-label="账号中心"
              aria-haspopup="dialog"
              aria-expanded={mobileAccountDrawerOpen}
            >
              <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20">
                {accountInitial}
                {pendingReviewRequestCount > 0 ? (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-3.5 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-semibold leading-3.5 text-white ring-2 ring-white dark:ring-gray-900">
                    {pendingReviewRequestLabel}
                  </span>
                ) : null}
              </span>
              <span className="flex min-w-0 items-center overflow-hidden text-left">
                <span className="truncate text-[13px] font-medium leading-none text-gray-800 dark:text-gray-100">{displayName}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500" />
            </button>
            <div className="hidden h-full w-[19rem] shrink-0 md:block">
              <AccountMenuHeader className="w-full" />
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-3 py-3 md:px-6 lg:grid-cols-[auto_9rem_9rem_13rem_minmax(12rem,1fr)_auto]">
            <div className="col-span-2 grid grid-cols-[auto_repeat(3,minmax(0,1fr))] gap-2 lg:contents">
            <button
              type="button"
              onClick={() => void fetchAuditLogs()}
              disabled={auditLogLoadingVisual}
              className="inline-flex h-9 w-fit shrink-0 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {auditLogLoadingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
              刷新
            </button>
            <CompactMultiSelect
              values={auditLogActionFilters}
              options={auditActionOptions.map(([value, label]) => ({ value, label }))}
              allLabel="全部动作"
              onConfirm={setAuditLogActionFilters}
            />
            <CompactMultiSelect
              values={auditLogActorFilters}
              options={actorOptions.map((actor) => ({ value: actor.id, label: actor.label }))}
              allLabel="全部人员"
              onConfirm={setAuditLogActorFilters}
              mobileAlign="left"
            />
            <div ref={auditLogDateRangeRef} className="relative">
              <button
                type="button"
                onClick={() => setAuditLogDateRangeOpen((v) => !v)}
                className={`inline-flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${
                  hasAuditLogDateRange
                    ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/35 dark:text-blue-200"
                    : "border-gray-200 bg-white text-gray-700 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100"
                }`}
                aria-expanded={auditLogDateRangeOpen}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <CalendarDays className="h-4 w-4 shrink-0" />
                  <span className="truncate">{auditLogDateRangeLabel}</span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${auditLogDateRangeOpen ? "rotate-180" : ""}`} />
              </button>
              {auditLogDateRangeOpen ? (
                <div className="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-gray-200 bg-white p-3 shadow-xl shadow-gray-900/10 dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/35 dark:ring-1 dark:ring-white/5">
                  <div className="grid gap-2">
                    <label className="grid gap-1 text-xs text-gray-500 dark:text-gray-400">
                      开始日期
                      <input
                        type="date"
                        value={auditLogDateFrom}
                        onChange={(e) => setAuditLogDateFrom(e.target.value)}
                        className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100"
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-gray-500 dark:text-gray-400">
                      结束日期
                      <input
                        type="date"
                        value={auditLogDateTo}
                        onChange={(e) => setAuditLogDateTo(e.target.value)}
                        className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100"
                      />
                    </label>
                  </div>
                  <div className="mt-3 flex justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAuditLogDateFrom("");
                        setAuditLogDateTo("");
                      }}
                      className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      清除
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditLogDateRangeOpen(false)}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700"
                    >
                      完成
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            </div>
            <div className="relative min-w-0">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
              <input
                value={auditLogKeyword}
                onChange={(e) => setAuditLogKeyword(e.target.value)}
                placeholder="查找文件名、路径、操作人、摘要..."
                className="h-9 w-full rounded-lg border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
              />
            </div>
            <button
              type="button"
              onClick={() => void clearAllAuditLogs()}
              disabled={auditLogClearing}
              className="inline-flex h-9 w-fit items-center justify-center gap-2 justify-self-end whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900/70 dark:bg-slate-900/75 dark:text-red-300 dark:hover:bg-red-950/30"
            >
              {auditLogClearing ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
              {auditLogClearing ? "清除中" : auditLogSelectedIds.size > 0 ? "清除已选记录" : "清除全部记录"}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3 md:overflow-x-auto md:overflow-y-hidden md:px-6 md:pb-0 md:pt-1.5">
          <div
            className="hidden h-full min-h-0 overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-sm dark:border-slate-800/80 dark:bg-slate-900/80 md:flex md:flex-col"
            style={{ minWidth: `${auditLogTableWidth}px` }}
          >
            <div
              className="z-20 grid shrink-0 border-b border-gray-200 bg-gray-50 px-4 py-2.5 text-[11px] font-semibold text-gray-500 shadow-[0_1px_0_rgba(0,0,0,0.03)] dark:border-slate-800/80 dark:bg-slate-900/90 dark:text-slate-400 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)]"
              style={{ gridTemplateColumns: auditLogGridTemplate }}
            >
              <div className="flex items-center">
                <input
                  type="checkbox"
                  aria-label="选择全部操作记录"
                  checked={allAuditLogsSelected}
                  ref={(node) => {
                    if (node) node.indeterminate = someAuditLogsSelected && !allAuditLogsSelected;
                  }}
                  onChange={(event) => toggleAllAuditLogs(event.target.checked)}
                  className="h-4 w-4"
                />
              </div>
              <AuditLogHeaderCell label="时间" column="time" />
              <AuditLogHeaderCell label="操作人" column="actor" />
              <AuditLogHeaderCell label="动作" column="action" />
              <AuditLogHeaderCell label="对象" column="object" />
              <AuditLogHeaderCell label="路径 / 变更" column="path" />
              <AuditLogHeaderCell label="结果" column="status" align="right" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
            {auditLogError ? (
              <div className="p-6 text-sm text-red-600 dark:text-red-300">{auditLogError}</div>
            ) : auditLogLoadingVisual ? (
              <div className="flex min-h-[18rem] items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                正在读取操作记录...
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="flex min-h-[18rem] flex-col items-center justify-center text-center text-sm text-gray-400 dark:text-gray-500">
                <ClipboardList className="mb-3 h-9 w-9" />
                暂无操作记录
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {paginatedAuditLogs.map((log) => {
                  const pathDetail = log.sourceKey && log.targetKey
                    ? `${log.sourceKey} -> ${log.targetKey}`
                    : log.targetKey || log.sourceKey || log.itemKey || log.summary || "-";
                  return (
                    <div
                      key={log.id}
                      className={`grid items-center px-4 py-3 text-xs text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800/70 ${
                        auditLogSelectedIds.has(log.id) ? "bg-blue-50/70 dark:bg-blue-950/25" : ""
                      }`}
                      style={{ gridTemplateColumns: auditLogGridTemplate }}
                    >
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          aria-label={`选择操作记录：${log.itemName || log.actionLabel}`}
                          checked={auditLogSelectedIds.has(log.id)}
                          onChange={(event) => toggleAuditLog(log.id, event.target.checked)}
                          className="h-4 w-4"
                        />
                      </div>
                      <div className="text-gray-500 dark:text-gray-400">
                        <div className="leading-tight">{formatDateYmd(log.createdAt)}</div>
                        <div className="mt-0.5 text-[10px] leading-tight text-gray-400 dark:text-gray-500">{formatTimeOnly(log.createdAt)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAuditActorDetailLog(log);
                          if (canReadTeamMembers && teamMembers.length === 0 && !teamMembersLoading) {
                            void fetchTeamMembers();
                          }
                        }}
                        className="group -ml-1 block min-w-0 rounded-md px-1.5 py-0 text-left transition-colors hover:bg-blue-50/70 dark:hover:bg-blue-950/25"
                        title={log.actorEmail || log.actorName}
                      >
                        <div className="truncate text-gray-800 transition-colors group-hover:text-blue-600 dark:text-gray-100 dark:group-hover:text-blue-300">
                          {log.actorName}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-gray-400">{log.actorRole}</div>
                      </button>
                      <div>
                        <span className="inline-flex rounded-md bg-blue-50 px-2 py-1 text-[11px] text-blue-700 dark:bg-blue-950/35 dark:text-blue-200">
                          {log.actionLabel}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-gray-800 dark:text-gray-100" title={log.itemName || log.itemKey}>{log.itemName || "-"}</div>
                        <div className="mt-0.5 truncate text-[10px] text-gray-400">{log.itemTypeLabel}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] text-gray-500 dark:text-gray-400" title={pathDetail}>
                          {pathDetail}
                        </div>
                        {log.summary && log.summary !== pathDetail ? (
                          <div className="mt-0.5 truncate text-[10px] text-gray-400" title={log.summary}>
                            {log.summary}
                          </div>
                        ) : null}
                      </div>
                      <div className="text-right">
                        <span className={`inline-flex rounded-full px-2 py-1 text-[11px] ${
                          log.status === "success"
                            ? "bg-green-50 text-green-700 dark:bg-green-950/35 dark:text-green-200"
                            : "bg-red-50 text-red-700 dark:bg-red-950/35 dark:text-red-200"
                        }`}>
                          {log.status === "success" ? "成功" : "失败"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
            <PaginationBar
              page={auditLogPage}
              pageSize={auditLogPageSize}
              total={auditLogs.length}
              onPageChange={setAuditLogPage}
              onPageSizeChange={(size) => { setAuditLogPageSize(size); setAuditLogPage(1); }}
            />
          </div>

          <div className="space-y-3 md:hidden">
            {auditLogError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{auditLogError}</div>
            ) : auditLogLoadingVisual ? (
              <div className="flex min-h-[14rem] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                正在读取操作记录...
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="flex min-h-[14rem] flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white text-center text-sm text-gray-400 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-500">
                <ClipboardList className="mb-3 h-9 w-9" />
                暂无操作记录
              </div>
            ) : (
              paginatedAuditLogs.map((log) => {
                const pathDetail = log.sourceKey && log.targetKey
                  ? `${log.sourceKey} -> ${log.targetKey}`
                  : log.targetKey || log.sourceKey || log.itemKey || log.summary || "-";
                return (
                  <article key={log.id} className={`rounded-2xl border p-4 shadow-sm ${
                    auditLogSelectedIds.has(log.id)
                      ? "border-blue-300 bg-blue-50/40 dark:border-blue-800 dark:bg-blue-950/20"
                      : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
                  }`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2 text-xs text-gray-500 dark:text-gray-400">
                        <input
                          type="checkbox"
                          aria-label={`选择操作记录：${log.itemName || log.actionLabel}`}
                          checked={auditLogSelectedIds.has(log.id)}
                          onChange={(event) => toggleAuditLog(log.id, event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0"
                        />
                        <span>{formatDateYmd(log.createdAt)} · {formatTimeOnly(log.createdAt)}</span>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${
                        log.status === "success"
                          ? "bg-green-50 text-green-700 dark:bg-green-950/35 dark:text-green-200"
                          : "bg-red-50 text-red-700 dark:bg-red-950/35 dark:text-red-200"
                      }`}>
                        {log.status === "success" ? "成功" : "失败"}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="inline-flex rounded-md bg-blue-50 px-2 py-1 text-[11px] text-blue-700 dark:bg-blue-950/35 dark:text-blue-200">
                        {log.actionLabel}
                      </span>
                      <span className="text-[11px] text-gray-400 dark:text-gray-500">{log.itemTypeLabel}</span>
                    </div>
                    <div className="mt-3 min-w-0">
                      <div className="break-words text-sm font-medium text-gray-900 dark:text-gray-100">{log.itemName || "-"}</div>
                      <div className="mt-1 break-all font-mono text-[11px] leading-5 text-gray-500 dark:text-gray-400">{pathDetail}</div>
                      {log.summary && log.summary !== pathDetail ? (
                        <div className="mt-1 break-words text-xs leading-5 text-gray-500 dark:text-gray-400">{log.summary}</div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAuditActorDetailLog(log);
                        if (canReadTeamMembers && teamMembers.length === 0 && !teamMembersLoading) void fetchTeamMembers();
                      }}
                      className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg bg-gray-50 px-2.5 py-1.5 text-left text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-200"
                    >
                      <UserCircle2 className="h-4 w-4 shrink-0 text-gray-400" />
                      <span className="truncate">{log.actorName}</span>
                      <span className="shrink-0 text-[10px] text-gray-400">{log.actorRole}</span>
                    </button>
                  </article>
                );
              })
            )}
          </div>
          <div className="md:hidden">
            <PaginationBar
              page={auditLogPage}
              pageSize={auditLogPageSize}
              total={auditLogs.length}
              onPageChange={setAuditLogPage}
              onPageSizeChange={(size) => { setAuditLogPageSize(size); setAuditLogPage(1); }}
            />
          </div>
        </div>
      </div>
    );
  };

  const StandalonePageHeader = ({ icon, title, actions }: { icon: React.ReactNode; title: string; actions?: React.ReactNode }) => (
    <div className={`${workspaceStyles.toolbar} flex h-16 shrink-0 items-center gap-3 border-b px-3 md:px-6`}>
      <button type="button" onClick={() => setMobileNavOpen(true)} className="-ml-1 rounded-lg p-2.5 text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800 md:hidden" aria-label="打开菜单">
        <Menu className="h-5 w-5" />
      </button>
      <span className="text-blue-600 dark:text-blue-300">{icon}</span>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold text-gray-900 dark:text-gray-100 md:text-xl">{title}</h1>
      </div>
      {actions}
      <button
        type="button"
        onClick={() => {
          setMobileAccountDrawerOpen(true);
          if (canReviewPermissionRequest) {
            void fetchMeInfo();
            void fetchPermissionRequests({ silent: true });
          }
        }}
        className="inline-flex h-9 min-w-0 max-w-[38vw] shrink-0 items-center gap-1.5 rounded-full px-1.5 text-xs text-gray-600 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-gray-200 dark:hover:bg-blue-950/30 dark:hover:text-blue-200 md:hidden"
        title="账号中心"
        aria-label="账号中心"
      >
        <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white">{accountInitial}</span>
        <span className="truncate text-[13px] font-medium text-gray-800 dark:text-gray-100">{displayName}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
      </button>
      <div className="-mr-6 hidden h-full w-[19rem] shrink-0 md:block">
        <AccountMenuHeader className="w-full" />
      </div>
    </div>
  );

  const renderPreviewSourceSettings = () => (
    <div className="space-y-5">
      <section>
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">快捷方案</div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-xs text-gray-500 dark:text-gray-400">当前团队预览模式：</span>
            <span className="text-xs text-blue-600 dark:text-blue-300">{teamPreviewPreset === "safe" ? "本地安全模式" : teamPreviewPreset === "best" ? "常规预览模式" : "自定义模式"}</span>
          </div>
        </div>

        <div className="grid gap-2.5 lg:grid-cols-3">
          {[
            { id: "best", label: "常规预览模式", detail: "外部服务与本地组件结合", icon: Globe,
              onSelect: () => void requestTeamPreviewSettingsChange({ ...BEST_PREVIEW_SETTINGS }) },
            { id: "safe", label: "本地安全模式", detail: "文件仅在受控环境内处理", icon: Monitor,
              onSelect: () => void saveTeamPreviewSettings({ ...SAFE_PREVIEW_SETTINGS }) },
            { id: "custom", label: "自定义模式", detail: "按文件类型选择预览源", icon: Settings2,
              onSelect: () => {
                const configuration = document.getElementById("preview-source-customization");
                configuration?.focus({ preventScroll: true });
                configuration?.scrollIntoView({ block: "start" });
              } },
          ].map(({ id, label, detail, icon: Icon, onSelect }) => {
            const active = teamPreviewPreset === id;
            return (
              <button
                key={id}
                type="button"
                disabled={previewModeSaving}
                aria-pressed={active}
                onClick={onSelect}
                className={`${workspaceStyles.previewPreset} flex min-h-[60px] items-center gap-2.5 rounded-lg border p-3.5 text-left text-gray-900 transition-colors disabled:cursor-wait disabled:opacity-70 dark:text-gray-100`}
              >
                <Icon className={`h-6 w-6 shrink-0 ${active ? "text-white" : "text-blue-600 dark:text-blue-300"}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{label}</span>
                  <span className={`mt-0.5 block text-xs ${active ? "text-blue-100" : "text-gray-500 dark:text-gray-400"}`}>{detail}</span>
                </span>
                {active ? <CheckCircle2 className="h-4 w-4 shrink-0 text-white" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      </section>

      <section data-external={externalPreviewSourceCount > 0} className={`${workspaceStyles.previewSafetyNotice} overflow-hidden rounded-lg border`}>
        <button
          type="button"
          disabled={previewModeSaving}
          onClick={() => setPreviewSafetyNoticeOpen((open) => !open)}
          aria-expanded={previewSafetyNoticeOpen}
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors disabled:cursor-wait"
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 text-sm text-gray-900 dark:text-gray-100">涉密与敏感文件安全提示</span>
          <span className={`${workspaceStyles.previewSafetyBadge} inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] ${externalPreviewSourceCount ? "border-red-300 bg-red-100 text-red-800 motion-safe:animate-pulse dark:border-red-700 dark:bg-red-950/50 dark:text-red-200" : ""}`}>
            {!externalPreviewSourceCount ? <ShieldCheck className="h-3 w-3 text-red-700 dark:text-red-300" /> : null}
            {externalPreviewSourceCount ? `⚠️ 警告：当前启用 ${externalPreviewSourceCount} 个外部源` : "当前未启用外部源"}
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-red-600 transition-transform duration-300 dark:text-red-300 ${previewSafetyNoticeOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${previewSafetyNoticeOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
          <div className="min-h-0 overflow-hidden">
            <div className={`${workspaceStyles.toolbarDivider} border-t px-4 pb-3.5 pt-3 transition-opacity duration-200 ${previewSafetyNoticeOpen ? "opacity-100 delay-75" : "opacity-0"}`}>
              <p className="text-xs leading-5 text-gray-700 dark:text-gray-300">
                如果团队需要预览涉密文件、商业秘密、未公开资料或含个人敏感信息的文件，请务必启用“本地安全模式”。
              </p>
              <p className="mt-1.5 text-xs leading-5 text-gray-600 dark:text-gray-400">
                使用第三方预览时，浏览器可能需要将文件访问地址或文件内容提供给外部服务进行解析。相关数据将离开本系统的受控处理范围，并适用对应服务商的数据处理、隐私保护与日志留存规则。
                本地安全模式仅使用浏览器原生能力与本地组件；无法安全渲染的格式将不提供在线预览，请在受控设备中下载后使用本地应用打开。
              </p>
            </div>
          </div>
        </div>
      </section>

      <section
        id="preview-source-customization"
        aria-labelledby="preview-source-customization-heading"
        tabIndex={-1}
        className={`${workspaceStyles.previewSettingsSection} scroll-mt-5 overflow-visible border`}
      >
        <div className={`${workspaceStyles.previewSettingsHeading} flex items-center justify-between gap-3 border-b px-4 py-3`}>
          <h2 id="preview-source-customization-heading" className="text-sm font-semibold text-gray-900 dark:text-gray-100">外部预览源配置</h2>
          <div className="flex shrink-0 items-center gap-3 text-xs">
            <button type="button" disabled={previewModeSaving} onClick={() => setAllExternalPreviewSources(true)} className="text-gray-500 transition-colors hover:text-blue-600 disabled:cursor-wait disabled:opacity-45 dark:text-gray-400 dark:hover:text-blue-300">全部启用预览</button>
            <button type="button" disabled={previewModeSaving} onClick={() => setAllExternalPreviewSources(false)} className="text-gray-500 transition-colors hover:text-blue-600 disabled:cursor-wait disabled:opacity-45 dark:text-gray-400 dark:hover:text-blue-300">全部禁用预览</button>
          </div>
        </div>

        <div className={workspaceStyles.previewSettingsRows}>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/document-docx-doc.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span>
              <div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">Office 文档</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Word、Excel、PowerPoint</div></div>
            </div>
            <PreviewSourceDropdown
              value={teamPreviewSettings.office}
              disabled={previewModeSaving}
              options={[
                { value: "local", label: "本地安全策略（不提供预览）" },
                { value: "microsoft", label: "Microsoft Office Online（第三方）" },
                { value: "ziziyi", label: "ZIZIYI Office（浏览器本地）" },
              ]}
              onChange={(value) => void requestTeamPreviewSettingsChange({ ...teamPreviewSettings, office: value })}
            />
          </div>

          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/psd-file.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span>
              <div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">设计源文件</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">PSD、PSB、AI、RAW</div></div>
            </div>
            <PreviewSourceDropdown
              value={teamPreviewSettings.design}
              disabled={previewModeSaving}
              options={[
                { value: "local", label: "本地安全策略（不提供预览）" },
                { value: "photopea", label: "Photopea（第三方）" },
              ]}
              onChange={(value) => void requestTeamPreviewSettingsChange({ ...teamPreviewSettings, design: value })}
            />
          </div>

          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/xmind.svg" alt="" aria-hidden="true" className="h-8 w-8 scale-[1.05] object-contain" draggable={false} /></span>
              <div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">XMind 思维导图</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">XMind 文件</div></div>
            </div>
            <PreviewSourceDropdown
              value={teamPreviewSettings.xmind}
              disabled={previewModeSaving}
              options={[
                { value: "local", label: "本地安全策略（不提供预览）" },
                { value: "xmind", label: "XMind Embed Viewer（第三方）" },
              ]}
              onChange={(value) => void requestTeamPreviewSettingsChange({ ...teamPreviewSettings, xmind: value })}
            />
          </div>

        </div>
      </section>

      <section aria-labelledby="local-preview-configuration-heading" className={`${workspaceStyles.previewSettingsSection} overflow-visible border`}>
        <div className={`${workspaceStyles.previewSettingsHeading} flex items-center justify-between gap-3 border-b px-4 py-3`}>
          <h2 id="local-preview-configuration-heading" className="text-sm font-semibold text-gray-900 dark:text-gray-100">本地组件预览配置</h2>
          <div className="flex shrink-0 items-center gap-3 text-xs">
            <button type="button" disabled={previewModeSaving} onClick={() => setAllLocalPreviewComponents(false)} className="text-gray-500 transition-colors hover:text-blue-600 disabled:cursor-wait disabled:opacity-45 dark:text-gray-400 dark:hover:text-blue-300">全部禁用预览</button>
            <button type="button" disabled={previewModeSaving} onClick={() => setAllLocalPreviewComponents(true)} className="text-gray-500 transition-colors hover:text-blue-600 disabled:cursor-wait disabled:opacity-45 dark:text-gray-400 dark:hover:text-blue-300">全部使用推荐</button>
          </div>
        </div>

        <div className={workspaceStyles.previewSettingsRows}>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/pdf.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">PDF</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">PDF 文档</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.pdf} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "Mozilla PDF.js（推荐）" }, { value: "browser", label: "浏览器原生渲染" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, pdf: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/image-jpg-png.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">图片</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">JPG、PNG、GIF、WebP 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.image} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "Viewer.js（推荐）" }, { value: "browser", label: "浏览器原生渲染" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, image: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/archive-zip-rar-7z.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">压缩包</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">ZIP、RAR、7Z、TAR、GZ 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.archive} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "libarchive.js（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, archive: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/document-docx-doc.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">电子书</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">EPUB 文档</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.ebook} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "epub.js（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, ebook: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/3d.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">3D 模型</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">GLB、OBJ、STL、STEP、IFC、3DM 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.model} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "Online 3D Viewer（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, model: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/cad-file.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">CAD 图纸</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">DWG、DXF、DWT 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.cad} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "mLightCAD（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, cad: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/video-mov-mp4-avi.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">视频</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">MP4、WebM、MOV 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.video} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "ArtPlayer（推荐）" }, { value: "browser", label: "浏览器原生渲染" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, video: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/audio-mp3-wav.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">音频</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">MP3、WAV、FLAC 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.audio} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "QingDock 音频播放器（推荐）" }, { value: "browser", label: "浏览器原生渲染" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, audio: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/text-txt.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">Markdown</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">MD、Markdown 文档</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.markdown} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "QingDock Markdown 查看器（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, markdown: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/text-txt.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">文本</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">TXT、CSV、JSON、日志等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.text} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "QingDock 文本查看器（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, text: value })} />
          </div>
          <div className="grid gap-3 px-4 py-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
            <div className="flex min-w-0 items-start gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center"><img src="/file-icons/code-css-bat.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain" draggable={false} /></span><div className="min-w-0"><div className="text-sm font-medium text-gray-900 dark:text-gray-100">代码</div><div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">JS、TS、Python、Go、HTML 等</div></div></div>
            <PreviewSourceDropdown value={teamPreviewSettings.code} disabled={previewModeSaving} options={[{ value: "disabled", label: "不启用在线预览" }, { value: "component", label: "QingDock 代码查看器（推荐）" }]} onChange={(value) => void saveTeamPreviewSettings({ ...teamPreviewSettings, code: value })} />
          </div>
        </div>
      </section>

    </div>
  );

  const renderGeneralSetting = <T extends string,>(
    name: string,
    label: string,
    description: string,
    value: T,
    options: readonly { value: T; label: string; icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }> }[],
    onChange: (next: T) => void,
  ) => (
    <fieldset aria-label={label} className={`${workspaceStyles.generalSetting} flex min-w-0 flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5`}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">{label}</span>
        <span className={`${workspaceStyles.generalSettingDescription} mt-1 block text-xs`}>{description}</span>
      </span>
      <div className={`${workspaceStyles.generalChoices} inline-flex w-full min-w-0 shrink-0 sm:w-auto`}>
        {options.map(({ value: option, label: optionLabel, icon: Icon }) => (
          <label
            key={option}
            className={`${workspaceStyles.generalChoice} relative flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap px-3 text-center text-sm sm:flex-none`}
          >
            <input
              type="radio"
              name={name}
              value={option}
              className="sr-only"
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden={true} /> : null}
            <span>{optionLabel}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  const renderGeneralSettings = () => (
    <div className="space-y-5">
      <section aria-labelledby="display-language-settings-heading">
        <div className={`${workspaceStyles.generalSettingsGroupHeading} mb-2 flex items-center gap-2 px-1`}>
          <Monitor className="h-4 w-4" aria-hidden="true" />
          <h2 id="display-language-settings-heading" className="text-sm font-semibold text-gray-900 dark:text-gray-100">显示与语言</h2>
        </div>
        <div className={`${workspaceStyles.generalSettings} rounded-xl border`}>
          {renderGeneralSetting("appearance", "外观主题", "设置系统界面的显示模式", themeMode, [
            { value: "system", label: "跟随系统", icon: Monitor },
            { value: "light", label: "浅色", icon: Sun },
            { value: "dark", label: "深色", icon: Moon },
          ], setThemeMode)}
          <fieldset aria-label="系统语言" className={`${workspaceStyles.generalSetting} flex min-w-0 flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5`}>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">系统语言</span>
              <span className={`${workspaceStyles.generalSettingDescription} mt-1 block text-xs`}>设置系统界面的显示语言</span>
            </span>
            <PreviewSourceDropdown
              value={interfaceLanguage}
              options={[{ value: "zh-CN", label: "简体中文", icon: Languages }]}
              onChange={changeInterfaceLanguage}
              rootClassName="relative w-full shrink-0 sm:w-64"
              buttonClassName="!h-9"
              ariaLabel="选择系统语言"
            />
          </fieldset>
        </div>
      </section>

      <section aria-labelledby="operation-habit-settings-heading">
        <div className={`${workspaceStyles.generalSettingsGroupHeading} mb-2 flex items-center gap-2 px-1`}>
          <MousePointerClick className="h-4 w-4" aria-hidden="true" />
          <h2 id="operation-habit-settings-heading" className="text-sm font-semibold text-gray-900 dark:text-gray-100">操作习惯</h2>
        </div>
        <div className={`${workspaceStyles.generalSettings} rounded-xl border`}>
          {renderGeneralSetting("file-view", "默认文件视图", "设置文件列表默认使用的排列方式", fileViewMode, [
            { value: "list", label: "列表", icon: ListIcon },
            { value: "grid", label: "图标", icon: LayoutGrid },
          ], changeFileViewMode)}
          {renderGeneralSetting("file-open-mode", "文件打开方式", "设置桌面端文件与文件夹的打开方式，移动端始终使用单击", fileOpenMode, [
            { value: "double", label: "双击打开", icon: MousePointerClick },
            { value: "single", label: "单击打开", icon: MousePointer2 },
          ], changeFileOpenMode)}
          {renderGeneralSetting("startup-location", "启动位置", "设置进入系统后默认打开的位置", startupLocation, [
            { value: "root", label: "存储空间根目录", icon: HardDrive },
            { value: "last", label: "上次浏览位置", icon: History },
          ], changeStartupLocation)}
        </div>
      </section>

      <p className={`${workspaceStyles.generalSettingsNote} px-1 text-xs`}>更改会自动保存到当前浏览器</p>
    </div>
  );

  const visibleSettingsTabs = canConfigurePreviewSource ? SYSTEM_SETTINGS_TABS : SYSTEM_SETTINGS_TABS.slice(0, 1);
  const renderSystemSettingsPanel = (activeTab: SystemSettingsTab) => (
    <div className={`${workspaceStyles.canvas} flex min-h-0 flex-1 flex-col`}>
      <StandalonePageHeader icon={<Settings className="h-7 w-7" />} title="系统设置" />

      <div className={`${workspaceStyles.toolbarDivider} shrink-0 border-b`}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 md:px-6">
          <SlidingTabList
            activeKey={activeTab}
            variant="underline"
            className="flex min-w-0 gap-5"
            indicatorClassName="bg-[var(--workspace-accent)]"
            role="tablist"
            aria-label="系统设置选项"
          >
            {visibleSettingsTabs.map(({ id, label }, index) => (
              <button
                key={id}
                id={`system-settings-tab-${id}`}
                type="button"
                role="tab"
                tabIndex={activeTab === id ? 0 : -1}
                aria-selected={activeTab === id}
                aria-controls={`system-settings-panel-${id}`}
                className={workspaceStyles.settingsTab}
                onClick={() => setSystemSettingsTab(id)}
                onKeyDown={(event) => {
                  const count = visibleSettingsTabs.length;
                  const nextIndex = event.key === "ArrowRight" ? (index + 1) % count
                    : event.key === "ArrowLeft" ? (index + count - 1) % count
                    : event.key === "Home" ? 0
                    : event.key === "End" ? count - 1
                    : null;
                  if (nextIndex === null) return;
                  event.preventDefault();
                  const nextTab = visibleSettingsTabs[nextIndex].id;
                  setSystemSettingsTab(nextTab);
                  document.getElementById(`system-settings-tab-${nextTab}`)?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </SlidingTabList>
          {previewModeSaving ? (
            <span role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
              <DashRing aria-hidden="true" className="h-3.5 w-3.5 text-blue-600 dark:text-blue-300" />
              正在保存…
            </span>
          ) : null}
        </div>
      </div>

      <div className="r2-scrollbar min-h-0 flex-1 overflow-y-auto">
        {visibleSettingsTabs.map(({ id }) => (
          <section
            key={id}
            id={`system-settings-panel-${id}`}
            role="tabpanel"
            aria-labelledby={`system-settings-tab-${id}`}
            aria-busy={id === "preview" && previewModeSaving}
            hidden={activeTab !== id}
            tabIndex={0}
            className="mx-auto w-full max-w-5xl px-4 py-5 md:px-6"
          >
            {activeTab === id ? (id === "preview" ? renderPreviewSourceSettings() : renderGeneralSettings()) : null}
          </section>
        ))}
      </div>
    </div>
  );

  const ShareCollectionItemList = ({ share }: { share: ShareRecord }) => {
    const items = share.collectionItems ?? [];
    if (!share.isCollection || !items.length) return null;
    return (
      <div>
        <div className="max-h-44 divide-y divide-slate-200/80 overflow-y-auto px-2 dark:divide-gray-800">
          {items.map((item, index) => (
            <div key={`${item.type}-${item.name}-${index}`} className="flex min-w-0 items-center gap-2.5 px-2 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center">{getIcon(item.type, item.name, "sm")}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-700 dark:text-gray-200" title={item.name}>{item.name}</span>
              <span className="shrink-0 text-[11px] text-gray-400 dark:text-gray-500">{item.type === "folder" ? "文件夹" : "文件"}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const ShareManagePanel = () => (
    <div className="flex min-h-0 flex-1 flex-col bg-gray-50/30 dark:bg-transparent">
      <StandalonePageHeader
        icon={<Share2 className="h-7 w-7" />}
        title="分享管理"
      />
      <div className="flex shrink-0 flex-wrap items-center gap-2 bg-white px-3 py-3 dark:bg-gray-900 md:px-6">
        <button type="button" onClick={() => void fetchShareRecords()} disabled={shareListLoadingVisual} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">
          {shareListLoadingVisual ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
          <span>刷新</span>
        </button>
        <SlidingTabList
          activeKey={shareStatusFilter}
          className="inline-flex h-8 items-center rounded-lg border border-gray-200 bg-white p-0.5 dark:border-gray-800 dark:bg-gray-900"
          indicatorClassName="bg-blue-50 dark:bg-blue-950/40"
          role="tablist"
          aria-label="分享状态筛选"
        >
          {([
            ["active", "生效中"],
            ["expired", "已过期"],
            ["stopped", "已停止"],
          ] as const).map(([value, label]) => {
            const active = shareStatusFilter === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setShareStatusFilter(value)}
                className={`relative z-[1] h-6 rounded-md px-3 text-xs font-medium transition-colors ${
                  active
                    ? "text-blue-600 dark:text-blue-300"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </SlidingTabList>
        {shareStatusFilter !== "active" ? (
          <button type="button" onClick={() => shareStatusFilter === "expired" ? void cleanupExpiredSharesNow() : void cleanupStoppedSharesNow()} disabled={shareCleanupLoading} className="ml-auto inline-flex h-8 items-center gap-2 rounded-lg border border-red-200 px-3 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/30">
            <Trash2 className="h-3.5 w-3.5" />{shareCleanupLoading ? "清理中" : "清理当前记录"}
          </button>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 pt-1 md:block md:overflow-x-auto md:overflow-y-hidden md:px-6 md:pb-0 md:pt-2">
        <div className="hidden h-full min-h-0 min-w-[820px] overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900 md:flex md:flex-col">
          <div className="grid grid-cols-[minmax(260px,2fr)_120px_120px_90px_200px] gap-3 border-b border-gray-200 bg-gray-50 px-4 py-2.5 text-xs font-semibold text-gray-500 dark:border-gray-800 dark:bg-gray-950/40 dark:text-gray-400">
            <div>文件名称</div><div>分享时间</div><div>分享人</div><div>访问次数</div><div className="text-right">分享状态 / 操作</div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
          {shareListLoadingVisual ? <div className="flex h-full min-h-56 items-center justify-center text-sm text-gray-500"><RefreshCw className="mr-2 h-4 w-4 animate-spin" />正在读取分享记录...</div> : filteredShareRecords.length === 0 ? <div className="flex h-full min-h-56 flex-col items-center justify-center text-sm text-gray-400"><Share2 className="mb-3 h-9 w-9" />{shareEmptyLabel}</div> : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {paginatedShareRecords.map((share) => (
                <div key={share.id} className="grid grid-cols-[minmax(260px,2fr)_120px_120px_90px_200px] items-center gap-3 px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800/60">
                  <div className="flex min-w-0 items-center gap-2.5"><div className="flex h-9 w-9 shrink-0 items-center justify-center">{getIcon(share.itemType, share.itemName, "sm")}</div><div className="min-w-0"><div className="truncate font-medium text-gray-900 dark:text-gray-100" title={share.itemName}>{share.itemName}</div><div className="truncate text-[10px] text-gray-400" title={share.note || undefined}>{share.isCollection ? `文件集合 · ${share.collectionCount ?? 0} 项` : share.itemType === "folder" ? "文件夹" : "文件"}{share.note ? ` · 备注：${share.note}` : ""}</div></div></div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{formatDateYmd(share.createdAt)}<div className="mt-0.5 text-[10px]">{formatTimeOnly(share.createdAt)}</div></div>
                  <div className="truncate text-xs text-gray-600 dark:text-gray-300" title={share.createdByName || displayName}>{share.createdByName || displayName}</div>
                  <div className="text-xs tabular-nums text-gray-600 dark:text-gray-300">{share.accessCount} 次</div>
                  <div className="flex items-center justify-end gap-1.5"><span title={share.expiresAt ? `${formatDateYmd(share.expiresAt)} 失效` : "长期有效"} className={`mr-0.5 shrink-0 text-[11px] font-medium ${share.status === "active" ? "text-green-600 dark:text-green-300" : share.status === "expired" ? "text-amber-600 dark:text-amber-300" : "text-gray-500"}`}>{share.status === "active" ? "生效中" : share.status === "expired" ? "已过期" : "已停止"}</span><button type="button" onClick={() => openShareEditDialog(share)} className="shrink-0 rounded-md border border-gray-200 px-2.5 py-1 text-[11px] text-gray-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">管理分享</button><button type="button" onClick={() => void stopShare(share)} disabled={share.status !== "active" || shareStoppingId === share.id} className="inline-flex min-w-[4.25rem] shrink-0 items-center justify-center gap-1 rounded-md border border-gray-200 px-2.5 py-1 text-[11px] text-gray-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">{shareStoppingId === share.id ? <FadeArc aria-hidden="true" className="h-3 w-3" /> : null}{shareStoppingId === share.id ? "停止中" : "停止分享"}</button></div>
                </div>
              ))}
            </div>
          )}
          </div>
          <PaginationBar page={sharePage} pageSize={sharePageSize} total={filteredShareRecords.length} onPageChange={setSharePage} onPageSizeChange={(size) => { setSharePageSize(size); setSharePage(1); }} alwaysVisible />
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-3 md:hidden">
          {shareListLoadingVisual ? (
            <div className="flex h-full min-h-56 items-center justify-center text-sm text-gray-500 dark:text-gray-400">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" />正在读取分享记录...
            </div>
          ) : filteredShareRecords.length === 0 ? (
            <div className="flex h-full min-h-56 flex-col items-center justify-center text-sm text-gray-400 dark:text-gray-500">
              <Share2 className="mb-3 h-9 w-9" />
              {shareEmptyLabel}
            </div>
          ) : paginatedShareRecords.map((share) => <article key={share.id} className="rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm dark:border-gray-800 dark:bg-gray-900"><div className="flex items-start gap-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center">{getIcon(share.itemType, share.itemName, "sm")}</div><div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{share.itemName}</div><div className="mt-1 text-xs text-gray-400">{share.createdByName || displayName} · {formatDateYmd(share.createdAt)} · {share.accessCount} 次访问</div>{share.note ? <div className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">备注：{share.note}</div> : null}</div><span className="text-xs text-blue-600 dark:text-blue-300">{share.status === "active" ? "生效中" : share.status === "expired" ? "已过期" : "已停止"}</span></div><div className="mt-3 flex justify-end gap-2"><button onClick={() => openShareEditDialog(share)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-gray-700 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">管理分享</button><button onClick={() => void stopShare(share)} disabled={share.status !== "active" || shareStoppingId === share.id} className="inline-flex min-w-[4.5rem] items-center justify-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40 dark:border-blue-700 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">{shareStoppingId === share.id ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : null}{shareStoppingId === share.id ? "停止中" : "停止分享"}</button></div></article>)}
        </div>
        <div className="-mx-3 mt-auto shrink-0 md:hidden"><PaginationBar page={sharePage} pageSize={sharePageSize} total={filteredShareRecords.length} onPageChange={setSharePage} onPageSizeChange={(size) => { setSharePageSize(size); setSharePage(1); }} alwaysVisible /></div>
      </div>
    </div>
  );

  const isMessageMemberOnline = (member?: MessageMember) => {
    if (!member) return false;
    if (member.userId === meInfo?.profile.userId) return true;
    const lastActiveMs = member.lastActiveAt ? Date.parse(member.lastActiveAt) : 0;
    return Number.isFinite(lastActiveMs) && Date.now() - lastActiveMs <= 90_000;
  };

  const MessagesPanel = () => {
    const currentUserId = meInfo?.profile.userId || "";
    const allPeers = messageMembers.filter((member) => member.userId !== currentUserId);
    const normalizedMemberSearch = messageMemberSearch.trim().toLowerCase();
    const peers = normalizedMemberSearch
      ? allPeers.filter((member) => `${member.displayName} ${member.email}`.toLowerCase().includes(normalizedMemberSearch))
      : allPeers;
    const resolveRequestReviewer = (request: PermissionRequestRecord) => {
      const reviewerMember = request.reviewedBy
        ? messageMembers.find((member) => member.userId === request.reviewedBy)
        : undefined;
      const name = request.reviewerDisplayName || reviewerMember?.displayName || "团队管理员";
      const role = request.reviewerRole || reviewerMember?.role || "admin";
      return {
        name,
        role,
        label: `${name}（${getRoleLabel(role)}）`,
      };
    };
    const resolveRelatedRequest = (message: TeamMessage) => {
      const relatedRequestById = message.relatedType === "permission_request" && message.relatedId
        ? requestRecords.find((record) => record.id === message.relatedId)
        : undefined;
      return relatedRequestById || (message.kind === "system"
        ? requestRecords.find((record) => {
            const label = getPermissionLabel(record.permKey);
            if (!message.body.includes(label)) return false;
            if (/未获|未通过|拒绝/.test(message.body)) return record.status === "rejected";
            if (/批准|同意|已获/.test(message.body)) return record.status === "approved";
            return true;
          })
        : undefined);
    };
    const isPendingSystemMessage = (message: TeamMessage) => {
      const relatedRequest = resolveRelatedRequest(message);
      if (relatedRequest) return relatedRequest.status === "pending";
      return /待审批|待处理|处理中|等待审核/.test(message.body) && !/已批准|已拒绝|已取消|未通过/.test(message.body);
    };
    const selectedPeer = allPeers.find((member) => member.userId === selectedMessagePeerId);
    const systemConversationMessages = messages.filter((message) => message.kind === "system" && message.recipientUserId === currentUserId);
    const allConversationMessages = messages.filter((message) => selectedMessagePeerId === "system"
      ? message.kind === "system" && message.recipientUserId === currentUserId
      : selectedMessagePeerId === "group"
        ? Boolean(message.isGroup)
        : message.kind === "direct" && !message.isGroup && ((message.senderUserId === currentUserId && message.recipientUserId === selectedMessagePeerId) || (message.senderUserId === selectedMessagePeerId && message.recipientUserId === currentUserId)));
    if (selectedMessagePeerId === "system") {
      allConversationMessages.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    const systemPendingCount = systemConversationMessages.filter(isPendingSystemMessage).length;
    const systemProcessedCount = systemConversationMessages.filter((message) => !isPendingSystemMessage(message)).length;
    const statusFilteredConversationMessages = selectedMessagePeerId === "system"
      ? allConversationMessages.filter((message) => messageSystemFilter === "pending" ? isPendingSystemMessage(message) : !isPendingSystemMessage(message))
      : allConversationMessages;
    const conversationMessages = messageDateFrom || messageDateTo
      ? statusFilteredConversationMessages.filter((message) => {
          const date = new Date(message.createdAt);
          if (Number.isNaN(date.getTime())) return false;
          const localDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
          return (!messageDateFrom || localDate >= messageDateFrom) && (!messageDateTo || localDate <= messageDateTo);
        })
      : statusFilteredConversationMessages;
    const messageDateRangeLabel =
      messageDateFrom && messageDateTo
        ? `${messageDateFrom} 至 ${messageDateTo}`
        : messageDateFrom
          ? `${messageDateFrom} 之后`
          : messageDateTo
            ? `${messageDateTo} 之前`
            : "日期范围";
    const hasMessageDateRange = Boolean(messageDateFrom || messageDateTo);
    const locateQuotedMessage = (quote: MessageQuotePayload, quotingMessageId: string) => {
      const normalizedQuoteText = quote.text?.trim().replace(/\s+/g, " ") || "";
      const target = (quote.messageId
        ? allConversationMessages.find((candidate) => candidate.id === quote.messageId)
        : undefined) || [...allConversationMessages].reverse().find((candidate) => {
        if (candidate.id === quotingMessageId) return false;
        if (quote.attachment) {
          return Boolean(candidate.attachment && (
            (quote.attachment.key && candidate.attachment.key === quote.attachment.key) ||
            (quote.attachment.storageKey && candidate.attachment.storageKey === quote.attachment.storageKey) ||
            candidate.attachment.name === quote.attachment.name
          ));
        }
        if (!normalizedQuoteText || candidate.attachment) return false;
        const candidateText = parseMessageQuote(candidate.body).body.trim().replace(/\s+/g, " ").slice(0, 280);
        return candidateText === normalizedQuoteText;
      });
      if (!target) {
        setToast("未找到原消息，记录可能已被销毁");
        return;
      }
      if (messageDateFrom || messageDateTo) {
        setMessageDateFrom("");
        setMessageDateTo("");
        setMessageDateRangeOpen(false);
      }
      setMessageQuoteHighlightId(null);
      window.requestAnimationFrame(() => setMessageQuoteHighlightId(target.id));
    };
    const unreadFor = (peerId: string) => messages.filter((message) => !message.readAt && message.recipientUserId === currentUserId && (
      peerId === "system"
        ? message.kind === "system"
        : peerId === "group"
          ? Boolean(message.isGroup)
          : message.kind === "direct" && !message.isGroup && message.senderUserId === peerId
    )).length;
    const latestFor = (peerId: string) => [...messages].reverse().find((message) => peerId === "system"
      ? message.kind === "system" && message.recipientUserId === currentUserId
      : peerId === "group"
        ? Boolean(message.isGroup)
        : message.kind === "direct" && !message.isGroup && ((message.senderUserId === currentUserId && message.recipientUserId === peerId) || (message.senderUserId === peerId && message.recipientUserId === currentUserId)));
    const sortedChannels = [
      { id: "group", label: meInfo?.team.name || "团队群聊", system: false, group: true, role: undefined as AppRole | undefined, originalIndex: -2 },
      { id: "system", label: "系统消息", system: true, role: undefined as AppRole | undefined, originalIndex: -1 },
      ...peers.map((peer, index) => ({ id: peer.userId, label: peer.displayName, system: false, group: false, role: peer.role, originalIndex: index })),
    ].sort((a, b) => {
      const pinnedDifference = Number(messagePinnedPeers.has(b.id)) - Number(messagePinnedPeers.has(a.id));
      if (pinnedDifference !== 0) return pinnedDifference;
      const reminderDifference = Number(messageReminderPeers.has(b.id)) - Number(messageReminderPeers.has(a.id));
      if (reminderDifference !== 0) return reminderDifference;
      const unreadDifference = Number(unreadFor(b.id) > 0) - Number(unreadFor(a.id) > 0);
      if (unreadDifference !== 0) return unreadDifference;
      const latestA = latestFor(a.id);
      const latestB = latestFor(b.id);
      const timeDifference = (latestB ? Date.parse(latestB.createdAt) : 0) - (latestA ? Date.parse(latestA.createdAt) : 0);
      if (timeDifference !== 0) return timeDifference;
      return a.originalIndex - b.originalIndex;
    });
    const selectedPeerOnline = isMessageMemberOnline(selectedPeer);
    const onlineMessageMemberCount = messageMembers.filter((member) => isMessageMemberOnline(member)).length;
    const closeSelectedConversation = () => {
      setSelectedMessagePeerId("");
      setMessageMobileConversationOpen(false);
      setMessageUnreadBoundary(null);
      setMessageQuoteTarget(null);
      setMessageContextMenu(null);
      setMessageDateRangeOpen(false);
      setMessageShowJumpToBottom(false);
    };
    const ChannelButton = ({ id, label, role, system = false, group = false }: { id: string; label: string; role?: AppRole; system?: boolean; group?: boolean }) => {
      const unread = unreadFor(id);
      const latest = latestFor(id);
      const active = selectedMessagePeerId === id;
      const latestSummary = latest?.attachment ? `[文件] ${latest.attachment.name}` : latest ? parseMessageQuote(latest.body).body : "";
      const pinned = messagePinnedPeers.has(id);
      const reminder = messageReminderPeers.has(id);
      return <button type="button" onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setMessageChannelContextMenu({ id, label, group, x: event.clientX, y: event.clientY }); }} title="右键管理会话" onClick={() => { if (id === selectedMessagePeerId) { closeSelectedConversation(); return; } setMessageUnreadBoundary(null); setSelectedMessagePeerId(id); setMessageReminderPeers((current) => { if (!current.has(id)) return current; const next = new Set(current); next.delete(id); return next; }); if (isMobile) { setMessageMobileConversationOpen(true); setMessageMemberSearchOpen(false); setMessageMemberSearch(""); } }} className={`relative flex w-full items-center gap-3 border-b border-gray-100 px-4 py-3.5 text-left transition-colors dark:border-gray-800 md:px-3 md:py-3 ${reminder ? "r2-message-reminder bg-blue-50/60 dark:bg-blue-950/20" : active ? "bg-blue-50/70 dark:bg-blue-950/25" : "hover:bg-gray-50 dark:hover:bg-gray-800/60"}`}><span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm md:h-10 md:w-10 ${group ? "bg-indigo-600 shadow-indigo-600/20" : "bg-blue-600 shadow-blue-600/20"}`}>{system ? <Bell className="h-5 w-5" /> : group ? <UsersRound className="h-5 w-5" /> : Array.from(label)[0]?.toUpperCase()}</span><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-1 truncate text-[15px] font-medium text-gray-900 dark:text-gray-100 md:text-sm">{pinned ? <Pin className="h-3 w-3 shrink-0 fill-current text-blue-500" /> : null}<span className="truncate">{label}</span>{reminder ? <Flag className="h-3 w-3 shrink-0 fill-current text-blue-500" /> : null}</span>{latest ? <span className="shrink-0 text-[11px] text-gray-400 md:text-[10px]">{formatConversationListTime(latest.createdAt, new Date(messageSyncClock))}</span> : null}</span><span className="mt-1 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs text-gray-400">{latestSummary || (system ? "权限申请与审批提醒" : group ? `${messageMembers.length} 位团队成员` : getRoleLabel(role))}</span>{unread > 0 ? <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] leading-none text-white">{unread > 99 ? "99+" : unread}</span> : null}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-gray-300 md:hidden" /></button>;
    };
    return <div className="flex min-h-0 flex-1 flex-col bg-gray-50/30 dark:bg-transparent">
      <StandalonePageHeader icon={<Megaphone className="h-7 w-7" />} title="我的消息" actions={<button type="button" onClick={() => void fetchMessages()} disabled={messagesLoadingVisual} title="立即同步消息" className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[11px] text-gray-500 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:opacity-60 dark:text-gray-400 dark:hover:bg-blue-950/30 dark:hover:text-blue-300 sm:inline-flex">{messagesLoadingVisual ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}<span>{messagesLoadingVisual ? "正在同步" : formatMessageSyncAge(messagesLastSyncedAt, messageSyncClock)}</span></button>} />
      <div className="flex min-h-0 flex-1 p-0 md:p-4 md:px-6 md:pb-0">
        <div className="flex min-h-0 w-full overflow-hidden border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900 md:rounded-t-2xl md:border">
          <aside className={`${messageMobileConversationOpen ? "hidden" : "flex r2-message-list-enter"} w-full min-w-0 flex-1 flex-col border-gray-200 dark:border-gray-800 md:flex md:w-[18rem] md:max-w-[20rem] md:flex-none md:border-r`}>
            <div ref={messageMemberSearchRef} className="flex h-14 shrink-0 items-center gap-2 border-b border-gray-200 px-3 text-xs font-normal text-gray-500 dark:border-gray-800 dark:text-gray-400">
              {!messageMemberSearchOpen ? <span className="min-w-0 flex-1 truncate">会话（{messageMembers.length + 1}）</span> : <div className="relative min-w-0 flex-1"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" /><input autoFocus value={messageMemberSearch} onChange={(event) => setMessageMemberSearch(event.target.value)} placeholder="搜索姓名或邮箱" className="h-8 w-full rounded-lg border border-blue-500 bg-white pl-8 pr-8 text-xs font-normal text-gray-800 outline-none ring-2 ring-blue-500/10 dark:bg-gray-950 dark:text-gray-100" />{messageMemberSearch ? <button type="button" onClick={() => setMessageMemberSearch("")} title="清除搜索内容" aria-label="清除搜索内容" className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"><X className="h-3.5 w-3.5" /></button> : null}</div>}
              <button type="button" onClick={() => { setMessageMemberSearchOpen((open) => !open); if (messageMemberSearchOpen) setMessageMemberSearch(""); }} title={messageMemberSearchOpen ? "收起搜索" : "搜索用户"} aria-label={messageMemberSearchOpen ? "收起搜索" : "搜索用户"} className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2 transition-colors ${messageMemberSearchOpen ? "bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300" : "hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800"}`}><UserRoundSearch className="h-3.5 w-3.5" /><span>{messageMemberSearchOpen ? "收起" : "搜索"}</span></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {normalizedMemberSearch ? (
                peers.length > 0
                  ? peers.map((peer) => <ChannelButton key={peer.userId} id={peer.userId} label={peer.displayName} role={peer.role} />)
                  : <div className="px-3 py-8 text-center text-xs text-gray-400">未找到匹配成员</div>
              ) : sortedChannels.map((channel) => <ChannelButton key={channel.id} id={channel.id} label={channel.label} role={channel.role} system={channel.system} group={channel.group} />)}
            </div>
          </aside>
          <section ref={messageConversationPanelRef} className={`${messageMobileConversationOpen ? "flex r2-message-conversation-enter" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
            {!selectedMessagePeerId ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center bg-gray-50/50 px-6 text-center text-sm text-gray-400 dark:bg-gray-950/40 dark:text-gray-500">
                <MessageSquare className="mb-3 h-10 w-10 text-gray-300 dark:text-gray-700" />
                <div className="font-medium text-gray-500 dark:text-gray-400">选择一个会话</div>
                <div className="mt-1 text-xs">从左侧会话列表开始查看消息</div>
              </div>
            ) : (
              <>
            <div className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 px-3 py-1 dark:border-gray-800 sm:px-4">
              <button type="button" onClick={closeSelectedConversation} className="-ml-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 hover:text-blue-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-blue-300 md:hidden" aria-label="返回消息列表" title="返回消息列表"><ChevronLeft className="h-5 w-5" /></button>
              <button type="button" disabled={selectedMessagePeerId === "system"} onClick={() => { if (selectedMessagePeerId === "group") setMessageGroupMembersOpen(true); else if (selectedPeer) setMessageMemberDetail(selectedPeer); }} title={selectedMessagePeerId === "group" ? "查看团队成员" : selectedMessagePeerId === "system" ? undefined : "查看成员信息"} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm transition-transform ${selectedMessagePeerId === "group" ? "bg-indigo-600 shadow-indigo-600/20 hover:scale-105" : "bg-blue-600 shadow-blue-600/20 hover:scale-105"} disabled:cursor-default disabled:hover:scale-100`}>{selectedMessagePeerId === "system" ? <Bell className="h-[18px] w-[18px]" /> : selectedMessagePeerId === "group" ? <UsersRound className="h-[18px] w-[18px]" /> : Array.from(selectedPeer?.displayName || "员")[0]}</button>
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <div className="flex min-w-0 items-center gap-2 leading-4">
                  {selectedMessagePeerId === "group" ? <button type="button" onClick={() => setMessageGroupMembersOpen(true)} title="查看团队成员" className="truncate text-left text-base font-normal text-gray-900 hover:text-indigo-600 dark:text-gray-100 dark:hover:text-indigo-300">{meInfo?.team.name || "团队群聊"}</button> : <div className="truncate text-base font-normal text-gray-900 dark:text-gray-100">{selectedMessagePeerId === "system" ? "系统消息" : selectedPeer?.displayName || "请选择成员"}</div>}
                  {selectedMessagePeerId !== "system" && selectedMessagePeerId !== "group" && selectedPeer ? <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-normal leading-none text-blue-600 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">{getRoleLabel(selectedPeer.role)}</span> : null}
                </div>
                {selectedMessagePeerId === "group" ? <button type="button" onClick={() => setMessageGroupMembersOpen(true)} className="truncate text-left text-[11px] font-normal leading-[0.875rem] text-gray-400 hover:text-indigo-500">群聊共 {messageMembers.length} 人 · 当前在线 {onlineMessageMemberCount} 人</button> : selectedMessagePeerId !== "system" && selectedPeer ? <div className={`truncate text-[11px] font-normal leading-[0.875rem] ${selectedPeerOnline ? "text-blue-600 dark:text-blue-300" : "text-gray-400"}`}>最近登录：{selectedPeerOnline ? "当前在线" : formatStandardDateTimeMinute(selectedPeer.lastSignInAt)}</div> : null}
              </div>
              {selectedMessagePeerId === "system" ? <div className="flex h-8 shrink-0 items-center gap-1"><button type="button" onClick={() => setMessageSystemFilter("pending")} className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium transition-colors ${messageSystemFilter === "pending" ? "bg-blue-600 text-white shadow-sm" : "bg-gray-50 text-gray-500 hover:bg-blue-50 hover:text-blue-600 dark:bg-gray-800/70 dark:text-gray-400 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"}`}>待处理<span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${messageSystemFilter === "pending" ? "bg-white/20" : "bg-gray-200/70 dark:bg-gray-700"}`}>{systemPendingCount}</span></button><button type="button" onClick={() => setMessageSystemFilter("processed")} className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium transition-colors ${messageSystemFilter === "processed" ? "bg-blue-600 text-white shadow-sm" : "bg-gray-50 text-gray-500 hover:bg-blue-50 hover:text-blue-600 dark:bg-gray-800/70 dark:text-gray-400 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"}`}>已处理<span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${messageSystemFilter === "processed" ? "bg-white/20" : "bg-gray-200/70 dark:bg-gray-700"}`}>{systemProcessedCount}</span></button></div> : null}
              <div ref={messageDateRangeRef} className="relative hidden shrink-0 lg:block">
                <button
                  type="button"
                  onClick={() => setMessageDateRangeOpen((open) => !open)}
                  className={`inline-flex h-8 max-w-[13rem] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${hasMessageDateRange ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/35 dark:text-blue-200" : "border-gray-200 bg-white text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"}`}
                  aria-expanded={messageDateRangeOpen}
                  title={messageDateRangeLabel}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{messageDateRangeLabel}</span>
                  </span>
                  <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${messageDateRangeOpen ? "rotate-180" : ""}`} />
                </button>
                {messageDateRangeOpen ? (
                  <div className="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-gray-200 bg-white p-3 shadow-xl shadow-gray-900/10 dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/35 dark:ring-1 dark:ring-white/5">
                    <div className="grid gap-2">
                      <label className="grid gap-1 text-xs text-gray-500 dark:text-gray-400">
                        开始日期
                        <input type="date" value={messageDateFrom} max={messageDateTo || undefined} onChange={(event) => setMessageDateFrom(event.target.value)} className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100" />
                      </label>
                      <label className="grid gap-1 text-xs text-gray-500 dark:text-gray-400">
                        结束日期
                        <input type="date" value={messageDateTo} min={messageDateFrom || undefined} onChange={(event) => setMessageDateTo(event.target.value)} className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-900/75 dark:text-slate-100" />
                      </label>
                    </div>
                    <div className="mt-3 flex justify-between gap-2">
                      <button type="button" onClick={() => { setMessageDateFrom(""); setMessageDateTo(""); }} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-800">清除</button>
                      <button type="button" onClick={() => setMessageDateRangeOpen(false)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700">完成</button>
                    </div>
                  </div>
                ) : null}
              </div>
              <button type="button" onClick={openMessageClearDialog} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/70 dark:bg-gray-900 dark:text-red-300 dark:hover:bg-red-950/25" title="销毁当前会话记录"><Trash2 className="h-3.5 w-3.5" /><span className="hidden xl:inline">销毁记录</span></button>
            </div>
            <div className="relative min-h-0 flex-1">
            <div
              ref={messageListRef}
              onScroll={handleMessageListScroll}
              className={`h-full bg-gray-50/50 p-2.5 dark:bg-gray-950/40 sm:p-4 ${conversationMessages.length > 0 ? "space-y-2 overflow-y-auto" : "overflow-y-hidden"}`}
            >
              {messagesError ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{messagesError}</div> : null}
              {messagesLoadingVisual || (selectedMessagePeerId === "system" && !requestRecordsHydrated) ? (
                <div className="flex h-full items-center justify-center text-sm text-gray-400"><RefreshCw className="mr-2 h-4 w-4 animate-spin" />正在同步消息...</div>
              ) : conversationMessages.length === 0 ? (
                <div className="flex h-full cursor-default flex-col items-center justify-center text-center text-sm font-normal text-gray-400"><MessageSquare className="mb-3 h-9 w-9" /><span>{messageDateFrom || messageDateTo ? "该日期范围内暂无聊天记录" : selectedMessagePeerId === "system" ? (messageSystemFilter === "pending" ? "暂无待处理通知" : "暂无已处理通知") : "暂无消息"}</span>{messageDateFrom || messageDateTo ? <button type="button" onClick={() => { setMessageDateFrom(""); setMessageDateTo(""); }} className="mt-3 rounded-lg bg-blue-50 px-3 py-1.5 text-xs text-blue-600 hover:bg-blue-100 dark:bg-blue-950/30 dark:text-blue-300">清除日期筛选</button> : null}</div>
              ) : conversationMessages.map((message, index) => {
                const own = message.senderUserId === currentUserId;
                const senderMember = messageMembers.find((member) => member.userId === message.senderUserId);
                const senderRole = senderMember?.role || (own ? meInfo?.profile.role : undefined);
                const relatedRequest = resolveRelatedRequest(message);
                const previousMessage = conversationMessages[index - 1];
                const currentDate = new Date(message.createdAt);
                const previousDate = previousMessage ? new Date(previousMessage.createdAt) : null;
                const showDateGroup = !previousDate
                  || Number.isNaN(previousDate.getTime())
                  || Number.isNaN(currentDate.getTime())
                  || !isSameLocalDate(currentDate, previousDate);
                const showUnreadDivider = selectedMessagePeerId !== "system"
                  && messageUnreadBoundary?.peerId === selectedMessagePeerId
                  && messageUnreadBoundary.messageId === message.id;
                const messageDecorations = <>
                  {showDateGroup ? <div className="flex items-center justify-center py-0.5" role="separator" aria-label={formatMessageDateGroup(message.createdAt, new Date(messageSyncClock))}><span className="shrink-0 rounded-full bg-gray-200/70 px-2 py-0.5 text-[10px] font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400">{formatMessageDateGroup(message.createdAt, new Date(messageSyncClock))}</span></div> : null}
                  {showUnreadDivider ? <div className="flex items-center gap-3 py-1" role="separator" aria-label="以下为未读消息"><span className="h-px flex-1 bg-red-200 dark:bg-red-900/70" /><span className="shrink-0 text-[11px] font-medium text-red-500 dark:text-red-300">以下为未读消息</span><span className="h-px flex-1 bg-red-200 dark:bg-red-900/70" /></div> : null}
                </>;
                const reviewing = Boolean(message.relatedId && messageReviewLoadingId === message.relatedId);
                const deliveryLabel = message.deliveryState === "sending"
                  ? "发送中"
                  : message.deliveryState === "failed"
                    ? "发送失败"
                    : message.isGroup
                      ? "发送完毕"
                      : `发送完毕 · ${message.readAt ? "已读" : "未读"}`;
                const parsedMessage = parseMessageQuote(message.body);
                if (message.kind === "system") {
                  const statusLabel = relatedRequest?.status === "approved"
                    ? "已批准"
                    : relatedRequest?.status === "rejected"
                      ? "已拒绝"
                      : relatedRequest?.status === "canceled"
                        ? "已取消"
                        : "待审批";
                  const statusClass = relatedRequest?.status === "approved"
                    ? "border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/35 dark:text-green-300"
                    : relatedRequest?.status === "rejected"
                      ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/35 dark:text-red-300"
                      : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-300";
                  const isPermissionReceipt = !canReviewPermissionRequest && Boolean(
                    relatedRequest || message.relatedType === "permission_request" || /权限.{0,8}申请|申请.{0,8}权限/.test(message.body),
                  );
                  if (isPermissionReceipt) {
                    const permissionFromBody = message.body.match(/[“\"]([^”\"]+)[”\"]权限/)?.[1] || "相关功能";
                    const permissionLabel = relatedRequest ? getPermissionLabel(relatedRequest.permKey) : permissionFromBody;
                    const reviewerName = relatedRequest
                      ? resolveRequestReviewer(relatedRequest).label
                      : `团队管理员（${getRoleLabel("admin")}）`;
                    const reviewedTime = formatStandardDateTime(relatedRequest?.reviewedAt || relatedRequest?.updatedAt || message.createdAt);
                    const receiptStatus = relatedRequest?.status || (/未获|未通过|拒绝/.test(message.body) ? "rejected" : /批准|同意|已获/.test(message.body) ? "approved" : "pending");
                    const receiptStatusLabel = receiptStatus === "approved" ? "已批准" : receiptStatus === "rejected" ? "已拒绝" : "处理中";
                    const receiptStatusClass = receiptStatus === "approved"
                      ? "border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/35 dark:text-green-300"
                      : receiptStatus === "rejected"
                        ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/35 dark:text-red-300"
                        : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-300";
                    const receiptText = receiptStatus === "approved"
                      ? `权限申请处理通知：您提交的“${permissionLabel}”权限开通申请已由 ${reviewerName} 于 ${reviewedTime} 审核批准。相关权限将在您重新登录后生效，请重新登录系统后使用对应功能。`
                      : receiptStatus === "rejected"
                        ? `权限申请处理通知：您提交的“${permissionLabel}”权限开通申请已由 ${reviewerName} 于 ${reviewedTime} 完成审核，处理结果为未批准。如需进一步了解审批意见，请联系团队管理员。`
                        : `权限申请处理通知：您提交的“${permissionLabel}”权限开通申请已登记，当前正在审核中，请耐心等待处理结果。`;
                    return (
                      <React.Fragment key={message.id}>
                      {messageDecorations}
                      <article className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
                        <div className="flex items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/80 px-3 py-3 dark:border-gray-800 dark:bg-gray-950/40 sm:gap-3 sm:px-4">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"><ShieldCheck className="h-[18px] w-[18px]" /></span>
                            <div className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">权限申请回执</div>
                          </div>
                          <span className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium ${receiptStatusClass}`}>{receiptStatusLabel}</span>
                        </div>
                        <div className="px-3 py-3 text-sm font-normal leading-6 text-gray-700 dark:text-gray-200 sm:px-4 sm:py-4 sm:leading-7">{receiptText}</div>
                        <div className="border-t border-gray-100 px-3 py-2.5 text-[11px] font-normal text-gray-400 dark:border-gray-800 sm:px-4">通知发送于 {formatStandardDateTime(message.createdAt)}</div>
                      </article>
                      </React.Fragment>
                    );
                  }
                  return (
                    <React.Fragment key={message.id}>
                    {messageDecorations}
                    <article className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 bg-gray-50/80 px-3 py-3 dark:border-gray-800 dark:bg-gray-950/40 sm:px-4">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"><ShieldCheck className="h-[18px] w-[18px]" /></span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium leading-5 text-gray-900 dark:text-gray-100">{relatedRequest ? (canReviewPermissionRequest ? (relatedRequest.status === "pending" ? "成员权限申请待办" : "成员权限申请处理记录") : "权限申请处理通知") : "系统通知"}</div>
                            {relatedRequest ? <div className="mt-0.5 text-xs font-normal leading-4 text-gray-500 dark:text-gray-400">{canReviewPermissionRequest ? (relatedRequest.status === "pending" ? "团队成员提交了权限开通申请，请核实申请信息并完成审核。" : "该权限申请已完成处理，以下为申请及审批记录。") : "您提交的权限申请状态已更新，请查阅完整处理信息。"}</div> : null}
                          </div>
                        </div>
                        {relatedRequest ? <span className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusClass}`}>{statusLabel}</span> : null}
                      </div>

                      {relatedRequest ? (
                        <div className="px-3 py-3 sm:px-4 sm:py-4">
                          <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm sm:gap-x-6 md:grid-cols-4">
                            <div className="min-w-0"><dt className="text-xs text-gray-400">申请人</dt><dd className="mt-1 truncate font-normal text-gray-800 dark:text-gray-100">{relatedRequest.requesterDisplayName || "未命名成员"}</dd></div>
                            <div className="min-w-0"><dt className="text-xs text-gray-400">申请账号</dt><dd className="mt-1 truncate font-normal text-gray-800 dark:text-gray-100">{relatedRequest.requesterEmail || "暂无邮箱信息"}</dd></div>
                            <div className="min-w-0"><dt className="text-xs text-gray-400">申请权限</dt><dd className="mt-1 font-normal text-gray-800 dark:text-gray-100">{getPermissionLabel(relatedRequest.permKey)}</dd></div>
                            <div className="min-w-0"><dt className="text-xs text-gray-400">申请时间</dt><dd className="mt-1 font-normal text-gray-800 dark:text-gray-100">{formatStandardDateTime(relatedRequest.createdAt)}</dd></div>
                            <div className="col-span-2 min-w-0 md:col-span-4"><dt className="text-xs text-gray-400">申请理由</dt><dd className="mt-1 rounded-lg bg-gray-50 px-3 py-2 font-normal leading-6 text-gray-700 dark:bg-gray-950/60 dark:text-gray-200">{relatedRequest.reason || "申请人未填写补充说明。"}</dd></div>
                            {relatedRequest.reviewedAt ? (
                              <div className="col-span-2 grid min-w-0 gap-x-6 gap-y-3 sm:grid-cols-3 md:col-span-4">
                                <div><dt className="text-xs text-gray-400">处理时间</dt><dd className="mt-1 font-normal text-gray-800 dark:text-gray-100">{formatStandardDateTime(relatedRequest.reviewedAt)}</dd></div>
                                <div><dt className="text-xs text-gray-400">处理人</dt><dd className="mt-1 truncate font-normal text-gray-800 dark:text-gray-100" title={relatedRequest.reviewerEmail || resolveRequestReviewer(relatedRequest).name}>{resolveRequestReviewer(relatedRequest).label}</dd></div>
                                <div><dt className="text-xs text-gray-400">处理结果</dt><dd className={`mt-1 font-normal ${relatedRequest.status === "approved" ? "text-green-600 dark:text-green-300" : relatedRequest.status === "rejected" ? "text-red-600 dark:text-red-300" : "text-gray-700 dark:text-gray-200"}`}>{relatedRequest.status === "approved" ? "已同意" : relatedRequest.status === "rejected" ? "已拒绝" : "已处理"}</dd></div>
                              </div>
                            ) : null}
                          </dl>

                          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3 dark:border-gray-800">
                            <span className="text-[11px] font-normal text-gray-400">通知发送于 {formatStandardDateTime(message.createdAt)}</span>
                            {relatedRequest.status === "pending" && canReviewPermissionRequest ? (
                              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
                                <button type="button" disabled={reviewing} onClick={() => void reviewPermissionRequestFromMessage(relatedRequest.id, "rejected")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-xs font-medium text-gray-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"><X className="h-3.5 w-3.5" />拒绝申请</button>
                                <button type="button" disabled={reviewing} onClick={() => void reviewPermissionRequestFromMessage(relatedRequest.id, "approved")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"><Check className="h-3.5 w-3.5" />批准申请</button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <div className="px-4 py-4 text-sm font-normal leading-6 text-gray-700 dark:text-gray-200">{message.body}</div>
                      )}
                    </article>
                    </React.Fragment>
                  );
                }
                return (
                  <React.Fragment key={message.id}>
                  {messageDecorations}
                  <div id={`message-row-${message.id}`} className={`flex items-start gap-2 transition-colors ${own ? "flex-row-reverse" : "flex-row"} ${messageQuoteHighlightId === message.id ? "r2-message-quote-highlight -mx-2.5 px-2.5 sm:-mx-4 sm:px-4" : ""}`}>
                    {message.isGroup ? (
                      <button type="button" onClick={() => senderMember && setMessageMemberDetail(senderMember)} title="查看成员信息" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-semibold text-white shadow-sm transition-transform hover:scale-105">
                        {Array.from(senderMember?.displayName || (own ? displayName : "员"))[0]?.toUpperCase()}
                      </button>
                    ) : <span title={own ? displayName : selectedPeer?.displayName || "成员"} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm ${own ? "bg-blue-600" : "bg-gradient-to-br from-blue-500 to-indigo-600"}`}>{Array.from(own ? displayName : selectedPeer?.displayName || "员")[0]?.toUpperCase()}</span>}
                    <div className={`flex min-w-0 max-w-[calc(100%_-_2.5rem)] flex-col sm:max-w-[76%] ${own ? "items-end" : "items-start"}`}>
                      <button type="button" onClick={() => senderMember && setMessageMemberDetail(senderMember)} disabled={!senderMember} className="mb-0.5 px-1 text-[10px] leading-4 text-gray-500 hover:text-blue-600 disabled:cursor-default disabled:hover:text-gray-500 dark:text-gray-400 dark:hover:text-blue-300"><span>{senderMember?.displayName || (own ? displayName : selectedPeer?.displayName || "未命名成员")}</span>{senderRole ? <span className="ml-1 text-gray-400 dark:text-gray-500">· {getRoleLabel(senderRole)}</span> : null}</button>
                      <div onContextMenu={(event) => openMessageContextMenu(event, message)} title="右键打开消息操作" className={`w-full rounded-lg px-3 py-2 text-[14px] font-normal leading-5 shadow-sm ${own ? "bg-blue-600 text-white" : "border border-gray-200 bg-gray-100/90 text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"}`}>
                        {parsedMessage.quote ? <button type="button" onClick={(event) => { event.stopPropagation(); locateQuotedMessage(parsedMessage.quote!, message.id); }} title="点击跳转到原消息" className={`mb-1.5 block w-full cursor-pointer overflow-hidden rounded-lg border-l-2 px-2.5 py-1.5 text-left transition-colors ${own ? "border-white/70 bg-white/10 hover:bg-white/20" : "border-blue-500 bg-white/70 hover:bg-blue-50 dark:bg-gray-900/50 dark:hover:bg-gray-900/80"}`}>
                          <div className={`flex items-center gap-1 text-[10px] font-medium leading-4 ${own ? "text-blue-100" : "text-blue-600 dark:text-blue-300"}`}><Quote className="h-3 w-3" />引用 {parsedMessage.quote.sender}</div>
                          {parsedMessage.quote.attachment ? <div className={`mt-0.5 flex items-center gap-1.5 text-xs ${own ? "text-white" : "text-gray-700 dark:text-gray-200"}`}><FileIcon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{parsedMessage.quote.attachment.name}</span><span className={`shrink-0 text-[10px] ${own ? "text-blue-100" : "text-gray-400"}`}>{formatSize(parsedMessage.quote.attachment.size)}</span></div> : <div className={`mt-0.5 line-clamp-2 text-xs leading-4 ${own ? "text-blue-50" : "text-gray-600 dark:text-gray-300"}`}>{parsedMessage.quote.text || "消息内容"}</div>}
                        </button> : null}
                        {message.attachment ? (
                          <div className="min-w-[11rem] sm:min-w-[16rem]">
                            <div className={`group/file flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 ${own ? "bg-white/10" : "bg-white/60 dark:bg-gray-900/45"}`}>
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center"><img src={getFileIconSrc(message.attachment.itemType === "folder" ? "folder" : "file", message.attachment.name)} alt="" aria-hidden="true" className="h-9 w-9 object-contain" draggable={false} /></span>
                              <span className="relative min-w-0 flex-1 overflow-hidden">
                                <span className="block transition-all duration-200 ease-out md:group-hover/file:-translate-y-1 md:group-hover/file:opacity-0 md:group-focus-within/file:-translate-y-1 md:group-focus-within/file:opacity-0">
                                  <span className={`block truncate text-sm font-normal leading-5 ${own ? "text-white" : "text-gray-900 dark:text-gray-100"}`}>{message.attachment.name}</span>
                                  <span className={`block truncate text-[10px] font-normal leading-[0.875rem] ${own ? "text-blue-100" : "text-gray-400"}`}>{message.attachment.itemType === "folder" ? "文件夹" : formatSize(message.attachment.size)}<span className="hidden md:inline"> · 移入显示操作</span></span>
                                </span>
                                <span className="pointer-events-none absolute inset-0 hidden translate-y-1 flex-col justify-center gap-0.5 opacity-0 transition-all duration-200 ease-out md:flex md:group-hover/file:pointer-events-auto md:group-hover/file:translate-y-0 md:group-hover/file:opacity-100 md:group-focus-within/file:pointer-events-auto md:group-focus-within/file:translate-y-0 md:group-focus-within/file:opacity-100">
                                  <span title={message.attachment.name} className={`block truncate px-0.5 text-[9px] font-medium leading-[10px] ${own ? "text-blue-50" : "text-gray-700 dark:text-gray-200"}`}>{message.attachment.name}</span>
                                  <span className={`grid gap-1 ${message.attachment.itemType === "folder" ? "grid-cols-1" : "grid-cols-3"}`}>
                                  {message.attachment.itemType === "folder" ? null : <button type="button" onClick={() => void previewMessageAttachment(message.attachment!)} className={`inline-flex h-[22px] items-center justify-center gap-0.5 rounded-md border text-[10px] font-normal transition-colors ${own ? "border-white/30 bg-white/15 text-white hover:bg-white/25" : "border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"}`}><Eye className="h-3 w-3" />预览</button>}
                                  {message.attachment.itemType === "folder" ? null : <button type="button" onClick={() => void downloadMessageAttachment(message.attachment!)} className={`inline-flex h-[22px] items-center justify-center gap-0.5 rounded-md border text-[10px] font-normal transition-colors ${own ? "border-white/30 bg-white/15 text-white hover:bg-white/25" : "border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"}`}><Download className="h-3 w-3" />下载</button>}
                                  <button type="button" onClick={() => locateMessageAttachment(message.attachment!)} className={`inline-flex h-[22px] items-center justify-center gap-0.5 rounded-md border text-[10px] font-normal transition-colors ${own ? "border-white/30 bg-white/15 text-white hover:bg-white/25" : "border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"}`}><FolderOpen className="h-3 w-3" />定位</button>
                                  </span>
                                </span>
                              </span>
                            </div>
                            <div className={`mt-2 grid gap-1.5 md:hidden ${message.attachment.itemType === "folder" ? "grid-cols-1" : "grid-cols-3"}`}>
                              {message.attachment.itemType === "folder" ? null : <button type="button" onClick={() => void previewMessageAttachment(message.attachment!)} className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-xs font-normal ${own ? "border-white/30 bg-white/10 text-white active:bg-white/25" : "border-blue-200 bg-blue-50 text-blue-600 active:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"}`}><Eye className="h-3.5 w-3.5" />预览</button>}
                              {message.attachment.itemType === "folder" ? null : <button type="button" onClick={() => void downloadMessageAttachment(message.attachment!)} className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-xs font-normal ${own ? "border-white/30 bg-white/10 text-white active:bg-white/25" : "border-blue-200 bg-blue-50 text-blue-600 active:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"}`}><Download className="h-3.5 w-3.5" />下载</button>}
                              <button type="button" onClick={() => locateMessageAttachment(message.attachment!)} className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-xs font-normal ${own ? "border-white/30 bg-white/10 text-white active:bg-white/25" : "border-blue-200 bg-blue-50 text-blue-600 active:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"}`}><FolderOpen className="h-3.5 w-3.5" />定位</button>
                            </div>
                          </div>
                        ) : <div className="whitespace-pre-wrap break-words text-justify [text-justify:inter-character]">{parsedMessage.body}</div>}
                        <div className={`mt-0.5 flex items-center justify-end gap-1 text-[9px] font-normal leading-3 ${own ? "text-blue-100" : "text-gray-400"}`}>
                          {own ? <><span>{deliveryLabel}</span><span aria-hidden="true">·</span></> : null}
                          <span>{formatDateYmd(message.createdAt)} {formatTimeOnly(message.createdAt).slice(0, 5)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  </React.Fragment>
                );
              })}
              {conversationMessages.length > 0 ? <div ref={messageListEndRef} /> : null}
            </div>
            {selectedMessagePeerId !== "system" && messageShowJumpToBottom ? <button type="button" onClick={() => scrollMessageListToBottom()} className="absolute bottom-4 right-4 inline-flex h-9 items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 text-xs font-medium text-blue-600 shadow-lg shadow-blue-900/10 transition-transform hover:-translate-y-0.5 hover:bg-blue-50 dark:border-blue-800 dark:bg-gray-900 dark:text-blue-300 dark:hover:bg-blue-950/40"><ChevronDown className="h-4 w-4" />回到底部</button> : null}
            </div>
            {selectedMessagePeerId === "system" ? <div className="shrink-0 border-t border-gray-200 bg-white px-3 py-3 text-center text-xs font-normal text-gray-400 dark:border-gray-800 dark:bg-gray-900">系统消息仅用于通知，无需回复</div> : <div className="shrink-0 bg-white px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-1 dark:bg-gray-900 sm:px-3 sm:pb-3 sm:pt-1">
              <div style={{ height: messageComposerHeight + (messageQuoteTarget ? 54 : 0) }} className="relative flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white pt-3 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-gray-700 dark:bg-gray-950">
                <button
                  type="button"
                  aria-label="拖动调整输入框高度"
                  title="向上或向下拖动调整输入框高度"
                  onPointerDown={(event) => {
                    event.preventDefault();
                    const startY = event.clientY;
                    const startHeight = messageComposerHeight;
                    const handleMove = (moveEvent: PointerEvent) => {
                      setMessageComposerHeight(Math.min(280, Math.max(112, startHeight + startY - moveEvent.clientY)));
                    };
                    const handleUp = () => {
                      window.removeEventListener("pointermove", handleMove);
                      window.removeEventListener("pointerup", handleUp);
                    };
                    window.addEventListener("pointermove", handleMove);
                    window.addEventListener("pointerup", handleUp);
                  }}
                  className="absolute left-1/2 top-0 flex h-3 w-20 -translate-x-1/2 cursor-ns-resize touch-none items-center justify-center"
                >
                  <span className="h-1 w-10 rounded-full bg-gray-300 transition-colors hover:bg-blue-400 dark:bg-gray-600" />
                </button>
                {messageQuoteTarget ? (() => {
                  const quoteSender = messageQuoteTarget.senderUserId === currentUserId ? displayName : messageMembers.find((member) => member.userId === messageQuoteTarget.senderUserId)?.displayName || "成员";
                  return <div className="mx-3 mb-1 flex h-12 shrink-0 items-center gap-2 rounded-lg border-l-2 border-blue-500 bg-blue-50/80 px-2.5 dark:bg-blue-950/25">
                    <Quote className="h-4 w-4 shrink-0 text-blue-500" />
                    <div className="min-w-0 flex-1"><div className="text-[10px] font-medium leading-4 text-blue-600 dark:text-blue-300">引用 {quoteSender}</div><div className="truncate text-xs leading-4 text-gray-600 dark:text-gray-300">{messageQuoteTarget.attachment ? `文件：${messageQuoteTarget.attachment.name}` : parseMessageQuote(messageQuoteTarget.body).body}</div></div>
                    <button type="button" onClick={() => setMessageQuoteTarget(null)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-white hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200" title="取消引用" aria-label="取消引用"><X className="h-4 w-4" /></button>
                  </div>;
                })() : null}
                <textarea ref={messageDraftRef} value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} maxLength={2000} placeholder={isMobile ? "输入消息…" : "输入消息，Enter 发送，Shift + Enter 换行"} className="min-h-0 w-full flex-1 resize-none bg-transparent px-3 pb-2 pt-1 text-justify text-sm font-normal leading-5 text-gray-900 outline-none [text-justify:inter-character] placeholder:text-gray-400 dark:text-gray-100" />
                <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/70 px-2.5 dark:border-gray-800 dark:bg-gray-900/70">
                  <div className="flex min-w-0 items-center gap-2">
                    <button type="button" onClick={openMessageFilePicker} disabled={messageSending} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-normal text-gray-600 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-blue-950/30 dark:hover:text-blue-300" aria-label="选择文件"><Paperclip className="h-4 w-4" /><span>选择文件</span></button>
                    <span className="hidden truncate text-[10px] font-normal text-gray-400 sm:block">支持从全部文件多选发送</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[10px] font-normal tabular-nums text-gray-400">{messageDraft.length}/2000</span>
                    <button type="button" onClick={() => void sendMessage()} disabled={!messageDraft.trim() || messageSending} className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-normal text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40" aria-label="发送消息"><SendHorizontal className="h-3.5 w-3.5" /><span>发送</span></button>
                  </div>
                </div>
              </div>
            </div>}
              </>
            )}
          </section>
        </div>
      </div>
    </div>;
  };

  const renderMessageContextMenu = () => {
    if (!messageContextMenu || typeof document === "undefined") return null;
    const { message } = messageContextMenu;
    const parsed = parseMessageQuote(message.body);
    const actionClass = "mx-1 flex min-h-8 w-[calc(100%_-_0.5rem)] shrink-0 items-center rounded-lg px-2 py-1 text-left text-sm leading-5 text-gray-900 transition-colors duration-150 hover:bg-black/[0.04] dark:text-gray-100 dark:hover:bg-white/[0.08] [&>svg]:mr-4 [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0";
    const popoverStyle: React.CSSProperties = {
      left: messageContextMenu.x,
      top: messageContextMenu.y,
      transformOrigin: `${messageContextMenu.x > window.innerWidth / 2 ? "right" : "left"} ${messageContextMenu.y > window.innerHeight / 2 ? "bottom" : "top"}`,
    };
    return createPortal(
      <div
        ref={messageContextMenuRef}
        role="menu"
        aria-label={message.attachment ? "文件消息操作菜单" : "文字消息操作菜单"}
        onContextMenu={(event) => event.preventDefault()}
        className="r2-context-menu r2-popover-enter fixed z-[240] w-[200px] overflow-hidden rounded-lg border py-1 ring-1 ring-black/[0.03] dark:ring-white/[0.05]"
        style={popoverStyle}
      >
        {message.attachment ? <>
          {message.attachment.itemType === "folder" ? null : <button type="button" role="menuitem" onClick={() => { setMessageContextMenu(null); void previewMessageAttachment(message.attachment!); }} className={actionClass}><Eye className="h-4 w-4" />预览文件</button>}
          {message.attachment.itemType === "folder" ? null : <button type="button" role="menuitem" onClick={() => { setMessageContextMenu(null); void downloadMessageAttachment(message.attachment!); }} className={actionClass}><Download className="h-4 w-4" />下载文件</button>}
          <button type="button" role="menuitem" onClick={() => { setMessageContextMenu(null); locateMessageAttachment(message.attachment!); }} className={actionClass}><FolderOpen className="h-4 w-4" />定位到{message.attachment.itemType === "folder" ? "文件夹" : "文件"}</button>
          <button type="button" role="menuitem" onClick={() => { setMessageContextMenu(null); void copyToClipboard(message.attachment!.name); }} className={actionClass}><Copy className="h-4 w-4" />复制{message.attachment.itemType === "folder" ? "文件夹" : "文件"}名</button>
        </> : <>
          <button type="button" role="menuitem" onClick={() => { setMessageContextMenu(null); void copyToClipboard(parsed.body); }} className={actionClass}><Copy className="h-4 w-4" />复制消息</button>
          <button type="button" role="menuitem" onClick={() => { setMessageContextMenu(null); setMessageForwardTarget(message); }} className={actionClass}><Forward className="h-4 w-4" />转发消息</button>
        </>}
        <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
        <button type="button" role="menuitem" onClick={() => quoteMessage(message)} className={actionClass}><Quote />{message.attachment ? "引用文件" : "引用回复"}</button>
      </div>,
      document.body,
    );
  };

  const renderMessageChannelContextMenu = () => {
    if (!messageChannelContextMenu || typeof document === "undefined") return null;
    const { id } = messageChannelContextMenu;
    const pinned = messagePinnedPeers.has(id);
    const reminded = messageReminderPeers.has(id);
    const toggleSetValue = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, enabled: boolean) => {
      setter((current) => {
        const next = new Set(current);
        if (enabled) next.add(id); else next.delete(id);
        return next;
      });
      setMessageChannelContextMenu(null);
    };
    const actionClass = "mx-1 flex min-h-8 w-[calc(100%_-_0.5rem)] shrink-0 items-center rounded-lg px-2 py-1 text-left text-sm leading-5 text-gray-900 transition-colors duration-150 hover:bg-black/[0.04] dark:text-gray-100 dark:hover:bg-white/[0.08] [&>svg]:mr-4 [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0";
    const popoverStyle: React.CSSProperties = {
      left: messageChannelContextMenu.x,
      top: messageChannelContextMenu.y,
      transformOrigin: `${messageChannelContextMenu.x > window.innerWidth / 2 ? "right" : "left"} ${messageChannelContextMenu.y > window.innerHeight / 2 ? "bottom" : "top"}`,
    };
    return createPortal(
      <div ref={messageChannelContextMenuRef} role="menu" aria-label="会话管理菜单" onContextMenu={(event) => event.preventDefault()} className="r2-context-menu r2-popover-enter fixed z-[240] w-[200px] overflow-hidden rounded-lg border py-1 ring-1 ring-black/[0.03] dark:ring-white/[0.05]" style={popoverStyle}>
        <button type="button" role="menuitem" onClick={() => toggleSetValue(setMessagePinnedPeers, !pinned)} className={actionClass}>{pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}{pinned ? "取消置顶" : "置顶聊天"}</button>
        <button type="button" role="menuitem" onClick={() => toggleSetValue(setMessageReminderPeers, !reminded)} className={actionClass}><Flag className={`h-4 w-4 ${reminded ? "fill-current text-blue-500" : ""}`} />{reminded ? "取消提醒标记" : "标记为提醒"}</button>
      </div>,
      document.body,
    );
  };

  const renderFileDetailsMetadata = (item: FileItem) => {
    const key = item.key.replace(/\/$/, "");
    const lastSlash = key.lastIndexOf("/");
    const location = lastSlash > 0 ? key.slice(0, lastSlash).replaceAll("/", " / ") : "根目录";
    const rows = [
      ["类型", getFileTypeLabel(item)],
      ...(item.type === "file" ? [["大小", formatSize(item.size)]] : []),
      ["修改时间", formatStandardDateTimeMinute(item.lastModified)],
      ["存储空间", selectedBucketDisplayName ?? "-"],
      ["所在位置", location],
    ];

    return (
      <dl className={`${workspaceStyles.detailMetadata} mt-7 border-t text-xs leading-5`}>
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 py-2.5">
            <dt>{label}</dt>
            <dd className="min-w-0 break-words text-right text-gray-900 dark:text-gray-100">{value}</dd>
          </div>
        ))}
      </dl>
    );
  };

  const DetailsPanel = ({ onClose, onCollapse, compact, embedded }: { onClose?: () => void; onCollapse?: () => void; compact?: boolean; embedded?: boolean }) => (
    <div
      className={[
        "flex h-full w-full flex-col",
        embedded ? workspaceStyles.rail : "border-l border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900",
      ].join(" ")}
    >
      <div
        className={[
          embedded ? `h-12 ${workspaceStyles.detailHeader}` : "h-16",
          "px-5 flex items-center justify-between gap-3",
        ].join(" ")}
      >
        <h2 className="font-bold text-gray-800 text-sm uppercase tracking-wide dark:text-gray-100">{compact ? "文件操作" : "详细信息"}</h2>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            aria-label="关闭文件操作"
          >
            <X className="w-5 h-5" />
          </button>
        ) : onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            className={`${workspaceStyles.control} inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-gray-500 transition-colors hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-300`}
            aria-label="折叠详细信息"
            title="折叠详细信息"
          >
            <ChevronRight className="h-4 w-4" />
            <span>收起</span>
          </button>
        ) : null}
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto ${compact ? "p-4 space-y-5" : "flex flex-col p-6"}`}>
        {selectedItem ? (
	          <div className={`${compact ? "space-y-4" : "my-auto w-full shrink-0"} animate-in fade-in slide-in-from-right-4 duration-300`}>
	            <div className={compact ? "flex items-center gap-3" : "flex flex-col items-center"}>
	              <div
	                className={`${
	                  compact ? "h-10 w-10" : "h-16 w-16"
	                } flex items-center justify-center ${compact ? "" : "mb-4"}`}
	              >
	                {getIcon(selectedItem.type, selectedItem.name, compact ? "detail-mobile" : "detail")}
              </div>
              <div className={compact ? "min-w-0 flex-1" : ""}>
                <h3
                  className={`font-semibold text-gray-900 ${
                    compact ? "text-left break-words" : "text-center break-all px-2"
                  } leading-snug dark:text-gray-100`}
                >
                  <span className={`${compact ? "inline-flex items-center gap-1.5" : "inline-flex items-center justify-center gap-1.5"}`}>
                    {selectedItem.type === "folder" && selectedItem.locked ? (
                      <Lock className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-300" />
                    ) : null}
                    <span>{selectedItem.name}</span>
                  </span>
                </h3>
                {compact ? (
                  <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
	                  {getFileTypeLabel(selectedItem)}
	                  {selectedItem.type === "file" ? ` · ${formatSize(selectedItem.size)}` : ""}
	                  {selectedItem.lastModified ? ` · ${formatDateOnly(selectedItem.lastModified)}` : ""}
	                  </div>
                ) : null}
	              </div>
	            </div>
	
	            {!compact ? renderFileDetailsMetadata(selectedItem) : fileSpace === "trash" ? (
	              <div className="grid grid-cols-2 gap-3 pt-2">
	                <button
	                  onClick={() => previewItem(selectedItem!)}
	                  disabled={selectedItem.type === "folder"}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors col-span-2 disabled:opacity-50 disabled:cursor-not-allowed"
	                >
	                  <Eye className="w-4 h-4" />
	                  预览文件
	                </button>
	                <button
	                  onClick={() => void restoreRecycleItem(selectedItem!)}
	                  disabled={recycleActionLoadingId === `restore:${selectedItem.trashId}` || allLoadingVisual}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
	                >
	                  {recycleActionLoadingId === `restore:${selectedItem.trashId}` || allLoadingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <ArchiveRestore className="w-4 h-4" />}
	                  {recycleActionLoadingId === `restore:${selectedItem.trashId}` || allLoadingVisual ? "恢复中" : "恢复到原位置"}
	                </button>
	                <button
	                  onClick={() => void permanentlyDeleteRecycle(selectedItem!)}
	                  disabled={!trashCanPermanentDelete || recycleActionLoadingId === `delete:${selectedItem.trashId}` || allLoadingVisual}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed dark:bg-gray-900 dark:border-gray-800 dark:text-red-200 dark:hover:bg-red-950/40 dark:hover:border-red-900"
	                >
	                  {recycleActionLoadingId === `delete:${selectedItem.trashId}` || allLoadingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <Trash2 className="w-4 h-4" />}
	                  {recycleActionLoadingId === `delete:${selectedItem.trashId}` || allLoadingVisual ? "删除中" : "彻底删除"}
	                </button>
	                <button
	                  onClick={() => openObjectProperties(selectedItem!)}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors col-span-2 dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
	                >
	                  <BadgeInfo className="w-4 h-4" />
	                  查看详情
	                </button>
	              </div>
	            ) : fileSpace === "favorites" && path.length === 0 ? (
	              <div className="grid grid-cols-2 gap-3 pt-2">
	                <button
	                  onClick={() => selectedItem.type === "folder" ? attemptEnterFolder(selectedItem!) : previewItem(selectedItem!)}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors"
	                >
	                  {selectedItem.type === "folder" ? <FolderOpen className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
	                  {selectedItem.type === "folder" ? "打开" : "预览"}
	                </button>
	                <button
	                  onClick={() => downloadItem(selectedItem!)}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
	                >
	                  <Download className="w-4 h-4" />
	                  下载
	                </button>
	                <button
	                  onClick={openShareCreateDialog}
	                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 dark:bg-gray-900 dark:border-blue-900 dark:text-blue-200 dark:hover:bg-blue-950/30"
	                >
	                  <Share2 className="w-4 h-4" />
	                  分享
	                </button>
	                <button
	                  onClick={() => void toggleFavoriteForItem(selectedItem!, "remove")}
	                  disabled={favoriteActionLoadingKey === selectedItem.key || allLoadingVisual}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
	                >
                  {favoriteActionLoadingKey === selectedItem.key || allLoadingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <StarOff className="w-4 h-4" />}
	                  {favoriteActionLoadingKey === selectedItem.key || allLoadingVisual ? "处理中" : "取消收藏"}
	                </button>
	                <button
	                  onClick={() => openObjectProperties(selectedItem!)}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
	                >
	                  <BadgeInfo className="w-4 h-4" />
	                  属性
	                </button>
	                <button
	                  onClick={handleDelete}
	                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-red-200 dark:hover:bg-red-950/40 dark:hover:border-red-900"
	                >
	                  <Trash2 className="w-4 h-4" />
	                  删除
	                </button>
	              </div>
	            ) : selectedItem.type === "folder" ? (
	              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
	                  onClick={() => attemptEnterFolder(selectedItem!)}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors"
                >
                  <FolderOpen className="w-4 h-4" />
                  {selectedItem.access === "password_required" ? "解锁并打开" : "打开文件夹"}
                </button>
                <button
                  onClick={openShareCreateDialog}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 dark:bg-gray-900 dark:border-blue-900 dark:text-blue-200 dark:hover:bg-blue-950/30"
                >
                  <Share2 className="w-4 h-4" />
                  文件夹分享
                </button>
                <button
                  onClick={() => void openFolderLockManageDialog(selectedItem)}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-amber-200 text-amber-700 hover:bg-amber-50 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-amber-900 dark:text-amber-200 dark:hover:bg-amber-950/30"
                >
                  <Lock className="w-4 h-4" />
                  访问保护
                </button>
                <button
                  onClick={() => void toggleFavoriteForItem(selectedItem!, selectedItem.isFavorite ? "remove" : "add")}
                  disabled={favoriteActionLoadingKey === selectedItem.key || allLoadingVisual}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  {favoriteActionLoadingKey === selectedItem.key || allLoadingVisual ? (
                    <FadeArc aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    selectedItem.isFavorite ? <StarOff className="w-4 h-4 text-blue-600 dark:text-blue-300" /> : <Star className="w-4 h-4" />
                  )}
                  {favoriteActionLoadingKey === selectedItem.key || allLoadingVisual ? "处理中" : selectedItem.isFavorite ? "取消收藏" : "添加收藏"}
                </button>
                <button
                  onClick={handleRename}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <TextCursorInput className="w-4 h-4" />
                  重命名
                </button>
                <button
                  onClick={() => handleMoveOrCopy("move")}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  移动
                </button>
                <button
                  onClick={() => openObjectProperties(selectedItem!)}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <BadgeInfo className="w-4 h-4" />
                  属性
                </button>
                <button
                  onClick={handleDelete}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-red-200 dark:hover:bg-red-950/40 dark:hover:border-red-900"
                >
                  <Trash2 className="w-4 h-4" />
                  删除
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => previewItem(selectedItem!)}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  预览
                </button>
                <button
                  onClick={() => downloadItem(selectedItem!)}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <Download className="w-4 h-4" />
                  下载
                </button>
                <button
                  onClick={handleRename}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <TextCursorInput className="w-4 h-4" />
                  重命名
                </button>
                <button
                  onClick={() => handleMoveOrCopy("move")}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  移动
                </button>
                <button
                  onClick={openShareCreateDialog}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 dark:bg-gray-900 dark:border-blue-900 dark:text-blue-200 dark:hover:bg-blue-950/30"
                >
                  <Share2 className="w-4 h-4" />
                  分享
                </button>
                <button
                  onClick={() => void toggleFavoriteForItem(selectedItem!, selectedItem.isFavorite ? "remove" : "add")}
                  disabled={favoriteActionLoadingKey === selectedItem.key || allLoadingVisual}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  {favoriteActionLoadingKey === selectedItem.key || allLoadingVisual ? (
                    <FadeArc aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    selectedItem.isFavorite ? <StarOff className="w-4 h-4 text-blue-600 dark:text-blue-300" /> : <Star className="w-4 h-4" />
                  )}
                  {favoriteActionLoadingKey === selectedItem.key || allLoadingVisual ? "处理中" : selectedItem.isFavorite ? "取消收藏" : "收藏"}
                </button>
                <button
                  onClick={() => openObjectProperties(selectedItem!)}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-gray-100 dark:hover:bg-gray-800 dark:hover:text-blue-200"
                >
                  <BadgeInfo className="w-4 h-4" />
                  属性
                </button>
                <button
                  onClick={handleDelete}
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 rounded-lg text-sm font-medium transition-colors dark:bg-gray-900 dark:border-gray-800 dark:text-red-200 dark:hover:bg-red-950/40 dark:hover:border-red-900"
                >
                  <Trash2 className="w-4 h-4" />
                  删除
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className={`h-full flex flex-col items-center justify-center text-center ${embedded ? "min-h-full -translate-y-8" : "min-h-[18rem]"}`}>
            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4 dark:bg-gray-950">
              <Search className="w-6 h-6 text-gray-300 dark:text-gray-600" />
            </div>
            <p className="text-gray-500 text-sm dark:text-gray-400">
              选择文件或文件夹查看详情
            </p>
          </div>
        )}

      </div>

        <div className={`border-t p-4 text-center text-[10px] ${embedded ? workspaceStyles.detailFooter : "border-gray-100 bg-gray-50 text-gray-400 dark:border-gray-800 dark:bg-gray-950/30"}`}>
          <span>版本号：V2.0</span>
        </div>
    </div>
  );

	  return (
	    <div className={`${workspaceStyles.workspace} flex h-dvh overflow-hidden bg-white font-sans text-gray-900 md:h-screen dark:bg-slate-950 dark:text-slate-100`}>
	      <ScreenWatermark account={auth?.email} displayName={displayName} roleLabel={roleLabel} dark={resolvedDark} />
	      {renderFileContextMenu()}
	      {renderMessageContextMenu()}
	      {renderMessageChannelContextMenu()}

      {/* 移动端：左侧抽屉 */}
      {isMobile ? (
        <div inert={!mobileNavOpen} className={`fixed inset-0 z-50 md:hidden ${mobileNavOpen ? "" : "pointer-events-none"}`}>
          <button
            type="button"
            aria-label="关闭菜单"
            onClick={() => setMobileNavOpen(false)}
            className={`absolute inset-0 bg-black/45 transition-opacity motion-reduce:transition-none ${mobileNavOpen ? "opacity-100" : "opacity-0"}`}
          />
          <div
            className={`absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl transition-transform duration-200 motion-reduce:transition-none ${
              mobileNavOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            {renderStorageSidebar(() => setMobileNavOpen(false))}
          </div>
        </div>
      ) : null}

      {isMobile ? (
        <div className={`fixed inset-0 z-[60] md:hidden ${mobileAccountDrawerOpen ? "" : "pointer-events-none"}`}>
          <button
            type="button"
            aria-label="关闭账号菜单"
            onClick={() => setMobileAccountDrawerOpen(false)}
            className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${mobileAccountDrawerOpen ? "opacity-100" : "opacity-0"}`}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="账号中心菜单"
            className={`absolute inset-x-0 bottom-0 overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)] dark:border-gray-800 dark:bg-gray-900 ${
              mobileAccountDrawerOpen ? "translate-y-0" : "translate-y-full"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="max-h-[82dvh] overflow-y-auto">
              <div className="bg-blue-600 px-4 py-4 text-white">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/95 text-base font-semibold text-blue-600 shadow-sm">
                    {accountInitial}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="truncate text-base font-semibold">{displayName}</div>
                      <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold leading-none text-white ring-1 ring-white/25">
                        {roleLabel}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-blue-100">{auth?.email || "未读取到邮箱"}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileAccountDrawerOpen(false)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                    aria-label="关闭账号菜单"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="p-2">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileAccountDrawerOpen(false);
                    setAccountCenterOpen(true);
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <UserCircle2 className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                  账号中心
                </button>
                {canViewTeamConsole && meInfo?.profile.role !== "member" ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileAccountDrawerOpen(false);
                      setTeamConsoleOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <Users className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    团队管理
                  </button>
                ) : canReadTeamMembers ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileAccountDrawerOpen(false);
                      openTeamMemberViewerDialog();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <Users className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    我的团队
                  </button>
                ) : null}
                {(canAddBucket || canEditBucket) ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileAccountDrawerOpen(false);
                      setAccountCenterOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <HardDrive className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    存储配置
                  </button>
                ) : null}
                {canReviewPermissionRequest ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileAccountDrawerOpen(false);
                      openPermissionReviewMessages();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    <span className="min-w-0 flex-1">权限审批</span>
                    {pendingReviewRequestCount > 0 ? (
                      <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
                        {pendingReviewRequestLabel}
                      </span>
                    ) : null}
                  </button>
                ) : canOpenPermissionOverview ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileAccountDrawerOpen(false);
                      setPermissionOverviewOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    我的权限
                  </button>
                ) : canCreatePermissionRequest ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileAccountDrawerOpen(false);
                      setPermissionRequestOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    权限申请
                  </button>
                ) : null}
                {canConfigurePreviewSource ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openSystemSettings("preview")}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <Settings2 className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" />
                    预览源配置
                  </button>
                ) : null}
                <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileAccountDrawerOpen(false);
                    setLogoutOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/30"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  退出登录
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 桌面端：左侧栏 */}
      <div className="hidden w-[15.5rem] shrink-0 md:block xl:w-[16.5rem]">{isMobile ? null : renderStorageSidebar()}</div>

      {/* 中间：文件浏览器 */}
      <main className="flex-1 flex flex-col min-w-0 bg-white dark:bg-gray-900">
        {activeSettingsTab ? (
          renderSystemSettingsPanel(activeSettingsTab)
        ) : auditLogOpen ? (
          AuditLogPanel()
        ) : shareManagePageOpen ? (
          ShareManagePanel()
        ) : messagesPageOpen ? (
          MessagesPanel()
        ) : (
        <>
        {/* 顶部工具栏 */}
          <div className={`${workspaceStyles.toolbar} shrink-0`}>
          {/* 桌面端：回收站使用标题行与操作行的两行布局 */}
          {isTrashSpace ? (
            <>
              <div className={`${workspaceStyles.toolbarDivider} hidden h-16 items-center border-b px-6 md:flex`}>
                <div className="flex min-w-0 items-center gap-2.5 text-xl font-semibold text-gray-900 dark:text-gray-100">
                  <Trash2 className="h-7 w-7 shrink-0 text-blue-600 dark:text-blue-300" />
                  <span className="truncate">我的回收</span>
                </div>
              </div>

              <div className="hidden h-16 min-w-0 items-center gap-4 px-6 dark:border-gray-800 md:flex">
                <div className="inline-grid w-[17rem] shrink-0 grid-cols-4 items-stretch gap-1">
                  <button
                    onClick={() => void refreshCurrentView()}
                    disabled={!selectedBucket}
                    className={toolbarButtonClass}
                    title="刷新"
                    aria-label="刷新"
                  >
                    <SmoothRefreshIcon className={toolbarIconClass} spinning={fileListLoadingVisual} />
                    <span className="text-[10px] leading-none">刷新</span>
                  </button>
                  <button
                    onClick={() => void restoreSelectedRecycleItems()}
                    disabled={selectedKeys.size === 0 || Boolean(recycleActionLoadingId) || allLoadingVisual}
                    className={toolbarButtonClass}
                    title="批量恢复"
                    aria-label="恢复"
                  >
                    {recycleActionLoadingId === "restore:selected" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <ArchiveRestore className={toolbarIconClass} />}
                    <span className="text-[10px] leading-none">{recycleActionLoadingId === "restore:selected" || allLoadingVisual ? "恢复中" : "恢复"}</span>
                  </button>
                  <button
                    onClick={() => void permanentlyDeleteSelectedRecycleItems()}
                    disabled={!trashCanPermanentDelete || selectedKeys.size === 0 || Boolean(recycleActionLoadingId) || allLoadingVisual}
                    className={toolbarDangerButtonClass}
                    title={trashCanPermanentDelete ? "批量删除" : "协作成员不能删除"}
                    aria-label="删除"
                  >
                    {recycleActionLoadingId === "delete:selected" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <Trash2 className={toolbarIconClass} />}
                    <span className="text-[10px] leading-none">删除</span>
                  </button>
                  <button
                    onClick={() => void clearRecycleBin()}
                    disabled={!trashCanPermanentDelete || Boolean(recycleActionLoadingId) || allLoadingVisual || filteredFiles.length === 0}
                    className={toolbarDangerButtonClass}
                    title={trashCanPermanentDelete ? "清空回收站" : "协作成员不能清空回收站"}
                    aria-label="清空"
                  >
                    {recycleActionLoadingId === "clear:all" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <CircleX className={toolbarIconClass} />}
                    <span className="text-[10px] leading-none">清空</span>
                  </button>
                </div>

                <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2">
                  <div className="relative min-w-[8.5rem] flex-1 max-w-[22rem]">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
                    <input
                      type="text"
                      placeholder="桶内全局搜索..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className={`${workspaceStyles.search} h-[38px] w-full rounded-lg border pl-9 pr-16 text-sm transition-colors focus:outline-none dark:text-slate-100`}
                    />
                    {searchLoadingVisual ? <RefreshCw className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-400 dark:text-gray-500 ${searchTerm ? "right-10" : "right-3"}`} /> : null}
                    {searchTerm ? <button type="button" onClick={() => setSearchTerm("")} title="清除搜索内容" aria-label="清除搜索内容" className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200"><X className="h-4 w-4" /></button> : null}
                  </div>
                  <div className="grid w-[31rem] shrink-0 grid-cols-3 gap-2">
                    <RecycleFilterControls />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
          {/* 桌面端：保持原布局 */}
          <div className={`${workspaceStyles.toolbarDivider} hidden h-16 min-w-0 items-center gap-4 border-b px-6 md:flex`}>
            <div
              className={`inline-grid shrink-0 items-stretch ${
                isTrashSpace ? "grid-flow-col auto-cols-[4.5rem] gap-2" : "w-[26.75rem] grid-flow-col auto-cols-fr gap-1"
              }`}
            >
              <button
                onClick={() => void refreshCurrentView()}
                disabled={!selectedBucket}
                className={isTrashSpace ? recycleToolbarButtonClass : toolbarButtonClass}
                title="刷新"
                aria-label="刷新"
              >
                <SmoothRefreshIcon className={toolbarIconClass} spinning={fileListLoadingVisual} />
                <span className="text-[10px] leading-none">刷新</span>
              </button>
              {isTrashSpace ? (
                <>
                  <button
                    onClick={() => void restoreSelectedRecycleItems()}
                    disabled={selectedKeys.size === 0 || Boolean(recycleActionLoadingId) || allLoadingVisual}
                    className={recycleToolbarButtonClass}
                    title="批量恢复到原位置"
                    aria-label="恢复到原位置"
                  >
                    {recycleActionLoadingId === "restore:selected" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <ArchiveRestore className={toolbarIconClass} />}
                    <span className="whitespace-nowrap text-[10px] leading-none">{recycleActionLoadingId === "restore:selected" || allLoadingVisual ? "恢复中" : "恢复"}</span>
                  </button>
                  <button
                    onClick={() => void permanentlyDeleteSelectedRecycleItems()}
                    disabled={!trashCanPermanentDelete || selectedKeys.size === 0 || Boolean(recycleActionLoadingId) || allLoadingVisual}
                    className={recycleToolbarDangerButtonClass}
                    title={trashCanPermanentDelete ? "批量彻底删除" : "协作成员不能彻底删除"}
                    aria-label="彻底删除"
                  >
                    {recycleActionLoadingId === "delete:selected" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <Trash2 className={toolbarIconClass} />}
                    <span className="whitespace-nowrap text-[10px] leading-none">彻底删除</span>
                  </button>
                  {trashCanPermanentDelete ? (
                    <button
                      onClick={() => void clearRecycleBin()}
                      disabled={Boolean(recycleActionLoadingId) || allLoadingVisual || filteredFiles.length === 0}
                      className={recycleToolbarDangerButtonClass}
                      title="清空回收站"
                      aria-label="清空回收站"
                    >
                      {recycleActionLoadingId === "clear:all" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <CircleX className={toolbarIconClass} />}
                      <span className="whitespace-nowrap text-[10px] leading-none">清空回收站</span>
                    </button>
                  ) : null}
                </>
              ) : null}
              {!isTrashSpace ? (
                <button
                  onClick={openMkdir}
                  disabled={!selectedBucket || !isFilesSpace || !!searchTerm.trim()}
                  className={toolbarButtonClass}
                  title={searchTerm.trim() ? "搜索中无法新建文件夹" : "新建文件夹"}
                  aria-label="新建"
                >
                  <FolderClosed className={toolbarIconClass} />
                  <span className="text-[10px] leading-none">新建</span>
                </button>
              ) : null}
              <button
                onClick={() => void handleBatchDownload()}
                disabled={selectedKeys.size === 0 || Boolean(selectionActionLoading)}
                className={isTrashSpace ? recycleToolbarButtonClass : toolbarButtonClass}
                title="下载所选文件或文件夹"
                aria-label="下载"
              >
                {selectionActionLoading === "download" || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : <Download className={toolbarIconClass} />}
                <span className="text-[10px] leading-none">{selectionActionLoading === "download" || allLoadingVisual ? "处理中" : "下载"}</span>
              </button>
              {!isTrashSpace ? (
                <>
                  <button
                    onClick={openShareForSelection}
                    disabled={!selectedBucket || selectedKeys.size === 0 || Boolean(selectionActionLoading)}
                    className={toolbarButtonClass}
                    title="为所选文件或文件夹创建分享链接"
                    aria-label="分享"
                  >
                    <Share2 className={toolbarIconClass} />
                    <span className="text-[10px] leading-none">分享</span>
                  </button>
                  <button
                    onClick={openBatchMove}
                    disabled={selectedKeys.size === 0 || !isFilesSpace}
                    className={toolbarButtonClass}
                    title="批量移动（所选项）"
                    aria-label="移动"
                  >
                    <ArrowRightLeft className={toolbarIconClass} />
                    <span className="text-[10px] leading-none">移动</span>
                  </button>
                  <button
                    onClick={handleRenameFromToolbar}
                    disabled={!isFilesSpace || selectedKeys.size > 1 || (selectedKeys.size === 0 && !selectedItem)}
                    className={toolbarButtonClass}
                    title="重命名（仅支持单选）"
                    aria-label="重命名"
                  >
                    <TextCursorInput className={toolbarIconClass} />
                    <span className="text-[10px] leading-none">重命名</span>
                  </button>
                  {showFavoriteActions ? (
                  <button
                      onClick={() => void toggleFavoriteForSelection()}
                      disabled={!selectedBucket || Boolean(favoriteActionLoadingKey) || Boolean(selectionActionLoading) || allLoadingVisual || (selectedKeys.size === 0 && !selectedItem)}
                      className={toolbarButtonClass}
                      title={isFavoritesRoot ? "取消收藏" : "添加/取消收藏"}
                      aria-label={isFavoritesRoot ? "取消收藏" : "收藏"}
                    >
                      {favoriteActionLoadingKey || allLoadingVisual ? <FadeArc aria-hidden="true" className={toolbarIconClass} /> : selectedItem?.isFavorite || isFavoritesRoot ? <StarOff className={toolbarIconClass} /> : <Star className={toolbarIconClass} />}
                      <span className="text-[10px] leading-none">{favoriteActionLoadingKey || allLoadingVisual ? "处理中" : isFavoritesRoot ? "取消" : "收藏"}</span>
                    </button>
                  ) : null}
                  {isFilesSpace && singleSelectedFolder ? (
                    <button
                      type="button"
                      onClick={() => void openFolderLockManageDialog(singleSelectedFolder)}
                      disabled={!canManageFolderLocks}
                      className={toolbarButtonClass}
                      title={canManageFolderLocks ? `管理文件夹「${singleSelectedFolder.name}」的访问保护` : "仅管理员可管理文件夹访问保护"}
                      aria-label="访问保护"
                    >
                      <Lock className={toolbarIconClass} />
                      <span className="text-[10px] leading-none">保护</span>
                    </button>
                  ) : null}
                  <button
                    onClick={handleDelete}
                    disabled={!showFavoriteActions || (selectedKeys.size === 0 && !selectedItem)}
                    className={toolbarDangerButtonClass}
                    title="移入回收站（所选项）"
                    aria-label="删除"
                  >
                    <Trash2 className={toolbarIconClass} />
                    <span className="text-[10px] leading-none">删除</span>
                  </button>
                </>
              ) : null}
              {!(isFilesSpace && singleSelectedFolder) ? (
                <button
                  type="button"
                  onClick={() =>
                    setThemeMode((prev) =>
                      prev === "system" ? (resolvedDark ? "light" : "dark") : prev === "dark" ? "light" : "system",
                    )
                  }
                  className={isTrashSpace ? recycleToolbarButtonClass : toolbarButtonClass}
                  title={themeMode === "system" ? "主题：跟随系统" : themeMode === "dark" ? "主题：深色" : "主题：浅色"}
                  aria-label="主题"
                >
                  {themeMode === "dark" ? (
                    <Moon className={toolbarIconClass} />
                  ) : themeMode === "light" ? (
                    <Sun className={toolbarIconClass} />
                  ) : (
                    <Monitor className={toolbarIconClass} />
                  )}
                  <span className="text-[10px] leading-none">主题</span>
                </button>
              ) : null}
            </div>

	            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2">
	              <div className="relative min-w-[8.5rem] flex-1 max-w-[22rem]">
	                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
	                <input
	                  type="text"
	                  placeholder="桶内全局搜索..."
	                  value={searchTerm}
	                  onChange={(e) => setSearchTerm(e.target.value)}
	                  className={`${workspaceStyles.search} h-[38px] w-full rounded-lg border pl-9 pr-16 text-sm transition-colors focus:outline-none dark:text-slate-100`}
	                />
	                {searchLoadingVisual ? (
                  <div className={`absolute top-1/2 -translate-y-1/2 ${searchTerm ? "right-10" : "right-3"}`}>
                    <RefreshCw className="w-4 h-4 text-gray-400 animate-spin dark:text-gray-500" />
                  </div>
                ) : null}
                {searchTerm ? <button type="button" onClick={() => setSearchTerm("")} title="清除搜索内容" aria-label="清除搜索内容" className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200"><X className="h-4 w-4" /></button> : null}
              </div>
              <div className="relative shrink-0">
                <button
                  ref={desktopTransferButtonRef}
                  onClick={toggleUploadPanelFromButton}
                  disabled={!selectedBucket}
                  aria-haspopup="dialog"
                  aria-expanded={uploadPanelOpen}
	                  className="flex items-center gap-2 whitespace-nowrap px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <TransferMotionIcon
                    uploading={transferIconUploading}
                    downloading={transferIconDownloading}
                    className="h-[21px] w-[21px]"
                  />
                  <span>{transferButtonLabel}</span>
                </button>
              </div>
            </div>
          </div>

		          {/* 桌面端：面包屑单独一行显示，避免被按钮挤压 */}
	          <div className={`${workspaceStyles.canvas} hidden h-12 items-center justify-between gap-3 px-6 pt-3.5 transition-[margin-right] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:flex ${detailsPanelCollapsed && !isTrashSpace && !auditLogOpen && !shareManagePageOpen && !messagesPageOpen ? "md:mr-[-16.25rem]" : ""}`}>
		            <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">
                  {!isGlobalFileSearch && !isTrashSpace && isFolderBrowseSpace && path.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleBreadcrumbClick(path.length - 2)}
                        className="mr-1 flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-gray-500 transition-colors hover:bg-gray-100 hover:text-blue-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-blue-300"
                        title="返回上一级"
                      >
                        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
                        <span>返回上一级</span>
                      </button>
                      <span aria-hidden="true" className="mx-1.5 h-4 w-px shrink-0 bg-gray-200 dark:bg-gray-700" />
                    </>
                  ) : null}
                  {isGlobalFileSearch ? (
                    <div className="flex min-w-0 items-center gap-1.5 px-1.5 py-1" title={`搜索结果：“${searchTerm.trim()}”`}>
                      <Search className="h-[17px] w-[17px] shrink-0 text-blue-500 dark:text-blue-300" />
                      <span className="shrink-0 font-medium text-gray-900 dark:text-gray-100">搜索结果</span>
                      <span className="shrink-0 text-gray-300 dark:text-gray-600">·</span>
                      <span className="max-w-[20rem] truncate text-gray-600 dark:text-gray-300">“{searchTerm.trim()}”</span>
                      <button
                        type="button"
                        onClick={() => setSearchTerm("")}
                        className="ml-1 shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300 dark:hover:bg-blue-950/50 dark:hover:text-blue-200"
                      >
                        清除搜索
                      </button>
                    </div>
                  ) : isTrashSpace ? (
                    <div className="min-w-0 truncate rounded-md px-1.5 py-1 text-sm font-normal text-gray-600 dark:text-gray-300" title={recycleScopeHint}>
                      {recycleScopeHint}
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-current={path.length === 0 ? "page" : undefined}
                      onClick={() => {
                        setPath([]);
                        setSearchTerm("");
                      }}
                      className={[
                        "flex shrink-0 items-center rounded-md py-1 pr-1.5 transition-colors",
                        isBrowseRoot ? (useMobileLineList ? "gap-3 pl-4" : "gap-5 pl-4") : "gap-1.5 pl-1.5",
                        path.length === 0 ? "cursor-default font-medium text-gray-900 dark:text-gray-100" : "font-normal text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-blue-300",
                      ].join(" ")}
                    >
                      <span className={`inline-flex shrink-0 items-center justify-center ${isBrowseRoot ? "w-[16px]" : ""}`}>
                        <img
                          src="/file-icons/genmulu1.svg?v=20260917a"
                          alt=""
                          aria-hidden="true"
                          className="h-[19px] w-[19px] max-w-none shrink-0 object-contain"
                        />
                      </span>
                      <span className="text-sm">{breadcrumbRootLabel}</span>
                    </button>
                  )}
	              {!isGlobalFileSearch && isFolderBrowseSpace && path.length > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" />}
	              {!isGlobalFileSearch && breadcrumbHiddenCount > 0 ? (
	                <>
	                  <button
	                    type="button"
	                    onClick={() => handleBreadcrumbClick(breadcrumbHiddenCount - 1)}
	                    className="shrink-0 rounded-md px-1.5 py-1 text-gray-500 transition-colors hover:bg-gray-100 hover:text-blue-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-blue-300"
	                    title={breadcrumbHiddenTitle}
	                  >
	                    ...
	                  </button>
	                  {breadcrumbVisibleFolders.length > 0 ? <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" /> : null}
	                </>
	              ) : null}
	              {!isGlobalFileSearch && breadcrumbVisibleFolders.map((folder, localIdx) => {
	                const idx = breadcrumbVisibleStartIndex + localIdx;
	                const isLast = localIdx === breadcrumbVisibleFolders.length - 1;
	                return (
	                  <React.Fragment key={`${idx}-${folder}`}>
	                    <button
	                      type="button"
	                      aria-current={isLast ? "page" : undefined}
	                      onClick={() => handleBreadcrumbClick(idx)}
	                      className={`truncate rounded-md px-1.5 py-1 transition-colors ${isLast ? "min-w-0 max-w-[18rem] cursor-default font-medium text-gray-900 dark:text-gray-100" : "max-w-[10rem] shrink-0 font-normal text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-blue-300"}`}
	                      title={folder}
	                    >
	                      {folder}
	                    </button>
	                    {localIdx < breadcrumbVisibleFolders.length - 1 ? <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" /> : null}
	                  </React.Fragment>
	                );
	              })}
		            </div>
		            <div className="flex items-center gap-2 shrink-0">
		              {isTrashSpace && !isMobile ? (
                    <div className="grid w-[31rem] grid-cols-3 gap-2">
                      <RecycleFilterControls />
                    </div>
                  ) : !isTrashSpace ? (
                    <ViewModeToggle value={fileViewMode} onChange={changeFileViewMode} />
                  ) : null}
		            </div>
		          </div>
            </>
          )}

          {/* 移动端：分行布局，避免按钮挤压 */}
          <div className="md:hidden space-y-1 px-3 py-0.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="p-2.5 -ml-1 rounded-lg text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
                aria-label="打开菜单"
              >
                <Menu className="w-5 h-5" />
              </button>
                  <div className="flex items-center min-w-0">
                      <div className="shrink-0" style={{ width: "min(10.5rem, 48vw)", height: "2rem" }}>
                        <BrandMark className="h-full w-full" />
                      </div>
                  </div>
              <button
                type="button"
                onClick={() => {
                  setMobileAccountDrawerOpen(true);
                  if (canReviewPermissionRequest) {
                    void fetchMeInfo();
                    void fetchPermissionRequests({ silent: true });
                  }
                }}
                className="ml-auto inline-flex h-9 min-w-0 max-w-[38vw] shrink-0 items-center gap-1.5 rounded-full px-1.5 text-xs text-gray-600 transition-colors hover:bg-blue-50 hover:text-blue-700 active:scale-95 dark:text-gray-200 dark:hover:bg-blue-950/30 dark:hover:text-blue-200"
                title="账号中心"
                aria-label="账号中心"
                aria-haspopup="dialog"
                aria-expanded={mobileAccountDrawerOpen}
              >
                <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20">
                  {accountInitial}
                  {pendingReviewRequestCount > 0 ? (
                    <span className="absolute -right-1 -top-1 inline-flex min-w-3.5 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-semibold leading-3.5 text-white ring-2 ring-white dark:ring-gray-900">
                      {pendingReviewRequestLabel}
                    </span>
                  ) : null}
                </span>
                <span className="flex min-w-0 items-center overflow-hidden text-left">
                  <span className="truncate text-[13px] font-medium leading-none text-gray-800 dark:text-gray-100">{displayName}</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
                <input
                  type="text"
                  placeholder="桶内搜索..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={`${workspaceStyles.search} w-full rounded-lg border py-2 pl-9 pr-16 text-sm transition-colors focus:outline-none dark:text-slate-100`}
                />
                {searchLoadingVisual ? (
                  <div className={`absolute top-1/2 -translate-y-1/2 ${searchTerm ? "right-10" : "right-3"}`}>
                    <RefreshCw className="w-4 h-4 text-gray-400 animate-spin dark:text-gray-500" />
                  </div>
                ) : null}
                {searchTerm ? <button type="button" onClick={() => setSearchTerm("")} title="清除搜索内容" aria-label="清除搜索内容" className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200"><X className="h-4 w-4" /></button> : null}
              </div>
	              <div className="relative">
	                <button
	                  ref={mobileTransferButtonRef}
	                  onClick={toggleUploadPanelFromButton}
	                  disabled={!selectedBucket}
	                  aria-haspopup="dialog"
	                  aria-expanded={uploadPanelOpen}
	                  className="flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg shadow-sm disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
	                >
	                  <TransferMotionIcon
	                    uploading={transferIconUploading}
	                    downloading={transferIconDownloading}
	                    className="h-[21px] w-[21px]"
	                  />
	                  <span>{transferButtonLabel}</span>
	                </button>
	              </div>
            </div>

	            {/* 移动端：紧凑目录导航，把刷新和新建固定在路径右侧 */}
	            <div className="flex h-9 items-center justify-between gap-2">
	              <div className="flex min-w-0 flex-1 items-center text-sm text-slate-600 dark:text-slate-300">
	                {isGlobalFileSearch ? (
                    <div className="flex min-w-0 items-center gap-1.5 text-[13px]" title={`搜索结果：“${searchTerm.trim()}”`}>
                      <Search className="h-4 w-4 shrink-0 text-blue-500 dark:text-blue-300" />
                      <span className="shrink-0 font-medium text-slate-700 dark:text-slate-100">搜索结果</span>
                      <span className="truncate text-slate-500 dark:text-slate-400">“{searchTerm.trim()}”</span>
                      <button type="button" onClick={() => setSearchTerm("")} className="shrink-0 rounded px-1 py-0.5 font-medium text-blue-600 active:bg-blue-50 dark:text-blue-300 dark:active:bg-blue-950/50">清除搜索</button>
                    </div>
	                ) : isFolderBrowseSpace && path.length > 0 ? (
	                  <button
	                    type="button"
	                    onClick={() => handleBreadcrumbClick(path.length - 2)}
	                    className="inline-flex h-8 items-center gap-1 rounded-lg px-0 text-[13px] font-medium text-slate-600 transition-colors active:bg-slate-100 dark:text-slate-200 dark:active:bg-slate-800"
	                    aria-label="返回上级目录"
	                    title="返回上级目录"
	                  >
	                    <ChevronLeft className="h-4.5 w-4.5" />
	                    <span>返回</span>
	                  </button>
	                ) : <span className="text-[13px] font-medium text-slate-500 dark:text-slate-300">{fileSpaceRootLabel}</span>}
	              </div>
	              <div className="flex shrink-0 items-center gap-1">
	                <button
	                  type="button"
	                  onClick={() => void refreshCurrentView()}
	                  disabled={!selectedBucket || loading || fileListLoadingVisual}
	                  className="inline-flex h-8 items-center justify-center rounded-lg px-2 text-[13px] font-medium text-blue-600 transition-colors active:bg-blue-50 active:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-blue-300 dark:active:bg-blue-950/40 dark:active:text-blue-200"
	                  aria-label="刷新列表"
	                  title="刷新"
	                >
	                  <span>{fileListLoadingVisual ? "正在刷新" : "刷新列表"}</span>
	                </button>
	                {isFilesSpace ? (
	                  <button
	                    type="button"
	                    onClick={openMkdir}
                    disabled={!selectedBucket || Boolean(searchTerm.trim())}
	                    className="inline-flex h-8 items-center rounded-lg px-0 text-[13px] font-medium text-blue-600 transition-colors active:bg-blue-50 active:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-blue-300 dark:active:bg-blue-950/40 dark:active:text-blue-200"
	                    title={searchTerm.trim() ? "搜索中无法新建文件夹" : "新建文件夹"}
	                    aria-label="新建文件夹"
	                  >
	                    <span>新建文件夹</span>
	                  </button>
	                ) : null}
	              </div>
	            </div>
	          </div>
	        </div>

        <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleUpload} />
        <input type="file" multiple ref={folderInputRef} className="hidden" onChange={handleFolderUpload} />
        {/* 文件列表 */}
	        <div
	          className={`${workspaceStyles.canvas} r2-scrollbar relative flex-1 overflow-y-auto transition-[margin-right] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:px-6 md:pt-2 ${detailsPanelCollapsed && !isTrashSpace && !auditLogOpen && !shareManagePageOpen && !messagesPageOpen ? "md:mr-[-16.25rem]" : ""} ${loading || fileListLoadingVisual ? "pointer-events-none" : ""}`}
	          onClick={() => {
	            setFileContextMenu(null);
	            setSelectedItem(null);
	            setSelectedKeys(new Set());
	          }}
            onContextMenu={openBlankContextMenu}
            onDragEnter={handleFileListDragEnter}
            onDragOver={handleFileListDragOver}
            onDragLeave={handleFileListDragLeave}
            onDrop={handleFileListDrop}
	        >
          {dragUploadActive ? (
            <div className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-400/70 bg-blue-50/85 text-blue-700 shadow-lg shadow-blue-500/10 backdrop-blur-sm dark:border-blue-500/60 dark:bg-blue-950/55 dark:text-blue-100">
              <div className="flex flex-col items-center gap-2 px-6 py-5 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/90 shadow-sm dark:bg-gray-900/90">
                  <Upload className="h-6 w-6" />
                </span>
                <span className="text-sm font-semibold">释放以上传到当前目录</span>
                <span className="text-xs text-blue-600/70 dark:text-blue-100/70">文件会加入现有上传队列</span>
              </div>
            </div>
          ) : null}
          {connectionStatus === "unbound" ? (
            <div className="h-full flex items-center justify-center">
              <div className="w-full max-w-2xl bg-white border border-gray-200 rounded-2xl shadow-sm p-6 dark:bg-gray-900 dark:border-gray-800">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">未绑定存储桶</div>
                    <div className="mt-1 text-sm text-gray-500 leading-relaxed dark:text-gray-300">
                      {canAddBucket
                        ? "当前账号还没有可用存储桶，请点击「新增存储桶」并填写你的 R2 账号参数后继续。"
                        : "当前账号尚未配置可用存储桶，请联系管理员完成配置。"}
                    </div>
                  </div>
                  <button
                    onClick={openAddBucket}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    {canAddBucket ? "新增存储桶" : "联系管理员"}
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-950/30">
                    <div className="text-xs font-bold text-gray-500 uppercase tracking-wider dark:text-gray-400">配置步骤</div>
                    <ol className="mt-3 space-y-2 text-sm text-gray-700 list-decimal pl-5 dark:text-gray-200">
                      <li>点击「新增存储桶」按钮</li>
                      <li>填写桶名、Account ID、Access Key、Secret Key</li>
                      <li>可选填写公共链接和自定义域名</li>
                      <li>保存后即可开始管理文件</li>
                    </ol>
                  </div>

                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-950/30">
                    <div className="text-xs font-bold text-gray-500 uppercase tracking-wider dark:text-gray-400">字段说明</div>
                    <div className="mt-3 text-sm text-gray-700 leading-relaxed space-y-2 dark:text-gray-200">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium">桶名称</span>
                        <code className="px-2 py-1 rounded bg-white border border-gray-200 text-xs dark:bg-gray-900 dark:border-gray-800">my-bucket</code>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium">Account ID</span>
                        <code className="px-2 py-1 rounded bg-white border border-gray-200 text-xs dark:bg-gray-900 dark:border-gray-800">xxxxxxxx</code>
                      </div>
                      <div className="text-[12px] text-gray-500 dark:text-gray-400">
                        Access Key 和 Secret Key 在 Cloudflare R2 API Tokens 中创建与查看。
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                  <div className="text-xs font-semibold text-gray-600 dark:text-gray-200">提示</div>
                  <ul className="mt-2 text-sm text-gray-700 space-y-1.5 list-disc pl-5 dark:text-gray-200">
                    <li>
                      每个账号可配置多个桶，也可混用多个 Cloudflare 账号的桶。
                    </li>
                    <li>
                      所有桶配置会绑定到当前登录账号，后续登录可直接继续使用。
                    </li>
                  </ul>
                </div>
              </div>
            </div>
	          ) : fileListLoadingVisual ? (
              <FileListLoadingOverlay gridClassName={fileListGridClass} gridStyle={fileListGridStyle} />
	          ) : fileListError && !loading ? (
            <div className="h-full flex items-center justify-center">
              <div className="w-full max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-6 dark:border-red-900/50 dark:bg-red-950/20">
                <div className="text-sm font-semibold text-red-700 dark:text-red-200">文件列表读取失败</div>
                <div className="mt-2 text-sm leading-relaxed text-red-700/90 dark:text-red-200/90">{fileListError}</div>
                <div className="mt-4">
                  <button
                    onClick={() => {
                      if (/登录.*(失效|重新登录)|unauthorized/i.test(fileListError)) {
                        handleReloginRequired();
                        return;
                      }
                      if (selectedBucket) void fetchFiles(selectedBucket, path, { force: true });
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                  >
                    {/登录.*(失效|重新登录)|unauthorized/i.test(fileListError) ? "重新登录" : "重新读取"}
                  </button>
                </div>
              </div>
            </div>
          ) : isGlobalFileSearch && searchLoading && searchResults.length === 0 ? (
            <div className="flex h-full min-h-64 items-center justify-center px-6">
              <div role="status" className="flex flex-col items-center text-center">
                <FadeArc aria-hidden="true" className="h-7 w-7 text-blue-500 dark:text-blue-300" />
                <p className="mt-3 text-sm font-medium text-gray-700 dark:text-gray-200">正在搜索“{searchTerm.trim()}”</p>
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">正在当前存储桶的全部文件中查找</p>
              </div>
            </div>
          ) : filteredFiles.length === 0 && !loading && !searchLoading && !searchMoreLoading && !(isGlobalFileSearch && searchCursor) ? (
            <div className="flex min-h-full flex-col">
              <div className="flex min-h-64 flex-1 flex-col items-center justify-center text-gray-400 dark:text-gray-400">
                <div className="w-24 h-24 bg-gray-50 rounded-full flex items-center justify-center mb-4 dark:bg-gray-950">
                  <Folder className="w-10 h-10 text-gray-300 dark:text-gray-600" />
                </div>
                <p className="text-sm font-normal">
                  {isGlobalFileSearch && searchError
                    ? "搜索暂时失败，请重试"
                    : searchTerm.trim()
                      ? "未找到匹配内容"
                      : isFavoritesSpace
                        ? "收藏夹为空"
                        : isTrashSpace
                          ? hasRecycleFilters
                            ? "未找到匹配的回收文件"
                            : "回收站为空"
                          : "文件夹为空"}
                </p>
              </div>
              {fileListLoadMore}
            </div>
          ) : (
            <React.Fragment>
                <div className="flex h-full min-h-0 flex-col overflow-hidden">
                  <div
                    ref={fileListHeaderRef}
                    className={`${workspaceStyles.listHeader} shrink-0 border-b px-3 py-2 text-[11px] font-semibold md:px-4 md:py-2.5 md:pr-[calc(0.5rem_+_var(--file-list-body-gutter,0px))] md:text-xs ${
                      useMobileLineList
                        ? `flex items-center md:grid ${fileListGridClass} md:items-center md:gap-x-0`
                        : "flex items-center gap-2"
                    }`}
                    style={fileListGridStyle}
                  >
                    <div className="w-7 flex items-center justify-start">
                      <FileSelectionCheckbox
                        label="全选已显示文件"
                        checked={visibleFiles.length > 0 && visibleFiles.every((f) => selectedKeys.has(f.key))}
                        indeterminate={visibleFiles.some((f) => selectedKeys.has(f.key)) && !visibleFiles.every((f) => selectedKeys.has(f.key))}
                        onChange={(shouldSelect) => {
                          const next = new Set(selectedKeys);
                          if (shouldSelect) {
                            for (const f of visibleFiles) next.add(f.key);
                          } else {
                            for (const f of visibleFiles) next.delete(f.key);
                          }
                          setSelectedKeys(next);
                        }}
                      />
                    </div>
                    <div className="flex-1 min-w-0 flex items-center gap-px">
                      <span className="flex min-w-0 items-center gap-0.5 overflow-hidden text-[13px] md:hidden">
                        {isGlobalFileSearch ? (
                          <span className="flex min-w-0 items-center gap-1.5 truncate font-medium text-blue-600 dark:text-blue-300">
                            <Search className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">搜索结果 · “{searchTerm.trim()}”</span>
                          </span>
                        ) : isTrashSpace ? <span className="truncate">{fileSpaceRootLabel}</span> : (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setPath([]);
                              setSearchTerm("");
                            }}
                            className="shrink-0 rounded-sm px-0.5 text-left transition-colors active:text-blue-600 dark:active:text-blue-300"
                          >
                            {fileSpaceRootLabel}
                          </button>
                        )}
                        {isFolderBrowseSpace ? path.map((folder, index) => (
                          <React.Fragment key={`${index}-${folder}`}>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-slate-600" />
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleBreadcrumbClick(index);
                              }}
                              className="min-w-0 truncate rounded-sm px-0.5 text-left transition-colors active:text-blue-600 dark:active:text-blue-300"
                              title={folder}
                            >
                              {folder}
                            </button>
                          </React.Fragment>
                        )) : null}
                      </span>
                      <span className="hidden md:inline">名称</span>
                      {!isTrashSpace ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFileSortByKey("name");
                            }}
                            className={`hidden h-6 w-6 items-center justify-center rounded-sm md:inline-flex transition-colors ${
                              fileSortKey === "name"
                                ? "text-blue-600 dark:text-blue-300"
                                : "text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400"
                            }`}
                            title={`名称排序（${fileSortKey === "name" ? (fileSortDirection === "asc" ? "升序" : "降序") : "未启用"}）`}
                            aria-label="按名称排序"
                          >
                            <SortTriangleIcon active={fileSortKey === "name"} direction={fileSortDirection} />
                          </button>
                          <div className="md:hidden">
                            <SortControl
                              disabled={!selectedBucket || loading || fileListLoadingVisual || searchLoadingVisual}
                              sortKey={fileSortKey}
                              sortDirection={fileSortDirection}
                              onChange={applyFileSort}
                              compact
                              small
                            />
                          </div>
                        </>
                      ) : null}
                      {selectedSummaryLabel ? (
                        <span className="ml-2 min-w-0 truncate rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-medium leading-none text-blue-600 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                          已选 {selectedSummaryLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="ml-auto shrink-0 md:hidden">
                      {isTrashSpace ? null : <ViewModeToggle value={fileViewMode} onChange={changeFileViewMode} compact />}
                    </div>
                    {useMobileLineList ? (
	                    <div className="group relative hidden w-20 shrink-0 items-center justify-start gap-px text-left md:flex md:w-auto md:self-stretch md:pl-3">
                      {!isTrashSpace ? <FileListColumnResizeHandle column="type" label="类型" /> : null}
                      <span>类型</span>
                      {!isTrashSpace ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFileSortByKey("type");
                          }}
                          className={`h-5 w-5 items-center justify-center rounded-sm inline-flex transition-colors ${
                            fileSortKey === "type"
                              ? "text-blue-600 dark:text-blue-300"
                              : "text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400"
                          }`}
                          title={`类型排序（${fileSortKey === "type" ? (fileSortDirection === "asc" ? "升序" : "降序") : "未启用"}）`}
                          aria-label="按类型排序"
                        >
                          <SortTriangleIcon active={fileSortKey === "type"} direction={fileSortDirection} />
                        </button>
                      ) : null}
                    </div>
                    ) : null}
                    {useMobileLineList ? (
                    <div className="group relative hidden w-24 shrink-0 items-center justify-start gap-px text-left md:flex md:w-auto md:self-stretch md:pl-3">
                      {!isTrashSpace ? <FileListColumnResizeHandle column="size" label="大小" /> : null}
                      <span>大小</span>
                      {!isTrashSpace ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFileSortByKey("size");
                          }}
                          className={`h-5 w-5 items-center justify-center rounded-sm inline-flex transition-colors ${
                            fileSortKey === "size"
                              ? "text-blue-600 dark:text-blue-300"
                              : "text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400"
                          }`}
                          title={`大小排序（${fileSortKey === "size" ? (fileSortDirection === "asc" ? "升序" : "降序") : "未启用"}）`}
                          aria-label="按大小排序"
                        >
                          <SortTriangleIcon active={fileSortKey === "size"} direction={fileSortDirection} />
                        </button>
                      ) : null}
                    </div>
                    ) : null}
                    {useMobileLineList && !isTrashSpace ? (
                    <div className="group relative hidden w-[132px] shrink-0 items-center justify-start gap-px text-left md:flex md:w-auto md:self-stretch md:pl-3">
                      <FileListColumnResizeHandle column="time" label="修改时间" />
                      <span>修改时间</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFileSortByKey("time");
                        }}
                        className={`h-5 w-5 items-center justify-center rounded-sm inline-flex transition-colors ${
                          fileSortKey === "time"
                            ? "text-blue-600 dark:text-blue-300"
                            : "text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400"
                        }`}
                        title={`时间排序（${fileSortKey === "time" ? (fileSortDirection === "asc" ? "升序" : "降序") : "未启用"}）`}
                        aria-label="按时间排序"
                      >
                        <SortTriangleIcon active={fileSortKey === "time"} direction={fileSortDirection} />
                      </button>
                    </div>
                    ) : null}
                    {useMobileLineList && isTrashSpace ? (
                      <>
                        <div className="hidden min-w-0 text-left md:block md:pl-3">
                          <span>原始路径</span>
                        </div>
                        <div className="hidden text-left md:block md:pl-3">
                          <span>删除人</span>
                        </div>
                        <div className="hidden items-center justify-start gap-px text-left md:flex md:pl-3">
                          <span>删除时间</span>
                          <span className="inline-flex h-5 w-5 items-center justify-center text-blue-600 dark:text-blue-300" title="按删除时间倒序排列">
                            <SortTriangleIcon active direction="desc" />
                          </span>
                        </div>
                      </>
                    ) : null}
                  </div>
                  <div ref={bindFileListScroll} className="r2-scrollbar min-h-0 flex-1 overflow-y-auto">
                    <div className="flex min-h-full flex-col">
                  {useMobileLineList ? (
                    <div>
                      {visibleFiles.map((file) => {
                        const checked = selectedKeys.has(file.key);
                        const active = checked || selectedItem?.key === file.key;
                        return (
                          <div
                            key={file.key}
                            data-mobile-selection-item
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isMobile || fileOpenMode === "single") {
                                if (mobileLongPressHandledRef.current) {
                                  mobileLongPressHandledRef.current = false;
                                  return;
                                }
                                if (file.type === "folder") attemptEnterFolder(file);
                                else previewItem(file);
                                return;
                              }
                              setSelectedItem(file);
                              setSelectedKeys((prev) => {
                                if (prev.size === 1 && prev.has(file.key)) return prev;
                                return new Set([file.key]);
                              });
                            }}
	                            onDoubleClick={(e) => {
	                              e.stopPropagation();
	                              if (isMobile || fileOpenMode === "single") return;
	                              if (file.type === "folder") attemptEnterFolder(file);
	                              else previewItem(file);
	                            }}
	                            onContextMenu={(e) => openFileContextMenu(e, file)}
	                            onTouchStart={() => isMobile && startMobileLongPress(file)}
	                            onTouchEnd={clearMobileLongPress}
	                            onTouchCancel={clearMobileLongPress}
	                            data-selected={active}
	                            className={`${workspaceStyles.fileRow} group flex min-h-[58px] cursor-pointer items-center border-b px-3 py-2 text-sm md:grid md:min-h-14 md:items-center md:gap-x-0 md:px-4 md:py-3 md:pr-2 ${fileListGridClass}`}
                              style={fileListGridStyle}
                          >
                            <div className="w-7 flex items-center justify-start">
                              <FileSelectionCheckbox
                                label={`选择：${file.name}`}
                                checked={checked}
                                onChange={(nextChecked) => {
                                  const next = new Set(selectedKeys);
                                  if (nextChecked) next.add(file.key);
                                  else next.delete(file.key);
                                  setSelectedKeys(next);
                                  setSelectedItem(nextChecked ? file : null);
                                }}
                              />
                            </div>
                            <div className="flex-1 min-w-0 flex items-center gap-2.5 md:gap-3 pr-2">
                              <div className="shrink-0 relative">
                                {getIcon(file.type, file.name, isMobile ? "mobile" : "sm")}
                                <FileStateBadges locked={file.type === "folder" && Boolean(file.locked)} favorite={Boolean(file.isFavorite)} />
                              </div>
                              <div className="min-w-0 flex-1">
                                {inlineRenameKey === file.key ? (
                                  renderInlineRenameEditor(file, "list")
                                ) : (
                                  <div className="min-w-0 flex items-center gap-2">
                                    <div
                                      className="truncate font-medium transition-colors duration-200 ease-out group-hover:text-blue-600 group-data-[selected=true]:font-bold dark:group-hover:text-blue-300"
                                      title={file.name}
                                    >
                                      {file.name}
                                    </div>
                                    {file.hasNameConflict ? (
                                      <span title="当前目录存在同名或大小写冲突的文件/文件夹" className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[10px] font-medium leading-none text-amber-700 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
                                        同名
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                                {file.type !== "folder" ? (
                                  <div className="mt-1 flex items-center gap-1.5 text-[11px] leading-none text-gray-400 md:hidden dark:text-gray-500">
                                    <span>{formatSize(file.size)}</span>
                                    <span className="text-gray-300 dark:text-gray-600">|</span>
                                    <span className="truncate">{isTrashSpace ? `删：${formatDateOnly(file.deletedAt)}` : formatDateOnly(file.lastModified)}</span>
                                  </div>
                                ) : null}
                                {isTrashSpace ? (
                                  <div className="mt-1 truncate text-[11px] text-gray-400 md:hidden dark:text-gray-500">
                                    原路径：{file.originalPath || "全部文件"} · 删除人：{file.deletedBy || "-"}
                                  </div>
                                ) : null}
                              </div>
                            </div>
	                            <div className="hidden min-w-0 w-20 shrink-0 truncate text-left text-xs text-gray-500 md:block md:w-auto md:pl-3 dark:text-gray-400" title={getFileTypeLabel(file)}>
                              {getFileTypeLabel(file)}
                            </div>
                            <div className="hidden min-w-0 w-24 shrink-0 truncate text-left text-xs text-gray-500 md:block md:w-auto md:pl-3 dark:text-gray-400" title={formatSize(file.size)}>
                              {formatSize(file.size)}
                            </div>
                            {!isTrashSpace ? (
                            <div className="hidden min-w-0 w-[132px] shrink-0 truncate whitespace-nowrap text-left text-xs text-gray-500 md:block md:w-auto md:pl-3 dark:text-gray-400" title={detailsPanelCollapsed ? formatStandardDateTimeMinute(file.lastModified) : formatDateOnly(file.lastModified)}>
                              {detailsPanelCollapsed ? formatStandardDateTimeMinute(file.lastModified) : formatDateOnly(file.lastModified)}
                            </div>
                            ) : null}
                            {isTrashSpace ? (
                              <>
                                <div className="hidden min-w-0 truncate text-left text-xs text-gray-500 md:block md:pl-3 dark:text-gray-400" title={file.originalPath || "全部文件"}>
                                  {file.originalPath || "全部文件"}
                                </div>
                                <div className="hidden truncate text-left text-xs text-gray-500 md:block md:pl-3 dark:text-gray-400" title={file.deletedByEmail || file.deletedBy || ""}>
                                  {file.deletedBy || "-"}
                                </div>
                                <div className="hidden text-left text-xs text-gray-500 md:block md:pl-3 dark:text-gray-400">
                                  {formatDateOnly(file.deletedAt)}
                                </div>
                              </>
                            ) : null}
                            <div className="w-12 flex justify-end md:hidden">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedItem(file);
                                  setMobileDetailOpen(true);
                                }}
                                className="h-9 w-9 translate-x-1.5 inline-flex items-center justify-center rounded-md text-gray-500 hover:bg-blue-50/70 hover:text-blue-600 active:scale-95 transition dark:text-gray-300 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"
                                aria-label="操作"
                                title="操作"
                              >
                                <Ellipsis className="h-5 w-5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3 sm:p-4">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
                        {visibleFiles.map((file) => {
                          const checked = selectedKeys.has(file.key);
                          const active = checked || selectedItem?.key === file.key;
                          return (
                            <div
                              key={file.key}
                              data-mobile-selection-item
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isMobile || fileOpenMode === "single") {
                                  if (file.type === "folder") attemptEnterFolder(file);
                                  else previewItem(file);
                                  return;
                                }
                                setSelectedItem(file);
                                setSelectedKeys((prev) => {
                                  if (prev.size === 1 && prev.has(file.key)) return prev;
                                  return new Set([file.key]);
                                });
                              }}
	                              onDoubleClick={(e) => {
	                                e.stopPropagation();
	                                if (isMobile || fileOpenMode === "single") return;
	                                if (file.type === "folder") attemptEnterFolder(file);
	                                else previewItem(file);
	                              }}
	                              onContextMenu={(e) => openFileContextMenu(e, file)}
	                              data-selected={active}
	                              className={`${workspaceStyles.fileCard} group relative cursor-pointer rounded-xl border p-3 transition-colors`}
                            >
                              <div className="absolute left-2 top-2 z-10">
                                <FileSelectionCheckbox
                                  label={`选择：${file.name}`}
                                  checked={checked}
                                  onChange={(nextChecked) => {
                                    const next = new Set(selectedKeys);
                                    if (nextChecked) next.add(file.key);
                                    else next.delete(file.key);
                                    setSelectedKeys(next);
                                  }}
                                />
                              </div>
                              <div className="absolute right-2 top-2 z-10 md:hidden">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedItem(file);
                                    setMobileDetailOpen(true);
                                  }}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-blue-50/70 hover:text-blue-600 active:scale-95 transition dark:text-gray-300 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"
                                  aria-label="操作"
                                  title="操作"
                                >
                                  <Ellipsis className="h-5 w-5" />
                                </button>
                              </div>

                              <div className="flex min-h-[9.5rem] flex-col pt-6">
                                <div className="flex h-16 items-center justify-center">
                                  <div className="relative">
                                    {getIcon(file.type, file.name, "xl")}
                                    <FileStateBadges locked={file.type === "folder" && Boolean(file.locked)} favorite={Boolean(file.isFavorite)} large />
                                  </div>
                                </div>
                                <div
                                  className="mt-3 min-w-0 text-center text-sm font-medium text-gray-900 transition-colors group-hover:text-blue-600 dark:text-gray-100 dark:group-hover:text-blue-300"
                                  title={file.name}
                                >
                                  {inlineRenameKey === file.key ? (
                                    renderInlineRenameEditor(file, "grid")
                                  ) : (
                                    <span className="block truncate">{file.name}</span>
                                  )}
                                </div>
                                <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] leading-none text-gray-400 dark:text-gray-500">
                                  <span className="truncate text-[11px] leading-none text-gray-400 dark:text-gray-500">
                                    {formatSize(file.size)}
                                  </span>
                                  <span className="text-gray-300 dark:text-gray-600">|</span>
                                  <span className="truncate">
                                    {formatDateOnly(file.lastModified)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {fileListLoadMore}
                    </div>
                  </div>
                </div>
            </React.Fragment>
          )}
        </div>
        </>
        )}
      </main>

      {isTrashSpace && !activeSettingsTab && !auditLogOpen && !shareManagePageOpen && !messagesPageOpen ? (
        <div className={`${workspaceStyles.toolbar} absolute right-0 top-0 z-30 hidden h-16 w-[19rem] border-b md:block`}>
          <AccountMenuHeader className="w-full" />
        </div>
      ) : null}

      {/* 桌面端：右侧账号入口 + 信息面板 */}
      {!isTrashSpace && !activeSettingsTab && !auditLogOpen && !shareManagePageOpen && !messagesPageOpen ? <div className={`relative hidden w-[19rem] shrink-0 flex-col border-l-0 bg-transparent md:flex ${detailsPanelCollapsed ? "pointer-events-none" : ""}`}>
        <div
          ref={accountMenuRef}
          className={`${workspaceStyles.toolbar} pointer-events-auto relative z-40 flex h-16 min-w-[19rem] shrink-0 items-center border-b px-4`}
          onMouseEnter={() => {
            setAccountMenuOpen(true);
            if (canReviewPermissionRequest) {
              void fetchMeInfo();
              void fetchPermissionRequests({ silent: true });
            }
          }}
          onMouseLeave={() => setAccountMenuOpen(false)}
        >
          <button
            type="button"
            onClick={() => setAccountMenuOpen(true)}
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            className={`${workspaceStyles.control} group flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-left transition-colors active:scale-[0.99]`}
            title="账号中心"
            aria-label="账号中心"
          >
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white shadow-sm shadow-blue-600/20">
              {accountInitial}
              {pendingReviewRequestCount > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-white dark:ring-gray-900">
                  {pendingReviewRequestLabel}
                </span>
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-gray-900 group-hover:text-blue-700 dark:text-gray-100 dark:group-hover:text-blue-200">
                  {displayName}
                </span>
                <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-[1px] text-[10px] font-medium leading-none text-blue-600 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
                  {roleLabel}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-gray-500 dark:text-gray-400">
                {auth?.email || "未读取到邮箱"}
              </span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-[color,transform] duration-200 group-hover:text-blue-500 dark:text-gray-500 ${accountMenuOpen ? "rotate-180" : ""}`} />
          </button>
          {accountMenuOpen ? (
            <div
              role="menu"
              className="r2-account-popover r2-popover-enter absolute right-3 top-full z-30 w-72 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.03] dark:border-gray-700 dark:bg-gray-900 dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] dark:ring-white/[0.05]"
            >
              <div className="bg-blue-600 px-4 py-4 text-white">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/95 text-base font-semibold text-blue-600 shadow-sm">
                    {accountInitial}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="truncate text-base font-semibold">{displayName}</div>
                      <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold leading-none text-white ring-1 ring-white/25">
                        {roleLabel}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-blue-100">{auth?.email || "未读取到邮箱"}</div>
                  </div>
                </div>
              </div>
              <div className="p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setAccountCenterOpen(true);
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <UserCircle2 className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                账号中心
              </button>
              {canViewTeamConsole && meInfo?.profile.role !== "member" ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setTeamConsoleOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <Users className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  团队管理
                </button>
              ) : canReadTeamMembers ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    openTeamMemberViewerDialog();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <Users className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  我的团队
                </button>
              ) : null}
              {(canAddBucket || canEditBucket) ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setAccountCenterOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <HardDrive className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  存储配置
                </button>
              ) : null}
              {canReviewPermissionRequest ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    openPermissionReviewMessages();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <ShieldCheck className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  <span className="min-w-0 flex-1">权限审批</span>
                  {pendingReviewRequestCount > 0 ? (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
                      {pendingReviewRequestLabel}
                    </span>
                  ) : null}
                </button>
              ) : canOpenPermissionOverview ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setPermissionOverviewOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <ShieldCheck className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  我的权限
                </button>
              ) : canCreatePermissionRequest ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setPermissionRequestOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <ShieldCheck className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  权限申请
                </button>
              ) : null}
              {canConfigurePreviewSource ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openSystemSettings("preview")}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <Settings2 className="h-[1.125rem] w-[1.125rem] shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.8} />
                  预览源配置
                </button>
              ) : null}
              <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setLogoutOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-[1.125rem] w-[1.125rem] shrink-0" strokeWidth={1.8} />
                退出登录
              </button>
              </div>
            </div>
          ) : null}
        </div>
        <div className={`${workspaceStyles.rail} pointer-events-auto absolute bottom-0 right-0 top-16 min-h-0 overflow-hidden border-l transition-[width] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${detailsPanelCollapsed ? "w-11" : "w-[19rem]"}`}>
          {detailsPanelCollapsed ? (
            <div className="flex h-full flex-col items-center">
              <button
                type="button"
                onClick={expandDetailsPanel}
                className={`${workspaceStyles.control} mt-2 inline-flex w-8 flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-xs text-gray-500 transition-colors hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-300`}
                aria-label="展开详细信息"
                title="展开详细信息"
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="whitespace-nowrap text-[11px] leading-none">展开</span>
              </button>
            </div>
          ) : detailsPanelContentVisible ? (
            <div className="ml-auto h-full w-[19rem] min-w-[19rem]">
              <DetailsPanel embedded onCollapse={collapseDetailsPanel} />
            </div>
          ) : null}
        </div>
      </div> : null}

      {mobileSelectionBarMounted && !inlineRenameKey && visibleMobileSelectionActions.length > 0 ? (
        <div
          ref={mobileSelectionBarRef}
          className={`fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-[36rem] transform-gpu overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_50px_rgba(15,23,42,0.22),0_3px_10px_rgba(15,23,42,0.10)] ring-1 ring-blue-500/10 md:hidden dark:border-slate-600 dark:bg-slate-800 dark:shadow-[0_22px_58px_rgba(0,0,0,0.62),0_4px_14px_rgba(0,0,0,0.34)] dark:ring-blue-400/25 ${selectedKeys.size > 0 ? "r2-mobile-selection-bar-enter" : "r2-mobile-selection-bar-exit pointer-events-none"}`}
        >
          <div className="-mx-1.5 -mt-1.5 mb-1 flex min-h-9 items-center justify-between rounded-t-2xl bg-blue-50/85 px-3 py-1 text-[13px] leading-4 text-blue-700 dark:bg-blue-400/10 dark:text-blue-200">
            <span className="font-normal">选中 {selectedKeys.size || mobileSelectionCountRef.current} 项</span>
            <button
              type="button"
              disabled={Boolean(selectionActionLoading) || allLoadingVisual}
              onClick={() => {
                setSelectedKeys(new Set());
                setSelectedItem(null);
              }}
              className="inline-flex min-h-8 min-w-[4.5rem] items-center justify-end gap-1 px-0 text-[13px] font-normal text-blue-700 transition-colors active:text-blue-900 disabled:cursor-wait disabled:opacity-60 dark:text-blue-200 dark:active:text-blue-100"
              title="取消选择"
            >
              <X className="h-3.5 w-3.5" />
              取消
            </button>
          </div>
          <div className="grid min-w-0 grid-flow-col auto-cols-fr items-stretch gap-1">
            {visibleMobileSelectionActions.map((action) => (
              <button
                key={action.id}
                type="button"
                disabled={Boolean(selectionActionLoading) || allLoadingVisual}
                onClick={action.onClick}
                className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium transition-colors active:scale-95 disabled:cursor-wait disabled:opacity-70 ${
                  action.danger
                    ? "text-red-600 active:bg-red-50 dark:text-red-300 dark:active:bg-red-950/35"
                    : "text-slate-600 active:bg-blue-50 active:text-blue-700 dark:text-slate-100 dark:active:bg-slate-700 dark:active:text-blue-200"
                }`}
                title={action.label}
              >
                {selectionActionLoading === action.id || allLoadingVisual ? <FadeArc aria-hidden="true" className="h-5 w-5" /> : action.icon}
                <span className="max-w-full truncate leading-none">{selectionActionLoading === action.id || allLoadingVisual ? "处理中" : action.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {selectionActionLoading ? <div className="fixed inset-0 z-30 cursor-wait" aria-hidden="true" /> : null}

      {/* 移动端：文件操作弹窗 */}
	      <div inert={!mobileDetailOpen} className={`fixed inset-0 z-50 md:hidden ${mobileDetailOpen ? "" : "pointer-events-none"}`}>
	        <button
	          type="button"
	          aria-label="关闭文件操作"
	          onClick={() => setMobileDetailOpen(false)}
	          className={`absolute inset-0 bg-black/40 transition-opacity ${mobileDetailOpen ? "opacity-100" : "opacity-0"}`}
	        />
	        <div
	          className={`absolute inset-x-0 bottom-0 transition-transform duration-200 ${
	            mobileDetailOpen ? "translate-y-0" : "translate-y-full"
	          }`}
	          onClick={(e) => e.stopPropagation()}
	        >
	          <div className="h-[70dvh] overflow-hidden rounded-t-2xl border-t border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900">
	            <DetailsPanel compact embedded onClose={() => setMobileDetailOpen(false)} />
	          </div>
	        </div>
	      </div>

      {/* 旧版：右侧信息面板（已弃用） */}
      {false ? (
      <div className="w-80 bg-white border-l border-gray-200 flex flex-col shadow-sm z-10">
        <div className="p-5 border-b border-gray-100">
          <h2 className="font-bold text-gray-800 text-sm uppercase tracking-wide">详细信息</h2>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {selectedItem ? (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="flex flex-col items-center">
                <div className="w-24 h-24 bg-gray-50 rounded-2xl border border-gray-100 flex items-center justify-center mb-4 shadow-sm">
                  {getIcon(selectedItem!.type, selectedItem!.name)}
                </div>
                <h3 className="font-semibold text-gray-900 text-center break-all px-2 leading-snug">{selectedItem!.name}</h3>
                <div className="mt-2 text-center text-xs text-gray-500">
                  {getFileTypeLabel(selectedItem!)}
                  {selectedItem!.type === "file" ? ` · ${formatSize(selectedItem!.size)}` : ""}
                  {selectedItem!.lastModified ? ` · ${formatDateOnly(selectedItem!.lastModified)}` : ""}
                </div>
              </div>
              
              <div className="space-y-0 text-sm border rounded-lg border-gray-100 overflow-hidden">
                <div className="flex justify-between p-3 bg-gray-50/50 border-b border-gray-100">
                  <span className="text-gray-500">类型</span>
                  <span className="text-gray-900 font-medium">{selectedItem!.type === "folder" ? getFileTypeLabel(selectedItem!) : "文件"}</span>
                </div>
                <div className="flex justify-between p-3 bg-white border-b border-gray-100">
                  <span className="text-gray-500">大小</span>
                  <span className="text-gray-900 font-medium">{formatSize(selectedItem!.size)}</span>
                </div>
                <div className="flex justify-between p-3 bg-gray-50/50">
                  <span className="text-gray-500">修改时间</span>
                  <span className="text-gray-900 font-medium text-right text-xs">
                    {formatDateYmd(selectedItem!.lastModified)}
                  </span>
                </div>
              </div>

              {selectedItem!.type === "folder" ? (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    onClick={() => attemptEnterFolder(selectedItem!)}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors col-span-2"
                  >
                    <FolderOpen className="w-4 h-4" />
                    打开文件夹
                  </button>
                  <button
                    onClick={handleRename}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <TextCursorInput className="w-4 h-4" />
                    重命名
                  </button>
                  <button
                    onClick={() => handleMoveOrCopy("move")}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    移动
                  </button>
                  <button
                    onClick={() => handleMoveOrCopy("copy")}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Copy className="w-4 h-4" />
                    复制
                  </button>
                  <button
                    onClick={handleDelete}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    删除
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    onClick={() => previewItem(selectedItem!)}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors col-span-2"
                  >
                    <Eye className="w-4 h-4" />
                    预览
                  </button>
                  <button
                    onClick={() => downloadItem(selectedItem!)}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    下载
                  </button>
                  <button
                    onClick={handleRename}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <TextCursorInput className="w-4 h-4" />
                    重命名
                  </button>
                  <button
                    onClick={() => handleMoveOrCopy("move")}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    移动
                  </button>
                  <button
                    onClick={() => handleMoveOrCopy("copy")}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-blue-600 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Copy className="w-4 h-4" />
                    复制
                  </button>
                  <button
                    onClick={handleDelete}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-gray-200 text-red-600 hover:bg-red-50 hover:border-red-200 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    删除
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Search className="w-6 h-6 text-gray-300" />
              </div>
              <p className="text-gray-500 text-sm">选择一个文件以查看详情<br/>或进行管理</p>
            </div>
          )}

        </div>
        
        <div className="p-4 border-t border-gray-100 bg-gray-50 text-[10px] text-gray-400 text-center">
          <span>版本号：V2.0</span>
        </div>
      </div>
	      ) : null}

      <Modal
        open={messageClearOpen}
        title="销毁聊天记录"
        showHeaderClose
        closeOnBackdropClick={!messageClearSubmitting}
        panelClassName="max-w-[94vw] sm:max-w-lg"
        onClose={() => { if (!messageClearSubmitting) setMessageClearOpen(false); }}
        footer={<div className="flex items-center justify-end gap-2"><button type="button" disabled={messageClearSubmitting} onClick={() => setMessageClearOpen(false)} className={MODAL_CANCEL_BUTTON_CLASS}>取消</button><button type="button" disabled={messageClearSubmitting || (messageClearMode === "range" && (!messageClearFrom || !messageClearTo))} onClick={() => void clearMessageConversation()} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40">{messageClearSubmitting ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}确认销毁</button></div>}
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 dark:border-gray-800 dark:bg-gray-900/60"><div className="text-xs text-gray-400">当前会话</div><div className="mt-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100">{selectedMessagePeerId === "system" ? "系统消息" : selectedMessagePeerId === "group" ? meInfo?.team.name || "团队群聊" : messageMembers.find((member) => member.userId === selectedMessagePeerId)?.displayName || "单独聊天"}</div></div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMessageClearMode("range")} className={`rounded-xl border px-3 py-3 text-left transition-colors ${messageClearMode === "range" ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-200" : "border-gray-200 hover:border-blue-300 dark:border-gray-700"}`}><span className="block text-sm font-medium">按日期范围销毁</span><span className="mt-1 block text-[11px] text-gray-400">仅销毁所选日期内的记录</span></button>
            <button type="button" onClick={() => setMessageClearMode("all")} className={`rounded-xl border px-3 py-3 text-left transition-colors ${messageClearMode === "all" ? "border-red-400 bg-red-50 text-red-700 dark:bg-red-950/25 dark:text-red-200" : "border-gray-200 hover:border-red-300 dark:border-gray-700"}`}><span className="block text-sm font-medium">全部销毁</span><span className="mt-1 block text-[11px] text-gray-400">销毁当前会话全部记录</span></button>
          </div>
          {messageClearMode === "range" ? <div className="grid grid-cols-1 gap-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3 sm:grid-cols-2 dark:border-blue-950/70 dark:bg-blue-950/15"><label className="text-xs text-gray-500 dark:text-gray-400">开始日期<input type="date" value={messageClearFrom} max={messageClearTo || undefined} onChange={(event) => setMessageClearFrom(event.target.value)} className="mt-1.5 h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-sm text-gray-700 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200" /></label><label className="text-xs text-gray-500 dark:text-gray-400">结束日期<input type="date" value={messageClearTo} min={messageClearFrom || undefined} onChange={(event) => setMessageClearTo(event.target.value)} className="mt-1.5 h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-sm text-gray-700 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200" /></label></div> : null}
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-5 text-red-700 dark:border-red-900/70 dark:bg-red-950/25 dark:text-red-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{selectedMessagePeerId === "group" ? "将从数据库销毁您收到的群消息以及您发送的消息副本，销毁后不可恢复。" : selectedMessagePeerId === "system" ? "将从数据库销毁当前账号的系统消息，销毁后不可恢复。" : "单聊记录由双方共享；从数据库销毁后，双方均无法恢复这些记录。"}</span></div>
        </div>
      </Modal>

      <Modal
        open={Boolean(messageForwardTarget)}
        title="转发消息"
        showHeaderClose
        panelClassName="max-w-[94vw] sm:max-w-md"
        contentClassName="p-3"
        onClose={() => { if (!messageForwardSending) setMessageForwardTarget(null); }}
      >
        {messageForwardTarget ? <div className="space-y-3">
          <div className="max-h-24 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-justify text-xs leading-[1.125rem] text-gray-600 [text-justify:inter-character] dark:border-gray-800 dark:bg-gray-950/50 dark:text-gray-300">{parseMessageQuote(messageForwardTarget.body).body}</div>
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">选择转发到</div>
          <div className="max-h-[52vh] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            <button type="button" disabled={messageForwardSending} onClick={() => void forwardTextMessage("group")} className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-indigo-50 disabled:opacity-50 dark:hover:bg-indigo-950/25"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white"><UsersRound className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">{meInfo?.team.name || "团队群聊"}</span><span className="block text-[11px] text-gray-400">{messageMembers.length} 位团队成员</span></span>{messageForwardSending ? <FadeArc aria-hidden="true" className="h-4 w-4 text-gray-400" /> : <ChevronRight className="h-4 w-4 text-gray-300" />}</button>
            {messageMembers.filter((member) => member.userId !== meInfo?.profile.userId).map((member) => <button key={member.userId} type="button" disabled={messageForwardSending} onClick={() => void forwardTextMessage(member.userId)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-blue-50 disabled:opacity-50 dark:hover:bg-blue-950/25"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-sm font-medium text-white">{Array.from(member.displayName || "员")[0]?.toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">{member.displayName || "未命名成员"}</span><span className="block truncate text-[11px] text-gray-400">{member.email || getRoleLabel(member.role)}</span></span><ChevronRight className="h-4 w-4 text-gray-300" /></button>)}
          </div>
        </div> : null}
      </Modal>

      <Modal
        open={messageFilePickerOpen}
        title="从全部文件选择"
        loading={messageFilePickerLoading}
        loadingLabel="正在读取文件列表…"
        containerClassName="!p-1 sm:!p-4"
        panelClassName="h-[calc(100dvh-0.5rem)] max-h-[calc(100dvh-0.5rem)] max-w-none rounded-md sm:h-[680px] sm:max-h-[calc(100dvh-2rem)] sm:max-w-2xl sm:rounded-lg"
        contentClassName="flex min-h-0 flex-col overflow-hidden p-0"
        showHeaderClose
        onClose={() => { if (!messageSending) setMessageFilePickerOpen(false); }}
        footer={
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <span className="text-[11px] leading-4 text-gray-500 dark:text-gray-400 sm:text-xs">已选择 {Object.keys(messageFilePickerSelected).length} 项，文件和文件夹合计最多 20 项</span>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button type="button" onClick={() => setMessageFilePickerOpen(false)} disabled={messageSending} className={MODAL_CANCEL_BUTTON_CLASS}>取消</button>
              <button type="button" onClick={() => void sendMessage(Object.values(messageFilePickerSelected))} disabled={Object.keys(messageFilePickerSelected).length === 0 || messageSending} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"><SendHorizontal className="h-4 w-4" />发送所选</button>
            </div>
          </div>
        }
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="shrink-0 border-b border-gray-100 dark:border-gray-800">
            <div className="px-3 pt-3 sm:px-4">
              <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={messageFilePickerSearch} onChange={(event) => setMessageFilePickerSearch(event.target.value)} placeholder="搜索当前目录中的文件或文件夹" className="h-10 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100" /></div>
            </div>
            <nav aria-label="当前文件路径" className="mt-2 flex min-h-9 items-center gap-1 overflow-x-auto whitespace-nowrap bg-gray-50/80 px-3 py-1.5 text-xs text-gray-500 dark:bg-gray-900/60 dark:text-gray-400 sm:px-4">
              <button type="button" onClick={() => void loadMessageFilePicker([], messageFilePickerBucketId)} className="shrink-0 font-medium text-blue-600 active:text-blue-700 dark:text-blue-300 sm:rounded-md sm:px-1 sm:py-0.5 sm:hover:bg-blue-50 dark:sm:hover:bg-blue-950/30">全部文件</button>
              {messageFilePickerPath.map((segment, index) => <React.Fragment key={`${segment}-${index}`}><ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-300 dark:text-gray-600" /><button type="button" onClick={() => void loadMessageFilePicker(messageFilePickerPath.slice(0, index + 1), messageFilePickerBucketId)} className="max-w-36 shrink-0 truncate text-left text-gray-600 active:text-blue-600 dark:text-gray-300 dark:active:text-blue-300 sm:rounded-md sm:px-1 sm:py-0.5 sm:hover:bg-gray-100 dark:sm:hover:bg-gray-800">{segment}</button></React.Fragment>)}
            </nav>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1 sm:p-2">
            {messageFilePickerLoading ? <div className="flex min-h-72 items-center justify-center text-sm text-gray-400"><RefreshCw className="mr-2 h-4 w-4 animate-spin" />正在读取全部文件...</div> : (() => {
              const term = messageFilePickerSearch.trim().toLowerCase();
              const visibleItems = messageFilePickerItems.filter((item) => !term || item.name.toLowerCase().includes(term));
              if (visibleItems.length === 0) return <div className="flex min-h-72 flex-col items-center justify-center text-sm text-gray-400"><FileIcon className="mb-3 h-9 w-9" />当前目录暂无匹配文件</div>;
              return <div className="divide-y divide-gray-100 dark:divide-gray-800">{visibleItems.map((item) => {
                const selected = Boolean(messageFilePickerSelected[item.key]);
                return <div key={item.key} className={`flex min-h-14 items-center transition-colors ${selected ? "bg-blue-50 dark:bg-blue-950/25" : "active:bg-gray-50 dark:active:bg-gray-800/50 sm:hover:bg-gray-50 dark:sm:hover:bg-gray-800/50"}`}>
                  <span className="inline-flex h-11 w-9 shrink-0 items-center justify-center">
                    <FileSelectionCheckbox
                      checked={selected}
                      onChange={() => toggleMessageFilePickerItem(item)}
                      label={`${selected ? "取消选择" : "选择"}${item.type === "folder" ? "文件夹" : "文件"}：${item.name}`}
                    />
                  </span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center">{getIcon(item.type, item.name)}</span>
                  <button type="button" onClick={() => item.type === "folder" ? void loadMessageFilePicker([...messageFilePickerPath, item.name], messageFilePickerBucketId) : toggleMessageFilePickerItem(item)} className="flex min-w-0 flex-1 items-center self-stretch px-2 text-left">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium leading-5 text-gray-800 dark:text-gray-100">{item.name}</span><span className="block truncate text-[11px] font-normal leading-4 text-gray-400">{item.type === "folder" ? "文件夹 · 可勾选发送，点击名称进入" : `${formatSize(item.size)}${item.lastModified ? ` · ${formatDateYmd(item.lastModified)}` : ""}`}</span></span>
                    {item.type === "folder" ? <ChevronRight className="ml-2 h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" /> : null}
                  </button>
                </div>;
              })}</div>;
            })()}
          </div>
        </div>
      </Modal>

      <Modal
        open={messageGroupMembersOpen}
        title={`团队成员（${messageMembers.length}）`}
        showHeaderClose
        panelClassName="max-w-[94vw] sm:max-w-lg"
        contentClassName="p-2"
        onClose={() => setMessageGroupMembersOpen(false)}
      >
        <div className="max-h-[60vh] divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
          {messageMembers.map((member) => {
            const online = isMessageMemberOnline(member);
            return <button key={member.userId} type="button" onClick={() => { setMessageGroupMembersOpen(false); setMessageMemberDetail(member); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-900">
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-normal text-white">
                {Array.from(member.displayName || "员")[0]?.toUpperCase()}
                <span className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-950 ${online ? "bg-blue-500" : "bg-gray-300 dark:bg-gray-600"}`} />
              </span>
              <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-sm font-normal text-gray-900 dark:text-gray-100">{member.displayName || "未命名成员"}</span><span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-normal leading-none text-blue-600 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">{getRoleLabel(member.role)}</span></span><span className="mt-0.5 block truncate text-[11px] font-normal leading-4 text-gray-400">{member.email || "暂无邮箱信息"}</span><span className={`mt-0.5 block truncate text-[10px] font-normal sm:hidden ${online ? "text-blue-600 dark:text-blue-300" : "text-gray-400"}`}>{online ? "当前在线" : `最近登录：${formatStandardDateTimeMinute(member.lastSignInAt)}`}</span></span>
              <span className={`hidden shrink-0 text-[11px] font-normal sm:block ${online ? "text-blue-600 dark:text-blue-300" : "text-gray-400"}`}>{online ? "当前在线" : formatStandardDateTimeMinute(member.lastSignInAt)}</span>
            </button>;
          })}
        </div>
      </Modal>

      <Modal
        open={Boolean(messageMemberDetail)}
        title="成员信息"
        showHeaderClose
        panelClassName="max-w-[94vw] sm:max-w-md"
        onClose={() => setMessageMemberDetail(null)}
      >
        {messageMemberDetail ? <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/25">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-base font-semibold text-white">{Array.from(messageMemberDetail.displayName || "员")[0]?.toUpperCase()}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">{messageMemberDetail.displayName}</div><div className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">{messageMemberDetail.email || "暂无邮箱信息"}</div></div>
            <span className="shrink-0 rounded-full border border-blue-200 bg-white px-2 py-1 text-xs text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">{getRoleLabel(messageMemberDetail.role)}</span>
          </div>
          <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white px-4 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
            <PropertyRow label="姓名" value={messageMemberDetail.displayName || "未命名成员"} />
            <PropertyRow label="邮箱" value={messageMemberDetail.email || <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
            <PropertyRow label="注册时间" value={messageMemberDetail.registeredAt ? formatStandardDateTimeMinute(messageMemberDetail.registeredAt) : <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
            <PropertyRow label="加入团队" value={messageMemberDetail.joinedAt ? formatStandardDateTimeMinute(messageMemberDetail.joinedAt) : <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
            <PropertyRow label="最近登录" value={isMessageMemberOnline(messageMemberDetail) ? <span className="font-normal text-blue-600 dark:text-blue-300">当前在线</span> : messageMemberDetail.lastSignInAt ? formatStandardDateTimeMinute(messageMemberDetail.lastSignInAt) : <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
          </div>
        </div> : null}
      </Modal>

      <Modal
        open={Boolean(uploadConflictDialog)}
        title="发现同名文件"
        zIndex={410}
        onClose={() => resolveUploadConflictDialog("cancel")}
        panelClassName="max-w-lg"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => resolveUploadConflictDialog("cancel")}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消上传
            </button>
            <button
              type="button"
              onClick={() => resolveUploadConflictDialog("keep-both")}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              保留两个
            </button>
            <button
              type="button"
              disabled={!canDeleteObject}
              title={canDeleteObject ? "旧文件会先移入回收站" : "当前身份没有删除文件权限"}
              onClick={() => resolveUploadConflictDialog("replace")}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              替换原文件
            </button>
          </div>
        }
      >
        {uploadConflictDialog ? (
          <p className="text-sm leading-6 text-gray-700 dark:text-gray-200">
            {uploadConflictDialog.count === 1 && uploadConflictDialog.names[0]
              ? <>此位置已存在名为“<span className="text-blue-600 dark:text-blue-300">{uploadConflictDialog.names[0]}</span>”的文件。</>
              : `此位置已有 ${uploadConflictDialog.count} 个文件与正在上传的文件同名。`}
            {canDeleteObject
              ? "你可以保留两个文件，或用正在上传的文件替换原文件。"
              : "你可以保留两个文件，或取消上传；当前账号没有替换权限。"}
          </p>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title ?? "确认操作"}
        zIndex={400}
        onClose={() => resolveConfirmDialog(false)}
        contentClassName={confirmDialog?.description ? "r2-modal-confirm-content" : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => resolveConfirmDialog(false)}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              {confirmDialog?.cancelLabel ?? "取消"}
            </button>
            <button
              type="button"
              onClick={() => resolveConfirmDialog(true)}
              className={`px-4 py-2 rounded-lg text-sm font-medium text-white ${
                confirmDialog?.danger
                  ? "bg-red-600 hover:bg-red-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {confirmDialog?.confirmLabel ?? "确定"}
            </button>
          </div>
        }
      >
        {confirmDialog?.description ? (
          <div className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
            {confirmDialog.description}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={bucketHintOpen}
        title="当前存储桶"
	        description="主页仅展示（不支持切换）；如需切换请在侧边栏/菜单中操作。"
	        onClose={() => setBucketHintOpen(false)}
	        footer={
	          <div className="flex justify-end">
	            <button
	              onClick={() => setBucketHintOpen(false)}
	              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium"
	            >
	              知道了
	            </button>
	          </div>
	        }
	      >
	        <div className="space-y-2">
	          <div className="text-xs text-gray-500 dark:text-gray-400">桶名称</div>
	          <div className="text-base font-semibold text-gray-900 break-all dark:text-gray-100">
	            {selectedBucketDisplayName ?? "未选择"}
	          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(auditActorDetailLog)}
        title="人员详情"
        description={auditActorName}
        panelClassName="max-w-[96vw] sm:max-w-[620px]"
        showHeaderClose
        onClose={() => setAuditActorDetailLog(null)}
      >
        {auditActorDetailLog ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/25">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-base font-semibold text-white shadow-sm shadow-blue-600/20">
                {Array.from(auditActorName.trim())[0]?.toUpperCase() || "员"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">{auditActorName}</div>
                <div className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">{auditActorEmail || "暂无邮箱"}</div>
              </div>
              <span className="shrink-0 rounded-full border border-blue-200 bg-white px-2 py-1 text-xs text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                {auditActorRoleLabel}
              </span>
            </div>

            <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white px-4 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
              <PropertyRow label="用户名" value={auditActorName} />
              <PropertyRow label="邮箱" value={auditActorEmail || <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
              <PropertyRow label="身份" value={auditActorRoleLabel} />
              <PropertyRow label="所属团队" value={meInfo?.team.name || "当前团队"} />
              <PropertyRow label="团队管理" value={objectPropertiesManagerNames || <PropertyUnavailable>暂无可用管理员信息</PropertyUnavailable>} />
              <PropertyRow label="管理邮箱" value={objectPropertiesManagerEmails || <PropertyUnavailable>暂无可用邮箱</PropertyUnavailable>} />
            </div>

          </div>
        ) : null}
      </Modal>

	      <Modal
	        open={folderUnlockOpen}
	        title="解锁文件夹"
        zIndex={340}
        description={
          folderUnlockTarget
            ? `目录：${folderUnlockTarget.folderName || folderUnlockTarget.prefix}`
            : "请输入文件夹加密密码"
        }
        onClose={() => {
          if (folderUnlockSubmitting) return;
          setFolderUnlockOpen(false);
          setFolderUnlockTarget(null);
          setFolderUnlockPasscode("");
          setShowFolderUnlockPasscode(false);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                if (folderUnlockSubmitting) return;
                setFolderUnlockOpen(false);
                setFolderUnlockTarget(null);
                setFolderUnlockPasscode("");
                setShowFolderUnlockPasscode(false);
              }}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={() => {
                void submitFolderUnlock();
              }}
              disabled={folderUnlockSubmitting || !folderUnlockTarget}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <KeyRound className="h-4 w-4" />
              {folderUnlockSubmitting ? "解锁中..." : "解锁"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {folderUnlockTarget?.protectionMode === "members_password" ? (
            <p className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50/40 px-2.5 py-1.5 text-[13px] font-normal leading-5 text-blue-600 dark:border-blue-800 dark:bg-blue-950/20 dark:text-blue-300"><UserCheck className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />身份校验已通过，请输入访问密码完成双重验证。</p>
          ) : null}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">访问密码</label>
            <div className="relative">
              <input
                value={folderUnlockPasscode}
                onChange={(e) => setFolderUnlockPasscode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void submitFolderUnlock();
                  }
                }}
                type={showFolderUnlockPasscode ? "text" : "password"}
                autoFocus
                className="w-full pr-11 px-3 py-2 rounded-lg border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-base md:text-sm dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100"
                placeholder="请输入密码"
              />
              <button
                type="button"
                onClick={() => setShowFolderUnlockPasscode((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                aria-label={showFolderUnlockPasscode ? "隐藏密码" : "显示密码"}
              >
                {showFolderUnlockPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
	        </div>
	      </Modal>

      <Modal
        open={Boolean(objectPropertiesTarget)}
        title="属性"
        description={objectPropertiesTarget ? objectPropertiesTarget.name : undefined}
        panelClassName="sm:max-w-[640px] h-[560px] max-h-[calc(100dvh-1.5rem)]"
        contentClassName="px-5 py-0"
        zIndex={320}
        showHeaderClose
        onClose={() => {
          setObjectPropertiesTarget(null);
          setObjectPropertiesTab("general");
        }}
        footer={
          <div className="flex w-full items-center gap-2 sm:justify-between">
            <button
              type="button"
              onClick={() => objectPropertiesTarget && void copyToClipboard(objectPropertiesPathLabel)}
              disabled={!objectPropertiesTarget}
              className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-2 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800 sm:flex-none sm:px-3"
            >
              <Copy className="h-4 w-4" />
              复制位置层级
            </button>
            <button
              type="button"
              onClick={() => {
                setObjectPropertiesTarget(null);
                setObjectPropertiesTab("general");
              }}
              className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 sm:flex-none sm:px-4"
            >
              <Check className="h-4 w-4" />
              完成
            </button>
          </div>
        }
      >
        {objectPropertiesTarget ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex h-12 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center">{getIcon(objectPropertiesTarget.type, objectPropertiesTarget.name, "sm")}</div>
              <div className="min-w-0 flex-1">
                <div className="line-clamp-3 break-words text-[15px] font-semibold leading-snug text-gray-900 dark:text-gray-100">
                  {objectPropertiesTarget.name}
                </div>
              </div>
            </div>

            <div className="border-b border-gray-100 dark:border-gray-800">
              <SlidingTabList
                activeKey={objectPropertiesTab}
                variant="underline"
                className="flex gap-5"
                indicatorClassName="bg-blue-600 dark:bg-blue-300"
                role="tablist"
                aria-label="属性选项"
              >
                {objectPropertiesTabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={objectPropertiesTab === tab.key}
                    onClick={() => setObjectPropertiesTab(tab.key)}
                    className={[
                      "relative z-[1] py-2 text-sm font-medium transition-colors",
                      objectPropertiesTab === tab.key
                        ? "text-blue-700 dark:text-blue-200"
                        : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100",
                    ].join(" ")}
                  >
                    {tab.label}
                  </button>
                ))}
              </SlidingTabList>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto py-4">
              {objectPropertiesTab === "general" ? (
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  <PropertyRow label="对象类型" value={getFileTypeLabel(objectPropertiesTarget)} />
                  <PropertyRow label="位置层级" value={objectPropertiesPathLabel} />
                  {fileSpace === "trash" ? (
                    <>
                      <PropertyRow label="原始路径" value={objectPropertiesTarget.originalPath || "全部文件"} />
                      <PropertyRow label="删除人员" value={objectPropertiesTarget.deletedBy || <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
                      <PropertyRow label="删除时间" value={objectPropertiesTarget.deletedAt ? formatDateYmd(objectPropertiesTarget.deletedAt) : <PropertyUnavailable>暂无记录</PropertyUnavailable>} />
                    </>
                  ) : null}
                  <PropertyRow label="所属团队" value={objectPropertiesTeamName} />
                  <PropertyRow label="团队管理" value={objectPropertiesManagerNames || <PropertyUnavailable>暂无可用管理员信息</PropertyUnavailable>} />
                  <PropertyRow label="管理邮箱" value={objectPropertiesManagerEmails || <PropertyUnavailable>暂无可用邮箱</PropertyUnavailable>} />
                </div>
              ) : null}

              {objectPropertiesTab === "file" && objectPropertiesTarget.type === "file" ? (
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  <PropertyRow label="文件格式" value={objectPropertiesFormat} />
                  <PropertyRow label="文件大小" value={formatSize(objectPropertiesTarget.size)} />
                  <PropertyRow label="推荐软件" value={objectPropertiesOpenWith} />
                  <PropertyRow label="站内预览" value={objectPropertiesPreviewLabel} />
                  <PropertyRow label="扩展名称" value={objectPropertiesExtensionLabel} />
                </div>
              ) : null}

              {objectPropertiesTab === "activity" ? (
                <div className="space-y-4">
                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {objectPropertiesTarget.type === "folder" ? (
                      <>
                        <PropertyRow
                          label="创建时间"
                          value={objectPropertiesPrimaryActivity ? formatDateTime(objectPropertiesPrimaryActivity.createdAt) : <PropertyUnavailable>暂无记录</PropertyUnavailable>}
                        />
                        <PropertyRow
                          label="创建人员"
                          value={objectPropertiesPrimaryActivity?.actorName || <PropertyUnavailable>暂无记录</PropertyUnavailable>}
                        />
                        <PropertyRow
                          label="最近变更"
                          value={
                            objectPropertiesLatestActivity
                              ? `${formatDateTime(objectPropertiesLatestActivity.createdAt)} · ${objectPropertiesLatestActivity.actionLabel}`
                              : <PropertyUnavailable>暂无记录</PropertyUnavailable>
                          }
                        />
                        <PropertyRow
                          label="变更人员"
                          value={objectPropertiesLatestActivity?.actorName || <PropertyUnavailable>暂无记录</PropertyUnavailable>}
                        />
                      </>
                    ) : (
                      <>
                        <PropertyRow
                          label="上传时间"
                          value={objectPropertiesPrimaryActivity ? formatDateTime(objectPropertiesPrimaryActivity.createdAt) : <PropertyUnavailable>暂无记录</PropertyUnavailable>}
                        />
                        <PropertyRow
                          label="上传人员"
                          value={objectPropertiesPrimaryActivity?.actorName || <PropertyUnavailable>暂无记录</PropertyUnavailable>}
                        />
                        <PropertyRow
                          label="联系邮箱"
                          value={objectPropertiesPrimaryActivity?.actorEmail || <PropertyUnavailable>暂无记录</PropertyUnavailable>}
                        />
                        <PropertyRow
                          label="最近变更"
                          value={
                            objectPropertiesLatestActivity
                              ? `${formatDateTime(objectPropertiesLatestActivity.createdAt)} · ${objectPropertiesLatestActivity.actionLabel}`
                              : <PropertyUnavailable>暂无记录</PropertyUnavailable>
                          }
                        />
                      </>
                    )}
                  </div>

                  <div>
                    <div className="mb-2 text-xs text-gray-500 dark:text-gray-400">操作流水</div>
                    {objectActivityLoading ? (
                      <div className="flex items-center justify-center rounded-xl border border-gray-100 bg-gray-50 py-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-400">
                        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                        正在读取操作记录...
                      </div>
                    ) : objectActivityLogs.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-4 py-5 text-center text-sm text-gray-400 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-500">
                        暂无操作记录
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-gray-100 dark:border-gray-800">
                        <div className="divide-y divide-gray-100 dark:divide-gray-800">
                          {objectActivityLogs.map((log) => (
                            <div key={log.id} className="px-3 py-3 text-sm">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-gray-900 dark:text-gray-100">{log.actionLabel}</span>
                                    <span className="text-xs text-gray-400">{log.actorName}</span>
                                  </div>
                                  <div className="mt-1 break-words text-xs text-gray-500 dark:text-gray-400">
                                    {log.summary || log.itemName || log.itemKey || "-"}
                                  </div>
                                </div>
                                <div className="shrink-0 text-right text-[11px] text-gray-400">
                                  {formatDateTime(log.createdAt)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {folderLockManageTarget ? <FolderAccessDialog
        key={folderLockManageTarget.bucketId + ":" + folderLockManageTarget.prefix}
        open={folderLockManageOpen}
        target={folderLockManageTarget}
        currentUserId={meInfo?.profile.userId ?? ""}
        request={fetchWithAuth}
        onClose={() => setFolderLockManageOpen(false)}
        onExited={() => setFolderLockManageTarget((current) => current?.bucketId === folderLockManageTarget.bucketId && current?.prefix === folderLockManageTarget.prefix ? null : current)}
        onSaved={async (removed) => {
          invalidateFileListCache(folderLockManageTarget.bucketId);
          setSelectedItem(null);
          setSelectedKeys(new Set());
          await refreshCurrentView({ silent: true });
          setToast(removed ? "已取消文件夹保护" : "已保存访问保护");
        }}
        confirmRemove={() => openConfirmDialog({
          title: "取消访问保护",
          description: "确认取消文件夹「" + folderLockManageTarget.folderName + "」的访问保护？",
          confirmLabel: "取消保护",
          danger: true,
        })}
      /> : null}

      <Modal
        open={shareCreateOpen}
        title="分享文件"
        description={shareTarget ? (shareTargets.length > 1 ? `将把选中的 ${shareTargets.length} 项放入同一个分享目录` : `当前对象：${shareTarget.name}（${shareTarget.type === "folder" ? "文件夹" : "文件"}）`) : "请选择文件或文件夹后再分享"}
        panelClassName="max-w-[94vw] sm:max-w-[680px]"
        contentClassName="px-5 py-5 sm:px-6"
        showHeaderClose
        onClose={() => {
          setShareCreateOpen(false);
          setShareTarget(null);
          setShareTargets([]);
          setShareResult(null);
          setShareResults([]);
          setSharePasscode("");
          setSharePasscodeEnabled(false);
          setSharePasscodeVisible(false);
          setShareNote("");
          setShareExpireDays(7);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setShareCreateOpen(false);
                setShareTarget(null);
                setShareTargets([]);
                setShareResult(null);
                setShareResults([]);
              }}
              className="h-9 rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-blue-700 dark:hover:bg-blue-950/30"
            >
              关闭
            </button>
            {shareResult ? (
              <button
                onClick={() => {
                  void (shareResults.length > 1 ? copyShareLinks(shareResults) : copyShareLink(shareResult));
                }}
                className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                复制链接
              </button>
            ) : (
              <button
                onClick={() => {
                  void submitShareCreate();
                }}
                disabled={shareSubmittingVisual || !shareTarget || Boolean(selectionActionLoading)}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {shareSubmittingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                {shareSubmittingVisual ? "创建中" : "创建分享"}
              </button>
            )}
          </div>
        }
      >
        {shareResult ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {shareResult.isCollection ? `集合分享已创建，共 ${shareResult.collectionCount ?? shareTargets.length} 项内容` : "分享已创建，可复制链接或扫码分享"}
            </div>
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-slate-50 dark:border-gray-800 dark:bg-gray-950/40">
              <div className="max-h-48 divide-y divide-gray-200 overflow-y-auto dark:divide-gray-800">
                {(shareTargets.length ? shareTargets : shareTarget ? [shareTarget] : []).map((target) => (
                  <div key={`${target.type}-${target.key}`} className="flex items-center gap-3 px-4 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center">{getIcon(target.type, target.name, "sm")}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100" title={target.name}>{target.name}</div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                        <span>{getFileTypeLabel(target)}{target.type === "file" ? ` · ${formatSize(target.size)}` : ""}</span>
                        {target.lastModified ? <span>修改于 {formatDateYmd(target.lastModified)}</span> : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid items-stretch gap-4 sm:grid-cols-[minmax(0,1fr)_192px]">
              <div className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-gray-200 bg-slate-50 p-4 dark:border-gray-800 dark:bg-gray-950/40">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-xs">
                  <dt className="text-gray-500 dark:text-gray-400">分享人</dt>
                  <dd className="break-words text-gray-800 dark:text-gray-200">{shareResult.createdByName || displayName}</dd>
                  <dt className="text-gray-500 dark:text-gray-400">有效期</dt>
                  <dd className="text-gray-800 dark:text-gray-200">{shareResult.expiresAt ? `至 ${formatDateYmd(shareResult.expiresAt)}` : "长期有效"}</dd>
                  <dt className="text-gray-500 dark:text-gray-400">提取码保护</dt>
                  <dd className="text-gray-800 dark:text-gray-200">{shareResult.passcodeEnabled ? "已开启" : "未开启"}</dd>
                  {shareResult.note ? <><dt className="text-gray-500 dark:text-gray-400">备注</dt><dd className="break-words text-gray-800 dark:text-gray-200">{shareResult.note}</dd></> : null}
                </dl>
                <div className="space-y-2">
                  <label htmlFor="created-share-url" className="block text-xs font-medium text-gray-600 dark:text-gray-300">分享链接</label>
                  <div className="relative min-w-0">
                    <input id="created-share-url" readOnly value={buildShareUrl(shareResult)} className="h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-gray-50 px-3 pr-16 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100" />
                    <button type="button" onClick={() => void copyShareLink(shareResult)} className="absolute inset-y-1 right-1 inline-flex items-center gap-1 rounded-md px-2 text-xs text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40"><Copy className="h-3.5 w-3.5" />复制</button>
                  </div>
                </div>
                {shareResults.length > 1 ? (
                  <div className="max-h-32 space-y-1 overflow-y-auto">
                    {shareResults.map((share) => (
                      <div key={share.id} className="flex items-center gap-2 text-xs">
                        <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-200">{share.itemName}</span>
                        <button type="button" onClick={() => void copyShareLink(share)} className="shrink-0 rounded-md px-2 py-1 text-blue-600 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40">复制</button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-gray-200 bg-slate-50 p-4 dark:border-gray-800 dark:bg-gray-950/40">
                <QrImageCard src={buildShareQrImageUrl(buildShareUrl(shareResult))} alt="分享二维码" sizeClass="h-36 w-36" />
                <button type="button" onClick={() => void saveShareQrImage(buildShareUrl(shareResult), shareResult.shareCode)} disabled={shareQrSaving} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-600 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-300 dark:hover:bg-blue-950/40 dark:hover:text-blue-300">
                  <Download className="h-3.5 w-3.5" />{shareQrSaving ? "保存中..." : "保存二维码"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {shareTargets.length > 1 ? (
              <div className="overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200/70 dark:bg-gray-900/70 dark:ring-gray-800">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-3 dark:border-gray-800">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300"><Folder className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">分享目录</div>
                      <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">链接内仅包含以下选中项目</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-300">共 {shareTargets.length} 项</span>
                </div>
                <div className="max-h-44 divide-y divide-slate-200/80 overflow-y-auto px-2 dark:divide-gray-800">
                  {shareTargets.map((target) => (
                    <div key={`${target.type}-${target.key}`} className="flex min-w-0 items-center gap-2.5 px-2 py-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center">{getIcon(target.type, target.name, "sm")}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-700 dark:text-gray-200" title={target.name}>{target.name}</span>
                      <span className="shrink-0 text-[11px] text-gray-400 dark:text-gray-500">{target.type === "folder" ? "文件夹" : "文件"}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : shareTarget ? (
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70 dark:bg-gray-900/70 dark:ring-gray-800">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center">{getIcon(shareTarget.type, shareTarget.name, "sm")}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100" title={shareTarget.name}>{shareTarget.name}</div>
                  <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{shareTargets.length > 1 ? `已选 ${shareTargets.length} 项 · 将作为同一目录分享` : `${shareTarget.type === "folder" ? "文件夹" : "文件"} · 创建公开分享链接`}</div>
                </div>
              </div>
            ) : null}

            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700 dark:text-gray-200">有效期</label>
              <SlidingTabList
                activeKey={shareExpireDays}
                className="grid grid-cols-4 gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-gray-900"
                indicatorClassName="bg-white shadow-sm ring-1 ring-black/5 dark:bg-gray-800 dark:ring-white/10"
                role="tablist"
                aria-label="分享有效期"
              >
                {SHARE_EXPIRE_OPTIONS.map((opt) => (
                  <button
                    key={`expire-${opt.value}`}
                    type="button"
                    role="tab"
                    aria-selected={shareExpireDays === opt.value}
                    onClick={() => setShareExpireDays(opt.value)}
                    className={`relative z-[1] h-8 rounded-md px-2 text-xs font-medium transition-colors ${
                      shareExpireDays === opt.value
                        ? "text-blue-600 dark:text-blue-300"
                        : "text-gray-500 hover:bg-white/60 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800/70 dark:hover:text-gray-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </SlidingTabList>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-3">
                <label htmlFor="share-create-passcode" className="text-sm font-semibold text-gray-700 dark:text-gray-200">提取码保护</label>
                <button
                  type="button"
                  role="switch"
                  aria-label="启用提取码保护"
                  aria-checked={sharePasscodeEnabled}
                  onClick={() => {
                    setSharePasscodeEnabled((value) => !value);
                    setSharePasscodeVisible(false);
                  }}
                  className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${sharePasscodeEnabled ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-700"}`}
                >
                  <span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${sharePasscodeEnabled ? "translate-x-[18px]" : ""}`} />
                </button>
              </div>
              <div className="relative">
                <input
                  id="share-create-passcode"
                  type={sharePasscodeVisible ? "text" : "password"}
                  autoComplete="new-password"
                  value={sharePasscode}
                  onChange={(event) => setSharePasscode(event.target.value)}
                  disabled={!sharePasscodeEnabled}
                  maxLength={16}
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 pr-11 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500 dark:disabled:border-gray-800 dark:disabled:bg-gray-900 dark:disabled:text-gray-500"
                  placeholder={sharePasscodeEnabled ? "设置字母或数字提取密码" : "设置字母或数字提取密码"}
                />
                <button
                  type="button"
                  onClick={() => setSharePasscodeVisible((visible) => !visible)}
                  disabled={!sharePasscodeEnabled || !sharePasscode}
                  className="absolute right-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-gray-400 dark:hover:bg-blue-950/40 dark:hover:text-blue-300 dark:disabled:hover:bg-transparent dark:disabled:hover:text-gray-400"
                  aria-label={sharePasscodeVisible ? "隐藏提取码" : "显示提取码"}
                  aria-pressed={sharePasscodeVisible}
                  aria-controls="share-create-passcode"
                >
                  {sharePasscodeVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700 dark:text-gray-200">备注 <span className="font-normal text-gray-400">（可选）</span></label>
              <input
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
                className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="例如：项目资料第一版"
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(shareEditTarget)}
        title="管理分享"
        panelClassName="max-w-[94vw] sm:max-w-[820px]"
        contentClassName="sm:px-6 sm:py-5"
        zIndex={350}
        showHeaderClose
        onClose={() => {
          if (shareEditSaving) return;
          setShareEditTarget(null);
        }}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setShareEditTarget(null)} disabled={shareEditSavingVisual} className={MODAL_CANCEL_BUTTON_CLASS}>取消</button>
            <button type="button" onClick={() => void saveShareEdits()} disabled={shareEditSavingVisual || (shareEditExtendDays === null && !shareEditPasscode.trim())} className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45">
              {shareEditSavingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              {shareEditSavingVisual ? "保存中" : "保存修改"}
            </button>
          </div>
        }
      >
        {shareEditTarget ? (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200/70 dark:bg-gray-900/70 dark:ring-gray-800">
              <div className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center">{getIcon(shareEditTarget.itemType, shareEditTarget.itemName, "sm")}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100" title={shareEditTarget.itemName}>{shareEditTarget.itemName}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs leading-4 text-gray-500 dark:text-gray-400">
                    <span>分享人：{shareEditTarget.createdByName || displayName}</span>
                    <span>{shareEditTarget.expiresAt ? `当前有效期至 ${formatDateYmd(shareEditTarget.expiresAt)}` : "当前长期有效"}</span>
                  </div>
                </div>
                {shareEditTarget.isCollection ? (
                  <button
                    type="button"
                    aria-expanded={expandedShareCollectionIds.has(shareEditTarget.id)}
                    aria-controls="share-edit-files"
                    onClick={() => setExpandedShareCollectionIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(shareEditTarget.id)) next.delete(shareEditTarget.id);
                      else next.add(shareEditTarget.id);
                      return next;
                    })}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40"
                  >
                    {expandedShareCollectionIds.has(shareEditTarget.id) ? "收起文件" : "查看文件"}
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 motion-reduce:transition-none ${expandedShareCollectionIds.has(shareEditTarget.id) ? "rotate-180" : ""}`} />
                  </button>
                ) : null}
              </div>
              {shareEditTarget.isCollection ? (
                <div
                  id="share-edit-files"
                  aria-hidden={!expandedShareCollectionIds.has(shareEditTarget.id)}
                  inert={!expandedShareCollectionIds.has(shareEditTarget.id)}
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${expandedShareCollectionIds.has(shareEditTarget.id) ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-slate-200/80 dark:border-gray-800"><ShareCollectionItemList share={shareEditTarget} /></div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
              <div className="flex flex-col items-center justify-center rounded-xl bg-slate-50 p-4 dark:bg-gray-900/70">
                <QrImageCard src={buildShareQrImageUrl(buildShareUrl(shareEditTarget))} alt="分享二维码" sizeClass="h-40 w-40" framed={false} />
                <button type="button" onClick={() => void saveShareQrImage(buildShareUrl(shareEditTarget), shareEditTarget.shareCode)} disabled={shareQrSaving} className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">
                  <Download className="h-3.5 w-3.5" />{shareQrSaving ? "保存中" : "保存二维码"}
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-2 block text-xs font-medium text-gray-600 dark:text-gray-300">分享链接</label>
                  <div className="relative min-w-0">
                    <input readOnly value={buildShareUrl(shareEditTarget)} className="h-10 w-full truncate rounded-lg border border-gray-200 bg-gray-50 px-3 pr-20 text-xs text-gray-600 outline-none dark:border-gray-700 dark:bg-gray-950 dark:text-gray-300" />
                    <button type="button" onClick={() => void copyShareLink(shareEditTarget)} className="absolute inset-y-1 right-1 inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-normal text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50"><Copy className="h-3.5 w-3.5" />复制</button>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-medium text-gray-600 dark:text-gray-300">延长有效期</label>
                  <div className="grid grid-cols-4 gap-2">
                    {([{ value: 1, label: "+1天" }, { value: 7, label: "+7天" }, { value: 30, label: "+30天" }, { value: 0, label: "长期" }] as const).map((option) => (
                      <button key={option.value} type="button" onClick={() => setShareEditExtendDays(option.value)} className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${shareEditExtendDays === option.value ? "border-blue-500 bg-blue-50 text-blue-600 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-300" : "border-gray-200 text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300"}`}>{option.label}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-medium text-gray-600 dark:text-gray-300">分享密码</label>
                  <div className="relative">
                    <input type={shareEditPasscodeVisible ? "text" : "password"} value={shareEditPasscode} onChange={(event) => setShareEditPasscode(event.target.value)} maxLength={16} placeholder={shareEditTarget.passcodeEnabled ? "已设置提取码，如需更换请输入新提取码" : "当前未设置，输入 4-16 位字母或数字"} className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 pr-10 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500" />
                    <button type="button" onClick={() => setShareEditPasscodeVisible((visible) => !visible)} disabled={!shareEditPasscode} className="absolute right-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-gray-400 dark:hover:bg-blue-950/30 dark:hover:text-blue-300 dark:disabled:hover:bg-transparent dark:disabled:hover:text-gray-400" aria-label={shareEditPasscodeVisible ? "隐藏新提取码" : "显示新提取码"}>{shareEditPasscodeVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={shareManageOpen}
        title="分享管理"
        loading={shareListLoadingVisual}
        loadingLabel="正在读取分享记录…"
        description="查看已分享文件、复制链接、查看二维码与停止分享"
        panelClassName="max-w-[96vw] sm:max-w-[960px]"
        zIndex={340}
        onClose={() => setShareManageOpen(false)}
        footer={
          <div className="flex justify-between gap-2">
            <button
              onClick={() => {
                void fetchShareRecords();
              }}
              className="px-4 py-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-medium dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              刷新列表
            </button>
            <button
              onClick={() => setShareManageOpen(false)}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium"
            >
              完成
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { value: "active", label: "生效中" },
              { value: "expired", label: "已过期" },
              { value: "stopped", label: "已停止" },
            ].map((opt) => (
              <button
                key={`share-filter-${opt.value}`}
                type="button"
                onClick={() => setShareStatusFilter(opt.value as ShareStatusFilter)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  shareStatusFilter === opt.value
                    ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-200"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
            {shareStatusFilter === "stopped" || shareStatusFilter === "expired" ? (
              <button
                type="button"
                onClick={() => {
                  if (shareStatusFilter === "expired") {
                    void cleanupExpiredSharesNow();
                    return;
                  }
                  void cleanupStoppedSharesNow();
                }}
                disabled={shareCleanupLoading || !canManageShare}
                className="ml-auto rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900 dark:text-red-200 dark:hover:bg-red-950/30"
              >
                {shareCleanupLoading ? "清理中..." : shareStatusFilter === "expired" ? "立即清理已过期" : "立即清理已停止"}
              </button>
            ) : null}
          </div>

          <div className="rounded-xl border border-gray-200 overflow-hidden dark:border-gray-800">
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                <div className="grid grid-cols-[2.1fr_0.8fr_0.8fr_0.8fr_1.6fr] gap-2 px-4 py-2 text-[11px] font-semibold text-gray-500 bg-gray-50 border-b border-gray-200 sm:grid-cols-[2.1fr_0.8fr_0.8fr_0.8fr_1.2fr] dark:bg-gray-950/40 dark:border-gray-800 dark:text-gray-400">
                  <div>文件信息</div>
                  <div>有效期</div>
                  <div>提取码</div>
                  <div>状态</div>
                  <div className="text-right">操作</div>
                </div>

                {shareListLoadingVisual ? (
                  <div className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">正在加载分享记录...</div>
                ) : filteredShareRecords.length === 0 ? (
                  <div className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">{shareEmptyLabel}</div>
                ) : (
                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {paginatedShareRecords.map((share) => (
                      <div key={share.id} className="grid grid-cols-[2.1fr_0.8fr_0.8fr_0.8fr_1.6fr] gap-2 px-4 py-3 text-sm sm:grid-cols-[2.1fr_0.8fr_0.8fr_0.8fr_1.2fr]">
                        <div className="min-w-0">
                          <div className="font-medium text-gray-800 truncate dark:text-gray-100">{share.itemName}</div>
                          <div className="mt-0.5 text-xs text-gray-500 truncate dark:text-gray-400">
                            {share.isCollection ? `文件集合 · ${share.collectionCount ?? 0} 项` : share.itemType === "folder" ? "文件夹" : "文件"} · 创建于 {new Date(share.createdAt).toLocaleString()}
                          </div>
                          {share.note ? (
                            <div className="mt-1 text-xs text-gray-600 truncate dark:text-gray-300">备注：{share.note}</div>
                          ) : null}
                        </div>
                        <div className="text-xs text-gray-600 self-center dark:text-gray-300">
                          {share.expiresAt ? new Date(share.expiresAt).toLocaleDateString() : "永久"}
                        </div>
                        <div className="text-xs text-gray-600 self-center dark:text-gray-300">{share.passcodeEnabled ? "已启用" : "未启用"}</div>
                        <div className="self-center">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              share.status === "active"
                                ? "bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-200"
                                : share.status === "expired"
                                  ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                                  : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"
                            }`}
                          >
                            {share.status === "active" ? "生效中" : share.status === "expired" ? "已过期" : "已停止"}
                          </span>
                        </div>
                        <div className="flex flex-nowrap items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              void copyShareLink(share);
                            }}
                            className="shrink-0 whitespace-nowrap px-2 py-1 rounded-md border border-gray-200 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
                          >
                            复制链接
                          </button>
                          <button
                            onClick={() => previewShareQr(share)}
                            className="shrink-0 whitespace-nowrap px-2 py-1 rounded-md border border-gray-200 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
                          >
                            二维码
                          </button>
                          <button
                            onClick={() => {
                              void stopShare(share);
                            }}
                            disabled={share.status !== "active" || !canManageShare || shareStoppingId === share.id}
                            className="inline-flex min-w-[3.5rem] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900 dark:text-red-200 dark:hover:bg-red-950/30"
                          >
                            {shareStoppingId === share.id ? <FadeArc aria-hidden="true" className="h-3 w-3" /> : null}
                            {shareStoppingId === share.id ? "停止中" : "停止"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <PaginationBar
              page={sharePage}
              pageSize={sharePageSize}
              total={filteredShareRecords.length}
              onPageChange={setSharePage}
              onPageSizeChange={(size) => { setSharePageSize(size); setSharePage(1); }}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={shareQrOpen}
        title="分享二维码"
        zIndex={360}
        onClose={() => {
          setShareQrOpen(false);
          setShareQrPreviewUrl("");
        }}
        footer={
          <div className="flex justify-end">
            <button
              onClick={() => {
                setShareQrOpen(false);
                setShareQrPreviewUrl("");
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium"
            >
              完成
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex justify-center">
            <QrImageCard src={buildShareQrImageUrl(shareQrPreviewUrl)} alt="分享二维码" sizeClass="h-64 w-64" />
          </div>
          <input
            readOnly
            value={shareQrPreviewUrl}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs text-gray-700 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
          />
        </div>
      </Modal>

      <Modal
        open={mkdirOpen}
        title="新建文件夹"
	        description={path.length ? `当前位置：/${path.join("/")}/` : "当前位置：/（根目录）"}
	        onClose={() => { setMkdirOpen(false); setMkdirName(""); }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => { setMkdirOpen(false); setMkdirName(""); }}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={executeMkdir}
              disabled={mkdirSubmittingVisual}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-70"
            >
              {mkdirSubmittingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <FolderPlus className="h-4 w-4" />}
              {mkdirSubmittingVisual ? "创建中" : "创建"}
            </button>
          </div>
        }
      >
        <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">文件夹名称</label>
        <input
          value={mkdirName}
          onChange={(e) => setMkdirName(e.target.value)}
          className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
          placeholder="未命名文件夹"
        />
      </Modal>

      <Modal
        open={moveOpen}
        title={`${moveDialogActionLabel}到`}
        description="选择一个目标文件夹"
        panelClassName="max-w-[94vw] sm:max-w-[680px] h-[calc(100dvh-1.5rem)] sm:h-[580px] rounded-xl"
        contentClassName="flex min-h-0 flex-col overflow-hidden px-0 py-0"
        showHeaderClose
        onClose={closeMoveDialog}
        footer={
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-xs dark:bg-gray-900/50">
              <FolderOpen className="h-4 w-4 shrink-0 text-blue-500" />
              <span className="shrink-0 text-gray-400 dark:text-gray-500">目标位置</span>
              <span className="truncate font-semibold text-gray-700 dark:text-gray-200">{formatMoveTargetLabel(moveBrowserPath)}</span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closeMoveDialog}
                className={MODAL_CANCEL_BUTTON_CLASS}
              >
                取消
              </button>
              <button
                type="button"
                onClick={executeMoveOrCopy}
                disabled={moveSubmittingVisual}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {moveSubmittingVisual ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : null}
                {moveSubmittingVisual ? `${moveDialogActionLabel}中` : `${moveDialogActionLabel}到此`}
              </button>
            </div>
          </div>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-gray-900">
          <MoveDirectoryTree
            selectedPath={moveBrowserPath}
            expandedKeys={moveTreeExpanded}
            nodes={moveTreeNodes}
            onSelect={chooseMoveDirectory}
            onToggle={toggleMoveTreeDirectory}
            onRetry={retryMoveTreeDirectory}
            onUnlockRequest={requestMoveTreeDirectoryUnlock}
          />
        </div>
      </Modal>

      <Modal
        open={accountCenterOpen}
        title="账号中心"
        description="账号资料、身份权限与团队入口"
        loading={meLoading}
        loadingLabel="正在加载账号信息…"
        panelClassName="max-w-[96vw] sm:max-w-[980px]"
        contentClassName="px-4 py-4 sm:px-5 sm:py-5"
        zIndex={300}
        showHeaderClose
        onClose={() => {
          setAccountCenterOpen(false);
          setStorageProviderMenuOpen(false);
          setBucketDeleteTargetId(null);
        }}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
            <aside className="space-y-4">
              <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                    <UserCircle2 className="h-8 w-8" />
                  </div>
                  <div className="min-w-0 flex-1 flex flex-col justify-center">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="max-w-full truncate text-sm font-semibold text-blue-700 dark:text-blue-300">{displayName}</div>
                      <div className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {roleLabel}
                      </div>
                    </div>
                    <div className="mt-0.5 break-all text-[12px] leading-tight text-gray-600 dark:text-gray-300">
                      {auth?.email || "未读取到邮箱"}
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-gray-100 pt-3 dark:border-gray-800">
                  <div className="text-xs font-medium text-gray-500 dark:text-gray-400">账号操作</div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileNameDraft(meInfo?.profile.displayName || profileNameDraft);
                        setProfileEditOpen(true);
                      }}
                      disabled={!hasPermission("account.self.manage")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      修改用户名
                    </button>
                    <button
                      type="button"
                      onClick={() => setChangePasswordOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      修改密码
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLogoutOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      退出登录
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteAccountOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-200 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      注销账号
                    </button>
                  </div>
                </div>
                <div className="mt-4 border-t border-gray-100 pt-3 dark:border-gray-800">
                  <div className="text-xs font-medium text-gray-500 dark:text-gray-400">管理入口</div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {canReviewPermissionRequest ? (
                      <button
                        type="button"
                        onClick={() => {
                          openPermissionReviewMessages();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-900 dark:bg-indigo-950/20 dark:text-indigo-200 dark:hover:bg-indigo-950/35"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        权限审批
                        {(meInfo?.stats.pendingRequestCount ?? 0) > 0 ? (
                          <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
                            {meInfo?.stats.pendingRequestCount}
                          </span>
                        ) : null}
                      </button>
                    ) : null}
                    {canOpenPermissionOverview ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountCenterOpen(false);
                          setPermissionOverviewOpen(true);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-2 text-xs font-medium text-cyan-700 hover:bg-cyan-100/70 dark:border-cyan-900 dark:bg-cyan-950/20 dark:text-cyan-200 dark:hover:bg-cyan-950/35"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        我的权限
                      </button>
                    ) : null}
                    {canCreatePermissionRequest && !canReviewPermissionRequest ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountCenterOpen(false);
                          setPermissionRequestOpen(true);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-900 dark:bg-indigo-950/20 dark:text-indigo-200 dark:hover:bg-indigo-950/35"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        权限申请
                      </button>
                    ) : null}
                    {canManageShare ? (
                      <button
                        type="button"
                        onClick={() => {
                          openShareManageDialog();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100/70 dark:border-blue-900 dark:bg-blue-950/20 dark:text-blue-200 dark:hover:bg-blue-950/35"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        分享管理
                      </button>
                    ) : null}
                    {canViewTeamConsole && meInfo?.profile.role !== "member" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTeamConsoleOpen(true);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-900 dark:bg-indigo-950/20 dark:text-indigo-200 dark:hover:bg-indigo-950/35"
                      >
                        <Users className="h-3.5 w-3.5" />
                        团队管理
                      </button>
                    ) : null}
                    {canReadTeamMembers && meInfo?.profile.role === "member" ? (
                      <button
                        type="button"
                        onClick={openTeamMemberViewerDialog}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-900 dark:bg-indigo-950/20 dark:text-indigo-200 dark:hover:bg-indigo-950/35"
                      >
                        <Users className="h-3.5 w-3.5" />
                        团队成员
                      </button>
                    ) : null}
                    {canViewPlatformConsole ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPlatformConsoleOpen(true);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-700 hover:bg-amber-100/70 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200 dark:hover:bg-amber-950/35"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        平台管理
                      </button>
                    ) : null}
                    {!canCreatePermissionRequest && !canReviewPermissionRequest && !canOpenPermissionOverview && !canManageShare && !canReadTeamMembers && !(canViewTeamConsole && meInfo?.profile.role !== "member") && !canViewPlatformConsole ? (
                      <div className="col-span-2 rounded-lg border border-dashed border-gray-200 px-2.5 py-2 text-[11px] text-gray-500 dark:border-gray-700 dark:text-gray-400">
                        当前身份暂无管理入口
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </aside>

            <div className="min-w-0">
              <div
                className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 xl:flex xl:h-[340px] xl:min-h-0 xl:flex-col"
              >
                <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-2.5 dark:border-gray-800">
                  <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">存储连接（{buckets.length}）</div>
	                  {canAddBucket ? (
	                    <div ref={storageProviderMenuRef} className="relative shrink-0">
	                      <button
	                        ref={storageProviderMenuButtonRef}
	                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={storageProviderMenuOpen}
                        onClick={() => setStorageProviderMenuOpen((open) => !open)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        <HardDrive className="h-3.5 w-3.5" />
                        添加存储
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${storageProviderMenuOpen ? "rotate-180" : ""}`} />
                      </button>
                      {storageProviderMenuOpen && storageProviderMenuPosition && typeof document !== "undefined" ? createPortal(
                        <div
                          ref={storageProviderPopupRef}
                          role="menu"
                          aria-label="选择存储平台"
                          className="r2-popover-enter fixed z-[360] w-56 rounded-xl border border-gray-200 bg-white p-1 shadow-xl shadow-gray-900/10 dark:border-gray-700 dark:bg-gray-900 dark:shadow-black/30"
                          style={storageProviderMenuPosition}
                        >
                          {STORAGE_PROVIDER_OPTIONS.map((option) => (
                            <button
                              key={option.value}
                              type="button"
                              role="menuitem"
                              onClick={() => openAddBucketForProvider(option.value)}
                              className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-blue-50 dark:hover:bg-blue-950/30"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                                <StorageProviderIcon provider={option.value} className="h-4.5 w-4.5" />
                              </span>
                              <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100">{option.label}</span>
                              <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" />
                            </button>
                          ))}
                        </div>,
                        document.body,
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {buckets.length ? (
                  <div className="max-h-[46vh] space-y-2 overflow-y-auto p-3 xl:max-h-none xl:min-h-0 xl:flex-1">
                    {buckets.map((bucket) => {
                      const isCurrent = selectedBucket === bucket.id;
                      return (
                        <div
                          key={bucket.id}
                          className={`rounded-xl border p-3 ${
                            isCurrent
                              ? "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30"
                              : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
                          }`}
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">
                                  {bucket.Name || (canEditBucket ? bucket.bucketName : "") || "未命名存储"}
                                </span>
                                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {bucket.providerLabel || getStorageProviderLabel(bucket.provider)}
                                </span>
                                {bucket.isDefault ? (
                                  <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/30 dark:text-amber-200">默认</span>
                                ) : null}
                              </div>
                              {canEditBucket ? (
                                <>
                                  {isS3StorageProvider(bucket.provider) ? (
                                    <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">存储桶：{bucket.bucketName || "-"}</div>
                                  ) : (
                                    <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">根目录：{bucket.rootPath || "/"}</div>
                                  )}
                                </>
                              ) : null}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isCurrent) return;
                                  selectBucket(bucket.id);
                                  setAccountCenterOpen(false);
                                }}
                                disabled={isCurrent}
                                className="rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800 dark:disabled:hover:bg-transparent"
                              >
                                {isCurrent ? "当前" : "切换"}
                              </button>
                              {canEditBucket ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditBucket(bucket.id)}
                                    className="rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                                  >
                                    编辑
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDeleteBucketConfirm(bucket.id)}
                                    className="rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-200 dark:hover:bg-red-950/30"
                                  >
                                    删除
                                  </button>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 text-sm text-gray-500 dark:text-gray-400 xl:flex xl:min-h-0 xl:flex-1 xl:items-center">
                    当前账号还未添加存储连接，请点击右上角「添加存储」。
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={canOpenPermissionOverview && permissionOverviewOpen}
        title="我的权限"
        description="查看当前账号已开启与未开启权限"
        panelClassName="max-w-[96vw] sm:max-w-[760px]"
        showHeaderClose
        onClose={() => setPermissionOverviewOpen(false)}
      >
        <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400">当前账号权限</div>
            <div className="flex items-center gap-2">
              <div className="text-[11px] text-gray-400 dark:text-gray-500">
                已开启 {permissionOverview.enabled.length} / 未开启 {permissionOverview.disabled.length}
              </div>
              {canCreatePermissionRequest ? (
                <button
                  type="button"
                  onClick={() => {
                    setPermissionOverviewOpen(false);
                    setPermissionRequestOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-900 dark:bg-indigo-950/20 dark:text-indigo-200 dark:hover:bg-indigo-950/35"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  申请权限
                </button>
              ) : null}
            </div>
          </div>
          {!meInfo ? (
            <div className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">权限加载中...</div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-3 md:grid-cols-2">
              <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/20">
                <div className="mb-2 text-xs font-semibold text-blue-700 dark:text-blue-200">已开启权限</div>
                <div className="max-h-52 space-y-2 overflow-auto pr-1">
                  {permissionOverview.enabled.map((item) => (
                    <div
                      key={`perm-on-${item.key}`}
                      className="flex min-h-8 items-center gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] text-blue-700 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-950/30">
                <div className="mb-2 text-xs font-semibold text-gray-600 dark:text-gray-300">未开启权限</div>
                <div className="max-h-52 space-y-2 overflow-auto pr-1">
                  {permissionOverview.disabled.map((item) => (
                    <div
                      key={`perm-off-${item.key}`}
                      className="flex min-h-8 items-center gap-2 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-[11px] text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                    >
                      <CircleX className="h-3.5 w-3.5 shrink-0" />
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={permissionRequestOpen}
        title="权限申请"
        description="向管理员申请额外操作权限"
        loading={requestLoadingVisual}
        loadingLabel="正在加载申请记录…"
        panelClassName="max-w-[96vw] sm:max-w-[620px]"
        showHeaderClose
        onClose={() => setPermissionRequestOpen(false)}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <CompactMultiSelect
              values={requestPermKeys}
              options={REQUESTABLE_PERMISSION_OPTIONS.map((option) => ({ value: option.key, label: option.label }))}
              allLabel="全部权限"
              placeholder="请选择申请权限"
              emptyMeansAll={false}
              onConfirm={(values) => setRequestPermKeys(values as PermissionKey[])}
              mobileAlign="left"
              selectionMode="single"
              showAllOption={false}
            />
            <button
              type="button"
              onClick={() => void submitPermissionRequest()}
              disabled={requestSubmitting || requestPermKeys.length === 0}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              提交申请
            </button>
          </div>
          <textarea
            value={requestReason}
            onChange={(e) => setRequestReason(e.target.value)}
            rows={3}
            placeholder="可选：说明申请原因"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
          />
          <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-800">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400">最近申请记录</div>
              <button
                type="button"
                onClick={() => void clearApprovedPermissionRequests()}
                disabled={requestClearing || requestLoadingVisual || approvedRequestCount <= 0}
                className="rounded-md border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                {requestClearing ? "清除中..." : `清除已批准${approvedRequestCount > 0 ? `（${approvedRequestCount}）` : ""}`}
              </button>
            </div>
            <div className="max-h-44 space-y-1 overflow-auto p-2">
              {requestLoadingVisual ? (
                <div className="px-1 py-1 text-xs text-gray-500 dark:text-gray-400">申请记录加载中...</div>
              ) : requestRecords.length ? (
                requestRecords.slice(0, 10).map((record) => (
                  <div
                    key={record.id}
                    className="flex items-start justify-between gap-2 rounded-md border border-gray-200 bg-gray-50 px-2 py-1.5 text-[11px] dark:border-gray-800 dark:bg-gray-950/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate">{getPermissionLabel(record.permKey)}</div>
                      <div className="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                        申请时间：{formatDateTime(record.createdAt)}
                      </div>
                      {record.status !== "pending" ? (
                        <div className="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                          审批时间：{formatDateTime(record.reviewedAt)}
                        </div>
                      ) : null}
                    </div>
                    <span
                      className={`shrink-0 ${
                        record.status === "approved"
                          ? "text-green-600 dark:text-green-300"
                          : record.status === "rejected"
                            ? "text-red-600 dark:text-red-300"
                            : "text-amber-600 dark:text-amber-300"
                      }`}
                    >
                      {record.status === "approved" ? "已通过" : record.status === "rejected" ? "已拒绝" : "待审批"}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-1 py-1 text-xs text-gray-500 dark:text-gray-400">暂无权限申请记录</div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={teamConsoleOpen}
        title="团队管理"
        description="成员与角色配置"
        loading={teamConsoleLoading}
        loadingLabel="正在加载团队信息…"
        panelClassName="max-w-none w-[98vw] sm:w-[97vw] lg:w-[1280px] xl:w-[1120px] 2xl:w-[1460px] lg:h-[820px]"
        contentClassName="px-4 py-4 sm:px-4 sm:py-5 lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden lg:[&>div]:flex lg:[&>div]:min-h-0 lg:[&>div]:flex-1 lg:[&>div]:flex-col"
        zIndex={320}
        showHeaderClose
        onClose={() => {
          setTeamConsoleOpen(false);
          setTeamMemberCreateOpen(false);
          setMemberActionLoadingId(null);
          setTeamNameEditing(false);
          setTeamNameSaving(false);
          setTeamMemberSearch("");
          setTeamMemberSearchOpen(false);
          setSelectedTeamMemberId(null);
          setMemberDisplayNameEditId(null);
          setMemberDisplayNameDraft("");
          clearMemberBatchState();
          setMemberImportMode("single");
        }}
      >
        <div className="flex min-h-0 flex-col gap-4 lg:flex-1">
          {teamConsoleLoading ? (
            <div className="flex min-h-72 flex-1 items-center justify-center gap-2.5 text-sm text-gray-500 dark:text-gray-400" role="status" aria-live="polite">
              <RefreshCw className="h-5 w-5 animate-spin text-blue-500" aria-hidden="true" />
              <span>正在加载团队信息...</span>
            </div>
          ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
            <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900" aria-label="团队成员列表">
              <div className="min-h-[106px] space-y-2 border-b border-gray-100 p-4 dark:border-gray-800">
                <div className="flex h-8 items-center justify-between gap-2">
                  {teamNameEditing ? (
                    <div className="min-w-0 flex-1"><InlineEditField editorRef={teamNameEditorRef} value={teamNameDraft} onChange={setTeamNameDraft} onSubmit={() => void saveTeamName()} onCancel={cancelTeamNameEdit} disabled={teamNameSaving || allLoadingVisual} placeholder="团队名称" maxLength={48} autoFocus /></div>
                  ) : (
                    <>
                      <h2 className="flex min-w-0 items-center gap-2 truncate text-sm font-semibold"><Users className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />{meInfo?.team.name || "当前团队"}</h2>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <span className="mr-1 text-xs tabular-nums text-gray-400">{filteredTeamMembers.length} / {teamMembers.length}</span>
                        {hasPermission("team.member.manage") ? <button type="button" onClick={() => { setTeamNameDraft(meInfo?.team.name || ""); setTeamNameEditing(true); }} className="inline-flex h-8 shrink-0 items-center px-1 text-[11px] font-normal text-blue-600 transition-colors hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:text-blue-400 dark:hover:text-blue-300">重命名</button> : null}
                      </div>
                    </>
                  )}
                </div>
                <div className="relative h-8" data-team-member-search>
                <div inert={teamMemberSearchOpen} className={`grid h-8 gap-1.5 transition-opacity duration-200 ${hasPermission("team.member.manage") ? "grid-cols-[32px_repeat(3,minmax(0,1fr))]" : "grid-cols-[32px_minmax(0,1fr)]"} ${teamMemberSearchOpen ? "pointer-events-none opacity-0" : "opacity-100"}`}>
                  <button ref={teamMemberSearchButtonRef} type="button" onClick={() => setTeamMemberSearchOpen(true)} aria-label="搜索成员" title="搜索成员" aria-expanded={teamMemberSearchOpen} aria-controls="team-member-search-input" className="inline-flex h-8 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"><Search className="h-3.5 w-3.5" /></button>
                  {hasPermission("team.member.manage") ? <>
                    <button type="button" onClick={() => { setNewMemberPasswordVisible(false); setMemberImportMode("single"); setTeamMemberCreateOpen(true); }} aria-pressed={teamMemberCreateOpen && memberImportMode === "single"} className={`inline-flex h-8 items-center justify-center gap-1 rounded-md border px-1 text-[11px] font-medium transition-colors ${teamMemberCreateOpen && memberImportMode === "single" ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"}`}><UserPlus className="h-3.5 w-3.5 shrink-0" />新增成员</button>
                    <button type="button" onClick={() => { setMemberImportMode("batch"); setTeamMemberCreateOpen(true); }} aria-pressed={teamMemberCreateOpen && memberImportMode === "batch"} className={`inline-flex h-8 items-center justify-center gap-1 rounded-md border px-1 text-[11px] font-medium transition-colors ${teamMemberCreateOpen && memberImportMode === "batch" ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"}`}><FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />导入成员</button>
                  </> : null}
                  <button type="button" onClick={() => void exportTeamMembers()} disabled={memberExporting || teamMembersLoadingVisual || !teamMembers.length} aria-busy={memberExporting} className={`inline-flex h-8 items-center justify-center gap-1 rounded-md border px-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed ${memberExporting ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"}`}><Download className={`h-3.5 w-3.5 shrink-0 ${memberExporting ? "animate-pulse" : ""}`} />导出成员</button>
                </div>
                  <div inert={!teamMemberSearchOpen} aria-hidden={!teamMemberSearchOpen} className={`absolute inset-0 origin-left transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none ${teamMemberSearchOpen ? "scale-x-100 opacity-100" : "pointer-events-none scale-x-95 opacity-0"}`}>
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input ref={teamMemberSearchInputRef} id="team-member-search-input" aria-label="搜索姓名、邮箱或账号" value={teamMemberSearch} onChange={(e) => setTeamMemberSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeTeamMemberSearch(); } }} placeholder="搜索姓名、邮箱或账号" className="h-8 w-full rounded-md border-0 bg-gray-100 pl-9 pr-9 text-xs outline-none ring-1 ring-transparent focus:bg-white focus:ring-blue-500/40 dark:bg-gray-950 dark:text-gray-100" />
                    <button type="button" onClick={closeTeamMemberSearch} aria-label="收起成员搜索" title="收起搜索" className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-gray-800 dark:hover:text-gray-200"><X className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
              <div className="max-h-64 min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-2 lg:max-h-none" aria-busy={teamMembersLoadingVisual}>
                {teamMembersLoadingVisual ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-xs text-gray-500" role="status"><RefreshCw className="h-4 w-4 animate-spin" />成员加载中...</div>
                ) : filteredTeamMembers.length ? filteredTeamMembers.map((member) => {
                  const selected = !teamMemberCreateOpen && selectedTeamMember?.id === member.id;
                  return (
                    <button key={member.id} type="button" aria-pressed={selected} onClick={() => { setSelectedTeamMemberId(member.id); setTeamMemberCreateOpen(false); cancelMemberDisplayNameEdit(); }} className={`group flex w-full items-start gap-3 rounded-md border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${selected ? "border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40" : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-800/50"}`}>
                      <div className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${selected ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}>
                        {Array.from(member.displayName || member.email || "员")[0]}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5"><span className="truncate text-sm font-semibold">{member.displayName || "未命名成员"}</span><span className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${member.role === "member" ? "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400" : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300"}`}>{member.role !== "member" ? <ShieldCheck className="h-3 w-3" /> : null}{getRoleLabel(member.role)}</span>{member.userId === auth?.userId ? <span className="shrink-0 text-[10px] text-blue-600 dark:text-blue-300">我</span> : null}</div>
                        <div className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-gray-400" title={member.email || member.userId}>{member.email || member.userId}</div>
                      </div>
                      <ChevronRight className={`mt-2 h-4 w-4 shrink-0 ${selected ? "text-blue-500" : "text-gray-300 dark:text-gray-600"}`} />
                    </button>
                  );
                }) : (
                  <div className="px-3 py-10 text-center"><UserRoundSearch className="mx-auto mb-3 h-7 w-7 text-gray-300" /><p className="text-xs text-gray-500">{teamMemberSearchTerm ? "没有匹配的成员" : "暂无团队成员"}</p>{teamMemberSearchTerm ? <button type="button" onClick={() => setTeamMemberSearch("")} className="mt-3 text-xs text-blue-600 dark:text-blue-300">清除搜索</button> : null}</div>
                )}
              </div>
            </aside>
            <section className="min-h-0 min-w-0 overflow-y-auto rounded-xl border border-gray-200 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-950/30" aria-label="成员详情">
              {teamMemberCreateOpen ? (
                <div className="min-h-full bg-white p-5 dark:bg-gray-900 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3 dark:border-gray-800">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">新增团队成员</h2>
                      <span aria-hidden="true" className="hidden h-5 w-px bg-gray-200 dark:bg-gray-700 sm:block" />
                      <SlidingTabList activeKey={memberImportMode} variant="underline" role="tablist" aria-label="新增成员方式" className="inline-flex items-center gap-4" indicatorClassName="bg-blue-600 dark:bg-blue-400">
                        <button type="button" role="tab" aria-selected={memberImportMode === "single"} onClick={() => setMemberImportMode("single")} className={`relative z-[1] px-0.5 py-1.5 text-xs font-medium transition-colors ${memberImportMode === "single" ? "text-blue-700 dark:text-blue-300" : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"}`}>单个添加</button>
                        <button type="button" role="tab" aria-selected={memberImportMode === "batch"} onClick={() => setMemberImportMode("batch")} className={`relative z-[1] px-0.5 py-1.5 text-xs font-medium transition-colors ${memberImportMode === "batch" ? "text-blue-700 dark:text-blue-300" : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"}`}>批量导入</button>
                      </SlidingTabList>
                    </div>
                    <button type="button" onClick={() => setTeamMemberCreateOpen(false)} aria-label="返回成员详情" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-blue-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-blue-300"><ChevronLeft className="h-3.5 w-3.5" /><span className="hidden sm:inline">返回</span></button>
                  </div>
                  <div className="mx-auto mt-5 w-full max-w-5xl">
                    {memberImportMode === "single" ? (
                      <div className="mx-auto max-w-4xl">
                        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_230px]">
                          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-6">
                            <div className="space-y-6">
                              <label className="block">
                                <span className="mb-3 block text-xs font-medium leading-5 text-gray-700 dark:text-gray-300">用户名</span>
                                <div className="relative"><UserCircle2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={newMemberDisplayName} onChange={(e) => setNewMemberDisplayName(e.target.value)} placeholder="例如：张三" className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50/60 pl-10 pr-3 text-sm text-gray-900 outline-none transition-colors focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:focus:bg-gray-900" /></div>
                              </label>
                              <label className="block">
                                <span className="mb-3 block text-xs font-medium leading-5 text-gray-700 dark:text-gray-300">邮箱</span>
                                <div className="relative"><Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={newMemberEmail} onChange={(e) => setNewMemberEmail(e.target.value)} type="email" placeholder="name@example.com" className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50/60 pl-10 pr-3 text-sm text-gray-900 outline-none transition-colors focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:focus:bg-gray-900" /></div>
                              </label>
                              <div>
                                <label htmlFor="new-member-password" className="mb-3 block text-xs font-medium leading-5 text-gray-700 dark:text-gray-300">初始密码</label>
                                <div className="relative"><KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input id="new-member-password" value={newMemberPassword} onChange={(e) => setNewMemberPassword(e.target.value)} type={newMemberPasswordVisible ? "text" : "password"} autoComplete="new-password" placeholder="至少 6 位" className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50/60 pl-10 pr-11 text-sm text-gray-900 outline-none transition-colors focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:focus:bg-gray-900" /><button type="button" onClick={() => setNewMemberPasswordVisible((visible) => !visible)} aria-label={newMemberPasswordVisible ? "隐藏初始密码" : "显示初始密码"} className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800 dark:hover:text-blue-300">{newMemberPasswordVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
                              </div>
                            </div>
                          </div>
                          <div className="flex min-w-0 flex-col">
                            <div role="group" aria-label="成员身份" className="rounded-xl border border-gray-200 bg-gray-50/70 p-5 dark:border-gray-800 dark:bg-gray-950/30">
                              <div className="mb-3 text-xs font-medium text-gray-700 dark:text-gray-300">成员身份</div>
                              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                                {([
                                  { value: "member" as AppRole, label: "协作成员", icon: Users },
                                  { value: "admin" as AppRole, label: "管理员", icon: ShieldCheck },
                                  { value: "super_admin" as AppRole, label: "超级管理员", icon: Crown },
                                ]).filter((option) => option.value !== "super_admin" || canViewPlatformConsole).map(({ value, label, icon: RoleIcon }) => (
                                  <button key={value} type="button" onClick={() => setNewMemberRole(value)} disabled={!hasPermission("team.role.manage")} aria-pressed={newMemberRole === value} className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-3 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 ${newMemberRole === value ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300" : "border-gray-200 bg-white text-gray-600 hover:border-blue-200 hover:text-blue-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-blue-800 dark:hover:text-blue-300"}`}><RoleIcon className="h-4 w-4 shrink-0" /><span className="flex-1">{label}</span>{newMemberRole === value ? <Check className="h-4 w-4 shrink-0" /> : null}</button>
                                ))}
                              </div>
                            </div>
                            <div className="mt-4 lg:mt-auto lg:pt-4"><button type="button" onClick={() => void createTeamMember()} disabled={memberCreating} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><UserPlus className="h-4 w-4" />{memberCreating ? "添加中..." : "添加成员"}</button></div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        <input ref={memberBatchFileRef} type="file" accept=".xls,.xlsx" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) void handleMemberFilePicked(file); }} />
                        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50/60 p-4 dark:border-gray-800 dark:bg-gray-950/30 sm:p-5">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300"><FileSpreadsheet className="h-5 w-5" /></div>
                            <div className="min-w-0"><div className="text-sm font-medium text-gray-800 dark:text-gray-100">Excel 成员名单</div><div className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400" title={memberBatchFileName || undefined}>{memberBatchFileName || "支持 .xls、.xlsx"}</div></div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => void downloadMemberImportTemplate()} disabled={memberTemplateDownloading || memberBatchParsing || memberBatchImporting} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"><Download className="h-3.5 w-3.5" />{memberTemplateDownloading ? "生成中..." : "下载模板"}</button>
                            <button type="button" onClick={() => memberBatchFileRef.current?.click()} disabled={memberBatchParsing || memberBatchImporting} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><Upload className="h-3.5 w-3.5" />{memberBatchParsing ? "解析中..." : memberBatchFileName ? "重新上传" : "上传 Excel"}</button>
                          </div>
                        </div>
                        {memberBatchDrafts.length ? (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div aria-live="polite" className="text-sm font-medium text-gray-800 dark:text-gray-100">
                                {memberBatchCompleted ? <span>共 {memberBatchDrafts.length} 行 · <span className="text-emerald-600 dark:text-emerald-300">成功 {memberBatchOutcomes.filter((item) => item.status === "success").length}</span> · <span className="text-red-600 dark:text-red-300">失败 {memberBatchOutcomes.filter((item) => item.status === "failed").length}</span></span> : <span>共 {memberBatchDrafts.length} 行 · 可导入 {memberBatchDrafts.filter((item) => !item.errors.length).length} · <span className="text-red-600 dark:text-red-300">校验失败 {memberBatchDrafts.filter((item) => item.errors.length > 0).length}</span></span>}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => setMemberBatchPasswordsVisible((visible) => !visible)} aria-pressed={memberBatchPasswordsVisible} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">{memberBatchPasswordsVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{memberBatchPasswordsVisible ? "隐藏密码" : "显示密码"}</button>
                                <button type="button" onClick={clearMemberBatchState} disabled={memberBatchImporting} className="h-8 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">清空</button>
                                <button type="button" onClick={() => void importMemberBatch()} disabled={memberBatchParsing || memberBatchImporting || memberBatchCompleted || !memberBatchDrafts.some((item) => !item.errors.length)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><UserPlus className="h-3.5 w-3.5" />{memberBatchImporting ? "导入中..." : memberBatchCompleted ? "导入完成" : "确认导入"}</button>
                              </div>
                            </div>
                            <div className="max-h-[23rem] overflow-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                              <table className="w-max min-w-full table-auto whitespace-nowrap text-left text-xs" aria-label="Excel 成员导入明细">
                                <thead className="sticky top-0 z-10 bg-gray-50 text-gray-500 dark:bg-gray-800 dark:text-gray-300"><tr><th scope="col" className="px-4 py-3 font-medium">Excel 行</th><th scope="col" className="px-4 py-3 font-medium">用户名</th><th scope="col" className="px-4 py-3 font-medium">邮箱</th><th scope="col" className="px-4 py-3 font-medium">初始密码</th><th scope="col" className="px-4 py-3 font-medium">身份</th><th scope="col" className="px-4 py-3 font-medium">结果</th></tr></thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                  {memberBatchDrafts.map((item) => {
                                    const outcome = memberBatchOutcomes.find((result) => result.rowNo === item.rowNo);
                                    const failed = outcome?.status === "failed" || (!memberBatchCompleted && item.errors.length > 0);
                                    const succeeded = outcome?.status === "success";
                                    const reason = outcome?.reason || (!memberBatchCompleted ? item.errors.join("；") : "");
                                    return (
                                      <tr key={`batch-row-${item.rowNo}`} className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                                        <td className="px-4 py-3 font-semibold tabular-nums text-gray-700 dark:text-gray-200">第 {item.rowNo} 行</td>
                                        <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{item.displayName || <span className="text-gray-400">未填写</span>}</td>
                                        <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{item.email || <span className="text-gray-400">未填写</span>}</td>
                                        <td className="px-4 py-3 font-mono text-gray-600 dark:text-gray-300">{item.password ? memberBatchPasswordsVisible ? item.password : "••••••" : <span className="font-sans text-gray-400">未填写</span>}</td>
                                        <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{item.roleInput ? item.errors.some((error) => error.startsWith("身份不合法")) ? `无效身份（${item.roleInput}）` : getRoleLabel(item.role) : `${getRoleLabel(item.role)}（默认）`}</td>
                                        <td className="px-4 py-3"><span className="inline-flex items-center gap-1.5"><span className={`inline-flex items-center gap-1 font-medium ${failed ? "text-red-600 dark:text-red-300" : succeeded ? "text-emerald-600 dark:text-emerald-300" : "text-blue-600 dark:text-blue-300"}`}>{failed ? <CircleX className="h-3.5 w-3.5" /> : succeeded ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleHelp className="h-3.5 w-3.5" />}{failed ? memberBatchCompleted ? "失败" : "校验失败" : succeeded ? "成功" : memberBatchImporting ? "导入中" : "待导入"}</span>{reason ? <span className="text-red-600 dark:text-red-300">· {reason}</span> : null}</span></td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : (
                          <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-gray-50/40 px-4 text-center dark:border-gray-700 dark:bg-gray-950/20"><FileSpreadsheet className="mb-3 h-6 w-6 text-gray-400" /><span className="text-sm text-gray-500 dark:text-gray-400">上传 Excel 后查看逐行明细</span></div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : selectedTeamMember ? (() => {
                const member = selectedTeamMember;
                const isSelfMember = member.userId === auth?.userId;
                const isProtectedSuperAdmin = member.role === "super_admin" && !canViewPlatformConsole;
                const roleActionLoading = memberActionLoadingId === `role:${member.id}`;
                const statusActionLoading = memberActionLoadingId === `status:${member.id}`;
                const memberBusy = Boolean(memberActionLoadingId?.endsWith(`:${member.id}`)) || permissionSavingKeys.some((key) => key.startsWith(`${member.id}:`)) || Boolean(permissionGroupSavingKey?.startsWith(`${member.id}:`));
                const roleActionLoadingVisual = roleActionLoading || allLoadingVisual;
                const statusActionLoadingVisual = statusActionLoading || allLoadingVisual;
                const resetActionLoadingVisual = memberActionLoadingId === `reset:${member.id}` || allLoadingVisual;
                const deleteActionLoadingVisual = memberActionLoadingId === `delete:${member.id}` || allLoadingVisual;
                const memberBusyVisual = memberBusy || allLoadingVisual;
                return (
                  <div key={member.id}>
                    <div className="min-h-[106px] border-b border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 self-center items-center justify-center rounded-xl bg-blue-600 text-lg font-semibold text-white shadow-sm shadow-blue-600/20">{Array.from(member.displayName || member.email || "员")[0]}</div>
                        <div className="flex min-w-0 flex-1 flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex h-7 min-w-0 items-center gap-2">
                              {memberDisplayNameEditId === member.id ? (
                                <div className="h-7 min-w-[14rem]">
                                  <InlineEditField editorRef={memberDisplayNameEditorRef} value={memberDisplayNameDraft} onChange={setMemberDisplayNameDraft} onSubmit={() => void saveMemberDisplayName(member)} onCancel={cancelMemberDisplayNameEdit} disabled={memberDisplayNameSavingId === member.id || allLoadingVisual} placeholder="用户名" maxLength={48} autoFocus size="compact" inputClassName="text-sm" />
                                </div>
                              ) : (
                                <>
                                  <div className="text-base font-semibold leading-5 text-gray-800 break-words dark:text-gray-100">
                                    {member.displayName || "未命名成员"}
                                  </div>
                                  {hasPermission("team.member.manage") && !isProtectedSuperAdmin ? (
                                    <button
                                      type="button"
                                      onClick={() => startEditMemberDisplayName(member)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                                    >
                                      <TextCursorInput className="h-3 w-3" />
                                      改名
                                    </button>
                                  ) : null}
                                </>
                              )}
                              {isSelfMember ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                                  <ShieldCheck className="h-3 w-3" />
                                  当前账号
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs leading-4 text-gray-500 break-all dark:text-gray-400">{member.email || member.userId}</div>
                          </div>
                          <div className="flex max-w-full flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap xl:justify-end">
                            {isProtectedSuperAdmin ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                                <Crown className="h-3.5 w-3.5" />
                                超级管理员
                              </div>
                            ) : (
                              <div className="relative shrink-0">
                                <PreviewSourceDropdown<AppRole>
                                  value={member.role}
                                  onChange={(role) => void updateMemberRole(member, role)}
                                  disabled={!hasPermission("team.role.manage") || isSelfMember || memberBusyVisual}
                                  rootClassName="relative w-[132px] shrink-0"
                                  buttonClassName="!h-[26px] rounded-md border-gray-200 px-2.5 text-xs leading-4 dark:border-gray-700"
                                  menuClassName="top-[calc(100%+0.35rem)] min-w-[132px] p-1"
                                  ariaLabel="成员角色选项"
                                  options={[
                                    { value: "member" as AppRole, label: "协作成员" },
                                    { value: "admin" as AppRole, label: "管理员" },
                                    ...(canViewPlatformConsole ? [{ value: "super_admin" as AppRole, label: "超级管理员" }] : []),
                                  ]}
                                />
                                {roleActionLoadingVisual ? <FadeArc aria-hidden="true" className="pointer-events-none absolute right-7 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-500" /> : null}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => void updateMemberStatus(member, member.status === "active" ? "disabled" : "active")}
                              disabled={!hasPermission("team.member.manage") || isSelfMember || isProtectedSuperAdmin || memberBusyVisual}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
                                member.status === "active"
                                  ? "border-green-200 text-green-700 hover:bg-green-50 dark:border-green-900 dark:text-green-200 dark:hover:bg-green-950/30"
                                  : "border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-200 dark:hover:bg-red-950/30"
                              } disabled:cursor-not-allowed disabled:opacity-60`}
                            >
                              {statusActionLoadingVisual ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : null}
                              {statusActionLoadingVisual ? "处理中" : member.status === "active" ? "禁用账号" : "启用账号"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void resetMemberPassword(member)}
                              disabled={
                                !hasPermission("team.member.manage") ||
                                isSelfMember ||
                                isProtectedSuperAdmin ||
                                roleActionLoadingVisual ||
                                statusActionLoadingVisual ||
                                deleteActionLoadingVisual ||
                                resetActionLoadingVisual
                              }
                              className="rounded-md border border-indigo-200 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-900 dark:text-indigo-200 dark:hover:bg-indigo-950/30"
                            >
                              {resetActionLoadingVisual ? "重置中..." : "重置密码"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteMemberAccount(member)}
                              disabled={
                                !hasPermission("team.member.manage") ||
                                isSelfMember ||
                                isProtectedSuperAdmin ||
                                roleActionLoadingVisual ||
                                statusActionLoadingVisual ||
                                deleteActionLoadingVisual ||
                                resetActionLoadingVisual
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900 dark:text-red-200 dark:hover:bg-red-950/30"
                            >
                              {deleteActionLoadingVisual ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
                              {deleteActionLoadingVisual ? "注销中..." : "注销账号"}
                            </button>
                          </div>
                        </div>
                      </div>

                      <dl className="relative top-2 mt-1 grid grid-cols-1 gap-2 pt-0 text-xs leading-4 sm:flex sm:justify-between sm:gap-3">
                        <div className="flex min-w-0 items-center gap-1"><dt className="shrink-0 text-gray-400">账户注册</dt><dd className="min-w-0 truncate font-medium">{member.accountCreatedAt ? formatDateOnly(member.accountCreatedAt) : "—"}</dd></div>
                        <div className="flex min-w-0 items-center gap-1"><dt className="shrink-0 text-gray-400">加入团队</dt><dd className="min-w-0 truncate font-medium">{member.createdAt ? formatDateOnly(member.createdAt) : "—"}</dd></div>
                        <div className="flex min-w-0 items-center gap-1"><dt className="shrink-0 text-gray-400">最近登录</dt><dd className={`min-w-0 truncate font-medium ${isSelfMember ? "text-emerald-600 dark:text-emerald-300" : ""}`}>{isSelfMember ? "当前在线" : member.lastSignInAt ? formatDateOnly(member.lastSignInAt) : "暂无登录记录"}</dd></div>
                      </dl>
                    </div>
                    <div className="space-y-5 p-4 sm:p-5">
                      {[
                        { title: "文件操作权限", keys: ["object.download", "object.upload", "object.mkdir", "object.rename", "object.move_copy", "object.delete"] },
                        { title: "存储空间权限", keys: ["bucket.add", "bucket.edit"] },
                        { title: "分享协作权限", keys: ["share.manage", "preview.online", "editor.online.save"] },
                      ].map((group) => {
                        const groupSaving = permissionGroupSavingKey === `${member.id}:group:${group.title}`;
                        const groupSavingVisual = groupSaving || allLoadingVisual;
                        return (
                        <div key={group.title}>
                          <div className="mb-2.5 flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" aria-hidden="true" /><h4 className="text-sm font-semibold">{group.title}</h4></div><div className="flex shrink-0 items-center gap-3 text-[11px]"><button type="button" onClick={() => void setMemberPermissionGroup(member, group.title, group.keys as PermissionKey[], true)} disabled={!hasPermission("team.permission.grant") || isProtectedSuperAdmin || memberBusyVisual || teamMembersLoadingVisual} className="text-gray-400 transition-colors hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-500 dark:hover:text-blue-300">{groupSavingVisual ? "处理中..." : "全部启用"}</button><button type="button" onClick={() => void setMemberPermissionGroup(member, group.title, group.keys as PermissionKey[], false)} disabled={!hasPermission("team.permission.grant") || isProtectedSuperAdmin || memberBusyVisual || teamMembersLoadingVisual} className="text-gray-400 transition-colors hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-500 dark:hover:text-blue-300">{groupSavingVisual ? "处理中..." : "全部禁用"}</button></div></div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {REQUESTABLE_PERMISSION_OPTIONS.filter((option) => group.keys.includes(option.key)).map((option) => {
                              const visualState = getMemberPermissionVisualState(member, option.key);
                              const permissionSaving = permissionSavingKeys.includes(`${member.id}:${option.key}`);
                              const permissionSavingVisual = permissionSaving || allLoadingVisual;
                              const enabled = permissionSaving && permissionSavingEnabled !== null ? permissionSavingEnabled : visualState === "enabled" || visualState === "draft_enable";
                              const PermissionIcon = ({ "bucket.add": HardDrive, "bucket.edit": Settings2, "object.download": Download, "object.upload": Upload, "object.mkdir": FolderPlus, "object.rename": TextCursorInput, "object.move_copy": Copy, "object.delete": Trash2, "share.manage": Share2, "preview.online": Eye, "editor.online.save": Save } as Partial<Record<PermissionKey, typeof Upload>>)[option.key] || ShieldCheck;
                              return (
                                <div key={option.key} className={`flex items-center gap-2.5 rounded-xl border p-3 text-left ${visualState === "draft_enable" ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30" : visualState === "draft_disable" ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30" : enabled ? "border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/20" : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"}`}>
                                  <PermissionIcon className={`h-5 w-5 shrink-0 ${enabled ? "text-blue-500" : "text-gray-400"}`} />
                                  <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{option.label}</span></span>
                                  <div className="relative shrink-0">
                                    {permissionSavingVisual ? <FadeArc className="pointer-events-none absolute -left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-500" aria-hidden="true" /> : null}
                                    <button type="button" role="switch" aria-checked={enabled} aria-busy={permissionSavingVisual} aria-label={option.label} disabled={!hasPermission("team.permission.grant") || isProtectedSuperAdmin || memberBusyVisual || teamMembersLoadingVisual} onClick={() => void toggleMemberPermission(member, option.key)} className="inline-flex h-7 w-11 shrink-0 items-center justify-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"><span aria-hidden="true" className={`inline-flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors duration-200 ${enabled ? "bg-blue-500" : "bg-gray-300 dark:bg-gray-700"}`}><span className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${enabled ? "translate-x-3.5" : "translate-x-0"}`} /></span></button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })() : (
                <div className="flex min-h-72 h-full flex-col items-center justify-center px-6 py-12 text-center"><div className="mb-4 rounded-2xl bg-gray-100 p-4 dark:bg-gray-800"><Users className="h-8 w-8 text-gray-400" /></div><h3 className="text-sm font-medium">{teamMembersLoadingVisual ? "正在加载成员" : "暂无可展示的成员"}</h3><p className="mt-2 text-xs text-gray-500">{teamMemberSearchTerm ? "试试其他关键词，或清除左侧搜索条件。" : "添加团队成员后，可在这里查看资料和管理权限。"}</p></div>
              )}
            </section>
          </div>
          )}
        </div>
      </Modal>

      <Modal
        open={teamMemberViewerOpen}
        title="团队成员"
        description="查看当前项目团队成员（只读）"
        loading={teamMembersLoadingVisual}
        loadingLabel="正在加载团队成员…"
        panelClassName="max-w-[96vw] sm:max-w-[760px]"
        zIndex={320}
        showHeaderClose
        onClose={() => setTeamMemberViewerOpen(false)}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
              <Users className="w-3.5 h-3.5" />
              {meInfo?.team.name || "当前团队"}
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] leading-none text-white">{teamMembers.length}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                void fetchTeamMembers();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {teamMembersLoadingVisual ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
              刷新
            </button>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div className="max-h-[60vh] overflow-auto">
              {teamMembersLoadingVisual ? (
                <div className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">成员加载中...</div>
              ) : teamMembers.length ? (
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  {teamMembers.map((member) => {
                    const isSelfMember = member.userId === auth?.userId;
                    const roleText =
                      member.role === "super_admin" ? "超级管理员" : member.role === "admin" ? "管理员" : "协作成员";
                    return (
                      <div key={`viewer-${member.id}`} className="px-4 py-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <div className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">
                                {member.displayName || "未命名成员"}
                              </div>
                              {isSelfMember ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                                  <ShieldCheck className="h-3 w-3" />
                                  当前账号
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                              {member.email || member.userId}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
                              {roleText}
                            </span>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                member.status === "active"
                                  ? "border border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/30 dark:text-green-200"
                                  : "border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
                              }`}
                            >
                              {member.status === "active" ? "启用中" : "已禁用"}
                            </span>
                            <span className="text-[11px] text-gray-400 dark:text-gray-500">
                              加入于 {formatDateTime(member.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">暂无成员</div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={platformConsoleOpen}
        title="平台管理"
        description="超级管理员跨团队视图"
        loading={platformLoadingVisual}
        loadingLabel="正在加载平台数据…"
        panelClassName="max-w-[96vw] sm:max-w-[980px]"
        zIndex={340}
        showHeaderClose
        onClose={() => setPlatformConsoleOpen(false)}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <Crown className="w-3.5 h-3.5" />
              超级管理员视图
            </div>
            <button
              type="button"
              onClick={() => void fetchPlatformSummary()}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {platformLoadingVisual ? <FadeArc aria-hidden="true" className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
              刷新
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900">
              <div className="text-[11px] text-gray-500 dark:text-gray-400">团队总数</div>
              <div className="mt-1 text-lg font-semibold text-gray-800 dark:text-gray-100">{platformSummary?.totals.teams ?? "-"}</div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900">
              <div className="text-[11px] text-gray-500 dark:text-gray-400">成员总数</div>
              <div className="mt-1 text-lg font-semibold text-gray-800 dark:text-gray-100">{platformSummary?.totals.members ?? "-"}</div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900">
              <div className="text-[11px] text-gray-500 dark:text-gray-400">桶总数</div>
              <div className="mt-1 text-lg font-semibold text-gray-800 dark:text-gray-100">{platformSummary?.totals.buckets ?? "-"}</div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900">
              <div className="text-[11px] text-gray-500 dark:text-gray-400">待审批申请</div>
              <div className="mt-1 text-lg font-semibold text-gray-800 dark:text-gray-100">{platformSummary?.totals.pendingRequests ?? "-"}</div>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div className="px-3 py-2 border-b border-gray-200 text-xs font-medium text-gray-500 dark:border-gray-800 dark:text-gray-400">
              团队列表
            </div>
            <div className="max-h-[48vh] overflow-auto">
              {platformLoadingVisual ? (
                <div className="px-3 py-3 text-sm text-gray-500 dark:text-gray-400">平台数据加载中...</div>
              ) : platformSummary?.teams?.length ? (
                platformSummary.teams.map((team) => (
                  <div key={team.id} className="px-3 py-2 border-b border-gray-100 last:border-b-0 dark:border-gray-800">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-gray-800 truncate dark:text-gray-100">{team.name}</div>
                        <div className="text-[11px] text-gray-500 truncate dark:text-gray-400">Owner: {team.ownerUserId}</div>
                      </div>
                      <div className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2 py-0.5 text-[10px] text-gray-500 dark:border-gray-700 dark:text-gray-400">
                        <Settings2 className="w-3 h-3" />
                        管理员 {team.admins}
                      </div>
                    </div>
                    <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                      <div>成员 {team.members}</div>
                      <div>桶 {team.buckets}</div>
                      <div>待审批 {team.pendingRequests}</div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="px-3 py-3 text-sm text-gray-500 dark:text-gray-400">暂无团队数据</div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={profileEditOpen}
        title="修改用户名"
        description="用于团队内成员识别显示"
        zIndex={340}
        onClose={() => {
          setProfileEditOpen(false);
          setProfileNameDraft(meInfo?.profile.displayName || "");
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setProfileEditOpen(false);
                setProfileNameDraft(meInfo?.profile.displayName || "");
              }}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={() => {
                void saveDisplayName();
              }}
              disabled={profileSaving || !hasPermission("account.self.manage")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              保存
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">用户名</label>
            <input
              value={profileNameDraft}
              onChange={(e) => setProfileNameDraft(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
              placeholder="请输入用户名"
            />
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">建议填写真实姓名，便于团队管理和权限审批识别。</div>
        </div>
      </Modal>

      <Modal
        open={changePasswordOpen}
        title="修改密码"
        zIndex={340}
        onClose={() => {
          setChangePasswordOpen(false);
          setChangePasswordValue("");
          setChangePasswordConfirmValue("");
          setShowChangePassword(false);
          setShowChangePasswordConfirm(false);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setChangePasswordOpen(false);
                setChangePasswordValue("");
                setChangePasswordConfirmValue("");
                setShowChangePassword(false);
                setShowChangePasswordConfirm(false);
              }}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={() => {
                void handleChangePassword();
              }}
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              保存新密码
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">新密码</label>
            <div className="relative">
              <input
                type={showChangePassword ? "text" : "password"}
                value={changePasswordValue}
                onChange={(e) => setChangePasswordValue(e.target.value)}
                className="w-full px-4 py-2.5 pr-10 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="至少六位密码"
              />
              <button
                type="button"
                onClick={() => setShowChangePassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                aria-label={showChangePassword ? "隐藏密码" : "显示密码"}
              >
                {showChangePassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">确认新密码</label>
            <div className="relative">
              <input
                type={showChangePasswordConfirm ? "text" : "password"}
                value={changePasswordConfirmValue}
                onChange={(e) => setChangePasswordConfirmValue(e.target.value)}
                className="w-full px-4 py-2.5 pr-10 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="再次输入新密码"
              />
              <button
                type="button"
                onClick={() => setShowChangePasswordConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                aria-label={showChangePasswordConfirm ? "隐藏密码" : "显示密码"}
              >
                {showChangePasswordConfirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteAccountOpen}
        title="注销账号"
        description="该操作不可恢复，将永久删除当前账号及其桶配置。"
        zIndex={340}
        onClose={() => {
          setDeleteAccountOpen(false);
          setDeleteAccountConfirmText("");
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setDeleteAccountOpen(false);
                setDeleteAccountConfirmText("");
              }}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={() => {
                void handleDeleteAccount();
              }}
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              确认注销
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="text-sm text-red-700 leading-relaxed dark:text-red-200">
            注销后无法恢复，账号下已绑定的桶配置会一并清理。
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">请输入“注销”确认</label>
            <input
              value={deleteAccountConfirmText}
              onChange={(e) => setDeleteAccountConfirmText(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-red-500/20 focus:border-red-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
              placeholder="注销"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={addBucketOpen}
        title={editingBucketId ? "编辑存储连接" : `配置 ${getStorageProviderLabel(bucketForm.provider)}`}
        zIndex={340}
        panelClassName="md:max-h-[90vh]"
        contentClassName="md:overflow-y-auto"
        onClose={closeAddBucket}
        footer={
          <div className="flex justify-end gap-2">
            <button onClick={closeAddBucket} className={MODAL_CANCEL_BUTTON_CLASS}>
              取消
            </button>
            <button
              onClick={() => {
                void handleSaveBucket();
              }}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="h-4 w-4" />
              {editingBucketId ? "保存修改" : "保存"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">存储平台</label>
              <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 dark:border-gray-800 dark:bg-gray-950/40">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                  <StorageProviderIcon provider={bucketForm.provider} className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{getStorageProviderLabel(bucketForm.provider)}</div>
                </div>
              </div>
              {editingBucketId ? <div className="mt-1 text-xs text-gray-400">已有连接不能直接更换平台，如需更换请新增连接。</div> : null}
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">显示名称</label>
              <input
                value={bucketForm.bucketLabel}
                onChange={(e) => setBucketForm((prev) => ({ ...prev, bucketLabel: e.target.value }))}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
                placeholder="例如：我的云盘"
              />
            </div>
            <div className={isS3StorageProvider(bucketForm.provider) ? "md:col-span-2" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">
                {bucketForm.provider === "cloudflare_r2" ? "R2 桶名称" : "存储桶名称"}{" "}
                <span className="text-red-500">*</span>
              </label>
              <input
                value={bucketForm.bucketName}
                onChange={(e) => {
                  setBucketForm((prev) => ({ ...prev, bucketName: e.target.value }));
                  setBucketFormErrors((prev) => ({ ...prev, bucketName: undefined }));
                }}
                className={`w-full px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500 ${
                  bucketFormErrors.bucketName
                    ? "border-red-500 dark:border-red-500"
                    : "border-gray-200 dark:border-gray-800"
                }`}
              />
              {bucketFormErrors.bucketName ? (
                <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.bucketName}</div>
              ) : null}
            </div>
            <div className={bucketForm.provider === "cloudflare_r2" ? "md:col-span-2" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">
                Cloudflare 账户 ID{" "}
                <span className="text-red-500">*</span>
              </label>
              <input
                value={bucketForm.accountId}
                onChange={(e) => {
                  setBucketForm((prev) => ({ ...prev, accountId: e.target.value }));
                  setBucketFormErrors((prev) => ({ ...prev, accountId: undefined }));
                }}
                className={`w-full px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500 ${
                  bucketFormErrors.accountId
                    ? "border-red-500 dark:border-red-500"
                    : "border-gray-200 dark:border-gray-800"
                }`}
              />
              {bucketFormErrors.accountId ? (
                <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.accountId}</div>
              ) : null}
            </div>
            <div className={isS3StorageProvider(bucketForm.provider) ? "md:col-span-2" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">
                访问密钥 ID（Access Key ID）{" "}
                {isNewBucket ? <span className="text-red-500">*</span> : null}
              </label>
              <div className="relative">
                <input
                  type={showBucketAccessKeyId ? "text" : "password"}
                  value={bucketForm.accessKeyId}
                  onChange={(e) => {
                    setBucketForm((prev) => ({ ...prev, accessKeyId: e.target.value }));
                    setBucketFormErrors((prev) => ({ ...prev, accessKeyId: undefined }));
                  }}
                  className={`w-full px-4 py-2.5 pr-10 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500 ${
                    bucketFormErrors.accessKeyId
                      ? "border-red-500 dark:border-red-500"
                      : "border-gray-200 dark:border-gray-800"
                  }`}
                  placeholder={editingBucketId ? "留空表示不修改" : ""}
                />
                <button
                  type="button"
                  onClick={() => setShowBucketAccessKeyId((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                  aria-label={showBucketAccessKeyId ? "隐藏密码" : "显示密码"}
                >
                  {showBucketAccessKeyId ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {bucketFormErrors.accessKeyId ? (
                <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.accessKeyId}</div>
              ) : null}
            </div>
            <div className={isS3StorageProvider(bucketForm.provider) ? "md:col-span-2" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">
                机密访问密钥（Secret Access Key）{" "}
                {isNewBucket ? <span className="text-red-500">*</span> : null}
              </label>
              <div className="relative">
                <input
                  type={showBucketSecretAccessKey ? "text" : "password"}
                  value={bucketForm.secretAccessKey}
                  onChange={(e) => {
                    setBucketForm((prev) => ({ ...prev, secretAccessKey: e.target.value }));
                    setBucketFormErrors((prev) => ({ ...prev, secretAccessKey: undefined }));
                  }}
                  className={`w-full px-4 py-2.5 pr-10 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500 ${
                    bucketFormErrors.secretAccessKey
                      ? "border-red-500 dark:border-red-500"
                      : "border-gray-200 dark:border-gray-800"
                  }`}
                  placeholder={editingBucketId ? "留空表示不修改" : ""}
                />
                <button
                  type="button"
                  onClick={() => setShowBucketSecretAccessKey((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                  aria-label={showBucketSecretAccessKey ? "隐藏密码" : "显示密码"}
                >
                  {showBucketSecretAccessKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {bucketFormErrors.secretAccessKey ? (
                <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.secretAccessKey}</div>
              ) : null}
            </div>
            <div className={bucketForm.provider === "webdav" ? "md:col-span-2" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">WebDAV 地址 <span className="text-red-500">*</span></label>
              <input
                value={bucketForm.endpoint}
                onChange={(e) => {
                  setBucketForm((prev) => ({ ...prev, endpoint: e.target.value }));
                  setBucketFormErrors((prev) => ({ ...prev, endpoint: undefined }));
                }}
                placeholder="https://server.example.com/dav"
                className={`w-full px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500 ${bucketFormErrors.endpoint ? "border-red-500" : "border-gray-200 dark:border-gray-800"}`}
              />
              {bucketFormErrors.endpoint ? <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.endpoint}</div> : null}
            </div>
            <details className={bucketForm.provider === "aws_s3" || bucketForm.provider === "custom_s3" ? "md:col-span-2 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 dark:border-gray-800 dark:bg-gray-950/30" : "hidden"}>
              <summary className="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-200">连接选项</summary>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">S3 Endpoint（选填）</label>
                  <input
                    value={bucketForm.endpoint}
                    onChange={(e) => setBucketForm((prev) => ({ ...prev, endpoint: e.target.value }))}
                    placeholder="https://s3.example.com"
                    className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">区域 Region</label>
                  <select
                    value={isCommonS3Region(bucketForm.region) ? bucketForm.region : "__custom__"}
                    onChange={(e) => setBucketForm((prev) => ({ ...prev, region: e.target.value === "__custom__" ? "" : e.target.value }))}
                    className="w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                  >
                    {COMMON_S3_REGIONS.map((region) => <option key={region} value={region}>{region}</option>)}
                    <option value="__custom__">其他区域（手动输入）</option>
                  </select>
                  {!isCommonS3Region(bucketForm.region) ? (
                    <input
                      value={bucketForm.region}
                      onChange={(e) => setBucketForm((prev) => ({ ...prev, region: e.target.value }))}
                      placeholder="输入 Region"
                      className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
                    />
                  ) : null}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bucketForm.pathStyle}
                  onClick={() => setBucketForm((prev) => ({ ...prev, pathStyle: !prev.pathStyle }))}
                  className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3 text-left dark:border-gray-800 dark:bg-gray-900 md:col-span-2"
                >
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-200">路径式访问</span>
                  <span className={`relative h-6 w-11 rounded-full transition-colors ${bucketForm.pathStyle ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-700"}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${bucketForm.pathStyle ? "translate-x-5" : "translate-x-0.5"}`} />
                  </span>
                </button>
              </div>
            </details>
            <details className={bucketForm.provider === "webdav" || bucketForm.provider === "google_drive" ? "md:col-span-2 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 dark:border-gray-800 dark:bg-gray-950/30" : "hidden"}>
              <summary className="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-200">根目录（选填）</summary>
              <input
                value={bucketForm.rootPath}
                onChange={(e) => setBucketForm((prev) => ({ ...prev, rootPath: e.target.value }))}
                placeholder={bucketForm.provider === "webdav" ? "例如：files/test；留空表示根目录" : "例如：QingDock/文档；留空表示根目录"}
                className="mt-4 w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
              />
            </details>
            <div className={bucketForm.provider === "onedrive" || bucketForm.provider === "dropbox" ? "md:col-span-2" : "hidden"}>
              <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">根目录（选填）</label>
              <input
                value={bucketForm.rootPath}
                onChange={(e) => setBucketForm((prev) => ({ ...prev, rootPath: e.target.value }))}
                placeholder="例如：工作资料/项目A"
                className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500"
              />
            </div>
            <div className={bucketForm.provider === "webdav" ? "" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">用户名 <span className="text-red-500">*</span></label>
              <input
                value={bucketForm.username}
                onChange={(e) => {
                  setBucketForm((prev) => ({ ...prev, username: e.target.value }));
                  setBucketFormErrors((prev) => ({ ...prev, username: undefined }));
                }}
                className={`w-full px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 ${bucketFormErrors.username ? "border-red-500" : "border-gray-200 dark:border-gray-800"}`}
              />
              {bucketFormErrors.username ? <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.username}</div> : null}
            </div>
            <div className={bucketForm.provider === "webdav" ? "" : "hidden"}>
              <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">密码 {isNewBucket ? <span className="text-red-500">*</span> : null}</label>
              <input
                type={showBucketSecretAccessKey ? "text" : "password"}
                value={bucketForm.password}
                onChange={(e) => {
                  setBucketForm((prev) => ({ ...prev, password: e.target.value }));
                  setBucketFormErrors((prev) => ({ ...prev, password: undefined }));
                }}
                placeholder={editingBucketId ? "留空表示不修改" : ""}
                className={`w-full px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:text-gray-100 ${bucketFormErrors.password ? "border-red-500" : "border-gray-200 dark:border-gray-800"}`}
              />
              {bucketFormErrors.password ? <div className="mt-1 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.password}</div> : null}
            </div>
            <div className={isOAuthStorageProvider(bucketForm.provider) ? "md:col-span-2 rounded-xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/20" : "hidden"}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {bucketOAuthProvider === bucketForm.provider && bucketOAuthGrantToken
                      ? `${getStorageProviderLabel(bucketForm.provider)} 已授权`
                      : editingBucketId
                        ? "当前连接已保存授权"
                        : `一键登录 ${getStorageProviderLabel(bucketForm.provider)} 账户`}
                  </div>
                  {bucketOAuthProvider === bucketForm.provider && bucketOAuthGrantToken ? (
                    <div className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">授权成功，点击下方保存即可完成连接。</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => void handleStorageOAuthLogin()}
                  disabled={bucketOAuthLoading}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {bucketOAuthLoading ? <FadeArc className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                  {bucketOAuthLoading
                    ? "正在打开登录…"
                    : bucketOAuthProvider === bucketForm.provider && bucketOAuthGrantToken
                      ? "重新登录"
                      : `登录 ${getStorageProviderLabel(bucketForm.provider)}`}
                </button>
              </div>
              {bucketFormErrors.accessToken ? <div className="mt-2 text-xs text-red-600 dark:text-red-300">{bucketFormErrors.accessToken}</div> : null}
            </div>
            {isOAuthStorageProvider(bucketForm.provider) ? (
              <details className="md:col-span-2 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 dark:border-gray-800 dark:bg-gray-950/30">
                <summary className="cursor-pointer text-sm text-gray-600 dark:text-gray-300">手动配置（高级）</summary>
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">访问令牌</label>
                    <textarea
                      rows={2}
                      value={bucketForm.accessToken}
                      onChange={(e) => {
                        setBucketForm((prev) => ({ ...prev, accessToken: e.target.value }));
                        setBucketFormErrors((prev) => ({ ...prev, accessToken: undefined }));
                      }}
                      placeholder={editingBucketId ? "留空表示不修改" : "Access Token"}
                      className="w-full resize-y rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">刷新令牌</label>
                    <textarea
                      rows={2}
                      value={bucketForm.refreshToken}
                      onChange={(e) => setBucketForm((prev) => ({ ...prev, refreshToken: e.target.value }))}
                      placeholder={editingBucketId ? "留空表示不修改" : "Refresh Token"}
                      className="w-full resize-y rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">Client ID</label>
                    <input
                      value={bucketForm.clientId}
                      onChange={(e) => setBucketForm((prev) => ({ ...prev, clientId: e.target.value }))}
                      placeholder={editingBucketId ? "留空表示不修改" : ""}
                      className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">Client Secret</label>
                    <input
                      type="password"
                      value={bucketForm.clientSecret}
                      onChange={(e) => setBucketForm((prev) => ({ ...prev, clientSecret: e.target.value }))}
                      placeholder={editingBucketId ? "留空表示不修改" : ""}
                      className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                    />
                  </div>
                  {bucketForm.provider === "onedrive" ? (
                    <div>
                      <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">Tenant ID</label>
                      <input
                        value={bucketForm.tenantId}
                        onChange={(e) => setBucketForm((prev) => ({ ...prev, tenantId: e.target.value }))}
                        placeholder="common"
                        className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                      />
                    </div>
                  ) : null}
                  {bucketForm.provider === "onedrive" || bucketForm.provider === "google_drive" ? (
                    <div>
                      <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">{bucketForm.provider === "onedrive" ? "Drive ID（选填）" : "根文件夹 ID（选填）"}</label>
                      <input
                        value={bucketForm.driveId}
                        onChange={(e) => setBucketForm((prev) => ({ ...prev, driveId: e.target.value }))}
                        className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                      />
                    </div>
                  ) : null}
                </div>
              </details>
            ) : null}
            <details className={isS3StorageProvider(bucketForm.provider) ? "md:col-span-2 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 dark:border-gray-800 dark:bg-gray-950/30" : "hidden"}>
              <summary className="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-200">公开访问（选填）</summary>
              <div className="mt-4 grid grid-cols-1 gap-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">公共开发 URL</label>
                  <input
                    value={bucketForm.publicBaseUrl}
                    onChange={(e) => setBucketForm((prev) => ({ ...prev, publicBaseUrl: e.target.value }))}
                    className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">自定义域名</label>
                  <input
                    value={bucketForm.customBaseUrl}
                    onChange={(e) => setBucketForm((prev) => ({ ...prev, customBaseUrl: e.target.value }))}
                    className="w-full rounded-xl border border-gray-200 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
                  />
                </div>
              </div>
            </details>
          </div>
        </div>
      </Modal>

      <Modal
        open={bucketDeleteOpen}
        title="确认删除存储连接？"
        zIndex={340}
        onClose={() => {
          setBucketDeleteOpen(false);
          setBucketDeleteTargetId(null);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setBucketDeleteOpen(false);
                setBucketDeleteTargetId(null);
              }}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={() => {
                if (!bucketDeleteTargetId) return;
                void handleDeleteBucket(bucketDeleteTargetId);
              }}
              disabled={!bucketDeleteTargetId}
              className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-sm font-medium"
            >
              删除连接
            </button>
          </div>
        }
      >
        <div className="text-sm text-gray-700 leading-relaxed dark:text-gray-200">
          将删除以下存储连接配置：
          <span className="font-semibold"> {bucketDeleteTargetMeta?.Name || bucketDeleteTargetMeta?.bucketName || bucketDeleteTargetId || "-"}</span>
          。该操作不会删除远端真实文件，只会移除本账号下的连接配置。
        </div>
      </Modal>

      <Modal
        open={logoutOpen}
        title="确认退出登录？"
        zIndex={340}
        onClose={() => setLogoutOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setLogoutOpen(false)}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={() => {
                setLogoutOpen(false);
                handleLogout();
              }}
              className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-sm font-medium"
            >
              退出登录
            </button>
          </div>
        }
      >
        <div className="text-sm text-gray-700 dark:text-gray-200">退出后将清除本地登录状态，需要重新输入邮箱和密码才能继续使用。确定退出登录吗？</div>
      </Modal>

      <Modal
        open={resetPasswordResultOpen}
        title="密码已重置"
        description={resetPasswordResult ? `成员：${resetPasswordResult.memberLabel}` : undefined}
        zIndex={360}
        onClose={() => {
          setResetPasswordResultOpen(false);
          setResetPasswordResult(null);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setResetPasswordResultOpen(false);
                setResetPasswordResult(null);
              }}
              className="px-4 py-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-medium dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              关闭
            </button>
            <button
              onClick={() => {
                if (!resetPasswordResult?.password || resetPasswordResult.password === "（服务端未返回）") return;
                void copyToClipboard(resetPasswordResult.password);
              }}
              disabled={!resetPasswordResult?.password || resetPasswordResult.password === "（服务端未返回）"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Copy className="w-4 h-4" />
              复制密码
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">新密码</label>
            <input
              readOnly
              value={resetPasswordResult?.password ?? ""}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
            />
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            请及时将新密码发给该成员，并建议成员登录后立即修改密码。
          </div>
        </div>
      </Modal>

	      <Modal
	        open={linkOpen}
	        title="链接设置"
	        description={selectedBucket ? `桶：${selectedBucket}` : undefined}
	        onClose={() => setLinkOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setLinkOpen(false)}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={saveLinkConfig}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium"
            >
              保存
            </button>
          </div>
        }
	      >
	        <div className="space-y-4">
	          <div>
	            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">公共开发 URL（可选）</label>
	            <input
	              value={linkPublic}
	              onChange={(e) => setLinkPublic(e.target.value)}
	              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
	            />
	          </div>

	          <div>
	            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">自定义域名（可选）</label>
	            <input
	              value={linkCustom}
	              onChange={(e) => setLinkCustom(e.target.value)}
	              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
	            />
	          </div>


		          <div>
		            <label className="block text-sm font-medium text-gray-700 mb-2 dark:text-gray-200">R2 存储桶名称（必填）</label>
		            <input
		              value={linkS3BucketName}
		              onChange={(e) => setLinkS3BucketName(e.target.value)}
		              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none dark:bg-gray-950 dark:border-gray-800 dark:text-gray-100 dark:placeholder:text-gray-500"
		            />
		            <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
		              修改后将重新校验该桶名，校验通过才会保存。
		            </div>
		          </div>
	        </div>
	      </Modal>

      <Modal
        open={deleteOpen}
        title="确认移入回收站"
        contentClassName="r2-modal-confirm-content"
        onClose={() => setDeleteOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setDeleteOpen(false)}
              className={MODAL_CANCEL_BUTTON_CLASS}
            >
              取消
            </button>
            <button
              onClick={executeDelete}
              disabled={deleteSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-70"
            >
              {deleteSubmitting ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : null}
              {deleteSubmitting ? "移入中" : "移入回收站"}
            </button>
          </div>
        }
      >
        <div className="space-y-2 text-sm text-gray-700 dark:text-gray-200">
          <p>
            {recycleDeleteSingleTarget ? (
              <>
                确定将「<span className="font-medium text-gray-900 dark:text-gray-100">{recycleDeleteSingleName}</span>」
                {recycleDeleteSingleTarget.type === "folder" ? "文件夹" : "文件"}移入回收站吗？
              </>
            ) : (
              `确定将选中的 ${recycleDeleteTargets.length} 项内容移入回收站吗？`
            )}
          </p>
          <p className="text-xs leading-5 text-gray-500 dark:text-gray-400">
            移入后可在「我的回收」中恢复；管理员可在回收站中彻底删除。
          </p>
        </div>
      </Modal>

      {(selectedBucket || transferCenterPreviewActive) && transferPanelMounted ? (
          <>
            <button
              type="button"
              aria-label="关闭传输中心"
              onClick={() => setUploadPanelOpen(false)}
              className={`fixed inset-0 z-[250] bg-black/35 ${transferPanelClosing ? "pointer-events-none r2-backdrop-exit" : "r2-backdrop-enter"}`}
            />
            <div
              role="dialog"
              aria-label="传输中心"
              className={`fixed z-[260] flex h-[min(60dvh,420px)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.24)] ring-1 ring-black/5 dark:border-gray-800 dark:bg-gray-900 dark:shadow-[0_24px_70px_rgba(0,0,0,0.52)] dark:ring-white/5 ${transferPanelClosing ? "pointer-events-none r2-transfer-panel-exit" : "r2-transfer-panel-enter"}`}
              style={{
                left: uploadPanelPosition?.left ?? 12,
                top: uploadPanelPosition?.top ?? 72,
                width: uploadPanelPosition?.width ?? 460,
                maxWidth: "calc(100vw - 1.5rem)",
                maxHeight: "calc(100dvh - 1.5rem)",
                transformOrigin: uploadPanelPosition
                  ? `${uploadPanelPosition.originX}px ${uploadPanelPosition.originY}px`
                  : "top right",
              }}
            >
              <div className="border-b border-gray-100 dark:border-gray-800">
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                    <span>传输中心</span>
                    {transferCenterPreviewActive ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">模拟数据</span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isFilesSpace ? (
                      <>
                        <button
                          onClick={() => runTransferPanelAction(() => openUploadPicker("file"))}
                          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          上传文件
                        </button>
                        <button
                          onClick={() => runTransferPanelAction(() => openUploadPicker("folder"))}
                          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          上传文件夹
                        </button>
                      </>
                    ) : null}
                    <button
                      onClick={() => setUploadPanelOpen(false)}
                      className="-mr-1 rounded-md p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                      title="关闭"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <SlidingTabList
                  activeKey={uploadPanelTab}
                  variant="underline"
                  className="-mt-1 flex items-center gap-4 px-4 pb-0 text-xs font-medium sm:gap-5"
                  indicatorClassName="bg-blue-600 dark:bg-blue-300"
                  role="tablist"
                  aria-label="传输任务"
                >
                  <button type="button" role="tab" aria-selected={uploadPanelTab === "uploading"} onClick={() => setUploadPanelTab("uploading")} className={`relative z-[1] px-0.5 py-2 transition-colors ${uploadPanelTab === "uploading" ? "text-blue-700 dark:text-blue-200" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
                    正在上传 {activeUploadTasks.length ? `(${activeUploadTasks.length})` : ""}
                  </button>
                  <button type="button" role="tab" aria-selected={uploadPanelTab === "uploaded"} onClick={() => setUploadPanelTab("uploaded")} className={`relative z-[1] px-0.5 py-2 transition-colors ${uploadPanelTab === "uploaded" ? "text-blue-700 dark:text-blue-200" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
                    上传完毕 {completedUploadTasks.length ? `(${completedUploadTasks.length})` : ""}
                  </button>
                  <button type="button" role="tab" aria-selected={uploadPanelTab === "downloading"} onClick={() => setUploadPanelTab("downloading")} className={`relative z-[1] px-0.5 py-2 transition-colors ${uploadPanelTab === "downloading" ? "text-blue-700 dark:text-blue-200" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
                    正在下载 {activeDownloadTasks.length ? `(${activeDownloadTasks.length})` : ""}
                  </button>
                  <button type="button" role="tab" aria-selected={uploadPanelTab === "downloaded"} onClick={() => setUploadPanelTab("downloaded")} className={`relative z-[1] px-0.5 py-2 transition-colors ${uploadPanelTab === "downloaded" ? "text-blue-700 dark:text-blue-200" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
                    下载完毕 {completedDownloadTasks.length ? `(${completedDownloadTasks.length})` : ""}
                  </button>
                  {(uploadPanelTab === "uploaded" && completedUploadTasks.length > 0) || (uploadPanelTab === "downloaded" && completedDownloadTasks.length > 0) ? (
	                    <button type="button" onClick={() => { if (transferCenterPreviewActive) { setTransferCenterPreview("off"); return; } if (uploadPanelTab === "uploaded") { replaceUploadTasks((prev) => prev.filter((t) => isActiveUploadStatus(t.status))); setUploadPanelTab("uploading"); } else { setDownloadTasks((prev) => prev.filter((t) => isActiveDownloadStatus(t.status))); setUploadPanelTab("downloading"); } }} className="ml-auto shrink-0 rounded-md px-1.5 py-1 text-xs font-medium text-gray-400 transition hover:bg-red-50 hover:text-red-600 dark:text-gray-500 dark:hover:bg-red-950/30 dark:hover:text-red-300">
                      清理
                    </button>
                  ) : null}
                </SlidingTabList>
              </div>
	              <div className="min-h-0 flex-1 overflow-auto divide-y divide-gray-100 dark:divide-gray-800">
	                {visibleUploadTasks.length === 0 && visibleDownloadTasks.length === 0 ? (
	                  <div className="flex h-full flex-col items-center justify-center px-4 py-8 text-center">
	                    {uploadPanelTab === "downloading" || uploadPanelTab === "downloaded"
                        ? <Download className="mx-auto h-8 w-8 text-gray-300 dark:text-gray-600" />
                        : <Upload className="mx-auto h-8 w-8 text-gray-300 dark:text-gray-600" />}
                    <div className="mt-3 text-sm font-medium text-gray-400 dark:text-gray-500">
	                      {uploadPanelTab === "uploading"
	                        ? "暂无正在上传的任务"
	                        : uploadPanelTab === "uploaded"
	                          ? "暂无上传记录"
	                          : uploadPanelTab === "downloading"
	                            ? "暂无正在下载的任务"
	                            : "暂无下载记录"}
	                    </div>
	                  </div>
	                ) : <>
	                {visibleUploadTasks.map((t) => {
	                  const uploadedBytes = Math.min(t.loaded, t.file.size);
	                  const pctRaw = t.file.size ? Math.min(100, (uploadedBytes / t.file.size) * 100) : 0;
	                  const pct = Math.round(pctRaw);
	                  const uploadingProgressLabel = `已上传 ${pct}% · ${formatSize(uploadedBytes)} / ${formatSize(t.file.size)}`;
	                  const uploadingSpeedLabel = formatSpeed(t.speedBps);
	                  return (
                    <div key={t.id} className="px-4 py-3">
	                      <div className="flex items-start justify-between gap-3">
	                        <div className="flex min-w-0 flex-1 items-center gap-3">
                            <img
                              src={getFileIconSrc("file", t.file.name)}
                              alt=""
                              aria-hidden="true"
                              className="h-8 w-8 shrink-0 object-contain"
                              draggable={false}
                            />
	                            <div className="min-w-0 flex-1">
	                            <div className="text-sm font-medium text-gray-900 truncate dark:text-gray-100" title={t.key}>
	                              {t.file.name}
	                            </div>
	                          {t.status === "uploading" ? (
	                            <div className="mt-0.5 flex items-center justify-between gap-6 text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
	                              <span className="min-w-0 truncate" title={uploadingProgressLabel}>{uploadingProgressLabel}</span>
	                              <span className="min-w-[72px] shrink-0 text-right" title={`实时网络速度：${uploadingSpeedLabel}`}>{uploadingSpeedLabel}</span>
	                            </div>
	                          ) : (
	                            <div className="mt-0.5 flex items-center justify-between gap-3 text-[11px] text-gray-500 dark:text-gray-400">
	                              <span className="min-w-0 truncate" title={`${t.bucket}/${t.key}`}>{formatUploadTaskDestinationLabel(t.bucket, t.key)}</span>
	                              <span className="shrink-0 tabular-nums">{pct}% · {t.status === "done" ? "完成" : t.status === "queued" ? "排队中" : t.status === "paused" ? "已暂停" : t.status === "canceled" ? "已取消" : t.status === "error" ? "失败" : t.status}</span>
	                            </div>
	                          )}
                            </div>
	                        </div>
	                        <div className="flex shrink-0 items-center gap-1">
	                          {t.status === "uploading" ? (
	                            <>
	                              <button
	                                onClick={() => runTransferPanelAction(() => pauseUploadTask(t.id))}
	                                className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
	                                title="暂停"
	                              >
	                                <Pause className="w-4 h-4" />
	                              </button>
	                              <button
	                                onClick={() => runTransferPanelAction(() => cancelUploadTask(t.id))}
	                                className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
	                                title="取消"
	                              >
	                                <CircleX className="w-4 h-4" />
	                              </button>
	                            </>
	                          ) : t.status === "paused" ? (
	                            <>
	                              <button
	                                onClick={() => runTransferPanelAction(() => resumeUploadTask(t.id))}
	                                className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
	                                title="继续"
	                              >
	                                <Play className="w-4 h-4" />
	                              </button>
	                              <button
	                                onClick={() => runTransferPanelAction(() => cancelUploadTask(t.id))}
	                                className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
	                                title="取消"
	                              >
	                                <CircleX className="w-4 h-4" />
	                              </button>
	                            </>
	                          ) : t.status === "queued" ? (
	                            <button
                              onClick={() => runTransferPanelAction(() => cancelUploadTask(t.id))}
	                              className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
	                              title="取消"
	                            >
	                              <CircleX className="w-4 h-4" />
	                            </button>
	                          ) : t.status === "error" ? (
	                            <button
	                              onClick={() => runTransferPanelAction(() => resumeUploadTask(t.id))}
	                              className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
	                              title="重试"
	                            >
	                              <Play className="w-4 h-4" />
	                            </button>
	                          ) : null}
	                        </div>
	                      </div>
		                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
		                        <div
	                          className={`r2-transfer-progress h-1.5 ${
	                            t.status === "error"
	                              ? "bg-red-500"
	                              : t.status === "done"
	                                ? "bg-green-500"
	                                : t.status === "paused" || t.status === "canceled"
	                                  ? "bg-gray-400"
	                                  : "bg-blue-600"
	                          }`}
		                          style={{ width: `${pctRaw.toFixed(2)}%` }}
		                        />
		                      </div>
                      {t.status === "error" ? <div className="mt-2 text-[11px] text-red-600 dark:text-red-300">{t.error ?? "上传失败"}</div> : null}
                    </div>
                  );
	                })}
                  {visibleDownloadTasks.map((task) => {
                    const hasByteProgress = typeof task.totalBytes === "number" && task.totalBytes > 0;
                    const pctRaw = hasByteProgress
                      ? Math.min(100, ((task.loadedBytes ?? 0) / task.totalBytes!) * 100)
                      : task.totalItems > 0
                        ? Math.min(100, (task.completedItems / task.totalItems) * 100)
                        : 0;
                    const pct = task.status === "done" ? 100 : Math.round(pctRaw);
	                const downloadingProgressLabel = task.status === "downloading"
	                  ? `已下载 ${pct}% · ${formatSize(task.loadedBytes ?? 0)}${hasByteProgress ? ` / ${formatSize(task.totalBytes)}` : ""}`
	                  : "";
	                const downloadingSpeedLabel = formatSpeed(task.speedBps);
                    const statusLabel = task.status === "preparing"
                      ? "正在整理文件…"
                      : task.status === "downloading"
                        ? hasByteProgress
                          ? `${formatSize(task.loadedBytes ?? 0)} / ${formatSize(task.totalBytes)}`
                          : task.loadedBytes
                            ? `已下载 ${formatSize(task.loadedBytes)}`
                            : task.totalItems > 0 ? `正在下载 ${task.completedItems}/${task.totalItems}` : "正在准备下载…"
                        : task.status === "packing"
                          ? "正在生成压缩包…"
                          : task.status === "paused"
                            ? "已暂停"
                          : task.status === "done"
                            ? task.resultLabel ?? (task.kind === "file" ? "下载完成" : "压缩包下载完成")
                            : task.status === "canceled"
                              ? "已取消"
                            : "失败";
                    return (
                      <div key={task.id} className="px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <img
                              src={getFileIconSrc("file", task.name)}
                              alt=""
                              aria-hidden="true"
                              className="h-8 w-8 shrink-0 object-contain"
                              draggable={false}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-gray-900 dark:text-gray-100" title={task.name}>{task.name}</div>
                              {task.status === "downloading" ? (
	                                <div className="mt-0.5 flex items-center justify-between gap-6 text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
	                                  <span className="min-w-0 truncate" title={downloadingProgressLabel}>{downloadingProgressLabel}</span>
	                                  <span className="min-w-[72px] shrink-0 text-right" title={`实时网络速度：${downloadingSpeedLabel}`}>{downloadingSpeedLabel}</span>
	                                </div>
                              ) : (
                                <div className="mt-0.5 flex items-center justify-between gap-3 text-[11px] text-gray-500 dark:text-gray-400">
                                  <span className="min-w-0 truncate" title={task.bucket}>{task.kind === "archive" ? "文件夹下载 · 压缩包" : "文件下载"}</span>
                                  <span className="shrink-0 tabular-nums">{pct}% · {statusLabel}</span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {task.status === "preparing" || task.status === "downloading" || task.status === "packing" ? (
                              <>
                                <button type="button" onClick={() => runTransferPanelAction(() => pauseDownloadTask(task.id))} className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800" title="暂停"><Pause className="h-4 w-4" /></button>
                                <button type="button" onClick={() => runTransferPanelAction(() => cancelDownloadTask(task.id))} className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800" title="取消"><CircleX className="h-4 w-4" /></button>
                              </>
                            ) : task.status === "paused" ? (
                              <>
                                <button type="button" onClick={() => runTransferPanelAction(() => resumeDownloadTask(task))} className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800" title="继续（将重新下载）"><Play className="h-4 w-4" /></button>
                                <button type="button" onClick={() => runTransferPanelAction(() => cancelDownloadTask(task.id))} className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800" title="取消"><CircleX className="h-4 w-4" /></button>
                              </>
                            ) : task.status === "error" ? (
                              <button type="button" onClick={() => runTransferPanelAction(() => resumeDownloadTask(task))} className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800" title="重新下载"><Play className="h-4 w-4" /></button>
                            ) : null}
                          </div>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                          <div className={`r2-transfer-progress h-1.5 ${task.status === "error" ? "bg-red-500" : task.status === "done" ? "bg-green-500" : task.status === "paused" || task.status === "canceled" ? "bg-gray-400" : "bg-blue-600"}`} style={{ width: `${pct.toFixed(2)}%` }} />
                        </div>
                        {task.status === "error" ? <div className="mt-2 text-[11px] text-red-600 dark:text-red-300">{task.error ?? "下载失败"}</div> : null}
                      </div>
                    );
                  })}
	                </>}
              </div>
            </div>
          </>
      ) : null}
	      {ToastView}

      {process.env.NODE_ENV === "development" ? (
        <details className="group fixed bottom-20 right-3 z-[9998] sm:bottom-4 sm:right-4" aria-label="界面效果临时测试">
          <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-gray-200 bg-white/95 px-2 text-[11px] font-medium text-gray-500 shadow-md backdrop-blur-sm transition hover:bg-gray-50 [&::-webkit-details-marker]:hidden dark:border-gray-700 dark:bg-gray-900/95 dark:text-gray-300 dark:hover:bg-gray-800">
            <CircleHelp className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">界面测试</span>
            <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
          </summary>
          <div className="absolute bottom-full right-0 mb-2 w-max max-w-[calc(100vw-1.5rem)] rounded-xl border border-gray-200 bg-white/95 p-2 shadow-lg backdrop-blur-sm dark:border-gray-700 dark:bg-gray-900/95">
            <div className="flex items-center gap-2">
              <label htmlFor="loading-test-mode" className="shrink-0 text-[11px] font-medium text-gray-500 dark:text-gray-400">页面内加载</label>
              <select
                id="loading-test-mode"
                value={loadingTestMode}
                onChange={(event) => setLoadingTestMode(event.target.value as LoadingTestMode)}
                className="h-8 min-w-44 rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-700 outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                title="先进入目标页面或打开目标弹窗，再选择要模拟的加载状态"
              >
                <option value="off">关闭（真实状态）</option>
                <option value="all">当前页面全部加载</option>
                <option value="search">搜索框加载</option>
                <option value="file-list">文件列表加载</option>
                <option value="page">当前管理页面加载</option>
                <option value="save">保存按钮加载</option>
                <option value="action">创建 / 移动 / 分享</option>
                <option value="modal-loading">弹窗内容读取</option>
                <option value="modal-busy">弹窗处理中遮罩</option>
              </select>
            </div>
            <div className="mt-1.5 text-[10px] leading-4 text-gray-400 dark:text-gray-500">先进入目标页面或打开弹窗，再选择状态；不会执行真实操作。</div>
            <div className="my-2 h-px bg-gray-100 dark:bg-gray-800" />
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">连接状态</span>
              {([
                ["off", "真实状态"],
                ["connected", "正常"],
                ["error", "异常"],
                ["unbound", "未绑定"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setConnectionStatusPreview(mode)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    connectionStatusPreview === mode
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="my-2 h-px bg-gray-100 dark:bg-gray-800" />
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">传输动效</span>
              {([
                ["off", "真实状态"],
                ["upload", "上传"],
                ["download", "下载"],
                ["both", "双向"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTransferMotionPreview(mode)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    transferMotionPreview === mode
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="my-2 h-px bg-gray-100 dark:bg-gray-800" />
            <div className="flex max-w-[calc(100vw-2.5rem)] flex-wrap items-center gap-1.5">
              <span className="mr-1 shrink-0 text-[11px] font-medium text-gray-500 dark:text-gray-400">传输中心</span>
              {([
                ["off", "真实数据"],
                ["uploading", "上传中"],
                ["downloading", "下载中"],
                ["uploaded", "上传完成"],
                ["downloaded", "下载完成"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => showTransferCenterPreview(mode)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    transferCenterPreview === mode
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                  }`}
                  title={mode === "off" ? "恢复显示真实传输任务" : `打开传输中心并预览${label}状态`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="my-2 h-px bg-gray-100 dark:bg-gray-800" />
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">协作成员</span>
              <button
                type="button"
                onClick={() => setPresencePreviewMode("off")}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  presencePreviewMode === "off"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                }`}
              >
                真实数据
              </button>
              <button
                type="button"
                onClick={() => setPresencePreviewMode("loading")}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  presencePreviewMode === "loading"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                }`}
                title="在支持在线编辑的预览界面持续显示团队协作加载动效"
              >
                加载动效
              </button>
              <button
                type="button"
                onClick={() => setPresencePreviewMode("error")}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  presencePreviewMode === "error"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                }`}
                title="在支持在线编辑的预览界面显示协作服务暂不可用状态"
              >
                服务不可用
              </button>
              <button
                type="button"
                onClick={() => setPresencePreviewMode("collaborators")}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  presencePreviewMode === "collaborators"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                }`}
                title="在支持在线编辑的预览界面模拟 6 名协作成员，不会写入 Presence"
              >
                模拟 6 人协作
              </button>
            </div>
            <div className="mt-1.5 text-[10px] leading-4 text-gray-400 dark:text-gray-500">打开文本、Markdown、代码、PDF 或 Office 预览后查看；仅替换界面数据。</div>
            <div className="my-2 h-px bg-gray-100 dark:bg-gray-800" />
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">提示样式</span>
              <button
                type="button"
                onClick={() => setToast({ kind: "info", message: "这是一条普通操作提示" })}
                className="rounded-lg bg-gray-700 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-gray-800 dark:bg-gray-600 dark:hover:bg-gray-500"
              >
                普通
              </button>
              <button
                type="button"
                onClick={() => setToast({ kind: "success", message: "操作已成功完成" })}
                className="rounded-lg bg-green-700 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-green-800"
              >
                成功
              </button>
              <button
                type="button"
                onClick={() => setToast({ kind: "warning", message: "部分操作未完成，请检查后重试" })}
                className="rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-orange-700"
              >
                警告
              </button>
              <button
                type="button"
                onClick={() => setToast({ kind: "error", message: "操作失败，请稍后重试" })}
                className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-700"
              >
                失败
              </button>
            </div>
          </div>
        </details>
      ) : null}

      {preview ? (
        <div
          className={`fixed inset-0 z-[300] flex items-center justify-center bg-black/45 ${
            previewFullscreen ? "p-0" : "p-1 sm:p-3 lg:p-4"
          } ${
            previewClosing ? "pointer-events-none r2-backdrop-exit" : "r2-backdrop-enter"
          }`}
        >
          <div
            className={`flex w-full flex-col overflow-hidden bg-white dark:bg-gray-900 ${
              previewFullscreen
                ? "h-dvh max-h-none max-w-none rounded-none border-0 shadow-none"
                : "h-[calc(100dvh-0.5rem)] max-w-7xl rounded-md border border-gray-300 shadow-2xl sm:h-[calc(100dvh-1.5rem)] sm:rounded-lg lg:h-[calc(100dvh-2rem)] dark:border-gray-700"
            } ${
              previewClosing ? "r2-dialog-exit" : "r2-dialog-enter"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
	            <div
	              className="relative z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-blue-700 bg-blue-600 px-3 text-white dark:border-blue-500/40 dark:bg-blue-700 sm:px-4"
	            >
	              <div className="flex min-w-0 flex-1 items-center">
	                <div className="flex min-w-0 items-center text-sm font-semibold leading-5 text-white" title={preview.name}>
	                  <span className="shrink-0">在线预览：</span>
	                  <span className="min-w-0 truncate">{preview.name}</span>
	                </div>
	              </div>
		              <div className="flex shrink-0 items-center gap-1">
		                {preview.kind === "office" && isZiziyiOfficeProvider && fileSpace !== "trash" ? (
		                  <button
		                    type="button"
		                    onClick={() => void toggleOfficeEditor()}
	                    disabled={officeSavingVisual}
		                    className={`group inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-blue-50 transition-colors hover:bg-white/15 hover:text-white disabled:cursor-wait disabled:opacity-70 ${officeEditorMode ? "bg-white/15 text-white" : ""}`}
	                    title={officeEditorMode ? "保存并返回预览" : "使用 ZIZIYI 在浏览器本地编辑"}
		                  >
	                    {officeSavingVisual ? <RefreshCw className="h-4 w-4 animate-spin" /> : officeEditorMode ? <Save className="h-4 w-4" /> : <Edit2 className="h-4 w-4" />}
	                    <span className="hidden whitespace-nowrap text-sm font-medium md:inline-block">{officeSavingVisual ? "正在保存" : officeEditorMode ? "保存并返回" : "在线编辑"}</span>
		                  </button>
		                ) : null}
		                <div className="group relative">
		                  <button
		                    type="button"
		                    onClick={(e) => {
		                      e.stopPropagation();
		                      setPreviewHintOpen((value) => !value);
		                    }}
		                    className={`inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-blue-50 transition-colors hover:bg-white/15 hover:text-white ${
		                      previewHintOpen ? "bg-white/15 text-white" : ""
		                    }`}
		                    aria-label="预览提示"
		                    aria-expanded={previewHintOpen}
		                  >
		                    <BadgeInfo className="h-4 w-4" />
		                    <span className="hidden max-w-0 overflow-hidden whitespace-nowrap text-sm font-medium opacity-0 transition-all duration-200 group-hover:max-w-12 group-hover:opacity-100 group-focus-within:max-w-12 group-focus-within:opacity-100 md:inline-block">提示</span>
		                  </button>
		                  <div
		                    className={`absolute right-0 top-[calc(100%+0.45rem)] z-50 w-80 max-w-[calc(100vw-1.25rem)] rounded-lg border border-slate-200 bg-white/95 p-3 text-xs leading-5 text-slate-700 opacity-0 shadow-xl shadow-slate-900/15 ring-1 ring-black/5 backdrop-blur transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 dark:shadow-black/30 dark:ring-white/10 ${
		                      previewHintOpen ? "visible opacity-100" : "invisible"
		                    }`}
		                  >
		                    <div className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-slate-900 dark:text-white">
		                      <BadgeInfo className="h-4 w-4 text-blue-600 dark:text-blue-300" />
		                      <span>预览提示</span>
		                    </div>
		                    <div className="text-slate-600 dark:text-slate-300">
		                      {(() => {
		                        const hint = getPreviewHintParts(
		                          preview.kind,
		                          preview.name,
		                          isZiziyiOfficeProvider ? "ziziyi" : "microsoft",
		                        );
		                        return (
		                          <>
		                            <span>{hint.base}</span>
		                            {hint.techSupport ? (
		                              <span className="text-blue-600 dark:text-blue-300">
		                                （{hint.techSupport.prefix}
		                                {hint.techSupport.providerName && hint.techSupport.providerUrl ? (
		                                  <a
		                                    href={hint.techSupport.providerUrl}
		                                    target="_blank"
		                                    rel="noreferrer"
		                                    className="font-medium transition-colors hover:text-blue-700 dark:hover:text-blue-200"
		                                  >
		                                    {hint.techSupport.providerName}
		                                  </a>
		                                ) : hint.techSupport.providerName ? (
		                                  hint.techSupport.providerName
		                                ) : null}
		                                {hint.techSupport.suffix ?? ""}）
		                              </span>
		                            ) : null}
		                          </>
		                        );
		                      })()}
		                    </div>
		                  </div>
		                </div>
		                <button
		                  onClick={async () => {
		                    try {
	                      const url = await getSignedDownloadUrlForced(preview.bucket, preview.key, preview.name);
	                      triggerDownloadUrl(url, preview.name);
	                      setToast({ kind: "success", message: "已开始下载" });
	                    } catch {
	                      setToast("下载失败");
	                    }
	                  }}
		                  className="group inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-blue-50 transition-colors hover:bg-white/15 hover:text-white"
		                  title="下载"
		                >
		                  <Download className="w-4 h-4" />
	                  <span className="hidden max-w-0 overflow-hidden whitespace-nowrap text-sm font-medium opacity-0 transition-all duration-200 group-hover:max-w-12 group-hover:opacity-100 group-focus-visible:max-w-12 group-focus-visible:opacity-100 md:inline-block">下载</span>
	                </button>
	                <button
	                  type="button"
	                  onClick={() => setPreviewFullscreen((value) => !value)}
	                  className="group hidden h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-blue-50 transition-colors hover:bg-white/15 hover:text-white md:inline-flex"
	                  title={previewFullscreen ? "退出全屏" : "全屏显示"}
	                >
	                  {previewFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
	                  <span className="max-w-0 overflow-hidden whitespace-nowrap text-sm font-medium opacity-0 transition-all duration-200 group-hover:max-w-20 group-hover:opacity-100 group-focus-visible:max-w-20 group-focus-visible:opacity-100">{previewFullscreen ? "退出全屏" : "全屏"}</span>
	                </button>
	                <button
		                  onClick={closePreview}
		                  className="group inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md pl-1 pr-2 text-blue-50 transition-colors hover:bg-white/15 hover:text-white"
		                  title="关闭"
		                >
	                  <X className="h-5 w-5" strokeWidth={1.5} />
	                  <span className="hidden max-w-0 overflow-hidden whitespace-nowrap text-sm font-medium opacity-0 transition-all duration-200 group-hover:max-w-12 group-hover:opacity-100 group-focus-visible:max-w-12 group-focus-visible:opacity-100 md:inline-block">关闭</span>
	                </button>
	              </div>
	            </div>
	            <div className={`relative z-0 flex-1 min-h-0 bg-gray-50 dark:bg-gray-950/30 ${
	              previewFullscreen ? "p-0 [&>*]:!rounded-none" : "p-[3px]"
	            }`}>
	              {preview.error ? (
	                <div className="h-full bg-white border border-gray-200 rounded-md p-6 sm:p-10 flex flex-col items-center justify-center text-center dark:bg-gray-900 dark:border-gray-800">
	                  <div className="flex items-center justify-center">
	                    {getIcon("file", preview.name, "xl")}
	                  </div>
	                  <div className="mt-6 text-lg font-normal text-gray-900 dark:text-gray-100">预览加载失败</div>
	                  <div className="mt-3 max-w-xl text-sm leading-6 text-gray-500 dark:text-gray-400">{preview.error}</div>
	                  <button
	                    onClick={async () => {
	                      try {
	                        const url = await getSignedDownloadUrlForced(preview.bucket, preview.key, preview.name);
	                        triggerDownloadUrl(url, preview.name);
	                        setToast({ kind: "success", message: "已开始下载" });
	                      } catch {
	                        setToast("下载失败");
	                      }
	                    }}
	                    className="mt-6 inline-flex items-center gap-2.5 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm text-white font-medium shadow-md"
	                  >
	                    <Download className="w-4 h-4" />
	                    下载文件
	                  </button>
	                </div>
	              ) : !preview.url && preview.kind !== "other" && preview.kind !== "text" ? (
	                <LoadingState
	                  variant="preview"
	                  label="正在准备文件预览…"
	                  className="rounded-md border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
	                />
	              ) : preview.kind === "image" ? (
	                getLocalPreviewRenderer(preview.name, teamPreviewSettings) === "browser" ? (
                    <div className="flex h-full items-center justify-center overflow-auto rounded-md bg-slate-100 p-4 dark:bg-gray-950">
                      <img src={preview.url!} alt={preview.name} className="max-h-full max-w-full object-contain" />
                    </div>
                  ) : <LocalImagePreview sourceUrl={preview.url!} name={preview.name} onNotify={setToast} />
	              ) : preview.kind === "video" ? (
	                <div className="h-full w-full rounded-md shadow bg-black overflow-hidden">
	                  {getLocalPreviewRenderer(preview.name, teamPreviewSettings) === "browser" ? <video src={preview.url!} controls playsInline preload="metadata" title={preview.name} className="h-full w-full object-contain" /> : <ArtVideoPlayer url={preview.url!} title={preview.name} />}
	                </div>
	              ) : preview.kind === "local-media" ? (
	                <LocalMediaOpenPanel
	                  name={preview.name}
	                  url={preview.url}
	                  onDownload={async () => {
	                    try {
	                      const url = await getSignedDownloadUrlForced(preview.bucket, preview.key, preview.name);
	                      triggerDownloadUrl(url, preview.name);
	                      setToast({ kind: "success", message: "已开始下载" });
	                    } catch {
	                      setToast("下载失败");
	                    }
	                  }}
	                />
	              ) : preview.kind === "audio" ? (
	                getLocalPreviewRenderer(preview.name, teamPreviewSettings) === "browser" ? (
                  <div className="flex h-full items-center justify-center rounded-md bg-white p-6 dark:bg-gray-900">
                    <audio src={preview.url!} controls preload="metadata" className="w-full max-w-xl" title={preview.name} />
                  </div>
                ) : <div className="h-full overflow-hidden rounded-md bg-white dark:bg-gray-900">
                    <AudioPreviewPlayer
	                    name={preview.name}
	                    keyPath={preview.key}
	                    url={preview.url!}
	                    size={preview.size}
	                    lastModified={preview.lastModified}
	                    siblingFiles={fileSpace === "files" ? files.filter((file) => file.type === "file") : []}
	                    onSelectTrack={(file) => void previewItem(file as FileItem)}
	                    resolveRelatedUrl={(candidateNames) => resolveAudioPreviewRelatedUrl(preview.key, candidateNames)}
	                    onDownload={async () => {
	                      try {
	                        const url = await getSignedDownloadUrlForced(preview.bucket, preview.key, preview.name);
	                        triggerDownloadUrl(url, preview.name);
	                        setToast({ kind: "success", message: "已开始下载" });
	                      } catch {
	                        setToast("下载失败");
	                      }
	                    }}
	                  />
	                  </div>
	              ) : preview.kind === "pdf" ? (
	                getLocalPreviewRenderer(preview.name, teamPreviewSettings) === "browser" && !canEditPreviewOnline ? (
                  <PdfBrowserPreview sourceUrl={preview.url!} name={preview.name} className="rounded-md shadow" getProxyUrl={() => getSignedDownloadUrl(preview.bucket, preview.key, preview.name, { forceProxy: true })} showEditAction={fileSpace !== "trash"} onEdit={notifyOnlineEditDenied} />
	                ) : <LocalPdfPreview key={`${preview.bucket}:${preview.key}`} sourceUrl={preview.url!} name={preview.name} getProxyUrl={() => getSignedDownloadUrl(preview.bucket, preview.key, preview.name, { forceProxy: true })} onNotify={setToast} canEdit={canEditPreviewOnline} showEditAction={fileSpace !== "trash"} onEditDenied={notifyOnlineEditDenied} onSave={savePdfPreview} onEditorDirtyChange={setPreviewEditorDirty} onEditingChange={setPreviewEditorActive} presenceEditors={visiblePresenceEditors} presenceStatus={visiblePresenceStatus} currentUserId={visiblePresenceCurrentUserId} />
	              ) : preview.kind === "archive" ? (
                  <LocalZipPreview key={preview.url} sourceUrl={preview.url!} name={preview.name} size={preview.size} onNotify={setToast} />
              ) : preview.kind === "ebook" ? (
                  <LocalEpubPreview key={preview.url} sourceUrl={preview.url!} name={preview.name} size={preview.size} />
              ) : preview.kind === "model" ? (
                  <LocalModelPreview sourceUrl={preview.url!} name={preview.name} onNotify={setToast} />
	              ) : preview.kind === "office" ? isZiziyiOfficeProvider ? (
	                <ZiziyiOfficeFrame
	                  ref={ziziyiOfficeRef}
	                  key={`${preview.bucket}:${preview.key}:ziziyi:${officeEditorMode ? "edit" : "view"}`}
	                  sourceUrl={preview.url!}
	                  fileName={preview.name}
	                  userId={meInfo?.profile.userId || auth?.userId || "viewer"}
	                  userName={displayName}
	                  participants={visiblePresenceEditors}
	                  presenceStatus={visiblePresenceStatus}
	                  currentUserId={visiblePresenceCurrentUserId}
	                  mode={officeEditorMode ? "edit" : "view"}
	                  onDirtyChange={setPreviewEditorDirty}
	                  onSave={saveZiziyiOfficePreview}
	                  className="rounded-md shadow"
	                />
	              ) : (
	                <OfficePreviewFrame
	                  key={`${preview.bucket}:${preview.key}:microsoft`}
	                  sourceUrl={preview.url!}
	                  className="rounded-md shadow"
	                />
	              ) : preview.kind === "xmind" ? (
	                <XMindPreviewFrame sourceUrl={preview.url!} />
	              ) : preview.kind === "photopea" ? (
	                <PhotopeaPreviewFrame
	                  sourceUrl={preview.url!}
	                  className="rounded-md bg-white shadow dark:bg-gray-900"
	                />
	              ) : preview.kind === "cad" ? (
	                <PreviewIframe
	                  src={buildMlightCadPreviewUrl(preview.url!, preview.name)}
	                  title="mLightCAD Preview"
	                  loadingLabel="正在加载 CAD 预览…"
	                  className="rounded-md bg-white shadow dark:bg-gray-900"
	                />
	              ) : preview.kind === "text" ? (
	                <TextPreviewPanel key={`${preview.bucket}:${preview.key}`} name={preview.name} text={preview.url ? preview.text : undefined} size={preview.size} lastModified={preview.lastModified} initialEncoding={preview.textEncoding} initialLineEnding={preview.textLineEnding} canEdit={canEditPreviewOnline} showEditAction={fileSpace !== "trash"} onEditDenied={notifyOnlineEditDenied} onSave={saveTextPreview} onDirtyChange={setPreviewEditorDirty} onEditingChange={setPreviewEditorActive} presenceEditors={visiblePresenceEditors} presenceStatus={visiblePresenceStatus} currentUserId={visiblePresenceCurrentUserId} />
	              ) : (
	                <div className="h-full bg-white border border-gray-200 rounded-md p-6 sm:p-10 flex flex-col items-center justify-center text-center dark:bg-gray-900 dark:border-gray-800">
	                  <div className="flex items-center justify-center">
	                    {getIcon("file", preview.name, "xl")}
	                  </div>
	                  <div className="mt-6 text-lg font-normal text-gray-900 dark:text-gray-100">无法预览此文件</div>
	                  <div className="mt-3 text-sm text-gray-500 dark:text-gray-400">文件类型暂不支持预览，请下载后查看</div>
	                  <button
	                    onClick={async () => {
	                      try {
	                        const url = await getSignedDownloadUrlForced(preview.bucket, preview.key, preview.name);
	                        triggerDownloadUrl(url, preview.name);
	                        setToast({ kind: "success", message: "已开始下载" });
	                      } catch {
	                        setToast("下载失败");
	                      }
	                    }}
	                    className="mt-6 inline-flex items-center gap-2.5 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm text-white font-medium shadow-md"
	                  >
	                    <Download className="w-4 h-4" />
	                    下载文件
	                  </button>
	                </div>
	              )}
	            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
