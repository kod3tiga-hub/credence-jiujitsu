/**
 * Schedule Manager undo / redo shortcuts: Ctrl+Z undoes,
 * Ctrl+Y or Ctrl+Shift+Z redoes, ⌘ instead of Ctrl on a Mac. They are off while typing in a
 * field and while a dialog is open, so the browser's own text undo and the dialog keep the keys.
 */

export type UndoKeyAction = "undo" | "redo";

type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** What a key press asks for, or null when it is not an undo / redo shortcut. */
export function undoKeyAction(event: KeyLike): UndoKeyAction | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !event.shiftKey) return "redo";
  return null;
}

/** A field the person is typing in: there Ctrl+Z undoes their typing, not the schedule. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  const element = target as HTMLElement;
  if (element.isContentEditable) return true;
  return !!element.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox'], [role='combobox']");
}

/** A dialog, confirm or menu is open (Radix marks each open one). */
export function isDialogOpen(root: ParentNode = document): boolean {
  return !!root.querySelector(
    "[role='dialog'][data-state='open'], [role='alertdialog'][data-state='open'], [role='menu'][data-state='open'], [role='listbox']",
  );
}

export function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
    || navigator.platform
    || navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** The shortcut each button shows. */
export function undoShortcutLabels(apple = isApplePlatform()) {
  return apple
    ? { undo: "⌘Z", redo: "⇧⌘Z" }
    : { undo: "Ctrl+Z", redo: "Ctrl+Y" };
}
