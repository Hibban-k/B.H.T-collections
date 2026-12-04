import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page Not Found | BHT Collections",
  robots: { index: false, follow: false },
};

export default function RootNotFound() {
  return (
    <div className="bht-storefront min-h-screen flex flex-col items-center justify-center bg-white text-bht-charcoal px-4 py-20 text-center antialiased">
      <span className="text-xs font-bold tracking-widest uppercase text-bht-red mb-3">
        404 Error
      </span>
      <h1 className="text-3xl md:text-5xl font-serif font-medium text-bht-charcoal mb-4">
        Page Not Found
      </h1>
      <p className="text-bht-slate max-w-md mx-auto mb-8 text-sm md:text-base">
        The page you are looking for does not exist or has been permanently removed.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center justify-center px-6 py-3 bg-bht-red hover:bg-bht-red-hover text-white text-xs font-bold uppercase tracking-wider rounded-md transition-colors shadow-sm"
        >
          Return to Homepage
        </Link>
        <Link
          href="/bedding"
          className="inline-flex items-center justify-center px-6 py-3 border border-neutral-300 hover:border-bht-charcoal text-bht-charcoal text-xs font-bold uppercase tracking-wider rounded-md transition-colors"
        >
          Browse Collections
        </Link>
      </div>
    </div>
  );
}
