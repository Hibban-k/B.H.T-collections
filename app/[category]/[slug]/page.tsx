import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetailView } from "@/components/product/ProductDetailView";
import { CategoryService } from "@/lib/services/category.service";
import { ProductService, getPublishedProduct } from "@/lib/services/product.service";
import { constructMetadata } from "@/lib/seo/metadata";
import { getProductPath } from "@/lib/seo/urls";
import { generateProductSeo } from "@/lib/seo/product";
import { generateProductSchema, generateBreadcrumbSchema, serializeJsonLd } from "@/lib/seo/schema";

export const revalidate = 3600;

type Props = { params: Promise<{ category: string; slug: string }> };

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

function normalizeSlug(value?: string | null): string {
  return (value || "")
    .replace(/^(?:c=)+/i, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function resolveCategoryAndProduct(rawCategory: string, slug: string) {
  const catSlug = rawCategory.replace(/^c=/i, "").toLowerCase();
  if (RESERVED_STATIC_SLUGS.has(catSlug)) {
    notFound();
  }

  // 1. Verify [category] matches an active category (or default main category) BEFORE querying products.
  const categories = await CategoryService.getCategories().catch(() => []);
  const matchedCat = categories.find((c) => c.slug.toLowerCase() === catSlug);
  const isDefaultPillar = DEFAULT_MAIN_CATEGORIES.includes(catSlug);

  if ((!matchedCat && !isDefaultPillar) || matchedCat?.status === "disabled") {
    notFound();
  }

  // 2. Search for published product in THAT matched category only; return 404 on mismatch.
  const product = await getPublishedProduct(slug);
  if (!product) {
    notFound();
  }

  const prodCatSlug = (product.categorySlug || "").replace(/^(?:c=)+/i, "").toLowerCase();
  const prodCatNorm = normalizeSlug(product.category);
  const prodSubSlug = (product.subcategorySlug || "").toLowerCase();
  const parentSlug = matchedCat?.parentSlug?.toLowerCase();
  const childSlugs = new Set(
    categories
      .filter(
        (c) =>
          c.parentSlug?.toLowerCase() === catSlug ||
          (matchedCat && c.parentId && String(c.parentId) === String(matchedCat._id))
      )
      .map((c) => c.slug.toLowerCase())
  );

  const matchesCategory =
    prodCatSlug === catSlug ||
    prodCatNorm === catSlug ||
    (prodSubSlug !== "" && prodSubSlug === catSlug) ||
    childSlugs.has(prodCatSlug) ||
    (parentSlug ? prodCatSlug === parentSlug || prodCatNorm === parentSlug : false);

  if (!matchesCategory) {
    notFound();
  }

  return { catSlug, product };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, slug } = await params;
  const { product } = await resolveCategoryAndProduct(category, slug);
  const seo = generateProductSeo(product);
  return constructMetadata({
    title: seo.metaTitle,
    description: seo.metaDescription,
    keywords: seo.keywords,
    image: product.image || product.images?.[0],
    path: getProductPath(product),
  });
}

export default async function ProductPage({ params }: Props) {
  const { category, slug } = await params;
  const { catSlug, product } = await resolveCategoryAndProduct(category, slug);

  const [crossSellProducts, relatedProducts] = await Promise.all([
    ProductService.getProductsBySlugs(product.crossSellSlugs || []).catch(() => []),
    ProductService.getRelatedProducts(product.categorySlug, product.slug, 4).catch(() => []),
  ]);

  const productPath = getProductPath(product);
  const categoryPath = "/" + encodeURIComponent((product.categorySlug || catSlug).replace(/^(?:c=)+/i, "").toLowerCase());
  const schemas = [
    generateProductSchema(product),
    generateBreadcrumbSchema([
      { name: "Home", path: "/" },
      { name: product.category, path: categoryPath },
      { name: product.name, path: productPath },
    ]),
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(schemas) }} />
      <ProductDetailView
        product={JSON.parse(JSON.stringify(product))}
        crossSellProducts={JSON.parse(JSON.stringify(crossSellProducts))}
        relatedProducts={JSON.parse(JSON.stringify(relatedProducts))}
        brand={JSON.parse(JSON.stringify(product.brand || null))}
      />
    </>
  );
}
