const sheet = 'https://docs.google.com/spreadsheets/d/15JTaedzH2ZfT2FAb7FduyMg37aBCHTKborM7E0y8nts/gviz/tq?gid=136235642&range=B2&headers=0&tqx=out%3Acsv';

export function singleCsvCell(csv) {
    if (!csv.trim()) return '';
    // GViz quotes the cell, doubling embedded quotes. Reject additional fields
    // or rows so a changed upstream response cannot publish the whole inbox.
    const match = /^(?:"((?:[^"]|"")*)"|([^",\r\n]*))(?:\r?\n)?$/.exec(csv.replace(/^\uFEFF/, ''));
    if (!match) throw new Error('Expected one CSV cell');
    return match[1]?.replace(/""/g, '"') ?? match[2];
}

export async function fetchInboxCell(fetcher) {
    const response = await fetcher(sheet, {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(6000)
    });
    if (!response.ok || !/^text\/csv(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
        throw new Error('Inbox is unavailable');
    }
    const csv = await response.text();
    if (csv.length > 100_008) throw new Error('Inbox value is too large');
    return singleCsvCell(csv);
}
