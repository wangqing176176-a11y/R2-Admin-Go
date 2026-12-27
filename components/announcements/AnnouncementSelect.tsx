"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import HoverMarqueeText from "../HoverMarqueeText";

type Option<T> = { value: T; label: string; color?: string };
type Props<T extends string | number> = {
  options: readonly Option<T>[]; label: string;
  disabled?: boolean; className?: string; onInteract?: () => void; restoreFocus?: boolean; leadingIcon?: ReactNode; accountCenterStyle?: boolean;
} & (
  | { multiple?: false; value: T; placeholder?: string; onChange: (value: T) => void }
  | { multiple: true; value: readonly T[]; summary: string; onToggle: (value: T) => void }
);

export default function AnnouncementSelect<T extends string | number>(props: Props<T>) {
  const { options, label, disabled, className = "", onInteract, restoreFocus = true, leadingIcon, accountCenterStyle = false } = props;
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef({ text: "", at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({});
  const isSelected = (option: Option<T>) => props.multiple ? props.value.includes(option.value) : option.value === props.value;
  const selected = props.multiple ? undefined : options.find(isSelected) ?? (props.placeholder == null ? options[0] : undefined);
  const displayValue = props.multiple ? props.summary : selected?.label ?? props.placeholder ?? "";
  const desiredHeight = Math.min(280, options.length * 40 + 10);
  const visible = open && !disabled;
  const measure = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect(), viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? innerWidth, height = viewport?.height ?? innerHeight;
    const below = top + height - rect.bottom - 16, above = rect.top - top - 16;
    const placeBelow = below >= desiredHeight || below >= above;
    const menuWidth = Math.min(Math.max(rect.width, 120), width - 24);
    setPosition({ position: "fixed", zIndex: 1000, width: menuWidth, left: Math.max(left + 12, Math.min(rect.left, left + width - menuWidth - 12)), maxHeight: Math.max(36, Math.min(desiredHeight, placeBelow ? below : above)), ...(placeBelow ? { top: rect.bottom + 6 } : { bottom: innerHeight - rect.top + 6 }) });
  };
  const show = () => {
    if (disabled || triggerRef.current?.matches(":disabled") || !options.length) return;
    onInteract?.(); measure(); setActive(Math.max(0, options.findIndex(isSelected))); setOpen(true);
  };
  const close = (focus = false) => { setOpen(false); if (focus) triggerRef.current?.focus({ preventScroll: true }); };
  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    if (props.multiple) {
      setActive(index);
      props.onToggle(option.value);
      return;
    }
    close(restoreFocus); props.onChange(option.value);
  };
  useEffect(() => {
    if (!visible) return;
    const dismiss = (event: Event) => {
      if (!triggerRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) setOpen(false);
    };
    // Portal menus stay aligned inside the settings scroller and are not clipped
    // by the editor's rounded frame.
    const reposition = () => {
      const trigger = triggerRef.current;
      if (!trigger || trigger.matches(":disabled")) { setOpen(false); return; }
      const rect = trigger.getBoundingClientRect(), viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? innerWidth, height = viewport?.height ?? innerHeight;
      const below = top + height - rect.bottom - 16, above = rect.top - top - 16;
      const placeBelow = below >= desiredHeight || below >= above;
      const menuWidth = Math.min(Math.max(rect.width, 120), width - 24);
      setPosition({ position: "fixed", zIndex: 1000, width: menuWidth, left: Math.max(left + 12, Math.min(rect.left, left + width - menuWidth - 12)), maxHeight: Math.max(36, Math.min(desiredHeight, placeBelow ? below : above)), ...(placeBelow ? { top: rect.bottom + 6 } : { bottom: innerHeight - rect.top + 6 }) });
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("scroll", reposition);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true); document.removeEventListener("focusin", dismiss);
      window.removeEventListener("resize", reposition); window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition); window.visualViewport?.removeEventListener("scroll", reposition);
    };
  }, [visible, desiredHeight]);
  useEffect(() => { if (visible) panelRef.current?.querySelector<HTMLElement>(`[data-option-index="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active, visible]);
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Tab") { close(); return; }
    if (event.key === "Escape" && visible) { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (["Enter", " "].includes(event.key)) { event.preventDefault(); if (visible) choose(active); else show(); return; }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!visible) { show(); return; }
      setActive((index) => event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now(); searchRef.current = { text: (now - searchRef.current.at < 700 ? searchRef.current.text : "") + event.key.toLocaleLowerCase(), at: now };
      const index = options.findIndex((option) => option.label.toLocaleLowerCase().startsWith(searchRef.current.text));
      if (index >= 0) { event.preventDefault(); if (!visible) show(); setActive(index); }
    }
  };
  return <>
    <button ref={triggerRef} type="button" role="combobox" aria-label={label} title={label} aria-haspopup="listbox" aria-expanded={visible} aria-controls={visible ? id : undefined} aria-activedescendant={visible ? `${id}-${active}` : undefined} disabled={disabled} onPointerDown={onInteract} onKeyDown={keyDown} onClick={() => visible ? close() : show()}
      className={`inline-flex h-10 min-w-0 w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 text-left text-sm text-gray-800 outline-none transition-colors focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 ${accountCenterStyle ? "r2-account-action" : "hover:border-blue-300 dark:hover:border-blue-700"} ${className}`}>
      {leadingIcon ? <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center text-slate-500 dark:text-slate-400">{leadingIcon}</span> : null}
      {selected?.color ? <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-black/10 dark:border-white/10" style={{ background: selected.color === "inherit" ? "#64748b" : selected.color }} /> : null}
      <HoverMarqueeText className={`min-w-0 flex-1 ${!props.multiple && !selected ? "text-slate-500 dark:text-slate-400" : ""}`}>{displayValue}</HoverMarqueeText>
      <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${visible ? "rotate-180" : ""}`} />
    </button>
    {visible && typeof document !== "undefined" ? createPortal(<div id={id} ref={panelRef} role="listbox" aria-multiselectable={props.multiple} aria-label={label} style={position} className="r2-scrollbar overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white p-1 shadow-xl shadow-gray-900/15 dark:border-gray-700 dark:bg-gray-900 dark:shadow-black/40">
      {options.map((option, index) => {
        const checked = isSelected(option);
        return <button id={`${id}-${index}`} data-option-index={index} key={option.value} type="button" role="option" aria-selected={checked}
          tabIndex={-1} onPointerDown={(event) => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => choose(index)}
          className={`flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${props.multiple ? "" : "sm:min-h-8"} ${accountCenterStyle ? `r2-account-action text-gray-700 dark:text-gray-200 ${index === active ? "bg-slate-100 dark:bg-gray-800" : ""}` : index === active ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-200" : "text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"}`}>
          {props.multiple && (
            <span aria-hidden="true" className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 dark:border-slate-500"}`}>
              {checked && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
          )}
          {option.color && <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-black/10 dark:border-white/10" style={{ background: option.color === "inherit" ? "#64748b" : option.color }} />}
          <HoverMarqueeText className="min-w-0 flex-1 max-sm:whitespace-normal! max-sm:[overflow-wrap:anywhere]">{option.label}</HoverMarqueeText>
          {!props.multiple && <span className="inline-flex w-3.5 shrink-0">{checked && <Check aria-hidden="true" className="h-3.5 w-3.5 text-blue-600 dark:text-blue-300" />}</span>}
        </button>;
      })}
    </div>, document.body) : null}
  </>;
}
