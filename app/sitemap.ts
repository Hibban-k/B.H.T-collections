import type { MetadataRoute } from "next";
import { getAbsoluteUrl, getProductPath } from "@/lib/seo/urls";
import { ProductService } from "@/lib/services/product.service";
import { BrandService } from "@/lib/services/brand.service";
import { CategoryService } from "@/lib/services/category.service";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, brands, categories] = await Promise.all([
    ProductService.getProducts({ status: "published", select: "slug categorySlug category updatedAt" }),
    BrandService.getBrands(),
    CategoryService.getCategories(),
  ]);

  const entries: MetadataRoute.Sitemap = [];
  const add = (path: string, updatedAt?: string | Date) =>
    entries.push({
      url: getAbsoluteUrl(path),
      ...(updatedAt ? { lastModified: new Date(updatedAt) } : {}),
    });

  for (const path of ["/", "/about", "/brands", "/contact", "/privacy", "/terms", "/refund-policy"]) {
    add(path);
  }

  const slugs = new Set([
    "bedding",
    "travel-bags",
    "footwear",
    ...categories.filter((c) => c.status === "active").map((c) => c.slug),
  ]);
  for (const slug of slugs) {
    const category = categories.find((c) => c.slug === slug);
    if (category?.status !== "disabled") {
      add("/" + encodeURIComponent(slug), category?.updatedAt);
    }
  }

  for (const brand of brands) {
    if (brand.isActive && brand.slug) {
      add("/brands/" + encodeURIComponent(brand.slug), brand.updatedAt);
    }
  }

  for (const product of products) {
    if (product.slug) {
      add(getProductPath(product), product.updatedAt);
    }
  }

  return [...new Map(entries.map((entry) => [entry.url, entry])).values()];
}
