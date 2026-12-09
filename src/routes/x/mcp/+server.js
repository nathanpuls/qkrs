import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { EDIT_REQUEST_LIMIT, normalizePath } from '$lib/notes.js';
import { readPublicNote } from '$lib/server/public-note.js';

const pathInput = z.string().max(500).describe('Absolute page path, such as / or /jobs/ross.');
const reply = value => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const invalidPath = () => ({ ...reply({ error: 'Choose a valid notebook page path.' }), isError: true });

export async function POST({ request, url, fetch }) {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response('Origin not allowed', { status: 403 });
    const server = new McpServer({ name: 'qkrs', version: '1.0.0' });
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });

    server.registerTool('read_page', {
        description: 'Read the original source of a public QK.rs notebook page.',
        inputSchema: { path: pathInput },
        annotations: { readOnlyHint: true }
    }, async ({ path }) => {
        path = normalizePath(path);
        if (!path) return invalidPath();
        const content = await readPublicNote(path, fetch);
        return reply({ path, exists: content !== null, content: content ?? '' });
    });

    server.registerTool('update_page', {
        description: 'Prepare one QK.rs page edit and return a link for the owner to review and approve. Ask the owner to open that link. The edit is saved only when they approve it on QK.rs.',
        inputSchema: { path: pathInput, content: z.string().max(EDIT_REQUEST_LIMIT).describe('The complete replacement source for this page.') },
        annotations: { destructiveHint: true, openWorldHint: false }
    }, async ({ path, content }) => {
        path = normalizePath(path);
        if (!path) return invalidPath();
        const approval = new URL('/x/approve', url.origin);
        // The proposal stays in the fragment. The browser makes the authenticated
        // Firebase write after showing its exact path and text to the owner.
        approval.hash = encodeURIComponent(JSON.stringify({ path, content }));
        return reply({ status: 'approval_required', path, approval_url: approval.href });
    });

    await server.connect(transport);
    try {
        const response = await transport.handleRequest(request);
        response.headers.set('Cache-Control', 'no-store');
        return response;
    } finally {
        await server.close();
    }
}

export function GET() {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
