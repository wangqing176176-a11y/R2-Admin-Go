"use client";

import { useEffect, useRef, useState } from "react";
import Modal, { MODAL_CANCEL_BUTTON_CLASS } from "./Modal";
import ActionButtonContent from "./ActionButtonContent";
import { setLoadingTestMode } from "@/lib/loading-test";

const examples = {
  save: { tab: "保存设置", title: "保存设置", label: "保存修改", busyLabel: "正在保存", detail: "存储连接的配置已修改，等待保存。" },
  revoke: { tab: "退出设备", title: "退出此设备？", label: "确认退出", busyLabel: "正在退出", detail: "所选会话将失效，需要重新登录。当前设备不受影响。" },
  move: { tab: "移动 / 复制", title: "移动到", label: "移动到此", busyLabel: "正在移动", detail: "目标位置：全部文件 / 项目资料" },
};

export default function ActionLoadingPreview({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [example, setExample] = useState<keyof typeof examples>("save");
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = examples[example];
  return <>
    <button type="button" onClick={() => { setLoadingTestMode("off"); setOpen(true); }} className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60">操作加载预览</button>
    <Modal open={open} title={copy.title} busy={busy} busyLabel={copy.busyLabel} onClose={() => { if (!busy) setOpen(false); }} showHeaderClose zIndex={10010} panelClassName="max-w-md"
      footer={<div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} className={MODAL_CANCEL_BUTTON_CLASS} onClick={() => setOpen(false)}>取消</button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => {
          if (busy) return;
          setBusy(true);
          timer.current = setTimeout(() => { setBusy(false); timer.current = null; }, 3000);
        }} className={`inline-flex min-h-9 items-center justify-center rounded-lg px-4 text-sm font-medium text-white disabled:cursor-wait ${example === "revoke" ? "bg-red-600 enabled:hover:bg-red-700" : "bg-blue-600 enabled:hover:bg-blue-700"}`}>
          <ActionButtonContent busy={busy} label={copy.label} busyLabel={copy.busyLabel} />
        </button>
      </div>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-gray-800" aria-label="预览场景">
          {(Object.keys(examples) as (keyof typeof examples)[]).map(key => <button key={key} type="button" aria-pressed={example === key} disabled={busy} onClick={() => setExample(key)} className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium ${example === key ? "bg-white text-blue-600 shadow-sm dark:bg-gray-900 dark:text-blue-300" : "text-slate-500 dark:text-slate-400"}`}>{examples[key].tab}</button>)}
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{copy.detail}</p>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">点击下方操作按钮，模拟 3 秒处理状态。仅供界面预览，不会保存配置、退出设备或移动文件。</p>
      </div>
    </Modal>
  </>;
}
