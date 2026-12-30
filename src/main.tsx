import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { getBasePath } from "./config";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const swUrl = `${getBasePath()}sw.js`;
    navigator.serviceWorker.register(swUrl).catch(() => {
      // Offline shell is optional; capture and queue still work while the app is open.
    });
  });
}
