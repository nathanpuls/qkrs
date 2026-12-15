<script>
	import { onMount } from "svelte";
	import { readablePath } from "$lib/notes.js";
	import "../app.css";
	import "@fontsource-variable/manrope";
	import { page, updated } from "$app/stores";
	import { beforeNavigate } from "$app/navigation";

	$: canonicalUrl = new URL("https://qk.rs" + $page.url.pathname);
	$: previewTitle = readablePath(canonicalUrl.pathname).slice(1) || canonicalUrl.host;
	$: tabTitle = readablePath(canonicalUrl.pathname).split("/").filter(Boolean).at(-1) || canonicalUrl.host;

	// Handle version updates
	$: if ($updated) {
		console.log("New version available, reloading...");
		location.reload();
	}

    onMount(() => {
        const syncBreadcrumbs = event => {
            if (event.key === 'qkrs:breadcrumbs' || event.key === null)
                document.documentElement.classList.toggle('qk-hide-breadcrumbs', event.newValue === 'hidden');
        };
        window.addEventListener('storage', syncBreadcrumbs);
        return () => window.removeEventListener('storage', syncBreadcrumbs);
    });

	let cancelRestore = () => {};

	export const snapshot = {
		capture: () => ({ x: window.scrollX, y: window.scrollY }),
		restore: position => {
			cancelRestore();
			if (!position?.y && !position?.x) return;

			let frame;
			const loading = new MutationObserver(schedule);
			const size = new ResizeObserver(schedule);
			const input = new AbortController();

			function schedule() {
				cancelAnimationFrame(frame);
				frame = requestAnimationFrame(() => {
					if (document.querySelector("main[data-note-loading], main [data-note-loading]")) return;
					window.scrollTo({ left: position.x, top: position.y, behavior: "instant" });
					// Chrome clamps an offset beyond the current document height. Late
					// expansions can make that position reachable after the first render.
					if (Math.abs(window.scrollY - position.y) <= 1) cancelRestore();
				});
			}

			cancelRestore = () => {
				cancelAnimationFrame(frame);
				loading.disconnect();
				size.disconnect();
				input.abort();
			};
			loading.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-note-loading"] });
			size.observe(document.body);
			const options = { passive: true, signal: input.signal };
			window.addEventListener("wheel", cancelRestore, options);
			window.addEventListener("pointerdown", cancelRestore, options);
			window.addEventListener("keydown", event => {
				if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) cancelRestore();
			}, options);
			schedule();
		}
	};

	beforeNavigate(({ willUnload, to }) => {
		cancelRestore();
		// If we're navigating and a new version is available, force a full reload
		if ($updated && !willUnload && to) {
			location.href = to.url.href;
		}
	});
</script>

<svelte:head>
	<title>{tabTitle}</title>
	<link rel="canonical" href={canonicalUrl.href} />
	<meta property="og:title" content={previewTitle} />
	<meta property="og:url" content={canonicalUrl.href} />
	<meta property="og:type" content="website" />
	<meta property="og:image" content="https://qk.rs/x/duck-share.png" />
	<meta property="og:image:width" content="960" />
	<meta property="og:image:height" content="960" />
	<meta property="og:image:alt" content="The qk.rs duck" />
	<meta name="twitter:image" content="https://qk.rs/x/duck-share.png" />
	<meta name="twitter:card" content="summary" />
	<meta name="twitter:title" content={previewTitle} />
</svelte:head>

<slot />
