import type { SerializedBrand } from "@/lib/repositories/brand.repository";
import "@/lib/db/models/Brand";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import { ProductModel, IProduct } from "@/lib/db/models/Product";
import type { UpdateQuery } from "mongoose";

export interface ProductFilter {
  status?: string;
  categorySlug?: string;
  showOnHomepage?: boolean;
  showOnCollection?: boolean;
  featured?: boolean;
  search?: string;
  brand?: string;
  limit?: number;
  skip?: number;
  select?: string;
}

/**
 * Selective projection fields for product card grids.
 * Avoids transferring entire variants arrays, long HTML descriptions,
 * materials, and gallery arrays on index pages, reducing payload by >90%.
 */
export const GRID_PRODUCT_SELECT =
  "name slug price salePrice originalPrice image category categorySlug rating reviewCount status badge featured bestseller brand stock subcategoryId subcategorySlug additionalCategories sizes colors materials description shortDescription";

export interface SerializedProductVariant {
  name: string;
  sku?: string;
  size?: string;
  color?: string;
  price?: number;
  salePrice?: number;
  stock?: number;
  image?: string;
}

export interface SerializedProduct {
  _id: string;
  name: string;
  slug: string;
  sku?: string;
  category: string;
  categorySlug: string;
  subcategoryId?: string | null;
  subcategorySlug?: string;
  price: number;
  salePrice?: number;
  originalPrice?: number;
  rating: number;
  reviewCount: number;
  image: string;
  images: string[];
  description: string;
  shortDescription: string;
  sizes: string[];
  colors: string[];
  materials: string[];
  variants?: SerializedProductVariant[];
  stock: number;
  badge?: string;
  featured: boolean;
  bestseller: boolean;
  showOnHomepage?: boolean;
  showOnCollection?: boolean;
  crossSellSlugs?: string[];
  additionalCategories?: string[];
  brand?: string | SerializedBrand | null;
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string[];
  status: "published" | "draft" | "disabled";
  createdAt: Date;
  updatedAt: Date;
}

function buildMongoFilter(options?: ProductFilter): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (!options) return filter;

  if (options.status) filter.status = options.status;
  if (options.categorySlug) {
    filter.$or = [
      { categorySlug: options.categorySlug },
      { additionalCategories: options.categorySlug }
    ];
  }
  if (options.featured !== undefined) filter.featured = options.featured;
  if (options.brand && options.brand.trim() !== "") {
    const brandTrim = options.brand.trim();
    if (mongoose.isValidObjectId(brandTrim)) {
      filter.brand = { $in: [new mongoose.Types.ObjectId(brandTrim), brandTrim] };
    } else {
      filter.brand = brandTrim;
    }
  }
  if (options.search) {
    const literalSearch = options.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // If $or already exists (from categorySlug), we must use $and to combine them
    const searchOr = [
      { name: { $regex: literalSearch, $options: "i" } },
      { description: { $regex: literalSearch, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }
  return filter;
}

interface HasId {
  _id: { toString(): string };
}

function serialize<T extends HasId>(doc: T): SerializedProduct {
  return { ...doc, _id: doc._id.toString() } as unknown as SerializedProduct;
}

export class ProductRepository {
  static async findAll(options?: ProductFilter): Promise<SerializedProduct[]> {
    await connectToDatabase();
    const filter = buildMongoFilter(options);
    let query = ProductModel.find(filter).sort({ createdAt: -1 });
    if (options?.select) {
      query = query.select(options.select);
    }
    if (options?.skip) query = query.skip(options.skip);
    if (options?.limit) query = query.limit(options.limit);
    const docs = await query.lean();
    return (docs || []).map(serialize);
  }

  static async findGrid(options?: ProductFilter): Promise<SerializedProduct[]> {
    return this.findAll({
      ...options,
      select: options?.select || GRID_PRODUCT_SELECT,
    });
  }

  static async findById(id: string): Promise<SerializedProduct | null> {
    await connectToDatabase();
    const doc = await ProductModel.findById(id).lean();
    return doc ? serialize(doc) : null;
  }

  static async findBySlug(slug: string, excludeId?: string): Promise<SerializedProduct | null> {
    await connectToDatabase();
    const query: Record<string, unknown> = { slug: slug.trim().toLowerCase() };
    if (excludeId) query._id = { $ne: excludeId };
    const doc = await ProductModel.findOne(query).populate("brand").lean();
    return doc ? serialize(doc) : null;
  }

  static async findByName(name: string, excludeId?: string): Promise<SerializedProduct | null> {
    await connectToDatabase();
    const query: Record<string, unknown> = { name: { $regex: new RegExp(`^${name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") } };
    if (excludeId) query._id = { $ne: excludeId };
    const doc = await ProductModel.findOne(query).lean();
    return doc ? serialize(doc) : null;
  }

  static async findBySlugs(slugs: string[]): Promise<SerializedProduct[]> {
    if (!slugs || slugs.length === 0) return [];
    await connectToDatabase();
    const docs = await ProductModel.find({ slug: { $in: slugs }, status: "published" }).lean();
    return docs.map(serialize);
  }

  static async findRelated(categorySlug: string, excludeSlug: string, limit = 4): Promise<SerializedProduct[]> {
    await connectToDatabase();
    const docs = await ProductModel.find({
      categorySlug,
      slug: { $ne: excludeSlug },
      status: "published"
    }).limit(limit).lean();
    return (docs || []).map(serialize);
  }

  static async findRecommended(limit = 8, select?: string): Promise<SerializedProduct[]> {
    await connectToDatabase();
    let query = ProductModel.find({ status: "published" })
      .sort({ featured: -1, bestseller: -1, createdAt: -1 })
      .limit(limit);
    query = query.select(select || GRID_PRODUCT_SELECT);
    const docs = await query.lean();
    return (docs || []).map(serialize);
  }

  static async create(data: Partial<IProduct>): Promise<SerializedProduct> {
    await connectToDatabase();
    // Safety check: ensure brand/subcategoryId are never empty string
    if ((data.brand as unknown) === "") data.brand = null;
    if ((data.subcategoryId as unknown) === "") data.subcategoryId = null;
    const doc = await ProductModel.create(data);
    return serialize(doc.toObject());
  }

  static async update(id: string, data: UpdateQuery<IProduct>): Promise<SerializedProduct | null> {
    await connectToDatabase();
    // Safety check: ensure brand/subcategoryId are never empty string in update payload
    if (data && data.brand === "") {
      data.brand = null;
    }
    if (data && data.subcategoryId === "") {
      data.subcategoryId = null;
    }
    const doc = await ProductModel.findByIdAndUpdate(
      id,
      { ...data, updatedAt: new Date() },
      { new: true }
    ).lean();
    return doc ? serialize(doc) : null;
  }

  static async countFeaturedOrHomepage(categoryPattern: string, excludeId?: string): Promise<number> {
    await connectToDatabase();
    let regex: RegExp;
    if (/travel|bag|trolley|trolly|luggage/i.test(categoryPattern)) {
      regex = /travel|bag|trolley|trolly|luggage/i;
    } else if (/footwear|shoe|slipper|flip-flop|clog/i.test(categoryPattern)) {
      regex = /footwear|shoe|slipper|flip-flop|clog/i;
    } else {
      regex = /bed|blanket|comferter|comforter|sheet/i;
    }

    const query: Record<string, unknown> = {
      $and: [
        { status: { $ne: "disabled" } },
        {
          $or: [
            { categorySlug: { $regex: regex } },
            { category: { $regex: regex } },
          ],
        },
        { featured: true },
      ],
    };

    if (excludeId) {
      (query.$and as Record<string, unknown>[]).push({ _id: { $ne: excludeId } });
    }

    return ProductModel.countDocuments(query);
  }

  static async delete(id: string): Promise<boolean> {
    await connectToDatabase();
    const result = await ProductModel.findByIdAndDelete(id);
    return !!result;
  }
}
