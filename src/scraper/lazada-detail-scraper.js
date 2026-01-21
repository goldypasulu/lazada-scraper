/**
 * Lazada Detail Page Scraper
 * 
 * Extracts comprehensive product data from Lazada product detail pages.
 * 
 * MERGE STRATEGY:
 * 1. Start with listing data (soldCount, shopLocation from listing page)
 * 2. Enrich with detail page data (rating, ratingCount, description, etc.)
 * 3. Use listing values as fallback if detail page doesn't have them
 * 
 * EXTRACTION STRATEGY (Priority Order):
 * 1. window.__moduleData__ - Most reliable internal data object
 * 2. CSS selectors V2 - Lazada's new design system selectors
 * 3. DOM walker fallback - Generic text-based extraction
 */

import { scraperLogger as logger } from '../utils/logger.js';
import { 
  parsePrice, 
  parseSoldCount, 
  parseRating, 
  cleanText, 
  parseLocation 
} from '../parser/lazada-data-transformer.js';

/**
 * Scrape detailed product information from a Lazada product detail page
 * Merges with initial data from listing page (if provided)
 * 
 * @param {Page} page - Puppeteer page object
 * @param {Object|string} listingDataOrUrl - Either listing data object or just URL string
 * @returns {Object} - Merged product details
 */
export async function scrapeProductDetail(page, listingDataOrUrl) {
  const startTime = Date.now();
  
  // Handle both old (URL string) and new (object with listing data) signatures
  const isLegacy = typeof listingDataOrUrl === 'string';
  const productUrl = isLegacy ? listingDataOrUrl : listingDataOrUrl.productUrl;
  const listingData = isLegacy ? {} : listingDataOrUrl;
  
  try {
    // Navigate to product page
    await page.goto(productUrl, { 
      waitUntil: 'domcontentloaded', 
      timeout: 30000 
    });
    
    // Wait for main content to load
    await new Promise(r => setTimeout(r, 3000));
    
    // Scroll to trigger lazy loading
    await page.evaluate(() => window.scrollBy(0, 500));
    await new Promise(r => setTimeout(r, 1500));

    // Extract data using 3-tier strategy
    const detailData = await page.evaluate(() => {
      // ===== STRATEGY 1: window.__moduleData__ (Most Reliable) =====
      if (window.__moduleData__) {
        try {
          const data = window.__moduleData__;
          
          // Navigate to different possible paths
          let root = data.data?.root?.fields || data.root?.fields || null;
          
          if (root) {
            // Get SKU info (contains price)
            const skuInfos = root.skuInfos || [];
            const skuInfo = skuInfos[0] || {};
            
            // Price extraction from skuInfo
            let price = 0;
            let priceText = 'N/A';
            let originalPrice = null;
            
            if (skuInfo.price) {
              const salePrice = skuInfo.price.salePrice;
              const originPrice = skuInfo.price.originalPrice;
              
              if (salePrice) {
                price = salePrice.value || parseInt(String(salePrice.text || '').replace(/\D/g, '')) || 0;
                priceText = salePrice.text || `Rp${price.toLocaleString('id-ID')}`;
              }
              
              if (originPrice) {
                originalPrice = originPrice.value || parseInt(String(originPrice.text || '').replace(/\D/g, '')) || null;
              }
            }
            
            // Product info - correct path is root.product
            const product = root.product || {};
            const productInfo = root.productInfo || {};
            
            // Seller info - correct path is root.seller
            const seller = root.seller || {};
            
            // Rating from product.rating (PRIMARY) or review module (FALLBACK)
            const productRating = product.rating || {};
            const reviewModule = root.review || {};
            
            // Extract rating - try multiple paths
            let rating = null;
            if (productRating.score !== undefined) {
              rating = parseFloat(productRating.score);
            } else if (reviewModule.averageRating !== undefined) {
              rating = parseFloat(reviewModule.averageRating);
            } else if (reviewModule.averageScore !== undefined) {
              rating = parseFloat(reviewModule.averageScore);
            }
            
            // Extract rating count - try multiple paths
            let ratingCount = null;
            if (productRating.total !== undefined) {
              ratingCount = parseInt(productRating.total);
            } else if (reviewModule.reviews !== undefined) {
              ratingCount = parseInt(reviewModule.reviews);
            } else if (reviewModule.totalReviewCount !== undefined) {
              ratingCount = parseInt(reviewModule.totalReviewCount);
            }
            
            // Sold count - try multiple paths
            let soldCount = null;
            if (product.soldCnt !== undefined) {
              soldCount = parseInt(String(product.soldCnt).replace(/\D/g, ''));
            } else if (product.sold !== undefined) {
              soldCount = parseInt(String(product.sold).replace(/\D/g, ''));
            } else if (productInfo.sold !== undefined) {
              soldCount = parseInt(String(productInfo.sold).replace(/\D/g, ''));
            }
            
            // Product name - try multiple paths
            let name = product.title || productInfo.title || root.productTitle || document.title.split('|')[0]?.trim() || null;
            
            // Shop location - try seller object and delivery info
            let shopLocation = seller.location || null;
            if (!shopLocation && root.deliveryOptionsInfo) {
              // Try to extract from delivery info description
              const deliveryDesc = root.deliveryOptionsInfo.description || '';
              const locMatch = deliveryDesc.match(/(?:dari|from)\s+([^,\n]+)/i);
              if (locMatch) shopLocation = locMatch[1].trim();
            }
            
            return {
              name,
              price,
              priceText,
              originalPrice,
              rating: !isNaN(rating) ? rating : null,
              ratingCount: !isNaN(ratingCount) ? ratingCount : null,
              soldCount: !isNaN(soldCount) && soldCount > 0 ? soldCount : null,
              shopName: seller.name || null,
              shopLocation,
              sku: skuInfo.skuId || null,
              source: 'moduleData',
            };
          }
        } catch (e) {
          console.log('moduleData extraction failed:', e.message);
        }
      }
      
      // ===== STRATEGY 2: CSS Selectors V2 =====
      const getTextBySelector = (selectors) => {
        for (const sel of selectors) {
          try {
            const el = document.querySelector(sel);
            if (el) return el.textContent.trim();
          } catch {}
        }
        return null;
      };
      
      // Price selectors (V2 design)
      const priceSelectors = [
        '.pdp-v2-product-price-content-salePrice-amount',
        '.pdp-product-price span',
        '[class*="price-main"]',
        '[data-spm="price"]',
      ];
      
      const currencySelectors = [
        '.pdp-v2-product-price-content-salePrice-currency',
        '.pdp-product-price .currency',
      ];
      
      const originalPriceSelectors = [
        '.pdp-v2-product-price-content-originalPrice-amount',
        '.pdp-product-price del',
        '[class*="origin-price"]',
      ];
      
      const nameSelectors = [
        '.pdp-v2-product-title',
        '.pdp-mod-product-badge-title',
        'h1[class*="title"]',
        'h1',
      ];
      
      const ratingSelectors = [
        '.pdp-v2-review-summary-score',
        '.pdp-review-summary .score',
        '[class*="rating-score"]',
      ];
      
      const soldSelectors = [
        '.pdp-v2-product-soldCount',
        '[class*="sold-count"]',
        '.pdp-mod-product-badge-sold',
      ];
      
      const shopNameSelectors = [
        '.seller-name-v2__detail-name',
        '.seller-name__detail-name',
        'a[href*="/shop/"] .seller-name',
        '.pdp-seller-name',
      ];
      
      const locationSelectors = [
        '.location-link-v2',
        '.location-link',
        '[class*="seller-location"]',
      ];
      
      // Extract using V2 selectors
      let name = getTextBySelector(nameSelectors);
      let priceText = getTextBySelector(priceSelectors);
      let currency = getTextBySelector(currencySelectors) || 'Rp';
      let originalPriceText = getTextBySelector(originalPriceSelectors);
      let ratingText = getTextBySelector(ratingSelectors);
      let soldText = getTextBySelector(soldSelectors);
      let shopName = getTextBySelector(shopNameSelectors);
      let location = getTextBySelector(locationSelectors);
      
      // Combine currency and price if separate
      if (priceText && !priceText.includes('Rp')) {
        priceText = `${currency}${priceText}`;
      }
      
      let price = priceText ? parseInt(priceText.replace(/\D/g, '')) : 0;
      let originalPrice = originalPriceText ? parseInt(originalPriceText.replace(/\D/g, '')) : null;
      let rating = ratingText ? parseFloat(ratingText) : null;
      
      // Sold count parsing
      let soldCount = null;
      if (soldText) {
        const soldMatch = soldText.match(/([\d.,]+)\s*([kKmM])?/);
        if (soldMatch) {
          let num = parseFloat(soldMatch[1].replace(',', '.'));
          if (soldMatch[2]?.toLowerCase() === 'k') num *= 1000;
          if (soldMatch[2]?.toLowerCase() === 'm') num *= 1000000;
          soldCount = Math.round(num);
        }
      }
      
      // If V2 selectors found data, return it
      if (name || price > 0) {
        return {
          name: name || document.title.split('|')[0]?.trim() || 'Unknown',
          price,
          priceText: priceText || `Rp${price.toLocaleString('id-ID')}`,
          originalPrice,
          rating,
          ratingCount: null,
          soldCount,
          shopName,
          shopLocation: location?.replace(/UBAH/gi, '').trim() || null,
          sku: null,
          source: 'css-v2',
        };
      }
      
      // ===== STRATEGY 3: DOM Walker (Fallback) =====
      // Find price by walking text nodes
      let fallbackPrice = 0;
      let fallbackPriceText = 'N/A';
      
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while (node = walker.nextNode()) {
        const t = node.textContent.trim();
        if (t.match(/^Rp\s*[\d.]+$/)) {
          fallbackPriceText = t;
          fallbackPrice = parseInt(t.replace(/\D/g, '')) || 0;
          break;
        }
      }
      
      return {
        name: document.title.split('|')[0]?.trim() || 'Unknown',
        price: fallbackPrice,
        priceText: fallbackPriceText,
        originalPrice: null,
        rating: null,
        ratingCount: null,
        soldCount: null,
        shopName: null,
        shopLocation: null,
        sku: null,
        source: 'dom-fallback',
      };
    });

    const duration = Date.now() - startTime;
    
    // ===== MERGE LOGIC: Combine listing data with detail data =====
    // Priority: Use detail data, but fall back to listing data for soldCount/shopLocation
    const mergedData = {
      // Use detail page data as primary
      name: detailData.name || listingData.name || 'Unknown',
      price: detailData.price || listingData.price || 0,
      priceText: detailData.priceText || listingData.priceText || 'N/A',
      originalPrice: detailData.originalPrice || null,
      
      // Rating from detail page (not available on listing)
      rating: detailData.rating,
      ratingCount: detailData.ratingCount,
      
      // CRITICAL: Use listing data for soldCount/shopLocation (often not on detail page)
      soldCount: detailData.soldCount || listingData.soldCount || null,
      shopLocation: detailData.shopLocation || listingData.shopLocation || null,
      
      // Other fields from detail page
      shopName: detailData.shopName || listingData.shopName || null,
      sku: detailData.sku || null,
      
      // Metadata
      source: `${listingData.source || 'direct'}+${detailData.source}`,
      productUrl,
      scrapedAt: new Date().toISOString(),
      scrapeDuration: duration,
    };
    
    return mergedData;

  } catch (error) {
    logger.error({ productUrl, error: error.message }, 'Failed to scrape product detail');
    
    // On error, return listing data with error flag
    return {
      name: listingData.name || 'Error',
      price: listingData.price || 0,
      priceText: listingData.priceText || 'N/A',
      originalPrice: null,
      rating: null,
      ratingCount: null,
      soldCount: listingData.soldCount || null,
      shopLocation: listingData.shopLocation || null,
      shopName: listingData.shopName || 'N/A',
      productUrl,
      error: error.message,
      source: `${listingData.source || 'direct'}+error`,
      scrapedAt: new Date().toISOString(),
    };
  }
}


/**
 * Extract product URLs from a listing page
 * 
 * @param {Page} page 
 * @param {Set<string>} scrapedUrls - URLs already scraped
 * @returns {Promise<string[]>}
 */
export async function extractProductUrls(page, scrapedUrls = new Set()) {
  const scrapedArray = Array.from(scrapedUrls);
  
  const urls = await page.evaluate((scraped) => {
    const productUrls = [];
    
    // Find all product links
    const links = document.querySelectorAll('a[href*="/products/"]');
    
    links.forEach(link => {
      let href = link.href;
      
      // Clean URL - remove query params
      try {
        const url = new URL(href);
        href = `${url.origin}${url.pathname}`;
      } catch {}
      
      // Validate it's a product URL
      if (href.includes('/products/') && 
          !href.includes('/shop/') &&
          !href.includes('/search') &&
          !scraped.includes(href)) {
        productUrls.push(href);
      }
    });
    
    // Deduplicate
    return [...new Set(productUrls)];
  }, scrapedArray);
  
  return urls;
}

export default {
  scrapeProductDetail,
  extractProductUrls,
};
