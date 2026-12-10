<script>
	import "../app.css";
	import "@fontsource-variable/manrope";
	import { page, updated } from "$app/stores";
	import { beforeNavigate } from "$app/navigation";

	$: canonicalUrl = new URL("https://qk.rs" + $page.url.pathname);
	$: previewTitle = canonicalUrl.pathname.slice(1) || canonicalUrl.host;
	$: tabTitle = canonicalUrl.pathname.split("/").filter(Boolean).at(-1) || canonicalUrl.host;

	// Handle version updates
	$: if ($updated) {
		console.log("New version available, reloading...");
		location.reload();
	}

	let cancelRestore = () => {};

	export const snapshot = {
		capture: () => ({ x: window.scrollX, y: window.scrollY }),
		restore: position => {
			cancelRestore();
			if (!position?.y && !position?.x) return;

			let frame;
			const main = document.querySelector("main");
			const listeners = new AbortController();
			const resize = new ResizeObserver(schedule);
			const loading = new MutationObserver(schedule);

			function schedule() {
				cancelAnimationFrame(frame);
				frame = requestAnimationFrame(() => {
					if (main?.matches("[data-note-loading]") || main?.querySelector("[data-note-loading]")) return;
					window.scrollTo({ left: position.x, top: position.y, behavior: "instant" });
					cancelRestore();
				});
			}

			cancelRestore = () => {
				cancelAnimationFrame(frame);
				resize.disconnect();
				loading.disconnect();
				listeners.abort();
			};
			if (main) {
				resize.observe(main);
				loading.observe(main, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-note-loading"] });
			}
			for (const event of ["wheel", "touchstart", "keydown"]) {
				window.addEventListener(event, cancelRestore, { passive: true, signal: listeners.signal });
			}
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
