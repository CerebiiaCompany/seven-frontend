import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { clearPlayerData } from "./lib/playerCache";
import { initPwa } from "./lib/pwa";
import "./index.css";

clearPlayerData();
initPwa();

createRoot(document.getElementById("root")!).render(<App />);
