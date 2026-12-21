import { CheckCircle, Calendar, Home, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";

export default function BookingSuccess() {
  const navigate = useNavigate();
  const { data } = usePageSection("booking-success", "content");
  const content = { ...getSectionDefaults("booking-success", "content"), ...(data || {}) };

  return (
    <>
    <Helmet>
      <title>Booking Confirmed | Credence Jiu Jitsu</title>
      <meta name="robots" content="noindex" />
    </Helmet>
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="max-w-2xl w-full text-center" data-cms-section="content">
        <div className="mb-8">
          <div className="w-24 h-24 mx-auto rounded-full bg-green-500/10 flex items-center justify-center border-4 border-green-500/20">
            <CheckCircle className="w-12 h-12 text-green-600" />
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
          <h3 className="text-xl font-black mb-4" data-cms-section="content" data-cms-field="next_title">{content.next_title}</h3>
          <div className="space-y-3 text-left">
            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold" data-cms-section="content" data-cms-field="next_item_1_title">{content.next_item_1_title}</p>
                <p className="text-sm text-muted-foreground" data-cms-section="content" data-cms-field="next_item_1_desc">
                  {content.next_item_1_desc}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <User className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold" data-cms-section="content" data-cms-field="next_item_2_title">{content.next_item_2_title}</p>
                <p className="text-sm text-muted-foreground" data-cms-section="content" data-cms-field="next_item_2_desc">
                  {content.next_item_2_desc}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-lg max-w-md mx-auto mb-8">
          <p className="text-sm font-semibold text-orange-600 mb-2" data-cms-section="content" data-cms-field="reminder_title">{content.reminder_title}</p>
          <p className="text-sm text-muted-foreground" data-cms-section="content" data-cms-field="reminder_text">
            {content.reminder_text}
          </p>
        </div>

        <div className="flex gap-4 justify-center flex-wrap">
          <Button
            onClick={() => navigate("/user/dashboard")}
            className="bg-accent hover:bg-accent/90"
            size="lg"
          >
            <Calendar className="w-4 h-4 mr-2" />
            <span data-cms-section="content" data-cms-field="button_primary">{content.button_primary}</span>
          </Button>
          <Button
            onClick={() => navigate("/user/book-class")}
            variant="outline"
            size="lg"
          >
            <span data-cms-section="content" data-cms-field="button_secondary">{content.button_secondary}</span>
          </Button>
          <Button
            onClick={() => navigate("/")}
            variant="ghost"
            size="lg"
          >
            <Home className="w-4 h-4 mr-2" />
            <span data-cms-section="content" data-cms-field="button_tertiary">{content.button_tertiary}</span>
          </Button>
        </div>

        <div className="mt-12 pt-8 border-t border-accent/20">
          <p className="text-sm text-muted-foreground">
            <span data-cms-section="content" data-cms-field="footer_text">{content.footer_text}</span>{" "}
            <button
              onClick={() => navigate("/locations")}
              className="text-accent hover:underline font-semibold"
            >
              <span data-cms-section="content" data-cms-field="footer_link">{content.footer_link}</span>
            </button>{" "}
            <span data-cms-section="content" data-cms-field="footer_suffix">{content.footer_suffix}</span>
          </p>
        </div>
      </div>
    </div>
    <Footer />
    </>
  );
}
