"use client";

import type { MouseEventHandler, ReactNode } from "react";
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
  onContextMenu: MouseEventHandler<HTMLDivElement>;
  highlighted: boolean;
  time: string;
  dateTimeLabel: string;
  children: ReactNode;
};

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
          <div data-own={own} onContextMenu={onContextMenu} title={`${details}\n${tx("右键打开消息操作")}`}
            className={`min-w-0 rounded-2xl px-3.5 py-2 text-sm leading-5 [overflow-wrap:anywhere] ${highlighted ? "r2-message-quote-highlight" : ""} ${own
              ? "rounded-tr-[5px] bg-blue-600 text-white"
              : "rounded-tl-[5px] bg-white text-gray-900 ring-1 ring-inset ring-gray-200/70 dark:bg-gray-800 dark:text-gray-100 dark:ring-white/5"}`}>
            {children}
          </div>
          <span title={details} className="mb-0.5 inline-flex shrink-0 select-none items-center gap-1 text-[11px] leading-4 tabular-nums text-gray-500 dark:text-gray-400">
            <time dateTime={message.createdAt} title={details} aria-label={dateTimeLabel}>{time}</time>
            {own && <span title={details} className="inline-flex"><StatusIcon role="img" aria-label={status} className={`h-4 w-4 ${color ?? ""}`} strokeWidth={2.25} /></span>}
          </span>
        </div>
      </div>
    </div>
  );
}
