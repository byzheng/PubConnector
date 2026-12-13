const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

function importContext(sendMessage) {
    const calls = [];
    const context = {
        chrome: { runtime: { sendMessage } },
        console: { info: () => {}, warn: () => {}, error: (...args) => calls.push(args) },
        zoteroSearchItemsByDOI: async () => { calls.push("lookup"); return null; }
    };
    vm.runInNewContext(read("scripts/zotero.js"), context);
    return { context, calls };
}

test("import checks for an item, waits for the connector, then checks again", async () => {
    let finishSave;
    let message;
    let notifySave;
    const saveRequested = new Promise(resolve => { notifySave = resolve; });
    const env = importContext(request => {
        message = request;
        return new Promise(resolve => { finishSave = resolve; notifySave(); });
    });
    const importing = env.context.importBibtexToTiddlyWikiByDOI("doi", {
        zoteroconnectorid: "connector", zoterohost: "host"
    }, {});
    await saveRequested;
    assert.equal(message.from, "saveToZotero");
    assert.equal(message.connectorId, "connector");
    assert.deepEqual(env.calls, ["lookup"]);
    finishSave({ status: "success", tabId: 7 });
    await assert.rejects(importing, /No Zotero item found/);
    assert.deepEqual(env.calls, ["lookup", "lookup"]);
});

test("failed, partial, missing and unreachable connector responses stop the import", async () => {
    const cases = [
        { response: { status: "error", error: "Save denied" }, error: /Save denied/ },
        { response: { status: "partial", attachmentFailures: ["PDF"] }, error: /attachments failed/ },
        { response: undefined, error: /No valid response/ },
        { failure: new Error("Cannot contact connector"), error: /Cannot contact connector/ }
    ];
    for (const entry of cases) {
        const env = importContext(async () => {
            if (entry.failure) throw entry.failure;
            return entry.response;
        });
        await assert.rejects(env.context.importBibtexToTiddlyWikiByDOI("doi", {
            zoteroconnectorid: "connector", zoterohost: "host"
        }, {}), entry.error);
        assert.equal(env.calls.filter(call => call === "lookup").length, 1);
        if (entry.response?.status === "partial") {
            assert.equal(env.calls[1][1][0], "PDF");
        }
    }
});

test("an existing Zotero item skips the connector and continues the import", async () => {
    const env = importContext(() => { throw new Error("unexpected message"); });
    const item = { data: { key: "existing" } };
    env.context.zoteroSearchItemsByDOI = async () => { env.calls.push("lookup"); return item; };
    env.context.getZoteroItemKey = found => { assert.equal(found, item); return null; };
    await assert.rejects(env.context.importBibtexToTiddlyWikiByDOI("doi", { zoteroconnectorid: "connector", zoterohost: "host" }, {}), /no item key/);
    assert.deepEqual(env.calls, ["lookup"]);
});

test("the item found after saving is passed to the existing import logic", async () => {
    const env = importContext(async () => ({ status: "success" }));
    const item = { data: { key: "new-item" } };
    let lookups = 0;
    env.context.zoteroSearchItemsByDOI = async () => ++lookups === 1 ? null : item;
    env.context.getZoteroItemKey = found => { assert.equal(found, item); return null; };
    await assert.rejects(env.context.importBibtexToTiddlyWikiByDOI("doi", { zoteroconnectorid: "connector", zoterohost: "host" }, {}), /no item key/);
    assert.equal(lookups, 2);
});

test("a Zotero lookup error prevents connector saving", async () => {
    const env = importContext(() => { throw new Error("unexpected message"); });
    env.context.zoteroSearchItemsByDOI = async () => { throw new Error("Zotero unavailable"); };
    await assert.rejects(env.context.importBibtexToTiddlyWikiByDOI("doi", {
        zoteroconnectorid: "connector", zoterohost: "host"
    }, {}), /Zotero unavailable/);
});

test("import reports actual Zotero, BibTeX, TiddlyWiki and SingleFile stages", async () => {
    let lookups = 0;
    const stages = [];
    const context = {
        console: { info: () => {}, warn: () => {} },
        chrome: { runtime: { sendMessage: async request => {
            if (request.from === "saveToZotero") return { status: "success" };
            if (request.from === "saveSingleFileToTiddlyWiki") return { success: true };
        } } },
        setTimeout: callback => callback(),
        zoteroSearchItemsByDOI: async () => ++lookups === 1 ? null : {},
        getZoteroItemKey: () => "item",
        getBibtexCiteKey: async () => ({ item: "cite" }),
        getBibtexByCiteKey: async () => "bibtex"
    };
    vm.runInNewContext(read("scripts/zotero.js"), context);
    const result = await context.importBibtexToTiddlyWikiByDOI("doi", {
        zoteroconnectorid: "connector", zoterohost: "http://localhost/api/",
        singlefileid: "singlefile", tiddlywikihost: "http://localhost"
    }, { addNewBibtex: async () => {} }, (message, step) => stages.push([message, step]));
    assert.equal(result, "cite");
    assert.deepEqual(stages, [
        ["Checking Zotero for this DOI...", 1],
        ["Saving the page to Zotero...", 1],
        ["Checking Zotero for the saved item...", 1],
        ["Retrieving the Better BibTeX citation key...", 2],
        ["Retrieving the BibTeX entry...", 2],
        ["Saving the BibTeX entry to TiddlyWiki...", 3],
        ["Opening the saved TiddlyWiki entry...", 3],
        ["Capturing and uploading the page with SingleFile. Approve the request in SingleFile if prompted...", 4]
    ]);
});

test("Zotero search distinguishes an empty result from request and response failures", async () => {
    let response = { success: true, data: [] };
    const chrome = { runtime: { sendMessage: (request, callback) => callback(response) } };
    const context = { chrome, URLSearchParams };
    vm.runInNewContext(read("scripts/api/zotero-api.js"), context);
    assert.equal(await context.zoteroSearchItemsByDOI("doi", "http://localhost"), null);
    response = { success: false, error: "API unavailable" };
    await assert.rejects(context.zoteroSearchItemsByDOI("doi", "http://localhost"), /API unavailable/);
    response = { success: true, data: null };
    await assert.rejects(context.zoteroSearchItemsByDOI("doi", "http://localhost"), /Invalid response/);
    chrome.runtime.lastError = { message: "Message failed" };
    await assert.rejects(context.zoteroSearchItemsByDOI("doi", "http://localhost"), /Message failed/);
});

test("without a connector ID, import keeps looking up existing items", async () => {
    const env = importContext(() => { throw new Error("unexpected message"); });
    await assert.rejects(env.context.importBibtexToTiddlyWikiByDOI("doi", { zoterohost: "host" }, {}), /No Zotero item found/);
    assert.deepEqual(env.calls, ["lookup"]);
});

test("background forwards the source tab and reports connector errors", async () => {
    let listener;
    let externalRequest;
    let failure;
    const chrome = {
        runtime: {
            onMessage: { addListener: fn => { listener = fn; } },
            onInstalled: { addListener: () => {} },
            sendMessage: async (id, message) => {
                externalRequest = { id, message };
                if (failure) throw failure;
                return { status: "success", tabId: message.tabId };
            }
        },
        storage: { sync: { get: (defaults, callback) => callback(defaults) } },
        action: { onClicked: { addListener: () => {} } },
        commands: { onCommand: { addListener: () => {} } },
        alarms: { onAlarm: { addListener: () => {} } }
    };
    const context = {
        chrome, URL,
        console: { log: () => {}, error: () => {} },
        Tiddlywiki: () => ({}),
        ScheduleTask: async () => ({ Update: () => {} }),
        WebSocket: class {}
    };
    vm.runInNewContext(read("scripts/background.js").replace(/^import .*;\s*$/gm, ""), context);
    const request = { from: "saveToZotero", connectorId: "connector" };
    const invoke = sender => new Promise(resolve => listener(request, sender, resolve));
    const result = await invoke({ tab: { id: 42 } });
    assert.equal(externalRequest.id, "connector");
    assert.equal(externalRequest.message.action, "save");
    assert.equal(externalRequest.message.tabId, 42);
    assert.equal(result.status, "success");
    assert.equal((await invoke({})).error, "Source tab is unavailable");
    failure = new Error("Connector unavailable");
    assert.equal((await invoke({ tab: { id: 42 } })).error, "Connector unavailable");
});

test("import waits for SingleFile upload and reports failures after saving the entry", async () => {
    let finishUpload;
    const calls = [];
    const context = {
        console: { info: () => {}, warn: () => {} },
        chrome: { runtime: { sendMessage: request => {
            if (request.from === "saveSingleFileToTiddlyWiki") {
                calls.push(request);
                return new Promise(resolve => { finishUpload = resolve; });
            }
        } } },
        setTimeout: callback => callback(),
        zoteroSearchItemsByDOI: async () => ({}),
        getZoteroItemKey: () => "item",
        getBibtexCiteKey: async () => ({ item: "cite" }),
        getBibtexByCiteKey: async () => "bibtex"
    };
    vm.runInNewContext(read("scripts/zotero.js"), context);
    const options = { zoterohost: "http://localhost/api/", tiddlywikihost: "http://localhost", singlefileid: "singlefile" };
    const importing = context.importBibtexToTiddlyWikiByDOI("doi", options, { addNewBibtex: async () => calls.push("saved") });
    while (!finishUpload) await Promise.resolve();
    assert.equal(calls[0], "saved");
    assert.equal(calls[1].singlefileid, "singlefile");
    assert.equal(calls[1].tiddlywikihost, "http://localhost");
    finishUpload({ success: false, error: "Upload rejected" });
    await assert.rejects(importing, /TiddlyWiki entry saved.*Upload rejected/);
});

test("SingleFile capture uploads the originating tab as multipart HTML", async () => {
    let listener;
    let captureRequest;
    let uploadRequest;
    let currentUrl = "https://example.com/article";
    let captureResult = { content: "<html>article</html>" };
    let uploadResponse = { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ status: "success" }) };
    const chrome = {
        runtime: {
            onMessage: { addListener: fn => { listener = fn; } },
            onInstalled: { addListener: () => {} },
            sendMessage: async (id, message) => { captureRequest = { id, message }; return captureResult; }
        },
        tabs: { get: async () => ({ url: currentUrl }) },
        storage: { sync: { get: (defaults, callback) => callback(defaults) } },
        action: { onClicked: { addListener: () => {} } },
        commands: { onCommand: { addListener: () => {} } },
        alarms: { onAlarm: { addListener: () => {} } }
    };
    const context = {
        chrome, URL, FormData, Blob,
        console: { log: () => {}, error: () => {} },
        Tiddlywiki: () => ({}),
        ScheduleTask: async () => ({ Update: () => {} }),
        WebSocket: class {},
        fetch: async (url, options) => { uploadRequest = { url, options }; return uploadResponse; }
    };
    vm.runInNewContext(read("scripts/background.js").replace(/^import .*;\s*$/gm, ""), context);
    const request = { from: "saveSingleFileToTiddlyWiki", singlefileid: "singlefile", tiddlywikihost: "http://localhost:8080/" };
    const sender = { tab: { id: 42 }, url: "https://example.com/article" };
    const invoke = () => new Promise(resolve => listener(request, sender, resolve));
    assert.equal((await invoke()).success, true);
    assert.equal(captureRequest.id, "singlefile");
    assert.equal(captureRequest.message.method, "capture-page");
    assert.equal(captureRequest.message.tabId, 42);
    assert.equal(uploadRequest.url, "http://localhost:8080/literature/upload-html");
    assert.equal(uploadRequest.options.method, "POST");
    assert.equal(uploadRequest.options.headers["x-requested-with"], "TiddlyWiki");
    assert.equal(uploadRequest.options.body.get("url"), sender.url);
    assert.equal(uploadRequest.options.body.get("file").type, "text/html");
    assert.equal(await uploadRequest.options.body.get("file").text(), "<html>article</html>");

    uploadRequest = undefined;
    currentUrl = "https://example.com/other";
    assert.match((await invoke()).error, /navigated/);
    assert.equal(uploadRequest, undefined);
    currentUrl = sender.url;
    captureResult = {};
    assert.match((await invoke()).error, /did not return HTML/);
    assert.equal(uploadRequest, undefined);
    captureResult = { content: "<html>article</html>" };
    uploadResponse = { ok: false, status: 400, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ status: "error", message: "No DOI" }) };
    assert.match((await invoke()).error, /No DOI/);
});
