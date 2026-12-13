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

test("import waits for the configured connector before looking up the item", async () => {
    let finishSave;
    let message;
    const env = importContext(request => {
        message = request;
        return new Promise(resolve => { finishSave = resolve; });
    });
    const importing = env.context.importBibtexToTiddlyWikiByDOI("doi", {
        zoteroconnectorid: "connector", zoterohost: "host"
    }, {});
    assert.equal(message.from, "saveToZotero");
    assert.equal(message.connectorId, "connector");
    assert.deepEqual(env.calls, []);
    finishSave({ status: "success", tabId: 7 });
    await importing;
    assert.deepEqual(env.calls, ["lookup"]);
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
        assert.equal(env.calls.includes("lookup"), false);
        if (entry.response?.status === "partial") {
            assert.equal(env.calls[0][1][0], "PDF");
        }
    }
});

test("without a connector ID, import keeps looking up existing items", async () => {
    const env = importContext(() => { throw new Error("unexpected message"); });
    await env.context.importBibtexToTiddlyWikiByDOI("doi", { zoterohost: "host" }, {});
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
