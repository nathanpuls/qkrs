import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { renderNote } from '../src/lib/render-note.js';

const note = [
    'https://media.example/Frog.PNG?width=200&v=1',
    'https://media.example/speech%2Emp3?signature=abc&x=1',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
    '// https://media.example/hidden.png',
    'Listen: https://media.example/inline.mp3',
    '[A download](https://media.example/download.wav)',
    'https://media.example/share/abc',
    'https://media.example/?asset=example.png',
    '```',
    'https://media.example/code.png',
    '```'
].join('\n');
const html = renderNote(note, '/');
const nodes = parseFragment(html).childNodes;
const tagged = name => nodes.flatMap(node =>
    [node, ...(node.childNodes ?? [])].filter(child => child.tagName === name));
const attr = (node, name) => node.attrs.find(a => a.name === name)?.value;
assert.equal(tagged('img').length, 1);
assert.equal(attr(tagged('img')[0], 'src'), 'https://media.example/Frog.PNG?width=200&v=1');
assert.equal(tagged('audio').length, 1);
assert.equal(attr(tagged('audio')[0], 'src'), 'https://media.example/speech%2Emp3?signature=abc&x=1');
assert.equal(attr(tagged('audio')[0], 'controls'), '');
assert.equal(attr(tagged('audio')[0], 'preload'), 'none');
assert.equal(attr(tagged('audio')[0], 'autoplay'), undefined);
assert.equal(tagged('iframe').length, 3);
assert.doesNotMatch(html, /hidden\.png/);
for (const link of ['inline.mp3', 'download.wav', 'share/abc', '?asset=example.png']) assert.ok(html.includes(link));
assert.match(html, /<code>https:\/\/media.example\/code.png/);
assert.doesNotMatch(renderNote('https://example.org/a.png?q="onerror=`bad`"', '/'), /"onerror=/);

const duckAsset = 'qk.rs/x/duck-favicon.svg';
assert.match(renderNote(duckAsset, '/'), /<img data-note-image src="https:\/\/qk\.rs\/x\/duck-favicon\.svg"/);
assert.match(renderNote('images.example/path/picture.png?w=200', '/'), /src="https:\/\/images\.example\/path\/picture\.png\?w=200"/);
for (const text of ['/x/duck-favicon.svg', '//qk.rs/x/duck-favicon.svg', 'duck-favicon.svg',
    'assets/duck-favicon.svg', 'See qk.rs/x/duck-favicon.svg', 'example.com/music.mp3', 'https:/qk.rs/x/duck-favicon.svg']) {
    assert.doesNotMatch(renderNote(text, '/'), /<(?:img|audio)\b/, text);
}
