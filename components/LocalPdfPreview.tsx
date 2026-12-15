"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, FilePenLine, FileText, Images, ListTree, Maximize, Maximize2, Menu, MoreHorizontal, PanelLeftClose, Printer, RotateCw, Rows3, Search, X, ZoomIn, ZoomOut } from "lucide-react";
import { useResponsivePreviewToolbar } from "./useResponsivePreviewToolbar";
import LoadingState from "./LoadingState";
import FadeArc from "./loading-ui/FadeArc";
import Modal from "./Modal";
import PdfEditorPanel from "./PdfEditorPanel";
import type { FileEditorParticipant, FileEditorPresenceStatus } from "./useFileEditorPresence";
import { useI18n } from "./I18nProvider";

type PdfDocument = Awaited<ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>["promise"]>;
type PdfOutline = Awaited<ReturnType<PdfDocument["getOutline"]>>;
type PdfOutlineItem = PdfOutline[number];
type SearchResult = { page: number; snippet: string; matches: number };
type PdfTextItem = { str: string; transform: number[]; width: number; height: number };
type PdfTextHighlight = { left: number; top: number; width: number; height: number };
type FitMode = "width" | "page" | "custom";
type ViewMode = "single" | "continuous";
type PdfRenderTask = { cancel: () => void; promise: Promise<void> };
type OperationNotice = { kind: "success" | "error" | "warning" | "info"; message: string };
type PdfProperties = {
  fileName: string;
  fileSize: number | null;
  pageCount: number;
  pageSize: string;
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
  pdfVersion: string;
  language: string;
  fastWebView: boolean | null;
  hasForms: boolean | null;
  hasSignatures: boolean | null;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const MAX_CANVAS_PIXELS = 12_000_000;
const displayValue = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(displayValue).filter(Boolean).join("、");
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
};
const formatBytes = (bytes: number | null, locale: string, tx: (source: string, values?: Record<string, string | number>) => string) => {
  if (bytes === null || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return tx("{size}（{bytes} 字节）", { size: `${value.toLocaleString(locale, { maximumFractionDigits: value >= 100 ? 0 : value >= 10 ? 1 : 2 })} ${units[unit]}`, bytes: bytes.toLocaleString(locale) });
};
const formatPdfDate = (value: unknown) => {
  const raw = displayValue(value);
  if (!raw) return "";
  const match = raw.match(/^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!match) return raw;
  const [, year, month = "01", day = "01", hour = "00", minute = "00", second = "00"] = match;
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
};
const formatPageSize = (widthPoints: number, heightPoints: number, tx: (source: string, values?: Record<string, string | number>) => string) => {
  const width = widthPoints * 25.4 / 72;
  const height = heightPoints * 25.4 / 72;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  const knownSizes = [
    { name: "A3", short: 297, long: 420 },
    { name: "A4", short: 210, long: 297 },
    { name: "A5", short: 148, long: 210 },
    { name: "Letter", short: 215.9, long: 279.4 },
    { name: "Legal", short: 215.9, long: 355.6 },
  ];
  const known = knownSizes.find((size) => Math.abs(short - size.short) < 3 && Math.abs(long - size.long) < 3)?.name;
  const orientation = tx(width > height ? "横向" : "纵向");
  return tx(known ? "{width} × {height} 毫米（{name}，{orientation}）" : "{width} × {height} 毫米（{orientation}）", { width: Math.round(width), height: Math.round(height), name: known ?? "", orientation });
};
const isIOSDevice = () => {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
};
const isWebKitBrowser = () => isIOSDevice() || (
  typeof navigator !== "undefined" && /AppleWebKit/i.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR/i.test(navigator.userAgent)
);

export default function LocalPdfPreview({ canDownload = true, sourceUrl, name = "document.pdf", getProxyUrl, onNotify, canEdit = false, showEditAction = canEdit, onEditDenied, onSave, onEditorDirtyChange, onEditingChange, presenceEditors = [], presenceStatus = "idle", currentUserId }: { canDownload?: boolean; sourceUrl: string; name?: string; getProxyUrl?: () => Promise<string>; onNotify?: (notice: OperationNotice) => void; canEdit?: boolean; showEditAction?: boolean; onEditDenied?: () => void; onSave?: (data: Uint8Array) => Promise<void>; onEditorDirtyChange?: (dirty: boolean) => void; onEditingChange?: (editing: boolean) => void; presenceEditors?: FileEditorParticipant[]; presenceStatus?: FileEditorPresenceStatus; currentUserId?: string }) {
  const { locale, tx } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const mobileMoreRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);
  const renderRunRef = useRef(0);
  const searchRunRef = useRef(0);
  const currentPageRef = useRef(1);
  // Keep button navigation on its requested page while smooth scrolling passes other pages.
  const scrollTargetPageRef = useRef<number | null>(null);
  const scrollIdleTimerRef = useRef<number | null>(null);
  const finishScrollRef = useRef<() => void>(() => undefined);
  const getProxyUrlRef = useRef(getProxyUrl);
  const sourceUrlRef = useRef(sourceUrl);
  const pdfDocumentRef = useRef<PdfDocument | null>(null);
  const mountedRef = useRef(false);
  const proxyFallbackRunsRef = useRef(new Set<string>());
  const textItemsCacheRef = useRef(new Map<number, PdfTextItem[]>());
  const continuousPageRefs = useRef(new Map<number, HTMLDivElement>());
  const [pdfDocument, setPdfDocument] = useState<PdfDocument | null>(null);
  const [outline, setOutline] = useState<PdfOutline>([]);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [renderedScale, setRenderedScale] = useState(1);
  const [zoomEditing, setZoomEditing] = useState(false);
  const [zoomInput, setZoomInput] = useState("");
  const [fitMode, setFitMode] = useState<FitMode>("custom");
  const [viewMode, setViewMode] = useState<ViewMode>("continuous");
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryVersion, setRetryVersion] = useState(0);
  const [fallbackSource, setFallbackSource] = useState<{ sourceUrl: string; url: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<"pages" | "outline" | "search">("pages");
  const [expandedOutline, setExpandedOutline] = useState(() => new Set<string>());
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearchQuery, setActiveSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [textHighlights, setTextHighlights] = useState<PdfTextHighlight[]>([]);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [viewerSize, setViewerSize] = useState({ width: 0, height: 0 });
  const [viewportVersion, setViewportVersion] = useState(0);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [propertiesLoading, setPropertiesLoading] = useState(false);
  const [propertiesError, setPropertiesError] = useState("");
  const [pdfProperties, setPdfProperties] = useState<PdfProperties | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const activeSourceUrl = fallbackSource?.sourceUrl === sourceUrl ? fallbackSource.url : sourceUrl;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    onEditingChange?.(editorOpen && canEdit && Boolean(onSave));
  }, [canEdit, editorOpen, onEditingChange, onSave]);

  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);

  useEffect(() => {
    getProxyUrlRef.current = getProxyUrl;
    sourceUrlRef.current = sourceUrl;
  }, [getProxyUrl, sourceUrl]);

  useEffect(() => {
    pdfDocumentRef.current = pdfDocument;
  }, [pdfDocument]);

  const tryProxyFallback = useCallback(async () => {
    const source = new URL(sourceUrl, window.location.href);
    const alreadyProxy = source.origin === window.location.origin && (source.pathname === "/api/object" || source.searchParams.get("forceProxy") === "1");
    if (activeSourceUrl !== sourceUrl || alreadyProxy || !getProxyUrlRef.current) return false;
    if (proxyFallbackRunsRef.current.has(sourceUrl)) return true;
    proxyFallbackRunsRef.current.add(sourceUrl);
    let switched = false;
    try {
      const proxyUrl = await getProxyUrlRef.current();
      if (!mountedRef.current || sourceUrlRef.current !== sourceUrl) return true;
      if (proxyUrl && proxyUrl !== activeSourceUrl) {
        switched = true;
        setFallbackSource({ sourceUrl, url: proxyUrl });
        return true;
      }
    } catch {
      // The original PDF error remains visible if the proxy URL cannot be issued.
    } finally {
      if (!switched) proxyFallbackRunsRef.current.delete(sourceUrl);
    }
    return false;
  }, [activeSourceUrl, sourceUrl]);
  const handleSourceError = useCallback(() => { void tryProxyFallback(); }, [tryProxyFallback]);

  const loadTextItems = useCallback(async (page: Awaited<ReturnType<PdfDocument["getPage"]>>) => {
    const content = await page.getTextContent();
    return content.items.flatMap((item) => {
      if (!("str" in item) || !item.str) return [];
      return [{
        str: item.str,
        transform: item.transform,
        width: Number(item.width ?? 0),
        height: Number(item.height ?? Math.abs(item.transform[3] ?? 10)),
      }];
    });
  }, []);

  const getTextItems = useCallback(async (page: number) => {
    const cached = textItemsCacheRef.current.get(page);
    if (cached) return cached;
    if (!pdfDocument) return [];
    const items = await loadTextItems(await pdfDocument.getPage(page));
    textItemsCacheRef.current.set(page, items);
    return items;
  }, [loadTextItems, pdfDocument]);

  const goToPage = (page: number) => {
    if (!pdfDocument) return;
    const next = clamp(Math.round(page), 1, pdfDocument.numPages);
    scrollTargetPageRef.current = viewMode === "continuous" ? next : null;
    if (scrollIdleTimerRef.current !== null) window.clearTimeout(scrollIdleTimerRef.current);
    setPageNumber(next);
    setPageInput(String(next));
    if (viewMode === "continuous") {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        if (scrollTargetPageRef.current !== next) return;
        continuousPageRefs.current.get(next)?.scrollIntoView({ behavior: "smooth", block: "start" });
        scrollIdleTimerRef.current = window.setTimeout(() => finishScrollRef.current(), 180);
      }));
    }
  };

  const changeViewMode = (next: ViewMode) => {
    const currentPage = pageNumber;
    setViewMode(next);
    if (next === "continuous") {
      if (window.matchMedia("(max-width: 767px)").matches) setFitMode("width");
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        continuousPageRefs.current.get(currentPage)?.scrollIntoView({ block: "start" });
      }));
    }
  };

  const registerContinuousPage = useCallback((page: number, node: HTMLDivElement | null) => {
    if (node) continuousPageRefs.current.set(page, node);
    else continuousPageRefs.current.delete(page);
  }, []);

  const handleContinuousScale = useCallback((page: number, scale: number) => {
    if (page === currentPageRef.current) setRenderedScale(scale);
  }, []);

  useEffect(() => {
    currentPageRef.current = pageNumber;
  }, [pageNumber]);

  const applyPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isFinite(parsed)) goToPage(parsed);
    else setPageInput(String(pageNumber));
  };

  const changeZoom = (delta: number) => {
    setFitMode("custom");
    setZoom(clamp((fitMode === "custom" ? zoom : renderedScale) + delta, 0.25, 4));
  };

  const startZoomEditing = () => {
    setZoomInput(String(Math.round(renderedScale * 100)));
    setZoomEditing(true);
  };

  const applyZoomInput = () => {
    const parsed = Number.parseFloat(zoomInput);
    if (Number.isFinite(parsed)) {
      setFitMode("custom");
      setZoom(clamp(parsed / 100, 0.25, 4));
    }
    setZoomEditing(false);
  };

  const openOutlineDestination = async (item: PdfOutlineItem) => {
    if (!pdfDocument) return;
    if (item.url) {
      window.open(item.url, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      const destination = typeof item.dest === "string" ? await pdfDocument.getDestination(item.dest) : item.dest;
      if (!destination?.length) return;
      goToPage((await pdfDocument.getPageIndex(destination[0])) + 1);
    } catch {
      // Ignore malformed outline entries while keeping the document usable.
    }
  };

  const runSearch = async () => {
    if (!pdfDocument || !searchQuery.trim()) {
      setActiveSearchQuery("");
      setSearchResults([]);
      return;
    }
    const runId = ++searchRunRef.current;
    const query = searchQuery.trim().toLocaleLowerCase();
    setActiveSearchQuery(query);
    setSearching(true);
    setSearchResults([]);
    const results: SearchResult[] = [];
    try {
      for (let page = 1; page <= pdfDocument.numPages; page += 1) {
        if (searchRunRef.current !== runId) return;
        const text = (await getTextItems(page)).map((item) => item.str).join(" ").replace(/\s+/g, " ");
        const lowerText = text.toLocaleLowerCase();
        const first = lowerText.indexOf(query);
        if (first < 0) continue;
        let matches = 0;
        for (let index = first; index >= 0; index = lowerText.indexOf(query, index + query.length)) matches += 1;
        const start = Math.max(0, first - 36);
        const end = Math.min(text.length, first + query.length + 64);
        results.push({ page, matches, snippet: `${start ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}` });
        setSearchResults([...results]);
      }
    } finally {
      if (searchRunRef.current === runId) setSearching(false);
    }
  };

  const clearSearch = () => {
    searchRunRef.current += 1;
    setSearchQuery("");
    setActiveSearchQuery("");
    setSearchResults([]);
    setSearching(false);
  };

  const downloadPdf = () => {
    try {
      const link = window.document.createElement("a");
      link.href = activeSourceUrl;
      link.download = name;
      link.click();
      onNotify?.({ kind: "success", message: "已开始下载 PDF" });
    } catch {
      onNotify?.({ kind: "error", message: "PDF 下载失败，请稍后重试" });
    }
  };

  const printPdf = () => {
    const frame = window.document.createElement("iframe");
    Object.assign(frame.style, { position: "fixed", width: "1px", height: "1px", opacity: "0" });
    frame.src = activeSourceUrl;
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      window.setTimeout(() => frame.remove(), 30_000);
    };
    window.document.body.appendChild(frame);
  };

  const openDocumentProperties = () => {
    const currentDocument = pdfDocument;
    if (!currentDocument) return;
    setPropertiesOpen(true);
    if (pdfProperties || propertiesLoading) return;
    setPropertiesLoading(true);
    setPropertiesError("");

    void Promise.allSettled([
      currentDocument.getMetadata(),
      currentDocument.getDownloadInfo(),
      currentDocument.getPage(1),
    ]).then(([metadataResult, downloadResult, pageResult]) => {
      if (!mountedRef.current || pdfDocumentRef.current !== currentDocument) return;
      const metadata = metadataResult.status === "fulfilled" ? metadataResult.value.metadata : null;
      const info = (metadataResult.status === "fulfilled" ? metadataResult.value.info : {}) as Record<string, unknown>;
      const read = (infoKey: string, ...metadataKeys: string[]) => {
        const direct = displayValue(info[infoKey]);
        if (direct) return direct;
        for (const key of metadataKeys) {
          const value = displayValue(metadata?.get(key));
          if (value) return value;
        }
        return "";
      };
      const booleanInfo = (key: string) => typeof info[key] === "boolean" ? info[key] as boolean : null;
      const acroForm = booleanInfo("IsAcroFormPresent");
      const xfaForm = booleanInfo("IsXFAPresent");
      const page = pageResult.status === "fulfilled" ? pageResult.value : null;
      const viewport = page?.getViewport({ scale: 1, rotation: 0 });

      setPdfProperties({
        fileName: name,
        fileSize: downloadResult.status === "fulfilled" ? downloadResult.value.length : null,
        pageCount: currentDocument.numPages,
        pageSize: viewport ? formatPageSize(viewport.width, viewport.height, tx) : "",
        title: read("Title", "dc:title"),
        author: read("Author", "dc:creator"),
        subject: read("Subject", "dc:description"),
        keywords: read("Keywords", "pdf:keywords"),
        creator: read("Creator", "xmp:creatortool"),
        producer: read("Producer", "pdf:producer"),
        creationDate: formatPdfDate(read("CreationDate", "xmp:createdate")),
        modificationDate: formatPdfDate(read("ModDate", "xmp:modifydate")),
        pdfVersion: read("PDFFormatVersion"),
        language: read("Language", "dc:language"),
        fastWebView: booleanInfo("IsLinearized"),
        hasForms: acroForm === null && xfaForm === null ? null : Boolean(acroForm || xfaForm),
        hasSignatures: booleanInfo("IsSignaturesPresent"),
      });
      if (metadataResult.status === "rejected" && downloadResult.status === "rejected" && pageResult.status === "rejected") {
        setPropertiesError("无法读取此 PDF 的文档属性");
      }
    }).catch(() => {
      if (mountedRef.current && pdfDocumentRef.current === currentDocument) setPropertiesError("无法读取此 PDF 的文档属性");
    }).finally(() => {
      if (mountedRef.current && pdfDocumentRef.current === currentDocument) setPropertiesLoading(false);
    });
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (window.innerWidth >= 768) setSidebarOpen(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!mobileMoreRef.current?.contains(event.target as Node)) setMobileMoreOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMoreOpen(false);
    };
    window.document.addEventListener("pointerdown", closeOnOutsidePress);
    window.document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.document.removeEventListener("pointerdown", closeOnOutsidePress);
      window.document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileMoreOpen]);

  useEffect(() => {
    let disposed = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;
    const abortController = new AbortController();
    const isProxyFallback = activeSourceUrl !== sourceUrl;
    const resumePage = isProxyFallback ? currentPageRef.current : 1;
    searchRunRef.current += 1;
    scrollTargetPageRef.current = null;
    textItemsCacheRef.current.clear();
    setLoading(true);
    setError("");
    pdfDocumentRef.current = null;
    setPdfDocument(null);
    setPropertiesOpen(false);
    setPropertiesLoading(false);
    setPropertiesError("");
    setPdfProperties(null);
    setOutline([]);
    setPageNumber(resumePage);
    setPageInput(String(resumePage));
    if (!isProxyFallback) {
      setZoom(1);
      setViewMode("continuous");
      setFitMode(window.matchMedia("(max-width: 767px)").matches ? "width" : "custom");
      setRotation(0);
    }
    setActiveSearchQuery("");
    setSearchResults([]);
    setTextHighlights([]);
    setCanvasSize({ width: 0, height: 0 });

    void (async () => {
      // Use the polyfilled library AND worker on desktop Safari and older browsers too.
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      if (disposed) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      const assetBase = new URL(`/pdfjs/${pdfjs.version}/`, window.location.href).href;
      const options = {
        cMapUrl: `${assetBase}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${assetBase}standard_fonts/`,
        wasmUrl: `${assetBase}wasm/`,
        ...(isWebKitBrowser() ? {
          isImageDecoderSupported: false,
          isOffscreenCanvasSupported: false,
        } : {}),
      };
      const task = pdfjs.getDocument({ ...options, url: activeSourceUrl });
      loadingTask = task;
      try {
        let nextDocument: PdfDocument;
        try {
          nextDocument = await task.promise;
        } catch (reason) {
          if (disposed) return;
          const failure = reason as { name?: string; status?: number };
          if (["PasswordException", "InvalidPDFException", "MissingPDFException"].includes(failure?.name ?? "") || [401, 403, 404].includes(failure?.status ?? 0)) throw reason;
          // Retry without PDF.js range/stream readers when a browser or proxy fails them.
          await task.destroy();
          if (disposed) return;
          const response = await fetch(activeSourceUrl, { signal: abortController.signal });
          if (!response.ok) throw new Error(`PDF 下载失败（HTTP ${response.status}），请关闭预览后重新打开`);
          const data = new Uint8Array(await response.arrayBuffer());
          if (disposed) return;
          const fallbackTask = pdfjs.getDocument({ ...options, data });
          loadingTask = fallbackTask;
          nextDocument = await fallbackTask.promise;
        }
        if (disposed) return;
        pdfDocumentRef.current = nextDocument;
        setPdfDocument(nextDocument);
        setLoading(false);
        if (isProxyFallback && resumePage > 1) {
          const targetPage = clamp(resumePage, 1, nextDocument.numPages);
          setPageNumber(targetPage);
          setPageInput(String(targetPage));
          window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
            if (!disposed) continuousPageRefs.current.get(targetPage)?.scrollIntoView({ block: "start" });
          }));
        }
        const nextOutline = await nextDocument.getOutline().catch(() => [] as PdfOutline);
        if (!disposed) {
          setOutline(nextOutline ?? []);
          setExpandedOutline(new Set((nextOutline ?? []).map((_, index) => String(index))));
        }
      } catch (reason) {
        if (!disposed) {
          if (await tryProxyFallback()) return;
          if (disposed) return;
          setError(reason instanceof Error ? reason.message : "PDF 加载失败");
          setLoading(false);
        }
      }
    })().catch((reason) => {
      if (!disposed) {
        setError(reason instanceof Error ? reason.message : "PDF 加载失败");
        setLoading(false);
      }
    });

    return () => {
      disposed = true;
      abortController.abort();
      searchRunRef.current += 1;
      renderRunRef.current += 1;
      renderTaskRef.current?.cancel();
      void loadingTask?.destroy().catch(() => undefined);
    };
  }, [activeSourceUrl, retryVersion, sourceUrl, tryProxyFallback]);

  useEffect(() => {
    if (editorOpen) return;
    const target = canvasAreaRef.current;
    if (!target) return;
    const updateSize = () => {
      setViewerSize({ width: target.clientWidth, height: target.clientHeight });
      setViewportVersion((value) => value + 1);
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(target);
    return () => observer.disconnect();
  }, [editorOpen]);

  useEffect(() => {
    if (editorOpen || viewMode !== "continuous" || !pdfDocument || !canvasAreaRef.current) return;
    const root = canvasAreaRef.current;
    let frame = 0;
    let restoreFrame = 0;
    const syncVisiblePage = () => {
      // Every page stays mounted in order, so locate the page crossing the reading line.
      const focusY = root.getBoundingClientRect().top + Math.min(root.clientHeight * 0.2, 120);
      let first = 1;
      let last = pdfDocument.numPages;
      let page = 1;
      while (first <= last) {
        const middle = Math.floor((first + last) / 2);
        const node = continuousPageRefs.current.get(middle);
        if (!node) break;
        if (node.getBoundingClientRect().top <= focusY) {
          page = middle;
          first = middle + 1;
        } else {
          last = middle - 1;
        }
      }
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 2) page = pdfDocument.numPages;
      setPageNumber(page);
      setPageInput(String(page));
    };
    const finishScroll = () => {
      if (scrollIdleTimerRef.current !== null) window.clearTimeout(scrollIdleTimerRef.current);
      scrollIdleTimerRef.current = null;
      const targetPage = scrollTargetPageRef.current;
      scrollTargetPageRef.current = null;
      const target = targetPage === null ? null : continuousPageRefs.current.get(targetPage);
      const rootRect = root.getBoundingClientRect();
      const targetRect = target?.getBoundingClientRect();
      if (targetPage !== null && targetRect && targetRect.bottom > rootRect.top && targetRect.top < rootRect.bottom) {
        setPageNumber(targetPage);
        setPageInput(String(targetPage));
        return;
      }
      syncVisiblePage();
    };
    finishScrollRef.current = finishScroll;
    const onScroll = () => {
      if (scrollTargetPageRef.current !== null) {
        if (scrollIdleTimerRef.current !== null) window.clearTimeout(scrollIdleTimerRef.current);
        scrollIdleTimerRef.current = window.setTimeout(finishScroll, 180);
        return;
      }
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (scrollTargetPageRef.current === null) syncVisiblePage();
      });
    };
    const onUserScroll = () => {
      scrollTargetPageRef.current = null;
      if (scrollIdleTimerRef.current !== null) window.clearTimeout(scrollIdleTimerRef.current);
      scrollIdleTimerRef.current = null;
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("wheel", onUserScroll, { passive: true });
    root.addEventListener("touchstart", onUserScroll, { passive: true });
    root.addEventListener("pointerdown", onUserScroll, { passive: true });
    const pageContainer = continuousPageRefs.current.get(1)?.parentElement;
    const layoutObserver = pageContainer ? new ResizeObserver(onScroll) : null;
    if (pageContainer) layoutObserver?.observe(pageContainer);
    const resumePage = clamp(currentPageRef.current, 1, pdfDocument.numPages);
    if (resumePage > 1) {
      scrollTargetPageRef.current = resumePage;
      restoreFrame = window.requestAnimationFrame(() => {
        const target = continuousPageRefs.current.get(resumePage);
        if (!target) {
          scrollTargetPageRef.current = null;
          onScroll();
          return;
        }
        target.scrollIntoView({ block: "start" });
        scrollIdleTimerRef.current = window.setTimeout(finishScroll, 60);
      });
    } else {
      onScroll();
    }
    return () => {
      layoutObserver?.disconnect();
      root.removeEventListener("scroll", onScroll);
      root.removeEventListener("wheel", onUserScroll);
      root.removeEventListener("touchstart", onUserScroll);
      root.removeEventListener("pointerdown", onUserScroll);
      if (frame) window.cancelAnimationFrame(frame);
      if (restoreFrame) window.cancelAnimationFrame(restoreFrame);
      if (scrollIdleTimerRef.current !== null) window.clearTimeout(scrollIdleTimerRef.current);
      scrollIdleTimerRef.current = null;
      scrollTargetPageRef.current = null;
      finishScrollRef.current = () => undefined;
    };
  }, [editorOpen, pdfDocument, viewMode]);

  useEffect(() => {
    if (editorOpen || viewMode !== "single" || !pdfDocument || !canvasRef.current || !canvasAreaRef.current) return;
    let disposed = false;
    const runId = ++renderRunRef.current;
    let localRenderTask: PdfRenderTask | null = null;
    void (async () => {
      const previousTask = renderTaskRef.current;
      if (previousTask) {
        previousTask.cancel();
        await previousTask.promise.catch(() => undefined);
      }
      if (disposed || renderRunRef.current !== runId || !canvasRef.current || !canvasAreaRef.current) return;
      const page = await pdfDocument.getPage(pageNumber);
      if (disposed || renderRunRef.current !== runId || !canvasRef.current || !canvasAreaRef.current) return;
      const baseViewport = page.getViewport({ scale: 1, rotation });
      const availableWidth = Math.max(240, canvasAreaRef.current.clientWidth - 32);
      const availableHeight = Math.max(240, canvasAreaRef.current.clientHeight - 32);
      const scale = fitMode === "width" ? availableWidth / baseViewport.width : fitMode === "page" ? Math.min(availableWidth / baseViewport.width, availableHeight / baseViewport.height) : zoom;
      const safeScale = clamp(scale, 0.1, 6);
      const viewport = page.getViewport({ scale: safeScale, rotation });
      const requestedRatio = Math.min(window.devicePixelRatio || 1, 2);
      const maxRatio = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height));
      const ratio = Math.max(0.1, Math.min(requestedRatio, maxRatio));
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");
      if (!context) return;
      canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
      canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      setCanvasSize({ width: viewport.width, height: viewport.height });
      setRenderedScale(safeScale);
      if (isIOSDevice()) await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      if (disposed || renderRunRef.current !== runId) return;
      localRenderTask = page.render({ canvas, canvasContext: context, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      renderTaskRef.current = localRenderTask;
      await localRenderTask.promise;
      if (renderTaskRef.current === localRenderTask) renderTaskRef.current = null;
    })().catch(async (reason) => {
      if (!disposed && String((reason as { name?: unknown })?.name ?? "") !== "RenderingCancelledException") {
        if (await tryProxyFallback()) return;
        if (!disposed) setError("PDF 页面渲染失败");
      }
    });
    return () => {
      disposed = true;
      localRenderTask?.cancel();
    };
  }, [editorOpen, fitMode, loading, pageNumber, pdfDocument, rotation, tryProxyFallback, viewMode, viewportVersion, zoom]);

  useEffect(() => {
    if (editorOpen || viewMode !== "single" || !pdfDocument || !activeSearchQuery || !canvasSize.width || !canvasSize.height) {
      setTextHighlights([]);
      return;
    }
    let disposed = false;
    void (async () => {
      const page = await pdfDocument.getPage(pageNumber);
      const items = await getTextItems(pageNumber);
      const viewport = page.getViewport({ scale: renderedScale, rotation });
      const highlights: PdfTextHighlight[] = [];
      for (const item of items) {
        const lowerText = item.str.toLocaleLowerCase();
        for (let index = lowerText.indexOf(activeSearchQuery); index >= 0; index = lowerText.indexOf(activeSearchQuery, index + activeSearchQuery.length)) {
          const itemWidth = Math.max(item.width, 1);
          const startX = item.transform[4] + itemWidth * (index / item.str.length);
          const endX = item.transform[4] + itemWidth * ((index + activeSearchQuery.length) / item.str.length);
          const baseY = item.transform[5];
          const itemHeight = Math.max(item.height, Math.abs(item.transform[3] ?? 10), 4);
          const [startPoint, endPoint] = [
            viewport.convertToViewportPoint(startX, baseY),
            viewport.convertToViewportPoint(endX, baseY + itemHeight),
          ];
          highlights.push({
            left: Math.min(startPoint[0], endPoint[0]),
            top: Math.min(startPoint[1], endPoint[1]),
            width: Math.max(2, Math.abs(endPoint[0] - startPoint[0])),
            height: Math.max(4, Math.abs(endPoint[1] - startPoint[1])),
          });
        }
      }
      if (!disposed) setTextHighlights(highlights);
    })().catch(() => {
      if (!disposed) setTextHighlights([]);
    });
    return () => {
      disposed = true;
    };
  }, [activeSearchQuery, canvasSize.height, canvasSize.width, editorOpen, getTextItems, pageNumber, pdfDocument, renderedScale, rotation, viewMode]);

  const renderOutline = (items: PdfOutline, parentPath = "") => items.map((item, index) => {
    const path = parentPath ? `${parentPath}.${index}` : String(index);
    const hasChildren = item.items.length > 0;
    const expanded = expandedOutline.has(path);
    return <div key={path}><div className="flex items-center rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/50" style={{ paddingLeft: `${path.split(".").length * 8}px` }}><button type="button" disabled={!hasChildren} onClick={() => setExpandedOutline((current) => { const next = new Set(current); if (next.has(path)) next.delete(path); else next.add(path); return next; })} className="flex h-7 w-6 shrink-0 items-center justify-center text-gray-400 disabled:opacity-0 dark:text-gray-500" aria-label={tx(expanded ? "折叠目录" : "展开目录")}>{expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button><button type="button" onClick={() => void openOutlineDestination(item)} className="min-w-0 flex-1 truncate py-1.5 pr-2 text-left text-xs text-gray-700 dark:text-gray-200" title={item.title}>{item.title || tx("未命名章节")}</button></div>{hasChildren && expanded ? renderOutline(item.items, path) : null}</div>;
  });

  const requestEdit = () => {
    if (!canEdit || !onSave) {
      onEditDenied?.();
      return;
    }
    setEditorOpen(true);
  };

  const mobileActions = [
    ...(showEditAction ? [{ id: "edit", label: tx("注释与编辑"), shortLabel: tx("编辑"), icon: <FilePenLine className="h-4 w-4" />, active: editorOpen, run: requestEdit }] : []),
    { id: "search", label: tx("查找文档"), shortLabel: tx("查找"), icon: <Search className="h-4 w-4" />, active: sidebarOpen && sidebarTab === "search", run: () => { setSidebarOpen(true); setSidebarTab("search"); } },
    { id: "view-mode", label: tx(viewMode === "single" ? "切换连续阅读" : "切换单页阅读"), shortLabel: tx(viewMode === "single" ? "连续" : "单页"), icon: <Rows3 className="h-4 w-4" />, active: viewMode === "continuous", run: () => changeViewMode(viewMode === "single" ? "continuous" : "single") },
    ...(canDownload ? [{ id: "download", label: tx("下载 PDF"), shortLabel: tx("下载"), icon: <Download className="h-4 w-4" />, active: false, run: downloadPdf }] : []),
    { id: "zoom-out", label: tx("缩小页面"), shortLabel: tx("缩小"), icon: <ZoomOut className="h-4 w-4" />, active: false, run: () => changeZoom(-0.15) },
    { id: "zoom-in", label: tx("放大页面"), shortLabel: tx("放大"), icon: <ZoomIn className="h-4 w-4" />, active: false, run: () => changeZoom(0.15) },
    { id: "properties", label: tx("文档属性"), shortLabel: tx("属性"), icon: <FileText className="h-4 w-4" />, active: propertiesOpen, run: openDocumentProperties },
    { id: "fit-width", label: tx("适合页面宽度"), shortLabel: tx("适宽"), icon: <Maximize className="h-4 w-4" />, active: fitMode === "width", run: () => setFitMode("width") },
    { id: "fit-page", label: tx("显示完整页面"), shortLabel: tx("整页"), icon: <Maximize2 className="h-4 w-4" />, active: fitMode === "page", run: () => setFitMode("page") },
    { id: "rotate", label: tx("顺时针旋转"), shortLabel: tx("旋转"), icon: <RotateCw className="h-4 w-4" />, active: false, run: () => setRotation((value) => (value + 90) % 360) },
    ...(canDownload ? [{ id: "print", label: tx("打印 PDF"), shortLabel: tx("打印"), icon: <Printer className="h-4 w-4" />, active: false, run: printPdf }] : []),
  ];
  const { measureRef: mobileToolbarMeasureRef, visibleCount: mobileVisibleActionCount } = useResponsivePreviewToolbar({
    fixedWidths: [32, 32, 48, 32],
    actionWidths: mobileActions.map(() => 44),
    moreWidth: 44,
    fallbackVisibleCount: 0,
  });
  const mobileOverflowActions = mobileActions.slice(mobileVisibleActionCount);

  if (editorOpen) {
    return <PdfEditorPanel sourceUrl={activeSourceUrl} name={name} onClose={() => setEditorOpen(false)} onSave={onSave} onNotify={onNotify} onDirtyChange={onEditorDirtyChange} presenceEditors={presenceEditors} presenceStatus={presenceStatus} currentUserId={currentUserId} />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-gray-100 text-gray-800 outline-none dark:bg-gray-950 dark:text-gray-100" tabIndex={0} onKeyDown={(event) => {
      if (propertiesOpen) return;
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === "ArrowLeft" || (viewMode === "single" && event.key === "PageUp")) goToPage(pageNumber - 1);
      else if (event.key === "ArrowRight" || (viewMode === "single" && event.key === "PageDown")) goToPage(pageNumber + 1);
      else if (event.key === "Home") goToPage(1);
      else if (event.key === "End" && pdfDocument) goToPage(pdfDocument.numPages);
      else if (event.key === "+" || event.key === "=") changeZoom(0.15);
      else if (event.key === "-") changeZoom(-0.15);
    }}>
      <div ref={mobileToolbarMeasureRef} className="relative flex h-11 shrink-0 items-center justify-center gap-0.5 overflow-visible border-b border-gray-200 bg-white px-1 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 lg:hidden">
        <button type="button" onClick={() => setSidebarOpen((value) => !value)} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("显示或隐藏侧栏")} aria-label={tx("显示或隐藏侧栏")}><Menu className="h-4 w-4" /></button>
        <button type="button" onClick={() => goToPage(pageNumber - 1)} disabled={!pdfDocument || pageNumber <= 1} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("上一页")} aria-label={tx("上一页")}><ChevronLeft className="h-4 w-4" /></button>
        <div className="flex h-8 w-12 shrink-0 items-center justify-center gap-1">
          <input aria-label={tx("当前页码")} value={pageInput} onChange={(event) => setPageInput(event.target.value.replace(/\D/g, ""))} onBlur={applyPageInput} onKeyDown={(event) => { if (event.key === "Enter") { applyPageInput(); event.currentTarget.blur(); } }} className="w-6 min-w-0 border-b border-transparent bg-transparent pb-px text-right text-[11px] text-gray-800 outline-none transition-colors focus:border-blue-500 dark:text-gray-100 dark:focus:border-blue-400" />
          <span className="shrink-0 whitespace-nowrap text-[10px] text-gray-500 dark:text-gray-400">/ {pdfDocument?.numPages ?? "--"}</span>
        </div>
        <button type="button" onClick={() => goToPage(pageNumber + 1)} disabled={!pdfDocument || pageNumber >= pdfDocument.numPages} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("下一页")} aria-label={tx("下一页")}><ChevronRight className="h-4 w-4" /></button>
        {mobileActions.slice(0, mobileVisibleActionCount).map((action) => <button key={action.id} type="button" onClick={action.run} className={`inline-flex h-10 w-11 shrink-0 flex-col items-center justify-center gap-1 rounded-md leading-none ${action.active ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={action.label} aria-label={action.label}>{action.icon}<span className="text-[9px] leading-[0.75rem]">{action.shortLabel}</span></button>)}
        {mobileOverflowActions.length ? <div ref={mobileMoreRef} className="relative shrink-0">
          <button type="button" onClick={() => setMobileMoreOpen((value) => !value)} className={`inline-flex h-10 w-11 flex-col items-center justify-center gap-1 rounded-md leading-none ${mobileMoreOpen ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("更多 PDF 工具")} aria-label={tx("更多 PDF 工具")} aria-expanded={mobileMoreOpen}><MoreHorizontal className="h-4 w-4" /><span className="text-[9px] leading-[0.75rem]">{tx("更多")}</span></button>
          {mobileMoreOpen ? (
            <div className="absolute right-0 top-11 z-40 grid w-44 gap-0.5 rounded-lg border border-gray-200 bg-white p-1.5 text-gray-700 shadow-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
              {mobileOverflowActions.map((action) => <button key={action.id} type="button" onClick={() => { action.run(); setMobileMoreOpen(false); }} className={`flex h-9 items-center gap-2 rounded-md px-2.5 text-left text-xs ${action.active ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`}>{action.icon}<span>{action.label}</span></button>)}
            </div>
          ) : null}
        </div> : null}
      </div>

      <div className="hidden h-12 shrink-0 items-center gap-1 border-b border-gray-200 bg-white px-2 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 lg:flex">
        <button type="button" onClick={() => setSidebarOpen((value) => !value)} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("显示或隐藏侧栏")}><Menu className="h-4 w-4" /><span>{tx("侧栏")}</span></button>
        <button type="button" onClick={() => changeViewMode(viewMode === "single" ? "continuous" : "single")} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs ${viewMode === "continuous" ? "bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx(viewMode === "continuous" ? "切换为单页阅读" : "切换为连续阅读")}><Rows3 className="h-4 w-4" /><span>{tx(viewMode === "continuous" ? "连续" : "单页")}</span></button>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-gray-200 dark:bg-gray-700" />
        <button type="button" onClick={() => goToPage(pageNumber - 1)} disabled={!pdfDocument || pageNumber <= 1} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"><ChevronLeft className="h-4 w-4" />{tx("上一页")}</button>
        <div className="flex h-8 shrink-0 items-center px-1"><input aria-label={tx("当前页码")} value={pageInput} onChange={(event) => setPageInput(event.target.value.replace(/\D/g, ""))} onBlur={applyPageInput} onKeyDown={(event) => { if (event.key === "Enter") { applyPageInput(); event.currentTarget.blur(); } }} className="w-9 border-b border-transparent bg-transparent pb-px text-center text-xs text-gray-800 outline-none transition-colors focus:border-blue-500 dark:text-gray-100 dark:focus:border-blue-400" /><span className="whitespace-nowrap pr-1 text-xs text-gray-500 dark:text-gray-400">/ {pdfDocument?.numPages ?? "--"}</span></div>
        <button type="button" onClick={() => goToPage(pageNumber + 1)} disabled={!pdfDocument || pageNumber >= pdfDocument.numPages} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300">{tx("下一页")}<ChevronRight className="h-4 w-4" /></button>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-gray-200 dark:bg-gray-700" />
        <button type="button" onClick={() => changeZoom(-0.15)} disabled={!pdfDocument} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("缩小")}><ZoomOut className="h-4 w-4" /></button>{zoomEditing ? <input autoFocus aria-label={tx("PDF 缩放比例")} value={zoomInput} onChange={(event) => setZoomInput(event.target.value.replace(/[^\d.]/g, ""))} onFocus={(event) => event.currentTarget.select()} onBlur={applyZoomInput} onKeyDown={(event) => { if (event.key === "Enter") { applyZoomInput(); event.currentTarget.blur(); } else if (event.key === "Escape") setZoomEditing(false); }} className="min-w-12 w-12 shrink-0 bg-transparent text-center text-xs text-gray-600 outline-none dark:text-gray-300" /> : <button type="button" onClick={startZoomEditing} disabled={!pdfDocument} className="min-w-12 shrink-0 text-center text-xs text-gray-600 dark:text-gray-300" aria-label={tx("编辑 PDF 缩放比例")}>{Math.round(renderedScale * 100)}%</button>}<button type="button" onClick={() => changeZoom(0.15)} disabled={!pdfDocument} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("放大")}><ZoomIn className="h-4 w-4" /></button>
        <button type="button" onClick={() => setFitMode("width")} className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs ${fitMode === "width" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("适合页面宽度")}><Maximize className="h-4 w-4" />{tx("适宽")}</button><button type="button" onClick={() => setFitMode("page")} className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs ${fitMode === "page" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("显示完整页面")}><Maximize2 className="h-4 w-4" />{tx("整页")}</button><button type="button" onClick={() => setRotation((value) => (value + 90) % 360)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("顺时针旋转")}><RotateCw className="h-4 w-4" />{tx("旋转")}</button>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-gray-200 dark:bg-gray-700" /><button type="button" onClick={() => { setSidebarOpen(true); setSidebarTab("search"); }} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"><Search className="h-4 w-4" />{tx("查找")}</button>
        <div className="ml-auto flex shrink-0 items-center gap-1">{showEditAction ? <button type="button" onClick={requestEdit} disabled={!pdfDocument} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-blue-50 px-2 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-30 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60" title={tx("添加注释或编辑页面")}><FilePenLine className="h-4 w-4" />{tx("编辑")}</button> : null}<button type="button" onClick={openDocumentProperties} disabled={!pdfDocument} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("查看文档属性")}><FileText className="h-4 w-4" />{tx("属性")}</button>{canDownload && <button type="button" onClick={downloadPdf} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("下载 PDF")}><Download className="h-4 w-4" />{tx("下载")}</button>}{canDownload && <button type="button" onClick={printPdf} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("打印 PDF")}><Printer className="h-4 w-4" />{tx("打印")}</button>}</div>
      </div>
      {activeSourceUrl !== sourceUrl ? <div role="status" className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-1 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">{tx("直连读取失败，已自动切换为代理预览")}</div> : null}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <button type="button" aria-label={tx("关闭侧栏")} onClick={() => setSidebarOpen(false)} className={`${sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"} absolute inset-0 z-10 bg-black/20 transition-opacity duration-300 ease-out motion-reduce:transition-none md:hidden`} />
        <aside className={`${sidebarOpen ? "translate-x-0 opacity-100 md:w-64" : "pointer-events-none -translate-x-full opacity-0 md:w-0 md:translate-x-0 md:border-r-0"} absolute inset-y-0 left-0 z-20 flex w-[min(82vw,19rem)] shrink-0 flex-col overflow-hidden border-r border-gray-200 bg-white shadow-xl transition-[transform,opacity,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none md:relative md:shadow-none dark:border-gray-800 dark:bg-gray-900`}>
          <div className="flex h-11 shrink-0 items-center border-b border-gray-200 p-1 dark:border-gray-800"><button type="button" onClick={() => setSidebarTab("pages")} className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs ${sidebarTab === "pages" ? "bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"}`}><Images className="h-4 w-4" />{tx("页面")}</button><button type="button" onClick={() => setSidebarTab("outline")} className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs ${sidebarTab === "outline" ? "bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"}`}><ListTree className="h-4 w-4" />{tx("书签")}</button><button type="button" onClick={() => setSidebarTab("search")} className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs ${sidebarTab === "search" ? "bg-blue-50 font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"}`}><Search className="h-4 w-4" />{tx("查找")}</button><button type="button" onClick={() => setSidebarOpen(false)} className="ml-1 hidden h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 md:flex dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200" title={tx("收起侧栏")}><PanelLeftClose className="h-4 w-4" /></button></div>
          {sidebarTab === "pages" ? <div className="min-h-0 flex-1 overflow-auto bg-gray-50 p-3 dark:bg-gray-950">{pdfDocument ? Array.from({ length: pdfDocument.numPages }, (_, index) => <PdfThumbnail key={index + 1} pdfDocument={pdfDocument} page={index + 1} active={pageNumber === index + 1} onSelect={() => { goToPage(index + 1); if (window.innerWidth < 768) setSidebarOpen(false); }} />) : null}</div> : sidebarTab === "outline" ? <div className="min-h-0 flex-1 overflow-auto p-2">{outline.length ? renderOutline(outline) : <div className="px-3 py-8 text-center text-xs leading-5 text-gray-400 dark:text-gray-500">{tx("此 PDF 未包含可用的书签目录")}</div>}</div> : <div className="flex min-h-0 flex-1 flex-col"><form onSubmit={(event) => { event.preventDefault(); void runSearch(); }} className="flex gap-1.5 border-b border-gray-100 p-2 dark:border-gray-800"><div className="relative min-w-0 flex-1"><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={tx("查找文档内容")} className="h-8 w-full rounded-md border border-gray-200 bg-white px-2 pr-8 text-xs text-gray-800 outline-none placeholder:text-gray-400 focus:border-blue-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-500" autoFocus />{searchQuery ? <button type="button" onClick={clearSearch} className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:text-blue-600 dark:text-gray-500 dark:hover:text-blue-300" aria-label={tx("清除搜索内容")} title={tx("清除")}><X className="h-3.5 w-3.5" /></button> : null}</div><button type="submit" disabled={!searchQuery.trim() || searching} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500">{searching ? <FadeArc aria-hidden="true" className="h-4 w-4" /> : <Search className="h-4 w-4" />}</button></form><div className="min-h-0 flex-1 overflow-auto p-2">{searchResults.map((result) => <button type="button" key={result.page} onClick={() => { goToPage(result.page); if (window.innerWidth < 768) setSidebarOpen(false); }} className="mb-1 w-full rounded-md p-2 text-left hover:bg-blue-50 dark:hover:bg-blue-950/50"><span className="flex items-center justify-between text-xs font-medium text-blue-700 dark:text-blue-300"><span>{tx("第 {page} 页", { page: result.page })}</span><span>{tx("{count} 处", { count: result.matches })}</span></span><span className="mt-1 line-clamp-3 block text-xs leading-5 text-gray-500 dark:text-gray-400">{result.snippet}</span></button>)}{!searching && searchQuery && !searchResults.length ? <div className="px-3 py-8 text-center text-xs text-gray-400 dark:text-gray-500">{tx("未找到匹配内容")}</div> : null}{!searchQuery ? <div className="px-3 py-8 text-center text-xs leading-5 text-gray-400 dark:text-gray-500">{tx("输入关键词后，将在当前 PDF 的全部页面中查找")}</div> : null}</div></div>}
        </aside>
        <div ref={canvasAreaRef} className="relative min-h-0 min-w-0 flex-1 overflow-auto p-3 text-gray-700 sm:p-4 dark:bg-gray-950 dark:text-gray-200">
          {loading ? <LoadingState variant="preview" label={tx("正在加载 PDF…")} className="absolute inset-0 z-10 bg-gray-100 dark:bg-gray-950" /> : null}
          {error ? <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-100 px-6 text-center text-sm dark:bg-gray-950"><p className="text-red-600 dark:text-red-300">{tx("PDF 预览失败")}</p><p className="max-w-md break-words text-xs text-gray-500 dark:text-gray-400">{tx(error)}</p><div className="flex flex-wrap justify-center gap-2"><button type="button" onClick={() => setRetryVersion((value) => value + 1)} className="rounded-lg bg-blue-600 px-3 py-2 text-white hover:bg-blue-700">{tx("重新加载")}</button><a href={activeSourceUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700">{tx("在新窗口打开")}</a><button type="button" onClick={downloadPdf} className="rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700">{tx("下载 PDF")}</button></div></div> : null}
          {!error && viewMode === "single" ? <div className="relative mx-auto" style={canvasSize.width && canvasSize.height ? { width: canvasSize.width, height: canvasSize.height } : undefined}><canvas ref={canvasRef} className="block bg-white shadow-lg dark:shadow-black/50" />{textHighlights.length ? <div className="pointer-events-none absolute inset-0" aria-hidden="true">{textHighlights.map((highlight, index) => <span key={`${highlight.left}-${highlight.top}-${index}`} className="absolute rounded-[2px] bg-yellow-300/60 ring-1 ring-yellow-400/40 dark:bg-yellow-300/50 dark:ring-yellow-200/40" style={{ left: highlight.left, top: highlight.top, width: highlight.width, height: highlight.height }} />)}</div> : null}</div> : null}
          {!error && viewMode === "continuous" && pdfDocument ? (
            <div className="flex min-w-full flex-col items-center gap-4 pb-2 sm:gap-5">
              {Array.from({ length: pdfDocument.numPages }, (_, index) => {
                const page = index + 1;
                return <PdfContinuousPage key={page} pdfDocument={pdfDocument} page={page} fitMode={fitMode} zoom={zoom} rotation={rotation} availableWidth={Math.max(240, viewerSize.width - (viewerSize.width < 640 ? 24 : 32))} availableHeight={Math.max(240, viewerSize.height - 32)} active={page === pageNumber} activeSearchQuery={activeSearchQuery} getTextItems={getTextItems} scrollRootRef={canvasAreaRef} registerPage={registerContinuousPage} onRenderedScale={handleContinuousScale} onSourceError={handleSourceError} />;
              })}
            </div>
          ) : null}
          {!sidebarOpen ? <button type="button" onClick={() => setSidebarOpen(true)} className="absolute left-3 top-3 z-30 inline-flex h-8 items-center gap-1 rounded-md border border-gray-200 bg-white/95 px-2 text-xs text-gray-600 shadow-sm hover:bg-blue-50 hover:text-blue-700 md:hidden dark:border-gray-700 dark:bg-gray-900/95 dark:text-gray-300 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"><Images className="h-4 w-4" />{tx("页面")}</button> : null}
        </div>
      </div>
      <Modal
        open={propertiesOpen}
        title={tx("文档属性")}
        onClose={() => setPropertiesOpen(false)}
        showHeaderClose
        zIndex={460}
        panelClassName="max-w-xl"
        contentClassName="min-h-[24rem]"
        loading={propertiesLoading}
        loadingLabel={tx("正在读取文档属性…")}
        footer={<div className="flex justify-end"><button type="button" onClick={() => setPropertiesOpen(false)} className="inline-flex h-9 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500">{tx("关闭")}</button></div>}
      >
        {propertiesError ? <div role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">{tx(propertiesError)}</div> : null}
        {pdfProperties ? (
          <div className="space-y-5 text-sm">
            <PdfPropertySection title={tx("基本信息")} rows={[
              [tx("文件名"), pdfProperties.fileName],
              [tx("文件大小"), formatBytes(pdfProperties.fileSize, locale, tx)],
              [tx("页数"), tx("{count} 页", { count: pdfProperties.pageCount.toLocaleString(locale) })],
              [tx("页面尺寸"), pdfProperties.pageSize],
            ]} />
            <PdfPropertySection title={tx("文档信息")} rows={[
              [tx("标题"), pdfProperties.title],
              [tx("作者"), pdfProperties.author],
              [tx("主题"), pdfProperties.subject],
              [tx("关键词"), pdfProperties.keywords],
            ]} />
            <PdfPropertySection title={tx("高级信息")} rows={[
              [tx("PDF 版本"), pdfProperties.pdfVersion],
              [tx("创建程序"), pdfProperties.creator],
              [tx("PDF 生成器"), pdfProperties.producer],
              [tx("创建时间"), pdfProperties.creationDate],
              [tx("修改时间"), pdfProperties.modificationDate],
              [tx("文档语言"), pdfProperties.language],
              [tx("快速 Web 查看"), tx(pdfProperties.fastWebView === null ? "未知" : pdfProperties.fastWebView ? "是" : "否")],
              [tx("包含表单"), tx(pdfProperties.hasForms === null ? "未知" : pdfProperties.hasForms ? "是" : "否")],
              [tx("包含签名"), tx(pdfProperties.hasSignatures === null ? "未知" : pdfProperties.hasSignatures ? "是" : "否")],
            ]} />
          </div>
        ) : !propertiesLoading && !propertiesError ? <div className="flex min-h-72 items-center justify-center text-sm text-gray-400 dark:text-gray-500">{tx("暂无可显示的文档属性")}</div> : null}
      </Modal>
    </div>
  );
}

function PdfPropertySection({ title, rows }: { title: string; rows: Array<[string, string]> }) {
  return (
    <section>
      <h3 className="mb-2 border-b border-gray-100 pb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:border-gray-800 dark:text-gray-400">{title}</h3>
      <dl className="divide-y divide-gray-100 dark:divide-gray-800">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 py-2 first:pt-0 last:pb-0">
            <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="min-w-0 select-text break-words text-gray-900 dark:text-gray-100">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PdfContinuousPage({
  pdfDocument,
  page,
  fitMode,
  zoom,
  rotation,
  availableWidth,
  availableHeight,
  active,
  activeSearchQuery,
  getTextItems,
  scrollRootRef,
  registerPage,
  onRenderedScale,
  onSourceError,
}: {
  pdfDocument: PdfDocument;
  page: number;
  fitMode: FitMode;
  zoom: number;
  rotation: number;
  availableWidth: number;
  availableHeight: number;
  active: boolean;
  activeSearchQuery: string;
  getTextItems: (page: number) => Promise<PdfTextItem[]>;
  scrollRootRef: RefObject<HTMLDivElement | null>;
  registerPage: (page: number, node: HTMLDivElement | null) => void;
  onRenderedScale: (page: number, scale: number) => void;
  onSourceError: () => void;
}) {
  const { tx } = useI18n();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [nearby, setNearby] = useState(page <= 2);
  const [pageSize, setPageSize] = useState(() => ({ width: availableWidth, height: availableWidth * 1.414 }));
  const [pageScale, setPageScale] = useState(1);
  const [highlights, setHighlights] = useState<PdfTextHighlight[]>([]);
  const [renderError, setRenderError] = useState(false);

  const setWrapperRef = useCallback((node: HTMLDivElement | null) => {
    wrapperRef.current = node;
    registerPage(page, node);
  }, [page, registerPage]);

  useEffect(() => {
    const target = wrapperRef.current;
    const root = scrollRootRef.current;
    if (!target || !root) return;
    const observer = new IntersectionObserver(([entry]) => setNearby(entry.isIntersecting), {
      root,
      rootMargin: "900px 0px",
      threshold: 0,
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    let disposed = false;
    let renderTask: PdfRenderTask | null = null;
    void (async () => {
      const pdfPage = await pdfDocument.getPage(page);
      if (disposed) return;
      const baseViewport = pdfPage.getViewport({ scale: 1, rotation });
      const scale = fitMode === "width"
        ? availableWidth / baseViewport.width
        : fitMode === "page"
          ? Math.min(availableWidth / baseViewport.width, availableHeight / baseViewport.height)
          : zoom;
      const safeScale = clamp(scale, 0.1, 6);
      const viewport = pdfPage.getViewport({ scale: safeScale, rotation });
      setPageSize({ width: viewport.width, height: viewport.height });
      setPageScale(safeScale);
      if (!nearby || !canvasRef.current) return;
      const requestedRatio = Math.min(window.devicePixelRatio || 1, 2);
      const maxRatio = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height));
      const ratio = Math.max(0.1, Math.min(requestedRatio, maxRatio));
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");
      if (!context) return;
      canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
      canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      if (isIOSDevice()) await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      if (disposed || !canvasRef.current) return;
      renderTask = pdfPage.render({ canvas, canvasContext: context, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      await renderTask.promise;
      if (!disposed) setRenderError(false);
    })().catch((reason) => {
      if (!disposed && String((reason as { name?: unknown })?.name ?? "") !== "RenderingCancelledException") {
        onSourceError();
        setRenderError(true);
      }
    });
    return () => {
      disposed = true;
      renderTask?.cancel();
    };
  }, [availableHeight, availableWidth, fitMode, nearby, onSourceError, page, pdfDocument, rotation, zoom]);

  useEffect(() => {
    if (active) onRenderedScale(page, pageScale);
  }, [active, onRenderedScale, page, pageScale]);

  useEffect(() => {
    if (!nearby || !activeSearchQuery || !pageScale) return;
    let disposed = false;
    void (async () => {
      const pdfPage = await pdfDocument.getPage(page);
      const items = await getTextItems(page);
      const viewport = pdfPage.getViewport({ scale: pageScale, rotation });
      const nextHighlights: PdfTextHighlight[] = [];
      for (const item of items) {
        const lowerText = item.str.toLocaleLowerCase();
        for (let index = lowerText.indexOf(activeSearchQuery); index >= 0; index = lowerText.indexOf(activeSearchQuery, index + activeSearchQuery.length)) {
          const itemWidth = Math.max(item.width, 1);
          const startX = item.transform[4] + itemWidth * (index / item.str.length);
          const endX = item.transform[4] + itemWidth * ((index + activeSearchQuery.length) / item.str.length);
          const baseY = item.transform[5];
          const itemHeight = Math.max(item.height, Math.abs(item.transform[3] ?? 10), 4);
          const [startPoint, endPoint] = [
            viewport.convertToViewportPoint(startX, baseY),
            viewport.convertToViewportPoint(endX, baseY + itemHeight),
          ];
          nextHighlights.push({
            left: Math.min(startPoint[0], endPoint[0]),
            top: Math.min(startPoint[1], endPoint[1]),
            width: Math.max(2, Math.abs(endPoint[0] - startPoint[0])),
            height: Math.max(4, Math.abs(endPoint[1] - startPoint[1])),
          });
        }
      }
      if (!disposed) setHighlights(nextHighlights);
    })().catch(() => {
      if (!disposed) setHighlights([]);
    });
    return () => {
      disposed = true;
    };
  }, [activeSearchQuery, getTextItems, nearby, page, pageScale, pdfDocument, rotation]);

  return (
    <div ref={setWrapperRef} data-pdf-page={page} className="scroll-mt-3 sm:scroll-mt-4">
      <div className="relative overflow-hidden bg-white shadow-lg ring-1 ring-black/5 dark:shadow-black/50 dark:ring-white/10" style={{ width: pageSize.width, height: pageSize.height }}>
        {nearby ? <canvas ref={canvasRef} className="block bg-white" /> : <div className="flex h-full w-full items-center justify-center bg-white text-xs text-gray-400 dark:text-gray-500">{tx("第 {page} 页", { page })}</div>}
        {renderError ? <div className="absolute inset-0 flex items-center justify-center bg-white text-xs text-red-500 dark:text-red-400">{tx("第 {page} 页渲染失败", { page })}</div> : null}
        {nearby && activeSearchQuery && highlights.length ? <div className="pointer-events-none absolute inset-0" aria-hidden="true">{highlights.map((highlight, index) => <span key={`${highlight.left}-${highlight.top}-${index}`} className="absolute rounded-[2px] bg-yellow-300/60 ring-1 ring-yellow-400/40 dark:bg-yellow-300/50 dark:ring-yellow-200/40" style={{ left: highlight.left, top: highlight.top, width: highlight.width, height: highlight.height }} />)}</div> : null}
      </div>
      <div className={`mx-auto mt-2 w-fit rounded-full px-2 py-0.5 text-[11px] transition-colors ${active ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-500 dark:bg-gray-800 dark:text-gray-400"}`}>{page} / {pdfDocument.numPages}</div>
    </div>
  );
}

function PdfThumbnail({ pdfDocument, page, active, onSelect }: { pdfDocument: PdfDocument; page: number; active: boolean; onSelect: () => void }) {
  const { tx } = useI18n();
  const wrapperRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(page <= 3);

  useEffect(() => {
    const target = wrapperRef.current;
    if (!target || visible) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "240px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    let disposed = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    void pdfDocument.getPage(page).then((pdfPage) => {
      if (disposed || !canvasRef.current) return;
      const viewport = pdfPage.getViewport({ scale: 0.24 });
      const ratio = isIOSDevice() ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");
      if (!context) return;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      renderTask = pdfPage.render({ canvas, canvasContext: context, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      void renderTask.promise.catch(() => undefined);
    });
    return () => {
      disposed = true;
      renderTask?.cancel();
    };
  }, [page, pdfDocument, visible]);

  return <button ref={wrapperRef} type="button" onClick={onSelect} className={`mx-auto mb-3 block w-fit rounded-md border-2 p-1.5 text-center transition-colors ${active ? "border-blue-500 bg-blue-50 shadow-sm dark:border-blue-400 dark:bg-blue-950/50" : "border-transparent hover:border-blue-200 dark:hover:border-blue-800 dark:hover:bg-gray-900"}`} title={tx("转到第 {page} 页", { page })}><div className="flex min-h-40 w-36 items-center justify-center bg-white shadow dark:shadow-black/40"><canvas ref={canvasRef} className="block max-w-full" /></div><span className={`mt-1.5 block text-xs ${active ? "font-medium text-blue-700 dark:text-blue-300" : "text-gray-500 dark:text-gray-400"}`}>{tx("第 {page} 页", { page })}</span></button>;
}
