"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** "a@x.co, b@x.co" ⇄ chips. The value stays a comma-separated string, as the email API takes it. */
export function splitEmails(value: string): string[] {
  return value.split(/[,;\n]/).map((e) => e.trim()).filter(Boolean);
}

/**
 * Several email addresses as chips: type an address and press Enter, comma or space (or paste a
 * list). Backspace in the empty box removes the last chip. An address that is not valid shows red.
 */
export function EmailRecipientsInput({
  id,
  value,
  onChange,
  placeholder,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const emails = splitEmails(value);
  const [draft, setDraft] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  const commit = (text: string) => {
    const added = splitEmails(text.replace(/\s+/g, ","));
    if (!added.length) return;
    const seen = new Set(emails.map((e) => e.toLowerCase()));
    const next = [...emails, ...added.filter((e) => !seen.has(e.toLowerCase()) && (seen.add(e.toLowerCase()), true))];
    onChange(next.join(", "));
    setDraft("");
  };
  const remove = (index: number) => onChange(emails.filter((_, i) => i !== index).join(", "));

  return (
    <div
      className={cn(
        "flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-sm",
        "focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1",
        disabled && "cursor-not-allowed opacity-60",
      )}
      onClick={() => inputRef.current?.focus()}
    >
      {emails.map((email, index) => (
        <span
          key={`${email}-${index}`}
          className={cn(
            "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
            EMAIL.test(email) ? "bg-muted" : "border-destructive bg-destructive/10 text-destructive",
          )}
          title={EMAIL.test(email) ? email : `${email} is not a valid email address`}
        >
          <span className="truncate">{email}</span>
          {disabled ? null : (
            <button
              type="button"
              className="rounded-full p-0.5 hover:bg-foreground/10"
              aria-label={`Remove ${email}`}
              onClick={(e) => {
                e.stopPropagation();
                remove(index);
              }}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      <input
        ref={inputRef}
        id={id}
        type="email"
        multiple
        className="min-w-[10rem] flex-1 bg-transparent py-1 outline-none placeholder:text-muted-foreground"
        placeholder={emails.length ? "Add another" : placeholder}
        value={draft}
        disabled={disabled}
        autoComplete="email"
        onChange={(e) => {
          const text = e.target.value;
          if (/[,;\s]$/.test(text)) commit(text);
          else setDraft(text);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft.trim()) {
            e.preventDefault();
            commit(draft);
          } else if (e.key === "Backspace" && !draft && emails.length) {
            remove(emails.length - 1);
          }
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          if (/[,;\s]/.test(text.trim())) {
            e.preventDefault();
            commit(`${draft} ${text}`);
          }
        }}
        onBlur={() => commit(draft)}
      />
    </div>
  );
}

/** The chips plus whatever is still typed, for sending. */
export function hasInvalidEmail(value: string): boolean {
  return splitEmails(value).some((e) => !EMAIL.test(e));
}
