import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

/**
 * The app's replacement for `window.confirm`: a styled AlertDialog you
 * can await, so a call site stays one line -
 *
 *   const confirm = useConfirm;
 *   if (!(await confirm({ title: "DELETE CLASS", description: "…", confirmLabel: "Delete", destructive: true }))) return;
 *
 * Mounted once in App. Closing the dialog any other way (Esc, Cancel, overlay) answers false.
 */
export interface ConfirmOptions {
  /** Two-tone title in the admin dialog style: the first word muted, the rest bright. */
  title: string;
  /** Line breaks are kept. */
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback<ConfirmFn>((next) => {
    // A new request while one is still open answers the earlier one with "no".
    resolverRef.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const [firstWord, ...restWords] = (options?.title ?? "").split(" ");

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog open={!!options} onOpenChange={(open) => { if (!open) settle(false); }}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-xl font-black tracking-wider">
              {options?.destructive && <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />}
              <span>
                <span className="text-muted-foreground/50">{firstWord}</span>
                {restWords.length > 0 && <> <span className="text-foreground">{restWords.join(" ")}</span></>}
              </span>
            </AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line">{options?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              {options?.cancelLabel ?? "Cancel"}
            </AlertDialogCancel>
            <button
              type="button"
              onClick={() => settle(true)}
              className={cn(
                "rounded-xl px-4 py-2 text-sm font-semibold transition-colors",
                options?.destructive
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "bg-accent text-background hover:bg-accent/90",
              )}
            >
              {options?.confirmLabel ?? "Confirm"}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used within ConfirmDialogProvider");
  return confirm;
}
