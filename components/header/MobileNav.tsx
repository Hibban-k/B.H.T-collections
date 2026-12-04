"use client";
import { useRouter } from "next/navigation";
import type { SerializedCategory } from "@/lib/repositories/category.repository";

import React, { useState, useEffect, useRef } from "react";
import Link from "@/components/common/StoreLink";
import Image from "next/image";
import {
  X,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Bed,
  Luggage,
  Footprints,
  LayoutGrid,
} from "lucide-react";
import { SECONDARY_NAV_ITEMS } from "@/data/navigationData";
import { useLanguage } from "@/context/LanguageContext";
import { LanguageSwitcher } from "./LanguageSwitcher";

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
}

interface MobileCategoryItem {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  href: string;
  circleClass: string;
  icon: "bed" | "luggage" | "footprints" | "grid";
  subcategories: {
    id: string;
    slug: string;
    nameEn: string;
    nameAr: string;
    href: string;
  }[];
  viewAllTextEn: string;
  viewAllTextAr: string;
}

export const MobileNav: React.FC<MobileNavProps> = ({ isOpen, onClose }) => {
  const { language, isRTL } = useLanguage();
  const router = useRouter();
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [categories, setCategories] = useState<MobileCategoryItem[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ArrowIcon = isRTL ? ChevronLeft : ChevronRight;

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = searchQuery.trim().slice(0, 120);
    if (!trimmed) return;

    debounceRef.current = setTimeout(() => {
      onClose();
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    }, 350);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [searchQuery, isOpen, onClose, router]);

  useEffect(() => {
    let isMounted = true;
    const loadCategories = async () => {
      try {
        const res = await fetch("/api/store/categories");
        if (res.ok) {
          const data = await res.json();
          const allCats: SerializedCategory[] = data.categories || [];

          const topCats = allCats.filter((c) => !c.parentId && !c.parentSlug);
          const mapped: MobileCategoryItem[] = topCats.map((cat) => {
            const catId = String(cat._id);
            const normSlug = (cat.slug || "").toLowerCase();

            const subs = allCats
              .filter((c) => {
                const pId = c.parentId ? String(c.parentId) : "";
                const pSlug = (c.parentSlug || "").toLowerCase();
                return (pId && pId === catId) || (pSlug && pSlug === normSlug);
              })
              .map((s) => ({
                id: s._id || s.slug,
                slug: s.slug,
                nameEn: s.name,
                nameAr: s.name,
                href: `/${normSlug}?subcategory=${s.slug}`,
              }));

            let icon: "bed" | "luggage" | "footprints" | "grid" = "grid";
            let circleClass = "bg-neutral-800 text-white";

            if (normSlug.includes("bed") || normSlug.includes("blanket")) {
              icon = "bed";
              circleClass = "bg-bht-red text-white";
            } else if (normSlug.includes("travel") || normSlug.includes("bag") || normSlug.includes("trolly")) {
              icon = "luggage";
              circleClass = "bg-bht-blue text-white";
            } else if (normSlug.includes("foot") || normSlug.includes("shoe")) {
              icon = "footprints";
              circleClass = "bg-bht-green text-white";
            }

            return {
              id: catId,
              slug: normSlug,
              nameEn: cat.name,
              nameAr: cat.name,
              href: `/${normSlug}`,
              circleClass,
              icon,
              subcategories: subs,
              viewAllTextEn: `View All ${cat.name}`,
              viewAllTextAr: `عرض كل ${cat.name}`,
            };
          });

          if (isMounted) {
            setCategories(mapped);
          }
        }
      } catch (e) {
        console.error("Failed to load mobile nav categories:", e);
      }
    };

    if (isOpen) {
      loadCategories();
    }

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleCategory = (id: string) => {
    setExpandedCategory(expandedCategory === id ? null : id);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = searchQuery.trim().slice(0, 120);
    if (trimmed) {
      onClose();
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    }
  };

  const renderIcon = (type: "bed" | "luggage" | "footprints" | "grid") => {
    switch (type) {
      case "bed":
        return <Bed className="w-4 h-4" />;
      case "luggage":
        return <Luggage className="w-4 h-4" />;
      case "footprints":
        return <Footprints className="w-4 h-4" />;
      default:
        return <LayoutGrid className="w-4 h-4" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 md:hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bht-mobile-drawer w-[85vw] max-w-[380px] h-full bg-white flex flex-col shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#F0F0F0]">
          <div className="flex items-center gap-2.5">
            <div className="relative w-16 h-16 sm:w-18 sm:h-18 shrink-0">
              <Image
                src="/logo/logo.png"
                alt="Blanket House Trading LLC Logo"
                fill sizes="72px"
                className="object-contain"
              />
            </div>
            <div className="flex flex-col text-start min-w-0">
              <span className="text-[11px] font-bold text-bht-red font-arabic leading-tight whitespace-nowrap">
                بيت البطانيات للتجارة ذ.م.م
              </span>
              <span className="text-xs xs:text-sm font-extrabold text-bht-charcoal leading-tight whitespace-nowrap">
                Blanket House Trading LLC
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-bht-charcoal hover:bg-bht-offwhite rounded-full transition-colors"
              aria-label="Close menu"
            >
              <X className="w-5 h-5 stroke-[2]" />
            </button>
          </div>
        </div>

        {/* Search Input inside Side Navigation */}
        <div className="p-4 border-b border-[#F0F0F0] bg-white">
          <form onSubmit={handleSearch} className="relative group">
            <Search className="w-4 h-4 text-neutral-400 group-focus-within:text-bht-charcoal absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
            <input
              type="text"
              maxLength={120}
              aria-label={language === "ar" ? "البحث عن المنتجات" : "Search products"}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === "ar"
                  ? "ابحث عن المنتجات، المفروشات، حقائب السفر، الأحذية..."
                  : "Search products, bedding, travel luggage, footwear..."
              }
              className="w-full bg-[#F5F6F7] hover:bg-[#EFEFEF] focus:bg-white text-xs text-bht-charcoal rounded-full ps-10 pe-9 py-2.5 border border-[#E2E4E8] focus:border-bht-charcoal focus:ring-2 focus:ring-black/5 focus:outline-none transition-all placeholder:text-neutral-400 shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 p-1 rounded-full transition-colors"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        </div>

        {/* Product Categories (Accordions from Real DB) */}
        {categories.length > 0 && (
          <div className="p-4 space-y-2 border-b border-[#F0F0F0]">
            <span className="text-[11px] font-bold text-[#888888] uppercase tracking-wider block mb-2">
              {language === "ar" ? "أقسام المنتجات" : "Product Categories"}
            </span>

            {categories.map((category) => {
              const isExpanded = expandedCategory === category.id;

              return (
                <div
                  key={category.id}
                  className="border border-[#EFEFEF] rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleCategory(category.id)}
                    className="w-full flex items-center justify-between p-3 bg-white hover:bg-bht-offwhite transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs ${category.circleClass}`}
                      >
                        {renderIcon(category.icon)}
                      </div>
                      <span className="text-sm font-bold text-bht-charcoal capitalize">
                        {language === "ar" ? category.nameAr : category.nameEn}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-[#888888] transition-transform duration-200 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {isExpanded && (
                    <div className="bg-[#FAFAFA] px-4 py-3 border-t border-[#EFEFEF] space-y-2">
                      {category.subcategories.length > 0 ? (
                        category.subcategories.map((sub) => (
                          <Link
                            key={sub.id}
                            href={sub.href}
                            onClick={onClose}
                            className="flex items-center justify-between py-1 text-xs text-[#555555] hover:text-bht-charcoal font-medium capitalize"
                          >
                            <span>
                              {language === "ar" ? sub.nameAr : sub.nameEn}
                            </span>
                            <ArrowIcon className="w-3 h-3 text-[#AAAAAA]" />
                          </Link>
                        ))
                      ) : (
                        <p className="text-xs text-neutral-400 italic py-1">
                          {language === "ar" ? "لا توجد أقسام فرعية" : "No subcategories"}
                        </p>
                      )}
                      <div className="pt-2 border-t border-[#EEEEEE]">
                        <Link
                          href={category.href}
                          onClick={onClose}
                          className="flex items-center gap-1 text-xs font-bold text-bht-red capitalize"
                        >
                          <span>
                            {language === "ar"
                              ? category.viewAllTextAr
                              : category.viewAllTextEn}
                          </span>
                          <ArrowIcon className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Secondary Navigation Links */}
        <div className="p-4 space-y-1 border-b border-[#F0F0F0]">
          <span className="text-[11px] font-bold text-[#888888] uppercase tracking-wider block mb-2">
            {language === "ar" ? "الصفحات الرئيسية" : "Main Navigation"}
          </span>
          {SECONDARY_NAV_ITEMS.map((item) => {
            const isBrands = item.id === "brands";
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onClose}
                className={`flex items-center justify-between py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  isBrands
                    ? "bg-bht-red text-white hover:bg-bht-red-hover shadow-xs"
                    : "text-bht-charcoal hover:bg-bht-offwhite"
                }`}
              >
                <span>{language === "ar" ? item.nameAr : item.nameEn}</span>
                <ArrowIcon
                  className={`w-3.5 h-3.5 ${
                    isBrands ? "text-white" : "text-[#AAAAAA]"
                  }`}
                />
              </Link>
            );
          })}
        </div>

        {/* Footer info & Language switcher */}
        <div className="p-4 mt-auto bg-[#FBFBFB] flex items-center justify-between">
          <span className="text-xs text-[#666666]">
            {language === "ar" ? "اللغة:" : "Language:"}
          </span>
          <LanguageSwitcher />
        </div>
      </div>
    </div>
  );
};
