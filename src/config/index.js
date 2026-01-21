/**
 * Application Configuration for Lazada Scraper
 * 
 * Environment variables take precedence over defaults.
 * Copy .env.example to .env and customize as needed.
 */

export const config = {
  // Browser settings
  browser: {
    headless: process.env.HEADLESS === 'true' || false,
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu',
      '--window-size=1366,768',
      '--disable-blink-features=AutomationControlled',
      '--disable-features=site-per-process',
    ],
    profilePath: process.env.CHROME_PROFILE || './chrome-profile',
  },

  // Scraper settings
  scraper: {
    maxPagesPerJob: parseInt(process.env.MAX_PAGES, 10) || 10,
    scrollDelay: parseInt(process.env.SCROLL_DELAY, 10) || 1500,
    pageLoadDelay: parseInt(process.env.PAGE_LOAD_DELAY, 10) || 3000,
    detailPageDelay: parseInt(process.env.DETAIL_PAGE_DELAY, 10) || 2000,
  },

  // Timeouts
  timeouts: {
    navigation: parseInt(process.env.NAVIGATION_TIMEOUT, 10) || 60000,
    page: parseInt(process.env.PAGE_TIMEOUT, 10) || 120000,
    selector: parseInt(process.env.SELECTOR_TIMEOUT, 10) || 10000,
  },

  // Retry configuration
  retry: {
    attempts: parseInt(process.env.RETRY_ATTEMPTS, 10) || 3,
    backoff: {
      delay: parseInt(process.env.RETRY_DELAY, 10) || 2000,
      multiplier: parseFloat(process.env.RETRY_MULTIPLIER) || 2,
    },
  },

  // Proxy configuration (optional)
  proxy: {
    enabled: process.env.PROXY_ENABLED === 'true',
    server: process.env.PROXY_SERVER || '',
    username: process.env.PROXY_USER || '',
    password: process.env.PROXY_PASS || '',
    bypass: process.env.PROXY_BYPASS || 'localhost,127.0.0.1',
  },

  // Logging
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    pretty: process.env.LOG_PRETTY !== 'false',
  },

  // Lazada specific
  lazada: {
    baseUrl: 'https://www.lazada.co.id',
    searchUrl: 'https://www.lazada.co.id/catalog/',
    itemsPerPage: 40, // Default items per page on Lazada
  },

  // Concurrency
  maxConcurrency: parseInt(process.env.MAX_CONCURRENCY, 10) || 1,
};

/**
 * Log memory usage for monitoring
 * @param {Object} logger 
 */
export function logMemoryUsage(logger) {
  const used = process.memoryUsage();
  logger.debug({
    heapUsed: `${Math.round(used.heapUsed / 1024 / 1024)} MB`,
    heapTotal: `${Math.round(used.heapTotal / 1024 / 1024)} MB`,
    rss: `${Math.round(used.rss / 1024 / 1024)} MB`,
  }, 'Memory usage');
}

export default config;
