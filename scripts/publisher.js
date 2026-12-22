// Functions for publisher pages except scholar.google.com and scopus.com

async function Publisher(options) {
    const helper = await dynamicLoadScript('scripts/helper.js');
    const this_options = options;
    const tiddlywikiHost = this_options.tiddlywikihost;
    const this_href = window.location.href;
    const tw_api = await dynamicLoadScript('scripts/api/tiddlywiki-api.js');
    const this_tw = tw_api.Tiddlywiki(options.tiddlywikihost);
    let referenceControls = new WeakMap();

    async function waitForDOI(selectors, maxAttempts = 10, delayMs = 500) {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const doi = helper.getDOI(selectors);
            if (doi !== undefined) {
                return doi;
            }
            await helper.delay(delayMs);
        }
        return;
    }

    async function execute() {
        const selectors = await this_tw.getDOISelectors();
        var doi = await waitForDOI(selectors);
        if (doi === undefined) {
            return;
        }

        const banner = await Banner(this_options);
        // remove old banner if exists
        banner.remove();
        // remove previously injected icons and tags
        document.querySelectorAll(".tw-reference-anchor, .tw-icon, .tw-icon-tiny, .tw-tag").forEach(el => el.remove());
        document.querySelectorAll("[data-tw-reference-tabindex]").forEach(el => {
            el.removeAttribute("tabindex");
            el.removeAttribute("data-tw-reference-tabindex");
        });
        document.querySelectorAll(".tw-reference-matched").forEach(el => el.classList.remove("tw-reference-matched"));
        referenceControls = new WeakMap();
        // Add publisher banner
        await banner.publisher(doi);
        // Add Zotero related icons
        // await addZoteroIconsDOI(banner.container(), doi, this_options.zoterohost);

        // Add other information into pages

        // Wait to load page as some website will render the whole page later
        await waitForLoading();

        // Insert author and domain information
        if (banner.tiddler()) {
            const tag_widget = await TagWidget(options);
            tag_widget.create(banner.tiddler());
        }
        // Update publisher page if necessary
        await update_page();
        // banner.setWidth();
        // inject reference
        await injectReference(doi, this_options);

    }

    async function update_page() {
        let href = this_href;
        if (href.includes("iopscience.iop.org")) {
            await update_page_iop();
        }
        if (href.includes("onlinelibrary.wiley.com")) {
            await update_page_wiley();
        }
        if (href.includes("nature.com")) {
            await update_page_nature();
        }
    }
    async function update_page_nature() {
        // Click the "Show more" button in the references section if present
        const maxAttempts = 10;
        const intervalMs = 500;
        let attempts = 0;

        await new Promise(resolve => {
            const tick = () => {
                attempts += 1;
                // Find the button with the correct aria attributes and span text
                const button = Array.from(document.querySelectorAll('button[aria-expanded="false"][aria-describedby]'))
                    .find(btn => {
                        const span = btn.querySelector('span.c-article-box__button-text[data-expandable-label]');
                        return span && /show more/i.test(span.textContent);
                    });
                if (button) {
                    button.click();
                    resolve();
                    return;
                }
                if (attempts < maxAttempts) {
                    setTimeout(tick, intervalMs);
                } else {
                    resolve();
                }
            };
            tick();
        });
    }
    async function update_page_wiley() {
        // Wait for the references section accordion to appear, then click to expand
        const maxAttempts = 20;
        const intervalMs = 500;
        let attempts = 0;

        // Step 1: click the toggle if collapsed
        const clicked = await new Promise(resolve => {
            const tick = () => {
                attempts += 1;
                const refSection = document.querySelector(".article-section.article-section__references");
                if (refSection) {
                    const toggle = refSection.querySelector("div.accordion__control[aria-expanded]");
                    if (toggle && toggle.getAttribute("aria-expanded") === "false") {
                        toggle.click();
                    }
                    resolve(!!refSection);
                    return;
                }
                if (attempts < maxAttempts) {
                    setTimeout(tick, intervalMs);
                } else {
                    resolve(false);
                }
            };
            tick();
        });

        if (!clicked) return;

        // Step 2: wait for the AJAX content to load (li items appear inside the section)
        await new Promise(resolve => {
            let waitAttempts = 0;
            const waitTick = () => {
                waitAttempts += 1;
                const refSection = document.querySelector(".article-section.article-section__references");
                if (refSection && refSection.querySelector("li[data-bib-id]")) {
                    resolve();
                    return;
                }
                if (waitAttempts < 20) {
                    setTimeout(waitTick, 500);
                } else {
                    resolve();
                }
            };
            waitTick();
        });
    }

    async function update_page_iop() {
        // Click the "Show References" button to expand references (may load late)
        const maxAttempts = 20;
        const intervalMs = 500;
        let attempts = 0;

        const tryClick = () => {
            const referencesButton = document.getElementById('references');
            if (referencesButton) {
                if (referencesButton.getAttribute('aria-expanded') === 'false') {
                    referencesButton.click();
                }
                return true;
            }
            return false;
        };

        const tick = () => {
            attempts += 1;
            if (tryClick()) return;
            if (attempts < maxAttempts) {
                setTimeout(tick, intervalMs);
            }
        };

        tick();
        // Give the page time to render references after expanding
        await helper.delay(2000);
    }

    // Helper function to add TiddlyWiki icons and links to the banner
    function addTiddlyWikiIconsDOIinText(divs, tiddler, host) {
        const divList = Array.isArray(divs) ? divs : [divs];
        let tw_class = "tw-svg-inline";
        divList.forEach(div => {

            const nextElement = div.nextElementSibling;
            const hasTwSvgNext = nextElement &&
                nextElement.tagName === 'A' &&
                nextElement.classList.contains(tw_class);
            if (hasTwSvgNext) {
                return;
            }
            //tw_svgs = div.querySelectorAll("." + tw_class);
            // if (tw_svgs.length > 0) {
            //     return;
            // }
            const icon = Icon(this_options).openTwItem(tiddler.title, undefined,
                tw_class);
            //icon.classList.add(tw_class);
            div.parentElement.insertBefore(icon, div.nextSibling);
        })
    }


    function referenceActions(element) {
        const isLink = element.tagName === "A";
        const existing = referenceControls.get(element);
        if (existing) {
            return existing;
        }

        element.classList.add(isLink ? "tw-reference-trigger" : "tw-reference-entry");
        const anchor = document.createElement("span");
        anchor.classList.add("tw-reference-anchor");
        if (!isLink) {
            anchor.classList.add("tw-reference-entry-anchor");
        }
        const actions = document.createElement("span");
        actions.classList.add("tw-reference-actions");
        anchor.appendChild(actions);
        referenceControls.set(element, actions);
        if (isLink) {
            element.parentElement.insertBefore(anchor, element.nextSibling);
        } else {
            if (!element.hasAttribute("tabindex") &&
                !element.querySelector('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')) {
                element.setAttribute("tabindex", "0");
                element.setAttribute("data-tw-reference-tabindex", "");
            }
            let parent = element;
            while (true) {
                let last = parent.lastChild;
                while (last && (last.nodeType === 8 || (last.nodeType === 3 && !last.textContent.trim()))) {
                    last = last.previousSibling;
                }
                if (!last || last.nodeType !== 1 || !["P", "DIV", "SPAN"].includes(last.tagName)) {
                    break;
                }
                parent = last;
            }
            parent.appendChild(anchor);
        }
        return actions;
    }

    function addReferenceActions(element, doi, tiddler) {
        const actions = referenceActions(element);
        const existing = Array.from(actions.children);
        if (!existing.some(action => action.dataset.doi === doi && action.dataset.kind === "publisher")) {
            const link = document.createElement("a");
            link.classList.add("tw-reference-action", "tw-icon-tiny");
            link.dataset.doi = doi;
            link.dataset.kind = "publisher";
            link.href = "https://doi.org/" + doi;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.title = "Open publication at publisher";
            link.setAttribute("aria-label", `Open publication at publisher: ${doi}`);
            const img = document.createElement("img");
            img.src = chrome.runtime.getURL("images/LinkOut.svg");
            img.alt = "";
            link.appendChild(img);
            actions.appendChild(link);
        }
        if (tiddler && !existing.some(action => action.dataset.doi === doi && action.dataset.kind === "tiddlywiki")) {
            const link = Icon(this_options).openTwItem(tiddler.title);
            link.classList.add("tw-reference-action");
            link.dataset.doi = doi;
            link.dataset.kind = "tiddlywiki";
            link.title = "Open TiddlyWiki item";
            link.setAttribute("aria-label", `Open TiddlyWiki item: ${tiddler.title}`);
            link.firstElementChild.alt = "";
            actions.appendChild(link);
        }
    }


    async function injectReference(thisdoi, options) {

        const crossref_work = await crossrefWorks(thisdoi); // Get works from crossref
        let crossref_reference;
        if (crossref_work && crossref_work.message && crossref_work.message.reference) {
            crossref_reference = crossref_work.message.reference;
        }
        if (!crossref_reference) {
            console.log("No crossref reference found for DOI: " + thisdoi);
            return;
        }

        let href = window.location.href;
        if (!href) return;

        let url = new URL(href);
        let twHost = new URL(options.tiddlywikihost);

        if (url.hostname === twHost.hostname) {
            href = getURL();
        }

        function get_href_id(element) {
            let ref_href = element.getAttribute("href");
            if (!ref_href.includes("#")) return null;
            ref_href = ref_href.split("#")[1];
            return ref_href;
        }
        function get_href_id_mdpi(element) {
            let str = get_href_id(element);
            const match = str.match(/^B(\d+)-/);
            return match ? `ref_${match[1]}` : null;
        }
        function get_href_id_connectsci(element) {
            const refId = element.getAttribute('data-modal-source-id');
            return refId ? refId : null;
        }
        function get_href_id_iop(element) {
            let refId = element.getAttribute("id");
            if (!refId) return null;
            // Remove fnref- prefix if present
            if (refId.startsWith("fnref-")) {
                refId = refId.substring(6);
            }
            return refId ? refId : null;
        }



        // Mapping of site-specific settings
        // For each supported site, define:
        // - css_reference: CSS selector to find reference links
        // - getRefSelector: function to get the selector for the full reference element
        // - getCrossRefKey: function to find the corresponding crossref entry as crossref might contain the reference ID used in the website/publisher
        // - extractEID: (optional) function to extract Scopus EID if applicable only for ScienceDirect
        const siteConfig = {
            "sciencedirect.com": {
                css_reference: 'a.anchor.anchor-primary[data-xocs-content-type="reference"]',
                getRefSelector: element => `li:has(span > a.anchor.anchor-primary[href="#${element.getAttribute("name")}"])`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id(element))),
                extractEID: extractScopusEID
            },
            "link.springer.com": {
                css_reference: 'a[data-track-action="reference anchor"]',
                getRefSelector: element => `li.c-article-references__item:has(p[id="${get_href_id(element)}"])`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id(element).replace('ref-', '')))
            },
            "mdpi.com": {
                css_reference: 'a.html-bibr',
                getRefSelector: element => `ol > li[id=${get_href_id(element)}]`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id_mdpi(element)))
            },
            "nature.com": {
                css_reference: 'a[data-track-action="reference anchor"]',
                getRefSelector: element => `li:has(> p[id=${get_href_id(element)}])`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id(element).replace('ref-', '')))
            },
            "cell.com": {
                css_reference: 'span.reference-citations > a[role="doc-biblioref"]',
                getRefSelector: element => `div.citations:has(a[href="#${element.getAttribute("id")}"])`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(element.getAttribute("data-xml-rid")))
            },
            "wiley.com": {
                css_reference: 'span > a.bibLink',
                getRefSelector: element => `li[data-bib-id="${get_href_id(element)}"]`
            },
            "biomedcentral.com": {
                css_reference: 'a[data-track-action="reference anchor"]',
                getRefSelector: element => `li:has(p[id="${get_href_id(element)}"])`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id(element).replace('ref-', '')))
            },
            "academic.oup.com": {
                css_reference: 'a.link.link-ref',
                getRefSelector: element => `div[content-id="${element.getAttribute("reveal-id")}"]`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(element.getAttribute("reveal-id")))
            },
            "publish.csiro.au": {
                css_reference: 'a.reftools',
                getRefSelector: element => `div#${get_href_id(element)} ~ a.reftools`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id(element)))
            },
            "frontiersin.org": {
                css_reference: 'a[href^="#B"]',
                getRefSelector: element => `div.References:has(a[id="${get_href_id(element)}"]),li.References__item[id="${get_href_id(element)}"]`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id(element)))
            },
            "connectsci.au": {
                css_reference: 'a.link.link-ref[data-modal-source-id]',
                getRefSelector: element => `div[data-content-id="${get_href_id_connectsci(element)}" i]`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id_connectsci(element)))
            },
            "iopscience.iop.org": {
                css_reference: 'a.cite',
                getRefSelector: element => `li[data-reference][id="${get_href_id_iop(element)}"]`,
                getCrossRefKey: (element, crossref_work) => crossref_work.find(item => item.key.endsWith(get_href_id_iop(element)))
            }
        };

        // Find matching site configuration
        let siteKey = Object.keys(siteConfig).find(site => href.includes(site));
        if (!siteKey) return;
        let { css_reference, getRefSelector, getCrossRefKey, extractEID } = siteConfig[siteKey];

        // Query reference elements
        const elements = document.querySelectorAll(css_reference);
        const requests = [];
        elements.forEach(element => {
            let dois_reference = [];
            let dois_crossref = [];
            // get DOI from reference elements
            let reference_element;
            let reference_text;

            if (getRefSelector) {
                let ref_selector = getRefSelector(element);
                if (!ref_selector) return;
                reference_element = document.querySelector(ref_selector);
                if (!reference_element) return;
                reference_text = reference_element.outerHTML;
            }

            if (!reference_text || !reference_element) return;

            // // Special handling for Scopus EID on ScienceDirect
            // if (extractEID) {
            //     let eid = extractEID(reference_text);
            //     if (eid !== null) {
            //         injectReferenceByEID([element, reference_element], eid, options);
            //         return;
            //     }
            // }

            // Extract and process DOIs
            dois_reference = helper.extractDOIs(reference_text).map(d => d.toLowerCase());
            // get doi from from crossres
            if (getCrossRefKey) {
                let items_crossref = getCrossRefKey(element, crossref_reference);
                if (items_crossref && items_crossref.DOI) dois_crossref = [items_crossref.DOI.toLowerCase()];
            }
            let dois = [...new Set([...dois_reference, ...dois_crossref])];
            //dois = dois_crossref;
            //console.log(get_href_id(element), ": ", dois);
            dois.forEach(doi => {
                if (doi !== thisdoi) {
                    requests.push(injectReferenceByDOI([element, reference_element], doi));
                }
            });
        });
        await Promise.all(requests);
    }

    async function injectReferenceByDOI(elements, doi) {
        elements.forEach(element => addReferenceActions(element, doi));
        // Make the request to TiddlyWiki
        var filter = `[tag[bibtex-entry]] :filter[get[bibtex-doi]search:title[${doi}]]`;
        const tiddlers = await this_tw.getTiddlers(filter);
        if (tiddlers.length === 1) {
            elements.forEach(element => {
                if (element.tagName === "A") {
                    element.classList.add("tw-reference-matched");
                }
                addReferenceActions(element, doi, tiddlers[0]);
            });
        }
    }


    async function injectReferenceByEID(element, eid, options) {
        eid = eid.toLowerCase();
        var filter = `[tag[bibtex-entry]] :filter[get[scopus-eid]lowercase[]match[${eid}]]`;
        const tiddlers = await this_tw.getTiddlers(filter);
        if (tiddlers.length !== 1) {
            return;
        }
        const bibtex_doi = tiddlers[0]["bibtex-doi"];
        let doi = extractDOIs(bibtex_doi);
        if (doi.length !== 1) {
            return;
        }
        addTiddlyWikiIconsDOIinText(element, tiddlers[0], options.tiddlywikihost);
    }


    function waitForLoading() {

        let href = window.location.href;
        if (href == undefined) {
            return;
        }
        let timeout = 0;
        if (href.includes("sciencedirect.com")) {
            timeout = 1500;
        } else {
            return;
        }
        return new Promise(resolve => setTimeout(resolve, timeout));
    }
    return {
        execute: execute
    };
}

