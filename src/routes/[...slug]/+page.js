import { canonicalImagePath } from '$lib/image-path.js';
import { error } from '@sveltejs/kit';
import { isXCopyStoragePath } from '$lib/x-copy.js';
import { isAppPath, isVirtualAppPage } from '$lib/notes.js';

export function load({ params }) {
    const path = '/' + params.slug.toLowerCase().replace(/\/$/, '');
    if (canonicalImagePath(path) || isXCopyStoragePath(path) || isAppPath(path) && !isVirtualAppPage(path)) error(404, 'This address is reserved for Quackers.');
}
