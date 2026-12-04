import type { Metadata } from "next";
import type { SerializedBrand } from "@/lib/repositories/brand.repository";
import type { SerializedCategory } from "@/lib/repositories/category.repository";
import type { SerializedProduct } from "@/lib/repositories/product.repository";
import { constructMetadata } from "@/lib/seo/metadata";
import { generateOrganizationSchema, serializeJsonLd } from "@/lib/seo/schema";
import { Navbar } from "@/components/header/Navbar";
import { AnnouncementTicker } from "@/components/ticker/AnnouncementTicker";
import { HeroCarousel } from "@/components/hero/HeroCarousel";
import { ShopByCategory } from "@/components/category-showcase/ShopByCategory";
import { buildShowcaseCategories } from "@/components/category-showcase/showcaseUtils";
import { FeaturedProducts } from "@/components/featured-products/FeaturedProducts";
import { WhyChooseUs } from "@/components/why-choose-us/WhyChooseUs";
import { OurCustomers } from "@/components/customers/OurCustomers";
import { Testimonials } from "@/components/testimonials/Testimonials";
import { RegionalPresence } from "@/components/regional-presence/RegionalPresence";
import { Footer } from "@/components/footer/Footer";
import { CategoryService } from "@/lib/services/category.service";
import { BrandService } from "@/lib/services/brand.service";
import { ProductService } from "@/lib/services/product.service";
import { HERO_SLIDES, HeroSlide } from "@/data/heroData";

export const revalidate = 3600;

export const metadata: Metadata = constructMetadata({
  path: "/",
  title: "BHT Collections | Bedding, Footwear & Travel Bags",
  description:
    "Explore bedding, blankets, footwear and travel bags from Blanket House Trading LLC in Dubai. Contact us for retail and wholesale inquiries.",
});

export default async function HomePage() {
  let categories: SerializedCategory[] = [];
  let brands: SerializedBrand[] = [];
  let featuredProducts: SerializedProduct[] = [];

  try {
    const [fetchedCategories, fetchedBrands, fetchedFeatured] = await Promise.all([
      CategoryService.getCategories(),
      BrandService.getBrands(),
      ProductService.getGridProducts({ status: "published", featured: true }),
    ]);
    categories = fetchedCategories;
    brands = fetchedBrands;

    const categoryCounts: Record<string, number> = {};
    featuredProducts = fetchedFeatured.filter((p) => {
      const cat = `${p.category || ""} ${p.categorySlug || ""}`.toLowerCase();
      let main = "bedding";
      if (
        cat.includes("travel") ||
        cat.includes("bag") ||
        cat.includes("trolley") ||
        cat.includes("trolly") ||
        cat.includes("luggage")
      ) {
        main = "travel-bags";
      } else if (
        cat.includes("footwear") ||
        cat.includes("shoe") ||
        cat.includes("slipper") ||
        cat.includes("flip-flop") ||
        cat.includes("clog")
      ) {
        main = "footwear";
      }
      categoryCounts[main] = (categoryCounts[main] || 0) + 1;
      return categoryCounts[main] <= 4;
    });
  } catch (error) {
    console.error("HomePage: Failed to load categories, brands, and featured products for SSR", error);
  }

  const heroSlides: HeroSlide[] = HERO_SLIDES.map((slide) => {
    const matched = categories.find((c) => {
      const cSlug = (c.slug || "").toLowerCase();
      const cName = (c.name || "").toLowerCase();
      const dest = slide.destination.toLowerCase();
      const slideCat = slide.category.toLowerCase();

      return (
        dest.includes(cSlug) ||
        slideCat.includes(cName) ||
        (slideCat === "blankets" && (cSlug === "bedding" || cSlug === "blankets" || cName === "bedding")) ||
        (slideCat === "trolleys" &&
          (cSlug === "travel-bags" || cSlug === "trolly" || cSlug === "trolleys" || cName === "travel bags")) ||
        (slideCat === "footwear" && (cSlug === "footwear" || cName === "footwear"))
      );
    });

    if (matched && matched.image && matched.image.trim()) {
      return {
        ...slide,
        image: matched.image,
      };
    }
    return slide;
  });

  const showcaseCategories = buildShowcaseCategories(categories, brands);

  return (
    <div className="flex flex-col min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(generateOrganizationSchema()) }}
      />
      <Navbar />

      <main className="flex-1">
        <HeroCarousel slides={heroSlides} />
        <AnnouncementTicker />
        <ShopByCategory initialCategories={showcaseCategories} />
        <FeaturedProducts
          initialProducts={JSON.parse(JSON.stringify(featuredProducts))}
          initialBrands={JSON.parse(JSON.stringify(brands))}
        />
        <WhyChooseUs />
        <OurCustomers />
        <Testimonials />
        <RegionalPresence />
      </main>

      <Footer />
    </div>
  );
}
