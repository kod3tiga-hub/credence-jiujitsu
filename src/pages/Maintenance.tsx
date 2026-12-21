import { Wrench, Clock } from "lucide-react";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";

export default function Maintenance() {
  const { data } = usePageSection("maintenance", "content");
  const content = { ...getSectionDefaults("maintenance", "content"), ...(data || {}) };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="max-w-2xl w-full text-center" data-cms-section="content">
        <div className="mb-8">
          <div className="w-24 h-24 mx-auto rounded-full bg-accent/10 flex items-center justify-center border-4 border-accent/20">
            <Wrench className="w-12 h-12 text-accent" />
          </div>
        </div>

        <h1 className="text-5xl font-black tracking-wider mb-4">
          <span className="text-primary" data-cms-section="content" data-cms-field="title_line_1">{content.title_line_1}</span>{" "}
          <span className="text-accent" data-cms-section="content" data-cms-field="title_line_2">{content.title_line_2}</span>
        </h1>

        <div className="space-y-4 mb-8 text-muted-foreground">
          <p className="text-lg" data-cms-section="content" data-cms-field="message_line_1">
            {content.message_line_1}
          </p>
          <p data-cms-section="content" data-cms-field="message_line_2">
            {content.message_line_2}
          </p>
        </div>

        <div className="bg-muted/30 p-6 rounded-lg border border-accent/20 max-w-md mx-auto mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Clock className="w-6 h-6 text-accent" />
            <h3 className="text-xl font-black" data-cms-section="content" data-cms-field="eta_title">{content.eta_title}</h3>
          </div>
          <p className="text-3xl font-black text-accent mb-2" data-cms-section="content" data-cms-field="eta_value">{content.eta_value}</p>
          <p className="text-sm text-muted-foreground" data-cms-section="content" data-cms-field="eta_note">
            {content.eta_note}
          </p>
        </div>

        <div className="bg-muted/30 p-6 rounded-lg border border-accent/20 max-w-md mx-auto mb-8">
          <h3 className="text-lg font-black mb-4" data-cms-section="content" data-cms-field="updates_title">{content.updates_title}</h3>
          <ul className="space-y-2 text-sm text-muted-foreground text-left">
            {(Array.isArray(content.updates) ? content.updates : []).map((item: string, i: number) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-accent" />
                <span data-cms-section="content" data-cms-field={`updates.${i}`}>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-accent/10 border border-accent/20 p-4 rounded-lg max-w-md mx-auto">
          <p className="text-sm font-semibold mb-2" data-cms-section="content" data-cms-field="support_title">{content.support_title}</p>
          <p className="text-sm text-muted-foreground mb-3" data-cms-section="content" data-cms-field="support_intro">
            {content.support_intro}
          </p>
          <div className="space-y-1 text-sm">
            <p>
              <span className="font-semibold">WhatsApp:</span> <span data-cms-section="content" data-cms-field="support_whatsapp">{content.support_whatsapp}</span>
            </p>
            <p>
              <span className="font-semibold">Phone:</span> <span data-cms-section="content" data-cms-field="support_phone">{content.support_phone}</span>
            </p>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-accent/20">
          <p className="text-sm text-muted-foreground" data-cms-section="content" data-cms-field="footer_note">
            {content.footer_note}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="text-accent hover:underline font-semibold text-sm mt-2"
          >
            <span data-cms-section="content" data-cms-field="refresh_label">{content.refresh_label}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
