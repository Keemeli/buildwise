"use client";

import Link from "next/link";
import { useT } from "@/lib/locale";
import BudgetForm from "@/components/BudgetForm";
import ExampleBuildCard from "@/components/ExampleBuildCard";
import { EXAMPLE_BUILDS } from "@/mock/build";

// Front page. `partCount`, `shops` and `updatedIso` come from the catalogue on the server,
// so the numbers shown are always the real ones.
export default function Landing({ partCount, shops, updatedIso, minimums }) {
  const t = useT();
  const updated = new Date(updatedIso).toLocaleDateString(t.locale, { timeZone: "UTC" });
  // Title with one part in the accent colour. If the accent text is not found, the whole title is plain.
  const accentAt = t.landing.title.indexOf(t.landing.titleAccent);
  const title =
    accentAt < 0 ? (
      t.landing.title
    ) : (
      <>
        {t.landing.title.slice(0, accentAt)}
        <em>{t.landing.titleAccent}</em>
        {t.landing.title.slice(accentAt + t.landing.titleAccent.length)}
      </>
    );

  return (
    <div className="landing">
      <section className="landing-hero">
        {/* Title and lead span the width, so the form and the examples below start on the same line. */}
        <div className="landing-intro">
          <p className="landing-eyebrow">{shops}</p>
          <h1>{title}</h1>
          <p className="lead">{t.landing.lead}</p>
        </div>

        <div>
          {/* One main action; the builder is the secondary route, so it is a link, not a second card. */}
          <div className="card start-card start-primary">
            <h2>{t.landing.budgetTitle}</h2>
            <BudgetForm minimums={minimums} />
          </div>

          <div className="landing-alt">
            <span>{t.landing.builderPrompt}</span>
            <Link href="/builder" className="button button-secondary">
              {t.landing.openBuilder}
            </Link>
          </div>
          {/* Upgrading is a real use case, so this is a visible note, not small print */}
          <p className="landing-upgrade">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
            <span>{t.landing.upgradeNote}</span>
          </p>
        </div>

        <div className="landing-art">
          {EXAMPLE_BUILDS.map((build) => (
            <ExampleBuildCard key={build.game} build={build} />
          ))}
        </div>
      </section>

      <section className="landing-features">
        <div className="feature">
          <h3>{t.landing.compatTitle}</h3>
          <p className="muted small">{t.landing.compatText}</p>
        </div>
        <div className="feature">
          <h3>{t.landing.fpsTitle}</h3>
          <p className="muted small">{t.landing.fpsText}</p>
        </div>
        <div className="feature">
          <h3>{t.landing.catalogTitle(partCount)}</h3>
          <p className="muted small">{t.landing.catalogText(shops, updated)}</p>
        </div>
      </section>
    </div>
  );
}
