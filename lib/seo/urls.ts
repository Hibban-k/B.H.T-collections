/** One explicit production origin; preview hosts never become canonicals. */
export function getBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  const url = new URL(configured || "https://www.blankethouse.ae");
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid site URL protocol");
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    url.protocol = "https:";
    if (!url.hostname.endsWith(".vercel.app") && !url.hostname.startsWith("www.")) url.hostname = "www." + url.hostname;
  }
  return url.origin;
}
export function getAbsoluteUrl(path = ""): string {
  const canonical = new URL(getBaseUrl());
  if (/^https?:\/\//i.test(path)) {
    const url = new URL(path);
    if (
      canonical.hostname.startsWith("www.") &&
      (url.hostname === canonical.hostname || url.hostname === canonical.hostname.slice(4))
    ) {
      url.protocol = canonical.protocol;
      url.host = canonical.host;
    }
    return url.href;
  }
  return new URL("/" + path.replace(/^\/+/, ""), canonical.origin + "/").href;
}
export function getProductPath(product: { categorySlug?: string; category?: string; slug: string }) {
  const category = (product.categorySlug || product.category || "bedding").replace(/^(?:c=)+/i, "").toLowerCase();
  return "/" + encodeURIComponent(category) + "/" + encodeURIComponent(product.slug);
}
export function localizePath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || /^\/(api|admin)(\/|$)/.test(path)) return path;
  const stripped = path.replace(/^\/(en|ar|ae|sa|qa|kw|bh|om)(?=\/|$)/i, "") || "/";
  return stripped.replace(/^\/collections(?=$|\?)/, "/bedding").replace(/^\/collections\//, "/");
}
/** Only redirect the configured apex, never previews, APIs or auth callbacks. */
export function getCanonicalRedirect(requestUrl: string): string | null {
  const url = new URL(requestUrl);
  const canonical = new URL(getBaseUrl());
  if (!canonical.hostname.startsWith("www.") || /^\/(api|admin)(\/|$)/.test(url.pathname)) return null;
  if (url.hostname !== canonical.hostname.slice(4) && url.hostname !== canonical.hostname) return null;
  if (url.origin === canonical.origin) return null;
  url.host = canonical.host;
  url.protocol = canonical.protocol;
  return url.href;
}
