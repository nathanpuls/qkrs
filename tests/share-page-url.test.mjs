import test from 'node:test';
import assert from 'node:assert/strict';
import { sharePageUrl } from '../src/lib/notes.js';

test('share links use subdomains only for DNS-safe top-level notes', () => {
    assert.equal(sharePageUrl('https://qk.rs/weather'), 'https://weather.qk.rs');
    assert.equal(sharePageUrl('https://qk.rs/Bad-Rudolph/'), 'https://bad-rudolph.qk.rs');
    assert.equal(sharePageUrl('https://qk.rs/s?example=1#item'), 'https://s.qk.rs/?example=1#item');
    for (const url of ['https://qk.rs/', 'https://qk.rs/grid/note#edit', 'https://qk.rs/x',
        'https://qk.rs/x/shortcuts', 'https://qk.rs/@grid', 'https://qk.rs/quote_of_day', 'https://qk.rs/-note',
        'https://qk.rs/' + 'a'.repeat(64), 'http://localhost:5173/weather', 'https://v.qk.rs/']) {
        assert.equal(sharePageUrl(url), url);
    }
});
