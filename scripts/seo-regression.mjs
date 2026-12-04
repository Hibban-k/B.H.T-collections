// Run with node --test scripts/seo-regression.mjs. No database/network writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testState = { language: 'en', regions: [{ code: 'ae', name: 'United Arab Emirates', isActive: true }, { code: 'sa', name: 'Saudi Arabia', isActive: true }] };
function load(file, mocks = {}, cache = new Map()) {
  const filename = path.resolve(root, file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiledModule = { exports: {} };
  cache.set(filename, compiledModule);
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const localRequire = id => {
    if (id in mocks) return mocks[id];
    if (id === 'next/headers') return { cookies: async () => ({ get: () => ({ value: testState.language }) }), headers: async () => new Headers() };
    if (id === '@/lib/services/region.service') return { RegionService: {
      getRegions: async () => testState.regions,
      getRegionByCode: async code => testState.regions.find(region => region.code === code) || null,
    } };
    if (id.startsWith('.') || id.startsWith('@/')) {
      const target = id.startsWith('@/') ? path.join(root, id.slice(2)) : path.resolve(path.dirname(filename), id);
      const resolved = ['.ts', '.tsx', ''].map(ext => target + ext).find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      return load(resolved || (target + '.ts'), mocks, cache);
    }
    return require(id);
  };
  new Function('require', 'module', 'exports', js)(localRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}
const urls = load('lib/seo/urls.ts');
const seo = load('lib/seo/product.ts');
const schema = load('lib/seo/schema.ts');
const metadata = load('lib/seo/metadata.ts');

test('real Auth.js redirects missing/invalid/expired admin sessions without login loops', async () => {
  // Next's extensionless imports are resolved by its bundler in production.
  // Resolve those same installed modules for this standalone Node integration test.
  const nextModules = Object.fromEntries(['next/server', 'next/headers', 'next/navigation']
    .map(id => [id, pathToFileURL(require.resolve(id)).href]));
  const hook = registerHooks({ resolve(specifier, context, nextResolve) {
    return nextModules[specifier] ? { url: nextModules[specifier], shortCircuit: true } : nextResolve(specifier, context);
  } });
  const savedEnv = { AUTH_URL: process.env.AUTH_URL, NEXTAUTH_URL: process.env.NEXTAUTH_URL };
  try {
    delete process.env.AUTH_URL;
    delete process.env.NEXTAUTH_URL;
    const NextAuth = require('next-auth').default;
    const { encode } = require('@auth/core/jwt');
    const { NextRequest } = require('next/server');
    const { authConfig } = load('lib/auth/auth.config.ts', {
      '@/lib/db/mongodb': { connectToDatabase: () => { throw new Error('Session checks must not query the database'); } },
      '@/lib/db/models/User': { UserModel: {} },
    });
    const secret = 'regression-test-secret-not-a-production-credential';
    const { auth } = NextAuth({ ...authConfig, secret, trustHost: true, providers: [], logger: { error: () => {} } });
    const proxy = load('proxy.ts', { '@/lib/auth/auth': { auth } }).default;
    const origin = 'https://www.example.com';
    const request = (path, cookie = '') => new NextRequest(origin + path, { headers: { cookie } });
    const cookieName = '__Secure-authjs.session-token';
    const token = { sub: 'test-admin', id: 'test-admin', email: 'admin@example.test', name: 'Test Admin', role: 'admin' };
    const valid = await encode({ token, secret, salt: cookieName, maxAge: 3600 });
    const expired = await encode({ token, secret, salt: cookieName, maxAge: -3600 });
    for (const cookie of ['', `${cookieName}=invalid-token`, `${cookieName}=${expired}`]) {
      for (const path of ['/admin', '/admin/products', '/admin/orders?status=Pending']) {
        const response = await proxy(request(path, cookie));
        assert.equal(response.status, 307);
        const destination = new URL(response.headers.get('location'));
        assert.equal(destination.pathname, '/admin/login');
        assert.equal(destination.searchParams.get('callbackUrl'), origin + path);
      }
      const login = await proxy(request('/admin/login', cookie));
      assert.equal(login.headers.get('location'), null);
      assert.equal(login.headers.get('x-middleware-next'), '1');
    }
    const authenticated = await proxy(request('/admin/products', `${cookieName}=${valid}`));
    assert.equal(authenticated.headers.get('x-middleware-next'), '1');
    assert.equal(authenticated.headers.get('location'), null);
    const login = await proxy(request('/admin/login', `${cookieName}=${valid}`));
    assert.equal(new URL(login.headers.get('location')).pathname, '/admin');
    assert.equal((await proxy(request('/api/admin/products'))).headers.get('location'), null);
  } finally {
    hook.deregister();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('only consolidated /en locale is routable while GCC market codes remain recognized for redirects', () => {
  const locales = load('lib/seo/locales.ts');
  for (const code of ['ae', 'sa', 'qa', 'kw', 'bh', 'om']) {
    assert.equal(locales.isStoreMarket(code), true);
    assert.equal(locales.parseStoreLocale(code), null);
  }
  assert.deepEqual(locales.parseStoreLocale('en'), { locale: 'en', market: null, hreflang: 'en' });
  for (const code of ['ar', 'en-sa', 'ar-sa', 'us', 'constructor']) assert.equal(locales.parseStoreLocale(code), null);
});

test('consolidated metadata omits regional hreflang duplicates and preserves AED product schema', async () => {
  const { constructRegionalMetadata } = load('lib/seo/regional-metadata.ts');
  const result = await constructRegionalMetadata({ path: '/bedding', title: 'Bedding' });
  assert.equal(result.title.absolute, 'Bedding');
  assert.equal(result.alternates.canonical, 'https://www.example.com/bedding');
  assert.equal(result.alternates.languages, undefined);
  const product = schema.generateProductSchema({ name: 'Blanket', slug: 'blue', image: '/a.png', categorySlug: 'bedding', price: 10 });
  assert.equal(product.offers.url, 'https://www.example.com/bedding/blue');
  assert.equal(product.offers.priceCurrency, 'AED');
  assert.equal(product.offers.price, 10);
});

test('language switching updates document and cookie client-side without locale URL navigation', () => {
  const React = require('react');
  const { LanguageProvider } = load('context/LanguageContext.tsx', {
    react: { ...React, useSyncExternalStore: (_sub, snap) => snap(), useEffect: () => {} },
  });
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  try {
    globalThis.window = { location: { pathname: '/bedding', search: '?brand=test', hash: '#products' }, dispatchEvent: () => {} };
    globalThis.document = { documentElement: {}, cookie: '' };
    const provider = LanguageProvider({ initialLanguage: 'en', children: null });
    provider.props.value.setLanguage('ar');
    assert.equal(globalThis.window.location.pathname, '/bedding');
    assert.equal(globalThis.window.location.search, '?brand=test');
    assert.match(globalThis.document.cookie, /bht_language=ar/);
    assert.equal(globalThis.document.documentElement.dir, 'rtl');
  } finally {
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
  }
});

test('search renders bounded published results, fuzzy/related fallbacks, root links, pagination and safe empty/error states', async () => {
  const { renderToStaticMarkup } = require('react-dom/server');
  const { createElement } = require('react');
  let calls = [];
  let fail = false;
  let mode = 'exact';
  const route = load('app/search/page.tsx', {
    '@/components/header/Navbar': { Navbar: () => null },
    '@/components/footer/Footer': { Footer: () => null },
    '@/components/search/SearchForm': { SearchForm: ({ initialQuery }) => createElement('form', { role: 'search', 'data-query': initialQuery }) },
    'next/image': ({ src, alt }) => createElement('img', { src, alt }),
    'next/link': ({ href, children }) => createElement('a', { href }, children),
    '@/lib/services/product.service': { ProductService: { searchProducts: async options => {
      calls.push(options);
      if (fail) throw new Error('Test connection failure');
      if (mode === 'empty') return { products: [], usedFuzzy: false, suggestedQuery: null, relatedProducts: [] };
      if (mode === 'fuzzy') {
        return {
          products: [{ _id: 'f1', name: 'Korean Blanket', slug: 'korean-blanket', categorySlug: 'bedding', image: '/a.jpg', price: 99, salePrice: 0, stock: 5 }],
          usedFuzzy: true,
          suggestedQuery: 'korean blanket',
          relatedProducts: [],
        };
      }
      if (mode === 'related') {
        return {
          products: [],
          usedFuzzy: false,
          suggestedQuery: null,
          relatedProducts: [{ _id: 'r1', name: 'Recommended Blanket', slug: 'recommended-blanket', categorySlug: 'bedding', image: '/r.jpg', price: 50, salePrice: 0, stock: 3 }],
        };
      }
      return {
        products: Array.from({ length: 25 }, (_, i) => ({ _id: String(i), name: `Blanket ${i}`, slug: `blanket-${i}`, categorySlug: 'bedding', image: '/a.jpg', price: 10, salePrice: 0, stock: 1 })),
        usedFuzzy: false,
        suggestedQuery: null,
        relatedProducts: [],
      };
    } } },
  });
  const props = (q, page = '1') => ({ searchParams: Promise.resolve({ q, page }) });
  let html = renderToStaticMarkup(await route.default(props('  blanket  ', '2')));
  assert.equal(calls[0].query, 'blanket');
  assert.equal(calls[0].limit, 25);
  assert.equal(calls[0].skip, 24);
  assert.match(html, /\/bedding\/blanket-0/);
  assert.doesNotMatch(html, /blanket-24/);
  assert.match(html, /page=3/);
  const meta = route.metadata;
  assert.equal(meta.robots.index, false);
  assert.equal(meta.robots.follow, true);
  assert.match(meta.alternates.canonical, /\/search$/);

  mode = 'fuzzy';
  html = renderToStaticMarkup(await route.default(props('blnket')));
  assert.match(html, /No exact matches for/);
  assert.match(html, /korean blanket/);
  assert.match(html, /\/bedding\/korean-blanket/);

  mode = 'related';
  html = renderToStaticMarkup(await route.default(props('xyznonexistent')));
  assert.match(html, /Related &amp; Recommended Products/);
  assert.match(html, /\/bedding\/recommended-blanket/);

  mode = 'exact';
  testState.language = 'en';
  calls = [];
  await route.default(props('   '));
  await route.default(props(['one', 'two']));
  assert.equal(calls.length, 0);
  await route.default(props('a'.repeat(200), '-3'));
  assert.equal(calls[0].query.length, 120);
  assert.equal(calls[0].skip, 0);
  await route.default(props('x', '99999999'));
  assert.equal(calls[1].skip, 99 * 24);
  mode = 'empty';
  html = renderToStaticMarkup(await route.default(props('<script>alert(1)</script>')));
  assert.match(html, /No matching products/);
  assert.doesNotMatch(html, /<script>/);
  fail = true;
  const originalError = console.error;
  try {
    console.error = () => {};
    html = renderToStaticMarkup(await route.default(props('blanket')));
  } finally { console.error = originalError; }
  assert.match(html, /Results could not be loaded/);
  assert.doesNotMatch(html, /No matching products/);
});

test('search repository escapes regex characters and preserves published/category filters', async () => {
  let received;
  const query = { sort: () => query, skip: () => query, limit: () => query, select: () => query, lean: async () => [] };
  const { ProductRepository } = load('lib/repositories/product.repository.ts', {
    '@/lib/db/models/Brand': {},
    '@/lib/db/mongodb': { connectToDatabase: async () => {} },
    '@/lib/db/models/Product': { ProductModel: { find: filter => { received = filter; return query; } } },
  });
  await ProductRepository.findGrid({ status: 'published', categorySlug: 'bedding', search: 'a.*(b)' });
  assert.equal(received.status, 'published');
  assert.equal(received.$and[0].$or[0].categorySlug, 'bedding');
  assert.equal(received.$and[1].$or[0].name.$regex, 'a\\.\\*\\(b\\)');
});

test('typed auth wrapper preserves route context and permission/error responses', async () => {
  let session = null;
  const { withAuth } = load('lib/api/helpers.ts', {
    '@/lib/auth/auth': { auth: async () => session },
  });
  const { NextResponse } = require('next/server');
  const request = new Request('https://example.com/api/admin/brands/id');
  const context = { params: Promise.resolve({ id: 'brand-id' }) };
  let called = false;
  const handler = withAuth('brands:write', async (_request, ctx) => {
    called = true;
    return NextResponse.json({ id: (await ctx.params).id });
  });
  assert.equal((await handler(request, context)).status, 401);
  assert.equal(called, false);
  session = { user: { role: 'super_admin' } };
  assert.deepEqual(await (await handler(request, context)).json(), { id: 'brand-id' });
  const duplicate = withAuth('brands:write', async () => { throw { code: 11000, keyPattern: { slug: 1 } }; });
  assert.equal((await duplicate(request, context)).status, 409);
});
process.env.NEXT_PUBLIC_SITE_URL = 'https://example.com';

test('canonical origin and absolute remote images', () => {
  assert.equal(urls.getBaseUrl(), 'https://www.example.com');
  assert.equal(urls.getAbsoluteUrl('/en/about'), 'https://www.example.com/en/about');
  assert.equal(urls.getAbsoluteUrl('https://cdn.example.com/image.jpg'), 'https://cdn.example.com/image.jpg');
});
test('confirmed production default is blankethouse.ae', () => {
  const originalSite = process.env.NEXT_PUBLIC_SITE_URL;
  const originalApp = process.env.NEXT_PUBLIC_APP_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_APP_URL;
  assert.equal(urls.getBaseUrl(), 'https://www.blankethouse.ae');
  assert.equal(urls.getCanonicalRedirect('https://blankethouse.ae/en/about?q=1'), 'https://www.blankethouse.ae/en/about?q=1');
  assert.equal(urls.getCanonicalRedirect('http://www.blankethouse.ae/en/about'), 'https://www.blankethouse.ae/en/about');
  if (originalSite !== undefined) process.env.NEXT_PUBLIC_SITE_URL = originalSite;
  if (originalApp !== undefined) process.env.NEXT_PUBLIC_APP_URL = originalApp;
});
test('apex redirect preserves query and never loops or redirects auth/preview/local', () => {
  assert.equal(urls.getCanonicalRedirect('http://example.com/en/a?q=1'), 'https://www.example.com/en/a?q=1');
  for (const url of ['https://www.example.com/en', 'http://localhost:3000/en', 'https://preview.vercel.app/en', 'https://example.com/api/auth/callback', 'https://example.com/admin']) assert.equal(urls.getCanonicalRedirect(url), null);
});
test('metadata uses explicit market alternatives and existing logo', () => {
  const result = metadata.constructMetadata({ title: 'Contact', path: '/sa/contact', languages: { en: 'https://www.example.com/en/contact', 'en-SA': 'https://www.example.com/sa/contact' } });
  assert.equal(result.alternates.canonical, 'https://www.example.com/sa/contact');
  assert.equal(result.alternates.languages.en, 'https://www.example.com/en/contact');
  assert.equal(result.openGraph.images[0].url, 'https://www.example.com/logo/logo.png');
  assert.equal(result.title.absolute, 'Contact');
});
test('automatic copy extracts facts and preserves overrides', () => {
  const result = seo.generateProductSeo({ name: 'Blue blanket', description: '<p>Size 220 x 240 cm.</p>' });
  assert.match(result.metaDescription, /220 x 240/);
  assert.doesNotMatch(result.metaDescription, /luxury|premium|certified|<p>/i);
  assert.deepEqual(result.keywords, ['Blue blanket']);
  assert.equal(seo.generateProductSeo({ name: 'New', metaTitle: 'Custom' }).metaTitle, 'Custom');
  assert.ok(seo.generateProductSeo({ name: 'Item', description: 'Facts '.repeat(80) }).metaDescription.length <= 160);
  assert.equal(seo.productSlug(' بطانية زرقاء '), 'بطانية-زرقاء');
});
test('schema has canonical offers, remote images, zero sale prices and no invented ratings', () => {
  const product = { name: 'Blanket', slug: 'blanket', categorySlug: 'bedding', image: 'https://cdn.example.com/a.jpg', price: 10, salePrice: 0, stock: 0, rating: 5, reviewCount: 12 };
  const result = schema.generateProductSchema(product);
  assert.equal(result.offers.url, 'https://www.example.com/bedding/blanket');
  assert.equal(result.offers.price, 0);
  assert.equal(result.image[0], product.image);
  assert.equal(result.aggregateRating, undefined);
  assert.equal(result.brand, undefined);
  assert.equal(result.offers.availability, 'https://schema.org/OutOfStock');
});
test('JSON-LD escapes script injection without corrupting data', () => {
  const input = { name: '</script><script>alert(1)</script>' };
  const output = schema.serializeJsonLd(input);
  assert.ok(!output.includes('<'));
  assert.deepEqual(JSON.parse(output), input);
});
test('product writes generate SEO, refresh derived copy, preserve custom copy and slug', async () => {
  let current = { _id: 'id', name: 'Old blanket', slug: 'old-blanket', description: 'Blue cotton', price: 25, status: 'published' };
  let saved;
  const repository = { findById: async () => current, findByName: async () => null,
    findBySlug: async () => null, create: async data => data,
    update: async (_id, data) => { saved = data; return { ...current, ...data }; } };
  const { ProductService, getPublishedProduct } = load('lib/services/product.service.ts', {
    '@/lib/repositories/product.repository': { ProductRepository: repository },
    '@/lib/repositories/brand.repository': { BrandRepository: {} },
    react: { cache: fn => fn },
  });
  const created = await ProductService.createProduct({ name: 'Blue blanket', description: 'Cotton', price: 25, image: '/a.jpg' });
  assert.equal(created.slug, 'blue-blanket');
  assert.match(created.metaTitle, /Blue blanket/);
  current = { ...current, ...seo.generateProductSeo(current) };
  await ProductService.updateProduct('id', { name: 'New blanket', description: 'Red cotton' });
  assert.match(saved.metaTitle, /New blanket/);
  assert.match(saved.metaDescription, /Red cotton/);
  assert.equal(saved.slug, undefined);
  current.metaTitle = 'Editor title';
  await ProductService.updateProduct('id', { name: 'Another blanket' });
  assert.equal(saved.metaTitle, 'Editor title');
  repository.findBySlug = async () => ({ ...current, status: 'draft' });
  assert.equal(await getPublishedProduct('old-blanket'), null);
});
test('sitemap outputs root URLs and excludes redirects, inactive records and unpublished products', async () => {
  let filter;
  const sitemap = load('app/sitemap.ts', {
    '@/lib/services/product.service': { ProductService: { getProducts: async options => { filter = options; return [{ slug: 'blue', categorySlug: 'bedding', updatedAt: '2026-11-01' }]; } } },
    '@/lib/services/brand.service': { BrandService: { getBrands: async () => [{ slug: 'active', isActive: true }, { slug: 'hidden', isActive: false }] } },
    '@/lib/services/category.service': { CategoryService: { getCategories: async () => [{ slug: 'disabled', status: 'disabled' }] } },
  }).default;
  const entries = await sitemap();
  assert.equal(filter.status, 'published');
  assert.ok(entries.some(e => e.url.endsWith('/bedding/blue')));
  assert.ok(entries.some(e => e.url.endsWith('/brands/active')));
  assert.ok(entries.some(e => e.url.endsWith('/privacy')));
  assert.ok(entries.every(e => !/collections|hidden|disabled|\/c=|\/(en|ae|sa|qa|kw|bh|om)(\/|$)/.test(e.url)));
  assert.equal(new Set(entries.map(e => e.url)).size, entries.length);
});

test('localized links strip legacy locale prefixes and preserve external links', () => {
  assert.equal(urls.localizePath('/en/about'), '/about');
  assert.equal(urls.localizePath('/collections?q=blue'), '/bedding?q=blue');
  assert.equal(urls.localizePath('/sa/contact'), '/contact');
  assert.equal(urls.localizePath('https://example.org'), 'https://example.org');
});

test('region endpoints reject anonymous requests before accessing the database', async () => {
  const mocks = {
    '@/lib/auth/auth': { auth: async () => null },
    '@/lib/services/region.service': { RegionService: {} },
    'next/cache': { revalidatePath: () => {} },
  };
  for (const file of ['app/api/admin/regions/route.ts', 'app/api/admin/regions/[id]/route.ts']) {
    const route = load(file, mocks);
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      if (route[method]) {
        const response = await route[method](new Request('https://example.com/api/admin/regions'), { params: Promise.resolve({ id: 'unused' }) });
        assert.equal(response.status, 401);
      }
    }
  }
});

test('proxy redirects legacy locale, market, /brand/, and c= routes to canonical root URLs with 308', async () => {
  const { NextRequest } = require('next/server');
  const proxy = load('proxy.ts', {
    '@/lib/auth/auth': { auth: () => { throw new Error('Public routes must not invoke auth'); } },
  }).default;

  const apex = await proxy(new NextRequest('https://example.com/ar/about?q=1'));
  assert.equal(apex.status, 308);
  assert.equal(apex.headers.get('location'), 'https://www.example.com/ar/about?q=1');

  for (const code of ['en', 'ae', 'sa', 'qa', 'kw', 'bh', 'om']) {
    const market = await proxy(new NextRequest(`https://www.example.com/${code}/bedding?q=1`));
    assert.equal(market.status, 308);
    assert.equal(market.headers.get('location'), 'https://www.example.com/bedding?q=1');
    const rootLocale = await proxy(new NextRequest(`https://www.example.com/${code}`));
    assert.equal(rootLocale.status, 308);
    assert.equal(rootLocale.headers.get('location'), 'https://www.example.com/');
  }

  const cPrefix = await proxy(new NextRequest('https://www.example.com/en/c=c=bedding/blue?q=1'));
  assert.equal(cPrefix.status, 308);
  assert.equal(cPrefix.headers.get('location'), 'https://www.example.com/bedding/blue?q=1');

  const legacyBrand = await proxy(new NextRequest('https://www.example.com/brand/royalon'));
  assert.equal(legacyBrand.status, 308);
  assert.equal(legacyBrand.headers.get('location'), 'https://www.example.com/brands/royalon');
  assert.equal(fs.existsSync(path.join(root, 'app/brand')), false);

  const legacyAr = await proxy(new NextRequest('https://www.example.com/ar/about?q=1'));
  assert.equal(legacyAr.status, 308);
  assert.equal(legacyAr.headers.get('location'), 'https://www.example.com/about?q=1');
  assert.match(legacyAr.headers.get('set-cookie'), /bht_language=ar/);

  const rootHome = await proxy(new NextRequest('https://www.example.com/'));
  assert.equal(rootHome.headers.get('location'), null);
  assert.equal(rootHome.headers.get('x-middleware-next'), '1');
});

test('product route enforces strict category-first resolution and 404s missing or mismatched categories without redirecting', async () => {
  const notFoundError = new Error('NEXT_NOT_FOUND');
  let categories = [{ _id: 'cat1', slug: 'bedding', status: 'active' }];
  let product = { name: 'Blue blanket', slug: 'blue', categorySlug: 'bedding', category: 'Bedding', description: 'Cotton', image: '/a.jpg' };
  let productQueries = 0;

  const route = load('app/[category]/[slug]/page.tsx', {
    '@/components/product/ProductDetailView': { ProductDetailView: () => null },
    '@/lib/services/category.service': { CategoryService: { getCategories: async () => categories } },
    '@/lib/services/product.service': {
      getPublishedProduct: async () => { productQueries++; return product; },
      ProductService: { getProductsBySlugs: async () => [], getRelatedProducts: async () => [] },
    },
    'next/navigation': { notFound: () => { throw notFoundError; } },
  });

  const valid = await route.generateMetadata({ params: Promise.resolve({ category: 'bedding', slug: 'blue' }) });
  assert.equal(valid.alternates.canonical, 'https://www.example.com/bedding/blue');
  assert.equal(urls.getProductPath({ categorySlug: 'c=c=bedding', slug: 'blue' }), '/bedding/blue');
  assert.ok(await route.default({ params: Promise.resolve({ category: 'bedding', slug: 'blue' }) }));

  // Missing category must 404 BEFORE querying products
  const beforeMissingCat = productQueries;
  await assert.rejects(route.default({ params: Promise.resolve({ category: 'missing-cat', slug: 'blue' }) }), err => err === notFoundError);
  assert.equal(productQueries, beforeMissingCat);

  // Reserved static slug must 404
  await assert.rejects(route.default({ params: Promise.resolve({ category: 'about', slug: 'blue' }) }), err => err === notFoundError);

  // Category exists (travel-bags) but product belongs to bedding -> must 404 (no cross-category redirect)
  await assert.rejects(route.default({ params: Promise.resolve({ category: 'travel-bags', slug: 'blue' }) }), err => err === notFoundError);

  // Missing product in valid category -> 404
  product = null;
  await assert.rejects(route.generateMetadata({ params: Promise.resolve({ category: 'bedding', slug: 'missing' }) }), err => err === notFoundError);
});

test('all informational pages have unique root self-canonicals and RegionalPresence uses hash links', async () => {
  const mocks = {
    '@/components/about/AboutPageView': {}, '@/components/brands/BrandClientPageView': {},
    '@/components/contact/ContactPageView': {}, '@/components/header/Navbar': {}, '@/components/footer/Footer': {},
  };
  const canonicalUrls = [];
  for (const slug of ['about', 'brands', 'contact', 'privacy', 'terms', 'refund-policy']) {
    const route = load(`app/${slug}/page.tsx`, mocks);
    const result = route.metadata;
    assert.equal(result.alternates.canonical, `https://www.example.com/${slug}`);
    assert.equal(result.alternates.languages, undefined);
    canonicalUrls.push(result.alternates.canonical);
  }
  assert.equal(new Set(canonicalUrls).size, 6);
  const regionalPresenceSource = fs.readFileSync(path.join(root, 'components/regional-presence/RegionalPresence.tsx'), 'utf8');
  assert.doesNotMatch(regionalPresenceSource, /\?region=|\/en\//);
  assert.match(regionalPresenceSource, /\/contact#\$\{id\}/);
});

test('legal pages render English copy and metadata on static root routes', async () => {
  const { renderToStaticMarkup } = require('react-dom/server');
  for (const slug of ['privacy', 'terms', 'refund-policy']) {
    const route = load(`app/${slug}/page.tsx`, {
      '@/components/header/Navbar': { Navbar: () => null },
      '@/components/footer/Footer': { Footer: () => null },
    });
    const html = renderToStaticMarkup(route.default());
    assert.equal((html.match(/<h2/g) || []).length, 5);
    assert.match(html, /href="mailto:info@blankethouse\.ae"/);
    const meta = route.metadata;
    assert.equal(meta.alternates.canonical, `https://www.example.com/${slug}`);
  }
});

test('proxy skips /cgi-sys without redirect hops', async () => {
  const { NextRequest } = require('next/server');
  const proxy = load('proxy.ts', {
    '@/lib/auth/auth': { auth: () => { throw new Error('Unexpected auth'); } },
  }).default;
  for (const path of ['/cgi-sys', '/cgi-sys/', '/cgi-sys/suspendedpage.cgi?ctgItemCd=16953']) {
    const res = await proxy(new NextRequest('https://www.example.com' + path));
    assert.equal(res.headers.get('location'), null);
    assert.equal(res.headers.get('x-middleware-next'), '1');
  }
});

test('category route rejects reserved and missing categories with notFound before querying products', async () => {
  const notFoundError = new Error('NEXT_NOT_FOUND');
  const cat = load('app/[category]/page.tsx', {
    'next/navigation': { notFound: () => { throw notFoundError; } },
    '@/components/collection/CollectionPageView': { CollectionPageView: () => null },
    '@/lib/services/category.service': { CategoryService: { getCategoryBySlug: async () => null, getCategories: async () => [] } },
    '@/lib/services/product.service': { ProductService: { getGridProducts: () => { throw new Error('Must not query products'); } } },
    '@/lib/services/brand.service': { BrandService: { getBrands: async () => [] } },
  });
  await assert.rejects(cat.generateMetadata({ params: Promise.resolve({ category: 'collections' }) }), err => err === notFoundError);
  await assert.rejects(cat.default({ params: Promise.resolve({ category: 'nonexistent-cat' }) }), err => err === notFoundError);
});

test('HTTP and non-WWW blankethouse.ae variants redirect directly to https://www.blankethouse.ae', async () => {
  const { NextRequest } = require('next/server');
  const savedSite = process.env.NEXT_PUBLIC_SITE_URL;
  const savedApp = process.env.NEXT_PUBLIC_APP_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_APP_URL;
  try {
    const freshUrls = load('lib/seo/urls.ts');
    assert.equal(freshUrls.getAbsoluteUrl('http://blankethouse.ae/logo/logo.png'), 'https://www.blankethouse.ae/logo/logo.png');
    assert.equal(freshUrls.getAbsoluteUrl('https://blankethouse.ae/about'), 'https://www.blankethouse.ae/about');
    assert.equal(freshUrls.getAbsoluteUrl('https://res.cloudinary.com/demo/image/upload/sample.jpg'), 'https://res.cloudinary.com/demo/image/upload/sample.jpg');

    const proxy = load('proxy.ts', { '@/lib/auth/auth': { auth: () => { throw new Error('Unexpected auth'); } } }).default;
    for (const variant of [
      'http://blankethouse.ae/about?src=old',
      'http://www.blankethouse.ae/about?src=old',
      'https://blankethouse.ae/about?src=old',
    ]) {
      const res = await proxy(new NextRequest(variant));
      assert.equal(res.status, 308, `Expected single 308 for ${variant}`);
      assert.equal(res.headers.get('location'), 'https://www.blankethouse.ae/about?src=old');
    }
    const preferred = await proxy(new NextRequest('https://www.blankethouse.ae/about'));
    assert.equal(preferred.headers.get('location'), null);
    assert.equal(preferred.headers.get('x-middleware-next'), '1');
  } finally {
    if (savedSite !== undefined) process.env.NEXT_PUBLIC_SITE_URL = savedSite;
    if (savedApp !== undefined) process.env.NEXT_PUBLIC_APP_URL = savedApp;
  }
});

test('root not-found, collection filter URL sync, and retired route removal hold', () => {
  const { renderToStaticMarkup } = require('react-dom/server');
  const notFoundPage = load('app/not-found.tsx', {
    './globals.css': {},
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => require('react').createElement('a', { href, ...props }, children) },
  }).default;
  const html = renderToStaticMarkup(notFoundPage());
  assert.match(html, /href="\/"/);
  assert.match(html, /href="\/bedding"/);

  const collectionSource = fs.readFileSync(path.join(root, 'components/collection/CollectionPageView.tsx'), 'utf8');
  assert.match(collectionSource, /const newPath = qs \? `\/\$\{cleanCat\}\?\$\{qs\}` : `\/\$\{cleanCat\}`;/);

  assert.equal(fs.existsSync(path.join(root, 'app/[locale]')), false);
});

test('fuzzy search matches common misspellings and ProductService falls back to recommended products', async () => {
  const { fuzzyMatchProducts } = load('lib/utils/fuzzy-search.ts');
  const catalog = [
    { _id: '1', name: 'Korean Mink Blanket', slug: 'korean-mink-blanket', categorySlug: 'bedding', featured: true },
    { _id: '2', name: 'Luxury Cotton Comforter', slug: 'luxury-cotton-comforter', categorySlug: 'bedding' },
    { _id: '3', name: 'Hard Shell Trolley Bag', slug: 'hard-shell-trolley-bag', categorySlug: 'travel-bags' },
    { _id: '4', name: 'Cabin Luggage Set', slug: 'cabin-luggage-set', categorySlug: 'travel-bags' },
    { _id: '5', name: 'Leather Comfort Sandals', slug: 'leather-comfort-sandals', categorySlug: 'footwear' },
    { _id: '6', name: 'King Bed Sheet Set', slug: 'king-bed-sheet-set', categorySlug: 'bedding' },
  ];

  for (const [typo, expectedId] of [
    ['blnket', '1'],
    ['comferter', '2'],
    ['trolly', '3'],
    ['lugage', '4'],
    ['sandles', '5'],
    ['bedsheet', '6'],
  ]) {
    const res = fuzzyMatchProducts(typo, catalog);
    assert.ok(res.products.length > 0, `Expected fuzzy match for "${typo}"`);
    assert.equal(res.products[0]._id, expectedId, `Expected "${typo}" to match product ${expectedId}`);
  }
  assert.deepEqual(fuzzyMatchProducts('xyznonexistent', catalog), { products: [], suggestedQuery: null });

  let findGridCalls = [];
  let recommendedCalls = 0;
  const recommendedItem = { _id: 'rec-1', name: 'Featured Blanket', slug: 'featured-blanket', categorySlug: 'bedding', image: '/a.jpg', price: 80, stock: 2 };
  const { ProductService } = load('lib/services/product.service.ts', {
    '@/lib/repositories/product.repository': {
      GRID_PRODUCT_SELECT: 'name slug categorySlug price salePrice originalPrice image stock',
      ProductRepository: {
        findGrid: async opts => {
          findGridCalls.push(opts);
          if (opts.search === 'blanket') return [catalog[0]];
          if (opts.search) return [];
          return catalog;
        },
        findRecommended: async () => {
          recommendedCalls++;
          return [recommendedItem];
        },
      },
    },
    '@/lib/repositories/brand.repository': { BrandRepository: {} },
    react: { cache: fn => fn },
  });

  const exactRes = await ProductService.searchProducts({ query: 'blanket' });
  assert.equal(exactRes.usedFuzzy, false);
  assert.equal(exactRes.products.length, 1);
  assert.equal(exactRes.relatedProducts.length, 0);

  const fuzzyRes = await ProductService.searchProducts({ query: 'blnket' });
  assert.equal(fuzzyRes.usedFuzzy, true);
  assert.equal(fuzzyRes.products[0]._id, '1');
  assert.equal(fuzzyRes.suggestedQuery, 'blanket');
  assert.equal(fuzzyRes.relatedProducts.length, 0);

  const fallbackRes = await ProductService.searchProducts({ query: 'xyznonexistent' });
  assert.equal(fallbackRes.usedFuzzy, false);
  assert.equal(fallbackRes.products.length, 0);
  assert.equal(fallbackRes.relatedProducts.length, 1);
  assert.equal(fallbackRes.relatedProducts[0]._id, 'rec-1');
  assert.equal(recommendedCalls, 1);
});

test('search UI components (PrimaryNav, MobileNav, SearchForm) implement 350ms debouncing with cleanup and Enter submit', () => {
  for (const file of ['components/header/PrimaryNav.tsx', 'components/header/MobileNav.tsx', 'components/search/SearchForm.tsx']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(src, /350/, `${file} must debounce by 350ms`);
    assert.match(src, /setTimeout/, `${file} must schedule debounce timer`);
    assert.match(src, /clearTimeout/, `${file} must clear debounce timer on cleanup/submit`);
    assert.match(src, /\/search\?q=/, `${file} must navigate to /search?q=...`);
    assert.match(src, /maxLength=\{120\}|\.slice\(0,\s*120\)/, `${file} must bound search query to 120 chars`);
  }

  const React = require('react');
  const pushed = [];
  const replaced = [];
  let effectCleanup = null;
  let scheduled = [];
  let cleared = [];
  let nextTimerId = 1;
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  try {
    globalThis.setTimeout = (fn, ms) => {
      const id = nextTimerId++;
      scheduled.push({ id, fn, ms });
      return id;
    };
    globalThis.clearTimeout = id => { cleared.push(id); };

    const { SearchForm } = load('components/search/SearchForm.tsx', {
      react: {
        ...React,
        default: React,
        useState: init => [init, () => {}],
        useRef: init => ({ current: init }),
        useEffect: fn => { effectCleanup = fn(); },
      },
      'next/navigation': {
        useRouter: () => ({
          push: url => pushed.push(url),
          replace: url => replaced.push(url),
        }),
      },
    });

    // Whitespace query must not schedule debounce
    SearchForm({ initialQuery: '   ' });
    assert.equal(scheduled.length, 0);

    // Non-empty changed query schedules 350ms debounce and cleans up
    const { SearchForm: SearchFormTyped } = load('components/search/SearchForm.tsx', {
      react: {
        ...React,
        default: React,
        useState: init => [init === 'old' ? 'blanket' : init, () => {}],
        useRef: init => ({ current: init }),
        useEffect: fn => { effectCleanup = fn(); },
      },
      'next/navigation': {
        useRouter: () => ({
          push: url => pushed.push(url),
          replace: url => replaced.push(url),
        }),
      },
    });
    const formEl = SearchFormTyped({ initialQuery: 'old' });
    assert.equal(scheduled.length, 1);
    assert.equal(scheduled[0].ms, 350);
    scheduled[0].fn();
    assert.deepEqual(replaced, ['/search?q=blanket']);
    effectCleanup();
    assert.ok(cleared.includes(scheduled[0].id));

    // Form submit cancels timer and pushes immediately
    let prevented = false;
    formEl.props.onSubmit({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.deepEqual(pushed, ['/search?q=blanket']);
  } finally {
    globalThis.setTimeout = origSetTimeout;
    globalThis.clearTimeout = origClearTimeout;
  }
});

test('static pages export static metadata and dynamic routes generate complete SEO metadata', async () => {
  const staticPages = [
    { file: 'app/page.tsx', path: '/', index: true, follow: true },
    { file: 'app/about/page.tsx', path: '/about', index: true, follow: true },
    { file: 'app/brands/page.tsx', path: '/brands', index: true, follow: true },
    { file: 'app/contact/page.tsx', path: '/contact', index: true, follow: true },
    { file: 'app/privacy/page.tsx', path: '/privacy', index: true, follow: true },
    { file: 'app/refund-policy/page.tsx', path: '/refund-policy', index: true, follow: true },
    { file: 'app/terms/page.tsx', path: '/terms', index: true, follow: true },
    { file: 'app/search/page.tsx', path: '/search', index: false, follow: true },
  ];
  const staticMocks = {
    '@/components/header/Navbar': {}, '@/components/footer/Footer': {},
    '@/components/ticker/AnnouncementTicker': {}, '@/components/hero/HeroCarousel': {},
    '@/components/category-showcase/ShopByCategory': {}, '@/components/category-showcase/showcaseUtils': {},
    '@/components/featured-products/FeaturedProducts': {}, '@/components/why-choose-us/WhyChooseUs': {},
    '@/components/customers/OurCustomers': {}, '@/components/testimonials/Testimonials': {},
    '@/components/regional-presence/RegionalPresence': {}, '@/components/about/AboutPageView': {},
    '@/components/brands/BrandClientPageView': {}, '@/components/contact/ContactPageView': {},
    '@/components/search/SearchForm': {}, '@/data/heroData': {},
    '@/lib/services/category.service': {}, '@/lib/services/brand.service': {}, '@/lib/services/product.service': {},
  };

  const titles = new Set();
  const descriptions = new Set();
  const canonicals = new Set();

  for (const page of staticPages) {
    const mod = load(page.file, staticMocks);
    assert.equal(typeof mod.generateMetadata, 'undefined', `${page.file} should export static metadata, not generateMetadata`);
    const meta = mod.metadata;
    assert.ok(meta && meta.title?.absolute, `${page.file} missing title.absolute`);
    assert.ok(meta.description && meta.description.length > 20, `${page.file} missing description`);
    const expectedCanonical = `https://www.example.com${page.path === '/' ? '/' : page.path}`;
    assert.equal(meta.alternates.canonical, expectedCanonical);
    assert.equal(meta.openGraph.url, expectedCanonical);
    assert.equal(meta.openGraph.title, meta.title.absolute);
    assert.equal(meta.openGraph.description, meta.description);
    assert.ok(meta.openGraph.images?.[0]?.url, `${page.file} missing openGraph image`);
    assert.deepEqual(meta.robots, { index: page.index, follow: page.follow });
    titles.add(meta.title.absolute);
    descriptions.add(meta.description);
    canonicals.add(meta.alternates.canonical);
  }
  assert.equal(titles.size, staticPages.length);
  assert.equal(descriptions.size, staticPages.length);
  assert.equal(canonicals.size, staticPages.length);

  // Guard against empty title/description/image in constructMetadata
  const emptyGuarded = metadata.constructMetadata({ title: '   ', description: ' ', image: '   ', path: '/about' });
  assert.ok(emptyGuarded.title.absolute.length > 0);
  assert.ok(emptyGuarded.description.length > 0);
  assert.equal(emptyGuarded.openGraph.images[0].url, 'https://www.example.com/logo/logo.png');

  // Dynamic category metadata
  const catRoute = load('app/[category]/page.tsx', {
    'next/navigation': { notFound: () => { throw new Error('NOT_FOUND'); } },
    '@/components/collection/CollectionPageView': {},
    '@/lib/services/category.service': { CategoryService: { getCategoryBySlug: async () => ({ name: 'Bedding', slug: 'bedding', status: 'active', description: '<p>Soft Korean blankets</p>', image: '/cat.jpg' }) } },
    '@/lib/services/product.service': {}, '@/lib/services/brand.service': {},
  });
  const catMeta = await catRoute.generateMetadata({ params: Promise.resolve({ category: 'bedding' }) });
  assert.match(catMeta.title.absolute, /BEDDING Collection/);
  assert.equal(catMeta.description, 'Soft Korean blankets');
  assert.equal(catMeta.alternates.canonical, 'https://www.example.com/bedding');
  assert.equal(catMeta.openGraph.url, 'https://www.example.com/bedding');
  assert.equal(catMeta.openGraph.images[0].url, 'https://www.example.com/cat.jpg');
  assert.deepEqual(catMeta.robots, { index: true, follow: true });

  // Dynamic product metadata (with images[0] fallback)
  const prodRoute = load('app/[category]/[slug]/page.tsx', {
    'next/navigation': { notFound: () => { throw new Error('NOT_FOUND'); } },
    '@/components/product/ProductDetailView': {},
    '@/lib/services/category.service': { CategoryService: { getCategories: async () => [{ _id: 'c1', slug: 'bedding', status: 'active' }] } },
    '@/lib/services/product.service': {
      getPublishedProduct: async () => ({ name: 'Silk Blanket', slug: 'silk-blanket', categorySlug: 'bedding', description: '<p>220x240 cm</p>', image: '', images: ['/p1.jpg'] }),
      ProductService: {},
    },
  });
  const prodMeta = await prodRoute.generateMetadata({ params: Promise.resolve({ category: 'bedding', slug: 'silk-blanket' }) });
  assert.match(prodMeta.title.absolute, /Silk Blanket/);
  assert.equal(prodMeta.description, 'Silk Blanket. 220x240 cm');
  assert.equal(prodMeta.alternates.canonical, 'https://www.example.com/bedding/silk-blanket');
  assert.equal(prodMeta.openGraph.url, 'https://www.example.com/bedding/silk-blanket');
  assert.equal(prodMeta.openGraph.images[0].url, 'https://www.example.com/p1.jpg');
  assert.deepEqual(prodMeta.robots, { index: true, follow: true });

  // Dynamic brand metadata
  const brandRoute = load('app/brands/[slug]/page.tsx', {
    'next/navigation': { notFound: () => { throw new Error('NOT_FOUND'); } },
    '@/components/brand/BrandShowcaseView': {},
    '@/lib/services/brand.service': { BrandService: { getBrandBySlug: async () => ({ name: 'Royalon', slug: 'royalon', isActive: true, description: '<p>Official partner</p>', logo: '/royalon.png' }) } },
    '@/lib/services/product.service': {},
    '@/data/productsData': {},
  });
  const brandMeta = await brandRoute.generateMetadata({ params: Promise.resolve({ slug: 'royalon' }) });
  assert.match(brandMeta.title.absolute, /Royalon/);
  assert.equal(brandMeta.description, 'Official partner');
  assert.equal(brandMeta.alternates.canonical, 'https://www.example.com/brands/royalon');
  assert.equal(brandMeta.openGraph.url, 'https://www.example.com/brands/royalon');
  assert.equal(brandMeta.openGraph.images[0].url, 'https://www.example.com/royalon.png');
  assert.deepEqual(brandMeta.robots, { index: true, follow: true });
});
