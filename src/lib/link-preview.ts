/**
 * Fetches a wishlist link once and reads its link-preview tags. The URL comes from a
 * person, so the fetch only ever connects to public addresses.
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
const MAX_REDIRECTS = 4;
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

/**
 * DNS lookup used by the connection itself, so the address that was checked is the
 * address connected to. Node skips it for IP literals; `checkUrl` covers those.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new Error("Blocked address"), "");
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
  `<!--[\\s\\S]*?(?:-->|$)|<(script|style|title)(?=[\\s/>])${ATTRS}(?:>|$)([\\s\\S]*?)(?:</\\1(?=[\\s/>])${ATTRS}(?:>|$)|$)|<(/?[a-z][^\\s/>'"]*)(${ATTRS})(?:>|$)`,
  "gi",
);
const ATTR = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function resolveImage(value: string | undefined, pageUrl: string) {
  const raw = decodeEntities(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw, pageUrl);
    // A cut-off address is useless, so a very long one is dropped.
    return ["http:", "https:"].includes(url.protocol) && url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}

/** Reads Open Graph, Twitter card and <title> tags from the page's head. */
export function parsePreview(html: string, pageUrl: string): LinkPreview | null {
  const meta = new Map<string, string>();
  let pageTitle: string | undefined;
  for (const [, rawElement, rawText, tag, attrText] of html.matchAll(TOKEN)) {
    if (rawElement?.toLowerCase() === "title") pageTitle ??= rawText;
    if (!tag) continue;
    const name = tag.toLowerCase();
    if (name === "/head" || name === "body") break;
    if (name !== "meta") continue;
    const attrs: Record<string, string> = {};
    for (const [, key, double, single, bare] of attrText.matchAll(ATTR)) {
      attrs[key.toLowerCase()] ??= double ?? single ?? bare ?? "";
    }
    const key = (attrs.property || attrs.name || "").toLowerCase();
    if (key && attrs.content?.trim() && !meta.has(key)) meta.set(key, attrs.content);
  }
  const preview = {
    title:
      cleanValue(meta.get("og:title"), 200) ??
      cleanValue(meta.get("twitter:title"), 200) ??
      cleanValue(pageTitle, 200),
    image: resolveImage(meta.get("og:image"), pageUrl) ?? resolveImage(meta.get("twitter:image"), pageUrl),
    site: cleanValue(meta.get("og:site_name"), 100),
  };
  return preview.title || preview.image || preview.site ? preview : null;
}

/* ---------- Fetch ---------- */

function request(url: URL, signal: AbortSignal) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    client
      .get(url, { headers: HEADERS, lookup: publicLookup, signal, agent: false }, resolve)
      .on("error", reject);
  });
}

/** The body as text, stopping at MAX_BYTES (counted after decompression). */
async function readHtml(response: IncomingMessage) {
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
    chunks.push(chunk.subarray(0, MAX_BYTES - size));
    size += chunk.length;
    if (size >= MAX_BYTES) break;
  }
  const bytes = Buffer.concat(chunks);
  const charset = /charset=["']?([\w-]+)/i.exec(response.headers["content-type"] ?? "")?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

async function load(start: string, signal: AbortSignal) {
  let url = checkUrl(start);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
    const response = await request(url, signal);
    try {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        url = checkUrl(new URL(response.headers.location, url).href);
        continue;
      }
      if (status < 200 || status > 299) return null;
      if (!/^\s*text\/html\b/i.test(response.headers["content-type"] ?? "")) return null;
      return parsePreview(await readHtml(response), url.href);
    } finally {
      response.destroy();
    }
  }
  return null;
}

/** Never throws. Any problem (blocked, bot check, timeout, not a web page) means no preview. */
export async function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  // Lets the browser walkthrough run without touching the network.
  if (process.env.LINK_PREVIEWS === "off") return null;
  try {
    return await load(url, AbortSignal.timeout(TIMEOUT_MS));
  } catch {
    return null;
  }
}
