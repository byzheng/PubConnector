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

    function copyTwCitation(title, container) {
        if (!title) {

            return;
        }
        const elements = createElementByURL("#", "images/Copy.svg", container)
        elements[0].addEventListener("click", function (event) {
            event.preventDefault();
            const textToCopy = "<<ref2 " + title + ">>"
            if (!document.hasFocus()) {
                console.warn("Document is not focused. Clipboard copy may fail.");
                return;
            }
            navigator.clipboard.writeText(textToCopy).then(() => {

                showNotification(`Copied: ${textToCopy}`, 1500);
            }).catch(err => {
                console.error("Failed to copy text: ", err);
            });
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
        button.title = "Add default tags";
        button.setAttribute("aria-label", "Add default tags");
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
            try {
                await tw_api.putTiddler(title, tags);
            } catch (error) {
                console.error("Failed to add default tags:", error);
                const message = error instanceof Error ? error.message : String(error);
                showNotification(`Failed to add default tags: ${message}`, 4000);
                button.disabled = false;
                return;
            }
            showNotification("Default tags added.", 2000);
            try {
                if (typeof onTagged === "function") {
                    await onTagged(tags);
                }
            } catch (error) {
                console.error("Default tags were added, but refresh failed:", error);
                const message = error instanceof Error ? error.message : String(error);
                showNotification(`Default tags added, but refresh failed: ${message}`, 4000);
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
        const elements = createElementByURL("#", "images/Save.svg", container)
        elements[0].setAttribute("id", "pubconnector-save-publication");
        let isSaving = false;
        elements[0].addEventListener("click", async function (event) {
            event.preventDefault();
            if (isSaving) {
                showNotification("Save already in progress...", 2000);
                return;
            }
            isSaving = true;
            showNotification("Saving to TiddlyWiki. Don't leave this page until the save is complete by TiddlyWiki and SingleFile...", 2000);
            let savedTitle;
            let tagError;
            try {
                savedTitle = await importBibtexToTiddlyWikiByDOI(doi, this_options, tw_api);
                if (!savedTitle) {
                    showNotification("Save failed. Check the console for details.", 4000);
                    return;
                }
                const tags = tw_api.parseStringArray(this_options.defaulttags || "");
                if (tags.length > 0) {
                    try {
                        await tw_api.putTiddler(savedTitle, tags);
                    } catch (error) {
                        console.error("Publication saved, but adding default tags failed:", error);
                        tagError = error;
                    }
                }
                if (typeof onSaved === "function") {
                    await onSaved(savedTitle);
                }
                if (tagError) {
                    const message = tagError instanceof Error ? tagError.message : String(tagError);
                    showNotification(`Publication saved, but adding default tags failed: ${message}`, 4000);
                }
            } catch (error) {
                console.error("Failed to save DOI to TiddlyWiki:", error);
                const message = error instanceof Error ? error.message : String(error);
                const tagMessage = tagError ? ` Adding default tags also failed: ${tagError instanceof Error ? tagError.message : String(tagError)}` : "";
                showNotification(savedTitle ? `Publication saved, but refresh failed: ${message}.${tagMessage}` : `Save failed: ${message}`, 4000);
            } finally {
                isSaving = false;
            }
        });
    }

     // Helper function to create a icon to zotero item
    function zeteroItem(key, container) {
        if (!key) {
            return;
        }
        const url = "zotero://select/library/items/" + key;
        createElementByURL(url, "images/ZoteroSquare.svg", container)
    }

    // Helper function to create a icon to open zotero pdf
    function zeteroPDF(key, container) {
        if (!key) {
            return; 
        }
        const url = "zotero://open-pdf/library/items/" + key;
        createElementByURL(url, "images/FilePdfFilled.svg", container);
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