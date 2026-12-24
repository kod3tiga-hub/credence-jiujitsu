import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { newsCardTagCls, type ComingUpCard } from "@/lib/newsPublic";
import credenceOverlayLogo from "@/assets/credence-logo-white.png";

/**
 * One News & Events card on the dark public site: the cover in the poster
 * frame (4:5, the special-class poster's), the kind chip, the date, the title and where.
 * The `/news` grid and the homepage *Coming up* carousel both draw it. A special class has no
 * page of its own, so its card is a button (`onOpen`) instead of a link.
 */
export default function NewsCard({
  card,
  onOpen,
  className,
}: {
  card: ComingUpCard;
  /** What a card without a page does (a special class: open the homepage section). */
  onOpen?: () => void;
  className?: string;
}) {
  const body: ReactNode = (
    <>
      <div className={cn("relative overflow-hidden bg-black/40", FRAME_CLS.poster)}>
        {card.imageUrl ? (
          <img
            src={getOptimizedImageUrl(card.imageUrl, { width: 640, quality: 80, format: "webp" })}
            onError={(e) => {
              const fallback = getImageFallbackUrl(card.imageUrl);
              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
            }}
            alt={card.title}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          // No cover yet: the academy mark on the dark frame, so the row keeps one shape.
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-card via-background to-black">
            <img src={credenceOverlayLogo} alt="" aria-hidden="true" className="h-16 w-auto opacity-30" />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.1em]", newsCardTagCls(card.kind))}>
            {card.kindLabel}
          </span>
          {card.dateLabel ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-foreground/70">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {card.dateLabel}
            </span>
          ) : null}
        </div>
        <h3 className="font-display text-lg font-black uppercase leading-tight tracking-wide text-foreground line-clamp-3">
          {card.title}
        </h3>
        {card.timeLabel || card.place ? (
          <p className="flex items-start gap-1.5 text-sm leading-snug text-foreground/70">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{[card.timeLabel, card.place].filter(Boolean).join(" · ")}</span>
          </p>
        ) : null}
        {card.meta ? (
          <p className="mt-auto flex items-center gap-1.5 pt-1 text-sm font-semibold text-accent">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {card.meta}
          </p>
        ) : null}
      </div>
    </>
  );

  const frame = cn(
    "group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
    className,
  );

  if (card.href) {
    return (
      <Link to={card.href} className={frame} data-news-card={card.key}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onOpen} className={frame} data-news-card={card.key}>
      {body}
    </button>
  );
}
