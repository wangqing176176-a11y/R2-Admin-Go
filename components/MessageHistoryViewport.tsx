"use client";

import { useCallback, useLayoutEffect, useRef, type ReactNode, type RefObject, type UIEventHandler } from "react";

export type MessageReadingPosition = {
  anchorId: string | null;
  offset: number;
  scrollTop: number;
  atBottom: boolean;
};

function snapshot(element: HTMLDivElement): MessageReadingPosition {
  const top = element.getBoundingClientRect().top;
  const rows = Array.from(element.querySelectorAll<HTMLElement>('[id^="message-row-"]'));
  const anchor = rows.find(row => row.getBoundingClientRect().bottom > top);
  return {
    anchorId: anchor?.id ?? null,
    offset: anchor ? anchor.getBoundingClientRect().top - top : 0,
    scrollTop: element.scrollTop,
    atBottom: element.scrollHeight - element.scrollTop - element.clientHeight <= 96,
  };
}

const storageKey = (key: string) => `r2-message-reading-v1:${key}`;
function readPosition(key: string): MessageReadingPosition | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(key)) || "null");
    if (value && Number.isFinite(value.scrollTop) && Number.isFinite(value.offset)
      && typeof value.atBottom === "boolean" && (value.anchorId === null || typeof value.anchorId === "string")) return value;
  } catch {}
}

export default function MessageHistoryViewport({
  listRef, positions, conversationKey, firstUnreadId, jumpToId, loading, active, system, onScroll, onPosition, className, children,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  positions: RefObject<Map<string, MessageReadingPosition>>;
  conversationKey: string;
  firstUnreadId?: string;
  jumpToId?: string | null;
  loading: boolean;
  active: boolean;
  system: boolean;
  onScroll: UIEventHandler<HTMLDivElement>;
  onPosition: (atBottom: boolean) => void;
  className: string;
  children: ReactNode;
}) {
  const initialized = useRef(false);
  const lastJump = useRef<string | null>(null);
  const preserveJump = useRef(false);
  const restoring = useRef(false);
  const restoreFrame = useRef<number | null>(null);
  const callbacks = useRef({onPosition, onScroll});
  useLayoutEffect(() => { callbacks.current = {onPosition, onScroll}; });

  const capture = useCallback((element: HTMLDivElement) => {
    if (element.clientHeight && element.querySelector('[id^="message-row-"]')) {
      const position = snapshot(element);
      // Near the bottom, keep the quoted row in view instead of snapping to the latest message.
      if (preserveJump.current) position.atBottom = element.scrollHeight - element.scrollTop - element.clientHeight <= 1;
      positions.current.set(conversationKey, position);
      try { sessionStorage.setItem(storageKey(conversationKey), JSON.stringify(position)); } catch {}
    }
  }, [positions, conversationKey]);

  const attach = useCallback((element: HTMLDivElement | null) => {
    if (listRef.current) capture(listRef.current);
    listRef.current = element;
    initialized.current = false;
    preserveJump.current = false;
  }, [capture, listRef]);

  const restore = useCallback((element: HTMLDivElement, saved: MessageReadingPosition) => {
    if (saved.atBottom) element.scrollTop = element.scrollHeight;
    else {
      const anchor = saved.anchorId ? Array.from(element.querySelectorAll<HTMLElement>('[id^="message-row-"]')).find(row => row.id === saved.anchorId) : null;
      element.scrollTop = anchor
        ? element.scrollTop + anchor.getBoundingClientRect().top - element.getBoundingClientRect().top - saved.offset
        : saved.scrollTop;
    }
  }, []);

  useLayoutEffect(() => {
    const element = listRef.current;
    if (!jumpToId) lastJump.current = null;
    if (!element || !active || !element.clientHeight || loading) return;
    if (system) {
      if (!initialized.current) element.scrollTop = 0;
      initialized.current = true;
      return;
    }
    if (!element.querySelector('[id^="message-row-"]')) return;
    restoring.current = true;
    // Apply an explicit jump once, before capturing the position used by subsequent renders.
    const target = jumpToId && jumpToId !== lastJump.current
      ? document.getElementById(`message-row-${jumpToId}`)
      : null;
    if (target && element.contains(target)) {
      const offset = target.getBoundingClientRect().top - element.getBoundingClientRect().top;
      element.scrollTop += offset - Math.max(0, (element.clientHeight - target.offsetHeight) / 2);
      lastJump.current = jumpToId ?? null;
      preserveJump.current = true;
      initialized.current = true;
    } else if (!initialized.current) {
      const saved = positions.current.get(conversationKey) ?? readPosition(conversationKey);
      const unread = firstUnreadId ? Array.from(element.querySelectorAll<HTMLElement>('[id^="message-row-"]')).find(row => row.id === `message-row-${firstUnreadId}`) : null;
      if (saved && !saved.atBottom) restore(element, saved);
      else if (unread) element.scrollTop += unread.getBoundingClientRect().top - element.getBoundingClientRect().top - 28;
      else element.scrollTop = element.scrollHeight;
      initialized.current = true;
    } else {
      const saved = positions.current.get(conversationKey);
      if (saved) restore(element, saved);
    }
    capture(element);
    callbacks.current.onPosition(snapshot(element).atBottom);
    if (restoreFrame.current !== null) cancelAnimationFrame(restoreFrame.current);
    restoreFrame.current = requestAnimationFrame(() => { restoring.current = false; });
  });

  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element || !active || system) return;
    const observer = new ResizeObserver(() => {
      if (!initialized.current) return;
      const saved = positions.current.get(conversationKey);
      if (saved) {
        restore(element, saved);
        capture(element);
        callbacks.current.onPosition(snapshot(element).atBottom);
      }
    });
    observer.observe(element);
    // Font and attachment rendering may change the content height without resizing the viewport.
    for (const child of Array.from(element.children)) observer.observe(child);
    return () => {
      observer.disconnect();
      if (restoreFrame.current !== null) cancelAnimationFrame(restoreFrame.current);
    };
  }, [active, system, conversationKey, children, capture, listRef, positions, restore]);

  return <div ref={attach} className={className} onScroll={event => {
    if (restoring.current) return;
    preserveJump.current = false;
    if (active && !loading) capture(event.currentTarget);
    callbacks.current.onScroll(event);
  }}>{children}</div>;
}
