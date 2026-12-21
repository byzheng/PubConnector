const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function setup(defaulttags) {
    class Element {
        constructor(tag) {
            this.tagName = tag;
            this.children = [];
            this.attributes = {};
            this.events = {};
            this.style = {};
            this.classList = { add: () => {} };
        }
        appendChild(child) { this.children.push(child); return child; }
        setAttribute(name, value) { this.attributes[name] = value; }
        addEventListener(name, callback) { this.events[name] = callback; }
    }

    let tiddler = { title: "Publication", tags: "[[Tag 1]] Existing", text: "existing content" };
    let requests = [];
    let failGet = false;
    let failPut = false;
    let releasePut;
    let holdPut = false;
    let time = 0;
    let nextTimer = 1;
    const timers = new Map();
    const body = new Element("body");
    const copied = [];
    let hasFocus = true;
    let failCopy = false;
    const context = {
        window: { location: { href: "https://example.com/article", protocol: "https:" } },
        document: {
            body,
            createElement: tag => new Element(tag),
            getElementById: id => body.children.find(child => child.id === id),
            hasFocus: () => hasFocus
        },
        navigator: { clipboard: { writeText: text => {
            if (failCopy) return Promise.reject(new Error("Clipboard denied"));
            copied.push(text);
            return Promise.resolve();
        } } },
        chrome: { runtime: {
            getURL: value => value,
            sendMessage: (request, callback) => {
                requests.push(request);
                if (request.method === "GET") {
                    callback(failGet ? { success: false, error: "Read denied" } : { success: true, data: tiddler });
                } else if (failPut) {
                    callback({ success: false, error: "Write denied" });
                } else {
                    const complete = () => {
                        tiddler = request.data;
                        callback({ success: true, data: null });
                    };
                    if (holdPut) releasePut = complete;
                    else complete();
                }
            }
        } },
        URL,
        setTimeout: (callback, delay) => {
            const id = nextTimer++;
            timers.set(id, { callback, at: time + delay });
            return id;
        },
        clearTimeout: id => timers.delete(id),
        console: { error: () => {}, warn: () => {} },
        importBibtexToTiddlyWikiByDOI: async () => "Publication"
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/api/tiddlywiki-api.js").replace("export function Tiddlywiki", "function Tiddlywiki"), context);
    vm.runInContext(read("scripts/icon.js"), context);
    const tw = context.Tiddlywiki("http://localhost:8080");
    const container = new Element("div");
    const icon = context.Icon({ tiddlywikihost: "http://localhost:8080", defaulttags }, container);
    return {
        tw, icon, container, context,
        saveButton: (index = 0) => {
            const element = container.children[index];
            return element.tagName === "span" ? element.children[0] : element;
        },
        saveTagCheckbox: (index = 0) => container.children[index].children[1].children[0],
        tiddler: () => tiddler,
        requests: () => requests,
        notification: () => body.children.find(child => child.id === "tw-notification"),
        copied,
        setHasFocus: value => { hasFocus = value; },
        setFailCopy: value => { failCopy = value; },
        progress: () => body.children.find(child => child.id === "tw-save-progress"),
        advanceTime: ms => {
            time += ms;
            for (const [id, timer] of timers) {
                if (timer.at <= time) {
                    timers.delete(id);
                    timer.callback();
                }
            }
        },
        setFailGet: value => { failGet = value; },
        setFailPut: value => { failPut = value; },
        setHoldPut: value => { holdPut = value; },
        releasePut: () => releasePut()
    };
}

test("copy control copies the reference macro or the title independently", async () => {
    const env = setup("");
    env.icon.copyTwCitation("liao_early_2004");
    const control = env.container.children[0];
    const [macro, title] = control.children;
    assert.equal(macro.attributes["aria-label"], "Copy reference macro");
    assert.equal(title.attributes["aria-label"], "Copy TiddlyWiki title");
    macro.events.click({ preventDefault() {} });
    await Promise.resolve();
    assert.equal(env.notification().textContent, "Copied: <<ref2 liao_early_2004>>");
    title.events.click();
    await Promise.resolve();
    assert.deepEqual(env.copied, ["<<ref2 liao_early_2004>>", "liao_early_2004"]);
    assert.equal(env.notification().textContent, "Copied: liao_early_2004");

    env.icon.copyTwCitation("");
    assert.equal(env.container.children.length, 1);
});

test("copy control reports clipboard failures", async () => {
    const env = setup("");
    env.icon.copyTwCitation("Publication");
    const [macro, title] = env.container.children[0].children;
    env.setHasFocus(false);
    macro.events.click({ preventDefault() {} });
    assert.match(env.notification().textContent, /not focused/);
    assert.equal(env.copied.length, 0);

    env.setHasFocus(true);
    env.setFailCopy(true);
    title.events.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(env.notification().textContent, "Failed to copy text.");
});

test("default-tags button adds missing tags, removes all when present, and prevents duplicate writes", async () => {
    const env = setup("[[Tag 1]] Tag2 [[Tag 1]]");
    let callbackTags;
    const button = env.icon.addDefaultTags("Publication", undefined, env.tw, tags => { callbackTags = tags; }, "tw-svg-small");
    assert.equal(button.tagName, "button");
    assert.equal(button.attributes["aria-label"], "Toggle default tags");
    assert.equal(env.container.children[0], button);

    env.setHoldPut(true);
    const first = button.events.click();
    await Promise.resolve();
    assert.equal(button.disabled, true);
    await button.events.click();
    assert.equal(env.requests().filter(request => request.method === "PUT").length, 1);
    env.releasePut();
    await first;
    assert.equal(button.disabled, false);
    assert.deepEqual(Array.from(callbackTags), ["Tag 1", "Existing", "Tag2"]);
    assert.deepEqual(Array.from(env.tiddler().tags), ["Tag 1", "Existing", "Tag2"]);
    assert.equal(env.tiddler().text, "existing content");
    assert.equal(env.notification().textContent, "Default tags added.");

    env.setHoldPut(false);
    await button.events.click();
    assert.deepEqual(Array.from(callbackTags), ["Existing"]);
    assert.deepEqual(Array.from(env.tiddler().tags), ["Existing"]);
    assert.equal(env.tiddler().text, "existing content");
    assert.equal(env.notification().textContent, "Default tags removed.");

    await button.events.click();
    assert.deepEqual(Array.from(env.tiddler().tags), ["Existing", "Tag 1", "Tag2"]);
});

test("default tag lists support names that match object properties", async () => {
    const env = setup("hasOwnProperty __proto__ hasOwnProperty __proto__");
    const button = env.icon.addDefaultTags("Publication", undefined, env.tw);
    await button.events.click();
    assert.deepEqual(Array.from(env.tiddler().tags), ["Tag 1", "Existing", "hasOwnProperty", "__proto__"]);
});

test("empty tags hide the action and failed writes report an error", async () => {
    const empty = setup("");
    assert.equal(empty.icon.addDefaultTags("Publication", undefined, empty.tw), undefined);
    assert.equal(empty.container.children.length, 0);
    assert.equal(empty.requests().length, 0);

    const env = setup("Tag2");
    env.setFailPut(true);
    let refreshed = false;
    const button = env.icon.addDefaultTags("Publication", undefined, env.tw, () => { refreshed = true; });
    await button.events.click();
    assert.equal(refreshed, false);
    assert.equal(button.disabled, false);
    assert.match(env.notification().textContent, /Failed to toggle default tags: Write denied/);
    assert.equal(env.tiddler().tags, "[[Tag 1]] Existing");

    const removing = setup("[[Tag 1]]");
    removing.setFailPut(true);
    await removing.icon.addDefaultTags("Publication", undefined, removing.tw).events.click();
    assert.match(removing.notification().textContent, /Failed to toggle default tags: Write denied/);
    assert.equal(removing.tiddler().tags, "[[Tag 1]] Existing");

    const unreadable = setup("Tag2");
    unreadable.setFailGet(true);
    await unreadable.icon.addDefaultTags("Publication", undefined, unreadable.tw).events.click();
    assert.match(unreadable.notification().textContent, /Failed to toggle default tags: Read denied/);
    assert.equal(unreadable.requests().filter(request => request.method === "PUT").length, 0);
});

test("a successful tag update reports a refresh failure without claiming the write failed", async () => {
    const env = setup("Tag2");
    const button = env.icon.addDefaultTags("Publication", undefined, env.tw, () => {
        throw new Error("Refresh unavailable");
    });
    await button.events.click();
    assert.deepEqual(Array.from(env.tiddler().tags), ["Tag 1", "Existing", "Tag2"]);
    assert.equal(button.disabled, false);
    assert.match(env.notification().textContent, /Default tags added, but refresh failed: Error: Refresh unavailable/);
});

test("saving a publication adds default tags and reports partial failures", async () => {
    const env = setup("[[Tag 1]] Tag2");
    let refreshed;
    env.icon.saveTwItem("10.1234/example", undefined, env.tw, title => { refreshed = title; });
    assert.equal(env.saveButton().attributes.id, "pubconnector-save-publication");
    assert.equal(env.saveTagCheckbox().checked, true);
    assert.equal(env.saveTagCheckbox().attributes["aria-label"], "Add default tags when saving");
    await env.saveButton().events.click({ preventDefault() {} });
    assert.equal(refreshed, "Publication");
    assert.deepEqual(Array.from(env.tiddler().tags), ["Tag 1", "Existing", "Tag2"]);

    const empty = setup("");
    empty.icon.saveTwItem("10.1234/example", undefined, empty.tw);
    assert.equal(empty.container.children.length, 1);
    await empty.container.children[0].events.click({ preventDefault() {} });
    assert.equal(empty.requests().length, 0);

    const failed = setup("Tag2");
    failed.setFailPut(true);
    let updated = false;
    failed.icon.saveTwItem("10.1234/example", undefined, failed.tw, () => { updated = true; });
    await failed.saveButton().events.click({ preventDefault() {} });
    assert.equal(updated, true);
    assert.match(failed.progress().children[1].textContent, /Publication saved, but adding default tags failed: Write denied/);
    failed.advanceTime(300000);
    assert.equal(failed.progress().style.display, "block");
});

test("save tag choice persists when the page banner is rebuilt but resets on a new page", async () => {
    const env = setup("Tag2");
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    const checkbox = env.saveTagCheckbox();
    checkbox.checked = false;
    checkbox.events.change();
    await env.saveButton().events.click({ preventDefault() {} });
    assert.equal(env.requests().length, 0);
    assert.equal(env.progress().attributes["data-state"], "success");

    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    const rebuiltCheckbox = env.saveTagCheckbox(1);
    assert.equal(rebuiltCheckbox.checked, false);
    rebuiltCheckbox.checked = true;
    rebuiltCheckbox.events.change();
    await env.saveButton(1).events.click({ preventDefault() {} });
    assert.deepEqual(Array.from(env.tiddler().tags), ["Tag 1", "Existing", "Tag2"]);

    const newPage = setup("Tag2");
    newPage.icon.saveTwItem("10.1234/another", undefined, newPage.tw);
    assert.equal(newPage.saveTagCheckbox().checked, true);
});

test("the save tag choice is locked while saving", async () => {
    const env = setup("Tag2");
    let release;
    env.context.importBibtexToTiddlyWikiByDOI = () => new Promise(resolve => { release = resolve; });
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    const checkbox = env.saveTagCheckbox();
    checkbox.checked = false;
    checkbox.events.change();
    const saving = env.saveButton().events.click({ preventDefault() {} });
    assert.equal(checkbox.disabled, true);
    release("Publication");
    await saving;
    assert.equal(checkbox.disabled, false);
    assert.equal(env.requests().length, 0);
});

test("save progress persists through stages and shows a dismissible result", async () => {
    const env = setup("");
    let release;
    env.context.importBibtexToTiddlyWikiByDOI = async (doi, options, api, onProgress) => {
        onProgress("Checking Zotero for this DOI...", 1);
        await new Promise(resolve => { release = resolve; });
        onProgress("Saving the BibTeX entry to TiddlyWiki...", 3);
        assert.equal(env.progress().children[0].textContent, "Saving publication — Step 3 of 5");
        return "Publication";
    };
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    const save = env.saveButton().events.click({ preventDefault() {} });
    const panel = env.progress();
    assert.equal(panel.attributes["data-state"], "working");
    assert.equal(panel.children[0].textContent, "Saving publication — Step 1 of 5");
    assert.equal(panel.children[1].textContent, "Checking Zotero for this DOI...");
    assert.equal(panel.children[2].hidden, true);
    env.advanceTime(10000);
    assert.equal(panel.style.display, "block");
    await env.container.children[0].events.click({ preventDefault() {} });
    assert.equal(panel.children[1].textContent, "Checking Zotero for this DOI...");
    release();
    await save;
    assert.equal(panel.attributes["data-state"], "success");
    assert.equal(panel.children[0].textContent, "Publication saved");
    assert.match(panel.children[1].textContent, /Saved Publication/);
    assert.equal(panel.children[2].hidden, false);
    env.advanceTime(29999);
    assert.equal(panel.style.display, "block");
    env.advanceTime(1);
    assert.equal(panel.style.display, "none");
    env.context.importBibtexToTiddlyWikiByDOI = async () => "Publication";
    await env.container.children[0].events.click({ preventDefault() {} });
    assert.equal(panel.style.display, "block");
    panel.children[2].events.click();
    assert.equal(panel.style.display, "none");
});

test("finalization is step 5 when page capture is skipped", async () => {
    const env = setup("Tag2");
    let release;
    let notify;
    const tagUpdateStarted = new Promise(resolve => { notify = resolve; });
    env.tw.putTiddler = () => new Promise(resolve => { release = resolve; notify(); });
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    const save = env.saveButton().events.click({ preventDefault() {} });
    await tagUpdateStarted;
    assert.equal(env.progress().children[0].textContent, "Saving publication — Step 5 of 5");
    assert.equal(env.progress().children[1].textContent, "Adding default tags...");
    release();
    await save;
    assert.equal(env.progress().attributes["data-state"], "success");
});

test("a previous result timer cannot hide a new save", async () => {
    const env = setup("");
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    await env.container.children[0].events.click({ preventDefault() {} });
    let release;
    env.context.importBibtexToTiddlyWikiByDOI = () => new Promise(resolve => { release = resolve; });
    const save = env.container.children[0].events.click({ preventDefault() {} });
    env.advanceTime(30000);
    assert.equal(env.progress().style.display, "block");
    assert.equal(env.progress().attributes["data-state"], "working");
    release("Publication");
    await save;
    env.advanceTime(30000);
    assert.equal(env.progress().style.display, "none");
});

test("save errors remain visible with their details", async () => {
    const env = setup("");
    env.context.importBibtexToTiddlyWikiByDOI = async () => { throw new Error("Zotero unavailable"); };
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    await env.container.children[0].events.click({ preventDefault() {} });
    assert.equal(env.progress().attributes["data-state"], "error");
    assert.match(env.progress().children[1].textContent, /Zotero unavailable/);
    assert.equal(env.progress().children[2].hidden, false);
    env.advanceTime(300000);
    assert.equal(env.progress().style.display, "block");
    env.progress().children[2].events.click();
    assert.equal(env.progress().style.display, "none");
});

test("shortcut activates the actual save action inside the banner shadow root", async () => {
    const env = setup("Tag2");
    let listener;
    let saved;
    env.context.chrome.runtime.onMessage = { addListener: callback => { listener = callback; } };
    vm.runInContext(read("scripts/context_menu.js"), env.context);
    env.context.context_menu({});
    env.icon.saveTwItem("10.1234/example", undefined, env.tw, title => { saved = title; });
    const button = env.saveButton();
    let saving;
    button.click = () => { saving = button.events.click({ preventDefault() {} }); };
    const getElementById = env.context.document.getElementById;
    env.context.document.getElementById = id => id === "tw-banner" ? {
        shadowRoot: { getElementById: name => name === button.attributes.id ? button : null }
    } : getElementById(id);
    let response;
    listener({ from: "save-publication-shortcut" }, {}, result => { response = result; });
    assert.equal(response.success, true);
    await saving;
    assert.equal(saved, "Publication");
    assert.deepEqual(Array.from(env.tiddler().tags), ["Tag 1", "Existing", "Tag2"]);
});

test("shortcut respects the unchecked default tags choice", async () => {
    const env = setup("Tag2");
    let listener;
    env.context.chrome.runtime.onMessage = { addListener: callback => { listener = callback; } };
    vm.runInContext(read("scripts/context_menu.js"), env.context);
    env.context.context_menu({});
    env.icon.saveTwItem("10.1234/example", undefined, env.tw);
    const button = env.saveButton();
    const checkbox = env.saveTagCheckbox();
    checkbox.checked = false;
    checkbox.events.change();
    let saving;
    button.click = () => { saving = button.events.click({ preventDefault() {} }); };
    const getElementById = env.context.document.getElementById;
    env.context.document.getElementById = id => id === "tw-banner" ? {
        shadowRoot: { getElementById: () => button }
    } : getElementById(id);
    listener({ from: "save-publication-shortcut" }, {}, () => {});
    await saving;
    assert.equal(env.requests().length, 0);
    assert.equal(env.progress().attributes["data-state"], "success");
});
