/**
 * Stealth Configuration for Lazada - HARDENED VERSION
 * 
 * Adapted from Tokopedia engine with additional Lazada-specific checks:
 * 1. Slider captcha detection
 * 2. Alibaba/Alidayu anti-bot detection
 * 3. Platform header consistency
 */

import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { USER_AGENTS } from '../config/user-agents.js';
import { logger } from '../utils/logger.js';
import { getSelectorVariants } from '../config/selectors.js';

// Apply stealth plugin with all evasions
const stealth = StealthPlugin();
puppeteer.use(stealth);

/**
 * User-Agent to Platform mapping
 * Critical: These MUST match or detection is triggered
 */
const UA_PLATFORM_MAP = {
  'Windows NT': { 
    platform: 'Windows', 
    platformVersion: '"15.0.0"',
    uaPlatform: '"Windows"',
  },
  'Macintosh': { 
    platform: 'MacIntel', 
    platformVersion: '"14.0.0"',
    uaPlatform: '"macOS"',
  },
  'Linux': { 
    platform: 'Linux x86_64', 
    platformVersion: '"6.5.0"',
    uaPlatform: '"Linux"',
  },
};

/**
 * Extract browser info from user agent string
 */
function parseBrowserFromUA(userAgent) {
  const chromeMatch = userAgent.match(/Chrome\/(\d+)/);
  const edgeMatch = userAgent.match(/Edg\/(\d+)/);

  if (edgeMatch) {
    return { browser: 'Edge', version: edgeMatch[1], isChromium: true };
  }
  if (chromeMatch && !userAgent.includes('Edg/')) {
    return { browser: 'Chrome', version: chromeMatch[1], isChromium: true };
  }

  return { browser: 'Chrome', version: '120', isChromium: true };
}

/**
 * Get platform info that matches the user agent
 */
function getPlatformFromUA(userAgent) {
  for (const [key, value] of Object.entries(UA_PLATFORM_MAP)) {
    if (userAgent.includes(key)) {
      return value;
    }
  }
  return UA_PLATFORM_MAP['Windows NT'];
}

/**
 * Generate consistent Client Hints headers from User-Agent
 */
function generateClientHints(userAgent) {
  const browser = parseBrowserFromUA(userAgent);
  const platform = getPlatformFromUA(userAgent);
  const isMobile = userAgent.includes('Mobile');

  let secChUa;
  if (browser.browser === 'Chrome') {
    secChUa = `"Not_A Brand";v="8", "Chromium";v="${browser.version}", "Google Chrome";v="${browser.version}"`;
  } else if (browser.browser === 'Edge') {
    secChUa = `"Not_A Brand";v="8", "Chromium";v="${browser.version}", "Microsoft Edge";v="${browser.version}"`;
  } else {
    secChUa = `"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"`;
  }

  return {
    secChUa,
    secChUaMobile: isMobile ? '?1' : '?0',
    secChUaPlatform: platform.uaPlatform,
    secChUaPlatformVersion: platform.platformVersion,
    platform: platform.platform,
    isChromium: browser.isChromium,
  };
}

/**
 * Get viewport dimensions that match the platform
 */
function getViewportForPlatform(userAgent) {
  const desktopViewports = [
    { width: 1920, height: 1080 },
    { width: 1536, height: 864 },
    { width: 1440, height: 900 },
    { width: 1366, height: 768 },
  ];

  const viewport = desktopViewports[Math.floor(Math.random() * desktopViewports.length)];
  
  // Add slight randomization
  viewport.width += Math.floor(Math.random() * 20) - 10;
  viewport.height += Math.floor(Math.random() * 20) - 10;

  return viewport;
}

/**
 * Pick a random desktop user agent
 */
function getRandomDesktopUserAgent() {
  const desktopAgents = USER_AGENTS.filter(
    (ua) => !ua.includes('Mobile') && !ua.includes('iPhone') && !ua.includes('Android')
  );
  return desktopAgents[Math.floor(Math.random() * desktopAgents.length)];
}

/**
 * Configure a page with CONSISTENT anti-detection measures
 * All headers and properties must match the user agent
 */
export async function configurePage(page) {
  const userAgent = getRandomDesktopUserAgent();
  const clientHints = generateClientHints(userAgent);
  const viewport = getViewportForPlatform(userAgent);
  const platform = getPlatformFromUA(userAgent);

  logger.debug({ 
    userAgent: userAgent.substring(0, 50) + '...', 
    platform: platform.platform,
  }, 'Configuring page with matched UA/Platform');

  // Set user agent
  await page.setUserAgent(userAgent);

  // Set viewport
  await page.setViewport({
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    hasTouch: false,
    isLandscape: true,
    isMobile: false,
  });

  // Override navigator properties
  await page.evaluateOnNewDocument((config) => {
    // Override webdriver - critical check
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
      configurable: true,
    });

    delete navigator.__proto__.webdriver;

    // Override platform
    Object.defineProperty(navigator, 'platform', {
      get: () => config.platform,
      configurable: true,
    });

    // Override userAgentData for Chromium
    if (config.isChromium && navigator.userAgentData) {
      Object.defineProperty(navigator, 'userAgentData', {
        get: () => ({
          brands: [
            { brand: 'Not_A Brand', version: '8' },
            { brand: 'Chromium', version: '120' },
            { brand: 'Google Chrome', version: '120' },
          ],
          mobile: false,
          platform: config.platformName,
          getHighEntropyValues: async () => ({
            architecture: 'x86',
            bitness: '64',
            brands: [
              { brand: 'Not_A Brand', version: '8' },
              { brand: 'Chromium', version: '120' },
              { brand: 'Google Chrome', version: '120' },
            ],
            fullVersionList: [
              { brand: 'Not_A Brand', version: '8.0.0.0' },
              { brand: 'Chromium', version: '120.0.6099.109' },
              { brand: 'Google Chrome', version: '120.0.6099.109' },
            ],
            mobile: false,
            model: '',
            platform: config.platformName,
            platformVersion: config.platformVersion,
            uaFullVersion: '120.0.6099.109',
          }),
        }),
        configurable: true,
      });
    }

    // Override languages - Indonesian
    Object.defineProperty(navigator, 'languages', {
      get: () => ['id-ID', 'id', 'en-US', 'en'],
      configurable: true,
    });

    // Override plugins
    Object.defineProperty(navigator, 'plugins', {
      get: () => {
        const plugins = [
          { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
          { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
          { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' },
        ];
        plugins.length = 3;
        return plugins;
      },
      configurable: true,
    });

    // Override permissions query
    const originalQuery = window.navigator.permissions.query;
    window.navigator.permissions.query = (parameters) => {
      if (parameters.name === 'notifications') {
        return Promise.resolve({ state: Notification.permission });
      }
      return originalQuery.call(window.navigator.permissions, parameters);
    };

    // Add realistic window.chrome object
    Object.defineProperty(window, 'chrome', {
      get: () => ({
        runtime: {
          connect: () => {},
          sendMessage: () => {},
        },
        loadTimes: () => ({
          requestTime: Date.now() / 1000 - Math.random() * 100,
          startLoadTime: Date.now() / 1000 - Math.random() * 50,
          commitLoadTime: Date.now() / 1000 - Math.random() * 10,
          finishDocumentLoadTime: Date.now() / 1000 - Math.random() * 5,
          finishLoadTime: Date.now() / 1000,
          firstPaintTime: Date.now() / 1000 - Math.random() * 3,
          firstPaintAfterLoadTime: 0,
          navigationType: 'Other',
        }),
        csi: () => ({
          startE: Date.now() - Math.floor(Math.random() * 5000),
          onloadT: Date.now(),
          pageT: Math.floor(Math.random() * 5000),
          tran: 15,
        }),
        app: {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        },
      }),
      configurable: true,
    });

    // Remove automation indicators from Error stack
    const originalError = Error;
    window.Error = function(...args) {
      const error = new originalError(...args);
      const stack = error.stack;
      if (stack && stack.includes('puppeteer')) {
        error.stack = stack.replace(/puppeteer/gi, 'chrome');
      }
      return error;
    };
    window.Error.prototype = originalError.prototype;
  }, {
    platform: platform.platform,
    platformName: clientHints.secChUaPlatform.replace(/"/g, ''),
    platformVersion: clientHints.secChUaPlatformVersion.replace(/"/g, ''),
    isChromium: clientHints.isChromium,
  });

  // Set HTTP headers
  const headers = {
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Encoding': 'gzip, deflate, br',
  };

  if (clientHints.isChromium && clientHints.secChUa) {
    headers['sec-ch-ua'] = clientHints.secChUa;
    headers['sec-ch-ua-mobile'] = clientHints.secChUaMobile;
    headers['sec-ch-ua-platform'] = clientHints.secChUaPlatform;
  }

  await page.setExtraHTTPHeaders(headers);

  logger.debug({ viewport, platform: platform.platform }, 'Page configured with anti-detection');

  return page;
}

/**
 * Detect if Lazada slider captcha is present
 * 
 * @param {Page} page - Puppeteer page
 * @returns {Promise<boolean>}
 */
export async function detectSliderCaptcha(page) {
  try {
    const captchaSelectors = getSelectorVariants('captcha');
    
    const captchaExists = await page.evaluate((selectors) => {
      for (const sel of selectors) {
        try {
          if (document.querySelector(sel)) {
            return true;
          }
        } catch {}
      }
      
      // Additional checks for Alibaba/Lazada specific captcha
      const bodyText = document.body?.innerText?.toLowerCase() || '';
      if (bodyText.includes('slide to verify') || 
          bodyText.includes('geser untuk verifikasi') ||
          bodyText.includes('please verify')) {
        return true;
      }
      
      return false;
    }, captchaSelectors);

    if (captchaExists) {
      logger.warn('Slider captcha detected on page');
    }

    return captchaExists;
  } catch (error) {
    // Handle navigation/context destroyed errors
    if (error.message.includes('context') || 
        error.message.includes('navigation') ||
        error.message.includes('detached') ||
        error.message.includes('frame')) {
      logger.debug('Page navigated during captcha check - assuming resolved');
      return false; // Page navigated, captcha likely resolved
    }
    throw error;
  }
}

/**
 * Wait for manual captcha resolution
 * Handles page navigation after captcha is solved
 * 
 * @param {Page} page 
 * @param {number} maxWaitMs - Maximum wait time (default 5 minutes)
 * @returns {Promise<boolean>} - true if captcha was resolved
 */
export async function waitForCaptchaResolution(page, maxWaitMs = 300000) {
  const startTime = Date.now();
  const checkInterval = 5000; // Check every 5 seconds
  
  console.log('\n⚠️  CAPTCHA DETECTED!');
  console.log('   Please solve the captcha manually in the browser.');
  console.log(`   Waiting up to ${maxWaitMs / 60000} minutes...\n`);
  
  while (Date.now() - startTime < maxWaitMs) {
    await new Promise(r => setTimeout(r, checkInterval));
    
    try {
      const stillHasCaptcha = await detectSliderCaptcha(page);
      if (!stillHasCaptcha) {
        console.log('✅ Captcha resolved! Continuing...\n');
        // Wait a bit for page to stabilize after captcha resolution
        await new Promise(r => setTimeout(r, 3000));
        return true;
      }
    } catch (error) {
      // If we get context/navigation errors, it means page navigated (captcha was solved!)
      if (error.message.includes('context') || 
          error.message.includes('navigation') ||
          error.message.includes('detached') ||
          error.message.includes('frame')) {
        console.log('✅ Page navigated - captcha assumed resolved! Continuing...\n');
        // Wait for new page to stabilize
        await new Promise(r => setTimeout(r, 5000));
        return true;
      }
      logger.error({ error: error.message }, 'Error checking captcha');
    }
    
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    console.log(`   Still waiting for captcha... (${elapsed}s)`);
  }
  
  console.log('\n❌ Captcha timeout. Please check the browser.\n');
  return false;
}

/**
 * Verify that stealth configuration is working
 * 
 * @param {Page} page 
 * @returns {Promise<Object>}
 */
export async function verifyStealthConfiguration(page) {
  const results = await page.evaluate(() => {
    const checks = {
      webdriver: navigator.webdriver,
      webdriverInProto: 'webdriver' in navigator.__proto__,
      platform: navigator.platform,
      languages: navigator.languages,
      pluginCount: navigator.plugins.length,
      hasChrome: !!window.chrome,
      hasChromeRuntime: !!window.chrome?.runtime,
    };
    return checks;
  });

  const passed = 
    results.webdriver === undefined &&
    !results.webdriverInProto &&
    results.pluginCount >= 3 &&
    results.hasChrome;

  if (!passed) {
    logger.warn({ results }, 'Stealth verification FAILED - detection likely');
  } else {
    logger.info({ results }, 'Stealth verification PASSED');
  }

  return { passed, results };
}

/**
 * Get the stealth-configured puppeteer instance
 */
export function getPuppeteer() {
  return puppeteer;
}

export default puppeteer;
