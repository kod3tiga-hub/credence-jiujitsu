import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Mail, Edit, Trash2, Save, AlertTriangle } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";
import { useAuthContext } from "@/contexts/AuthContext";
import { MonthlyRecapEmailCard } from "@/components/admin/settings/MonthlyRecapEmailCard";

interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  template_type: string;
  created_at: string;
}

const TEMPLATE_TYPES = [
  { value: "general", label: "General" },
  { value: "welcome", label: "Welcome" },
  // Sent by send-payment-email: the notification's own title and message are filled in as {title}
  // and {message}, so the wording is edited in Auto Notifications.
  { value: "invoice_created", label: "Invoice Created" },
  { value: "payment_approved", label: "Payment Approved" },
  { value: "payment_denied", label: "Payment Proof Denied" },
  { value: "invoice_cancelled", label: "Invoice Cancelled" },
  { value: "payment_submitted_admin", label: "New Payment Submission (staff)" },
  { value: "payment_resubmitted_admin", label: "Payment Proof Re-submitted (staff)" },
  // Sent by send-monthly-recap on the 1st to the MONTHLY RECAP EMAIL list.
  { value: "monthly_recap", label: "Monthly Recap" },
  { value: "booking_confirmation", label: "Booking Confirmation" },
  { value: "payment_receipt", label: "Payment Receipt" },
  { value: "promotion", label: "Belt Promotion" },
  { value: "reminder", label: "Reminder" },
];

const EMPTY_FORM = {
  name: "",
  subject: "",
  body: "",
  template_type: "general",
};

export default function EmailTemplates() {
  const queryClient = useQueryClient();
  // The recap recipients are admin-only (RLS), so a moderator does not see the card.
  const { isModerator } = useAuthContext();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [formData, setFormData] = useState({ ...EMPTY_FORM });

  const templatesQuery = useQuery({
    queryKey: ["admin", "email-templates"],
    queryFn: async (): Promise<EmailTemplate[]> => {
      const { data, error } = await supabase
        .from("email_templates")
        .select("*")
        .order("name");
      if (error) throw error;
      return (data as any) || [];
    },
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: templates = [], isPending: loading } = templatesQuery;

  const resetForm = () => {
    setFormData({ ...EMPTY_FORM });
    setEditingId(null);
  };

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.subject.trim() || !formData.body.trim()) {
      toast({ title: "Please fill in all required fields", variant: "destructive" });
      return;
    }

    try {
      refuseWhileOffline("change");
      if (editingId) {
        const { error } = await supabase
          .from("email_templates")
          .update(formData)
          .eq("id", editingId);
        if (error) throw error;
        toast({ title: "Template updated" });
      } else {
        const { error } = await supabase.from("email_templates").insert([formData]);
        if (error) throw error;
        toast({ title: "Template created" });
      }
      await queryClient.invalidateQueries({ queryKey: ["admin", "email-templates"] });
      resetForm();
      setIsDialogOpen(false);
    } catch (err) {
      showFailureToast({ title: "Couldn't save the template", error: err, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    }
  };

  const handleEdit = (template: EmailTemplate) => {
    setEditingId(template.id);
    setFormData({
      name: template.name,
      subject: template.subject,
      body: template.body,
      template_type: template.template_type,
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("email_templates").delete().eq("id", deleteId).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      toast({ title: "Template deleted" });
      await queryClient.invalidateQueries({ queryKey: ["admin", "email-templates"] });
    } catch (err) {
      showFailureToast({ title: "Couldn't delete the template", error: err, unchanged: "The template is still there." });
    } finally {
      setDeleteId(null);
    }
  };

  const typeLabel = (type: string) =>
    TEMPLATE_TYPES.find((t) => t.value === type)?.label ?? type;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="EMAIL TEMPLATES"
        subtitle="Manage automated email templates"
        actions={
          <button
            type="button"
            data-help="email-templates-new"
            onClick={() => { resetForm(); setIsDialogOpen(true); }}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
          >
            <span className="text-xl leading-none">+</span>New Template
          </button>
        }
      />

      {/* The "Welcome" template is live: a new sign-up (email or Google) fires send-welcome-email
         through trg_queue_welcome_email, which reads the first template_type='welcome' row here -
         editing it changes the real email. The invoice and payment types are live too
         (send-payment-email). The rest are stored only. */}
      <div data-help="email-templates-warning" className="flex items-start gap-3 rounded-xl border border-gym-amber/40 bg-gym-amber/10 px-4 py-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gym-amber" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">
            Only the Welcome, invoice, payment and Monthly Recap templates are sent
          </p>
          <p className="text-xs text-foreground/70">
            A new sign-up (by email or with Google) receives the first template marked
            <strong> Welcome</strong> below, through Resend. The invoice and payment templates
            (Invoice Created, Payment Approved, Payment Proof Denied, Invoice Cancelled, and the
            two staff alerts) frame the email sent with those notifications — their text comes from
            the notification itself through {"{title}"} and {"{message}"}. <strong>Monthly Recap</strong> frames the
            class recap emailed on the 1st to the addresses in MONTHLY RECAP EMAIL below. The other types (General,
            Booking Confirmation, Payment Receipt, Belt Promotion, Reminder) are still only stored here.
          </p>
        </div>
      </div>

      {!isModerator && <MonthlyRecapEmailCard />}

      <Dialog
        open={isDialogOpen}
        onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}
      >
        <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{editingId ? "EDIT" : "NEW"}</span>{" "}
              <span className="text-foreground">TEMPLATE</span>
            </DialogTitle>
          </DialogHeader>

          <div
            className="flex-1 overflow-y-auto px-6 py-5
              [&::-webkit-scrollbar]:w-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            <div className="space-y-4">
              <div data-help="email-templates-name" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Template Name *</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Welcome Email"
                  className={FORM_INPUT_CLS}
                />
              </div>

              <div data-help="email-templates-type" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Template Type</Label>
                <Select
                  value={formData.template_type}
                  onValueChange={(v) => setFormData({ ...formData, template_type: v })}
                >
                  <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div data-help="email-templates-subject" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Email Subject *</Label>
                <Input
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  placeholder="Welcome to Credence Mat BJJ"
                  className={FORM_INPUT_CLS}
                />
              </div>

              <div data-help="email-templates-body" className="space-y-1.5">
                <Label className={FORM_LABEL_CLS}>Email Body *</Label>
                <Textarea
                  value={formData.body}
                  onChange={(e) => setFormData({ ...formData, body: e.target.value })}
                  placeholder="Use {name}, {email}, {date} etc. as placeholders..."
                  rows={10}
                  className={cn(FORM_INPUT_CLS, "resize-none font-mono text-sm")}
                />
                <p className="text-xs text-muted-foreground">
                  Available placeholders: {"{name}"}, {"{email}"}, {"{date}"}, {"{class}"}, {"{amount}"}.
                  {formData.template_type === "welcome" && " For Welcome, only {name} and {email} are filled in — they come from the new sign-up."}
                  {formData.template_type !== "welcome" && TEMPLATE_TYPES.findIndex((t) => t.value === formData.template_type) > 1 &&
                    TEMPLATE_TYPES.findIndex((t) => t.value === formData.template_type) < 8 &&
                    " For invoice and payment emails, use {name}, {title}, {message} and {link} — the title and message are the notification's own."}
                  {formData.template_type === "monthly_recap" &&
                    " For the Monthly Recap, use {name}, {month}, {figures} (the totals), {insights} (what changed) and {link} (the Per Session Report for that month)."}
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => { setIsDialogOpen(false); resetForm(); }}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="email-templates-save"
              onClick={handleSubmit}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
            >
              <Save className="w-4 h-4" /> {editingId ? "Update" : "Create"} Template
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => { if (!open) setDeleteId(null); }}>
        <AlertDialogContent className="rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">DELETE</span>{" "}
              <span className="text-foreground">TEMPLATE</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The email template will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors h-auto">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-help="email-templates-delete-confirm"
              onClick={handleDelete}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors h-auto flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Template cards - a failed read is the recovery box, never "No email templates yet". */}
      {loadFailed(templatesQuery) ? (
        <AdminLoadFailed title="Couldn't load the email templates" queries={[templatesQuery]} />
      ) : loading ? (
        <div className="space-y-3">
          <div className="grid md:grid-cols-2 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-36 bg-muted/30 rounded-xl animate-pulse" />
            ))}
          </div>
          <AdminSlowLine />
        </div>
      ) : templates.length === 0 ? (
        <div data-help="email-templates-empty" className="text-center py-16 text-muted-foreground">
          <Mail className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p>No email templates yet</p>
        </div>
      ) : (
        <div data-help="email-templates-list" className="grid md:grid-cols-2 gap-4">
          {templates.map((template) => (
            <div key={template.id} data-help="email-templates-card" className="bg-muted/30 rounded-xl p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Mail className="w-4 h-4 text-accent shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{template.name}</p>
                    <span className="text-xs px-2 py-0.5 rounded-lg bg-accent/10 text-accent font-medium">
                      {typeLabel(template.template_type)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-help="email-templates-edit"
                        onClick={() => handleEdit(template)}
                        className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Edit</TooltipContent>
                  </Tooltip>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-help="email-templates-delete"
                    onClick={() => setDeleteId(template.id)}
                    className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <div>
                  <p className="text-xs text-muted-foreground">Subject</p>
                  <p className="text-sm font-medium">{template.subject}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Preview</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{template.body}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
