"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, List, ListOrdered, Redo2, RemoveFormatting, Underline, Undo2 } from "lucide-react";
import { ANNOUNCEMENT_COLORS, ANNOUNCEMENT_SIZES, announcementText, type AnnouncementBlock, type AnnouncementRun } from "@/lib/announcements";
import { useAnnouncementI18n } from "./useAnnouncementApi";
import AnnouncementSelect from "./AnnouncementSelect";

const fontSizes = [12, 14, 16, 18, 24, 32, 32];
function readEditor(root: HTMLElement): AnnouncementBlock[] {
  const blocks: AnnouncementBlock[] = [];
  const readRuns = (node: Node, inherited: Omit<AnnouncementRun, "text"> = {}): AnnouncementRun[] => {
    if (node.nodeType === Node.TEXT_NODE) return [{ ...inherited, text: node.textContent || "" }];
    if (!(node instanceof HTMLElement)) return [];
    if (node.tagName === "BR") return [{ ...inherited, text: "\n" }];
    const marks = { ...inherited };
    if (["B", "STRONG"].includes(node.tagName) || Number(node.style.fontWeight) >= 600 || node.style.fontWeight === "bold") marks.bold = true;
    if (["normal", "400"].includes(node.style.fontWeight)) marks.bold = false;
    if (["I", "EM"].includes(node.tagName) || node.style.fontStyle === "italic") marks.italic = true;
    if (node.style.fontStyle === "normal") marks.italic = false;
    if (node.tagName === "U" || node.style.textDecoration.includes("underline")) marks.underline = true;
    if (node.style.textDecoration === "none") marks.underline = false;
    const size = node.tagName === "FONT" ? fontSizes[Number(node.getAttribute("size")) - 1] : Number.parseInt(node.style.fontSize, 10);
    if ((ANNOUNCEMENT_SIZES as readonly number[]).includes(size)) marks.size = size;
    let color = node.getAttribute("color") || node.style.color;
    const rgb = color?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
    if (rgb) color = "#" + rgb.slice(1).map((part) => Number(part).toString(16).padStart(2, "0")).join("");
    if ((ANNOUNCEMENT_COLORS as readonly string[]).includes(color)) marks.color = color;
    else if (color === "#334155" || color === "#e2e8f0") marks.color = "inherit";
    return Array.from(node.childNodes).flatMap((child) => readRuns(child, marks));
  };
  const append = (node: Node, list?: "bullet" | "number") => {
    const element = node instanceof HTMLElement ? node : null;
    const rawAlign = element?.style.textAlign;
    blocks.push({ align: rawAlign === "center" || rawAlign === "right" ? rawAlign : "left", ...(list ? { list } : {}), runs: readRuns(node) });
  };
  let inline: Node[] = [];
  const flush = () => {
    if (!inline.length) return;
    blocks.push({ align: "left", runs: inline.flatMap((node) => readRuns(node)) }); inline = [];
  };
  const walk = (node: Node) => {
    if (node instanceof HTMLElement && ["UL", "OL"].includes(node.tagName)) {
      flush();
      for (const child of Array.from(node.children)) append(child, node.tagName === "UL" ? "bullet" : "number");
    } else if (node instanceof HTMLElement && ["DIV", "P"].includes(node.tagName)) {
      flush();
      if (Array.from(node.children).some((child) => ["DIV", "P", "UL", "OL"].includes(child.tagName))) {
        for (const child of Array.from(node.childNodes)) walk(child);
      } else append(node);
    } else inline.push(node);
  };
  for (const node of Array.from(root.childNodes)) walk(node);
  flush();
  return blocks.length ? blocks : [{ align: "left", runs: [{ text: "" }] }];
}

// Build DOM nodes from the restricted document model. HTML is never inserted
// from an announcement or the clipboard, including when editing saved content.
function writeEditor(root: HTMLElement, blocks: AnnouncementBlock[]) {
  root.replaceChildren();
  let list: HTMLElement | null = null;
  for (const block of blocks) {
    if (!block.list) list = null;
    const tag = block.list === "bullet" ? "UL" : "OL";
    if (block.list && (list as HTMLElement | null)?.tagName !== tag) { list = document.createElement(tag); root.append(list); }
    const paragraph = document.createElement(block.list ? "li" : "p");
    paragraph.style.textAlign = block.align;
    for (const run of block.runs) {
      const span = document.createElement("span");
      span.textContent = run.text;
      if (run.bold) span.style.fontWeight = "700";
      if (run.italic) span.style.fontStyle = "italic";
      if (run.underline) span.style.textDecoration = "underline";
      if (run.size) span.style.fontSize = `${run.size}px`;
      if (run.color) span.style.color = run.color;
      paragraph.append(span);
    }
    if (!paragraph.textContent) paragraph.append(document.createElement("br"));
    (block.list ? list! : root).append(paragraph);
  }
}

export default function AnnouncementEditor({ blocks, documentKey, onChange, disabled }: { blocks: AnnouncementBlock[]; documentKey: string; onChange: (blocks: AnnouncementBlock[]) => void; disabled?: boolean }) {
  const { a } = useAnnouncementI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<Range | null>(null);
  const initialRef = useRef(blocks);
  const [size, setSize] = useState(16);
  const [color, setColor] = useState("inherit");
  useLayoutEffect(() => { initialRef.current = blocks; }, [blocks]);
  useLayoutEffect(() => {
    if (rootRef.current) writeEditor(rootRef.current, initialRef.current);
    rangeRef.current = null;
  }, [documentKey]);
  const remember = () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && rootRef.current?.contains(selection.anchorNode) && rootRef.current.contains(selection.focusNode)) rangeRef.current = selection.getRangeAt(0).cloneRange();
  };
  const command = (name: string, value?: string) => {
    const root = rootRef.current;
    if (!root || disabled) return;
    root.focus();
    if (rangeRef.current && root.contains(rangeRef.current.commonAncestorContainer)) {
      const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(rangeRef.current);
    }
    document.execCommand(name, false, value);
    if (name === "fontSize") for (const element of root.querySelectorAll<HTMLElement>("font[size]")) {
      const size = fontSizes[Number(element.getAttribute("size")) - 1];
      if (size) element.style.fontSize = `${size}px`;
    }
    remember(); onChange(readEditor(root));
  };
  const tools = [
    ["bold", "bold", Bold], ["italic", "italic", Italic], ["underline", "underline", Underline],
    ["left", "justifyLeft", AlignLeft], ["center", "justifyCenter", AlignCenter], ["right", "justifyRight", AlignRight],
    ["bullets", "insertUnorderedList", List], ["numbers", "insertOrderedList", ListOrdered], ["clearFormat", "removeFormat", RemoveFormatting],
    ["undo", "undo", Undo2], ["redo", "redo", Redo2],
  ] as const;
  return <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/10 dark:border-gray-700 dark:bg-gray-950">
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50/80 p-2 md:flex-nowrap md:gap-0.5 md:overflow-x-auto dark:border-gray-800 dark:bg-gray-900" role="toolbar" aria-label={a("body")}>
      {tools.map(([label, action, Icon]) => <button key={action} type="button" disabled={disabled} aria-label={a(label)} title={a(label)} onMouseDown={(event) => { event.preventDefault(); remember(); }} onClick={() => command(action)} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-600 transition-colors hover:bg-blue-100 hover:text-blue-700 disabled:opacity-40 md:h-7 md:w-7 dark:text-gray-300 dark:hover:bg-blue-950 dark:hover:text-blue-300"><Icon className="h-4 w-4" /></button>)}
      <div className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 text-xs text-gray-500 md:gap-1"><span className="shrink-0">{a("size")}</span><AnnouncementSelect label={a("size")} disabled={disabled} value={size} onInteract={remember} restoreFocus={false} onChange={(value) => { setSize(value); command("fontSize", String(ANNOUNCEMENT_SIZES.indexOf(value as typeof ANNOUNCEMENT_SIZES[number]) + 1)); }} className="!h-8 !w-[4.5rem] !px-2 !text-xs" options={ANNOUNCEMENT_SIZES.map((value) => ({ value, label: `${value}px` }))} /></div>
      <AnnouncementSelect label={a("color")} disabled={disabled} value={color} onInteract={remember} restoreFocus={false} onChange={(value) => { setColor(value); command("foreColor", value === "inherit" ? (document.documentElement.classList.contains("dark") ? "#e2e8f0" : "#334155") : value); }} className="!h-8 !w-24 shrink-0 !px-2 !text-xs" options={ANNOUNCEMENT_COLORS.map((value, index) => ({ value, color: value, label: a(["colorDefault", "colorBlue", "colorRed", "colorGreen", "colorOrange", "colorPurple"][index]) }))} />
    </div>
    <div key={documentKey} ref={rootRef} role="textbox" aria-label={a("body")} aria-multiline="true" aria-disabled={disabled} contentEditable={!disabled} suppressContentEditableWarning data-placeholder={a("bodyPlaceholder")}
      onInput={() => { if (rootRef.current) onChange(readEditor(rootRef.current)); remember(); }} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onDrop={(event) => event.preventDefault()}
      onPaste={(event) => { event.preventDefault(); remember(); const text = event.clipboardData.getData("text/plain").slice(0, 20000); command("insertText", text); }}
      className="min-h-64 flex-1 whitespace-pre-wrap break-words px-4 py-3 text-base leading-relaxed text-slate-700 outline-none empty:before:pointer-events-none empty:before:text-gray-400 empty:before:content-[attr(data-placeholder)] [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 dark:text-slate-200" />
    <div className="shrink-0 border-t border-gray-100 px-3 py-1.5 text-right text-[11px] tabular-nums text-gray-400 dark:border-gray-800">{a("characters", { count: announcementText({ title: "", blocks }).length })}</div>
  </div>;
}
