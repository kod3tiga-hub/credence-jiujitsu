import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus, Send, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { toast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { failureOf } from "@/lib/failureMessage";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import {
  addRecapRecipient,
  fetchRecapRecipients,
  RECAP_RECIPIENTS_KEY,
  recapRecipientSchema,
  removeRecapRecipient,
  sendTestRecap,
  type RecapRecipient,
  type RecapRecipientForm,
} from "@/services/reports/monthlyRecapEmail";

/**
 * MONTHLY RECAP EMAIL: who receives last month's class recap on the 1st at 07:00, and a test send
 * to the signed-in admin. Admin-only - the page hides it from a moderator.
 */
export function MonthlyRecapEmailCard() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const { data: recipients = [], isLoading, isError } = useQuery({
    queryKey: RECAP_RECIPIENTS_KEY,
    queryFn: fetchRecapRecipients,
    staleTime: 60_000,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RecapRecipientForm>({
    resolver: zodResolver(recapRecipientSchema),
    defaultValues: { email: "", name: "" },
  });

  const onAdd = handleSubmit(async (values) => {
    const result = await addRecapRecipient(values);
    if (!result.success) {
      showFailureToast({ title: "Couldn't add the recipient", error: failureOf(result) });
      return;
    }
    toast({ title: "Recipient added" });
    reset();
    await queryClient.invalidateQueries({ queryKey: RECAP_RECIPIENTS_KEY });
  });

  const onRemove = async (r: RecapRecipient) => {
    if (!(await confirm({
      title: "REMOVE RECIPIENT",
      description: `${r.email} will no longer receive the monthly recap.`,
      confirmLabel: "Remove",
      destructive: true,
    }))) return;
    const result = await removeRecapRecipient(r.id);
    if (!result.success) {
      showFailureToast({ title: `Couldn't remove ${r.email}`, error: failureOf(result) });
      return;
    }
    toast({ title: "Recipient removed" });
    await queryClient.invalidateQueries({ queryKey: RECAP_RECIPIENTS_KEY });
  };

  const test = useMutation({
    mutationFn: sendTestRecap,
    onSuccess: (result) => {
      if (!result.success) {
        showFailureToast({ title: "Couldn't send the test recap", error: failureOf(result) });
        return;
      }
      toast({ title: "Test recap sent", description: "Check your inbox for last month's recap, marked [Test]." });
    },
  });

  return (
    <section data-help="email-templates-recap" className="bg-card rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="flex items-center gap-2 text-sm sm:text-base font-black tracking-wide text-accent">
            <CalendarClock className="h-4 w-4 shrink-0" /> MONTHLY RECAP EMAIL
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            On the 1st of every month at 07:00, last month&rsquo;s class recap is emailed to the addresses below:
            bookings, attendance, no-shows and bookings not checked in, compared with the month before, and a link to the
            Per Session Report. Change its text in the <strong>Monthly Recap</strong> template.
          </p>
        </div>
        <button
          type="button"
          data-help="email-templates-recap-test"
          onClick={() => test.mutate()}
          disabled={test.isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" /> {test.isPending ? "Sending…" : "Send a test to me"}
        </button>
      </div>

      <div data-help="email-templates-recap-list" className="space-y-2">
        {isLoading ? (
          <div className="h-10 rounded-lg bg-muted/30 animate-pulse" />
        ) : isError ? (
          <p className="text-sm text-destructive">The recipients could not be loaded.</p>
        ) : recipients.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody receives the recap yet. Add the owner&rsquo;s address below.</p>
        ) : (
          <ul className="divide-y divide-border/50 rounded-xl border border-border/50">
            {recipients.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{r.name || r.email}</p>
                  {r.name && <p className="text-xs text-muted-foreground truncate">{r.email}</p>}
                </div>
                <Tooltip delayDuration={0}>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${r.email}`}
                      onClick={() => onRemove(r)}
                      className="h-8 w-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">Remove</TooltipContent>
                </Tooltip>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form data-help="email-templates-recap-add" onSubmit={onAdd} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-start">
        <div className="space-y-1.5">
          <Label htmlFor="recap-email" className={FORM_LABEL_CLS}>Email *</Label>
          <Input id="recap-email" type="email" placeholder="owner@example.com" className={FORM_INPUT_CLS} {...register("email")} />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="recap-name" className={FORM_LABEL_CLS}>Name</Label>
          <Input id="recap-name" placeholder="Direktur Utama" className={FORM_INPUT_CLS} {...register("name")} />
          {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="h-10 sm:mt-[22px] rounded-xl bg-accent px-4 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> Add
        </button>
      </form>
    </section>
  );
}
