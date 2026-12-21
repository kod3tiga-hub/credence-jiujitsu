import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";
import NotFoundMobile from "@/components/mobile/pages/NotFoundMobile";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <>
    <Helmet>
      <title>Page Not Found | Credence Jiu Jitsu</title>
      <meta name="robots" content="noindex" />
    </Helmet>
    {/* Mobile design below lg; the desktop 404 below is unchanged and shows from lg. */}
    <NotFoundMobile />
    <div className="min-h-screen bg-background hidden lg:flex items-center justify-center">
      <div className="text-center space-y-8 px-4">
        <div className="space-y-4">
          <h1 className="text-8xl font-black text-accent">404</h1>
          <h2 className="text-2xl md:text-3xl font-bold text-primary">
            Page Not Found
          </h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            The page you're looking for doesn't exist or has been moved.
            Let's get you back on the mats.
          </p>
        </div>
        
        <Button variant="hero" size="lg" asChild>
          <Link to="/">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Return to Home
          </Link>
        </Button>
      </div>
    </div>
    <Footer />
    </>
  );
};

export default NotFound;
