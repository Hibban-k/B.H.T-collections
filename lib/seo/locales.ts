export type StoreLanguage = "en" | "ar";
export const MARKETS = {
  ae: { en: "United Arab Emirates", ar: "الإمارات العربية المتحدة", contactId: "uae" },
  sa: { en: "Saudi Arabia", ar: "المملكة العربية السعودية", contactId: "saudi" },
  qa: { en: "Qatar", ar: "قطر", contactId: "qatar" },
  kw: { en: "Kuwait", ar: "الكويت", contactId: "kuwait" },
  bh: { en: "Bahrain", ar: "البحرين", contactId: "bahrain" },
  om: { en: "Oman", ar: "عُمان", contactId: "oman" },
} as const;
export type StoreMarket = keyof typeof MARKETS;

export function isStoreMarket(value: string): value is StoreMarket {
  return Object.hasOwn(MARKETS, value);
}

/** Only root-domain routes are active; GCC country codes and /en remain defined for legacy 308 redirects and contact locations. */
export function parseStoreLocale(value: string) {
  const code = value.toLowerCase();
  if (code === "en") return { locale: "en", market: null, hreflang: "en" };
  return null;
}

export function marketAlternates(path: string): Record<string, string> {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return {
    en: cleanPath,
    "x-default": cleanPath,
  };
}
