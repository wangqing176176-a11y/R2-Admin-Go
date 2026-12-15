"use client";

import { useId, useState, type ReactNode } from "react";
import { CalendarClock, ChevronDown, Dices, Download, Eye, EyeOff, FileDown, Info, LockKeyhole, SlidersHorizontal } from "lucide-react";
import { useI18n } from "./I18nProvider";
import AnnouncementSelect from "./announcements/AnnouncementSelect";
import type { ShareSettings } from "@/lib/share-settings";

export const SHARE_ACTION_CLASS = "inline-flex items-center gap-1.5 text-xs font-normal text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-300";

export const accessLabels = { preview: "仅可预览", both: "预览和下载", download: "仅可下载" };
const accessIcons = { preview: Eye, both: FileDown, download: Download };
const visibility = [
  ["showSharer", "显示分享人"],
  ["showTeam", "显示所属团队"],
  ["showCreatedAt", "显示分享时间"],
] as const;

const input = "h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white text-[13px] text-slate-800 outline-none transition-colors placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:hover:border-gray-500";
export const SHARE_LABEL_CLASS = "text-[13px] font-medium text-slate-700 dark:text-slate-200";
const iconButton = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-blue-50 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-gray-800";

function Toggle({ title, checked, onChange }: { title: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-label={title} aria-checked={checked} onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${checked ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"}`}>
      <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-4" : ""}`} />
    </button>
  );
}

type Days = 0 | 1 | 7 | 30;
type Props = {
  settings: ShareSettings;
  onChange: (settings: ShareSettings) => void;
  note: string;
  onNote: (text: string) => void;
  previewUnavailable?: boolean;
  linkContent?: ReactNode;
  qrContent?: ReactNode;
  passcode: string;
  onPasscode: (value: string) => void;
  protectedLink: boolean;
  onProtect: (enabled: boolean) => void;
} & (
  | { edit?: false; days: Days; onDays: (days: Days) => void }
  | { edit: true; days: Days | null; onDays: (days: Days | null) => void; hasExistingPasscode: boolean }
);

export default function ShareOptions(props: Props) {
  const { settings, onChange, note, onNote, previewUnavailable, passcode, onPasscode, protectedLink } = props;
  const { t, tx } = useI18n();
  const [visible, setVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  const AccessIcon = accessIcons[settings.access];
  const passcodeLabel = props.edit && props.hasExistingPasscode ? tx("更换提取码") : t("share.passcode");

  function generatePasscode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    onPasscode(Array.from(bytes, byte => alphabet[byte % alphabet.length]).join(""));
    setVisible(true);
  }

  const passcodeControl = (
    <div className={props.edit ? "" : "py-4"}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <span className={`${SHARE_LABEL_CLASS} flex items-center gap-2.5`}>{!props.edit && <LockKeyhole aria-hidden className="h-4 w-4 text-slate-500" />}{t("share.passcode")}</span>
        <Toggle title={t("share.passcode")} checked={protectedLink} onChange={enabled => {
          props.onProtect(enabled);
          setVisible(false);
          if (!enabled) onPasscode("");
        }} />
      </div>
      <div className={`relative ${props.edit ? "mt-2" : "mt-3"}`}>
        <input aria-label={passcodeLabel} autoComplete="new-password" type={visible ? "text" : "password"}
          disabled={!protectedLink} maxLength={16} value={protectedLink ? passcode : ""} onChange={event => onPasscode(event.target.value)}
          className={`${input} pl-3 pr-20 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:placeholder:text-slate-400 dark:disabled:border-gray-700 dark:disabled:bg-gray-900`}
          placeholder={tx(!protectedLink ? "提取码保护已关闭，无需提取码" : props.edit && props.hasExistingPasscode ? "留空保留原提取码" : "4–16 位字母或数字")}
          title={!protectedLink ? tx("提取码保护已关闭，无需提取码") : undefined} />
        <div className="absolute inset-y-0 right-1 flex items-center">
          <button type="button" disabled={!protectedLink} className={`${iconButton} disabled:pointer-events-none disabled:opacity-40`} onClick={() => setVisible(v => !v)}
            title={tx(visible ? "隐藏提取码" : "显示提取码")} aria-label={tx(visible ? "隐藏提取码" : "显示提取码")}>
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button type="button" disabled={!protectedLink} className={`${iconButton} disabled:pointer-events-none disabled:opacity-40`} onClick={generatePasscode} aria-label={tx("随机生成提取码")} title={tx("随机生成提取码")}>
            <Dices className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="divide-y divide-slate-100 dark:divide-gray-800">
      <div className={`pb-5 ${props.qrContent ? "grid items-stretch gap-4 sm:grid-cols-[192px_minmax(0,1fr)]" : ""}`}>
        {props.qrContent}
        <div className="flex min-w-0 flex-col justify-between gap-4">
          {props.linkContent}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <div className={`${SHARE_LABEL_CLASS} mb-2`}>{tx("访问权限")}</div>
              <AnnouncementSelect label={tx("访问权限")} value={settings.access}
                leadingIcon={<AccessIcon className="h-4 w-4" />}
                options={Object.entries(accessLabels).map(([value, text]) => ({ value: value as ShareSettings["access"], label: tx(text) }))}
                onChange={access => onChange({ ...settings, access })} />
            </div>
            <div className="min-w-0">
              <div className={`${SHARE_LABEL_CLASS} mb-2`}>{props.edit ? tx("延长有效期") : t("share.validity")}</div>
              <AnnouncementSelect<string | number> label={props.edit ? tx("延长有效期") : t("share.validity")} value={props.days ?? ""}
                leadingIcon={<CalendarClock className="h-4 w-4" />}
                options={[
                  ...(props.edit ? [{ value: "", label: tx("保持不变") }] : []),
                  { value: 1, label: props.edit ? tx("+1天") : t("share.oneDay") },
                  { value: 7, label: props.edit ? tx("+7天") : t("share.sevenDays") },
                  { value: 30, label: props.edit ? tx("+30天") : t("share.thirtyDays") },
                  { value: 0, label: t("share.forever") },
                ]}
                onChange={value => {
                  if (props.edit && value === "") props.onDays(null);
                  else props.onDays(Number(value) as Days);
                }} />
            </div>
          </div>
          {settings.access === "preview" && (
            <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              {tx(previewUnavailable ? "当前文件不支持在线预览，请更换权限" : "预览仍需传输内容，无法阻止截图或另存。")}
            </p>
          )}
          {props.edit && passcodeControl}
        </div>
      </div>
      {!props.edit && passcodeControl}
      <div>
        <button type="button" aria-expanded={settingsOpen} aria-controls={settingsId} onClick={() => setSettingsOpen(open => !open)}
          className={`${SHARE_LABEL_CLASS} group/share-settings flex min-h-6 w-full items-center gap-2.5 rounded-sm pt-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}>
          <SlidersHorizontal aria-hidden className="h-4 w-4 text-slate-500" />
          {tx("分享页设置")}
          <span className={`${SHARE_ACTION_CLASS} ml-auto shrink-0 group-hover/share-settings:text-blue-600 dark:group-hover/share-settings:text-blue-300`}>
            {tx(settingsOpen ? "收起详情" : "展开详情")}
            <ChevronDown aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 motion-reduce:transition-none ${settingsOpen ? "rotate-180" : ""}`} />
          </span>
        </button>
        <div id={settingsId} aria-hidden={!settingsOpen} inert={!settingsOpen}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${settingsOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="min-h-0 overflow-hidden">
            <div className="mt-3 rounded-xl bg-slate-50 px-4 py-2 text-[13px] text-slate-700 dark:bg-gray-950/60 dark:text-slate-300">
              {visibility.map(([key, text]) => (
                <div key={key} className="flex min-h-10 items-center justify-between gap-3">
                  {tx(text)}
                  <Toggle title={tx(text)} checked={settings[key]} onChange={checked => onChange({ ...settings, [key]: checked })} />
                </div>
              ))}
              <div className="mt-2 border-t border-slate-200/70 pb-2 pt-3 dark:border-gray-800">
                <div className="mb-2 flex items-center justify-between gap-3">
                  {t("share.note")}
                  <span className="text-xs tabular-nums text-slate-500">{note.length}/120</span>
                </div>
                <input value={note} maxLength={120} aria-label={t("share.note")} onChange={event => {
                  onNote(event.target.value);
                  if (!event.target.value.trim() && settings.showNote) onChange({ ...settings, showNote: false });
                }} className={`${input} px-3`} placeholder={t("share.notePlaceholder")} />
                {note.trim() && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    {tx("向访客显示备注")}
                    <Toggle title={tx("向访客显示备注")} checked={settings.showNote} onChange={showNote => onChange({ ...settings, showNote })} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
