"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type HTMLAttributes, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

type SlidingTabListProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  activeKey: string | number;
  children: ReactNode;
  indicatorClassName?: string;
  variant?: "pill" | "underline";
};

export default function SlidingTabList({
  activeKey,
  children,
  className = "",
  indicatorClassName = "",
  variant = "pill",
  ...props
}: SlidingTabListProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const positionedRef = useRef(false);

  const positionIndicator = useCallback((requestedActive?: HTMLElement | null) => {
    const root = rootRef.current;
    const indicator = indicatorRef.current;
    const active = requestedActive ?? root?.querySelector<HTMLElement>('[aria-selected="true"], [data-sliding-active="true"]');
    if (!root || !indicator || !active) {
      if (indicator) indicator.style.opacity = "0";
      return;
    }

    // Layout offsets stay in CSS pixels while an ancestor's entrance animation
    // scales its bounding rect. Mixing those units leaves the line displaced.
    let left = 0;
    let top = 0;
    let ancestor: HTMLElement | null = active;
    while (ancestor && ancestor !== root) {
      left += ancestor.offsetLeft;
      top += ancestor.offsetTop;
      ancestor = ancestor.offsetParent as HTMLElement | null;
    }
    const width = active.offsetWidth;
    const height = active.offsetHeight;
    if (variant === "underline") top += height - 2;

    if (!positionedRef.current) indicator.style.transition = "none";
    indicator.style.width = `${width}px`;
    indicator.style.height = variant === "underline" ? "2px" : `${height}px`;
    indicator.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    indicator.style.opacity = "1";
    if (!positionedRef.current) {
      positionedRef.current = true;
      requestAnimationFrame(() => {
        if (indicatorRef.current === indicator) indicator.style.removeProperty("transition");
      });
    }
  }, [variant]);

  const moveIndicatorToPressedTab = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const root = rootRef.current;
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[role="tab"], [data-sliding-active]')
      : null;
    if (root && target && root.contains(target) && !target.matches(':disabled, [aria-disabled="true"]')) positionIndicator(target);
  }, [positionIndicator]);

  useLayoutEffect(() => {
    positionIndicator();
  }, [activeKey, children, positionIndicator]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => positionIndicator());
    observer?.observe(root);
    for (const child of root.children) {
      if (child instanceof HTMLElement && child !== indicatorRef.current) observer?.observe(child);
    }
    const handleResize = () => positionIndicator();
    window.addEventListener("resize", handleResize);
    const mutationObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => positionIndicator());
    mutationObserver?.observe(root, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "data-sliding-active"] });
    return () => {
      observer?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [children, positionIndicator]);

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      {...props}
      onPointerDownCapture={(event) => {
        props.onPointerDownCapture?.(event);
        if (!event.defaultPrevented) moveIndicatorToPressedTab(event);
      }}
    >
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-0 z-0 opacity-0 transition-[transform,width,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          variant === "underline" ? "rounded-full" : "rounded-md"
        } ${indicatorClassName}`}
      />
      {children}
    </div>
  );
}
