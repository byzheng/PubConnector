async function importBibtexToTiddlyWikiByDOI(doi, options, tw_api, onProgress = () => {}) {
    console.info('Starting DOI import to TiddlyWiki', { doi });

    // Get Zotero items
    const item = await findOrSaveZoteroItem(doi, options, onProgress);

    if (!item) {
        console.warn('No Zotero item found with matching DOI', { doi });
        throw new Error('No Zotero item found with matching DOI.');
    }
    // get item key
    var item_key = getZoteroItemKey(item);
    if (item_key === null) {
        console.warn('Zotero item key was missing', { doi });
        throw new Error('The Zotero item has no item key.');
    }
    // get the pdf attachement key
    const attachmentHref = item?.links?.attachment?.href;
    let pdf_key = null;
    if (attachmentHref) {
        const parts = attachmentHref.split('/');
        pdf_key = parts[parts.length - 1];
    }
    //console.log("pdf_key", pdf_key);

    const zotero_bibtex_host = options.zoterohost.replace(/api\//, 'better-bibtex/json-rpc');
    onProgress('Retrieving the Better BibTeX citation key...', 2);
    const cite_key = await getBibtexCiteKey(zotero_bibtex_host, item_key);

    if (cite_key === null) {
        console.warn('Could not retrieve Better BibTeX cite key', { doi, item_key });
        throw new Error('Could not retrieve the Better BibTeX citation key.');
    }
    const foundCiteKey = cite_key[item_key];
    if (!foundCiteKey) {
        console.warn('Better BibTeX cite key not found for item', { doi, item_key });
        throw new Error('No Better BibTeX citation key found for the item.');
    }
    // get bibtex entry according to cite key
    onProgress('Retrieving the BibTeX entry...', 2);
    const bibtex = await getBibtexByCiteKey(zotero_bibtex_host, foundCiteKey);
    if (bibtex === null) {
        console.warn('Could not retrieve BibTeX entry for cite key', { doi, foundCiteKey });
        throw new Error('Could not retrieve the BibTeX entry.');
    }


    // send bibtex entry to tiddlywiki

    console.info('Sending BibTeX entry to TiddlyWiki', { doi, foundCiteKey });
    onProgress('Saving the BibTeX entry to TiddlyWiki...', 3);
    await tw_api.addNewBibtex(bibtex);
    console.info('BibTeX entry saved to TiddlyWiki', { doi, foundCiteKey });

    onProgress('Opening the saved TiddlyWiki entry...', 3);
    await new Promise(resolve => setTimeout(resolve, 1000));

    chrome.runtime.sendMessage({
        from: "webpage",
        method: "open-tiddler",
        tiddler: foundCiteKey
    });



    await new Promise(resolve => setTimeout(resolve, 1000));

    //console.log("bibtex", bibtex);
    // trigger single file save
    const singlefileid = options.singlefileid;
    if (singlefileid) {
        console.info('Requesting SingleFile page capture', { doi, foundCiteKey });
        onProgress('Capturing and uploading the page with SingleFile. Approve the request in SingleFile if prompted...', 4);
        try {
            const result = await chrome.runtime.sendMessage({
                from: "saveSingleFileToTiddlyWiki",
                singlefileid,
                tiddlywikihost: options.tiddlywikihost
            });
            if (!result?.success) {
                throw new Error(result?.error || "No response from the capture request");
            }
        } catch (error) {
            throw new Error(`TiddlyWiki entry saved, but SingleFile capture or upload failed: ${error.message}`);
        }
    }
    // Pause for 1 second before proceeding
    console.info('Completed DOI import to TiddlyWiki', { doi, foundCiteKey });
    return foundCiteKey;
}

async function findOrSaveZoteroItem(doi, options, onProgress = () => {}) {
    onProgress('Checking Zotero for this DOI...', 1);
    let item = await zoteroSearchItemsByDOI(doi, options.zoterohost);
    if (!item && options.zoteroconnectorid) {
        onProgress('Saving the page to Zotero...', 1);
        await saveToZotero(options.zoteroconnectorid);
        onProgress('Checking Zotero for the saved item...', 1);
        item = await zoteroSearchItemsByDOI(doi, options.zoterohost);
    }
    return item;
}

async function saveToZotero(connectorId) {
    const result = await chrome.runtime.sendMessage({
        from: "saveToZotero",
        connectorId
    });

    if (result?.status === "success") {
        console.info('Saved to Zotero', { tabId: result.tabId });
        return;
    }
    if (result?.status === "partial") {
        console.error('Item saved, but attachments failed:', result.attachmentFailures);
        throw new Error('Zotero item saved, but attachments failed. Check the console for details.');
    }
    throw new Error(`Zotero save failed: ${result?.error || 'No valid response from connector'}`);
}

async function requestSingleFileSave(singlefileid) {
    try {
        const response = await Promise.race([
            chrome.runtime.sendMessage(singlefileid, "save-page"),
            new Promise(resolve => setTimeout(() => resolve({ timeout: true }), 10000))
        ]);

        if (response?.timeout) {
            console.warn('SingleFile did not finish within 10 seconds. Continuing without waiting longer.');
            return true;
        }

        if (response === undefined) {
            console.warn('SingleFile did not provide a completion response. Page reload skipped.');
            return false;
        }

        if (response?.ok === false) {
            console.warn('SingleFile reported a save failure:', response);
            return false;
        }

        return true;
    } catch (error) {
        console.warn('Failed to send save request to SingleFile:', error);
        return false;
    }
}
