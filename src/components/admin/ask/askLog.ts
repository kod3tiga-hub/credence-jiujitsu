import { supabase } from "@/integrations/supabase/client";

/**
 * Logs a question Ask matched to nothing: its text and the
 * page Ask was opened on, so the next synonym or pattern is written for what staff really ask.
 * Admins read the log by SQL (`ask_unanswered_questions`); there is no UI, and who
 * asked is not stored. `log_ask_unanswered` stores nothing while Show help tools is off.
 *
 * Fire and forget: a failed write never reaches the admin, who is busy finding their answer.
 */
export function logUnansweredQuestion(question: string, pagePath: string | undefined): void {
  const text = question.trim().replace(/\s+/g, " ").slice(0, 300);
  if (!text) return;
  void supabase
    .rpc("log_ask_unanswered", { p_question: text, p_page_path: pagePath ?? "" })
    .then(({ error }) => {
      if (error) console.warn("Ask: could not log an unanswered question", error);
    });
}
