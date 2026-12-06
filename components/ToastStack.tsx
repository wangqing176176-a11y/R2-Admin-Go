"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useI18n } from "./I18nProvider";
import styles from "./ToastStack.module.css";

export type ToastEntry = {
  id: number;
  kind: "success" | "error" | "warning" | "info";
  message: string;
  detail?: string;
};

const EXIT_MS = 240;

function ToastIcon({ kind }: Pick<ToastEntry, "kind">) {
  const path = kind === "success"
    ? "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2m-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9Z"
    : kind === "error"
      ? "M12 2c5.53 0 10 4.47 10 10s-4.47 10-10 10S2 17.53 2 12 6.47 2 12 2m3.59 5L12 10.59 8.41 7 7 8.41 10.59 12 7 15.59 8.41 17 12 13.41 15.59 17 17 15.59 13.41 12 17 8.41 15.59 7Z"
      : "M13 9h-2V7h2m0 10h-2v-6h2m-1-9A10 10 0 0 0 2 12a10 10 0 0 0 10 10 10 10 0 0 0 10-10A10 10 0 0 0 12 2Z";
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="r2-toast-icon" style={{ color: "#fff" }}>
    {kind === "warning" ? <>
      <path d="M12 3 2 21h20L12 3Z" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinejoin="round" />
      <path d="M12 9v5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
      <circle cx="12" cy="17.5" r="1.2" fill="currentColor" />
    </> : <path d={path} />}
  </svg>;
}

function ToastItem({ entry, onDismiss }: { entry: ToastEntry; onDismiss: (id: number) => void }) {
  const { tx } = useI18n();
  const [open, setOpen] = useState(false);
  const exitingRef = useRef(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dismiss = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setOpen(false);
    exitTimerRef.current = setTimeout(() => onDismiss(entry.id), EXIT_MS);
  }, [entry.id, onDismiss]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    const duration = entry.kind === "error" ? 7_000 : entry.kind === "warning" ? 6_000 : 5_000;
    const timer = setTimeout(dismiss, duration);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(exitTimerRef.current);
    };
  }, [entry.kind, dismiss]);

  return <div className={`${styles.slot} ${open ? styles.open : ""}`} data-toast-id={entry.id}>
    <div className={styles.clip}>
      <div className={styles.space}>
        <div className={`r2-toast-content r2-toast-${entry.kind} ${styles.card}`}
          role={entry.kind === "error" || entry.kind === "warning" ? "alert" : "status"}
          aria-live={entry.kind === "error" || entry.kind === "warning" ? "assertive" : "polite"}>
          <div className="r2-toast-message min-w-0 flex-1">
            <ToastIcon kind={entry.kind} />
            <span className="min-w-0 break-words">{tx(entry.message)}</span>
          </div>
          <button type="button" onClick={dismiss} aria-label={tx("关闭提示")} title={tx("关闭提示")}
            className="ml-3 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </div>;
}

export default function ToastStack({ entries, onDismiss }: { entries: ToastEntry[]; onDismiss: (id: number) => void }) {
  if (!entries.length || typeof document === "undefined") return null;
  return createPortal(<div className={styles.stack}>
    {entries.map((entry) => <ToastItem key={entry.id} entry={entry} onDismiss={onDismiss} />)}
  </div>, document.body);
}
