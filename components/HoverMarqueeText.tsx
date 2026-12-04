"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./HoverMarqueeText.module.css";

type HoverMarqueeTextProps = {
  children: ReactNode;
  className?: string;
  title?: string;
};

export default function HoverMarqueeText({ children, className = "", title }: HoverMarqueeTextProps) {
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const fallbackTitle = title ?? (typeof children === "string" ? children : undefined);

  useLayoutEffect(() => {
    const measure = () => {
      const wrapper = wrapperRef.current;
      const track = trackRef.current;
      if (!wrapper || !track) return;
      const shift = Math.max(0, track.scrollWidth - wrapper.clientWidth);
      const overflow = shift > 1;
      if (overflow) wrapper.dataset.overflow = "true";
      else delete wrapper.dataset.overflow;
      track.style.setProperty("--marquee-shift", `${-shift}px`);
      track.style.setProperty("--marquee-duration", `${Math.max(2.6, Math.min(8, 2 + shift / 32))}s`);
      if (fallbackTitle && overflow) wrapper.title = fallbackTitle;
      else if (!title) wrapper.removeAttribute("title");
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (wrapperRef.current) observer?.observe(wrapperRef.current);
    if (trackRef.current) observer?.observe(trackRef.current);
    return () => observer?.disconnect();
  }, [children, fallbackTitle, title]);

  return (
    <span
      ref={wrapperRef}
      className={`${styles.wrapper} ${className}`}
      title={title}
    >
      <span ref={trackRef} className={styles.track}>{children}</span>
    </span>
  );
}
