"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Smile, X } from "lucide-react";
import { useI18n } from "./I18nProvider";

const Picker = dynamic(() => import("./EmojiMartPicker"), { ssr: false });
const loadData = () => fetch("/emoji/picker.json").then(res => {
  if (!res.ok) throw new Error("Emoji data unavailable");
  return res.json();
});

export default function MessageEmojiPicker({ inputRef, disabled, onSelect, theme }: {
  inputRef: RefObject<HTMLTextAreaElement | null>; disabled: boolean;
  onSelect: (emoji: string, start: number, end: number) => void; theme: "dark" | "light";
}) {
  const { tx, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [i18n, setI18n] = useState<object | null>(null);
  const [data, setData] = useState<object | null>(null);
  const [failed, setFailed] = useState(false);
  const [position, setPosition] = useState({ left: 12, bottom: 56 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selection = useRef({ start: 0, end: 0 });

  useEffect(() => {
    if (!open) return;
    let active = true;
    const language = locale === "zh-CN" ? "zh" : locale;
    Promise.all([loadData(), fetch(`/emoji/${language}.json`).then(res => {
      if (!res.ok) throw new Error("Emoji translation unavailable");
      return res.json();
    })]).then(([emojiData, translations]) => {
      if (active) { setData(emojiData); setI18n(translations); }
    }).catch(() => { if (active) setFailed(true); });
    const update = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) {
        const height = Math.min(520, window.innerHeight * 0.7);
        setPosition({
          left: Math.max(8, Math.min(rect.left, window.innerWidth - 424)),
          bottom: Math.max(8, Math.min(window.innerHeight - rect.top + 8, window.innerHeight - height - 8)),
        });
      }
    };
    update();
    const close = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node) && !buttonRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", update);
    return () => {
      active = false;
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", update);
    };
  }, [open, locale]);

  return <>
    <button ref={buttonRef} type="button" disabled={disabled} title={tx("选择表情")} aria-label={tx("选择表情")}
      aria-expanded={open} aria-haspopup="dialog"
      onPointerDown={event => {
        event.preventDefault();
        const input = inputRef.current;
        if (input) selection.current = { start: input.selectionStart, end: input.selectionEnd };
      }}
      onClick={() => {
        if (!open) {
          const input = inputRef.current;
          if (input) selection.current = { start: input.selectionStart, end: input.selectionEnd };
          setI18n(null); setData(null); setFailed(false);
        }
        setOpen(value => !value);
      }}
      className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-normal text-gray-600 transition-colors hover:text-blue-600 disabled:opacity-40 dark:text-gray-300 dark:hover:text-blue-300">
      <Smile className="h-4 w-4" strokeWidth={1.75} /><span>{tx("表情符号")}</span>
    </button>
    {open && createPortal(<div ref={panelRef} role="dialog" aria-label={tx("选择表情")} style={position}
      className="fixed z-[250] flex h-[min(520px,70dvh)] w-[min(416px,calc(100vw-16px))] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900">
      <div className="flex shrink-0 items-center justify-between px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
        <span>{tx("选择表情")}</span>
        <button type="button" onClick={() => { setOpen(false); buttonRef.current?.focus(); }} title={tx("关闭")} aria-label={tx("关闭")} className="rounded p-1 hover:text-blue-600"><X className="h-4 w-4" /></button>
      </div>
      {failed ? <div className="p-4 text-xs text-gray-500">{tx("表情加载失败，请关闭后重试")}</div> : i18n && data ? <Picker
        data={data} i18n={i18n} theme={theme} onError={() => setFailed(true)}
        onEmojiSelect={(emoji: { native: string }) => {
          onSelect(emoji.native, selection.current.start, selection.current.end);
          selection.current.start += emoji.native.length;
          selection.current.end = selection.current.start;
          setOpen(false);
        }} /> : <div className="p-4 text-xs text-gray-500">{tx("正在加载表情…")}</div>}
      <div className="shrink-0 px-3 py-1 text-[9px] text-gray-400"><a href="https://github.com/jdecked/twemoji" target="_blank" rel="noreferrer">Twemoji</a> · <a href="/emoji/Twemoji-LICENSE-GRAPHICS.txt" target="_blank" rel="noreferrer">CC BY 4.0</a></div>
    </div>, document.body)}
  </>;
}
