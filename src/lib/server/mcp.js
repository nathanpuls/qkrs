import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { MAX_NOTE_SIZE, normalizePath } from '$lib/notes.js';
import { readPublicNote } from '$lib/server/public-note.js';
import { authChallenge, bearer, verifyConnection, WRITE_SCOPE } from './mcp-oauth.js';
import { saveOwnerPage } from './owner-firebase.js';

const pathInput = z.string().max(500).describe('Absolute page path, such as / or /jobs/ross.');
const textContent = value => [{ type: 'text', text: JSON.stringify(value) }];
const reply = value => ({ content: textContent(value), structuredContent: value });
const failure = error => ({ content: textContent({ error }), isError: true });
const invalidPath = () => failure('Choose a valid notebook page path.');

export async function POST(event) {
    const { request, url, fetch } = event;
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response('Origin not allowed', { status: 403 });
    const server = new McpServer({ name: 'qkrs', version: '1.0.0' });
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });

    server.registerTool('read_page', {
        description: 'Read the original source of a public QK.rs notebook page.',
        inputSchema: { path: pathInput },
        outputSchema: { path: z.string(), exists: z.boolean(), content: z.string() },
        _meta: { securitySchemes: [{ type: 'noauth' }] },
        annotations: { readOnlyHint: true }
    }, async ({ path }) => {
        path = normalizePath(path);
        if (!path) return invalidPath();
        const content = await readPublicNote(path, fetch);
        return reply({ path, exists: content !== null, content: content ?? '' });
    });

    server.registerTool('update_page', {
        description: 'Save the complete replacement source of one QK.rs notebook page and return the saved content. Requires the owner’s QK.rs connection.',
        inputSchema: z.strictObject({
            path: pathInput,
            content: z.string().max(MAX_NOTE_SIZE).describe('The complete replacement source for this page.')
        }),
        outputSchema: { path: z.string(), content: z.string(), saved: z.literal(true) },
        annotations: { destructiveHint: true, openWorldHint: false },
        _meta: { securitySchemes: [{ type: 'oauth2', scopes: [WRITE_SCOPE] }] }
    }, async ({ path, content }) => {
        path = normalizePath(path);
        if (!path) return invalidPath();
        try {
            const connection = await verifyConnection(event);
            if (!connection) {
                return {
                    ...failure('Connect to QK.rs as the owner to save an edit.'),
                    _meta: { 'mcp/www_authenticate': [authChallenge(url.origin, Boolean(bearer(request)))] }
                };
            }
            return reply(await saveOwnerPage(connection.token, connection.id, path, content, fetch));
        } catch {
            return failure('Could not save this page.');
        }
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
