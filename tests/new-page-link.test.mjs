import assert from 'node:assert/strict';
import test from 'node:test';
import { newPageLinkChoices } from '../src/lib/notes.js';

const links = (t, p, existing = []) => newPageLinkChoices(t, p, existing).map(x => x.insertion);
test('bare slash only offers a current-page prefix', () => {
    assert.deepEqual(links('/', '/ideas'), ['/ideas/']);
    assert.deepEqual(links('/', '/'), []);
});
test('unsaved names can be linked at the root or under the current page', () => {
    assert.deepEqual(links('/draft', '/ideas'), ['/draft', '/ideas/draft']);
    assert.deepEqual(links('/draft', '/ideas', ['/draft']), ['/ideas/draft']);
    assert.deepEqual(links('/ideas/draft', '/ideas'), ['/ideas/draft']);
    assert.deepEqual(links('/ideas/', '/ideas'), []);
    assert.deepEqual(links('/x/about', '/ideas'), []);
    assert.deepEqual(links('$draft', '/ideas'), []);
});
