import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_OG_IMAGE,
  ROUTE_SEO,
  SITE_NAME,
  buildStructuredData,
  getCanonicalUrl,
} from '../src/seo/routes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(__dirname, '../dist');
const templatePath = resolve(distDir, 'index.html');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFallbackMarkup(route) {
  const otherTools = ROUTE_SEO.filter((item) => item.path !== '/');
  const toolLinks = otherTools
    .map(
      (item) =>
        `<li><a href="${escapeHtml(item.path)}">${escapeHtml(item.h1)}</a> — ${escapeHtml(item.description)}</li>`
    )
    .join('\n          ');

  return `<main style="max-width:960px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif">
        <h1>${escapeHtml(route.h1)}</h1>
        <p>${escapeHtml(route.summary)}</p>
        <nav aria-label="Danh sách công cụ Toán">
          <ul>
          <li><a href="/">Trang chủ — ${escapeHtml(SITE_NAME)}</a></li>
          ${toolLinks}
          </ul>
        </nav>
      </main>`;
}

function renderRouteHtml(template, route) {
  const canonical = getCanonicalUrl(route.path);
  const title = escapeHtml(route.title);
  const desc = escapeHtml(route.description);
  const keywords = escapeHtml(route.keywords);
  const ldJson = JSON.stringify(buildStructuredData(route));

  let html = template;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${desc}" />`
  );
  html = html.replace(
    /<meta\s+name="keywords"[\s\S]*?\/>/i,
    `<meta name="keywords" content="${keywords}" />`
  );
  html = html.replace(
    /<link\s+rel="canonical"[\s\S]*?\/>/i,
    `<link rel="canonical" href="${canonical}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${title}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${desc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:url"[\s\S]*?\/>/i,
    `<meta property="og:url" content="${canonical}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/i,
    `<meta property="og:image" content="${DEFAULT_OG_IMAGE}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${title}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${desc}" />`
  );
  html = html.replace(
    /<script\s+type="application\/ld\+json"\s+data-seo="json-ld">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json" data-seo="json-ld">${ldJson}</script>`
  );
  html = html.replace('<!--SEO_FALLBACK-->', buildFallbackMarkup(route));

  return html;
}

function buildSitemapXml() {
  const today = new Date().toISOString().slice(0, 10);
  const urls = ROUTE_SEO.map(
    (route) => `  <url>
    <loc>${getCanonicalUrl(route.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
  </url>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

const template = readFileSync(templatePath, 'utf8');

for (const route of ROUTE_SEO) {
  const html = renderRouteHtml(template, route);
  if (route.path === '/') {
    writeFileSync(templatePath, html, 'utf8');
  } else {
    const slug = route.path.replace(/^\/+/, '');
    const outPath = resolve(distDir, `${slug}.html`);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, html, 'utf8');
  }
}

writeFileSync(resolve(distDir, 'sitemap.xml'), buildSitemapXml(), 'utf8');
console.log(`[SEO] Generated ${ROUTE_SEO.length} prerendered HTML routes and sitemap.xml in dist/`);
