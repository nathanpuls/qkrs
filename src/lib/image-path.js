const uploadedFile = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.png$/;
const staticFiles = new Set(['purse-pective.png', 'still-picking-a-font.png', 'all-about-feet.png']);

export const isUploadedImageFile = file => uploadedFile.test(file);
export const uploadedImagePath = id => '/images/' + id + '.png';

export function canonicalImagePath(path) {
    const match = /^\/(images|x\/images|x\/page-images)\/([^/]+)$/.exec(path);
    if (!match) return null;
    const [, directory, file] = match;
    if ((directory !== 'x/page-images' && isUploadedImageFile(file)) ||
        (directory !== 'x/images' && staticFiles.has(file))) return '/images/' + file;
    return null;
}
