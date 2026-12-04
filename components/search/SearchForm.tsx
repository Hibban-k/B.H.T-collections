"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface SearchFormProps {
  initialQuery: string;
}

const SEARCH_DEBOUNCE_MS = 350;

export function SearchForm({ initialQuery }: SearchFormProps) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    setValue(initialQuery);
  }

  useEffect(() => {
    const trimmed = value.trim().slice(0, 120);
    if (!trimmed || trimmed === initialQuery.trim()) {
      return;
    }

    debounceRef.current = setTimeout(() => {
      router.replace(`/search?q=${encodeURIComponent(trimmed)}`);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [value, initialQuery, router]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = value.trim().slice(0, 120);
    if (!trimmed) return;
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <form
      action="/search"
      method="get"
      role="search"
      onSubmit={handleSubmit}
      className="flex gap-3 max-w-2xl mb-8"
    >
      <label htmlFor="product-search" className="sr-only">
        Product name or description
      </label>
      <input
        id="product-search"
        name="q"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={120}
        type="search"
        placeholder="Search for a product..."
        className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-4 py-3"
      />
      <button type="submit" className="rounded-xl bg-bht-charcoal text-white px-6 py-3 font-semibold">
        Search
      </button>
    </form>
  );
}
