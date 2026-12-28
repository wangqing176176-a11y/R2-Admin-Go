"use client";

import { useState, type ClipboardEvent, type MouseEvent } from "react";
import { normalizeVerificationCode, pasteVerificationCode, verificationSlotAt, verificationSlotSelection } from "@/public/assets/verification-code.mjs";

export { EMAIL_CODE_LENGTH, EMAIL_CODE_MAX_LENGTH } from "@/public/assets/verification-code.mjs";

type Props = {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  length?: number;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
};

// Render separate boxes while retaining native editing, keyboard navigation, paste
// and mobile one-time-code autofill in a single accessible field.
export default function VerificationCodeInput({ id, name, value, onChange, length = 6, maxLength = length, disabled = false, autoFocus = false, invalid = false, describedBy, className = "" }: Props) {
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const slots = Math.max(length, Math.min(maxLength, value.length));
  const syncSelection = (input: HTMLInputElement) => {
    const start = input.selectionStart ?? value.length;
    setSelection({ start, end: input.selectionEnd ?? start });
  };
  const select = (input: HTMLInputElement, start: number, end = start) => {
    input.setSelectionRange(start, end);
    setSelection({ start, end });
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const input = event.currentTarget;
    const result = pasteVerificationCode(value, event.clipboardData.getData("text"), input.selectionStart ?? value.length, input.selectionEnd ?? value.length, length, maxLength);
    input.value = result.value;
    onChange(result.value);
    select(input, result.cursor);
  };
  const onClick = (event: MouseEvent<HTMLInputElement>) => {
    if (!event.detail) return;
    const input = event.currentTarget;
    const cells = input.parentElement?.querySelectorAll(".r2-code-slot");
    if (!cells?.length) return;
    const { start, end } = verificationSlotSelection(verificationSlotAt(cells, event.clientX), value.length);
    select(input, start, end);
  };

  return <div className={"r2-code-input " + className} data-slots={slots} data-invalid={invalid} data-disabled={disabled}>
    <div className="r2-code-slots" aria-hidden="true">
      {Array.from({ length: slots }, (_, index) => <span key={index} className="r2-code-slot" data-active={selection.start === selection.end ? index === Math.min(selection.start, slots - 1) : index >= selection.start && index < selection.end}>{value[index] ?? ""}</span>)}
    </div>
    <input id={id} name={name} className="r2-code-native" type="text" inputMode="numeric" autoComplete="one-time-code" spellCheck={false} autoFocus={autoFocus} disabled={disabled}
      value={value} maxLength={maxLength} aria-invalid={invalid} aria-describedby={describedBy}
      onFocus={e => syncSelection(e.currentTarget)} onSelect={e => syncSelection(e.currentTarget)} onClick={onClick} onPaste={onPaste}
      onChange={e => {
        const input = e.currentTarget;
        const next = normalizeVerificationCode(input.value, maxLength);
        const cursor = normalizeVerificationCode(input.value.slice(0, input.selectionStart ?? input.value.length), maxLength).length;
        if (input.value !== next) input.value = next;
        onChange(next);
        select(input, Math.min(cursor, next.length));
      }} />
  </div>;
}
