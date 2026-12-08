import React from "react";
import ReactDOM from "react-dom/client";
import { applyThemeTokens } from "./theme/tokens";
import "./theme/m3e.css";
import App from "./App";

// Apply default system tokens immediately before first paint to prevent flash of unstyled surface.
applyThemeTokens("system", "blue");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
