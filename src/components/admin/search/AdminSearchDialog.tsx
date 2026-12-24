import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, FileText, Layers, Loader2, UserRound, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { useShowHelpTools } from "@/hooks/useShowHelpTools";
import { adminSearchPages, matchAdminPages, searchTermForFilter } from "@/lib/adminSearch";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { isSameTabClick } from "@/components/admin/RecordLink";

/**
 * The Dashboard search: admin pages (from the sidebar menu, as this viewer may open them)
 * and, from two typed characters, members, coaches, classes and membership plans. Each
 * record group is offered only when the viewer can open the page it leads to, and RLS
 * still decides which rows come back. Code-split (cmdk) - loaded on first open.
 */
type RecordHit = { id: string; title: string; detail?: string; path: string; avatar?: string | null; belt?: string | null; stripes?: number | null };
type RecordResults = { members: RecordHit[]; coaches: RecordHit[]; classes: RecordHit[]; plans: RecordHit[] };

/**
 * A result's content as a real link stretched over its row: Ctrl-click opens a new tab
 * and keeps the search open; a plain click follows it here and closes the search (`onFollow`). The
 * click stops at the link, so cmdk's own click (`onSelect`) does not navigate a second time; Enter
 * still goes through `onSelect`.
 */
function ResultLink({ path, onFollow, children }: { path: string; onFollow: () => void; children: ReactNode }) {
  return (
    <Link
      to={path}
      tabIndex={-1}
      onClick={(e) => { e.stopPropagation(); if (isSameTabClick(e)) onFollow(); }}
      className="flex min-w-0 flex-1 items-center gap-3 after:absolute after:inset-0 after:content-['']"
    >
      {children}
    </Link>
  );
}

const EMPTY: RecordResults = { members: [], coaches: [], classes: [], plans: [] };
const LIMIT = 6;

export default function AdminSearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const viewer = useMemo(() => ({ isModerator, permissions: managedAdminPermissions }), [isModerator, managedAdminPermissions]);
  const can = (path: string) => canAccessAdminPath(path, viewer);

  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(searchTermForFilter(term)), 200);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => {
    if (!open) setTerm("");
  }, [open]);

  // The User Manual is not offered while Site Settings → Show help tools is off.
  const helpTools = useShowHelpTools() === true;
  const pages = useMemo(
    () => matchAdminPages(adminSearchPages(viewer, { helpTools }), term).slice(0, term ? 8 : 12),
    [viewer, helpTools, term],
  );

  const nonMembersQ = useQuery({
    queryKey: ["admin-search", "non-member-ids"],
    queryFn: fetchNonMemberAccountIds,
    enabled: open && can("/admin/members"),
    staleTime: 5 * 60_000,
  });

  const recordsQ = useQuery({
    queryKey: ["admin-search", "records", debounced, isModerator, (managedAdminPermissions ?? []).join(",")],
    enabled: open && debounced.length >= 2,
    staleTime: 30_000,
    queryFn: async (): Promise<RecordResults> => {
      const like = `%${debounced}%`;
      const [members, coaches, classes, plans] = await Promise.all([
        can("/admin/members")
          ? supabase.from("users").select("id, full_name, email, profile_photo_url, belt_rank, belt_stripes")
              .or(`full_name.ilike.${like},email.ilike.${like}`).order("full_name").limit(LIMIT + 10)
          : Promise.resolve({ data: [] as never[] }),
        can("/admin/coaches")
          ? supabase.from("coaches").select("id, full_name, name, is_active")
              .or(`full_name.ilike.${like},name.ilike.${like}`).limit(LIMIT)
          : Promise.resolve({ data: [] as never[] }),
        can("/admin/classes/list")
          ? supabase.from("classes").select("id, name, category").ilike("name", like).limit(LIMIT)
          : Promise.resolve({ data: [] as never[] }),
        can("/admin/memberships/plans")
          ? supabase.from("membership_plans").select("id, name, plan_type").ilike("name", like).limit(LIMIT)
          : Promise.resolve({ data: [] as never[] }),
      ]);
      const nonMembers = nonMembersQ.data ?? (can("/admin/members") ? await fetchNonMemberAccountIds() : new Set<string>());
      return {
        members: ((members.data ?? []) as any[])
          .filter((u) => !nonMembers.has(u.id))
          .slice(0, LIMIT)
          .map((u) => ({ id: u.id, title: u.full_name || u.email || "Unnamed", detail: u.email ?? undefined, path: `/admin/members/${u.id}`, avatar: u.profile_photo_url, belt: u.belt_rank, stripes: u.belt_stripes })),
        coaches: ((coaches.data ?? []) as any[]).map((c) => ({
          id: c.id, title: c.full_name || c.name || "Coach", detail: c.is_active === false ? "Inactive" : "Coach",
          path: `/admin/coaches/${c.id}`,
        })),
        classes: ((classes.data ?? []) as any[]).map((c) => ({ id: c.id, title: c.name, detail: c.category ?? undefined, path: "/admin/classes/list" })),
        plans: ((plans.data ?? []) as any[]).map((p) => ({ id: p.id, title: p.name, detail: p.plan_type ?? undefined, path: "/admin/memberships/plans" })),
      };
    },
  });

  const records = debounced.length >= 2 ? recordsQ.data ?? EMPTY : EMPTY;
  const searching = debounced.length >= 2 && recordsQ.isFetching;
  // Enter on a highlighted result (cmdk's onSelect).
  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };
  const close = () => onOpenChange(false);
  const nothing = pages.length === 0 && Object.values(records).every((r) => r.length === 0);

  const recordGroup = (heading: string, hits: RecordHit[], Icon: typeof Users, withAvatar = false) =>
    hits.length > 0 && (
      <CommandGroup heading={heading}>
        {hits.map((hit) => (
          <CommandItem key={`${heading}-${hit.id}`} value={`${heading}-${hit.id}`} onSelect={() => go(hit.path)} className="gap-3 rounded-lg">
            <ResultLink path={hit.path} onFollow={close}>
              {withAvatar ? (
                <BeltAvatar name={hit.title} imageUrl={hit.avatar || ""} beltRank={hit.belt ?? undefined} stripes={hit.stripes ?? 0} size="xs" />
              ) : (
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <span data-help-private={withAvatar || undefined} className="min-w-0 flex-1 truncate font-medium">{hit.title}</span>
              {hit.detail && <span data-help-private={withAvatar || undefined} className="truncate text-xs text-muted-foreground capitalize">{hit.detail.replace(/_/g, " ")}</span>}
            </ResultLink>
          </CommandItem>
        ))}
      </CommandGroup>
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <Command shouldFilter={false} className="bg-transparent [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input]]:h-12">
          <CommandInput data-help="dashboard-search-input" value={term} onValueChange={setTerm} placeholder="Search pages, members, coaches, classes, plans…" />
          <CommandList data-help="dashboard-search-results" className="max-h-[60vh]">
            {searching && (
              <div className="flex items-center gap-2 px-4 py-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
              </div>
            )}
            {nothing && !searching && <CommandEmpty>No results for “{term}”.</CommandEmpty>}
            {pages.length > 0 && (
              <CommandGroup heading="Pages">
                {pages.map((page) => (
                  <CommandItem key={page.path} value={`page-${page.path}`} onSelect={() => go(page.path)} className="gap-3 rounded-lg">
                    <ResultLink path={page.path} onFollow={close}>
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate font-medium">{page.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{page.trail}</span>
                    </ResultLink>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {recordGroup("Members", records.members, Users, true)}
            {recordGroup("Coaches", records.coaches, UserRound)}
            {recordGroup("Classes", records.classes, Layers)}
            {recordGroup("Plans", records.plans, CreditCard)}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
