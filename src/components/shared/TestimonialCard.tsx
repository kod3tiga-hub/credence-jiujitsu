import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import GoogleLogo from "@/components/shared/GoogleLogo";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

interface TestimonialCardProps {
  studentName: string;
  studentImage?: string;
  rating: number;
  content: string;
  truncateLength?: number;
  source?: "app_member" | "google_uploaded" | string | null;
  reviewUrl?: string | null;
  reviewDate?: string | null;
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export default function TestimonialCard({
  studentName,
  studentImage,
  rating,
  content,
  truncateLength,
  source,
  reviewUrl,
  reviewDate,
  compact = false,
  className,
  style,
}: TestimonialCardProps) {
  const isGoogleReview = source === "google_uploaded";
  const safeName = studentName || "Anonymous";
  const safeContent = content || "";
  const displayDate = reviewDate ? new Date(reviewDate).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : null;
  const displayContent =
    typeof truncateLength === "number" && truncateLength > 0 && safeContent.length > truncateLength
      ? `${safeContent.slice(0, truncateLength).trimEnd()}.....`
      : safeContent;

  return (
    <div
      className={cn(
        "group relative overflow-hidden bg-sage/25 border-[1.5px] border-white/40 shadow-2xl shadow-sage/20",
        compact ? "rounded-xl p-4" : "rounded-xl p-7",
        "flex h-full flex-col justify-between",
        "transition-all duration-500",
        "animate-in fade-in slide-in-from-bottom-4",
        className
      )}
      style={style}
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-10 -top-10 h-24 w-24 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-14 -right-12 h-28 w-28 rounded-full bg-white/8 blur-3xl" />
      </div>

      {/* Rating */}
      <div className={cn("flex gap-1.5", compact ? "mb-3" : "mb-5")}>
        {Array.from({ length: 5 }).map((_, i) => (
          <Star
            key={i}
            className={cn(
              compact ? "w-4 h-4 transition-all duration-300 group-hover:scale-105" : "w-6 h-6 transition-all duration-300 group-hover:scale-105",
              i < rating ? "fill-yellow-400 text-yellow-400" : "text-white/25"
            )}
          />
        ))}
      </div>

      {/* Content */}
      <p className={cn(
        "text-white italic",
        compact ? "mb-4 text-sm leading-6" : "mb-7 text-lg leading-relaxed"
      )}>
        "{displayContent}"
      </p>

      {/* Student info */}
      <div className={cn("flex items-center border-t border-white/15", compact ? "gap-3 pt-3" : "gap-4 pt-5")}>
        {studentImage ? (
          <img
            {...responsiveImage(studentImage, { widths: IMAGE_WIDTHS.logo, sizes: compact ? "40px" : "56px" })}
            onError={(e) => showOriginalImage(e.currentTarget, studentImage)}
            alt={safeName}
            width={compact ? 40 : 56}
            height={compact ? 40 : 56}
            loading="lazy"
            decoding="async"
            className={cn(
              "rounded-full object-cover border-2 border-accent/20 transition-transform duration-500 group-hover:scale-105",
              compact ? "w-10 h-10" : "w-14 h-14"
            )}
          />
        ) : (
          <div className={cn(
            "rounded-full bg-white/15 flex items-center justify-center transition-transform duration-500 group-hover:scale-105",
            compact ? "w-10 h-10" : "w-14 h-14"
          )}>
            <span className={cn("text-white font-bold", compact ? "text-lg" : "text-2xl")}>
              {safeName.charAt(0)}
            </span>
          </div>
        )}
        <div>
          <p className={cn("font-semibold text-white", compact ? "text-base" : "text-xl")}>{safeName}</p>
          <div className="flex items-center gap-2">
            {isGoogleReview && <GoogleLogo className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />}
            <p className={cn("text-white/60", compact ? "text-xs" : "text-sm")}>
              {isGoogleReview ? "Google Review" : "Credence Student"}
            </p>
            {displayDate && <p className="text-xs text-white/50">{displayDate}</p>}
          </div>
          {isGoogleReview && reviewUrl && (
            <a
              href={reviewUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-yellow-400 hover:underline"
            >
              View on Google
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
