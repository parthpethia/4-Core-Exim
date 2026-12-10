/**
 * Lightweight, zero-dependency GA4 & Google Tag Manager conversion tracking.
 * Set VITE_GA_MEASUREMENT_ID in .env to auto-load gtag.js.
 */

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim();
let initialized = false;

export function initAnalytics() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  if (!GA_ID) return;

  const existing = document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${GA_ID}"]`);
  if (!existing) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(script);
  }

  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { send_page_view: false });
}

export function trackPageView(path, title) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag === 'function' && GA_ID) {
    window.gtag('event', 'page_view', {
      page_path: path,
      page_title: title || document.title
    });
  } else {
    window.dataLayer.push({
      event: 'page_view',
      page_path: path,
      page_title: title || document.title
    });
  }
}

export function trackConversion(eventName, params = {}) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, params);
  } else {
    window.dataLayer.push({ event: eventName, ...params });
  }
}
