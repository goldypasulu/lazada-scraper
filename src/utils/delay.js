/**
 * Human-like Delay Utilities
 * 
 * Adds randomization to avoid detection patterns.
 */

/**
 * Wait for a random delay within a range
 * @param {number} min - Minimum milliseconds
 * @param {number} max - Maximum milliseconds
 * @returns {Promise<void>}
 */
export function randomDelay(min = 500, max = 1500) {
  const delay = min + Math.random() * (max - min);
  return new Promise(resolve => setTimeout(resolve, delay));
}

/**
 * Human-like delay (1-3 seconds)
 * @returns {Promise<void>}
 */
export function humanDelay() {
  return randomDelay(1000, 3000);
}

/**
 * Short delay for rapid actions (300-800ms)
 * @returns {Promise<void>}
 */
export function shortDelay() {
  return randomDelay(300, 800);
}

/**
 * Long pause for page loads (3-6 seconds)
 * @returns {Promise<void>}
 */
export function longPause() {
  return randomDelay(3000, 6000);
}

/**
 * Wait for exact milliseconds
 * @param {number} ms 
 * @returns {Promise<void>}
 */
export function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Scroll delay (1-2 seconds)
 * @returns {Promise<void>}
 */
export function scrollDelay() {
  return randomDelay(1000, 2000);
}

export default {
  randomDelay,
  humanDelay,
  shortDelay,
  longPause,
  wait,
  scrollDelay,
};
