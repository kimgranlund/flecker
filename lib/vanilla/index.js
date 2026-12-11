// src/index.ts
import { createPlayer } from "@flecker/core";
function mount(element, scene, options = {}) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  const host = element instanceof HTMLElement ? element : null;
  const positioned = host !== null && getComputedStyle(host).position === "static";
  if (positioned && host) host.style.position = "relative";
  host?.appendChild(canvas);
  const player = createPlayer(canvas, scene, options);
  let done = false;
  return {
    player,
    canvas,
    unmount() {
      if (done) return;
      done = true;
      player.destroy();
      canvas.remove();
      if (positioned && host) host.style.position = "";
    }
  };
}
export {
  mount
};
//# sourceMappingURL=index.js.map