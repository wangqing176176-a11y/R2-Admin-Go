"use client";

import { useEffect, useRef } from "react";

export default function EmojiMartPicker({ data, i18n, theme, onEmojiSelect, onError }: {
  data: object; i18n: object; theme: "light" | "dark";
  onEmojiSelect: (emoji: { native: string }) => void; onError: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const select = useRef(onEmojiSelect);
  const error = useRef(onError);
  useEffect(() => { select.current = onEmojiSelect; error.current = onError; }, [onEmojiSelect, onError]);
  useEffect(() => {
    let active = true;
    const root = container.current;
    import("emoji-mart").then(({ Picker }) => {
      if (!active || !root) return;
      const picker = new Picker({
        data, i18n, theme, set: "twitter", getSpritesheetURL: () => "/emoji/twitter-16.png",
        dynamicWidth: true, perLine: 8, emojiButtonSize: 48, emojiSize: 26, icons: "outline",
        maxFrequentRows: 1, previewPosition: "none", skinTonePosition: "search", noCountryFlags: false,
        categoryIcons: Object.fromEntries(["people", "nature", "foods", "activity", "places", "objects", "symbols", "flags"]
          .map(category => [category, { src: `/emoji/categories/${category}.png` }])),
        onEmojiSelect: (emoji: { native: string }) => select.current(emoji),
      });
      const element = picker as unknown as HTMLElement;
      element.style.cssText = "width:100%;height:100%;min-height:0;--border-radius:0;--shadow:none;--category-icon-size:22px;--font-size:14px";
      root.replaceChildren(element);
    }).catch(() => { if (active) error.current(); });
    return () => { active = false; root?.replaceChildren(); };
  }, [data, i18n, theme]);
  return <div ref={container} className="min-h-0 w-full flex-1" />;
}
