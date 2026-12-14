export function match(file) {
    return /^[a-f0-9-]{36}\.png$/.test(file);
}
