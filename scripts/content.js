
function loadOptions() {
    return new Promise((resolve) => {
        chrome.storage.sync.get({
            tiddlywikihost: 'http://localhost:8080',
            zoterohost: 'http://localhost:23119/api/',
            zoteroconnectorid: '',
            singlefileid: '',
            highlighttags: null,
            scholarhighlighttags: '',
            defaulttags: ''
        }, (items) => {
            items.highlighttags = items.highlighttags === null ? items.scholarhighlighttags : items.highlighttags;
            resolve(items);
        });
    });
}

function onPageLoad(callback, delay = 1000) {
    const run = () => setTimeout(callback, delay);

    if (document.readyState === "complete") {
        run();
    } else {
        window.addEventListener("load", function loadHandler() {
            window.removeEventListener("load", loadHandler, false);
            run();
        }, false);
    }
}

async function main() {

    options = await loadOptions();
    // const tw = Tiddlywiki(options.tiddlywikihost);
    // try {
    //     const status = await tw.status();
    //     if (!status) {
    //         console.error("TiddlyWiki is not running at the specified host.");
    //         return;
    //     }
    // } catch (error) {
    //     console.error("Tiddlywiki Server is not running");
    //     return;
    // }
    var href = window.location.href;



    if (href.includes("scholar.google")) {
        onPageLoad(async () => {
            const scholar = await Scholar(options);
            await scholar.execute();
        });

    } else if (window.location.hostname === "openalex.org" && window.location.pathname === "/works") {
        onPageLoad(async () => {
            const openalex = await OpenAlex(options);
            await openalex.execute();
        });
    } else if (href.includes("scopus.com")) {
        onPageLoad(async () => {
            const scopus = await Scopus(options);
            await scopus.execute();
        });
    } else {
        onPageLoad(async () => {
            const publisher = await Publisher(options);
            await publisher.execute();
        });
    }

    // colleague(options.tiddlywikihost);
    context_menu(options);

}

// Start the main function
main();
