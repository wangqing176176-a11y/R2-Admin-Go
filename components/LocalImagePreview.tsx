"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FlipHorizontal2, FlipVertical2, Focus, Maximize2, Moon, MoreHorizontal, RefreshCcw, RotateCcw, RotateCw, Sun, ZoomIn, ZoomOut } from "lucide-react";
import Viewer from "viewerjs";
import "viewerjs/dist/viewer.css";
import { useResponsivePreviewToolbar } from "./useResponsivePreviewToolbar";
import AnalyzingImage from "./loading-ui/AnalyzingImage";
import { useI18n } from "./I18nProvider";

type ImageSize = { width: number; height: number };
type OperationNotice = { kind: "success" | "error" | "warning" | "info"; message: string };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function LocalImagePreview({ canDownload = true, sourceUrl, name, onNotify }: { canDownload?: boolean; sourceUrl: string; name: string; onNotify?: (notice: OperationNotice) => void }) {
  const { tx } = useI18n();
  const imageRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const mobileMoreRef = useRef<HTMLDivElement>(null);
  const [naturalSize, setNaturalSize] = useState<ImageSize>({ width: 0, height: 0 });
  const [viewportSize, setViewportSize] = useState<ImageSize>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [fitWindow, setFitWindow] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [darkBackground, setDarkBackground] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [zoomEditing, setZoomEditing] = useState(false);
  const [zoomInput, setZoomInput] = useState("");

  const rotated = Math.abs(rotation % 180) === 90;
  const rotatedWidth = rotated ? naturalSize.height : naturalSize.width;
  const rotatedHeight = rotated ? naturalSize.width : naturalSize.height;
  const fitScale = naturalSize.width && viewportSize.width
    ? clamp(Math.min((viewportSize.width - 32) / rotatedWidth, (viewportSize.height - 32) / rotatedHeight, 1), 0.01, 1)
    : 1;
  const displayScale = fitWindow ? fitScale : zoom;
  const displayWidth = Math.max(1, rotatedWidth * displayScale);
  const displayHeight = Math.max(1, rotatedHeight * displayScale);

  const changeZoom = (delta: number) => {
    setZoom(clamp((fitWindow ? fitScale : zoom) + delta, 0.05, 8));
    setFitWindow(false);
  };

  const startZoomEditing = () => {
    setZoomInput(String(Math.round(displayScale * 100)));
    setZoomEditing(true);
  };

  const applyZoomInput = () => {
    const parsed = Number.parseFloat(zoomInput);
    if (Number.isFinite(parsed)) {
      setZoom(clamp(parsed / 100, 0.05, 8));
      setFitWindow(false);
    }
    setZoomEditing(false);
  };

  const resetImage = () => {
    setFitWindow(true);
    setZoom(1);
    setRotation(0);
    setFlipX(false);
    setFlipY(false);
  };

  const downloadImage = () => {
    try {
      const link = document.createElement("a");
      link.href = sourceUrl;
      link.download = name;
      link.click();
      onNotify?.({ kind: "success", message: "已开始下载图片" });
    } catch {
      onNotify?.({ kind: "error", message: "图片下载失败，请稍后重试" });
    }
  };

  const openFullscreenViewer = () => {
    viewerRef.current?.show();
  };

  useEffect(() => {
    if (!imageRef.current) return;
    const viewer = new Viewer(imageRef.current, {
      navbar: false,
      title: () => name,
      toolbar: {
        zoomIn: true,
        zoomOut: true,
        oneToOne: true,
        reset: true,
        prev: false,
        play: false,
        next: false,
        rotateLeft: true,
        rotateRight: true,
        flipHorizontal: true,
        flipVertical: true,
      },
      tooltip: true,
      transition: true,
    });
    viewerRef.current = viewer;
    return () => {
      viewer.destroy();
      viewerRef.current = null;
    };
  }, [name, sourceUrl]);

  useEffect(() => {
    const target = viewportRef.current;
    if (!target) return;
    const updateSize = () => setViewportSize({ width: target.clientWidth, height: target.clientHeight });
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(target);
    return () => observer.disconnect();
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

  const mobileActions = [
    { id: "fit", label: tx("适应窗口"), shortLabel: tx("适应"), icon: <Focus className="h-4 w-4" />, active: fitWindow, disabled: false, run: () => setFitWindow(true) },
    { id: "rotate-right", label: tx("向右旋转"), shortLabel: tx("右转"), icon: <RotateCw className="h-4 w-4" />, active: false, disabled: false, run: () => setRotation((value) => value + 90) },
    { id: "background", label: tx("切换背景"), shortLabel: tx("背景"), icon: darkBackground ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />, active: darkBackground, disabled: false, run: () => setDarkBackground((value) => !value) },
    { id: "original", label: tx("原始尺寸"), shortLabel: tx("原始"), icon: <span className="inline-flex h-4 w-4 items-center justify-center text-[11px] font-medium leading-none">1:1</span>, active: !fitWindow && zoom === 1, disabled: !naturalSize.width, run: () => { setZoom(1); setFitWindow(false); } },
    { id: "reset", label: tx("重置图片"), shortLabel: tx("重置"), icon: <RefreshCcw className="h-4 w-4" />, active: false, disabled: false, run: resetImage },
    { id: "rotate-left", label: tx("向左旋转"), shortLabel: tx("左转"), icon: <RotateCcw className="h-4 w-4" />, active: false, disabled: false, run: () => setRotation((value) => value - 90) },
    { id: "flip-horizontal", label: tx("水平翻转"), shortLabel: tx("横翻"), icon: <FlipHorizontal2 className="h-4 w-4" />, active: flipX, disabled: false, run: () => setFlipX((value) => !value) },
    { id: "flip-vertical", label: tx("垂直翻转"), shortLabel: tx("竖翻"), icon: <FlipVertical2 className="h-4 w-4" />, active: flipY, disabled: false, run: () => setFlipY((value) => !value) },
    ...(canDownload ? [{ id: "download", label: tx("下载图片"), shortLabel: tx("下载"), icon: <Download className="h-4 w-4" />, active: false, disabled: false, run: downloadImage }] : []),
  ];
  const { measureRef: mobileToolbarMeasureRef, visibleCount: mobileVisibleActionCount } = useResponsivePreviewToolbar({
    fixedWidths: [32, 40, 32, 44],
    actionWidths: mobileActions.map(() => 44),
    moreWidth: 44,
    fallbackVisibleCount: 3,
  });
  const mobileOverflowActions = mobileActions.slice(mobileVisibleActionCount);

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-white text-gray-700 dark:bg-gray-900 dark:text-gray-200">
      <div ref={mobileToolbarMeasureRef} className="relative flex h-11 shrink-0 items-center justify-center gap-0.5 overflow-visible border-b border-gray-200 bg-white px-1 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 lg:hidden">
        <button type="button" onClick={() => changeZoom(-0.1)} disabled={!naturalSize.width} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("缩小图片")} aria-label={tx("缩小图片")}><ZoomOut className="h-4 w-4" /></button>
        {zoomEditing ? <input autoFocus aria-label={tx("图片缩放比例")} value={zoomInput} onChange={(event) => setZoomInput(event.target.value.replace(/[^\d.]/g, ""))} onFocus={(event) => event.currentTarget.select()} onBlur={applyZoomInput} onKeyDown={(event) => { if (event.key === "Enter") { applyZoomInput(); event.currentTarget.blur(); } else if (event.key === "Escape") setZoomEditing(false); }} className="w-10 shrink-0 bg-transparent text-center text-[11px] text-gray-500 outline-none dark:text-gray-400" /> : <button type="button" onClick={startZoomEditing} disabled={!naturalSize.width} className="w-10 shrink-0 text-center text-[11px] text-gray-500 dark:text-gray-400" aria-label={tx("编辑图片缩放比例")}>{Math.round(displayScale * 100)}%</button>}
        <button type="button" onClick={() => changeZoom(0.1)} disabled={!naturalSize.width} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("放大图片")} aria-label={tx("放大图片")}><ZoomIn className="h-4 w-4" /></button>
        {mobileActions.slice(0, mobileVisibleActionCount).map((action) => <button key={action.id} type="button" onClick={action.run} disabled={action.disabled} className={`inline-flex h-10 w-11 shrink-0 flex-col items-center justify-center gap-1 rounded-md leading-none disabled:opacity-30 ${action.active ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={action.label} aria-label={action.label}>{action.icon}<span className="text-[9px] leading-[0.75rem]">{action.shortLabel}</span></button>)}
        <button type="button" onClick={openFullscreenViewer} className="inline-flex h-10 w-11 shrink-0 flex-col items-center justify-center gap-1 rounded-md leading-none hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("全屏查看")} aria-label={tx("全屏查看")}><Maximize2 className="h-4 w-4" /><span className="text-[9px] leading-[0.75rem]">{tx("全屏")}</span></button>
        {mobileOverflowActions.length ? <div ref={mobileMoreRef} className="relative shrink-0">
          <button type="button" onClick={() => setMobileMoreOpen((value) => !value)} className={`inline-flex h-10 w-11 flex-col items-center justify-center gap-1 rounded-md leading-none ${mobileMoreOpen ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("更多图片工具")} aria-label={tx("更多图片工具")} aria-expanded={mobileMoreOpen}><MoreHorizontal className="h-4 w-4" /><span className="text-[9px] leading-[0.75rem]">{tx("更多")}</span></button>
          {mobileMoreOpen ? (
            <div className="absolute right-0 top-11 z-40 grid w-40 gap-0.5 rounded-lg border border-gray-200 bg-white p-1.5 text-gray-700 shadow-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
              {mobileOverflowActions.map((action) => <button key={action.id} type="button" disabled={action.disabled} onClick={() => { action.run(); setMobileMoreOpen(false); }} className={`flex h-9 items-center gap-2 rounded-md px-2.5 text-left text-xs disabled:opacity-40 ${action.active ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`}>{action.icon}<span>{action.label}</span></button>)}
            </div>
          ) : null}
        </div> : null}
      </div>

      <div className="hidden h-12 shrink-0 items-center gap-1 border-b border-gray-200 bg-white px-2 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 lg:flex">
        <button type="button" onClick={() => changeZoom(-0.1)} disabled={!naturalSize.width} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("缩小图片")}><ZoomOut className="h-4 w-4" /><span className="hidden sm:inline">{tx("缩小")}</span></button>
        {zoomEditing ? <input autoFocus aria-label={tx("图片缩放比例")} value={zoomInput} onChange={(event) => setZoomInput(event.target.value.replace(/[^\d.]/g, ""))} onFocus={(event) => event.currentTarget.select()} onBlur={applyZoomInput} onKeyDown={(event) => { if (event.key === "Enter") { applyZoomInput(); event.currentTarget.blur(); } else if (event.key === "Escape") setZoomEditing(false); }} className="min-w-12 w-12 shrink-0 bg-transparent text-center text-xs text-gray-500 outline-none dark:text-gray-400" /> : <button type="button" onClick={startZoomEditing} disabled={!naturalSize.width} className="min-w-12 shrink-0 text-center text-xs text-gray-500 dark:text-gray-400" aria-label={tx("编辑图片缩放比例")}>{Math.round(displayScale * 100)}%</button>}
        <button type="button" onClick={() => changeZoom(0.1)} disabled={!naturalSize.width} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 disabled:opacity-30 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("放大图片")}><ZoomIn className="h-4 w-4" /><span className="hidden sm:inline">{tx("放大")}</span></button>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-gray-200 dark:bg-gray-700" />
        <button type="button" onClick={() => setFitWindow(true)} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs ${fitWindow ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("缩放至适合当前窗口")}><Focus className="h-4 w-4" /><span className="hidden sm:inline">{tx("适应窗口")}</span></button>
        <button type="button" onClick={() => { setZoom(1); setFitWindow(false); }} className={`inline-flex h-8 shrink-0 items-center rounded-md px-2 text-xs ${!fitWindow && zoom === 1 ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("按图片原始像素显示")}><span className="sm:hidden">1:1</span><span className="hidden sm:inline">{tx("原始尺寸")}</span></button>
        <button type="button" onClick={resetImage} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("恢复初始显示")}><RefreshCcw className="h-4 w-4" /><span className="hidden sm:inline">{tx("重置")}</span></button>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-gray-200 dark:bg-gray-700" />
        <button type="button" onClick={() => setRotation((value) => value - 90)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("向左旋转")}><RotateCcw className="h-4 w-4" /></button>
        <button type="button" onClick={() => setRotation((value) => value + 90)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("向右旋转")}><RotateCw className="h-4 w-4" /></button>
        <button type="button" onClick={() => setFlipX((value) => !value)} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${flipX ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("水平翻转")}><FlipHorizontal2 className="h-4 w-4" /></button>
        <button type="button" onClick={() => setFlipY((value) => !value)} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${flipY ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("垂直翻转")}><FlipVertical2 className="h-4 w-4" /></button>
        <button type="button" onClick={() => setDarkBackground((value) => !value)} className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs ${darkBackground ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"}`} title={tx("切换为{theme}背景", { theme: tx(darkBackground ? "浅色" : "深色") })}>{darkBackground ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}<span className="hidden sm:inline">{tx(darkBackground ? "深色" : "浅色")}</span></button>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {naturalSize.width ? <span className="hidden shrink-0 px-2 text-[11px] text-gray-400 xl:inline dark:text-gray-500">{naturalSize.width} × {naturalSize.height}</span> : null}
          {canDownload && <button type="button" onClick={downloadImage} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("下载图片")}><Download className="h-4 w-4" /><span className="hidden sm:inline">{tx("下载")}</span></button>}
          <button type="button" onClick={openFullscreenViewer} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300" title={tx("进入图片查看器全屏模式")}><Maximize2 className="h-4 w-4" /><span className="hidden sm:inline">{tx("全屏查看")}</span></button>
        </div>
      </div>
      <div ref={viewportRef} onWheel={(event) => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); changeZoom(event.deltaY > 0 ? -0.1 : 0.1); } }} className={`relative min-h-0 flex-1 overflow-auto ${darkBackground ? "bg-slate-950" : "bg-gray-100 dark:bg-gray-950"}`}>
        <div className="flex min-h-full min-w-full items-center justify-center p-4">
          {loading ? (
            <div
              role="status"
              aria-live="polite"
              className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 sm:gap-3.5 ${darkBackground ? "r2-image-loading-surface-dark bg-slate-950" : "r2-image-loading-surface bg-gray-100 dark:bg-gray-950"}`}
            >
              <AnalyzingImage
                role="presentation"
                aria-hidden="true"
                className={`h-14 w-14 sm:h-16 sm:w-16 ${darkBackground ? "text-blue-400" : "text-blue-600 dark:text-blue-400"}`}
              />
              <span className={`text-[13px] font-medium leading-5 sm:text-sm ${darkBackground ? "text-slate-300" : "text-slate-600 dark:text-slate-300"}`}>
                {tx("正在加载图片…")}
              </span>
            </div>
          ) : null}
          {error ? <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-red-600 dark:text-red-300">{tx("图片加载失败或文件格式不受浏览器支持")}</div> : null}
          <div className="relative shrink-0" style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}>
            <img
              key={sourceUrl}
              ref={imageRef}
              src={sourceUrl}
              alt={name}
              onLoad={(event) => {
                setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
                setLoading(false);
                setError(false);
              }}
              onError={() => { setLoading(false); setError(true); }}
              onDoubleClick={() => { if (fitWindow) { setZoom(1); setFitWindow(false); } else setFitWindow(true); }}
              className="absolute left-1/2 top-1/2 max-w-none cursor-zoom-in select-none object-contain shadow-lg"
              style={{
                width: `${naturalSize.width * displayScale}px`,
                height: `${naturalSize.height * displayScale}px`,
                transform: `translate(-50%, -50%) rotate(${rotation}deg) scaleX(${flipX ? -1 : 1}) scaleY(${flipY ? -1 : 1})`,
              }}
              draggable={false}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
