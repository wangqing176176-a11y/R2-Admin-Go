import { Fragment } from "react";
import emojiRegex from "emoji-regex";
import sprites from "@/lib/emoji/sprites.json";

const index = sprites.index as Record<string, number[]>;
export const emojiKey = (emoji: string) => Array.from(emoji)
  .map(char => char.codePointAt(0)!.toString(16)).filter(code => code !== "fe0f").join("-");

export default function MessageEmojiText({ text }: { text: string }) {
  const matches = [...text.matchAll(emojiRegex())];
  let end = 0;
  return <>{matches.map(match => {
    const before = text.slice(end, match.index);
    end = match.index + match[0].length;
    const coords = index[emojiKey(match[0])];
    return <Fragment key={match.index}>{before}{coords ? <span role="img" aria-label={match[0]}
      className="inline-block align-[-0.2em]" style={{
        width: "1.25em", height: "1.25em", backgroundImage: "url(/emoji/twitter-16.png)",
        backgroundSize: `${sprites.cols * 100}% ${sprites.rows * 100}%`,
        backgroundPosition: `${coords[0] / (sprites.cols - 1) * 100}% ${coords[1] / (sprites.rows - 1) * 100}%`,
      }}><span className="sr-only">{match[0]}</span></span> : match[0]}</Fragment>;
  })}{text.slice(end)}</>;
}
