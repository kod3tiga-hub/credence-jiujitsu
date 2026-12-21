import { StatusChip } from "@/components/shared/StatusChip";
import { useState } from "react";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { sanitizeText } from "@/lib/sanitize";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import PhoneNumberInput from "@/components/ui/phone-number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Edit, Trash2, Save, MapPin, ExternalLink, Plus, X } from "lucide-react";
import { parseOperatingHours, type HoursRow } from "@/lib/academyLocation";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_TEXTAREA_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";

interface Location {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  phone: string;
  email: string;
  google_maps_url?: string;
  operating_hours: any;
  is_active: boolean;
  is_main_location: boolean;
}

const locationSchema = z.object({
  name: z.string().min(1, "Name is required"),
  address: z.string().min(1, "Address is required"),
  city: z.string().min(1, "City is required"),
  country: z.string().min(1, "Country is required"),
  email: z.string().refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Invalid email address"),
  google_maps_url: z.string().refine((v) => !v || /^https?:\/\/.+/.test(v), "Must be a valid URL starting with http(s)://"),
  state: z.string().optional(),
  postal_code: z.string().optional(),
  phone: z.string().optional(),
});

const EMPTY_LOCATION: Partial<Location> = {
  name: "",
  address: "",
  city: "",
  state: "",
  postal_code: "",
  country: "Indonesia",
  phone: "",
  email: "",
  google_maps_url: "",
  // A list, like the hours the website reads (an empty one = the default timetable).
  operating_hours: [],
  is_active: true,
  is_main_location: false,
};

export default function LocationsManager() {
  const [editingLocation, setEditingLocation] = useState<Partial<Location> | null>(null);
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const locationsQuery = useQuery({
    queryKey: ["admin", "locations"],
    queryFn: async (): Promise<Location[]> => {
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .order("is_main_location", { ascending: false })
        .order("name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: locations = [], isPending: loading, refetch } = locationsQuery;

  /** The hours being edited, as rows (incomplete rows included while typing). */
  const hoursRowsOf = (loc: { operating_hours?: unknown } | null): HoursRow[] =>
    Array.isArray(loc?.operating_hours) ? (loc!.operating_hours as HoursRow[]) : [];
  const setHoursRow = (index: number, patch: Partial<HoursRow>) => {
    if (!editingLocation) return;
    const rows = hoursRowsOf(editingLocation).map((r, j) => (j === index ? { ...r, ...patch } : r));
    setEditingLocation({ ...editingLocation, operating_hours: rows });
  };

  const handleSave = async () => {
    if (!editingLocation) return;
    const result = locationSchema.safeParse(editingLocation);
    if (!result.success) {
      const firstIssue = result.error.errors[0];
      toast({ title: firstIssue.message, variant: "destructive" });
      return;
    }

    const sanitized = {
      ...editingLocation,
      name:    editingLocation.name    ? sanitizeText(editingLocation.name)    : editingLocation.name,
      address: editingLocation.address ? sanitizeText(editingLocation.address) : editingLocation.address,
      city:    editingLocation.city    ? sanitizeText(editingLocation.city)    : editingLocation.city,
      state:   editingLocation.state   ? sanitizeText(editingLocation.state)   : editingLocation.state,
      phone:   editingLocation.phone   ? editingLocation.phone.trim()          : editingLocation.phone,
      operating_hours: hoursRowsOf(editingLocation)
        .map((r) => ({ label: sanitizeText(r.label.trim()), hours: sanitizeText(r.hours.trim()) }))
        .filter((r) => r.label && r.hours),
    };

    try {
      refuseWhileOffline("change");
      if (sanitized.id) {
        const { error } = await supabase
          .from("locations")
          .update(sanitized)
          .eq("id", sanitized.id);
        if (error) throw error;
        toast({ title: "Location updated" });
      } else {
        const { error } = await supabase.from("locations").insert([sanitized] as any);
        if (error) throw error;
        toast({ title: "Location added" });
      }
      await refetch();
      // The website's location (address, hours) is cached for a day: refresh it now.
      void queryClient.invalidateQueries({ queryKey: ["location"] });
      setDialogOpen(false);
      setEditingLocation(null);
    } catch (err) {
      showFailureToast({ title: "Couldn't save the location", error: err, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("locations").delete().eq("id", deleteId).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      toast({ title: "Location deleted" });
      await refetch();
    } catch (err) {
      showFailureToast({ title: "Couldn't delete the location", error: err, unchanged: "The location is still there." });
    } finally {
      setDeleteId(null);
    }
  };

  const openAdd = () => {
    setEditingLocation({ ...EMPTY_LOCATION });
    setDialogOpen(true);
  };

  const openEdit = (loc: Location) => {
    // Hours may be stored as JSON rows or "Label: hours" text; edit them as rows.
    setEditingLocation({ ...loc, operating_hours: parseOperatingHours(loc.operating_hours) });
    setDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="LOCATIONS MANAGER"
        subtitle="Manage academy locations"
        actions={
          <button
            type="button"
            data-help="locations-add"
            onClick={openAdd}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
          >
            <span className="text-xl leading-none">+</span>Add Location
          </button>
        }
      />

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditingLocation(null); }}>
        <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{editingLocation?.id ? "EDIT" : "ADD"}</span>{" "}
              <span className="text-foreground">LOCATION</span>
            </DialogTitle>
          </DialogHeader>

          <div
            className="flex-1 overflow-y-auto px-6 py-5
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            {editingLocation && (
              <div className="space-y-4">
                <div data-help="locations-name" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Name *</Label>
                  <Input
                    value={editingLocation.name || ""}
                    onChange={(e) => setEditingLocation({ ...editingLocation, name: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>

                <div data-help="locations-address" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Address *</Label>
                  <Textarea
                    value={editingLocation.address || ""}
                    onChange={(e) => setEditingLocation({ ...editingLocation, address: e.target.value })}
                    rows={2}
                    className={FORM_TEXTAREA_CLS}
                  />
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>City *</Label>
                    <Input
                      value={editingLocation.city || ""}
                      onChange={(e) => setEditingLocation({ ...editingLocation, city: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>State / Province</Label>
                    <Input
                      value={editingLocation.state || ""}
                      onChange={(e) => setEditingLocation({ ...editingLocation, state: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Postal Code</Label>
                    <Input
                      value={editingLocation.postal_code || ""}
                      onChange={(e) => setEditingLocation({ ...editingLocation, postal_code: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Country *</Label>
                    <Input
                      value={editingLocation.country || ""}
                      onChange={(e) => setEditingLocation({ ...editingLocation, country: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div data-help="locations-phone" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>Phone</Label>
                    <PhoneNumberInput
                      value={editingLocation.phone || ""}
                      onChange={(value) => setEditingLocation({ ...editingLocation, phone: value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                </div>

                <div data-help="locations-maps-url" className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>Google Maps URL</Label>
                  <Input
                    value={editingLocation.google_maps_url || ""}
                    onChange={(e) => setEditingLocation({ ...editingLocation, google_maps_url: e.target.value })}
                    placeholder="https://maps.google.com/..."
                    className={FORM_INPUT_CLS}
                  />
                </div>

                <div data-help="locations-hours" className="space-y-2">
                  <Label className={FORM_LABEL_CLS}>Opening hours</Label>
                  <p className="text-xs text-muted-foreground">
                    Shown on the Locations page and the homepage. Write the days as <span className="font-semibold">Monday - Friday</span> or <span className="font-semibold">Saturday</span>, and the hours as <span className="font-semibold">06:00 - 21:00</span>, so "Open Now" can be worked out. Leave it empty to show the default hours.
                  </p>
                  {hoursRowsOf(editingLocation).map((row, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        value={row.label}
                        onChange={(e) => setHoursRow(i, { label: e.target.value })}
                        placeholder="Monday - Friday"
                        className={cn(FORM_INPUT_CLS, "flex-1")}
                        aria-label="Days"
                      />
                      <Input
                        value={row.hours}
                        onChange={(e) => setHoursRow(i, { hours: e.target.value })}
                        placeholder="06:00 - 21:00"
                        className={cn(FORM_INPUT_CLS, "flex-1")}
                        aria-label="Hours"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingLocation({ ...editingLocation, operating_hours: hoursRowsOf(editingLocation).filter((_, j) => j !== i) })}
                        className="rounded-lg p-1.5 text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                        aria-label="Remove this row"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    data-help="locations-hours-add"
                    onClick={() => setEditingLocation({ ...editingLocation, operating_hours: [...hoursRowsOf(editingLocation), { label: "", hours: "" }] })}
                    className="flex items-center gap-2 rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add hours row
                  </button>
                </div>

                <div className="space-y-3">
                  <div data-help="locations-main" className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
                    <Switch
                      checked={!!editingLocation.is_main_location}
                      onCheckedChange={(v) => setEditingLocation({ ...editingLocation, is_main_location: v })}
                    />
                    <div>
                      <p className="text-sm font-semibold">Main Location</p>
                      <p className="text-xs text-muted-foreground">Mark as the primary academy location</p>
                    </div>
                  </div>
                  <div data-help="locations-active" className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3">
                    <Switch
                      checked={!!editingLocation.is_active}
                      onCheckedChange={(v) => setEditingLocation({ ...editingLocation, is_active: v })}
                    />
                    <div>
                      <p className="text-sm font-semibold">Active</p>
                      <p className="text-xs text-muted-foreground">Show this location publicly</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => { setDialogOpen(false); setEditingLocation(null); }}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="locations-save"
              onClick={handleSave}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <Save className="w-4 h-4" /> Save Location
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => { if (!open) setDeleteId(null); }}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">LOCATION</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The location will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="locations-delete-confirm"
              onClick={handleDelete}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors h-auto flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* List - a failed load is the recovery box, never "No locations yet". */}
      {loadFailed(locationsQuery) ? (
        <AdminLoadFailed title="Couldn't load the locations" queries={[locationsQuery]} />
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => <div key={i} className="h-40 bg-muted/30 rounded-xl animate-pulse" />)}
          <AdminSlowLine />
        </div>
      ) : locations.length === 0 ? (
        <div data-help="locations-empty" className="text-center py-16 text-muted-foreground">
          <MapPin className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p>No locations yet</p>
        </div>
      ) : (
        <div data-help="locations-list" className="space-y-3">
          {locations.map((location) => (
            <div key={location.id} data-help="locations-card" className="bg-muted/30 rounded-xl p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-3 flex-wrap">
                    <MapPin className="w-4 h-4 text-accent shrink-0" />
                    <h3 className="font-semibold text-base">{location.name}</h3>
                    {location.is_main_location && (
                      <span className="text-xs px-2 py-0.5 rounded-lg bg-accent/10 text-accent font-medium">
                        Main
                      </span>
                    )}
                    {!location.is_active && (
                      <StatusChip tone="neutral" className="px-2 font-medium">
                        Inactive
                      </StatusChip>
                    )}
                  </div>
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm text-muted-foreground">{location.address}</p>
                      <p className="text-sm text-muted-foreground">
                        {location.city}, {location.state} {location.postal_code}
                      </p>
                      <p className="text-sm text-muted-foreground">{location.country}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-sm"><span className="text-muted-foreground">Phone: </span>{location.phone}</p>
                      {location.google_maps_url && (
                        <a
                          href={location.google_maps_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-accent hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" /> View on Maps
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-help="locations-edit"
                        onClick={() => openEdit(location)}
                        className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Edit</TooltipContent>
                  </Tooltip>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-help="locations-delete"
                    onClick={() => setDeleteId(location.id)}
                    className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
