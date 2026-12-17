import "./polyfill.ts";
import "./styles.css";
import "./pages.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";

import { Shell } from "./components/ui.tsx";
import { Console } from "./pages/Console.tsx";
import { HiveView } from "./pages/HiveView.tsx";
import { Join } from "./pages/Join.tsx";
import { Landing } from "./pages/Landing.tsx";
import { Payroll } from "./pages/Payroll.tsx";

function NotFound() {
  return (
    <div className="wrap empty" style={{ paddingTop: 96 }}>
      <h1 className="h1" style={{ color: "var(--ink)" }}>No cell here.</h1>
      <Link to="/" className="btn btn-moss">Back to the colony</Link>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/join" element={<Join />} />
          <Route path="/app" element={<Console />} />
          <Route path="/payroll" element={<Payroll />} />
          <Route path="/hive" element={<HiveView />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  </StrictMode>,
);
