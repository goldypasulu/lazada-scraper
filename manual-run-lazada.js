/**
 * Manual Lazada Scraper Runner - INTERLEAVED VERSION
 * 
 * Flow: Navigate → Extract Listing Data (with soldCount/location) → Scrape Detail → Merge → Save
 * Each item is saved immediately to file (no data loss on interrupt)
 * 
 * KEY FEATURES:
 * 1. Extracts soldCount and shopLocation from LISTING PAGE (where it's visible)
 * 2. Passes listing data to detail scraper for merge
 * 3. Uses numbered pagination
 * 4. Captcha detection and pause for manual resolution
 * 
 * Usage: node manual-run-lazada.js "keyword" [maxProducts] [maxPages]
 */

import puppeteer from 'puppeteer';
import path from 'path';
import fs from 'fs';
import { scrapeProductDetail } from './src/scraper/lazada-detail-scraper.js';
import { detectSliderCaptcha, waitForCaptchaResolution, configurePage } from './src/core/stealth.js';
import { buildSearchUrl } from './src/scraper/lazada-product-scraper.js';

// Get args
const keyword = process.argv[2] || 'laptop';
const maxProducts = process.argv[3] ? parseInt(process.argv[3]) : null; // null = unlimited
const maxPages = process.argv[4] ? parseInt(process.argv[4]) : null; // Default 10 pages

// Config
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PROFILE_PATH = path.resolve('./chrome-profile');

/**
 * Convert array of objects to CSV string
 */
function convertToCSV(data) {
    if (!data || data.length === 0) return '';
    
    // Define columns in desired order
    const columns = [
        'name', 'price', 'priceText', 'originalPrice', 
        'rating', 'ratingCount', 'soldCount',
        'shopName', 'shopLocation', 'sku',
        'productUrl', 'keyword', 'pageNumber', 'scrapedAt'
    ];
    
    // Escape CSV values
    const escapeCSV = (val) => {
        if (val === null || val === undefined) return '';
        const str = String(val);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    };
    
    // Build CSV
    const header = columns.join(',');
    const rows = data.map(item => 
        columns.map(col => escapeCSV(item[col])).join(',')
    );
    
    return [header, ...rows].join('\n');
}

/**
 * Save data to both JSON and CSV
 */
function saveResults(data, baseFilename) {
    // Save JSON
    fs.writeFileSync(`${baseFilename}.json`, JSON.stringify(data, null, 2));
    
    // Save CSV
    const csv = convertToCSV(data);
    fs.writeFileSync(`${baseFilename}.csv`, csv);
}

/**
 * Extract products with FULL data from listing page
 * Uses .Bm3ON as the product card selector (verified through browser analysis)
 * Includes: name, price, soldCount, shopLocation, productUrl
 * 
 * @param {Page} page 
 * @param {Set} scrapedUrls - Already scraped URLs to skip
 * @returns {Promise<Array>}
 */
async function extractListingProducts(page, scrapedUrls) {
    const scrapedArray = Array.from(scrapedUrls);
    
    return await page.evaluate((scraped) => {
        const products = [];
        const processedUrls = new Set(scraped);
        
        // === PRIMARY: Use .Bm3ON as product card selector (40 per page) ===
        const productCards = document.querySelectorAll('.Bm3ON');
        
        productCards.forEach((card) => {
            try {
                // --- EXTRACT PRODUCT URL ---
                const productLink = card.querySelector('a[href*="/products/"]');
                if (!productLink) return;
                
                let href = productLink.href;
                if (!href) return;
                
                // Clean URL
                href = href.split('?')[0];
                
                // Skip if already processed
                if (processedUrls.has(href) || !href.includes('/products/')) return;
                processedUrls.add(href);
                
                // --- EXTRACT NAME (from link title or text) ---
                let name = productLink.title || productLink.getAttribute('title');
                if (!name) {
                    // Look for name in card text
                    const allText = card.textContent || '';
                    const lines = allText.split('\n').map(l => l.trim()).filter(l => l.length > 10 && l.length < 150);
                    // First substantial line is usually the product name
                    name = lines.find(l => !l.match(/^Rp|^\d+%|sold|terjual/i)) || null;
                }
                
                // --- EXTRACT PRICE ---
                let priceText = null;
                let price = 0;
                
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
                
                // --- EXTRACT SOLD COUNT (span._1cEkb - found in 25/40 cards) ---
                let soldCount = null;
                const soldEl = card.querySelector('span._1cEkb');
                
                if (soldEl) {
                    const soldText = soldEl.textContent.trim();
                    // Parse "550 sold", "1.5k sold", "2K+ sold"
                    const match = soldText.match(/([\d.,]+)\s*([kKmM])?\+?\s*(?:sold|terjual)?/i);
                    if (match) {
                        let num = parseFloat(match[1].replace(',', '.'));
                        if (match[2]?.toLowerCase() === 'k') num *= 1000;
                        if (match[2]?.toLowerCase() === 'm') num *= 1000000;
                        soldCount = Math.round(num);
                    }
                }
                
                // --- EXTRACT SHOP LOCATION (span.oa6ri - found in all 40 cards) ---
                let shopLocation = null;
                const locEl = card.querySelector('span.oa6ri[title]') || card.querySelector('span.oa6ri');
                
                if (locEl) {
                    shopLocation = locEl.getAttribute('title') || locEl.textContent?.trim();
                }
                
                // Add product if valid
                if (href && (name || price > 0)) {
                    products.push({
                        name: name?.substring(0, 200) || null,
                        price,
                        priceText: priceText || null,
                        soldCount,
                        shopLocation,
                        productUrl: href,
                        source: 'listing',
                    });
                }
                
            } catch (e) {
                // Skip on error
            }
        });
        
        return products;
    }, scrapedArray);
}

async function run() {
    console.log(`\n🚀 LAZADA DETAIL SCRAPER (Interleaved Mode)`);
    console.log(`   Keyword: "${keyword}"`);
    console.log(`   Max Products: ${maxProducts || 'Unlimited'}`);
    console.log(`   Max Pages: ${maxPages}`);
    console.log(`${'='.repeat(50)}\n`);
    
    const browser = await puppeteer.launch({
        headless: false,
        executablePath: CHROME_PATH,
        userDataDir: PROFILE_PATH,
        args: [
            '--window-size=1366,768',
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
        ],
        defaultViewport: { width: 1366, height: 768 }
    });

    // Prepare output files (JSON + CSV)
    const baseFilename = `result_${keyword.replace(/\s+/g, '_')}_detail`;
    const jsonFilename = `${baseFilename}.json`;
    const csvFilename = `${baseFilename}.csv`;
    const scrapedUrls = new Set();
    let totalScraped = 0;

    // Load existing data if file exists (resume mode)
    let existingData = [];
    if (fs.existsSync(jsonFilename)) {
        try {
            existingData = JSON.parse(fs.readFileSync(jsonFilename, 'utf-8'));
            existingData.forEach(p => scrapedUrls.add(p.productUrl));
            console.log(`📂 Found existing file with ${existingData.length} items. Resuming...`);
        } catch (e) {
            console.log('⚠️ Could not parse existing file. Starting fresh.');
            existingData = [];
        }
    }

    try {
        const page = await browser.newPage();
        
        // Configure stealth
        await configurePage(page);

        // Navigate to first page
        const listingUrl = buildSearchUrl(keyword, 1);
        console.log(`📋 Navigating to: ${listingUrl}\n`);
        await page.goto(listingUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await new Promise(r => setTimeout(r, 3000));

        // Check for initial captcha
        if (await detectSliderCaptcha(page)) {
            await waitForCaptchaResolution(page);
        }

        let currentPage = 1;
        let keepGoing = true;
        
        // Handle unlimited pages (when maxPages is null or undefined)
        const effectiveMaxPages = maxPages || 100; // Default to 100 if null
        
        while (keepGoing && currentPage <= effectiveMaxPages) {
            // Check max limit
            if (maxProducts && totalScraped >= maxProducts) {
                console.log(`\n🛑 Reached max products limit (${maxProducts})`);
                break;
            }

            console.log(`\n📄 Processing Page ${currentPage}/${maxPages || '∞'}...`);
            
            // Check for captcha
            if (await detectSliderCaptcha(page)) {
                const resolved = await waitForCaptchaResolution(page);
                if (!resolved) {
                    console.log('❌ Captcha not resolved. Stopping.');
                    break;
                }
            }

            // 1. SCROLL to load lazy content
            console.log('   🔄 Scrolling to load content...');
            for (let i = 0; i < 3; i++) {
                await page.evaluate((idx) => {
                    window.scrollTo(0, document.body.scrollHeight * ((idx + 1) / 4));
                }, i);
                await new Promise(r => setTimeout(r, 1000));
            }
            await page.evaluate(() => window.scrollTo(0, 0));
            await new Promise(r => setTimeout(r, 1500));

            // 2. EXTRACT products with FULL listing data (including soldCount, shopLocation)
            const listingProducts = await extractListingProducts(page, scrapedUrls);
            console.log(`   Found ${listingProducts.length} new products to scrape`);

            // 3. SCRAPE each new product (interleaved) - pass listing data
            let consecutiveErrors = 0;
            
            for (let i = 0; i < listingProducts.length; i++) {
                const listingData = listingProducts[i];
                
                if (maxProducts && totalScraped >= maxProducts) break;
                if (scrapedUrls.has(listingData.productUrl)) continue;

                // === ANTI-DETECTION: Check for captcha every 10 products ===
                if (totalScraped > 0 && totalScraped % 10 === 0) {
                    console.log(`   ⏳ Pausing to check for captcha...`);
                    await new Promise(r => setTimeout(r, 2000));
                    
                    if (await detectSliderCaptcha(page)) {
                        console.log(`   ⚠️ Captcha detected! Please solve it manually.`);
                        const resolved = await waitForCaptchaResolution(page);
                        if (!resolved) {
                            console.log(`   ❌ Captcha not resolved. Stopping.`);
                            return; // Exit gracefully
                        }
                        console.log(`   ✅ Captcha resolved! Continuing...`);
                    }
                }
                
                // === HUMAN-LIKE BEHAVIOR: Add random longer pauses ===
                if (totalScraped > 0 && totalScraped % 5 === 0) {
                    // Random pause every 5 products (2-5 seconds)
                    const pauseMs = 2000 + Math.random() * 3000;
                    console.log(`   ☕ Short break (${(pauseMs/1000).toFixed(1)}s)...`);
                    await new Promise(r => setTimeout(r, pauseMs));
                }

                totalScraped++;
                console.log(`[${totalScraped}${maxProducts ? '/' + maxProducts : ''}] ${listingData.productUrl.substring(0, 60)}...`);

                try {
                    // Pass listing data to detail scraper for merge
                    const productData = await scrapeProductDetail(page, listingData);
                    productData.keyword = keyword;
                    productData.pageNumber = currentPage;
                    
                    // IMMEDIATE SAVE (JSON + CSV)
                    existingData.push(productData);
                    saveResults(existingData, baseFilename);
                    
                    scrapedUrls.add(listingData.productUrl);
                    consecutiveErrors = 0; // Reset error counter on success
                    
                    const displayName = (productData.name || 'N/A').substring(0, 35);
                    const displayPrice = productData.priceText || 'N/A';
                    const displayRating = productData.rating || '-';
                    const displaySold = productData.soldCount ? `${productData.soldCount} sold` : '-';
                    const displayLoc = productData.shopLocation ? productData.shopLocation.substring(0, 15) : '-';
                    console.log(`   ✅ ${displayName}... | ${displayPrice} | ⭐${displayRating} | 📦${displaySold} | 📍${displayLoc}`);
                    
                    // === HUMAN-LIKE DELAY: Variable delay between 1.5-3.5 seconds ===
                    await new Promise(r => setTimeout(r, 1500 + Math.random() * 2000));
                    
                } catch (err) {
                    console.log(`   ❌ Error: ${err.message}`);
                    scrapedUrls.add(listingData.productUrl);
                    consecutiveErrors++;
                    
                    // If we get "main frame too early" or multiple consecutive errors, it's likely rate limiting
                    if (err.message.includes('main frame') || consecutiveErrors >= 3) {
                        console.log(`   ⚠️ Possible rate limiting detected! Taking a longer break...`);
                        await new Promise(r => setTimeout(r, 10000)); // 10 second cooldown
                        
                        // Check for captcha
                        if (await detectSliderCaptcha(page)) {
                            console.log(`   ⚠️ Captcha detected! Please solve it manually.`);
                            await waitForCaptchaResolution(page);
                        }
                        
                        consecutiveErrors = 0;
                    }
                }
            }

            // 4. NAVIGATE TO NEXT PAGE (with error recovery)
            if (currentPage < effectiveMaxPages) {
                console.log(`   ➡️ Navigating to page ${currentPage + 1}...`);
                
                // Add a cooldown before navigation to prevent rate limiting
                await new Promise(r => setTimeout(r, 2000 + Math.random() * 2000));
                
                let navigationSuccess = false;
                
                for (let attempt = 0; attempt < 3 && !navigationSuccess; attempt++) {
                    try {
                        // Method 1: Click next button
                        const nextBtn = await page.$('li.ant-pagination-next:not(.ant-pagination-disabled) > button');
                        if (nextBtn) {
                            await nextBtn.click();
                            await new Promise(r => setTimeout(r, 4000));
                            navigationSuccess = true;
                        } else {
                            // Method 2: Navigate directly to next page URL
                            const nextUrl = buildSearchUrl(keyword, currentPage + 1);
                            await page.goto(nextUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
                            await new Promise(r => setTimeout(r, 4000));
                            navigationSuccess = true;
                        }
                        
                        // Check for captcha after navigation
                        if (await detectSliderCaptcha(page)) {
                            console.log(`   ⚠️ Captcha after navigation! Please solve it.`);
                            await waitForCaptchaResolution(page);
                        }
                        
                    } catch (navError) {
                        console.log(`   ⚠️ Navigation attempt ${attempt + 1} failed: ${navError.message}`);
                        if (navError.message.includes('main frame')) {
                            console.log(`   🔄 Waiting for page to stabilize...`);
                            await new Promise(r => setTimeout(r, 5000));
                        }
                    }
                }
                
                if (!navigationSuccess) {
                    console.log(`   ❌ Failed to navigate after 3 attempts. Stopping.`);
                    break;
                }
                
                currentPage++;
                
            } else {
                keepGoing = false;
            }

            // 5. Check if no new items found
            if (listingProducts.length === 0) {
                console.log(`\n🏁 No more products found. Scraping complete!`);
                keepGoing = false;
            }
        }

        // Final report
        console.log(`\n${'='.repeat(50)}`);
        console.log('📊 FINAL REPORT');
        console.log(`${'='.repeat(50)}`);
        console.log(`   Keyword: "${keyword}"`);
        console.log(`   Pages Scraped: ${currentPage}`);
        console.log(`   Total Products: ${existingData.length}`);
        console.log(`   📄 JSON: ${jsonFilename}`);
        console.log(`   📊 CSV:  ${csvFilename}`);
        console.log(`${'='.repeat(50)}\n`);

    } catch (e) {
        console.error('\n❌ FATAL ERROR:', e);
    } finally {
        console.log('👋 Closing browser...');
        await browser.close();
    }
}

run();
