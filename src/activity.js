import { randomUUID } from "node:crypto";
import { installActivity } from "../extension/activity.js";

const world = `dsh-activity-${randomUUID()}`;

export async function browserActivity(bridge, ref, initialState = {}) {
  const cdp = bridge.cdp(ref);
  let contextId;
  let closed = false;

  const install = async state => {
    const { frameTree } = await cdp.send("Page.getFrameTree");
    ({ executionContextId: contextId } = await cdp.send("Page.createIsolatedWorld", {
      frameId: frameTree.frame.id,
      worldName: world,
    }));
    const result = await cdp.send("Runtime.evaluate", {
      contextId,
      expression: `(${installActivity})(${JSON.stringify(state)})`,
    });
    if (result.exceptionDetails) throw new Error("Could not show browser activity");
  };

  const update = async state => {
    if (closed) return;
    try {
      if (contextId === undefined) {
        await install(state);
        return;
      }
      const res = await cdp.send("Runtime.evaluate", {
        contextId,
        expression: `window.__dshActivity ? (window.__dshActivity.update(${JSON.stringify(state)}), true) : false`,
        returnByValue: true,
      });
      if (res?.exceptionDetails || res?.result?.value === false) {
        // Document likely navigated and replaced its execution context; reinstall cleanly.
        contextId = undefined;
        await install(state);
      }
    } catch {
      contextId = undefined;
    }
  };

  const setHidden = async hidden => {
    if (closed || contextId === undefined) return;
    await cdp.send("Runtime.evaluate", {
      contextId,
      expression: `window.__dshActivity?.setHidden(${hidden ? "true" : "false"})`,
    }).catch(() => {});
  };

  const onPress = (tab, x, y) => {
    if (tab !== ref || contextId === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return;
    void cdp.send("Runtime.evaluate", {
      contextId, expression: `window.__dshActivity?.press(${x},${y})`,
    }).catch(() => {});
  };

  const close = async (linger = false) => {
    if (closed) return;
    closed = true;
    bridge.off?.("mousePressed", onPress);
    if (contextId !== undefined) {
      await cdp.send("Runtime.evaluate", {
        contextId,
        expression: `window.__dshActivity?.close(${linger})`,
      }).catch(() => {});
    }
    await cdp.detach().catch(() => {});
  };

  try {
    await install(initialState);
    bridge.on?.("mousePressed", onPress);
    return { update, setHidden, close };
  } catch (error) {
    await close();
    throw error;
  }
}
