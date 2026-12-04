import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Navbar } from "@/components/header/Navbar";
import { Footer } from "@/components/footer/Footer";
import { SearchForm } from "@/components/search/SearchForm";
import { ProductService } from "@/lib/services/product.service";
import type { SerializedProduct } from "@/lib/repositories/product.repository";
import { constructMetadata } from "@/lib/seo/metadata";
import { getProductPath } from "@/lib/seo/urls";

type SearchProps = {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
};

const PAGE_SIZE = 24;

export const metadata: Metadata = {
  ...constructMetadata({
    title: "Search Products | BHT Collections",
    description: "Search blankets, bedding, travel luggage, and footwear at Blanket House Trading LLC.",
    path: "/search",
    noIndex: true,
  }),
  robots: { index: false, follow: true },
};

function SearchProductCard({ product }: { product: SerializedProduct }) {
  return (
    <Link
      href={getProductPath(product)}
      className="group bg-white rounded-2xl border border-[#E8E8E8] overflow-hidden shadow-sm hover:shadow-lg transition-shadow"
    >
      <div className="relative aspect-square bg-[#F7F7F7]">
        <Image
          src={product.image || "/logo/logo.png"}
          alt={product.name}
          fill
          sizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, 25vw"
          className="object-cover"
        />
      </div>
      <div className="p-4">
        <h2 className="font-bold text-sm line-clamp-2 mb-2">{product.name}</h2>
        <p className="font-bold">AED {product.salePrice ?? product.price}</p>
        <p className="text-xs mt-2 text-bht-slate">
          {product.stock > 0 ? "In stock" : "Out of stock"}
        </p>
      </div>
    </Link>
  );
}

export default async function SearchPage({ searchParams }: SearchProps) {
  const search = await searchParams;
  const query = typeof search.q === "string" ? search.q.trim().slice(0, 120) : "";
  const requestedPage = typeof search.page === "string" ? Number(search.page) : 1;
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 100) : 1;

  let products: SerializedProduct[] = [];
  let relatedProducts: SerializedProduct[] = [];
  let usedFuzzy = false;
  let suggestedQuery: string | null = null;
  let failed = false;

  if (query) {
    try {
      const result = await ProductService.searchProducts({
        query,
        skip: (page - 1) * PAGE_SIZE,
        limit: PAGE_SIZE + 1,
        select: "name slug categorySlug price salePrice originalPrice image stock",
      });
      products = result.products;
      usedFuzzy = result.usedFuzzy;
      suggestedQuery = result.suggestedQuery;
      relatedProducts = result.relatedProducts;
    } catch (error) {
      console.error("Product search failed", error);
      failed = true;
    }
  }

  const hasNext = products.length > PAGE_SIZE && page < 100;
  const pageHref = (number: number) => `/search?${new URLSearchParams({ q: query, page: String(number) })}`;

  return (
    <>
      <Navbar />
      <main className="bht-section min-h-[60vh] bg-[#FAF8F5] py-12 sm:py-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-bht-charcoal mb-6">Search products</h1>
          <SearchForm initialQuery={query} />
          {query && !failed && products.length > 0 && (
            usedFuzzy ? (
              <p className="mb-6 text-bht-slate">
                No exact matches for <bdi>{query}</bdi>. Showing closest matches
                {suggestedQuery ? (
                  <>
                    {" "}for{" "}
                    <Link
                      href={`/search?${new URLSearchParams({ q: suggestedQuery })}`}
                      className="font-semibold text-bht-charcoal underline underline-offset-4"
                    >
                      <bdi>{suggestedQuery}</bdi>
                    </Link>
                  </>
                ) : null}
                .
              </p>
            ) : (
              <p className="mb-6 text-bht-slate">
                Results for: <bdi>{query}</bdi>
              </p>
            )
          )}
          {failed ? (
            <p role="alert">Results could not be loaded. Please try again.</p>
          ) : !query ? (
            <p>Enter a product name or description to search.</p>
          ) : products.length === 0 ? (
            <div className="space-y-10">
              <p className="text-bht-slate">
                {relatedProducts.length > 0
                  ? `No exact or similar products matched "${query}".`
                  : "No matching products on this page. Try another search or return to the previous page."}
              </p>
              {relatedProducts.length > 0 && (
                <section aria-labelledby="related-recommendations-heading">
                  <h2
                    id="related-recommendations-heading"
                    className="text-xl font-bold text-bht-charcoal mb-4"
                  >
                    Related &amp; Recommended Products
                  </h2>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                    {relatedProducts.map((product) => (
                      <SearchProductCard key={product._id} product={product} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {products.slice(0, PAGE_SIZE).map((product) => (
                <SearchProductCard key={product._id} product={product} />
              ))}
            </div>
          )}
          {query && !failed && (page > 1 || hasNext) && (
            <nav aria-label="Search result pages" className="flex gap-6 mt-8">
              {page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}
              <span>Page {page}</span>
              {hasNext && <Link href={pageHref(page + 1)}>Next</Link>}
            </nav>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
