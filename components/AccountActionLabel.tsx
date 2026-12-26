"use client";

import { useI18n } from "./I18nProvider";
import HoverMarqueeText from "./HoverMarqueeText";

// These short labels apply only to the narrow account-center buttons.
// Dialog titles and the Chinese button layout keep their existing wording.
const shortLabels = {
  "修改用户名": { en: "Name", ja: "名前", de: "Name", ru: "Имя" },
  "修改密码": { en: "Password", ja: "パスワード", de: "Passwort", ru: "Пароль" },
  "退出登录": { en: "Sign out", ja: "ログアウト", de: "Abmelden", ru: "Выйти" },
  "注销账号": { en: "Delete", ja: "削除", de: "Löschen", ru: "Удалить" },
  "权限审批": { en: "Approvals", ja: "承認", de: "Prüfung", ru: "Заявки" },
  "我的权限": { en: "Permissions", ja: "権限", de: "Rechte", ru: "Права" },
  "权限申请": { en: "Request", ja: "申請", de: "Anfragen", ru: "Запрос" },
  "存储配置": { en: "Storage", ja: "ストレージ", de: "Speicher", ru: "Хранилище" },
  "分享管理": { en: "Shares", ja: "共有", de: "Freigaben", ru: "Ссылки" },
  "团队管理": { en: "Team", ja: "チーム", de: "Team", ru: "Команда" },
  "团队成员": { en: "Members", ja: "メンバー", de: "Mitglieder", ru: "Участники" },
  "平台管理": { en: "Platform", ja: "プラットフォーム", de: "Plattform", ru: "Платформа" },
};

export type AccountAction = keyof typeof shortLabels;

export default function AccountActionLabel({ source, title }: { source: AccountAction; title?: string }) {
  const { locale, tx } = useI18n();
  const fullLabel = title ?? tx(source);
  if (locale === "zh-CN" || locale === "zh-TW") return <>{fullLabel}</>;
  return <HoverMarqueeText className="min-w-0" title={fullLabel}>
    {shortLabels[source][locale]}
  </HoverMarqueeText>;
}
