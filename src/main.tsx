import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { clearRetiredStorage } from "./lib/retired-storage";
import { APP_NAME } from "./config/brand";

document.title = APP_NAME;

try {
  clearRetiredStorage(window.localStorage);
} catch {
  /* localStorage blocked */
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}