import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/layout/LegalPage";
import { LEGAL } from "@/lib/utils/legal";
import { supportLinks } from "@/lib/utils/support";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "The rules for using PaliaEats: ordering, payment, delivery, cancellations and fair use.",
};

export default async function TermsPage() {
  const t = await getT();
  const support = supportLinks();

  return (
    <LegalPage current="terms" title={t("help.links.terms")} intro={t("terms.intro")}>
      <h2>{t("terms.s1.title")}</h2>
      <p>
        {t("terms.s1.body_a")} <b>{t("terms.s1.body_b")}</b> {t("terms.s1.body_c")}
      </p>

      <h2>{t("terms.s2.title")}</h2>
      <ul>
        <li>{t("terms.s2.li1")}</li>
        <li>{t("terms.s2.li2")}</li>
        <li>{t("terms.s2.li3")}</li>
      </ul>

      <h2>{t("terms.s3.title")}</h2>
      <ul>
        <li>{t("terms.s3.li1")}</li>
        <li>{t("terms.s3.li2")}</li>
        <li>{t("terms.s3.li3", { minutes: LEGAL.autoCancelMinutes })}</li>
      </ul>

      <h2>{t("terms.s4.title")}</h2>
      <p>
        {t("terms.s4.body_a")} <b>{t("terms.s4.body_b")}</b>
        {t("terms.s4.body_c")}
      </p>

      <h2>{t("terms.s5.title")}</h2>
      <ul>
        <li>{t("terms.s5.li1")}</li>
        <li>{t("terms.s5.li2")}</li>
        <li>{t("terms.s5.li3")}</li>
      </ul>

      <h2>{t("terms.s6.title")}</h2>
      <p>
        {t("terms.s6.body_a")} <Link href="/refunds">{t("help.links.refunds")}</Link>{" "}
        {t("terms.s6.body_b", { hours: LEGAL.reportWithinHours })}
      </p>

      <h2>{t("terms.s7.title")}</h2>
      <p>{t("terms.s7.body")}</p>

      <h2>{t("terms.s8.title")}</h2>
      <p>{t("terms.s8.body")}</p>

      <h2>{t("terms.s9.title")}</h2>
      <p>{t("terms.s9.lead")}</p>
      <ul>
        <li>{t("terms.s9.li1")}</li>
        <li>{t("terms.s9.li2")}</li>
        <li>{t("terms.s9.li3")}</li>
        <li>{t("terms.s9.li4")}</li>
      </ul>
      <p>{t("terms.s9.body")}</p>

      <h2>{t("terms.s10.title")}</h2>
      <p>{t("terms.s10.body")}</p>

      <h2>{t("terms.s11.title")}</h2>
      <p>{t("terms.s11.body")}</p>

      <h2>{t("terms.s12.title")}</h2>
      <p>{t("terms.s12.body")}</p>

      <h2>{t("terms.s13.title")}</h2>
      <p>
        <b>
          {LEGAL.officerTitle}: {LEGAL.officerName}
        </b>
        {t("terms.s13.body_a", { place: LEGAL.place })} <a href={support.emailHref}>{support.email}</a>
        {t("terms.s13.body_b", { hours: LEGAL.acknowledgeHours, days: LEGAL.resolveDays })}{" "}
        <Link href="/privacy">{t("help.links.privacy")}</Link>
        {t("terms.s13.body_c")}
      </p>
    </LegalPage>
  );
}
