import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { BACKUP_KEY, CampaignStorage, decodeSave, SAVE_KEY } from "../src/campaign/storage";

function setup() {
  const files = new Map<string, string>();
  const store = { getItem: (key: string) => files.get(key) ?? null,
    setItem: (key: string, value: string) => { files.set(key, value); } };
  return { files, store, saves: new CampaignStorage(() => store) };
}

it.each(["{", "null", '{"version":2}', '{"version":1,"bases":[]}'])("preserves unreadable data during autosave: %s", raw => {
  const { files, saves } = setup();
  files.set(SAVE_KEY, raw);
  const c = saves.load();
  expect(saves.save(c)).toBe(false);
  expect(files.get(SAVE_KEY)).toBe(raw);
  expect(saves.warning).toBeTruthy();
});

it("does not silently overwrite a newer session", () => {
  const { files, saves } = setup();
  const c = saves.load();
  files.set(SAVE_KEY, "other");
  expect(saves.save(c)).toBe(false);
  expect(files.get(SAVE_KEY)).toBe("other");
});

it("reports blocked storage and failed writes", () => {
  const saves = new CampaignStorage(() => { throw Error("blocked"); });
  expect(saves.save(saves.load())).toBe(false);
  const x = setup();
  const c = x.saves.load();
  x.store.setItem = () => { throw Error("quota"); };
  expect(x.saves.save(c)).toBe(false);
  expect(x.saves.warning).toBeTruthy();
});

it("round-trips the last distinct checkpoint and recovers a corrupt primary", () => {
  const { files, saves, store } = setup();
  const c = saves.load();
  c.found({ lat: 51.51, lon: -0.13 }, true);
  saves.save(c);
  c.funds += 100;
  saves.save(c);
  saves.save(c);
  const previous = files.get(BACKUP_KEY)!;
  expect(decodeSave(previous).funds).toBe(c.funds - 100);
  files.set(SAVE_KEY, "{");
  const recovery = new CampaignStorage(() => store);
  recovery.load();
  expect(recovery.save(decodeSave(recovery.backup()!), true)).toBe(true);
  expect(recovery.load().bases).toHaveLength(1);
  expect(files.get(BACKUP_KEY)).toBe(previous);
});

it("accepts version one saves from before staff and supplies", () => {
  const data = new Campaign().save();
  delete data.staff;
  delete data.supplies;
  expect(decodeSave(JSON.stringify(data)).staff).toEqual([]);
});

it("resumes campaign dice at the saved position", () => {
  const c = new Campaign();
  c.random.state = 42;
  c.rand();
  const copy = decodeSave(JSON.stringify(c.save()));
  expect([copy.rand(), copy.rand()]).toEqual([c.rand(), c.rand()]);
});
