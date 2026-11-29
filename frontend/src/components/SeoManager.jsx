import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  buildStructuredData,
  getCanonicalUrl,
  getRouteSeo,
} from '../seo/routes';

function upsertMeta(selector, attributes, content) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    Object.entries(attributes).forEach(([key, value]) => el.setAttribute(key, value));
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export default function SeoManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    const seo = getRouteSeo(pathname);
    const canonical = getCanonicalUrl(seo.path);

    document.title = seo.title;

    upsertMeta('meta[name="description"]', { name: 'description' }, seo.description);
    upsertMeta('meta[name="keywords"]', { name: 'keywords' }, seo.keywords);
    upsertMeta('meta[name="robots"]', { name: 'robots' }, 'index, follow');

    upsertLink('canonical', canonical);

    upsertMeta('meta[property="og:type"]', { property: 'og:type' }, 'website');
    upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name' }, SITE_NAME);
    upsertMeta('meta[property="og:locale"]', { property: 'og:locale' }, 'vi_VN');
    upsertMeta('meta[property="og:title"]', { property: 'og:title' }, seo.title);
    upsertMeta('meta[property="og:description"]', { property: 'og:description' }, seo.description);
    upsertMeta('meta[property="og:url"]', { property: 'og:url' }, canonical);
    upsertMeta('meta[property="og:image"]', { property: 'og:image' }, DEFAULT_OG_IMAGE);

    upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card' }, 'summary_large_image');
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, seo.title);
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description' }, seo.description);
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image' }, DEFAULT_OG_IMAGE);

    let ldJson = document.head.querySelector('script[data-seo="json-ld"]');
    if (!ldJson) {
      ldJson = document.createElement('script');
      ldJson.setAttribute('type', 'application/ld+json');
      ldJson.setAttribute('data-seo', 'json-ld');
      document.head.appendChild(ldJson);
    }
    ldJson.textContent = JSON.stringify(buildStructuredData(seo));
  }, [pathname]);

  return null;
}
