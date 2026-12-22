function Hidden() {
    const hidden_class = "tw-literature-hidden";
    // Helper function to create a span to link back to Tiddlywiki
    function create(element) {
        var span = document.createElement("span");
        span.classList.add(hidden_class);
        span.hidden = true;
        element.appendChild(span);
        return span;
    }
    function has(element) {
        return element.querySelector("span." + hidden_class) !== null;
    }
    return {
        create,
        has
    };
}
let saveProgressTimer;

function Icon(options, container) {
    const this_options = options || {};
    let this_container = container;
    const this_href = window.location.href;
    let notificationTimer;
    function setContainer(container) {
        if (container) {
            this_container = container;
        }
    }
    function createElementByURL(url, icon, container, 
        img_class = "tw-svg",
        a_class = "tw-icon") {
        if (!container) {
            container = this_container;
        }
        let links = url.split(" ");
        let sas = [];
        for (let i = 0; i < links.length; i++) {
            var img = document.createElement("img");
            img.src = chrome.runtime.getURL(icon);
            img.classList.add(img_class);
            var sa = document.createElement("a");
            sa.appendChild(img);
            sa.setAttribute("href", links[i]);
            sa.setAttribute("target", "_blank");
            sa.classList.add(a_class);
            sas.push(sa);
        }
        if (container) {
            sas.forEach(element => container.appendChild(element));
        }
        return sas;
    }
    function noticationBox() {
        const notification = document.createElement("div");
        notification.id = "tw-notification";
        notification.classList.add("tw-notification");

        document.body.appendChild(notification);
        return notification;
    }

    function showNotification(message, duration = 2000) {
        let notification = document.getElementById("tw-notification");
        if (!notification) {
            notification = noticationBox();
        }
        if (notificationTimer) {
            clearTimeout(notificationTimer);
            notificationTimer = undefined;
        }
        notification.textContent = message;
        notification.style.display = "block";
        notificationTimer = setTimeout(() => {
            notification.style.display = "none";
            notificationTimer = undefined;
        }, duration);
    }

    function showSaveProgress(message, state = "working", step = 1) {
        let panel = document.getElementById("tw-save-progress");
        if (!panel) {
            panel = document.createElement("section");
            panel.id = "tw-save-progress";
            panel.classList.add("tw-save-progress");
            panel.setAttribute("role", "status");
            panel.setAttribute("aria-live", "polite");
            const title = document.createElement("div");
            title.classList.add("tw-save-progress-title");
            const detail = document.createElement("div");
            detail.classList.add("tw-save-progress-detail");
            const dismiss = document.createElement("button");
            dismiss.type = "button";
            dismiss.textContent = "Dismiss";
            dismiss.addEventListener("click", () => {
                clearTimeout(saveProgressTimer);
                saveProgressTimer = undefined;
                panel.style.display = "none";
            });
            panel.appendChild(title);
            panel.appendChild(detail);
            panel.appendChild(dismiss);
            document.body.appendChild(panel);
        }
        clearTimeout(saveProgressTimer);
        saveProgressTimer = undefined;
        panel.setAttribute("data-state", state);
        panel.children[0].textContent = state === "working" ? `Saving publication — Step ${step} of 5` : state === "success" ? "Publication saved" : "Save needs attention";
        panel.children[1].textContent = message;
        panel.children[2].hidden = state === "working";
        panel.style.display = "block";
        if (state === "success") {
            saveProgressTimer = setTimeout(() => {
                panel.style.display = "none";
                saveProgressTimer = undefined;
            }, 30000);
        }
    }

    function copyTwCitation(title, container) {
        if (!title) {
            return;
        }
        const copyContainer = document.createElement("span");
        copyContainer.classList.add("tw-copy-control");
        if (container || this_container) {
            (container || this_container).appendChild(copyContainer);
        }
        const elements = createElementByURL("#", "images/Copy.svg", copyContainer);
        elements[0].setAttribute("aria-label", "Copy reference macro");
        elements[0].title = "Copy reference macro (hover or focus for copy title)";

        const titleButton = document.createElement("button");
        titleButton.type = "button";
        titleButton.classList.add("tw-copy-title");
        titleButton.setAttribute("aria-label", "Copy TiddlyWiki title");
        titleButton.title = "Copy TiddlyWiki title";
        const titleIcon = document.createElement("img");
        titleIcon.src = chrome.runtime.getURL("images/Copy.svg");
        titleIcon.alt = "";
        titleButton.appendChild(titleIcon);
        copyContainer.appendChild(titleButton);

        function copyText(textToCopy) {
            if (!document.hasFocus()) {
                console.warn("Document is not focused. Clipboard copy may fail.");
                showNotification("Copy failed: document is not focused.", 4000);
                return;
            }
            navigator.clipboard.writeText(textToCopy).then(() => {
                showNotification(`Copied: ${textToCopy}`, 1500);
            }).catch(err => {
                console.error("Failed to copy text: ", err);
                showNotification("Failed to copy text.", 4000);
            });
        }
        elements[0].addEventListener("click", function (event) {
            event.preventDefault();
            copyText("<<ref2 " + title + ">>");
        });
        titleButton.addEventListener("click", function () {
            copyText(title);
        });
    }
    // Helper function to create an icon link to tiddlywiki by title
    function openTwItem(title, container,
        img_class = "tw-svg",
        a_class = "tw-icon") {
        var url = new URL("#" + title, this_options.tiddlywikihost);
        const elements = createElementByURL("#", "images/Tiddlywiki.svg", 
            container, img_class, a_class)
        elements[0].addEventListener("click", function (event) {
            event.preventDefault();
            chrome.runtime.sendMessage({
                from: "webpage",
                tiddler: title,
                method: "open_tiddler",
                host: this_options.tiddlywikihost
            });
        });
        return elements[0]
    }

    function scholarSearchDOI(doi, container) {
        if (!doi) {
            return;
        }
        const url = `https://scholar.google.com/scholar?q=${encodeURIComponent(doi)}`;
        createElementByURL(url, "images/GoogleScholarSquare.svg", container);
    }
    function scopusItem(doi, eid, container) {
        let url;
        if (eid) {
            url = `https://www.scopus.com/record/display.uri?eid=${eid}&origin=resultslist`;
        } else {
            url = `https://www.scopus.com/results/results.uri?s=DOI(${encodeURIComponent(doi)})`;
        }
        createElementByURL(url, "images/Scopus.svg", container);
    }
    // Helper function to create a icon to scholar.google.com
    function lensItem(doi, id, container) {
        let url;
        if (id) {
            url = `https://www.lens.org/lens/scholar/${id}/main`;
        } else {
            url = `https://www.lens.org/lens/search/scholar/list?q=${encodeURIComponent(doi)}`;
        }
        createElementByURL(url, "images/Googlelens.svg", container);
    }
    // Helper function to create an icon link to publisher by DOI
    function publisherByDOI(doi, container) {
        if (!doi) {
            return;
        }
        const url = `https://doi.org/${encodeURIComponent(doi)}`;

        createElementByURL(url, "images/LinkOut.svg", container);
    }

    function addDefaultTags(title, container, tw_api, onTagged, img_class = "tw-svg") {
        const tags = tw_api.parseStringArray(this_options.defaulttags || "");
        if (tags.length === 0) {
            return;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("tw-icon", "tw-default-tags");
        button.title = "Toggle default tags";
        button.setAttribute("aria-label", "Toggle default tags");
        const img = document.createElement("img");
        img.src = chrome.runtime.getURL("images/TagPlus.svg");
        img.alt = "";
        img.classList.add(img_class);
        button.appendChild(img);
        button.addEventListener("click", async function () {
            if (button.disabled) {
                return;
            }
            button.disabled = true;
            let result;
            try {
                result = await tw_api.toggleDefaultTags(title, tags);
            } catch (error) {
                console.error("Failed to toggle default tags:", error);
                const message = error instanceof Error ? error.message : String(error);
                showNotification(`Failed to toggle default tags: ${message}`, 4000);
                button.disabled = false;
                return;
            }
            const action = result.removed ? "removed" : "added";
            showNotification(`Default tags ${action}.`, 2000);
            try {
                if (typeof onTagged === "function") {
                    await onTagged(result.tags);
                }
            } catch (error) {
                console.error(`Default tags were ${action}, but refresh failed:`, error);
                const message = error instanceof Error ? error.message : String(error);
                showNotification(`Default tags ${action}, but refresh failed: ${message}`, 4000);
            } finally {
                button.disabled = false;
            }
        });
        if (container || this_container) {
            (container || this_container).appendChild(button);
        }
        return button;
    }

    function saveTwItem(doi, container, tw_api, onSaved) {
        const tags = tw_api.parseStringArray(this_options.defaulttags || "");
        const saveContainer = tags.length > 0 ? document.createElement("span") : undefined;
        if (saveContainer) {
            saveContainer.classList.add("tw-save-control");
            if (container || this_container) {
                (container || this_container).appendChild(saveContainer);
            }
        }
        const elements = createElementByURL("#", "images/Save.svg", saveContainer || container)
        elements[0].setAttribute("id", "pubconnector-save-publication");
        elements[0].setAttribute("aria-label", tags.length > 0 ? "Save without default tags" : "Save publication");
        elements[0].title = tags.length > 0
            ? "Save without default tags (hover or focus for save with default tags)"
            : "Save publication";
        let tagButton;
        if (saveContainer) {
            tagButton = document.createElement("button");
            tagButton.type = "button";
            tagButton.classList.add("tw-save-default-tags");
            tagButton.title = "Save with default tags";
            tagButton.setAttribute("aria-label", "Save with default tags");
            const tagIcon = document.createElement("img");
            tagIcon.src = chrome.runtime.getURL("images/TagPlus.svg");
            tagIcon.alt = "";
            tagButton.appendChild(tagIcon);
            saveContainer.appendChild(tagButton);
        }
        let isSaving = false;
        async function save(shouldApplyDefaultTags) {
            if (isSaving) {
                return;
            }
            isSaving = true;
            if (tagButton) {
                tagButton.disabled = true;
            }
            showSaveProgress("Starting save...");
            let savedTitle;
            let tagError;
            try {
                savedTitle = await importBibtexToTiddlyWikiByDOI(doi, this_options, tw_api,
                    (message, step) => showSaveProgress(message, "working", step));
                if (!savedTitle) {
                    showSaveProgress("Save failed. Check the console for details.", "error");
                    return;
                }
                showSaveProgress("Finalizing save...", "working", 5);
                if (shouldApplyDefaultTags) {
                    try {
                        showSaveProgress("Adding default tags...", "working", 5);
                        await tw_api.putTiddler(savedTitle, tags);
                    } catch (error) {
                        console.error("Publication saved, but adding default tags failed:", error);
                        tagError = error;
                    }
                }
                if (typeof onSaved === "function") {
                    showSaveProgress("Refreshing the publication banner...", "working", 5);
                    await onSaved(savedTitle);
                }
                if (tagError) {
                    const message = tagError instanceof Error ? tagError.message : String(tagError);
                    showSaveProgress(`Publication saved, but adding default tags failed: ${message}`, "error");
                } else {
                    showSaveProgress(`Saved ${savedTitle} to TiddlyWiki.`, "success");
                }
            } catch (error) {
                console.error("Failed to save DOI to TiddlyWiki:", error);
                const message = error instanceof Error ? error.message : String(error);
                const tagMessage = tagError ? ` Adding default tags also failed: ${tagError instanceof Error ? tagError.message : String(tagError)}` : "";
                showSaveProgress(savedTitle ? `Publication saved, but refresh failed: ${message}.${tagMessage}` : `Save failed: ${message}`, "error");
            } finally {
                isSaving = false;
                if (tagButton) {
                    tagButton.disabled = false;
                }
            }
        }
        elements[0].addEventListener("click", function (event) {
            event.preventDefault();
            return save(false);
        });
        if (tagButton) {
            tagButton.addEventListener("click", function () {
                return save(true);
            });
        }
        return tagButton;
    }

     // Helper function to create a icon to zotero item
    function zeteroItem(key, container) {
        if (!key) {
            return;
        }
        const url = "zotero://select/library/items/" + key;
        return createElementByURL(url, "images/ZoteroSquare.svg", container)[0];
    }

    // Helper function to create a icon to open zotero pdf
    function zeteroPDF(key, container) {
        if (!key) {
            return; 
        }
        const url = "zotero://open-pdf/library/items/" + key;
        return createElementByURL(url, "images/FilePdfFilled.svg", container)[0];
    }


    
    function scholarAuthor(url, container) {
        if (!url) {
            return;
        }
        if (this_href.includes("scholar.google")) {
            return;
        }
        const elements = createElementByURL(url, "images/GoogleScholarSquare.svg", container);
    }

    function orcidAuthor(url, container) {
        if (!url) {
            return;
        }
        if (this_href.includes("orcid.org")) {
            return;
        }
        createElementByURL(url, "images/Orcid.svg", container);
    }

    function scopusAuthor(url, container) {
        if (!url) {
            return;
        }
        if (this_href.includes("scopus.com")) {
            return;
        }
        createElementByURL(url, "images/Scopus.svg", container);
    }


    return ({
        setContainer,
        copyTwCitation,
        openTwItem,
        scholarSearchDOI,
        scopusItem,
        lensItem,
        publisherByDOI,
        addDefaultTags,
        saveTwItem,
        zeteroItem,
        zeteroPDF,
        scholarAuthor,
        orcidAuthor,
        scopusAuthor
    })
}