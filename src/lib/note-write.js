import { pageKey } from './notes.js';
import { noteReferences } from './render-note.js';

export function noteChanges(path, content, updatedAt) {
    const key = pageKey(path);
    const changes = { ['qkrsPages/' + key]: { path, content, updatedAt } };
    for (const tag of noteReferences(content).tags) changes['qkrsTags/' + tag + '/' + key] = true;
    return changes;
}
