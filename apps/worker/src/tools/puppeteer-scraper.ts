import puppeteer from 'puppeteer';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { config } from '../config.js';

export interface ScrapeResult {
  url: string;
  title: string;
  description: string;
  content: string;
  screenshot?: string; // base64
  scrapedAt: number;
}

export async function scrapeUrl(url: string, takeScreenshot = false): Promise<ScrapeResult> {
  const browser = await puppeteer.launch({
    headless: config.NODE_ENV !== 'development',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  });

  let timedOut = false;
  const timeout = setTimeout(async () => {
    timedOut = true;
    await browser.close().catch(() => null);
  }, config.PUPPETEER_TIMEOUT);

  try {
    const page = await browser.newPage();
    await page.setUserAgent(
      'Mozilla/5.0 (compatible; FlowtrideOS/1.0; +https://flowtide.os/bot)',
    );
    await page.setViewport({ width: 1280, height: 800 });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: config.PUPPETEER_TIMEOUT - 5000 });

    const html = await page.content();
    const pageTitle = await page.title();
    const metaDesc = await page
      .$eval('meta[name="description"]', (el) => el.getAttribute('content') ?? '')
      .catch(() => '');

    let screenshot: string | undefined;
    if (takeScreenshot) {
      const buf = await page.screenshot({ type: 'png', fullPage: false });
      screenshot = Buffer.from(buf).toString('base64');
    }

    // Extract main article content using Readability
    const dom = new JSDOM(html, { url });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    return {
      url,
      title: article?.title ?? pageTitle,
      description: metaDesc,
      content: article?.textContent?.trim() ?? html.replace(/<[^>]+>/g, ' ').trim(),
      screenshot,
      scrapedAt: Date.now(),
    };
  } finally {
    clearTimeout(timeout);
    if (!timedOut) {
      await browser.close().catch(() => null);
    }
  }
}
