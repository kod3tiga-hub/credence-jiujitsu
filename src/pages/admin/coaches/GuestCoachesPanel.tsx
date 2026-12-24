import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Edit, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { AdminLoadFailed, AdminLoading } from "@/components/admin/AdminLoadState";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { FORM_INPUT_CLS } from "@/lib/formStyles";
import { loadFailed } from "@/lib/recoveryHelp";
import { cn } from "@/lib/utils";
import {
  addGuestCoach, invalidateGuestCoachViews, removeGuestCoach, renameGuestCoach, useGuestCoaches,
  type GuestCoach,
} from "@/services/schedule/guestCoaches";

/**
 * Coaches → Guest Coaches: the names a class takeover can use.
 * A guest is a name only - no login, not on the public Coaches page, not in Coach Attendance. Adding
 * and renaming follow the Coaches grant; removing is admin-only. The database refuses a duplicate name
 * and a remove while an upcoming takeover still uses it, in its own words.
 */
export default function GuestCoachesPanel({ canRemove }: { canRemove: boolean }) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const guestsQuery = useGuestCoaches();
  const guests = guestsQuery.data ?? [];
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) return;
    if (refusedOffline("Couldn't add the guest coach")) return;
    setAdding(true);
    const result = await addGuestCoach(name);
    setAdding(false);
    if (!result.success) {
      showFailureToast({ title: "Couldn't add the guest coach", error: failureOf(result), unchanged: "Nothing was saved." });
      return;
    }
    setNewName("");
    invalidateGuestCoachViews(queryClient);
    toast({ title: `${result.guest.name} added to the guest coaches` });
  };

  const handleRename = async () => {
    if (!editing) return;
    const name = editing.name.trim();
    const current = guests.find((guest) => guest.id === editing.id);
    if (!name || name === current?.name) {
      setEditing(null);
      return;
    }
    if (refusedOffline("Couldn't rename the guest coach")) return;
    setBusyId(editing.id);
    const result = await renameGuestCoach(editing.id, name);
    setBusyId(null);
    if (!result.success) {
      showFailureToast({ title: "Couldn't rename the guest coach", error: failureOf(result), unchanged: "The old name is kept." });
      return;
    }
    setEditing(null);
    invalidateGuestCoachViews(queryClient);
    toast({ title: `Renamed to ${name}`, description: "Their upcoming takeovers use the new name; past ones keep the old one." });
  };

  const handleRemove = async (guest: GuestCoach) => {
    const ok = await confirm({
      title: "REMOVE GUEST COACH",
      description: `${guest.name} leaves the guest coach list. Past takeovers keep the name.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    if (refusedOffline("Couldn't remove the guest coach")) return;
    setBusyId(guest.id);
    const result = await removeGuestCoach(guest.id);
    setBusyId(null);
    if (!result.success) {
      showFailureToast({ title: `Couldn't remove ${guest.name}`, error: failureOf(result), unchanged: "They are still on the list." });
      return;
    }
    invalidateGuestCoachViews(queryClient);
    toast({ title: `${guest.name} removed` });
  };

  return (
    <div data-help="guest-coaches" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A guest coach is a name for a class takeover — a visiting professor, for example. No login, not on the
        public Coaches page, not in Coach Attendance. Drag them onto a class in Schedule → This Week. If one joins
        the academy, add them with Add Coach.
      </p>

      <form
        data-help="guest-coaches-add"
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => { e.preventDefault(); void handleAdd(); }}
      >
        <Input
          value={newName}
          maxLength={80}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Guest coach name, e.g. Prof. Rafael"
          aria-label="Guest coach name"
          className={cn(FORM_INPUT_CLS, "sm:max-w-sm")}
        />
        <button
          type="submit"
          disabled={adding || !newName.trim()}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
        >
          {adding ? "Adding…" : "+ Add Guest"}
        </button>
      </form>

      {loadFailed(guestsQuery) ? (
        <AdminLoadFailed title="Couldn't load the guest coaches" queries={[guestsQuery]} />
      ) : guestsQuery.isPending ? (
        <AdminLoading preset="rows" count={3} slow />
      ) : guests.length === 0 ? (
        <div data-help="guest-coaches-empty" className="text-center py-12 text-muted-foreground text-sm">
          No guest coaches yet
        </div>
      ) : (
        <ul data-help="guest-coaches-list" className="divide-y divide-border/60 rounded-xl bg-muted/30">
          {guests.map((guest) => {
            const isEditing = editing?.id === guest.id;
            const busy = busyId === guest.id;
            return (
              <li key={guest.id} className="flex items-center gap-2 px-3 py-2">
                {isEditing ? (
                  <form
                    className="flex flex-1 items-center gap-2"
                    onSubmit={(e) => { e.preventDefault(); void handleRename(); }}
                  >
                    <Input
                      autoFocus
                      value={editing.name}
                      maxLength={80}
                      onChange={(e) => setEditing({ id: guest.id, name: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }}
                      aria-label={`New name for ${guest.name}`}
                      className={cn(FORM_INPUT_CLS, "h-9")}
                    />
                    <button type="submit" disabled={busy} className="rounded p-1.5 text-accent hover:bg-muted" title="Save" aria-label="Save">
                      <Check className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setEditing(null)} className="rounded p-1.5 text-muted-foreground hover:bg-muted" title="Cancel" aria-label="Cancel">
                      <X className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 truncate text-sm font-semibold">{guest.name}</span>
                    <button
                      type="button"
                      data-help="guest-coaches-rename"
                      onClick={() => setEditing({ id: guest.id, name: guest.name })}
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Rename"
                      aria-label={`Rename ${guest.name}`}
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    {canRemove && (
                      <button
                        type="button"
                        data-help="guest-coaches-remove"
                        disabled={busy}
                        onClick={() => void handleRemove(guest)}
                        className="rounded p-1.5 text-destructive hover:bg-destructive/20 disabled:opacity-50"
                        title="Remove"
                        aria-label={`Remove ${guest.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
