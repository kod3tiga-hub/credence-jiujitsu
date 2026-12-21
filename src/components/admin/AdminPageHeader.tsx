import { Fragment, type ReactNode } from "react";
import { AdminHelpButton } from "@/components/admin/help/AdminHelpContext";
import { AdminAskButton } from "@/components/admin/ask/AdminAskContext";

interface AdminPageHeaderProps {
  title: string;
  /**
   * Optional middle breadcrumb segment(s) between ADMIN and the title.
   * e.g. "REPORTS" → ADMIN · REPORTS · <title>,
   * or ["REPORTS", "MEMBER"] → ADMIN · REPORTS · MEMBER · <title>.
   */
  category?: string | string[];
  subtitle?: ReactNode;
  actions?: ReactNode;
  time?: string;
}

export function AdminPageHeader({ title, category, subtitle, actions, time }: AdminPageHeaderProps) {
  const jakartaDate = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const categories = category == null ? [] : Array.isArray(category) ? category : [category];

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 -mt-[10px]">
      <div className="min-w-0">
        {/* Breadcrumb titles get long ("ADMIN · REPORTS · RECENTLY INACTIVE"); on a
            phone they step down a size and wrap instead of pushing the page wide. */}
        <h1 className="text-sm sm:text-base font-black tracking-[0.08em] sm:tracking-[0.12em] mb-0.5 break-words">
          <span className="text-muted-foreground/50 font-medium">ADMIN</span>
          <span className="text-muted-foreground/40 mx-1">·</span>
          {categories.map((segment) => (
            <Fragment key={segment}>
              <span className="text-muted-foreground/50 font-medium">{segment}</span>
              <span className="text-muted-foreground/40 mx-1">·</span>
            </Fragment>
          ))}
          <span className="text-foreground">{title}</span>
        </h1>
        {subtitle && (
          <p className="text-xs text-muted-foreground leading-snug">{subtitle}</p>
        )}
        <p className="text-xs text-muted-foreground/50 mt-0.5">
          {jakartaDate}{time ? ` · ${time} WIB` : ""}
        </p>
      </div>
      {/* Two separate properties doing two separate jobs:
          - `flex-wrap` lets the toolbar spill onto a second line on a phone.
          - `whitespace-nowrap` is inherited by the buttons so each pill keeps its
            label on one line ("By Class" used to break in two).
          `[&>div]:flex-wrap` is the safety net: several pages hand `actions` a
          toolbar already wrapped in their own `<div className="flex …">`, and that
          child refusing to wrap is what pushed "+ Add Member" off the screen - the
          parent's flex-wrap cannot break a child that will not break itself. */}
      {/* Help (only on pages with help) and Ask come first, so a primary CTA stays last. Both
          render nothing while Site Settings → Show help tools is off. */}
      <div className="flex flex-wrap items-center gap-2 mt-[2px] whitespace-nowrap [&>div]:flex-wrap empty:hidden">
        <AdminHelpButton />
        <AdminAskButton />
        {actions}
      </div>
    </div>
  );
}
