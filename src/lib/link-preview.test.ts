import { describe, expect, it } from "vitest";
import { checkUrl, fetchLinkPreview, isPublicAddress, parsePreview } from "./link-preview";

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
    for (const piece of ["<meta ", '<meta a="', "<!--", "<script ", "<title>", "<a '"]) {
      const started = Date.now();
      parsePreview(piece.repeat(Math.ceil(1_048_576 / piece.length)), PAGE);
      expect(Date.now() - started).toBeLessThan(2000);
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
