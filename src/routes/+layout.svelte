<script>
	import "../app.css";
	import "@fontsource-variable/manrope";
	import { onMount } from "svelte";
	import { page, updated } from "$app/stores";
	import { beforeNavigate } from "$app/navigation";

	$: canonicalUrl = new URL("https://qk.rs" + $page.url.pathname);
	$: previewTitle = canonicalUrl.host + (canonicalUrl.pathname === "/" ? "" : canonicalUrl.pathname);

	// Handle version updates
	$: if ($updated) {
		console.log("New version available, reloading...");
		location.reload();
	}

	onMount(() => {
		// Periodically check for updates (this works with version.pollInterval)
	});

	beforeNavigate(({ willUnload, to }) => {
		// If we're navigating and a new version is available, force a full reload
		if ($updated && !willUnload && to) {
			location.href = to.url.href;
		}
	});
</script>

<svelte:head>
	<title>{previewTitle}</title>
	<link rel="canonical" href={canonicalUrl.href} />
	<meta property="og:title" content={previewTitle} />
	<meta property="og:url" content={canonicalUrl.href} />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary" />
	<meta name="twitter:title" content={previewTitle} />
</svelte:head>

<slot />
