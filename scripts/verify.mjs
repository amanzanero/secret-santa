// End-to-end check in a real browser against a throwaway database. Writes screenshots and
// videos to evidence/ (gitignored). All people here are made up, and nothing real is configured.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { chromium } from "playwright";
import postgres from "postgres";

const EVIDENCE = path.resolve("evidence");
const SCREENS = path.join(EVIDENCE, "screens");
const RAW_VIDEO = path.resolve("test-results/video");
const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };
const PASSPHRASE = "verify-only-passphrase";
const bin = (p) => path.resolve("node_modules", p);

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const dbPort = await freePort();
const webPort = await freePort();
const BASE = `http://localhost:${webPort}`;
// Set everything the app reads, so a developer's .env.local can't leak in (it never overrides these).
const env = {
  ...process.env,
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${dbPort}/postgres`,
  DB_POOL_MAX: "1",
  HOST_PASSPHRASE: PASSPHRASE,
  SESSION_SECRET: randomBytes(32).toString("hex"),
  SITE_URL: BASE,
  SEED_DEMO: "1",
  LINK_PREVIEWS: "off", // Wishlist links must not reach the network from here.
  NEXT_TELEMETRY_DISABLED: "1",
};

const children = [];
let output = ""; // Everything the app, migrations and seed print. Checked for leaked pairs.

function start(args, { quiet = false } = {}) {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      output += chunk;
      if (!quiet) process.stdout.write(chunk);
    });
  }
  children.push(child);
  return child;
}

const run = (args, options) =>
  new Promise((resolve, reject) => {
    start(args, options).once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${args.join(" ")} exited ${code}`))));
  });

async function waitFor(check, what) {
  for (let i = 0; i < 120; i++) {
    if (await check().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

let step = 0;
const startedAt = Date.now();
const log = (message) => console.log(`✓ ${String(++step).padStart(2, "0")} ${message} (${Math.round((Date.now() - startedAt) / 1000)}s)`);
const pause = (page, ms = 700) => page.waitForTimeout(ms); // Keeps the videos watchable.

let shotNumber = 0;
async function shoot(page, name) {
  const number = String(++shotNumber).padStart(2, "0");
  const original = page.viewportSize();
  for (const [label, size] of [["desktop", DESKTOP], ["mobile", MOBILE]]) {
    await page.setViewportSize(size);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, 0)); // Otherwise sticky parts are captured mid-page.
    await page.waitForTimeout(600); // Let the reveal animation and layout settle.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= size.width, `${name} scrolls sideways at ${size.width}px (content is ${width}px wide)`);
    await page.screenshot({ path: path.join(SCREENS, `${number}-${name}-${label}.png`), fullPage: true, animations: "disabled" });
  }
  await page.setViewportSize(original);
}

const visible = (locator) => locator.waitFor({ state: "visible", timeout: 15000 });
const gone = (locator) => locator.waitFor({ state: "detached", timeout: 15000 });
const go = (page, url) => page.goto(url, { waitUntil: "networkidle" });

/** Finds any way a real pair could show up as giver-then-receiver in some text. */
function findLeaks(text, pairs) {
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const leaks = [];
  for (const p of pairs) {
    const patterns = [
      // Readable: "A → B", "A drew B", "A gives to B".
      `\\b${escape(p.giver)}\\b\\s*(→|->|=>|&rarr;|&gt;|drew|draws|got|has|gives to|is giving to|:)\\s*\\b${escape(p.receiver)}\\b`,
      // Data: {"giverId":"…","receiverId":"…"}, ["…","…"] or "…":"…", quotes possibly escaped.
      `${p.giverId}\\\\?"\\s*[,:]\\s*(\\\\?"receiver(Id|_id)\\\\?"\\s*:\\s*)?\\\\?"${p.receiverId}`,
    ];
    for (const pattern of patterns) if (new RegExp(pattern, "i").test(text)) leaks.push(pattern);
  }
  return leaks;
}

let browser;
let sql;
const videos = [];

try {
  rmSync(EVIDENCE, { recursive: true, force: true });
  rmSync(RAW_VIDEO, { recursive: true, force: true });
  mkdirSync(SCREENS, { recursive: true });

  start([bin("@electric-sql/pglite-socket/dist/scripts/server.js"), "--db=memory://", `--port=${dbPort}`, "--host=127.0.0.1", "--max-connections=10"], { quiet: true });
  await waitFor(() => portOpen(dbPort), "the test database");
  await run(["scripts/migrate.mjs"]);
  if (!process.env.VERIFY_SKIP_BUILD) await run([bin("next/dist/bin/next"), "build"]);
  start([bin("next/dist/bin/next"), "start", "-p", String(webPort)]);
  await waitFor(async () => (await fetch(`${BASE}/api/health`)).ok, "the app");
  sql = postgres(env.DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} });
  log("App started against a fresh database");

  // Prefer the installed Chrome; fall back to Playwright's own Chromium.
  const chrome = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
  browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});

  async function recordedContext(name, viewport, size) {
    const context = await browser.newContext({ viewport, recordVideo: { dir: RAW_VIDEO, size }, permissions: ["clipboard-read", "clipboard-write"] });
    context.setDefaultTimeout(15000);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    videos.push({ name, context, page, errors });
    return { context, page };
  }

  const { context: adminContext, page: admin } = await recordedContext("admin-flow", DESKTOP, { width: 640, height: 400 });
  const adminBodies = [];
  admin.on("response", (response) => {
    response.text().then((body) => adminBodies.push(body), () => {});
  });

  /* ---------- Admin: sign in ---------- */
  await go(admin, `${BASE}/admin`);
  assert.match(admin.url(), /\/admin\/login$/, "signed-out admin pages must go to sign in");
  await shoot(admin, "admin-login");
  await admin.getByLabel("Passphrase").fill("wrong-guess");
  await admin.getByRole("button", { name: "Open the workshop" }).click();
  await visible(admin.getByRole("alert").filter({ hasText: "doesn’t match" }));
  assert.equal((await adminContext.cookies()).length, 0, "a wrong passphrase must not set a cookie");
  await shoot(admin, "admin-login-error");
  log("Wrong passphrase shows a clear error");

  await admin.getByLabel("Passphrase").fill(PASSPHRASE);
  await admin.getByRole("button", { name: "Open the workshop" }).click();
  await visible(admin.getByRole("heading", { name: "No groups yet" }));
  const cookie = (await adminContext.cookies()).find((c) => c.name === "host_session");
  assert.ok(cookie?.httpOnly, "the session cookie must be HttpOnly");
  await shoot(admin, "admin-dashboard-empty");
  log("Sign in works; empty dashboard shown");

  /* ---------- Admin: dashboard and groups ---------- */
  await run(["scripts/seed.mjs"]);
  await go(admin, `${BASE}/admin`);
  await visible(admin.getByRole("heading", { name: "Evergreen Cabin" }));
  await shoot(admin, "admin-dashboard");

  await admin.getByLabel("Group name").fill("Snowdrift Neighbors");
  await admin.getByLabel("Budget limit").fill("25");
  await admin.getByLabel("Exchange date").fill("2026-12-23");
  await admin.getByRole("button", { name: "Create group" }).click();
  await visible(admin.getByRole("heading", { name: "Snowdrift Neighbors" }));
  await visible(admin.getByText("$25 budget · Wednesday, December 23, 2026"));
  const smallGroupUrl = admin.url();
  await shoot(admin, "admin-group-new");
  log("Created a second group");

  const row = (name) => admin.locator(`li[data-member="${name}"]`);
  async function addPerson(name, spouse) {
    const form = admin.getByRole("form", { name: "Add a person" });
    await form.getByLabel("Name").fill(name);
    if (spouse) await form.getByLabel("Spouse").selectOption({ label: spouse });
    await form.getByRole("button", { name: "Add person" }).click();
    await visible(row(name));
  }
  await addPerson("Pip");
  await addPerson("Marlow", "Pip");
  await addPerson("Tansy");
  await visible(row("Pip").getByText("Spouse: Marlow"));
  await visible(row("Marlow").getByText("Spouse: Pip"));

  await row("Tansy").getByRole("button", { name: "Edit" }).click();
  await row("Tansy").getByLabel("Name").fill("Tansy Q");
  await shoot(admin, "admin-edit-member");
  await row("Tansy").getByRole("button", { name: "Save" }).click();
  await visible(row("Tansy Q"));
  await row("Tansy Q").getByRole("button", { name: "Remove" }).click();
  await shoot(admin, "admin-remove-member");
  await admin.getByRole("button", { name: "Yes, remove Tansy Q" }).click();
  await gone(row("Tansy Q"));
  log("Added, edited and removed members; spouse shows on both people");

  /* ---------- Admin: impossible draw ---------- */
  await admin.getByRole("button", { name: "Draw names" }).click();
  await visible(admin.getByRole("alert").filter({ hasText: "No draw was made" }));
  await visible(admin.getByText("Nothing was saved."));
  const [{ saved }] = await sql`select count(*)::int as saved from assignments`;
  const [{ stamped }] = await sql`select count(*)::int as stamped from groups where drawn_at is not null`;
  assert.deepEqual({ saved, stamped }, { saved: 0, stamped: 0 }, "an impossible draw must save nothing");
  await shoot(admin, "admin-draw-error");
  log("Impossible draw shows the error panel and saves nothing");

  /* ---------- Admin: demo group, exclusions, links ---------- */
  await go(admin, `${BASE}/admin`);
  await admin.getByRole("link", { name: /Evergreen Cabin/ }).click();
  await visible(admin.getByRole("heading", { name: "People (6)" }));
  await visible(row("Juniper").getByText("Spouse: Basil"));
  await visible(admin.getByRole("listitem").filter({ hasText: "Wren can’t draw Ash" }));
  const demoUrl = admin.url();

  const ruleForm = admin.getByRole("form", { name: "Add an exclusion" });
  await ruleForm.getByLabel("This person").selectOption({ label: "Rowan" });
  await ruleForm.getByLabel("can’t draw").selectOption({ label: "Clementine" });
  await ruleForm.getByRole("button", { name: "Add rule" }).click();
  const newRule = admin.getByRole("listitem").filter({ hasText: "Rowan can’t draw Clementine" });
  await visible(newRule);
  await shoot(admin, "admin-group-detail");
  await newRule.getByRole("button", { name: /Delete rule/ }).click();
  await gone(newRule);
  log("Added and removed a one-way exclusion");

  async function copyLink(name) {
    await row(name).getByRole("button", { name: /Copy link|Copied!/ }).click();
    await visible(row(name).getByRole("button", { name: "Copied!" }));
    return admin.evaluate(() => navigator.clipboard.readText());
  }
  const oldRowanLink = await copyLink("Rowan");
  assert.match(oldRowanLink, new RegExp(`^${BASE}/m/[A-Za-z0-9_-]{32}$`));
  await shoot(admin, "admin-link-copied");
  await row("Rowan").getByRole("button", { name: "New link" }).click();
  await shoot(admin, "admin-new-link-confirm");
  await admin.getByRole("button", { name: "Yes, make a new link" }).click();
  await visible(row("Rowan").getByRole("button", { name: "Copy link" }));
  const newRowanLink = await copyLink("Rowan");
  assert.notEqual(newRowanLink, oldRowanLink, "New link must change the link");
  const juniperLink = await copyLink("Juniper");
  log("Copied a link and replaced it with a new one");

  /* ---------- Member: invalid links and the waiting page ---------- */
  const { page: member } = await recordedContext("member-flow", MOBILE, { width: 312, height: 676 });
  const replaced = await go(member, oldRowanLink);
  assert.equal(replaced.status(), 404, "a replaced link must stop working");
  await visible(member.getByRole("heading", { name: "This link got lost in the snow" }));
  await pause(member);
  const bogus = await go(member, `${BASE}/m/not-a-real-link`);
  assert.equal(bogus.status(), 404);
  await shoot(member, "member-invalid-link");
  assert.equal((await go(member, newRowanLink)).status(), 200, "the new link must work");
  log("Invalid and replaced links show the invalid-link page");

  const first = await go(member, juniperLink);
  assert.equal(first.headers()["referrer-policy"], "no-referrer");
  await visible(member.getByTestId("waiting"));
  await visible(member.getByText("$40"));
  await visible(member.getByText("Saturday, December 19, 2026"));
  await shoot(member, "member-waiting");
  await pause(member);

  const ownList = member.getByTestId("own-wishlist");
  const wish = (title) => ownList.getByRole("listitem").filter({ hasText: title });
  async function addWish(page, title, url = "", note = "") {
    await page.getByRole("button", { name: "+ Add a wish" }).click();
    const form = page.getByRole("form", { name: "Add a wish" });
    await form.getByLabel("What would you like?").fill(title);
    await form.getByLabel("Link").fill(url);
    await form.getByLabel("Note").fill(note);
    await pause(page, 400);
    await form.getByRole("button", { name: "Save wish" }).click();
    await gone(form);
    await visible(page.getByText(title, { exact: true }));
  }
  await addWish(member, "Wool socks", "example.com/socks", "Size medium, any color");
  await addWish(member, "A jigsaw puzzle");

  await member.getByRole("button", { name: "+ Add a wish" }).click();
  const badForm = member.getByRole("form", { name: "Add a wish" });
  await badForm.getByLabel("What would you like?").fill("Sneaky link");
  await badForm.getByLabel("Link").fill("javascript:alert(1)");
  await badForm.getByRole("button", { name: "Save wish" }).click();
  await visible(badForm.getByRole("alert"));
  assert.equal(await badForm.getByLabel("What would you like?").inputValue(), "Sneaky link", "typing is kept after an error");
  await badForm.getByRole("button", { name: "Cancel" }).click();

  await member.getByRole("button", { name: "Edit A jigsaw puzzle" }).click();
  const editForm = member.getByRole("form", { name: "Edit wish" });
  await editForm.getByLabel("What would you like?").fill("A 1000 piece puzzle");
  await editForm.getByLabel("Note").fill("Snowy scenes are the best");
  await shoot(member, "member-wishlist-editing");
  await editForm.getByRole("button", { name: "Save changes" }).click();
  await visible(wish("A 1000 piece puzzle"));

  await addWish(member, "Temporary wish");
  await member.getByRole("button", { name: "Delete Temporary wish" }).click();
  await member.getByRole("button", { name: "Yes, delete" }).click();
  await gone(wish("Temporary wish"));
  await member.reload({ waitUntil: "networkidle" });
  assert.equal(await ownList.getByRole("listitem").count(), 2, "wishlist changes are saved");
  log("Waiting page works; wishes can be added, edited and deleted");

  /* ---------- Admin: draw, reset, draw again ---------- */
  const drawPanel = admin.getByTestId("draw-panel");
  async function draw() {
    await drawPanel.getByRole("button", { name: "Draw names" }).click();
    await visible(drawPanel.getByText("Drawn!"));
  }
  const readPairs = () => sql`
    select g.id as "giverId", g.name as giver, g.spouse_id as "giverSpouse", r.id as "receiverId", r.name as receiver, r.token as "receiverToken"
    from assignments a join members g on g.id = a.giver_id join members r on r.id = a.receiver_id order by g.name`;

  await go(admin, demoUrl);
  await visible(row("Juniper").getByText("Wishlist filled"));
  // Pair checks start here. Earlier responses include a rule that was since deleted,
  // and a later draw may legitimately produce that same pair.
  const firstDrawResponse = adminBodies.length;
  await draw();
  let pairs = await readPairs();
  assert.equal(pairs.length, 6);
  assert.equal(new Set(pairs.map((p) => p.receiverId)).size, 6, "everyone is drawn exactly once");
  for (const p of pairs) {
    assert.notEqual(p.giverId, p.receiverId, "nobody draws themselves");
    assert.notEqual(p.giverSpouse, p.receiverId, "spouses never draw each other");
    assert.ok(!(p.giver === "Wren" && p.receiver === "Ash"), "the exclusion is honored");
  }
  const everyPairSeen = [...pairs];

  // Looking at the sealed page is not opening it.
  await go(member, juniperLink);
  await visible(member.getByTestId("sealed"));
  await go(admin, demoUrl);
  await visible(drawPanel.getByRole("button", { name: "Reset draw" }));
  assert.ok(await drawPanel.getByRole("button", { name: "Reset draw" }).isEnabled());
  await visible(admin.getByRole("heading", { name: "Evergreen Cabin" }));
  await shoot(admin, "admin-drawn-reset-allowed");
  await drawPanel.getByRole("button", { name: "Reset draw" }).click();
  await drawPanel.getByRole("button", { name: "Yes, reset" }).click();
  await visible(drawPanel.getByRole("button", { name: "Draw names" }));
  assert.equal((await readPairs()).length, 0, "reset removes the draw");
  await pause(admin);
  await draw();
  pairs = await readPairs();
  everyPairSeen.push(...pairs);
  log("Draw follows the rules; reset is allowed before anyone opens");

  /* ---------- Member: sealed, then revealed ---------- */
  const juniperMatch = pairs.find((p) => p.giver === "Juniper");
  // The person Juniper drew fills in a wishlist through their own link.
  await go(member, `${BASE}/m/${juniperMatch.receiverToken}`);
  const matchWish = "Peppermint cocoa kit";
  await addWish(member, matchWish, "https://example.com/cocoa", "No nuts, please");

  await go(member, juniperLink);
  await visible(member.getByTestId("sealed"));
  const sealedHtml = await (await fetch(juniperLink)).text();
  assert.ok(!sealedHtml.includes(juniperMatch.receiver), "the sealed page must not contain the match");
  assert.ok(!sealedHtml.includes(juniperMatch.receiverId) && !sealedHtml.includes(matchWish));
  await shoot(member, "member-sealed");
  await pause(member, 1200);
  await member.getByRole("button", { name: "Break the seal to see who you drew" }).click();
  const revealed = member.getByTestId("revealed");
  await visible(revealed);
  for (const text of [juniperMatch.receiver, `${juniperMatch.receiver}’s wishlist`, matchWish, "No nuts, please", "$40", "Saturday, December 19, 2026"]) {
    await visible(revealed.getByText(text, { exact: true }));
  }
  await shoot(member, "member-revealed");
  await pause(member, 1500);
  await member.mouse.wheel(0, 900);
  await pause(member, 1200);
  await member.reload({ waitUntil: "networkidle" });
  await member.getByRole("button", { name: "Break the seal to see who you drew" }).click();
  await visible(member.getByTestId("revealed").getByText(`${juniperMatch.receiver}’s wishlist`));
  log("Seal reveals the right match, wishlist, budget and date, and stays the same");

  /* ---------- Admin: locked ---------- */
  await go(admin, demoUrl);
  await visible(drawPanel.getByText("Reset locked"));
  assert.ok(await drawPanel.getByRole("button", { name: "Reset draw" }).isDisabled());
  await visible(row("Juniper").getByText(/^✓Opened$/));
  await visible(row("Basil").getByText("Not opened"));
  await visible(row(juniperMatch.receiver).getByText("Wishlist filled"));
  await shoot(admin, "admin-drawn-reset-locked");
  await pause(admin, 1200);
  log("Reset locks after a reveal; opened and wishlist statuses are right");

  await go(admin, `${BASE}/admin`);
  await visible(admin.getByRole("link", { name: /Evergreen Cabin/ }).getByText("Drawn!"));
  await shoot(admin, "admin-dashboard-drawn");
  await pause(admin);

  /* ---------- Secrecy ---------- */
  // The detector itself has to work, or the checks below prove nothing.
  const sample = pairs[0];
  assert.ok(findLeaks(`<li>${sample.giver} → ${sample.receiver}</li>`, pairs).length, "detector misses readable pairs");
  assert.ok(findLeaks(`{"giverId":"${sample.giverId}","receiverId":"${sample.receiverId}"}`, pairs).length, "detector misses data pairs");

  async function adminSnapshot() {
    const snapshot = [];
    for (const url of [`${BASE}/admin`, demoUrl, smallGroupUrl]) {
      for (const headers of [{}, { RSC: "1" }]) {
        const response = await adminContext.request.get(url, { headers });
        assert.ok(response.ok(), `${url} should load`);
        // Next.js puts a random key on the page's <head> parts in every RSC response. Blank only that.
        snapshot.push((await response.text()).replace(/(\["\$","\$L\w+",")[A-Za-z0-9_-]{21}(?=[vm]")/g, "$1key"));
      }
    }
    await go(admin, demoUrl);
    snapshot.push(await admin.locator("body").innerText());
    return snapshot;
  }
  const before = await adminSnapshot();
  assert.deepEqual(await adminSnapshot(), before, "admin pages must render the same twice for the comparison to mean anything");
  assert.ok(before[2].includes("Juniper"), "the snapshot really is the group page");

  // Swap in a completely different set of pairs. If any admin output depends on them, it will change.
  const demoPairs = await sql`select giver_id, receiver_id, group_id from assignments`;
  const people = demoPairs.map((p) => p.giver_id);
  const original = new Map(demoPairs.map((p) => [p.giver_id, p.receiver_id]));
  let shift = 1;
  while (people.every((id, i) => original.get(id) === people[(i + shift) % people.length])) shift++;
  const write = (receiverOf) =>
    sql.begin(async (tx) => {
      await tx`delete from assignments`;
      for (const [i, id] of people.entries()) {
        await tx`insert into assignments (giver_id, receiver_id, group_id) values (${id}, ${receiverOf(id, i)}, ${demoPairs[0].group_id})`;
      }
    });
  await write((_, i) => people[(i + shift) % people.length]);
  assert.deepEqual(await adminSnapshot(), before, "LEAK: admin pages change when the pairs change");
  await write((id) => original.get(id));

  await new Promise((r) => setTimeout(r, 500));
  const drawnBodies = adminBodies.slice(firstDrawResponse);
  assert.ok(drawnBodies.length > 5, "admin network responses were captured");
  for (const [what, text] of [...drawnBodies, ...before].map((t) => ["an admin response", t]).concat([["server and seed output", output]])) {
    assert.deepEqual(findLeaks(text, everyPairSeen), [], `LEAK: a pairing appears in ${what}`);
  }
  log(`No pairing in ${drawnBodies.length} admin responses or in server output; admin pages don't depend on the pairs`);

  for (const { name, errors } of videos) assert.deepEqual(errors, [], `browser errors during ${name}`);

  for (const { name, context, page } of videos) {
    await context.close();
    await page.video().saveAs(path.join(EVIDENCE, `${name}.webm`));
  }
  const videoBytes = videos.reduce((sum, v) => sum + statSync(path.join(EVIDENCE, `${v.name}.webm`)).size, 0);
  assert.ok(videoBytes < 8 * 1024 * 1024, `videos are too big: ${videoBytes} bytes`);
  log(`Saved ${shotNumber * 2} screenshots and ${videos.length} videos (${(videoBytes / 1024 / 1024).toFixed(1)} MB)`);
  console.log("\nVerify passed. Evidence is in evidence/.");
} catch (error) {
  console.error("\nVerify FAILED:", error);
  process.exitCode = 1;
} finally {
  await sql?.end({ timeout: 2 }).catch(() => {});
  await browser?.close().catch(() => {});
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  rmSync(RAW_VIDEO, { recursive: true, force: true });
  setTimeout(() => process.exit(process.exitCode ?? 0), 1000);
}
