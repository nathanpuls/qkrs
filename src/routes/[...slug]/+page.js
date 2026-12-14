import { error } from '@sveltejs/kit';
import { isAppPath, isVirtualAppPage } from '$lib/notes.js';

export function load({ params }) {
    const path = '/' + params.slug.toLowerCase().replace(/\/$/, '');
    if (isAppPath(path) && !isVirtualAppPage(path)) error(404, 'This address is reserved for Quackers.');
}
