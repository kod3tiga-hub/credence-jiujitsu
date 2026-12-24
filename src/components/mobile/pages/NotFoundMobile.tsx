import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { ANGLE_CLIP } from "../mobileUi";

const QUICK_LINKS = [
  { label: "Classes", to: "/#classes" },
  { label: "Schedule", to: "/schedule" },
  { label: "Membership", to: "/pricing" },
];

/**
 * 404 below `lg`: an outlined "404" that draws itself and then fills in faintly, the
 * message, a statement button home, and three quick links. Dark, like every guest page
 * on mobile - the desktop 404 sits on the light canvas.
 */
export default function NotFoundMobile() {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDrawn(true), 300);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <section className="theme-dark flex min-h-[calc(100svh-var(--wrapper-h,91px))] flex-col justify-center bg-background px-6 pb-10 text-center text-white lg:hidden">
      <svg aria-hidden="true" viewBox="0 0 350 150" className="h-auto w-full">
        <text
          x="50%"
          y="52%"
          textAnchor="middle"
          dominantBaseline="central"
          textLength="330"
          lengthAdjust="spacingAndGlyphs"
          className="font-display"
          style={{
            fontWeight: 900,
            fontSize: 170,
            fill: "hsl(var(--accent))",
            fillOpacity: drawn ? 0.12 : 0,
            stroke: "hsl(var(--accent))",
            strokeWidth: 2,
            strokeDasharray: 900,
            strokeDashoffset: drawn ? 0 : 900,
            transition: "stroke-dashoffset 3s cubic-bezier(.45,.05,.35,1), fill-opacity 1.2s ease 2.4s",
          }}
        >
          404
        </text>
      </svg>
      <h1 className="mt-[18px] text-[26px] font-bold">Page Not Found</h1>
      <p className="mx-auto mt-2.5 max-w-[300px] text-[15px] leading-[1.6] text-white/65">
        The page you're looking for doesn't exist or has been moved. Let's get you back on the mats.
      </p>
      <Link
        to="/"
        className={cn(
          "mt-7 flex h-[52px] items-center justify-center gap-2.5 bg-white text-sm font-bold uppercase tracking-[0.14em] text-black transition-[transform,background-color] active:scale-[0.97] active:bg-accent",
          ANGLE_CLIP,
        )}
      >
        <ArrowLeft className="h-4 w-4" />
        Return to Home
      </Link>
      <div className="mt-3.5 flex justify-center gap-5">
        {QUICK_LINKS.map((link) => (
          <Link key={link.label} to={link.to} className="flex min-h-[44px] items-center text-[13px] text-white/65">
            {link.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
