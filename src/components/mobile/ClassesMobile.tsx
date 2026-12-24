import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { Database } from "@/integrations/supabase/types";
import { getClassPath } from "@/lib/classPath";
import { mobileSectionId } from "@/lib/scrollToSection";
import { cn } from "@/lib/utils";
import { MobileHeading } from "./mobileUi";
import { CLASS_CATEGORY_LABELS, classCategoryOf, compactClassName, presentCategories } from "./classMeta";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

type ClassRow = Database["public"]["Tables"]["classes"]["Row"];

/** Mobile Classes band (below `lg`): category chips + a swipe carousel of 3:4 cards. */
export default function ClassesMobile({
  items,
  heading,
  headingAccent,
}: {
  items: ClassRow[];
  heading: string;
  headingAccent: string;
}) {
  const [filter, setFilter] = useState("all");

  // Only the categories that actually have a class get a chip.
  const categories = useMemo(() => presentCategories(items), [items]);

  const visible = filter === "all" ? items : items.filter((item) => classCategoryOf(item) === filter);
  const chips = [["all", "All"], ...categories.map((c) => [c, CLASS_CATEGORY_LABELS[c]])];

  return (
    <section
      id={mobileSectionId("classes")}
      className="homepage-light-section scroll-mt-20 bg-white py-16 text-[#0b0b0b] lg:hidden"
    >
      <div className="mb-6 px-5">
        <MobileHeading text={heading} accent={headingAccent} accentClassName="text-accent-ink" />
      </div>

      {categories.length > 1 ? (
        <div className="scrollbar-hide flex gap-2 overflow-x-auto px-5 pb-4">
          {chips.map(([key, label]) => {
            const on = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={on}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-200 active:scale-95",
                  on
                    ? "border-[hsl(138_18%_50%)] bg-accent/[0.18] text-[hsl(138_18%_30%)]"
                    : "border-[rgba(11,11,11,0.16)] bg-transparent text-[#0b0b0b]",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="scrollbar-hide flex snap-x snap-mandatory scroll-pl-5 gap-3 overflow-x-auto px-5 pb-1">
        {visible.map((item) => {
          const name = compactClassName(item.name);
          const cat = CLASS_CATEGORY_LABELS[classCategoryOf(item)] || "";
          const showCat = cat && cat.toLowerCase() !== name.toLowerCase();
          return (
            <Link
              key={item.id}
              to={getClassPath(item.slug || item.id)}
              // Secondary frame on purpose: 3:4 here, the class card's main frame is 4:5.
              className="relative aspect-[3/4] w-[236px] shrink-0 snap-start overflow-hidden rounded-[14px] bg-black"
            >
              {item.image_url ? (
                <img
                  {...responsiveImage(item.image_url, { widths: IMAGE_WIDTHS.card, sizes: "236px" })}
                  onError={(e) => showOriginalImage(e.currentTarget, item.image_url)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : null}
              <div
                className="absolute inset-0"
                style={{ background: "linear-gradient(180deg,rgba(0,0,0,.35) 0%,rgba(0,0,0,0) 35%,rgba(0,0,0,.85) 100%)" }}
                aria-hidden="true"
              />
              {showCat ? (
                <span className="card-white-text absolute left-3 top-3 rounded-full bg-[rgba(10,10,10,0.6)] px-[9px] py-[5px] text-[11px] font-bold uppercase tracking-[0.1em] text-white backdrop-blur-md">
                  {cat}
                </span>
              ) : null}
              <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-end justify-between gap-2">
                <h3 className="card-white-text font-display text-[32px] font-semibold leading-none text-white">{name}</h3>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-background">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
