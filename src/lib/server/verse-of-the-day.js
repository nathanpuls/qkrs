const source = 'https://www.biblegateway.com/votd/get/?format=json&version=NIV';

export async function fetchDailyVerse(fetcher) {
    const response = await fetcher(source, {
        headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(6000)
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('Verse feed unavailable');
    }
    const { votd } = await response.json();
    const text = votd?.rawtext?.trim();
    const reference = votd?.reference?.trim();
    if (!text || text.length > 6000 || !reference || reference.length > 120 || votd.version_id !== 'NIV') {
        throw new Error('Invalid daily verse');
    }
    const passage = new URL('https://www.biblegateway.com/passage/');
    passage.search = new URLSearchParams({ search: reference, version: 'NIV' }).toString();
    return { text, reference, version: 'NIV', url: passage.href };
}
