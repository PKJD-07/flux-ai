import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import App from "./App";
import { isDemo } from "./demo/demoMode";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/space-grotesk";
import "./styles/globals.css";
import { startErrorTracking } from "./services/errors";

startErrorTracking().catch(() => {}); // the app works without it

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* In the demo every link stays under /demo */}
    <BrowserRouter basename={isDemo ? "/demo" : "/"}>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </BrowserRouter>
  </React.StrictMode>
);