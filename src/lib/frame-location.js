// WebKit denies native location in an opaque srcdoc even with delegation.
// Use a document-owned port so a later navigation cannot receive the position.
export function frameLocationScript(nonce) {
    return '<script>(' + installWebKitLocation.toString() + ')(' + JSON.stringify(nonce) + ')</script>';
}

function installWebKitLocation(nonce) {
    if (navigator.vendor !== 'Apple Computer, Inc.' || !navigator.geolocation) return;
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
        configurable: true,
        value(success, failure, options = {}) {
            if (typeof success !== 'function') throw new TypeError('A success callback is required');
            const channel = new MessageChannel();
            channel.port1.onmessage = event => {
                channel.port1.close();
                if (event.data.position) success(event.data.position);
                else if (typeof failure === 'function') failure(event.data.error);
            };
            parent.postMessage({
                type: 'qkrs:frame-location', nonce,
                highAccuracy: Boolean(options?.enableHighAccuracy)
            }, '*', [channel.port2]);
        }
    });
}
