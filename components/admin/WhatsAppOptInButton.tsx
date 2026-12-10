"use client";

import { useState, useTransition } from "react";
import { setWhatsAppOptIn } from "@/lib/actions/admin";

// BUG-015: a WhatsApp customer who replied STOP has no self-service way back in (their
// website login is a throwaway address), so support needs a way to flip this by hand.
export function WhatsAppOptInButton({ customerId, optedIn, name }: { customerId: string; optedIn: boolean; name: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await setWhatsAppOptIn({ customerId, optedIn: !optedIn });
            if (result.error) setError(result.error);
          });
        }}
        className={`inline-flex h-11 items-center rounded-xl px-[18px] text-sm font-semibold disabled:opacity-60 ${
          optedIn ? "bg-red-100 text-red-700 hover:bg-red-200" : "bg-brand text-on-brand hover:bg-brand-dark"
        }`}
      >
        {isPending ? "Saving…" : optedIn ? `Turn off WhatsApp updates for ${name}` : `Turn on WhatsApp updates for ${name}`}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
