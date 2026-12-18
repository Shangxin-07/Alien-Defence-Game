// Shows a message when the game fails while starting, instead of leaving a blank screen.
// main.ts imports this module first, so its listeners are in place before anything else runs.

let started = false;
let shown = false;

/** Call once the first frame is drawn. Errors after this are left to the normal handlers. */
export function markStarted() {
  started = true;
}

function webglHelp(): string {
  return `<p>Your browser would not give the game a 3D (WebGL) canvas, so the globe and battles cannot be drawn.
Your saved campaign is untouched.</p>
<ul>
<li>Close every tab of the game, then quit and restart the browser fully. Chrome and Edge turn WebGL off
after the graphics driver crashes, until the browser restarts.</li>
<li>Check that hardware acceleration is on (Chrome/Edge: Settings &rsaquo; System &rsaquo; "Use graphics acceleration when available").</li>
<li>Open <code>chrome://gpu</code> (or <code>edge://gpu</code>) and look for "WebGL: Hardware accelerated". On Firefox, open <code>about:support</code> and check WebGL.</li>
<li>Try another browser to confirm, or update the graphics driver.</li>
</ul>`;
}

function show(message: string) {
  if (started || shown) return;
  shown = true;
  const webgl = /webgl/i.test(message);
  const box = document.createElement("div");
  box.id = "startupError";
  box.setAttribute("role", "alert");
  box.style.cssText = [
    "position:fixed", "inset:0", "z-index:10000", "display:flex", "align-items:center", "justify-content:center",
    "background:rgba(2,6,12,.86)", "padding:16px", "font:14px/1.5 ui-monospace,monospace", "color:#cfe0ea",
  ].join(";");
  const card = document.createElement("div");
  card.style.cssText = "max-width:620px;max-height:100%;overflow:auto;background:#0a1621;border:1px solid #e8a33a;padding:20px 24px";
  card.innerHTML = `<h2 style="margin:0 0 12px;color:#e8a33a;font-size:18px;letter-spacing:.08em">
${webgl ? "3D GRAPHICS UNAVAILABLE" : "THE GAME FAILED TO START"}</h2>
${webgl ? webglHelp() : `<p>Something went wrong while loading. Your saved campaign has not been changed.
Please reload. If it keeps happening, send a screenshot of this message.</p>`}
<p style="opacity:.7;font-size:12px;word-break:break-word">Error: <span class="detail"></span></p>
<button type="button" style="margin-top:8px;padding:8px 16px;background:#e8a33a;color:#0a1621;border:0;font:inherit;font-weight:bold;cursor:pointer">Reload</button>`;
  card.querySelector(".detail")!.textContent = message;
  card.querySelector("button")!.addEventListener("click", () => location.reload());
  box.appendChild(card);
  (document.body ?? document.documentElement).appendChild(box);
}

window.addEventListener("error", (e) => show(e.error instanceof Error ? e.error.message : String(e.message)));
window.addEventListener("unhandledrejection", (e) => show(e.reason instanceof Error ? e.reason.message : String(e.reason)));
