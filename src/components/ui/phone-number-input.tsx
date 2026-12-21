import * as React from "react";

import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { localPhoneDigits, PHONE_COUNTRY_CODE as COUNTRY_CODE, phoneFromLocalInput } from "@/lib/phoneNumber";

type PhoneNumberInputProps = Omit<React.ComponentProps<"input">, "type" | "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  inputClassName?: string;
};

export default function PhoneNumberInput({
  value,
  onChange,
  className,
  inputClassName,
  placeholder = "81234567890",
  ...props
}: PhoneNumberInputProps) {
  const localNumber = localPhoneDigits(value);

  // The rules (one country code, no leading 0) live in src/lib/phoneNumber.ts.
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => onChange(phoneFromLocalInput(event.target.value));

  return (
    <div className={cn("flex rounded-xl overflow-hidden border border-border bg-card focus-within:border-accent focus-within:bg-accent/5 transition-colors", className)}>
      <span className="inline-flex items-center border-r border-border px-3 text-xs font-semibold text-muted-foreground shrink-0 bg-transparent">
        {COUNTRY_CODE}
      </span>
      <Input
        type="tel"
        inputMode="numeric"
        pattern="[0-9]*"
        value={localNumber}
        onChange={handleChange}
        placeholder={placeholder}
        className={cn("border-0 bg-transparent rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-0 focus-visible:bg-transparent shadow-none h-9", inputClassName)}
        {...props}
      />
    </div>
  );
}