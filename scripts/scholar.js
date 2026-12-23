async function Scholar(options) {
    const helper = await dynamicLoadScript('scripts/helper.js');
    const this_options = options;
    const tiddlywikiHost = this_options.tiddlywikihost;
    let tiddlerColleague;
    const tw_api = await dynamicLoadScript('scripts/api/tiddlywiki-api.js');
    const tw = tw_api.Tiddlywiki(options.tiddlywikihost);
    // Main function for Google Scholar
    async function execute() {
        var href = window.location.href;

        // Add colleague banner for google scholar
        let sid = URL.parse(href).searchParams.get("user");
        if (sid !== undefined && sid !== null) {
            authorPage(sid);
        } else {
            await processScholarItems();
        }
        // open all links in new tab
        // document.querySelectorAll('a').forEach(link => {
        //     link.setAttribute('target', '_blank');
        // });

    }
    async function authorPage(sid) {
        // Add colleague banner for google scholar
        const banner = await Banner(this_options);
        await banner.colleague(sid, "google-scholar");
        tiddlerColleague = banner.tiddler()
        //tiddlerColleague = await getColleague(sid, "scholar", tiddlywikiHost);
        // For items in the author page
        await authorPageItemsAwait();
        await saveAuthorCites(sid);
    }
    async function saveAuthorCites(sid) {
        // Click show clickShowMore
        await new Promise(resolve => {
            (function clickShowMore() {
                const button = document.querySelector("button#gsc_bpf_more:not([disabled])");
                if (button) {
                    button.click();
                    setTimeout(clickShowMore, 1000); // Adjust the delay as needed
                } else {
                    console.log("All publications loaded.");
                    resolve();
                }
            })();
        });
        const items = document.querySelectorAll("tr.gsc_a_tr");
        const allCites = [];
        for (let item of items) {
            const item_meta = getCitesFromAuthorPage(item);
            if (!item_meta) {
                continue;
            }

            allCites.push(item_meta);
        }
        await tw.saveScholarAuthorCites(sid, allCites);
    }
    async function authorPageItemsAwait() {

        processCitationItems();
        const observer = new MutationObserver(mutationList =>
            mutationList.filter(m => m.type === 'childList').forEach(m => {
                m.addedNodes.forEach(function (element) {
                    processCitationItems();
                });
            }));
        //const targetElements = document.querySelectorAll("tbody#gsc_a_b,div#gs_ra_b");
        const targetElements = document.querySelectorAll("tbody#gsc_a_b");
        targetElements.forEach((i) => {
            observer.observe(i, {
                childList: true,
                subtree: true
            })
        })
        return;
    }

    async function processScholarItems() {
        var items = document.querySelectorAll("div.gs_r.gs_or.gs_scl, div.gs_ora");
        const highlightTags = await getHighlightTags(this_options, tw);
        for (let i = 0; i < items.length; i++) {
            const hidden = Hidden();
            // skip if already added
            if (hidden.has(items[i])) {
                continue;
            }
            hidden.create(items[i]);

            let tiddler = await getTiddlerForScholarItem(items[i]);
            if (!tiddler) {
                continue;
            }
            const icon = Icon(this_options);
            let span = icon.openTwItem(tiddler.title, undefined,
                "tw-svg-small");
            const tags = tw.parseStringArray(tiddler.tags || []);
            setIconHighlight(span, tags.some(tag => highlightTags.has(tag)));
            var qry = "div.gs_fl, h3.gs_ora_tt";
            let target = items[i].querySelector(qry);
            if (!target) {
                continue;
            }
            const control = createItemControl(target, span);
            const tagButton = icon.addDefaultTags(tiddler.title, control, tw, updatedTags => {
                setIconHighlight(span, updatedTags.some(tag => highlightTags.has(tag)));
            }, "tw-svg-small");
            if (tagButton) {
                tagButton.classList.add("tw-secondary-action");
                control.classList.add("tw-scholar-has-default-tags");
            }
            // Update authors for this item
            const authorLinks = items[i].querySelectorAll('a');
            authorLinks.forEach(async link => {
                const href = link.getAttribute('href');
                if (!href) {
                    return;
                }
                const id = getScholarUserFromUrl(href);
                if (!id) {
                    return;
                }
                var filter = `[tag[Colleague]search:google-scholar[${id}]]`;
                const tiddler = await tw.getTiddlerByFilter(filter);
                if (!tiddler || !tiddler.title) {
                    return;
                }
                link.textContent = tiddler.title;
                link.classList.add("tw-scholar-author"); // Add class tw-tag
            });

            items[i].classList.add("tw-scholar-match");
        }
    }
    function getScholarUserFromUrl(url) {
        try {
            const parsedUrl = new URL(url, window.location.origin);
            // Check if the path contains 'citations'
            if (parsedUrl.pathname.includes('citations')) {
                return parsedUrl.searchParams.get("user");
            }
            return null;
        } catch (e) {
            return null;
        }
    }

    async function processCitationItems() {
        var items = document.querySelectorAll("tr.gsc_a_tr");
        for (let i = 0; i < items.length; i++) {
            // skip if already added
            const hidden = Hidden();
            if (hidden.has(items[i])) {
                continue;
            }
            hidden.create(items[i]);

            let tiddler = await getTiddlerForCitationItem(items[i]);
            if (!tiddler) {
                continue;
            }

            const icon = Icon(this_options);
            var span = icon.openTwItem(tiddler.title, undefined,
                "tw-svg-small");
            span.title = "Open saved TiddlyWiki item";
            span.setAttribute("aria-label", span.title);
            var qry = "td.gsc_a_y";

            let target = items[i].querySelector(qry);
            if (!target) {
                continue;
            }
            // Authoring this item if there are missing colleague
            if (!(tiddlerColleague && tiddler.tags && tiddler.tags.includes(tiddlerColleague.title))) {
                const oldTags = tw.parseStringArray(tiddler.tags);
                const mergedTags = Array.from(new Set([...oldTags, tiddlerColleague.title]));
                await tw.putTiddler(tiddler.title, tags = mergedTags, fields = []);
            }
            const control = createItemControl(target, span);
            const tagButton = icon.addDefaultTags(tiddler.title, control, tw, undefined, "tw-svg-small");
            if (tagButton) {
                tagButton.classList.add("tw-secondary-action");
                control.classList.add("tw-scholar-has-default-tags");
            }
            items[i].classList.add("tw-scholar-match");
        }
    }

    function setIconHighlight(icon, highlighted) {
        icon.classList.toggle("tw-highlight", highlighted);
        icon.title = highlighted
            ? "Open saved TiddlyWiki item (highlighted TiddlyWiki tag)"
            : "Open saved TiddlyWiki item";
        icon.setAttribute("aria-label", icon.title);
    }

    function createItemControl(target, link) {
        const control = document.createElement("span");
        control.classList.add("tw-secondary-control", "tw-scholar-control");
        control.appendChild(link);
        target.appendChild(control);
        return control;
    }

    function extractSites(item) {
        var href_cites = item.querySelector("td.gsc_a_c > a").getAttribute("href");
        if (!href_cites) {
            return;
        }
        var href_parse = URL.parse(href_cites);
        if (!href_parse) {
            return;
        }
        var cites = href_parse.searchParams.get("cites");
        if (!cites) {
            return;
        }
        return cites;
    }
    function getCitesFromAuthorPage(item) {
        const ele_a = item.querySelector("td.gsc_a_t > a");
        if (!ele_a) {
            return;
        }
        const link = ele_a.getAttribute("href");
        const title = ele_a.textContent;
        const author = ele_a.nextElementSibling ? ele_a.nextElementSibling.textContent : "";
        const publisher = ele_a.nextElementSibling && ele_a.nextElementSibling.nextElementSibling ? ele_a.nextElementSibling.nextElementSibling.textContent : "";
        var cites = extractSites(item);
        // if (!cites) {
        //     return;
        // }
        var year = item.querySelector("td.gsc_a_y").textContent;
        // if (cites.includes(",")) {
        //     return cites.split(",").map(s => s.trim());
        // }
        return {
            title: title, 
            author: author,
            publisher: publisher, 
            link: link, 
            year: year,
            cites: cites
        };
    }
    async function getTiddlerForCitationItem(item) {
        let cites = getCitesFromAuthorPage(item);
        if (!cites) {
            return;
        }
        cites = cites.cites;
        if (!cites) {
            return;
        }
        cites = cites.split(",").map(s => s.trim());
        // if cites is an array, we will get the first one
        if (!Array.isArray(cites)) {
            return;
        }
        if (cites.length === 0) {
            return;
        }
        for (let cite of cites) {
            if (!cite || cite.trim() === "") {
                continue;
            }
            //console.log("getTiddlerForCitationItem", cite);
            // get tiddler by matching cites
            let tiddler = await getTiddlerByScholarCites(cite);
            if (tiddler) {
                return tiddler;
            }
        }
        return;
    }


    async function getTiddlerForScholarItem(item) {
        // get tiddler by cid
        var cid = item.dataset.cid;
        if (!cid) {
            cid = item.dataset.did;
        }

        if (!cid) {
            return;
        }
        let tiddler;
        let cidNotSet = false;

        tiddler = await getTiddlerByScholarCID(cid);
        if (!tiddler) {
            cidNotSet = true; // if tiddler not found, we will set cid later
        }
        const cites = getScholarCites(item, cid);
        //console.log(cites);
        // get tiddler by matching url
        if (!tiddler) {
            const elementHref = item.querySelector(`a[id="${cid}"]`);
            if (elementHref) {
                tiddler = await tw.getTiddlerByURL(elementHref.getAttribute("href"));
            }
        }
        // get tiddler by matching DOI
        if (!tiddler) {
            // Extract DOIs from item.outerHTML and from the "q" parameter in href
            const href = window.location.href;
            // Merge item.outerHTML and href for DOI extraction
            //const mergedText = item.outerHTML + " " + href;
            const mergedText = href + "" + item.outerHTML;
            
            const dois = helper.extractDOIs(mergedText);
            if (dois.length > 0) {
                tiddler = await tw.getTiddlerByDOI(dois[0]);
            }
        }
        // inject scholar CID if a tiddler is found and cid is not set
        if ((cidNotSet && tiddler) ||
            (tiddler && (!tiddler["scholar-cites"] || tiddler["scholar-cites"] === ""))) {
            await tw.putTiddler(tiddler.title, [], { "scholar-cid": cid, "scholar-cites": cites });
        }
        return tiddler;
    }

    function getScholarCites(item, cid) {
        let cites = "";
        const elementHref = item.querySelector(`a[id="${cid}"]`);
        if (elementHref && elementHref.hasAttribute("data-clk")) {
            const dataClk = elementHref.getAttribute("data-clk");
            const match = dataClk.match(/[?&]d=([^&]+)/);
            if (match) {
                cites = match[1];
            }
        }
        return cites;
    }


    async function getTiddlerByScholarCID(cid) {
        if (!cid || cid.trim() === "") {
            // console.error("Scholar CID is undefined or empty");
            return;
        }
        const filter = "[tag[bibtex-entry]field:scholar-cid[" + cid + "]]";
        return tw.getTiddlerByFilter(filter);
    }


    async function getTiddlerByScholarCites(cites) {
        if (!cites || cites.trim() === "") {
            return;
        }
        const filter = "[tag[bibtex-entry]field:scholar-cites[" + cites + "]]";
        return tw.getTiddlerByFilter(filter);
    }


    return {
        execute: execute
    };
}


