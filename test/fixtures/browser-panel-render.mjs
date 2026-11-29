import { BrowserPanel } from "../../src/browser-panel.js";
export { registerBrowserPanel } from "../../src/browser-panel.js";
export { BrowserGuide } from "../../src/browser-guide.js";
import { beginRender, collectEffects } from "./browser-panel-react.mjs";

export function renderBrowserPanel(props) {
  beginRender();
  const tree = BrowserPanel(props);
  return { tree, effects: collectEffects() };
}
