# Lazada Indonesia Scraper

Production-grade scraper untuk Lazada Indonesia, dibangun dengan arsitektur yang mirror dari engine Tokopedia.

## Fitur

- 🔒 **Anti-detection** - Puppeteer stealth plugin dengan konfigurasi yang konsisten
- 📄 **JSON-LD Priority** - Ekstraksi data dari structured data sebelum fallback ke DOM
- 📱 **Numbered Pagination** - Handle paginasi bernomor (bukan infinite scroll)
- 💾 **Interleaved Save** - Simpan data langsung setelah setiap item (tidak ada data loss)
- 🔄 **Resume Support** - Lanjutkan scraping dari data yang sudah ada
- 🛡️ **Captcha Detection** - Deteksi slider captcha dan pause untuk penyelesaian manual

## Instalasi

```bash
cd lazada-scraper
npm install
```

## Setup Awal

Sebelum scraping, buka browser untuk login dan setup session:

```bash
node open-browser.js
```

1. Login ke Lazada (jika diperlukan)
2. Accept cookie prompts
3. Solve captcha jika muncul
4. Close browser

Session akan tersimpan di `chrome-profile/`.

## Penggunaan

### Scrape dengan Keyword

```bash
# Scrape semua produk (default max 10 pages)
node manual-run-lazada.js "laptop"

# Scrape dengan limit produk
node manual-run-lazada.js "laptop" 50

# Scrape dengan limit produk dan pages
node manual-run-lazada.js "laptop" 50 5
```

### Output

Hasil disimpan dalam format JSON:

```
result_laptop_detail.json
```

Contoh output:
```json
[
  {
    "name": "Laptop Gaming ASUS ...",
    "price": 15999000,
    "priceText": "Rp15.999.000",
    "rating": 4.8,
    "soldCount": 500,
    "shopName": "ASUS Official Store",
    "shopLocation": "Jakarta Pusat",
    "productUrl": "https://www.lazada.co.id/products/...",
    "keyword": "laptop",
    "pageNumber": 1,
    "scrapedAt": "2024-01-14T12:00:00.000Z"
  }
]
```

## Struktur Proyek

```
lazada-scraper/
├── manual-run-lazada.js      # Main runner script
├── open-browser.js           # Browser untuk login manual
├── package.json
├── chrome-profile/           # Persistent browser profile
├── src/
│   ├── config/
│   │   ├── selectors.js      # Lazada-specific selectors
│   │   ├── index.js          # Config loader
│   │   └── user-agents.js    # UA rotation
│   ├── core/
│   │   └── stealth.js        # Anti-detection + captcha
│   ├── scraper/
│   │   ├── lazada-product-scraper.js   # Listing scraper
│   │   └── lazada-detail-scraper.js    # Detail page scraper
│   ├── parser/
│   │   ├── lazada-html-parser.js       # HTML parser
│   │   └── lazada-data-transformer.js  # Data cleaning
│   └── utils/
│       ├── logger.js         # Pino logger
│       └── delay.js          # Human-like delays
```

## Perbedaan dengan Tokopedia Engine

| Fitur | Tokopedia | Lazada |
|-------|-----------|--------|
| Pagination | Infinite scroll + Load More | Numbered pagination |
| Selectors | `data-testid` | `data-qa-locator`, dynamic classes |
| Data Extraction | DOM parsing | JSON-LD priority → DOM fallback |
| Price Format | `Rp1.234.567` | Split spans, various formats |
| Sold Count | `1rb+ terjual` | `5K+ Sold` |
| Captcha | Uncommon | Slider captcha common |

## Troubleshooting

### Captcha Terus Muncul

1. Jalankan `node open-browser.js`
2. Browse Lazada secara manual beberapa menit
3. Solve captcha yang muncul
4. Tutup browser dan coba scraping lagi

### Tidak Ada Data Ter-extract

1. Periksa log untuk error
2. Lazada mungkin mengubah struktur HTML
3. Update selectors di `src/config/selectors.js`

### Rate Limited

1. Kurangi kecepatan scraping (edit delay di config)
2. Gunakan proxy jika tersedia
3. Batasi jumlah produk per sesi

## Environment Variables

```env
# Browser
HEADLESS=false
CHROME_PATH=/path/to/chrome

# Scraper
MAX_PAGES=10
SCROLL_DELAY=1500
PAGE_LOAD_DELAY=3000

# Logging
LOG_LEVEL=info
LOG_PRETTY=true

# Proxy (optional)
PROXY_ENABLED=false
PROXY_SERVER=http://proxy:8080
PROXY_USER=username
PROXY_PASS=password
```

## License

MIT
