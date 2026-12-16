(function () {
  "use strict";

  const root = document.documentElement;
  const storageKey = "r2_admin_theme_v1";
  const modes = ["system", "light", "dark"];
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  let parentRoot = null;

  try {
    if (window.parent !== window) parentRoot = window.parent.document.documentElement;
  } catch {
    // A cross-origin preview uses the saved/system theme.
  }

  const readPreference = (fallback = "system") => {
    try {
      const stored = localStorage.getItem(storageKey);
      return modes.includes(stored) ? stored : "system";
    } catch {
      return fallback;
    }
  };
  let preference = readPreference();
  const renderControls = () => {
    const trigger = document.querySelector(".theme-control");
    if (!trigger) return;
    document.querySelectorAll("[data-theme-mode]").forEach((button) => {
      const active = button.dataset.themeMode === preference;
      button.setAttribute("aria-checked", String(active));
      if (active) {
        const title = document.querySelector(".theme-picker [role=menu]").getAttribute("aria-label");
        trigger.title = title + " · " + button.textContent.trim();
        trigger.setAttribute("aria-label", trigger.title);
      }
    });
    trigger.querySelectorAll("[data-theme-icon]").forEach((icon) => {
      icon.toggleAttribute("hidden", icon.dataset.themeIcon !== preference);
    });
  };
  const syncTheme = () => {
    preference = readPreference(preference);
    const dark = parentRoot ? parentRoot.classList.contains("dark") : preference === "dark" || (preference === "system" && systemTheme.matches);
    root.classList.toggle("dark", dark);
    renderControls();
  };
  const applyPreference = (mode) => {
    if (!modes.includes(mode)) return;
    preference = mode;
    try {
      localStorage.setItem(storageKey, mode);
    } catch {
      // Keep the selection for this page when storage is unavailable.
    }
    root.classList.toggle("dark", mode === "dark" || (mode === "system" && systemTheme.matches));
    renderControls();
    if (parentRoot) {
      window.parent.dispatchEvent(new CustomEvent("qingdock:themechange", { detail: { mode } }));
    }
  };

  // Resolve appearance in the head before the first paint.
  syncTheme();
  if (parentRoot) {
    new MutationObserver(syncTheme).observe(parentRoot, { attributes: true, attributeFilter: ["class"] });
  } else {
    systemTheme.addEventListener("change", syncTheme);
  }
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null) syncTheme();
  });
  window.addEventListener("qingdock:localechange", renderControls);

  document.addEventListener("DOMContentLoaded", () => {
    renderControls();
    document.querySelectorAll("[data-theme-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        applyPreference(button.dataset.themeMode);
        const dropdown = button.closest("details");
        dropdown.open = false;
        dropdown.querySelector("summary").focus();
      });
    });

    const dropdowns = document.querySelectorAll(".nav-dropdown");
    const closeOthers = (target) => {
      dropdowns.forEach((dropdown) => {
        if (!dropdown.contains(target)) dropdown.open = false;
      });
    };
    document.addEventListener("click", (event) => closeOthers(event.target));
    document.addEventListener("focusin", (event) => closeOthers(event.target));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const open = document.querySelector(".nav-dropdown[open]");
      if (open) {
        open.open = false;
        open.querySelector("summary").focus();
      }
    });

    dropdowns.forEach((dropdown) => {
      const items = [...dropdown.querySelectorAll('[role="menuitemradio"]')];
      if (!items.length) return;
      const trigger = dropdown.querySelector("summary");
      trigger.addEventListener("click", (event) => {
        if (event.detail !== 0 || dropdown.open) return;
        // Keyboard activation starts on the selected option.
        event.preventDefault();
        closeOthers(trigger);
        dropdown.open = true;
        dropdown.querySelector('[aria-checked="true"]').focus();
      });
      dropdown.addEventListener("keydown", (event) => {
        const current = items.indexOf(document.activeElement);
        let next;
        switch (event.key) {
          case "Home": next = 0; break;
          case "End": next = items.length - 1; break;
          case "ArrowDown": next = (current + 1) % items.length; break;
          case "ArrowUp": next = current <= 0 ? items.length - 1 : current - 1; break;
          default: return;
        }
        event.preventDefault();
        dropdown.open = true;
        items[next].focus();
      });
    });
  });
})();
