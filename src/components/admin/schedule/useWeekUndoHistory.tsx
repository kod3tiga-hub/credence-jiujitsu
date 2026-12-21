import { useCallback, useRef, useState } from "react";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { TOAST_ACTION_CLS } from "@/components/shared/failureToast";

/**
 * One saved This Week change that can be taken back: a drag, a class chip or a
 * coach / guest chip. `undo` writes the old values back (the toast's Undo path) and
 * resolves false when it did not undo (it showed its own reason). `replay` saves the same drop
 * again for Redo, through the same checks and confirms as the first time, and resolves whether it
 * saved - it records its own new step, so Undo works on it again.
 */
export interface WeekChange {
  title: string;
  undo: () => Promise<boolean>;
  replay: () => Promise<boolean>;
}

interface Entry extends WeekChange {
  id: number;
}

/** Pure moves on the two lists. */
export interface WeekHistoryLists {
  past: Entry[];
  future: Entry[];
}

/** A new change: the redo list is gone, as in any editor - unless it is the redo itself. */
export function recordWeekStep(lists: WeekHistoryLists, entry: Entry, redoing: boolean): WeekHistoryLists {
  return { past: [...lists.past, entry], future: redoing ? lists.future : [] };
}

/** An undone change moves to the front of the redo list. */
export function markWeekUndone(lists: WeekHistoryLists, id: number): WeekHistoryLists {
  const entry = lists.past.find((item) => item.id === id);
  if (!entry) return lists;
  return { past: lists.past.filter((item) => item.id !== id), future: [entry, ...lists.future] };
}

/** A redone change leaves the redo list (its replay already recorded the new step). */
export function markWeekRedone(lists: WeekHistoryLists, id: number): WeekHistoryLists {
  return { ...lists, future: lists.future.filter((item) => item.id !== id) };
}

const EMPTY: WeekHistoryLists = { past: [], future: [] };

/**
 * The This Week undo / redo history: the saved changes since the page opened, in order. It lives in
 * the page, so leaving the page loses it; the page clears it when the viewed week changes.
 */
export function useWeekUndoHistory() {
  const [lists, setListsState] = useState<WeekHistoryLists>(EMPTY);
  // The async undo / redo read the lists as they are now, not as they were when the key was pressed.
  const listsRef = useRef<WeekHistoryLists>(EMPTY);
  const nextId = useRef(1);
  const redoing = useRef(false);
  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);

  const setLists = (change: (current: WeekHistoryLists) => WeekHistoryLists) => {
    listsRef.current = change(listsRef.current);
    setListsState(listsRef.current);
  };

  const setBusy = (value: boolean) => {
    busyRef.current = value;
    setBusyState(value);
  };

  /** Undo one recorded change (the newest from the keys or the button, a given one from its toast). */
  const undoEntry = useCallback(async (id: number): Promise<boolean> => {
    if (busyRef.current) return false;
    if (!listsRef.current.past.some((item) => item.id === id)) return false;
    const entry = listsRef.current.past.find((item) => item.id === id)!;
    setBusy(true);
    try {
      if (!(await entry.undo())) return false;
      setLists((current) => markWeekUndone(current, id));
      return true;
    } finally {
      setBusy(false);
    }
  }, []);

  /** A saved change: it joins the history and gets the Undo toast. */
  const record = useCallback((change: WeekChange) => {
    const entry: Entry = { ...change, id: nextId.current++ };
    setLists((current) => recordWeekStep(current, entry, redoing.current));
    toast({
      title: change.title,
      action: (
        <ToastAction
          altText="Undo"
          className={TOAST_ACTION_CLS}
          onClick={async () => {
            if (await undoEntry(entry.id)) toast({ title: "Action undone" });
          }}
        >
          Undo
        </ToastAction>
      ),
      duration: 5000,
    });
  }, [undoEntry]);

  const undo = useCallback(async () => {
    const latest = listsRef.current.past[listsRef.current.past.length - 1];
    if (!latest) return;
    if (await undoEntry(latest.id)) toast({ title: "Action undone", description: latest.title });
  }, [undoEntry]);

  const redo = useCallback(async () => {
    const next = listsRef.current.future[0];
    if (!next || busyRef.current) return;
    setBusy(true);
    redoing.current = true;
    try {
      if (await next.replay()) setLists((current) => markWeekRedone(current, next.id));
    } finally {
      redoing.current = false;
      setBusy(false);
    }
  }, []);

  const clear = useCallback(() => setLists(() => EMPTY), []);

  return {
    record,
    undo,
    redo,
    clear,
    busy,
    canUndo: lists.past.length > 0 && !busy,
    canRedo: lists.future.length > 0 && !busy,
  };
}
