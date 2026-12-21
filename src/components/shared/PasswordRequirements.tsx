import { Check, Circle } from "lucide-react";
import { PASSWORD_RULES } from "@/lib/passwordPolicy";
import { cn } from "@/lib/utils";

interface PasswordRequirementsProps {
  password: string;
  className?: string;
}

/** Live checklist of the password policy - each rule turns accent once it is met. */
export function PasswordRequirements({ password, className }: PasswordRequirementsProps) {
  return (
    <ul className={cn("grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 pt-1", className)} aria-label="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li
            key={rule.id}
            className={cn("flex items-center gap-1.5 text-[11px] transition-colors", met ? "text-accent" : "text-muted-foreground")}
          >
            {met ? <Check className="w-3 h-3 shrink-0" /> : <Circle className="w-3 h-3 shrink-0" />}
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
