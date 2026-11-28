/**
 * Fetches a wishlist link and reads its link-preview tags. The URL comes from a
 * person, so the fetch only ever connects to public addresses. Shops that block us are
 * looked up through Jina Reader (r.jina.ai), a third party that is sent the link.
 */
import { lookup } from "node:dns";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

export type LinkPreview = { title: string | null; image: string | null; site: string | null };

const TIMEOUT_MS = 5000;
const MAX_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 6;
const JINA_TIMEOUT_MS = 8000;
// Jina's reply carries the whole page text, and a cut-off reply can't be parsed.
const JINA_MAX_BYTES = 4 * 1024 * 1024;
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
};

/* ---------- Address guard ---------- */

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocols
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
] as const) {
  blockedV4.addSubnet(net, prefix, "ipv4");
}

// IPv6 works the other way round: only global unicast is allowed. That rules out loopback,
// unspecified, unique-local, link-local, multicast, IPv4-mapped and NAT64 addresses.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6"); // IETF protocols, Teredo
blockedV6.addSubnet("2001:db8::", 32, "ipv6"); // documentation
blockedV6.addSubnet("2002::", 16, "ipv6"); // 6to4, wraps an IPv4 address
blockedV6.addSubnet("3fff::", 20, "ipv6"); // documentation

export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, "ipv4");
  if (family === 6) return globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
  return false;
}

/** Returns the parsed URL if it may be requested. Hostnames still need their addresses checked. */
export function checkUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  // The URL parser has already normalized forms like http://2130706433/ to dotted IPv4.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  return isIP(host) && !isPublicAddress(host) ? null : url;
}

/** The hostname didn't resolve to a public address, so nobody else should be asked about it. */
class AddressError extends Error {}

/**
 * DNS lookup used by the connection itself, so the address that was checked is the
 * address connected to. Node skips it for IP literals; `checkUrl` covers those.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(new AddressError(error.message), "");
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new AddressError("Blocked address"), "");
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

/* ---------- Parser ---------- */

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : whole;
  });
}

function cleanValue(value: string | undefined, max: number) {
  // Control characters go too: Postgres rejects NUL, which would fail the save.
  const text = decodeEntities(value ?? "")
    .replace(/[\s\u0000-\u001f\u007f]+/g, " ")
    .trim();
  // Cut by code point so an emoji is never split in half.
  return Array.from(text).slice(0, max).join("").trim() || null;
}

// Comments, then script/style/title with their contents, then any other tag. Each branch
// also accepts end of input, so a hostile page can't make the scan backtrack for ages.
const ATTRS = `(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^'">]+)*`;
const TOKEN = new RegExp(
  `<!--[\\s\\S]*?(?:-->|$)|<(script|style|title)(?=[\\s/>])(${ATTRS})(?:>|$)([\\s\\S]*?)(?:</\\1(?=[\\s/>])${ATTRS}(?:>|$)|$)|<(/?[a-z][^\\s/>'"]*)(${ATTRS})(?:>|$)`,
  "gi",
);
const ATTR = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function readAttrs(text: string) {
  const attrs: Record<string, string> = {};
  for (const [, key, double, single, bare] of text.matchAll(ATTR)) {
    attrs[key.toLowerCase()] ??= double ?? single ?? bare ?? "";
  }
  return attrs;
}

// Whole titles only, so a product that merely mentions one of these still gets a preview.
const CHALLENGE_TITLE =
  /^(client challenge|just a moment|access denied|access to this page has been denied|attention required|robot check|robot or human|are you a robot|are you (a )?human|(verify|verifying) (that )?you are (a )?human|pardon our interruption|security check|captcha( challenge| verification)?|403 forbidden|429 too many requests|503 service unavailable|sorry! something went wrong)$/;
const GENERIC_TITLE = /^((www\.)?amazon(\.com|\.ca|\.co\.uk)|amazon\.com\. spend less\. smile more)$/;

function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/\s*\|\s*cloudflare\s*$/, "")
    .replace(/(?<![\s.!?…])[\s.!?…]+$/, "")
    .replace(/^amazon\.com\s*:\s*/, "")
    .trim();
}

const isChallengeTitle = (title: string) => CHALLENGE_TITLE.test(normalizeTitle(title));

/** True for a title that comes from a bot check, or says nothing about the product. */
export function isBotCheckTitle(title: string | null) {
  return title !== null && (isChallengeTitle(title) || GENERIC_TITLE.test(normalizeTitle(title)));
}

/** "Amazon.com: Product name : Department" becomes "Product name". */
function cleanTitle(value: string | undefined) {
  let title = cleanValue(value, 2000);
  if (!title) return null;
  const amazon = /^amazon\.com\s*:\s*/i.exec(title);
  if (amazon) title = title.slice(amazon[0].length).replace(/ : [^:]+$/, "");
  return isBotCheckTitle(title) ? null : cleanValue(title, 200);
}

// Tracking pixels, captcha pictures and sprite sheets.
const JUNK_IMAGE = /\/\/fls-[a-z]+\.amazon\.|uedata|\/captcha\/|transparent-pixel|grey-pixel|\/sprites?[-_./]/i;

function resolveImage(value: string | undefined, pageUrl: string) {
  const raw = decodeEntities(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw, pageUrl);
    // A cut-off address is useless, so a very long one is dropped.
    const usable = ["http:", "https:"].includes(url.protocol) && url.href.length <= 500;
    return usable && !JUNK_IMAGE.test(url.href) ? url.href : null;
  } catch {
    return null;
  }
}

/** The first Product in a JSON-LD block: top level, in a list, or in an @graph. */
function findProduct(json: string) {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const nodes = [data].flat().flatMap((node) => [node, ...[(node as Record<string, unknown> | null)?.["@graph"] ?? []].flat()]);
  for (const node of nodes as (Record<string, unknown> | null)[]) {
    if (!node || ![node["@type"]].flat().includes("Product")) continue;
    const image = [node.image].flat()[0] as string | { url?: unknown } | null | undefined;
    const src = typeof image === "string" ? image : image?.url;
    return {
      name: typeof node.name === "string" ? node.name : undefined,
      image: typeof src === "string" ? src : undefined,
    };
  }
  return null;
}

/** Amazon product pages have no preview tags. The picture is only in the page body. */
function amazonImages(html: string) {
  // Every repeat is bounded, so a hostile page can't make these slow.
  const hires = /data-old-hires="(https?:\/\/[^"]{1,600})"/.exec(html)?.[1];
  let largest: string | undefined;
  const dynamic = /data-a-dynamic-image="(\{[^"]{1,20000})"/.exec(html)?.[1];
  if (dynamic) {
    try {
      const sizes = Object.entries(JSON.parse(decodeEntities(dynamic)) as Record<string, number[]>);
      const area = (size: number[]) => size[0] * size[1];
      largest = sizes.sort((a, b) => area(b[1]) - area(a[1]))[0]?.[0];
    } catch {}
  }
  const script = /"hiRes"\s{0,5}:\s{0,5}"(https?:\/\/[^"]{1,600})"/.exec(html)?.[1];
  return [hires, largest, script];
}

type Candidates = { titles: (string | undefined)[]; images: (string | undefined)[]; site: string | undefined };

/** Cleans what a page offered and picks the first usable value of each. */
function buildPreview({ titles, images, site }: Candidates, pageUrl: string): LinkPreview | null {
  const preview = {
    title: titles.map(cleanTitle).find(Boolean) ?? null,
    image: images.map((image) => resolveImage(image, pageUrl)).find(Boolean) ?? null,
    site: cleanValue(site, 100),
  };
  // A generic title like "Amazon.com" with no picture means we never saw the product.
  const generic = titles.some((t) => isBotCheckTitle(cleanValue(t, 200)));
  if (generic && !preview.title && !preview.image) return null;
  return preview.title || preview.image || preview.site ? preview : null;
}

const isChallenge = (titles: (string | undefined)[]) => titles.some((t) => isChallengeTitle(cleanValue(t, 200) ?? ""));

/**
 * Reads Open Graph, Twitter card and <title> tags from the page's head, then falls back to
 * JSON-LD Product data and Amazon's markup. Returns null for a bot check.
 */
export function parsePreview(html: string, pageUrl: string): LinkPreview | null {
  const meta = new Map<string, string>();
  let pageTitle: string | undefined;
  let product: ReturnType<typeof findProduct> = null;
  let inHead = true;
  for (const [, rawElement, rawAttrs, rawText, tag, attrText] of html.matchAll(TOKEN)) {
    const element = rawElement?.toLowerCase();
    if (element === "title" && inHead) pageTitle ??= rawText;
    if (element === "script" && readAttrs(rawAttrs).type?.toLowerCase() === "application/ld+json") {
      product ??= findProduct(rawText);
    }
    if (!tag) continue;
    const name = tag.toLowerCase();
    if (name === "/head" || name === "body") inHead = false;
    if (name !== "meta" || !inHead) continue;
    const attrs = readAttrs(attrText);
    const key = (attrs.property || attrs.name || "").toLowerCase();
    if (key && attrs.content?.trim() && !meta.has(key)) meta.set(key, attrs.content);
  }
  const tagTitles = [meta.get("og:title"), meta.get("twitter:title")];
  if (isChallenge([...tagTitles, pageTitle])) return null;
  const productTitle = /id="productTitle"[^<>]{0,500}>([^<]{1,2000})</.exec(html)?.[1];
  return buildPreview(
    {
      titles: [...tagTitles, product?.name, pageTitle, productTitle],
      images: [meta.get("og:image"), meta.get("twitter:image"), product?.image, ...amazonImages(html)],
      site: meta.get("og:site_name"),
    },
    pageUrl,
  );
}

/** Reads a Jina Reader reply. */
export function parseJinaPreview(body: string, pageUrl: string): LinkPreview | null {
  let data: { httpStatus?: unknown; warning?: unknown; metadata?: Record<string, unknown> } | undefined;
  try {
    data = JSON.parse(body)?.data;
  } catch {
    return null;
  }
  // Jina answers 200 even when the shop gave it an error page.
  if (!data || Number(data.httpStatus) >= 400 || /returned error/i.test(String(data.warning ?? ""))) return null;
  const read = (key: string) => {
    const value = [data.metadata?.[key]].flat()[0];
    return typeof value === "string" ? value : undefined;
  };
  const titles = [read("og:title"), read("twitter:title"), read("title")];
  if (isChallenge(titles)) return null;
  const preview = buildPreview(
    { titles, images: [read("og:image"), read("twitter:image")], site: read("og:site_name") },
    pageUrl,
  );
  return preview?.title || preview?.image ? preview : null;
}

/* ---------- Share links ---------- */

/**
 * Share links such as Branch.io's can carry their own preview in the query string. When
 * `$og_title` or `$og_image_url` is there, that is the answer, even if it is rejected.
 * Otherwise says which page to fetch: `$desktop_url` if it is a web address, else the link.
 */
export function readShareLink(link: string): { preview: LinkPreview | null } | { fetch: string } {
  const url = checkUrl(link);
  if (!url) return { fetch: link };
  const title = url.searchParams.get("$og_title") || undefined;
  const image = url.searchParams.get("$og_image_url") || undefined;
  if (title || image) {
    if (isChallenge([title])) return { preview: null };
    return { preview: buildPreview({ titles: [title], images: [image], site: undefined }, url.href) };
  }
  return { fetch: checkUrl(url.searchParams.get("$desktop_url") ?? "")?.href ?? link };
}

/* ---------- Fetch ---------- */

function request(url: URL, signal: AbortSignal, headers: Record<string, string> = HEADERS) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    client
      .get(url, { headers, lookup: publicLookup, signal, agent: false }, resolve)
      .on("error", reject);
  });
}

/** The body as text, stopping at `limit` bytes (counted after decompression). */
async function readText(response: IncomingMessage, limit = MAX_BYTES) {
  const encoding = response.headers["content-encoding"]?.toLowerCase();
  const decompress =
    encoding === "gzip" ? createGunzip() : encoding === "br" ? createBrotliDecompress() : encoding === "deflate" ? createInflate() : null;
  let body: Readable = response;
  if (decompress) {
    // pipe() doesn't pass errors on, including the abort when time runs out.
    response.on("error", (e) => decompress.destroy(e));
    body = response.pipe(decompress);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body as AsyncIterable<Buffer>) {
    chunks.push(chunk.subarray(0, limit - size));
    size += chunk.length;
    if (size >= limit) break;
  }
  const bytes = Buffer.concat(chunks);
  const charset = /charset=["']?([\w-]+)/i.exec(response.headers["content-type"] ?? "")?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

type Loaded = { preview: LinkPreview } | { preview: null; askJina: URL | null };

const GIVE_UP: Loaded = { preview: null, askJina: null };

/** Reads the page ourselves. When that fails, says which address is worth asking Jina about. */
async function load(start: string, signal: AbortSignal): Promise<Loaded> {
  let url = checkUrl(start);
  try {
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
      const response = await request(url, signal);
      try {
        const status = response.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
          url = checkUrl(new URL(response.headers.location, url).href);
          continue;
        }
        if (status === 404 || status === 410) return GIVE_UP;
        // 403, 429 and 503 are how most bot checks answer.
        if (status < 200 || status > 299) return { preview: null, askJina: url };
        if (!/^\s*text\/html\b/i.test(response.headers["content-type"] ?? "")) return GIVE_UP;
        const preview = parsePreview(await readText(response), url.href);
        return preview ? { preview } : { preview: null, askJina: url };
      } finally {
        response.destroy();
      }
    }
    return GIVE_UP;
  } catch (error) {
    return error instanceof AddressError ? GIVE_UP : { preview: null, askJina: url };
  }
}

/** The one place a link is sent to a third party. The address guard applies to r.jina.ai here. */
async function fetchViaJina(target: URL) {
  const clean = new URL(target);
  clean.username = clean.password = clean.hash = "";
  const response = await request(new URL(`https://r.jina.ai/${clean.href}`), AbortSignal.timeout(JINA_TIMEOUT_MS), {
    Accept: "application/json",
    "X-Return-Format": "json",
    "Accept-Encoding": "gzip, deflate, br",
  });
  try {
    if (response.statusCode !== 200) return null;
    return parseJinaPreview(await readText(response, JINA_MAX_BYTES), clean.href);
  } finally {
    response.destroy();
  }
}

/** Never throws. Any problem (blocked, bot check, timeout, not a web page) means no preview. */
export async function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  const shared = readShareLink(url);
  // Read straight off the link, so it needs no network.
  if ("preview" in shared) return shared.preview;
  // Lets the browser walkthrough run without touching the network.
  if (process.env.LINK_PREVIEWS === "off") return null;
  try {
    const loaded = await load(shared.fetch, AbortSignal.timeout(TIMEOUT_MS));
    if (loaded.preview) return loaded.preview;
    return loaded.askJina ? await fetchViaJina(loaded.askJina) : null;
  } catch {
    return null;
  }
}
