import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import { AppRoutes } from "./app/routes";
import { Shell } from "./app/Shell";

// Now and Design pages land in Tasks 11–12; until then they render their headings only.
function Placeholder({ title }: { title: string }) {
  return <h1 className="text-2xl font-semibold">{title}</h1>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Shell>
        <AppRoutes now={<Placeholder title="Now" />} design={<Placeholder title="Design system" />} />
      </Shell>
    </BrowserRouter>
  </StrictMode>,
);
