import { standaloneMedia } from './render-note.js';

const dropTypes = new Set(['files', 'text/uri-list', 'text/html', 'text/plain', 'downloadurl']);
const dataImage = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i;

export function mayDropImage(data) {
    return data && [...data.types].some(type => dropTypes.has(type.toLowerCase()));
}

export function droppedImage(data, document) {
    const file = [...data.files].find(file => file.type.startsWith('image/')) ??
        [...data.items].find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
    if (file) return { file };

    // A dragged web image can be HTML, a URL list, or just a URL. A template
    // parses markup without running it, requesting images, or inserting it.
    const html = data.getData('text/html');
    const template = document.createElement('template');
    if (html && html.length < 8 * 1024 * 1024) template.innerHTML = html;
    const download = /^image\/[^:]+:[^:]*:(.+)$/i.exec(data.getData('DownloadURL'));
    const sources = [
        ...[...template.content.querySelectorAll('img[src]')].map(node => node.getAttribute('src')),
        ...[...template.content.querySelectorAll('a[href]')].map(node => node.getAttribute('href')),
        ...data.getData('text/uri-list').split(/\r?\n/).filter(line => !line.startsWith('#')),
        download?.[1],
        data.getData('text/plain')
    ];
    for (const value of sources) {
        const text = value?.trim() ?? '';
        if (text.startsWith('data:') && text.length <= Math.ceil(5 * 1024 * 1024 / 3) * 4 + 30) {
            const parsed = dataImage.exec(text);
            if (parsed) return { data: text };
        }
        const media = standaloneMedia(text);
        if (media?.kind === 'image') return { url: media.src };
    }
    return null;
}

export function checkDroppedImage(url) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const finish = ok => {
            clearTimeout(timer);
            image.onload = image.onerror = null;
            if (ok) resolve(url);
            else {
                image.removeAttribute('src');
                reject(new Error('Quackers couldn’t open that image link. Use Copy Image and paste in Edit, or download it and drop the file.'));
            }
        };
        const timer = setTimeout(() => finish(false), 8000);
        image.referrerPolicy = 'no-referrer';
        image.onload = () => finish(image.naturalWidth > 0);
        image.onerror = () => finish(false);
        image.src = url;
    });
}
