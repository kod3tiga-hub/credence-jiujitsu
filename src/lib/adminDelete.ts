import { toast } from "@/hooks/use-toast";

/**
 * Deleting from an admin page. The database never lets a sub-admin (moderator) delete,
 *and a delete that row-level security
 * refuses comes back with no error - just no rows. Ask for the deleted rows with
 * `.delete…select("id")` and treat "nothing removed" as a failure, so the page never shows
 * "… deleted" while the item stays.
 */

export const NOT_DELETED_MESSAGE = "Only a full admin can delete this.";

export const deletedNothing = (rows: unknown[] | null | undefined): boolean => !rows || rows.length === 0;

export function toastNotDeleted(): void {
  toast({ title: "Not deleted", description: NOT_DELETED_MESSAGE, variant: "destructive" });
}
