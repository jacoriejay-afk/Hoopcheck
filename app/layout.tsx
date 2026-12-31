import { gameSchedulePublished } from "../lib/game-schedule/release";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./fonts/inter/inter.css";
import localFont from "next/font/local";
import Link from "next/link";
import Script from "next/script";
import "./globals.css";
import "./hoopcheck-rebrand.css";
import "./hoopcheck-polish.css";
import "./hoopcheck-final-overrides.css";
import "./hoopcheck-preview-system.css";
import "./hoopcheck-player-profile.css";
import "./hoopcheck-directory-profile.css";
import "./hoopcheck-surface-contract.css";
import "./hoopcheck-responsive-layout.css";
import "./hoopcheck-theme-tokens.css";
import "./hoopcheck-directory-card-fixes.css";
import "./hoopcheck-theme-audit.css";
import "./hoopcheck-lm2-contract.css";
import "./hoopcheck-root-cause.css";
import "./hoopcheck-mobile-density.css";
import "./hoopcheck-lm2d-contrast.css";
import "./hoopcheck-motion.css";
import "./hoopcheck-mobile-tabbar-repair.css";
import "./hoopcheck-lm2e-account-layout.css";
import "./hoopcheck-sp1-spacing.css";
import "./hoopcheck-lg1-logo-contrast.css";
import "./hoopcheck-ux2b-profile-completion.css";
import "./hoopcheck-ia1-home.css";
import "./hoopcheck-brand-navigation.css";
import "./hoopcheck-reference-identity.css";
import "./hoopcheck-type-system.css";
import "./hoopfeed-topbar-only.css";
import "./hoopcheck-pastel-profiles.css";
import "./hoopcheck-smooth-experience.css";
import OfflineRuntime from "../components/OfflineRuntime";
import ThemeProvider from "../components/ThemeProvider";
import AuthProvider from "../components/AuthProvider";
import MfaSession from "../components/MfaSession";
import "./hoopcheck-mfa.css";
import GlobalBackButton from "../components/GlobalBackButton";
import LanguageProvider from "../components/LanguageProvider";
import BottomNav from "../components/BottomNav";
import ProtectionLayer from "../components/ProtectionLayer";
import AnalyticsTracker from "../components/AnalyticsTracker";
import SiteHeader from "../components/SiteHeader";
import SkipToContent from "../components/SkipToContent";
import Logo from "../components/Logo";
import CourtLines from "../components/CourtLines";
import PageTransition from "../components/PageTransition";
import { PageShell } from "../components/LayoutSystem";
import "./hoopcheck-layout-system.css";
import "./hoopcheck-desk-fix-2.css";
import "./hoopcheck-desk-3.css";
import "./hoopcheck-card-pairing.css";
import "./hoopcheck-hub-empty-state-pairing.css";
import "./hoopcheck-preview-mobile-hotfix.css";
import "./hoopcheck-global-scoreboard.css";
import "./hoopcheck-unified-layout.css";
import "./hoopcheck-spacing-density-consolidated.css";
import "./hoopcheck-membership-refresh.css";
import "./hoopcheck-flow.css";
import "./hoopcheck-liquid-glass.css";
import "./styles/liquid-glass.css";
import "./hoopcheck-lm2f-bottom-nav.css";
import "./hoopcheck-account-system.css";
import "./hoopcheck-page-shell.css";
import "./hoopcheck-visual-final.css";
import "./hoopcheck-ui-video-consistency.css";
import "./hoopcheck-discovery-profile.css";
import "./hoopcheck-profile-light-unification.css";
import "./hoopcheck-passport-mobile-spacing.css";
import "./hoopcheck-career-review.css";
import "./hoopcheck-profile-groups-live-accessibility.css";
import "./hc-social-density-20261122.css";
import "./hc-site-rhythm-20261122.css";
import "./hc-ios-glass-refinement.css";
import "./hc-courtside-remodel.css";
import "./hoopcheck-parity-accessibility.css";
import "./hoopcheck-entry-parity.css";
import "./hoopcheck-build25-shell.css";
import "./hoopcheck-layout-access.css";
import "./hoopcheck-connected-social.css";
import { SITE_URL } from "../lib/site-url";
import { recoveryEntryBootstrap } from "../lib/auth/password-recovery";
import { normalizeThemePreference, THEME_PREFERENCES, usesDarkPalette } from "../lib/theme-preference";

const displayFont = localFont({
  src: "./hoopcheck-display.woff2",
  variable: "--font-display",
  weight: "400",
  display: "swap",
  adjustFontFallback: false,
});
const siteUrl = SITE_URL;
const defaultTitle = "HoopCheck™ - Global Basketball Community & Player Research";
const defaultDescription = "HoopCheck™ connects players, fans, coaches, agents and teams worldwide. Research basketball teams and leagues, discover player experiences and connect.";
const socialImage = "/icons/hoopcheck-512.png";
const officialInstagram = "https://www.instagram.com/_hoopcheck/";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: defaultTitle, template: "%s | HoopCheck™" },
  description: defaultDescription,
  applicationName: "HoopCheck",
  keywords: [
    "HoopCheck", "overseas basketball", "professional basketball teams",
    "basketball coach reviews", "basketball league reviews", "basketball agents",
    "international basketball", "basketball player experiences",
  ],
  openGraph: {
    type: "website",
    siteName: "HoopCheck",
    title: defaultTitle,
    description: defaultDescription,
    url: siteUrl,
    images: [{ url: socialImage, alt: "HoopCheck — Know Who You're Signing With" }],
  },
  twitter: {
    card: "summary_large_image",
    title: defaultTitle,
    description: defaultDescription,
    images: [socialImage],
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "HoopCheck", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml", sizes: "any" }],
    apple: [{ url: "/icons/hoopcheck-180.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#FF5A1F",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  const savedLanguage = cookieStore.get("hoopcheck-language")?.value;
  const initialTheme = normalizeThemePreference(cookieStore.get("hoopcheck-theme")?.value);
  const initialThemeClasses = initialTheme === "midnight" ? "theme-dark theme-midnight" : usesDarkPalette(initialTheme) ? "theme-dark" : "theme-light";
  const supportedLanguages = ["en", "es", "fr", "de", "tr", "pt", "it", "el", "ar", "ru", "az", "pl", "zh", "ja", "sr", "fi", "he", "lt", "uk"] as const;
  const initialLanguage = supportedLanguages.includes(savedLanguage as (typeof supportedLanguages)[number]) ? savedLanguage as (typeof supportedLanguages)[number] : "en";
  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: "HoopCheck",
    alternateName: "HoopCheck™",
    url: siteUrl,
    description: defaultDescription,
    slogan: "Know who you're signing with.",
    sameAs: [officialInstagram],
    founder: { "@type": "Person", "@id": `${siteUrl}/founder#person`, name: "Jacorie Archie", url: `${siteUrl}/founder` },
    contactPoint: { "@type": "ContactPoint", contactType: "Customer support", email: "HoopCheck@outlook.com", url: `${siteUrl}/support` },
    logo: { "@type": "ImageObject", url: new URL(socialImage, siteUrl).toString(), width: 512, height: 512 },
    image: new URL(socialImage, siteUrl).toString(),
  };
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: "HoopCheck",
    alternateName: ["HoopCheck™", "hoopcheck.online"],
    url: siteUrl,
    description: defaultDescription,
    publisher: { "@id": `${siteUrl}/#organization` },
  };

  return (
    <html lang={initialLanguage} dir={(initialLanguage === "ar" || initialLanguage === "he") ? "rtl" : "ltr"} className={`${displayFont.variable} ${initialThemeClasses}`} suppressHydrationWarning>
      <head><script id="hoopcheck-recovery-entry" dangerouslySetInnerHTML={{ __html: recoveryEntryBootstrap }} /><Script id="hoopcheck-theme-init" strategy="beforeInteractive">{ `(function(){try{var root=document.documentElement;var m=document.cookie.match(/(?:^|;\\s*)hoopcheck-theme=([^;]+)/);var cookie=m?decodeURIComponent(m[1]):null;var stored=localStorage.getItem("hoopcheck-theme");var pref=stored||cookie||"${initialTheme}";if(pref==="dynamic")pref="dark";if(!${JSON.stringify(THEME_PREFERENCES)}.includes(pref))pref="system";var dark=pref==="dark"||pref==="midnight"||(pref==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);root.classList.toggle("theme-dark",dark);root.classList.toggle("theme-light",!dark);root.classList.toggle("theme-midnight",pref==="midnight");root.style.colorScheme=dark?"dark":"light";if(stored!==pref)localStorage.setItem("hoopcheck-theme",pref);if(cookie!==pref)document.cookie="hoopcheck-theme="+encodeURIComponent(pref)+"; Path=/; Max-Age=31536000; SameSite=Lax";}catch(e){}})();` }</Script></head>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c") }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c") }} />
        <ProtectionLayer />
        <OfflineRuntime />
        <ThemeProvider initialTheme={initialTheme}>
          <AuthProvider>
            <MfaSession><LanguageProvider initialLanguage={initialLanguage}>
              <AnalyticsTracker />
              <SkipToContent />
              <SiteHeader />
              <BottomNav />
              <PageShell id="hoopcheck-main-content" tabIndex={-1}><GlobalBackButton /><PageTransition>{children}</PageTransition></PageShell>
            </LanguageProvider></MfaSession>
          </AuthProvider>
        </ThemeProvider>
        <footer className="site-footer">
          <CourtLines variant="full-court" className="hc-court-footer-art" />
          <div className="footer-inner">
            <div className="footer-brand">
              <Link href="/" className="footer-logo" aria-label="HoopCheck home"><Logo variant="full" size={42} /></Link>
              <p>Research the basketball world before you commit.</p>
            </div>
            <div className="footer-links">
              <div>
                <strong>HoopCheck</strong>
                <Link href="/about">About Us</Link>
                <Link href="/founder">Our Founder</Link>
                <Link href="/company">Company</Link>
                <Link href="/partners">Partnerships</Link>
                <a href={officialInstagram} target="_blank" rel="noopener noreferrer">Official Instagram</a>
                <span className="muted">Account required for member access.</span>
                <Link href="/membership">Membership</Link>
              </div>
              <div>
                <strong>Basketball directory</strong>
                <Link href="/teams">Professional basketball teams</Link>
                <Link href="/womens">Women’s basketball teams</Link>
                <Link href="/leagues">Basketball leagues</Link>
                <Link href="/players">Basketball players</Link>
                <Link href="/coaches">Basketball coaches</Link>
                {gameSchedulePublished&&<Link href="/live-games">Basketball game schedule</Link>}
              </div>
              <div>
                <strong>Account</strong>
                <Link href="/login">Log In</Link>
                <Link href="/signup">Sign Up</Link>
                <Link href="/membership">Membership</Link>
                <Link href="/dashboard">Dashboard</Link>
              </div>
              <div>
                <strong>Legal</strong>
                <Link href="/terms">Terms of Service</Link>
                <Link href="/privacy">Privacy Policy</Link>
                <Link href="/community-guidelines">Community Guidelines</Link>
              </div>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} HoopCheck. All rights reserved.</span>
            <span>Built for basketball players.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
