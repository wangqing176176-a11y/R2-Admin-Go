"use client";

import { useEffect, useRef, type RefObject } from "react";
import { RefreshCw } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";

type FileListLoadMoreProps = {
  scrollRef: RefObject<HTMLDivElement | null>;
  visibleCount: number;
  total: number;
  hasMore: boolean;
  loading?: boolean;
  error?: string | null;
  scopeLabel?: string;
  onLoadMore: () => void;
};

export default function FileListLoadMore({ scrollRef, visibleCount, total, hasMore, loading = false, error, scopeLabel, onLoadMore }: FileListLoadMoreProps) {
  const { t } = useI18n();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scope = scopeLabel ?? "";

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root || !hasMore || loading || error || typeof IntersectionObserver === "undefined") return;
    // Reobserve after each batch so a tall viewport keeps filling until it can scroll.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      onLoadMore();
    }, { root, rootMargin: "0px 0px 240px 0px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [scrollRef, visibleCount, total, hasMore, loading, error, onLoadMore]);

  return (
    <div
      ref={sentinelRef}
      className="mt-auto flex min-h-12 shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-3 text-xs text-gray-400 dark:text-gray-500"
    >
      <span role="status" className="inline-flex items-center gap-1.5">
        {loading ? <><RefreshCw aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />{t("list.loadingMore", { scope })}</> : error ? t("list.loadError", { scope: scope || t("delete.file") }) : hasMore ? t("list.visible", { count: visibleCount, scope }) : t("list.complete", { count: total, scope })}
      </span>
      {hasMore && !loading ? (
        <button
          type="button"
          title={error || undefined}
          onClick={(event) => {
            event.stopPropagation();
            onLoadMore();
          }}
          className="rounded px-1 py-0.5 text-blue-600 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300 dark:hover:bg-blue-950/40"
        >
          {error ? t("common.retry") : t("list.loadMore", { scope })}
        </button>
      ) : null}
    </div>
  );
}
