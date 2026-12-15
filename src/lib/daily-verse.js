const gateway = 'https://www.biblegateway.com/';

export function bindDailyVerse(root) {
    const targets = [...root.querySelectorAll('[data-note-daily-verse]')];
    if (!targets.length) return () => {};
    const controller = new AbortController();
    const doc = root.ownerDocument;
    fetch('/x/verse-of-the-day', { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error('Unavailable');
        const { text, reference, version, url } = await response.json();
        const passage = new URL(url);
        if (passage.origin !== 'https://www.biblegateway.com' || passage.pathname !== '/passage/' ||
            ![text, reference, version].every(value => typeof value === 'string' && value)) throw new Error('Invalid verse');
        if (controller.signal.aborted) return;
        for (const target of targets) {
            const verse = doc.createElement('p');
            verse.textContent = text;
            const attribution = doc.createElement('p');
            const link = doc.createElement('a');
            link.href = passage.href;
            link.textContent = reference + ' (' + version + ')';
            const credit = doc.createElement('a');
            credit.href = gateway;
            credit.textContent = 'Powered by BibleGateway.com';
            const small = doc.createElement('small');
            small.append(credit);
            attribution.append(link, doc.createElement('br'), small);
            target.replaceChildren(verse, attribution);
        }
    }).catch(() => {
        if (controller.signal.aborted) return;
        for (const target of targets) {
            const link = doc.createElement('a');
            link.href = gateway + 'verseoftheday/';
            link.textContent = 'Read the Verse of the Day on Bible Gateway';
            target.replaceChildren('Couldn’t load today’s verse. ', link);
        }
    });
    return () => controller.abort();
}
