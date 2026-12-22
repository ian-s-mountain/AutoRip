import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

// Demo mode (development only): `?demo` shows every component state with fake
// data, `?demo=<scenario>` runs the app against a fake server. The condition
// is a compile-time constant in a production build, so the demo code is
// dropped from the bundle.
const demo = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("demo") : null;

if (import.meta.env.DEV && demo !== null) {
  void import("./demo/DemoApp").then(({ startDemo }) => startDemo(root, demo));
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
