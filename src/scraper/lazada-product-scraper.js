/**
 * Lazada Product Scraper
 * 
 * Main scraping logic for Lazada Indonesia product listings.
 * 
 * KEY DIFFERENCES FROM TOKOPEDIA:
 * 1. Uses numbered pagination instead of infinite scroll
 * 2. JSON-LD extraction as primary method
 * 3. Different DOM structure and selectors
 */

import { SELECTORS, getSelectorVariants } from '../config/selectors.js';
import { config } from '../config/index.js';
import { scraperLogger as logger } from '../utils/logger.js';
import { detectSliderCaptcha, waitForCaptchaResolution } from '../core/stealth.js';

/**
 * Build Lazada search URL from keyword
 * 
 * @param {string} keyword 
 * @param {number} page - Page number (1-indexed)
 * @returns {string}
 */
export function buildSearchUrl(keyword, page = 1) {
  const encodedKeyword = encodeURIComponent(keyword);
  // Lazada catalog URL format
  return `https://www.lazada.co.id/catalog/?q=${encodedKeyword}&page=${page}`;
}

/**
 * Scroll page to trigger lazy loading
 * 
 * @param {Page} page 
 * @param {number} scrollCount 
 */
async function scrollToLoadContent(page, scrollCount = 3) {
  for (let i = 0; i < scrollCount; i++) {
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight * ((i + 1) / 4));
    });
    await new Promise(r => setTimeout(r, 1000));
  }
  
  // Scroll back to top
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise(r => setTimeout(r, 500));
}

/**
 * Extract products from JSON-LD on the page
 * 
 * @param {Page} page 
 * @returns {Promise<Array>}
 */
async function extractJsonLdProducts(page) {
  return await page.evaluate(() => {
    const products = [];
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    
    scripts.forEach(script => {
      try {
        const data = JSON.parse(script.textContent);
        
        // Handle ItemList schema
        if (data['@type'] === 'ItemList' && data.itemListElement) {
          data.itemListElement.forEach((item, index) => {
            const product = item.item || item;
            const offer = product.offers ? 
              (Array.isArray(product.offers) ? product.offers[0] : product.offers) : null;
            
            products.push({
              name: product.name || null,
              price: offer?.price ? parseFloat(offer.price) : null,
              priceText: offer ? `Rp${offer.price}` : null,
              rating: product.aggregateRating?.ratingValue || null,
              ratingCount: product.aggregateRating?.reviewCount || null,
              productUrl: product.url || null,
              imageUrl: Array.isArray(product.image) ? product.image[0] : product.image,
              source: 'json-ld',
              position: index + 1,
            });
          });
        }
        
        // Handle array of products
        if (Array.isArray(data)) {
          data.forEach((item, index) => {
            if (item['@type'] === 'Product') {
              const offer = item.offers ? 
                (Array.isArray(item.offers) ? item.offers[0] : item.offers) : null;
              
              products.push({
                name: item.name || null,
                price: offer?.price ? parseFloat(offer.price) : null,
                priceText: offer ? `Rp${offer.price}` : null,
                rating: item.aggregateRating?.ratingValue || null,
                ratingCount: item.aggregateRating?.reviewCount || null,
                productUrl: item.url || null,
                imageUrl: Array.isArray(item.image) ? item.image[0] : item.image,
                source: 'json-ld',
                position: index + 1,
              });
            }
          });
        }
      } catch (e) {
        // Skip malformed JSON-LD
      }
    });
    
    return products;
  });
}

/**
 * Extract products from DOM with FULL listing page data
 * Extracts: name, price, soldCount, shopLocation, productUrl
 * 
 * @param {Page} page 
 * @returns {Promise<Array>}
 */
async function extractDomProducts(page) {
  return await page.evaluate(() => {
    const products = [];
    const processedUrls = new Set();
    
    // ===== STRATEGY: Find all product links and extract data from their cards =====
    const productLinks = document.querySelectorAll('a[href*="/products/"]');
    
    productLinks.forEach((link, index) => {
      try {
        let href = link.href;
        if (!href) return;
        
        // Clean URL
        href = href.split('?')[0];
        
        // Skip if already processed or not a valid product URL
        if (processedUrls.has(href) || !href.includes('/products/')) return;
        processedUrls.add(href);
        
        // Find the product card container (go up to find parent card)
        let card = link;
        for (let i = 0; i < 10 && card; i++) {
          if (card.classList?.length > 0 || card.getAttribute('data-qa-locator')) {
            break;
          }
          card = card.parentElement;
        }
        if (!card) card = link;
        
        // --- EXTRACT NAME ---
        let name = link.title || link.getAttribute('title');
        if (!name) {
          // Look for text content in the link or nearby
          const textNodes = link.querySelectorAll('span, div');
          for (const node of textNodes) {
            const t = node.textContent?.trim();
            if (t && t.length > 10 && t.length < 200 && !t.match(/^Rp|^\d|sold/i)) {
              name = t;
              break;
            }
          }
        }
        if (!name) {
          name = link.textContent?.split('\n').find(l => l.length > 10 && l.length < 150) || null;
        }
        
        // --- EXTRACT PRICE ---
        let priceText = null;
        let price = 0;
        
        // Look for Rp text in card
        const priceWalker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        let pNode;
        while (pNode = priceWalker.nextNode()) {
          const t = pNode.textContent.trim();
          if (t.match(/^Rp\s*[\d.]+/)) {
            priceText = t;
            price = parseInt(t.replace(/\D/g, '')) || 0;
            break;
          }
        }
        
        // --- EXTRACT SOLD COUNT (span._1cEkb or similar) ---
        let soldCount = null;
        let soldText = null;
        
        // Primary selector: span._1cEkb
        const soldEl = card.querySelector('span._1cEkb') || 
                       card.querySelector('[class*="sold"]') ||
                       card.querySelector('span._1cEkb span');
        
        if (soldEl) {
          soldText = soldEl.textContent.trim();
        }
        
        // Fallback: search for "sold" text pattern
        if (!soldText) {
          const soldWalker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          let sNode;
          while (sNode = soldWalker.nextNode()) {
            const t = sNode.textContent.trim().toLowerCase();
            if (t.includes('sold') || t.includes('terjual')) {
              soldText = sNode.textContent.trim();
              break;
            }
          }
        }
        
        // Parse sold count from text
        if (soldText) {
          // Handle patterns: "550 sold", "1.5k sold", "2K+ sold", "100+ terjual"
          const match = soldText.match(/([\d.,]+)\s*([kKmM])?\+?\s*(?:sold|terjual)?/i);
          if (match) {
            let num = parseFloat(match[1].replace(',', '.'));
            if (match[2]?.toLowerCase() === 'k') num *= 1000;
            if (match[2]?.toLowerCase() === 'm') num *= 1000000;
            soldCount = Math.round(num);
          }
        }
        
        // --- EXTRACT SHOP LOCATION (span.oa6ri) ---
        let shopLocation = null;
        
        // Primary selector: span.oa6ri with title attribute
        const locEl = card.querySelector('span.oa6ri[title]') ||
                      card.querySelector('span.oa6ri') ||
                      card.querySelector('[class*="location"]');
        
        if (locEl) {
          shopLocation = locEl.getAttribute('title') || locEl.textContent?.trim();
        }
        
        // Only add if we have a valid product
        if (href && (name || price > 0)) {
          products.push({
            name: name?.substring(0, 200) || 'N/A',
            price,
            priceText: priceText || 'N/A',
            soldCount,
            shopLocation,
            productUrl: href,
            source: 'listing-dom',
          });
        }
        
      } catch (e) {
        // Skip this product on error
      }
    });
    
    return products;
  });
}

/**
 * Check if next page exists and click to navigate
 * 
 * @param {Page} page 
 * @returns {Promise<boolean>} - true if navigation successful
 */
async function clickNextPage(page) {
  try {
    // Check for captcha first
    if (await detectSliderCaptcha(page)) {
      const resolved = await waitForCaptchaResolution(page);
      if (!resolved) return false;
    }
    
    // Look for next page button
    const nextButtonSelectors = getSelectorVariants('nextPage');
    
    for (const selector of nextButtonSelectors) {
      try {
        const nextButton = await page.$(selector);
        if (nextButton) {
          // Check if button is disabled
          const isDisabled = await page.evaluate(el => {
            return el.disabled || 
                   el.classList.contains('ant-pagination-disabled') ||
                   el.parentElement?.classList.contains('ant-pagination-disabled');
          }, nextButton);
          
          if (!isDisabled) {
            await nextButton.click();
            await new Promise(r => setTimeout(r, 3000)); // Wait for page load
            logger.debug({ selector }, 'Clicked next page button');
            return true;
          }
        }
      } catch (e) {
        // Try next selector
      }
    }
    
    return false;
  } catch (error) {
    logger.error({ error: error.message }, 'Error clicking next page');
    return false;
  }
}

/**
 * Get current page number from pagination
 * 
 * @param {Page} page 
 * @returns {Promise<number>}
 */
async function getCurrentPageNumber(page) {
  return await page.evaluate(() => {
    const activeItem = document.querySelector('li.ant-pagination-item-active');
    if (activeItem) {
      const num = parseInt(activeItem.textContent.trim(), 10);
      if (!isNaN(num)) return num;
    }
    
    // Fallback: check URL
    const urlParams = new URLSearchParams(window.location.search);
    const pageParam = urlParams.get('page');
    return pageParam ? parseInt(pageParam, 10) : 1;
  });
}

/**
 * Main scraping function for Lazada product listings
 * 
 * @param {Page} page - Puppeteer page object
 * @param {Object} jobData - Job configuration
 * @returns {Object} - Scraping results
 */
export async function scrapeLazadaProducts(page, jobData) {
  const { 
    url, 
    keyword, 
    maxPages = config.scraper.maxPagesPerJob,
    maxProducts = null,
  } = jobData;
  
  const startTime = Date.now();
  const allProducts = [];
  const seenUrls = new Set();
  
  // Build initial URL
  const targetUrl = url || buildSearchUrl(keyword, 1);
  
  logger.info({ targetUrl, keyword, maxPages, maxProducts }, 'Starting Lazada product scrape');

  try {
    // Navigate to first page
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await new Promise(r => setTimeout(r, 3000));
    
    // Check for captcha on initial load
    if (await detectSliderCaptcha(page)) {
      await waitForCaptchaResolution(page);
    }
    
    let currentPage = 1;
    let keepGoing = true;
    
    while (keepGoing && currentPage <= maxPages) {
      logger.info({ currentPage, maxPages, productsFound: allProducts.length }, 'Processing page');
      
      // Scroll to load lazy content
      await scrollToLoadContent(page);
      
      // Try JSON-LD extraction first
      let products = await extractJsonLdProducts(page);
      
      // Fallback to DOM extraction if no JSON-LD
      if (products.length === 0) {
        logger.debug('No JSON-LD products, falling back to DOM extraction');
        products = await extractDomProducts(page);
      }
      
      // Deduplicate and add to results
      let newCount = 0;
      for (const product of products) {
        if (product.productUrl && !seenUrls.has(product.productUrl)) {
          seenUrls.add(product.productUrl);
          allProducts.push({
            ...product,
            pageNumber: currentPage,
            scrapedAt: new Date().toISOString(),
          });
          newCount++;
          
          // Check max products limit
          if (maxProducts && allProducts.length >= maxProducts) {
            logger.info({ count: allProducts.length }, 'Reached max products limit');
            keepGoing = false;
            break;
          }
        }
      }
      
      logger.debug({ pageProducts: products.length, newProducts: newCount }, 'Page extraction complete');
      
      // Stop if no new products found
      if (newCount === 0) {
        logger.info('No new products found, ending pagination');
        break;
      }
      
      // Navigate to next page
      if (keepGoing && currentPage < maxPages) {
        // Try clicking next button
        const hasNext = await clickNextPage(page);
        
        if (!hasNext) {
          // Fallback: navigate directly to next page URL
          const nextUrl = buildSearchUrl(keyword, currentPage + 1);
          try {
            await page.goto(nextUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
            await new Promise(r => setTimeout(r, 3000));
            
            // Verify we're on the correct page
            const actualPage = await getCurrentPageNumber(page);
            if (actualPage <= currentPage) {
              logger.info('Reached last page');
              break;
            }
          } catch (navError) {
            logger.warn({ error: navError.message }, 'Failed to navigate to next page');
            break;
          }
        }
        
        currentPage++;
      } else {
        break;
      }
    }

  } catch (error) {
    logger.error({ error: error.message }, 'Scraping error');
    throw error;
  }

  const duration = Date.now() - startTime;
  
  logger.info({
    totalProducts: allProducts.length,
    pagesScraped: await getCurrentPageNumber(page),
    duration: `${(duration / 1000).toFixed(1)}s`,
  }, 'Scraping completed');

  return {
    success: true,
    keyword,
    totalProducts: allProducts.length,
    pagesScraped: currentPage,
    duration,
    products: allProducts,
    scrapedAt: new Date().toISOString(),
  };
}

export default {
  scrapeLazadaProducts,
  buildSearchUrl,
  extractJsonLdProducts,
  extractDomProducts,
};
