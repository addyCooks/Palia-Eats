"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLoyaltySettings, redeemLoyaltyReward, type LoyaltyCustomer } from "@/lib/actions/panel";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";

type LoyaltyCardProps = {
  enabled: boolean;
  ordersRequired: number;
  rewardText: string | null;
  ready: LoyaltyCustomer[];
};

// Entirely optional: a restaurant may run its own "order N times, get a reward" nudge.
// Counting is automatic; handing over the reward is a tap here once the restaurant has
// actually given it to the customer (often a free item, not something we can apply ourselves).
export function LoyaltyCard({ enabled: initialEnabled, ordersRequired, rewardText, ready }: LoyaltyCardProps) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [orders, setOrders] = useState(String(ordersRequired));
  const [reward, setReward] = useState(rewardText ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const [redeeming, setRedeeming] = useState<string | null>(null);

  function save() {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await setLoyaltySettings({
        enabled,
        ordersRequired: Number(orders),
        rewardText: reward,
      });
      if (result.error) setError(result.error);
      else setSaved(true);
    });
  }

  function redeem(customerId: string) {
    setRedeeming(customerId);
    startTransition(async () => {
      await redeemLoyaltyReward(customerId);
      setRedeeming(null);
      router.refresh();
    });
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[17px] font-semibold">Loyalty reward</h2>
          <p className="text-sm text-stone-600">
            Give regulars a reason to come back, e.g. a free item after every 5 orders. Entirely your choice —
            off unless you turn it on.
          </p>
        </div>
        <Toggle checked={enabled} onChange={setEnabled} label="Loyalty reward" />
      </div>

      {enabled && (
        <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-4">
          <Input
            label="Orders needed"
            type="number"
            min={1}
            max={50}
            value={orders}
            onChange={(e) => setOrders(e.target.value)}
          />
          <Input
            label="Reward"
            placeholder="e.g. Free Gulab Jamun"
            maxLength={120}
            value={reward}
            onChange={(e) => setReward(e.target.value)}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {saved && !error && (
        <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
          Saved.
        </p>
      )}
      <Button onClick={save} disabled={pending} className="self-start">
        {pending ? "Saving…" : "Save"}
      </Button>

      {enabled && ready.length > 0 && (
        <div className="flex flex-col gap-2.5 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Ready for their reward</h3>
          <ul className="flex flex-col gap-2">
            {ready
              .filter((c) => c.progress >= ordersRequired)
              .map((c) => (
                <li key={c.customerId} className="flex items-center justify-between gap-3 rounded-xl bg-background p-3 text-sm">
                  <span className="min-w-0 truncate">
                    {c.customerName}
                    {c.phone ? ` · ${c.phone}` : ""} — {c.progress} orders
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={pending && redeeming === c.customerId}
                    onClick={() => redeem(c.customerId)}
                  >
                    {redeeming === c.customerId ? "Marking…" : "Mark redeemed"}
                  </Button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
