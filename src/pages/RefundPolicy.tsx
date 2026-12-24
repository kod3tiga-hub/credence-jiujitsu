import { Helmet } from "react-helmet-async";
import { RotateCcw, ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Footer from "@/components/Footer";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { RichText } from "@/components/shared/RichText";
import { richBodyRows } from "@/lib/richText";

type PolicySection = {
  heading: string;
  content: string;
};


export default function RefundPolicy() {
  const navigate = useNavigate();
  const { data } = usePageSection("refund-policy", "content");
  const defaults = getSectionDefaults("refund-policy", "content");
  const content = { ...defaults, ...(data || {}) };
  // A clause still saved as plain text (and bullets) is converted on read.
  const sections: PolicySection[] = richBodyRows<PolicySection>(Array.isArray(data?.sections) ? data?.sections : defaults.sections);

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Refund Policy | Credence Jiu Jitsu</title>
        <meta name="description" content="Read Credence Jiu Jitsu's refund and cancellation policy for memberships and class bookings." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/refund-policy" />
      </Helmet>
      <div className="container-custom py-12">
        <div className="mx-auto max-w-4xl" data-cms-section="content">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-muted-foreground hover:text-accent transition-colors mb-8"
          >
            <ArrowLeft size={18} />
            <span className="text-sm font-medium">Back</span>
          </button>

          <div className="text-center mb-12">
            <RotateCcw className="w-16 h-16 mx-auto mb-4 text-accent" />
            <h1 className="text-5xl font-black tracking-wider mb-4">
              <span className="text-primary" data-cms-section="content" data-cms-field="title_line_1">{content.title_line_1}</span>{" "}
              <span className="text-accent-ink" data-cms-section="content" data-cms-field="title_line_2">{content.title_line_2}</span>
            </h1>
            <p className="text-muted-foreground">
              Last updated: {new Date(content.last_updated).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
            </p>
          </div>

          <div className="prose prose-lg max-w-none space-y-8">
            {sections.map((section, index) => (
              <section key={`${section.heading}-${index}`}>
                <h2 data-cms-section="content" data-cms-field={`sections.${index}.heading`} className="text-2xl font-black mb-4">{section.heading}</h2>
                {/* Rich text: edited in the Pages side panel, not on the preview. */}
                <RichText html={section.content} className="text-muted-foreground leading-relaxed" />
              </section>
            ))}
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
