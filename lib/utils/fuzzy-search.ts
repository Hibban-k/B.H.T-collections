/**
 * Lightweight fuzzy text matching utilities for product search.
 * Handles common typing mistakes: missing, extra, substituted, and transposed characters.
 */

export interface FuzzySearchableProduct {
  _id: string;
  name: string;
  slug: string;
  category?: string;
  categorySlug?: string;
  subcategorySlug?: string;
  description?: string;
  shortDescription?: string;
  featured?: boolean;
  bestseller?: boolean;
}

export interface FuzzyMatchResult<T extends FuzzySearchableProduct> {
  products: T[];
  suggestedQuery: string | null;
}

/**
 * Computes Optimal String Alignment (restricted Damerau-Levenshtein) distance.
 * Treats single-character insertions, deletions, substitutions, and adjacent transpositions as cost 1.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () => new Array<number>(lenB + 1).fill(0));

  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let min = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        min = Math.min(min, dp[i - 2][j - 2] + 1); // transposition
      }
      dp[i][j] = min;
    }
  }

  return dp[lenA][lenB];
}

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[-_/]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeSearchText(text: string): string[] {
  const normalized = normalizeSearchText(text);
  if (!normalized) return [];
  return normalized.split(" ").filter((token) => token.length >= 2);
}

interface TokenMatch {
  score: number;
  matchedToken: string;
}

function scoreTokenPair(queryToken: string, candidateToken: string): number {
  if (queryToken === candidateToken) return 1.0;

  // Prefix / containment for longer tokens
  if (queryToken.length >= 3 && candidateToken.startsWith(queryToken)) {
    return 0.9;
  }
  if (candidateToken.length >= 4 && queryToken.startsWith(candidateToken)) {
    return 0.85;
  }

  const maxLen = Math.max(queryToken.length, candidateToken.length);
  if (Math.abs(queryToken.length - candidateToken.length) > 2) {
    return 0;
  }

  const distance = damerauLevenshtein(queryToken, candidateToken);
  const maxAllowedDistance = maxLen <= 4 ? 1 : 2;
  if (distance > maxAllowedDistance) {
    return 0;
  }

  const similarity = 1 - distance / maxLen;
  return similarity >= 0.65 ? similarity : 0;
}

function bestTokenMatch(queryToken: string, candidateTokens: string[]): TokenMatch | null {
  let bestScore = 0;
  let bestToken = "";

  for (const candidate of candidateTokens) {
    const score = scoreTokenPair(queryToken, candidate);
    if (score > bestScore) {
      bestScore = score;
      bestToken = candidate;
    }
  }

  return bestScore > 0 ? { score: bestScore, matchedToken: bestToken } : null;
}

/**
 * Ranks candidate products against a query using fuzzy token similarity
 * and space-collapsed matching (e.g. "bedsheet" -> "bed sheet").
 */
export function fuzzyMatchProducts<T extends FuzzySearchableProduct>(
  query: string,
  candidates: T[]
): FuzzyMatchResult<T> {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return { products: [], suggestedQuery: null };
  }

  const queryTokens = tokenizeSearchText(normalizedQuery);
  const collapsedQuery = normalizedQuery.replace(/\s+/g, "");

  const scored: Array<{
    product: T;
    score: number;
    correctedTokens: string[];
  }> = [];

  for (const product of candidates) {
    const primaryText = [product.name, product.category, product.categorySlug, product.subcategorySlug]
      .filter(Boolean)
      .join(" ");
    const secondaryText = [product.shortDescription, product.description]
      .filter(Boolean)
      .join(" ");

    const primaryTokens = tokenizeSearchText(primaryText);
    const secondaryTokens = tokenizeSearchText(secondaryText);

    // Space-collapsed substring match (e.g., "bedsheet" matching "Bed Sheet")
    const collapsedPrimary = normalizeSearchText(primaryText).replace(/\s+/g, "");
    if (collapsedQuery.length >= 4 && collapsedPrimary.includes(collapsedQuery)) {
      scored.push({
        product,
        score: 0.96,
        correctedTokens: [normalizeSearchText(product.name)],
      });
      continue;
    }

    if (queryTokens.length === 0) continue;

    let totalScore = 0;
    let matchedCount = 0;
    const correctedTokens: string[] = [];

    for (const qToken of queryTokens) {
      const primaryMatch = bestTokenMatch(qToken, primaryTokens);
      const secondaryMatch = bestTokenMatch(qToken, secondaryTokens);

      const primaryScore = primaryMatch ? primaryMatch.score : 0;
      const secondaryScore = secondaryMatch ? secondaryMatch.score * 0.8 : 0;

      if (primaryScore >= secondaryScore && primaryMatch) {
        totalScore += primaryScore;
        matchedCount += 1;
        correctedTokens.push(primaryMatch.matchedToken);
      } else if (secondaryMatch && secondaryScore > 0) {
        totalScore += secondaryScore;
        matchedCount += 1;
        correctedTokens.push(secondaryMatch.matchedToken);
      } else {
        correctedTokens.push(qToken);
      }
    }

    // Require all tokens for 1-2 word queries, or at least half for 3+ word queries
    const minRequiredMatches = queryTokens.length <= 2 ? queryTokens.length : Math.ceil(queryTokens.length * 0.6);
    if (matchedCount >= minRequiredMatches) {
      const avgScore = totalScore / queryTokens.length;
      if (avgScore >= 0.65) {
        scored.push({
          product,
          score: avgScore,
          correctedTokens,
        });
      }
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.03) return b.score - a.score;
    const featDiff = Number(Boolean(b.product.featured)) - Number(Boolean(a.product.featured));
    if (featDiff !== 0) return featDiff;
    return Number(Boolean(b.product.bestseller)) - Number(Boolean(a.product.bestseller));
  });

  if (scored.length === 0) {
    return { products: [], suggestedQuery: null };
  }

  const topSuggestion = scored[0].correctedTokens.join(" ");
  const suggestedQuery =
    topSuggestion && topSuggestion !== normalizedQuery ? topSuggestion : null;

  return {
    products: scored.map((entry) => entry.product),
    suggestedQuery,
  };
}
