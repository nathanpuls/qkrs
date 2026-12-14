export function formatTextForView(text) {
    if (!text) return "";

    // Escape HTML first
    let escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    // Line breaks
    escaped = escaped.replace(/\n/g, "<br>");

    // Hashtags: convert #tag into internal hashtag pages using URL param (e.g., /x/hashtag/?tag=tag)
    // Only match hashtags as word tokens (letters/digits/-/_), not part of a larger word
    escaped = escaped.replace(/(^|[\s>])#([A-Za-z0-9\-_]+)(?=\s|<br>|$|[.,!?:;])/g, (m, prefix, tag) => {
        const t = encodeURIComponent(tag.toLowerCase());
        return `${prefix}<a href="/x/hashtag/?tag=${t}">#${tag}</a>`;
    });

    // System file names can contain periods. Match those before ordinary slash
    // links, which treat a period as punctuation.
    escaped = escaped.replace(/(<a\b[^>]*>[\s\S]*?<\/a>)|(^|[\s>])(\/x\/(?:[\w-]+\/)*[\w.-]+\.[a-z0-9]+(?:\?[^\s<"'()]+)?)(?=\s|<br>|$|[.,!?:;)])/gi,
        (match, anchor, prefix, path) => anchor || prefix + '<a href="' + path + '">' + path.split('/').pop() + '</a>');

    // Slash-paths (e.g., /xmas or /foo/bar) -> internal links
    // Matches a leading slash and subsequent path segments, stops before whitespace, <br>, end, or punctuation
    escaped = escaped.replace(/(^|[\s>])(\/(?:[a-zA-Z0-9_-]|[^\x00-\x7f\s])(?:[a-zA-Z0-9/_-]|[^\x00-\x7f\s])*)(?=\s|<br>|$|[.,!?:;])/gu, (m, prefix, path) => {
        // Show only the last segment (no slash) as link text
        const display = path.split('/').pop();
        return `${prefix}<a href="${path}" >${display}</a>`;
    });

    // Addresses moved below (applied after other linkifications to avoid matching generated hrefs)
    // (See further down where address linkification is inserted just before phone number handling.)

    // Emails (Matches raw email addresses)
    escaped = escaped.replace(
        /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
        '<a href="mailto:$1">$1</a>'
    );

    // Protocol-led URLs: http, https, tel, mailto (Skip existing tags)
    escaped = escaped.replace(
        /(<a\b[^>]*>[\s\S]*?<\/a>)|\b((?:https?:\/\/|www\.|tel:|mailto:)[^\s<]+)/gi,
        (match, anchor, url) => {
            if (anchor) return anchor;
            let href = url;
            if (url.toLowerCase().startsWith('www.')) {
                href = 'http://' + url;
            } else if (url.toLowerCase().startsWith('tel:')) {
                // Ensure tel: links are cleaned for the href
                href = 'tel:' + url.slice(4).replace(/[^\d+]/g, '');
            }
            return `<a href="${href}">${url}</a>`;
        }
    );

    // Plain domains and Localhost/IPs (Skip existing tags)
    // Matches something.com or localhost:3000 or 127.0.0.1
    escaped = escaped.replace(
        /(<a\b[^>]*>[\s\S]*?<\/a>)|\b((?:localhost|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(?:[\/\w\?\&\#.$%=;-]|[^\x00-\x7f\s])*)(?=\s|<br>|$)/gi,
        (match, anchor, domain) => {
            if (anchor) return anchor;
            if (/@/.test(domain)) return domain; // already handled by emails
            const scheme = /^qk\.rs(?:\/|$)/i.test(domain) ? "https" : "http";
            return `<a href="${scheme}://${domain}">${domain}</a>`;
        }
    );

    // Addresses (improved detection: allows comma or <br> separators so city/state on next line are included)
    // Special-case: highway-style routes (e.g. "25901 US-290, Cypress, TX 77429") — handle these first
    escaped = escaped.replace(
        /\b(\d{1,5}\s+(?:US|I|SR|Rte|Route)[\s-]*\d{1,5}(?:\s*(?:,|<br\s*\/?\>)\s*[A-Za-z0-9][A-Za-z0-9\s\.\-]{0,80}(?:\s*(?:,|<br\s*\/?\>)\s*(?:[A-Za-z]{2}|[A-Za-z][A-Za-z\s\.]{0,40}))?)?)(?=\s|<br>|$)/gi,
        match => {
            let cleaned = match.replace(/<br\s*\/?\>/gi, ' ').replace(/[\s,]+$/, '');
            const q = encodeURIComponent(cleaned);
            return `<a href="https://www.google.com/maps/search/?api=1&query=${q}" rel="noopener noreferrer">${cleaned}</a>`;
        }
    );

    // Converts addresses into a Google Maps search link
    escaped = escaped.replace(
        /\b(\d{1,5}\s+[A-Za-z0-9][A-Za-z0-9\.\-]*(?:\s+(?!Unit\b|Apt\b|Suite\b|Ste\b|#\b|Floor\b|Fl\b)[A-Za-z0-9\.\-]+){0,6}\s+(?:St(?:reet)?|Ave(?:nue)?|Rd(?:oad)?|Blvd|Boulevard|Ln|Lane|Dr|Drive|Ct|Court|Cir|Circle|Hwy|Highway|Pkwy|Way|Terrace|Ter|Pl|Place|(?:US|I|SR|Rte|Route)(?:\s*-?\s*\d{1,5})|[A-Za-z]{2,6}-\d{1,5})(?:(?:\s+|,\s*|<br\s*\/?>\s*)(?:Unit|Apt|Suite|Ste|#|Floor|Fl)\s*[A-Za-z0-9-]+)?(?:\s*(?:,\s*(?:<br\s*\/?>)?|<br\s*\/?>)\s*[A-Za-z][A-Za-z\s\.\-]{0,60}(?:\s*(?:,\s*(?:<br\s*\/?>)?|<br\s*\/?>)\s*[A-Za-z]{2}\b)?(?:\s+\d{5}(?:-\d{4})?)?)?)(?=\s|,|<br>|$)/gi,
        match => {
            // Remove any stray <br> tags (if newlines were converted earlier) and trim trailing commas/spaces
            let cleaned = match.replace(/<br\s*\/?>/gi, ' ').replace(/[\s,]+$/, '');
            // Remove comma directly after unit identifiers (e.g., "Suite 110, Kingwood" -> "Suite 110 Kingwood")
            cleaned = cleaned.replace(/(\b(?:Unit|Apt|Suite|Ste|#|Floor|Fl)\b[^,]*),\s*/gi, '$1 ');
            const q = encodeURIComponent(cleaned);
            return `<a href="https://www.google.com/maps/search/?api=1&query=${q}" rel="noopener noreferrer">${cleaned}</a>`;
        }
    );

    // Post-process: expand anchors that end with a unit keyword to include an immediately following unit number and optional city/state/ZIP
    // Handles cases like "<a ...>Suite</a> 110, Kingwood, TX 77339" and "<a ...>Suite</a> 110,<br>Kingwood, TX 77339"
    escaped = escaped.replace(/<a href="https:\/\/www\.google\.com\/maps\/search\/?api=1&query=[^\"]+"[^>]*>([^<]*\b(?:Unit|Apt|Suite|Ste|#|Floor|Fl)\b)<\/a>[\s,]*([A-Za-z0-9][A-Za-z0-9\-]{0,6})(?:\s*(?:,)?\s*(?:<br\s*\/?\>\s*)?([A-Za-z][^<\n]{0,120}?))?(?=\s|<br>|$)/gi, (m, unitText, num, cityPart) => {
        // Build appended part: number + optional city part
        let appended = num || '';
        if (cityPart) appended += ' ' + cityPart.replace(/<br\s*\/?>/gi, ' ');
        appended = appended.replace(/[\s,]+$/, '').trim();
        const newInner = (unitText + ' ' + appended).replace(/\s+/g, ' ').trim();
        const q = encodeURIComponent(newInner);
        return `<a href="https://www.google.com/maps/search/?api=1&query=${q}" rel="noopener noreferrer">${newInner}</a>`;
    });

    // Post-process: if an anchor is followed by a postcode-like token (alphanumeric, contains a digit)
    // and optionally a trailing country, merge those into the preceding anchor so the full
    // address is linkified (e.g., "126 Victoria St, London SW1E 5EA, United Kingdom").
    escaped = escaped.replace(/(<a\b[^>]*>[^<]*<\/a>)\s*([A-Za-z0-9][A-Za-z0-9\s\.\-]{1,60})(?:\s*(?:,|<br\s*\/?\>)\s*([A-Za-z][A-Za-z\s\.]{2,40}))?/gi,
        (m, anchorHtml, trailing, country) => {
            // only merge when trailing contains a digit (likely a postcode)
            if (!/\d/.test(trailing || '')) return m;
            // extract existing query from anchor href
            const hrefMatch = anchorHtml.match(/href="([^"]+)"/i);
            if (!hrefMatch) return m;
            try {
                const href = hrefMatch[1];
                const qMatch = href.match(/[?&]query=([^&]+)/i);
                if (!qMatch) return m;
                const decoded = decodeURIComponent(qMatch[1]);
                const append = (trailing + (country ? ', ' + country : '')).replace(/<br\s*\/?\>/gi, ' ').replace(/[\s,]+$/, '').trim();
                const newQuery = encodeURIComponent((decoded + ' ' + append).replace(/\s+/g, ' ').trim());
                const newHref = href.replace(/([?&]query=)[^&]+/i, `$1${newQuery}`);
                // replace inner text as well
                const innerMatch = anchorHtml.match(/>([^<]+)<\/a>/i);
                if (!innerMatch) return m;
                const innerText = innerMatch[1];
                const newInner = anchorHtml.replace(/>([^<]+)<\/a>/i, `>${(innerText + ' ' + append).replace(/\s+/g, ' ').trim()}</a>`);
                return newHref ? newInner.replace(/href="[^"]+"/, `href="${newHref}"`) : m;
            } catch (e) { return m; }
        }
    );

    // Post-process: if an anchor is followed by a comma or <br> and then a city/state/ZIP part,
    // merge that into the anchor as well (handles unit-number-on-previous-line cases).
    escaped = escaped.replace(/(<a\b[^>]*>[^<]+<\/a>)\s*(?:,|<br\s*\/?\>)+\s*([A-Za-z][A-Za-z0-9\s\.\-]{1,80}(?:\s*(?:,|<br\s*\/?\>)+\s*[A-Za-z0-9][A-Za-z0-9\s\.\-]{1,80})?)/gi,
        (m, anchorHtml, rest) => {
            // only merge when anchor already looks like an address (street/unit present)
            const innerMatch = anchorHtml.match(/>([^<]+)<\/a>/i);
            if (!innerMatch) return m;
            const innerText = innerMatch[1];
            if (!/\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Pl|Place|Suite|Unit|Apt|#|Floor|Fl)\b/i.test(innerText)) return m;
            // merge rest into anchor
            const append = rest.replace(/<br\s*\/?\>/gi, ' ').replace(/[\s,]+$/, '').trim();
            const hrefMatch = anchorHtml.match(/href="([^"]+)"/i);
            if (!hrefMatch) return m;
            try {
                const href = hrefMatch[1];
                const qMatch = href.match(/[?&]query=([^&]+)/i);
                if (!qMatch) return m;
                const decoded = decodeURIComponent(qMatch[1]);
                const newQuery = encodeURIComponent((decoded + ' ' + append).replace(/\s+/g, ' ').trim());
                const newHref = href.replace(/([?&]query=)[^&]+/i, `$1${newQuery}`);
                const newInner = anchorHtml.replace(/>([^<]+)<\/a>/i, `>${(innerText + ' ' + append).replace(/\s+/g, ' ').trim()}</a>`);
                return newInner.replace(/href="[^"]+"/, `href="${newHref}"`);
            } catch (e) { return m; }
        }
    );

    // Final pass: if an anchor is followed by a zip/postcode token (numeric or alphanumeric)
    // possibly on its own line (e.g., a trailing ZIP on the next line or "USA" after a <br>),
    // merge that token (and optional trailing country) into the anchor.
    escaped = escaped.replace(/(<a\b[^>]*>[^<]+<\/a>)(\s*(?:,|<br\s*\/?\>)+\s*)([A-Za-z0-9\-]{3,10})(?:\s*(?:,|<br\s*\/?\>)*\s*([A-Za-z][A-Za-z\s\.]{2,40}))?/gi,
        (m, anchorHtml, sep, zip, country) => {
            if (!zip) return m;
            const hrefMatch = anchorHtml.match(/href="([^"]+)"/i);
            if (!hrefMatch) return m;
            try {
                const href = hrefMatch[1];
                const qMatch = href.match(/[?&]query=([^&]+)/i);
                if (!qMatch) return m;
                const decoded = decodeURIComponent(qMatch[1]);
                const appendForHref = (zip + (country ? ', ' + country : '')).replace(/<br\s*\/?\>/gi, ' ').replace(/[\s,]+$/, '').trim();
                const newQuery = encodeURIComponent((decoded + ' ' + appendForHref).replace(/\s+/g, ' ').trim());
                const newHref = href.replace(/([?&]query=)[^&]+/i, `$1${newQuery}`);
                // inner HTML: preserve <br> separator when present
                const innerMatch = anchorHtml.match(/>([^<]+)<\/a>/i);
                if (!innerMatch) return m;
                const innerText = innerMatch[1];
                const sepHtml = /<br\s*\/?\>/i.test(sep) ? '<br>' : ' ';
                const newInner = anchorHtml.replace(/>([^<]+)<\/a>/i, `>${(innerText + sepHtml + (zip + (country ? ', ' + country : '')).replace(/<br\s*\/?\>/gi, ' ').replace(/[\s,]+$/, '').trim())}</a>`);
                return newInner.replace(/href="[^"]+"/, `href="${newHref}"`);
            } catch (e) { return m; }
        }
    );

    // Phone numbers (International and US) - Skip existing tags
    escaped = escaped.replace(
        /(<a\b[^>]*>[\s\S]*?<\/a>)|((?:\+|00)\d[\d\s\-\(\).]{7,}\d|\(?\d{3}\)?[\s\-\.]\d{3}[\s\-\.]\d{4})/gi,
        (match, anchor, phone) => {
            if (anchor) return anchor;
            const cleanPhone = phone.replace(/[^\d+]/g, '');
            return `<a href="tel:${cleanPhone}">${phone}</a>`;
        }
    );

    return escaped;
}
