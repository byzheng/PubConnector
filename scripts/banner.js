async function Banner(options) {
    const this_helper = await dynamicLoadScript('scripts/helper.js');

    const this_options = options || {};
    const collapseDelayMs = this_options.bannerCollapseDelayMs || 3000;
    const collapsedAttentionMs = this_options.bannerAttentionMs || 5000;
    const hoverExpandDelayMs = 150;

    const tw_api = await dynamicLoadScript('scripts/api/tiddlywiki-api.js');
    const this_tw = tw_api.Tiddlywiki(options.tiddlywikihost);
    const this_icon = Icon(options);
    const this_href = window.location.href;
    const bannerStyleText = await loadBannerStyles();
    let this_container, this_shadow, this_panel, this_content, this_toggle, this_grip, this_tiddler, collapseTimer, expandTimer, attentionTimer, expandedWidth, resizeObserver, highlightTagsPromise, publisherRenderToken = 0;

    async function loadBannerStyles() {
        const cssUrl = chrome.runtime.getURL("styles/bibtex.css");
        const response = await fetch(cssUrl);
        const cssText = await response.text();
        const startMarker = "/* BEGIN_SHADOW_BANNER */";
        const endMarker = "/* END_SHADOW_BANNER */";
        const startIndex = cssText.indexOf(startMarker);
        const endIndex = cssText.indexOf(endMarker);
        if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
            throw new Error("Shadow banner styles not found in styles/bibtex.css");
        }
        return cssText.slice(startIndex + startMarker.length, endIndex).trim();
    }

    // Function to create and append the banner to the document
    function initContainer(toggleIconPath = "images/Tiddlywiki.svg", toggleAlt = "PubConnector") {
        this_container = document.createElement("div");
        this_container.id = "tw-banner";
        this_container.style.all = "initial";
        this_container.style.position = "fixed";
        this_container.style.top = "1em";
        this_container.style.right = "2em";
        this_container.style.zIndex = "99999";
        this_container.style.display = "block";
        this_container.style.padding = "0";
        this_container.style.margin = "0";
        this_container.style.border = "0";
        this_container.style.background = "transparent";
        this_container.style.overflow = "visible";
        this_shadow = this_container.attachShadow({ mode: "open" });

        const style = document.createElement("style");
        style.textContent = bannerStyleText;

        this_panel = document.createElement("div");
        this_panel.className = "tw-banner-shell";

        this_grip = document.createElement("div");
        this_grip.className = "tw-banner-grip";
        this_grip.title = "Drag to move banner";
        this_grip.setAttribute("aria-hidden", "true");

        this_toggle = document.createElement("button");
        this_toggle.type = "button";
        this_toggle.className = "tw-banner-toggle";
        this_toggle.setAttribute("aria-label", "Toggle PubConnector banner");

        const toggleIcon = document.createElement("img");
        toggleIcon.src = chrome.runtime.getURL(toggleIconPath);
        toggleIcon.alt = toggleAlt;
        toggleIcon.className = "tw-banner-toggle-icon";
        this_toggle.appendChild(toggleIcon);

        this_content = document.createElement("div");
        this_content.className = "tw-banner-content";

        this_toggle.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            if (isCollapsed()) {
                setCollapsed(false);
                if (event.detail === 0) {
                    const firstControl = this_content.querySelector("a, button, input");
                    if (firstControl) {
                        firstControl.focus();
                    }
                }
            }
        });

        this_shadow.addEventListener("mousedown", function (event) {
            if (event.target.closest("a, button, label")) {
                event.stopPropagation();
            }
        });

        this_panel.addEventListener("mouseenter", function () {
            clearAutoCollapse();
            if (isCollapsed()) {
                clearAutoExpand();
                expandTimer = window.setTimeout(function () {
                    expandTimer = undefined;
                    setCollapsed(false);
                }, hoverExpandDelayMs);
            }
        });
        this_panel.addEventListener("mouseleave", function () {
            clearAutoExpand();
            if (!isCollapsed() && !this_panel.contains(this_shadow.activeElement)) {
                scheduleAutoCollapseAfterExit();
            }
        });
        this_panel.addEventListener("focusin", clearAutoCollapse);
        this_panel.addEventListener("focusout", function (event) {
            if (event.target !== this_toggle && !this_panel.contains(event.relatedTarget) && !this_panel.matches(":hover")) {
                scheduleAutoCollapseAfterExit();
            }
        });

        this_panel.appendChild(this_grip);
        this_panel.appendChild(this_toggle);
        this_panel.appendChild(this_content);
        this_shadow.appendChild(style);
        this_shadow.appendChild(this_panel);
        document.body.appendChild(this_container);
        // Enable dragging functionality for the banner
        dragElement(this_container);
        this_icon.setContainer(this_content);
        if (typeof ResizeObserver !== "undefined") {
            resizeObserver = new ResizeObserver(function () {
                if (!isCollapsed()) {
                    setWidth();
                }
            });
            resizeObserver.observe(this_content);
        }
        setCollapsed(true, true);
    }

    function isCollapsed() {
        return this_panel && this_panel.classList.contains("tw-banner-collapsed");
    }

    function clearAutoCollapse() {
        if (collapseTimer) {
            clearTimeout(collapseTimer);
            collapseTimer = undefined;
        }
    }

    function clearAutoExpand() {
        if (expandTimer) {
            clearTimeout(expandTimer);
            expandTimer = undefined;
        }
    }

    function clearAttentionTimer() {
        if (attentionTimer) {
            clearTimeout(attentionTimer);
            attentionTimer = undefined;
        }
    }

    function startCollapsedAttention() {
        if (!this_panel) {
            return;
        }
        clearAttentionTimer();
        this_panel.classList.add("tw-banner-attention");
        attentionTimer = window.setTimeout(function () {
            if (this_panel) {
                this_panel.classList.remove("tw-banner-attention");
            }
            attentionTimer = undefined;
        }, collapsedAttentionMs);
    }

    function scheduleAutoCollapse(delay = collapseDelayMs) {
        clearAutoCollapse();
        collapseTimer = window.setTimeout(function () {
            setCollapsed(true);
        }, delay);
    }

    function scheduleAutoCollapseAfterExit() {
        scheduleAutoCollapse(this_panel.classList.contains("tw-banner-has-floating-actions") ? 1000 : 200);
    }

    function setCollapsed(collapsed, suppressAttention = false) {
        clearAutoExpand();
        if (!this_panel || !this_toggle) {
            return;
        }
        const wasCollapsed = isCollapsed();
        if (!collapsed && wasCollapsed) {
            this_panel.style.width = `${this_panel.offsetWidth}px`;
        }
        this_panel.classList.toggle("tw-banner-collapsed", collapsed);
        this_toggle.setAttribute("aria-expanded", String(!collapsed));
        const action = collapsed ? "Expand PubConnector banner" : "Collapse PubConnector banner";
        this_toggle.title = action + (this_toggle.classList.contains("tw-highlight") ? " (highlighted TiddlyWiki tag)" : "");
        if (collapsed) {
            this_panel.style.width = "";
            if (!suppressAttention) {
                startCollapsedAttention();
            }
            clearAutoCollapse();
            return;
        }
        clearAttentionTimer();
        this_panel.classList.remove("tw-banner-attention");
        if (wasCollapsed) {
            // Establish the starting width before animating to the measured content width.
            void this_panel.offsetWidth;
        }
        window.requestAnimationFrame(function () {
            setWidth();
        });
    }

    function clearContent() {
        if (!this_content) {
            return;
        }
        this_content.replaceChildren();
        this_panel.classList.remove("tw-banner-has-floating-actions");
    }

    function setToggleIcon(iconPath, altText) {
        if (!this_toggle) {
            return;
        }
        const toggleIcon = this_toggle.querySelector("img");
        if (!toggleIcon) {
            return;
        }
        toggleIcon.src = chrome.runtime.getURL(iconPath);
        toggleIcon.alt = altText;
    }

    function createSecondaryControl() {
        const control = document.createElement("span");
        control.classList.add("tw-secondary-control");
        this_content.appendChild(control);
        return control;
    }

    async function rebuildPublisher(doi, expand = false) {
        if (!doi) {
            console.error("Banner requires a DOI");
            return;
        }
        const renderToken = ++publisherRenderToken;
        const tiddler = await this_tw.getTiddlerByDOI(doi);
        if (renderToken !== publisherRenderToken) {
            return;
        }
        let highlighted = false;
        if (tiddler) {
            if (!highlightTagsPromise) {
                highlightTagsPromise = getHighlightTags(this_options, this_tw);
            }
            const highlightTags = await highlightTagsPromise;
            if (renderToken !== publisherRenderToken) {
                return;
            }
            const tags = this_tw.parseStringArray(tiddler.tags || []);
            highlighted = tags.some(tag => highlightTags.has(tag));
        }
        if (!this_container || !this_container.isConnected) {
            initContainer();
        }
        this_tiddler = tiddler;
        clearContent();
        this_toggle.classList.toggle("tw-highlight", highlighted);
        this_toggle.setAttribute("aria-label", highlighted
            ? "Toggle PubConnector banner (highlighted TiddlyWiki tag)"
            : "Toggle PubConnector banner");
        const action = isCollapsed() ? "Expand PubConnector banner" : "Collapse PubConnector banner";
        this_toggle.title = action + (highlighted ? " (highlighted TiddlyWiki tag)" : "");
        await iconZotero(doi, renderToken);
        if (renderToken !== publisherRenderToken) {
            return;
        }
        if (this_tiddler) {
            setToggleIcon("images/Tiddlywiki.svg", "PubConnector");
            //this_icon.scopusItem(doi, this_tiddler["scopus-eid"]);
            //this_icon.lensItem(doi, this_tiddler["lens"]);

            this_icon.copyTwCitation(this_tiddler.title);
            this_panel.classList.add("tw-banner-has-floating-actions");
            this_icon.scholarSearchDOI(doi);
            const twControl = createSecondaryControl();
            const link = this_icon.openTwItem(this_tiddler.title, twControl);
            link.setAttribute("aria-label", "Open TiddlyWiki item");
            const tagButton = this_icon.addDefaultTags(this_tiddler.title, twControl, this_tw, async function () {
                await rebuildPublisher(doi, true);
            });
            if (tagButton) {
                tagButton.classList.add("tw-secondary-action");
                link.title = "Open TiddlyWiki item (hover or focus to toggle default tags)";
            } else {
                link.title = "Open TiddlyWiki item";
            }
            if (highlighted) {
                link.classList.add("tw-highlight");
                link.title += " (highlighted TiddlyWiki tag)";
            }
        } else {
            setToggleIcon("images/Save.svg", "Save to TiddlyWiki");
            // If no tiddler found, create default links
            //this_icon.lensItem(doi);

            this_icon.publisherByDOI(doi);
            this_icon.scholarSearchDOI(doi);
            //this_icon.scopusItem(doi);
            const tagButton = this_icon.saveTwItem(doi, undefined, this_tw, async function () {
                await rebuildPublisher(doi, true);
            });
            if (tagButton) {
                this_panel.classList.add("tw-banner-has-floating-actions");
            }
        }


        setWidth();
        if (expand) {
            setCollapsed(false);
        }
    }



    async function getTiddlerByID(id, field) {
        var filter = `[tag[Colleague]search:${field}[${id}]]`;
        this_tiddler = await this_tw.getTiddlerByFilter(filter);
        if (!this_tiddler) {
            //console.error("No tiddler found for filter: " + filter);
            return;
        }
    }
    async function colleague(id, field) {
        if (!id) {
            console.error("Banner requires an id");
            return;
        }
        if (!field) {
            console.error("Banner requires a field");
            return;
        }
        await getTiddlerByID(id, field);
        if (!this_tiddler) {
            console.log("No tiddler found for id: " + id);
            return;
        }
        initContainer(); // Initialize the container
        this_icon.openTwItem(this_tiddler.title);
        this_icon.scholarAuthor(this_tiddler["google-scholar"]); // create an icon to link to google scholar author page
        this_icon.orcidAuthor(this_tiddler["orcid"]); // create an icon to link to ORCID author page
        this_icon.scopusAuthor(this_tiddler["scopus"]); // create an icon to link to Scopus author page
        setWidth(); // Set the width of the banner
    }

    async function publisher(doi) {
        await rebuildPublisher(doi);
    }

    // remove
    function remove() {
        clearAutoCollapse();
        clearAutoExpand();
        clearAttentionTimer();
        if (resizeObserver) {
            resizeObserver.disconnect();
            resizeObserver = undefined;
        }
        const banner = this_container || document.getElementById('tw-banner');
        if (banner) {
            banner.remove(); // Removes the element from the DOM
        }
    }





    // Helper function to set width of banner
    function setWidth() {
        if (!this_content) {
            return;
        }
        const styles = window.getComputedStyle(this_panel);
        const horizontalPadding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
        const horizontalBorder = parseFloat(styles.borderLeftWidth) + parseFloat(styles.borderRightWidth);
        const gap = parseFloat(styles.columnGap);
        expandedWidth = Math.ceil(this_content.scrollWidth + this_grip.offsetWidth + gap + horizontalPadding + horizontalBorder + 2);
        if (!isCollapsed()) {
            this_panel.style.width = `${expandedWidth}px`;
        }
    }



    // Helper function to add TiddlyWiki icons and links to the banner
    async function iconZotero(doi, renderToken = publisherRenderToken) {

        if (renderToken !== publisherRenderToken) {
            return;
        }

        const zotero = Zotero(this_options.zoterohost);
        const item = await zotero.searchItemsByDOI(doi);
        if (renderToken !== publisherRenderToken || !item) {
            return;
        }

        var item_key = zotero.getItemKey(item);
        if (renderToken !== publisherRenderToken || !item_key) {
            return;
        }
        const zoteroControl = createSecondaryControl();
        const zoteroLink = this_icon.zeteroItem(item_key, zoteroControl); // Add icon to zotero item
        zoteroLink.setAttribute("aria-label", "Open Zotero item");
        zoteroLink.title = "Open Zotero item";

        // Get children for pdfs
        const items_children = await zotero.children(item_key);
        if (renderToken !== publisherRenderToken || !Array.isArray(items_children) || items_children.length === 0) {
            return;
        }
        for (let i = 0; i < items_children.length; i++) {
            if (renderToken !== publisherRenderToken) {
                return;
            }
            const item = items_children[i];

            // Check if the contentType is "application/pdf"
            if (item.data && item.data.contentType === "application/pdf") {
                var pdf_key = zotero.getItemKey(item);
                if (renderToken !== publisherRenderToken) {
                    return;
                }
                if (!pdf_key) {
                    continue;
                }
                const pdfLink = this_icon.zeteroPDF(pdf_key, zoteroControl);
                pdfLink.classList.add("tw-secondary-action");
                this_panel.classList.add("tw-banner-has-floating-actions");
                pdfLink.setAttribute("aria-label", "Open Zotero PDF");
                pdfLink.title = "Open Zotero PDF";
                zoteroLink.title = "Open Zotero item (hover or focus to open PDF)";
                return;
            }

        }
    }



    return {
        colleague: colleague,
        publisher: publisher,
        remove: remove,
        tiddler: () => this_tiddler,
        container: () => this_container,
        setWidth: setWidth,
        iconZotero: iconZotero
    }
}


// Helper function to create an icon link to tiddlywiki by title
// Will remove it when all functions are moved to icon.js
function tw_link(title, cls, host, icon = "images/Tiddlywiki.svg", hidden = false) {
    var img = document.createElement("img");
    img.src = chrome.runtime.getURL(icon);
    img.classList.add(cls);
    var sa = document.createElement("a");
    sa.appendChild(img);
    var url = new URL("#" + title, host);
    sa.setAttribute("href", url);
    sa.setAttribute("target", "_blank");
    sa.classList.add("tw-icon-tiny");
    sa.addEventListener("click", function (event) {
        event.preventDefault();
        chrome.runtime.sendMessage({
            from: "webpage",
            tiddler: title,
            method: "open_tiddler",
            host: host
        });
    });

    return sa;
}
