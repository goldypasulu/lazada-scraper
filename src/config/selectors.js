/**
 * Lazada Indonesia DOM Selectors
 * 
 * STRATEGY: 
 * 1. PRIMARY: JSON-LD structured data extraction (most stable)
 * 2. SECONDARY: data-qa-locator, data-tracking attributes
 * 3. FALLBACK: Structural selectors (avoid dynamic classes)
 * 
 * IMPORTANT: Lazada uses obfuscated CSS classes that change frequently.
 * Always prefer attribute-based selectors over class names.
 */

export const SELECTORS = {
  // ============================================
  // JSON-LD EXTRACTION (PRIMARY - MOST STABLE)
  // ============================================
  jsonLd: {
    primary: 'script[type="application/ld+json"]',
    fallbacks: [],
  },

  // ============================================
  // PRODUCT LISTING PAGE
  // ============================================
  
  // Product card container
  productCard: {
    primary: 'div[data-qa-locator="product-item"]',
    fallbacks: [
      'div[data-tracking="product-card"]',
      '[data-spm="product-item"]',
      // Structural fallbacks
      'a[href*="/products/"] > div',
      'div[class*="product-card"]',
      // Last resort - known Lazada classes (may change)
      '.Bm3ON',
      '[class*="RfADt"]',
    ],
  },

  // Product link
  productLink: {
    primary: 'a[data-qa-locator="product-item"]',
    fallbacks: [
      'a[href*="/products/"]',
      'a[href*="lazada.co.id"]',
      // Structural
      '[data-tracking="product-card"] a',
    ],
  },

  // Product name/title
  productName: {
    primary: '[data-qa-locator="product-title"]',
    fallbacks: [
      '[data-spm="title"]',
      'a[title]',
      '[class*="product-title"]',
      '[class*="title"]',
    ],
  },

  // Current price
  productPrice: {
    primary: '[data-qa-locator="product-price"]',
    fallbacks: [
      '[data-spm="price"]',
      '[class*="price-main"]',
      '[class*="price__Price"]',
      // Handle split currency: look for Rp followed by number
      'span:contains("Rp")',
    ],
  },

  // Original price (before discount)
  originalPrice: {
    primary: '[data-qa-locator="product-origin-price"]',
    fallbacks: [
      '[class*="price-original"]',
      '[class*="del"]',
      '[class*="slash-price"]',
      'del',
    ],
  },

  // Discount badge
  discount: {
    primary: '[data-qa-locator="product-discount"]',
    fallbacks: [
      '[class*="discount"]',
      '[class*="badge"]',
      'span:contains("%")',
    ],
  },

  // Rating
  productRating: {
    primary: '[data-qa-locator="product-rating"]',
    fallbacks: [
      '[data-spm="rating"]',
      '[class*="rating"]',
      '[class*="star"]',
    ],
  },

  // Sold count (LISTING PAGE - confirmed working)
  soldCount: {
    primary: 'span._1cEkb',  // Listing page: <span class="_1cEkb"><span>550 sold</span>...</span>
    fallbacks: [
      'span._1cEkb span',
      '[data-qa-locator="product-sold"]',
      '[class*="sold"]',
      'span:contains("Sold")',
      'span:contains("terjual")',
    ],
  },

  // Shop/seller location (LISTING PAGE - confirmed working)
  shopLocation: {
    primary: 'span.oa6ri',  // Listing page: <span class="oa6ri" title="Kota Jakarta Pusat">...</span>
    fallbacks: [
      'span.oa6ri[title]',
      '[data-qa-locator="product-location"]',
      '[data-qa-locator="shop-location"]',
      '[class*="location"]',
      '[class*="seller-loc"]',
    ],
  },

  // Shop/seller name
  shopName: {
    primary: '[data-qa-locator="shop-name"]',
    fallbacks: [
      'a[href*="/shop/"]',
      '[class*="seller-name"]',
      '[class*="shop-name"]',
    ],
  },

  // Product image
  productImage: {
    primary: 'img[data-qa-locator="product-image"]',
    fallbacks: [
      'img[data-src]',
      'img[src*="lazada"]',
      '[class*="product-image"] img',
    ],
  },

  // ============================================
  // PAGINATION
  // ============================================
  
  pagination: {
    primary: 'ul.ant-pagination',
    fallbacks: [
      '[class*="pagination"]',
      'nav[aria-label="pagination"]',
      '[class*="Pagination"]',
    ],
  },

  nextPage: {
    primary: 'li.ant-pagination-next:not(.ant-pagination-disabled) > button',
    fallbacks: [
      'li.ant-pagination-next:not(.ant-pagination-disabled)',
      'button[aria-label="Next Page"]',
      '[class*="next-page"]:not(.disabled)',
      'a[rel="next"]',
    ],
  },

  prevPage: {
    primary: 'li.ant-pagination-prev:not(.ant-pagination-disabled) > button',
    fallbacks: [
      'li.ant-pagination-prev:not(.ant-pagination-disabled)',
      'button[aria-label="Previous Page"]',
    ],
  },

  currentPage: {
    primary: 'li.ant-pagination-item-active',
    fallbacks: [
      '[class*="pagination-active"]',
      '[aria-current="page"]',
    ],
  },

  totalPages: {
    primary: 'li.ant-pagination-item:last-child',
    fallbacks: [
      '[class*="pagination-total"]',
    ],
  },

  // ============================================
  // SEARCH & FILTERS
  // ============================================
  
  searchResults: {
    primary: '[data-qa-locator="search-results"]',
    fallbacks: [
      '[data-spm="search_result"]',
      '[class*="search-result"]',
      '#root main',
    ],
  },

  totalResults: {
    primary: '[data-qa-locator="total-results"]',
    fallbacks: [
      '[class*="results-count"]',
      'span:contains("hasil")',
      'span:contains("items")',
    ],
  },

  // ============================================
  // PRODUCT DETAIL PAGE
  // ============================================
  
  detailProductName: {
    primary: 'h1[data-spm="product-title"]',
    fallbacks: [
      '[class*="pdp-product-title"]',
      'h1',
      '[itemprop="name"]',
    ],
  },

  detailPrice: {
    primary: '[data-spm="product-price"]',
    fallbacks: [
      '[class*="pdp-price"]',
      '[itemprop="price"]',
      'span[class*="price"]',
    ],
  },

  detailRating: {
    primary: '[data-spm="product-rating"]',
    fallbacks: [
      '[class*="pdp-review-summary"]',
      '[itemprop="ratingValue"]',
    ],
  },

  detailSold: {
    primary: '[data-spm="product-sold"]',
    fallbacks: [
      '[class*="sold-count"]',
      'span:contains("orders")',
      'span:contains("Sold")',
    ],
  },

  detailShopName: {
    primary: 'a[data-spm="shop-name"]',
    fallbacks: [
      '[class*="seller-name"]',
      'a[href*="/shop/"]',
    ],
  },

  detailShopLocation: {
    primary: '[data-spm="shop-location"]',
    fallbacks: [
      '[class*="seller-location"]',
      'span:contains("Ships from")',
    ],
  },

  // ============================================
  // CAPTCHA DETECTION
  // ============================================
  
  captcha: {
    primary: '#nc_1_wrapper', // Alibaba/Alidayu captcha
    fallbacks: [
      '[class*="captcha"]',
      '[class*="slider-captcha"]',
      'iframe[src*="captcha"]',
      '[class*="baxia"]', // Alibaba security
      '#baxia-punish',
    ],
  },
};

/**
 * Get all selector variants for a field
 * Returns array with primary first, then fallbacks
 * @param {string} fieldName 
 * @returns {string[]}
 */
export function getSelectorVariants(fieldName) {
  const field = SELECTORS[fieldName];
  if (!field) return [];
  return [field.primary, ...(field.fallbacks || [])];
}

/**
 * Build a combined CSS selector string for querySelectorAll
 * @param {string} fieldName 
 * @returns {string}
 */
export function getCombinedSelector(fieldName) {
  return getSelectorVariants(fieldName).join(', ');
}

/**
 * Check if a selector looks like a dynamic class (should be avoided)
 * @param {string} selector 
 * @returns {boolean}
 */
export function isDynamicSelector(selector) {
  // Lazada dynamic classes pattern: short alphanumeric strings
  return /^\.[A-Za-z0-9]{4,7}$/.test(selector) ||
         /class\*="[A-Za-z0-9]{3,6}"/.test(selector);
}

export default SELECTORS;
