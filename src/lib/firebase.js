import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, connectAuthEmulator, GoogleAuthProvider, initializeAuth, indexedDBLocalPersistence, signInWithPopup, signOut, browserPopupRedirectResolver } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, ref, onValue, get, serverTimestamp, update } from 'firebase/database';
import { env } from '$env/dynamic/public';
import { browser } from '$app/environment';
import { firebaseConfig, emulatorConfig } from './firebase-config.js';
import { legacyContent, legacyLocation, legacyPages, MAX_NOTE_SIZE, normalizePath, pageKey } from './notes.js';
import { noteReferences } from './render-note.js';

const local = env.PUBLIC_QKRS_EMULATORS === '1';
const app = initializeApp(local ? emulatorConfig : firebaseConfig);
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

export async function saveNote(path, content) {
    if (!normalizePath(path) || !auth?.currentUser) throw new Error('Sign in as the owner to save.');
    if (typeof content !== 'string' || content.length > MAX_NOTE_SIZE) throw new Error('This note is too long.');
    const key = pageKey(path);
    const changes = { ['qkrsPages/' + key]: { path, content, updatedAt: serverTimestamp() } };
    for (const tag of noteReferences(content).tags) changes[`qkrsTags/${tag}/${key}`] = true;
    // Rules apply to each destination in this atomic update.
    await update(ref(db), changes);
}

export async function getOwnerPages() {
    if (!auth?.currentUser) throw new Error('Sign in as the owner to list pages.');
    const [old, current] = await Promise.all([get(ref(db, 'notes')), get(ref(db, 'qkrsPages'))]);
    const pages = new Map(legacyPages(old.val()).map(page => [page.path, page]));
    current.forEach(snap => {
        const page = snap.val();
        if (normalizePath(page.path) === page.path && typeof page.content === 'string') pages.set(page.path, page);
    });
    return [...pages.values()].sort((a, b) => a.path.localeCompare(b.path));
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
