"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import useTimeZonePreference from "./useTimeZonePreference";
import { translateWorkspaceText } from "@/lib/workspace-i18n";

export type AppLocale = "zh-CN" | "zh-TW" | "en" | "ja" | "de" | "ru";
export type AppLocalePreference = "system" | AppLocale;

export const APP_LOCALE_STORE_KEY = "r2_admin_interface_language_v1";

export const APP_LOCALE_OPTIONS: readonly { value: AppLocale; label: string; flag: string }[] = [
  { value: "zh-CN", label: "简体中文", flag: "🇨🇳" },
  { value: "zh-TW", label: "繁體中文", flag: "🇨🇳" },
  { value: "en", label: "English", flag: "🇺🇸" },
  { value: "ja", label: "日本語", flag: "🇯🇵" },
  { value: "de", label: "Deutsch", flag: "🇩🇪" },
  { value: "ru", label: "Русский", flag: "🇷🇺" },
];

const zhCN = {
  "app.title": "QingDock - 统一云存储与文件协作平台",
  "settings.title": "系统设置",
  "settings.tabs.general": "常规设置",
  "settings.tabs.preview": "预览源配置",
  "settings.groups.displayLanguage": "显示与语言",
  "settings.groups.operation": "操作习惯",
  "settings.appearance.title": "外观主题",
  "settings.appearance.description": "设置系统界面的显示模式",
  "settings.appearance.system": "跟随系统",
  "settings.appearance.light": "浅色",
  "settings.appearance.dark": "深色",
  "settings.language.title": "系统语言",
  "settings.language.description": "设置系统界面的显示语言",
  "settings.fileView.title": "默认文件视图",
  "settings.fileView.description": "设置文件列表默认使用的排列方式",
  "settings.fileView.list": "列表",
  "settings.fileView.grid": "图标",
  "settings.fileOpen.title": "文件打开方式",
  "settings.fileOpen.description": "设置桌面端文件与文件夹的打开方式，移动端始终使用单击",
  "settings.fileOpen.double": "双击打开",
  "settings.fileOpen.single": "单击打开",
  "settings.startup.title": "启动位置",
  "settings.startup.description": "设置进入系统后默认打开的位置",
  "settings.startup.root": "存储空间根目录",
  "settings.startup.last": "上次浏览位置",
  "settings.saved": "更改会自动保存到当前浏览器",
  "sidebar.storage": "存储空间",
  "sidebar.manage": "管理",
  "sidebar.switchStorage": "切换存储空间",
  "sidebar.chooseStorage": "选择存储空间",
  "sidebar.noConnections": "暂无存储连接",
  "nav.files": "全部文件",
  "nav.favorites": "我的收藏",
  "nav.shares": "分享管理",
  "nav.trash": "我的回收",
  "nav.messages": "我的消息",
  "nav.audit": "操作记录",
  "nav.settings": "系统设置",
  "connection.connected": "连接正常",
  "connection.checking": "正在连接",
  "connection.unbound": "尚未连接",
  "connection.error": "连接异常",
  "connection.checkingDetail": "正在检测存储连接",
  "connection.unboundDetail": "尚未绑定存储平台",
  "connection.errorDetail": "暂时无法连接存储服务",
  "connection.pending": "传输通道待就绪",
  "transfer.label": "传输方式：{value}",
  "transfer.switch": "切换",
  "transfer.auto": "自动选择",
  "transfer.direct": "直接连接",
  "transfer.proxy": "代理转发",
  "theme.system": "系统",
  "theme.light": "浅色",
  "theme.dark": "深色",
  "common.bind": "去绑定",
  "common.view": "查看",
  "common.retry": "重试",
  "action.refresh": "刷新", "action.new": "新建", "action.download": "下载", "action.share": "分享",
  "action.move": "移动", "action.rename": "重命名", "action.favorite": "收藏", "action.removeFavorite": "取消收藏",
  "action.delete": "删除", "action.theme": "主题", "action.protect": "保护", "action.processing": "处理中",
  "search.placeholder": "桶内全局搜索...",
  "columns.name": "名称", "columns.type": "类型", "columns.size": "大小", "columns.modified": "修改时间",
  "transferCenter.title": "传输中心", "transferCenter.uploadFiles": "上传文件", "transferCenter.uploadFolder": "上传文件夹",
  "transferCenter.transferring": "正在传输", "transferCenter.uploading": "正在上传", "transferCenter.uploaded": "上传完毕", "transferCenter.downloading": "正在下载", "transferCenter.downloaded": "下载完毕",
  "transferCenter.emptyUploading": "暂无正在上传的任务", "transferCenter.emptyUploaded": "暂无已完成的上传任务",
  "transferCenter.emptyDownloading": "暂无正在下载的任务", "transferCenter.emptyDownloaded": "暂无已完成的下载任务",
  "account.center": "账号中心", "account.team": "团队管理", "account.storage": "存储配置", "account.permission": "权限审批",
  "account.preview": "预览源配置", "account.logout": "退出登录",
  "role.superAdmin": "超级管理员", "role.admin": "管理员", "role.member": "协作成员", "role.loading": "身份加载中",
  "details.title": "详细信息", "details.collapse": "收起", "details.type": "类型", "details.modified": "修改时间",
  "details.storage": "存储空间", "details.location": "所在位置", "details.folder": "文件目录",
  "context.open": "打开", "context.downloadFolder": "下载文件夹", "context.rename": "重命名", "context.move": "移动",
  "context.copy": "复制", "context.share": "分享", "context.removeFavorite": "取消收藏", "context.addFavorite": "添加收藏",
  "context.protect": "访问保护", "context.properties": "属性", "context.delete": "删除",
  "delete.title": "确认移入回收站", "delete.single": "确定将「{name}」{type}移入回收站吗？",
  "delete.multiple": "确定将选中的 {count} 项内容移入回收站吗？",
  "delete.description": "移入后可在「我的回收」中恢复；管理员可在回收站中彻底删除。",
  "delete.folder": "文件夹", "delete.file": "文件", "delete.confirm": "移入回收站", "common.cancel": "取消",
  "common.close": "关闭", "common.create": "创建", "common.creating": "创建中", "common.save": "保存", "common.expand": "展开",
  "mkdir.title": "新建文件夹", "mkdir.name": "文件夹名称", "mkdir.placeholder": "未命名文件夹", "mkdir.location": "当前位置：{path}",
  "move.title": "{action}到", "move.description": "选择一个目标文件夹", "move.target": "目标位置", "move.loading": "正在读取目录…", "move.here": "{action}到此", "move.progress": "正在{action}",
  "share.title": "分享文件", "share.validity": "有效期", "share.oneDay": "1天", "share.sevenDays": "7天", "share.thirtyDays": "30天", "share.forever": "永久有效",
  "share.passcode": "提取码保护", "share.passcodePlaceholder": "设置字母或数字提取密码", "share.note": "备注", "share.optional": "（可选）", "share.notePlaceholder": "例如：项目资料第一版",
  "share.create": "创建分享", "share.creating": "创建中", "share.publicFolder": "文件夹 · 创建公开分享链接", "share.publicFile": "文件 · 创建公开分享链接",
  "access.title": "文件夹访问保护", "access.loading": "正在读取文件夹保护设置…", "access.status": "当前状态：", "access.unprotected": "未加密", "access.encrypted": "已加密", "access.authorized": "已授权", "access.disabled": "未启用",
  "access.mode": "保护方式", "access.password": "密码保护", "access.members": "成员授权", "access.double": "双重保护", "access.scope": "授权范围", "access.accessPassword": "访问密码", "access.visibility": "文件夹可见性",
  "access.teamPassword": "团队所有成员均可通过密码访问文件夹", "access.hiddenUnauthorized": "对无权成员隐藏", "access.visiblePassword": "密码保护下文件夹可见", "access.save": "保存设置", "access.unsaved": "未保存", "access.remove": "解除保护",
  "access.byRole": "按角色授权", "access.specificMembers": "指定成员", "access.combined": "组合授权", "access.passwordNotNeeded": "成员授权无需密码", "access.passwordKeep": "已设置密码，留空保持不变", "access.passwordPlaceholder": "请输入访问密码", "access.showPassword": "显示密码", "access.hidePassword": "隐藏密码", "common.reload": "重新加载",
  "list.loadingMore": "正在加载更多{scope}", "list.loadError": "加载{scope}失败，已显示的内容仍可操作", "list.visible": "已显示 {count} 项{scope}", "list.complete": "已显示全部{scope}，共 {count} 项", "list.loadMore": "加载更多{scope}",
  "sharePage.title": "分享管理", "sharePage.active": "生效中", "sharePage.expired": "已过期", "sharePage.stopped": "已停止", "sharePage.emptyActive": "暂无生效中的分享记录", "sharePage.emptyExpired": "暂无已过期的分享记录", "sharePage.emptyStopped": "暂无已停止的分享记录",
  "sharePage.fileName": "文件名称", "sharePage.time": "分享时间", "sharePage.sharer": "分享人", "sharePage.visits": "访问次数", "sharePage.statusActions": "分享状态 / 操作",
  "trash.title": "我的回收", "trash.restore": "恢复", "trash.empty": "暂无回收记录", "filter.type": "全部类型", "filter.person": "全部人员", "filter.date": "日期范围",
  "messages.title": "我的消息", "messages.conversations": "会话（{count}）", "messages.search": "搜索", "messages.select": "选择一个会话", "messages.selectHint": "从左侧会话列表开始查看消息",
  "audit.title": "操作记录", "audit.currentTeam": "当前团队：{name}", "audit.allActions": "全部动作", "audit.allPeople": "全部人员", "audit.dateRange": "日期范围", "audit.search": "查找文件名、路径、操作人、摘要…", "audit.clear": "清除全部记录", "audit.loading": "正在读取操作记录…", "audit.empty": "暂无操作记录",
  "audit.time": "时间", "audit.operator": "操作人", "audit.action": "动作", "audit.object": "对象", "audit.path": "路径 / 变更", "audit.result": "结果",
  "preview.quick": "快捷方案", "preview.currentMode": "当前团队预览模式：", "preview.best": "常规预览模式", "preview.bestDetail": "外部服务与本地组件结合", "preview.safe": "本地安全模式", "preview.safeDetail": "文件仅在受控环境内处理", "preview.custom": "自定义模式", "preview.customDetail": "按文件类型选择预览源",
  "preview.security": "涉密与敏感文件安全提示", "preview.external": "外部预览源配置", "preview.local": "本地组件预览配置", "preview.enableAll": "全部启用预览", "preview.disableAll": "全部禁用预览", "preview.recommended": "全部使用推荐",
  "file.root": "根目录",
} as const;

type TranslationKey = keyof typeof zhCN;
type Messages = Record<TranslationKey, string>;

const translations: Record<AppLocale, Messages> = {
  "zh-CN": zhCN,
  "zh-TW": {
    "app.title": "QingDock - 統一雲端儲存與檔案協作平台",
    "settings.title": "系統設定", "settings.tabs.general": "一般設定", "settings.tabs.preview": "預覽來源設定",
    "settings.groups.displayLanguage": "顯示與語言", "settings.groups.operation": "操作習慣",
    "settings.appearance.title": "外觀主題", "settings.appearance.description": "設定系統介面的顯示模式",
    "settings.appearance.system": "跟隨系統", "settings.appearance.light": "淺色", "settings.appearance.dark": "深色",
    "settings.language.title": "系統語言", "settings.language.description": "設定系統介面的顯示語言",
    "settings.fileView.title": "預設檔案檢視", "settings.fileView.description": "設定檔案列表預設使用的排列方式",
    "settings.fileView.list": "列表", "settings.fileView.grid": "圖示",
    "settings.fileOpen.title": "檔案開啟方式", "settings.fileOpen.description": "設定桌面端檔案與資料夾的開啟方式，行動端固定使用單擊",
    "settings.fileOpen.double": "雙擊開啟", "settings.fileOpen.single": "單擊開啟",
    "settings.startup.title": "啟動位置", "settings.startup.description": "設定進入系統後預設開啟的位置",
    "settings.startup.root": "儲存空間根目錄", "settings.startup.last": "上次瀏覽位置",
    "settings.saved": "變更會自動儲存到目前瀏覽器",
    "sidebar.storage": "儲存空間", "sidebar.manage": "管理", "sidebar.switchStorage": "切換儲存空間",
    "sidebar.chooseStorage": "選擇儲存空間", "sidebar.noConnections": "暫無儲存連線",
    "nav.files": "全部檔案", "nav.favorites": "我的收藏", "nav.shares": "分享管理", "nav.trash": "我的回收筒",
    "nav.messages": "我的訊息", "nav.audit": "操作記錄", "nav.settings": "系統設定",
    "connection.connected": "連線正常", "connection.checking": "正在連線", "connection.unbound": "尚未連線", "connection.error": "連線異常",
    "connection.checkingDetail": "正在檢測儲存連線", "connection.unboundDetail": "尚未綁定儲存平台",
    "connection.errorDetail": "暫時無法連線儲存服務", "connection.pending": "傳輸通道尚未就緒",
    "transfer.label": "傳輸方式：{value}", "transfer.switch": "切換", "transfer.auto": "自動選擇",
    "transfer.direct": "直接連線", "transfer.proxy": "代理轉送",
    "theme.system": "系統", "theme.light": "淺色", "theme.dark": "深色",
    "common.bind": "前往綁定", "common.view": "查看", "common.retry": "重試",
    "action.refresh": "重新整理", "action.new": "新增", "action.download": "下載", "action.share": "分享",
    "action.move": "移動", "action.rename": "重新命名", "action.favorite": "收藏", "action.removeFavorite": "取消收藏",
    "action.delete": "刪除", "action.theme": "主題", "action.protect": "保護", "action.processing": "處理中",
    "search.placeholder": "在儲存桶中搜尋...", "columns.name": "名稱", "columns.type": "類型", "columns.size": "大小", "columns.modified": "修改時間",
    "transferCenter.title": "傳輸中心", "transferCenter.uploadFiles": "上傳檔案", "transferCenter.uploadFolder": "上傳資料夾",
    "transferCenter.transferring": "正在傳輸", "transferCenter.uploading": "正在上傳", "transferCenter.uploaded": "上傳完成", "transferCenter.downloading": "正在下載", "transferCenter.downloaded": "下載完成",
    "transferCenter.emptyUploading": "暫無正在上傳的工作", "transferCenter.emptyUploaded": "暫無已完成的上傳工作",
    "transferCenter.emptyDownloading": "暫無正在下載的工作", "transferCenter.emptyDownloaded": "暫無已完成的下載工作",
    "account.center": "帳號中心", "account.team": "團隊管理", "account.storage": "儲存設定", "account.permission": "權限審核",
    "account.preview": "預覽來源設定", "account.logout": "登出",
    "role.superAdmin": "超級管理員", "role.admin": "管理員", "role.member": "協作成員", "role.loading": "身分載入中",
    "details.title": "詳細資訊", "details.collapse": "收合", "details.type": "類型", "details.modified": "修改時間",
    "details.storage": "儲存空間", "details.location": "所在位置", "details.folder": "資料夾",
    "context.open": "開啟", "context.downloadFolder": "下載資料夾", "context.rename": "重新命名", "context.move": "移動",
    "context.copy": "複製", "context.share": "分享", "context.removeFavorite": "取消收藏", "context.addFavorite": "加入收藏",
    "context.protect": "存取保護", "context.properties": "內容", "context.delete": "刪除",
    "delete.title": "確認移至回收筒", "delete.single": "確定要將{name}{type}移至回收筒嗎？", "delete.multiple": "確定要將選取的 {count} 個項目移至回收筒嗎？",
    "delete.description": "移入後可在「我的回收筒」中復原；管理員可在回收筒中永久刪除。",
    "delete.folder": "資料夾", "delete.file": "檔案", "delete.confirm": "移至回收筒", "common.cancel": "取消",
    "common.close": "關閉", "common.create": "建立", "common.creating": "建立中", "common.save": "儲存", "common.expand": "展開",
    "mkdir.title": "新增資料夾", "mkdir.name": "資料夾名稱", "mkdir.placeholder": "未命名資料夾", "mkdir.location": "目前位置：{path}",
    "move.title": "{action}到", "move.description": "選擇目標資料夾", "move.target": "目標位置", "move.loading": "正在讀取目錄…", "move.here": "{action}到此處", "move.progress": "正在{action}",
    "share.title": "分享檔案", "share.validity": "有效期限", "share.oneDay": "1 天", "share.sevenDays": "7 天", "share.thirtyDays": "30 天", "share.forever": "永久有效",
    "share.passcode": "提取碼保護", "share.passcodePlaceholder": "設定字母或數字提取密碼", "share.note": "備註", "share.optional": "（選填）", "share.notePlaceholder": "例如：專案資料第一版", "share.create": "建立分享", "share.creating": "建立中", "share.publicFolder": "資料夾 · 建立公開分享連結", "share.publicFile": "檔案 · 建立公開分享連結",
    "access.title": "資料夾存取保護", "access.loading": "正在讀取資料夾保護設定…", "access.status": "目前狀態：", "access.unprotected": "未加密", "access.encrypted": "已加密", "access.authorized": "已授權", "access.disabled": "未啟用", "access.mode": "保護方式", "access.password": "密碼保護", "access.members": "成員授權", "access.double": "雙重保護", "access.scope": "授權範圍", "access.accessPassword": "存取密碼", "access.visibility": "資料夾可見性", "access.teamPassword": "團隊所有成員均可透過密碼存取資料夾", "access.hiddenUnauthorized": "對未授權成員隱藏", "access.visiblePassword": "密碼保護下資料夾可見", "access.save": "儲存設定", "access.unsaved": "尚未儲存", "access.remove": "解除保護",
    "access.byRole": "依角色授權", "access.specificMembers": "指定成員", "access.combined": "組合授權", "access.passwordNotNeeded": "成員授權不需要密碼", "access.passwordKeep": "已設定密碼，留空則維持不變", "access.passwordPlaceholder": "請輸入存取密碼", "access.showPassword": "顯示密碼", "access.hidePassword": "隱藏密碼", "common.reload": "重新載入",
    "list.loadingMore": "正在載入更多{scope}", "list.loadError": "載入{scope}失敗，已顯示內容仍可操作", "list.visible": "已顯示 {count} 項{scope}", "list.complete": "已顯示全部{scope}，共 {count} 項", "list.loadMore": "載入更多{scope}",
    "sharePage.title": "分享管理", "sharePage.active": "生效中", "sharePage.expired": "已過期", "sharePage.stopped": "已停止", "sharePage.emptyActive": "暫無生效中的分享記錄", "sharePage.emptyExpired": "暫無已過期的分享記錄", "sharePage.emptyStopped": "暫無已停止的分享記錄", "sharePage.fileName": "檔案名稱", "sharePage.time": "分享時間", "sharePage.sharer": "分享者", "sharePage.visits": "存取次數", "sharePage.statusActions": "分享狀態 / 操作",
    "trash.title": "我的回收筒", "trash.restore": "還原", "trash.empty": "暫無回收記錄", "filter.type": "全部類型", "filter.person": "全部人員", "filter.date": "日期範圍",
    "messages.title": "我的訊息", "messages.conversations": "會話（{count}）", "messages.search": "搜尋", "messages.select": "選擇一個會話", "messages.selectHint": "從左側會話列表開始查看訊息",
    "audit.title": "操作記錄", "audit.currentTeam": "目前團隊：{name}", "audit.allActions": "全部動作", "audit.allPeople": "全部人員", "audit.dateRange": "日期範圍", "audit.search": "尋找檔案名稱、路徑、操作者、摘要…", "audit.clear": "清除全部記錄", "audit.loading": "正在讀取操作記錄…", "audit.empty": "暫無操作記錄", "audit.time": "時間", "audit.operator": "操作者", "audit.action": "動作", "audit.object": "物件", "audit.path": "路徑 / 變更", "audit.result": "結果",
    "preview.quick": "快速方案", "preview.currentMode": "目前團隊預覽模式：", "preview.best": "一般預覽模式", "preview.bestDetail": "外部服務與本機元件結合", "preview.safe": "本機安全模式", "preview.safeDetail": "檔案僅在受控環境中處理", "preview.custom": "自訂模式", "preview.customDetail": "依檔案類型選擇預覽來源", "preview.security": "機密與敏感檔案安全提示", "preview.external": "外部預覽來源設定", "preview.local": "本機元件預覽設定", "preview.enableAll": "全部啟用預覽", "preview.disableAll": "全部停用預覽", "preview.recommended": "全部使用建議設定",
    "file.root": "根目錄",
  },
  en: {
    "app.title": "QingDock - Unified Cloud Storage and File Collaboration",
    "settings.title": "System Settings", "settings.tabs.general": "General", "settings.tabs.preview": "Preview Sources",
    "settings.groups.displayLanguage": "Display & Language", "settings.groups.operation": "Interaction",
    "settings.appearance.title": "Appearance", "settings.appearance.description": "Choose how the interface is displayed",
    "settings.appearance.system": "System", "settings.appearance.light": "Light", "settings.appearance.dark": "Dark",
    "settings.language.title": "Language", "settings.language.description": "Choose the interface language",
    "settings.fileView.title": "Default file view", "settings.fileView.description": "Choose the default layout for file lists",
    "settings.fileView.list": "List", "settings.fileView.grid": "Grid",
    "settings.fileOpen.title": "Open files", "settings.fileOpen.description": "Choose how files and folders open on desktop; mobile always uses a single tap",
    "settings.fileOpen.double": "Double-click", "settings.fileOpen.single": "Single-click",
    "settings.startup.title": "Startup location", "settings.startup.description": "Choose the location shown when the app opens",
    "settings.startup.root": "Storage root", "settings.startup.last": "Last location",
    "settings.saved": "Changes are saved automatically in this browser",
    "sidebar.storage": "Storage", "sidebar.manage": "Manage", "sidebar.switchStorage": "Switch storage",
    "sidebar.chooseStorage": "Choose storage", "sidebar.noConnections": "No storage connections",
    "nav.files": "All Files", "nav.favorites": "Favorites", "nav.shares": "Shared Links", "nav.trash": "Recycle Bin",
    "nav.messages": "Messages", "nav.audit": "Activity Log", "nav.settings": "Settings",
    "connection.connected": "Connected", "connection.checking": "Connecting", "connection.unbound": "Not connected", "connection.error": "Connection error",
    "connection.checkingDetail": "Checking storage connection", "connection.unboundDetail": "No storage platform is linked",
    "connection.errorDetail": "Unable to reach the storage service", "connection.pending": "Transfer channel is not ready",
    "transfer.label": "Transfer: {value}", "transfer.switch": "Change", "transfer.auto": "Automatic",
    "transfer.direct": "Direct", "transfer.proxy": "Proxy",
    "theme.system": "System", "theme.light": "Light", "theme.dark": "Dark",
    "common.bind": "Connect", "common.view": "View", "common.retry": "Retry",
    "action.refresh": "Refresh", "action.new": "New", "action.download": "Download", "action.share": "Share",
    "action.move": "Move", "action.rename": "Rename", "action.favorite": "Favorite", "action.removeFavorite": "Unfavorite",
    "action.delete": "Delete", "action.theme": "Theme", "action.protect": "Protect", "action.processing": "Processing",
    "search.placeholder": "Search this storage...", "columns.name": "Name", "columns.type": "Type", "columns.size": "Size", "columns.modified": "Modified",
    "transferCenter.title": "Transfer Center", "transferCenter.uploadFiles": "Upload Files", "transferCenter.uploadFolder": "Upload Folder",
    "transferCenter.transferring": "Transferring", "transferCenter.uploading": "Uploading", "transferCenter.uploaded": "Uploaded", "transferCenter.downloading": "Downloading", "transferCenter.downloaded": "Downloaded",
    "transferCenter.emptyUploading": "No active uploads", "transferCenter.emptyUploaded": "No completed uploads",
    "transferCenter.emptyDownloading": "No active downloads", "transferCenter.emptyDownloaded": "No completed downloads",
    "account.center": "Account", "account.team": "Team Management", "account.storage": "Storage Settings", "account.permission": "Permission Reviews",
    "account.preview": "Preview Sources", "account.logout": "Sign Out",
    "role.superAdmin": "Super Admin", "role.admin": "Administrator", "role.member": "Member", "role.loading": "Loading role",
    "details.title": "Details", "details.collapse": "Collapse", "details.type": "Type", "details.modified": "Modified",
    "details.storage": "Storage", "details.location": "Location", "details.folder": "Folder",
    "context.open": "Open", "context.downloadFolder": "Download Folder", "context.rename": "Rename", "context.move": "Move",
    "context.copy": "Copy", "context.share": "Share", "context.removeFavorite": "Remove from Favorites", "context.addFavorite": "Add to Favorites",
    "context.protect": "Access Protection", "context.properties": "Properties", "context.delete": "Delete",
    "delete.title": "Move to Recycle Bin?", "delete.single": "Move {name} {type} to the Recycle Bin?", "delete.multiple": "Move the selected {count} items to the Recycle Bin?",
    "delete.description": "Items can be restored from the Recycle Bin. Administrators can delete them permanently.",
    "delete.folder": "folder", "delete.file": "file", "delete.confirm": "Move to Recycle Bin", "common.cancel": "Cancel",
    "common.close": "Close", "common.create": "Create", "common.creating": "Creating", "common.save": "Save", "common.expand": "Expand",
    "mkdir.title": "New Folder", "mkdir.name": "Folder name", "mkdir.placeholder": "Untitled folder", "mkdir.location": "Current location: {path}",
    "move.title": "{action} to", "move.description": "Choose a destination folder", "move.target": "Destination", "move.loading": "Loading folders…", "move.here": "{action} here", "move.progress": "{action} in progress",
    "share.title": "Share File", "share.validity": "Expiration", "share.oneDay": "1 day", "share.sevenDays": "7 days", "share.thirtyDays": "30 days", "share.forever": "Never expires",
    "share.passcode": "Passcode protection", "share.passcodePlaceholder": "Set a letter or number passcode", "share.note": "Note", "share.optional": "(optional)", "share.notePlaceholder": "Example: Project files, first edition", "share.create": "Create Share", "share.creating": "Creating", "share.publicFolder": "Folder · Create a public share link", "share.publicFile": "File · Create a public share link",
    "access.title": "Folder Access Protection", "access.loading": "Loading folder protection settings…", "access.status": "Current status:", "access.unprotected": "Not encrypted", "access.encrypted": "Encrypted", "access.authorized": "Authorized", "access.disabled": "Disabled", "access.mode": "Protection method", "access.password": "Password", "access.members": "Member access", "access.double": "Two-factor protection", "access.scope": "Access scope", "access.accessPassword": "Access password", "access.visibility": "Folder visibility", "access.teamPassword": "All team members can access this folder with the password", "access.hiddenUnauthorized": "Hide from unauthorized members", "access.visiblePassword": "Folder remains visible with password protection", "access.save": "Save Settings", "access.unsaved": "Unsaved", "access.remove": "Remove Protection",
    "access.byRole": "Authorize by role", "access.specificMembers": "Specific members", "access.combined": "Combined access", "access.passwordNotNeeded": "Member access does not require a password", "access.passwordKeep": "Password is set; leave blank to keep it", "access.passwordPlaceholder": "Enter an access password", "access.showPassword": "Show password", "access.hidePassword": "Hide password", "common.reload": "Reload",
    "list.loadingMore": "Loading more {scope}", "list.loadError": "Could not load {scope}; visible items remain available", "list.visible": "Showing {count} {scope}", "list.complete": "All {scope} shown · {count} total", "list.loadMore": "Load more {scope}",
    "sharePage.title": "Shared Links", "sharePage.active": "Active", "sharePage.expired": "Expired", "sharePage.stopped": "Stopped", "sharePage.emptyActive": "No active shared links", "sharePage.emptyExpired": "No expired shared links", "sharePage.emptyStopped": "No stopped shared links", "sharePage.fileName": "File name", "sharePage.time": "Shared", "sharePage.sharer": "Shared by", "sharePage.visits": "Visits", "sharePage.statusActions": "Status / Actions",
    "trash.title": "Recycle Bin", "trash.restore": "Restore", "trash.empty": "The Recycle Bin is empty", "filter.type": "All types", "filter.person": "All people", "filter.date": "Date range",
    "messages.title": "Messages", "messages.conversations": "Conversations ({count})", "messages.search": "Search", "messages.select": "Select a conversation", "messages.selectHint": "Choose a conversation from the list to view messages",
    "audit.title": "Activity Log", "audit.currentTeam": "Current team: {name}", "audit.allActions": "All actions", "audit.allPeople": "All people", "audit.dateRange": "Date range", "audit.search": "Search file names, paths, people, or summaries…", "audit.clear": "Clear All Records", "audit.loading": "Loading activity log…", "audit.empty": "No activity records", "audit.time": "Time", "audit.operator": "Performed by", "audit.action": "Action", "audit.object": "Object", "audit.path": "Path / Change", "audit.result": "Result",
    "preview.quick": "Quick Presets", "preview.currentMode": "Current team preview mode:", "preview.best": "Standard Preview", "preview.bestDetail": "Combine external services and local components", "preview.safe": "Local Safe Mode", "preview.safeDetail": "Files are processed only in a controlled environment", "preview.custom": "Custom Mode", "preview.customDetail": "Choose preview sources by file type", "preview.security": "Sensitive File Security Notice", "preview.external": "External Preview Sources", "preview.local": "Local Preview Components", "preview.enableAll": "Enable All Previews", "preview.disableAll": "Disable All Previews", "preview.recommended": "Use All Recommended",
    "file.root": "Root",
  },
  ja: {
    "app.title": "QingDock - クラウドストレージとファイル共同作業",
    "settings.title": "システム設定", "settings.tabs.general": "一般設定", "settings.tabs.preview": "プレビュー元",
    "settings.groups.displayLanguage": "表示と言語", "settings.groups.operation": "操作設定",
    "settings.appearance.title": "外観", "settings.appearance.description": "インターフェースの表示モードを設定します",
    "settings.appearance.system": "システムに合わせる", "settings.appearance.light": "ライト", "settings.appearance.dark": "ダーク",
    "settings.language.title": "システム言語", "settings.language.description": "インターフェースの表示言語を設定します",
    "settings.fileView.title": "既定のファイル表示", "settings.fileView.description": "ファイル一覧の既定レイアウトを設定します",
    "settings.fileView.list": "リスト", "settings.fileView.grid": "アイコン",
    "settings.fileOpen.title": "ファイルの開き方", "settings.fileOpen.description": "デスクトップでの開き方を設定します。モバイルは常にシングルタップです",
    "settings.fileOpen.double": "ダブルクリック", "settings.fileOpen.single": "シングルクリック",
    "settings.startup.title": "起動場所", "settings.startup.description": "起動時に表示する場所を設定します",
    "settings.startup.root": "ストレージのルート", "settings.startup.last": "前回の場所",
    "settings.saved": "変更はこのブラウザーに自動保存されます",
    "sidebar.storage": "ストレージ", "sidebar.manage": "管理", "sidebar.switchStorage": "ストレージを切り替え",
    "sidebar.chooseStorage": "ストレージを選択", "sidebar.noConnections": "ストレージ接続がありません",
    "nav.files": "すべてのファイル", "nav.favorites": "お気に入り", "nav.shares": "共有管理", "nav.trash": "ごみ箱",
    "nav.messages": "メッセージ", "nav.audit": "操作履歴", "nav.settings": "システム設定",
    "connection.connected": "接続済み", "connection.checking": "接続中", "connection.unbound": "未接続", "connection.error": "接続エラー",
    "connection.checkingDetail": "ストレージ接続を確認中", "connection.unboundDetail": "ストレージが連携されていません",
    "connection.errorDetail": "ストレージサービスに接続できません", "connection.pending": "転送チャネルの準備待ち",
    "transfer.label": "転送方式：{value}", "transfer.switch": "変更", "transfer.auto": "自動選択",
    "transfer.direct": "直接接続", "transfer.proxy": "プロキシ転送",
    "theme.system": "システム", "theme.light": "ライト", "theme.dark": "ダーク",
    "common.bind": "連携する", "common.view": "表示", "common.retry": "再試行",
    "action.refresh": "更新", "action.new": "新規", "action.download": "ダウンロード", "action.share": "共有",
    "action.move": "移動", "action.rename": "名前を変更", "action.favorite": "お気に入り", "action.removeFavorite": "お気に入り解除",
    "action.delete": "削除", "action.theme": "テーマ", "action.protect": "保護", "action.processing": "処理中",
    "search.placeholder": "ストレージ内を検索...", "columns.name": "名前", "columns.type": "種類", "columns.size": "サイズ", "columns.modified": "更新日時",
    "transferCenter.title": "転送センター", "transferCenter.uploadFiles": "ファイルをアップロード", "transferCenter.uploadFolder": "フォルダーをアップロード",
    "transferCenter.transferring": "転送中", "transferCenter.uploading": "アップロード中", "transferCenter.uploaded": "アップロード済み", "transferCenter.downloading": "ダウンロード中", "transferCenter.downloaded": "ダウンロード済み",
    "transferCenter.emptyUploading": "アップロード中のタスクはありません", "transferCenter.emptyUploaded": "完了したアップロードはありません",
    "transferCenter.emptyDownloading": "ダウンロード中のタスクはありません", "transferCenter.emptyDownloaded": "完了したダウンロードはありません",
    "account.center": "アカウント", "account.team": "チーム管理", "account.storage": "ストレージ設定", "account.permission": "権限の承認",
    "account.preview": "プレビュー元", "account.logout": "ログアウト",
    "role.superAdmin": "スーパー管理者", "role.admin": "管理者", "role.member": "メンバー", "role.loading": "権限を読み込み中",
    "details.title": "詳細情報", "details.collapse": "折りたたむ", "details.type": "種類", "details.modified": "更新日時",
    "details.storage": "ストレージ", "details.location": "場所", "details.folder": "フォルダー",
    "context.open": "開く", "context.downloadFolder": "フォルダーをダウンロード", "context.rename": "名前を変更", "context.move": "移動",
    "context.copy": "コピー", "context.share": "共有", "context.removeFavorite": "お気に入りから削除", "context.addFavorite": "お気に入りに追加",
    "context.protect": "アクセス保護", "context.properties": "プロパティ", "context.delete": "削除",
    "delete.title": "ごみ箱に移動しますか？", "delete.single": "{name}{type}をごみ箱に移動しますか？", "delete.multiple": "選択した {count} 件をごみ箱に移動しますか？",
    "delete.description": "ごみ箱から復元できます。管理者はごみ箱から完全に削除できます。",
    "delete.folder": "フォルダー", "delete.file": "ファイル", "delete.confirm": "ごみ箱に移動", "common.cancel": "キャンセル",
    "common.close": "閉じる", "common.create": "作成", "common.creating": "作成中", "common.save": "保存", "common.expand": "展開",
    "mkdir.title": "新しいフォルダー", "mkdir.name": "フォルダー名", "mkdir.placeholder": "名称未設定のフォルダー", "mkdir.location": "現在の場所：{path}",
    "move.title": "{action}先", "move.description": "移動先フォルダーを選択", "move.target": "移動先", "move.loading": "フォルダーを読み込み中…", "move.here": "ここに{action}", "move.progress": "{action}中",
    "share.title": "ファイルを共有", "share.validity": "有効期限", "share.oneDay": "1日", "share.sevenDays": "7日", "share.thirtyDays": "30日", "share.forever": "無期限", "share.passcode": "パスコード保護", "share.passcodePlaceholder": "英字または数字のパスコードを設定", "share.note": "メモ", "share.optional": "（任意）", "share.notePlaceholder": "例：プロジェクト資料 初版", "share.create": "共有を作成", "share.creating": "作成中", "share.publicFolder": "フォルダー · 公開共有リンクを作成", "share.publicFile": "ファイル · 公開共有リンクを作成",
    "access.title": "フォルダーのアクセス保護", "access.loading": "保護設定を読み込み中…", "access.status": "現在の状態：", "access.unprotected": "未暗号化", "access.encrypted": "暗号化済み", "access.authorized": "承認済み", "access.disabled": "無効", "access.mode": "保護方法", "access.password": "パスワード保護", "access.members": "メンバー認証", "access.double": "二重保護", "access.scope": "認証範囲", "access.accessPassword": "アクセスパスワード", "access.visibility": "フォルダーの表示", "access.teamPassword": "チーム全員がパスワードでアクセスできます", "access.hiddenUnauthorized": "権限のないメンバーから隠す", "access.visiblePassword": "パスワード保護ではフォルダーを表示", "access.save": "設定を保存", "access.unsaved": "未保存", "access.remove": "保護を解除",
    "access.byRole": "役割で認証", "access.specificMembers": "メンバーを指定", "access.combined": "組み合わせ認証", "access.passwordNotNeeded": "メンバー認証ではパスワード不要", "access.passwordKeep": "パスワード設定済み。空欄で維持", "access.passwordPlaceholder": "アクセスパスワードを入力", "access.showPassword": "パスワードを表示", "access.hidePassword": "パスワードを隠す", "common.reload": "再読み込み",
    "list.loadingMore": "{scope}をさらに読み込み中", "list.loadError": "{scope}を読み込めません。表示済み項目は操作できます", "list.visible": "{scope}を {count} 件表示", "list.complete": "{scope}をすべて表示（合計 {count} 件）", "list.loadMore": "{scope}をさらに読み込む",
    "sharePage.title": "共有管理", "sharePage.active": "有効", "sharePage.expired": "期限切れ", "sharePage.stopped": "停止済み", "sharePage.emptyActive": "有効な共有はありません", "sharePage.emptyExpired": "期限切れの共有はありません", "sharePage.emptyStopped": "停止済みの共有はありません", "sharePage.fileName": "ファイル名", "sharePage.time": "共有日時", "sharePage.sharer": "共有者", "sharePage.visits": "アクセス数", "sharePage.statusActions": "状態 / 操作",
    "trash.title": "ごみ箱", "trash.restore": "復元", "trash.empty": "ごみ箱は空です", "filter.type": "すべての種類", "filter.person": "すべてのユーザー", "filter.date": "日付範囲",
    "messages.title": "メッセージ", "messages.conversations": "会話（{count}）", "messages.search": "検索", "messages.select": "会話を選択", "messages.selectHint": "左の一覧から会話を選択してください",
    "audit.title": "操作履歴", "audit.currentTeam": "現在のチーム：{name}", "audit.allActions": "すべての操作", "audit.allPeople": "すべてのユーザー", "audit.dateRange": "日付範囲", "audit.search": "ファイル名、パス、操作者、概要を検索…", "audit.clear": "全履歴を消去", "audit.loading": "操作履歴を読み込み中…", "audit.empty": "操作履歴はありません", "audit.time": "日時", "audit.operator": "操作者", "audit.action": "操作", "audit.object": "対象", "audit.path": "パス / 変更", "audit.result": "結果",
    "preview.quick": "クイック設定", "preview.currentMode": "現在のチームプレビューモード：", "preview.best": "標準プレビュー", "preview.bestDetail": "外部サービスとローカルコンポーネントを併用", "preview.safe": "ローカル安全モード", "preview.safeDetail": "ファイルは管理された環境内だけで処理", "preview.custom": "カスタムモード", "preview.customDetail": "ファイル形式ごとにプレビュー元を選択", "preview.security": "機密ファイルのセキュリティ通知", "preview.external": "外部プレビュー元", "preview.local": "ローカルプレビューコンポーネント", "preview.enableAll": "すべてのプレビューを有効化", "preview.disableAll": "すべてのプレビューを無効化", "preview.recommended": "すべて推奨設定を使用",
    "file.root": "ルート",
  },
  de: {
    "app.title": "QingDock - Cloud-Speicher und Dateizusammenarbeit",
    "settings.title": "Systemeinstellungen", "settings.tabs.general": "Allgemein", "settings.tabs.preview": "Vorschauquellen",
    "settings.groups.displayLanguage": "Anzeige & Sprache", "settings.groups.operation": "Bedienung",
    "settings.appearance.title": "Darstellung", "settings.appearance.description": "Darstellungsmodus der Oberfläche festlegen",
    "settings.appearance.system": "System", "settings.appearance.light": "Hell", "settings.appearance.dark": "Dunkel",
    "settings.language.title": "Systemsprache", "settings.language.description": "Anzeigesprache der Oberfläche festlegen",
    "settings.fileView.title": "Standardansicht", "settings.fileView.description": "Standardlayout der Dateiliste festlegen",
    "settings.fileView.list": "Liste", "settings.fileView.grid": "Symbole",
    "settings.fileOpen.title": "Dateien öffnen", "settings.fileOpen.description": "Öffnungsverhalten auf dem Desktop festlegen; mobil immer mit einem Tippen",
    "settings.fileOpen.double": "Doppelklick", "settings.fileOpen.single": "Einfachklick",
    "settings.startup.title": "Startordner", "settings.startup.description": "Beim Start angezeigten Ort festlegen",
    "settings.startup.root": "Speicher-Stammordner", "settings.startup.last": "Letzter Ort",
    "settings.saved": "Änderungen werden automatisch in diesem Browser gespeichert",
    "sidebar.storage": "Speicher", "sidebar.manage": "Verwalten", "sidebar.switchStorage": "Speicher wechseln",
    "sidebar.chooseStorage": "Speicher auswählen", "sidebar.noConnections": "Keine Speicherverbindungen",
    "nav.files": "Alle Dateien", "nav.favorites": "Favoriten", "nav.shares": "Freigaben", "nav.trash": "Papierkorb",
    "nav.messages": "Nachrichten", "nav.audit": "Aktivitätsprotokoll", "nav.settings": "Einstellungen",
    "connection.connected": "Verbunden", "connection.checking": "Verbindung wird hergestellt", "connection.unbound": "Nicht verbunden", "connection.error": "Verbindungsfehler",
    "connection.checkingDetail": "Speicherverbindung wird geprüft", "connection.unboundDetail": "Keine Speicherplattform verknüpft",
    "connection.errorDetail": "Speicherdienst nicht erreichbar", "connection.pending": "Übertragungskanal nicht bereit",
    "transfer.label": "Übertragung: {value}", "transfer.switch": "Ändern", "transfer.auto": "Automatisch",
    "transfer.direct": "Direkt", "transfer.proxy": "Proxy",
    "theme.system": "System", "theme.light": "Hell", "theme.dark": "Dunkel",
    "common.bind": "Verbinden", "common.view": "Anzeigen", "common.retry": "Erneut",
    "action.refresh": "Aktualisieren", "action.new": "Neu", "action.download": "Herunterladen", "action.share": "Teilen",
    "action.move": "Verschieben", "action.rename": "Umbenennen", "action.favorite": "Favorit", "action.removeFavorite": "Entfernen",
    "action.delete": "Löschen", "action.theme": "Design", "action.protect": "Schützen", "action.processing": "Wird verarbeitet",
    "search.placeholder": "Speicher durchsuchen...", "columns.name": "Name", "columns.type": "Typ", "columns.size": "Größe", "columns.modified": "Geändert",
    "transferCenter.title": "Übertragungscenter", "transferCenter.uploadFiles": "Dateien hochladen", "transferCenter.uploadFolder": "Ordner hochladen",
    "transferCenter.transferring": "Übertragung läuft", "transferCenter.uploading": "Wird hochgeladen", "transferCenter.uploaded": "Hochgeladen", "transferCenter.downloading": "Wird heruntergeladen", "transferCenter.downloaded": "Heruntergeladen",
    "transferCenter.emptyUploading": "Keine aktiven Uploads", "transferCenter.emptyUploaded": "Keine abgeschlossenen Uploads",
    "transferCenter.emptyDownloading": "Keine aktiven Downloads", "transferCenter.emptyDownloaded": "Keine abgeschlossenen Downloads",
    "account.center": "Konto", "account.team": "Teamverwaltung", "account.storage": "Speichereinstellungen", "account.permission": "Berechtigungsprüfung",
    "account.preview": "Vorschauquellen", "account.logout": "Abmelden",
    "role.superAdmin": "Superadministrator", "role.admin": "Administrator", "role.member": "Mitglied", "role.loading": "Rolle wird geladen",
    "details.title": "Details", "details.collapse": "Einklappen", "details.type": "Typ", "details.modified": "Geändert",
    "details.storage": "Speicher", "details.location": "Speicherort", "details.folder": "Ordner",
    "context.open": "Öffnen", "context.downloadFolder": "Ordner herunterladen", "context.rename": "Umbenennen", "context.move": "Verschieben",
    "context.copy": "Kopieren", "context.share": "Teilen", "context.removeFavorite": "Aus Favoriten entfernen", "context.addFavorite": "Zu Favoriten hinzufügen",
    "context.protect": "Zugriffsschutz", "context.properties": "Eigenschaften", "context.delete": "Löschen",
    "delete.title": "In den Papierkorb verschieben?", "delete.single": "{name} ({type}) in den Papierkorb verschieben?", "delete.multiple": "Die ausgewählten {count} Elemente in den Papierkorb verschieben?",
    "delete.description": "Elemente können aus dem Papierkorb wiederhergestellt werden. Administratoren können sie endgültig löschen.",
    "delete.folder": "Ordner", "delete.file": "Datei", "delete.confirm": "In den Papierkorb", "common.cancel": "Abbrechen",
    "common.close": "Schließen", "common.create": "Erstellen", "common.creating": "Wird erstellt", "common.save": "Speichern", "common.expand": "Ausklappen",
    "mkdir.title": "Neuer Ordner", "mkdir.name": "Ordnername", "mkdir.placeholder": "Unbenannter Ordner", "mkdir.location": "Aktueller Ort: {path}",
    "move.title": "{action} nach", "move.description": "Zielordner auswählen", "move.target": "Ziel", "move.loading": "Ordner werden geladen…", "move.here": "Hier {action}", "move.progress": "{action} läuft",
    "share.title": "Datei teilen", "share.validity": "Gültigkeit", "share.oneDay": "1 Tag", "share.sevenDays": "7 Tage", "share.thirtyDays": "30 Tage", "share.forever": "Unbegrenzt", "share.passcode": "Code-Schutz", "share.passcodePlaceholder": "Code aus Buchstaben oder Zahlen festlegen", "share.note": "Notiz", "share.optional": "(optional)", "share.notePlaceholder": "Beispiel: Projektunterlagen, erste Version", "share.create": "Freigabe erstellen", "share.creating": "Wird erstellt", "share.publicFolder": "Ordner · Öffentlichen Freigabelink erstellen", "share.publicFile": "Datei · Öffentlichen Freigabelink erstellen",
    "access.title": "Ordnerzugriff schützen", "access.loading": "Schutzeinstellungen werden geladen…", "access.status": "Aktueller Status:", "access.unprotected": "Nicht verschlüsselt", "access.encrypted": "Verschlüsselt", "access.authorized": "Autorisiert", "access.disabled": "Deaktiviert", "access.mode": "Schutzmethode", "access.password": "Passwortschutz", "access.members": "Mitgliederfreigabe", "access.double": "Doppelter Schutz", "access.scope": "Zugriffsbereich", "access.accessPassword": "Zugriffspasswort", "access.visibility": "Ordnersichtbarkeit", "access.teamPassword": "Alle Teammitglieder können mit dem Passwort zugreifen", "access.hiddenUnauthorized": "Vor unberechtigten Mitgliedern verbergen", "access.visiblePassword": "Ordner bleibt bei Passwortschutz sichtbar", "access.save": "Einstellungen speichern", "access.unsaved": "Nicht gespeichert", "access.remove": "Schutz aufheben",
    "access.byRole": "Nach Rolle autorisieren", "access.specificMembers": "Bestimmte Mitglieder", "access.combined": "Kombinierter Zugriff", "access.passwordNotNeeded": "Für Mitgliederzugriff ist kein Passwort nötig", "access.passwordKeep": "Passwort gesetzt; leer lassen, um es zu behalten", "access.passwordPlaceholder": "Zugriffspasswort eingeben", "access.showPassword": "Passwort anzeigen", "access.hidePassword": "Passwort verbergen", "common.reload": "Neu laden",
    "list.loadingMore": "Weitere {scope} werden geladen", "list.loadError": "{scope} konnten nicht geladen werden; sichtbare Elemente bleiben verfügbar", "list.visible": "{count} {scope} angezeigt", "list.complete": "Alle {scope} angezeigt · {count} gesamt", "list.loadMore": "Weitere {scope} laden",
    "sharePage.title": "Freigaben", "sharePage.active": "Aktiv", "sharePage.expired": "Abgelaufen", "sharePage.stopped": "Beendet", "sharePage.emptyActive": "Keine aktiven Freigaben", "sharePage.emptyExpired": "Keine abgelaufenen Freigaben", "sharePage.emptyStopped": "Keine beendeten Freigaben", "sharePage.fileName": "Dateiname", "sharePage.time": "Freigegeben", "sharePage.sharer": "Freigegeben von", "sharePage.visits": "Aufrufe", "sharePage.statusActions": "Status / Aktionen",
    "trash.title": "Papierkorb", "trash.restore": "Wiederherstellen", "trash.empty": "Der Papierkorb ist leer", "filter.type": "Alle Typen", "filter.person": "Alle Personen", "filter.date": "Zeitraum",
    "messages.title": "Nachrichten", "messages.conversations": "Unterhaltungen ({count})", "messages.search": "Suchen", "messages.select": "Unterhaltung auswählen", "messages.selectHint": "Wählen Sie links eine Unterhaltung aus",
    "audit.title": "Aktivitätsprotokoll", "audit.currentTeam": "Aktuelles Team: {name}", "audit.allActions": "Alle Aktionen", "audit.allPeople": "Alle Personen", "audit.dateRange": "Zeitraum", "audit.search": "Dateinamen, Pfade, Personen oder Zusammenfassungen suchen…", "audit.clear": "Alle Einträge löschen", "audit.loading": "Aktivitätsprotokoll wird geladen…", "audit.empty": "Keine Aktivitäten", "audit.time": "Zeit", "audit.operator": "Ausgeführt von", "audit.action": "Aktion", "audit.object": "Objekt", "audit.path": "Pfad / Änderung", "audit.result": "Ergebnis",
    "preview.quick": "Schnellauswahl", "preview.currentMode": "Aktueller Vorschaumodus des Teams:", "preview.best": "Standardvorschau", "preview.bestDetail": "Externe Dienste und lokale Komponenten kombinieren", "preview.safe": "Lokaler Sicherheitsmodus", "preview.safeDetail": "Dateien nur in kontrollierter Umgebung verarbeiten", "preview.custom": "Benutzerdefiniert", "preview.customDetail": "Vorschauquelle nach Dateityp wählen", "preview.security": "Sicherheitshinweis für vertrauliche Dateien", "preview.external": "Externe Vorschauquellen", "preview.local": "Lokale Vorschaukomponenten", "preview.enableAll": "Alle Vorschauen aktivieren", "preview.disableAll": "Alle Vorschauen deaktivieren", "preview.recommended": "Alle Empfehlungen verwenden",
    "file.root": "Stammordner",
  },
  ru: {
    "app.title": "QingDock — облачное хранилище и совместная работа",
    "settings.title": "Системные настройки", "settings.tabs.general": "Основные", "settings.tabs.preview": "Источники просмотра",
    "settings.groups.displayLanguage": "Экран и язык", "settings.groups.operation": "Управление",
    "settings.appearance.title": "Оформление", "settings.appearance.description": "Выберите режим отображения интерфейса",
    "settings.appearance.system": "Системная", "settings.appearance.light": "Светлая", "settings.appearance.dark": "Тёмная",
    "settings.language.title": "Язык системы", "settings.language.description": "Выберите язык интерфейса",
    "settings.fileView.title": "Вид файлов", "settings.fileView.description": "Выберите стандартный вид списка файлов",
    "settings.fileView.list": "Список", "settings.fileView.grid": "Значки",
    "settings.fileOpen.title": "Открытие файлов", "settings.fileOpen.description": "Выберите способ открытия на компьютере; на телефоне всегда одно нажатие",
    "settings.fileOpen.double": "Двойной щелчок", "settings.fileOpen.single": "Один щелчок",
    "settings.startup.title": "Начальная папка", "settings.startup.description": "Выберите папку, которая открывается при запуске",
    "settings.startup.root": "Корень хранилища", "settings.startup.last": "Последняя папка",
    "settings.saved": "Изменения автоматически сохраняются в этом браузере",
    "sidebar.storage": "Хранилище", "sidebar.manage": "Управление", "sidebar.switchStorage": "Сменить хранилище",
    "sidebar.chooseStorage": "Выбрать хранилище", "sidebar.noConnections": "Нет подключённых хранилищ",
    "nav.files": "Все файлы", "nav.favorites": "Избранное", "nav.shares": "Общие ссылки", "nav.trash": "Корзина",
    "nav.messages": "Сообщения", "nav.audit": "Журнал действий", "nav.settings": "Настройки",
    "connection.connected": "Подключено", "connection.checking": "Подключение", "connection.unbound": "Не подключено", "connection.error": "Ошибка подключения",
    "connection.checkingDetail": "Проверка подключения к хранилищу", "connection.unboundDetail": "Хранилище не подключено",
    "connection.errorDetail": "Не удаётся подключиться к хранилищу", "connection.pending": "Канал передачи не готов",
    "transfer.label": "Передача: {value}", "transfer.switch": "Сменить", "transfer.auto": "Автоматически",
    "transfer.direct": "Напрямую", "transfer.proxy": "Прокси",
    "theme.system": "Система", "theme.light": "Светлая", "theme.dark": "Тёмная",
    "common.bind": "Подключить", "common.view": "Открыть", "common.retry": "Повторить",
    "action.refresh": "Обновить", "action.new": "Создать", "action.download": "Скачать", "action.share": "Поделиться",
    "action.move": "Переместить", "action.rename": "Переименовать", "action.favorite": "В избранное", "action.removeFavorite": "Убрать",
    "action.delete": "Удалить", "action.theme": "Тема", "action.protect": "Защитить", "action.processing": "Обработка",
    "search.placeholder": "Поиск в хранилище...", "columns.name": "Имя", "columns.type": "Тип", "columns.size": "Размер", "columns.modified": "Изменено",
    "transferCenter.title": "Центр передачи", "transferCenter.uploadFiles": "Загрузить файлы", "transferCenter.uploadFolder": "Загрузить папку",
    "transferCenter.transferring": "Передача", "transferCenter.uploading": "Загрузка", "transferCenter.uploaded": "Загружено", "transferCenter.downloading": "Скачивание", "transferCenter.downloaded": "Скачано",
    "transferCenter.emptyUploading": "Нет активных загрузок", "transferCenter.emptyUploaded": "Нет завершённых загрузок",
    "transferCenter.emptyDownloading": "Нет активных скачиваний", "transferCenter.emptyDownloaded": "Нет завершённых скачиваний",
    "account.center": "Аккаунт", "account.team": "Управление командой", "account.storage": "Настройки хранилища", "account.permission": "Проверка разрешений",
    "account.preview": "Источники просмотра", "account.logout": "Выйти",
    "role.superAdmin": "Суперадминистратор", "role.admin": "Администратор", "role.member": "Участник", "role.loading": "Загрузка роли",
    "details.title": "Сведения", "details.collapse": "Свернуть", "details.type": "Тип", "details.modified": "Изменено",
    "details.storage": "Хранилище", "details.location": "Расположение", "details.folder": "Папка",
    "context.open": "Открыть", "context.downloadFolder": "Скачать папку", "context.rename": "Переименовать", "context.move": "Переместить",
    "context.copy": "Копировать", "context.share": "Поделиться", "context.removeFavorite": "Убрать из избранного", "context.addFavorite": "В избранное",
    "context.protect": "Защита доступа", "context.properties": "Свойства", "context.delete": "Удалить",
    "delete.title": "Переместить в корзину?", "delete.single": "Переместить {name} ({type}) в корзину?", "delete.multiple": "Переместить выбранные элементы ({count}) в корзину?",
    "delete.description": "Элементы можно восстановить из корзины. Администраторы могут удалить их навсегда.",
    "delete.folder": "папка", "delete.file": "файл", "delete.confirm": "В корзину", "common.cancel": "Отмена",
    "common.close": "Закрыть", "common.create": "Создать", "common.creating": "Создание", "common.save": "Сохранить", "common.expand": "Развернуть",
    "mkdir.title": "Новая папка", "mkdir.name": "Имя папки", "mkdir.placeholder": "Новая папка", "mkdir.location": "Текущее расположение: {path}",
    "move.title": "{action}: выбор папки", "move.description": "Выберите папку назначения", "move.target": "Назначение", "move.loading": "Загрузка папок…", "move.here": "{action} сюда", "move.progress": "Выполняется: {action}",
    "share.title": "Поделиться файлом", "share.validity": "Срок действия", "share.oneDay": "1 день", "share.sevenDays": "7 дней", "share.thirtyDays": "30 дней", "share.forever": "Бессрочно", "share.passcode": "Защита кодом", "share.passcodePlaceholder": "Задайте код из букв или цифр", "share.note": "Примечание", "share.optional": "(необязательно)", "share.notePlaceholder": "Например: материалы проекта, первая версия", "share.create": "Создать ссылку", "share.creating": "Создание", "share.publicFolder": "Папка · Создать общедоступную ссылку", "share.publicFile": "Файл · Создать общедоступную ссылку",
    "access.title": "Защита доступа к папке", "access.loading": "Загрузка настроек защиты…", "access.status": "Текущий статус:", "access.unprotected": "Не зашифровано", "access.encrypted": "Зашифровано", "access.authorized": "Доступ разрешён", "access.disabled": "Отключено", "access.mode": "Способ защиты", "access.password": "Пароль", "access.members": "Доступ участникам", "access.double": "Двойная защита", "access.scope": "Область доступа", "access.accessPassword": "Пароль доступа", "access.visibility": "Видимость папки", "access.teamPassword": "Все участники команды могут войти по паролю", "access.hiddenUnauthorized": "Скрывать от пользователей без доступа", "access.visiblePassword": "Папка видна при защите паролем", "access.save": "Сохранить настройки", "access.unsaved": "Не сохранено", "access.remove": "Снять защиту",
    "access.byRole": "Доступ по ролям", "access.specificMembers": "Выбранные участники", "access.combined": "Комбинированный доступ", "access.passwordNotNeeded": "Для доступа участников пароль не нужен", "access.passwordKeep": "Пароль задан; оставьте поле пустым, чтобы сохранить", "access.passwordPlaceholder": "Введите пароль доступа", "access.showPassword": "Показать пароль", "access.hidePassword": "Скрыть пароль", "common.reload": "Загрузить снова",
    "list.loadingMore": "Загрузка дополнительных {scope}", "list.loadError": "Не удалось загрузить {scope}; видимые элементы доступны", "list.visible": "Показано: {count} {scope}", "list.complete": "Показаны все {scope} · всего {count}", "list.loadMore": "Загрузить ещё {scope}",
    "sharePage.title": "Общие ссылки", "sharePage.active": "Активные", "sharePage.expired": "Истёкшие", "sharePage.stopped": "Остановленные", "sharePage.emptyActive": "Нет активных общих ссылок", "sharePage.emptyExpired": "Нет истёкших ссылок", "sharePage.emptyStopped": "Нет остановленных ссылок", "sharePage.fileName": "Имя файла", "sharePage.time": "Дата публикации", "sharePage.sharer": "Автор", "sharePage.visits": "Посещения", "sharePage.statusActions": "Статус / Действия",
    "trash.title": "Корзина", "trash.restore": "Восстановить", "trash.empty": "Корзина пуста", "filter.type": "Все типы", "filter.person": "Все пользователи", "filter.date": "Диапазон дат",
    "messages.title": "Сообщения", "messages.conversations": "Диалоги ({count})", "messages.search": "Поиск", "messages.select": "Выберите диалог", "messages.selectHint": "Выберите диалог в списке слева",
    "audit.title": "Журнал действий", "audit.currentTeam": "Текущая команда: {name}", "audit.allActions": "Все действия", "audit.allPeople": "Все пользователи", "audit.dateRange": "Диапазон дат", "audit.search": "Поиск по имени, пути, пользователю или описанию…", "audit.clear": "Очистить журнал", "audit.loading": "Загрузка журнала действий…", "audit.empty": "Нет записей", "audit.time": "Время", "audit.operator": "Пользователь", "audit.action": "Действие", "audit.object": "Объект", "audit.path": "Путь / Изменение", "audit.result": "Результат",
    "preview.quick": "Быстрые настройки", "preview.currentMode": "Режим просмотра команды:", "preview.best": "Стандартный просмотр", "preview.bestDetail": "Сочетание внешних сервисов и локальных компонентов", "preview.safe": "Локальный безопасный режим", "preview.safeDetail": "Обработка файлов только в контролируемой среде", "preview.custom": "Настраиваемый режим", "preview.customDetail": "Выбор источника по типу файла", "preview.security": "Предупреждение о конфиденциальных файлах", "preview.external": "Внешние источники просмотра", "preview.local": "Локальные компоненты просмотра", "preview.enableAll": "Включить весь просмотр", "preview.disableAll": "Отключить весь просмотр", "preview.recommended": "Использовать рекомендуемые",
    "file.root": "Корень",
  },
};

type I18nContextValue = {
  locale: AppLocale;
  timeZone?: string;
  timeZonePreference: string;
  setTimeZonePreference: (value: string) => void;
  localePreference: AppLocalePreference;
  setLocale: (locale: AppLocale) => void;
  setLocalePreference: (locale: AppLocalePreference) => void;
  t: (key: TranslationKey, values?: Record<string, string | number>) => string;
  tx: (source: string, values?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

const isAppLocale = (value: string | null): value is AppLocale => APP_LOCALE_OPTIONS.some((option) => option.value === value);
const isAppLocalePreference = (value: string | null): value is AppLocalePreference => value === "system" || isAppLocale(value);

const getSystemLocale = (): AppLocale => {
  if (typeof navigator === "undefined") return "zh-CN";
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const language of languages) {
    const normalized = language.trim().toLowerCase();
    if (normalized.startsWith("zh")) {
      return /(?:^|[-_])(tw|hk|mo|hant)(?:$|[-_])/.test(normalized) ? "zh-TW" : "zh-CN";
    }
    if (normalized.startsWith("ja")) return "ja";
    if (normalized.startsWith("de")) return "de";
    if (normalized.startsWith("ru")) return "ru";
    if (normalized.startsWith("en")) return "en";
  }
  return "en";
};

const resolveLocalePreference = (preference: AppLocalePreference): AppLocale => preference === "system" ? getSystemLocale() : preference;

export function I18nProvider({ children }: { children: ReactNode }) {
  const { timeZone, timeZonePreference, setTimeZonePreference } = useTimeZonePreference();
  const [locale, setLocaleState] = useState<AppLocale>("zh-CN");
  const [localePreference, setLocalePreferenceState] = useState<AppLocalePreference>("system");
  const [preferenceHydrated, setPreferenceHydrated] = useState(false);

  useEffect(() => {
    let preference: AppLocalePreference = "system";
    try {
      const stored = localStorage.getItem(APP_LOCALE_STORE_KEY);
      if (isAppLocalePreference(stored)) preference = stored;
    } catch {
      // Keep following the system when browser storage is unavailable.
    }
    // Hydrate browser-only preferences after the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocalePreferenceState(preference);
    setLocaleState(resolveLocalePreference(preference));
    setPreferenceHydrated(true);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== APP_LOCALE_STORE_KEY || !isAppLocalePreference(event.newValue)) return;
      setLocalePreferenceState(event.newValue);
      setLocaleState(resolveLocalePreference(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!preferenceHydrated) return;
    const syncResolvedLocale = () => setLocaleState(resolveLocalePreference(localePreference));
    syncResolvedLocale();
    if (localePreference === "system") window.addEventListener("languagechange", syncResolvedLocale);
    try {
      localStorage.setItem(APP_LOCALE_STORE_KEY, localePreference);
    } catch {
      // The active session still uses the selected preference.
    }
    return () => window.removeEventListener("languagechange", syncResolvedLocale);
  }, [localePreference, preferenceHydrated]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translations[locale]["app.title"];
  }, [locale]);

  const setLocalePreference = useCallback((next: AppLocalePreference) => setLocalePreferenceState(next), []);
  const setLocale = useCallback((next: AppLocale) => setLocalePreferenceState(next), []);
  const t = useCallback((key: TranslationKey, values?: Record<string, string | number>) => {
    let message = translations[locale][key] ?? zhCN[key];
    if (values) {
      for (const [name, value] of Object.entries(values)) message = message.replaceAll(`{${name}}`, String(value));
    }
    return message;
  }, [locale]);
  const tx = useCallback((source: string, values?: Record<string, string | number>) => translateWorkspaceText(locale, source, values), [locale]);

  const value = useMemo(() => ({ locale, localePreference, setLocale, setLocalePreference, timeZone, timeZonePreference, setTimeZonePreference, t, tx }), [locale, localePreference, setLocale, setLocalePreference, timeZone, timeZonePreference, setTimeZonePreference, t, tx]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used within I18nProvider");
  return value;
}
