import { expect, test, type Page } from "@playwright/test";

type Eng = { t: number; playing: boolean; rate: number; field: unknown; cam: "track" | { kind: string; runner: string | null; yaw: number; dist: number }; view: { spots: Map<string, { beam: { scale: { x: number } } }>; dim: number } };
const engine = <T>(page: Page, fn: (e: Eng) => T) => page.evaluate(`(${fn})(window.__engine)`) as Promise<T>;

/** The player and the dock as two pages of one browser, like a browser source and a dock of OBS. */
async function open(page: Page) {
  await page.goto("#/player");
  await page.waitForFunction(() => (window as unknown as { __engine?: Eng }).__engine?.field);
  const dock = await page.context().newPage();
  await dock.setViewportSize({ width: 380, height: 900 });
  await dock.goto("#/dock");
  await expect(dock.getByTestId("dock-time")).toContainText("/ 2:");
  return dock;
}

test("the dock plays, seeks and changes the speed of the player", async ({ page }) => {
  const dock = await open(page);
  await dock.getByTestId("dock-seek").fill("60");
  await expect.poll(() => engine(page, (e) => e.t)).toBe(60);
  await dock.getByTestId("dock-rate").selectOption("2");
  await expect.poll(() => engine(page, (e) => e.rate)).toBe(2);
  await dock.getByTestId("dock-play").click();
  await expect.poll(() => engine(page, (e) => e.t)).toBeGreaterThan(61);
  await expect(dock.getByTestId("dock-play")).toHaveText("หยุด");
  await dock.getByTestId("dock-play").click();
  await expect.poll(() => engine(page, (e) => e.playing)).toBe(false);
  await dock.getByTestId("dock-restart").click();
  await expect.poll(() => engine(page, (e) => e.t)).toBe(0);
});

test("the dock picks the camera, its focus, and works it from the trackpad", async ({ page }) => {
  const dock = await open(page);
  expect(await engine(page, (e) => e.cam)).toBe("track");
  await dock.getByTestId("dock-cam-top").click();
  await expect.poll(() => engine(page, (e) => (e.cam as { kind: string }).kind)).toBe("top");
  await dock.getByTestId("dock-focus").selectOption({ label: "8 Ombudsman" });
  await expect.poll(() => engine(page, (e) => (e.cam as { runner: string }).runner)).toBe("jc26-8");

  const pad = (await dock.getByTestId("trackpad").boundingBox())!;
  await dock.mouse.move(pad.x + 100, pad.y + 60);
  await dock.mouse.down();
  await dock.mouse.move(pad.x + 200, pad.y + 60, { steps: 4 });
  await dock.mouse.up();
  await expect.poll(() => engine(page, (e) => e.cam)).toMatchObject({ kind: "free", runner: "jc26-8", dist: 30 });
  expect(await engine(page, (e) => (e.cam as { yaw: number }).yaw)).toBeCloseTo(Math.PI / 2 + 0.8, 2);
  await dock.mouse.wheel(0, -400);
  await expect.poll(() => engine(page, (e) => (e.cam as { dist: number }).dist)).toBeLessThan(30);

  await dock.getByTestId("dock-cam-track").click();
  await expect.poll(() => engine(page, (e) => e.cam)).toBe("track");
});

test("the dock highlights runners, darkens the rest and switches the graphics", async ({ page }) => {
  const dock = await open(page);
  await dock.getByTestId("dock-light-8").click();
  await dock.getByTestId("dock-light-9").click();
  await expect.poll(() => engine(page, (e) => [...e.view.spots.keys()].join())).toBe("jc26-8,jc26-9");
  expect(await engine(page, (e) => e.view.dim)).toBe(0.5);
  // the pool of light starts narrow (2 m) and follows the width slider
  expect(await engine(page, (e) => e.view.spots.get("jc26-8")!.beam.scale.x)).toBe(2);
  await dock.getByTestId("dock-beam").fill("4");
  await expect.poll(() => engine(page, (e) => e.view.spots.get("jc26-9")!.beam.scale.x)).toBe(4);
  await dock.getByTestId("dock-dim").fill("0");
  await expect.poll(() => engine(page, (e) => e.view.dim)).toBe(0);
  await dock.getByTestId("dock-light-clear").click();
  await expect.poll(() => engine(page, (e) => e.view.spots.size)).toBe(0);

  await dock.getByTestId("dock-overlay-ranking").uncheck();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("otamasing-race-sim:live")!).overlay.ranking)).toBe(false);
  // the settings are still there after the player page is loaded again
  await dock.getByTestId("dock-cam-front").click();
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __engine?: Eng }).__engine?.field);
  expect(await engine(page, (e) => (e.cam as { kind: string }).kind)).toBe("front");
});

test("the dock loads a replay file made in the editor and refuses anything else", async ({ page }) => {
  const dock = await open(page);
  const project = await page.evaluate(() => JSON.parse(localStorage.getItem("otamasing-race-sim:v1")!).projects[0]);
  await dock.getByTestId("dock-paste").click();
  await dock.getByTestId("dock-paste-text").fill(JSON.stringify({ races: [{ name: "x", course: "Tokyo", runners: [{ name: "a" }] }] }));
  await dock.getByTestId("dock-paste-load").click();
  await expect(dock.getByTestId("dock-msg")).toContainText("ไม่ใช่ไฟล์รีเพลย์");
  const replay = { ...project, id: "replay-2", name: "Replay two", runners: project.runners.slice(0, 5) };
  await dock.getByTestId("dock-file").setInputFiles({ name: "r.race.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(replay)) });
  await expect(dock.getByTestId("dock-msg")).toContainText("Replay two");
  await expect(dock.getByTestId("dock-project")).toHaveValue("replay-2");
  await expect(dock.locator("[data-testid^=dock-light-]:not([data-testid=dock-light-clear])")).toHaveCount(5);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("otamasing-race-sim:v1")!).activeId)).toBe("replay-2");
});
