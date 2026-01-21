/**
 * Lazada HTML Parser using Cheerio
 * 
 * EXTRACTION STRATEGY (Priority Order):
 * 1. JSON-LD structured data (most stable)
 * 2. data-qa-locator / data-tracking attributes
 * 3. Structural CSS selectors
 * 4. Dynamic class fallbacks (last resort)
 * 
 * Handles Lazada's obfuscated class names and split price spans.
 */

import * as cheerio from 'cheerio';
import { SELECTORS, getSelectorVariants } from '../config/selectors.js';
import { 
  parsePrice, 
  parseRating, 
  cleanText, 
  parseSoldCount,
  parseRatingCount,
  parseDiscount,
  parseLocation,
  parseProductUrl,
} from './lazada-data-transformer.js';
import { parserLogger as logger } from '../utils/logger.js';

/**
 * Parse product cards from HTML content
 * Uses JSON-LD as primary strategy, DOM parsing as fallback
 * 
 * @param {string} html - Raw HTML content
 * @returns {Array} - Array of parsed product objects
 */
export function parseProductCards(html) {
  if (!html || typeof html !== 'string') {
    logger.warn('Invalid HTML input');
    return [];
  }

  const $ = cheerio.load(html);
  
  // STRATEGY 1: Try JSON-LD extraction first (most stable)
  const jsonLdProducts = extractJsonLdProducts($);
  if (jsonLdProducts.length > 0) {
    logger.info({ count: jsonLdProducts.length }, 'Extracted products from JSON-LD');
    return jsonLdProducts;
  }

  // STRATEGY 2: Fall back to DOM parsing
  logger.debug('JSON-LD not found, falling back to DOM parsing');
  return parseDomProducts($);
}

/**
 * Extract products from JSON-LD structured data
 * 
 * Lazada often includes:
 * - ItemList schema for search results
 * - Product schema for individual products
 * 
 * @param {CheerioAPI} $ 
 * @returns {Array}
 */
function extractJsonLdProducts($) {
  const products = [];
  
  try {
    const scripts = $('script[type="application/ld+json"]');
    
    scripts.each((i, script) => {
      try {
        const content = $(script).html();
        if (!content) return;
        
        const data = JSON.parse(content);
        
        // Handle ItemList schema (search results)
        if (data['@type'] === 'ItemList' && data.itemListElement) {
          data.itemListElement.forEach((item, index) => {
            const product = transformJsonLdToProduct(item.item || item, index);
            if (product) {
              products.push(product);
            }
          });
        }
        
        // Handle Product schema (single product)
        if (data['@type'] === 'Product') {
          const product = transformJsonLdToProduct(data, 0);
          if (product) {
            products.push(product);
          }
        }
        
        // Handle array of products
        if (Array.isArray(data)) {
          data.forEach((item, index) => {
            if (item['@type'] === 'Product') {
              const product = transformJsonLdToProduct(item, index);
              if (product) {
                products.push(product);
              }
            }
          });
        }
        
      } catch (parseError) {
        logger.debug({ error: parseError.message }, 'Failed to parse JSON-LD block');
      }
    });
    
  } catch (error) {
    logger.debug({ error: error.message }, 'JSON-LD extraction failed');
  }
  
  return products;
}

/**
 * Transform JSON-LD data to product object
 * 
 * @param {Object} jsonLd 
 * @param {number} index
 * @returns {Object|null}
 */
function transformJsonLdToProduct(jsonLd, index) {
  if (!jsonLd) return null;
  
  try {
    const product = {
      name: jsonLd.name || null,
      price: null,
      priceText: null,
      originalPrice: null,
      discount: null,
      rating: null,
      ratingCount: null,
      soldCount: null,
      shopName: null,
      shopLocation: null,
      productUrl: jsonLd.url || null,
      imageUrl: null,
      source: 'json-ld',
      scrapedAt: new Date().toISOString(),
    };
    
    // Extract price from offers
    if (jsonLd.offers) {
      const offer = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers;
      if (offer) {
        if (offer.price) {
          product.price = parseFloat(offer.price);
          product.priceText = `Rp${offer.price}`;
        }
        if (offer.priceCurrency) {
          product.priceText = `${offer.priceCurrency} ${offer.price}`;
        }
      }
    }
    
    // Extract rating from aggregateRating
    if (jsonLd.aggregateRating) {
      const rating = jsonLd.aggregateRating;
      product.rating = parseFloat(rating.ratingValue) || null;
      product.ratingCount = parseInt(rating.reviewCount || rating.ratingCount, 10) || null;
    }
    
    // Extract image
    if (jsonLd.image) {
      product.imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
    }
    
    // Extract seller/brand info
    if (jsonLd.brand) {
      product.shopName = typeof jsonLd.brand === 'string' ? jsonLd.brand : jsonLd.brand.name;
    }
    if (jsonLd.seller) {
      product.shopName = typeof jsonLd.seller === 'string' ? jsonLd.seller : jsonLd.seller.name;
    }
    
    return product;
    
  } catch (error) {
    logger.debug({ error: error.message, index }, 'Failed to transform JSON-LD product');
    return null;
  }
}

/**
 * Parse products from DOM using CSS selectors
 * 
 * @param {CheerioAPI} $ 
 * @returns {Array}
 */
function parseDomProducts($) {
  const products = [];
  const parseErrors = [];
  const fieldErrors = {};

  // Try primary selector first, then fallbacks
  const productCardSelectors = getSelectorVariants('productCard');
  let productCards = null;
  let usedSelector = null;

  for (const selector of productCardSelectors) {
    try {
      const cards = $(selector);
      if (cards.length > 0) {
        productCards = cards;
        usedSelector = selector;
        logger.debug({ selector, count: cards.length }, 'Found product cards');
        break;
      }
    } catch (error) {
      logger.debug({ selector, error: error.message }, 'Selector failed');
    }
  }

  if (!productCards || productCards.length === 0) {
    logger.warn('No product cards found with any selector');
    return [];
  }

  productCards.each((index, element) => {
    try {
      const $card = $(element);
      const { product, errors } = extractProductDataSafe($card, $, index);

      // Track field-level errors for analytics
      for (const error of errors) {
        if (!fieldErrors[error.field]) {
          fieldErrors[error.field] = 0;
        }
        fieldErrors[error.field]++;
      }

      // Validate: must have at least name OR price
      if (product.name || product.price !== null) {
        products.push(product);
      } else {
        parseErrors.push({ 
          index, 
          reason: 'missing_required_fields',
          hasName: !!product.name,
          hasPrice: product.price !== null,
        });
      }
    } catch (error) {
      parseErrors.push({ index, reason: error.message });
      logger.debug({ index, error: error.message }, 'Failed to parse product card');
    }
  });

  // Log summary
  if (Object.keys(fieldErrors).length > 0) {
    logger.debug({ fieldErrors }, 'Field extraction errors summary');
  }

  if (parseErrors.length > 0) {
    logger.warn({ 
      errorCount: parseErrors.length, 
      total: productCards.length,
      successRate: `${((products.length / productCards.length) * 100).toFixed(1)}%`,
    }, 'Some products failed to parse');
  }

  logger.info({ 
    parsed: products.length, 
    total: productCards.length,
    usedSelector,
  }, 'Parsed product cards from DOM');

  return products;
}

/**
 * Extract data from a single product card with per-field error handling
 * 
 * @param {Cheerio} $card 
 * @param {CheerioAPI} $ 
 * @param {number} index 
 * @returns {Object}
 */
function extractProductDataSafe($card, $, index) {
  const errors = [];
  
  const product = {
    name: null,
    price: null,
    priceText: null,
    originalPrice: null,
    discount: null,
    rating: null,
    ratingCount: null,
    soldCount: null,
    shopName: null,
    shopLocation: null,
    productUrl: null,
    imageUrl: null,
    source: 'dom',
    scrapedAt: new Date().toISOString(),
  };

  // ===== PRODUCT NAME =====
  try {
    const rawName = extractWithFallback($card, $, 'productName', (el) => el.text());
    product.name = cleanText(rawName);
  } catch (error) {
    errors.push({ field: 'name', error: error.message });
  }

  // ===== PRICE (handle Lazada's split spans) =====
  try {
    // First try to get the whole price container text
    let priceText = extractWithFallback($card, $, 'productPrice', (el) => {
      // Combine all text in the price container (handles split currency/value)
      return el.text().replace(/\s+/g, '');
    });
    
    product.priceText = priceText;
    product.price = parsePrice(priceText);
    
    // Try to get original price
    const originalPriceText = extractWithFallback($card, $, 'originalPrice', (el) => el.text());
    if (originalPriceText) {
      product.originalPrice = parsePrice(originalPriceText);
    }
  } catch (error) {
    errors.push({ field: 'price', error: error.message });
  }

  // ===== DISCOUNT =====
  try {
    const discountText = extractWithFallback($card, $, 'discount', (el) => el.text());
    product.discount = parseDiscount(discountText);
  } catch (error) {
    errors.push({ field: 'discount', error: error.message });
  }

  // ===== RATING =====
  try {
    const ratingText = extractWithFallback($card, $, 'productRating', (el) => el.text());
    product.rating = parseRating(ratingText);
  } catch (error) {
    errors.push({ field: 'rating', error: error.message });
  }

  // ===== SOLD COUNT (Lazada format: "5K+ Sold") =====
  try {
    const soldText = extractWithFallback($card, $, 'soldCount', (el) => el.text());
    product.soldCount = parseSoldCount(soldText);
  } catch (error) {
    errors.push({ field: 'soldCount', error: error.message });
  }

  // ===== SHOP LOCATION =====
  try {
    const locationText = extractWithFallback($card, $, 'shopLocation', (el) => el.text());
    product.shopLocation = parseLocation(locationText);
  } catch (error) {
    errors.push({ field: 'shopLocation', error: error.message });
  }

  // ===== SHOP NAME =====
  try {
    const shopNameText = extractWithFallback($card, $, 'shopName', (el) => el.text());
    product.shopName = cleanText(shopNameText);
  } catch (error) {
    errors.push({ field: 'shopName', error: error.message });
  }

  // ===== PRODUCT URL =====
  try {
    const href = extractWithFallback($card, $, 'productLink', (el) => el.attr('href'));
    product.productUrl = parseProductUrl(href);
  } catch (error) {
    errors.push({ field: 'productUrl', error: error.message });
  }

  // ===== IMAGE URL (handle lazy loading: data-src) =====
  try {
    const imageUrl = extractWithFallback($card, $, 'productImage', (el) => {
      return el.attr('data-src') 
        || el.attr('data-lazy-src')
        || el.attr('data-original')
        || el.attr('src');
    });
    
    if (imageUrl && (imageUrl.startsWith('http') || imageUrl.startsWith('//'))) {
      product.imageUrl = imageUrl.startsWith('//') ? `https:${imageUrl}` : imageUrl;
    }
  } catch (error) {
    errors.push({ field: 'imageUrl', error: error.message });
  }

  return { product, errors };
}

/**
 * Helper to extract data with fallback selectors
 * 
 * @param {Cheerio} $card 
 * @param {CheerioAPI} $ 
 * @param {string} fieldName 
 * @param {Function} extractor 
 * @returns {*}
 */
function extractWithFallback($card, $, fieldName, extractor) {
  const selectors = getSelectorVariants(fieldName);

  for (const selector of selectors) {
    try {
      // Try within card first
      let el = $card.find(selector).first();
      
      // If not found in card, the card itself might match
      if (el.length === 0 && $card.is(selector)) {
        el = $card;
      }
      
      if (el.length > 0) {
        const value = extractor(el);
        if (value !== null && value !== undefined && value !== '') {
          return value;
        }
      }
    } catch (error) {
      logger.debug({ selector, fieldName, error: error.message }, 'Selector extraction failed');
    }
  }

  return null;
}

/**
 * Parse products from a full page document
 * 
 * @param {string} html 
 * @returns {Object}
 */
export function parsePage(html) {
  if (!html) {
    return {
      title: null,
      totalResults: null,
      productCount: 0,
      products: [],
      parsedAt: new Date().toISOString(),
    };
  }

  const $ = cheerio.load(html);

  // Extract page metadata safely
  let title = null;
  let totalResults = null;

  try {
    title = $('title').text()?.trim() || null;
  } catch {}

  try {
    totalResults = extractTotalResults($);
  } catch {}

  const products = parseProductCards(html);

  return {
    title,
    totalResults,
    productCount: products.length,
    products,
    parsedAt: new Date().toISOString(),
  };
}

/**
 * Extract total results count from page
 * 
 * @param {CheerioAPI} $ 
 * @returns {number|null}
 */
function extractTotalResults($) {
  const selectors = getSelectorVariants('totalResults');

  for (const selector of selectors) {
    try {
      const el = $(selector);
      if (el.length > 0) {
        const text = el.text();
        // Look for number patterns
        const match = text.match(/([\d.,]+)\s*(?:hasil|produk|result|items?)/i);
        if (match) {
          return parseInt(match[1].replace(/[.,]/g, ''), 10);
        }
        // Fallback: just get the first number
        const numMatch = text.match(/[\d.,]+/);
        if (numMatch) {
          return parseInt(numMatch[0].replace(/[.,]/g, ''), 10);
        }
      }
    } catch {
      // Continue to next selector
    }
  }

  return null;
}

/**
 * Validate HTML content has expected structure
 * 
 * @param {string} html 
 * @returns {Object}
 */
export function validateHtmlStructure(html) {
  if (!html) {
    return { valid: false, reason: 'Empty HTML' };
  }

  const $ = cheerio.load(html);
  const checks = {
    hasBody: $('body').length > 0,
    hasJsonLd: $('script[type="application/ld+json"]').length > 0,
    hasProductContainer: false,
    productCardCount: 0,
    detectedSelectors: [],
  };

  // Check each selector category
  for (const [fieldName, config] of Object.entries(SELECTORS)) {
    const primary = config.primary;
    const count = $(primary).length;
    if (count > 0) {
      checks.detectedSelectors.push({ field: fieldName, selector: primary, count });
    }
  }

  checks.hasProductContainer = checks.detectedSelectors.some(s => s.field === 'productCard');
  checks.productCardCount = checks.detectedSelectors.find(s => s.field === 'productCard')?.count || 0;

  return {
    valid: checks.hasBody && (checks.hasJsonLd || checks.hasProductContainer),
    checks,
  };
}

export default {
  parseProductCards,
  parsePage,
  validateHtmlStructure,
  extractJsonLdProducts,
};
