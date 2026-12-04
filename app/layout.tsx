import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/context/LanguageContext";
import { FloatingWhatsApp } from "@/components/common/FloatingWhatsApp";
import { ScrollReveals } from "@/components/common/ScrollReveals";
import { getAbsoluteUrl } from "@/lib/seo/urls";

export const metadata: Metadata = {
  metadataBase: new URL(getAbsoluteUrl("")),
  title: {
    default: "BHT Collections | Blanket House Trading L.L.C.",
    template: "%s | BHT Collections",
  },
  description:
    "Wholesale & retail supplier of premium Korean blankets, bed linen, comforters, footwear, and travel bags in Dubai & across the GCC.",
};

/* eslint-disable @next/next/no-page-custom-font -- Global stylesheet in the App Router root, shared by every page. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700;800;900&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
        />
      </head>
      <body className="bht-storefront min-h-screen flex flex-col bg-white text-bht-charcoal antialiased">
        <LanguageProvider>
          {children}
          <ScrollReveals />
          <FloatingWhatsApp />
        </LanguageProvider>
      </body>
    </html>
  );
}
