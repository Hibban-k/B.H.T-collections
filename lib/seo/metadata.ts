import type { Metadata } from "next";
import { getAbsoluteUrl } from "./urls";

export interface MetadataInput {
  title?: string;
  description?: string;
  image?: string;
  path?: string;
  noIndex?: boolean;
  languages?: Record<string, string>;
  keywords?: string[];
}

export function constructMetadata({
  title = "Blanket House Trading L.L.C. | Premium Home Textiles Dubai",
  description = "Wholesale & retail supplier of premium Korean blankets, bed linen, comforters, and hotel textiles in Dubai & across GCC.",
  image = "/logo/logo.png",
  path = "",
  noIndex = false,
  languages,
  keywords,
}: MetadataInput = {}): Metadata {
  const resolvedTitle = title.trim() || "Blanket House Trading L.L.C. | Premium Home Textiles Dubai";
  const resolvedDescription =
    description.trim() ||
    "Wholesale & retail supplier of premium Korean blankets, bed linen, comforters, and hotel textiles in Dubai & across GCC.";
  const resolvedImage = getAbsoluteUrl(image && image.trim() ? image.trim() : "/logo/logo.png");
  const url = getAbsoluteUrl(path);

  return {
    title: { absolute: resolvedTitle },
    description: resolvedDescription,
    keywords,
    metadataBase: new URL(getAbsoluteUrl("")),
    openGraph: {
      title: resolvedTitle,
      description: resolvedDescription,
      url,
      images: [{ url: resolvedImage, alt: resolvedTitle }],
      type: "website",
      siteName: "B.H.T. Collections",
    },
    twitter: {
      card: "summary_large_image",
      title: resolvedTitle,
      description: resolvedDescription,
      images: [resolvedImage],
    },
    alternates: {
      canonical: url,
      ...(languages ? { languages } : {}),
    },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}
