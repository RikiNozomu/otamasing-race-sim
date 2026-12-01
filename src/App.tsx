import { useEffect, useState } from "react";
import { Dock } from "./ui/Dock";
import { Editor } from "./ui/Editor";
import { Player } from "./ui/Player";

/** Hash routing, so GitHub Pages serves one index.html for every page. */
const route = () => location.hash.replace(/^#\/?/, "").split("?")[0];

export function App() {
  const [r, setR] = useState(route());
  useEffect(() => {
    const on = () => setR(route());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return r === "player" ? <Player /> : r === "dock" ? <Dock /> : <Editor />;
}
