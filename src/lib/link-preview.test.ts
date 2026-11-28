import { lookup } from "node:dns";
import type { IncomingMessage, RequestOptions } from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkUrl,
  fetchLinkPreview,
  isBotCheckTitle,
  isPublicAddress,
  parseJinaPreview,
  parsePreview,
  readShareLink,
} from "./link-preview";

// Calls through to the real lookup unless a test says otherwise.
vi.mock("node:dns", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:dns")>();
  return { ...actual, lookup: vi.fn(actual.lookup) };
});

const PAGE = "https://shop.example.com/items/socks?ref=1";
const parse = (head: string) => parsePreview(`<!doctype html><html><head>${head}</head><body></body></html>`, PAGE);

describe("parsePreview", () => {
  it("prefers Open Graph tags", () => {
    expect(
      parse(`<title>Page title</title>
        <meta name="twitter:title" content="Twitter title">
        <meta property="og:title" content="Wool socks">
        <meta content='https://cdn.example.com/a.jpg' property='og:image' />
        <meta property="og:site_name" content="Sock Shop">`),
    ).toEqual({ title: "Wool socks", image: "https://cdn.example.com/a.jpg", site: "Sock Shop" });
  });

  it("falls back to Twitter tags, then <title>", () => {
    expect(
      parse(`<title>Page title</title>
        <meta name="twitter:title" content="Twitter title"><meta name="twitter:image" content="/t.png">`),
    ).toEqual({ title: "Twitter title", image: "https://shop.example.com/t.png", site: null });
    expect(parse(`<title data-x="a>b">\n  Page\n  title </title>`)).toEqual({ title: "Page title", image: null, site: null });
  });

  it("resolves relative images against the page and drops other schemes", () => {
    const image = (value: string) => parse(`<title>t</title><meta property="og:image" content="${value}">`)!.image;
    expect(image("pic.jpg")).toBe("https://shop.example.com/items/pic.jpg");
    expect(image("//cdn.example.com/pic.jpg")).toBe("https://cdn.example.com/pic.jpg");
    expect(image("data:image/png;base64,AAAA")).toBeNull();
    expect(image("javascript:alert(1)")).toBeNull();
    expect(image(`/${"a".repeat(600)}`)).toBeNull();
  });

  it("decodes entities and strips characters the database rejects", () => {
    const preview = parse(`<meta property="og:title" content="Ben &amp; Jerry&#39;s &#x2014; &quot;mugs&quot;&#0;\u0000">
      <meta property="og:image" content="/i?a=1&amp;b=2">`)!;
    expect(preview.title).toBe(`Ben & Jerry's — "mugs"&#0;`);
    expect(preview.image).toBe("https://shop.example.com/i?a=1&b=2");
  });

  it("caps lengths without splitting characters", () => {
    const preview = parse(`<title>${"🎁".repeat(300)}</title><meta property="og:site_name" content="${"s".repeat(300)}">`)!;
    expect(preview.title).toBe("🎁".repeat(200));
    expect(preview.site).toHaveLength(100);
  });

  it("only reads real tags in the head", () => {
    expect(
      parsePreview(
        `<head><!-- <meta property="og:title" content="comment"> -->
        <script>const s = '</head><meta property="og:title" content="script">';</script>
        <title>Real</title></head><body><meta property="og:title" content="body"></body>`,
        PAGE,
      ),
    ).toEqual({ title: "Real", image: null, site: null });
  });

  it("returns null when there is nothing to show", () => {
    expect(parse(`<meta charset="utf-8"><title> </title>`)).toBeNull();
    expect(parsePreview("not html at all", PAGE)).toBeNull();
  });

  it("stays fast on a large broken page", () => {
    const body = ['data-old-hires="https://', 'data-a-dynamic-image="{', '"hiRes": "https://', 'id="productTitle" '];
    for (const piece of ["<meta ", '<meta a="', "<!--", "<script ", "<title>", "<a '", ...body]) {
      const started = Date.now();
      parsePreview(piece.repeat(Math.ceil(1_048_576 / piece.length)), PAGE);
      expect(Date.now() - started).toBeLessThan(2000);
    }
  });
});

const AMAZON = "https://www.amazon.com/dp/B0EXAMPLE1";
const IMG = "https://m.media-amazon.com/images/I";

/** A trimmed Amazon product page: no preview tags, everything useful is in the body. */
const amazonPage = (body: string, title = "Amazon.com: Sport Loop - Black - Regular : Cell Phones &amp; Accessories") =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>
    <img src="//fls-na.amazon.com/1/batch/1/OP/uedata">
    ${body}
  </body></html>`;

const OLD_HIRES = `<img id="landingImage" src="${IMG}/a._AC_SX342_.jpg" data-old-hires="${IMG}/a._AC_SL1500_.jpg"
  onload="if (this.width > 1) {}">`;
const DYNAMIC = `<img id="landingImage" data-old-hires="" data-a-dynamic-image="{&quot;${IMG}/b._AC_SX342_.jpg&quot;:[342,342],&quot;${IMG}/b._AC_SX679_.jpg&quot;:[679,679],&quot;${IMG}/b._AC_SX385_.jpg&quot;:[385,385]}">`;
const HIRES = `<script>var data = {"colorImages":[{"hiRes":null},{"hiRes":"${IMG}/c._AC_SL1500_.jpg"}]};</script>`;

describe("Amazon pages", () => {
  it("cleans the title", () => {
    expect(parsePreview(amazonPage(""), AMAZON)).toEqual({ title: "Sport Loop - Black - Regular", image: null, site: null });
    expect(parsePreview(amazonPage("", "Amazon.com : Mug: Large : Home &amp; Kitchen"), AMAZON)!.title).toBe("Mug: Large");
    expect(parsePreview(amazonPage("", "Amazon Echo Dot (3rd Gen)"), AMAZON)!.title).toBe("Amazon Echo Dot (3rd Gen)");
    // The department goes before the length cap.
    const long = "x".repeat(195);
    expect(parsePreview(amazonPage("", `Amazon.com: ${long} : Electronics`), AMAZON)!.title).toBe(long);
  });

  it.each([
    ["data-old-hires", OLD_HIRES + DYNAMIC + HIRES, `${IMG}/a._AC_SL1500_.jpg`],
    ["the largest data-a-dynamic-image", DYNAMIC + HIRES, `${IMG}/b._AC_SX679_.jpg`],
    ["hiRes in a script", HIRES, `${IMG}/c._AC_SL1500_.jpg`],
  ])("takes the image from %s", (_, body, image) => {
    expect(parsePreview(amazonPage(body), AMAZON)!.image).toBe(image);
  });

  it("skips tracking pixels, other schemes and broken data", () => {
    const body = `<img data-old-hires="https://fls-na.amazon.com/1/uedata.gif"><img data-a-dynamic-image="{broken">`;
    expect(parsePreview(amazonPage(body + HIRES), AMAZON)!.image).toBe(`${IMG}/c._AC_SL1500_.jpg`);
    const script = `<img data-a-dynamic-image="{&quot;javascript:alert(1)&quot;:[9,9]}">`;
    expect(parsePreview(amazonPage(script), AMAZON)!.image).toBeNull();
  });

  it("falls back to #productTitle when the page title is generic", () => {
    const body = `<span id="productTitle" class="a-size-large">   Wool socks   </span>`;
    expect(parsePreview(amazonPage(body, "Amazon.com"), AMAZON)!.title).toBe("Wool socks");
  });
});

describe("JSON-LD", () => {
  const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const mug = { title: "Camp mug", image: "https://shop.example.com/mug.jpg", site: null };

  it.each([
    ["an object with a string image", { "@type": "Product", name: "Camp mug", image: "/mug.jpg" }],
    ["a list with an image list", [{ "@type": "WebSite" }, { "@type": ["Product"], name: "Camp mug", image: ["/mug.jpg"] }]],
    ["an @graph with an image object", { "@graph": [{ "@type": "Product", name: "Camp mug", image: { url: "/mug.jpg" } }] }],
  ])("reads a Product from %s", (_, data) => {
    expect(parsePreview(`<head><title>Shop | Mugs</title></head><body>${ld(data)}</body>`, PAGE)).toEqual(mug);
  });

  it("ignores broken blocks and other types", () => {
    const html = `<head><title>Shop</title><script type="application/ld+json">{nope</script>
      ${ld({ "@type": "Organization", name: "Acme", image: "/logo.png" })}${ld(null)}</head>`;
    expect(parsePreview(html, PAGE)).toEqual({ title: "Shop", image: null, site: null });
  });
});

describe("bot checks", () => {
  const titles = [
    "Client Challenge", "Just a moment...", "Just a moment…", "ACCESS DENIED", "Access Denied.",
    "Attention Required! | Cloudflare", "Robot Check", "Are you a robot?", "CAPTCHA", "Amazon.com: Robot Check",
  ];

  it.each([...titles, "Amazon.com", "amazon.com."])("rejects %s", (title) => {
    expect(isBotCheckTitle(title)).toBe(true);
    expect(parse(`<title>${title}</title><meta property="og:site_name" content="Shop">`)).toBeNull();
  });

  it.each(titles)("rejects %s even with a picture", (title) => {
    expect(parse(`<title>${title}</title><meta property="og:image" content="/a.jpg">`)).toBeNull();
  });

  it("keeps real products that mention those words", () => {
    for (const title of ["Robot Check Mate board game", "Just a Moment candle", "Amazon Echo Dot (3rd Gen)"]) {
      expect(isBotCheckTitle(title)).toBe(false);
    }
    expect(isBotCheckTitle(null)).toBe(false);
  });
});

describe("parseJinaPreview", () => {
  const reply = (data: object) => parseJinaPreview(JSON.stringify({ code: 200, data }), PAGE);

  it("reads the metadata", () => {
    const metadata = { "og:title": "Waffle Hoodie", "og:image": "https://img.example.com/h?wid=350&hei=438", "og:site_name": "Shop" };
    expect(reply({ httpStatus: 200, metadata })).toEqual({
      title: "Waffle Hoodie",
      image: "https://img.example.com/h?wid=350&hei=438",
      site: "Shop",
    });
    expect(reply({ metadata: { title: "Amazon.com: Chips : Grocery" } })!.title).toBe("Chips");
  });

  it("returns null for bot checks, shop errors and empty or broken replies", () => {
    expect(reply({ metadata: { title: "Client Challenge", "og:image": "/a.jpg" } })).toBeNull();
    expect(reply({ metadata: { title: "Amazon.com" } })).toBeNull();
    expect(reply({ httpStatus: 404, metadata: { title: "Page Not Found" } })).toBeNull();
    expect(reply({ warning: "Target URL returned error 403: Forbidden", metadata: { title: "Shop" } })).toBeNull();
    expect(reply({ metadata: { "og:site_name": "Shop" } })).toBeNull();
    expect(reply({})).toBeNull();
    expect(parseJinaPreview("<html>", PAGE)).toBeNull();
  });
});

describe("share links", () => {
  const BRANCH =
    "https://abercrombie.app.link?$deeplink_path=product%2Fcollection%2F708836%2Fkic%2FKIC%5F122%2D6382%2D01459%2D906&$desktop_url=https%3A%2F%2Fwww.abercrombie.com%2Fshop%2Fus%2Fp%2Fessential%2Dpopover%2D20%2Dhoodie%2D63459319%3Fofp%3Dtrue&$og_image_url=https%3A%2F%2Fimg.abercrombie.com%2Fis%2Fimage%2Fanf%2FKIC%5F122%2D6382%2D01459%2D906%5Fprod1%3Fpolicy%3Dproduct%2Dsmall&$og_title=Essential%20Popover%202.0%20Hoodie";
  const share = (params: Record<string, string>) => `https://shop.app.link/?${new URLSearchParams(params)}`;
  const desktop = "https://www.example.com/p/hoodie?ofp=true";

  // These links answer from their own query string, so nothing touches the network.
  it("previews a Branch link from its $og_ params", async () => {
    expect(await fetchLinkPreview(BRANCH)).toEqual({
      title: "Essential Popover 2.0 Hoodie",
      image: "https://img.abercrombie.com/is/image/anf/KIC_122-6382-01459-906_prod1?policy=product-small",
      site: null,
    });
  });

  it("drops an image that isn't a web address", () => {
    for (const $og_image_url of ["javascript:alert(1)", "data:image/png;base64,AAAA"]) {
      expect(readShareLink(share({ $og_title: "Hoodie", $og_image_url }))).toEqual({
        preview: { title: "Hoodie", image: null, site: null },
      });
      expect(readShareLink(share({ $og_image_url, $desktop_url: desktop }))).toEqual({ preview: null });
    }
  });

  it("rejects a bot-check title", () => {
    const link = share({ $og_title: "Client Challenge", $og_image_url: "https://img.example.com/a.jpg" });
    expect(readShareLink(link)).toEqual({ preview: null });
  });

  it("fetches $desktop_url only when the $og_ params are missing", () => {
    expect(readShareLink(share({ $desktop_url: desktop }))).toEqual({ fetch: desktop });
    expect(readShareLink(share({ $desktop_url: desktop, $og_title: "Hoodie" }))).toHaveProperty("preview");
  });

  it("otherwise fetches the link itself", () => {
    for (const link of [PAGE, share({ $desktop_url: "myapp://item/1" }), share({ $desktop_url: "http://127.0.0.1/" })]) {
      expect(readShareLink(link)).toEqual({ fetch: link });
    }
  });
});

describe("address guard", () => {
  it.each([
    "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "127.0.0.1", "169.254.169.254",
    "100.64.0.1", "100.127.255.255", "224.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8",
    "64:ff9b::a00:1", "2002:7f00:1::", "2001:db8::1", "not-an-address",
  ])("blocks %s", (address) => expect(isPublicAddress(address)).toBe(false));

  it.each(["8.8.8.8", "93.184.215.14", "100.128.0.1", "172.32.0.1", "2606:4700:4700::1111"])("allows %s", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );

  it.each([
    "file:///etc/passwd", "ftp://example.com", "javascript:alert(1)", "data:text/html,hi", "nonsense",
    "http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://[::1]:3000/", "http://[::ffff:10.0.0.1]/",
  ])("rejects %s", (url) => expect(checkUrl(url)).toBeNull());

  it("accepts public web addresses", () => {
    expect(checkUrl("https://example.com/a")).not.toBeNull();
    expect(checkUrl("http://8.8.8.8/")).not.toBeNull();
  });

  // Neither needs the network: "localhost" resolves from the hosts file.
  it("gives no preview, without throwing, for a blocked address or hostname", async () => {
    expect(await fetchLinkPreview("http://127.0.0.1:1/")).toBeNull();
    expect(await fetchLinkPreview("http://localhost:1/")).toBeNull();
  });
});

describe("Jina fallback", () => {
  const PRODUCT =
    "https://www.abercrombie.com/shop/us/p/essential-full-zip-hoodie-63577819?categoryId=6570709&faceout=model&seq=16&afsource=social+proofing&gridProductPosition=17";
  const preview = {
    title: "Men's Essential Full-Zip Hoodie | Men's Tops | Abercrombie.com",
    image: "https://img.abercrombie.com/is/image/anf/KIC_122-6351-00204-420_prod1?policy=product-medium&wid=350&hei=438",
    site: "Abercrombie.com",
  };
  const metadata = { "og:title": preview.title, "og:image": preview.image, "og:site_name": preview.site };
  const jinaReply = JSON.stringify({ code: 200, data: { httpStatus: 200, metadata } });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(lookup).mockReset();
  });

  const respond = (type: string, body: string, callback: (response: IncomingMessage) => void) => {
    const response = Object.assign(Readable.from([Buffer.from(body)]), { statusCode: 200, headers: { "content-type": type } });
    callback(response as unknown as IncomingMessage);
  };

  /** Answers for r.jina.ai, and for the shop too if given a page. Otherwise runs the request's DNS lookup and fails without connecting. */
  function mockGet(shopPage?: string) {
    return vi.spyOn(https, "get").mockImplementation(((url: URL, options: RequestOptions, callback: (r: IncomingMessage) => void) => {
      const req: { on: (event: string, handler: (e: Error) => void) => unknown; _onError?: (e: Error) => void } = {
        on(event, handler) {
          if (event === "error") this._onError = handler;
          return this;
        },
      };
      if (url.hostname === "r.jina.ai") respond("application/json", jinaReply, callback);
      else if (shopPage) respond("text/html; charset=utf-8", shopPage, callback);
      else {
        // Use the same lookup the request would have used, then stop. Never open a socket.
        const lookupFn = options.lookup;
        if (!lookupFn) {
          process.nextTick(() => req._onError?.(new Error("missing lookup")));
        } else {
          lookupFn(url.hostname, { all: true }, (error) => {
            process.nextTick(() => req._onError?.(error ?? new Error("mocked shop should not connect")));
          });
        }
      }
      return req;
    }) as unknown as typeof https.get);
  }

  /** Makes the next DNS lookup fail, or resolve to `address`. */
  const mockLookup = (error: Error | null, address?: string) =>
    vi.mocked(lookup).mockImplementationOnce(((_: string, __: object, callback: (e: Error | null, a: object[]) => void) => {
      process.nextTick(callback, error, address ? [{ address, family: 4 }] : []);
    }) as unknown as typeof lookup);

  const requested = (get: ReturnType<typeof mockGet>) => get.mock.calls.map(([url]) => String(url));

  it("asks Jina when a product page answers with a bot check", async () => {
    const get = mockGet("<!doctype html><html><head><title>Client Challenge</title></head><body></body></html>");
    expect(await fetchLinkPreview(PRODUCT)).toEqual(preview);
    expect(requested(get)).toEqual([PRODUCT, `https://r.jina.ai/${PRODUCT}`]);
    const direct = get.mock.calls[0][1] as RequestOptions;
    expect(get.mock.calls[1][1]).toMatchObject({
      headers: {
        "User-Agent": (direct.headers as Record<string, string>)["User-Agent"],
        Accept: "application/json",
        "X-Return-Format": "json",
        "Accept-Encoding": "gzip, deflate, br",
      },
    });
  });

  it("asks Jina when our DNS lookup fails", async () => {
    const get = mockGet();
    mockLookup(Object.assign(new Error("getaddrinfo EAI_AGAIN www.abercrombie.com"), { code: "EAI_AGAIN" }));
    expect(await fetchLinkPreview(PRODUCT)).toEqual(preview);
    expect(requested(get)).toEqual([PRODUCT, `https://r.jina.ai/${PRODUCT}`]);
  });

  it("never sends Jina a host that resolves to a private address", async () => {
    const get = mockGet();
    mockLookup(null, "10.0.0.1");
    expect(await fetchLinkPreview(PRODUCT)).toBeNull();
    expect(requested(get)).toEqual([PRODUCT]);
  });
});
