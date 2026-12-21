import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { TOAST_ACTION_CLS } from "@/components/shared/failureToast";

/**
 * A toast with an Undo button; `revert` runs when it is pressed. A revert that resolves
 * `false` did not undo (it showed its own reason), so "Action undone" is not shown.
 */
export function showUndoToast(description: string, revert: () => Promise<void | boolean>) {
  toast({
    title: description,
    action: (
      <ToastAction
        altText="Undo"
        // The admin secondary button, small: the stock square outline reads as a form control.
        className={TOAST_ACTION_CLS}
        onClick={async () => {
          if ((await revert()) === false) return;
          toast({ title: "Action undone" });
        }}
      >
        Undo
      </ToastAction>
    ),
    duration: 5000,
  });
}
