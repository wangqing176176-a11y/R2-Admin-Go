import type { CSSProperties, ReactNode } from "react";
import type { AnnouncementBlock, AnnouncementRun } from "@/lib/announcements";

function runs(items: AnnouncementRun[]) {
  return items.map((run, index) => <span key={index} style={{ fontWeight: run.bold ? 700 : undefined, fontStyle: run.italic ? "italic" : undefined, textDecoration: run.underline ? "underline" : undefined, fontSize: run.size ? `${run.size}px` : undefined, color: run.color === "inherit" ? undefined : run.color }}>{run.text}</span>);
}
export default function AnnouncementBody({ blocks }: { blocks: AnnouncementBlock[] }) {
  const nodes: ReactNode[] = [];
  for (let index = 0; index < blocks.length;) {
    const block = blocks[index];
    const style: CSSProperties = { textAlign: block.align, whiteSpace: "pre-wrap", overflowWrap: "anywhere", minHeight: "1.5em" };
    if (block.list) {
      const start = index, type = block.list;
      const items: ReactNode[] = [];
      while (index < blocks.length && blocks[index].list === type) {
        const current = blocks[index];
        items.push(<li key={index} style={{ ...style, textAlign: current.align }}>{runs(current.runs)}</li>); index++;
      }
      nodes.push(type === "bullet" ? <ul key={start} className="my-3 list-disc space-y-1 pl-6">{items}</ul> : <ol key={start} className="my-3 list-decimal space-y-1 pl-6">{items}</ol>);
    } else { nodes.push(<p key={index} className="my-2" style={style}>{runs(block.runs)}</p>); index++; }
  }
  return <div className="text-[16px] leading-relaxed text-slate-700 dark:text-slate-200">{nodes}</div>;
}
