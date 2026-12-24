// Side-effect module, imported first in main.tsx. ES imports run before the importing
// module's body, so this has to happen here - at module evaluation, ahead of the Supabase
// client module - not in main.tsx itself. The check must run before the heartbeat marks
// this tab.
import { endSessionIfBrowserClosed, startTabHeartbeat } from "@/lib/keepSignedIn";

endSessionIfBrowserClosed();
startTabHeartbeat();
