"use client";

import { useState } from "react";
import { referralUrl } from "@/lib/utils/site";
import { formatPrice } from "@/lib/utils/format";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/Button";

export function ReferralCard({ referralCode, creditBalance }: { referralCode: string; creditBalance: number }) {
  const t = useT();
  const [note, setNote] = useState<string | null>(null);
  const url = referralUrl(referralCode);

  function flash(message: string) {
    setNote(message);
    window.setTimeout(() => setNote(null), 2500);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      flash(t("account.referral.copied"));
    } catch {
      flash(t("account.referral.copy_failed"));
    }
  }

  async function shareLink() {
    if (typeof navigator.share !== "function") return copyLink();
    try {
      await navigator.share({ title: "PaliaEats", text: t("account.referral.share_text"), url });
    } catch {
      // The person closed the share sheet; nothing to do.
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-[22px] bg-surface p-5 shadow-card sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">{t("account.referral.title")}</h2>
        <p className="-mt-1 text-sm text-stone-600">{t("account.referral.intro")}</p>
      </div>

      {creditBalance > 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          {t("account.referral.balance", { amount: formatPrice(creditBalance) })}
        </p>
      )}

      <input
        readOnly
        value={url}
        aria-label={t("account.referral.link_label")}
        onFocus={(e) => e.currentTarget.select()}
        className="h-11 w-full rounded-xl border-[1.5px] border-border bg-background px-3.5 text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={copyLink}>
          {t("account.referral.copy")}
        </Button>
        <Button size="sm" variant="secondary" onClick={shareLink}>
          {t("account.referral.share")}
        </Button>
      </div>
      <p role="status" className="min-h-5 text-sm font-medium text-accent">
        {note}
      </p>
    </section>
  );
}
