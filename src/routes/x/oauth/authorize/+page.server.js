export function load({ setHeaders }) {
    setHeaders({
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "frame-ancestors 'none'",
        'Referrer-Policy': 'no-referrer'
    });
    return {};
}
