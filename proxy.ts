import { isStoreMarket } from "@/lib/seo/locales";
import { getCanonicalRedirect } from "@/lib/seo/urls";
import { auth } from "@/lib/auth/auth";
import { NextResponse, type NextMiddleware, type NextFetchEvent, type NextRequest } from "next/server";

export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  const { pathname } = req.nextUrl;
  const canonical = getCanonicalRedirect(req.url);
  if (canonical) return NextResponse.redirect(canonical, 308);

  // 1. Admin Route Protection: handled via NextAuth
  if (pathname.startsWith("/admin")) {
    const continueAdmin: NextMiddleware = () => NextResponse.next();
    const adminMiddleware: NextMiddleware = auth(continueAdmin);
    return adminMiddleware(req, event);
  }

  // 2. Skip API routes, Next.js internal files, and legacy cPanel path (passthrough to 404 without redirects)
  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname === "/cgi-sys" ||
    pathname.startsWith("/cgi-sys/")
  ) {
    return NextResponse.next();
  }

  // 3. Permanently 308 redirect legacy locale/market prefixes, /brand/{slug}, and /c={cat}/{slug}
  const segment = pathname.split("/")[1] || "";
  const normalizedSegment = segment.toLowerCase();
  const isLegacyLocale =
    normalizedSegment === "en" ||
    normalizedSegment === "ar" ||
    isStoreMarket(normalizedSegment);

  let targetPath = isLegacyLocale ? pathname.slice(segment.length + 1) || "/" : pathname;
  targetPath = targetPath.replace(/^\/brand\/([^/]+)\/?$/i, "/brands/$1");
  targetPath = targetPath.replace(
    /^\/(?:c=)+([^/]+)(\/.*)?$/i,
    (_, cat: string, rest?: string) => `/${cat.toLowerCase()}${rest || ""}`
  );

  if (isLegacyLocale || targetPath !== pathname) {
    const redirectUrl = new URL(req.url);
    redirectUrl.pathname = targetPath;
    const response = NextResponse.redirect(redirectUrl, 308);
    if (normalizedSegment === "ar") {
      response.cookies.set("bht_language", "ar", { path: "/", maxAge: 31536000, sameSite: "lax" });
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|webp|avif|svg|ico|txt|xml|pdf|woff2)$).*)"],
};
