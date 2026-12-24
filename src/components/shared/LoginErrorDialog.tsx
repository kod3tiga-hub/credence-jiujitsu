import { useEffect } from 'react';
import { AlertCircle } from 'lucide-react';

interface LoginErrorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  message?: string;
  duration?: number;
}

export function LoginErrorDialog({
  open,
  onOpenChange,
  title = "SIGN IN FAILED",
  message = "Invalid email or password.",
  duration = 5000,
}: LoginErrorDialogProps) {
  useEffect(() => {
    if (!open) return;

    const timer = setTimeout(() => {
      onOpenChange(false);
    }, duration);

    return () => clearTimeout(timer);
  }, [open, duration, onOpenChange]);

  if (!open) return null;

  return (
    <div role="alert" className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-background border border-destructive/50 rounded-lg p-4 shadow-lg backdrop-blur-sm">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 mt-0.5">
            <AlertCircle className="w-5 h-5 text-destructive" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-destructive">
              {title}
            </p>
            <p className="text-xs text-destructive/80 mt-1 leading-relaxed">
              {message}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
