export function load({ setHeaders }) {
    setHeaders({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    return {};
}
