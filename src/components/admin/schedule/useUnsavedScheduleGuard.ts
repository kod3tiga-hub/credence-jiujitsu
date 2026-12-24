import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useConfirm, type ConfirmOptions } from "@/components/shared/ConfirmDialogProvider";

export const UNSAVED_SCHEDULE_MESSAGE =
  "You have unsaved schedule changes. Leave without saving them?";

const UNSAVED_SCHEDULE_CONFIRM: ConfirmOptions = {
  title: "UNSAVED CHANGES",
  description: UNSAVED_SCHEDULE_MESSAGE,
  confirmLabel: "Leave Without Saving",
  destructive: true,
};

/** Resolves true when there is nothing to lose, or the admin agrees to drop the pending moves. */
export function useConfirmDiscardUnsavedSchedule() {
  const confirm = useConfirm();
  return useCallback(
    async (hasPending: boolean) => !hasPending || confirm(UNSAVED_SCHEDULE_CONFIRM),
    [confirm],
  );
}

export function useUnsavedScheduleGuard(hasPending: boolean) {
  const pendingRef = useRef(hasPending);
  pendingRef.current = hasPending;
  const confirm = useConfirm();
  const navigate = useNavigate();

  useEffect(() => {
    if (!hasPending) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    const handleDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;

      const destination = new URL(anchor.href, window.location.href);
      const current = new URL(window.location.href);
      if (
        destination.origin === current.origin &&
        destination.pathname === current.pathname &&
        destination.search === current.search &&
        destination.hash === current.hash
      ) {
        return;
      }
      // Another site: beforeunload asks instead.
      if (destination.origin !== current.origin) return;

      // Hold the navigation, ask, then take it ourselves (same pattern as the CMS guard).
      event.preventDefault();
      event.stopImmediatePropagation();
      void confirm(UNSAVED_SCHEDULE_CONFIRM).then((leave) => {
        if (leave) navigate(destination.pathname + destination.search + destination.hash);
      });
    };

    const currentHistoryIndex =
      typeof window.history.state?.idx === "number" ? window.history.state.idx : null;
    let restoringHistory = false;
    const handlePopState = () => {
      if (restoringHistory) {
        restoringHistory = false;
        return;
      }
      if (!pendingRef.current) return;
      // The one native prompt left on purpose: BrowserRouter has no way to
      // block a Back press, and it re-renders the previous page as soon as this event ends -
      // an async dialog would open after the unsaved moves had already been unmounted. Only a
      // synchronous prompt can hold the page, the same reason beforeunload stays native.
      if (window.confirm(UNSAVED_SCHEDULE_MESSAGE)) return;

      const nextHistoryIndex =
        typeof window.history.state?.idx === "number" ? window.history.state.idx : null;
      const delta =
        currentHistoryIndex !== null && nextHistoryIndex !== null
          ? currentHistoryIndex - nextHistoryIndex
          : 1;
      restoringHistory = true;
      window.history.go(delta || 1);
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleDocumentClick, true);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleDocumentClick, true);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [hasPending, confirm, navigate]);
}
