"use client";
import { useCallback, useLayoutEffect, useRef } from "react";
import { useI18n } from "../I18nProvider";
import { translateAnnouncement } from "@/lib/announcement-i18n";
import type { AnnouncementFetcher } from "@/lib/announcements";

export function useAnnouncementI18n() {
  const { locale } = useI18n();
  const a = useCallback((key: string, values?: Record<string, string | number>) => translateAnnouncement(locale, key, values), [locale]);
  return { locale, a };
}
export function useAnnouncementApi(fetcher: AnnouncementFetcher) {
  const ref = useRef(fetcher);
  useLayoutEffect(() => { ref.current = fetcher; }, [fetcher]);
  return useCallback(async <T,>(path = "", init: RequestInit = {}): Promise<T> => {
    const response = await ref.current(`/api/announcements${path}`, { ...init, cache: "no-store", headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" && data.error.startsWith("ann.error.") ? data.error : "ann.error.request");
    return data as T;
  }, []);
}
