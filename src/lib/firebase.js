import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, connectAuthEmulator, GoogleAuthProvider, initializeAuth, indexedDBLocalPersistence, signInWithPopup, signOut, browserPopupRedirectResolver } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, ref, onValue, get, serverTimestamp, set, update } from 'firebase/database';
import { env } from '$env/dynamic/public';
import { browser } from '$app/environment';
import { firebaseConfig, emulatorConfig } from './firebase-config.js';
import { legacyContent, legacyLocation, legacyPages, MAX_NOTE_SIZE, normalizePath, pageKey } from './notes.js';
import { noteReferences } from './render-note.js';
import { noteChanges } from './note-write.js';
import { isXCopyStoragePath } from './x-copy.js';
import { attachmentName, attachmentPath, attachmentId, MAX_ATTACHMENT_BYTES } from './attachment.js';

const local = env.PUBLIC_QKRS_EMULATORS === '1';
// Only the production apex serves the same-origin Google sign-in callback.
const config = browser && window.location.origin === 'https://qk.rs'
    ? { ...firebaseConfig, authDomain: 'qk.rs' }
    : firebaseConfig;
const app = initializeApp(local ? emulatorConfig : config);
export const db = getDatabase(app);
export const auth = browser ? initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver
}) : null;

if (local) {
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    if (auth) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

export async function canEditNotes(user) {
    if (!user?.emailVerified || !user.providerData.some(provider => provider.providerId === 'google.com')) return false;
    try {
        // Authenticate this read explicitly. The shared database connection can
        // still be signed out when Firebase Auth first reports the new user.
        const origin = local ? 'http://127.0.0.1:9000' : firebaseConfig.databaseURL;
        const url = new URL('/qkrsConfig/ownerAccess.json', origin);
        if (local) url.searchParams.set('ns', 'demo-qkrs-default-rtdb');
        url.searchParams.set('auth', await user.getIdToken());
        const access = await fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer' });
        return access.ok && (await access.json()) === true && auth.currentUser === user;
    } catch {
        return false;
    }
}

export async function signInOwner() {
    if (!auth) return;
    const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
    if (!await canEditNotes(user)) {
        await signOut(auth);
        throw new Error('Use the QK.rs owner’s Google account.');
    }
}

const pageRef = path => ref(db, 'qkrsPages/' + pageKey(path));

export function listenToNote(path, receive, onError) {
    if (!normalizePath(path)) {
        receive(null);
        return () => {};
    }
    const legacy = legacyLocation(path);
    let current;
    let previous = legacy ? undefined : null;
    const deliver = () => {
        if (current !== undefined && (current !== null || previous !== undefined)) {
            receive(current ?? previous);
        }
    };
    const stopCurrent = onValue(pageRef(path), snap => {
        current = legacyContent(snap.val());
        deliver();
    }, onError);
    const stopLegacy = legacy && onValue(ref(db, legacy), snap => {
        previous = legacyContent(snap.val());
        deliver();
    }, onError);
    return () => {
        stopCurrent();
        stopLegacy?.();
    };
}

export async function saveNote(path, content, expected) {
    if (!normalizePath(path) || !auth?.currentUser) throw new Error('Sign in as the owner to save.');
    if (typeof content !== 'string' || content.length > MAX_NOTE_SIZE) throw new Error('This note is too long.');
    if (expected !== undefined) {
        await saveUnchangedNote(path, content, expected);
        return;
    }
    // Rules apply to each destination in this atomic update.
    await update(ref(db), noteChanges(path, content, serverTimestamp()));
}

// The editor compares and writes against a single note so a queued edit
// cannot silently replace a newer value from another tab, browser, or MCP.
async function saveUnchangedNote(path, content, expected) {
    const token = await auth.currentUser.getIdToken();
    const origin = local ? 'http://127.0.0.1:9000' : firebaseConfig.databaseURL;
    const urlFor = location => {
        const url = new URL(location ? '/' + location + '.json' : '/.json', origin);
        if (local) url.searchParams.set('ns', 'demo-qkrs-default-rtdb');
        url.searchParams.set('auth', token);
        return url;
    };
    const request = { cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) };
    const key = pageKey(path);
    const url = urlFor('qkrsPages/' + encodeURIComponent(key));
    const check = await fetch(url, { ...request, headers: { 'X-Firebase-ETag': 'true' } });
    if (!check.ok) throw new Error('Could not check the saved version.');
    const etag = check.headers.get('etag');
    let current = legacyContent(await check.json());
    const old = legacyLocation(path);
    if (current === null && old) {
        const previous = await fetch(urlFor(old.split('/').map(encodeURIComponent).join('/')), request);
        if (!previous.ok) throw new Error('Could not check the saved version.');
        current = legacyContent(await previous.json());
    }
    const conflict = () => Object.assign(new Error('This page changed elsewhere. Your draft has not replaced it.'), { code: 'DRAFT_CONFLICT' });
    if (current === content) return;
    if (!etag || current !== expected) throw conflict();

    const changes = noteChanges(path, content, { '.sv': 'timestamp' });
    const value = changes['qkrsPages/' + key];
    delete changes['qkrsPages/' + key];
    // The index only supplies candidates, which are rechecked against final page content.
    if (Object.keys(changes).length) {
        const index = await fetch(urlFor(''), { ...request, method: 'PATCH', body: JSON.stringify(changes) });
        if (!index.ok) throw new Error('Could not update the tag index.');
    }
    const write = await fetch(url, {
        ...request, method: 'PUT', headers: { 'If-Match': etag }, body: JSON.stringify(value)
    });
    if (write.status === 412) throw conflict();
    if (!write.ok) throw new Error('Could not save this page.');
}

// A reader who knows the full path can already open the note. Probe
// that one record without granting access to the owner-only page catalog.
export async function getExactSearchPage(path) {
    if (!normalizePath(path) || isXCopyStoragePath(path)) return null;
    const current = legacyContent((await get(pageRef(path))).val());
    const old = legacyLocation(path);
    const content = current ?? (old ? legacyContent((await get(ref(db, old))).val()) : null);
    return typeof content === 'string' ? { path, content } : null;
}

export async function getOwnerPages() {
    if (!auth?.currentUser) throw new Error('Sign in as the owner to list pages.');
    const [old, current] = await Promise.all([get(ref(db, 'notes')), get(ref(db, 'qkrsPages'))]);
    const pages = new Map(legacyPages(old.val()).map(page => [page.path, page]));
    current.forEach(snap => {
        const page = snap.val();
        if (normalizePath(page.path) === page.path && typeof page.content === 'string') pages.set(page.path, page);
    });
    return [...pages.values()].filter(page => !isXCopyStoragePath(page.path)).sort((a, b) => a.path.localeCompare(b.path));
}

// List keys only, never download the image blobs to build the index.
async function readOwnerImageCatalog(path, shallow = false) {
    const user = auth?.currentUser;
    if (!user) throw new Error('Sign in as the owner to list images.');
    const origin = local ? 'http://127.0.0.1:9000' : firebaseConfig.databaseURL;
    const url = new URL(path + '.json', origin);
    if (local) url.searchParams.set('ns', 'demo-qkrs-default-rtdb');
    if (shallow) url.searchParams.set('shallow', 'true');
    url.searchParams.set('auth', await user.getIdToken());
    const response = await fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!response.ok || auth.currentUser !== user) throw new Error('Could not list images.');
    return await response.json() ?? {};
}

export async function getOwnerImageIds() {
    return Object.keys(await readOwnerImageCatalog('/qkrsImages', true));
}

export function getOwnerImageNames() {
    return readOwnerImageCatalog('/qkrsConfig/imageNames');
}

export async function getTagPages(tag) {
    const [old, indexed] = await Promise.all([get(ref(db, 'notes')), get(ref(db, 'qkrsTags/' + tag))]);
    const candidates = new Map(legacyPages(old.val())
        .filter(page => noteReferences(page.content).tags.has(tag)).map(page => [pageKey(page.path), page]));
    indexed.forEach(snap => { if (!candidates.has(snap.key)) candidates.set(snap.key, null); });
    const results = await Promise.all([...candidates].map(async ([key, previous]) => {
        const snap = await get(ref(db, 'qkrsPages/' + key));
        const page = snap.val() ?? previous;
        return page && noteReferences(page.content).tags.has(tag) ? page : null;
    }));
    return results.filter(Boolean).sort((a, b) => a.path.localeCompare(b.path));
}

// Store only browser-decoded raster images, re-encoded without source metadata.
export async function uploadImage(file) {
    const limit = 5 * 1024 * 1024;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || !file.size || file.size > MAX_ATTACHMENT_BYTES)
        throw new Error('Use a PNG, JPEG, WebP or GIF up to 20 MiB.');
    if (!await canEditNotes(auth.currentUser)) throw new Error('Sign in as the owner to upload.');
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const maxEncodedLength = Math.ceil(limit / 3) * 4;
    let png = '';
    try {
        const { width, height } = bitmap;
        if (!width || !height || width * height > 80_000_000)
            throw new Error('This image is too large to resize here.');
        let scale = Math.min(1, Math.sqrt(16_000_000 / (width * height)), 8192 / Math.max(width, height));
        do {
            canvas.width = Math.max(1, Math.floor(width * scale));
            canvas.height = Math.max(1, Math.floor(height * scale));
            const context = canvas.getContext('2d');
            context.imageSmoothingQuality = 'high';
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            png = canvas.toDataURL('image/png').split(',')[1];
            if (!png || png.length <= maxEncodedLength) break;
            scale *= Math.min(.85, Math.sqrt(maxEncodedLength / png.length) * .95);
        } while (canvas.width > 1 || canvas.height > 1);
    } finally {
        bitmap.close();
        canvas.width = canvas.height = 1;
    }
    if (!png || png.length > maxEncodedLength) throw new Error('Could not resize this image to fit.');
    const id = crypto.randomUUID();
    await set(ref(db, 'qkrsImages/' + id), png);
    return (local ? location.origin : 'https://qk.rs') + '/x/images/' + id + '.png';
}

export async function uploadAttachment(file) {
    if (!file.size || file.size > MAX_ATTACHMENT_BYTES) throw new Error('Files must be between 1 byte and 20 MiB.');
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in as the owner to upload.');
    const response = await fetch('/x/attachments', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + await user.getIdToken(),
            'Content-Type': 'application/octet-stream',
            'X-Qkrs-Filename': encodeURIComponent(attachmentName(file.name)) },
        body: file
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not upload the file.');
    if (!attachmentId.test(attachmentPath.exec(result.path)?.[1] ?? '')) throw new Error('Could not confirm the upload.');
    return result;
}
