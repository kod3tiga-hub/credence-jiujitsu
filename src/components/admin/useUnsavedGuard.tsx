import {
  createContext,
  useMemo,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { diffContent, type ContentChange } from "@/lib/contentDiff";

/**
 * Blocks navigation away from unsaved CMS edits and shows what would be lost.
 *
 * The editors keep their dirty state one level down - `HomepageEditor` swaps a
 * child editor per section, and that child owns the content - so the parent
 * rendering the section tabs cannot see whether anything changed. Rather than
 * lift all editing state up, the active editor *registers* itself here and the
 * parent asks the registry before navigating.
 *
 * Two kinds of navigation are covered:
 *   - moves inside the editor (section tabs, page list) → wrap in `guard()`
 *   - leaving the editor (admin sidebar, browser back) → intercepted below
 */

export interface UnsavedEditorRegistration {
  /** Section being edited, e.g. "Hero". */
  sectionName: string;
  /** Page it belongs to, when the editor spans several pages. */
  pageName?: string;
  /** Pristine content as loaded or last saved. */
  getBaseline: () => unknown;
  /** Content as it stands right now. */
  getCurrent: () => unknown;
  /** Persist the edits. Resolve on success; reject to keep the admin in place. */
  save: () => Promise<void>;
}

type RegisterFn = (reg: UnsavedEditorRegistration | null) => void;

const GuardContext = createContext<RegisterFn>(() => {});

/**
 * Called by whichever component owns the edits. Registers on every render so the
 * closures the dialog invokes are never stale - it is only a ref write.
 */
export function useRegisterUnsavedEditor(reg: UnsavedEditorRegistration | null) {
  const register = useContext(GuardContext);

  useEffect(() => {
    register(reg);
  });

  useEffect(() => () => register(null), [register]);
}

/**
 * Convenience wrapper: keeps the latest values in refs so the registration
 * identity stays stable while the dialog still reads fresh data.
 */
export function useRegisterContentGuard(params: {
  sectionName: string;
  pageName?: string;
  baseline: unknown;
  current: unknown;
  save: () => Promise<void> | void;
  /** Skip registration entirely (e.g. while the section is still loading). */
  enabled?: boolean;
}) {
  const { sectionName, pageName, enabled = true } = params;

  const baselineRef = useRef(params.baseline);
  baselineRef.current = params.baseline;
  const currentRef = useRef(params.current);
  currentRef.current = params.current;
  const saveRef = useRef(params.save);
  saveRef.current = params.save;

  const reg = useMemo<UnsavedEditorRegistration | null>(
    () =>
      enabled
        ? {
            sectionName,
            pageName,
            getBaseline: () => baselineRef.current,
            getCurrent: () => currentRef.current,
            save: async () => {
              await saveRef.current();
            },
          }
        : null,
    [sectionName, pageName, enabled],
  );

  useRegisterUnsavedEditor(reg);
}

/**
 * `useRegisterContentGuard` as a component, for an editor that owns its edits AND hosts the guard
 * (Pages). Called as a hook there it would read the context from above its own Provider and
 * register nowhere, so the dialog would never open. Render it inside the Provider instead.
 */
export function ContentGuardRegistration(props: Parameters<typeof useRegisterContentGuard>[0]) {
  useRegisterContentGuard(props);
  return null;
}

export interface UnsavedDialogState {
  open: boolean;
  sectionName: string;
  pageName?: string;
  changes: ContentChange[];
  saving: boolean;
}

/** Host side of the guard: owns the registry, the dialog state, and the interceptors. */
export function useUnsavedGuardHost() {
  const navigate = useNavigate();
  const regRef = useRef<UnsavedEditorRegistration | null>(null);
  const pendingAction = useRef<(() => void) | null>(null);

  const [dialog, setDialog] = useState<UnsavedDialogState>({
    open: false,
    sectionName: "",
    changes: [],
    saving: false,
  });

  const register = useCallback<RegisterFn>((reg) => {
    regRef.current = reg;
  }, []);

  /** Unsaved changes right now, or [] when nothing is registered or dirty. */
  const currentChanges = useCallback((): ContentChange[] => {
    const reg = regRef.current;
    if (!reg) return [];
    try {
      return diffContent(reg.getBaseline(), reg.getCurrent());
    } catch {
      // A malformed content shape must never trap the admin in the editor.
      return [];
    }
  }, []);

  /**
   * Run `action` - unless there are unsaved edits, in which case hold it and open
   * the dialog. Returns true when the action ran immediately.
   */
  const guard = useCallback(
    (action: () => void): boolean => {
      const reg = regRef.current;
      const changes = currentChanges();
      if (!reg || changes.length === 0) {
        action();
        return true;
      }
      pendingAction.current = action;
      setDialog({
        open: true,
        sectionName: reg.sectionName,
        pageName: reg.pageName,
        changes,
        saving: false,
      });
      return false;
    },
    [currentChanges],
  );

  const close = useCallback(() => {
    pendingAction.current = null;
    setDialog((d) => ({ ...d, open: false, saving: false }));
  }, []);

  const runPending = useCallback(() => {
    const action = pendingAction.current;
    pendingAction.current = null;
    setDialog((d) => ({ ...d, open: false, saving: false }));
    action?.();
  }, []);

  const onDiscard = useCallback(() => runPending(), [runPending]);

  const onSave = useCallback(async () => {
    const reg = regRef.current;
    if (!reg) return runPending();
    setDialog((d) => ({ ...d, saving: true }));
    try {
      await reg.save();
      // The section editors catch their own save errors and only raise a toast, so
      // a resolved promise is NOT proof the write landed. Re-diff: if changes are
      // still pending, the save failed and navigating now would discard them.
      if (currentChanges().length > 0) {
        setDialog((d) => ({ ...d, saving: false }));
        return;
      }
      runPending();
    } catch {
      setDialog((d) => ({ ...d, saving: false }));
    }
  }, [runPending, currentChanges]);

  // Leaving the editor entirely
  // Sidebar links and browser navigation never call `guard()`, so intercept them.
  // Mirrors useUnsavedScheduleGuard but routes into the visual dialog rather than
  // window.confirm.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (currentChanges().length === 0) return;
      e.preventDefault();
      e.returnValue = "";
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (currentChanges().length === 0) return;

      const target = e.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;

      const dest = new URL(anchor.href, window.location.href);
      const here = new URL(window.location.href);
      const sameSpot =
        dest.origin === here.origin && dest.pathname === here.pathname && dest.search === here.search;
      if (sameSpot) return;

      // External host - let the browser handle it (beforeunload still fires).
      if (dest.origin !== here.origin) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      guard(() => navigate(dest.pathname + dest.search + dest.hash));
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    // Capture phase so react-router's own link handler does not win the race.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [currentChanges, guard, navigate]);

  const Provider = useCallback(
    ({ children }: { children: ReactNode }) => (
      <GuardContext.Provider value={register}>{children}</GuardContext.Provider>
    ),
    [register],
  );

  return {
    guard,
    Provider,
    dialogProps: { ...dialog, onSave, onDiscard, onCancel: close },
  };
}
