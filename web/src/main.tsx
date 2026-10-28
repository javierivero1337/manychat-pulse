import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import { AppRoutes } from "./app/routes";
import { Shell } from "./app/Shell";
import { isLive, useNow } from "./lib/api";
import { Design } from "./pages/Design";
import { DocsGaps } from "./pages/DocsGaps";
import { Escalations } from "./pages/Escalations";
import { FeatureRequests } from "./pages/FeatureRequests";
import { Regressions } from "./pages/Regressions";
import { Trends } from "./pages/Trends";
import { Triage } from "./pages/Triage";
import { Incidents } from "./pages/Incidents";
import { Now } from "./pages/Now";

// One poll for the whole app: the sidebar's live dot and the Now page read the same /api/now.
function App() {
  const state = useNow();
  const live = !!state.data && !state.error && isLive(state.data.sources);
  return (
    <Shell live={live}>
      <AppRoutes
        now={<Now state={state} />}
        design={<Design />}
        pages={{ "/incidents": <Incidents />, "/escalations": <Escalations />, "/docs-gaps": <DocsGaps />, "/triage": <Triage />, "/regressions": <Regressions />, "/feature-requests": <FeatureRequests />, "/trends": <Trends /> }}
      />
    </Shell>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
