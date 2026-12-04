"use client";

import { Globe, Clock } from "lucide-react";

export default function RegionsComingSoonPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B131F] flex items-center gap-2">
          <Globe className="w-6 h-6 text-[#D4AF37]" />
          Regional Marketplaces
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Dedicated regional storefronts and localized market settings.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center max-w-2xl">
        <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-4">
          <Clock className="w-6 h-6" />
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-800 mb-3">
          Coming Soon
        </span>
        <h2 className="text-lg font-bold text-[#0B131F] mb-2">
          Regional Storefront Configuration Paused
        </h2>
        <p className="text-sm text-[#64748B] leading-relaxed">
          All storefront traffic is currently consolidated onto the canonical{" "}
          <code className="px-1.5 py-0.5 bg-slate-100 rounded text-[#0B131F] font-mono text-xs">/en</code>{" "}
          experience to prevent duplicate-content indexing issues. Existing region records remain preserved in the database for future localized launches.
        </p>
      </div>
    </div>
  );
}
