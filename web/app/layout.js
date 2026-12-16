import Link from "next/link";
import { Inter, Unbounded } from "next/font/google";
import "./globals.css";
import { t, DEFAULT_LOCALE } from "@/strings";
import LanguageSwitch from "@/components/LanguageSwitch";
import SiteFooter from "@/components/SiteFooter";
import BuilderLink from "@/components/BuilderLink";
import { CatalogMetaProvider } from "@/components/CatalogMeta";
import { CATALOG_META } from "@/lib/catalog";
import { regionShops } from "@/lib/regions";

// Fonts are self-hosted by next/font; globals.css reads them through these CSS variables.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const unbounded = Unbounded({ subsets: ["latin"], variable: "--font-unbounded" });

export const metadata = {
  title: t.meta.title,
  description: t.meta.description,
};

export default function RootLayout({ children }) {
  return (
    <html lang={DEFAULT_LOCALE} className={`${inter.variable} ${unbounded.variable}`}>
      <body>
        {/* First Tab stop: jumps past the header to the page content. */}
        <a className="skip-link" href="#main">
          {t.a11y.skipToContent}
        </a>
        <header className="site-header">
          <Link href="/" className="logo">
            {/* A CPU seen from above: the mark next to the wordmark */}
            <svg className="logo-mark" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
              <rect x="4" y="4" width="18" height="18" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
              <rect x="9" y="9" width="8" height="8" rx="1" fill="var(--accent)" />
              <path
                d="M9 0v4M13 0v4M17 0v4M9 22v4M13 22v4M17 22v4M0 9h4M0 13h4M0 17h4M22 9h4M22 13h4M22 17h4"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            </svg>
            {/* One element, so the flex gap after the icon does not split the wordmark */}
            <span className="logo-text">
              Build<span>Wise</span>
            </span>
          </Link>
          <nav className="site-nav">
            <BuilderLink />
            <LanguageSwitch />
          </nav>
        </header>
        <main id="main" className="container" tabIndex={-1}>
          <CatalogMetaProvider updatedIso={CATALOG_META.generatedAt}>{children}</CatalogMetaProvider>
        </main>
        {/* Default market's shop line; SiteFooter follows ?market= in the browser. */}
        <SiteFooter shops={regionShops("fi")} updatedIso={CATALOG_META.generatedAt} />
      </body>
    </html>
  );
}
