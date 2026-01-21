/**
 * Open Browser for Manual Login
 * 
 * Use this script to open a browser with the persistent profile.
 * This allows you to:
 * 1. Login to Lazada manually
 * 2. Accept cookies
 * 3. Pass any initial captchas
 * 
 * The session will be saved in chrome-profile/ for use by the scraper.
 * 
 * Usage: node open-browser.js
 */

import puppeteer from 'puppeteer';
import path from 'path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PROFILE_PATH = path.resolve('./chrome-profile');

async function openBrowser() {
    console.log('\n🌐 Opening browser for manual setup...');
    console.log('   Profile: ' + PROFILE_PATH);
    console.log('\n📝 Instructions:');
    console.log('   1. Login to Lazada (if needed)');
    console.log('   2. Accept any cookie prompts');
    console.log('   3. Solve any captchas');
    console.log('   4. Close browser when done');
    console.log('\n   Your session will be saved automatically.\n');
    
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

    const page = await browser.newPage();
    
    // Navigate to Lazada
    await page.goto('https://www.lazada.co.id/', { 
        waitUntil: 'domcontentloaded',
        timeout: 60000 
    });
    
    console.log('✅ Browser opened. Please complete manual setup.');
    console.log('   Press Ctrl+C or close the browser when done.\n');
    
    // Keep browser open until manually closed
    await new Promise(resolve => {
        browser.on('disconnected', resolve);
    });
    
    console.log('\n👋 Browser closed. Session saved.\n');
}

openBrowser().catch(console.error);
