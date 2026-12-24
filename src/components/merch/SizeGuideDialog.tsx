import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface SizeRow {
  size_label: string;
  measurements: Record<string, string | number>;
  display_order: number;
}

const CATEGORIES = {
  tees: {
    label: "Tees & Rashguards",
    columns: [
      { key: "shoulder",      label: "Shoulder" },
      { key: "chest",         label: "Chest" },
      { key: "length",        label: "Length*" },
      { key: "sleeve_width",  label: "Sleeve Width" },
      { key: "sleeve_length", label: "Sleeve Length" },
      { key: "neck_opening",  label: "Neck Opening" },
      { key: "rib_width",     label: "Rib Width" },
    ],
    note: "All measurements in cm. *Length measured from center rib. When in doubt, size up.",
  },
  gi: {
    label: "BJJ Gi",
    columns: [
      { key: "height", label: "Height (cm)" },
      { key: "weight", label: "Weight (kg)" },
      { key: "chest",  label: "Chest (cm)" },
      { key: "notes",  label: "Notes" },
    ],
    note: "Gis shrink after first wash — if between sizes, size up. Wash cold, hang dry.",
  },
  shorts: {
    label: "Shorts & Spats",
    columns: [
      { key: "waist",       label: "Waist (cm)" },
      { key: "hip",         label: "Hip (cm)" },
      { key: "inseam",      label: "Inseam (cm)" },
      { key: "fits_weight", label: "Fits Weight" },
    ],
    note: null,
  },
} as const;

type CategoryKey = keyof typeof CATEGORIES;
const CATEGORY_KEYS = Object.keys(CATEGORIES) as CategoryKey[];

const NO_ROWS: Record<CategoryKey, SizeRow[]> = { tees: [], gi: [], shorts: [] };

/** Every size-guide row, grouped by category in display order. */
export async function fetchSizeGuide(): Promise<Record<CategoryKey, SizeRow[]>> {
  const { data, error } = await supabase
    .from("size_guide_rows")
    .select("category, size_label, measurements, display_order")
    .order("display_order", { ascending: true });
  if (error) throw error;
  const grouped: Record<CategoryKey, SizeRow[]> = { tees: [], gi: [], shorts: [] };
  (data || []).forEach((r: any) => {
    if (r.category in grouped) {
      grouped[r.category as CategoryKey].push({
        size_label: r.size_label,
        measurements: r.measurements as Record<string, string | number>,
        display_order: r.display_order,
      });
    }
  });
  return grouped;
}

export function SizeGuideDialog({ open, onOpenChange }: Props) {
  // Fetched when first opened, then cached; reopening shows it at once and still refetches.
  // The admin size-guide editor invalidates `["size-guide"]` on save.
  const { data: rows = NO_ROWS, isPending } = useQuery({
    queryKey: ["size-guide"],
    queryFn: fetchSizeGuide,
    enabled: open,
    staleTime: 0,
  });
  const loading = open && isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Size Guide</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="tees">
          <TabsList className="grid w-full grid-cols-3">
            {CATEGORY_KEYS.map((key) => (
              <TabsTrigger key={key} value={key}>
                {CATEGORIES[key].label}
              </TabsTrigger>
            ))}
          </TabsList>

          {CATEGORY_KEYS.map((key) => {
            const { columns, note } = CATEGORIES[key];
            const categoryRows = rows[key];

            return (
              <TabsContent key={key} value={key} className="space-y-3 mt-3">
                {loading ? (
                  <div className="space-y-1.5 py-2">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-7 bg-muted rounded animate-pulse" />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded border border-border/50">
                    <table className="w-full border-collapse text-sm min-w-max">
                      <thead>
                        <tr className="bg-muted">
                          <th className="border border-border/50 py-1.5 px-3 text-center font-bold text-foreground whitespace-nowrap">
                            Size
                          </th>
                          {columns.map((col) => (
                            <th
                              key={col.key}
                              className="border border-border/50 py-1.5 px-3 text-center font-bold text-foreground whitespace-nowrap"
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {categoryRows.map((row) => (
                          <tr key={row.size_label} className="hover:bg-muted/30 transition-colors">
                            <td className="border border-border/50 py-1.5 px-3 text-center font-bold text-foreground">
                              {row.size_label}
                            </td>
                            {columns.map((col) => (
                              <td
                                key={col.key}
                                className="border border-border/50 py-1.5 px-3 text-center text-foreground/90"
                              >
                                {row.measurements[col.key] ?? "—"}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {categoryRows.length === 0 && (
                          <tr>
                            <td
                              colSpan={columns.length + 1}
                              className="border border-border/50 py-6 text-center text-muted-foreground"
                            >
                              No size data available
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
                {note && (
                  <p className="text-xs text-muted-foreground italic">{note}</p>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
