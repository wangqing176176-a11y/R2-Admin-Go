(function () {
  "use strict";

  const STORAGE_KEY = "r2_admin_interface_language_v1";
  const SUPPORTED_LOCALES = ["zh-CN", "zh-TW", "en", "ja", "de", "ru"];

  const messages = {
    "zh-CN": {
      announcement: "公告", theme: "主题模式", themeSystem: "跟随系统", themeLight: "浅色模式", themeDark: "深色模式",
      pageTitle: "QingDock - 统一云存储与文件协作平台", siteNavigation: "网站导航", home: "返回首页", openNavigation: "打开导航菜单", closeNavigation: "关闭导航菜单", mainNavigation: "主导航",
      warningTitle: "严禁传输涉黄、侵权等违法违规数据、文件或媒体", warningText: "请遵守网络安全与相关法律法规，严禁通过本平台上传、存储、分享、传输任何违法违规、侵权及不良信息数据，共同维护安全合规的文件管理环境。",
      language: "语言", switchLanguage: "切换语言", followSystem: "跟随系统", authModule: "登录注册模块", loginTitle: "欢迎使用", registerTitle: "注册账号",
      emailLabel: "邮箱账号", emailPlaceholder: "请输入邮箱账号", passwordLabel: "登录密码", loginPasswordPlaceholder: "请输入登录密码", registerPasswordPlaceholder: "请设置登录密码", showPassword: "显示密码", hidePassword: "隐藏密码",
      rememberMe: "记住登录状态", forgotPassword: "忘记密码", loginButton: "登录", noAccount: "还没有账号？", registerNow: "立即注册", verificationCode: "邮箱验证码", codePlaceholder: "请输入验证码", sendCode: "发送验证码", resendIn: "{seconds}s 后重发",
      agreePrefix: "我已阅读并同意", allTerms: "「本站全部条款」", registerButton: "注册", hasAccount: "已有账号？", loginNow: "去登录",
      termsTitle: "本站条款与协议", userAgreement: "用户协议", privacyPolicy: "隐私政策", disclaimer: "免责声明", thirdParty: "第三方服务", loading: "加载中...", contentLoading: "内容加载中...", disagree: "不同意", agreeAll: "我已阅读理解并同意全部条款",
      emailPasswordRequired: "请输入邮箱和密码", loginFailed: "登录失败，请重试。", registerFailed: "注册失败，请重试。", codeSent: "注册验证码已发送，请查收邮箱", sendCodeFailed: "发送注册验证码失败，请重试。"
    },
    "zh-TW": {
      announcement: "公告", theme: "主題模式", themeSystem: "跟隨系統", themeLight: "淺色模式", themeDark: "深色模式",
      pageTitle: "QingDock - 統一雲端儲存與檔案協作平台", siteNavigation: "網站導覽", home: "返回首頁", openNavigation: "開啟導覽選單", closeNavigation: "關閉導覽選單", mainNavigation: "主導覽",
      warningTitle: "嚴禁傳輸色情、侵權或其他違法資料、檔案及媒體", warningText: "請遵守網路安全與相關法律法規，嚴禁透過本平台上傳、儲存、分享或傳輸任何違法、侵權及不良資訊，共同維護安全合規的檔案管理環境。",
      language: "語言", switchLanguage: "切換語言", followSystem: "跟隨系統", authModule: "登入註冊模組", loginTitle: "歡迎使用", registerTitle: "註冊帳號",
      emailLabel: "電子郵件", emailPlaceholder: "請輸入電子郵件", passwordLabel: "登入密碼", loginPasswordPlaceholder: "請輸入登入密碼", registerPasswordPlaceholder: "請設定登入密碼", showPassword: "顯示密碼", hidePassword: "隱藏密碼",
      rememberMe: "記住登入狀態", forgotPassword: "忘記密碼", loginButton: "登入", noAccount: "還沒有帳號？", registerNow: "立即註冊", verificationCode: "郵件驗證碼", codePlaceholder: "請輸入驗證碼", sendCode: "傳送驗證碼", resendIn: "{seconds}s 後重傳",
      agreePrefix: "我已閱讀並同意", allTerms: "「本站全部條款」", registerButton: "註冊", hasAccount: "已有帳號？", loginNow: "前往登入",
      termsTitle: "本站條款與協議", userAgreement: "使用者協議", privacyPolicy: "隱私權政策", disclaimer: "免責聲明", thirdParty: "第三方服務", loading: "載入中...", contentLoading: "內容載入中...", disagree: "不同意", agreeAll: "我已閱讀、理解並同意全部條款",
      emailPasswordRequired: "請輸入電子郵件和密碼", loginFailed: "登入失敗，請再試一次。", registerFailed: "註冊失敗，請再試一次。", codeSent: "註冊驗證碼已傳送，請查收郵件", sendCodeFailed: "驗證碼傳送失敗，請再試一次。"
    },
    en: {
      announcement: "Notice", theme: "Appearance", themeSystem: "System", themeLight: "Light", themeDark: "Dark",
      pageTitle: "QingDock - Unified Cloud Storage and File Collaboration", siteNavigation: "Site navigation", home: "Back to home", openNavigation: "Open navigation menu", closeNavigation: "Close navigation menu", mainNavigation: "Main navigation",
      warningTitle: "Do not transmit illegal, infringing, or harmful files or media", warningText: "Follow applicable cybersecurity laws and regulations. Do not upload, store, share, or transmit illegal, infringing, or harmful content through this platform.",
      language: "Language", switchLanguage: "Switch language", followSystem: "Use system language", authModule: "Sign in or register", loginTitle: "Welcome", registerTitle: "Create account",
      emailLabel: "Email", emailPlaceholder: "Enter your email", passwordLabel: "Password", loginPasswordPlaceholder: "Enter your password", registerPasswordPlaceholder: "Create a password", showPassword: "Show password", hidePassword: "Hide password",
      rememberMe: "Keep me signed in", forgotPassword: "Forgot password?", loginButton: "Sign in", noAccount: "New to QingDock?", registerNow: "Create account", verificationCode: "Email verification code", codePlaceholder: "Enter verification code", sendCode: "Send code", resendIn: "Resend in {seconds}s",
      agreePrefix: "I have read and agree to", allTerms: "all terms", registerButton: "Register", hasAccount: "Already have an account?", loginNow: "Sign in",
      termsTitle: "Terms and policies", userAgreement: "User Agreement", privacyPolicy: "Privacy Policy", disclaimer: "Disclaimer", thirdParty: "Third-party Services", loading: "Loading...", contentLoading: "Loading content...", disagree: "Disagree", agreeAll: "I have read, understood, and agree to all terms",
      emailPasswordRequired: "Enter your email and password", loginFailed: "Sign-in failed. Please try again.", registerFailed: "Registration failed. Please try again.", codeSent: "Verification code sent. Check your email.", sendCodeFailed: "Could not send the verification code. Please try again."
    },
    ja: {
      announcement: "お知らせ", theme: "外観", themeSystem: "システム", themeLight: "ライト", themeDark: "ダーク",
      pageTitle: "QingDock - クラウドストレージとファイル共同作業", siteNavigation: "サイトナビゲーション", home: "ホームに戻る", openNavigation: "ナビゲーションを開く", closeNavigation: "ナビゲーションを閉じる", mainNavigation: "メインナビゲーション",
      warningTitle: "違法・権利侵害・有害なデータやファイルの送信は禁止されています", warningText: "サイバーセキュリティおよび関連法令を遵守してください。本プラットフォームを通じた違法、権利侵害、有害な情報のアップロード、保存、共有、送信は禁止されています。",
      language: "言語", switchLanguage: "言語を切り替える", followSystem: "システム設定に従う", authModule: "ログイン・登録", loginTitle: "ようこそ", registerTitle: "アカウント登録",
      emailLabel: "メールアドレス", emailPlaceholder: "メールアドレスを入力", passwordLabel: "パスワード", loginPasswordPlaceholder: "パスワードを入力", registerPasswordPlaceholder: "パスワードを設定", showPassword: "パスワードを表示", hidePassword: "パスワードを隠す",
      rememberMe: "ログイン状態を保持", forgotPassword: "パスワードをお忘れですか？", loginButton: "ログイン", noAccount: "アカウントをお持ちでないですか？", registerNow: "新規登録", verificationCode: "メール認証コード", codePlaceholder: "認証コードを入力", sendCode: "コードを送信", resendIn: "{seconds}秒後に再送",
      agreePrefix: "以下を読み、同意します：", allTerms: "すべての規約", registerButton: "登録", hasAccount: "アカウントをお持ちですか？", loginNow: "ログイン",
      termsTitle: "利用規約とポリシー", userAgreement: "利用規約", privacyPolicy: "プライバシーポリシー", disclaimer: "免責事項", thirdParty: "第三者サービス", loading: "読み込み中...", contentLoading: "コンテンツを読み込み中...", disagree: "同意しない", agreeAll: "すべての規約を読み、理解し、同意します",
      emailPasswordRequired: "メールアドレスとパスワードを入力してください", loginFailed: "ログインできませんでした。もう一度お試しください。", registerFailed: "登録できませんでした。もう一度お試しください。", codeSent: "認証コードを送信しました。メールをご確認ください。", sendCodeFailed: "認証コードを送信できませんでした。もう一度お試しください。"
    },
    de: {
      announcement: "Hinweis", theme: "Darstellung", themeSystem: "System", themeLight: "Hell", themeDark: "Dunkel",
      pageTitle: "QingDock - Cloud-Speicher und Dateizusammenarbeit", siteNavigation: "Seitennavigation", home: "Zur Startseite", openNavigation: "Navigationsmenü öffnen", closeNavigation: "Navigationsmenü schließen", mainNavigation: "Hauptnavigation",
      warningTitle: "Illegale, rechtsverletzende oder schädliche Dateien dürfen nicht übertragen werden", warningText: "Beachten Sie die geltenden Gesetze zur Cybersicherheit. Laden, speichern, teilen oder übertragen Sie keine illegalen, rechtsverletzenden oder schädlichen Inhalte über diese Plattform.",
      language: "Sprache", switchLanguage: "Sprache wechseln", followSystem: "Systemsprache verwenden", authModule: "Anmelden oder registrieren", loginTitle: "Willkommen", registerTitle: "Konto erstellen",
      emailLabel: "E-Mail", emailPlaceholder: "E-Mail-Adresse eingeben", passwordLabel: "Passwort", loginPasswordPlaceholder: "Passwort eingeben", registerPasswordPlaceholder: "Passwort festlegen", showPassword: "Passwort anzeigen", hidePassword: "Passwort ausblenden",
      rememberMe: "Angemeldet bleiben", forgotPassword: "Passwort vergessen?", loginButton: "Anmelden", noAccount: "Noch kein Konto?", registerNow: "Konto erstellen", verificationCode: "E-Mail-Bestätigungscode", codePlaceholder: "Bestätigungscode eingeben", sendCode: "Code senden", resendIn: "In {seconds}s erneut senden",
      agreePrefix: "Ich habe Folgendes gelesen und stimme zu:", allTerms: "alle Bedingungen", registerButton: "Registrieren", hasAccount: "Bereits registriert?", loginNow: "Anmelden",
      termsTitle: "Bedingungen und Richtlinien", userAgreement: "Nutzungsbedingungen", privacyPolicy: "Datenschutz", disclaimer: "Haftungsausschluss", thirdParty: "Drittanbieter", loading: "Wird geladen...", contentLoading: "Inhalt wird geladen...", disagree: "Ablehnen", agreeAll: "Ich habe alle Bedingungen gelesen, verstanden und stimme ihnen zu",
      emailPasswordRequired: "E-Mail und Passwort eingeben", loginFailed: "Anmeldung fehlgeschlagen. Bitte erneut versuchen.", registerFailed: "Registrierung fehlgeschlagen. Bitte erneut versuchen.", codeSent: "Bestätigungscode gesendet. Prüfen Sie Ihre E-Mails.", sendCodeFailed: "Bestätigungscode konnte nicht gesendet werden. Bitte erneut versuchen."
    },
    ru: {
      announcement: "Объявление", theme: "Оформление", themeSystem: "Системное", themeLight: "Светлое", themeDark: "Тёмное",
      pageTitle: "QingDock — облачное хранилище и совместная работа", siteNavigation: "Навигация по сайту", home: "На главную", openNavigation: "Открыть меню", closeNavigation: "Закрыть меню", mainNavigation: "Главная навигация",
      warningTitle: "Запрещена передача незаконных, нарушающих права или вредоносных файлов", warningText: "Соблюдайте применимые законы о кибербезопасности. Не загружайте, не храните, не публикуйте и не передавайте через платформу незаконные, нарушающие права или вредоносные материалы.",
      language: "Язык", switchLanguage: "Сменить язык", followSystem: "Как в системе", authModule: "Вход или регистрация", loginTitle: "Добро пожаловать", registerTitle: "Создать аккаунт",
      emailLabel: "Эл. почта", emailPlaceholder: "Введите адрес эл. почты", passwordLabel: "Пароль", loginPasswordPlaceholder: "Введите пароль", registerPasswordPlaceholder: "Создайте пароль", showPassword: "Показать пароль", hidePassword: "Скрыть пароль",
      rememberMe: "Оставаться в системе", forgotPassword: "Забыли пароль?", loginButton: "Войти", noAccount: "Нет аккаунта?", registerNow: "Создать аккаунт", verificationCode: "Код из письма", codePlaceholder: "Введите код", sendCode: "Отправить код", resendIn: "Повторно через {seconds} с",
      agreePrefix: "Я прочитал(-а) и принимаю", allTerms: "все условия", registerButton: "Зарегистрироваться", hasAccount: "Уже есть аккаунт?", loginNow: "Войти",
      termsTitle: "Условия и политики", userAgreement: "Пользовательское соглашение", privacyPolicy: "Политика конфиденциальности", disclaimer: "Отказ от ответственности", thirdParty: "Сторонние сервисы", loading: "Загрузка...", contentLoading: "Загрузка содержимого...", disagree: "Не принимаю", agreeAll: "Я прочитал(-а), понял(-а) и принимаю все условия",
      emailPasswordRequired: "Введите эл. почту и пароль", loginFailed: "Не удалось войти. Повторите попытку.", registerFailed: "Не удалось зарегистрироваться. Повторите попытку.", codeSent: "Код отправлен. Проверьте почту.", sendCodeFailed: "Не удалось отправить код. Повторите попытку."
    }
  };

  function isSupportedLocale(value) {
    return SUPPORTED_LOCALES.includes(value);
  }

  function getSystemLocale() {
    const languages = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (const language of languages) {
      const normalized = String(language || "").trim().toLowerCase();
      if (normalized.startsWith("zh")) return /(?:^|[-_])(tw|hk|mo|hant)(?:$|[-_])/.test(normalized) ? "zh-TW" : "zh-CN";
      if (normalized.startsWith("ja")) return "ja";
      if (normalized.startsWith("de")) return "de";
      if (normalized.startsWith("ru")) return "ru";
      if (normalized.startsWith("en")) return "en";
    }
    return "en";
  }

  function readPreference() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored === "system" || isSupportedLocale(stored) ? stored : "system";
    } catch {
      return "system";
    }
  }

  let preference = readPreference();
  let locale = preference === "system" ? getSystemLocale() : preference;

  function t(key, values) {
    let message = (messages[locale] && messages[locale][key]) || messages["zh-CN"][key] || key;
    Object.entries(values || {}).forEach(([name, value]) => {
      message = message.replaceAll(`{${name}}`, String(value));
    });
    return message;
  }

  function applyDocumentTranslations() {
    document.documentElement.lang = locale;
    document.title = t("pageTitle");
    document.querySelectorAll("[data-i18n]").forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
      element.setAttribute("placeholder", t(element.dataset.i18nPlaceholder));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
      element.setAttribute("aria-label", t(element.dataset.i18nAria));
    });
    document.querySelectorAll("[data-i18n-title]").forEach((element) => {
      element.setAttribute("title", t(element.dataset.i18nTitle));
    });
    document.querySelectorAll("[data-language]").forEach((button) => {
      button.setAttribute("aria-checked", String(button.dataset.language === preference));
    });
    // Show the resolved language in the header, but keep the preference checked in the menu.
    const language = document.querySelector(`[data-language="${locale}"]`).textContent;
    const trigger = document.querySelector(".language-picker summary");
    trigger.querySelector(".language-current").textContent = language;
    trigger.setAttribute("aria-label", `${t("switchLanguage")} · ${language}`);
    trigger.title = t("switchLanguage");
  }

  function applyPreference(nextPreference, persist) {
    preference = nextPreference === "system" || isSupportedLocale(nextPreference) ? nextPreference : "system";
    locale = preference === "system" ? getSystemLocale() : preference;
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, preference);
      } catch {
        // Keep the selection for the current page when storage is unavailable.
      }
    }
    applyDocumentTranslations();
    window.dispatchEvent(new CustomEvent("qingdock:localechange", { detail: { locale, preference } }));
  }

  window.QingDockLandingI18n = {
    t,
    getLocale: () => locale,
    getPreference: () => preference,
    applyPreference
  };

  applyPreference(preference, true);

  document.querySelectorAll("[data-language]").forEach((button) => {
    button.addEventListener("click", () => {
      applyPreference(button.dataset.language, true);
      const dropdown = button.closest("details");
      dropdown.open = false;
      dropdown.querySelector("summary").focus();
    });
  });
  window.addEventListener("languagechange", () => {
    if (preference === "system") applyPreference("system", false);
  });
})();
