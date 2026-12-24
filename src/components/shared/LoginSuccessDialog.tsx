import { useEffect } from 'react';
import { CheckCircle } from 'lucide-react';

interface LoginSuccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  message?: string;
  duration?: number;
}

export function LoginSuccessDialog({
  open,
  onOpenChange,
  title = "WELCOME BACK",
  message = "You have signed in successfully.",
  duration = 3000,
}: LoginSuccessDialogProps) {
  useEffect(() => {
    if (!open) return;

    const timer = setTimeout(() => {
      onOpenChange(false);
    }, duration);

    return () => clearTimeout(timer);
  }, [open, duration, onOpenChange]);

  if (!open) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-background border border-border/60 rounded-lg p-4 shadow-lg backdrop-blur-sm">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 mt-0.5">
            <CheckCircle className="w-5 h-5 text-accent" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-foreground">
              {title}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {message}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
