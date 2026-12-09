<script>
    import { ArrowRight, ArrowUpRight, Braces, Globe, HeartPulse, Link2, Mic } from '@lucide/svelte';
    export let links;

    function iconFor(card) {
        if (card.detail === 'nathanpuls.com/jobs') return Mic;
        if (card.detail === 'nathanpuls.com') return Globe;
        if (card.detail === 'fullpsych.com') return HeartPulse;
        if (card.detail === 'built.at') return Braces;
        return Link2;
    }
</script>

<section class="link-tree" aria-labelledby="links-title">
    <div class="link-inner">
        <header>
            <span class="monogram" aria-hidden="true">np</span>
            <h2 id="links-title">Nathan Puls</h2>
            <p>My sites and projects.</p>
        </header>
        <ul>
            {#each links as link}
                <li>
                    <a href={link.href} rel={link.external ? 'noreferrer' : undefined}>
                        <span class="site-icon"><svelte:component this={iconFor(link)} size={20} aria-hidden="true" /></span>
                        <span class="site-text">
                            <strong>{link.label}</strong>
                            <small>{link.detail}</small>
                        </span>
                        <span class="arrow">
                            {#if link.external}<ArrowUpRight size={18} aria-hidden="true" />
                            {:else}<ArrowRight size={18} aria-hidden="true" />{/if}
                        </span>
                    </a>
                </li>
            {/each}
        </ul>
    </div>
</section>

<style>
    .link-tree {
        margin: 20px 0 16px;
        padding: clamp(24px, 6vw, 50px) clamp(14px, 5vw, 44px);
        border-radius: 30px;
        background: radial-gradient(ellipse at 50% 0, #e3edff 0, transparent 68%), #f5f8fd;
        color: #13223a;
    }
    .link-inner { max-width: 530px; margin-inline: auto; }
    header { margin: 0 0 24px; text-align: center; }
    .monogram {
        display: inline-grid; place-items: center; width: 49px; height: 49px; border-radius: 17px;
        background: #263f70; color: white; font-size: 25px; font-weight: 800; letter-spacing: -.08em;
        box-shadow: 0 6px 14px #21387028;
    }
    h2 { margin: 11px 0 3px; font-size: clamp(28px, 6vw, 40px); letter-spacing: -.06em; line-height: 1.12; }
    p { margin: 0; font-size: 14px; color: #4b5c75; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    a {
        display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; gap: 12px;
        padding: 11px 13px; border-radius: 16px; color: #172844; background: white; text-decoration: none;
        border: 1px solid #dae5f3; box-shadow: 0 3px 10px #192d4f0a;
    }
    a:hover { background: #fafdff; border-color: #93add8; }
    a:focus-visible { outline: 2px solid #315c9f; outline-offset: 2px; }
    .site-icon { display: grid; place-items: center; width: 38px; height: 38px; background: #eaf0fd; color: #304e82; border-radius: 11px; }
    .site-text { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
    strong { font-size: 16px; font-weight: 750; line-height: 1.2; }
    small { font-size: 12px; color: #4b5c75; }
    .arrow { display: grid; place-items: center; color: #365786; }
</style>
