export function singleCsvCell(csv) {
    if (!csv.trim()) return '';
    // GViz quotes the cell, doubling embedded quotes. Reject additional fields
    // or rows so a changed upstream response cannot publish the whole inbox.
    const match = /^(?:"((?:[^"]|"")*)"|([^",\r\n]*))(?:\r?\n)?$/.exec(csv.replace(/^\uFEFF/, ''));
    if (!match) throw new Error('Expected one CSV cell');
    return match[1]?.replace(/""/g, '"') ?? match[2];
}

export async function fetchInboxCell(fetcher, sheetId) {
    if (!/^[a-zA-Z0-9_-]{20,100}$/.test(sheetId ?? '')) throw new Error('Inbox source is not configured');
    const sheet = new URL('https://docs.google.com/spreadsheets/d/' + sheetId + '/gviz/tq');
    sheet.search = new URLSearchParams({ gid: '136235642', range: 'B2', headers: '0', tqx: 'out:csv' }).toString();
    const response = await fetcher(sheet, {
        headers: { 'Cache-Control': 'no-cache', Accept: 'text/csv' },
        redirect: 'manual',
        signal: AbortSignal.timeout(6000)
    });
    if (!response.ok || !/^text\/csv(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
        throw new Error('Inbox is unavailable');
    }
    const csv = await response.text();
    if (csv.length > 100_008) throw new Error('Inbox value is too large');
    return singleCsvCell(csv);
}
