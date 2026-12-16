import { SaxesParser } from 'saxes';

export const feed = 'https://www.techmeme.com/feed.xml';
const maxFeedBytes = 1024 * 1024;
const ai = /\b(?:ai|a\.i\.|artificial intelligence|llms?|language models?|frontier models?|openai|chatgpt|anthropic|claude|gemini|deepseek|gpt[- ]?\d|copilot|llama|grok|mistral|midjourney|sora|veo|qwen|codex|hugging face)\b/i;
const routine = /\b(?:raises?|raised|funding round|valuation|series [a-f]|reportedly in talks|reportedly plans|share price|stock price|best ai|how to use)\b/i;

export function parseAiNews(xml) {
    const items = [];
    let item = null;
    let stack = [];
    const parser = new SaxesParser();
    parser.on('doctype', () => { throw new Error('Unexpected RSS doctype'); });
    parser.on('opentag', ({ name }) => {
        stack.push(name);
        if (stack.join('/') === 'rss/channel/item') item = {};
    });
    const text = value => {
        const key = stack[3];
        if (item && stack.length === 4 && ['title', 'link', 'pubDate'].includes(key)) {
            item[key] = (item[key] ?? '') + value;
        }
    };
    parser.on('text', text);
    parser.on('cdata', text);
    parser.on('closetag', () => {
        if (item && stack.length === 3) {
            const match = /^(.*) \((?:[^()/]+\/)?([^()]+)\)$/s.exec(item.title?.trim() ?? '');
            const title = (match?.[1] ?? item.title ?? '').replace(/\s+/g, ' ').trim();
            const publisher = match?.[2].trim().slice(0, 80) || 'Techmeme';
            const url = item.link?.trim();
            const time = Date.parse(item.pubDate);
            if (title && title.length <= 400 && ai.test(title) && !routine.test(title) &&
                /^https:\/\/www\.techmeme\.com\/\d{6}\/p\d+#a\d{6}p\d+$/.test(url) && Number.isFinite(time)) {
                items.push({ title, publisher, url, time });
            }
            item = null;
        }
        stack.pop();
    });
    parser.write(xml).close();
    const seen = new Set();
    return items.sort((a, b) => b.time - a.time).filter(({ url }) => {
        if (seen.has(url)) return false;
        seen.add(url);
        return true;
    }).slice(0, 8).map(({ time, ...story }) => ({ ...story, publishedAt: new Date(time).toISOString() }));
}

export async function fetchAiNews(fetcher) {
    const response = await fetcher(feed, {
        headers: { accept: 'application/rss+xml, application/xml;q=0.9' },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok || !response.body) throw new Error('RSS not available');
    let size = 0;
    let xml = '';
    const decoder = new TextDecoder();
    const stream = response.body.getReader();
    try {
        while (true) {
            const { value, done } = await stream.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxFeedBytes) throw new Error('RSS is too large');
            xml += decoder.decode(value, { stream: true });
        }
    } finally {
        await stream.cancel().catch(() => {});
    }
    xml += decoder.decode();
    if (!/<rss\b/i.test(xml)) throw new Error('Expected RSS');
    return parseAiNews(xml);
}
