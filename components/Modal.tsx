"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import LoadingState from "@/components/LoadingState";
import { useLoadingTestMode } from "@/lib/loading-test";
import { useI18n } from "./I18nProvider";

export const ACCOUNT_CENTER_CANCEL_BUTTON_CLASS = "r2-account-action h-9 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200";

export const MODAL_CANCEL_BUTTON_CLASS = "h-9 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-blue-700 dark:hover:bg-blue-950/30 dark:hover:text-blue-300";

type ModalProps = {
  open: boolean;
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
  onExited?: () => void;
  footer?: React.ReactNode;
  containerClassName?: string;
  panelClassName?: string;
  contentClassName?: string;
  headerRight?: React.ReactNode;
  headerLeading?: React.ReactNode;
  showHeaderClose?: boolean;
  accountCenterStyle?: boolean;
  closeOnBackdropClick?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  busy?: boolean;
  busyPresentation?: "inline";
  busyLabel?: string;
  zIndex?: number;
};

type ModalChromeProps = Pick<ModalProps, "title" | "children" | "onClose" | "footer" | "contentClassName" | "headerRight" | "headerLeading" | "loading" | "loadingLabel"> & {
  open: boolean;
  showHeaderClose: boolean;
  busy: boolean;
  accountCenterStyle?: boolean;
};

// Closing parents often clear their form state immediately; keep the last open frame until the exit finishes.
const ModalChrome = React.memo(function ModalChrome({ title, children, onClose, footer, contentClassName, headerRight, headerLeading, showHeaderClose, busy, accountCenterStyle = false, loading = false, loadingLabel }: ModalChromeProps) {
  const { t } = useI18n();
  return <>
    <div className="r2-modal-header relative border-b border-gray-100 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-900">
      {headerRight ? (
        <div className={`absolute ${showHeaderClose ? "right-14 top-1/2 h-8 -translate-y-1/2" : "right-3 top-1/2 -translate-y-1/2"} inline-flex items-center`}>
          {headerRight}
        </div>
      ) : null}
      {showHeaderClose ? (
        <button type="button" onClick={onClose} aria-label={t("common.close")} disabled={busy}
          className={`absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 disabled:cursor-wait disabled:opacity-45 dark:text-slate-300 ${accountCenterStyle ? "r2-account-action" : "transition-colors hover:bg-blue-100/80 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-200"}`}>
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      ) : null}
      <div className={`flex min-w-0 items-center gap-2 ${showHeaderClose ? (headerRight ? "pr-44" : "pr-10") : headerRight ? "pr-32" : ""}`}>
        {headerLeading}
        <div className="min-w-0 text-base font-semibold text-slate-900 dark:text-slate-100">{title}</div>
      </div>
    </div>
    <div className={["r2-modal-content relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-white px-5 py-4 text-gray-900 dark:bg-gray-900 dark:text-slate-100", contentClassName].filter(Boolean).join(" ")}>
      <div
        aria-busy={busy || loading}
        aria-hidden={loading || undefined}
        inert={busy || loading}
        className={loading ? "invisible" : undefined}
      >
        {children}
      </div>
      {loading ? (
        <LoadingState
          label={loadingLabel}
          variant="dialog"
          className="absolute inset-0 h-full w-full bg-white dark:bg-gray-900"
        />
      ) : null}
    </div>
    {footer ? (
      <div className="r2-modal-footer flex min-h-14 items-center border-t border-gray-100 bg-gray-50/75 px-5 py-2 dark:border-gray-800 dark:bg-gray-900">
        <fieldset disabled={busy} className="min-w-0 w-full">{footer}</fieldset>
      </div>
    ) : null}
  </>;
}, (_previous, next) => !next.open);

export default function Modal({
  open,
  title,
  children,
  onClose,
  onExited,
  footer,
  containerClassName,
  panelClassName,
  contentClassName,
  headerRight,
  headerLeading,
  showHeaderClose = false,
  accountCenterStyle = false,
  closeOnBackdropClick = true,
  loading = false,
  loadingLabel = "正在加载…",
  busy = false,
  busyLabel = "正在处理中…",
  zIndex = 300,
}: ModalProps) {
  const loadingTestMode = useLoadingTestMode();
  const effectiveLoading = loading || loadingTestMode === "modal-loading";
  const effectiveBusy = busy || loadingTestMode === "modal-busy";
  const [rendered, setRendered] = useState(open);
  const panelRef = useRef<HTMLDivElement>(null);
  const onExitedRef = useRef(onExited);

  useEffect(() => { onExitedRef.current = onExited; }, [onExited]);

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => setRendered(true));
      return () => window.cancelAnimationFrame(frame);
    }
    if (!rendered) return;

    const timer = window.setTimeout(() => {
      setRendered(false);
      onExitedRef.current?.();
    }, 210);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open, rendered]);

  useLayoutEffect(() => {
    if (!open || !rendered || !panelRef.current) return;
    const panel = panelRef.current;
    // Preserve the panel's current layout height while its contents animate out.
    const measure = () => { panel.style.setProperty("--r2-open-height", `${panel.offsetHeight}px`); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [open, rendered]);

  if (!rendered) return null;

  const node = (
    <div
      className={[
        "fixed inset-0 flex items-center justify-center overflow-y-auto p-3 sm:p-4",
        open ? "" : "pointer-events-none",
        containerClassName,
      ].filter(Boolean).join(" ")}
      role="dialog"
      aria-modal="true"
      style={{ zIndex }}
    >
      <button
        type="button"
        disabled={!closeOnBackdropClick || effectiveBusy}
        tabIndex={-1}
        className={`absolute inset-0 bg-black/45 dark:bg-black/55 ${
          open ? "r2-backdrop-enter" : "r2-backdrop-exit"
        }`}
        onClick={onClose}
        aria-label="Close dialog"
      />
      <div
        ref={panelRef}
        className={[
          "r2-modal-panel relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg transform-gpu flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)] motion-reduce:transform-none sm:max-h-[calc(100dvh-2rem)] dark:border-gray-800 dark:bg-gray-900 dark:shadow-[0_24px_70px_rgba(0,0,0,0.42)]",
          open ? "r2-mobile-selection-bar-enter" : "r2-mobile-selection-bar-exit",
          panelClassName,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <ModalChrome open={open} title={title} onClose={onClose} footer={footer}
          contentClassName={contentClassName} headerRight={headerRight} headerLeading={headerLeading} showHeaderClose={showHeaderClose} accountCenterStyle={accountCenterStyle} busy={effectiveBusy}
          loading={effectiveLoading} loadingLabel={loadingLabel}>
          {children}
        </ModalChrome>
        <span className="sr-only" role="status" aria-live="polite">{effectiveBusy ? busyLabel : ""}</span>
      </div>
    </div>
  );

  if (typeof document === "undefined") return node;
  return createPortal(node, document.body);
}
