import { cache } from "react";
import { generateProductSeo, productSlug } from "@/lib/seo/product";
import mongoose from "mongoose";
import {
  ProductRepository,
  ProductFilter,
  SerializedProduct,
  GRID_PRODUCT_SELECT,
} from "@/lib/repositories/product.repository";
import { BrandRepository } from "@/lib/repositories/brand.repository";

export { GRID_PRODUCT_SELECT };
import { cleanImageUrl } from "@/lib/utils/image";
import { fuzzyMatchProducts } from "@/lib/utils/fuzzy-search";
import type { IProduct } from "@/lib/db/models/Product";
import type { IProductVariant } from "@/lib/db/models/Product";

export interface SearchProductsOptions {
  query: string;
  skip?: number;
  limit?: number;
  select?: string;
}

export interface SearchProductsResult {
  products: SerializedProduct[];
  usedFuzzy: boolean;
  suggestedQuery: string | null;
  relatedProducts: SerializedProduct[];
}

export interface CreateProductInput {
  name: string;
  slug?: string;
  sku?: string;
  category?: string;
  categorySlug?: string;
  subcategoryId?: string | null;
  subcategorySlug?: string;
  price: number;
  salePrice?: number;
  originalPrice?: number;
  rating?: number;
  reviewCount?: number;
  brand?: string | null;
  image?: string;
  images?: string[];
  description?: string;
  shortDescription?: string;
  sizes?: string[];
  colors?: string[];
  materials?: string[];
  variants?: IProductVariant[];
  stock?: number;
  badge?: string;
  featured?: boolean;
  bestseller?: boolean;
  showOnHomepage?: boolean;
  showOnCollection?: boolean;
  crossSellSlugs?: string[];
  additionalCategories?: string[];
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string[];
  status?: "published" | "draft" | "disabled";
}

/**
 * Resolves a brand input (ObjectId string, brand slug, or brand name)
 * to a valid mongoose ObjectId or null to prevent CastError: Cast to ObjectId failed for value ""
 */
async function resolveBrandId(val?: string | null): Promise<mongoose.Types.ObjectId | null> {
  if (!val || val === "" || val === "null" || val === "undefined") return null;
  const s = String(val).trim();
  if (mongoose.isValidObjectId(s)) {
    return new mongoose.Types.ObjectId(s);
  }
  try {
    const bySlug = await BrandRepository.findBySlug(s);
    if (bySlug && mongoose.isValidObjectId(bySlug._id)) {
      return new mongoose.Types.ObjectId(bySlug._id);
    }
    const byName = await BrandRepository.findByName(s);
    if (byName && mongoose.isValidObjectId(byName._id)) {
      return new mongoose.Types.ObjectId(byName._id);
    }
  } catch {
    // ignore lookup error and fallback to null
  }
  return null;
}

/**
 * Resolves category/subcategoryId to a valid ObjectId or null
 */
function resolveCategoryId(val?: string | null): mongoose.Types.ObjectId | null {
  if (!val || val === "" || val === "null" || val === "undefined") return null;
  const s = String(val).trim();
  if (mongoose.isValidObjectId(s)) {
    return new mongoose.Types.ObjectId(s);
  }
  return null;
}

export const getPublishedProduct = cache(async (slug: string) => {
  const product = await ProductRepository.findBySlug(slug);
  return product?.status === "published" ? product : null;
});

export class ProductService {
  static async getProducts(options?: ProductFilter): Promise<SerializedProduct[]> {
    return ProductRepository.findAll(options);
  }

  /**
   * Retrieves products using selective projection for catalog card grids.
   * Strips out heavy variants, full descriptions, materials, and keywords.
   */
  static async getGridProducts(options?: ProductFilter): Promise<SerializedProduct[]> {
    return ProductRepository.findGrid(options);
  }

  /**
   * Searches published products with exact regex first, falling back to
   * lightweight fuzzy similarity matching for misspellings, and finally
   * returning recommended published products when no match exists.
   */
  static async searchProducts(options: SearchProductsOptions): Promise<SearchProductsResult> {
    const query = options.query.trim().slice(0, 120);
    const skip = Math.max(0, options.skip ?? 0);
    const limit = Math.max(1, options.limit ?? 25);

    if (!query) {
      return { products: [], usedFuzzy: false, suggestedQuery: null, relatedProducts: [] };
    }

    const exact = await ProductRepository.findGrid({
      status: "published",
      search: query,
      skip,
      limit,
      select: options.select,
    });

    if (exact.length > 0) {
      return { products: exact, usedFuzzy: false, suggestedQuery: null, relatedProducts: [] };
    }

    // If paginating past the end of exact results, don't swap to fuzzy/related fallback
    if (skip > 0) {
      const anyExact = await ProductRepository.findGrid({
        status: "published",
        search: query,
        skip: 0,
        limit: 1,
        select: "_id",
      });
      if (anyExact.length > 0) {
        return { products: [], usedFuzzy: false, suggestedQuery: null, relatedProducts: [] };
      }
    }

    const candidates = await ProductRepository.findGrid({
      status: "published",
      limit: 300,
      select: GRID_PRODUCT_SELECT,
    });

    const fuzzy = fuzzyMatchProducts(query, candidates);
    if (fuzzy.products.length > 0) {
      return {
        products: fuzzy.products.slice(skip, skip + limit),
        usedFuzzy: true,
        suggestedQuery: fuzzy.suggestedQuery,
        relatedProducts: [],
      };
    }

    const relatedProducts = await ProductRepository.findRecommended(8, options.select);
    return {
      products: [],
      usedFuzzy: false,
      suggestedQuery: null,
      relatedProducts,
    };
  }

  static async getProductBySlug(slug: string): Promise<SerializedProduct | null> {
    return ProductRepository.findBySlug(slug);
  }

  static async getProductsBySlugs(slugs: string[]): Promise<SerializedProduct[]> {
    return ProductRepository.findBySlugs(slugs);
  }

  static async getRelatedProducts(categorySlug: string, excludeSlug: string, limit = 4) {
    return ProductRepository.findRelated(categorySlug, excludeSlug, limit);
  }

  static async getProductById(id: string): Promise<SerializedProduct | null> {
    return ProductRepository.findById(id);
  }

  static async createProduct(input: CreateProductInput): Promise<SerializedProduct> {
    const trimmedName = input.name.trim();
    const existingName = await ProductRepository.findByName(trimmedName);
    if (existingName) {
      throw new Error(`Product with name "${trimmedName}" already exists.`);
    }

    const slug = productSlug(input.slug || trimmedName);
    if (!slug) throw new Error("Product requires a valid URL slug");

    const existingSlug = await ProductRepository.findBySlug(slug);
    if (existingSlug) {
      throw new Error(`Product with slug "${slug}" already exists.`);
    }

    const shouldBeOnHomepage = Boolean(input.featured);
    if (shouldBeOnHomepage) {
      const catCheck = input.categorySlug || input.category || "bedding";
      const count = await ProductRepository.countFeaturedOrHomepage(catCheck);
      if (count >= 4) {
        throw new Error(
          `A maximum of 4 products in main category "${input.category || catCheck}" can be featured/shown on the home screen. More than 4 is restricted.`
        );
      }
    }

    const cleanImg = cleanImageUrl(input.image);
    const cleanImgs =
      input.images && input.images.length > 0
        ? input.images.map(cleanImageUrl)
        : [cleanImg];

    const resolvedBrand = await resolveBrandId(input.brand);
    const resolvedSubcat = resolveCategoryId(input.subcategoryId);

    const seo = generateProductSeo({ ...input, name: trimmedName });
    const productData: Partial<IProduct> = {
      name: trimmedName,
      slug,
      sku: input.sku ? input.sku.trim().toUpperCase() : undefined,
      category: input.category || "Blankets",
      categorySlug: input.categorySlug || "blankets",
      subcategoryId: resolvedSubcat ?? null,
      subcategorySlug: input.subcategorySlug || "",
      price: Number(input.price) || 0,
      salePrice: input.salePrice ? Number(input.salePrice) : undefined,
      originalPrice: input.originalPrice ? Number(input.originalPrice) : undefined,
      rating: input.rating || 5.0,
      reviewCount: input.reviewCount || 1,
      brand: resolvedBrand ?? null,
      image: cleanImg,
      images: cleanImgs,
      description: input.description || "",
      shortDescription:
        seo.shortDescription,
      sizes: input.sizes || ["Standard"],
      colors: input.colors || ["Classic"],
      materials: input.materials || ["100% Premium Material"],
      variants: input.variants || [],
      stock: input.stock !== undefined ? Number(input.stock) : 50,
      badge: input.badge || undefined,
      featured: Boolean(input.featured),
      bestseller: Boolean(input.bestseller),
      crossSellSlugs: Array.isArray(input.crossSellSlugs) ? input.crossSellSlugs : [],
      additionalCategories: input.additionalCategories || [],
      metaTitle: seo.metaTitle,
      metaDescription: seo.metaDescription,
      keywords: seo.keywords,
      status: input.status || "published",
    };

    return ProductRepository.create(productData);
  }

  static async updateProduct(id: string, updates: Partial<CreateProductInput>): Promise<SerializedProduct | null> {
    const current = await ProductRepository.findById(id);
    if (!current) return null;
    if (updates.slug !== undefined) {
      updates = { ...updates, slug: productSlug(updates.slug) };
      if (!updates.slug) throw new Error("Product requires a valid URL slug");
    }
    if (updates.name) {
      const existingName = await ProductRepository.findByName(updates.name.trim(), id);
      if (existingName) {
        throw new Error(`Product with name "${updates.name.trim()}" already exists.`);
      }
    }
    if (updates.slug) {
      const existingSlug = await ProductRepository.findBySlug(updates.slug.trim().toLowerCase(), id);
      if (existingSlug) {
        throw new Error(`Product with slug "${updates.slug.trim().toLowerCase()}" already exists.`);
      }
    }

    if (updates.featured === true) {
      const existingProduct = await ProductRepository.findById(id);
      const catCheck = updates.categorySlug || updates.category || existingProduct?.categorySlug || existingProduct?.category || "bedding";
      const count = await ProductRepository.countFeaturedOrHomepage(catCheck, id);
      if (count >= 4) {
        throw new Error(
          `A maximum of 4 products in main category "${updates.category || existingProduct?.category || catCheck}" can be featured/shown on the home screen. More than 4 is restricted.`
        );
      }
    }

    const sanitized: Partial<IProduct> = { ...(updates as Partial<IProduct>) };
    if (sanitized.name) sanitized.name = sanitized.name.trim();
    if (sanitized.slug) sanitized.slug = sanitized.slug.trim().toLowerCase();
    if (sanitized.image) {
      sanitized.image = cleanImageUrl(sanitized.image);
    }
    if (Array.isArray(sanitized.images)) {
      sanitized.images = sanitized.images.map(cleanImageUrl);
      if (!sanitized.image && sanitized.images.length > 0) {
        sanitized.image = sanitized.images[0];
      }
    }

    // Safely resolve brand to ObjectId or null (never empty string)
    if ("brand" in updates) {
      const resolvedBrand = await resolveBrandId(updates.brand);
      sanitized.brand = resolvedBrand ?? null;
    }

    // Safely resolve subcategoryId to ObjectId or null (never empty string)
    if ("subcategoryId" in updates) {
      const resolvedSubcat = resolveCategoryId(updates.subcategoryId);
      sanitized.subcategoryId = resolvedSubcat ?? null;
    }

    if (Array.isArray(updates.crossSellSlugs)) sanitized.crossSellSlugs = updates.crossSellSlugs;

    // Refresh generated values when their source changes, preserve deliberate overrides.
    const previous = generateProductSeo({ name: current.name, description: current.description });
    const merged = { ...current, ...updates };
    for (const key of ["metaTitle", "metaDescription", "shortDescription"] as const) {
      if (!merged[key] || merged[key] === previous[key]) merged[key] = "";
    }
    if (JSON.stringify(merged.keywords) === JSON.stringify(previous.keywords)) merged.keywords = [];
    Object.assign(sanitized, generateProductSeo(merged));
    return ProductRepository.update(id, sanitized);
  }

  static async deleteProduct(id: string): Promise<boolean> {
    return ProductRepository.delete(id);
  }
}
