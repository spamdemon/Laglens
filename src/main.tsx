import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { boxPickWhat, inClickBar, termsStatus } from "./api";
import { BoxPick } from "./clicker/BoxPick";
import { ClickBar } from "./clicker/ClickBar";
import { TermsGate } from "./components/TermsGate";
import type { TermsStatus } from "./types";
import { applyCachedLook } from "./useLook";
import "@fontsource/rajdhani/latin-500.css";
import "@fontsource/rajdhani/latin-600.css";
import "@fontsource/rajdhani/latin-700.css";
import "@fontsource/exo-2/latin-400.css";
import "@fontsource/exo-2/latin-600.css";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-600.css";
import "@fontsource/nunito/latin-400.css";
import "@fontsource/nunito/latin-600.css";
import "@fontsource/nunito/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-600.css";
// v0.18: Kakusei's own Mincho pairing, and fonts made for reading and studying.
// Latin letters only: Japanese characters use Windows' Yu Mincho / Yu Gothic.
import "@fontsource/shippori-mincho/latin-500.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "@fontsource/zen-kaku-gothic-new/latin-400.css";
import "@fontsource/zen-kaku-gothic-new/latin-500.css";
import "@fontsource/zen-kaku-gothic-new/latin-700.css";
import "@fontsource/lexend/latin-400.css";
import "@fontsource/lexend/latin-600.css";
import "@fontsource/atkinson-hyperlegible/latin-400.css";
import "@fontsource/atkinson-hyperlegible/latin-700.css";
import "@fontsource/literata/latin-400.css";
import "@fontsource/literata/latin-600.css";
import "./styles.css";

applyCachedLook();

// Kakusei's pages load only in its main window (since 0.35.2): the see-through
// window and the tiny bar open fast without them.
const App = lazy(() => import("./App"));

/** Kakusei itself, once the Terms of Use and Privacy notice are agreed to. */
function Root() {
  const [terms, setTerms] = useState<TermsStatus | "ok" | null>(null);
  useEffect(() => {
    termsStatus()
      .then((s) => setTerms(s.needed ? s : "ok"))
      .catch((e) => {
        console.warn("Couldn't read the terms agreement:", e);
        setTerms("ok");
      });
  }, []);
  if (terms === null) return null;
  if (terms !== "ok") return <TermsGate status={terms} onAgreed={() => setTerms("ok")} />;
  return (
    <Suspense fallback={null}>
      <App />
    </Suspense>
  );
}

// The auto clicker's tiny bar and auto-spin's see-through window are windows of
// their own, opened only after the Terms are agreed to.
const pick = boxPickWhat();
createRoot(document.getElementById("root")!).render(<StrictMode>{pick ? <BoxPick what={pick} /> : inClickBar() ? <ClickBar /> : <Root />}</StrictMode>);
