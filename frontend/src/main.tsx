
import React from "react";
import ReactDOM from "react-dom/client";

import {
  CssBaseline,
  ThemeProvider,
} from "@mui/material";

import {
  BrowserRouter,
} from "react-router-dom";

import App from "./App";

import { theme } from "./theme/theme";

import { AuthProvider } from "./context/auth";


async function enableMocking() {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === "true") {
    const { worker } = await import("./mocks/browser");

    await worker.start({
      onUnhandledRequest: "warn",

      serviceWorker: {
        url: `${import.meta.env.BASE_URL}mockServiceWorker.js`,
      },
    });

    console.log("[MSW] Запущен успешно");
  }
}


enableMocking().then(() => {
  ReactDOM.createRoot(
    document.getElementById("root")!,
  ).render(
    <React.StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />

        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>

      </ThemeProvider>
    </React.StrictMode>,
  );
});
