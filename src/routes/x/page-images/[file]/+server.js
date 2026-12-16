import { error, redirect } from '@sveltejs/kit';
import { canonicalImagePath } from '$lib/image-path.js';

export function GET({ url }) {
    const path = canonicalImagePath(url.pathname);
    if (!path) error(404);
    redirect(308, path + url.search);
}
