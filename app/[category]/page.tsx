import { constructMetadata } from "@/lib/seo/metadata";
import { plainText } from "@/lib/seo/product";
import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { CollectionPageView } from "@/components/collection/CollectionPageView";
import { CategoryService } from "@/lib/services/category.service";
import { ProductService } from "@/lib/services/product.service";
import { BrandService } from "@/lib/services/brand.service";

export const revalidate = 3600;

interface CategoryPageProps {
  params: Promise<{
    category: string;
  }>;
  searchParams?: Promise<{
    subcategory?: string;
    sub?: string;
    variation?: string;
    color?: string;
    size?: string;
    brand?: string;
  }>;
}

const RESERVED_STATIC_SLUGS = new Set([
  "about",
  "search",
  "brands",
  "brand",
  "contact",
  "privacy",
  "refund-policy",
  "terms",
  "collections",
  "admin",
  "api",
  "products",
]);

const DEFAULT_MAIN_CATEGORIES = ["bedding", "travel-bags", "footwear"];

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { category: rawCategory } = await params;
  const slug = rawCategory.replace(/^(?:c=)+/i, "").toLowerCase();

  if (RESERVED_STATIC_SLUGS.has(slug)) {
    notFound();
  }

  const dbCat = await CategoryService.getCategoryBySlug(slug).catch(() => null);

  if ((!dbCat && !DEFAULT_MAIN_CATEGORIES.includes(slug)) || dbCat?.status === "disabled") {
    notFound();
  }

  const displayName = dbCat?.name ? plainText(dbCat.name) : slug;
  const title =
    plainText(dbCat?.metaTitle) ||
    `${displayName.toUpperCase()} Collection | BHT Collections — Blanket House Trading LLC`;
  const description =
    plainText(dbCat?.metaDescription || dbCat?.description) ||
    `Explore our ${displayName} collection at BHT Collections — Blanket House Trading LLC in Dubai.`;

  return constructMetadata({
    title,
    description,
    image: dbCat?.image,
    path: `/${slug}`,
  });
}

export default async function DynamicCategoryPage({ params, searchParams }: CategoryPageProps) {
  const { category: rawCategory } = await params;
  const slug = rawCategory.replace(/^c=/, "").toLowerCase();

  if (RESERVED_STATIC_SLUGS.has(slug)) {
    notFound();
  }

  const categories = await CategoryService.getCategories().catch(() => []);
  const matchedCat = categories.find((c) => c.slug.toLowerCase() === slug);
  const isDefaultPillar = DEFAULT_MAIN_CATEGORIES.includes(slug);

  if ((!matchedCat && !isDefaultPillar) || matchedCat?.status === "disabled") {
    notFound();
  }

  const [products, brands] = await Promise.all([
    ProductService.getGridProducts({ status: "published" }).catch(() => []),
    BrandService.getBrands().catch(() => []),
  ]);

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  if (rawCategory !== slug) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(resolvedSearchParams || {})) {
      if (value !== undefined) query.set(key, value);
    }
    permanentRedirect(`/${slug}${query.size ? `?${query}` : ""}`);
  }

  let mainCategorySlug = slug;
  let activeSub = resolvedSearchParams?.subcategory || resolvedSearchParams?.sub || "all";

  if (matchedCat && (matchedCat.parentId || matchedCat.parentSlug)) {
    const parent = categories.find(
      (c) =>
        (matchedCat.parentId && String(c._id) === String(matchedCat.parentId)) ||
        (matchedCat.parentSlug && c.slug.toLowerCase() === matchedCat.parentSlug.toLowerCase())
    );
    if (parent) {
      mainCategorySlug = parent.slug;
      activeSub = matchedCat.slug;
    }
  }

  return (
    <CollectionPageView
      initialCategory={mainCategorySlug}
      initialSubcategory={activeSub}
      initialVariation={resolvedSearchParams?.variation || resolvedSearchParams?.color || resolvedSearchParams?.size}
      initialBrand={resolvedSearchParams?.brand}
      dbCategories={JSON.parse(JSON.stringify(categories))}
      dbProducts={JSON.parse(JSON.stringify(products))}
      dbBrands={JSON.parse(JSON.stringify(brands))}
    />
  );
}
