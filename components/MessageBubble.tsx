"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, CheckCheck, CircleAlert, Clock3 } from "lucide-react";
import { useI18n } from "./I18nProvider";

export type MessageMeta = {
  id: string;
  createdAt: string;
  isGroup?: boolean;
  readAt?: string | null;
  readByOther?: boolean;
  readByOtherAt?: string | null;
  deliveryState?: "sending" | "sent" | "failed";
};

type Props = {
  message: MessageMeta;
  own: boolean;
  sender: string;
  role?: string;
  onShowMember?: () => void;
  onContextMenu: (x: number, y: number) => void;
  highlighted: boolean;
  time: string;
  dateTimeLabel: string;
  children: ReactNode;
};

function MessagePressArea({ onContextMenu, children, ...props }: Pick<Props, "onContextMenu" | "children"> & {
  title: string;
  className: string;
}) {
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const handled = useRef(false);
  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancelPress, []);

  return (
    <div
      {...props}
      onPointerDown={event => {
        cancelPress();
        handled.current = false;
        if (!event.isPrimary || event.pointerType === "mouse") return;
        const { clientX: x, clientY: y } = event;
        const timer = window.setTimeout(() => {
          press.current = null;
          handled.current = true;
          onContextMenu(x, y);
        }, 500);
        press.current = { x, y, timer };
      }}
      onPointerMove={event => {
        const start = press.current;
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancelPress();
      }}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={event => {
        event.preventDefault();
        event.stopPropagation();
        if (handled.current) return;
        handled.current = !!press.current;
        cancelPress();
        onContextMenu(event.clientX, event.clientY);
      }}
      onClickCapture={event => {
        // A long press on a quote or file action must not also activate it on release.
        if (!handled.current || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

function MessageTimestamp({ details, children }: { details: string; children: ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !popup.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const panel = popup.current;
    const left = anchor.left + (anchor.width - panel.offsetWidth) / 2;
    const above = anchor.top - panel.offsetHeight - 6;
    panel.style.left = `${Math.max(8, Math.min(left, window.innerWidth - panel.offsetWidth - 8))}px`;
    panel.style.top = `${above >= 8 ? above : anchor.bottom + 6}px`;

    const close = () => setOpen(false);
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !panel.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, details]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        title={details}
        aria-label={details}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        className="relative mb-0.5 inline-flex shrink-0 touch-manipulation select-none items-center gap-1 rounded text-[11px] leading-4 tabular-nums text-gray-500 after:absolute after:-inset-x-1 after:-inset-y-2 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-300"
      >
        {children}
      </button>
      {open && createPortal(
        <div ref={popup} role="status" className="fixed z-[240] w-max max-w-[calc(100vw-1rem)] whitespace-pre-line rounded-lg bg-gray-900 px-3 py-2 text-xs leading-5 text-white shadow-lg dark:bg-gray-100 dark:text-gray-900">
          {details}
        </div>,
        document.body,
      )}
    </>
  );
}

function receiptFor(message: MessageMeta) {
  if (message.deliveryState === "sending") return { icon: Clock3, label: "正在发送" };
  if (message.deliveryState === "failed") return { icon: CircleAlert, label: "发送失败", color: "text-red-600 dark:text-red-400" };
  if (message.isGroup ? message.readByOther : message.readAt) {
    return { icon: CheckCheck, label: message.isGroup ? "已有群成员阅读" : "已读", color: "text-blue-600 dark:text-blue-400" };
  }
  return { icon: Check, label: message.isGroup ? "已发送" : "已发送，未读" };
}

export default function MessageBubble({
  message, own, sender, role, onShowMember, onContextMenu, highlighted, time, dateTimeLabel, children,
}: Props) {
  const { tx, locale, timeZone } = useI18n();
  const senderLabel = role ? `${sender} · ${role}` : sender;
  const { icon: StatusIcon, label, color } = receiptFor(message);
  const status = own ? tx(label) : "";
  const sentDetails = tx("{time} 发送", { time: dateTimeLabel });
  const readAt = message.isGroup ? message.readByOtherAt : message.readAt;
  const readDate = readAt ? new Date(readAt) : null;
  const readDetails = readDate && Number.isFinite(readDate.getTime())
    ? tx("{time} 已读", { time: new Intl.DateTimeFormat(locale, { timeZone, dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }).format(readDate) })
    : status;
  const details = own ? `${sentDetails}\n${readDetails}` : sentDetails;

  return (
    <div id={`message-row-${message.id}`}
      className={`flex items-start gap-2 ${own ? "flex-row-reverse" : ""}`}>
      {message.isGroup ? <span className="h-8 w-8 shrink-0" aria-hidden="true" /> : <button type="button" disabled={!onShowMember} onClick={onShowMember} title={senderLabel}
        aria-label={onShowMember ? `${tx("查看成员信息")} · ${senderLabel}` : senderLabel}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm transition-transform enabled:hover:scale-105 disabled:cursor-default ${own ? "bg-blue-600" : "bg-gradient-to-br from-blue-500 to-indigo-600"}`}>
        {Array.from(sender)[0]?.toUpperCase()}
      </button>}
      <div className={`flex min-w-0 max-w-[calc(100%_-_2.5rem)] flex-col sm:max-w-[min(76%,44rem)] ${own ? "items-end" : "items-start"}`}>
        {message.isGroup && (
          <button type="button" disabled={!onShowMember} onClick={onShowMember} title={senderLabel}
            aria-label={onShowMember ? `${tx("查看成员信息")} · ${senderLabel}` : senderLabel}
            className={`group/member relative mb-1 flex max-w-full items-start gap-1 text-[11px] font-medium leading-4 text-gray-600 enabled:hover:text-blue-600 disabled:cursor-default dark:text-gray-300 dark:enabled:hover:text-blue-300 ${own ? "-mr-10 pr-10" : "-ml-10 pl-10"}`}>
            <span className={`absolute top-0 flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm transition-transform group-hover/member:scale-105 ${own ? "right-0 bg-blue-600" : "left-0 bg-gradient-to-br from-blue-500 to-indigo-600"}`}>
              {Array.from(sender)[0]?.toUpperCase()}
            </span>
            <span className="truncate">{sender}</span>{role && <span className="shrink-0 font-normal text-gray-500 group-hover/member:text-blue-600 dark:text-gray-400 dark:group-hover/member:text-blue-300">· {role}</span>}
          </button>
        )}
        <div className={`flex max-w-full items-end gap-1.5 sm:gap-2 ${own ? "flex-row-reverse" : ""}`}>
          <MessagePressArea data-own={own} onContextMenu={onContextMenu} title={`${details}\n${tx("右键打开消息操作")}`}
            className={`r2-message-bubble min-w-0 rounded-2xl px-3.5 py-2 text-sm leading-5 [overflow-wrap:anywhere] ${highlighted ? "r2-message-quote-highlight" : ""} ${own
              ? "rounded-tr-[5px] bg-blue-600 text-white"
              : "rounded-tl-[5px] bg-white text-gray-900 ring-1 ring-inset ring-gray-200/70 dark:bg-gray-800 dark:text-gray-100 dark:ring-white/5"}`}>
            {children}
          </MessagePressArea>
          <MessageTimestamp details={details}>
            <time dateTime={message.createdAt} aria-label={dateTimeLabel}>{time}</time>
            {own && <StatusIcon role="img" aria-label={status} className={`h-4 w-4 ${color ?? ""}`} strokeWidth={2.25} />}
          </MessageTimestamp>
        </div>
      </div>
    </div>
  );
}
