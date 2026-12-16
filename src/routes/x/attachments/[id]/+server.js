import { error, redirect } from '@sveltejs/kit';
import { attachmentId, fileHref } from '$lib/attachment.js';

// Shared download URLs stay valid; notes and new uploads use /files.
export function GET({ params, url }) {
    if (!attachmentId.test(params.id)) error(404);
    redirect(308, fileHref(params.id) + url.search);
}
