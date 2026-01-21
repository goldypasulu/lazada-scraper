# Tutorial: Membuat Lazada Scraper dengan Puppeteer

## Daftar Isi
1. [Apa yang Puppeteer Sediakan vs Kita Buat](#apa-yang-puppeteer-sediakan-vs-kita-buat)
2. [Step 1: Inisialisasi Project](#step-1-inisialisasi-project)
3. [Step 2: Install Dependencies](#step-2-install-dependencies)
4. [Step 3: Struktur Folder](#step-3-struktur-folder)
5. [Step 4: Membuat File-File Konfigurasi](#step-4-membuat-file-file-konfigurasi)
6. [Step 5: Membuat Core Stealth Module](#step-5-membuat-core-stealth-module)
7. [Step 6: Membuat Scraper Logic](#step-6-membuat-scraper-logic)
8. [Step 7: Membuat Main Runner](#step-7-membuat-main-runner)

---

## Apa yang Puppeteer Sediakan vs Kita Buat

### 🤖 Puppeteer Sediakan (dari `node_modules/`):

| File/Folder | Fungsi |
|-------------|--------|
| `node_modules/puppeteer/` | Library utama |
| `node_modules/puppeteer-core/` | Core engine |
| Chrome browser (auto-download) | Browser untuk scraping |

**Puppeteer memberikan API seperti:**
```javascript
puppeteer.launch()      // Buka browser
page.goto(url)          // Navigasi ke URL
page.click(selector)    // Klik element
page.evaluate(fn)       // Jalankan JavaScript di browser
page.$(selector)        // Query selector
```

### 👨‍💻 Kita Buat Sendiri:

| File | Fungsi |
|------|--------|
| `package.json` | Project configuration |
| `manual-run-lazada.js` | Main runner script |
| `src/config/*.js` | Konfigurasi & selectors |
| `src/core/stealth.js` | Anti-detection logic |
| `src/scraper/*.js` | Scraping logic |
| `src/parser/*.js` | Data parsing |
| `src/utils/*.js` | Helper functions |
| `chrome-profile/` | Browser session (auto-generated) |

---

## Step 1: Inisialisasi Project

```bash
# 1. Buat folder project
mkdir lazada-scraper
cd lazada-scraper

# 2. Inisialisasi npm project
npm init -y

# 3. Edit package.json untuk ES Modules
```

**Edit `package.json`:**
```json
{
  "name": "lazada-scraper",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "scrape": "node manual-run-lazada.js"
  }
}
```

> **Note:** `"type": "module"` penting untuk menggunakan `import/export` syntax

---

## Step 2: Install Dependencies

```bash
# Core dependencies
npm install puppeteer puppeteer-extra puppeteer-extra-plugin-stealth

# Parsing & utilities
npm install cheerio pino dotenv
```

**Apa fungsi masing-masing?**

| Package | Fungsi |
|---------|--------|
| `puppeteer` | Kontrol browser Chrome |
| `puppeteer-extra` | Plugin system untuk Puppeteer |
| `puppeteer-extra-plugin-stealth` | Bypass bot detection |
| `cheerio` | Parse HTML (seperti jQuery) |
| `pino` | Logging |
| `dotenv` | Environment variables |

---

## Step 3: Struktur Folder

```bash
# Buat struktur folder
mkdir -p src/config src/core src/scraper src/parser src/utils
```

**Struktur final:**
```
lazada-scraper/
├── package.json           # <-- Kita buat (Step 1)
├── .gitignore             # <-- Kita buat
├── manual-run-lazada.js   # <-- Kita buat (main entry)
├── open-browser.js        # <-- Kita buat (helper)
├── node_modules/          # <-- npm install (otomatis)
├── chrome-profile/        # <-- Puppeteer buat (otomatis)
└── src/
    ├── config/
    │   ├── index.js       # <-- Kita buat
    │   ├── selectors.js   # <-- Kita buat
    │   └── user-agents.js # <-- Kita buat
    ├── core/
    │   └── stealth.js     # <-- Kita buat
    ├── scraper/
    │   ├── lazada-product-scraper.js  # <-- Kita buat
    │   └── lazada-detail-scraper.js   # <-- Kita buat
    ├── parser/
    │   ├── lazada-html-parser.js      # <-- Kita buat
    │   └── lazada-data-transformer.js # <-- Kita buat
    └── utils/
        ├── logger.js      # <-- Kita buat
        └── delay.js       # <-- Kita buat
```

---

## Step 4: Membuat File-File Konfigurasi

### 4.1 `src/config/user-agents.js`

```javascript
// Daftar User-Agent untuk rotasi (agar tidak terdeteksi bot)
export const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  // ... tambahkan lebih banyak
];
```

### 4.2 `src/config/selectors.js`

```javascript
// DOM selectors untuk extract data dari Lazada
export const SELECTORS = {
  productCard: {
    primary: '.Bm3ON',  // Class product card di listing
    fallbacks: ['[data-qa-locator="product-item"]']
  },
  soldCount: {
    primary: 'span._1cEkb',  // Class untuk "550 sold"
  },
  shopLocation: {
    primary: 'span.oa6ri',  // Class untuk lokasi toko
  },
  // ... selectors lainnya
};

export function getSelectorVariants(field) {
  const sel = SELECTORS[field];
  return sel ? [sel.primary, ...(sel.fallbacks || [])] : [];
}
```

### 4.3 `src/utils/logger.js`

```javascript
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: {
    target: 'pino-pretty',
    options: { colorize: true }
  }
});

export const scraperLogger = logger.child({ component: 'scraper' });
```

---

## Step 5: Membuat Core Stealth Module

### `src/core/stealth.js`

```javascript
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { USER_AGENTS } from '../config/user-agents.js';

// Aktifkan stealth plugin
puppeteer.use(StealthPlugin());

/**
 * Konfigurasi page agar tidak terdeteksi sebagai bot
 */
export async function configurePage(page) {
  // 1. Set User-Agent random
  const userAgent = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  await page.setUserAgent(userAgent);
  
  // 2. Set viewport seperti browser normal
  await page.setViewport({ width: 1366, height: 768 });
  
  // 3. Override navigator.webdriver (deteksi bot utama)
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined
    });
  });
  
  return page;
}

/**
 * Deteksi captcha slider Lazada
 */
export async function detectSliderCaptcha(page) {
  try {
    return await page.evaluate(() => {
      // Cek element captcha
      if (document.querySelector('#nc_1_wrapper')) return true;
      // Cek text captcha
      const text = document.body.innerText.toLowerCase();
      if (text.includes('slide to verify')) return true;
      return false;
    });
  } catch {
    return false;
  }
}

/**
 * Tunggu user solve captcha manual
 */
export async function waitForCaptchaResolution(page, maxWaitMs = 300000) {
  console.log('⚠️ CAPTCHA! Silakan solve manual di browser...');
  
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitMs) {
    await new Promise(r => setTimeout(r, 5000));
    if (!await detectSliderCaptcha(page)) {
      console.log('✅ Captcha solved!');
      return true;
    }
  }
  return false;
}

export default puppeteer;
```

---

## Step 6: Membuat Scraper Logic

### `src/scraper/lazada-detail-scraper.js`

```javascript
import { scraperLogger as logger } from '../utils/logger.js';

/**
 * Scrape detail produk dari halaman detail
 */
export async function scrapeProductDetail(page, listingData) {
  const productUrl = typeof listingData === 'string' 
    ? listingData 
    : listingData.productUrl;
  
  try {
    // 1. Navigasi ke halaman detail
    await page.goto(productUrl, { 
      waitUntil: 'domcontentloaded',
      timeout: 30000 
    });
    
    // 2. Tunggu load
    await new Promise(r => setTimeout(r, 3000));
    
    // 3. Extract data dari page
    const detailData = await page.evaluate(() => {
      // Coba ambil dari window.__moduleData__ (paling reliable)
      if (window.__moduleData__) {
        const root = window.__moduleData__.data?.root?.fields;
        if (root) {
          return {
            name: root.product?.title || null,
            price: root.skuInfos?.[0]?.price?.salePrice?.value || 0,
            rating: root.product?.rating?.score || null,
            shopName: root.seller?.name || null,
            source: 'moduleData'
          };
        }
      }
      
      // Fallback: ambil dari DOM
      return {
        name: document.querySelector('h1')?.textContent || null,
        price: 0,
        source: 'dom-fallback'
      };
    });
    
    // 4. Merge dengan data dari listing (soldCount, location)
    return {
      ...listingData,
      ...detailData,
      productUrl,
      scrapedAt: new Date().toISOString()
    };
    
  } catch (error) {
    logger.error({ productUrl, error: error.message }, 'Scrape failed');
    return { ...listingData, error: error.message };
  }
}
```

---

## Step 7: Membuat Main Runner

### `manual-run-lazada.js`

```javascript
import puppeteer from 'puppeteer';
import path from 'path';
import fs from 'fs';
import { scrapeProductDetail } from './src/scraper/lazada-detail-scraper.js';
import { detectSliderCaptcha, waitForCaptchaResolution, configurePage } from './src/core/stealth.js';

// Config
const keyword = process.argv[2] || 'laptop';
const maxProducts = parseInt(process.argv[3]) || 10;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PROFILE_PATH = path.resolve('./chrome-profile');

async function run() {
  console.log(`🚀 Starting scrape: "${keyword}" (max ${maxProducts})`);
  
  // 1. Launch browser
  const browser = await puppeteer.launch({
    headless: false,           // Visible browser
    executablePath: CHROME_PATH,
    userDataDir: PROFILE_PATH, // Persistent session
    args: ['--window-size=1366,768']
  });
  
  const page = await browser.newPage();
  await configurePage(page);  // Apply anti-detection
  
  // 2. Navigate to search
  const url = `https://www.lazada.co.id/catalog/?q=${encodeURIComponent(keyword)}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 3000));
  
  // 3. Check captcha
  if (await detectSliderCaptcha(page)) {
    await waitForCaptchaResolution(page);
  }
  
  // 4. Extract product cards
  const products = await page.evaluate(() => {
    const cards = document.querySelectorAll('.Bm3ON');
    return Array.from(cards).map(card => {
      const link = card.querySelector('a[href*="/products/"]');
      return {
        productUrl: link?.href?.split('?')[0],
        soldCount: parseInt(card.querySelector('span._1cEkb')?.textContent) || null,
        shopLocation: card.querySelector('span.oa6ri')?.textContent || null
      };
    }).filter(p => p.productUrl);
  });
  
  console.log(`Found ${products.length} products`);
  
  // 5. Scrape each detail page
  const results = [];
  for (let i = 0; i < Math.min(products.length, maxProducts); i++) {
    console.log(`[${i+1}/${maxProducts}] Scraping...`);
    const data = await scrapeProductDetail(page, products[i]);
    results.push(data);
    
    // Save immediately
    fs.writeFileSync(
      `result_${keyword}_detail.json`, 
      JSON.stringify(results, null, 2)
    );
    
    // Delay
    await new Promise(r => setTimeout(r, 2000 + Math.random() * 2000));
  }
  
  console.log(`✅ Done! Scraped ${results.length} products`);
  await browser.close();
}

run();
```

---

## Cara Menjalankan

```bash
# Scrape 20 produk laptop
node manual-run-lazada.js "laptop" 20

# Scrape 50 produk handphone
node manual-run-lazada.js "handphone" 50
```

---

## Ringkasan: Puppeteer vs Custom Code

```
┌─────────────────────────────────────────────────────────────┐
│                    PUPPETEER PROVIDES                       │
├─────────────────────────────────────────────────────────────┤
│  • puppeteer.launch()    → Buka browser                     │
│  • page.goto()           → Navigasi                         │
│  • page.evaluate()       → Run JS di browser                │
│  • page.click()          → Klik element                     │
│  • page.$()              → Query selector                   │
│  • page.setUserAgent()   → Set User-Agent                   │
│  • chrome-profile/       → Browser session storage          │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                    KITA BUAT SENDIRI                        │
├─────────────────────────────────────────────────────────────┤
│  • Selectors (.Bm3ON, span._1cEkb)  → Dari inspect element  │
│  • Extraction logic                  → Bagaimana parse data │
│  • Anti-detection config             → Bypass bot detection │
│  • Data transformation               → Clean & format data  │
│  • Error handling                    → Handle captcha, dll  │
│  • Save to file                      → JSON output          │
└─────────────────────────────────────────────────────────────┘
```

---

## Tips Penting

1. **Selectors bisa berubah** - Lazada sering update class names
2. **Jangan terlalu cepat** - Delay 2-4 detik antar request
3. **Handle captcha** - Butuh manual intervention
4. **Gunakan persistent profile** - Agar login session tersimpan
5. **Test di visible mode dulu** - `headless: false` untuk debug
