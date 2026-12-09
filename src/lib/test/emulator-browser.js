import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { auth } from '../firebase.js';

export async function signInForTest(email) {
    if (auth.app.options.projectId !== 'demo-qkrs' || auth.emulatorConfig?.host !== '127.0.0.1') {
        throw new Error('This fixture requires the local demo Authentication Emulator.');
    }
    // Firebase's documented mock identity flow, available only in the emulator.
    const credential = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true }));
    const { user } = await signInWithCredential(auth, credential);
    return user.getIdToken();
}
