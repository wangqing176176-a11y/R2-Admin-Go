"use client";

import { X } from "lucide-react";
import { useI18n } from "./I18nProvider";

export default function InlineErrorNotice({ message, onClose, id, className = "" }: {
  message: string;
  onClose?: () => void;
  id?: string;
  className?: string;
}) {
  const { t } = useI18n();
  return <div id={id} role="alert" className={`flex items-center gap-2 rounded-lg bg-red-50 py-2 pr-2 pl-3 text-xs leading-relaxed text-red-700 dark:bg-red-950/40 dark:text-red-300 ${className}`}>
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{message}</span>
    {onClose && <button type="button" onClick={onClose} aria-label={t("common.close")} className="r2-account-action r2-account-action-danger inline-flex size-6 shrink-0 items-center justify-center rounded-md text-red-600 dark:text-red-300"><X aria-hidden="true" className="size-3.5" /></button>}
  </div>;
}
