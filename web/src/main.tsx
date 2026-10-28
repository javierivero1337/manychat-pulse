import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import { AppRoutes } from "./app/routes";
import { Shell } from "./app/Shell";
import { Design } from "./pages/Design";

// The Now page lands in Task 12; until then it renders its heading only.
function Placeholder({ title }: { title: string }) {
  return <h1 className="text-2xl font-semibold">{title}</h1>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Shell>
        <AppRoutes now={<Placeholder title="Now" />} design={<Design />} />
      </Shell>
    </BrowserRouter>
  </StrictMode>,
);
