import { constructMetadata, type MetadataInput } from "./metadata";

/** Consolidated single-canonical metadata for root-domain routes without locale prefixes or regional hreflang variants. */
export async function constructRegionalMetadata(input: MetadataInput & { productName?: string }) {
  return constructMetadata(input);
}
