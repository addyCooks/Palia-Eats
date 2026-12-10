import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/layout/LegalPage";
import { LEGAL } from "@/lib/utils/legal";
import { supportLinks } from "@/lib/utils/support";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What PaliaEats collects, why, who sees it, how long we keep it and how you can see, download or delete your information.",
};

export default async function PrivacyPage() {
  const t = await getT();
  const support = supportLinks();

  return (
    <LegalPage current="privacy" title={t("help.links.privacy")} intro={t("privacy.intro")}>
      <h2>{t("privacy.s1.title")}</h2>
      <p>
        {t("privacy.s1.body_a")} <a href={support.emailHref}>{support.email}</a>
        {t("privacy.s1.body_b")}
      </p>

      <h2>{t("privacy.s2.title")}</h2>
      <ul>
        <li>
          <b>{t("privacy.s2.li1_b")}</b> {t("privacy.s2.li1_c")}
        </li>
        <li>
          <b>{t("privacy.s2.li2_b")}</b> {t("privacy.s2.li2_c")}
        </li>
        <li>
          <b>{t("privacy.s2.li3_b")}</b> {t("privacy.s2.li3_c")}
        </li>
        <li>
          <b>{t("privacy.s2.li4_b")}</b> {t("privacy.s2.li4_c")}
        </li>
        <li>
          <b>{t("privacy.s2.li5_b")}</b> {t("privacy.s2.li5_c")}
        </li>
        <li>
          <b>{t("privacy.s2.li6_b")}</b> {t("privacy.s2.li6_c")}
        </li>
        <li>
          <b>{t("privacy.s2.li7_b")}</b> {t("privacy.s2.li7_c")}
        </li>
      </ul>

      <h2>{t("privacy.s3.title")}</h2>
      <ul>
        <li>{t("privacy.s3.li1")}</li>
        <li>{t("privacy.s3.li2")}</li>
        <li>{t("privacy.s3.li3")}</li>
        <li>{t("privacy.s3.li4")}</li>
      </ul>
      <p>{t("privacy.s3.body")}</p>

      <h2>{t("privacy.s4.title")}</h2>
      <ul>
        <li>
          <b>{t("privacy.s4.li1_b")}</b> {t("privacy.s4.li1_c")}
        </li>
        <li>
          <b>{t("privacy.s4.li2_b")}</b>
          {t("privacy.s4.li2_c")}
        </li>
        <li>
          <b>{t("privacy.s4.li3_b")}</b> {t("privacy.s4.li3_c")}
        </li>
      </ul>

      <h2>{t("privacy.s5.title")}</h2>
      <ul>
        <li>{t("privacy.s5.li1")}</li>
        <li>{t("privacy.s5.li2")}</li>
        <li>{t("privacy.s5.li3")}</li>
        <li>{t("privacy.s5.li4")}</li>
      </ul>
      <p>{t("privacy.s5.body")}</p>

      <h2>{t("privacy.s6.title")}</h2>
      <ul>
        <li>{t("privacy.s6.li1")}</li>
        <li>{t("privacy.s6.li2")}</li>
        <li>{t("privacy.s6.li3")}</li>
        <li>{t("privacy.s6.li4")}</li>
        <li>{t("privacy.s6.li5")}</li>
      </ul>

      <h2>{t("privacy.s7.title")}</h2>
      <ul>
        <li>
          <b>{t("privacy.s7.li1_b")}</b> {t("privacy.s7.li1_c")} <Link href="/account">{t("footer.my_account")}</Link>
          {t("privacy.s7.li1_d")}
        </li>
        <li>
          <b>{t("privacy.s7.li2_b")}</b> {t("privacy.s7.li2_c")}
        </li>
        <li>
          <b>{t("privacy.s7.li3_b")}</b> {t("privacy.s7.li3_c")}
        </li>
        <li>
          <b>{t("privacy.s7.li4_b")}</b> {t("privacy.s7.li4_c")}
        </li>
        <li>
          <b>{t("privacy.s7.li5_b")}</b> {t("privacy.s7.li5_c")}
        </li>
      </ul>

      <h2>{t("privacy.s8.title")}</h2>
      <p>{t("privacy.s8.body")}</p>

      <h2>{t("privacy.s9.title")}</h2>
      <p>{t("privacy.s9.body")}</p>

      <h2>{t("privacy.s10.title")}</h2>
      <p>{t("privacy.s10.body")}</p>

      <h2>{t("privacy.s11.title")}</h2>
      <p>
        <b>
          {LEGAL.officerTitle}: {LEGAL.officerName}
        </b>
        {t("privacy.s11.body_a", { place: LEGAL.place })} <a href={support.emailHref}>{support.email}</a>
        {t("privacy.s11.body_b", { hours: LEGAL.acknowledgeHours, days: LEGAL.resolveDays })}
      </p>
    </LegalPage>
  );
}
