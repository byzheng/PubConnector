async function OpenAlex(options) {
    const tw_api = await dynamicLoadScript('scripts/api/tiddlywiki-api.js');
    const tw = tw_api.Tiddlywiki(options.tiddlywikihost);
    const processed = new WeakMap();

    function addIcon(item, state) {
        state.icon = Icon(options).openTwItem(state.tiddler.title, undefined, "tw-svg-small");
        state.icon.classList.add("tw-openalex-icon");
        state.icon.title = "Open saved TiddlyWiki item";
        state.icon.setAttribute("aria-label", state.icon.title);
        item.classList.add("tw-openalex-match");
        item.appendChild(state.icon);
    }

    function processItems() {
        const items = document.querySelectorAll(".results-container .result-item");
        for (const item of items) {
            const doiLink = item.querySelector(".result-doi-link");
            const doi = doiLink ? doiLink.textContent.trim() : "";
            const previous = processed.get(item);
            if (previous && previous.doi === doi) {
                if (previous.tiddler && !item.contains(previous.icon)) {
                    addIcon(item, previous);
                }
                continue;
            }
            if (previous && previous.icon) {
                previous.icon.remove();
            }
            if (previous) {
                item.classList.remove("tw-openalex-match");
            }
            if (!doi) {
                processed.delete(item);
                continue;
            }

            const state = { doi, icon: null, tiddler: null };
            processed.set(item, state);
            tw.getTiddlerByDOI(doi).then(tiddler => {
                if (processed.get(item) !== state) {
                    return;
                }
                if (!item.isConnected) {
                    processed.delete(item);
                    return;
                }
                const currentLink = item.querySelector(".result-doi-link");
                if (!currentLink || currentLink.textContent.trim() !== doi) {
                    processItems();
                    return;
                }
                if (!tiddler || !tiddler.title) {
                    return;
                }
                state.tiddler = tiddler;
                addIcon(item, state);
            }).catch(error => {
                if (processed.get(item) === state) {
                    processed.delete(item);
                }
                console.error("Failed to find OpenAlex result in TiddlyWiki:", error);
            });
        }
    }

    async function execute() {
        const observer = new MutationObserver(processItems);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        processItems();
    }

    return { execute };
}
