"use client";

import { useState, useTransition } from "react";
import { cancelMyOrder } from "@/lib/actions/orders";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/Button";

// "Cancel order" (BUG-009): the one place a customer can actually cancel their own order,
// shown only while it's still pending/accepted (before the kitchen starts). Mirrors
// DeleteAccountCard's open-a-warning-then-confirm shape.
export function CancelOrderCard({ orderId }: { orderId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <section role="status" className="anim-pop-in rounded-[22px] bg-surface p-6 text-sm font-medium text-stone-700 shadow-card">
        {t("ord.cancel_by_you")}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-[22px] bg-surface p-6 shadow-card">
      {!open ? (
        <Button variant="danger" onClick={() => setOpen(true)}>
          {t("ord.cancel_button")}
        </Button>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl bg-red-50 p-4 dark:bg-red-950/30">
          <h2 className="text-base font-semibold text-red-800 dark:text-red-200">{t("ord.cancel_prompt")}</h2>
          <p className="text-sm leading-relaxed text-red-800 dark:text-red-200">{t("ord.cancel_body")}</p>
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="danger"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  const result = await cancelMyOrder(orderId);
                  if (result.error) setError(result.error);
                  else setDone(true);
                })
              }
            >
              {isPending ? t("ord.cancel_sending") : t("ord.cancel_confirm")}
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={isPending}>
              {t("ord.cancel_keep")}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
