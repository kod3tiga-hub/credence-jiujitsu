import { supabase } from "@/integrations/supabase/client";
import { NO_ANSWER } from "@/lib/failureMessage";

export type EdgeFunctionResult<T> =
  | { success: true; data: T; error?: never; cause?: never }
  /** `cause`: the raw failure, for Copy details (`FailureWithCause`) - never shown. */
  | { success: false; error: string; cause?: unknown };

/**
 * Call an edge function the one supported way.
 *
 * `supabase.functions.invoke` attaches the current session token and refreshes it, so no
 * caller builds a `/functions/v1/…` URL or reads `supabase.auth.getSession` by hand.
 *
 * On a non-2xx reply `invoke` only reports "Edge Function returned a non-2xx status code";
 * the function's own `{ error }` message is in the response body. This reads it back, so an
 * admin sees why the server refused ("This account is staff - …") instead of the generic text.
 */
export async function invokeEdgeFunction<T>(
  name: string,
  options: { method?: "GET" | "POST" | "PUT"; body?: Record<string, unknown> } = {},
  fallbackError = NO_ANSWER,
): Promise<EdgeFunctionResult<T>> {
  const { data, error } = await supabase.functions.invoke(name, {
    method: options.method,
    body: options.body,
  });

  if (error) {
    const response = (error as { context?: Response }).context;
    if (response && typeof response.json === "function") {
      const payload = await response.json().catch(() => null);
      if (typeof payload?.error === "string" && payload.error) {
        return { success: false, error: payload.error, cause: error };
      }
    }
    return { success: false, error: fallbackError, cause: error };
  }

  return { success: true, data: data as T };
}
