"use client";
import { useEffect, useRef, useState } from "react";
import type { Announcement, AnnouncementFetcher } from "@/lib/announcements";
import AnnouncementDialog from "./AnnouncementDialog";
import { useAnnouncementApi } from "./useAnnouncementApi";

const storageKey = (teamId: string, userId: string, item: Announcement) => `r2-announcement:${teamId}:${userId}:${item.id}`;
const storageVersion = (sessionId: string, item: Announcement) => `${sessionId}:${item.revision}`;
export default function LoginAnnouncements({ userId, teamId, fetcher }: { userId: string; teamId: string; fetcher: AnnouncementFetcher }) {
  const api = useAnnouncementApi(fetcher);
  const [queue, setQueue] = useState<Announcement[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const completing = useRef(false);
  const current = queue[0];
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    void api<{ announcements: Announcement[]; sessionId: string }>(`?timeZone=${encodeURIComponent(zone)}`, { signal: controller.signal }).then((data) => {
      if (!active) return;
      const notices = data.announcements.filter((item) => {
        if (item.config.frequency !== "login" || data.sessionId === "current") return true;
        try { return localStorage.getItem(storageKey(teamId, userId, item)) !== storageVersion(data.sessionId, item); } catch { return true; }
      });
      setSessionId(data.sessionId); setQueue(notices); setTotal(notices.length);
    }).catch(() => { /* Announcements must not prevent login when storage/network is unavailable. */ });
    return () => { active = false; controller.abort(); };
  }, [api, teamId, userId]);
  useEffect(() => {
    if (!current) return;
    void api("", { method: "POST", body: JSON.stringify({ action: "seen", id: current.id, revision: current.revision }) }).catch(() => {});
  }, [api, current]);
  if (!current) return null;
  const complete = async (acknowledge: boolean) => {
    if (completing.current || (current.config.requireAcknowledgement && !acknowledge)) return;
    completing.current = true; setBusy(true); setError("");
    try {
      if (acknowledge) await api("", { method: "POST", body: JSON.stringify({ action: "acknowledge", id: current.id, revision: current.revision }) });
      if (current.config.frequency === "login" && sessionId !== "current") {
        try { localStorage.setItem(storageKey(teamId, userId, current), storageVersion(sessionId, current)); } catch { /* In-memory queue still advances when storage is unavailable. */ }
      }
      setQueue((items) => items.filter((item) => item.id !== current.id));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "ann.error.request";
      if (message === "ann.error.changed") setQueue((items) => items.filter((item) => item.id !== current.id));
      else setError(message);
    } finally { completing.current = false; setBusy(false); }
  };
  return <AnnouncementDialog key={`${current.id}:${current.revision}`} announcement={current} position={{ current: total - queue.length + 1, total }} busy={busy} error={error} onComplete={(acknowledge) => void complete(acknowledge)} />;
}
