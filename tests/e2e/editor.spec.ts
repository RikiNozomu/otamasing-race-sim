import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

type Eng = { t: number; playing: boolean; field: unknown; cam: unknown; seek(t: number): void };
const engine = <T>(page: Page, fn: (e: Eng) => T) => page.evaluate(`(${fn})(window.__engine)`) as Promise<T>;

async function open(page: Page, path = "") {
  // no "Save as" dialog in tests: files come as downloads
  await page.addInitScript(() => { (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker = undefined; });
  await page.goto(path);
  await page.waitForFunction(() => (window as unknown as { __engine?: Eng }).__engine?.field);
}
const stored = (page: Page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem("otamasing-race-sim:v1")!); return s.projects.find((p: { id: string }) => p.id === s.activeId); });

test("opens the Japan Cup 2026 sample with 18 runners", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("title")).toHaveText("Japan Cup 2026");
  await expect(page.locator("[data-testid^=row-label-]")).toHaveCount(18);
  await page.getByTestId("tab-runners").click();
  await expect(page.getByTestId("runners-panel")).toContainText("Cosmo Kuranda");
});

test("plays with Space and steps frames", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Space");
  await expect.poll(() => engine(page, (e) => e.t)).toBeGreaterThan(0.3);
  await page.keyboard.press("Space");
  expect(await engine(page, (e) => e.playing)).toBe(false);
  await engine(page, (e) => e.seek(10));
  await page.keyboard.press(".");
  expect(await engine(page, (e) => e.t)).toBeCloseTo(10 + 1 / 30, 3);
  await page.keyboard.press("3");
  expect(await engine(page, (e) => (e.cam as { kind: string }).kind)).toBe("top");
});

test("edits a position key, undoes it, adds and deletes a pose key", async ({ page }) => {
  await open(page);
  await page.getByTestId("row-label-5").click();
  const keys = page.locator('[data-testid="key-pos"][data-runner="jc26-5"]');
  await keys.nth(3).click();
  const d = page.getByTestId("key-d");
  const before = Number(await d.inputValue());
  await d.fill(String(before + 12));
  expect((await stored(page)).runners[4].pos[3].d).toBeCloseTo(before + 12, 1);
  await page.getByTestId("undo").click();
  expect((await stored(page)).runners[4].pos[3].d).toBeCloseTo(before, 1);

  const poses = (await stored(page)).runners[4].pose.length;
  await engine(page, (e) => e.seek(60));
  await page.getByTestId("pose-look").click();
  expect((await stored(page)).runners[4].pose.length).toBe(poses + 1);
  await page.keyboard.press("Delete");
  expect((await stored(page)).runners[4].pose.length).toBe(poses);
});

test("clicking and dragging on the timeline puts the playhead under the pointer", async ({ page }) => {
  await open(page);
  const headX = async () => { const b = (await page.getByTestId("playhead").boundingBox())!; return b.x; };
  const ruler = (await page.getByTestId("tl-ruler").boundingBox())!;
  await page.mouse.click(ruler.x + 300, ruler.y + 8);
  expect(Math.abs((await headX()) - (ruler.x + 300))).toBeLessThan(2);
  // a position key at 0 s sits at the ruler's zero
  await page.getByTestId("row-label-1").click();
  const key = (await page.locator('[data-testid="key-pos"][data-runner="jc26-1"]').first().boundingBox())!;
  expect(Math.abs(key.x + key.width / 2 - ruler.x)).toBeLessThan(2);
  // dragging on an empty row scrubs with the pointer
  const row = (await page.getByTestId("row-3").boundingBox())!;
  await page.mouse.move(ruler.x + 200, row.y + 4);
  await page.mouse.down();
  await page.mouse.move(ruler.x + 520, row.y + 4, { steps: 4 });
  await page.mouse.up();
  expect(Math.abs((await headX()) - (ruler.x + 520))).toBeLessThan(2);
});

test("saves a camera key from the current view", async ({ page }) => {
  await open(page);
  const cams = (await stored(page)).cams.length;
  await engine(page, (e) => e.seek(50));
  await page.getByTestId("cam-top").click();
  await page.getByTestId("add-cam").click();
  const p = await stored(page);
  expect(p.cams.length).toBe(cams + 1);
  expect(p.cams.find((c: { t: number }) => c.t === 50).kind).toBe("top");
});

test("keeps edits after a reload, saves a project file and loads it back", async ({ page }) => {
  await open(page);
  await page.getByTestId("project-name").fill("My race");
  await page.reload();
  await expect(page.getByTestId("title")).toHaveText("My race");
  await page.getByTestId("tab-files").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("save-file").click()]);
  const text = await readFile((await download.path())!, "utf8");
  expect(JSON.parse(text).runners).toHaveLength(18);
  await page.getByTestId("import-file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(text.replace("My race", "Loaded race").replace('"japan-cup-2026"', '"copy"')) });
  await expect(page.getByTestId("title")).toHaveText("Loaded race");
  await expect(page.getByTestId("project-item")).toHaveCount(2);
});

test("imports a race from a broadcast JSON and resets keyframes", async ({ page }) => {
  await open(page);
  await page.getByTestId("tab-files").click();
  const race = (name: string) => ({ name, course: "Nakayama", surface: "Turf", distanceM: 2500, runners: [1, 2, 3].map((n) => ({ number: n, draw: n, name: `Horse ${n}`, jockey: "A B", finish: 4 - n, margin: n === 3 ? "" : "1", time: n === 3 ? "2:31.5" : "" })) });
  await page.getByTestId("import-file").setInputFiles({ name: "day.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ races: [race("First"), race("Arima Kinen")], horses: [{ name: "Horse 3", coat: "Grey" }] })) });
  await page.getByTestId("race-chooser").getByText("Arima Kinen").click();
  await expect(page.locator("[data-testid^=row-label-]")).toHaveCount(3);
  const p = await stored(page);
  expect(p.race.venue).toBe("nakayama");
  expect(p.runners[2].coat).toBe("Grey");
  expect(p.runners[2].pos.at(-1).d).toBeGreaterThan(2500);

  await page.getByTestId("tab-race").click();
  await page.getByTestId("overlay-ranking").uncheck();
  expect((await stored(page)).overlay.ranking).toBe(false);
  await page.getByTestId("regenerate").click();
  await page.getByTestId("confirm-yes").click();
  expect((await stored(page)).runners).toHaveLength(3);
});

test("adds and removes a runner", async ({ page }) => {
  await open(page);
  await page.getByTestId("tab-files").click();
  await page.getByTestId("new-project").click();
  await page.getByTestId("tab-runners").click();
  await page.getByTestId("add-runner").click();
  await page.getByTestId("add-runner").click();
  await expect(page.locator("[data-testid^=row-label-]")).toHaveCount(2);
  await page.getByTestId("runner-name").fill("Deep Test");
  await expect(page.getByTestId("row-label-2")).toContainText("Deep Test");
  await page.getByTestId("delete-runner").click();
  await page.getByTestId("confirm-yes").click();
  await expect(page.locator("[data-testid^=row-label-]")).toHaveCount(1);
});

test("tablet width: side panels are drawers", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page);
  await expect(page.getByTestId("left-panel")).toBeHidden();
  await page.getByTestId("drawer-left").click();
  await expect(page.getByTestId("race-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("drawer-right").click();
  await expect(page.getByTestId("inspector")).toBeVisible();
});

test("player page shows the active project", async ({ page }) => {
  await open(page, "#/player?t=30");
  await expect(page.getByTestId("player")).toBeVisible();
  await expect.poll(() => engine(page, (e) => e.t)).toBe(30);
});

test("exports an MP4 file", async ({ page }) => {
  await open(page);
  test.skip(!(await page.evaluate(() => typeof VideoEncoder !== "undefined")), "no WebCodecs in this browser");
  await page.getByTestId("export-top").click();
  await page.getByTestId("export-size").selectOption("720");
  await page.getByTestId("export-to").fill("1");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-start").click()]);
  const file = await readFile((await download.path())!);
  expect(file.length).toBeGreaterThan(2000);
  expect(file.subarray(4, 8).toString()).toBe("ftyp");
  await expect(page.getByTestId("export-msg")).toContainText(".mp4");
});
