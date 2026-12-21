import { lazy, Suspense, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useShowHelpTools } from "@/hooks/useShowHelpTools";
import { HELP_PARAM, HELP_PART_KEY, HELP_REQUEST_KEY } from "./adminHelpTypes";
import { useAdminHelp } from "./AdminHelpContext";
import { HelpPartFlash } from "./HelpPartFlash";

const AdminHelpPanel = lazy(() => import("./AdminHelpPanel"));

/**
 * The admin help panel and the flash that opens a Guide at its part (`HelpPartFlash`), mounted
 * only while **Show help tools** is on (src/lib/helpTools.ts). Without the panel no page reports
 * help, so the header **Help** button and the floating one render nothing. While off, a `?help=`
 * walkthrough link is ignored and taken out of the address, a pending User Manual request or
 * part flash is dropped, and the panel is closed - otherwise the sidebar would stay collapsed for
 * it and it would reopen by itself when the switch came back on.
 */
export function AdminHelpTools() {
  const shown = useShowHelpTools();
  const [searchParams, setSearchParams] = useSearchParams();
  const hasHelpLink = searchParams.has(HELP_PARAM);
  const setHelpOpen = useAdminHelp()?.setOpen;

  useEffect(() => {
    if (shown !== false) return;
    setHelpOpen?.(false);
    try {
      sessionStorage.removeItem(HELP_REQUEST_KEY);
      sessionStorage.removeItem(HELP_PART_KEY);
    } catch {
      // storage unavailable: nothing was saved there
    }
    if (!hasHelpLink) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(HELP_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [shown, hasHelpLink, setSearchParams, setHelpOpen]);

  if (!shown) return null;
  return (
    <>
      <HelpPartFlash />
      <Suspense fallback={null}>
        <AdminHelpPanel />
      </Suspense>
    </>
  );
}
