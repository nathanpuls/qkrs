import { redirect } from '@sveltejs/kit';

export function GET({ params, url }) {
    redirect(308, '/images/' + params.file + url.search);
}
