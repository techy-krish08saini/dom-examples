
import { chromium } from "playwright";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const projectRoot = process.cwd();

const pagePath = path.join(
  projectRoot,
  "web-speech-api",
  "index.html"
);

const evidenceDirectory = path.join(
  projectRoot,
  "work",
  "R55-T041"
);

const contentTypes = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
};

const server = http.createServer(async (req, res) => {
  try {
    const requestPath = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname
    );

    const requestedFile = path.resolve(
      projectRoot,
      `.${requestPath}`
    );

    if (
      requestedFile !== projectRoot &&
      !requestedFile.startsWith(projectRoot + path.sep)
    ) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    const fileContents = await fs.readFile(requestedFile);
    const extension = path.extname(requestedFile);

    res.writeHead(200, {
      "Content-Type":
        contentTypes[extension] || "application/octet-stream",
    });

    res.end(fileContents);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});

async function startServer() {
  await new Promise((resolve, reject) => {
    server.once("error", reject);

    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const address = server.address();

  return `http://127.0.0.1:${address.port}`;
}

async function runTest() {
  let browser;

  const pageErrors = [];

  try {
    await fs.access(pagePath);

    const baseURL = await startServer();

    console.log("Local server started:", baseURL);

    browser = await chromium.launch({
      headless: true,
    });

    const context = await browser.newContext();
    const page = await context.newPage();

    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    console.log("Chromium browser launched.");

    // TEST 1: Load the Web Speech API page

    const response = await page.goto(
      `${baseURL}/web-speech-api/index.html`
    );

    assert.equal(
      response.status(),
      200,
      "The page should load successfully"
    );

    console.log("TEST 1 PASSED: Page loaded successfully.");

    // TEST 2: Check the skip link

    const skipLink = page.locator("a.skip-link");

    assert.equal(
      await skipLink.count(),
      1,
      "There should be exactly one skip link"
    );

    const initialPosition = await skipLink.evaluate((element) => {
      return getComputedStyle(element).left;
    });

    assert.equal(
      initialPosition,
      "-9999px",
      "Skip link should initially be off-screen"
    );

    await page.keyboard.press("Tab");

    assert.equal(
      await skipLink.evaluate(
        (element) => document.activeElement === element
      ),
      true,
      "Skip link should receive keyboard focus"
    );

    const focusedPosition = await skipLink.evaluate((element) => {
      return getComputedStyle(element).left;
    });

    assert.equal(
      focusedPosition,
      "10px",
      "Skip link should become visible when focused"
    );

    console.log("TEST 2 PASSED: Skip link receives visible focus.");

    // TEST 3: Activate the skip link using Enter

    await page.keyboard.press("Enter");

    await page.waitForURL(
      "**/web-speech-api/index.html#main-content"
    );

    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "main-content",
      "Main content should receive focus"
    );

    console.log("TEST 3 PASSED: Skip link activation works.");

    // TEST 4: Check all seven original links

    const links = page.locator("main a");

    assert.equal(
      await links.count(),
      7,
      "There should be seven original links"
    );

    for (let i = 0; i < 7; i++) {
      await page.keyboard.press("Tab");

      const isFocused = await links.nth(i).evaluate(
        (element) => document.activeElement === element
      );

      assert.equal(
        isFocused,
        true,
        `Link ${i + 1} should receive keyboard focus in order`
      );

      const outline = await links.nth(i).evaluate((element) => {
        const style = getComputedStyle(element);

        return {
          style: style.outlineStyle,
          width: style.outlineWidth,
        };
      });

      assert.notEqual(
        outline.style,
        "none",
        `Link ${i + 1} should have a visible focus outline`
      );

      assert.notEqual(
        outline.width,
        "0px",
        `Link ${i + 1} should have a non-zero focus outline`
      );
    }

    console.log("TEST 4 PASSED: All seven links have visible focus.");

    // TEST 5: Check keyboard activation of Phrase matcher

    await page.goto(`${baseURL}/web-speech-api/index.html`);

    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");

    const firstLinkFocused = await page.locator(
      'a[href="phrase-matcher/index.html"]'
    ).evaluate(
      (element) => document.activeElement === element
    );

    assert.equal(
      firstLinkFocused,
      true,
      "Phrase matcher link should receive keyboard focus"
    );

    await page.keyboard.press("Enter");

    await page.waitForURL("**/phrase-matcher/index.html");

    assert.ok(
      page.url().endsWith("/phrase-matcher/index.html"),
      "Enter should activate the Phrase matcher link"
    );

    console.log("TEST 5 PASSED: Keyboard activation works.");

    // TEST 6: Check unexpected JavaScript errors

    assert.deepEqual(
      pageErrors,
      [],
      "The page should not produce unexpected JavaScript errors"
    );

    console.log("TEST 6 PASSED: No unexpected JavaScript errors.");

    // TEST 7: Save screenshots as evidence

    await fs.mkdir(evidenceDirectory, {
      recursive: true,
    });

    await page.goto(`${baseURL}/web-speech-api/index.html`);

    await page.keyboard.press("Tab");

    await page.screenshot({
      path: path.join(
        evidenceDirectory,
        "skip-link-focused.png"
      ),
    });

    await page.keyboard.press("Enter");

    await page.screenshot({
      path: path.join(
        evidenceDirectory,
        "main-content-focused.png"
      ),
    });

    console.log("Screenshots saved in work/R55-T041/");

    console.log("--------------------------------");
    console.log("ALL KEYBOARD ACCESSIBILITY TESTS PASSED");
    console.log("--------------------------------");

  } finally {
    if (browser) {
      await browser.close();
    }

    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }

    console.log("Browser and server cleaned up.");
  }
}

await runTest();
