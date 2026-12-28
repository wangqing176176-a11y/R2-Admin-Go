import {
  EMAIL_CODE_LENGTH,
  EMAIL_CODE_MAX_LENGTH,
  normalizeVerificationCode,
  pasteVerificationCode,
  verificationSlotAt,
  verificationSlotSelection,
} from "/assets/verification-code.mjs?v=20261228-otp8";

const group = document.querySelector("[data-email-code]");
const input = group?.querySelector("input[name=emailCode]");
const grid = group?.querySelector(".r2-code-slots");

if (group && input && grid) {
  const minSlots = EMAIL_CODE_LENGTH;
  input.maxLength = EMAIL_CODE_MAX_LENGTH;

  const render = () => {
    const value = input.value;
    const count = Math.max(minSlots, value.length);
    if (grid.children.length !== count) {
      const cells = Array.from({ length: count }, () => {
        const cell = document.createElement("span");
        cell.className = "r2-code-slot";
        return cell;
      });
      grid.replaceChildren(...cells);
    }
    group.dataset.slots = String(count);
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? start;
    Array.from(grid.children).forEach((cell, index) => {
      cell.textContent = value[index] ?? "";
      cell.dataset.active = String(start === end ? index === Math.min(start, count - 1) : index >= start && index < end);
    });
  };

  const updateValue = () => {
    const raw = input.value;
    const next = normalizeVerificationCode(raw, EMAIL_CODE_MAX_LENGTH);
    const cursor = normalizeVerificationCode(raw.slice(0, input.selectionStart ?? raw.length), EMAIL_CODE_MAX_LENGTH).length;
    if (raw !== next) {
      input.value = next;
      input.setSelectionRange(cursor, cursor);
    }
    render();
  };

  input.addEventListener("input", updateValue);
  input.addEventListener("change", updateValue);
  input.addEventListener("focus", render);
  input.addEventListener("select", render);
  input.addEventListener("keyup", render);
  input.addEventListener("click", event => {
    if (event.detail) {
      const { start, end } = verificationSlotSelection(verificationSlotAt(grid.children, event.clientX), input.value.length);
      input.setSelectionRange(start, end);
    }
    render();
  });
  input.addEventListener("paste", event => {
    event.preventDefault();
    const result = pasteVerificationCode(input.value, event.clipboardData?.getData("text") ?? "", input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, minSlots, EMAIL_CODE_MAX_LENGTH);
    input.value = result.value;
    input.setSelectionRange(result.cursor, result.cursor);
    render();
  });
  window.addEventListener("pageshow", updateValue);
  updateValue();
}
