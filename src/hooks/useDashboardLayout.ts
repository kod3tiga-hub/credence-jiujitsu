import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { showFailureToast } from "@/components/shared/failureToast";
import { failureOf } from "@/lib/failureMessage";
import {
  addBuiltCard,
  builtCardCount,
  defaultLayoutFor,
  isDefaultOrder,
  isTodayCard,
  moveDashboardCard,
  normalizeDashboardLayout,
  removeBuiltCard,
  reorderDashboardCard,
  replaceBuiltCard,
  restoreTodayCard,
  toggleDashboardCard,
  type BuiltCardSpec,
  type BuiltLayoutEntry,
  type DashboardCardId,
  type DashboardLayoutEntry,
  type LayoutCardId,
  type RebuiltCardId,
} from "@/lib/dashboardLayout";
import {
  fetchDashboardLayout,
  fetchDefaultDashboardLayout,
  saveDashboardLayout,
  saveDefaultDashboardLayout,
} from "@/services/dashboard/dashboardLayoutService";

/** The admin's default layout: one for every staff account. */
const DEFAULT_LAYOUT_QUERY_KEY = ["admin", "dashboard-default-layout"] as const;

/**
 * **Edit dashboard**: the signed-in staff account's card order and hidden cards, and the edit
 * mode that changes them.
 *
 * - `cards` is what the page renders, in order: only the cards this person is `offered` (a card
 *   they may not see stays saved in its place), and outside edit mode only the ones not hidden.
 * - `arrangement` is `"today"` while the cards are in today's order, so the page keeps today's
 *   two-column look; once reordered, or while editing, it is `"ordered"`: one grid in the saved order.
 * - A failed or offline save shows a toast and keeps the edit open; the saved layout stays as it
 *   was. Editing waits for the saved layout, so a load that failed is never saved over.
 * - Built cards are added, changed and removed in the same edit; `builtOffered` says whether this
 *   person may see one (its measures' pages).
 * - With no layout of their own (or after Reset to default) a person sees the admin's saved
 *   default, or today's page when there is none. `makeDefault` (**Make my layout the default**)
 *   saves the edit as the default and as the admin's own layout.
 */
export function useDashboardLayout(
  userId: string | undefined,
  offered: ReadonlySet<DashboardCardId>,
  builtOffered: (entry: BuiltLayoutEntry) => boolean = () => true,
) {
  const queryClient = useQueryClient();
  const queryKey = ["admin", "dashboard-layout", userId] as const;
  const query = useQuery({
    queryKey,
    queryFn: () => fetchDashboardLayout(userId!),
    enabled: !!userId,
    staleTime: Infinity,
  });
  const defaultQuery = useQuery({
    queryKey: DEFAULT_LAYOUT_QUERY_KEY,
    queryFn: fetchDefaultDashboardLayout,
    enabled: !!userId,
    staleTime: Infinity,
  });
  // The default is read only by a person without a layout of their own.
  const usesDefault = query.isSuccess && query.data === null;
  // Editing starts from what is shown, so it waits for every layout the page reads.
  const layoutReady = query.isSuccess && (!usesDefault || defaultQuery.isSuccess);
  const saved = query.data ?? defaultLayoutFor(defaultQuery.data ?? null, builtOffered);
  const [draft, setDraft] = useState<DashboardLayoutEntry[] | null>(null);
  const editing = draft !== null;
  const layout = draft ?? saved;
  // One of today's six still drawn as today's reaches whoever today's card reached; changed,
  // it follows its measures' pages like any built card.
  const isOffered = (entry: DashboardLayoutEntry) =>
    isTodayCard(entry) ? offered.has(entry.id) : builtOffered(entry);
  const offeredIds = (entries: readonly DashboardLayoutEntry[]) =>
    new Set<LayoutCardId>(entries.filter(isOffered).map((entry) => entry.id));

  const mutation = useMutation({
    mutationFn: async (cards: DashboardLayoutEntry[] | null) => {
      const result = await saveDashboardLayout(userId!, cards);
      if (!result.success) throw failureOf(result);
      return cards;
    },
    onSuccess: (cards) => {
      queryClient.setQueryData(queryKey, cards);
      setDraft(null);
    },
    onError: (error, cards) => {
      showFailureToast({
        title: cards === null ? "Couldn't reset your dashboard" : "Couldn't save your dashboard",
        error,
        unchanged: "Your saved dashboard is unchanged.",
      });
    },
  });

  const defaultMutation = useMutation({
    mutationFn: async (cards: DashboardLayoutEntry[]) => {
      const result = await saveDefaultDashboardLayout(cards);
      if (!result.success) throw failureOf(result);
      return cards;
    },
    onSuccess: (cards) => {
      queryClient.setQueryData(queryKey, cards);
      queryClient.setQueryData(DEFAULT_LAYOUT_QUERY_KEY, cards);
      setDraft(null);
    },
    onError: (error) => {
      showFailureToast({
        title: "Couldn't make your layout the default",
        error,
        unchanged: "The default and your dashboard are unchanged.",
      });
    },
  });

  const edit = (change: (current: DashboardLayoutEntry[]) => DashboardLayoutEntry[]) =>
    setDraft((current) => (current ? change(current) : current));
  const send = (cards: DashboardLayoutEntry[] | null) => mutation.mutateAsync(cards).then(() => undefined, () => undefined);

  return {
    cards: layout.filter((entry) => isOffered(entry) && (editing || !entry.hidden)),
    /** Outside edit mode, the offered cards this person hid - kept on the page, hidden, for Help. */
    hiddenCards: editing ? [] : layout.filter((entry) => isOffered(entry) && entry.hidden),
    /** Built cards in the layout, offered or not: all of them count toward the twelve. */
    builtCount: builtCardCount(layout),
    arrangement: !editing && isDefaultOrder(layout) ? ("today" as const) : ("ordered" as const),
    editing,
    /** The page waits for the saved layout, so a saved order never flashes as today's first. */
    loading: !!userId && (query.isPending || (usesDefault && defaultQuery.isPending)),
    /** The saved layout (or the default it uses) failed to load: the page says so above the cards (shown in today's layout meanwhile). */
    loadFailed: query.isError || (usesDefault && defaultQuery.isError),
    loadError: query.error ?? (usesDefault ? defaultQuery.error : null),
    retryLoad: () => Promise.all([query.isError && query.refetch(), defaultQuery.isError && defaultQuery.refetch()]),
    /** False until the saved layout has loaded (or when it failed to load): editing would save over it. */
    canEdit: layoutReady,
    busy: mutation.isPending || defaultMutation.isPending,
    startEditing: () => {
      if (layoutReady) setDraft(normalizeDashboardLayout(saved));
    },
    cancelEditing: () => setDraft(null),
    toggle: (id: LayoutCardId) => edit((current) => toggleDashboardCard(current, id)),
    move: (id: LayoutCardId, direction: "up" | "down") =>
      edit((current) => moveDashboardCard(current, id, direction, offeredIds(current))),
    reorder: (draggedId: LayoutCardId, targetId: LayoutCardId) => edit((current) => reorderDashboardCard(current, draggedId, targetId)),
    /** Adds a built card at the end of the edit; false when this person already has twelve. */
    addBuilt: (spec: BuiltCardSpec): boolean => {
      if (!draft) return false;
      const next = addBuiltCard(draft, spec);
      if (!next) return false;
      setDraft(next);
      return true;
    },
    changeBuilt: (id: BuiltLayoutEntry["id"], spec: BuiltCardSpec) => edit((current) => replaceBuiltCard(current, id, spec)),
    removeBuilt: (id: BuiltLayoutEntry["id"]) => edit((current) => removeBuiltCard(current, id)),
    /** One of today's six, changed earlier, back to the standard card. */
    restoreToday: (id: RebuiltCardId) => edit((current) => restoreTodayCard(current, id)),
    save: () => (draft ? send(draft) : Promise.resolve()),
    /** Back to the default layout: saves "use the default" and closes the edit. */
    reset: () => send(null),
    /** **Make my layout the default** (admin only): the edit becomes everyone's default and this admin's layout. */
    makeDefault: () =>
      draft ? defaultMutation.mutateAsync(normalizeDashboardLayout(draft)).then(() => undefined, () => undefined) : Promise.resolve(),
  };
}
