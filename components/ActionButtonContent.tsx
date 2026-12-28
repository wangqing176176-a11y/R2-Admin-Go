"use client";

import type { ReactNode } from "react";
import FadeArc from "./loading-ui/FadeArc";
import styles from "./ActionButtonContent.module.css";

/** Keep the normal size; allow the loading label to use the space it needs. */
export default function ActionButtonContent({ busy, label, busyLabel, icon }: {
  busy: boolean;
  label: string;
  busyLabel: string;
  icon?: ReactNode;
}) {
  const progressLabel = busyLabel.replace(/[.…]+$/u, "").trimEnd();
  return <span className={`${styles.root} ${busy ? styles.busy : ""}`}>
    {busy ? <><FadeArc aria-hidden="true" className="size-4" /><span>{progressLabel}</span></> : <>{icon}{label}</>}
  </span>;
}
