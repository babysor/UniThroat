import { createRoot } from "react-dom/client";
import { StudioApp } from "./StudioApp.tsx";
import "./standalone.css";

createRoot(document.getElementById("root")!).render(<StudioApp/>);
