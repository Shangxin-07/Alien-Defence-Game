import { $ } from "./dom";

// A native modal keeps the current panel, selections and scroll position intact.
// Build the copy on demand so advice tracks the current campaign and difficulty.
const sheet = $("contextHelp") as HTMLDialogElement;
const content = $("helpContent");

export function helpOpen() { return sheet.open; }

export function showHelp(title: string, body: string) {
  $("helpHeading").textContent = title;
  content.innerHTML = body;
  sheet.showModal();
  content.scrollTop = 0;
}

sheet.addEventListener("close", () => content.replaceChildren());
sheet.addEventListener("keydown", event => event.stopPropagation());

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-help]")) {
  button.setAttribute("aria-haspopup","dialog");
  button.onclick = () => {
    const source = $(button.dataset.help!);
    const copy = source.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
    showHelp(source.dataset.title ?? "Field help", copy.innerHTML);
  };
}
