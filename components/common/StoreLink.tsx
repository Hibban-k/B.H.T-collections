"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

function normalizeHref(href: string): string {
  return href.replace(/^\/collections(?=\/|\?|#|$)/, "/bedding");
}

/** Render root-relative storefront links directly without locale prefixing. */
export default function StoreLink({ href, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} href={typeof href === "string" ? normalizeHref(href) : href} />;
}
