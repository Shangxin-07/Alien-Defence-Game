import type { Campaign } from "../campaign/campaign";
import { CampaignStorage, decodeSave } from "../campaign/storage";
import { formatClock } from "../geoscape/clock";
import { $ } from "./dom";

function download(raw: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  link.download = name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function saveControls(storage: CampaignStorage, current: () => Campaign) {
  const dialog = $("saves") as HTMLDialogElement;
  const file = $("saveFile") as HTMLInputElement;
  const warning = $("saveWarning");
  const status = $("saveStatus");
  let loading = false;

  function update() {
    warning.hidden = !storage.warning;
    warning.textContent = storage.warning;
    $("exportOriginal").hidden = !storage.warning || storage.current() === null;
    status.textContent = storage.warning || "Day " + current().day + " · " + formatClock(current().time).date;
  }
  function persist() {
    if (!loading) storage.save(current());
    update();
  }
  function restore(raw: string | null) {
    if (!raw) {
      status.textContent = "No backup is available yet.";
      return;
    }
    const next = decodeSave(raw);
    const label = formatClock(next.time);
    if (!confirm("Replace the current campaign with the save from " + label.date + " " + label.time +
      " (" + next.staff.length + " staff)? Export any data you want to keep first.")) return;
    if (storage.save(next, true)) {
      // Prevent the old session's pagehide handler from undoing the replacement.
      loading = true;
      location.reload();
    } else update();
  }

  update();
  $("openSaves").onclick = warning.onclick = () => { update(); dialog.showModal(); };
  $("saveNow").onclick = () => {
    if (storage.warning && !confirm("Replace the stored campaign with this session? Download the original first if needed.")) return;
    const saved = storage.save(current(), true);
    update();
    if (saved) status.textContent = "Campaign saved.";
  };
  $("exportSave").onclick = () => download(JSON.stringify(current().save()), "alien-defence-day-" + current().day);
  $("exportOriginal").onclick = () => download(storage.current()!, "alien-defence-original");
  $("importSave").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected) return;
    try {
      restore(await selected.text());
    } catch {
      status.textContent = "Invalid or unsupported save. Campaign unchanged.";
    }
  };
  $("restoreSave").onclick = () => {
    try {
      restore(storage.backup());
    } catch {
      status.textContent = "Backup unavailable or invalid. Campaign unchanged.";
    }
  };
  return { persist, get open() { return dialog.open; } };
}
