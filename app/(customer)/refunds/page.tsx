import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/layout/LegalPage";
import { LEGAL } from "@/lib/utils/legal";
import { supportLinks } from "@/lib/utils/support";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "Cancellations & Refunds",
  description: "How cancelling an order works on PaliaEats, and what we do when something is wrong with a delivery.",
};

export default async function RefundsPage() {
  const t = await getT();
  const support = supportLinks();

  return (
    <LegalPage current="refunds" title={t("help.links.refunds")} intro={t("refunds.intro")}>
      <h2>{t("refunds.s1.title")}</h2>
      <p>{t("refunds.s1.body")}</p>

      <h2>{t("refunds.s2.title")}</h2>
      <ul>
        <li>
          <b>{t("refunds.s2.li1_b")}</b> {t("refunds.s2.li1_c")} <Link href="/orders">{t("nav.my_orders")}</Link>
          {t("refunds.s2.li1_d")}
        </li>
        <li>
          <b>{t("refunds.s2.li2_b")}</b> {t("refunds.s2.li2_c")}
        </li>
        <li>
          <b>{t("refunds.s2.li3_b")}</b> {t("refunds.s2.li3_c")}
        </li>
      </ul>

      <h2>{t("refunds.s3.title")}</h2>
      <p>{t("refunds.s3.body", { minutes: LEGAL.autoCancelMinutes })}</p>

      <h2>{t("refunds.s4.title")}</h2>
      <p>
        {t("refunds.s4.lead_a")} <b>{t("refunds.s4.lead_b", { hours: LEGAL.reportWithinHours })}</b>{" "}
        {t("refunds.s4.lead_c")}
      </p>
      <ul>
        <li>{t("refunds.s4.li1")}</li>
        <li>{t("refunds.s4.li2")}</li>
        <li>{t("refunds.s4.li3")}</li>
      </ul>
      <p>{t("refunds.s4.body")}</p>

      <h2>{t("refunds.s5.title")}</h2>
      <ul>
        <li>{t("refunds.s5.li1")}</li>
        <li>{t("refunds.s5.li2")}</li>
        <li>{t("refunds.s5.li3")}</li>
        <li>{t("refunds.s5.li4")}</li>
      </ul>

      <h2>{t("refunds.s6.title")}</h2>
      <p>{t("refunds.s6.body")}</p>

      <h2>{t("refunds.s7.title")}</h2>
      <p>
        {t("refunds.s7.body_a")} <a href={support.emailHref}>{support.email}</a>
        {t("refunds.s7.body_b", { reply_hours: support.hours, officer: LEGAL.officerTitle })}{" "}
        <Link href="/terms">{t("help.links.terms")}</Link>
        {t("refunds.s7.body_c")}
      </p>
    </LegalPage>
  );
}
