import { useState } from "react";
import { Icon, type IconName } from "./components/Icon";
import { HistoryPage } from "./pages/HistoryPage";
import { ProvidersPage } from "./pages/ProvidersPage";
import { RipPage } from "./pages/RipPage";

type Tab = "rip" | "history" | "providers";

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "rip", label: "Ripper", icon: "disc" },
  { id: "history", label: "Historique", icon: "history" },
  { id: "providers", label: "Métadonnées", icon: "database" },
];

/** Logo: an iridescent disc. Same drawing as public/favicon.svg. */
function BrandLogo() {
  return (
    <svg className="brand-logo" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="brand-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#818cf8" />
          <stop offset="0.45" stopColor="#c084fc" />
          <stop offset="0.75" stopColor="#f472b6" />
          <stop offset="1" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#brand-sheen)" />
      <path d="M32 6a26 26 0 0 1 22.5 13L32 32z" fill="#fff" opacity="0.28" />
      <path d="M32 58a26 26 0 0 1-22.5-13L32 32z" fill="#fff" opacity="0.16" />
      <circle cx="32" cy="32" r="10" fill="#fff" opacity="0.55" />
      <circle cx="32" cy="32" r="4.5" fill="#1e1b4b" />
    </svg>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>("rip");

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand">
            <BrandLogo />
            <div>
              <div className="brand-name">AutoRip</div>
              <div className="brand-tagline">DVD et CD vers la médiathèque</div>
            </div>
          </div>
          <nav className="app-nav" aria-label="Sections">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="nav-item"
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => setTab(t.id)}
              >
                <Icon name={t.icon} />
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="app-main">
        {/*
          All three tabs stay mounted, hidden via CSS rather than conditionally
          rendered, so switching tabs keeps the rip form as filled in. A rip in
          progress no longer depends on it: RipPage rebuilds it from the
          server (status poll + SSE snapshot) on every load.
        */}
        <div hidden={tab !== "rip"}>
          <RipPage />
        </div>
        <div hidden={tab !== "history"}>
          <HistoryPage active={tab === "history"} />
        </div>
        <div hidden={tab !== "providers"}>
          <ProvidersPage />
        </div>
      </main>
    </>
  );
}
