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
import { Manychat, ManychatShell, isManychatLive } from "./pages/Manychat";
import { Now } from "./pages/Now";
import { Button } from "./components/ui/button";
import { Skeleton } from "./components/ui/skeleton";
import { EmptyState } from "./ui/EmptyState";

const isManychatDocument = document.querySelector('meta[name="pulse-mode"]')?.getAttribute("content") === "manychat";

// One poll for the whole app: the sidebar's live dot and the Now page read the same /api/now.
function App() {
  const state = useNow();
  const manychat = state.data?.manychat;
  if (isManychatDocument || manychat) {
    return (
      <ManychatShell live={!!manychat && !state.error && isManychatLive(manychat)}>
        {manychat ? <Manychat data={manychat} refreshError={state.error?.message ?? null} refresh={state.refresh} />
          : state.loading ? <div aria-label="Loading Manychat Pulse" aria-busy="true" className="space-y-6">
            <Skeleton className="h-10 max-w-xl" />
            <Skeleton className="h-32" />
          </div> : <EmptyState title="Can’t reach Manychat Pulse" tone="error"
            action={<Button onClick={state.refresh} variant="secondary">Try again</Button>} />}
      </ManychatShell>
    );
  }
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
