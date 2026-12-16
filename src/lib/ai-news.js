const techmeme = 'https://www.techmeme.com/';
const storyUrl = /^https:\/\/www\.techmeme\.com\/\d{6}\/p\d+#a\d{6}p\d+$/;

export function bindAiNews(root) {
    const targets = [...root.querySelectorAll('[data-note-ai-news]')];
    if (!targets.length) return () => {};
    const controller = new AbortController();
    const doc = root.ownerDocument;
    function link(text, href) {
        const anchor = doc.createElement('a');
        anchor.textContent = text;
        anchor.href = href;
        return anchor;
    }
    function credit() {
        const small = doc.createElement('small');
        small.append('Feed: ', link('Techmeme', techmeme));
        return small;
    }
    fetch('/x/ai-news', { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error('News unavailable');
        const { stories } = await response.json();
        if (!Array.isArray(stories)) throw new Error('Invalid news');
        if (controller.signal.aborted) return;
        for (const target of targets) {
            const list = doc.createElement('ul');
            for (const story of stories.slice(0, 8)) {
                if (!story || typeof story.title !== 'string' || typeof story.publisher !== 'string' ||
                    typeof story.url !== 'string' || !storyUrl.test(story.url)) continue;
                const row = doc.createElement('li');
                const publisher = doc.createElement('small');
                publisher.textContent = ' (' + story.publisher + ')';
                row.append(link(story.title, story.url), publisher);
                list.append(row);
            }
            const empty = doc.createElement('p');
            empty.textContent = 'No AI headlines in the current feed.';
            target.replaceChildren(list.childElementCount ? list : empty, credit());
        }
    }).catch(() => {
        if (controller.signal.aborted) return;
        for (const target of targets) {
            target.replaceChildren('Couldn’t load AI headlines. ', link('Open Techmeme', techmeme));
        }
    });
    return () => controller.abort();
}
