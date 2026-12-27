// Browser smoke test for the Noshi generator's client-side JavaScript.
//
// Why this exists: the entire noshi UI (live preview, design/format switching,
// text positioning, and the JPEG download) is rendered client-side. The Ruby
// controller/model tests only assert on server-rendered HTML — they never
// execute a line of JavaScript, so they cannot catch "the JS doesn't run at
// all" regressions. This test drives a real headless browser to verify the JS
// actually works end to end.
//
// Usage:
//   BASE_URL=http://127.0.0.1:3001 node test/javascript/smoke.test.mjs
// (the `test:smoke` / `prebuild` rake tasks boot a server and set BASE_URL.)

import { readFile } from "node:fs/promises";
import * as playwright from "playwright";

const BASE_URL = process.env.BASE_URL || process.argv[2] || "http://127.0.0.1:3001";

// SMOKE_BROWSER=webkit or firefox runs the same checks in another engine
// (install it first with `npx playwright install webkit`).
const ENGINE = playwright[process.env.SMOKE_BROWSER || "chromium"];

let failures = 0;
const results = [];

function check(name, condition, detail = "") {
  if (condition) {
    results.push(`  ✓ ${name}`);
  } else {
    failures++;
    results.push(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function newPage(browser, { suppressTurboLoad = false } = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page._pageErrors = pageErrors;
  if (suppressTurboLoad) {
    // Reproduce the production failure mode: Turbo boots from a deferred
    // importmap module after the document has already loaded, so the initial
    // `turbo:load` event is never delivered to the app. A correct app must
    // still bootstrap itself.
    await page.addInitScript(() => {
      document.addEventListener(
        "turbo:load",
        (e) => e.stopImmediatePropagation(),
        true
      );
    });
  }
  return page;
}

async function open(browser, path = "/", options = {}) {
  const page = await newPage(browser, options);
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "load", timeout: 30000 });
  await drawn(page);
  return page;
}

// Runs a change and waits until the canvas has been redrawn for it.
async function drawn(page, change) {
  const canvas = page.locator("[data-noshi-target=canvas]");
  const before = change ? await canvas.getAttribute("data-drawn") : null;
  if (change) await change();
  await page.waitForFunction(
    (old) => {
      const now = document.querySelector("[data-noshi-target=canvas]")?.dataset.drawn;
      return now && now !== old;
    },
    before,
    { timeout: 10000 }
  );
}

const canvasData = (page) =>
  page.locator("[data-noshi-target=canvas]").evaluate((c) => c.toDataURL());
const design = (page) =>
  page.locator("input[name='noshi[ntype]']:checked").evaluate((i) => ({ number: i.value, kind: i.dataset.kind }));
const settings = (page) =>
  page.evaluate(() => {
    const form = document.querySelector("#new_noshi");
    return window.Stimulus.getControllerForElementAndIdentifier(form, "noshi").settings;
  });

async function downloadJPEG(page) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }),
    page.click("#download_noshi"),
  ]);
  const bytes = await readFile(await download.path());
  // Walk the JPEG segments to the frame header for the real pixel size.
  let i = 2;
  while (!(bytes[i + 1] >= 0xc0 && bytes[i + 1] <= 0xc2)) i += 2 + bytes.readUInt16BE(i + 2);
  return {
    name: download.suggestedFilename(),
    height: bytes.readUInt16BE(i + 5),
    width: bytes.readUInt16BE(i + 7),
    dpi: bytes.toString("latin1", 6, 10) === "JFIF" && bytes[13] === 1 ? bytes.readUInt16BE(14) : null,
  };
}

const TESTS = {
  async "loads"(browser) {
    const page = await open(browser);
    check("preview draws on initial load", true);
    const ink = await page.locator("[data-noshi-target=canvas]").evaluate((canvas) => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 150) dark++;
      return dark;
    });
    check("preview contains the text", ink > 200, `${ink} dark pixels`);
    return page;
  },

  // The original production bug: Turbo never delivers the first turbo:load.
  async "loads without turbo:load"(browser) {
    const page = await open(browser, "/", { suppressTurboLoad: true });
    check("preview draws without relying on turbo:load (prod regression)", true);
    return page;
  },

  async "text and paper controls"(browser) {
    const page = await open(browser);
    let before = await canvasData(page);
    await drawn(page, () => page.click('[data-occasion="御礼"]'));
    check("occasion button fills in the occasion", (await page.inputValue("#noshi_omotegaki")) === "御礼");
    check("occasion button changes the preview", (await canvasData(page)) !== before);

    before = await canvasData(page);
    await drawn(page, () => page.fill("#noshi_name_0", "山田太郎"));
    check("name changes the preview", (await canvasData(page)) !== before);
    await page.click("[data-action='noshi#addName']");
    check("add name reveals another field", await page.isVisible("#noshi_name_1"));

    await drawn(page, () => page.selectOption("#omotegaki_list", "還暦御祝"));
    check("occasion list fills in the occasion", (await page.inputValue("#noshi_omotegaki")) === "還暦御祝");

    await drawn(page, () => page.check('input[value="縦A4"]', { force: true }));
    const portrait = await page.locator("[data-noshi-target=canvas]").evaluate((c) => c.height > c.width);
    check("portrait paper gives a portrait preview and design", portrait && Number((await design(page)).number) >= 15);
    return page;
  },

  async "cord follows the occasion"(browser) {
    const page = await open(browser);
    await drawn(page, () => page.click('[data-occasion="寿"]'));
    check("a wedding gets a fixed knot", (await design(page)).kind === "cut");
    await drawn(page, () => page.click('[data-occasion="御霊前"]'));
    check("condolences get a condolence cord", (await design(page)).kind === "condolence");

    await drawn(page, () => page.check("#list-noshi-0 input", { force: true }));
    const note = page.locator("[data-noshi-target=mismatch]");
    check("a chosen design is kept, with a note", (await design(page)).number === "1" && (await note.isVisible()));
    await drawn(page, () => page.click("[data-action='noshi#switchDesign']"));
    check("the note's button fixes the mismatch", (await design(page)).kind === "condolence" && !(await note.isVisible()));
    return page;
  },

  async "moving text"(browser) {
    const page = await open(browser);
    check("positions start automatic", (await settings(page)).names_y === null);
    const handle = page.locator("[data-block=names]");
    const box = await handle.boundingBox();
    await drawn(page, async () => {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30, { steps: 4 });
      await page.mouse.up();
    });
    await page.waitForTimeout(100);
    const moved = (await handle.boundingBox()).y - box.y;
    check("dragging moves the names", Math.abs(moved - 30) < 3, `moved ${moved}px`);
    const y = (await settings(page)).names_y;
    await drawn(page, () => handle.press("ArrowUp"));
    check("arrow keys nudge the names", (await settings(page)).names_y === y - 5);
    return page;
  },

  async "deep link"(browser) {
    const page = await open(browser, `/noshis/new/3/${encodeURIComponent("田中,鈴木")}/${encodeURIComponent("御仏前")}`);
    const now = await settings(page);
    check("link opens the design it names", now.ntype === "3");
    check(
      "link fills in the occasion and names",
      now.omotegaki === "御仏前" && now.names[0] === "田中" && now.names[1] === "鈴木"
    );
    return page;
  },

  // Text from a link must stay text. It used to be inserted as HTML.
  async "markup in a deep link"(browser) {
    const markup = `<img src=x onerror="document['title']='INJECTED'">`;
    const page = await open(browser, `/noshis/new/${[1, "<b>name</b>", markup].map(encodeURIComponent).join("/")}`);
    await drawn(page, () => page.fill("#noshi_name_0", markup));
    await page.waitForTimeout(300);
    check("deep-link markup never executes", (await page.title()) !== "INJECTED");
    check("deep-link markup adds no elements", (await page.locator("[onerror], main b").count()) === 0);
    return page;
  },

  async "download"(browser) {
    const page = await open(browser);
    const b5 = await downloadJPEG(page);
    check("B5 download is 3035×2150", b5.width === 3035 && b5.height === 2150, JSON.stringify(b5));
    check("download is a .jpg marked 300 dpi", b5.name.endsWith(".jpg") && b5.dpi === 300, JSON.stringify(b5));
    return page;
  },

  async "download on a phone"(browser) {
    const page = await newPage(browser);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/en`, { waitUntil: "load", timeout: 30000 });
    await drawn(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("no sideways scrolling on a phone", overflow <= 0, `${overflow}px`);
    check("menu starts closed", !(await page.isVisible("#site-nav")));
    await page.click(".menu-button");
    check("menu button opens the menu", await page.isVisible("#site-nav"));
    await page.keyboard.press("Escape");

    await drawn(page, () => page.check('input[value="縦A4"]', { force: true }));
    const a4 = await downloadJPEG(page);
    check("phone gets the same full-size A4 file", a4.width === 2480 && a4.height === 3508, JSON.stringify(a4));
    return page;
  },

  async "print"(browser) {
    const page = await open(browser);
    await page.evaluate(() => (window.print = () => (window.printed = true)));
    await page.click("#print_noshi");
    await page.waitForFunction(() => window.printed, null, { timeout: 15000 });
    await page.emulateMedia({ media: "print" });
    const visible = await page.isVisible(".print-sheet img");
    check("printing shows only the finished sheet", visible && !(await page.isVisible("main")));
    return page;
  },
};

async function run() {
  const browser = await ENGINE.launch();
  try {
    const runTest = async ([name, test]) => {
      try {
        const page = await test(browser);
        check(`no page errors: ${name}`, page._pageErrors.length === 0, page._pageErrors.join(" | "));
        await page.context().close();
      } catch (error) {
        check(name, false, error.message.split("\n")[0]);
      }
    };
    const tests = Object.entries(TESTS);
    if (ENGINE.name() === "firefox") {
      // Playwright's Firefox mixes up mouse events between parallel pages.
      for (const test of tests) await runTest(test);
    } else {
      await Promise.all(tests.map(runTest));
    }
  } finally {
    await browser.close();
  }
}

run()
  .then(() => {
    console.log(`\nJS smoke test against ${BASE_URL}`);
    console.log(results.join("\n"));
    if (failures > 0) {
      console.error(`\n✗ ${failures} JS smoke check(s) failed.`);
      process.exit(1);
    }
    console.log("\n✓ All JS smoke checks passed.");
  })
  .catch((err) => {
    console.error("JS smoke test crashed:", err);
    process.exit(1);
  });
